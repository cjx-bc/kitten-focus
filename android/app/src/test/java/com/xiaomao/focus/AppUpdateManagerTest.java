package com.xiaomao.focus;

import android.app.DownloadManager;
import android.content.Intent;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.util.HashMap;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class AppUpdateManagerTest {
    @Rule
    public TemporaryFolder tempFolder = new TemporaryFolder();

    private static final class FakeBackend implements AppUpdateManager.Backend {
        final Map<String, Object> prefs = new HashMap<>();
        int versionCode = BuildConfig.VERSION_CODE;
        String versionName = BuildConfig.VERSION_NAME;
        File externalDir;
        boolean metered = false;
        boolean canInstall = true;
        final Map<Long, AppUpdateManager.DownloadInfo> downloads = new HashMap<>();
        long nextDownloadId = 100L;
        long removedDownloadId = -1L;

        @Override public int currentVersionCode() { return versionCode; }
        @Override public String currentVersionName() { return versionName; }
        @Override public int sdkInt() { return 34; }
        @Override public String getString(String key, String def) {
            Object v = prefs.get(key);
            return v instanceof String ? (String) v : def;
        }
        @Override public long getLong(String key, long def) {
            Object v = prefs.get(key);
            return v instanceof Number ? ((Number) v).longValue() : def;
        }
        @Override public int getInt(String key, int def) {
            Object v = prefs.get(key);
            return v instanceof Number ? ((Number) v).intValue() : def;
        }
        @Override public boolean getBoolean(String key, boolean def) {
            Object v = prefs.get(key);
            return v instanceof Boolean ? (Boolean) v : def;
        }
        @Override public AppUpdateManager.PrefsEditor edit() {
            return new AppUpdateManager.PrefsEditor() {
                @Override public AppUpdateManager.PrefsEditor putString(String k, String v) { prefs.put(k, v); return this; }
                @Override public AppUpdateManager.PrefsEditor putLong(String k, long v) { prefs.put(k, v); return this; }
                @Override public AppUpdateManager.PrefsEditor putInt(String k, int v) { prefs.put(k, v); return this; }
                @Override public AppUpdateManager.PrefsEditor putBoolean(String k, boolean v) { prefs.put(k, v); return this; }
                @Override public AppUpdateManager.PrefsEditor remove(String k) { prefs.remove(k); return this; }
                @Override public void apply() {}
            };
        }
        @Override public File externalDownloadsDir() { return externalDir; }
        @Override public boolean isMetered() { return metered; }
        @Override public boolean canInstall() { return canInstall; }
        @Override public void requireNoFocus() {}
        @Override public long enqueueDownload(UpdateRelease release, int route, boolean allowMetered, String fileName) {
            long id = nextDownloadId++;
            downloads.put(id, new AppUpdateManager.DownloadInfo(DownloadManager.STATUS_RUNNING, 0L, 0));
            return id;
        }
        @Override public void removeDownload(long id) {
            removedDownloadId = id;
            downloads.remove(id);
        }
        @Override public AppUpdateManager.DownloadInfo queryDownload(long id) {
            return downloads.get(id);
        }
        @Override public void verifyPackage(File file, UpdateRelease release) throws Exception {
            if (file == null) throw new IllegalArgumentException("安装包大小不一致");
        }
        @Override public void createBackup(int fromCode, int toCode) {}
        @Override public Intent installerIntent(File file) { return null; }
    }

    private JSONObject sampleReleaseJson(int code, String name) throws Exception {
        return new JSONObject()
            .put("applicationId", BuildConfig.APPLICATION_ID)
            .put("versionCode", code)
            .put("versionName", name)
            .put("minSdk", 24)
            .put("size", 1024)
            .put("url", "https://download-focus.linma.asia/releases/xiaomao-focus-" + name + ".apk")
            .put("sha256", "a".repeat(64))
            .put("notes", "bugfix");
    }

    @Test
    public void nullExternalDownloadsDirFailsSafelyWithoutCrashingCheckStatusOrCancel() throws Exception {
        FakeBackend backend = new FakeBackend();
        backend.externalDir = null;
        int nextCode = BuildConfig.VERSION_CODE + 1;
        JSONObject manifest = new JSONObject()
            .put("schemaVersion", 1)
            .put("release", sampleReleaseJson(nextCode, "9.9.9"));

        AppUpdateManager manager = new AppUpdateManager(backend, () -> manifest, () -> 10_000L);

        JSONObject checked = manager.check(true);
        assertEquals("idle", checked.getString("phase"));
        assertFalse(checked.isNull("release"));

        IllegalStateException err = assertThrows(IllegalStateException.class, () -> manager.download(true));
        assertTrue(err.getMessage().contains("下载目录不可用"));

        JSONObject cancelled = manager.cancel();
        assertEquals("idle", cancelled.getString("phase"));

        // Even if a prior download reports STATUS_SUCCESSFUL while external storage became unavailable, status() fails gracefully.
        backend.prefs.put("downloadRelease", sampleReleaseJson(nextCode, "9.9.9").toString());
        backend.prefs.put("downloadId", 77L);
        backend.downloads.put(77L, new AppUpdateManager.DownloadInfo(DownloadManager.STATUS_SUCCESSFUL, 1024L, 0));

        JSONObject failedStatus = manager.status();
        assertEquals("failed", failedStatus.getString("phase"));
        assertFalse(failedStatus.getString("message").isEmpty());
    }

    @Test
    public void completedUpgradeClearsFallbackRouteAndDownloadMetadataToCleanIdleState() throws Exception {
        FakeBackend backend = new FakeBackend();
        backend.externalDir = tempFolder.newFolder("downloads");
        int targetCode = BuildConfig.VERSION_CODE + 1;
        JSONObject releaseJson = sampleReleaseJson(targetCode, "9.9.9");
        File updatesDir = new File(backend.externalDir, "updates");
        assertTrue(updatesDir.mkdirs());
        File staleApk = new File(updatesDir, "kitten-focus-" + targetCode + ".apk");
        assertTrue(staleApk.createNewFile());

        // Simulate state left over from a fallback download before the user installed the update.
        backend.prefs.put("release", releaseJson.toString());
        backend.prefs.put("downloadRelease", releaseJson.toString());
        backend.prefs.put("downloadId", 42L);
        backend.prefs.put("downloadRoute", 1);
        backend.prefs.put("downloadFallbackUsed", true);
        backend.prefs.put("downloadAllowMetered", true);
        backend.prefs.put("downloadError", "之前某次校验失败");
        backend.prefs.put("verifiedDigest", "a".repeat(64));
        backend.prefs.put("routeProgressAt", 123456L);
        backend.prefs.put("routeBytes", 512L);
        backend.downloads.put(42L, new AppUpdateManager.DownloadInfo(DownloadManager.STATUS_SUCCESSFUL, 1024L, 0));

        // Now running on the upgraded version!
        backend.versionCode = targetCode;
        backend.versionName = "9.9.9";

        AppUpdateManager manager = new AppUpdateManager(backend, () -> new JSONObject().put("schemaVersion", 1).put("release", JSONObject.NULL), () -> 10_000L);
        JSONObject status = manager.status();

        assertEquals("idle", status.getString("phase"));
        assertEquals("", status.getString("message"));
        assertTrue(status.isNull("release"));
        assertTrue(status.isNull("downloadRelease"));
        assertFalse(status.getBoolean("fallbackUsed"));
        assertEquals(0, status.getInt("downloadRoute"));
        assertEquals(42L, backend.removedDownloadId);
        assertFalse(staleApk.exists());

        assertFalse(backend.prefs.containsKey("downloadId"));
        assertFalse(backend.prefs.containsKey("downloadRelease"));
        assertFalse(backend.prefs.containsKey("downloadError"));
        assertFalse(backend.prefs.containsKey("verifiedDigest"));
        assertFalse(backend.prefs.containsKey("downloadFallbackUsed"));
        assertFalse(backend.prefs.containsKey("downloadAllowMetered"));
        assertFalse(backend.prefs.containsKey("downloadRoute"));
        assertFalse(backend.prefs.containsKey("routeProgressAt"));
        assertFalse(backend.prefs.containsKey("routeBytes"));
    }
}
