import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DeviceSyncPrompt from './DeviceSyncPrompt';

const state = vi.hoisted(() => ({
  ios: true,
  seen: false,
  deviceEnabled: false,
}));

const contextMocks = vi.hoisted(() => ({
  useSettings: vi.fn(),
  usePersonalEvents: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key) => key,
  }),
}));

vi.mock('../context/SettingsContext', () => ({
  useSettings: contextMocks.useSettings,
}));

vi.mock('../context/PersonalEventsContext', () => ({
  usePersonalEvents: contextMocks.usePersonalEvents,
}));

vi.mock('../services/calendarSync', () => ({
  supportsNativeReminders: () => state.ios,
  requestRemindersAccess: vi.fn(async () => true),
}));

vi.mock('../services/personalCalendar', () => ({
  requestDeviceCalendarAccess: vi.fn(async () => true),
}));

vi.mock('./DeviceCalendarSettings', () => ({
  DefaultCalendarSelect: () => null,
  DeviceCalendarList: () => null,
  RemindersListSection: () => null,
}));

vi.mock('./base', () => ({
  BaseModal: ({ visible, title, onClose, children }) =>
    visible
      ? createElement(
          'div',
          { 'data-dismissible': String(Boolean(onClose)) },
          title,
          children,
        )
      : null,
  BaseButton: ({ children }) => createElement('button', null, children),
}));

function renderPrompt() {
  return renderToStaticMarkup(createElement(DeviceSyncPrompt));
}

describe('DeviceSyncPrompt', () => {
  beforeEach(() => {
    vi.stubGlobal('React', React);

    state.ios = true;
    state.seen = false;
    state.deviceEnabled = false;

    contextMocks.useSettings.mockReturnValue({
      settings: { syncPromptSeen: state.seen },
      updateSetting: vi.fn(),
    });

    contextMocks.usePersonalEvents.mockReturnValue({
      config: { deviceCalendarEnabled: state.deviceEnabled },
      setDeviceCalendarEnabled: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the intro with a single Continue button and no way to dismiss it', () => {
    const html = renderPrompt();

    expect(html).toContain('syncPrompt.title');
    expect(html).toContain('syncPrompt.message');
    expect(html).toContain('syncPrompt.continue');
    expect(html).toContain('syncPrompt.hint');
    expect(html).toContain('data-dismissible="false"');
    expect((html.match(/<button/g) || []).length).toBe(1);
    expect(html).not.toContain('notNow');
  });

  it('is hidden outside native iOS', () => {
    state.ios = false;
    contextMocks.useSettings.mockReturnValue({
      settings: { syncPromptSeen: state.seen },
      updateSetting: vi.fn(),
    });
    contextMocks.usePersonalEvents.mockReturnValue({
      config: { deviceCalendarEnabled: state.deviceEnabled },
      setDeviceCalendarEnabled: vi.fn(),
    });

    const html = renderPrompt();

    expect(html).toBe('');
  });

  it('is hidden once the prompt was answered', () => {
    state.seen = true;
    contextMocks.useSettings.mockReturnValue({
      settings: { syncPromptSeen: state.seen },
      updateSetting: vi.fn(),
    });
    contextMocks.usePersonalEvents.mockReturnValue({
      config: { deviceCalendarEnabled: state.deviceEnabled },
      setDeviceCalendarEnabled: vi.fn(),
    });

    const html = renderPrompt();

    expect(html).toBe('');
  });

  it('is hidden when device calendars are already enabled', () => {
    state.deviceEnabled = true;
    contextMocks.useSettings.mockReturnValue({
      settings: { syncPromptSeen: state.seen },
      updateSetting: vi.fn(),
    });
    contextMocks.usePersonalEvents.mockReturnValue({
      config: { deviceCalendarEnabled: state.deviceEnabled },
      setDeviceCalendarEnabled: vi.fn(),
    });

    const html = renderPrompt();

    expect(html).toBe('');
  });
});
