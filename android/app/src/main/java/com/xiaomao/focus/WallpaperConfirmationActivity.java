package com.xiaomao.focus;

import android.app.Activity;
import android.app.WallpaperManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Internal result host. Android's real picker is the only activation authority. */
public final class WallpaperConfirmationActivity extends Activity {
    private static final Set<String> LIVE_TOKENS = Collections.synchronizedSet(new HashSet<>());
    private boolean reported;

    static void markPickerLaunching(String token) {
        if (token != null && !token.isEmpty()) LIVE_TOKENS.add(token);
    }

    static void markPickerLaunchFailed(String token) {
        if (token != null) LIVE_TOKENS.remove(token);
    }

    static void markPickerCreated(String token, boolean alreadyReported) {
        if (token != null && !token.isEmpty() && !alreadyReported) LIVE_TOKENS.add(token);
    }

    static void markPickerDestroyed(String token, boolean finishing) {
        if (finishing && token != null) LIVE_TOKENS.remove(token);
    }

    static void markPickerFinished(String token) {
        if (token != null) LIVE_TOKENS.remove(token);
    }

    static boolean isPickerAlive(String token) {
        return token != null && !token.isEmpty() && LIVE_TOKENS.contains(token);
    }

    static void clearLivePickersForTest() {
        LIVE_TOKENS.clear();
    }

    private String pickerToken() {
        Intent intent = getIntent();
        return intent == null ? null : intent.getStringExtra("pickerToken");
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        String token = pickerToken();
        if (saved != null) {
            reported = saved.getBoolean("reported", false);
            markPickerCreated(token, reported);
            return;
        }
        markPickerCreated(token, false);
        try {
            ComponentName component = ComponentName.unflattenFromString(getIntent().getStringExtra("component"));
            if (component == null) throw new IllegalArgumentException("壁纸组件不可用");
            Intent picker = new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
                .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, component);
            ResolveInfo target = getPackageManager().resolveActivity(picker, 0);
            if (target == null) throw new IllegalStateException("系统没有动态壁纸确认界面");
            FocusProtection.allowSettingsForAuthorization(this, target.activityInfo.packageName);
            startActivityForResult(picker, 17);
        } catch (Exception error) { complete(); }
    }
    @Override protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean("reported", reported);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == 17) complete();
    }
    @Override protected void onDestroy() {
        // Android can recreate a stopped host while its picker is still open.
        if (isFinishing()) reportReturned();
        markPickerDestroyed(pickerToken(), isFinishing());
        super.onDestroy();
    }
    private void reportReturned() {
        if (reported) return;
        reported = true;
        String token = pickerToken();
        markPickerFinished(token);
        try { new FocusControl(this).wallpaperPickerReturned(token); } catch (Exception ignored) { }
    }
    private void complete() {
        reportReturned();
        finish();
    }
}
