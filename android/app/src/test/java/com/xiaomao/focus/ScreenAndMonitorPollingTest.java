package com.xiaomao.focus;

import org.junit.Test;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class ScreenAndMonitorPollingTest {
    @Test
    public void keepAliveWatchdogOnlySchedulesWhenRunningActiveAndScreenInteractive() {
        assertTrue(FocusKeepAliveService.shouldScheduleWatchdog(true, true, true));
        assertFalse(FocusKeepAliveService.shouldScheduleWatchdog(true, true, false));
        assertFalse(FocusKeepAliveService.shouldScheduleWatchdog(true, false, true));
        assertFalse(FocusKeepAliveService.shouldScheduleWatchdog(false, true, true));
    }

    @Test
    public void usageAppMonitorPausesOnAccessibilityOrScreenOffAndResumesViaEvent() {
        assertEquals(
            UsageAppMonitor.PollDirective.STOPPED,
            UsageAppMonitor.resolvePollDirective(false, false, true, false)
        );
        assertEquals(
            UsageAppMonitor.PollDirective.PAUSE_ACCESSIBILITY,
            UsageAppMonitor.resolvePollDirective(true, true, true, false)
        );
        assertEquals(
            UsageAppMonitor.PollDirective.PAUSE_SCREEN_OFF,
            UsageAppMonitor.resolvePollDirective(true, false, false, false)
        );
        assertEquals(
            UsageAppMonitor.PollDirective.PAUSE_KEYGUARD,
            UsageAppMonitor.resolvePollDirective(true, false, true, true)
        );
        assertEquals(
            UsageAppMonitor.PollDirective.POLL_ACTIVE,
            UsageAppMonitor.resolvePollDirective(true, false, true, false)
        );

        AtomicInteger scheduled = new AtomicInteger(0);
        AtomicInteger cancelled = new AtomicInteger(0);
        UsageAppMonitor.PollScheduler scheduler = new UsageAppMonitor.PollScheduler() {
            @Override
            public void postImmediate() {
                scheduled.incrementAndGet();
            }

            @Override
            public void cancelPending() {
                cancelled.incrementAndGet();
            }
        };

        // Accessibility connects -> pauses polling without scheduling 1s idle spin
        UsageAppMonitor.handleAccessibilityStateChange(true, true, true, false, scheduler);
        assertEquals(1, cancelled.get());
        assertEquals(0, scheduled.get());

        // Accessibility disconnects while interactive & unlocked -> immediately resumes polling
        UsageAppMonitor.handleAccessibilityStateChange(true, false, true, false, scheduler);
        assertEquals(1, scheduled.get());

        // Screen turns off -> cancels pending polling
        UsageAppMonitor.handleScreenStateChange(true, false, false, false, scheduler);
        assertEquals(2, cancelled.get());
        assertEquals(1, scheduled.get());

        // Screen turns on while keyguard is still locked -> stays paused
        UsageAppMonitor.handleScreenStateChange(true, false, true, true, scheduler);
        assertEquals(1, scheduled.get());

        // User unlocks -> immediately resumes polling
        UsageAppMonitor.handleScreenStateChange(true, false, true, false, scheduler);
        assertEquals(2, scheduled.get());

        // If accessibility is connected when user unlocks, usage monitor stays paused
        UsageAppMonitor.handleScreenStateChange(true, true, true, false, scheduler);
        assertEquals(2, scheduled.get());
    }

    @Test
    public void overlayTickLoopPausesWhenScreenOffOrKeyguardLockedAndReleasesTickToken() {
        assertTrue(FocusBlockOverlay.shouldContinueTick(true, true, true, true, false));
        assertFalse(FocusBlockOverlay.shouldContinueTick(true, true, true, false, false));
        assertFalse(FocusBlockOverlay.shouldContinueTick(true, true, true, true, true));
        assertFalse(FocusBlockOverlay.shouldContinueTick(true, false, true, true, false));
        assertFalse(FocusBlockOverlay.shouldContinueTick(false, true, true, true, false));

        FocusBlockOverlay.LifecycleGate gate = new FocusBlockOverlay.LifecycleGate();
        long tick1 = gate.tryAcquireTick();
        assertTrue(tick1 > 0L);
        assertTrue(gate.isCurrentTick(tick1));

        // Pausing on screen off invalidates tick so a fresh tick can be acquired on screen on
        gate.invalidateTickOnly();
        assertFalse(gate.isCurrentTick(tick1));

        long tick2 = gate.tryAcquireTick();
        assertTrue(tick2 > tick1);
        assertTrue(gate.isCurrentTick(tick2));
    }
}
