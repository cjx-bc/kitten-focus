package com.xiaomao.focus;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.ScrollView;
import java.util.UUID;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;
import java.util.Locale;

/** The ordinary application restriction screen. All exits return to the owning focus. */
public class FocusBlockActivity extends ComponentActivity {
    static final class DialogSlot {
        interface Handle {
            boolean isShowing();
            void dismiss();
        }

        private Handle current;

        void replace(Handle next) {
            dismiss();
            current = next;
        }

        void clearIfMatch(Handle handle) {
            if (current == handle) {
                current = null;
            }
        }

        void dismiss() {
            Handle active = current;
            current = null;
            if (active != null && active.isShowing()) {
                try {
                    active.dismiss();
                } catch (Exception ignored) {
                }
            }
        }

        boolean hasActive() {
            return current != null;
        }
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final DialogSlot dialogSlot = new DialogSlot();
    static final String TARGET_PACKAGE = "blockedPackage";
    private TextView title, time, state;
    private Button temporary;
    private String blockedPackage = "", sessionId = "";
    private boolean granting;
    private static volatile boolean visible;

    static boolean isVisible() { return visible; }
    private final BroadcastReceiver recovery = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { render(); }
    };
    private final Runnable refresh = new Runnable() {
        @Override public void run() { render(); handler.postDelayed(this, 500); }
    };
    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FocusBlockOverlay.applyWarmInkSystemBars(this);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { returnToFocus(); }
        });
        blockedPackage = getIntent().getStringExtra(TARGET_PACKAGE);
        if (blockedPackage == null) blockedPackage = "";
        int bgColor = Color.parseColor(FocusBlockOverlay.COLOR_BG);
        int surfaceColor = Color.parseColor(FocusBlockOverlay.COLOR_SURFACE);
        int cardColor = Color.parseColor(FocusBlockOverlay.COLOR_CARD);
        int inkColor = Color.parseColor(FocusBlockOverlay.COLOR_INK);
        int mutedColor = Color.parseColor(FocusBlockOverlay.COLOR_MUTED);
        int lineColor = Color.parseColor(FocusBlockOverlay.COLOR_LINE);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        content.setPadding(dp(24), dp(48), dp(24), dp(40));
        content.setBackgroundColor(bgColor);

        ImageView stopView = new ImageView(this);
        stopView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        stopView.setAdjustViewBounds(true);
        stopView.setContentDescription("举朱红禁止牌黑猫");
        if (FocusBlockOverlay.trySetStopIllustration(this, stopView)) {
            LinearLayout.LayoutParams stopLp = new LinearLayout.LayoutParams(dp(140), dp(140));
            stopLp.bottomMargin = dp(8);
            content.addView(stopView, stopLp);
        }

        TextView heading = text("现在，把时间留给专注", 22, inkColor);
        title = text("", 18, inkColor);
        time = text("", 52, inkColor);
        Typeface nunito = FocusBlockOverlay.resolveNunitoTypeface(this);
        if (nunito != null) {
            time.setTypeface(nunito);
        }
        time.setFontFeatureSettings("tnum");
        state = text("", 14, mutedColor);
        content.addView(heading); content.addView(title); content.addView(time); content.addView(state);
        TextView explanation = text("此应用不在本轮白名单中。\n电话、输入法和必要系统交互仍可使用。", 14, mutedColor);
        content.addView(explanation);

        Button back = new Button(this);
        back.setText("返回当前会话");
        back.setAllCaps(false);
        back.setTextColor(cardColor);
        back.setBackground(FocusBlockOverlay.pillBg(inkColor, dp(100), 0, 0));
        back.setStateListAnimator(null);
        back.setOnClickListener(view -> returnToFocus());
        LinearLayout.LayoutParams button = new LinearLayout.LayoutParams(-1, dp(56)); button.topMargin = dp(28);
        content.addView(back, button);

        temporary = new Button(this);
        temporary.setText("临时打开应用");
        temporary.setAllCaps(false);
        temporary.setTextColor(inkColor);
        temporary.setBackground(FocusBlockOverlay.pillBg(surfaceColor, dp(100), dp(1), lineColor));
        temporary.setStateListAnimator(null);
        temporary.setOnClickListener(view -> chooseDuration());
        LinearLayout.LayoutParams temporaryLayout = new LinearLayout.LayoutParams(-1, dp(52));
        temporaryLayout.topMargin = dp(12); content.addView(temporary, temporaryLayout);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(bgColor);
        scroll.addView(content);
        setContentView(scroll);
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent); setIntent(intent);
        blockedPackage = intent == null ? "" : intent.getStringExtra(TARGET_PACKAGE);
        if (blockedPackage == null) blockedPackage = "";
        render();
    }
    @Override public void finish() {
        dialogSlot.dismiss();
        super.finish();
    }
    @Override protected void onDestroy() {
        handler.removeCallbacks(refresh);
        dialogSlot.dismiss();
        super.onDestroy();
    }
    private void showTrackedDialog(AlertDialog.Builder builder) {
        if (isFinishing() || isDestroyed()) return;
        AlertDialog dialog = builder.create();
        DialogSlot.Handle handle = new DialogSlot.Handle() {
            @Override public boolean isShowing() { return dialog.isShowing(); }
            @Override public void dismiss() { dialog.dismiss(); }
        };
        dialogSlot.replace(handle);
        dialog.setOnDismissListener(d -> dialogSlot.clearIfMatch(handle));
        dialog.show();
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private TextView text(String value, int size, int color) {
        TextView view = new TextView(this); view.setText(value); view.setTextSize(size);
        view.setTextColor(color); view.setGravity(Gravity.CENTER);
        view.setPadding(0, dp(10), 0, dp(10)); return view;
    }
    @Override protected void onStart() {
        super.onStart();
        ContextCompat.registerReceiver(this, recovery, new IntentFilter(FocusRecovery.DISMISS_BLOCK), ContextCompat.RECEIVER_NOT_EXPORTED);
    }
    @Override protected void onStop() { unregisterReceiver(recovery); super.onStop(); }
    @Override protected void onResume() { super.onResume(); visible = true; FocusBlockOverlay.dismiss(); handler.post(refresh); }
    @Override protected void onPause() { visible = false; handler.removeCallbacks(refresh); super.onPause(); }
    private void render() {
        try {
            JSONObject observation = new FocusControl(this).observeSessionState();
            JSONObject snapshot = observation.getJSONObject("lock".equals(observation.optString("owner")) ? "lock" : "focus");
            JSONObject session = snapshot.optJSONObject("session");
            JSONObject protection = session == null ? null : session.optJSONObject("protection");
            if (protection == null || !protection.optBoolean("study") || protection.optBoolean("applicationsWithdrawn") || observation.optBoolean("needsReconcile")) { finish(); return; }
            if (!blockedPackage.isEmpty() && !FocusProtection.shouldBlock(this, observation, blockedPackage, "")) { finish(); return; }
            sessionId = session.optString("id");
            JSONObject grant = session.optJSONObject("temporaryAccess");
            boolean strict = session.optBoolean("strictMode") && session.optString("mode").equals("countdown");
            boolean lock = LockEngine.owns(session);
            boolean tempAllowed = protection.optBoolean("temporaryAccessAllowed", true);
            int remaining = grant == null ? 3 : grant.optInt("remainingUses");
            temporary.setVisibility(strict || lock || !tempAllowed ? android.view.View.GONE : android.view.View.VISIBLE);
            boolean canTemp = !granting && remaining > 0 && !blockedPackage.isEmpty();
            temporary.setEnabled(canTemp);
            temporary.setAlpha(canTemp ? 1f : 0.45f);
            temporary.setText(getString(R.string.focus_block_temporary_access, appLabel(blockedPackage), remaining));
            title.setText(session.optString("title"));
            long elapsed = snapshot.optLong("elapsedMs");
            long ms = lock ? snapshot.optLong("remainingMs") : session.optString("mode").equals("countdown") ? Math.max(0, session.optLong("targetMs") - elapsed) : elapsed;
            String formatted = formatClock(ms);
            time.setTextSize(formatted.length() > 5 ? 40 : 52);
            time.setText(formatted);
            String description = lock ? strict ? "严格锁机保护中 · 到期自动结束" : "普通锁机保护中 · 可返回确认解除" : strict ? "严格倒计时 · 不可临时放行" : session.optString("state").equals("paused")
                ? "计时已暂停 · 应用限制继续" : "本轮学霸模式保护中";
            if (!strict && grant != null && grant.optLong("remainingMs") > 0)
                description += "\n正在放行 " + grant.optString("targetLabel") + " · 剩余 " + (grant.optLong("remainingMs") + 999) / 1000 + " 秒";
            state.setText(description);
        } catch (Exception error) { finish(); }
    }
    static String formatClock(long ms) {
        long seconds = Math.max(0L, (ms + 999L) / 1000L);
        if (seconds >= 3600L)
            return String.format(Locale.ROOT, "%02d:%02d:%02d", seconds / 3600L, (seconds / 60L) % 60L, seconds % 60L);
        return String.format(Locale.ROOT, "%02d:%02d", seconds / 60L, seconds % 60L);
    }
    private String appLabel(String packageName) {
        try { return getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(packageName, 0)).toString(); }
        catch (Exception error) { return packageName; }
    }
    private void chooseDuration() {
        if (granting || blockedPackage.isEmpty()) return;
        final String target = blockedPackage, owner = sessionId;
        final int[] choice = {0};
        final int[] minutes = {1, 3, 5};
        showTrackedDialog(new AlertDialog.Builder(this).setTitle("临时打开 " + appLabel(blockedPackage))
            .setSingleChoiceItems(new String[]{"1 分钟", "3 分钟", "5 分钟"}, 0, (dialog, which) -> choice[0] = which)
            .setNegativeButton("取消", null)
            .setPositiveButton("打开应用", (dialog, which) -> grant(minutes[choice[0]], UUID.randomUUID().toString(), false, target, owner)));
    }
    private void grant(int minutes, String requestId, boolean confirmed, String target, String owner) {
        if (granting) return;
        granting = true; temporary.setEnabled(false);
        try {
            JSONObject result = new FocusControl(this).grantTemporaryAccess(new JSONObject().put("sessionId", owner)
                .put("targetPackage", target).put("durationMinutes", minutes).put("requestId", requestId)
                .put("replaceConfirmed", confirmed));
            String outcome = result.optString("status");
            if (outcome.equals("granted")) { finish(); return; }
            if (outcome.equals("confirmation-required")) {
                JSONObject current = result.getJSONObject("state");
                showTrackedDialog(new AlertDialog.Builder(this).setTitle("结束上一个临时放行？")
                    .setMessage("将立即结束 " + current.optString("targetLabel") + " 的放行，然后打开 " + appLabel(target) + "。新放行成功后扣一次。")
                    .setNegativeButton("取消", null)
                    .setPositiveButton("结束并打开", (dialog, which) -> grant(minutes, requestId, true, target, owner)));
            } else {
                showTrackedDialog(new AlertDialog.Builder(this).setTitle("未能临时打开")
                    .setMessage(result.optString("reason")).setPositiveButton("知道了", null));
            }
        } catch (Exception error) {
            showTrackedDialog(new AlertDialog.Builder(this).setTitle("未能临时打开").setMessage("请返回后重试：" + error.getMessage())
                .setPositiveButton("知道了", null));
        } finally { granting = false; if (!isFinishing()) render(); }
    }
    private void returnToFocus() {
        startActivity(new Intent(this, MainActivity.class).putExtra("returnToFocus", true)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }
}
