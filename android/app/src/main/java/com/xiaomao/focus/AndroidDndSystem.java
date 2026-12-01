package com.xiaomao.focus;

import android.app.AutomaticZenRule;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.service.notification.Condition;
import android.service.notification.ZenPolicy;
import androidx.annotation.ChecksSdkIntAtLeast;
import androidx.annotation.RequiresApi;
import org.json.JSONObject;
import java.util.Map;

/** Original implementation using rule-local Android APIs, never the global DND setters. */
final class AndroidDndSystem implements DndSystem {
    private static final String NAME = "小猫专注 · 声音辅助";
    private final NotificationManager manager;
    private final ComponentName configuration;

    AndroidDndSystem(Context context) {
        manager = context.getSystemService(NotificationManager.class);
        configuration = new ComponentName(context, DndRuleActivity.class);
    }

    @ChecksSdkIntAtLeast(api = Build.VERSION_CODES.Q)
    public boolean supported() { return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && manager != null; }
    public boolean permissionGranted() { return manager != null && manager.isNotificationPolicyAccessGranted(); }
    public int globalFilter() { return manager == null ? 0 : manager.getCurrentInterruptionFilter(); }

    @RequiresApi(Build.VERSION_CODES.Q)
    private ZenPolicy policy() {
        ZenPolicy.Builder builder = new ZenPolicy.Builder().disallowAllSounds()
            .allowCalls(ZenPolicy.PEOPLE_TYPE_ANYONE).allowRepeatCallers(true)
            .allowAlarms(true).allowMedia(true).showAllVisualEffects();
        // Modern Android fills omitted policy fields from the user's defaults. Set every
        // sound category explicitly so a freshly created rule has an exact definition.
        if (Build.VERSION.SDK_INT >= 30) builder.allowConversations(ZenPolicy.CONVERSATION_SENDERS_NONE);
        if (Build.VERSION.SDK_INT >= 35) builder.allowPriorityChannels(false);
        return builder.build();
    }

    public String create(String condition) {
        if (!supported()) throw new IllegalStateException("此系统不支持独立的声音规则");
        return manager.addAutomaticZenRule(new AutomaticZenRule(NAME, null, configuration,
            Uri.parse(condition), policy(), NotificationManager.INTERRUPTION_FILTER_PRIORITY, true));
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private boolean matchesPolicy(ZenPolicy p) {
        if (p == null) return false;
        if (Build.VERSION.SDK_INT >= 30 && p.getPriorityCategoryConversations() != ZenPolicy.STATE_DISALLOW)
            return false;
        if (Build.VERSION.SDK_INT >= 35 && p.getPriorityChannelsAllowed() != ZenPolicy.STATE_DISALLOW)
            return false;
        return p.getPriorityCategoryCalls() == ZenPolicy.STATE_ALLOW
            && p.getPriorityCallSenders() == ZenPolicy.PEOPLE_TYPE_ANYONE
            && p.getPriorityCategoryRepeatCallers() == ZenPolicy.STATE_ALLOW
            && p.getPriorityCategoryAlarms() == ZenPolicy.STATE_ALLOW
            && p.getPriorityCategoryMedia() == ZenPolicy.STATE_ALLOW
            && p.getPriorityCategoryMessages() == ZenPolicy.STATE_DISALLOW
            && p.getPriorityCategoryEvents() == ZenPolicy.STATE_DISALLOW
            && p.getPriorityCategoryReminders() == ZenPolicy.STATE_DISALLOW
            && p.getPriorityCategorySystem() == ZenPolicy.STATE_DISALLOW
            && p.getVisualEffectAmbient() == ZenPolicy.STATE_ALLOW
            && p.getVisualEffectBadge() == ZenPolicy.STATE_ALLOW
            && p.getVisualEffectFullScreenIntent() == ZenPolicy.STATE_ALLOW
            && p.getVisualEffectLights() == ZenPolicy.STATE_ALLOW
            && p.getVisualEffectNotificationList() == ZenPolicy.STATE_ALLOW
            && p.getVisualEffectPeek() == ZenPolicy.STATE_ALLOW
            && p.getVisualEffectStatusBar() == ZenPolicy.STATE_ALLOW;
    }

    public Rule find(String condition) {
        if (!supported()) return null;
        for (Map.Entry<String, AutomaticZenRule> entry : manager.getAutomaticZenRules().entrySet())
            if (Uri.parse(condition).equals(entry.getValue().getConditionId())) return read(entry.getKey(), condition);
        return null;
    }

    public Rule read(String id, String condition) {
        if (!supported()) return null;
        AutomaticZenRule rule = manager.getAutomaticZenRule(id);
        if (rule == null) return null;
        boolean original = Uri.parse(condition).equals(rule.getConditionId())
            && NAME.equals(rule.getName()) && configuration.equals(rule.getConfigurationActivity())
            && rule.getOwner() == null
            && rule.getInterruptionFilter() == NotificationManager.INTERRUPTION_FILTER_PRIORITY
            && matchesPolicy(rule.getZenPolicy());
        Boolean active = null;
        if (Build.VERSION.SDK_INT >= 35) {
            int state = manager.getAutomaticZenRuleState(id);
            if (state == Condition.STATE_TRUE) active = true;
            else if (state == Condition.STATE_FALSE) active = false;
        }
        // Persist deterministic public business fields instead of Parcel bytes so OS OTA upgrades
        // never invalidate an unedited rule's fingerprint.
        String fingerprint = ruleFingerprint(rule);
        return new Rule(id, rule.getConditionId() == null ? "" : rule.getConditionId().toString(),
            fingerprint, original, rule.isEnabled(), active);
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    static String ruleFingerprint(AutomaticZenRule rule) {
        String conditionId = rule.getConditionId() == null ? null : rule.getConditionId().toString();
        String configurationActivity = rule.getConfigurationActivity() == null ? null : rule.getConfigurationActivity().flattenToString();
        return ruleFingerprint(
            rule.getName(),
            conditionId,
            configurationActivity,
            rule.getInterruptionFilter(),
            rule.isEnabled(),
            PolicySnapshot.from(rule.getZenPolicy())
        );
    }

    static String ruleFingerprint(
            String name,
            String conditionId,
            String configurationActivity,
            int interruptionFilter,
            boolean enabled,
            PolicySnapshot policy) {
        StringBuilder sb = new StringBuilder(256);
        sb.append("v1|name=").append(quoteField(name))
            .append("|conditionId=").append(quoteField(conditionId))
            .append("|configurationActivity=").append(quoteField(configurationActivity))
            .append("|interruptionFilter=").append(interruptionFilter)
            .append("|enabled=").append(enabled)
            .append("|policy=");
        if (policy == null) {
            sb.append("null");
        } else {
            sb.append('{')
                .append("calls=").append(policy.calls)
                .append(",callSenders=").append(policy.callSenders)
                .append(",repeatCallers=").append(policy.repeatCallers)
                .append(",alarms=").append(policy.alarms)
                .append(",media=").append(policy.media)
                .append(",messages=").append(policy.messages)
                .append(",messageSenders=").append(policy.messageSenders)
                .append(",events=").append(policy.events)
                .append(",reminders=").append(policy.reminders)
                .append(",system=").append(policy.system)
                .append(",visualAmbient=").append(policy.visualAmbient)
                .append(",visualBadge=").append(policy.visualBadge)
                .append(",visualFullScreenIntent=").append(policy.visualFullScreenIntent)
                .append(",visualLights=").append(policy.visualLights)
                .append(",visualNotificationList=").append(policy.visualNotificationList)
                .append(",visualPeek=").append(policy.visualPeek)
                .append(",visualStatusBar=").append(policy.visualStatusBar)
                .append(",conversations=").append(policy.conversations)
                .append(",conversationSenders=").append(policy.conversationSenders)
                .append(",priorityChannelsAllowed=").append(policy.priorityChannelsAllowed)
                .append('}');
        }
        return sb.toString();
    }

    private static String quoteField(String value) {
        return value == null ? "null" : JSONObject.quote(value);
    }

    static final class PolicySnapshot {
        final int calls;
        final int callSenders;
        final int repeatCallers;
        final int alarms;
        final int media;
        final int messages;
        final int messageSenders;
        final int events;
        final int reminders;
        final int system;
        final int visualAmbient;
        final int visualBadge;
        final int visualFullScreenIntent;
        final int visualLights;
        final int visualNotificationList;
        final int visualPeek;
        final int visualStatusBar;
        final int conversations;
        final int conversationSenders;
        final int priorityChannelsAllowed;

        PolicySnapshot(
                int calls,
                int callSenders,
                int repeatCallers,
                int alarms,
                int media,
                int messages,
                int messageSenders,
                int events,
                int reminders,
                int system,
                int visualAmbient,
                int visualBadge,
                int visualFullScreenIntent,
                int visualLights,
                int visualNotificationList,
                int visualPeek,
                int visualStatusBar,
                int conversations,
                int conversationSenders,
                int priorityChannelsAllowed) {
            this.calls = calls;
            this.callSenders = callSenders;
            this.repeatCallers = repeatCallers;
            this.alarms = alarms;
            this.media = media;
            this.messages = messages;
            this.messageSenders = messageSenders;
            this.events = events;
            this.reminders = reminders;
            this.system = system;
            this.visualAmbient = visualAmbient;
            this.visualBadge = visualBadge;
            this.visualFullScreenIntent = visualFullScreenIntent;
            this.visualLights = visualLights;
            this.visualNotificationList = visualNotificationList;
            this.visualPeek = visualPeek;
            this.visualStatusBar = visualStatusBar;
            this.conversations = conversations;
            this.conversationSenders = conversationSenders;
            this.priorityChannelsAllowed = priorityChannelsAllowed;
        }

        @RequiresApi(Build.VERSION_CODES.Q)
        static PolicySnapshot from(ZenPolicy policy) {
            if (policy == null) return null;
            return new PolicySnapshot(
                policy.getPriorityCategoryCalls(),
                policy.getPriorityCallSenders(),
                policy.getPriorityCategoryRepeatCallers(),
                policy.getPriorityCategoryAlarms(),
                policy.getPriorityCategoryMedia(),
                policy.getPriorityCategoryMessages(),
                policy.getPriorityMessageSenders(),
                policy.getPriorityCategoryEvents(),
                policy.getPriorityCategoryReminders(),
                policy.getPriorityCategorySystem(),
                policy.getVisualEffectAmbient(),
                policy.getVisualEffectBadge(),
                policy.getVisualEffectFullScreenIntent(),
                policy.getVisualEffectLights(),
                policy.getVisualEffectNotificationList(),
                policy.getVisualEffectPeek(),
                policy.getVisualEffectStatusBar(),
                Build.VERSION.SDK_INT >= 30 ? policy.getPriorityCategoryConversations() : ZenPolicy.STATE_UNSET,
                Build.VERSION.SDK_INT >= 30 ? policy.getPriorityConversationSenders() : ZenPolicy.CONVERSATION_SENDERS_UNSET,
                Build.VERSION.SDK_INT >= 35 ? policy.getPriorityChannelsAllowed() : ZenPolicy.STATE_UNSET
            );
        }
    }

    public void activate(String id, String condition) {
        if (!supported()) throw new IllegalStateException("此系统不支持独立的声音规则");
        manager.setAutomaticZenRuleState(id, new Condition(Uri.parse(condition), NAME,
            Condition.STATE_TRUE));
    }

    public boolean remove(String id) { return supported() && manager.removeAutomaticZenRule(id); }
}
