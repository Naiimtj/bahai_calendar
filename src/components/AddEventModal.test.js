import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const contextMocks = vi.hoisted(() => ({
  useSettings: vi.fn(),
  usePersonalEvents: vi.fn(),
}));

function makeBaseStubs() {
  function BaseModal({ visible = true, children }) {
    if (!visible) return null;
    return createElement('div', null, children);
  }

  function BaseIcon(props) {
    return createElement('span', {
      'data-icon': props.icon,
      'aria-label': props['aria-label'],
    });
  }

  function BaseCalendarPicker() {
    return createElement('div', null, 'calendarPicker');
  }

  function BaseAnchor({ href, label, children, ...props }) {
    return createElement(
      'a',
      { href, 'aria-label': props['aria-label'] },
      label || children,
    );
  }

  function BaseMenu() {
    return createElement('div', null, 'menu');
  }

  function BaseSegmentedControl() {
    return createElement('div', null, 'segmented');
  }

  function BaseToggleSwitch() {
    return createElement('div', null, 'toggle');
  }

  function BaseWheelPicker() {
    return createElement('div', null, 'wheel');
  }

  return {
    BaseCalendarPicker,
    BaseAnchor,
    BaseIcon,
    BaseMenu,
    BaseModal,
    BaseSegmentedControl,
    BaseToggleSwitch,
    BaseWheelPicker,
  };
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key) => key,
    i18n: { language: 'es', resolvedLanguage: 'es' },
  }),
}));

vi.mock('@capacitor/core', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    Capacitor: {
      ...actual.Capacitor,
      getPlatform: () => 'ios',
    },
  };
});

vi.mock('../context/SettingsContext', () => ({
  useSettings: contextMocks.useSettings,
}));

vi.mock('../context/PersonalEventsContext', () => ({
  usePersonalEvents: contextMocks.usePersonalEvents,
}));

vi.mock('../services/calendarSync', () => ({
  getAvailableCalendars: vi.fn(async () => []),
  createEvent: vi.fn(async () => ({})),
  createNativeReminder: vi.fn(async () => ({})),
  requestRemindersAccess: vi.fn(async () => true),
  isNativePlatform: vi.fn(() => false),
  supportsNativeReminders: vi.fn(() => false),
}));

vi.mock('../services/personalCalendar', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    colorForIndex: () => '#3b82f6',
    getEventVideoCall: () => null,
    getReminderLists: vi.fn(async () => []),
  };
});

vi.mock('../lib/eventCalendars', () => ({
  buildEventCalendars: vi.fn(() => []),
  resolveDefaultCalendarId: vi.fn(() => ''),
  toCalendarMenuOptions: vi.fn(() => []),
}));

vi.mock('../services/geocodingApi', () => ({
  searchEventLocations: vi.fn(async () => []),
}));

vi.mock('./base', () => makeBaseStubs());

import AddEventModal from './AddEventModal';
import { readLatestFieldValue } from './addEventModalUtils';

function renderModal() {
  return renderToStaticMarkup(
    createElement(AddEventModal, {
      visible: true,
      onClose: vi.fn(),
      editEvent: null,
    }),
  );
}

describe('AddEventModal', () => {
  beforeEach(() => {
    vi.stubGlobal('React', React);

    contextMocks.useSettings.mockReturnValue({
      settings: { timeFormat: '24' },
    });

    contextMocks.usePersonalEvents.mockReturnValue({
      config: {
        localCalendarColor: '#3b82f6',
      },
      addLocalEventAndRefresh: vi.fn(),
      updateLocalEventAndRefresh: vi.fn(),
      addOptimisticEvent: vi.fn(),
      updateDeviceEventAndRefresh: vi.fn(async () => {}),
      updateDeviceReminderAndRefresh: vi.fn(async () => {}),
      refresh: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('renders notes editor without the old four-line clamp classes', () => {
    const html = renderModal();

    expect(html).toContain('aria-label="addEvent.notes"');
    expect(html).not.toContain('max-h-[4.5rem]');
    expect(html).not.toContain('overflow-hidden whitespace-pre-wrap');
  });

  it('reads the latest textarea value instead of stale React state', () => {
    const field = { value: 'Texto recién escrito en la nota' };

    expect(readLatestFieldValue(field, 'Texto anterior')).toBe(
      'Texto recién escrito en la nota',
    );
  });

  it('falls back to React state when the field is unavailable', () => {
    expect(readLatestFieldValue(null, 'Texto anterior')).toBe('Texto anterior');
  });
});
