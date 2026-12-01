package com.xiaomao.focus;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import static org.junit.Assert.*;

public class WallpaperProcessRecoveryTest {
    private static final class MemoryPreferences implements SharedPreferences {
        private final Map<String, Object> values = new HashMap<>();

        @Override public Map<String, ?> getAll() { return new HashMap<>(values); }
        @Override public String getString(String key, String defValue) {
            Object value = values.get(key);
            return value instanceof String ? (String) value : defValue;
        }
        @Override @SuppressWarnings("unchecked")
        public Set<String> getStringSet(String key, Set<String> defValues) {
            Object value = values.get(key);
            return value instanceof Set ? new HashSet<>((Set<String>) value) : defValues;
        }
        @Override public int getInt(String key, int defValue) {
            Object value = values.get(key);
            return value instanceof Integer ? (Integer) value : defValue;
        }
        @Override public long getLong(String key, long defValue) {
            Object value = values.get(key);
            return value instanceof Long ? (Long) value : defValue;
        }
        @Override public float getFloat(String key, float defValue) {
            Object value = values.get(key);
            return value instanceof Float ? (Float) value : defValue;
        }
        @Override public boolean getBoolean(String key, boolean defValue) {
            Object value = values.get(key);
            return value instanceof Boolean ? (Boolean) value : defValue;
        }
        @Override public boolean contains(String key) { return values.containsKey(key); }
        @Override public Editor edit() { return new MemoryEditor(); }
        @Override public void registerOnSharedPreferenceChangeListener(OnSharedPreferenceChangeListener listener) {}
        @Override public void unregisterOnSharedPreferenceChangeListener(OnSharedPreferenceChangeListener listener) {}

        private final class MemoryEditor implements Editor {
            private final Map<String, Object> staged = new HashMap<>();
            private final Set<String> removals = new HashSet<>();
            private boolean clearAll;

            @Override public Editor putString(String key, String value) { staged.put(key, value); removals.remove(key); return this; }
            @Override public Editor putStringSet(String key, Set<String> value) { staged.put(key, value == null ? null : new HashSet<>(value)); removals.remove(key); return this; }
            @Override public Editor putInt(String key, int value) { staged.put(key, value); removals.remove(key); return this; }
            @Override public Editor putLong(String key, long value) { staged.put(key, value); removals.remove(key); return this; }
            @Override public Editor putFloat(String key, float value) { staged.put(key, value); removals.remove(key); return this; }
            @Override public Editor putBoolean(String key, boolean value) { staged.put(key, value); removals.remove(key); return this; }
            @Override public Editor remove(String key) { removals.add(key); staged.remove(key); return this; }
            @Override public Editor clear() { clearAll = true; staged.clear(); removals.clear(); return this; }
            @Override public boolean commit() { apply(); return true; }
            @Override public void apply() {
                if (clearAll) values.clear();
                for (String key : removals) values.remove(key);
                values.putAll(staged);
            }
        }
    }

    private static final class FakeClock implements SessionClock {
        long mono = 10_000L;
        int boot = 1;
        @Override public long epoch() { return 1_794_729_600_000L + mono; }
        @Override public long mono() { return mono; }
        @Override public int boot() { return boot; }
    }

    private static final class FakeWallpaperSystem implements WallpaperSystem {
        String component = "";
        String lockComponent = "";
        int homeId = 10;
        int lockId = -1;
        String lastPickerTarget = "";
        String lastPickerToken = "";
        final Set<String> livePickers = new HashSet<>();

        @Override public boolean supported() { return true; }
        @Override public String ownComponent() { return "com.xiaomao.focus/com.xiaomao.focus.FocusWallpaperService"; }
        @Override public JSONObject current() throws Exception {
            return new JSONObject().put("homeId", homeId).put("lockId", lockId)
                .put("component", component).put("lockComponent", lockComponent);
        }
        @Override public void openPicker(String target, String pickerToken) {
            lastPickerTarget = target;
            lastPickerToken = pickerToken;
            livePickers.add(pickerToken);
        }
        @Override public boolean isPickerAlive(String pickerToken) {
            return pickerToken != null && livePickers.contains(pickerToken);
        }
        @Override public String importOriginal(String uri, boolean lock) { return lock ? "lock-original.image" : "home-original.image"; }
        @Override public boolean sourceAvailable(String source) { return source != null && !source.isEmpty(); }
        @Override public void restoreStatic(JSONObject original, String homeSource, String lockSource, boolean home, boolean lock) {
            if (lock) {
                lockComponent = "";
                lockId = original.optInt("lockId", -1) < 0 ? -1 : 21;
            }
            if (home) {
                component = "";
                homeId = 20;
            }
        }
    }

    private static JSONObject activeSession(String id, FakeClock clock) throws JSONException {
        return new JSONObject()
            .put("id", id)
            .put("bootId", clock.boot())
            .put("state", "running")
            .put("mode", "stopwatch")
            .put("elapsedMs", 0L)
            .put("anchorMono", clock.mono())
            .put("targetMs", 60_000L)
            .put("protection", new JSONObject().put("enhancements", new JSONArray().put(WallpaperProtection.KEY)));
    }

    @After
    public void cleanupTokens() {
        WallpaperConfirmationActivity.clearLivePickersForTest();
    }

    @Test
    public void stalePickerOpenAfterProcessDeathOrRebootUnblocksObserveRestorePrepareAndStart() throws Exception {
        MemoryPreferences prefs = new MemoryPreferences();
        FakeClock clock = new FakeClock();
        FakeWallpaperSystem system = new FakeWallpaperSystem();
        WallpaperProtection protection = new WallpaperProtection(prefs, clock, system);

        protection.importOriginal("content://home", false);
        protection.prepare(true, true);
        JSONObject round1 = activeSession("round-1", clock);
        protection.checkStart(round1);
        protection.synchronize(round1);

        assertTrue(protection.observe(round1).getBoolean("pickerOpen"));
        assertTrue(protection.observe(round1).getBoolean("recoveryPending"));

        // Simulate process death & reboot while system picker was open and user never picked own wallpaper.
        system.livePickers.clear();
        clock.boot++;
        WallpaperProtection restarted = new WallpaperProtection(prefs, clock, system);

        // 1. Observe reports pickerOpen == false instead of pretending picker is still open.
        JSONObject observed = restarted.observe(null);
        assertFalse(observed.getBoolean("pickerOpen"));
        assertFalse(observed.getBoolean("preview"));

        // 2. Restore settles pending duty instead of wedging on "系统选择器尚未返回".
        restarted.restore(null);
        JSONObject afterRestore = restarted.observe(null);
        assertFalse(afterRestore.getBoolean("pickerOpen"));
        assertFalse(afterRestore.getBoolean("recoveryPending"));

        // 3. Re-prepare and start a fresh round succeeds cleanly.
        restarted.prepare(true, true);
        JSONObject round2 = activeSession("round-2", clock);
        restarted.checkStart(round2);
    }

    @Test
    public void directPrepareAndCheckStartAutoRecoverWhenPickerDiedWithoutPriorRestore() throws Exception {
        MemoryPreferences prefs = new MemoryPreferences();
        FakeClock clock = new FakeClock();
        FakeWallpaperSystem system = new FakeWallpaperSystem();
        WallpaperProtection protection = new WallpaperProtection(prefs, clock, system);

        protection.importOriginal("content://home", false);
        protection.prepare(true, true);
        JSONObject round1 = activeSession("round-direct", clock);
        protection.checkStart(round1);
        protection.synchronize(round1);

        // Simulate process death (same boot, session no longer active) with stale pickerOpen=true.
        system.livePickers.clear();
        WallpaperProtection restarted = new WallpaperProtection(prefs, clock, system);

        // Directly calling prepare() or importOriginal() must auto-clear stale pickerOpen and settle.
        restarted.prepare(true, true);
        JSONObject round2 = activeSession("round-direct-2", clock);
        restarted.checkStart(round2);
        assertFalse(restarted.observe(null).getBoolean("recoveryPending"));
    }

    @Test
    public void stalePickerOpenWithLiveWallpaperStillAppliedAllowsRetryPickerAndManualConfirmation() throws Exception {
        MemoryPreferences prefs = new MemoryPreferences();
        FakeClock clock = new FakeClock();
        FakeWallpaperSystem system = new FakeWallpaperSystem();
        system.component = "original/.Live";
        WallpaperProtection protection = new WallpaperProtection(prefs, clock, system);

        protection.prepare(true, true);
        JSONObject round1 = activeSession("live-round", clock);
        protection.checkStart(round1);
        protection.synchronize(round1);

        // User selected our live wallpaper, then session ended and opened live-original restoration picker.
        system.component = system.ownComponent();
        system.homeId = 11;
        protection.pickerReturned(round1, system.lastPickerToken);
        assertTrue(protection.observe(round1).getBoolean("active"));

        protection.requestPicker(null, true);
        assertTrue(protection.observe(null).getBoolean("pickerOpen"));

        // Process dies while restoration picker is open.
        system.livePickers.clear();
        WallpaperProtection restarted = new WallpaperProtection(prefs, clock, system);

        // Can re-request restoration picker without hitting "请先完成或关闭当前系统壁纸选择器".
        restarted.requestPicker(null, true);
        assertTrue(restarted.observe(null).getBoolean("pickerOpen"));

        // Process dies again; user manually restores live wallpaper in system settings and confirms.
        system.livePickers.clear();
        system.component = "original/.Live";
        system.homeId = 12;
        WallpaperProtection restartedAgain = new WallpaperProtection(prefs, clock, system);
        restartedAgain.confirmManualRecovery(true);
        JSONObject status = restartedAgain.observe(null);
        assertFalse(status.getBoolean("pickerOpen"));
        assertFalse(status.getBoolean("recoveryPending"));
        assertEquals("restored", status.getString("phase"));
    }

    @Test
    public void liveConfirmationActivityKeepsPickerOpenUntilReturnedOrFinished() throws Exception {
        MemoryPreferences prefs = new MemoryPreferences();
        FakeClock clock = new FakeClock();
        FakeWallpaperSystem system = new FakeWallpaperSystem();
        WallpaperProtection protection = new WallpaperProtection(prefs, clock, system);

        protection.importOriginal("content://home", false);
        protection.prepare(true, true);
        JSONObject round1 = activeSession("alive-round", clock);
        protection.checkStart(round1);
        protection.synchronize(round1);

        // Picker is genuinely alive -> restore/prepare/confirmManualRecovery must still wait.
        protection.restore(null);
        assertTrue(protection.observe(null).getBoolean("pickerOpen"));
        assertTrue(protection.observe(null).getBoolean("recoveryPending"));
        assertThrows(IllegalStateException.class, () -> protection.prepare(true, true));
        assertThrows(IllegalStateException.class, () -> protection.confirmManualRecovery(true));

        // Normal picker return clears pickerOpen and settles recovery.
        system.livePickers.remove(system.lastPickerToken);
        protection.pickerReturned(null, system.lastPickerToken);
        assertFalse(protection.observe(null).getBoolean("pickerOpen"));
        assertFalse(protection.observe(null).getBoolean("recoveryPending"));

        // Verify WallpaperConfirmationActivity in-memory token lifecycle.
        String token = "picker-token-1";
        assertFalse(WallpaperConfirmationActivity.isPickerAlive(token));
        WallpaperConfirmationActivity.markPickerLaunching(token);
        assertTrue(WallpaperConfirmationActivity.isPickerAlive(token));
        WallpaperConfirmationActivity.markPickerCreated(token, false);
        assertTrue(WallpaperConfirmationActivity.isPickerAlive(token));
        // Non-finishing destroy (e.g., configuration change) keeps token alive.
        WallpaperConfirmationActivity.markPickerDestroyed(token, false);
        assertTrue(WallpaperConfirmationActivity.isPickerAlive(token));
        // Finishing destroy or reportReturned clears token.
        WallpaperConfirmationActivity.markPickerFinished(token);
        assertFalse(WallpaperConfirmationActivity.isPickerAlive(token));

        WallpaperConfirmationActivity.markPickerLaunching("failed-token");
        WallpaperConfirmationActivity.markPickerLaunchFailed("failed-token");
        assertFalse(WallpaperConfirmationActivity.isPickerAlive("failed-token"));
    }
}
