package com.xiaomao.focus;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class LockEngineClockJumpTest {
    private static final class MemoryLockStore implements LockEngine.Store {
        final Map<String, JSONObject> docs = new HashMap<>();

        @Override
        public JSONObject read(String key) throws JSONException {
            JSONObject value = docs.get(key);
            return value == null ? null : new JSONObject(value.toString());
        }

        @Override
        public void write(String key, JSONObject value) {
            if (value == null) docs.remove(key);
            else {
                try {
                    docs.put(key, new JSONObject(value.toString()));
                } catch (JSONException e) {
                    throw new RuntimeException(e);
                }
            }
        }

        @Override
        public void finishLock(JSONObject record) throws JSONException {
            JSONObject history = read("lockHistory");
            JSONArray previous = history == null ? new JSONArray() : history.getJSONArray("records");
            JSONArray records = new JSONArray().put(record);
            for (int i = 0; i < previous.length(); i++) {
                records.put(previous.getJSONObject(i));
            }
            write("lockHistory", new JSONObject().put("records", records));
            write("active", null);
        }
    }

    private static final class FakeClock implements SessionClock {
        long epoch = 1_700_000_000_000L;
        long mono = 50_000L;
        int boot = 1;

        @Override public long epoch() { return epoch; }
        @Override public long mono() { return mono; }
        @Override public int boot() { return boot; }
    }

    private static final class RecordingEffects implements LockEngine.SideEffects {
        int scheduleCount = 0;
        JSONObject lastScheduledSession = null;

        @Override
        public void scheduleFocus(JSONObject session) {
            scheduleCount++;
            try {
                lastScheduledSession = session == null ? null : new JSONObject(session.toString());
            } catch (JSONException e) {
                throw new RuntimeException(e);
            }
        }

        @Override public void showFocus(JSONObject session, long elapsedMs) {}
        @Override public void cancelFocus() {}
        @Override public void showLockFinished(JSONObject session) {}
    }

    @Test
    public void lockEngineReschedulesStrictLockAlarmUsingMonotonicRemainingOnClockJumpsAndReconcile() throws Exception {
        MemoryLockStore store = new MemoryLockStore();
        FakeClock clock = new FakeClock();
        RecordingEffects effects = new RecordingEffects();
        LockEngine engine = new LockEngine(store, clock, effects);

        JSONObject config = new JSONObject()
            .put("id", "lock-1")
            .put("name", "自习室锁机")
            .put("minutes", 30L)
            .put("strict", true);
        JSONObject session = engine.create(config);
        engine.start(session);
        assertEquals(1, effects.scheduleCount);

        // Normal read does not reschedule
        clock.mono += 2_000L;
        clock.epoch += 2_000L;
        engine.action("read", false);
        assertEquals(1, effects.scheduleCount);

        // Premature alarm / reconcile after +40m wall-clock jump (only 5m monotonic elapsed)
        clock.mono += 298_000L; // 300_000ms total
        clock.epoch += 2_400_000L;
        JSONObject afterReconcile = engine.action("reconcile", false);
        assertFalse(afterReconcile.isNull("session"));
        assertEquals(1_500_000L, afterReconcile.getLong("remainingMs"));
        assertEquals(2, effects.scheduleCount);
        assertEquals(1_500_000L, Reminders.remainingCountdownMs(effects.lastScheduledSession, clock.mono()));

        // Backward wall-clock jump detected on read
        clock.mono += 60_000L; // 360_000ms total (24m remaining)
        clock.epoch -= 3_600_000L;
        JSONObject afterBackJump = engine.action("read", false);
        assertEquals(1_440_000L, afterBackJump.getLong("remainingMs"));
        assertEquals(3, effects.scheduleCount);
        assertEquals(1_440_000L, Reminders.remainingCountdownMs(effects.lastScheduledSession, clock.mono()));
    }

    @Test
    public void reminderReceiverRoutesFocusAlarmToReconcileAction() throws Exception {
        List<String> actions = new ArrayList<>();
        assertTrue(ReminderReceiver.handleFocusAlarm(actions::add, Reminders.FOCUS_ACTION));
        assertFalse(ReminderReceiver.handleFocusAlarm(actions::add, "com.xiaomao.focus.OTHER"));
        assertEquals(1, actions.size());
        assertEquals("reconcile", actions.get(0));
    }
}
