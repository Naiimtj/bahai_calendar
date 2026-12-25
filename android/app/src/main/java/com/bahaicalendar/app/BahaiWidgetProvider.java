package com.bahaicalendar.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.os.Build;
import android.os.Bundle;
import android.util.AtomicFile;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.ArrayList;
import java.util.Locale;
import java.util.List;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class BahaiWidgetProvider extends AppWidgetProvider {
    private static final String ACTION_SUNSET_UPDATE =
        "com.bahaicalendar.app.action.WIDGET_SUNSET_UPDATE";
    private static final int[] EVENT_SLOT_IDS = {
        R.id.widget_cell_event,
        R.id.widget_cell_event_2,
        R.id.widget_cell_event_3
    };
    private static final int[] EVENT_SLOT_BACKGROUND_IDS = {
        R.id.widget_cell_event_background,
        R.id.widget_cell_event_2_background,
        R.id.widget_cell_event_3_background
    };
    private static final int[] EVENT_SLOT_CONTAINER_IDS = {
        R.id.widget_cell_event_slot,
        R.id.widget_cell_event_2_slot,
        R.id.widget_cell_event_3_slot
    };

    public static class BadiDate extends BahaiWidgetProvider {}
    public static class GregorianDate extends BahaiWidgetProvider {}
    public static class MixedDate extends BahaiWidgetProvider {}
    public static class BadiMonth extends BahaiWidgetProvider {}
    public static class GregorianMonth extends BahaiWidgetProvider {}
    public static class MixedMonth extends BahaiWidgetProvider {}
    public static class GregorianFourWeeks extends BahaiWidgetProvider {}
    public static class BadiFourWeeks extends BahaiWidgetProvider {}
    public static class FourWeeks extends BahaiWidgetProvider {}
    public static class FullGregorianMonth extends BahaiWidgetProvider {}
    public static class FullBadiMonth extends BahaiWidgetProvider {}
    public static class FullMixedMonth extends BahaiWidgetProvider {}

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        Class<?>[] providers = { BadiDate.class, GregorianDate.class, MixedDate.class,
            BadiMonth.class, GregorianMonth.class, MixedMonth.class,
            GregorianFourWeeks.class, BadiFourWeeks.class, FourWeeks.class,
            FullGregorianMonth.class, FullBadiMonth.class, FullMixedMonth.class };
        for (Class<?> provider : providers) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, provider));
            for (int id : ids) render(context, manager, id, provider);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id, getClass());
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager,
        int id, Bundle newOptions) {
        render(context, manager, id, getClass());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_SUNSET_UPDATE.equals(intent.getAction())) {
            refreshAll(context);
        } else if (Intent.ACTION_DATE_CHANGED.equals(intent.getAction())
            || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            onUpdate(context, manager, manager.getAppWidgetIds(new ComponentName(context, getClass())));
        }
    }

    private static void render(Context context, AppWidgetManager manager, int id, Class<?> provider) {
        JSONObject snapshot = load(context);
        Calendar displayDay = new GregorianCalendar();
        JSONObject today = null;
        HashMap<String, JSONObject> days = new HashMap<>();
        if (snapshot != null) {
            JSONArray entries = snapshot.optJSONArray("days");
            for (int index = 0; entries != null && index < entries.length(); index++) {
                JSONObject day = entries.optJSONObject(index);
                if (day != null) days.put(day.optString("date"), day);
            }
            JSONObject calendarDay = days.get(key(displayDay));
            if (calendarDay != null && calendarDay.has("sunset")
                && System.currentTimeMillis() >= calendarDay.optDouble("sunset")) {
                displayDay.add(Calendar.DAY_OF_MONTH, 1);
            }
            today = days.get(key(displayDay));
        }

        boolean dateWidget = provider == BadiDate.class || provider == GregorianDate.class
            || provider == MixedDate.class;
        boolean compactMonthWidget = provider == BadiMonth.class || provider == GregorianMonth.class
            || provider == MixedMonth.class;
        int layout = dateWidget ? R.layout.widget_date
            : (compactMonthWidget ? R.layout.widget_month : R.layout.widget_calendar);
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        if (dateWidget) {
            int minimumHeight = manager.getAppWidgetOptions(id).getInt(
                AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,
                110
            );
            float numberSize = Math.max(26f, Math.min(52f, minimumHeight - 80f));
            views.setTextViewTextSize(
                R.id.widget_number,
                TypedValue.COMPLEX_UNIT_SP,
                numberSize
            );
        }
        views.setInt(dateWidget ? R.id.widget_date : R.id.widget_calendar,
            "setLayoutDirection", snapshot != null && snapshot.optBoolean("rtl")
                ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        views.setOnClickPendingIntent(dateWidget ? R.id.widget_date : R.id.widget_calendar,
            PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (today == null) {
            views.setTextViewText(R.id.widget_heading, context.getString(R.string.app_name));
            if (dateWidget) {
                views.setTextViewText(R.id.widget_number, "--");
                views.setTextViewText(R.id.widget_subtitle, "");
                views.setTextViewText(R.id.widget_event, "");
                views.setTextViewText(R.id.widget_footer, "");
            } else {
                views.removeAllViews(R.id.widget_weekdays);
                views.removeAllViews(R.id.widget_grid);
            }
        } else if (dateWidget) {
            renderDate(context, views, snapshot, today, displayDay,
                provider == BadiDate.class, provider == MixedDate.class);
        } else {
            renderGrid(context, views, snapshot, days, today, displayDay, provider);
        }
        manager.updateAppWidget(id, views);
        scheduleNextSunsetUpdate(context, snapshot);
    }

    private static void scheduleNextSunsetUpdate(Context context, JSONObject snapshot) {
        AlarmManager alarmManager = context.getSystemService(AlarmManager.class);
        if (alarmManager == null) return;

        Intent intent = new Intent(context, BadiDate.class);
        intent.setAction(ACTION_SUNSET_UPDATE);
        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        alarmManager.cancel(pendingIntent);

        long now = System.currentTimeMillis();
        long nextSunset = Long.MAX_VALUE;
        JSONArray days = snapshot == null ? null : snapshot.optJSONArray("days");
        for (int index = 0; days != null && index < days.length(); index++) {
            JSONObject day = days.optJSONObject(index);
            if (day == null || !day.has("sunset")) continue;
            long sunset = (long) day.optDouble("sunset", 0);
            if (sunset > now && sunset < nextSunset) nextSunset = sunset;
        }
        if (nextSunset == Long.MAX_VALUE) return;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                && !alarmManager.canScheduleExactAlarms()) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextSunset, pendingIntent);
            } else {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    nextSunset,
                    pendingIntent
                );
            }
        } catch (SecurityException error) {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextSunset, pendingIntent);
        }
    }

    private static JSONObject load(Context context) {
        try {
            byte[] bytes = new AtomicFile(new File(context.getFilesDir(), "widget-snapshot.json")).readFully();
            JSONObject snapshot = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
            return snapshot.optInt("version") == 5 ? snapshot : null;
        } catch (IOException | JSONException error) {
            return null;
        }
    }

    private static void renderDate(Context context, RemoteViews views, JSONObject snapshot, JSONObject day,
        Calendar now, boolean badi, boolean mixed) {
        Locale locale = locale(snapshot);
        String month = month(snapshot, day.optInt("month"));
        String monthMeaning = meaning(snapshot, day.optInt("month"));
        String badiHeading = monthMeaning.isEmpty() ? month : month + " (" + monthMeaning + ")";
        views.setTextViewText(R.id.widget_heading, badi
            ? badiHeading
            : format(now.getTime(), "LLLL yyyy", locale));
        views.setTextViewText(R.id.widget_subtitle, badi
            ? badiWeekday(snapshot, now) : format(now.getTime(), "EEEE", locale));
        views.setTextViewText(R.id.widget_number, badi
            ? String.valueOf(day.optInt("day")) : format(now.getTime(), "d", locale));
        views.setTextViewText(R.id.widget_footer, badi
            ? format(now.getTime(), "EEE d MMM", locale)
            : mixed
                ? compactBadiDate(snapshot, day)
                : day.optInt("day") + " " + month + " " + day.optInt("year"));
        JSONArray events = day.optJSONArray("events");
        views.setTextViewText(R.id.widget_event, "");
        views.setInt(R.id.widget_event, "setBackgroundColor", Color.TRANSPARENT);
        views.setViewPadding(R.id.widget_event, 0, 0, 0, 0);
        for (int index = 0; events != null && index < events.length(); index++) {
            JSONObject event = events.optJSONObject(index);
            if (event != null) {
                String title = event.optString("title");
                if (event.optBoolean("isReminder", false)) {
                    title = (event.optBoolean("isCompleted", false) ? "✓ " : "☐ ") + title;
                }
                int hiddenEvents = day.optInt("more", 0) + Math.max(events.length() - index - 1, 0);
                if (hiddenEvents > 0) title += " +" + hiddenEvents;
                views.setTextViewText(R.id.widget_event, title);
                int color = eventColor(context, event);
                views.setInt(R.id.widget_event, "setBackgroundColor", withAlpha(color, 51));
                views.setTextColor(R.id.widget_event, color);
                int horizontal = dp(context, 6);
                int vertical = dp(context, 2);
                views.setViewPadding(R.id.widget_event, horizontal, vertical, horizontal, vertical);
                break;
            }
        }
    }

    private static void renderGrid(Context context, RemoteViews views, JSONObject snapshot,
        HashMap<String, JSONObject> days, JSONObject today, Calendar displayDay, Class<?> provider) {
        Calendar now = (Calendar) displayDay.clone();
        boolean badi = provider == BadiMonth.class || provider == BadiFourWeeks.class
            || provider == FullBadiMonth.class;
        boolean mixed = provider == MixedMonth.class || provider == FourWeeks.class
            || provider == FullMixedMonth.class;
        boolean compact = provider == BadiMonth.class || provider == GregorianMonth.class
            || provider == MixedMonth.class;
        boolean fourWeeks = provider == GregorianFourWeeks.class || provider == BadiFourWeeks.class
            || provider == FourWeeks.class;
        boolean rtl = snapshot.optBoolean("rtl");
        Locale locale = locale(snapshot);
        String heading = badi
            ? month(snapshot, today.optInt("month")) + " " + today.optInt("year")
            : format(now.getTime(), "LLLL yyyy", locale);
        if (mixed && !compact) {
            heading += "  /  " + month(snapshot, today.optInt("month")) + " " + today.optInt("year");
        }
        views.setTextViewText(R.id.widget_heading, heading);
        views.removeAllViews(R.id.widget_weekdays);
        views.removeAllViews(R.id.widget_grid);
        int cellLayout = compact ? R.layout.widget_month_cell : R.layout.widget_cell;
        JSONArray initials = snapshot.optJSONArray("weekdayInitials");
        RemoteViews weekdayRow = new RemoteViews(context.getPackageName(), R.layout.widget_weekday_row);
        for (int col = 0; col < 7; col++) {
            RemoteViews cell = new RemoteViews(context.getPackageName(), cellLayout);
            cell.setTextViewText(R.id.widget_cell_number,
                initials != null ? initials.optString(col, "") : "");
            cell.setTextColor(R.id.widget_cell_number, context.getColor(R.color.widget_muted));
            if (!compact) clearEventSlots(cell);
            weekdayRow.addView(R.id.widget_row, cell);
        }
        views.addView(R.id.widget_weekdays, weekdayRow);

        if (badi && !fourWeeks) now.add(Calendar.DAY_OF_MONTH, 1 - today.optInt("day"));
        else if (!badi && !fourWeeks) now.set(Calendar.DAY_OF_MONTH, 1);
        int firstWeekday = snapshot.optInt("firstWeekday", 1);
        int leading = (now.get(Calendar.DAY_OF_WEEK) - 1 - firstWeekday + 14) % 7;
        int length = badi ? (today.optInt("month") == 0 ? badiMonthLength(days, today) : 19)
            : now.getActualMaximum(Calendar.DAY_OF_MONTH);
        int rows = fourWeeks ? 4 : (leading + length + 6) / 7;
        now.add(Calendar.DAY_OF_MONTH, -leading);
        String todayKey = key(displayDay);
        for (int row = 0; row < rows; row++) {
            RemoteViews rowView = new RemoteViews(context.getPackageName(), R.layout.widget_row);
            for (int col = 0; col < 7; col++) {
                boolean inMonth = fourWeeks || (row * 7 + col >= leading && row * 7 + col < leading + length);
                JSONObject entry = days.get(key(now));
                RemoteViews cell = new RemoteViews(context.getPackageName(), cellLayout);
                boolean weekend = inMonth && isWeekend(now);
                cell.setInt(R.id.widget_cell, "setBackgroundColor",
                    weekend ? withAlpha(Color.BLACK, 14) : Color.TRANSPARENT);
                String number = badi ? (entry == null ? "" : String.valueOf(entry.optInt("day")))
                    : String.valueOf(now.get(Calendar.DAY_OF_MONTH));
                cell.setTextViewText(R.id.widget_cell_number, inMonth ? number : "");
                boolean isToday = todayKey.equals(key(now));
                JSONObject starEvent = inMonth ? firstBahaiEvent(entry) : null;
                renderDayNumber(context, cell, starEvent, inMonth && isToday, compact);
                if (compact) {
                    String secondaryText = mixed && inMonth && entry != null
                        ? compactBadiDate(snapshot, entry) : "";
                    cell.setTextViewText(R.id.widget_cell_badi, secondaryText);
                    cell.setViewVisibility(R.id.widget_cell_badi,
                        secondaryText.isEmpty() ? View.GONE : View.VISIBLE);
                } else {
                    clearEventSlots(cell);
                    String secondaryText = mixed && inMonth && entry != null
                        ? compactBadiDate(snapshot, entry) : "";
                    cell.setTextViewText(R.id.widget_cell_badi, secondaryText);
                    cell.setViewVisibility(R.id.widget_cell_badi,
                        secondaryText.isEmpty() ? View.GONE : View.VISIBLE);
                    int slotOffset = 0;
                    int eventLimit = Math.min(rows == 6 ? 2 : 3, EVENT_SLOT_IDS.length);
                    JSONArray events = inMonth && entry != null ? entry.optJSONArray("events") : null;
                    int hiddenEvents = inMonth && entry != null ? entry.optInt("more", 0) : 0;
                    int highestVisibleLane = -1;
                    for (int index = 0; events != null && index < events.length(); index++) {
                        JSONObject event = events.optJSONObject(index);
                        if (event == null) continue;
                        int lane = event.optInt("lane", index);
                        if (lane >= eventLimit) hiddenEvents++;
                        if (lane >= 0 && lane < eventLimit) {
                            highestVisibleLane = Math.max(highestVisibleLane, lane);
                        }
                    }
                    if (hiddenEvents > 0 && inMonth) {
                        cell.setTextViewText(R.id.widget_cell_number, number + "+" + hiddenEvents);
                        cell.setTextViewTextSize(
                            R.id.widget_cell_number,
                            TypedValue.COMPLEX_UNIT_DIP,
                            10
                        );
                    }
                    prepareEventSlots(cell, slotOffset, highestVisibleLane + 1);
                    for (int index = 0; events != null && index < events.length(); index++) {
                        JSONObject event = events.optJSONObject(index);
                        if (event == null) continue;
                        int lane = event.optInt("lane", index);
                        if (lane < 0 || lane >= eventLimit) continue;
                        int gridIndex = row * 7 + col;
                        boolean previousCellDisplayed = col > 0
                            && (fourWeeks || gridIndex - 1 >= leading);
                        boolean nextCellDisplayed = col < 6
                            && (fourWeeks || gridIndex + 1 < leading + length);
                        boolean continuesFromPreviousDay = event.optBoolean("continuesFromPreviousDay", false)
                            && previousCellDisplayed;
                        boolean continuesIntoNextDay = event.optBoolean("continuesIntoNextDay", false)
                            && nextCellDisplayed;
                        boolean filled = usesFilledBackground(event);
                        showEventChip(context, cell, slotOffset + lane,
                            event.optString("title"), eventColor(context, event), col, rtl,
                            continuesFromPreviousDay, continuesIntoNextDay,
                            event.optBoolean("isReminder", false),
                            event.optBoolean("isCompleted", false), filled);
                    }
                }
                rowView.addView(R.id.widget_row_cells, cell);
                now.add(Calendar.DAY_OF_MONTH, 1);
            }

            views.addView(R.id.widget_grid, rowView);
        }
    }

    private static int badiMonthLength(HashMap<String, JSONObject> days, JSONObject today) {
        int length = 4;
        for (JSONObject day : days.values()) {
            if (day.optInt("year") == today.optInt("year") && day.optInt("month") == 0) {
                length = Math.max(length, day.optInt("day"));
            }
        }
        return length;
    }

    private static String month(JSONObject snapshot, int index) {
        JSONArray months = snapshot.optJSONArray("months");
        JSONObject value = months == null ? null : months.optJSONObject(index);
        return value == null ? "" : value.optString("name");
    }

    private static String meaning(JSONObject snapshot, int index) {
        JSONArray months = snapshot.optJSONArray("months");
        JSONObject value = months == null ? null : months.optJSONObject(index);
        return value == null ? "" : value.optString("meaning");
    }

    private static String compactBadiDate(JSONObject snapshot, JSONObject day) {
        String monthName = month(snapshot, day.optInt("month"));
        int characters = monthName.codePointCount(0, monthName.length());
        int prefixEnd = monthName.offsetByCodePoints(0, Math.min(3, characters));
        return monthName.substring(0, prefixEnd) + " " + day.optInt("day");
    }

    private static String badiWeekday(JSONObject snapshot, Calendar now) {
        JSONArray weekdays = snapshot.optJSONArray("badiWeekdays");
        return weekdays == null ? "" : weekdays.optString(now.get(Calendar.DAY_OF_WEEK) - 1, "");
    }

    private static Locale locale(JSONObject snapshot) {
        return Locale.forLanguageTag(snapshot.optString("lang", "en"));
    }

    private static String format(Date date, String pattern, Locale locale) {
        SimpleDateFormat formatter = new SimpleDateFormat(pattern, locale);
        formatter.setCalendar(new GregorianCalendar(TimeZone.getDefault(), locale));
        return formatter.format(date);
    }

    private static String key(Calendar date) {
        return String.format(Locale.ROOT, "%04d-%02d-%02d", date.get(Calendar.YEAR),
            date.get(Calendar.MONTH) + 1, date.get(Calendar.DAY_OF_MONTH));
    }

    private static int eventColor(Context context, JSONObject event) {
        String kind = event.optString("kind");
        if ("holyDay".equals(kind)) return context.getColor(R.color.widget_holy_day);
        if ("feast".equals(kind)) return context.getColor(R.color.widget_feast);
        if ("ridvan".equals(kind)) return context.getColor(R.color.widget_ridvan);
        if ("personal".equals(kind)) {
            String color = event.optString("color", "");
            if (!color.isEmpty()) {
                try {
                    return Color.parseColor(color);
                } catch (IllegalArgumentException error) {
                    return context.getColor(R.color.widget_accent);
                }
            }
        }
        return context.getColor(R.color.widget_accent);
    }

    private static JSONObject firstBahaiEvent(JSONObject day) {
        if (day == null) return null;
        JSONArray events = day.optJSONArray("events");
        for (int index = 0; events != null && index < events.length(); index++) {
            JSONObject event = events.optJSONObject(index);
            if (event != null && !"personal".equals(event.optString("kind"))) return event;
        }
        return null;
    }

    private static boolean isWeekSpanEvent(JSONObject event) {
        return "personal".equals(event.optString("kind"))
            && !event.optString("spanId", "").isEmpty();
    }

    private static boolean usesFilledBackground(JSONObject event) {
        String kind = event.optString("kind");
        return !"personal".equals(kind) || event.optBoolean("allDay", true);
    }

    private static final class WeekSpanSegment {
        final String id;
        final int lane;
        int startColumn;
        int endColumn;
        JSONObject event;

        WeekSpanSegment(String id, int lane, int column, JSONObject event) {
            this.id = id;
            this.lane = lane;
            this.startColumn = column;
            this.endColumn = column;
            this.event = event;
        }
    }

    private static Bitmap weekSpanBitmap(Context context, List<JSONObject> weekDays,
        int eventLimit, int slotOffset, boolean rtl, boolean mixedMode) {
        HashMap<String, WeekSpanSegment> grouped = new HashMap<>();

        for (int column = 0; column < weekDays.size(); column++) {
            JSONObject day = weekDays.get(column);
            if (day == null) continue;
            JSONArray events = day.optJSONArray("events");
            for (int index = 0; events != null && index < events.length(); index++) {
                JSONObject event = events.optJSONObject(index);
                if (event == null || !isWeekSpanEvent(event)) continue;
                int lane = event.optInt("lane", index);
                if (lane < 0 || lane >= eventLimit) continue;
                String spanId = event.optString("spanId", "");
                String key = spanId + "#" + lane;
                WeekSpanSegment existing = grouped.get(key);
                if (existing == null) {
                    grouped.put(key, new WeekSpanSegment(key, lane, column, event));
                } else {
                    existing.startColumn = Math.min(existing.startColumn, column);
                    existing.endColumn = Math.max(existing.endColumn, column);
                    if (existing.event.optBoolean("continuesFromPreviousDay", false)
                        && !event.optBoolean("continuesFromPreviousDay", false)) {
                        existing.event = event;
                    }
                }
            }
        }

        if (grouped.isEmpty()) return null;

        ArrayList<WeekSpanSegment> segments = new ArrayList<>(grouped.values());
        segments.sort((left, right) -> {
            if (left.lane != right.lane) return Integer.compare(left.lane, right.lane);
            return Integer.compare(left.startColumn, right.startColumn);
        });

        int bitmapWidth = 700;
        int bitmapHeight = mixedMode ? 90 : 78;
        float cellWidth = bitmapWidth / 7f;
        float laneHeight = mixedMode ? 12f : 11f;
        float laneGap = mixedMode ? 1f : 0f;
        float firstLaneY = mixedMode ? 23f : 16f;
        float laneStep = laneHeight + laneGap;
        float textSize = mixedMode ? 11f : 10f;
        float colorBarWidth = 2f;

        Bitmap bitmap = Bitmap.createBitmap(bitmapWidth, bitmapHeight, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setStyle(Paint.Style.FILL);

        Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        textPaint.setStyle(Paint.Style.FILL);
        textPaint.setColor(Color.WHITE);
        textPaint.setTextSize(textSize);

        Paint barPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        barPaint.setStyle(Paint.Style.FILL);

        for (WeekSpanSegment segment : segments) {
            int physicalStartColumn = rtl ? 6 - segment.endColumn : segment.startColumn;
            int physicalEndColumn = rtl ? 6 - segment.startColumn : segment.endColumn;
            float left = physicalStartColumn * cellWidth + 1f;
            float right = (physicalEndColumn + 1) * cellWidth - 1f;
            float top = firstLaneY + (slotOffset + segment.lane) * laneStep;
            float bottom = top + laneHeight;
            int color = eventColor(context, segment.event);
            boolean filled = usesFilledBackground(segment.event);
            fillPaint.setColor(withAlpha(color, 51));
            barPaint.setColor(color);
            textPaint.setColor(color);

            RectF rect = new RectF(left, top, right, bottom);
            if (filled) {
                canvas.drawRoundRect(rect, 3f, 3f, fillPaint);
            }

            if (filled) {
                if (rtl) {
                    canvas.drawRect(right - colorBarWidth, top, right, bottom, barPaint);
                } else {
                    canvas.drawRect(left, top, left + colorBarWidth, bottom, barPaint);
                }
            }

            String title = segment.event.optString("title", "");
            if (title.isEmpty()) continue;

            float textBaseline = top + laneHeight - 2f;
            float textPadding = 4f;
            float iconWidth = segment.event.optBoolean("isReminder", false) ? 8f : 0f;
            float iconGap = iconWidth > 0 ? 3f : 0f;
            float colorBarSpace = filled ? colorBarWidth : 0f;
            float available = Math.max(0f, rect.width() - (textPadding * 2f) - colorBarSpace - iconWidth - iconGap);
            String clipped = ellipsizeToWidth(title, textPaint, available);

            if (segment.event.optBoolean("isReminder", false)) {
                float iconTop = top + ((laneHeight - iconWidth) / 2f);
                float iconBottom = iconTop + iconWidth;
                if (rtl) {
                    float iconRight = right - textPadding - colorBarSpace - 1f;
                    float iconLeft = iconRight - iconWidth;
                    drawReminderIcon(canvas, textPaint, iconLeft, iconTop, iconRight, iconBottom,
                        segment.event.optBoolean("isCompleted", false));
                    textPaint.setTextAlign(Paint.Align.RIGHT);
                    canvas.drawText(clipped, iconLeft - iconGap, textBaseline, textPaint);
                } else {
                    float iconLeft = left + textPadding + colorBarSpace + 1f;
                    float iconRight = iconLeft + iconWidth;
                    drawReminderIcon(canvas, textPaint, iconLeft, iconTop, iconRight, iconBottom,
                        segment.event.optBoolean("isCompleted", false));
                    textPaint.setTextAlign(Paint.Align.LEFT);
                    canvas.drawText(clipped, iconRight + iconGap, textBaseline, textPaint);
                }
            } else {
                if (rtl) {
                    textPaint.setTextAlign(Paint.Align.RIGHT);
                    canvas.drawText(clipped, right - textPadding - colorBarSpace - 1f, textBaseline, textPaint);
                } else {
                    textPaint.setTextAlign(Paint.Align.LEFT);
                    canvas.drawText(clipped, left + textPadding + colorBarSpace + 1f, textBaseline, textPaint);
                }
            }
        }

        return bitmap;
    }

    private static String ellipsizeToWidth(String text, Paint paint, float maxWidth) {
        if (maxWidth <= 0f || text.isEmpty()) return "";
        if (paint.measureText(text) <= maxWidth) return text;
        String ellipsis = "…";
        float ellipsisWidth = paint.measureText(ellipsis);
        if (ellipsisWidth >= maxWidth) return "";
        int end = text.length();
        while (end > 0 && paint.measureText(text, 0, end) + ellipsisWidth > maxWidth) {
            end--;
        }
        if (end <= 0) return "";
        return text.substring(0, end) + ellipsis;
    }

    private static void drawReminderIcon(Canvas canvas, Paint textPaint,
        float left, float top, float right, float bottom, boolean completed) {
        if (completed) {
            textPaint.setTextAlign(Paint.Align.LEFT);
            textPaint.setTextSize(Math.max(8f, textPaint.getTextSize() - 1f));
            canvas.drawText("✓", left, bottom - 1f, textPaint);
            textPaint.setTextSize(textPaint.getTextSize() + 1f);
            return;
        }
        Paint boxPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        boxPaint.setStyle(Paint.Style.STROKE);
        boxPaint.setStrokeWidth(1f);
        boxPaint.setColor(textPaint.getColor());
        canvas.drawRect(left, top, right, bottom, boxPaint);
    }

    private static int withAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }

    private static void clearEventSlots(RemoteViews cell) {
        for (int index = 0; index < EVENT_SLOT_IDS.length; index++) {
            cell.setTextViewText(EVENT_SLOT_IDS[index], "");
            cell.setViewPadding(EVENT_SLOT_IDS[index], 0, 0, 0, 0);
            cell.setViewVisibility(EVENT_SLOT_BACKGROUND_IDS[index], View.GONE);
            cell.setViewVisibility(EVENT_SLOT_CONTAINER_IDS[index], View.GONE);
        }
    }

    private static void prepareEventSlots(RemoteViews cell, int slotOffset, int eventLimit) {
        for (int lane = 0; lane < eventLimit; lane++) {
            int slot = slotOffset + lane;
            cell.setTextViewText(EVENT_SLOT_IDS[slot], " ");
            cell.setViewPadding(EVENT_SLOT_IDS[slot], 0, 0, 0, 0);
            cell.setViewVisibility(EVENT_SLOT_BACKGROUND_IDS[slot], View.GONE);
            cell.setViewVisibility(EVENT_SLOT_CONTAINER_IDS[slot], View.VISIBLE);
        }
    }

    private static void renderDayNumber(Context context, RemoteViews cell,
        JSONObject starEvent, boolean today, boolean compact) {
        cell.setTextColor(R.id.widget_cell_number, today ? Color.WHITE : context.getColor(R.color.widget_text));
        cell.setTextViewTextSize(R.id.widget_cell_number, TypedValue.COMPLEX_UNIT_DIP, compact ? 11 : 13);
        Bitmap badge = null;
        if (starEvent != null || today) {
            int size = dp(context, compact ? 21 : 22);
            badge = starEvent != null
                ? starBitmap(size, withAlpha(eventColor(context, starEvent), 115))
                : Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        }
        if (today) {
            Canvas canvas = new Canvas(badge);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(context.getColor(R.color.widget_today));
            float center = badge.getWidth() / 2f;
            canvas.drawCircle(center, center, dp(context, compact ? 18 : 19) / 2f, paint);
        }
        cell.setImageViewBitmap(R.id.widget_cell_badge, badge);
        cell.setViewVisibility(R.id.widget_cell_badge, badge == null ? View.INVISIBLE : View.VISIBLE);
    }

    private static void showEventChip(Context context, RemoteViews cell, int slot,
        String text, int color, int column, boolean rtl, boolean continuesFromPreviousDay,
        boolean continuesIntoNextDay, boolean isReminder, boolean isCompleted, boolean filled) {
        boolean connectsLeft = rtl
            ? continuesIntoNextDay && column < 6
            : continuesFromPreviousDay && column > 0;
        boolean connectsRight = rtl
            ? continuesFromPreviousDay && column > 0
            : continuesIntoNextDay && column < 6;
        boolean continuesFromEarlierCell = continuesFromPreviousDay && column > 0;
        String label = isReminder ? (isCompleted ? "✓ " : "☐ ") + text : text;
        int viewId = EVENT_SLOT_IDS[slot];
        cell.setTextViewText(viewId, filled && continuesFromEarlierCell ? " " : label);
        cell.setBoolean(viewId, "setSingleLine", true);
        cell.setTextColor(viewId, color);
        int left = dp(context, filled ? (connectsLeft ? 1 : 3) : 1);
        int right = dp(context, filled ? (connectsRight ? 1 : 3) : 1);
        int vertical = dp(context, 1);
        cell.setViewPadding(viewId, left, vertical, right, vertical);
        if (filled) {
            cell.setImageViewBitmap(EVENT_SLOT_BACKGROUND_IDS[slot],
                eventChipBitmap(context, color, connectsLeft, connectsRight));
            cell.setViewVisibility(EVENT_SLOT_BACKGROUND_IDS[slot], View.VISIBLE);
        } else {
            cell.setImageViewBitmap(EVENT_SLOT_BACKGROUND_IDS[slot], null);
            cell.setViewVisibility(EVENT_SLOT_BACKGROUND_IDS[slot], View.GONE);
        }
        cell.setViewVisibility(EVENT_SLOT_CONTAINER_IDS[slot], View.VISIBLE);
    }

    private static Bitmap eventChipBitmap(Context context, int color,
        boolean connectsLeft, boolean connectsRight) {
        int width = dp(context, 72);
        int height = dp(context, 12);
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(withAlpha(color, 51));
        float radius = dp(context, 3);
        float left = connectsLeft ? 0 : radius;
        float right = connectsRight ? 0 : radius;
        float[] radii = { left, left, right, right, right, right, left, left };
        Path path = new Path();
        path.addRoundRect(new RectF(0, 0, width, height), radii, Path.Direction.CW);
        canvas.drawPath(path, paint);
        return bitmap;
    }

    private static boolean isWeekend(Calendar date) {
        int weekday = date.get(Calendar.DAY_OF_WEEK);
        return weekday == Calendar.SATURDAY || weekday == Calendar.SUNDAY;
    }

    private static int dp(Context context, int value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value,
            context.getResources().getDisplayMetrics()));
    }

    private static Bitmap starBitmap(int sizePx, int color) {
        Bitmap bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);

        float outer = (sizePx / 2f) - 1f;
        float inner = outer * 7.2f / 11f;
        float center = sizePx / 2f;
        Path path = new Path();
        for (int index = 0; index < 18; index++) {
            double angle = (index * Math.PI / 9d) - (Math.PI / 2d);
            float radius = index % 2 == 0 ? outer : inner;
            float x = center + (float) (Math.cos(angle) * radius);
            float y = center + (float) (Math.sin(angle) * radius);
            if (index == 0) path.moveTo(x, y);
            else path.lineTo(x, y);
        }
        path.close();
        canvas.drawPath(path, paint);
        return bitmap;
    }
}