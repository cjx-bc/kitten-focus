package com.xiaomao.focus;

import com.xiaomao.focus.AntiCloseWindow.Node;
import java.io.File;
import java.util.HashSet;
import java.util.Set;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class AntiCloseWindowOemTest {
    @Test
    public void recognizesOemAppInfoUninstallAndAdminWithExactIdentity() {
        assertTrue(AntiCloseWindow.candidateClass("com.miui.appstore.InstalledAppDetailsActivity"));
        assertTrue(AntiCloseWindow.candidateClass("com.oplus.appmanager.ApplicationsDetailsActivity"));
        assertTrue(AntiCloseWindow.candidateClass("com.android.settings.DeviceAdminAdd"));

        Node colorOsAppInfo = new Node(
            "com.android.settings", "", "",
            new Node("com.android.settings", "com.android.settings:id/toolbar_title", "小猫专注"),
            new Node("com.android.settings", "com.android.settings:id/force_stop_button", "结束运行"),
            new Node("com.android.settings", "com.android.settings:id/uninstall_button", "卸载")
        );
        assertEquals(
            "own-app-info",
            AntiCloseWindow.target(
                "com.android.settings",
                "com.oplus.appmanager.ApplicationsDetailsActivity",
                colorOsAppInfo,
                "com.xiaomao.focus",
                "小猫专注"
            )
        );

        Node deviceAdminScreen = new Node(
            "com.android.settings", "", "",
            new Node("com.android.settings", "com.android.settings:id/admin_name", "小猫专注"),
            new Node("com.android.settings", "", "取消激活")
        );
        assertEquals(
            "own-admin",
            AntiCloseWindow.target(
                "com.android.settings",
                "com.android.settings.DeviceAdminAdd",
                deviceAdminScreen,
                "com.xiaomao.focus",
                "小猫专注"
            )
        );
    }

    @Test
    public void strictGuardBlocksPermissionDirectoriesWithoutBlockingWifiOrBluetooth() {
        assertFalse(AntiCloseWindow.candidateClass("com.android.settings.wifi.WifiSettings"));
        assertEquals("", AntiCloseWindow.strictGuardTarget("com.android.settings", "com.android.settings.wifi.WifiSettings", null));
        assertEquals("", AntiCloseWindow.strictGuardTarget("com.android.settings", "com.android.settings.bluetooth.BluetoothSettings", null));
        assertEquals("", AntiCloseWindow.strictGuardTarget("com.android.settings", "com.android.settings.DisplaySettings", null));

        assertEquals(
            "strict-settings-directory",
            AntiCloseWindow.strictGuardTarget("com.android.settings", "com.android.settings.accessibility.AccessibilitySettings", null)
        );
        assertEquals(
            "strict-settings-directory",
            AntiCloseWindow.strictGuardTarget("com.android.settings", "com.android.settings.applications.UsageAccessDetails", null)
        );

        Node headingTree = new Node(
            "com.android.settings", "", "",
            new Node("com.android.settings", "com.android.settings:id/action_bar_title", "设备管理器", "android.widget.TextView")
        );
        assertEquals(
            "strict-settings-directory",
            AntiCloseWindow.strictGuardTarget("com.android.settings", "com.android.settings.SubSettings", headingTree)
        );
    }

    @Test
    public void expiresAndInvalidatesAppLabelCacheCorrectly() {
        assertTrue(AndroidAntiCloseSystem.isAppLabelCacheFresh(
            "com.xiaomao.focus", "小猫专注",
            "com.xiaomao.focus", "小猫专注",
            10_000L, 39_999L, 30_000L
        ));
        assertFalse(AndroidAntiCloseSystem.isAppLabelCacheFresh(
            "com.xiaomao.focus", "小猫专注",
            "com.xiaomao.focus", "小猫专注",
            10_000L, 40_000L, 30_000L
        ));
        assertFalse(AndroidAntiCloseSystem.isAppLabelCacheFresh(
            "com.xiaomao.focus", "小猫专注",
            "com.xiaomao.focus", "小猫专注",
            -1L, 1_000L, 30_000L
        ));
        assertFalse(AndroidAntiCloseSystem.isAppLabelCacheFresh(
            "com.xiaomao.focus", "小猫专注",
            "com.xiaomao.focus", "小猫专注",
            10_000L, 9_999L, 30_000L
        ));
        assertFalse(AndroidAntiCloseSystem.isAppLabelCacheFresh(
            "com.xiaomao.focus.qa", "小猫专注 QA",
            "com.xiaomao.focus", "小猫专注",
            10_000L, 12_000L, 30_000L
        ));
        assertFalse(AndroidAntiCloseSystem.isAppLabelCacheFresh(
            "com.xiaomao.focus", "小猫专注 QA",
            "com.xiaomao.focus", "小猫专注",
            10_000L, 12_000L, 30_000L
        ));
    }

    @Test
    public void antiClosePullbackRequestsGlobalBackAndHighRiskSettingsOverlayReason() {
        String[] dispatchedTarget = new String[1];
        AndroidAntiCloseSystem system = new AndroidAntiCloseSystem(null, null, (ctx, target) -> {
            dispatchedTarget[0] = target;
            return true;
        }, null);

        system.returnToFocus();

        assertEquals(FocusAccessibilityService.TARGET_ANTI_CLOSE, dispatchedTarget[0]);
        assertTrue(FocusAccessibilityService.shouldPerformBackOnPullback(dispatchedTarget[0]));
        assertEquals("高危设置页", FocusAccessibilityService.pullbackReason(dispatchedTarget[0]));

        assertTrue(FocusAccessibilityService.shouldPerformBackOnPullback("recents"));
        assertEquals("多任务切换", FocusAccessibilityService.pullbackReason("recents"));
        assertFalse(FocusAccessibilityService.shouldPerformBackOnPullback("launcher"));
        assertEquals("离开专注", FocusAccessibilityService.pullbackReason("launcher"));

        AndroidAntiCloseSystem disconnected = new AndroidAntiCloseSystem(null, null, (ctx, target) -> false, null);
        assertThrows(IllegalStateException.class, disconnected::returnToFocus);
    }

    @Test
    public void android14PackageVisibilityExposesAllOemAntiCloseAndStrictSettingsSurfaces() throws Exception {
        File manifest = locateManifest();
        Document doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(manifest);
        Set<String> queriedPackages = new HashSet<>();
        NodeList queriesNodes = doc.getElementsByTagName("queries");
        assertTrue("Manifest must declare <queries>", queriesNodes.getLength() > 0);
        Element queries = (Element) queriesNodes.item(0);
        NodeList pkgNodes = queries.getElementsByTagName("package");
        for (int i = 0; i < pkgNodes.getLength(); i++) {
            Element el = (Element) pkgNodes.item(i);
            String name = el.getAttribute("android:name");
            if (!name.isEmpty()) queriedPackages.add(name);
        }

        // Simulate Android 14+ (API 34+, where QUERY_ALL_PACKAGES has maxSdkVersion="33"):
        // launcher-less OEM settings/installer packages are visible iff declared in <queries>.
        AndroidAntiCloseSystem api34System = new AndroidAntiCloseSystem(
            null,
            null,
            null,
            (ctx, pkg) -> queriedPackages.contains(pkg)
        );

        String[] requiredNonLauncherOemSurfaces = {
            "com.oplus.appdetail",
            "com.oplus.securitypermission",
            "com.miui.packageinstaller",
            "com.lbe.security.miui",
            "com.samsung.android.packageinstaller",
        };
        for (String pkg : requiredNonLauncherOemSurfaces) {
            assertTrue("Missing <queries><package> for " + pkg, queriedPackages.contains(pkg));
            assertTrue("Expected systemSurface to recognize " + pkg + " under API 34+ visibility", api34System.systemSurface(pkg));
        }

        assertFalse(api34System.systemSurface("com.tencent.mm"));
    }

    private static File locateManifest() {
        for (String path : new String[] {
            "src/main/AndroidManifest.xml",
            "app/src/main/AndroidManifest.xml",
            "android/app/src/main/AndroidManifest.xml"
        }) {
            File f = new File(path);
            if (f.isFile()) return f;
        }
        throw new IllegalStateException("Could not locate AndroidManifest.xml from " + new File(".").getAbsolutePath());
    }
}
