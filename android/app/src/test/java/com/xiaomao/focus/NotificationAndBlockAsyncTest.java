package com.xiaomao.focus;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

public class NotificationAndBlockAsyncTest {
    private static final class RecordingExecutor implements Executor {
        final List<Runnable> queue = new ArrayList<>();

        @Override
        public void execute(Runnable command) {
            queue.add(command);
        }

        void drain() {
            while (!queue.isEmpty()) {
                List<Runnable> batch = new ArrayList<>(queue);
                queue.clear();
                for (Runnable r : batch) {
                    r.run();
                }
            }
        }
    }

    @Test
    public void notificationListenerSubmitsLeaseRenewalPostedAndRemovedOffCallerThread() {
        RecordingExecutor io = new RecordingExecutor();
        AtomicInteger synced = new AtomicInteger(0);
        AtomicInteger posted = new AtomicInteger(0);
        AtomicInteger removed = new AtomicInteger(0);
        AtomicInteger clearedErrors = new AtomicInteger(0);
        AtomicReference<String> recordedError = new AtomicReference<>();

        FocusNotificationListener.SyncTarget target = new FocusNotificationListener.SyncTarget() {
            @Override
            public void onPosted(NotificationSystem.Notice notice) {
                posted.incrementAndGet();
            }

            @Override
            public void onRemoved(String key, boolean snoozed, boolean clicked) {
                removed.incrementAndGet();
            }

            @Override
            public void onSynchronize() {
                synced.incrementAndGet();
            }

            @Override
            public void clearHealthError() {
                clearedErrors.incrementAndGet();
            }

            @Override
            public void recordHealthError(String errorClassName) {
                recordedError.set(errorClassName);
            }
        };

        // 1. Lease renewal / connect sync does not execute on caller thread
        FocusNotificationListener.submitSync(io, null, null, false, false, target);
        assertEquals(0, synced.get());
        assertEquals(1, io.queue.size());
        io.drain();
        assertEquals(1, synced.get());
        assertEquals(1, clearedErrors.get());

        // 2. Notification posted does not execute on caller thread
        NotificationSystem.Notice notice = new NotificationSystem.Notice("k1", "com.tencent.mm", 1001, "g1", false, 1000L);
        FocusNotificationListener.submitSync(io, notice, null, false, false, target);
        assertEquals(0, posted.get());
        assertEquals(1, io.queue.size());
        io.drain();
        assertEquals(1, posted.get());
        assertEquals(2, clearedErrors.get());

        // 3. Notification removed does not execute on caller thread
        FocusNotificationListener.submitSync(io, null, "k1", false, true, target);
        assertEquals(0, removed.get());
        assertEquals(1, io.queue.size());
        io.drain();
        assertEquals(1, removed.get());
        assertEquals(3, clearedErrors.get());

        // 4. Exceptions record class name without crashing
        FocusNotificationListener.SyncTarget failingTarget = new FocusNotificationListener.SyncTarget() {
            @Override public void onPosted(NotificationSystem.Notice n) { throw new IllegalStateException("boom"); }
            @Override public void onRemoved(String k, boolean s, boolean c) {}
            @Override public void onSynchronize() {}
            @Override public void clearHealthError() { clearedErrors.incrementAndGet(); }
            @Override public void recordHealthError(String errorClassName) { recordedError.set(errorClassName); }
        };
        FocusNotificationListener.submitSync(io, notice, null, false, false, failingTarget);
        io.drain();
        assertEquals("IllegalStateException", recordedError.get());
        assertEquals(3, clearedErrors.get());
    }

    @Test
    public void focusBlockActivityRefreshRunsStorageAndPmOffMainThreadAndDropsStaleGen() throws Exception {
        RecordingExecutor io = new RecordingExecutor();
        RecordingExecutor ui = new RecordingExecutor();
        AtomicLong activeGen = new AtomicLong(1L);
        AtomicInteger backendCalls = new AtomicInteger(0);
        AtomicReference<FocusBlockActivity.RenderState> rendered = new AtomicReference<>();

        JSONObject session = new JSONObject()
            .put("id", "s1")
            .put("title", "高数复习")
            .put("mode", "countdown")
            .put("state", "running")
            .put("targetMs", 1_500_000L)
            .put("strictMode", false)
            .put("protection", new JSONObject().put("study", true).put("applicationsWithdrawn", false))
            .put("temporaryAccess", new JSONObject().put("used", 1).put("remainingUses", 2).put("remainingMs", 0L));
        JSONObject observation = new JSONObject()
            .put("owner", "focus")
            .put("needsReconcile", false)
            .put("focus", new JSONObject().put("session", session).put("elapsedMs", 300_000L));

        FocusBlockActivity.BlockBackend backend = new FocusBlockActivity.BlockBackend() {
            @Override
            public JSONObject observeSessionState() {
                backendCalls.incrementAndGet();
                return observation;
            }

            @Override
            public boolean shouldBlock(JSONObject obs, String pkg) {
                backendCalls.incrementAndGet();
                return true;
            }

            @Override
            public String resolveAppLabel(String pkg) {
                backendCalls.incrementAndGet();
                return "微信";
            }

            @Override
            public JSONObject grantTemporaryAccess(JSONObject request) {
                return new JSONObject();
            }
        };

        FocusBlockActivity.refreshAsync(io, ui::execute, 1L, activeGen::get, "com.tencent.mm", backend, rendered::set);
        // Nothing executed synchronously on caller thread
        assertEquals(0, backendCalls.get());
        assertEquals(1, io.queue.size());
        assertEquals(0, ui.queue.size());

        io.drain();
        assertEquals(3, backendCalls.get());
        assertEquals(1, ui.queue.size());
        assertEquals(null, rendered.get());

        ui.drain();
        FocusBlockActivity.RenderState state = rendered.get();
        assertNotNull(state);
        assertFalse(state.shouldFinish);
        assertEquals("s1", state.sessionId);
        assertEquals("高数复习", state.title);
        assertEquals("20:00", state.clockText);
        assertTrue(state.showTemporary);
        assertTrue(state.temporaryEnabled);
        assertEquals("微信", state.blockedLabel);
        assertEquals(2, state.remainingUses);

        // Stale generation is discarded before posting UI update
        rendered.set(null);
        FocusBlockActivity.refreshAsync(io, ui::execute, 1L, activeGen::get, "com.tencent.mm", backend, rendered::set);
        activeGen.set(2L);
        io.drain();
        ui.drain();
        assertEquals(null, rendered.get());
    }

    @Test
    public void focusBlockActivityGrantRunsOffMainThreadAndSurfacesOutcome() throws Exception {
        RecordingExecutor io = new RecordingExecutor();
        RecordingExecutor ui = new RecordingExecutor();
        AtomicInteger grantCalls = new AtomicInteger(0);
        AtomicReference<FocusBlockActivity.GrantOutcome> outcome = new AtomicReference<>();

        FocusBlockActivity.BlockBackend backend = new FocusBlockActivity.BlockBackend() {
            @Override public JSONObject observeSessionState() { return new JSONObject(); }
            @Override public boolean shouldBlock(JSONObject obs, String pkg) { return true; }
            @Override public String resolveAppLabel(String pkg) { return "哔哩哔哩"; }
            @Override
            public JSONObject grantTemporaryAccess(JSONObject request) throws Exception {
                grantCalls.incrementAndGet();
                return new JSONObject()
                    .put("status", "confirmation-required")
                    .put("state", new JSONObject().put("targetLabel", "微信"));
            }
        };

        FocusBlockActivity.grantAsync(io, ui::execute, "s1", "tv.danmaku.bili", 3, "req-1", false, backend, outcome::set);
        assertEquals(0, grantCalls.get());
        assertEquals(1, io.queue.size());

        io.drain();
        assertEquals(1, grantCalls.get());
        assertEquals(1, ui.queue.size());
        assertEquals(null, outcome.get());

        ui.drain();
        FocusBlockActivity.GrantOutcome result = outcome.get();
        assertNotNull(result);
        assertEquals("confirmation-required", result.status);
        assertEquals("微信", result.currentTargetLabel);
        assertEquals("哔哩哔哩", result.requestedTargetLabel);
    }
}
