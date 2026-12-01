package com.xiaomao.focus;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class AppUsageGuardTest {
    @Test
    public void resolvesEngineAcrossPersistentAndAccessibilityStates() {
        assertEquals(AppUsageGuard.ENGINE_NONE, AppUsageGuard.resolveEngine(false, false, false, false));
        assertEquals(AppUsageGuard.ENGINE_NONE, AppUsageGuard.resolveEngine(true, false, false, false));
        assertEquals(AppUsageGuard.ENGINE_NONE, AppUsageGuard.resolveEngine(false, true, false, false));
        assertEquals(AppUsageGuard.ENGINE_NONE, AppUsageGuard.resolveEngine(false, false, true, false));
        assertEquals(AppUsageGuard.ENGINE_USAGE_OVERLAY, AppUsageGuard.resolveEngine(true, true, false, false));
        assertEquals(AppUsageGuard.ENGINE_USAGE_OVERLAY, AppUsageGuard.resolveEngine(true, true, true, false));
        assertEquals(AppUsageGuard.ENGINE_ACCESSIBILITY, AppUsageGuard.resolveEngine(false, false, true, true));
        assertEquals(AppUsageGuard.ENGINE_ACCESSIBILITY, AppUsageGuard.resolveEngine(true, true, true, true));

        assertTrue(AppUsageGuard.canRestrictApps(true, true, false, false));
        assertFalse(AppUsageGuard.canRestrictApps(true, false, false, false));
    }

    @Test
    public void foregroundTrackerUpdatesOnNonTransientResumedEventsInTimestampOrder() {
        UsageAppMonitor.ForegroundTracker tracker = new UsageAppMonitor.ForegroundTracker();
        assertEquals("", tracker.currentPackage());

        tracker.seedFallback("com.example.reader", 100L);
        assertEquals("com.example.reader", tracker.currentPackage());

        // Ignores non-foreground events
        tracker.applyEvent(2, "com.example.video", "Main", 200L, false);
        assertEquals("com.example.reader", tracker.currentPackage());

        // Ignores transient overlays such as SystemUI / IME
        tracker.applyEvent(UsageAppMonitor.ForegroundTracker.FOREGROUND_EVENT, "com.android.systemui", "", 250L, true);
        assertEquals("com.example.reader", tracker.currentPackage());

        // Applies real foreground transition
        tracker.applyEvent(UsageAppMonitor.ForegroundTracker.FOREGROUND_EVENT, "com.example.video", "Player", 300L, false);
        assertEquals("com.example.video", tracker.currentPackage());
        assertEquals("Player", tracker.currentClass());

        // Ignores out-of-order older timestamps
        tracker.applyEvent(UsageAppMonitor.ForegroundTracker.FOREGROUND_EVENT, "com.example.stale", "Old", 290L, false);
        assertEquals("com.example.video", tracker.currentPackage());

        tracker.reset();
        assertEquals("", tracker.currentPackage());
        assertEquals(0L, tracker.lastEventTimestampMs());
    }

    @Test
    public void accessibilityOrUsageOverlaySatisfiesAppRestrictionReadiness() {
        assertEquals(AppUsageGuard.ENGINE_ACCESSIBILITY, AppUsageGuard.resolveEngine(true, false, true, true));
        assertTrue(AppUsageGuard.canRestrictApps(false, false, true, true));
        assertTrue(AppUsageGuard.canRestrictApps(true, true, false, false));
        assertFalse(AppUsageGuard.canRestrictApps(false, true, false, false));
    }

    @Test
    public void foregroundTrackerRecoversAfterBackwardWallClockJump() {
        UsageAppMonitor.ForegroundTracker tracker = new UsageAppMonitor.ForegroundTracker();
        tracker.applyEvent(UsageAppMonitor.ForegroundTracker.FOREGROUND_EVENT, "com.example.video", "Player", 1_000_000L, false);
        assertEquals("com.example.video", tracker.currentPackage());

        // Forward or steady wall clock does not reset the cursor
        assertFalse(tracker.resetIfClockMovedBackward(1_000_500L));
        assertEquals("com.example.video", tracker.currentPackage());

        // Backward wall-clock jump resets cursor so subsequent events at the earlier time are accepted
        assertTrue(tracker.resetIfClockMovedBackward(500_000L));
        assertEquals("", tracker.currentPackage());
        assertEquals(0L, tracker.lastEventTimestampMs());

        tracker.applyEvent(UsageAppMonitor.ForegroundTracker.FOREGROUND_EVENT, "com.example.browser", "Main", 500_100L, false);
        assertEquals("com.example.browser", tracker.currentPackage());
        assertEquals(500_100L, tracker.lastEventTimestampMs());
    }

    @Test
    public void monitorGateBlocksInFlightDispatchAfterStopOrRestart() {
        UsageAppMonitor.MonitorGate gate = new UsageAppMonitor.MonitorGate();
        long firstGen = gate.startSession();
        assertTrue(gate.isActive(firstGen));

        int[] dispatches = {0};
        assertTrue(gate.dispatchIfActive(firstGen, () -> dispatches[0]++));
        assertEquals(1, dispatches[0]);

        gate.stopSession();
        assertFalse(gate.isActive(firstGen));
        assertFalse(gate.dispatchIfActive(firstGen, () -> dispatches[0]++));
        assertEquals(1, dispatches[0]);

        long secondGen = gate.startSession();
        assertTrue(secondGen > firstGen);
        assertFalse(gate.dispatchIfActive(firstGen, () -> dispatches[0]++));
        assertTrue(gate.dispatchIfActive(secondGen, () -> dispatches[0]++));
        assertEquals(2, dispatches[0]);
    }
}
