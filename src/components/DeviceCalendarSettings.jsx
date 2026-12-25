import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { usePersonalEvents } from '../context/PersonalEventsContext';
import {
  getDeviceCalendars,
  getReminderLists,
} from '../services/personalCalendar';
import {
  getAvailableCalendars,
  supportsNativeReminders,
} from '../services/calendarSync';
import { BaseMenu } from './base';
import BaseSpinner from './base/BaseSpinner';
import BaseTextInput from './base/BaseTextInput';
import BaseToggleSwitch from './base/BaseToggleSwitch';
import ColorPicker from './ColorPicker';
import {
  buildEventCalendars,
  resolveDefaultCalendarId,
  toCalendarMenuOptions,
} from '../lib/eventCalendars';

export function DeviceCalendarList() {
  const { t } = useTranslation();
  const { config, setDeviceCalendarPref } = usePersonalEvents();
  const [calendars, setCalendars] = useState([]);
  const [loading, setLoading] = useState(true);
  const prefs = config.deviceCalendars || {};

  useEffect(() => {
    let active = true;
    getDeviceCalendars().then((list) => {
      if (active) {
        setCalendars(list);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-3">
        <BaseSpinner />
      </div>
    );
  }

  if (calendars.length === 0) {
    return (
      <p className="text-xs px-1 py-2 text-gray-400 dark:text-gray-500">
        {t('settings.noDeviceCalendars')}
      </p>
    );
  }

  return (
    <div className="space-y-2 mb-3">
      {calendars.map((cal) => (
        <div
          key={cal.id}
          className="rounded-lg px-3 py-2 bg-gray-200 dark:bg-gray-800"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <BaseTextInput
                value={prefs[cal.id]?.customName ?? ''}
                placeholder={cal.title}
                variant="plain"
                hideDetails
                updateOnBlur
                onChange={(v) =>
                  setDeviceCalendarPref(cal.id, {
                    customName: v.trim() || undefined,
                  })
                }
                className="!px-0 !py-0 !text-sm"
              />
              {cal.sourceName && (
                <p className="truncate text-xs text-gray-400 dark:text-gray-500">
                  {cal.sourceName}
                </p>
              )}
            </div>
            <BaseToggleSwitch
              value={prefs[cal.id]?.enabled !== false}
              onChange={(enabled) => setDeviceCalendarPref(cal.id, { enabled })}
            />
          </div>
          {prefs[cal.id]?.enabled !== false && (
            <div className="mt-2">
              <ColorPicker
                value={prefs[cal.id]?.color ?? cal.color ?? null}
                onChange={(color) => setDeviceCalendarPref(cal.id, { color })}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function DefaultCalendarSelect() {
  const { t } = useTranslation();
  const { settings, updateSetting } = useSettings();
  const { config } = usePersonalEvents();
  const [deviceCalendars, setDeviceCalendars] = useState([]);

  useEffect(() => {
    let active = true;
    getAvailableCalendars().then((list) => {
      if (active) setDeviceCalendars(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const calendars = buildEventCalendars(
    deviceCalendars.filter(
      (calendar) => config.deviceCalendars?.[calendar.id]?.enabled !== false,
    ),
    config,
    t('addEvent.localCalendar'),
  );

  if (calendars.length < 2) return null;

  return (
    <div className="rounded-lg px-3 py-3 mb-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-gray-900 dark:text-gray-100">
          {t('settings.defaultCalendar')}
        </span>
        <BaseMenu
          label={t('settings.defaultCalendar')}
          value={resolveDefaultCalendarId(
            calendars,
            settings.defaultCalendarId,
            config,
          )}
          options={toCalendarMenuOptions(calendars)}
          onChange={(id) => updateSetting('defaultCalendarId', id)}
          className="!text-sm"
        />
      </div>
      <p className="text-xs mt-1 text-gray-400 dark:text-gray-500">
        {t('settings.defaultCalendarHint')}
      </p>
    </div>
  );
}

function RemindersListItems({ lists, loading }) {
  const { t } = useTranslation();
  const { config, setDeviceCalendarPref } = usePersonalEvents();
  const prefs = config.deviceCalendars || {};

  if (loading) {
    return (
      <div className="flex justify-center py-3">
        <BaseSpinner />
      </div>
    );
  }

  if (lists.length === 0) {
    return (
      <p className="text-xs px-1 py-2 text-gray-400 dark:text-gray-500">
        {t('settings.noReminderLists')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {lists.map((list) => (
        <div
          key={list.id}
          className="rounded-lg px-3 py-2 bg-gray-200 dark:bg-gray-800"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 flex-1 truncate text-sm text-gray-900 dark:text-gray-100">
              {list.title}
            </span>
            <BaseToggleSwitch
              value={prefs[list.id]?.enabled !== false}
              onChange={(listEnabled) =>
                setDeviceCalendarPref(list.id, { enabled: listEnabled })
              }
            />
          </div>
          {prefs[list.id]?.enabled !== false && (
            <div className="mt-2">
              <ColorPicker
                value={prefs[list.id]?.color ?? list.color ?? null}
                onChange={(color) => setDeviceCalendarPref(list.id, { color })}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function DefaultReminderListSelect({ lists }) {
  const { t } = useTranslation();
  const { settings, updateSetting } = useSettings();
  const { config } = usePersonalEvents();
  const prefs = config.deviceCalendars || {};
  const shownLists = lists.filter((list) => prefs[list.id]?.enabled !== false);

  if (shownLists.length < 2) return null;

  return (
    <div className="mt-3 rounded-lg px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-gray-900 dark:text-gray-100">
          {t('settings.defaultReminderList')}
        </span>
        <BaseMenu
          label={t('settings.defaultReminderList')}
          value={resolveDefaultCalendarId(
            lists,
            settings.defaultReminderListId,
            config,
          )}
          options={shownLists.map((list) => ({
            value: list.id,
            label: list.title,
            color: prefs[list.id]?.color ?? list.color,
          }))}
          onChange={(id) => updateSetting('defaultReminderListId', id)}
          className="!text-sm"
        />
      </div>
      <p className="text-xs mt-1 text-gray-400 dark:text-gray-500">
        {t('settings.defaultReminderListHint')}
      </p>
    </div>
  );
}

export function RemindersListSection() {
  const { t } = useTranslation();
  const { config } = usePersonalEvents();
  const [lists, setLists] = useState([]);
  const [loading, setLoading] = useState(true);
  const enabled = supportsNativeReminders() && config.deviceCalendarEnabled;

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    setLoading(true);
    getReminderLists().then((result) => {
      if (active) {
        setLists(result);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="px-4 pt-6 pb-3">
      <label className="text-xs font-semibold tracking-wider block mb-2 text-gray-400 dark:text-gray-500 uppercase">
        {t('settings.reminders')}
      </label>
      {!loading && <DefaultReminderListSelect lists={lists} />}

      <RemindersListItems lists={lists} loading={loading} />
      <p className="text-xs mt-2 text-gray-400 dark:text-gray-500">
        {t('settings.remindersHint')}
      </p>
    </div>
  );
}
