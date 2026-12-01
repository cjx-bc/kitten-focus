package com.xiaomao.focus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import org.json.JSONObject;

/**
 * Native offline white-noise loop player tied to active focus sessions.
 * Uses AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK to mix politely with online lectures/videos,
 * and ACTION_AUDIO_BECOMING_NOISY to pause immediately when headphones/Bluetooth disconnect.
 */
final class WhiteNoisePlayer {
    interface PlayerHandle {
        boolean isPlaying();
        void start();
        void pause();
        void setVolume(float left, float right);
        void release();
    }

    interface FocusChangeCallback {
        void onFocusChange(int focusChange);
    }

    interface AudioBackend {
        boolean requestAudioFocus(FocusChangeCallback callback);
        void abandonAudioFocus();
        boolean registerNoisyReceiver(Runnable onBecomingNoisy);
        void unregisterNoisyReceiver();
        PlayerHandle createPlayer(String assetPath, Runnable onError) throws Exception;
        boolean isKeepAliveRunning();
        void refreshKeepAliveForegroundType();
    }

    private static volatile WhiteNoisePlayer instance;

    private final AudioBackend backend;
    private final Object lock = new Object();
    private final WhiteNoisePolicy policy = new WhiteNoisePolicy();

    private PlayerHandle mediaPlayer;
    private String loadedTrack = null;
    private boolean audioFocusGranted = false;
    private boolean noisyReceiverRegistered = false;

    private String lastTrack = "off";
    private double lastVolume = WhiteNoisePolicy.DEFAULT_VOLUME;
    private boolean lastActiveFocus = false;
    private boolean lastFocusRunning = false;

    private final FocusChangeCallback focusChangeCallback = this::onAudioFocusChanged;

    private WhiteNoisePlayer(Context context) {
        this(new AndroidAudioBackend(context.getApplicationContext()));
    }

    WhiteNoisePlayer(AudioBackend backend) {
        this.backend = backend;
    }

    static WhiteNoisePlayer getInstance(Context context) {
        WhiteNoisePlayer existing = instance;
        if (existing != null) return existing;
        synchronized (WhiteNoisePlayer.class) {
            if (instance == null) {
                instance = new WhiteNoisePlayer(context);
            }
            return instance;
        }
    }

    private void onAudioFocusChanged(int focusChange) {
        synchronized (lock) {
            if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
                policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.GAINED);
            } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
                policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.DUCKED);
            } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.PAUSED_TRANSIENT);
            } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
                audioFocusGranted = false;
                policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.LOST);
            } else {
                return;
            }
            applyDecisionLocked(policy.evaluate(lastTrack, lastVolume, lastActiveFocus, lastFocusRunning));
        }
    }

    void syncFromStore(Context context) {
        if (context == null) return;
        try {
            LocalStore store = LocalStore.get(context);
            JSONObject active = store.read("active");
            JSONObject data = store.read("data");
            JSONObject preferences = data == null ? null : data.optJSONObject("preferences");
            sync(active, preferences);
        } catch (Throwable ignored) {
        }
    }

    void syncFromUserAction(Context context) {
        synchronized (lock) {
            policy.clearPausedByNoisy();
        }
        syncFromStore(context);
    }

    void sync(JSONObject activeSession, JSONObject preferences) {
        boolean hasActiveFocus = activeSession != null && !LockEngine.owns(activeSession);
        boolean focusRunning = hasActiveFocus && "running".equals(activeSession.optString("state"));
        String track = preferences != null ? preferences.optString("whiteNoise", "off") : "off";
        double volume = preferences != null
            ? preferences.optDouble("whiteNoiseVolume", WhiteNoisePolicy.DEFAULT_VOLUME)
            : WhiteNoisePolicy.DEFAULT_VOLUME;

        synchronized (lock) {
            lastActiveFocus = hasActiveFocus;
            lastFocusRunning = focusRunning;
            lastTrack = track;
            lastVolume = volume;
            WhiteNoisePolicy.Decision decision = policy.evaluate(track, volume, hasActiveFocus, focusRunning);
            applyDecisionLocked(decision);
        }
    }

    void stop() {
        synchronized (lock) {
            lastActiveFocus = false;
            lastFocusRunning = false;
            WhiteNoisePolicy.Decision decision = policy.evaluate("off", lastVolume, false, false);
            applyDecisionLocked(decision);
        }
    }

    private void pauseForBecomingNoisy() {
        final String pausedTrack;
        final boolean didPause;
        synchronized (lock) {
            pausedTrack = policy.getCurrentTrack();
            if (mediaPlayer != null) {
                try {
                    if (mediaPlayer.isPlaying()) {
                        mediaPlayer.pause();
                    }
                } catch (IllegalStateException ignored) {
                }
            }
            didPause = policy.onBecomingNoisy();
            unregisterNoisyReceiverLocked();
            abandonAudioFocusLocked();
        }
        if (didPause) {
            notifyNoisyPaused(pausedTrack);
        }
    }

    private void notifyNoisyPaused(String pausedTrack) {
        JSObject payload = new JSObject();
        payload.put("reason", "becoming_noisy");
        if (pausedTrack != null && !pausedTrack.isEmpty()) {
            payload.put("track", pausedTrack);
        }
        CatFocusPlugin.emitJsEvent("whiteNoisePaused", payload);
    }

    private void applyDecisionLocked(WhiteNoisePolicy.Decision decision) {
        try {
            if (decision.action == WhiteNoisePolicy.Action.STOP) {
                stopCleanupLocked();
                return;
            }
            if (decision.action == WhiteNoisePolicy.Action.PAUSE) {
                unregisterNoisyReceiverLocked();
                if (decision.abandonAudioFocus) {
                    abandonAudioFocusLocked();
                }
                if (mediaPlayer != null) {
                    try {
                        if (mediaPlayer.isPlaying()) {
                            mediaPlayer.pause();
                        }
                    } catch (IllegalStateException ignored) {
                    }
                }
                return;
            }

            // Action.PLAY
            float volume = decision.effectiveVolume;
            if (decision.requestAudioFocus) {
                if (!requestAudioFocusLocked()) {
                    policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.LOST);
                    return;
                }
                policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.GAINED);
                volume = WhiteNoisePolicy.clampVolume(lastVolume);
            }

            if (decision.registerNoisyReceiver) {
                registerNoisyReceiverLocked();
            }

            if (mediaPlayer == null || !decision.track.equals(loadedTrack)) {
                releasePlayerLocked();
                if (!preparePlayerLocked(decision.track)) {
                    stopCleanupLocked();
                    return;
                }
            }

            mediaPlayer.setVolume(volume, volume);
            if (!mediaPlayer.isPlaying()) {
                mediaPlayer.start();
            }
            if (backend.isKeepAliveRunning()) {
                backend.refreshKeepAliveForegroundType();
            }
        } catch (Throwable ignored) {
            // Never allow audio subsystem errors to interrupt focus timer lifecycle.
        }
    }

    private void onPlaybackError() {
        synchronized (lock) {
            stopCleanupLocked();
        }
    }

    private void stopCleanupLocked() {
        unregisterNoisyReceiverLocked();
        abandonAudioFocusLocked();
        releasePlayerLocked();
        policy.onAudioFocusChange(WhiteNoisePolicy.AudioFocusState.NONE);
    }

    private boolean preparePlayerLocked(String track) {
        String assetPath = WhiteNoisePolicy.assetPathForTrack(track);
        if (assetPath == null) return false;
        try {
            mediaPlayer = backend.createPlayer(assetPath, this::onPlaybackError);
            if (mediaPlayer == null) {
                loadedTrack = null;
                return false;
            }
            loadedTrack = track;
            return true;
        } catch (Throwable error) {
            mediaPlayer = null;
            loadedTrack = null;
            return false;
        }
    }

    private void releasePlayerLocked() {
        PlayerHandle player = mediaPlayer;
        mediaPlayer = null;
        loadedTrack = null;
        if (player == null) return;
        try {
            player.release();
        } catch (Throwable ignored) {
        }
    }

    private boolean requestAudioFocusLocked() {
        audioFocusGranted = backend.requestAudioFocus(focusChangeCallback);
        return audioFocusGranted;
    }

    private void abandonAudioFocusLocked() {
        if (!audioFocusGranted) return;
        audioFocusGranted = false;
        try {
            backend.abandonAudioFocus();
        } catch (Throwable ignored) {
        }
    }

    private void registerNoisyReceiverLocked() {
        if (noisyReceiverRegistered) return;
        try {
            noisyReceiverRegistered = backend.registerNoisyReceiver(this::pauseForBecomingNoisy);
        } catch (Throwable ignored) {
        }
    }

    private void unregisterNoisyReceiverLocked() {
        if (!noisyReceiverRegistered) return;
        noisyReceiverRegistered = false;
        try {
            backend.unregisterNoisyReceiver();
        } catch (Throwable ignored) {
        }
    }

    private static final class AndroidAudioBackend implements AudioBackend {
        private final Context appContext;
        private final Handler mainHandler = new Handler(Looper.getMainLooper());
        private AudioFocusRequest focusRequest;
        private AudioManager.OnAudioFocusChangeListener focusListener;
        private BroadcastReceiver noisyReceiver;

        AndroidAudioBackend(Context appContext) {
            this.appContext = appContext;
        }

        private AudioAttributes buildAudioAttributes() {
            return new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();
        }

        private AudioManager audioManager() {
            return (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
        }

        @Override
        public boolean requestAudioFocus(FocusChangeCallback callback) {
            AudioManager am = audioManager();
            if (am == null) return false;
            focusListener = callback::onFocusChange;
            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(buildAudioAttributes())
                    .setAcceptsDelayedFocusGain(false)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(focusListener, mainHandler)
                    .build();
                result = am.requestAudioFocus(focusRequest);
            } else {
                result = am.requestAudioFocus(
                    focusListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
            }
            return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }

        @Override
        public void abandonAudioFocus() {
            AudioManager am = audioManager();
            if (am == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (focusRequest != null) {
                    am.abandonAudioFocusRequest(focusRequest);
                }
            } else if (focusListener != null) {
                am.abandonAudioFocus(focusListener);
            }
        }

        @Override
        public boolean registerNoisyReceiver(Runnable onBecomingNoisy) {
            if (noisyReceiver == null) {
                noisyReceiver = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        if (intent == null || !AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                            return;
                        }
                        onBecomingNoisy.run();
                    }
                };
            }
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            ContextCompat.registerReceiver(appContext, noisyReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
            return true;
        }

        @Override
        public void unregisterNoisyReceiver() {
            if (noisyReceiver == null) return;
            try {
                appContext.unregisterReceiver(noisyReceiver);
            } catch (IllegalArgumentException ignored) {
            }
        }

        @Override
        public PlayerHandle createPlayer(String assetPath, Runnable onError) throws Exception {
            MediaPlayer player = new MediaPlayer();
            try {
                player.setAudioAttributes(buildAudioAttributes());
                try (AssetFileDescriptor afd = appContext.getAssets().openFd(assetPath)) {
                    player.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                }
                player.setLooping(true);
                player.prepare();
                player.setOnErrorListener((mp, what, extra) -> {
                    onError.run();
                    return true;
                });
                return new PlayerHandle() {
                    @Override public boolean isPlaying() { return player.isPlaying(); }
                    @Override public void start() { player.start(); }
                    @Override public void pause() { player.pause(); }
                    @Override public void setVolume(float left, float right) { player.setVolume(left, right); }
                    @Override public void release() {
                        try {
                            if (player.isPlaying()) {
                                player.stop();
                            }
                        } catch (Throwable ignored) {
                        }
                        try {
                            player.reset();
                        } catch (Throwable ignored) {
                        }
                        try {
                            player.release();
                        } catch (Throwable ignored) {
                        }
                    }
                };
            } catch (Throwable error) {
                try {
                    player.release();
                } catch (Throwable ignored) {
                }
                throw error;
            }
        }

        @Override
        public boolean isKeepAliveRunning() {
            return FocusKeepAliveService.isRunning();
        }

        @Override
        public void refreshKeepAliveForegroundType() {
            FocusKeepAliveService.refreshForegroundType(appContext);
        }
    }
}
