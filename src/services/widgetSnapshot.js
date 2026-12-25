import { Capacitor } from '@capacitor/core';
import { CapacitorCalendar } from '../native/bahaiCalendarNative';
import { sunsetTimestamp } from '../lib/badiCalendar';
import { MONTHNAMES } from '../lib/badiCalendarData';

// Native widgets cannot run JS: the app precomputes a window of days
// and the native bridge stores it for the platform widget provider.
// Native reader: ios/App/BahaiCalendarWidgets/WidgetSnapshot.swift

export const WIDGET_SNAPSHOT_VERSION = 5;
// Covers the current Gregorian month and the full upcoming native-widget year.
export const WIDGET_DAYS_BEFORE = 31;
export const WIDGET_DAYS_AFTER = 365;
export const WIDGET_MAX_EVENTS_PER_DAY = 3;
const MAX_TITLE_LENGTH = 60;
const LOCATION_KEY = 'bahai-location';
const RTL_LANGS = ['ar', 'fa'];
const EVENT_SPAN_KEY = Symbol('widgetEventSpanKey');
// First grid column as JS getDay() (0 = Sunday) for each `weekStart` setting.
const FIRST_WEEKDAY = { jalal: 6, sunday: 0, monday: 1 };
// JS getDay() -> Badi' weekday number (1 = Jalal / Saturday).
const BADI_WEEKDAY_BY_JS_DAY = [2, 3, 4, 5, 6, 7, 1];
const RIDVAN_TITLE = 'Riḍván';

let lastPushedJson = null;

export function isWidgetSyncSupported() {
  return ['ios', 'android'].includes(Capacitor.getPlatform());
}

/** Saved sun-times location `{ lat, lon }`, or null when missing/invalid. */
export function loadSavedLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCATION_KEY));
    return Number.isFinite(saved?.lat) && Number.isFinite(saved?.lon)
      ? { lat: saved.lat, lon: saved.lon }
      : null;
  } catch {
    return null;
  }
}

function toLocalISODate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function widgetEvent(title, kind, color) {
  const event = { title: String(title ?? '').slice(0, MAX_TITLE_LENGTH), kind };
  if (color) event.color = color;
  return event;
}

function localDayStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateValue(value) {
  const date =
    value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function eventLastOccupiedDay(rawEvent) {
  const start = dateValue(rawEvent?.start);
  const end = dateValue(rawEvent?.end);
  if (!start && !end) return null;
  if (!start) return localDayStart(end);

  const startDay = localDayStart(start);
  if (!end || end.getTime() === start.getTime()) return startDay;

  let lastDay = localDayStart(end);
  const endsAtMidnight =
    end.getHours() === 0 &&
    end.getMinutes() === 0 &&
    end.getSeconds() === 0 &&
    end.getMilliseconds() === 0;
  if (
    end > start &&
    ((!rawEvent?.allDay && endsAtMidnight) ||
      (rawEvent?.allDay && rawEvent?.sourceType === 'ics'))
  ) {
    lastDay = new Date(lastDay);
    lastDay.setDate(lastDay.getDate() - 1);
  }

  return lastDay < startDay ? startDay : lastDay;
}

function widgetEventSpanKey(rawEvent, title) {
  const sourceIdentifier =
    rawEvent.calendarId ||
    rawEvent.listId ||
    rawEvent.sourceId ||
    rawEvent.sourceName ||
    '';
  return JSON.stringify([
    rawEvent.sourceType || '',
    sourceIdentifier,
    rawEvent.id || '',
    dateValue(rawEvent.start)?.getTime() || '',
    dateValue(rawEvent.end)?.getTime() || '',
    title,
  ]);
}

function markMultiDayContinuity(event, rawEvent, dayDate) {
  if (!rawEvent?.start || !rawEvent?.end) return;

  const start = dateValue(rawEvent.start);
  const endDay = eventLastOccupiedDay(rawEvent);
  if (!start || !endDay) return;

  const startDay = localDayStart(start);
  const currentDay = localDayStart(dayDate);
  const startMs = startDay.getTime();
  const endMs = endDay.getTime();
  const currentMs = currentDay.getTime();

  if (endMs <= startMs || currentMs < startMs || currentMs > endMs) return;

  const spanId = widgetEventSpanKey(rawEvent, event.title);
  event[EVENT_SPAN_KEY] = spanId;
  event.spanId = spanId;
  if (currentMs > startMs) event.continuesFromPreviousDay = true;
  if (currentMs < endMs) event.continuesIntoNextDay = true;
}

// Same order as the calendar grid cells (CompactCalendar getCellEvents).
function eventsForDay(
  date,
  badi,
  { lang, t, getHolyDayForDate, isRidvanPeriod, eventsForDate },
) {
  const events = [];
  const holyDay = getHolyDayForDate(date);
  if (holyDay) events.push(widgetEvent(holyDay[lang] || holyDay.en, 'holyDay'));
  else if (isRidvanPeriod(date))
    events.push(widgetEvent(RIDVAN_TITLE, 'ridvan'));

  if (badi.day === 1 && badi.month >= 1 && badi.month <= 19) {
    events.push(
      widgetEvent(
        t('calendar.feastShort', { name: MONTHNAMES[badi.month] }),
        'feast',
      ),
    );
  }

  for (const ev of eventsForDate(date)) {
    const event = widgetEvent(
      ev.name,
      'personal',
      typeof ev.color === 'string' ? ev.color : null,
    );
    event.allDay = !!ev._raw?.allDay;
    markMultiDayContinuity(event, ev?._raw, date);
    if (ev._raw?.isReminder) {
      event.isReminder = true;
      event.isCompleted = !!ev._raw.isCompleted;
    }
    events.push(event);
  }

  return events;
}

function localDateFromKey(key) {
  const parts = String(key).split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return Number.isNaN(date.getTime()) ? null : date;
}

function assignEventLanes(days, firstWeekday) {
  const weeks = new Map();

  for (const day of days) {
    const date = localDateFromKey(day.date);
    if (!date) continue;
    const column = (date.getDay() - firstWeekday + 7) % 7;
    const weekStart = new Date(date);
    weekStart.setDate(date.getDate() - column);
    const key = toLocalISODate(weekStart);
    if (!weeks.has(key)) weeks.set(key, new Array(7).fill(null));
    weeks.get(key)[column] = day;
  }

  for (const weekDays of weeks.values()) {
    const occupied = [];
    const segments = new Map();

    weekDays.forEach((day, column) => {
      day?.events.forEach((event) => {
        const spanKey = event[EVENT_SPAN_KEY];
        if (!spanKey) return;
        const existing = segments.get(spanKey);
        if (existing) {
          existing.lastColumn = column;
          existing.events.push(event);
        } else {
          segments.set(spanKey, {
            key: spanKey,
            firstColumn: column,
            lastColumn: column,
            events: [event],
          });
        }
      });
    });

    const bars = [...segments.values()].sort((left, right) => {
      const durationDifference =
        right.lastColumn -
        right.firstColumn -
        (left.lastColumn - left.firstColumn);
      return durationDifference || left.firstColumn - right.firstColumn;
    });

    const isLaneFree = (lane, firstColumn, lastColumn) => {
      const row = occupied[lane];
      if (!row) return true;
      for (let column = firstColumn; column <= lastColumn; column++) {
        if (row[column]) return false;
      }
      return true;
    };

    const occupyLane = (lane, firstColumn, lastColumn, key) => {
      if (!occupied[lane]) occupied[lane] = new Array(7).fill(null);
      for (let column = firstColumn; column <= lastColumn; column++) {
        occupied[lane][column] = key;
      }
    };

    bars.forEach((segment) => {
      let lane = 0;
      while (!isLaneFree(lane, segment.firstColumn, segment.lastColumn)) {
        lane++;
      }
      occupyLane(lane, segment.firstColumn, segment.lastColumn, segment.key);
      segment.events.forEach((event) => {
        event.lane = lane;
      });
    });

    const placeSingles = (isBahai) => {
      weekDays.forEach((day, column) => {
        day?.events.forEach((event) => {
          if (
            event[EVENT_SPAN_KEY] ||
            (event.kind !== 'personal') !== isBahai
          ) {
            return;
          }
          let lane = 0;
          while (occupied[lane]?.[column]) lane++;
          occupyLane(
            lane,
            column,
            column,
            `${day.date}:${lane}:${event.title}`,
          );
          event.lane = lane;
        });
      });
    };

    placeSingles(true);
    placeSingles(false);
  }

  for (const day of days) {
    day.events.sort((left, right) => left.lane - right.lane);
    day.events.forEach((event) => delete event[EVENT_SPAN_KEY]);
    const visible = day.events.filter(
      (event) => event.lane < WIDGET_MAX_EVENTS_PER_DAY,
    );
    day.more = day.events.length - visible.length;
    day.events = visible;
  }
}

/**
 * Pure snapshot builder - every calendar/i18n dependency is injected.
 * @param {object} params
 * @param {Date} params.now
 * @param {string} params.lang resolved app language (en/es/fr/de/ar/fa)
 * @param {'jalal'|'sunday'|'monday'} params.weekStart
 * @param {string[]} params.weekdayInitials 7 labels already ordered from the first weekday
 * @param {(key: string, options?: object) => string} params.t
 * @param {(date: Date) => ({year:number,month:number,day:number}|null)} params.gregorianToBadi
 * @param {(date: Date) => (object|null)} params.getHolyDayForDate
 * @param {(date: Date) => boolean} params.isRidvanPeriod
 * @param {(date: Date) => Array<{name: string, color?: string}>} params.eventsForDate
 * @param {{lat:number, lon:number}|null} [params.sunsetLocation] only when the day starts at sunset
 */
export function buildWidgetSnapshot({
  now,
  lang,
  weekStart,
  weekdayInitials,
  t,
  gregorianToBadi,
  getHolyDayForDate,
  isRidvanPeriod,
  eventsForDate,
  sunsetLocation = null,
}) {
  const days = [];
  const totalDays = WIDGET_DAYS_BEFORE + WIDGET_DAYS_AFTER;
  const firstWeekday = FIRST_WEEKDAY[weekStart] ?? FIRST_WEEKDAY.monday;

  for (let i = 0; i <= totalDays; i++) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - WIDGET_DAYS_BEFORE + i,
    );
    const badi = gregorianToBadi(date);
    if (!badi) continue;

    const events = eventsForDay(date, badi, {
      lang,
      t,
      getHolyDayForDate,
      isRidvanPeriod,
      eventsForDate,
    });

    const day = {
      date: toLocalISODate(date),
      year: badi.year,
      month: badi.month,
      day: badi.day,
      events,
    };

    if (sunsetLocation) {
      const sunset = sunsetTimestamp(
        date.getFullYear(),
        date.getMonth() + 1,
        date.getDate(),
        sunsetLocation.lat,
        sunsetLocation.lon,
      );
      if (sunset !== null) day.sunset = sunset;
    }

    days.push(day);
  }

  assignEventLanes(days, firstWeekday);

  return {
    version: WIDGET_SNAPSHOT_VERSION,
    lang,
    rtl: RTL_LANGS.includes(lang),
    firstWeekday,
    weekdayInitials:
      Array.isArray(weekdayInitials) && weekdayInitials.length === 7
        ? weekdayInitials.map(String)
        : [],
    badiWeekdays: BADI_WEEKDAY_BY_JS_DAY.map((num) => t(`badiWeekdays.${num}`)),
    months: Array.from({ length: 20 }, (_, month) => ({
      name: MONTHNAMES[month],
      meaning: t(`badiMonths.${month}`),
    })),
    days,
  };
}

/**
 * Sends the snapshot to the native widgets; skips unchanged payloads.
 * @returns {Promise<boolean>} true when the native side was updated
 */
export async function pushWidgetSnapshot(snapshot) {
  if (!isWidgetSyncSupported()) return false;
  const json = JSON.stringify(snapshot);
  if (json === lastPushedJson) return false;
  await CapacitorCalendar.updateWidgetSnapshot({ snapshot: json });
  lastPushedJson = json;
  return true;
}
