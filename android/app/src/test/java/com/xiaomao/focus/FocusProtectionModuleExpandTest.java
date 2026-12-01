package com.xiaomao.focus;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class FocusProtectionModuleExpandTest {
    private static FocusProtection.AccessibilityState a11y(boolean authorized, boolean connected) {
        return new FocusProtection.AccessibilityState() {
            @Override public boolean authorized() { return authorized; }
            @Override public boolean connected() { return connected; }
        };
    }

    @Test
    public void disablingAppsRestrictSubItemClearsStudyEvenWhenMasterAndAppsModuleAreOn() throws Exception {
        JSONObject prefs = new JSONObject()
            .put("study", true)
            .put("modules", new JSONObject()
                .put("master", true)
                .put("initialized", true)
                .put("apps", new JSONObject()
                    .put("enabled", true)
                    .put("custom", new JSONObject().put("restrict", false)))
                .put("strict", new JSONObject().put("enabled", true))
                .put("quiet", new JSONObject().put("enabled", false)));

        JSONObject resolved = FocusProtection.resolveEffective(prefs);
        assertFalse(resolved.getBoolean("study"));
        assertTrue(resolved.getBoolean("strict"));

        JSONObject defaultPrefs = new JSONObject()
            .put("modules", new JSONObject()
                .put("master", true)
                .put("initialized", true)
                .put("apps", new JSONObject().put("enabled", true))
                .put("strict", new JSONObject().put("enabled", false))
                .put("quiet", new JSONObject().put("enabled", false)));
        assertTrue(FocusProtection.resolveEffective(defaultPrefs).getBoolean("study"));
    }

    @Test
    public void masterOnWithRestrictDisabledCapturesNonRestrictiveSnapshotAndRequiresNoAppPermission() throws Exception {
        JSONObject protection = new JSONObject()
            .put("study", true)
            .put("globalWhitelist", new JSONArray())
            .put("modules", new JSONObject()
                .put("master", true)
                .put("initialized", true)
                .put("apps", new JSONObject()
                    .put("enabled", true)
                    .put("custom", new JSONObject().put("restrict", false)))
                .put("strict", new JSONObject().put("enabled", false))
                .put("quiet", new JSONObject().put("enabled", false)));
        JSONObject data = new JSONObject()
            .put("preferences", new JSONObject().put("protection", protection));
        JSONObject session = new JSONObject().put("id", "s1");

        // No usage-stats/overlay/accessibility permissions granted: must NOT throw
        JSONObject captured = FocusProtection.capture("com.xiaomao.focus", data, session, a11y(false, false));
        assertFalse(captured.getBoolean("study"));
        assertTrue(captured.getBoolean("studyLocked"));

        // Native status reports app restriction off (not demanding permission)
        JSONObject statusWithoutPermissions = FocusProtection.resolveStatus(
            false, false, false, false, protection, new JSONObject().put("owner", "none")
        );
        assertFalse(statusWithoutPermissions.getBoolean("preferenceEnabled"));
        assertFalse(statusWithoutPermissions.getBoolean("active"));
        assertEquals("off", statusWithoutPermissions.getString("state"));

        JSONObject statusWithPermissions = FocusProtection.resolveStatus(
            true, true, false, false, protection, new JSONObject().put("owner", "none")
        );
        assertFalse(statusWithPermissions.getBoolean("preferenceEnabled"));
        assertEquals("off", statusWithPermissions.getString("state"));
        assertEquals("应用限制未开启", statusWithPermissions.getString("reason"));

        // Active observation using the captured snapshot must NOT block other apps
        JSONObject activeObservation = new JSONObject()
            .put("owner", "focus")
            .put("needsReconcile", false)
            .put("focus", new JSONObject().put("id", "s1").put("protection", captured));
        assertFalse(FocusProtection.shouldBlock("com.xiaomao.focus", null, activeObservation, "com.tencent.mm", ""));

        // Conversely, enabling restrict (or omitting custom override) still requires permissions
        protection.getJSONObject("modules").getJSONObject("apps").remove("custom");
        assertThrows(
            IllegalStateException.class,
            () -> FocusProtection.capture("com.xiaomao.focus", data, session, a11y(false, false))
        );
    }
}
