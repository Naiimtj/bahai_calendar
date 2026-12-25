import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BaseButton, BaseIcon } from './base';
import AddEventModal from './AddEventModal';
import BadiEventDetailModal from './BadiEventDetailModal';
import EventDetailModal from './EventDetailModal';
import { useSettings } from '../context/SettingsContext';
import { getEventLastDay } from '../services/personalCalendar';
import { fetchCachedSunTimes } from '../services/sunTimesApi';
import { hour12Option } from '../utils/timeFormat';
import { BADI_WEEKDAYS } from '../lib/badiDate';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_PER_DAY = 4;

const START_COLUMN_CLASSES = [
  '',
  'col-start-1',
  'col-start-2',
  'col-start-3',
  'col-start-4',
  'col-start-5',
  'col-start-6',
  'col-start-7',
];

const SPAN_COLUMN_CLASSES = [
  '',
  'col-span-1',
  'col-span-2',
  'col-span-3',
  'col-span-4',
  'col-span-5',
  'col-span-6',
  'col-span-7',
];

const GRID_COLUMN_CLASSES = [
  '',
  'grid-cols-1',
  'grid-cols-2',
  'grid-cols-3',
  'grid-cols-4',
  'grid-cols-5',
  'grid-cols-6',
  'grid-cols-7',
];

const AGENDA_HOUR_HEIGHT_PX = 49;
const WEEK_AGENDA_HOUR_HEIGHT_PX = 64;
const MINUTES_PER_DAY = 24 * 60;
const MIN_SLOT_MINUTES = 15;
const MAX_TIMED_LANES = 4;
const SMALL_VIEWPORT_SCROLL_HOURS = 4;
const SOLAR_MARKER_COLORS = {
  sunrise: '#FBBF24',
  sunset: '#FB923C',
};
const AGENDA_COLUMNS_BY_DAY_COUNT = {
  1: 'grid grid-cols-[2.75rem_minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)]',
  3: 'grid grid-cols-[2.75rem_repeat(3,minmax(0,1fr))] sm:grid-cols-[4rem_repeat(3,minmax(0,1fr))]',
  7: 'grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] sm:grid-cols-[4rem_repeat(7,minmax(0,1fr))]',
};
const BADI_WEEKDAY_BY_JS_DAY = BADI_WEEKDAYS.reduce((map, weekday) => {
  map[weekday.gregDay] = weekday;
  return map;
}, {});
const COLOR_CLASS_EVENT_STYLES = {
  'bg-primary': {
    filled: 'bg-primary/20 text-primary-dark dark:text-primary',
    transparent: 'text-primary-dark dark:text-primary',
  },
  'bg-gold-500': {
    filled: 'bg-gold-500/20 text-gold-600 dark:text-gold-400',
    transparent: 'text-gold-600 dark:text-gold-400',
  },
  'bg-blue-400': {
    filled: 'bg-blue-400/20 text-blue-600 dark:text-blue-400',
    transparent: 'text-blue-600 dark:text-blue-400',
  },
};

/** A personal event whose span covers more than a single day. */
function isMultiDayPersonalEvent(event) {
  const raw = event._raw;
  return (
    raw?.start &&
    raw?.end &&
    raw.end.getTime() - raw.start.getTime() > ONE_DAY_MS
  );
}

/** Builds a #rrggbbaa hex string from a #rgb/#rrggbb color and an alpha 0..1. */
function hexWithAlpha(hex, alpha) {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const a = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${full}${a}`;
}

function eventKey(event) {
  const raw = event._raw;
  const sourceIdentifier =
    raw?.calendarId || raw?.listId || raw?.sourceId || raw?.sourceName || '';
  return `${raw?.sourceType || ''}-${sourceIdentifier}-${raw?.id || ''}-${raw?.start?.getTime() || ''}-${raw?.end?.getTime() || ''}-${event.name}`;
}

function isSameBadiMonth(cell, badi) {
  return cell?.badi?.month === badi?.month && cell?.badi?.year === badi?.year;
}

function getBadiMonthEdges(cells, column, getCellDate, getBadiForDate) {
  const cell = cells[column];
  if (!cell?.badi) return { isFirstInGroup: false, isLastInGroup: false };
  const nextCell = cells[column + 1];
  const dayAfter = new Date(getCellDate(cell));
  dayAfter.setDate(dayAfter.getDate() + 1);
  const nextBadi = nextCell?.badi ?? getBadiForDate?.(dayAfter);
  return {
    isFirstInGroup: cell.badi.day === 1,
    isLastInGroup: !isSameBadiMonth(cell, nextBadi),
  };
}

/**
 * Assigns every event of the week to a lane (row): Bahá'í events always take
 * the top reserved lane(s); multi-day events render as continuous bars aligned
 * across their span one lane below the Bahá'í lanes; remaining single-day
 * personal events fill the lanes beneath. Returns the lane grid and per-column
 * event count.
 */
function buildLaneGrid(
  cells,
  getCellEvents,
  columnCount,
  isBarEvent = isMultiDayPersonalEvent,
) {
  const barSegments = new Map();
  const bahaiByColumn = Array.from({ length: columnCount }, () => []);
  const personalByColumn = Array.from({ length: columnCount }, () => []);

  for (let column = 0; column < columnCount; column++) {
    const cell = cells[column];
    if (!cell) continue;
    getCellEvents(cell).forEach((event) => {
      if (isBarEvent(event)) {
        const key = eventKey(event);
        const existing = barSegments.get(key);
        if (existing) existing.lastColumn = column;
        else
          barSegments.set(key, {
            key,
            event,
            firstColumn: column,
            lastColumn: column,
          });
      } else if (event._raw) {
        personalByColumn[column].push(event);
      } else {
        // No `_raw` → Bahá'í event (holy day, feast, Riḍván).
        bahaiByColumn[column].push(event);
      }
    });
  }

  const bars = [...barSegments.values()].sort((a, b) => {
    const durationA = a.lastColumn - a.firstColumn;
    const durationB = b.lastColumn - b.firstColumn;

    return durationB - durationA || a.firstColumn - b.firstColumn;
  });

  const lanes = [];

  const laneRow = (lane) => {
    if (!lanes[lane]) {
      lanes[lane] = new Array(columnCount).fill(null);
    }

    return lanes[lane];
  };

  const laneIsFree = (lane, from, to) => {
    const row = lanes[lane];

    if (!row) return true;

    for (let column = from; column <= to; column++) {
      if (row[column]) return false;
    }

    return true;
  };

  const placeItem = (lane, from, to, item) => {
    const row = laneRow(lane);

    for (let column = from; column <= to; column++) {
      row[column] = item;
    }
  };

  // 1. Los eventos de varios días ocupan primero las filas,
  //    empezando por el evento de mayor duración.
  bars.forEach((segment) => {
    let lane = 0;

    while (!laneIsFree(lane, segment.firstColumn, segment.lastColumn)) {
      lane++;
    }

    placeItem(lane, segment.firstColumn, segment.lastColumn, {
      ...segment,
      type: 'bar',
    });
  });

  // 2. Los eventos bahá’ís se colocan después de los eventos largos
  //    cuando coinciden. Si no hay un evento largo, ocupan la primera fila.
  bahaiByColumn.forEach((events, column) => {
    events.forEach((event, index) => {
      let lane = 0;

      while (!laneIsFree(lane, column, column)) {
        lane++;
      }

      placeItem(lane, column, column, {
        key: `bahai-${column}-${index}-${event.name}`,
        event,
        firstColumn: column,
        lastColumn: column,
        type: 'single',
      });
    });
  });

  // 3. Los eventos personales de un solo día ocupan la siguiente fila libre.
  personalByColumn.forEach((events, column) => {
    events.forEach((event, index) => {
      let lane = 0;

      while (!laneIsFree(lane, column, column)) {
        lane++;
      }

      placeItem(lane, column, column, {
        key: `single-${column}-${index}-${event.name}`,
        event,
        firstColumn: column,
        lastColumn: column,
        type: 'single',
      });
    });
  });

  const occupied = Array.from({ length: columnCount }, (_, column) =>
    lanes.reduce((count, row) => count + (row[column] ? 1 : 0), 0),
  );

  return { lanes, occupied };
}

/** Resolves event color and background by all-day state. */
function chipColor(color, filled) {
  if (color?.startsWith('#')) {
    return {
      style: {
        ...(filled ? { backgroundColor: hexWithAlpha(color, 0.2) } : {}),
        color,
      },
      className: '',
    };
  }
  if (color) {
    const matched = Object.keys(COLOR_CLASS_EVENT_STYLES).find((className) =>
      color.split(/\s+/).includes(className),
    );
    if (matched) {
      return {
        style: undefined,
        className: filled
          ? COLOR_CLASS_EVENT_STYLES[matched].filled
          : COLOR_CLASS_EVENT_STYLES[matched].transparent,
      };
    }
    return {
      style: undefined,
      className: filled
        ? `${color} ${getColorForegroundClass(color)}`
        : getColorForegroundClass(color),
    };
  }
  return {
    style: undefined,
    className: filled
      ? 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'
      : 'text-gray-700 dark:text-gray-200',
  };
}

function isAllDayEvent(event) {
  return !event?._raw || event._raw.allDay === true;
}

function EventChip({ item, visibleStartColumn, visibleColumnCount }) {
  const { t } = useTranslation();
  const relativeStart = item.firstColumn - visibleStartColumn;
  const clampedLast = Math.min(
    item.lastColumn,
    visibleStartColumn + visibleColumnCount - 1,
  );
  const span = clampedLast - Math.max(item.firstColumn, visibleStartColumn) + 1;
  const { style, className } = chipColor(
    item.event.color,
    isAllDayEvent(item.event),
  );
  return (
    <span
      style={style}
      className={`${START_COLUMN_CLASSES[relativeStart + 1]} ${SPAN_COLUMN_CLASSES[span]} ${className} min-w-0 flex items-center gap-0.5 rounded-sm px-1 text-[10px] font-medium leading-tight`}
    >
      {item.event._raw?.isReminder && (
        <span
          role="img"
          aria-label={t(
            item.event._raw.isCompleted
              ? 'calendar.reminderCompleted'
              : 'calendar.reminderPending',
          )}
          className="shrink-0"
        >
          {item.event._raw.isCompleted ? (
            <BaseIcon icon="check" size="x-small" className="size-2.5" />
          ) : (
            <span
              aria-hidden="true"
              className="block size-2 border border-current rounded-[1px]"
            />
          )}
        </span>
      )}
      <span className="min-w-0 overflow-hidden whitespace-nowrap">
        {item.event.name}
      </span>
    </span>
  );
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isSameDay(firstDate, secondDate) {
  return (
    firstDate.getFullYear() === secondDate.getFullYear() &&
    firstDate.getMonth() === secondDate.getMonth() &&
    firstDate.getDate() === secondDate.getDate()
  );
}

function shouldPinAgendaHeader(region, stickyHeader, hourHeight) {
  if (!region || !stickyHeader) return true;
  const headerHeight = stickyHeader.getBoundingClientRect().height;
  return region.clientHeight - headerHeight >= hourHeight;
}

function AgendaDateNumber({ cell, isToday, className = '', children }) {
  const isMonthStart =
    cell?.badi?.day === 1 && cell.badi.month >= 1 && cell.badi.month <= 19;
  const hasStar = Boolean(cell?.holyDay || cell?.ridvan || isMonthStart);
  const starColor = cell?.holyDay
    ? 'fill-gold-500'
    : cell?.ridvan
      ? 'fill-primary'
      : 'fill-blue-400';
  const dateColor =
    isToday && hasStar
      ? 'text-white after:absolute after:-inset-2 after:m-auto after:h-[33px] after:w-[33px] after:rounded-full after:border after:border-red-500'
      : isToday
        ? 'bg-red-500 text-white'
        : 'text-neutral-900 dark:text-neutral-100';

  return (
    <span
      className={`relative inline-flex size-7 items-center justify-center rounded-full text-base font-medium leading-none sm:size-8 sm:text-lg ${className} ${dateColor}`}
    >
      {hasStar && (
        <BaseIcon
          className={`absolute -inset-2 z-0 m-auto h-9 w-9 ${starColor} ${isToday ? 'z-10' : 'opacity-50'}`}
          icon="starNine"
        />
      )}
      <span className="relative z-10">{children}</span>
    </span>
  );
}

function localDayStamp(date) {
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / ONE_DAY_MS,
  );
}

function parseStoredLocation() {
  try {
    const serialized = localStorage.getItem('bahai-location');
    if (!serialized) return null;
    const parsed = JSON.parse(serialized);
    const lat = Number(parsed?.lat);
    const lon = Number(parsed?.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
    return { lat, lon };
  } catch {
    return null;
  }
}

function fromLocalDayStamp(stamp) {
  const utcDate = new Date(stamp * ONE_DAY_MS);
  return new Date(
    utcDate.getUTCFullYear(),
    utcDate.getUTCMonth(),
    utcDate.getUTCDate(),
  );
}

function normalizeSlotMinute(rawMinute) {
  const bounded = Math.min(59, Math.max(0, rawMinute));
  return Math.min(
    60 - MIN_SLOT_MINUTES,
    Math.round(bounded / MIN_SLOT_MINUTES) * MIN_SLOT_MINUTES,
  );
}

function slotDateTime(dayDate, hour, minute = 0) {
  const next = new Date(dayDate);
  next.setHours(hour, normalizeSlotMinute(minute), 0, 0);
  return next;
}

function getColorForegroundClass(color) {
  if (!color) return 'text-gray-700 dark:text-gray-200';
  const matched = Object.keys(COLOR_CLASS_EVENT_STYLES).find((className) =>
    color.split(/\s+/).includes(className),
  );
  if (matched) return COLOR_CLASS_EVENT_STYLES[matched].transparent;
  return 'text-white';
}

function sunTimesRangeIdentity(location, startStamp, endStamp) {
  return `${location.lat.toFixed(6)}|${location.lon.toFixed(6)}|${startStamp}|${endStamp}`;
}

function isValidSolarInstant(date) {
  if (!date) return false;
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) && timestamp !== 0;
}

function mapSunTimesByDay(entries, startStamp, endStamp) {
  const mapped = new Map();
  entries.forEach((entry) => {
    const sunrise = toDate(entry?.sunrise);
    const sunset = toDate(entry?.sunset);
    if (isValidSolarInstant(sunrise)) {
      const sunriseStamp = localDayStamp(sunrise);
      if (sunriseStamp >= startStamp && sunriseStamp <= endStamp) {
        const previous = mapped.get(sunriseStamp) || {};
        mapped.set(sunriseStamp, {
          ...previous,
          sunrise,
        });
      }
    }
    if (isValidSolarInstant(sunset)) {
      const sunsetStamp = localDayStamp(sunset);
      if (sunsetStamp >= startStamp && sunsetStamp <= endStamp) {
        const previous = mapped.get(sunsetStamp) || {};
        mapped.set(sunsetStamp, {
          ...previous,
          sunset,
        });
      }
    }
  });
  return mapped;
}

function isAgendaAllDayBarEvent(event) {
  const raw = event?._raw;
  if (!raw?.allDay) return false;
  const start = toDate(raw.start);
  const lastDay = toDate(getEventLastDay(raw));
  if (!start || !lastDay) return false;
  return localDayStamp(lastDay) > localDayStamp(start);
}

function normalizeEventEnd(start, end) {
  if (!end || end.getTime() <= start.getTime()) {
    return new Date(start.getTime() + 30 * 60 * 1000);
  }
  return end;
}

function getEventDayProgress(raw, dayDate) {
  const start = toDate(raw?.start);
  const normalizedLastDay = toDate(getEventLastDay(raw));
  if (!start || !normalizedLastDay) return null;
  const startStamp = localDayStamp(start);
  const endStamp = localDayStamp(normalizedLastDay);
  const total = Math.max(1, endStamp - startStamp + 1);
  if (total <= 1) return null;

  const dayStamp = localDayStamp(dayDate);
  const day = Math.min(Math.max(dayStamp - startStamp + 1, 1), total);
  return { day, total };
}

export function AgendaSolarMarkers({ sunTimes, date }) {
  if (!sunTimes || !date) return null;

  const dayStamp = localDayStamp(date);
  const markers = [
    { kind: 'sunrise', icon: 'sunrise', at: sunTimes.sunrise },
    { kind: 'sunset', icon: 'sunset', at: sunTimes.sunset },
  ].flatMap(({ kind, icon, at }) => {
    const markerDate = toDate(at);
    if (!isValidSolarInstant(markerDate)) return [];
    if (localDayStamp(markerDate) !== dayStamp) return [];
    const minute = markerDate.getHours() * 60 + markerDate.getMinutes();
    return [
      {
        kind,
        icon,
        markerDate,
        yPercent: `${(minute / MINUTES_PER_DAY) * 100}%`,
      },
    ];
  });

  if (!markers.length) return null;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden"
    >
      {markers.map(({ kind, markerDate, yPercent }) => {
        const markerColor = SOLAR_MARKER_COLORS[kind];
        const linePattern = kind === 'sunrise' ? '2 2' : '6 3';

        return (
          <g key={`${kind}-${markerDate.getTime()}`}>
            <line
              x1="0"
              x2="100%"
              y1={yPercent}
              y2={yPercent}
              stroke={markerColor}
              strokeWidth="1"
              strokeDasharray={linePattern}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function AgendaSolarAxisMarkers({ sunTimes, formatTime, dayCount }) {
  const { t } = useTranslation();

  if (!sunTimes || typeof formatTime !== 'function') return null;

  const markers = [
    { kind: 'sunrise', icon: 'sunrise', at: sunTimes.sunrise },
    { kind: 'sunset', icon: 'sunset', at: sunTimes.sunset },
  ].flatMap(({ kind, icon, at }) => {
    const markerDate = toDate(at);
    if (!isValidSolarInstant(markerDate)) return [];
    const minute = markerDate.getHours() * 60 + markerDate.getMinutes();
    return [
      {
        kind,
        icon,
        markerDate,
        yPercent: `${(minute / MINUTES_PER_DAY) * 100}%`,
      },
    ];
  });

  if (!markers.length) return null;

  return (
    <svg
      role="group"
      focusable="false"
      data-day-count={dayCount}
      className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-hidden"
    >
      {markers.map(({ kind, icon, markerDate, yPercent }) => {
        const markerColor = SOLAR_MARKER_COLORS[kind];
        const markerLabel = `${t(kind === 'sunrise' ? 'fasting.sunrise' : 'fasting.sunset')} ${formatTime(markerDate)}`;

        return (
          <g
            key={`axis-${kind}-${markerDate.getTime()}`}
            role="img"
            aria-label={markerLabel}
          >
            <foreignObject
              x="0"
              y={yPercent}
              width="100%"
              height="20"
              transform="translate(0,-10)"
            >
              <div className="flex h-5 items-center justify-end px-0.5">
                <span className="inline-flex items-center px-0.5 pr-5">
                  <BaseIcon
                    icon={icon}
                    size="x-small"
                    color={markerColor}
                    className="size-5"
                  />
                </span>
              </div>
            </foreignObject>
          </g>
        );
      })}
    </svg>
  );
}

function WeekAgenda({
  cells,
  getCellEvents,
  getCellDate,
  onColumnClick,
  showBadiDate,
  weekdayLabelMode,
  getDaySecondaryLabel,
}) {
  const { t, i18n } = useTranslation();
  const { settings, location } = useSettings();
  const regionRef = useRef(null);
  const stickyHeaderRef = useRef(null);
  const locale = i18n.resolvedLanguage || i18n.language;
  const [now, setNow] = useState(() => new Date());
  const [isHeaderPinned, setIsHeaderPinned] = useState(true);
  const [draftEvent, setDraftEvent] = useState(null);
  const [detailEvent, setDetailEvent] = useState(null);
  const [badiDetailEvent, setBadiDetailEvent] = useState(null);
  const [sunTimesByDay, setSunTimesByDay] = useState(() => new Map());
  const [sunTimesRangeKey, setSunTimesRangeKey] = useState('');
  const currentTimeLineRef = useRef(null);
  const lastRenderedRangeKeyRef = useRef('');
  const hasAutoScrolledRangeRef = useRef(false);
  const sunTimesRequestRef = useRef(0);

  const firstCellDate = cells[0] ? toDate(getCellDate(cells[0])) : null;
  const firstCellDayStamp = firstCellDate ? localDayStamp(firstCellDate) : null;
  const dayCount = cells.length;
  const agendaHourHeightPx =
    dayCount === 7 ? WEEK_AGENDA_HOUR_HEIGHT_PX : AGENDA_HOUR_HEIGHT_PX;
  const agendaHourHeightClass = dayCount === 7 ? 'h-[64px]' : 'h-[49px]';
  const agendaTrackHeightClass = dayCount === 7 ? 'h-[1536px]' : 'h-[1176px]';
  const sunTimesEnabled = settings.showSunTimes !== false;
  const resolvedLocation =
    location === undefined ? parseStoredLocation() : location;
  const { lat, lon } = resolvedLocation || {};
  const displayedRangeKey = firstCellDate
    ? `${firstCellDate.getFullYear()}-${firstCellDate.getMonth()}-${firstCellDate.getDate()}|${dayCount}`
    : '';
  const expectedSunTimesRangeKey =
    !sunTimesEnabled ||
    firstCellDayStamp === null ||
    dayCount <= 0 ||
    lat == null ||
    lon == null
      ? ''
      : sunTimesRangeIdentity(
          { lat, lon },
          firstCellDayStamp,
          firstCellDayStamp + dayCount - 1,
        );
  const viewLabelKey =
    dayCount === 1
      ? 'calendar.viewDay'
      : dayCount === 3
        ? 'calendar.viewThreeDays'
        : 'calendar.viewWeek';

  useEffect(() => {
    let intervalId;
    let timeoutId;
    const tick = () => setNow(new Date());
    const delay = 60000 - (Date.now() % 60000);

    timeoutId = window.setTimeout(() => {
      tick();
      intervalId = window.setInterval(tick, 60000);
    }, delay);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const region = regionRef.current;
    const stickyHeader = stickyHeaderRef.current;
    if (!region || !stickyHeader || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const updatePinning = () => {
      const nextPinned = shouldPinAgendaHeader(
        region,
        stickyHeader,
        agendaHourHeightPx,
      );
      setIsHeaderPinned((previousPinned) =>
        previousPinned === nextPinned ? previousPinned : nextPinned,
      );
    };

    updatePinning();
    const resizeObserver = new ResizeObserver(updatePinning);
    resizeObserver.observe(region);
    resizeObserver.observe(stickyHeader);

    return () => {
      resizeObserver.disconnect();
    };
  }, [agendaHourHeightPx, displayedRangeKey]);

  useLayoutEffect(() => {
    if (!displayedRangeKey) return;

    if (lastRenderedRangeKeyRef.current !== displayedRangeKey) {
      lastRenderedRangeKeyRef.current = displayedRangeKey;
      hasAutoScrolledRangeRef.current = false;
    }

    if (hasAutoScrolledRangeRef.current) return;

    const region = regionRef.current;
    const stickyHeader = stickyHeaderRef.current;
    if (!region || !stickyHeader) return;

    const nextPinned = shouldPinAgendaHeader(
      region,
      stickyHeader,
      agendaHourHeightPx,
    );
    if (nextPinned !== isHeaderPinned) {
      setIsHeaderPinned(nextPinned);
      return;
    }

    const markerLine = currentTimeLineRef.current;
    if (!markerLine) return;

    const regionRect = region.getBoundingClientRect();
    const lineRect = markerLine.getBoundingClientRect();
    if (regionRect.height <= 0 || lineRect.width <= 0) return;

    const pinnedHeaderHeight = isHeaderPinned
      ? Math.max(
          0,
          Math.min(
            stickyHeader.getBoundingClientRect().height,
            region.clientHeight,
          ),
        )
      : 0;
    const visibleScrollableHeight = Math.max(
      1,
      region.clientHeight - pinnedHeaderHeight,
    );
    const markerOffset =
      lineRect.top - regionRect.top - pinnedHeaderHeight + region.scrollTop;
    const isSmallViewport =
      visibleScrollableHeight <
      agendaHourHeightPx * SMALL_VIEWPORT_SCROLL_HOURS;
    const targetScrollTop = isSmallViewport
      ? markerOffset - agendaHourHeightPx
      : markerOffset - visibleScrollableHeight / 2;
    const maxScrollTop = Math.max(0, region.scrollHeight - region.clientHeight);
    region.scrollTop = Math.min(maxScrollTop, Math.max(0, targetScrollTop));
    hasAutoScrolledRangeRef.current = true;
  }, [agendaHourHeightPx, displayedRangeKey, isHeaderPinned]);

  useEffect(() => {
    const requestId = sunTimesRequestRef.current + 1;
    sunTimesRequestRef.current = requestId;

    if (
      !sunTimesEnabled ||
      firstCellDayStamp === null ||
      dayCount <= 0 ||
      lat == null ||
      lon == null
    ) {
      setSunTimesRangeKey('');
      setSunTimesByDay(new Map());
      return undefined;
    }

    const rangeStartStamp = firstCellDayStamp;
    const rangeEndStamp = firstCellDayStamp + dayCount - 1;
    const rangeStart = fromLocalDayStamp(rangeStartStamp);
    const rangeEnd = fromLocalDayStamp(rangeEndStamp);
    const queryStart = new Date(rangeStart);
    queryStart.setDate(queryStart.getDate() - 1);
    const queryEnd = new Date(rangeEnd);
    queryEnd.setDate(queryEnd.getDate() + 1);

    const rangeKey = sunTimesRangeIdentity(
      { lat, lon },
      rangeStartStamp,
      rangeEndStamp,
    );

    setSunTimesRangeKey('');
    setSunTimesByDay(new Map());

    const controller = new AbortController();
    fetchCachedSunTimes(lat, lon, queryStart, queryEnd, controller.signal)
      .then((results) => {
        if (sunTimesRequestRef.current !== requestId) return;
        const mapped = mapSunTimesByDay(
          results,
          rangeStartStamp,
          rangeEndStamp,
        );
        setSunTimesByDay(mapped);
        setSunTimesRangeKey(rangeKey);
      })
      .catch((error) => {
        if (sunTimesRequestRef.current !== requestId) return;
        if (error?.name === 'AbortError') return;
        setSunTimesRangeKey('');
        setSunTimesByDay(new Map());
      });

    return () => {
      controller.abort();
    };
  }, [firstCellDayStamp, dayCount, lat, lon, sunTimesEnabled]);

  const timezoneLabel =
    new Intl.DateTimeFormat(locale, {
      timeZoneName: 'shortOffset',
    })
      .formatToParts(firstCellDate ?? new Date())
      .find((part) => part.type === 'timeZoneName')
      ?.value?.replace('UTC', 'GMT') || 'GMT';
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  const hourFormatter = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    hour12: hour12Option(settings.timeFormat),
  });
  const clockTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: hour12Option(settings.timeFormat),
      }),
    [locale, settings.timeFormat],
  );
  const dayLabelFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
    [locale],
  );
  const columns =
    AGENDA_COLUMNS_BY_DAY_COUNT[dayCount] || AGENDA_COLUMNS_BY_DAY_COUNT[7];
  const days = cells.map((cell, column) => {
    const date = getCellDate(cell);
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const allDayEvents = [];
    const timedEvents = [];

    getCellEvents(cell).forEach((event) => {
      if (!event._raw || event._raw.allDay) {
        allDayEvents.push(event);
        return;
      }

      const start = toDate(event._raw.start);
      const end = normalizeEventEnd(start || dayStart, toDate(event._raw.end));
      if (!start) {
        allDayEvents.push(event);
        return;
      }

      const overlapsDay = end > dayStart && start < dayEnd;
      if (!overlapsDay) return;

      const segmentStart = start > dayStart ? start : dayStart;
      const segmentEnd = end < dayEnd ? end : dayEnd;
      timedEvents.push({
        event,
        start: segmentStart,
        end: segmentEnd,
        sourceStart: start,
      });
    });

    timedEvents.sort((first, second) => first.start - second.start);
    return { cell, column, date, allDayEvents, timedEvents };
  });
  const hasAllDayEvents = days.some((day) => day.allDayEvents.length > 0);
  const { lanes: allDayLanes } = hasAllDayEvents
    ? buildLaneGrid(
        cells,
        (cell) => days.find((day) => day.cell === cell)?.allDayEvents || [],
        dayCount,
        isAgendaAllDayBarEvent,
      )
    : { lanes: [] };

  const agendaDays = days.map((day) => {
    const timedEventsWithMinutes = day.timedEvents.map((item) => {
      const startMinute = item.start.getHours() * 60 + item.start.getMinutes();
      const fallbackEnd = startMinute + 30;
      const rawEndMinute =
        item.end && item.end.getTime() > item.start.getTime()
          ? isSameDay(item.start, item.end)
            ? item.end.getHours() * 60 + item.end.getMinutes()
            : MINUTES_PER_DAY
          : fallbackEnd;
      const endMinute = Math.max(
        startMinute + 15,
        Math.min(rawEndMinute, MINUTES_PER_DAY),
      );

      return { ...item, startMinute, endMinute };
    });

    const groupedEvents = [];
    let index = 0;

    while (index < timedEventsWithMinutes.length) {
      let groupEndIndex = index;
      let groupMaxEndMinute = timedEventsWithMinutes[index].endMinute;

      while (groupEndIndex + 1 < timedEventsWithMinutes.length) {
        const next = timedEventsWithMinutes[groupEndIndex + 1];
        if (next.startMinute >= groupMaxEndMinute) break;
        groupEndIndex += 1;
        groupMaxEndMinute = Math.max(groupMaxEndMinute, next.endMinute);
      }

      const laneEndsByMinute = [];
      let groupLaneCount = 1;

      for (let groupIndex = index; groupIndex <= groupEndIndex; groupIndex++) {
        const item = timedEventsWithMinutes[groupIndex];
        let lane = laneEndsByMinute.findIndex(
          (laneEnd) => laneEnd <= item.startMinute,
        );

        if (lane < 0) {
          lane = laneEndsByMinute.length;
          laneEndsByMinute.push(item.endMinute);
        } else {
          laneEndsByMinute[lane] = item.endMinute;
        }

        groupLaneCount = Math.max(groupLaneCount, lane + 1);
        groupedEvents.push({ ...item, lane, groupLaneCount: 0 });
      }

      const cappedLaneCount = Math.max(
        1,
        Math.min(MAX_TIMED_LANES, groupLaneCount),
      );
      const groupedStartIndex =
        groupedEvents.length - (groupEndIndex - index + 1);

      for (
        let groupIndex = groupedStartIndex;
        groupIndex < groupedEvents.length;
        groupIndex++
      ) {
        groupedEvents[groupIndex].groupLaneCount = cappedLaneCount;
        groupedEvents[groupIndex].lane = Math.min(
          groupedEvents[groupIndex].lane,
          cappedLaneCount - 1,
        );
      }

      index = groupEndIndex + 1;
    }

    return {
      ...day,
      timedEvents: groupedEvents.map((item) => ({
        ...item,
        laneCount: item.groupLaneCount,
      })),
    };
  });

  const shortWeekdayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
      }),
    [locale],
  );
  const longWeekdayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'long',
      }),
    [locale],
  );
  const narrowWeekdayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'narrow',
      }),
    [locale],
  );
  const weekdayMinLabelsRaw = t('weekdaysMin', { returnObjects: true });
  const weekdayMinLabels = Array.isArray(weekdayMinLabelsRaw)
    ? weekdayMinLabelsRaw
    : [];
  const mixedWeekdayLabel = (date) => {
    const badiWeekday = BADI_WEEKDAY_BY_JS_DAY[date.getDay()];
    const badiName =
      badiWeekday?.ar ||
      (badiWeekday ? t(`badiWeekdays.${badiWeekday.num}`) : '');
    const compactGregorian =
      weekdayMinLabels[(date.getDay() + 6) % 7] ||
      narrowWeekdayFormatter.format(date);
    return {
      text: badiName ? `${compactGregorian} (${badiName})` : compactGregorian,
      aria: badiName
        ? `${longWeekdayFormatter.format(date)} (${badiName})`
        : longWeekdayFormatter.format(date),
    };
  };

  const allDayLabelDate = days[0]?.date;
  const dayModeDay = dayCount === 1 ? days[0] : null;
  const dayModeBadiWeekday = dayModeDay
    ? BADI_WEEKDAY_BY_JS_DAY[dayModeDay.date.getDay()]
    : null;
  const dayModeSecondaryLabel = dayModeDay
    ? getDaySecondaryLabel?.(dayModeDay.cell, dayModeDay.date)
    : '';
  const dayModeWeekdayLabel = dayModeDay
    ? weekdayLabelMode === 'mixed'
      ? mixedWeekdayLabel(dayModeDay.date)
      : {
          text:
            weekdayLabelMode === 'badi'
              ? dayModeBadiWeekday?.ar ||
                (dayModeBadiWeekday
                  ? t(`badiWeekdays.${dayModeBadiWeekday.num}`)
                  : '')
              : shortWeekdayFormatter.format(dayModeDay.date),
          aria:
            weekdayLabelMode === 'badi' && dayModeBadiWeekday
              ? `${dayModeBadiWeekday.ar} (${t(`badiWeekdays.${dayModeBadiWeekday.num}`)})`
              : longWeekdayFormatter.format(dayModeDay.date),
        }
    : null;

  const openDraftEvent = (baseDate, { allDay = false } = {}) => {
    if (!baseDate) return;
    setDraftEvent({
      date: new Date(baseDate),
      allDay,
    });
  };

  const handleTimedSlotClick = (day, hour, clickEvent) => {
    if (!day?.date) return;
    const isKeyboardActivation = clickEvent?.detail === 0;
    const rect = clickEvent.currentTarget.getBoundingClientRect();
    const relativeY = isKeyboardActivation
      ? 0
      : rect.height > 0
        ? Math.min(Math.max(clickEvent.clientY - rect.top, 0), rect.height - 1)
        : 0;
    const minute = isKeyboardActivation
      ? 0
      : Math.floor((relativeY / Math.max(rect.height, 1)) * 60);
    openDraftEvent(slotDateTime(day.date, hour, minute));
  };

  const handleAllDaySlotClick = (day) => {
    if (!day?.date) return;
    openDraftEvent(day.date, { allDay: true });
  };

  const openEventDetails = (event, date) => {
    if (!event) return;
    if (event._raw) {
      setDetailEvent(event);
      return;
    }
    setBadiDetailEvent({
      ...event,
      gregDate: toDate(event.gregDate) || toDate(date),
    });
  };

  const slotAriaLabel = (day, hour, minute) => {
    const slotDate = slotDateTime(day.date, hour, minute);
    const slotText = clockTimeFormatter.format(slotDate);
    return `${t('addEvent.title')} · ${longWeekdayFormatter.format(day.date)} ${slotText}`;
  };

  const allDaySlotAriaLabel = (day) => {
    const dayLabel = dayLabelFormatter.format(day.date);
    return `${t('addEvent.title')} · ${t('addEvent.allDay')} · ${dayLabel}`;
  };

  const resolveAllDayClickColumn = (item, clickEvent) => {
    const visibleStart = Math.max(item.firstColumn, 0);
    const visibleEnd = Math.min(item.lastColumn, dayCount - 1);
    const span = Math.max(1, visibleEnd - visibleStart + 1);
    if (clickEvent?.detail === 0) {
      const todayIndex = days.findIndex((day) => isSameDay(day.date, now));
      if (todayIndex >= visibleStart && todayIndex <= visibleEnd)
        return todayIndex;
      return visibleStart;
    }

    if (typeof clickEvent?.clientX === 'number') {
      const rect = clickEvent.currentTarget?.getBoundingClientRect?.();
      if (rect?.width > 0) {
        const direction =
          window.getComputedStyle(clickEvent.currentTarget).direction || 'ltr';
        const inlinePosition =
          direction === 'rtl'
            ? rect.right - clickEvent.clientX
            : clickEvent.clientX - rect.left;
        const relative = Math.min(Math.max(inlinePosition, 0), rect.width - 1);
        const offset = Math.min(
          span - 1,
          Math.floor((relative / rect.width) * span),
        );
        return visibleStart + offset;
      }
    }

    const todayIndex = days.findIndex((day) => isSameDay(day.date, now));
    if (todayIndex >= visibleStart && todayIndex <= visibleEnd)
      return todayIndex;
    return visibleStart;
  };

  const renderAllDayItem = (item) => {
    const relativeStart = item.firstColumn;
    const span = item.lastColumn - item.firstColumn + 1;
    const { style, className } = chipColor(item.event.color, true);
    const progress =
      dayCount === 1 && allDayLabelDate
        ? getEventDayProgress(item.event._raw, allDayLabelDate)
        : null;
    const title = progress
      ? `${item.event.name} (${t('calendar.eventDayOfTotal', progress)})`
      : item.event.name;

    return (
      <div
        key={item.key}
        style={style}
        className={`${START_COLUMN_CLASSES[relativeStart + 1]} ${SPAN_COLUMN_CLASSES[span]} ${className} pointer-events-auto min-w-0 overflow-hidden rounded-sm border border-current/25 border-s-current`}
      >
        <BaseButton
          text
          onClick={(event) => {
            const column = resolveAllDayClickColumn(item, event);
            const cell = cells[column];
            if (!cell) return;
            openEventDetails(item.event, getCellDate(cell));
          }}
          aria-label={title}
          className="!flex !h-full !min-h-6 !w-full !items-center !justify-start !overflow-hidden !px-1.5 !py-0.5 !text-left !text-[11px] !leading-tight !text-inherit"
        >
          <span className="min-w-0 overflow-hidden whitespace-nowrap">
            {title}
          </span>
        </BaseButton>
      </div>
    );
  };

  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const nowYPercent = `${(nowMinute / MINUTES_PER_DAY) * 100}%`;
  const axisSunTimes =
    sunTimesEnabled && sunTimesRangeKey === expectedSunTimesRangeKey
      ? agendaDays.reduce((result, day) => {
          const times = sunTimesByDay.get(localDayStamp(day.date));
          if (!result.sunrise && isValidSolarInstant(toDate(times?.sunrise))) {
            result.sunrise = times.sunrise;
          }
          if (!result.sunset && isValidSolarInstant(toDate(times?.sunset))) {
            result.sunset = times.sunset;
          }
          return result;
        }, {})
      : null;

  return (
    <div
      ref={regionRef}
      aria-label={t(viewLabelKey)}
      role="region"
      tabIndex={0}
      className={`relative min-h-[49px] ${
        dayCount === 1 || dayCount === 7
          ? 'max-h-[calc(100dvh-17.5rem-var(--app-system-navigation-bottom,0px))]'
          : 'max-h-[calc(100dvh-18rem-var(--app-system-navigation-bottom,0px))]'
      } overflow-auto rounded-xl border border-gray-200 bg-gray-50/70 text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-xdark md:max-h-[calc(100dvh-16rem)] dark:border-gray-800 dark:bg-gray-900 dark:text-neutral-100 dark:focus-visible:ring-primary dark:[color-scheme:dark]`}
    >
      <div
        ref={stickyHeaderRef}
        data-header-pinned={isHeaderPinned ? 'true' : 'false'}
        className={`${isHeaderPinned ? 'sticky top-0' : ''} z-10 bg-gray-50/95 backdrop-blur-sm dark:bg-gray-900/95`}
      >
        <div
          className={`${columns} items-end border-b border-gray-200 dark:border-gray-800`}
        >
          {dayCount === 1 && dayModeDay ? (
            <div className="flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 pb-2 pt-3 text-center text-neutral-600 dark:text-neutral-300">
              <button
                type="button"
                onClick={() =>
                  onColumnClick?.(dayModeDay.cell, dayModeDay.column)
                }
                aria-label={`${dayModeWeekdayLabel?.aria}, ${showBadiDate ? dayModeDay.cell.day : dayModeDay.date.getDate()}`}
                className="flex min-w-0 flex-col items-center text-center text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-xdark dark:text-neutral-300 dark:focus-visible:ring-primary"
              >
                <span
                  className={`max-w-full text-[9px] leading-tight sm:text-[10px] ${weekdayLabelMode === 'gregorian' ? 'truncate uppercase' : 'whitespace-normal break-words'}`}
                >
                  {dayModeWeekdayLabel?.text}
                </span>
                <AgendaDateNumber
                  cell={dayModeDay.cell}
                  isToday={isSameDay(dayModeDay.date, now)}
                  className="mt-1"
                >
                  {showBadiDate
                    ? dayModeDay.cell.day
                    : dayModeDay.date.getDate()}
                </AgendaDateNumber>
                {dayModeSecondaryLabel && (
                  <span className="mt-0.5 max-w-full truncate text-[9px] leading-none text-neutral-500 dark:text-neutral-400">
                    {dayModeSecondaryLabel}
                  </span>
                )}
              </button>
              <span className="max-w-full truncate text-[9px] leading-none">
                {timezoneLabel}
              </span>
            </div>
          ) : dayCount === 1 ? (
            <div className="pb-2 pe-1 text-end text-[10px] leading-none text-neutral-600 sm:pe-2 dark:text-neutral-300">
              {timezoneLabel}
            </div>
          ) : (
            <div className="pb-2 pe-1 text-end text-[10px] leading-none text-neutral-600 sm:pe-2 dark:text-neutral-300">
              {timezoneLabel}
            </div>
          )}
          {dayCount === 1
            ? hasAllDayEvents && (
                <div className="min-h-16 border-l border-gray-200 p-px dark:border-gray-800">
                  <div className="flex min-h-full flex-col gap-px">
                    <button
                      type="button"
                      onClick={() => handleAllDaySlotClick(days[0])}
                      aria-label={allDaySlotAriaLabel(days[0])}
                      className="min-h-8 rounded-sm border border-transparent text-start transition-colors hover:bg-gray-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-xdark dark:hover:bg-gray-800/70 dark:focus-visible:ring-primary-light"
                    />
                    {allDayLanes.map((lane, row) => {
                      const seen = new Set();
                      const chips = [];
                      for (const item of lane) {
                        if (!item || seen.has(item)) continue;
                        seen.add(item);
                        chips.push(renderAllDayItem(item));
                      }
                      if (!chips.length) return null;
                      return (
                        <div
                          key={`all-day-daymode-row-${row}`}
                          className="grid grid-cols-1 gap-x-px"
                        >
                          {chips}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            : days.map((day) => {
                const isToday = isSameDay(day.date, now);
                const secondaryLabel = getDaySecondaryLabel?.(
                  day.cell,
                  day.date,
                );
                const badiWeekday = BADI_WEEKDAY_BY_JS_DAY[day.date.getDay()];
                const badiWeekdayMeaning = badiWeekday
                  ? t(`badiWeekdays.${badiWeekday.num}`)
                  : '';
                const mixedLabel =
                  weekdayLabelMode === 'mixed'
                    ? mixedWeekdayLabel(day.date)
                    : null;
                const weekdayText =
                  mixedLabel?.text ||
                  (weekdayLabelMode === 'badi'
                    ? badiWeekday?.ar || badiWeekdayMeaning
                    : shortWeekdayFormatter.format(day.date));
                const weekdayA11yLabel =
                  mixedLabel?.aria ||
                  (weekdayLabelMode === 'badi' && badiWeekday
                    ? `${badiWeekday.ar} (${badiWeekdayMeaning})`
                    : longWeekdayFormatter.format(day.date));
                const isCompactWeekday =
                  dayCount === 7 && weekdayLabelMode === 'gregorian';
                const weekdayMinIndex = (day.date.getDay() + 6) % 7;
                const compactWeekdayText =
                  weekdayMinLabels[weekdayMinIndex] ||
                  narrowWeekdayFormatter.format(day.date) ||
                  weekdayText;

                return (
                  <button
                    key={day.date.toISOString()}
                    type="button"
                    onClick={() => onColumnClick?.(day.cell, day.column)}
                    aria-label={`${weekdayA11yLabel}, ${showBadiDate ? day.cell.day : day.date.getDate()}`}
                    className={`flex min-w-0 flex-col px-0.5 pb-3 pt-3 text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-xdark dark:text-neutral-300 dark:focus-visible:ring-primary ${dayCount === 1 ? 'items-start text-start' : 'items-center text-center'}`}
                  >
                    {dayCount !== 1 && (
                      <>
                        <span
                          title={weekdayA11yLabel}
                          aria-label={weekdayA11yLabel}
                          className={`text-[9px] leading-tight sm:text-[10px] ${
                            weekdayLabelMode === 'gregorian'
                              ? 'truncate uppercase'
                              : 'whitespace-normal break-words'
                          }`}
                        >
                          {isCompactWeekday ? (
                            <>
                              <span aria-hidden="true" className="sm:hidden">
                                {compactWeekdayText}
                              </span>
                              <span className="hidden sm:inline">
                                {weekdayText}
                              </span>
                            </>
                          ) : (
                            weekdayText
                          )}
                        </span>
                        <AgendaDateNumber
                          cell={day.cell}
                          isToday={isToday}
                          className="mt-2 sm:mt-2"
                        >
                          {showBadiDate ? day.cell.day : day.date.getDate()}
                        </AgendaDateNumber>
                      </>
                    )}
                    {secondaryLabel && (
                      <span className="mt-0.5 max-w-full truncate text-[9px] leading-none text-neutral-500 dark:text-neutral-400">
                        {secondaryLabel}
                      </span>
                    )}
                  </button>
                );
              })}
        </div>

        {dayCount !== 1 && hasAllDayEvents && (
          <div className="border-b border-gray-200 dark:border-gray-800">
            {allDayLanes.map((lane, row) => {
              const seen = new Set();
              const chips = [];
              for (const item of lane) {
                if (!item || seen.has(item)) continue;
                seen.add(item);
                chips.push(renderAllDayItem(item));
              }
              if (!chips.length) return null;
              return (
                <div key={`all-day-row-${row}`} className={columns}>
                  <div
                    className={`px-1 text-[9px] text-neutral-500 dark:text-neutral-400 ${
                      row === 0 ? 'py-2' : 'py-1'
                    }`}
                  >
                    {row === 0 ? t('addEvent.allDay') : ''}
                  </div>
                  <div
                    className={`${SPAN_COLUMN_CLASSES[dayCount]} relative min-h-7 border-l border-gray-200 p-px dark:border-gray-800`}
                  >
                    <div
                      className={`pointer-events-none absolute inset-px grid ${GRID_COLUMN_CLASSES[dayCount]} gap-x-px`}
                    >
                      {days.map((day) => (
                        <button
                          key={`all-day-slot-${row}-${day.column}`}
                          type="button"
                          onClick={() => handleAllDaySlotClick(day)}
                          aria-label={allDaySlotAriaLabel(day)}
                          className="pointer-events-auto min-h-8 rounded-sm border border-transparent text-start transition-colors hover:bg-gray-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-xdark dark:hover:bg-gray-800/70 dark:focus-visible:ring-primary-light"
                        />
                      ))}
                    </div>
                    <div
                      className={`pointer-events-none relative z-[1] grid ${GRID_COLUMN_CLASSES[dayCount]} gap-x-px`}
                    >
                      {chips}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className={`relative ${agendaTrackHeightClass}`}>
          <div className={columns}>
            {hours.map((hour) => {
              const labelDate = new Date(2020, 0, 1, hour);
              return (
                <div key={`hour-row-${hour}`} className="contents">
                  <div
                    className={`${agendaHourHeightClass} -translate-y-[0.35rem] pe-2 text-end text-[10px] leading-none tabular-nums text-neutral-600 dark:text-neutral-300`}
                  >
                    {hour !== 0 && hourFormatter.format(labelDate)}
                  </div>
                  {days.map((day) => (
                    <button
                      key={`${day.column}-hour-${hour}`}
                      type="button"
                      onClick={(event) =>
                        handleTimedSlotClick(day, hour, event)
                      }
                      aria-label={slotAriaLabel(day, hour, 0)}
                      className={`group relative ${agendaHourHeightClass} border-b border-s border-gray-300 text-start transition-colors hover:bg-gray-100/70 focus-visible:z-[2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-xdark dark:border-gray-700 dark:hover:bg-gray-800/70 dark:focus-visible:ring-primary-light`}
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute end-1 top-1 opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-90"
                      >
                        <BaseIcon
                          icon="plus"
                          size="x-small"
                          color="currentColor"
                          className="size-2.5 text-neutral-700 dark:text-neutral-200"
                        />
                      </span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>

          <div className={`${columns} pointer-events-none absolute inset-0`}>
            <div aria-hidden="true" className="relative">
              <AgendaSolarAxisMarkers
                sunTimes={axisSunTimes}
                dayCount={dayCount}
                formatTime={(value) => clockTimeFormatter.format(value)}
              />
            </div>
            {agendaDays.map((day) => {
              const sunTimes =
                sunTimesEnabled && sunTimesRangeKey === expectedSunTimesRangeKey
                  ? sunTimesByDay.get(localDayStamp(day.date))
                  : null;

              return (
                <div
                  key={`timed-${day.date.toISOString()}`}
                  className="relative border-l border-transparent"
                >
                  {isSameDay(day.date, now) && (
                    <svg
                      aria-hidden="true"
                      focusable="false"
                      data-current-time
                      className="pointer-events-none absolute inset-0 z-[1] h-full w-full overflow-visible text-red-500 rtl:-scale-x-100"
                    >
                      <line
                        ref={currentTimeLineRef}
                        x1="0"
                        x2="100%"
                        y1={nowYPercent}
                        y2={nowYPercent}
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                      <circle
                        cx="0"
                        cy={nowYPercent}
                        r="4"
                        fill="currentColor"
                      />
                    </svg>
                  )}
                  <AgendaSolarMarkers sunTimes={sunTimes} date={day.date} />
                  {day.timedEvents.map(
                    (
                      {
                        event,
                        start,
                        sourceStart,
                        startMinute,
                        endMinute,
                        lane,
                        laneCount,
                      },
                      index,
                    ) => {
                      const durationMinutes = Math.max(
                        15,
                        endMinute - startMinute,
                      );
                      const topPx = (startMinute / 60) * agendaHourHeightPx;
                      const heightPx = Math.max(
                        22,
                        (durationMinutes / 60) * agendaHourHeightPx - 3,
                      );
                      const laneWidth = 100 / laneCount;
                      const leftOffset = lane * laneWidth;
                      const { style, className } = chipColor(
                        event.color,
                        false,
                      );
                      const eventClassName = className;
                      const showTimeInCard = heightPx >= 32;
                      const showVisibleTimeInCard =
                        showTimeInCard && laneCount === 1;
                      const isCompactTimedEvent =
                        laneCount > 1 || heightPx < 80;
                      const eventTextClass = isCompactTimedEvent
                        ? '!text-[8px] !leading-none'
                        : '!text-[10px] !leading-tight';
                      const eventPaddingClass = isCompactTimedEvent
                        ? '!px-0.5 !py-0.5'
                        : dayCount === 7
                          ? '!p-1'
                          : '!px-1 !py-0.5';
                      const eventNameClass =
                        'min-w-0 w-full break-words whitespace-normal';
                      const timeLabel = clockTimeFormatter.format(
                        sourceStart || start,
                      );

                      return (
                        <div
                          key={`${day.column}-${event._raw?.id || event.name}-${index}`}
                          className={`${eventClassName} pointer-events-auto absolute overflow-hidden rounded-md border border-current/25  border-s-current shadow-sm`}
                          style={{
                            ...style,
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftOffset}% + 2px)`,
                            width: `calc(${laneWidth}% - 4px)`,
                          }}
                        >
                          <BaseButton
                            text
                            onClick={() => openEventDetails(event, day.date)}
                            aria-label={`${timeLabel}, ${event.name}`}
                            className={`!flex !h-full !w-full !flex-col !items-start !justify-start !gap-0 !overflow-hidden ${eventPaddingClass} !text-start ${eventTextClass} !text-inherit`}
                          >
                            <span className={eventNameClass}>{event.name}</span>
                            {!showVisibleTimeInCard && (
                              <span className="sr-only">{timeLabel}</span>
                            )}
                            {showVisibleTimeInCard && (
                              <span className="min-w-0 w-full break-words whitespace-normal font-semibold tabular-nums opacity-90">
                                {timeLabel}
                              </span>
                            )}
                          </BaseButton>
                        </div>
                      );
                    },
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {draftEvent && (
        <AddEventModal
          visible
          onClose={() => setDraftEvent(null)}
          initialDate={draftEvent.date}
          initialDateMode={draftEvent.allDay ? 'date' : 'datetime'}
          initialAllDay={Boolean(draftEvent.allDay)}
        />
      )}
      {detailEvent && (
        <EventDetailModal
          visible
          event={detailEvent}
          onClose={() => setDetailEvent(null)}
        />
      )}
      {badiDetailEvent && (
        <BadiEventDetailModal
          visible
          event={badiDetailEvent}
          onClose={() => setBadiDetailEvent(null)}
        />
      )}
    </div>
  );
}

export default function WeekEventLanes({
  cells,
  getCellEvents,
  getCellDate,
  maxPerDay = DEFAULT_MAX_PER_DAY,
  visibleStartColumn = 0,
  visibleColumnCount = 7,
  selectedBadi,
  getBadiForDate,
  showBadiMonthBorders = false,
  onColumnClick,
  laneDayClassName = '',
  className = '',
  view = 'lanes',
  showBadiDate = false,
  weekdayLabelMode = 'gregorian',
  getDaySecondaryLabel,
}) {
  if (view === 'agenda') {
    return (
      <WeekAgenda
        cells={cells}
        getCellEvents={getCellEvents}
        getCellDate={getCellDate}
        onColumnClick={onColumnClick}
        showBadiDate={showBadiDate}
        weekdayLabelMode={weekdayLabelMode}
        getDaySecondaryLabel={getDaySecondaryLabel}
      />
    );
  }

  const { lanes, occupied } = buildLaneGrid(cells, getCellEvents, cells.length);
  const laneCount = lanes.length;
  const hasOverflow = occupied.some((count) => count > maxPerDay);
  const eventRows = hasOverflow
    ? maxPerDay - 1
    : Math.min(laneCount, maxPerDay);

  if (laneCount === 0 && !showBadiMonthBorders) return null;

  const gridColsClass = GRID_COLUMN_CLASSES[visibleColumnCount];
  const inRange = (column) =>
    column >= visibleStartColumn &&
    column < visibleStartColumn + visibleColumnCount;

  const handleLaneClick = (event) => {
    if (!onColumnClick || visibleColumnCount <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relativeX = Math.min(
      Math.max(event.clientX - rect.left, 0),
      rect.width - 1,
    );
    const columnOffset = Math.floor(
      (relativeX / rect.width) * visibleColumnCount,
    );
    const column = visibleStartColumn + columnOffset;
    const cell = cells[column];
    if (!cell) return;
    onColumnClick(cell, column);
  };

  const borderCells = showBadiMonthBorders
    ? Array.from({ length: visibleColumnCount }, (_, i) => {
        const column = visibleStartColumn + i;
        const cell = cells[column];
        if (!cell?.badi) return <div key={`border-${i}`} />;
        const { isFirstInGroup, isLastInGroup } = getBadiMonthEdges(
          cells,
          column,
          getCellDate,
          getBadiForDate,
        );
        const isSelectedBadiMonth =
          cell.badi.month === selectedBadi?.month &&
          cell.badi.year === selectedBadi?.year;
        const borderClass = [
          'border-b',
          isSelectedBadiMonth
            ? 'border-primary'
            : 'border-gray-300 dark:border-gray-600',
          isFirstInGroup ? 'border-l rounded-bl-lg' : '',
          isLastInGroup ? 'border-r rounded-br-lg' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return <div key={`border-${i}`} className={borderClass} />;
      })
    : null;

  const laneBackgroundCells = laneDayClassName
    ? Array.from({ length: visibleColumnCount }, (_, i) => {
        const column = visibleStartColumn + i;
        const cell = cells[column];
        if (!cell) return <div key={`bg-${i}`} />;
        const className =
          typeof laneDayClassName === 'function'
            ? laneDayClassName(cell)
            : laneDayClassName;
        return <div key={`bg-${i}`} className={className} />;
      })
    : null;

  return (
    <div
      onClick={handleLaneClick}
      className={`relative flex flex-col gap-y-0.5 px-0.5 pb-0.5 ${className}`}
    >
      {laneBackgroundCells && (
        <div
          className={`pointer-events-none absolute inset-0 grid ${gridColsClass}`}
        >
          {laneBackgroundCells}
        </div>
      )}

      {borderCells && (
        <div
          className={`pointer-events-none absolute inset-0 grid ${gridColsClass}`}
        >
          {borderCells}
        </div>
      )}

      {Array.from({ length: eventRows }, (_, row) => {
        const laneRow = lanes[row] || [];
        const seen = new Set();
        const chips = [];
        for (const item of laneRow) {
          if (!item || seen.has(item)) continue;
          seen.add(item);
          if (!inRange(item.firstColumn) && !inRange(item.lastColumn)) continue;
          chips.push(
            <EventChip
              key={item.key}
              item={item}
              visibleStartColumn={visibleStartColumn}
              visibleColumnCount={visibleColumnCount}
            />,
          );
        }
        return (
          <div key={`row-${row}`} className={`grid ${gridColsClass} gap-x-0.5`}>
            {chips}
          </div>
        );
      })}

      {hasOverflow && (
        <div className={`grid ${gridColsClass} gap-x-0.5`}>
          {Array.from({ length: visibleColumnCount }, (_, i) => {
            const column = visibleStartColumn + i;
            let renderedInColumn = 0;
            for (let row = 0; row < eventRows; row++) {
              if (lanes[row]?.[column]) renderedInColumn++;
            }
            const hidden = occupied[column] - renderedInColumn;
            if (hidden <= 0) return <div key={`more-${i}`} />;
            return (
              <span
                key={`more-${i}`}
                className={`${START_COLUMN_CLASSES[i + 1]} px-1 text-[9px] font-medium leading-tight text-gray-500 dark:text-gray-400`}
              >
                +{hidden}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
