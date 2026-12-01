package com.xiaomao.focus;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class RemindersScheduleTest {
    private static final class FakeSyncBackend implements Reminders.SyncBackend {
        Set<String> storedIds = new HashSet<>();
        JSONObject data;
        long now;
        final List<Integer> cancelledIds = new ArrayList<>();
        final List<Reminders.PendingAlarm> scheduledAlarms = new ArrayList<>();
        Long refreshDue;

        FakeSyncBackend(JSONObject data, long now) {
            this.data = data;
            this.now = now;
        }

        @Override public Set<String> readOldIds() { return new HashSet<>(storedIds); }
        @Override public void saveIds(Set<String> ids) { storedIds = new HashSet<>(ids); }
        @Override public void clearIds() { storedIds.clear(); }
        @Override public JSONObject readData() { return data; }
        @Override public void cancelSchedule(int id) { cancelledIds.add(id); }
        @Override public void scheduleAlarm(int id, long due, String title, String text) {
            scheduledAlarms.add(new Reminders.PendingAlarm(id, due, title, text));
        }
        @Override public void scheduleRefresh(long due) { refreshDue = due; }
        @Override public long now() { return now; }
    }

    @Test
    public void isolatesMalformedEventCourseAndMovedExceptionWithoutDroppingValidOrRefreshAlarms() throws Exception {
        Calendar base = Calendar.getInstance();
        base.set(Calendar.HOUR_OF_DAY, 8);
        base.set(Calendar.MINUTE, 0);
        base.set(Calendar.SECOND, 0);
        base.set(Calendar.MILLISECOND, 0);
        long now = base.getTimeInMillis();

        Calendar tomorrow = (Calendar) base.clone();
        tomorrow.add(Calendar.DAY_OF_YEAR, 1);
        String tomorrowDate = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(tomorrow.getTime());
        int tomorrowWeekday = ((tomorrow.get(Calendar.DAY_OF_WEEK) + 5) % 7) + 1;

        Calendar monday = (Calendar) base.clone();
        monday.add(Calendar.DAY_OF_YEAR, -7);
        String semesterStart = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(monday.getTime());

        JSONArray events = new JSONArray()
            .put(new JSONObject().put("id", "bad-event").put("title", "坏日程").put("start", "bad").put("repeat", "none").put("reminderMinutes", 10))
            .put(new JSONObject().put("id", "good-event").put("title", "英语听力").put("start", tomorrowDate + "T14:00").put("repeat", "none").put("reminderMinutes", 15));

        JSONArray semesters = new JSONArray()
            .put(new JSONObject()
                .put("id", "sem-1")
                .put("startDate", semesterStart)
                .put("weeks", 20)
                .put("periods", new JSONArray().put(new JSONObject().put("start", "10:00"))))
            .put(new JSONObject()
                .put("id", "sem-bad")
                .put("startDate", "not-a-date")
                .put("weeks", 20)
                .put("periods", new JSONArray().put(new JSONObject().put("start", "10:00"))));

        JSONArray courses = new JSONArray()
            .put(new JSONObject()
                .put("id", "bad-period-course")
                .put("semesterId", "sem-1")
                .put("title", "越界课")
                .put("weekday", tomorrowWeekday)
                .put("firstPeriod", 99)
                .put("firstWeek", 1)
                .put("lastWeek", 20)
                .put("parity", "all")
                .put("reminderMinutes", 10))
            .put(new JSONObject()
                .put("id", "good-course")
                .put("semesterId", "sem-1")
                .put("title", "高等数学")
                .put("room", "A101")
                .put("weekday", tomorrowWeekday)
                .put("firstPeriod", 1)
                .put("firstWeek", 1)
                .put("lastWeek", 2)
                .put("parity", "all")
                .put("reminderMinutes", 10));

        JSONArray eventExceptions = new JSONArray()
            .put(new JSONObject().put("eventId", "good-event").put("date", "2099-01-01").put("start", "not-a-timestamp"))
            .put(new JSONObject().put("eventId", "good-event").put("date", tomorrowDate + "-moved").put("start", tomorrowDate + "T18:00").put("title", "调期英语"));

        JSONObject data = new JSONObject()
            .put("preferences", new JSONObject().put("activeSemesterId", "sem-1"))
            .put("events", events)
            .put("semesters", semesters)
            .put("courses", courses)
            .put("eventExceptions", eventExceptions);

        FakeSyncBackend backend = new FakeSyncBackend(data, now);
        backend.storedIds.add("12345");

        Reminders.sync(backend);

        assertEquals(List.of(12345), backend.cancelledIds);
        assertEquals(3, backend.scheduledAlarms.size());
        List<String> titles = new ArrayList<>();
        for (Reminders.PendingAlarm alarm : backend.scheduledAlarms) {
            titles.add(alarm.title);
        }
        assertTrue(titles.contains("英语听力"));
        assertTrue(titles.contains("高等数学"));
        assertTrue(titles.contains("调期英语"));
        assertEquals(3, backend.storedIds.size());
        assertEquals(Long.valueOf(now + 86_400_000L), backend.refreshDue);
    }

    @Test
    public void missingPreferencesDoesNotAbortSyncOrDropRefreshAlarm() throws Exception {
        long now = 1_700_000_000_000L;
        JSONObject data = new JSONObject()
            .put("courses", new JSONArray().put(new JSONObject()
                .put("id", "c1")
                .put("semesterId", "sem-1")
                .put("weekday", 1)
                .put("reminderMinutes", 10)))
            .put("semesters", new JSONArray().put(new JSONObject()
                .put("id", "sem-1")
                .put("startDate", "bad-date")
                .put("weeks", 10)));

        FakeSyncBackend backend = new FakeSyncBackend(data, now);
        Reminders.sync(backend);

        assertTrue(backend.scheduledAlarms.isEmpty());
        assertTrue(backend.storedIds.isEmpty());
        assertEquals(Long.valueOf(now + 86_400_000L), backend.refreshDue);
    }
}
