import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BaseButton, BaseCheckbox, BaseIcon } from './base';
import { useSettings } from '../context/SettingsContext';
import { usePersonalEvents } from '../context/PersonalEventsContext';
import { getGregorianMonthName, getMonthName } from '../lib/badiDate';
import { formatClockTime } from '../utils/timeFormat';
import EventDetailModal from './EventDetailModal';
import BadiEventDetailModal from './BadiEventDetailModal';

const COLOR_CLASS_EVENT_STYLES = {
  'bg-primary': {
    background: 'bg-primary/20',
    text: 'text-primary-dark dark:text-primary',
  },
  'bg-gold-500': {
    background: 'bg-gold-500/20',
    text: 'text-gold-600 dark:text-gold-400',
  },
  'bg-blue-400': {
    background: 'bg-blue-400/20',
    text: 'text-blue-600 dark:text-blue-400',
  },
};

function hexWithAlpha(hex, alpha) {
  const raw = hex.replace('#', '');
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((character) => character + character)
          .join('')
      : raw;
  const alphaHex = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${full}${alphaHex}`;
}

function eventPresentation(event) {
  const color = event?.color;
  const filled = !event?._raw || event._raw.allDay === true;
  if (color?.startsWith('#')) {
    return {
      accentClassName: '',
      accentStyle: { backgroundColor: color },
      backgroundClassName: '',
      backgroundStyle: filled
        ? { backgroundColor: hexWithAlpha(color, 0.2) }
        : undefined,
      textClassName: '',
      textStyle: { color },
    };
  }

  const palette = COLOR_CLASS_EVENT_STYLES[color];
  return {
    accentClassName: color || '',
    accentStyle: undefined,
    backgroundClassName: filled ? palette?.background || '' : '',
    backgroundStyle: undefined,
    textClassName: palette?.text || '',
    textStyle: undefined,
  };
}

/**
 * Shared monthly selected-day details and events list.
 *
 * Props:
 *   events       – array of { color, name, suspend?, desc?, _raw? }
 *   className    – extra classes applied to the outer wrapper
 *   selectedDate – Gregorian Date represented by the selected cell
 *   badiDate     – matching Badíʿ date, when displayed by the calendar mode
 *   calendarMode – gregorian, badi, or mixed
 *   sunTimes     – optional { sunrise, sunset } for the selected date
 */
export default function SelectedDayEvents({
  events,
  className = '',
  selectedDate = null,
  badiDate = null,
  calendarMode = 'gregorian',
  sunTimes = null,
}) {
  const { t } = useTranslation();
  const { settings, lang } = useSettings();
  const { toggleReminderCompleted } = usePersonalEvents();
  const [detailEvent, setDetailEvent] = useState(null);
  const [badiDetailEvent, setBadiDetailEvent] = useState(null);
  const [completionOverrides, setCompletionOverrides] = useState({});

  const reminders = events.filter((ev) => ev._raw?.isReminder);
  const normalEvents = events.filter((ev) => !ev._raw?.isReminder);

  const handleReminderToggle = (raw, next) => {
    if (raw?.id) {
      setCompletionOverrides((prev) => ({ ...prev, [raw.id]: next }));
    }
    toggleReminderCompleted(raw, next);
  };

  const handleEventTap = (ev) => {
    if (ev._raw) setDetailEvent(ev);
    else if (ev.desc || ev.time_note || ev.url) setBadiDetailEvent(ev);
  };

  const formatTime = (d) => formatClockTime(d, settings.timeFormat);
  const numberFormatter = new Intl.NumberFormat(lang);
  const validSelectedDate =
    selectedDate instanceof Date && !Number.isNaN(selectedDate.getTime());
  const gregorianDateDetails = validSelectedDate
    ? {
        day: numberFormatter.format(selectedDate.getDate()),
        month: getGregorianMonthName(selectedDate.getMonth(), lang),
        year: numberFormatter.format(selectedDate.getFullYear()),
      }
    : null;
  const badiDateDetails =
    Number.isFinite(badiDate?.day) &&
    Number.isFinite(badiDate?.month) &&
    Number.isFinite(badiDate?.year)
      ? {
          day: numberFormatter.format(badiDate.day),
          month: getMonthName(badiDate.month, lang, true),
          year: `${numberFormatter.format(badiDate.year)} B.E.`,
        }
      : null;
  const primaryDateDetails =
    calendarMode === 'badi' ? badiDateDetails : gregorianDateDetails;
  const showMixedBadiDate =
    calendarMode === 'mixed' && Boolean(badiDateDetails);
  const showDateSidebar = Boolean(primaryDateDetails);
  const solarRows = [
    {
      key: 'sunrise',
      icon: 'sunrise',
      labelKey: 'fasting.sunrise',
      color: '#FBBF24',
      time: sunTimes?.sunrise,
    },
    {
      key: 'sunset',
      icon: 'sunset',
      labelKey: 'fasting.sunset',
      color: '#FB923C',
      time: sunTimes?.sunset,
    },
  ].filter(({ time }) => time instanceof Date && !Number.isNaN(time.getTime()));

  const eventTimes = (ev) => {
    const raw = ev._raw;
    if (!raw || raw.allDay || !raw.start) return null;
    const start = formatTime(raw.start);
    const end = raw.end ? formatTime(raw.end) : null;
    return { start, end };
  };

  return (
    <div
      className={`border-t mb-20 md:mb-0 border-gray-200 dark:border-gray-800 ${className}`}
    >
      <div dir="ltr" className="flow-root min-w-0">
        {showDateSidebar && (
          <aside dir="auto" className="float-left w-[7rem] min-w-0 pl-3 pb-1 pt-2">
            <time
              dateTime={selectedDate.toISOString()}
              className="block min-w-0"
            >
              <span className="block text-xl font-semibold leading-none tabular-nums text-gray-950 dark:text-gray-50">
                {primaryDateDetails.day}
              </span>
              <span className="mt-1.5 block break-words text-sm font-medium leading-tight text-gray-700 dark:text-gray-200">
                {primaryDateDetails.month}
              </span>
            </time>

            {showMixedBadiDate && (
              <time
                dateTime={selectedDate.toISOString()}
                className="block min-w-0 pt-1"
              >
                <span className="mt-0.5 block text-xs tabular-nums text-gray-400 dark:text-gray-500">
                  {badiDateDetails.day} {badiDateDetails.month}
                </span>
              </time>
            )}

            {solarRows.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {solarRows.map(({ key, icon, labelKey, color, time }) => {
                  const formattedTime = formatTime(time);
                  return (
                    <div
                      key={key}
                      className="flex min-w-0 items-center gap-1.5 text-xs tabular-nums text-gray-500 dark:text-gray-400"
                    >
                      <BaseIcon
                        icon={icon}
                        size="x-small"
                        color={color}
                        className="size-4 shrink-0"
                      />
                      <time
                        className="min-w-0 truncate"
                        dateTime={time.toISOString()}
                        aria-label={`${t(labelKey)} ${formattedTime}`}
                      >
                        {formattedTime}
                      </time>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        <div className="min-w-0 overflow-hidden" dir="auto">
          {normalEvents.length > 0
            ? normalEvents.map((ev, i) => {
                const presentation = eventPresentation(ev);
                const colorTextTimeNote =
                  ev.time_note && !ev.sourceType
                    ? presentation.textClassName
                    : null;
                return (
                  <div
                    key={ev._raw?.id || i}
                    className="overflow-hidden border-t border-gray-100 dark:border-gray-800/50"
                  >
                    <BaseButton
                      outlined
                      onClick={() => handleEventTap(ev)}
                      className={`!border-none !bg-transparent !shadow-none !backdrop-blur-none md:hover:!bg-primary-light/30 !flex !items-start !justify-start !gap-3 !rounded-none pl-0 px-4 py-2.5 w-full text-left ${ev._raw || ev.desc ? 'cursor-pointer' : ''}`}
                    >
                      <span
                        className={`w-1 self-stretch rounded-full mt-0.5 ${presentation.accentClassName}`}
                        style={presentation.accentStyle}
                      />
                      <div
                        className={`flex-1 min-w-0 rounded-sm px-2 py-1 ${presentation.backgroundClassName}`}
                        style={presentation.backgroundStyle}
                      >
                        <div
                          className={`font-medium text-base ${presentation.textClassName || 'text-gray-900 dark:text-gray-100'}`}
                          style={presentation.textStyle}
                        >
                          {ev.name}
                        </div>
                        {colorTextTimeNote && (
                          <div
                            className={`text-xs mt-0.5 italic ${colorTextTimeNote}`}
                          >
                            {ev.time_note}
                          </div>
                        )}
                        {ev.suspend && (
                          <div className="text-xs mt-0.5 text-gray-400 dark:text-gray-500">
                            {t('calendar.workSuspended')}
                          </div>
                        )}
                      </div>
                      {(() => {
                        const times = eventTimes(ev);
                        if (!times) return null;
                        return (
                          <div className="shrink-0 flex flex-col items-end text-sm text-gray-500 dark:text-gray-400 tabular-nums">
                            <span>{times.start}</span>
                            {times.end && <span>{times.end}</span>}
                          </div>
                        );
                      })()}
                    </BaseButton>
                  </div>
                );
              })
            : null}
          {events.length === 0 && (
            <div className="overflow-hidden px-4 py-3 text-lg text-gray-400 dark:text-gray-600">
              {t('calendar.noEvents')}
            </div>
          )}
        </div>

        {reminders.length > 0 && (
          <div className="clear-both">
            <div className="border-t border-gray-100 px-4 pt-2.5 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:border-gray-800/50 dark:text-gray-500">
              {t('calendar.reminders')}
            </div>
            {reminders.map((ev, i) => {
              const raw = ev._raw;
              const id = raw?.id || `reminder-${i}`;
              const completed =
                completionOverrides[id] ?? raw?.isCompleted ?? false;
              const presentation = eventPresentation(ev);
              return (
                <div
                  key={id}
                  className="flex items-center gap-3 px-4 border-t border-gray-100 dark:border-gray-800/50"
                >
                  <BaseCheckbox
                    checked={completed}
                    onChange={(next) => handleReminderToggle(raw, next)}
                    size="small"
                    aria-label={t('calendar.markComplete')}
                  />
                  <BaseButton
                    outlined
                    onClick={() => handleEventTap(ev)}
                    className={`!border-none !bg-transparent !shadow-none !backdrop-blur-none md:hover:!bg-primary-light/30 !flex !items-center !justify-start !gap-3 !rounded-none px-4 py-2.5 w-full text-left ${ev._raw || ev.desc ? 'cursor-pointer' : ''}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${presentation.accentClassName}`}
                      style={presentation.accentStyle}
                    />
                    <div
                      className={`flex-1 min-w-0 rounded-sm px-2 py-1 ${presentation.backgroundClassName}`}
                      style={presentation.backgroundStyle}
                    >
                      <div
                        className={`font-medium text-base ${completed ? 'line-through text-gray-400 dark:text-gray-600' : presentation.textClassName || 'text-gray-900 dark:text-gray-100'}`}
                        style={completed ? undefined : presentation.textStyle}
                      >
                        {ev.name}
                      </div>
                      {ev.time_note && (
                        <div className="text-sm mt-0.5 text-gray-500 dark:text-gray-400">
                          {ev.time_note}
                        </div>
                      )}
                    </div>
                  </BaseButton>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <EventDetailModal
        visible={!!detailEvent}
        event={detailEvent}
        onClose={() => setDetailEvent(null)}
      />
      <BadiEventDetailModal
        visible={!!badiDetailEvent}
        event={badiDetailEvent}
        onClose={() => setBadiDetailEvent(null)}
      />
    </div>
  );
}
