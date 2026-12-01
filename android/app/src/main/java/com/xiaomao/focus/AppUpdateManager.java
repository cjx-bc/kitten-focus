package com.xiaomao.focus;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import javax.net.ssl.HttpsURLConnection;

/** All network/file work runs on the update plugin's worker, never the WebView thread. */
final class AppUpdateManager {
    interface ManifestSource { JSONObject load() throws Exception; }
    interface ElapsedClock { long now(); }

    interface PrefsEditor {
        PrefsEditor putString(String key, String value);
        PrefsEditor putLong(String key, long value);
        PrefsEditor putInt(String key, int value);
        PrefsEditor putBoolean(String key, boolean value);
        PrefsEditor remove(String key);
        void apply();
    }

    static final class DownloadInfo {
        final int status;
        final long bytesDownloaded;
        final int reason;

        DownloadInfo(int status, long bytesDownloaded, int reason) {
            this.status = status;
            this.bytesDownloaded = bytesDownloaded;
            this.reason = reason;
        }
    }

    interface Backend {
        int currentVersionCode();
        String currentVersionName();
        default int sdkInt() { return Build.VERSION.SDK_INT; }
        default String packageName() { return BuildConfig.APPLICATION_ID; }
        String getString(String key, String def);
        long getLong(String key, long def);
        int getInt(String key, int def);
        boolean getBoolean(String key, boolean def);
        PrefsEditor edit();
        File externalDownloadsDir();
        boolean isMetered();
        boolean canInstall();
        void requireNoFocus() throws Exception;
        long enqueueDownload(UpdateRelease release, int route, boolean allowMetered, String fileName) throws Exception;
        void removeDownload(long id);
        DownloadInfo queryDownload(long id);
        void verifyPackage(File file, UpdateRelease release) throws Exception;
        void createBackup(int fromCode, int toCode) throws Exception;
        Intent installerIntent(File file);
    }

    private final Backend backend;
    final UpgradeBackups backups;
    private final ManifestSource manifestSource;
    private final ElapsedClock elapsedClock;
    private final UpdateCheckPolicy checkPolicy = new UpdateCheckPolicy();

    AppUpdateManager(Context context) {
        this(context, AppUpdateManager::fetchManifest, SystemClock::elapsedRealtime);
    }

    AppUpdateManager(Context context, ManifestSource manifestSource) {
        this(context, manifestSource, SystemClock::elapsedRealtime);
    }

    AppUpdateManager(Context context, ManifestSource manifestSource, ElapsedClock elapsedClock) {
        this(new AndroidBackend(context), manifestSource, elapsedClock, new UpgradeBackups(context));
    }

    AppUpdateManager(Backend backend, ManifestSource manifestSource, ElapsedClock elapsedClock) {
        this(backend, manifestSource, elapsedClock, null);
    }

    private AppUpdateManager(Backend backend, ManifestSource manifestSource, ElapsedClock elapsedClock, UpgradeBackups backups) {
        this.backend = backend;
        this.manifestSource = manifestSource;
        this.elapsedClock = elapsedClock;
        this.backups = backups;
    }

    private static JSONObject fetchManifest() throws Exception {
        try { return fetchManifestFrom(UpdateRelease.MANIFEST_URL); }
        catch (java.io.IOException networkError) {
            return fetchManifestFrom(UpdateRelease.FALLBACK_MANIFEST_URL);
        }
    }

    private static JSONObject fetchManifestFrom(String address) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(address).openConnection();
        try {
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "KittenFocus/" + BuildConfig.VERSION_NAME + " (Android updater)");
            if (connection.getResponseCode() != 200) throw new java.io.IOException("更新服务暂时不可用，请稍后重试");
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096]; int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    if (output.size() > 65536) throw new IllegalArgumentException("更新信息过大");
                }
                try { return new JSONObject(output.toString("UTF-8")); }
                catch (org.json.JSONException error) { throw new java.io.IOException("更新服务返回了无法读取的内容", error); }
            }
        } finally { connection.disconnect(); }
    }

    private UpdateRelease stored(String key) throws Exception {
        String value = backend.getString(key, null);
        return value == null ? null : new UpdateRelease(new JSONObject(value));
    }

    synchronized JSONObject check(boolean force) throws Exception {
        if (!checkPolicy.shouldFetch(force, elapsedClock.now())) return status();
        try {
            JSONObject manifest = manifestSource.load();
            if (manifest.getInt("schemaVersion") != 1 || !manifest.has("release"))
                throw new IllegalArgumentException("更新信息暂不兼容");
            UpdateRelease release = manifest.isNull("release") ? null : new UpdateRelease(manifest.getJSONObject("release"));
            PrefsEditor editor = backend.edit().putLong("checkedAt", System.currentTimeMillis()).remove("checkError");
            if (release == null || release.code <= backend.currentVersionCode()) editor.remove("release");
            else editor.putString("release", release.json().toString());
            editor.apply();
        } catch (Exception error) {
            backend.edit().putString("checkError", "暂时无法检查更新，请确认网络后重试").apply();
            if (force) throw new IllegalStateException("暂时无法检查更新，请确认网络后重试", error);
        }
        return status();
    }

    private File packageFile(UpdateRelease release) {
        File dir = backend.externalDownloadsDir();
        if (dir == null) return null;
        return new File(dir, "updates/kitten-focus-" + release.code + ".apk");
    }

    private static PrefsEditor clearDownloadPrefs(PrefsEditor editor) {
        return editor.remove("downloadId").remove("downloadRelease").remove("downloadError")
            .remove("verifiedDigest").remove("downloadFallbackUsed").remove("downloadAllowMetered")
            .remove("downloadRoute").remove("routeProgressAt").remove("routeBytes");
    }

    boolean metered() {
        return backend.isMetered();
    }

    synchronized JSONObject download(boolean allowMetered) throws Exception {
        backend.requireNoFocus();
        UpdateRelease release = stored("release");
        if (release == null || release.code <= backend.currentVersionCode()) throw new IllegalStateException("请先检查是否有新版本");
        if (release.minSdk > backend.sdkInt()) throw new IllegalStateException("这个版本需要更高版本的 Android");
        if (metered() && !allowMetered) throw new IllegalStateException("请先确认使用手机流量下载");
        JSONObject current = status();
        String phase = current.getString("phase");
        UpdateRelease previous = stored("downloadRelease");
        if ((phase.equals("downloading") || phase.equals("ready")) && previous != null && previous.code == release.code)
            return current;
        cancel();
        File file = packageFile(release);
        if (file == null || file.getParentFile() == null || (!file.getParentFile().isDirectory() && !file.getParentFile().mkdirs()))
            throw new IllegalStateException("下载目录不可用");
        if (file.exists() && !file.delete()) throw new IllegalStateException("无法清理旧的下载文件");
        enqueue(release, 0, allowMetered);
        return status();
    }

    private void enqueue(UpdateRelease release, int route, boolean allowMetered) throws Exception {
        File file = packageFile(release);
        if (file == null || file.getParentFile() == null || (!file.getParentFile().isDirectory() && !file.getParentFile().mkdirs()))
            throw new IllegalStateException("下载目录不可用");
        if (file.exists() && !file.delete()) throw new IllegalStateException("无法清理旧的下载文件");
        long id = backend.enqueueDownload(release, route, allowMetered, file.getName());
        backend.edit().putLong("downloadId", id).putString("downloadRelease", release.json().toString())
            .putInt("downloadRoute", route).putBoolean("downloadFallbackUsed", route > 0).putBoolean("downloadAllowMetered", allowMetered)
            .putLong("routeProgressAt", System.currentTimeMillis()).putLong("routeBytes", 0)
            .remove("verifiedDigest").remove("downloadError").apply();
    }

    synchronized JSONObject cancel() throws Exception {
        long id = backend.getLong("downloadId", -1);
        if (id >= 0) backend.removeDownload(id);
        UpdateRelease release = stored("downloadRelease");
        if (release != null) {
            File file = packageFile(release);
            if (file != null && file.exists()) file.delete();
        }
        clearDownloadPrefs(backend.edit()).apply();
        return status();
    }

    synchronized JSONObject status() throws Exception {
        int currentCode = backend.currentVersionCode();
        UpdateRelease release = stored("release"), downloaded = stored("downloadRelease");
        if (release != null && release.code <= currentCode) {
            backend.edit().remove("release").apply();
            release = null;
        }
        String phase = "idle", message = "";
        long received = 0, total = downloaded == null ? 0 : downloaded.size;
        long id = backend.getLong("downloadId", -1);
        if (downloaded != null && downloaded.code <= currentCode) {
            if (id >= 0) backend.removeDownload(id);
            File staleFile = packageFile(downloaded);
            if (staleFile != null && staleFile.exists()) staleFile.delete();
            clearDownloadPrefs(backend.edit()).apply();
            downloaded = null; id = -1;
        }
        if (id >= 0 && downloaded != null) {
            DownloadInfo info = backend.queryDownload(id);
            if (info == null) {
                phase = "failed"; message = "下载记录已失效，请重试";
            } else {
                int state = info.status;
                received = info.bytesDownloaded;
                int route = backend.getInt("downloadRoute", backend.getBoolean("downloadFallbackUsed", false) ? 1 : 0);
                int reason = info.reason;
                long now = System.currentTimeMillis();
                if (received > backend.getLong("routeBytes", 0))
                    backend.edit().putLong("routeBytes", received).putLong("routeProgressAt", now).apply();
                boolean waitingRetry = state == DownloadManager.STATUS_PAUSED && reason == DownloadManager.PAUSED_WAITING_TO_RETRY;
                boolean stalled = state == DownloadManager.STATUS_RUNNING && now - backend.getLong("routeProgressAt", now) > 30000;
                if (canTryNext(downloaded, route, state, reason, waitingRetry || stalled)) {
                    try {
                        backend.removeDownload(id);
                        enqueue(downloaded, route + 1, backend.getBoolean("downloadAllowMetered", false));
                        phase = "downloading"; received = 0; message = "已切换备用下载线路";
                    } catch (Exception error) {
                        phase = "failed";
                        message = error.getMessage() != null && !error.getMessage().isEmpty() ? error.getMessage() : "下载目录不可用";
                        backend.edit().putString("downloadError", message).apply();
                    }
                } else if (state == DownloadManager.STATUS_SUCCESSFUL) {
                    try {
                        String verified = backend.getString("verifiedDigest", "");
                        if (!backend.getString("downloadError", "").isEmpty())
                            throw new IllegalArgumentException("上次校验失败");
                        if (!downloaded.sha256.equals(verified)) {
                            File file = packageFile(downloaded);
                            if (file == null) throw new IllegalStateException("下载目录不可用");
                            backend.verifyPackage(file, downloaded);
                            backend.edit().putString("verifiedDigest", downloaded.sha256).apply();
                        }
                        phase = "ready";
                    } catch (Exception error) {
                        phase = "failed"; message = "安装包校验失败，请重新下载";
                        backend.edit().putString("downloadError", message).apply();
                    }
                } else if (state == DownloadManager.STATUS_FAILED) {
                    phase = "failed"; message = "下载失败，请检查网络和存储空间后重试";
                } else {
                    phase = "downloading";
                    if (state == DownloadManager.STATUS_PAUSED) message = "等待网络恢复后继续下载";
                }
            }
        }
        return new JSONObject().put("currentVersion", backend.currentVersionName()).put("currentCode", currentCode)
            .put("release", release == null ? JSONObject.NULL : release.json())
            .put("downloadRelease", downloaded == null ? JSONObject.NULL : downloaded.json())
            .put("checkedAt", backend.getLong("checkedAt", 0)).put("checkError", backend.getString("checkError", ""))
            .put("phase", phase).put("received", received).put("total", total).put("message", message)
            .put("fallbackUsed", backend.getBoolean("downloadFallbackUsed", false))
            .put("downloadRoute", backend.getInt("downloadRoute", 0))
            .put("metered", metered()).put("canInstall", canInstall());
    }

    static boolean shouldFallback(UpdateRelease release, int reason, boolean alreadyUsed) {
        if (alreadyUsed || release.url.startsWith(UpdateRelease.ORIGIN + "/")) return false;
        return (reason >= 400 && reason < 600) || reason == DownloadManager.ERROR_HTTP_DATA_ERROR
            || reason == DownloadManager.ERROR_UNHANDLED_HTTP_CODE
            || reason == DownloadManager.ERROR_TOO_MANY_REDIRECTS || reason == DownloadManager.ERROR_CANNOT_RESUME
            || reason == DownloadManager.ERROR_UNKNOWN;
    }

    static boolean canTryNext(UpdateRelease release, int route, int state, int reason, boolean retryOrStall) {
        return route >= 0 && route + 1 < release.downloadUrls.size()
            && (retryOrStall || (state == DownloadManager.STATUS_FAILED && retryableNetworkReason(reason)));
    }

    private static boolean retryableNetworkReason(int reason) {
        return (reason >= 400 && reason < 600) || reason == DownloadManager.ERROR_HTTP_DATA_ERROR
            || reason == DownloadManager.ERROR_UNHANDLED_HTTP_CODE
            || reason == DownloadManager.ERROR_TOO_MANY_REDIRECTS || reason == DownloadManager.ERROR_CANNOT_RESUME
            || reason == DownloadManager.ERROR_UNKNOWN;
    }

    boolean canInstall() {
        return backend.canInstall();
    }

    Intent permissionIntent() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return new Intent(Settings.ACTION_SECURITY_SETTINGS);
        return new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + backend.packageName()));
    }

    synchronized Intent installerIntent() throws Exception {
        backend.requireNoFocus();
        UpdateRelease release = stored("downloadRelease");
        if (release == null || !status().getString("phase").equals("ready")) throw new IllegalStateException("请先下载完整的安装包");
        if (!canInstall()) throw new IllegalStateException("请先允许小猫专注安装应用更新");
        File file = packageFile(release);
        if (file == null) throw new IllegalStateException("下载目录不可用");
        backend.verifyPackage(file, release); // Recheck immediately before installation, including after permission settings.
        backend.createBackup(backend.currentVersionCode(), release.code);
        return backend.installerIntent(file);
    }

    static void verifyPackage(Context context, File file, UpdateRelease release) throws Exception {
        if (file == null || !file.isFile() || file.length() != release.size) throw new IllegalArgumentException("安装包大小不一致");
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream stream = new FileInputStream(file)) {
            byte[] buffer = new byte[65536]; int count;
            while ((count = stream.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder hash = new StringBuilder();
        for (byte b : digest.digest()) hash.append(String.format(Locale.US, "%02x", b & 255));
        if (!hash.toString().equals(release.sha256)) throw new IllegalArgumentException("安装包校验不一致");
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageManager manager = context.getPackageManager();
        PackageInfo archive = manager.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        PackageInfo installed = manager.getPackageInfo(context.getPackageName(), flags);
        if (archive == null || !context.getPackageName().equals(archive.packageName)) throw new IllegalArgumentException("安装包名称不一致");
        long code = Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
        long current = Build.VERSION.SDK_INT >= 28 ? installed.getLongVersionCode() : installed.versionCode;
        if (code != release.code || code <= current || !release.name.equals(archive.versionName))
            throw new IllegalArgumentException("安装包版本不一致");
        Signature[] incoming = Build.VERSION.SDK_INT >= 28 && archive.signingInfo != null
            ? archive.signingInfo.getApkContentsSigners() : archive.signatures;
        Signature[] existing = Build.VERSION.SDK_INT >= 28 && installed.signingInfo != null
            ? installed.signingInfo.getApkContentsSigners() : installed.signatures;
        if (incoming == null || existing == null || !signatures(incoming).equals(signatures(existing)))
            throw new IllegalArgumentException("安装包签名不一致");
    }

    private static Set<String> signatures(Signature[] values) {
        Set<String> result = new HashSet<>();
        for (Signature value : values) result.add(value.toCharsString());
        return result;
    }

    private static final class AndroidBackend implements Backend {
        private final Context context;
        private final SharedPreferences preferences;
        private final DownloadManager downloads;
        private final LocalStore store;
        private final UpgradeBackups backups;

        AndroidBackend(Context context) {
            this.context = context.getApplicationContext();
            this.preferences = context.getSharedPreferences("app-updates", Context.MODE_PRIVATE);
            this.downloads = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
            this.store = LocalStore.get(context);
            this.backups = new UpgradeBackups(context);
        }

        @Override public int currentVersionCode() { return BuildConfig.VERSION_CODE; }
        @Override public String currentVersionName() { return BuildConfig.VERSION_NAME; }
        @Override public String packageName() { return context.getPackageName(); }
        @Override public String getString(String key, String def) { return preferences.getString(key, def); }
        @Override public long getLong(String key, long def) { return preferences.getLong(key, def); }
        @Override public int getInt(String key, int def) { return preferences.getInt(key, def); }
        @Override public boolean getBoolean(String key, boolean def) { return preferences.getBoolean(key, def); }
        @Override public PrefsEditor edit() {
            SharedPreferences.Editor editor = preferences.edit();
            return new PrefsEditor() {
                @Override public PrefsEditor putString(String k, String v) { editor.putString(k, v); return this; }
                @Override public PrefsEditor putLong(String k, long v) { editor.putLong(k, v); return this; }
                @Override public PrefsEditor putInt(String k, int v) { editor.putInt(k, v); return this; }
                @Override public PrefsEditor putBoolean(String k, boolean v) { editor.putBoolean(k, v); return this; }
                @Override public PrefsEditor remove(String k) { editor.remove(k); return this; }
                @Override public void apply() { editor.apply(); }
            };
        }
        @Override public File externalDownloadsDir() { return context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS); }
        @Override public boolean isMetered() {
            ConnectivityManager network = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            return network == null || network.isActiveNetworkMetered();
        }
        @Override public boolean canInstall() {
            return Build.VERSION.SDK_INT < 26 || context.getPackageManager().canRequestPackageInstalls();
        }
        @Override public void requireNoFocus() throws Exception {
            new FocusControl(context).focusAction("read");
            if (store.read("active") != null) throw new IllegalStateException("请先结束当前专注，再下载或安装更新");
        }
        @Override public long enqueueDownload(UpdateRelease release, int route, boolean allowMetered, String fileName) {
            if (downloads == null) throw new IllegalStateException("下载服务不可用");
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(release.downloadUrls.get(route)))
                .addRequestHeader("User-Agent", "KittenFocus/" + BuildConfig.VERSION_NAME + " (Android updater)")
                .setTitle("小猫专注 " + release.name).setDescription("更新下载完成后，可在应用内安装")
                .setMimeType("application/vnd.android.package-archive")
                .setAllowedOverMetered(allowMetered).setAllowedOverRoaming(allowMetered)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, "updates/" + fileName);
            return downloads.enqueue(request);
        }
        @Override public void removeDownload(long id) {
            if (downloads != null) downloads.remove(id);
        }
        @Override public DownloadInfo queryDownload(long id) {
            if (downloads == null) return null;
            try (Cursor cursor = downloads.query(new DownloadManager.Query().setFilterById(id))) {
                if (cursor == null || !cursor.moveToFirst()) return null;
                int state = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                long received = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                int reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                return new DownloadInfo(state, received, reason);
            }
        }
        @Override public void verifyPackage(File file, UpdateRelease release) throws Exception {
            AppUpdateManager.verifyPackage(context, file, release);
        }
        @Override public void createBackup(int fromCode, int toCode) throws Exception {
            synchronized (store) {
                if (store.read("active") != null) throw new IllegalStateException("请先结束当前专注");
                backups.create(fromCode, toCode);
            }
        }
        @Override public Intent installerIntent(File file) {
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
            return new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
    }
}
