package com.xiaomao.focus;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class FocusAccessibilityIdleAndCacheTest {
    @Before
    @After
    public void resetSessionHint() {
        FocusAccessibilityService.resetActiveSessionForTest();
        AndroidAntiCloseSystem.invalidateSystemSurfaceCache();
        FocusNavigation.invalidateLauncherCache();
    }

    @Test
    public void shortCircuitsWindowEventsWhenIdleWithoutTouchingStoreOrPackageManager() {
        AtomicInteger storeReads = new AtomicInteger(0);
        AtomicInteger contentChecks = new AtomicInteger(0);
        AtomicInteger stateChecks = new AtomicInteger(0);

        FocusAccessibilityService.EventSink sink = new FocusAccessibilityService.EventSink() {
            @Override
            public boolean readActiveSessionFromStore() {
                storeReads.incrementAndGet();
                return false;
            }

            @Override
            public void handleWindowContentChanged(String pkg) {
                contentChecks.incrementAndGet();
            }

            @Override
            public void handleWindowStateChanged(String pkg, String cls) {
                stateChecks.incrementAndGet();
            }
        };

        // Initially unknown: seeds once from store -> false, and short-circuits event
        assertFalse(FocusAccessibilityService.dispatchWindowEvent(
            FocusAccessibilityService.EVENT_WINDOW_STATE_CHANGED,
            "com.tencent.mm",
            "com.tencent.mm.ui.LauncherUI",
            sink
        ));
        assertEquals(1, storeReads.get());
        assertEquals(0, stateChecks.get());
        assertEquals(0, contentChecks.get());

        // Subsequent events while idle MUST short-circuit in memory with zero store reads
        assertFalse(FocusAccessibilityService.dispatchWindowEvent(
            FocusAccessibilityService.EVENT_WINDOW_STATE_CHANGED,
            "com.android.settings",
            "com.android.settings.SubSettings",
            sink
        ));
        assertFalse(FocusAccessibilityService.dispatchWindowEvent(
            FocusAccessibilityService.EVENT_WINDOW_CONTENT_CHANGED,
            "com.android.settings",
            "",
            sink
        ));
        assertEquals(1, storeReads.get());
        assertEquals(0, stateChecks.get());
        assertEquals(0, contentChecks.get());

        // Once session becomes active, events dispatch normally without re-reading store
        FocusAccessibilityService.setActiveSession(true);
        assertTrue(FocusAccessibilityService.dispatchWindowEvent(
            FocusAccessibilityService.EVENT_WINDOW_STATE_CHANGED,
            "com.tencent.mm",
            "com.tencent.mm.ui.LauncherUI",
            sink
        ));
        assertTrue(FocusAccessibilityService.dispatchWindowEvent(
            FocusAccessibilityService.EVENT_WINDOW_CONTENT_CHANGED,
            "com.android.settings",
            "",
            sink
        ));
        assertEquals(1, storeReads.get());
        assertEquals(1, stateChecks.get());
        assertEquals(1, contentChecks.get());

        // Irrelevant event types are ignored even while active
        assertFalse(FocusAccessibilityService.dispatchWindowEvent(
            9999,
            "com.tencent.mm",
            "",
            sink
        ));
        assertEquals(1, stateChecks.get());
        assertEquals(1, contentChecks.get());

        // Ending session immediately returns to idle short-circuit
        FocusAccessibilityService.setActiveSession(false);
        assertFalse(FocusAccessibilityService.dispatchWindowEvent(
            FocusAccessibilityService.EVENT_WINDOW_STATE_CHANGED,
            "com.tencent.mm",
            "com.tencent.mm.ui.LauncherUI",
            sink
        ));
        assertEquals(1, storeReads.get());
        assertEquals(1, stateChecks.get());
    }

    @Test
    public void cachesSystemSurfacePackageResolutionWithinTtlAndInvalidatesOnDemand() {
        AndroidAntiCloseSystem.SystemSurfaceCache cache = new AndroidAntiCloseSystem.SystemSurfaceCache(60_000L);
        AtomicInteger pmQueries = new AtomicInteger(0);

        AndroidAntiCloseSystem.SystemPackageCheck checker = (ctx, pkg) -> {
            pmQueries.incrementAndGet();
            return "com.android.settings".equals(pkg);
        };

        assertTrue(cache.isSystemPackage(null, "com.android.settings", 1_000L, checker));
        assertTrue(cache.isSystemPackage(null, "com.android.settings", 10_000L, checker));
        assertTrue(cache.isSystemPackage(null, "com.android.settings", 60_999L, checker));
        assertEquals(1, pmQueries.get());

        assertFalse(cache.isSystemPackage(null, "com.example.fake", 15_000L, checker));
        assertFalse(cache.isSystemPackage(null, "com.example.fake", 20_000L, checker));
        assertEquals(2, pmQueries.get());

        // After TTL expires, re-queries
        assertTrue(cache.isSystemPackage(null, "com.android.settings", 61_000L, checker));
        assertEquals(3, pmQueries.get());

        // Manual invalidation forces fresh lookup
        cache.invalidate();
        assertTrue(cache.isSystemPackage(null, "com.android.settings", 61_500L, checker));
        assertEquals(4, pmQueries.get());
    }

    @Test
    public void cachesLauncherResolutionWithinTtlAndInvalidatesOnDemand() {
        FocusNavigation.LauncherCache cache = new FocusNavigation.LauncherCache(30_000L);
        AtomicInteger pmQueries = new AtomicInteger(0);

        FocusNavigation.LauncherResolver resolver = () -> {
            pmQueries.incrementAndGet();
            return new HashSet<>(Arrays.asList("com.android.launcher3", "com.miui.home"));
        };

        Set<String> first = cache.getLaunchers(1_000L, resolver);
        Set<String> second = cache.getLaunchers(15_000L, resolver);
        Set<String> third = cache.getLaunchers(30_999L, resolver);

        assertEquals(1, pmQueries.get());
        assertEquals(first, second);
        assertEquals(first, third);
        assertTrue(first.contains("com.miui.home"));

        // Expired TTL triggers fresh resolution
        Set<String> fourth = cache.getLaunchers(31_000L, resolver);
        assertEquals(2, pmQueries.get());
        assertEquals(Collections.unmodifiableSet(new HashSet<>(Arrays.asList("com.android.launcher3", "com.miui.home"))), fourth);

        // Invalidation triggers fresh resolution
        cache.invalidate();
        cache.getLaunchers(31_500L, resolver);
        assertEquals(3, pmQueries.get());
    }
}
