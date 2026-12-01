package com.xiaomao.focus;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONObject;

public class FocusAccessibilityService extends AccessibilityService {
    static final int SESSION_UNKNOWN = -1;
    static final int SESSION_INACTIVE = 0;
    static final int SESSION_ACTIVE = 1;
    static final int EVENT_WINDOW_STATE_CHANGED = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED;
    static final int EVENT_WINDOW_CONTENT_CHANGED = AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED;

    interface EventSink {
        boolean readActiveSessionFromStore();
        void handleWindowContentChanged(String pkg);
        void handleWindowStateChanged(String pkg, String cls);
    }

    private static volatile boolean running;
    private static volatile FocusAccessibilityService instance;
    private static volatile int activeSessionHint = SESSION_UNKNOWN;
    private final Handler expiry = new Handler(Looper.getMainLooper());
    private final Handler pullbackHandler = new Handler(Looper.getMainLooper());
    private Runnable pullbackPulseTask;
    private FocusControl cachedControl;
    private AndroidAntiCloseSystem cachedAntiClose;

    static void setActiveSession(boolean active) {
        activeSessionHint = active ? SESSION_ACTIVE : SESSION_INACTIVE;
    }

    static void resetActiveSessionForTest() {
        activeSessionHint = SESSION_UNKNOWN;
    }

    static boolean isSessionKnownIdle() {
        return activeSessionHint == SESSION_INACTIVE;
    }

    static boolean dispatchWindowEvent(int eventType, String pkg, String cls, EventSink sink) {
        if (sink == null || pkg == null || pkg.isEmpty()) return false;
        if (eventType != EVENT_WINDOW_STATE_CHANGED && eventType != EVENT_WINDOW_CONTENT_CHANGED) return false;
        int hint = activeSessionHint;
        if (hint == SESSION_INACTIVE) return false;
        if (hint == SESSION_UNKNOWN) {
            boolean active = sink.readActiveSessionFromStore();
            setActiveSession(active);
            if (!active) return false;
        }
        if (eventType == EVENT_WINDOW_CONTENT_CHANGED) {
            sink.handleWindowContentChanged(pkg);
            return true;
        }
        sink.handleWindowStateChanged(pkg, cls == null ? "" : cls);
        return true;
    }

    private FocusControl control() {
        FocusControl existing = cachedControl;
        if (existing == null) {
            existing = new FocusControl(this);
            cachedControl = existing;
        }
        return existing;
    }

    private AndroidAntiCloseSystem antiCloseSystem() {
        AndroidAntiCloseSystem existing = cachedAntiClose;
        if (existing == null) {
            existing = new AndroidAntiCloseSystem(this, null);
            cachedAntiClose = existing;
        }
        return existing;
    }

    static Context serviceContext() {
        FocusAccessibilityService service = instance;
        return (service != null && running) ? service : null;
    }

    static void cancelPullbackPulse() {
        FocusAccessibilityService service = instance;
        if (service == null) return;
        Runnable task = service.pullbackPulseTask;
        if (task != null) {
            service.pullbackHandler.removeCallbacks(task);
            service.pullbackPulseTask = null;
        }
    }

    @Override
    protected boolean onKeyEvent(android.view.KeyEvent event) {
        if (event == null || !running) return super.onKeyEvent(event);
        int keyCode = event.getKeyCode();
        if (FocusBlockOverlay.shouldInterceptKeyFast(keyCode)) {
            return true;
        }
        return super.onKeyEvent(event);
    }
    private String foregroundPackage = "", foregroundClass = "";
    private String lastAppPackage = "", lastAppClass = "";
    private final Runnable enforce = () -> enforceForeground(false);
    static boolean connected() { return running; }
    static AccessibilityNodeInfo activeSystemRoot(String pkg) {
        FocusAccessibilityService service = instance;
        if (service == null || !running || !service.antiCloseSystem().systemSurface(pkg)) return null;
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        if (root != null && (root.getPackageName() == null || !pkg.contentEquals(root.getPackageName()))) { root.recycle(); return null; }
        return root;
    }
    static final String TARGET_RECENTS = "recents";
    static final String TARGET_ANTI_CLOSE = "anti_close";

    static String pullbackReason(String target) {
        if (TARGET_RECENTS.equals(target)) return "多任务切换";
        if (TARGET_ANTI_CLOSE.equals(target)) return "高危设置页";
        return "离开专注";
    }

    static boolean shouldPerformBackOnPullback(String target) {
        return TARGET_RECENTS.equals(target) || TARGET_ANTI_CLOSE.equals(target);
    }

    static boolean returnToFocus(Context context, String target) {
        FocusAccessibilityService service = instance;
        if (service == null || !running) return false;
        String reason = pullbackReason(target);
        try {
            JSONObject obs = service.control().observeSessionState();
            FocusBlockOverlay.showGuardPullback(service, obs, reason);
        } catch (Exception ignored) { }
        cancelPullbackPulse();
        // Overview may be a SystemUI overlay. BACK closes that surface before raising
        // the existing activity; Home is handled by raising our existing task directly.
        if (shouldPerformBackOnPullback(target)) {
            service.performGlobalAction(GLOBAL_ACTION_BACK);
        }
        service.startActivity(new Intent(service, MainActivity.class).putExtra("returnToFocus", true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_CLEAR_TOP));
        final int[] remaining = { 2 };
        Runnable pulse = new Runnable() {
            @Override
            public void run() {
                if (!running || remaining[0] <= 0) {
                    service.pullbackPulseTask = null;
                    return;
                }
                remaining[0]--;
                try {
                    JSONObject obs = service.control().observeSessionState();
                    if (ControlSession.from(obs) == null) {
                        service.pullbackPulseTask = null;
                        return;
                    }
                    FocusBlockOverlay.showGuardPullback(service, obs, reason);
                    service.startActivity(new Intent(service, MainActivity.class).putExtra("returnToFocus", true)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP
                            | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
                } catch (Exception ignored) { }
                service.pullbackHandler.postDelayed(this, 250L);
            }
        };
        service.pullbackPulseTask = pulse;
        service.pullbackHandler.postDelayed(pulse, 250L);
        return true;
    }
    private final BroadcastReceiver changes = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (intent == null) return;
            String action = intent.getAction();
            if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                FocusBlockOverlay.onScreenOff();
                UsageAppMonitor.onScreenOff();
            } else if (Intent.ACTION_SCREEN_ON.equals(action)) {
                UsageAppMonitor.onScreenActive();
                FocusBlockOverlay.onScreenActive(context);
            } else if (Intent.ACTION_USER_PRESENT.equals(action)) {
                UsageAppMonitor.onScreenActive();
                FocusBlockOverlay.onScreenActive(context);
                if (!isSessionKnownIdle()) {
                    enforceForeground(false);
                }
            } else {
                FocusProtection.invalidateNecessary();
            }
        }
    };
    @Override public void onCreate() {
        super.onCreate();
        IntentFilter filter = new IntentFilter(Intent.ACTION_INPUT_METHOD_CHANGED);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(changes, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(changes, filter);
    }
    @Override public void onConfigurationChanged(Configuration config) { super.onConfigurationChanged(config); FocusProtection.invalidateNecessary(); }
    @Override protected void onServiceConnected() {
        instance = this;
        running = true;
        FocusProtection.executionSucceeded();
        FocusProtection.invalidateNecessary();
        UsageAppMonitor.onAccessibilityStateChanged(true);
        try {
            boolean hasActive = LocalStore.get(this).read("active") != null;
            setActiveSession(hasActive);
            if (hasActive) {
                FocusKeepAliveService.ensureStarted(this);
                FocusNotificationListener.rebindIfAuthorized(this);
            }
        } catch (Exception ignored) { }
    }
    @Override public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        try {
            if (LocalStore.get(this).read("active") != null) {
                Reminders.scheduleKeepAliveRevive(this, 500L);
            }
        } catch (Exception ignored) { }
    }
    @Override public boolean onUnbind(Intent intent) {
        expiry.removeCallbacks(enforce); cancelPullbackPulse(); instance = null; running = false;
        UsageAppMonitor.onAccessibilityStateChanged(false);
        FocusBlockOverlay.onAccessibilityDisconnected(this);
        handleAccessibilityRevokedOnUnbind(getApplicationContext());
        // Return false so Android invokes onServiceConnected() on subsequent rebinds
        // rather than calling onRebind() and leaving running/instance uninitialized.
        return super.onUnbind(intent);
    }
    @Override public void onDestroy() {
        expiry.removeCallbacks(enforce);
        cancelPullbackPulse();
        instance = null;
        running = false;
        cachedControl = null;
        cachedAntiClose = null;
        UsageAppMonitor.onAccessibilityStateChanged(false);
        FocusBlockOverlay.onAccessibilityDisconnected(this);
        try { unregisterReceiver(changes); } catch (IllegalArgumentException ignored) { }
        super.onDestroy();
    }

    private static void handleAccessibilityRevokedOnUnbind(Context app) {
        if (app == null) return;
        new Thread(() -> {
            try {
                android.os.SystemClock.sleep(200L);
                if (LocalStore.get(app).read("active") != null && !FocusProtection.authorized(app)) {
                    try {
                        new FocusControl(app).restoreLauncher();
                    } catch (Exception ignored) { }
                    Reminders.showAccessibilityRevoked(app);
                }
            } catch (Exception ignored) { }
        }, "cat-focus-a11y-unbind").start();
    }
    private final EventSink eventSink = new EventSink() {
        @Override
        public boolean readActiveSessionFromStore() {
            try {
                return LocalStore.get(FocusAccessibilityService.this).read("active") != null;
            } catch (Exception ignored) {
                return false;
            }
        }

        @Override
        public void handleWindowContentChanged(String pkg) {
            if (foregroundPackage.contentEquals(pkg) && AntiCloseWindow.candidateClass(foregroundClass)
                && antiCloseSystem().systemSurface(foregroundPackage)) {
                try {
                    control().antiCloseWindow(foregroundPackage, foregroundClass);
                } catch (Exception ignored) { }
            }
        }

        @Override
        public void handleWindowStateChanged(String pkg, String cls) {
            foregroundPackage = pkg;
            foregroundClass = cls;
            if (!FocusProtection.isTransientOverlayPackage(FocusAccessibilityService.this, foregroundPackage)) {
                lastAppPackage = foregroundPackage;
                lastAppClass = foregroundClass;
            }
            enforceForeground(true);
        }
    };

    @Override public void onInterrupt() { }
    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || isSessionKnownIdle()) return;
        int eventType = event.getEventType();
        if (eventType != EVENT_WINDOW_STATE_CHANGED && eventType != EVENT_WINDOW_CONTENT_CHANGED) return;
        CharSequence pkgSeq = event.getPackageName();
        if (pkgSeq == null) return;
        CharSequence clsSeq = event.getClassName();
        dispatchWindowEvent(eventType, pkgSeq.toString(), clsSeq == null ? "" : clsSeq.toString(), eventSink);
    }
    static String resolveTargetPackage(String eventPackage, String lastAppPackage, String activeWindowPackage,
            boolean fromEvent, boolean eventTransient, boolean activeTransient) {
        if (fromEvent) {
            if (!eventTransient) return eventPackage;
            if (!activeWindowPackage.isEmpty() && !activeTransient) return activeWindowPackage;
            return eventPackage;
        }
        if (!activeWindowPackage.isEmpty() && !activeTransient) return activeWindowPackage;
        if (!lastAppPackage.isEmpty()) return lastAppPackage;
        return eventPackage;
    }
    private String activeWindowPackage() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return "";
        try {
            CharSequence pkg = root.getPackageName();
            return pkg == null ? "" : pkg.toString();
        } finally {
            root.recycle();
        }
    }
    private boolean isInteractiveUnlocked() {
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (power != null && !power.isInteractive()) return false;
        KeyguardManager keyguard = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard == null || !keyguard.isKeyguardLocked();
    }
    private void enforceForeground(boolean fromEvent) {
        expiry.removeCallbacks(enforce);
        try {
            boolean[] handledByGuard = new boolean[1];
            JSONObject observation = control().observeForAccessibility(fromEvent, foregroundPackage, foregroundClass, handledByGuard);
            if (handledByGuard[0]) return;
            String owner = observation.optString("owner");
            JSONObject session = ControlSession.from(observation);
            boolean needsReconcile = observation.optBoolean("needsReconcile");
            boolean hasActive = ("focus".equals(owner) || "lock".equals(owner)) && !needsReconcile && session != null;
            if (!hasActive) {
                if (session == null && !needsReconcile) {
                    setActiveSession(false);
                }
                FocusBlockOverlay.dismiss();
                return;
            }
            JSONObject protection = session.optJSONObject("protection");
            boolean studyActive = protection != null && protection.optBoolean("study") && !protection.optBoolean("applicationsWithdrawn");
            JSONObject grant = session.optJSONObject("temporaryAccess");
            boolean grantActive = grant != null && grant.optLong("remainingMs") > 0;
            if (grantActive)
                expiry.postDelayed(enforce, Math.min(1000, grant.optLong("remainingMs")) + 20);
            String activePkg = activeWindowPackage();
            boolean activeTransient = FocusProtection.isTransientOverlayPackage(this, activePkg);
            if (!activePkg.isEmpty() && !activeTransient) {
                if (!activePkg.equals(lastAppPackage)) lastAppClass = activePkg.equals(foregroundPackage) ? foregroundClass : "";
                lastAppPackage = activePkg;
            }
            boolean eventTransient = FocusProtection.isTransientOverlayPackage(this, foregroundPackage);
            String targetPackage = resolveTargetPackage(foregroundPackage, lastAppPackage, activePkg, fromEvent, eventTransient, activeTransient);
            String targetClass = targetPackage.equals(foregroundPackage) ? foregroundClass
                : targetPackage.equals(lastAppPackage) ? lastAppClass : "";
            if (getPackageName().equals(targetPackage)) {
                FocusBlockOverlay.showForSession(this, observation);
                return;
            }
            // If MainActivity itself is still foreground/resumed, ignore floating widgets (e.g. call bubbles/sidebars)
            // so background bubbles cannot dismiss the active focus overlay or trigger false blocking.
            if (FocusBlockOverlay.isMainForeground()) {
                return;
            }
            if (FocusProtection.isWhitelistedExternalApp(this, observation, targetPackage) || FocusProtection.isInActiveCall(this)) {
                FocusBlockOverlay.onAllowedExternalForeground(targetPackage);
                return;
            }
            if (!studyActive) {
                if (!FocusProtection.isTransientOverlayPackage(this, targetPackage)) {
                    FocusBlockOverlay.onNormalFocusExternalWindow(targetPackage);
                }
                return;
            }
            if (!grantActive && activeTransient && "com.android.systemui".equals(activePkg)) {
                if (isInteractiveUnlocked() && !lastAppPackage.isEmpty()
                    && FocusProtection.shouldBlock(this, observation, lastAppPackage, lastAppClass))
                    expiry.postDelayed(enforce, 500);
                return;
            }
            if (!FocusProtection.shouldBlock(this, observation, targetPackage, targetClass)) return;
            if (FocusBlockOverlay.canAttachOverlay(this)) {
                FocusBlockOverlay.show(this, observation, targetPackage);
                FocusProtection.executionSucceeded();
                return;
            }
            startActivity(new Intent(this, FocusBlockActivity.class).putExtra(FocusBlockActivity.TARGET_PACKAGE, targetPackage)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP));
            FocusProtection.executionSucceeded();
        } catch (Exception error) {
            FocusProtection.executionFailed(error);
            // A failed observation never traps the user with a stale cached session.
        }
    }
}
