import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Settings from './Settings';
import AddEventModal from './AddEventModal';
import CalendarBottomBar from './CalendarBottomBar';
import SelectedDayEvents from './SelectedDayEvents';
import WeekEventLanes, {
  AgendaSolarAxisMarkers,
  AgendaSolarMarkers,
} from './WeekEventLanes';
import { BADI_WEEKDAYS, getAgendaDates } from '../lib/badiDate';
import {
  fetchCachedSunTimes,
  fetchSunsetForDate,
} from '../services/sunTimesApi';
import { formatClockTime } from '../utils/timeFormat';
import { searchEvents } from '../utils/searchEvents';

const capabilityState = vi.hoisted(() => ({
  isNative: false,
  platform: 'web',
}));

const contextMocks = vi.hoisted(() => ({
  useSettings: vi.fn(),
  usePersonalEvents: vi.fn(),
}));

const i18nState = vi.hoisted(() => ({
  language: 'en',
  resolvedLanguage: 'en',
}));

const badiMeanings = {
  1: 'Glory',
  2: 'Beauty',
  3: 'Perfection',
  4: 'Grace',
  5: 'Justice',
  6: 'Majesty',
  7: 'Independence',
};

function makeTestBase() {
  function BaseButton({ children, label, className }) {
    return createElement(
      'button',
      { className },
      children || label || 'button',
    );
  }

  function BaseIcon(props) {
    return createElement('span', {
      'data-icon': props.icon,
      'data-color': props.color,
      'aria-label': props['aria-label'],
      'aria-pressed': props['aria-pressed'],
      role: props.role,
      className: props.className,
    });
  }

  function BaseSegmentedControl({ options = [] }) {
    return createElement(
      'div',
      null,
      options.map((option) =>
        createElement(
          'span',
          { key: option.value },
          `seg:${option.value}:${option.label}`,
        ),
      ),
    );
  }

  function BaseModal({ visible = true, children }) {
    if (!visible) return null;
    return createElement('div', null, children);
  }

  function BaseToggleSwitch() {
    return createElement('span', null, 'toggle');
  }

  function BaseSelect({ options = [] }) {
    return createElement(
      'div',
      null,
      options.map((option) =>
        createElement(
          'span',
          { key: option.value },
          `sel:${option.value}:${option.label}`,
        ),
      ),
    );
  }

  function BaseCalendarPicker() {
    return createElement('div', null, 'calendarPicker');
  }

  function BaseMenu({
    label,
    options = [],
    value,
    displayLabel,
    triggerIcon,
    hideChevron,
  }) {
    const selected = options.find((option) => option.value === value);
    const text = displayLabel || selected?.label || '';
    return createElement(
      'div',
      null,
      createElement(
        'button',
        {
          type: 'button',
          'aria-haspopup': 'menu',
          'aria-expanded': 'false',
          'aria-label': label ? `${label}: ${text}` : undefined,
        },
        triggerIcon
          ? createElement('span', { 'data-icon': triggerIcon })
          : createElement(
              React.Fragment,
              null,
              createElement('span', null, text),
              hideChevron
                ? null
                : createElement('span', { 'data-icon': 'chevronUpDown' }),
            ),
      ),
      options.map((option) =>
        createElement(
          'span',
          { key: option.value },
          `menu:${label}:${option.value}:${option.label}`,
        ),
      ),
    );
  }

  function BaseWheelPicker() {
    return createElement('div', null, 'wheelPicker');
  }

  return {
    BaseButton,
    BaseIcon,
    BaseSegmentedControl,
    BaseModal,
    BaseToggleSwitch,
    BaseSelect,
    BaseCalendarPicker,
    BaseMenu,
    BaseWheelPicker,
  };
}

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => capabilityState.isNative,
    getPlatform: () => capabilityState.platform,
  },
}));

vi.mock('../native/bahaiCalendarNative', () => ({
  CapacitorCalendar: {},
  EventSpan: { THIS_EVENT: 'thisEvent', FUTURE_EVENTS: 'futureEvents' },
  EventAvailability: { BUSY: 'busy', FREE: 'free', TENTATIVE: 'tentative' },
}));

vi.mock('react-i18next', () => ({
  initReactI18next: {
    type: '3rdParty',
    init: () => {},
  },
  useTranslation: () => ({
    t: (key, options) => {
      const badiMatch = /^badiWeekdays\.(\d+)$/.exec(key);
      if (badiMatch) {
        const day = Number(badiMatch[1]);
        return badiMeanings[day] || key;
      }
      if (
        key === 'calendar.eventDayOfTotal' &&
        options &&
        Number.isInteger(options.day) &&
        Number.isInteger(options.total)
      ) {
        return `${options.day}/${options.total}`;
      }
      return key;
    },
    i18n: {
      language: i18nState.language,
      resolvedLanguage: i18nState.resolvedLanguage,
    },
  }),
}));

vi.mock('../context/SettingsContext', () => ({
  useSettings: contextMocks.useSettings,
}));

vi.mock('../context/PersonalEventsContext', () => ({
  usePersonalEvents: contextMocks.usePersonalEvents,
}));

vi.mock('../services/personalCalendar', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isNativePlatform: () => capabilityState.isNative,
    requestDeviceCalendarAccess: vi.fn(async () => true),
    getDeviceCalendars: vi.fn(async () => []),
    getReminderLists: vi.fn(async () => []),
    SOURCE_COLORS: ['#3b82f6'],
    colorForIndex: () => '#3b82f6',
    stableColorIndex: () => 0,
  };
});

vi.mock('../services/geocodingApi', () => ({
  searchEventLocations: vi.fn(async () => []),
}));

vi.mock('../hooks/useFastingAlarms', () => ({
  useFastingAlarms: () => ({ supported: false }),
}));

vi.mock('../hooks/useFastingSunTimes', () => ({
  useFastingSunTimes: () => ({
    location: null,
    saveLocation: vi.fn(),
    clearLocation: vi.fn(),
    sunTimes: null,
  }),
}));

vi.mock('../utils/devPreview', () => ({
  shouldPreviewNativeSettings: () => true,
}));

vi.mock('./About', () => ({
  default: () => createElement('div', null, 'about'),
}));

vi.mock('./FastingAlarmsModal', () => ({
  default: () => createElement('div', null, 'fastingAlarmsModal'),
}));

vi.mock('./LocationPicker', () => ({
  default: () => createElement('div', null, 'locationPicker'),
}));

vi.mock('./EventDetailModal', () => ({
  default: () => null,
}));

vi.mock('./BadiEventDetailModal', () => ({
  default: () => null,
}));

vi.mock('./CalendarViewSwitcher', () => ({
  default: () => createElement('div', null, 'viewSwitcher'),
}));

vi.mock('./base', () => makeTestBase());

vi.mock('./base/BaseButton', () => ({
  default: makeTestBase().BaseButton,
}));

vi.mock('./base/BaseModal', () => ({
  default: makeTestBase().BaseModal,
}));

vi.mock('./base/BaseSelectInput', () => ({
  default: () => createElement('div', null, 'selectInput'),
}));

vi.mock('./base/BaseSpinner', () => ({
  default: () => createElement('div', null, 'spinner'),
}));

vi.mock('./base/BaseTextInput', () => ({
  default: () => createElement('input'),
}));

vi.mock('./base/BaseToggleSwitch', () => ({
  default: () => createElement('span', null, 'toggle'),
}));

function setPlatform(isNative, platform) {
  capabilityState.isNative = isNative;
  capabilityState.platform = platform;
}

function setI18nLanguage(language, resolvedLanguage = language) {
  i18nState.language = language;
  i18nState.resolvedLanguage = resolvedLanguage;
}

function buildSettingsState() {
  return {
    darkMode: 'system',
    language: 'en',
    dateShift: 'sunset',
    secondaryFormat: 'numbers',
    weekStart: 'sunday',
    showWeekNumbers: true,
    calendarView: 'mixed',
    calendarPeriod: 'month',
    timeFormat: '24',
    calendarDensity: 'compacta',
    showWeeklyView: true,
    hapticFeedback: false,
    notificationsEvents: true,
    notificationsBahaiEvents: true,
  };
}

function buildPersonalEventsState() {
  return {
    config: {
      deviceCalendarEnabled: false,
      deviceCalendars: {},
      icsSources: [],
      localCalendarName: 'Local',
      localCalendarColor: '#3b82f6',
    },
    setDeviceCalendarEnabled: vi.fn(),
    setLocalCalendarColor: vi.fn(),
    setLocalCalendarName: vi.fn(),
    addIcsSource: vi.fn(),
    updateIcsSource: vi.fn(),
    removeIcsSource: vi.fn(),
    setDeviceCalendarPref: vi.fn(),
    addLocalEventAndRefresh: vi.fn(),
    updateLocalEventAndRefresh: vi.fn(),
    addOptimisticEvent: vi.fn(),
    updateDeviceEventAndRefresh: vi.fn(async () => {}),
    updateDeviceReminderAndRefresh: vi.fn(async () => {}),
    refresh: vi.fn(),
  };
}

function renderSettings() {
  return renderToStaticMarkup(createElement(Settings));
}

function renderAddEventModal(props = {}) {
  return renderToStaticMarkup(
    createElement(AddEventModal, {
      visible: true,
      onClose: vi.fn(),
      initialDate: new Date('2026-10-02T12:00:00Z'),
      onSaved: vi.fn(),
      ...props,
    }),
  );
}

function renderBottomBar(props = {}) {
  return renderToStaticMarkup(
    createElement(CalendarBottomBar, {
      onToday: vi.fn(),
      ...props,
    }),
  );
}

function renderAgendaSolarMarkers({ sunTimes, date } = {}) {
  return renderToStaticMarkup(
    createElement(AgendaSolarMarkers, {
      sunTimes,
      date,
    }),
  );
}

function renderAgendaSolarAxisMarkers({
  sunTimes,
  dayCount = 1,
  formatTime = (value) => formatClockTime(value, '24'),
} = {}) {
  return renderToStaticMarkup(
    createElement(AgendaSolarAxisMarkers, {
      sunTimes,
      dayCount,
      formatTime,
    }),
  );
}

function occurrenceCount(text, needle) {
  return text.split(needle).length - 1;
}

function expectInOrder(text, sequence) {
  let fromIndex = 0;
  sequence.forEach((item) => {
    const nextIndex = text.indexOf(item, fromIndex);
    expect(nextIndex).toBeGreaterThanOrEqual(0);
    fromIndex = nextIndex + item.length;
  });
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function makeWeekCells(startDate = new Date(2026, 10, 16), count = 7) {
  const cells = Array.from({ length: count }, (_, offset) => {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + offset);
    return {
      date,
      day: offset + 1,
      month: 10,
      badi: { day: offset + 1, month: 10, year: 183 },
      isToday: false,
    };
  });
  return cells;
}

function renderMonthWeekLanes(event, coveredDays = [17]) {
  const cells = makeWeekCells(new Date(2026, 10, 16), 7);
  return renderToStaticMarkup(
    createElement(WeekEventLanes, {
      cells,
      getCellEvents: (cell) =>
        coveredDays.includes(cell.date.getDate()) ? [event] : [],
      getCellDate: (cell) => cell.date,
      onColumnClick: vi.fn(),
    }),
  );
}

function renderSelectedDayEvents(events) {
  return renderToStaticMarkup(createElement(SelectedDayEvents, { events }));
}

function renderWeekAgenda({
  startDate = new Date(2026, 10, 16),
  dayCount = 7,
  settings = {},
  eventsForDate = null,
  ...props
} = {}) {
  const mergedSettings = { ...buildSettingsState(), ...settings };
  const calendarPeriod =
    mergedSettings.showWeeklyView === false
      ? 'month'
      : mergedSettings.calendarPeriod;

  contextMocks.useSettings.mockReturnValue({
    lang: 'en',
    settings: mergedSettings,
    updateSetting: vi.fn(),
    calendarPeriod,
    setCalendarPresentation: vi.fn(),
  });

  const cells = makeWeekCells(startDate, dayCount);
  const appointmentDate = new Date(2026, 10, 17, 9, 30);
  const appointment = {
    name: 'Planning',
    color: '#008577',
    _raw: {
      id: 'local-planning',
      sourceType: 'local',
      start: appointmentDate,
      end: new Date(2026, 10, 17, 10, 30),
      allDay: false,
    },
  };

  return renderToStaticMarkup(
    createElement(WeekEventLanes, {
      view: 'agenda',
      cells,
      getCellEvents: (cell) => {
        if (eventsForDate) return eventsForDate(cell);
        return cell.date.getDate() === 17 ? [appointment] : [];
      },
      getCellDate: (cell) => cell.date,
      onColumnClick: vi.fn(),
      ...props,
    }),
  );
}

function createMemoryStorage(initial = {}) {
  const memory = new Map(Object.entries(initial));
  const calls = [];

  return {
    getItem(key) {
      return memory.has(key) ? memory.get(key) : null;
    },
    setItem(key, value) {
      calls.push({ key, value: String(value) });
      memory.set(key, String(value));
    },
    removeItem(key) {
      memory.delete(key);
    },
    clear() {
      memory.clear();
    },
    snapshot(key) {
      return memory.has(key) ? memory.get(key) : null;
    },
    getSetCalls() {
      return calls.slice();
    },
  };
}

async function renderSettingsProviderProbe(savedSettings) {
  const { SettingsProvider, useSettings } = await vi.importActual(
    '../context/SettingsContext',
  );

  const Probe = () => {
    const { settings, calendarPeriod, agendaDayCount } = useSettings();
    return createElement('div', {
      'data-calendar-period': calendarPeriod,
      'data-saved-period': String(settings.calendarPeriod),
      'data-agenda-day-count': String(agendaDayCount),
    });
  };

  const serialized = savedSettings ? JSON.stringify(savedSettings) : null;
  const storage = createMemoryStorage(
    serialized ? { 'bahai-cal-settings': serialized } : {},
  );

  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', { language: 'en-US' });

  const html = renderToStaticMarkup(
    createElement(SettingsProvider, null, createElement(Probe)),
  );

  return {
    html,
    storage,
    initialSettingsJson: serialized,
  };
}

describe('reminders visibility regression', () => {
  beforeEach(() => {
    vi.stubGlobal('React', React);
    setI18nLanguage('en');
    contextMocks.useSettings.mockReturnValue({
      lang: 'en',
      settings: buildSettingsState(),
      updateSetting: vi.fn(),
      calendarPeriod: 'month',
      setCalendarPresentation: vi.fn(),
    });
    contextMocks.usePersonalEvents.mockReturnValue(buildPersonalEventsState());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows reminders in Settings and new-event mode on native iOS', () => {
    setPlatform(true, 'ios');

    const settingsHtml = renderSettings();
    const addEventHtml = renderAddEventModal();

    expect(settingsHtml).toContain('seg:reminder:settings.reminderSettings');
    expect(addEventHtml).toContain('seg:event:addEvent.event');
    expect(addEventHtml).toContain('seg:reminder:addEvent.reminder');
  });

  it('hides reminders on native Android, even with native-settings preview enabled', () => {
    setPlatform(true, 'android');

    const settingsHtml = renderSettings();
    const addEventHtml = renderAddEventModal();

    expect(settingsHtml).not.toContain(
      'seg:reminder:settings.reminderSettings',
    );
    expect(addEventHtml).toContain('seg:event:addEvent.event');
    expect(addEventHtml).not.toContain('seg:reminder:addEvent.reminder');
  });

  it('hides reminders on web browsers while preserving event creation', () => {
    setPlatform(false, 'web');

    const settingsHtml = renderSettings();
    const addEventHtml = renderAddEventModal();

    expect(settingsHtml).not.toContain(
      'seg:reminder:settings.reminderSettings',
    );
    expect(addEventHtml).toContain('seg:event:addEvent.event');
    expect(addEventHtml).not.toContain('seg:reminder:addEvent.reminder');
  });

  it('shows edit header and hides segmented mode switch while editing a reminder', () => {
    setPlatform(true, 'android');

    const addEventHtml = renderAddEventModal({
      editEvent: {
        id: 'rem-1',
        isReminder: true,
        sourceType: 'reminder',
      },
    });

    expect(addEventHtml).toContain('calendar.editEvent');
    expect(addEventHtml).not.toContain('seg:event:addEvent.event');
    expect(addEventHtml).not.toContain('seg:reminder:addEvent.reminder');
  });

  it('renders iOS-style sheet menu structure on web for new events', () => {
    setPlatform(false, 'web');

    const addEventHtml = renderAddEventModal();

    expect(addEventHtml).toContain('seg:event:addEvent.event');
    expect(addEventHtml).toContain(
      'menu:addEvent.repeat:none:addEvent.repeatNone',
    );
    expect(addEventHtml).toContain(
      'menu:addEvent.repeat:custom:addEvent.repeatCustom',
    );
    expect(addEventHtml).toContain(
      'menu:addEvent.alert:customDate:addEvent.alertCustomDate',
    );
    expect(addEventHtml).toContain(
      'menu:addEvent.showAs:busy:addEvent.showAsBusy',
    );
    expect(addEventHtml).toContain('addEvent.calendar');

    expect(addEventHtml).toContain('calendar.location');
    expect(addEventHtml).toContain('addEvent.options');
    expect(addEventHtml).toContain('calendar.details');

    expect(addEventHtml).not.toContain('addEvent.endRepeat');
    expect(addEventHtml).not.toContain('addEvent.secondAlert');
  });

  it('keeps exact datetime starts and rolls end date to next day for a 23:00 start', () => {
    const start = new Date(2026, 10, 20, 23, 0);
    const end = new Date(start);
    end.setMinutes(end.getMinutes() + 60);
    const dateFormatter = new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const html = renderAddEventModal({
      initialDate: start,
      initialDateMode: 'datetime',
    });

    expect(html).toContain(
      `aria-label="addEvent.starts: ${dateFormatter.format(start)}"`,
    );
    expect(html).toContain(
      `aria-label="addEvent.starts: ${formatClockTime(start, '24')}"`,
    );
    expect(html).toContain(
      `aria-label="addEvent.ends: ${dateFormatter.format(end)}"`,
    );
    expect(html).toContain(
      `aria-label="addEvent.ends: ${formatClockTime(end, '24')}"`,
    );
  });

  it('uses rounded date-mode starts instead of keeping exact initial minutes', () => {
    const exactInitial = new Date(2026, 10, 20, 10, 23);
    const roundedStart = new Date(exactInitial);
    roundedStart.setMinutes(0, 0, 0);
    roundedStart.setHours(roundedStart.getHours() + 1);
    const html = renderAddEventModal({
      initialDate: exactInitial,
      initialDateMode: 'date',
    });

    expect(html).toContain(
      `aria-label="addEvent.starts: ${formatClockTime(roundedStart, '24')}"`,
    );
    expect(html).not.toContain(
      `aria-label="addEvent.starts: ${formatClockTime(exactInitial, '24')}"`,
    );
  });

  it('renders bottom bar view switcher and collapsed density trigger by default', () => {
    const html = renderBottomBar();
    expect(html).toContain('viewSwitcher');
    expect(html).toContain(
      'aria-label="calendar.visualization: calendar.viewMonth"',
    );
    expect(html).toContain('menu:calendar.visualization:day:calendar.viewDay');
    expect(html).toContain(
      'menu:calendar.visualization:threeDays:calendar.viewThreeDays',
    );
    expect(html).toContain(
      'menu:calendar.visualization:week:calendar.viewWeek',
    );
    expect(html).toContain(
      'menu:calendar.visualization:month:calendar.viewMonth',
    );
    expect(occurrenceCount(html, 'menu:calendar.visualization:')).toBe(4);
    expect(html).not.toContain('monthCompact');
    expect(html).not.toContain('monthDetailed');
    expect(html).toContain('data-icon="optionViewCalendar"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
  });

  it.each([
    {
      name: 'day mode',
      dayCount: 1,
      expectedRegion: 'calendar.viewDay',
      expectedGrid: 'grid-cols-[2.75rem_minmax(0,1fr)]',
    },
    {
      name: 'three-day mode',
      dayCount: 3,
      expectedRegion: 'calendar.viewThreeDays',
      expectedGrid: 'grid-cols-[2.75rem_repeat(3,minmax(0,1fr))]',
    },
    {
      name: 'week mode',
      dayCount: 7,
      expectedRegion: 'calendar.viewWeek',
      expectedGrid: 'grid-cols-[2.75rem_repeat(7,minmax(0,1fr))]',
    },
  ])(
    'uses $name region and exact column layout',
    ({ dayCount, expectedRegion, expectedGrid }) => {
      const html = renderWeekAgenda({ dayCount, eventsForDate: () => [] });
      const startDate = new Date(2026, 10, 16);
      const expectedHeaderLabels = makeWeekCells(startDate, dayCount).map(
        (cell) => {
          const weekday = new Intl.DateTimeFormat('en', {
            weekday: 'long',
          }).format(cell.date);
          return `${weekday}, ${cell.date.getDate()}`;
        },
      );

      expect(html).toContain(`aria-label="${expectedRegion}"`);
      expect(html).toContain(expectedGrid);
      expectedHeaderLabels.forEach((label) => {
        expect(html).toContain(`aria-label="${label}"`);
      });
      expect(occurrenceCount(html, 'aria-label="addEvent.title · ')).toBe(
        dayCount * 24,
      );
    },
  );

  it('does not shade weekend columns in a seven-day agenda', () => {
    const html = renderWeekAgenda({
      startDate: new Date(2026, 10, 16),
      eventsForDate: () => [],
    });

    expect(occurrenceCount(html, 'calendar-weekend-shade')).toBe(0);
  });

  it('tints all-day month events and leaves timed month events transparent', () => {
    const start = new Date(2026, 10, 17, 9, 0);
    const end = new Date(2026, 10, 19, 10, 0);
    const base = {
      name: 'Calendar event',
      color: '#008577',
    };
    const coveredDays = [17, 18, 19];

    const allDayHtml = renderMonthWeekLanes(
      {
        ...base,
        _raw: { id: 'all-day', start, end, allDay: true },
      },
      coveredDays,
    );
    const timedHtml = renderMonthWeekLanes(
      {
        ...base,
        _raw: { id: 'timed', start, end, allDay: false },
      },
      coveredDays,
    );

    expect(allDayHtml).toContain('col-span-3');
    expect(allDayHtml).toContain('background-color:#00857733');
    expect(allDayHtml).toContain('color:#008577');
    expect(timedHtml).toContain('col-span-3');
    expect(timedHtml).toContain('color:#008577');
    expect(timedHtml).not.toContain('background-color:#008577');
  });

  it('uses matching all-day and timed styles in the selected-day list', () => {
    const allDay = {
      name: 'All-day list event',
      color: '#008577',
      _raw: { id: 'all-day-list', allDay: true },
    };
    const timed = {
      name: 'Timed list event',
      color: '#d946ef',
      _raw: {
        id: 'timed-list',
        allDay: false,
        start: new Date(2026, 10, 17, 9, 0),
        end: new Date(2026, 10, 17, 10, 0),
      },
    };

    const html = renderSelectedDayEvents([allDay, timed]);

    expect(html).toContain('background-color:#00857733');
    expect(html).toContain('color:#008577');
    expect(html).toContain('color:#d946ef');
    expect(html).not.toContain('background-color:#d946ef33');
  });

  it('uses the month date marker style for today with and without a star', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 17, 12, 0));

    const todayWithoutStar = renderWeekAgenda({
      dayCount: 3,
      startDate: new Date(2026, 10, 16),
      eventsForDate: () => [],
    });
    const todayWithStar = renderWeekAgenda({
      dayCount: 7,
      startDate: new Date(2026, 10, 17),
      eventsForDate: () => [],
    });

    expect(todayWithoutStar).toContain('bg-red-500 text-white');
    expect(todayWithStar).toContain('data-icon="starNine"');
    expect(todayWithStar).toContain('fill-blue-400 z-10');
    expect(todayWithStar).toContain('border-red-500');
    expect(todayWithStar).not.toContain('bg-primary text-neutral-950');
  });

  it('renders a seven-day agenda with timed appointments in time slots', () => {
    const html = renderWeekAgenda();
    expect(html).toContain('Mon');
    expect(html).toContain('Tue');
    expect(html).toContain('Wed');
    expect(html).toContain('Thu');
    expect(html).toContain('Fri');
    expect(html).toContain('Sat');
    expect(html).toContain('Sun');
    expect(html).not.toContain('addEvent.allDay');
    expect(html).toContain('Planning');
  });

  it('uses roomier hour slots and three-line event text in week view only', () => {
    const allDayEvent = {
      name: 'Retreat Window With A Long All-day Name',
      color: '#334455',
      _raw: {
        id: 'roomy-week-all-day',
        sourceType: 'local',
        start: new Date(2026, 10, 17, 0, 0),
        end: new Date(2026, 10, 17, 0, 0),
        allDay: true,
      },
    };
    const weekAllDayHtml = renderWeekAgenda({
      dayCount: 7,
      eventsForDate: (cell) =>
        cell.date.getDate() === 17 ? [allDayEvent] : [],
    });
    const weekTimedHtml = renderWeekAgenda({ dayCount: 7 });
    const threeDayHtml = renderWeekAgenda({
      dayCount: 3,
      eventsForDate: (cell) =>
        cell.date.getDate() === 17 ? [allDayEvent] : [],
    });

    expect(weekAllDayHtml.includes('h-[1536px]')).toBe(true);
    expect(weekAllDayHtml.includes('h-[64px]')).toBe(true);
    expect(occurrenceCount(weekAllDayHtml, 'line-clamp-3')).toBe(0);
    expect(occurrenceCount(weekAllDayHtml, '!min-h-6')).toBe(1);
    expect(occurrenceCount(weekAllDayHtml, '!py-0.5')).toBe(1);
    expect(weekAllDayHtml).toMatch(
      /class="min-w-0 overflow-hidden whitespace-nowrap">Retreat Window/,
    );
    expect(weekAllDayHtml).not.toMatch(
      /class="[^"]*truncate[^"]*">Retreat Window/,
    );
    expect(weekAllDayHtml.includes('min-h-7')).toBe(true);
    expect(occurrenceCount(weekTimedHtml, 'line-clamp-3')).toBe(1);
    expect(occurrenceCount(weekTimedHtml, '!p-1')).toBe(1);
    expect(threeDayHtml.includes('h-[1176px]')).toBe(true);
    expect(threeDayHtml.includes('h-[49px]')).toBe(true);
    expect(threeDayHtml.includes('line-clamp-3')).toBe(false);
    expect(threeDayHtml.includes('!p-1')).toBe(false);
  });

  it('exposes hour-slot controls for second and last agenda day, including 23:00', () => {
    const startDate = new Date(2026, 10, 17);
    const days = makeWeekCells(startDate, 3);
    const weekdayFormatter = new Intl.DateTimeFormat('en', { weekday: 'long' });
    const html = renderWeekAgenda({
      dayCount: 3,
      startDate,
      eventsForDate: () => [],
    });

    [days[1], days[2]].forEach((cell) => {
      const slotDate = new Date(cell.date);
      slotDate.setHours(23, 0, 0, 0);
      const slotLabel = `aria-label="addEvent.title · ${weekdayFormatter.format(cell.date)} ${formatClockTime(slotDate, '24')}"`;
      expect(html).toContain(slotLabel);
    });
  });

  it('renders both all-day global controls and timed-slot controls when all-day lanes exist', () => {
    const startDate = new Date(2026, 10, 17);
    const html = renderWeekAgenda({
      dayCount: 3,
      startDate,
      eventsForDate: () => [
        {
          name: 'Retreat Window',
          color: '#334455',
          _raw: {
            id: 'retreat-window',
            sourceType: 'local',
            start: new Date(2026, 10, 17, 0, 0),
            end: new Date(2026, 10, 20, 0, 0),
            allDay: true,
          },
        },
      ],
    });

    const allDayCreateLabels = occurrenceCount(
      html,
      'aria-label="addEvent.title · addEvent.allDay · ',
    );
    const totalCreateLabels = occurrenceCount(
      html,
      'aria-label="addEvent.title · ',
    );
    const dayLabelFormatter = new Intl.DateTimeFormat('en', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
    const expectedAllDayLabels = makeWeekCells(startDate, 3).map(
      (cell) =>
        `aria-label="addEvent.title · addEvent.allDay · ${dayLabelFormatter.format(cell.date)}"`,
    );

    expect(allDayCreateLabels).toBe(3);
    expect(totalCreateLabels - allDayCreateLabels).toBe(3 * 24);
    expectedAllDayLabels.forEach((label) => {
      expect(html).toContain(label);
    });
  });

  it('does not render creation-modal content while existing events are visible in agenda', () => {
    const html = renderWeekAgenda();

    expect(html).toContain('Planning');
    expect(html).not.toContain('addEvent.eventTitle');
    expect(html).not.toContain('calendar.editEvent');
  });

  it('uses overlap-group widths so isolated timed events keep full width', () => {
    const html = renderWeekAgenda({
      dayCount: 1,
      startDate: new Date(2026, 10, 17),
      eventsForDate: (cell) => {
        if (cell.date.getDate() !== 17) return [];
        return [
          {
            name: 'Morning Pair A',
            color: '#008577',
            _raw: {
              id: 'morning-pair-a',
              sourceType: 'local',
              start: new Date(2026, 10, 17, 9, 0),
              end: new Date(2026, 10, 17, 10, 0),
              allDay: false,
            },
          },
          {
            name: 'Morning Pair B',
            color: '#0f766e',
            _raw: {
              id: 'morning-pair-b',
              sourceType: 'local',
              start: new Date(2026, 10, 17, 9, 30),
              end: new Date(2026, 10, 17, 10, 30),
              allDay: false,
            },
          },
          {
            name: 'Afternoon Solo',
            color: '#115e59',
            _raw: {
              id: 'afternoon-solo',
              sourceType: 'local',
              start: new Date(2026, 10, 17, 14, 0),
              end: new Date(2026, 10, 17, 15, 0),
              allDay: false,
            },
          },
        ];
      },
    });

    const widthByEventName = (eventName) => {
      const nameIndex = html.indexOf(`>${eventName}<`);
      expect(nameIndex).toBeGreaterThanOrEqual(0);

      const widthToken = 'width:calc(';
      const widthStart = html.lastIndexOf(widthToken, nameIndex);
      expect(widthStart).toBeGreaterThanOrEqual(0);

      const percentStart = widthStart + widthToken.length;
      const percentEnd = html.indexOf('% - 4px)', percentStart);
      expect(percentEnd).toBeGreaterThan(percentStart);

      return html.slice(percentStart, percentEnd);
    };

    expect(widthByEventName('Morning Pair A')).toBe('50');
    expect(widthByEventName('Morning Pair B')).toBe('50');
    expect(widthByEventName('Afternoon Solo')).toBe('100');
  });

  it.each([1, 3, 7])(
    'renders Gregorian initials with parenthesized Badi weekday names in mixed %i-day agenda headers',
    (dayCount) => {
      const startDate = new Date(2026, 9, 30);
      const weekCells = makeWeekCells(startDate, dayCount);
      const html = renderWeekAgenda({
        startDate,
        dayCount,
        weekdayLabelMode: 'mixed',
        getDaySecondaryLabel: (cell) => `(${cell.badi.day})`,
        eventsForDate: () => [],
      });

      weekCells.forEach((cell) => {
        const badiWeekday = BADI_WEEKDAYS.find(
          (weekday) => weekday.gregDay === cell.date.getDay(),
        );
        const gregorianInitial = new Intl.DateTimeFormat('en', {
          weekday: 'narrow',
        }).format(cell.date);
        const visibleLabel = `${gregorianInitial} (${badiWeekday.ar})`;
        const accessibleWeekday = new Intl.DateTimeFormat('en', {
          weekday: 'long',
        }).format(cell.date);

        expect(html).toContain(`>${visibleLabel}<`);
        expect(html).toContain(
          `aria-label="${accessibleWeekday} (${badiWeekday.ar}), ${cell.date.getDate()}"`,
        );
        expect(html).toContain(`(${cell.badi.day})`);
      });
    },
  );

  it('renders Badi weekly headers with canonical weekday transliterations in order and linked date labels', () => {
    const startDate = new Date(2026, 9, 30);
    const weekCells = makeWeekCells(startDate);
    const html = renderWeekAgenda({
      startDate,
      weekdayLabelMode: 'badi',
      getDaySecondaryLabel: (cell) => `(${cell.badi.day})`,
      eventsForDate: () => [],
    });
    const expectedWeekdays = weekCells.map(
      (cell) => BADI_WEEKDAYS.find((w) => w.gregDay === cell.date.getDay()).ar,
    );

    expect(occurrenceCount(html, 'aria-label="addEvent.title · ')).toBe(7 * 24);
    expectInOrder(
      html,
      expectedWeekdays.map((name) => `>${name}<`),
    );
    expectInOrder(
      html,
      expectedWeekdays.map((name) => {
        const weekday = BADI_WEEKDAYS.find((w) => w.ar === name);
        const meaning = badiMeanings[weekday.num];
        return `aria-label="${name} (${meaning})"`;
      }),
    );
    weekCells.forEach((cell, index) => {
      const weekday = BADI_WEEKDAYS.find(
        (candidate) => candidate.ar === expectedWeekdays[index],
      );
      const meaning = badiMeanings[weekday.num];
      expect(html).toContain(
        `aria-label="${expectedWeekdays[index]} (${meaning}), ${cell.date.getDate()}"`,
      );
    });

    let fromIndex = 0;
    weekCells.forEach((cell, index) => {
      const weekday = expectedWeekdays[index];
      const weekdayIndex = html.indexOf(`>${weekday}<`, fromIndex);
      expect(weekdayIndex).toBeGreaterThanOrEqual(0);

      const primaryDayIndex = html.indexOf(
        `>${cell.date.getDate()}<`,
        weekdayIndex,
      );
      expect(primaryDayIndex).toBeGreaterThanOrEqual(0);

      const secondaryDayIndex = html.indexOf(
        `(${cell.badi.day})`,
        primaryDayIndex,
      );
      expect(secondaryDayIndex).toBeGreaterThanOrEqual(0);

      fromIndex = secondaryDayIndex + String(cell.badi.day).length + 2;
    });

    const showBadiDateHtml = renderWeekAgenda({
      startDate,
      showBadiDate: true,
      weekdayLabelMode: 'badi',
      getDaySecondaryLabel: (cell) => `${cell.badi.month}/${cell.badi.day}`,
      eventsForDate: () => [],
    });
    expectInOrder(showBadiDateHtml, [
      `>${expectedWeekdays[0]}<`,
      '>1<',
      '10/1',
    ]);
  });

  it.each([1, 3, 7])(
    'does not render the Badi month beneath agenda day numbers in %i-day mode',
    (dayCount) => {
      const html = renderWeekAgenda({
        startDate: new Date(2026, 9, 30),
        dayCount,
        showBadiDate: true,
        weekdayLabelMode: 'badi',
        getBadiMonthLabel: () => 'SHOULD_NOT_RENDER_BADI_MONTH',
        eventsForDate: () => [],
      });

      expect(html).toContain('>1<');
      expect(html).not.toContain('SHOULD_NOT_RENDER_BADI_MONTH');
    },
  );

  it.each([
    {
      mode: '12',
      appLanguage: 'en',
      axisOptions: { hour: 'numeric', hour12: true },
      eventOptions: { hour: '2-digit', minute: '2-digit', hour12: true },
    },
    {
      mode: '24',
      appLanguage: 'en',
      axisOptions: { hour: 'numeric', hour12: false },
      eventOptions: { hour: '2-digit', minute: '2-digit', hour12: false },
    },
    {
      mode: 'system',
      appLanguage: 'fa',
      axisOptions: { hour: 'numeric' },
      eventOptions: { hour: '2-digit', minute: '2-digit' },
    },
  ])(
    'uses $mode clock consistently in compact axis and timed event chips',
    ({ mode, appLanguage, axisOptions, eventOptions }) => {
      setI18nLanguage(appLanguage);
      const eventStart = new Date(2026, 10, 17, 21, 5);
      const html = renderWeekAgenda({
        settings: { timeFormat: mode },
        eventsForDate: (cell) => {
          if (cell.date.getDate() !== 17) return [];
          return [
            {
              name: 'Night Planning',
              color: '#008577',
              _raw: {
                id: `late-planning-${mode}`,
                sourceType: 'local',
                start: eventStart,
                end: new Date(2026, 10, 17, 22, 0),
                allDay: false,
              },
            },
          ];
        },
      });
      const axisLabel = new Intl.DateTimeFormat(undefined, axisOptions).format(
        new Date(2020, 0, 1, 21),
      );
      const eventLabel = new Intl.DateTimeFormat(
        appLanguage,
        eventOptions,
      ).format(eventStart);
      const hostLocaleEventLabel = new Intl.DateTimeFormat(
        undefined,
        eventOptions,
      ).format(eventStart);

      expect(html).toContain(axisLabel);
      expect(html).toContain(eventLabel);
      expect(html).toContain('Night Planning');
      if (mode === 'system' && hostLocaleEventLabel !== eventLabel) {
        expect(html).not.toContain(hostLocaleEventLabel);
      }
      setI18nLanguage('en');
    },
  );

  it('maps shared calendar colors across all-day and timed chips for hex and category colors', () => {
    const calendarColors = [
      { id: 'hex', value: '#336699', label: 'Hex' },
      { id: 'category', value: 'bg-gold-500', label: 'Category' },
    ];
    const html = renderWeekAgenda({
      eventsForDate: (cell) => {
        if (cell.date.getDate() !== 17) return [];
        return calendarColors.flatMap((fixture, index) => [
          {
            name: `${fixture.label} All-day`,
            color: fixture.value,
            _raw: {
              id: `${fixture.id}-all-day`,
              sourceType: 'local',
              start: new Date(2026, 10, 17, 0, 0),
              end: new Date(2026, 10, 17, 23, 59),
              allDay: true,
            },
          },
          {
            name: `${fixture.label} Timed`,
            color: fixture.value,
            _raw: {
              id: `${fixture.id}-timed`,
              sourceType: 'local',
              start: new Date(2026, 10, 17, 9 + index, 30),
              end: new Date(2026, 10, 17, 10 + index, 0),
              allDay: false,
            },
          },
        ]);
      },
    });

    expect(html).toContain('Hex All-day');
    expect(html).toContain('Hex Timed');
    expect(html).toContain('Category All-day');
    expect(html).toContain('Category Timed');
    expect(occurrenceCount(html, 'background-color:#33669933')).toBe(1);
    expect(occurrenceCount(html, ';color:#336699')).toBe(1);
    expect(html).toMatch(/style="[^"]*color:#336699;top:/);
    expect(
      occurrenceCount(
        html,
        'border border-current/25 border-s-2 border-s-current',
      ),
    ).toBe(4);
    expect(occurrenceCount(html, 'bg-gold-500/20')).toBe(1);
    expect(occurrenceCount(html, 'text-gold-600 dark:text-gold-400')).toBe(2);
  });

  it('renders one data-current-time marker only in today column with expected minute percentage', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 9, 30));

    const html = renderWeekAgenda({
      startDate: new Date(2026, 10, 16),
      eventsForDate: (cell) => [
        {
          name: `Day-${cell.date.getDate()}`,
          color: '#008577',
          _raw: {
            id: `day-${cell.date.getDate()}`,
            sourceType: 'local',
            start: new Date(
              cell.date.getFullYear(),
              cell.date.getMonth(),
              cell.date.getDate(),
              9,
              0,
            ),
            end: new Date(
              cell.date.getFullYear(),
              cell.date.getMonth(),
              cell.date.getDate(),
              9,
              30,
            ),
            allDay: false,
          },
        },
      ],
    });
    const markerMatch = html.match(
      /<svg[^>]*data-current-time[^>]*>([\s\S]*?)<\/svg>/,
    );
    const lineMatch = markerMatch?.[1]?.match(
      /<line[^>]*y1="([^"]+)"[^>]*y2="([^"]+)"/,
    );
    const expectedYPercent = ((9 * 60 + 30) / (24 * 60)) * 100;
    const markerIndex = html.indexOf('data-current-time');

    expect(occurrenceCount(html, 'data-current-time')).toBe(1);
    expect(markerMatch?.[0]).not.toContain('viewBox');
    expect(markerMatch?.[1]).toMatch(/<circle[^>]*cy="[^"]+"/);
    expect(markerMatch?.[1]).toMatch(/<circle[^>]*r="4(?:px)?"/);
    expect(lineMatch?.[1]).toBeDefined();
    expect(lineMatch?.[1]).toBe(`${expectedYPercent}%`);
    expect(lineMatch?.[1]).toBe(lineMatch?.[2]);
    expect(markerIndex).toBeGreaterThan(html.indexOf('Day-17'));
    expect(markerIndex).toBeLessThan(html.indexOf('Day-18'));
  });

  it('does not render current-time indicator for past or future weeks', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 9, 30));

    const pastWeek = renderWeekAgenda({
      startDate: new Date(2026, 10, 2),
      eventsForDate: () => [],
    });
    const futureWeek = renderWeekAgenda({
      startDate: new Date(2026, 10, 30),
      eventsForDate: () => [],
    });

    expect(pastWeek).not.toContain('data-current-time');
    expect(futureWeek).not.toContain('data-current-time');
  });

  it('renders both solar day lines for the selected day with exact y-position percentages', () => {
    const dayDate = new Date(2026, 10, 18, 12, 0);
    const sunrise = new Date(2026, 10, 18, 7, 12);
    const sunset = new Date(2026, 10, 18, 18, 0);
    const html = renderAgendaSolarMarkers({
      date: dayDate,
      sunTimes: { sunrise, sunset },
    });

    expect(html).toMatch(/^<svg\b[^>]*aria-hidden="true"/);
    expect(occurrenceCount(html, '<line')).toBe(2);
    expect(occurrenceCount(html, 'role="img"')).toBe(0);
    expect(html).toContain('y1="30%"');
    expect(html).toContain('y2="30%"');
    expect(html).toContain('y1="75%"');
    expect(html).toContain('y2="75%"');
    expect(html).toContain('stroke="#FBBF24"');
    expect(html).toContain('stroke="#FB923C"');
    expect(html).toContain('stroke-dasharray="2 2"');
    expect(html).toContain('stroke-dasharray="6 3"');
  });

  it.each([
    {
      name: 'sunrise missing',
      sunTimes: { sunset: new Date(2026, 10, 18, 18, 0) },
      expectedLabel: 'fasting.sunset 18:00',
      omittedLabel: 'fasting.sunrise',
    },
    {
      name: 'sunset invalid',
      sunTimes: {
        sunrise: new Date(2026, 10, 18, 6, 0),
        sunset: 'not-a-date',
      },
      expectedLabel: 'fasting.sunrise 06:00',
      omittedLabel: 'fasting.sunset',
    },
    {
      name: 'sunrise epoch date',
      sunTimes: {
        sunrise: 0,
        sunset: new Date(2026, 10, 18, 18, 0),
      },
      expectedLabel: 'fasting.sunset 18:00',
      omittedLabel: 'fasting.sunrise',
    },
  ])(
    'keeps the valid solar marker when the other marker is excluded: $name',
    ({ sunTimes, expectedLabel, omittedLabel }) => {
      const html = renderAgendaSolarAxisMarkers({ sunTimes });

      expect(occurrenceCount(html, 'role="img"')).toBe(1);
      expect(html).toContain(`aria-label="${expectedLabel}"`);
      expect(html).not.toContain(omittedLabel);
    },
  );

  it('does not render solar markers when there are no valid markers for the day', () => {
    const dayDate = new Date(2026, 10, 18, 12, 0);

    expect(renderAgendaSolarMarkers({ date: dayDate, sunTimes: null })).toBe(
      '',
    );
    expect(
      renderAgendaSolarMarkers({
        date: dayDate,
        sunTimes: { sunrise: null, sunset: null },
      }),
    ).toBe('');
    expect(
      renderAgendaSolarMarkers({
        date: dayDate,
        sunTimes: {
          sunrise: new Date(2026, 10, 17, 6, 0),
          sunset: new Date(2026, 10, 19, 18, 0),
        },
      }),
    ).toBe('');
  });

  it.each([
    { dayCount: 1, regionLabel: 'calendar.viewDay' },
    { dayCount: 3, regionLabel: 'calendar.viewThreeDays' },
    { dayCount: 7, regionLabel: 'calendar.viewWeek' },
  ])(
    'renders one axis solar marker set with visible hours in agenda $regionLabel mode',
    ({ dayCount, regionLabel }) => {
      const html = renderAgendaSolarAxisMarkers({
        dayCount,
        sunTimes: {
          sunrise: new Date(2026, 10, 18, 6, 0),
          sunset: new Date(2026, 10, 18, 18, 0),
        },
      });

      expect(occurrenceCount(html, 'role="img"')).toBe(2);
      expect(occurrenceCount(html, '<svg')).toBe(1);
      expect(html).toContain('aria-label="fasting.sunrise 06:00"');
      expect(html).toContain('aria-label="fasting.sunset 18:00"');
      expect(html).toContain('data-color="#FBBF24"');
      expect(html).toContain('data-color="#FB923C"');
      expect(html).toContain('>06:00<');
      expect(html).toContain('>18:00<');

      const agendaHtml = renderWeekAgenda({
        dayCount,
        startDate: new Date(2026, 10, 18),
        eventsForDate: () => [],
      });
      expect(agendaHtml).toContain(`aria-label="${regionLabel}"`);
    },
  );

  it('reuses persisted sun times by location and downloads only missing days', async () => {
    const storage = createMemoryStorage();
    const requestedDates = [];
    const fetchMock = vi.fn(async (url) => {
      const date = new URL(url).searchParams.get('date');
      requestedDates.push(date);
      return {
        json: async () => ({
          status: 'OK',
          results: {
            sunrise: `${date}T07:12:00Z`,
            sunset: `${date}T17:26:00Z`,
          },
        }),
      };
    });
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('fetch', fetchMock);

    const start = new Date(2026, 10, 18);
    const end = new Date(2026, 10, 19);
    const first = await fetchCachedSunTimes(40.4168, -3.7038, start, end);
    const repeated = await fetchCachedSunTimes(40.4168, -3.7038, start, end);
    const overlap = await fetchCachedSunTimes(
      40.4168,
      -3.7038,
      new Date(2026, 10, 19),
      new Date(2026, 10, 20),
    );

    expect(first).toHaveLength(2);
    expect(repeated).toHaveLength(2);
    expect(overlap).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestedDates).toEqual(['2026-11-18', '2026-11-19', '2026-11-20']);
    await expect(fetchSunsetForDate(40.4168, -3.7038, start)).resolves.toEqual(
      first[0].sunset,
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const persisted = JSON.parse(storage.snapshot('bahai-suntimes-v2'));
    expect(Object.keys(persisted.entries)).toHaveLength(3);

    await fetchCachedSunTimes(
      41.3874,
      2.1686,
      new Date(2026, 10, 18),
      new Date(2026, 10, 19),
    );
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('searches personal events and normalizes their start date', () => {
    const start = new Date(2026, 10, 24, 11, 30);
    const results = searchEvents(
      [
        {
          id: 'personal-visit',
          title: 'Consulta médica',
          start,
          location: 'Centro Salud',
          notes: 'Revisión anual',
        },
      ],
      'consulta',
      new Date(2026, 10, 22),
    );

    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Consulta médica');
    expect(results[0].gregDate).toEqual(start);
  });

  it('keeps per-day solar line validation independent from the axis marker set', () => {
    const days = [18, 19, 20];
    const linesByDay = days
      .map((dayNumber) =>
        renderAgendaSolarMarkers({
          date: new Date(2026, 10, dayNumber, 12, 0),
          sunTimes: {
            sunrise: new Date(2026, 10, dayNumber, 6, 0),
            sunset: new Date(2026, 10, dayNumber, 18, 0),
          },
        }),
      )
      .join('');
    const axisHtml = renderAgendaSolarAxisMarkers({
      dayCount: 3,
      sunTimes: {
        sunrise: new Date(2026, 10, 18, 6, 0),
        sunset: new Date(2026, 10, 18, 18, 0),
      },
    });

    expect(occurrenceCount(linesByDay, '<line')).toBe(6);
    expect(occurrenceCount(linesByDay, 'role="img"')).toBe(0);
    expect(occurrenceCount(axisHtml, 'role="img"')).toBe(2);
  });

  it('keeps native all-day spans continuous and preserves duplicate id/title events from different calendars', () => {
    const nativeSpan = {
      name: 'Retreat',
      color: '#334455',
      _raw: {
        id: 'retreat',
        sourceType: 'device',
        calendarId: 'native-a',
        start: new Date(2026, 10, 17, 0, 0),
        end: new Date(2026, 10, 18, 0, 0),
        allDay: true,
      },
    };

    const duplicateTitleIdOtherCalendar = {
      name: 'Retreat',
      color: '#335577',
      _raw: {
        id: 'retreat',
        sourceType: 'device',
        calendarId: 'native-b',
        start: new Date(2026, 10, 17, 0, 0),
        end: new Date(2026, 10, 17, 0, 0),
        allDay: true,
      },
    };

    const html = renderWeekAgenda({
      dayCount: 3,
      startDate: new Date(2026, 10, 17),
      eventsForDate: (cell) => {
        if (cell.date.getDate() === 17) {
          return [nativeSpan, duplicateTitleIdOtherCalendar];
        }
        if (cell.date.getDate() === 18) {
          return [nativeSpan];
        }
        return [];
      },
    });

    expect(occurrenceCount(html, 'Retreat')).toBe(2);
  });

  it.each([
    {
      name: 'local all-day uses inclusive end day',
      sourceType: 'local',
      endDate: new Date(2026, 10, 22, 0, 0),
    },
    {
      name: 'device all-day uses inclusive end day',
      sourceType: 'device',
      endDate: new Date(2026, 10, 22, 0, 0),
    },
    {
      name: 'ics all-day keeps exclusive DTEND semantics',
      sourceType: 'ics',
      endDate: new Date(2026, 10, 23, 0, 0),
    },
  ])(
    'shows day progress in day agenda mode: $name',
    ({ sourceType, endDate }) => {
      const pilgrimage = {
        name: 'Pilgrimage',
        color: '#885522',
        _raw: {
          id: `pilgrimage-${sourceType}`,
          sourceType,
          start: new Date(2026, 10, 16, 0, 0),
          end: endDate,
          allDay: true,
        },
      };

      const middleDayHtml = renderWeekAgenda({
        dayCount: 1,
        startDate: new Date(2026, 10, 20),
        eventsForDate: () => [pilgrimage],
      });
      const lastDayHtml = renderWeekAgenda({
        dayCount: 1,
        startDate: new Date(2026, 10, 22),
        eventsForDate: () => [pilgrimage],
      });

      expect(middleDayHtml).toContain('Pilgrimage (5/7)');
      expect(lastDayHtml).toContain('Pilgrimage (7/7)');
    },
  );

  it('does not show day progress for a single-day all-day event', () => {
    const holyDay = {
      name: 'Holy Day',
      color: '#885522',
      _raw: {
        id: 'holy-day-single',
        sourceType: 'local',
        start: new Date(2026, 10, 20, 0, 0),
        end: new Date(2026, 10, 20, 0, 0),
        allDay: true,
      },
    };

    const html = renderWeekAgenda({
      dayCount: 1,
      startDate: new Date(2026, 10, 20),
      eventsForDate: () => [holyDay],
    });

    expect(html).toContain('Holy Day');
    expect(html).not.toContain('Holy Day (');
  });

  it('splits overnight timed events across the correct visible days', () => {
    const overnight = {
      name: 'Overnight Ops',
      color: '#2a6fdb',
      _raw: {
        id: 'overnight-ops',
        sourceType: 'local',
        start: new Date(2026, 10, 17, 23, 0),
        end: new Date(2026, 10, 18, 1, 0),
        allDay: false,
      },
    };

    const html = renderWeekAgenda({
      dayCount: 3,
      startDate: new Date(2026, 10, 17),
      eventsForDate: (cell) =>
        cell.date.getDate() === 17 || cell.date.getDate() === 18
          ? [overnight]
          : [],
    });

    expect(html).toContain('Overnight Ops');
    expect(html).toContain('top:1127px');
    expect(html).toContain('top:0px');
  });

  it.each([
    {
      name: 'single-day keeps local midnight and exact date',
      anchorDate: new Date(2026, 10, 18, 13, 45),
      weekStart: 'monday',
      dayCount: 1,
      expectedISODatePrefixes: ['2026-11-18'],
    },
    {
      name: 'three-day crosses month and year boundaries consecutively',
      anchorDate: new Date(2026, 11, 31, 21, 10),
      weekStart: 'monday',
      dayCount: 3,
      expectedISODatePrefixes: ['2026-12-31', '2027-01-01', '2027-01-02'],
    },
    {
      name: 'monday week starts on monday around the anchor week',
      anchorDate: new Date(2026, 10, 18, 9, 0),
      weekStart: 'monday',
      dayCount: 7,
      expectedISODatePrefixes: [
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
        '2026-11-21',
        '2026-11-22',
      ],
    },
    {
      name: 'sunday week starts on sunday',
      anchorDate: new Date(2026, 10, 18, 9, 0),
      weekStart: 'sunday',
      dayCount: 7,
      expectedISODatePrefixes: [
        '2026-11-15',
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
        '2026-11-21',
      ],
    },
    {
      name: 'jalal week starts on saturday',
      anchorDate: new Date(2026, 10, 18, 9, 0),
      weekStart: 'jalal',
      dayCount: 7,
      expectedISODatePrefixes: [
        '2026-11-14',
        '2026-11-15',
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
      ],
    },
    {
      name: 'unsupported day counts fallback to a full week',
      anchorDate: new Date(2026, 10, 18, 9, 0),
      weekStart: 'monday',
      dayCount: 5,
      expectedISODatePrefixes: [
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
        '2026-11-21',
        '2026-11-22',
      ],
    },
  ])(
    'getAgendaDates: $name',
    ({ anchorDate, weekStart, dayCount, expectedISODatePrefixes }) => {
      const dates = getAgendaDates(anchorDate, weekStart, dayCount);
      const actualPrefixes = dates.map((date) => localDateKey(date));

      expect(actualPrefixes).toEqual(expectedISODatePrefixes);
      dates.forEach((date) => {
        expect(date.getHours()).toBe(0);
        expect(date.getMinutes()).toBe(0);
        expect(date.getSeconds()).toBe(0);
        expect(date.getMilliseconds()).toBe(0);
      });
    },
  );

  it.each([
    {
      name: 'defaults to month when no saved settings exist',
      savedSettings: null,
      expectedEffectivePeriod: 'month',
      expectedSavedPeriod: 'month',
      expectedAgendaDayCount: 0,
    },
    {
      name: 'rehydrates saved day period when weekly view is enabled',
      savedSettings: { calendarPeriod: 'day', showWeeklyView: true },
      expectedEffectivePeriod: 'day',
      expectedSavedPeriod: 'day',
      expectedAgendaDayCount: 1,
    },
    {
      name: 'rehydrates saved three-day period when weekly view is enabled',
      savedSettings: { calendarPeriod: 'threeDays', showWeeklyView: true },
      expectedEffectivePeriod: 'threeDays',
      expectedSavedPeriod: 'threeDays',
      expectedAgendaDayCount: 3,
    },
    {
      name: 'rehydrates saved week period when weekly view is enabled',
      savedSettings: { calendarPeriod: 'week', showWeeklyView: true },
      expectedEffectivePeriod: 'week',
      expectedSavedPeriod: 'week',
      expectedAgendaDayCount: 7,
    },
    {
      name: 'rehydrates saved month period',
      savedSettings: { calendarPeriod: 'month', showWeeklyView: true },
      expectedEffectivePeriod: 'month',
      expectedSavedPeriod: 'month',
      expectedAgendaDayCount: 0,
    },
    {
      name: 'forces month effective period when weekly view is disabled but preserves saved day preference',
      savedSettings: { calendarPeriod: 'day', showWeeklyView: false },
      expectedEffectivePeriod: 'month',
      expectedSavedPeriod: 'day',
      expectedAgendaDayCount: 0,
    },
    {
      name: 'forces month effective period when weekly view is disabled but preserves saved week preference',
      savedSettings: { calendarPeriod: 'week', showWeeklyView: false },
      expectedEffectivePeriod: 'month',
      expectedSavedPeriod: 'week',
      expectedAgendaDayCount: 0,
    },
    {
      name: 'falls back to month effective period for legacy weekly period value without rewriting stored value',
      savedSettings: { calendarPeriod: 'legacyWeek', showWeeklyView: true },
      expectedEffectivePeriod: 'month',
      expectedSavedPeriod: 'legacyWeek',
      expectedAgendaDayCount: 0,
    },
    {
      name: 'falls back to month effective period for malformed saved period without rewriting stored value',
      savedSettings: { calendarPeriod: 'year', showWeeklyView: true },
      expectedEffectivePeriod: 'month',
      expectedSavedPeriod: 'year',
      expectedAgendaDayCount: 0,
    },
  ])(
    '$name',
    async ({
      savedSettings,
      expectedEffectivePeriod,
      expectedSavedPeriod,
      expectedAgendaDayCount,
    }) => {
      const { html, storage, initialSettingsJson } =
        await renderSettingsProviderProbe(savedSettings);

      expect(html).toContain(
        `data-calendar-period="${expectedEffectivePeriod}"`,
      );
      expect(html).toContain(`data-saved-period="${expectedSavedPeriod}"`);
      expect(html).toContain(
        `data-agenda-day-count="${expectedAgendaDayCount}"`,
      );
      expect(storage.getSetCalls()).toHaveLength(0);
      expect(storage.snapshot('bahai-cal-settings')).toBe(initialSettingsJson);
    },
  );
});
