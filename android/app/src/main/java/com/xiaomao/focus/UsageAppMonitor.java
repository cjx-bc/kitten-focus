package com.xiaomao.focus;

import android.app.KeyguardManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import android.os.SystemClock;
import org.json.JSONObject;
import java.util.List;

/**
 * Lightweight foreground-app monitor running only inside FocusKeepAliveService during active
 * study/lock sessions. Yields automatically when Accessibility is connected, and backs up with
 * UsageStatsManager + FocusBlockActivity/FocusBlockOverlay otherwise.
 */
final class UsageAppMonitor {
    private static final long ACTIVE_POLL_MS = 400L;
    private static final long IDLE_POLL_MS = 1000L;
    private static final long LAUNCH_DEBOUNCE_MS = 1200L;
    private static final long OVERLAY_FALLBACK_DELAY_MS = 380L;

    enum PollDirective {
        POLL_ACTIVE,
        PAUSE_ACCESSIBILITY,
        PAUSE_SCREEN_OFF,
        PAUSE_KEYGUARD,
        STOPPED
    }

    interface PollScheduler {
        void postImmediate();
        void cancelPending();
    }

    static PollDirective resolvePollDirective(
        boolean started,
        boolean accessibilityConnected,
        boolean interactive,
        boolean keyguardLocked
    ) {
        if (!started) return PollDirective.STOPPED;
        if (accessibilityConnected) return PollDirective.PAUSE_ACCESSIBILITY;
        if (!interactive) return PollDirective.PAUSE_SCREEN_OFF;
        if (keyguardLocked) return PollDirective.PAUSE_KEYGUARD;
        return PollDirective.POLL_ACTIVE;
    }

    static void handleAccessibilityStateChange(
        boolean started,
        boolean accessibilityConnected,
        boolean interactive,
        boolean keyguardLocked,
        PollScheduler scheduler
    ) {
        if (scheduler == null) return;
        if (resolvePollDirective(started, accessibilityConnected, interactive, keyguardLocked) == PollDirective.POLL_ACTIVE) {
            scheduler.postImmediate();
        } else {
            scheduler.cancelPending();
        }
    }

    static void handleScreenStateChange(
        boolean started,
        boolean accessibilityConnected,
        boolean interactive,
        boolean keyguardLocked,
        PollScheduler scheduler
    ) {
        if (scheduler == null) return;
        if (resolvePollDirective(started, accessibilityConnected, interactive, keyguardLocked) == PollDirective.POLL_ACTIVE) {
            scheduler.postImmediate();
        } else {
            scheduler.cancelPending();
        }
    }

    /** Pure event tracker isolated from Android framework dependencies for JVM unit testing. */
    static final class ForegroundTracker {
        static final int FOREGROUND_EVENT = 1; // UsageEvents.Event.MOVE_TO_FOREGROUND / ACTIVITY_RESUMED

        private String lastPackage = "";
        private String lastClass = "";
        private long lastEventTimestampMs;

        synchronized void reset() {
            lastPackage = "";
            lastClass = "";
            lastEventTimestampMs = 0L;
        }

        synchronized boolean resetIfClockMovedBackward(long nowMs) {
            if (lastEventTimestampMs > 0L && nowMs < lastEventTimestampMs) {
                reset();
                return true;
            }
            return false;
        }

        synchronized void applyEvent(int eventType, String pkg, String cls, long timestampMs, boolean transientPkg) {
            if (eventType != FOREGROUND_EVENT) return;
            if (pkg == null || pkg.isEmpty() || transientPkg) return;
            if (timestampMs < lastEventTimestampMs) return;
            lastPackage = pkg;
            lastClass = cls == null ? "" : cls;
            lastEventTimestampMs = timestampMs;
        }

        synchronized void seedFallback(String pkg, long timestampMs) {
            if (!lastPackage.isEmpty() || pkg == null || pkg.isEmpty()) return;
            lastPackage = pkg;
            lastClass = "";
            lastEventTimestampMs = Math.max(0L, timestampMs);
        }

        synchronized String currentPackage() {
            return lastPackage;
        }

        synchronized String currentClass() {
            return lastClass;
        }

        synchronized long lastEventTimestampMs() {
            return lastEventTimestampMs;
        }
    }

    static final class MonitorGate {
        private boolean started = false;
        private long generation = 0L;

        synchronized long startSession() {
            started = true;
            return ++generation;
        }

        synchronized long stopSession() {
            started = false;
            return ++generation;
        }

        synchronized boolean isStarted() {
            return started;
        }

        synchronized long currentGeneration() {
            return generation;
        }

        synchronized boolean isActive(long gen) {
            return started && generation == gen;
        }

        synchronized boolean dispatchIfActive(long gen, Runnable action) {
            if (!started || generation != gen) return false;
            if (action != null) action.run();
            return true;
        }
    }

    private static final ForegroundTracker TRACKER = new ForegroundTracker();
    private static final MonitorGate GATE = new MonitorGate();
    private static HandlerThread thread;
    private static Handler handler;
    private static Context appContext;
    private static String lastBlockedPkg = "";
    private static long lastBlockedMono;

    private static final Runnable TICK = UsageAppMonitor::runTick;

    private static final PollScheduler GATE_SCHEDULER = new PollScheduler() {
        @Override
        public void postImmediate() {
            if (handler != null) {
                handler.removeCallbacks(TICK);
                handler.post(TICK);
            }
        }

        @Override
        public void cancelPending() {
            if (handler != null) {
                handler.removeCallbacks(TICK);
            }
        }
    };

    private UsageAppMonitor() {}

    static void start(Context context) {
        if (context == null) return;
        synchronized (GATE) {
            appContext = context.getApplicationContext();
            if (thread == null) {
                thread = new HandlerThread("cat-focus-usage-monitor");
                thread.start();
                handler = new Handler(thread.getLooper());
            }
            if (!GATE.isStarted()) {
                GATE.startSession();
                TRACKER.reset();
                lastBlockedPkg = "";
                lastBlockedMono = 0L;
            }
            handler.removeCallbacks(TICK);
            if (resolvePollDirective(
                true,
                FocusAccessibilityService.connected(),
                isScreenInteractive(appContext),
                isKeyguardLocked(appContext)
            ) == PollDirective.POLL_ACTIVE) {
                handler.post(TICK);
            }
        }
    }

    static void onAccessibilityStateChanged(boolean connected) {
        synchronized (GATE) {
            if (!GATE.isStarted() || appContext == null) return;
            handleAccessibilityStateChange(
                true,
                connected,
                isScreenInteractive(appContext),
                isKeyguardLocked(appContext),
                GATE_SCHEDULER
            );
        }
    }

    static void onScreenOff() {
        synchronized (GATE) {
            if (!GATE.isStarted()) return;
            GATE_SCHEDULER.cancelPending();
        }
    }

    static void onScreenActive() {
        synchronized (GATE) {
            if (!GATE.isStarted() || appContext == null) return;
            handleScreenStateChange(
                true,
                FocusAccessibilityService.connected(),
                isScreenInteractive(appContext),
                isKeyguardLocked(appContext),
                GATE_SCHEDULER
            );
        }
    }

    static void stop() {
        synchronized (GATE) {
            GATE.stopSession();
            if (handler != null) {
                handler.removeCallbacksAndMessages(null);
                handler = null;
            }
            if (thread != null) {
                thread.quitSafely();
                thread = null;
            }
            appContext = null;
            TRACKER.reset();
            lastBlockedPkg = "";
            lastBlockedMono = 0L;
            FocusBlockOverlay.dismiss();
        }
    }

    private static void reschedule(long expectedGen, long delayMs) {
        synchronized (GATE) {
            if (!GATE.isActive(expectedGen) || handler == null) return;
            handler.removeCallbacks(TICK);
            handler.postDelayed(TICK, delayMs);
        }
    }

    static String overlayCleanupAction(boolean interactiveUnlocked, boolean usageReady, boolean hasSession, boolean studyActive) {
        if (!interactiveUnlocked) return "dismiss";
        if (!usageReady) return "keep";
        if (!hasSession) return "dismiss";
        if (!studyActive) return "dismiss_locked";
        return "monitor";
    }

    private static void runTick() {
        final long tickGen;
        final Context app;
        synchronized (GATE) {
            if (!GATE.isStarted() || appContext == null) return;
            tickGen = GATE.currentGeneration();
            app = appContext;
        }

        // Accessibility handles instant blocking + navigation/anti-close + key filtering when connected.
        // Pause polling until onAccessibilityStateChanged(false) notifies us.
        boolean interactive = isScreenInteractive(app);
        boolean keyguardLocked = isKeyguardLocked(app);
        PollDirective directive = resolvePollDirective(true, FocusAccessibilityService.connected(), interactive, keyguardLocked);
        if (directive == PollDirective.PAUSE_ACCESSIBILITY) {
            return;
        }
        if (directive == PollDirective.PAUSE_SCREEN_OFF || directive == PollDirective.PAUSE_KEYGUARD) {
            GATE.dispatchIfActive(tickGen, FocusBlockOverlay::dismiss);
            return;
        }

        boolean usageReady = AppUsageGuard.isReady(app);
        String preCheck = overlayCleanupAction(true, usageReady, true, true);
        if ("keep".equals(preCheck)) {
            reschedule(tickGen, IDLE_POLL_MS);
            return;
        }

        try {
            FocusControl control = new FocusControl(app);
            JSONObject observation = control.observeSessionState();
            if (!GATE.isActive(tickGen)) return;
            String owner = observation.optString("owner");
            JSONObject session = ControlSession.from(observation);
            JSONObject protection = session == null ? null : session.optJSONObject("protection");
            boolean hasSession = ("focus".equals(owner) || "lock".equals(owner))
                && !observation.optBoolean("needsReconcile")
                && session != null;
            boolean studyActive = hasSession
                && protection != null
                && protection.optBoolean("study")
                && !protection.optBoolean("applicationsWithdrawn");
            String action = overlayCleanupAction(true, true, hasSession, studyActive);
            if (!"monitor".equals(action)) {
                GATE.dispatchIfActive(tickGen, () -> {
                    lastBlockedPkg = "";
                    if ("dismiss".equals(action)) {
                        FocusBlockOverlay.dismiss();
                    } else {
                        FocusBlockOverlay.dismissIfLockedOrBlocked();
                    }
                });
                reschedule(tickGen, IDLE_POLL_MS);
                return;
            }

            pollForegroundPackage(app);
            if (!GATE.isActive(tickGen)) return;
            String targetPkg = TRACKER.currentPackage();
            String targetCls = TRACKER.currentClass();
            if (app.getPackageName().equals(targetPkg)) {
                GATE.dispatchIfActive(tickGen, () -> {
                    lastBlockedPkg = "";
                    FocusBlockOverlay.showForSession(app, observation);
                });
                reschedule(tickGen, ACTIVE_POLL_MS);
                return;
            }
            if (targetPkg.isEmpty() || !FocusProtection.shouldBlock(app, observation, targetPkg, targetCls)) {
                GATE.dispatchIfActive(tickGen, () -> {
                    if (!targetPkg.isEmpty() && !FocusProtection.isTransientOverlayPackage(app, targetPkg)) {
                        if (FocusProtection.isWhitelistedExternalApp(app, observation, targetPkg) || FocusProtection.isInActiveCall(app)) {
                            FocusBlockOverlay.onAllowedExternalForeground(targetPkg);
                        } else {
                            FocusBlockOverlay.dismiss();
                        }
                    }
                    if (!targetPkg.equals(lastBlockedPkg)) {
                        lastBlockedPkg = "";
                    }
                });
                reschedule(tickGen, ACTIVE_POLL_MS);
                return;
            }

            if (FocusBlockActivity.isVisible()) {
                GATE.dispatchIfActive(tickGen, FocusBlockOverlay::dismiss);
                reschedule(tickGen, ACTIVE_POLL_MS);
                return;
            }

            GATE.dispatchIfActive(tickGen, () -> {
                lastBlockedPkg = targetPkg;
                if (FocusBlockOverlay.canAttachOverlay(app)) {
                    FocusBlockOverlay.show(app, observation, targetPkg);
                    FocusProtection.executionSucceeded();
                    return;
                }

                long nowMono = SystemClock.elapsedRealtime();
                if (nowMono - lastBlockedMono >= LAUNCH_DEBOUNCE_MS) {
                    lastBlockedMono = nowMono;
                    try {
                        app.startActivity(
                            new Intent(app, FocusBlockActivity.class)
                                .putExtra(FocusBlockActivity.TARGET_PACKAGE, targetPkg)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP
                                    | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_ANIMATION)
                        );
                        FocusProtection.executionSucceeded();
                    } catch (RuntimeException error) {
                        FocusProtection.executionFailed(error);
                    }
                }
            });
            reschedule(tickGen, ACTIVE_POLL_MS);
        } catch (Exception error) {
            GATE.dispatchIfActive(tickGen, () -> FocusProtection.executionFailed(error));
            reschedule(tickGen, IDLE_POLL_MS);
        }
    }

    private static void pollForegroundPackage(Context app) {
        UsageStatsManager usm = (UsageStatsManager) app.getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return;
        long now = System.currentTimeMillis();
        TRACKER.resetIfClockMovedBackward(now);
        long prevTs = TRACKER.lastEventTimestampMs();
        long begin = prevTs > 0 ? Math.max(prevTs - 1000L, now - 10_000L) : now - 60_000L;
        if (begin > now) begin = Math.max(0L, now - 60_000L);
        UsageEvents events = usm.queryEvents(begin, now);
        if (events != null) {
            UsageEvents.Event event = new UsageEvents.Event();
            while (events.getNextEvent(event)) {
                int type = event.getEventType();
                boolean resumed = type == UsageEvents.Event.MOVE_TO_FOREGROUND
                    || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type == UsageEvents.Event.ACTIVITY_RESUMED);
                if (!resumed) continue;
                String pkg = event.getPackageName();
                boolean transientPkg = FocusProtection.isTransientOverlayPackage(app, pkg);
                TRACKER.applyEvent(ForegroundTracker.FOREGROUND_EVENT, pkg, event.getClassName(), event.getTimeStamp(), transientPkg);
            }
        }
        if (TRACKER.currentPackage().isEmpty()) {
            List<UsageStats> stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 6L * 3600_000L, now);
            if (stats != null) {
                String latestPkg = "";
                long latestUsed = 0L;
                for (UsageStats stat : stats) {
                    if (stat == null) continue;
                    String pkg = stat.getPackageName();
                    if (pkg == null || pkg.isEmpty() || FocusProtection.isTransientOverlayPackage(app, pkg)) continue;
                    long lastUsed = stat.getLastTimeUsed();
                    if (lastUsed > latestUsed) {
                        latestUsed = lastUsed;
                        latestPkg = pkg;
                    }
                }
                if (!latestPkg.isEmpty()) {
                    TRACKER.seedFallback(latestPkg, Math.min(latestUsed, now));
                }
            }
        }
    }

    private static boolean isScreenInteractive(Context context) {
        if (context == null) return false;
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return power == null || power.isInteractive();
    }

    private static boolean isKeyguardLocked(Context context) {
        if (context == null) return false;
        KeyguardManager keyguard = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard != null && keyguard.isKeyguardLocked();
    }
}
