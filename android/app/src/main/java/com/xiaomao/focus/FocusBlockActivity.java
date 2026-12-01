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
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import java.util.function.Supplier;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;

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

    interface BlockBackend {
        JSONObject observeSessionState() throws Exception;
        boolean shouldBlock(JSONObject observation, String pkg) throws Exception;
        String resolveAppLabel(String pkg);
        JSONObject grantTemporaryAccess(JSONObject request) throws Exception;
    }

    static final class RenderState {
        final boolean shouldFinish;
        final String sessionId;
        final String title;
        final String clockText;
        final float clockSizeSp;
        final String stateText;
        final boolean showTemporary;
        final boolean temporaryEnabled;
        final String blockedLabel;
        final int remainingUses;

        RenderState(
            boolean shouldFinish,
            String sessionId,
            String title,
            String clockText,
            float clockSizeSp,
            String stateText,
            boolean showTemporary,
            boolean temporaryEnabled,
            String blockedLabel,
            int remainingUses
        ) {
            this.shouldFinish = shouldFinish;
            this.sessionId = sessionId;
            this.title = title;
            this.clockText = clockText;
            this.clockSizeSp = clockSizeSp;
            this.stateText = stateText;
            this.showTemporary = showTemporary;
            this.temporaryEnabled = temporaryEnabled;
            this.blockedLabel = blockedLabel;
            this.remainingUses = remainingUses;
        }

        static RenderState finishState() {
            return new RenderState(true, "", "", "", 52f, "", false, false, "", 0);
        }
    }

    static final class GrantOutcome {
        final String status;
        final String reason;
        final String currentTargetLabel;
        final String requestedTargetLabel;
        final String errorMessage;

        GrantOutcome(String status, String reason, String currentTargetLabel, String requestedTargetLabel, String errorMessage) {
            this.status = status;
            this.reason = reason;
            this.currentTargetLabel = currentTargetLabel;
            this.requestedTargetLabel = requestedTargetLabel;
            this.errorMessage = errorMessage;
        }
    }

    static RenderState buildRenderState(String blockedPkg, BlockBackend backend, boolean granting) {
        try {
            JSONObject observation = backend.observeSessionState();
            JSONObject snapshot = observation.getJSONObject("lock".equals(observation.optString("owner")) ? "lock" : "focus");
            JSONObject session = snapshot.optJSONObject("session");
            JSONObject protection = session == null ? null : session.optJSONObject("protection");
            if (protection == null || !protection.optBoolean("study") || protection.optBoolean("applicationsWithdrawn") || observation.optBoolean("needsReconcile")) {
                return RenderState.finishState();
            }
            if (blockedPkg != null && !blockedPkg.isEmpty() && !backend.shouldBlock(observation, blockedPkg)) {
                return RenderState.finishState();
            }
            String sessionId = session.optString("id");
            JSONObject grant = session.optJSONObject("temporaryAccess");
            boolean strict = session.optBoolean("strictMode") && "countdown".equals(session.optString("mode"));
            boolean lock = LockEngine.owns(session);
            boolean tempAllowed = protection.optBoolean("temporaryAccessAllowed", true);
            int remaining = grant == null ? 3 : grant.optInt("remainingUses");
            boolean showTemp = !(strict || lock || !tempAllowed);
            boolean canTemp = !granting && remaining > 0 && blockedPkg != null && !blockedPkg.isEmpty();
            String label = (blockedPkg == null || blockedPkg.isEmpty()) ? "" : backend.resolveAppLabel(blockedPkg);
            long elapsed = snapshot.optLong("elapsedMs");
            long ms = lock ? snapshot.optLong("remainingMs")
                : "countdown".equals(session.optString("mode")) ? Math.max(0L, session.optLong("targetMs") - elapsed) : elapsed;
            String formatted = formatClock(ms);
            float clockSizeSp = formatted.length() > 5 ? 40f : 52f;
            String description = lock
                ? (strict ? "严格锁机保护中 · 到期自动结束" : "普通锁机保护中 · 可返回确认解除")
                : (strict ? "严格倒计时 · 不可临时放行"
                    : ("paused".equals(session.optString("state")) ? "计时已暂停 · 应用限制继续" : "本轮学霸模式保护中"));
            if (!strict && grant != null && grant.optLong("remainingMs") > 0L) {
                description += "\n正在放行 " + grant.optString("targetLabel") + " · 剩余 " + (grant.optLong("remainingMs") + 999L) / 1000L + " 秒";
            }
            return new RenderState(
                false,
                sessionId,
                session.optString("title"),
                formatted,
                clockSizeSp,
                description,
                showTemp,
                canTemp,
                label,
                remaining
            );
        } catch (Exception error) {
            return RenderState.finishState();
        }
    }

    static void refreshAsync(
        Executor ioExecutor,
        Executor uiExecutor,
        long token,
        Supplier<Long> currentToken,
        String blockedPkg,
        BlockBackend backend,
        Consumer<RenderState> onResult
    ) {
        if (ioExecutor == null || uiExecutor == null || backend == null || onResult == null) return;
        ioExecutor.execute(() -> {
            if (currentToken != null && currentToken.get() != token) return;
            RenderState state = buildRenderState(blockedPkg, backend, false);
            if (currentToken != null && currentToken.get() != token) return;
            uiExecutor.execute(() -> {
                if (currentToken != null && currentToken.get() != token) return;
                onResult.accept(state);
            });
        });
    }

    static void grantAsync(
        Executor ioExecutor,
        Executor uiExecutor,
        String sessionId,
        String targetPkg,
        int minutes,
        String requestId,
        boolean confirmed,
        BlockBackend backend,
        Consumer<GrantOutcome> onResult
    ) {
        if (ioExecutor == null || uiExecutor == null || backend == null || onResult == null) return;
        ioExecutor.execute(() -> {
            GrantOutcome outcome;
            try {
                JSONObject result = backend.grantTemporaryAccess(
                    new JSONObject()
                        .put("sessionId", sessionId)
                        .put("targetPackage", targetPkg)
                        .put("durationMinutes", minutes)
                        .put("requestId", requestId)
                        .put("replaceConfirmed", confirmed)
                );
                String status = result.optString("status");
                String currentTargetLabel = "";
                String requestedTargetLabel = "";
                if ("confirmation-required".equals(status)) {
                    JSONObject current = result.getJSONObject("state");
                    currentTargetLabel = current.optString("targetLabel");
                    requestedTargetLabel = backend.resolveAppLabel(targetPkg);
                }
                outcome = new GrantOutcome(status, result.optString("reason"), currentTargetLabel, requestedTargetLabel, null);
            } catch (Exception error) {
                outcome = new GrantOutcome("error", "", "", "", error.getMessage());
            }
            final GrantOutcome finalOutcome = outcome;
            uiExecutor.execute(() -> onResult.accept(finalOutcome));
        });
    }

    private static final ExecutorService IO_EXECUTOR = Executors.newSingleThreadExecutor(r -> {
        Thread thread = new Thread(r, "cat-focus-block-io");
        thread.setDaemon(true);
        return thread;
    });
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final DialogSlot dialogSlot = new DialogSlot();
    private final AtomicLong renderGen = new AtomicLong(0L);
    private final Map<String, String> appLabelCache = new HashMap<>();
    private FocusControl cachedControl;
    static final String TARGET_PACKAGE = "blockedPackage";
    private TextView title, time, state;
    private Button temporary;
    private String blockedPackage = "", blockedAppLabel = "", sessionId = "";
    private boolean granting;
    private static volatile boolean visible;

    private FocusControl control() {
        FocusControl existing = cachedControl;
        if (existing == null) {
            existing = new FocusControl(this);
            cachedControl = existing;
        }
        return existing;
    }

    private final BlockBackend androidBackend = new BlockBackend() {
        @Override
        public JSONObject observeSessionState() throws Exception {
            return control().observeSessionState();
        }

        @Override
        public boolean shouldBlock(JSONObject observation, String pkg) throws Exception {
            return FocusProtection.shouldBlock(FocusBlockActivity.this, observation, pkg, "");
        }

        @Override
        public String resolveAppLabel(String pkg) {
            return appLabel(pkg);
        }

        @Override
        public JSONObject grantTemporaryAccess(JSONObject request) throws Exception {
            return control().grantTemporaryAccess(request);
        }
    };

    static boolean isVisible() { return visible; }
    private final BroadcastReceiver recovery = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { render(); }
    };
    private final Runnable refresh = new Runnable() {
        @Override public void run() {
            if (!visible || isFinishing() || isDestroyed()) return;
            render();
        }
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
        blockedAppLabel = "";
        render();
    }
    @Override public void finish() {
        renderGen.incrementAndGet();
        handler.removeCallbacks(refresh);
        dialogSlot.dismiss();
        super.finish();
    }
    @Override protected void onDestroy() {
        renderGen.incrementAndGet();
        handler.removeCallbacks(refresh);
        dialogSlot.dismiss();
        cachedControl = null;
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
    @Override protected void onPause() { visible = false; renderGen.incrementAndGet(); handler.removeCallbacks(refresh); super.onPause(); }
    private void render() {
        if (isFinishing() || isDestroyed()) return;
        handler.removeCallbacks(refresh);
        final long token = renderGen.incrementAndGet();
        final String pkgSnapshot = blockedPackage;
        refreshAsync(IO_EXECUTOR, handler::post, token, renderGen::get, pkgSnapshot, androidBackend, this::applyRenderState);
    }

    private void applyRenderState(RenderState rendered) {
        if (isFinishing() || isDestroyed()) return;
        if (rendered.shouldFinish) {
            finish();
            return;
        }
        sessionId = rendered.sessionId;
        blockedAppLabel = rendered.blockedLabel;
        temporary.setVisibility(rendered.showTemporary ? android.view.View.VISIBLE : android.view.View.GONE);
        boolean canTemp = !granting && rendered.temporaryEnabled;
        temporary.setEnabled(canTemp);
        temporary.setAlpha(canTemp ? 1f : 0.45f);
        temporary.setText(getString(R.string.focus_block_temporary_access, rendered.blockedLabel, rendered.remainingUses));
        title.setText(rendered.title);
        time.setTextSize(rendered.clockSizeSp);
        time.setText(rendered.clockText);
        state.setText(rendered.stateText);
        if (visible && !isFinishing() && !isDestroyed()) {
            handler.removeCallbacks(refresh);
            handler.postDelayed(refresh, 500);
        }
    }
    static String formatClock(long ms) {
        long seconds = Math.max(0L, (ms + 999L) / 1000L);
        if (seconds >= 3600L)
            return String.format(Locale.ROOT, "%02d:%02d:%02d", seconds / 3600L, (seconds / 60L) % 60L, seconds % 60L);
        return String.format(Locale.ROOT, "%02d:%02d", seconds / 60L, seconds % 60L);
    }
    private String appLabel(String packageName) {
        if (packageName == null || packageName.isEmpty()) return "";
        synchronized (appLabelCache) {
            String cached = appLabelCache.get(packageName);
            if (cached != null) return cached;
        }
        String resolved;
        try {
            resolved = getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(packageName, 0)).toString();
        } catch (Exception error) {
            resolved = packageName;
        }
        synchronized (appLabelCache) {
            appLabelCache.put(packageName, resolved);
        }
        return resolved;
    }
    private void chooseDuration() {
        if (granting || blockedPackage.isEmpty()) return;
        final String target = blockedPackage, owner = sessionId;
        final String label = blockedAppLabel.isEmpty() ? target : blockedAppLabel;
        final int[] choice = {0};
        final int[] minutes = {1, 3, 5};
        showTrackedDialog(new AlertDialog.Builder(this).setTitle("临时打开 " + label)
            .setSingleChoiceItems(new String[]{"1 分钟", "3 分钟", "5 分钟"}, 0, (dialog, which) -> choice[0] = which)
            .setNegativeButton("取消", null)
            .setPositiveButton("打开应用", (dialog, which) -> grant(minutes[choice[0]], UUID.randomUUID().toString(), false, target, owner)));
    }
    private void grant(int minutes, String requestId, boolean confirmed, String target, String owner) {
        if (granting) return;
        granting = true;
        temporary.setEnabled(false);
        grantAsync(IO_EXECUTOR, handler::post, owner, target, minutes, requestId, confirmed, androidBackend, outcome -> {
            try {
                if (isFinishing() || isDestroyed()) return;
                if (outcome.errorMessage != null) {
                    showTrackedDialog(new AlertDialog.Builder(this).setTitle("未能临时打开")
                        .setMessage("请返回后重试：" + outcome.errorMessage)
                        .setPositiveButton("知道了", null));
                } else if ("granted".equals(outcome.status)) {
                    finish();
                    return;
                } else if ("confirmation-required".equals(outcome.status)) {
                    showTrackedDialog(new AlertDialog.Builder(this).setTitle("结束上一个临时放行？")
                        .setMessage("将立即结束 " + outcome.currentTargetLabel + " 的放行，然后打开 " + outcome.requestedTargetLabel + "。新放行成功后扣一次。")
                        .setNegativeButton("取消", null)
                        .setPositiveButton("结束并打开", (dialog, which) -> grant(minutes, requestId, true, target, owner)));
                } else {
                    showTrackedDialog(new AlertDialog.Builder(this).setTitle("未能临时打开")
                        .setMessage(outcome.reason).setPositiveButton("知道了", null));
                }
            } finally {
                granting = false;
                if (!isFinishing() && !isDestroyed()) render();
            }
        });
    }
    private void returnToFocus() {
        startActivity(new Intent(this, MainActivity.class).putExtra("returnToFocus", true)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }
}
