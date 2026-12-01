package com.xiaomao.focus;

import android.app.NotificationManager;
import android.content.SharedPreferences;
import android.service.notification.ZenPolicy;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import static org.junit.Assert.*;

public class AndroidDndFingerprintTest {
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

    private static AndroidDndSystem.PolicySnapshot defaultPolicy() {
        return new AndroidDndSystem.PolicySnapshot(
            ZenPolicy.STATE_ALLOW, ZenPolicy.PEOPLE_TYPE_ANYONE, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.PEOPLE_TYPE_UNSET,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.CONVERSATION_SENDERS_NONE,
            ZenPolicy.STATE_DISALLOW
        );
    }

    @Test
    public void fingerprintIsDeterministicAcrossRepeatedCallsAndSensitiveToEveryPublicBusinessField() {
        String name = "小猫专注 · 声音辅助";
        String condition = "condition://com.xiaomao.focus/focus-sound/1";
        String config = "com.xiaomao.focus/.DndRuleActivity";
        int filter = NotificationManager.INTERRUPTION_FILTER_PRIORITY;

        String baseline = AndroidDndSystem.ruleFingerprint(name, condition, config, filter, true, defaultPolicy());
        String repeated = AndroidDndSystem.ruleFingerprint(name, condition, config, filter, true, defaultPolicy());
        assertEquals(baseline, repeated);
        assertFalse(baseline.isEmpty());

        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint("被修改名称", condition, config, filter, true, defaultPolicy()));
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, "condition://other", config, filter, true, defaultPolicy()));
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, condition, "com.other/.Activity", filter, true, defaultPolicy()));
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, condition, config, NotificationManager.INTERRUPTION_FILTER_NONE, true, defaultPolicy()));
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, condition, config, filter, false, defaultPolicy()));
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, condition, config, filter, true, null));

        AndroidDndSystem.PolicySnapshot changedMessages = new AndroidDndSystem.PolicySnapshot(
            ZenPolicy.STATE_ALLOW, ZenPolicy.PEOPLE_TYPE_ANYONE, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.PEOPLE_TYPE_UNSET,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.CONVERSATION_SENDERS_NONE,
            ZenPolicy.STATE_DISALLOW
        );
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, condition, config, filter, true, changedMessages));

        AndroidDndSystem.PolicySnapshot changedChannels = new AndroidDndSystem.PolicySnapshot(
            ZenPolicy.STATE_ALLOW, ZenPolicy.PEOPLE_TYPE_ANYONE, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.PEOPLE_TYPE_UNSET,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.CONVERSATION_SENDERS_NONE,
            ZenPolicy.STATE_ALLOW
        );
        assertNotEquals(baseline, AndroidDndSystem.ruleFingerprint(name, condition, config, filter, true, changedChannels));
    }

    @Test
    public void fingerprintEscapesSpecialCharactersWithoutDelimiterCollisions() {
        String a = AndroidDndSystem.ruleFingerprint("a|conditionId=\"x\"", "c", "cfg", 2, true, null);
        String b = AndroidDndSystem.ruleFingerprint("a", "x", "cfg", 2, true, null);
        assertNotEquals(a, b);
    }

    @Test
    public void dndProtectionReleasesCleanlyWhenBusinessFieldsMatchAndBlocksWhenExternallyModified() throws JSONException {
        MemoryPreferences prefs = new MemoryPreferences();
        final class FakeRule {
            String name = "小猫专注 · 声音辅助";
            String condition;
            String config = "com.xiaomao.focus/.DndRuleActivity";
            int filter = NotificationManager.INTERRUPTION_FILTER_PRIORITY;
            boolean enabled = true;
            Boolean active = false;
            AndroidDndSystem.PolicySnapshot policy = defaultPolicy();
        }
        final Map<String, FakeRule> rules = new HashMap<>();
        DndSystem system = new DndSystem() {
            @Override public boolean supported() { return true; }
            @Override public boolean permissionGranted() { return true; }
            @Override public int globalFilter() { return rules.isEmpty() ? 1 : 2; }
            @Override public Rule find(String condition) {
                for (Map.Entry<String, FakeRule> e : rules.entrySet()) {
                    if (condition.equals(e.getValue().condition)) return read(e.getKey(), condition);
                }
                return null;
            }
            @Override public Rule read(String id, String condition) {
                FakeRule r = rules.get(id);
                if (r == null) return null;
                boolean original = condition.equals(r.condition) && "小猫专注 · 声音辅助".equals(r.name)
                    && "com.xiaomao.focus/.DndRuleActivity".equals(r.config)
                    && r.filter == NotificationManager.INTERRUPTION_FILTER_PRIORITY;
                String fp = AndroidDndSystem.ruleFingerprint(r.name, r.condition, r.config, r.filter, r.enabled, r.policy);
                return new Rule(id, r.condition, fp, original, r.enabled, r.active);
            }
            @Override public String create(String condition) {
                FakeRule r = new FakeRule();
                r.condition = condition;
                String id = "rule-" + rules.size();
                rules.put(id, r);
                return id;
            }
            @Override public void activate(String id, String condition) {
                FakeRule r = rules.get(id);
                if (r != null) r.active = true;
            }
            @Override public boolean remove(String id) {
                return rules.remove(id) != null;
            }
        };

        DndProtection protection = new DndProtection(prefs, "com.xiaomao.focus", system);
        JSONObject session = new JSONObject().put("id", "dnd-1").put("dndRequested", true);
        protection.synchronize(session);
        assertEquals(1, rules.size());
        assertEquals("active", protection.observe(session).getString("phase"));

        // Release with identical business fields succeeds cleanly.
        JSONObject restored = protection.restore(session);
        assertTrue(rules.isEmpty());
        assertFalse(restored.getBoolean("recoveryPending"));
        assertEquals("withdrawn", restored.getString("phase"));

        // Start another round, then externally modify policy in system settings -> conflict detected & preserved.
        JSONObject session2 = new JSONObject().put("id", "dnd-2").put("dndRequested", true);
        protection.synchronize(session2);
        assertEquals(1, rules.size());
        FakeRule storedRule = rules.values().iterator().next();
        storedRule.policy = new AndroidDndSystem.PolicySnapshot(
            ZenPolicy.STATE_ALLOW, ZenPolicy.PEOPLE_TYPE_CONTACTS, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.PEOPLE_TYPE_UNSET,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW, ZenPolicy.STATE_DISALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW, ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_ALLOW,
            ZenPolicy.STATE_DISALLOW, ZenPolicy.CONVERSATION_SENDERS_NONE,
            ZenPolicy.STATE_DISALLOW
        );
        assertEquals("user_modified", protection.observe(session2).getString("phase"));
        JSONObject failedRestore = protection.restore(session2);
        assertEquals("restoration_failed", failedRestore.getString("phase"));
        assertTrue(failedRestore.getBoolean("recoveryPending"));
        assertEquals(1, rules.size());
    }
}
