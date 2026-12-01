package com.xiaomao.focus;

import org.json.JSONObject;
import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

public class WhiteNoisePlayerTest {
    private static final class FakePlayer implements WhiteNoisePlayer.PlayerHandle {
        boolean playing;
        boolean released;
        float leftVolume;
        float rightVolume;

        @Override public boolean isPlaying() { return playing; }
        @Override public void start() { playing = true; }
        @Override public void pause() { playing = false; }
        @Override public void setVolume(float left, float right) {
            leftVolume = left;
            rightVolume = right;
        }
        @Override public void release() {
            playing = false;
            released = true;
        }
    }

    private static final class FakeAudioBackend implements WhiteNoisePlayer.AudioBackend {
        boolean audioFocusGranted;
        int requestFocusCount;
        int abandonFocusCount;
        boolean noisyReceiverRegistered;
        int registerNoisyCount;
        int unregisterNoisyCount;
        FakePlayer activePlayer;
        Runnable lastErrorCallback;

        @Override
        public boolean requestAudioFocus(WhiteNoisePlayer.FocusChangeCallback callback) {
            requestFocusCount++;
            audioFocusGranted = true;
            return true;
        }

        @Override
        public void abandonAudioFocus() {
            abandonFocusCount++;
            audioFocusGranted = false;
        }

        @Override
        public boolean registerNoisyReceiver(Runnable onBecomingNoisy) {
            registerNoisyCount++;
            noisyReceiverRegistered = true;
            return true;
        }

        @Override
        public void unregisterNoisyReceiver() {
            unregisterNoisyCount++;
            noisyReceiverRegistered = false;
        }

        @Override
        public WhiteNoisePlayer.PlayerHandle createPlayer(String assetPath, Runnable onError) {
            activePlayer = new FakePlayer();
            lastErrorCallback = onError;
            return activePlayer;
        }

        @Override public boolean isKeepAliveRunning() { return false; }
        @Override public void refreshKeepAliveForegroundType() {}
    }

    @Test
    public void playbackErrorReleasesPlayerUnregistersNoisyReceiverAndAbandonsAudioFocus() throws Exception {
        FakeAudioBackend backend = new FakeAudioBackend();
        WhiteNoisePlayer player = new WhiteNoisePlayer(backend);
        JSONObject activeFocus = new JSONObject().put("id", "f1").put("state", "running");
        JSONObject prefs = new JSONObject().put("whiteNoise", "rain").put("whiteNoiseVolume", 0.5);

        player.sync(activeFocus, prefs);
        assertNotNull(backend.activePlayer);
        assertTrue(backend.activePlayer.isPlaying());
        assertTrue(backend.audioFocusGranted);
        assertTrue(backend.noisyReceiverRegistered);
        assertEquals(1, backend.requestFocusCount);
        assertEquals(1, backend.registerNoisyCount);

        FakePlayer firstPlayer = backend.activePlayer;
        backend.lastErrorCallback.run();

        assertTrue(firstPlayer.released);
        assertFalse(firstPlayer.isPlaying());
        assertFalse(backend.noisyReceiverRegistered);
        assertFalse(backend.audioFocusGranted);
        assertEquals(1, backend.unregisterNoisyCount);
        assertEquals(1, backend.abandonFocusCount);

        // Next sync recovers cleanly and re-requests audio focus rather than assuming stale GAINED state.
        player.sync(activeFocus, prefs);
        assertEquals(2, backend.requestFocusCount);
        assertTrue(backend.audioFocusGranted);
        assertTrue(backend.noisyReceiverRegistered);
        assertTrue(backend.activePlayer.isPlaying());
    }
}
