import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from 'react';
import { useTranslation } from 'react-i18next';
import { fetchSunsetForDate } from '../services/sunTimesApi';

const SettingsContext = createContext();

const SUPPORTED_LANGS = ['ar', 'fa', 'en', 'es', 'fr', 'de'];
const VALID_MONTH_DENSITIES = ['compacta', 'detalles', 'lista'];
const AGENDA_DAY_COUNTS = {
  day: 1,
  threeDays: 3,
  week: 7,
  month: 0,
};
const DEFAULT_CALENDAR_PERIOD = 'month';
const isCalendarPeriod = (period) =>
  Object.prototype.hasOwnProperty.call(AGENDA_DAY_COUNTS, period);

function normalizedLocation(value) {
  const lat = Number(value?.lat);
  const lon = Number(value?.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
  return { ...value, lat, lon };
}

function readStoredLocation() {
  try {
    const serialized = localStorage.getItem('bahai-location');
    return serialized ? normalizedLocation(JSON.parse(serialized)) : null;
  } catch {
    return null;
  }
}

const DEFAULTS = {
  language: 'system', // 'ar' | 'fa' | 'en' | 'es' | 'fr' | 'de' | 'system'
  dateShift: 'clock', // 'sunset' | 'clock'
  secondaryFormat: 'name', // 'numbers' | 'name' — Format for secondary dates in calendar views
  weekStart: 'monday', // 'jalal' | 'sunday' | 'monday' — First day of the week
  calendarView: 'gregorian', // 'gregorian' | 'badi' | 'mixed' — Selected calendar view
  calendarPeriod: 'month', // 'day' | 'threeDays' | 'week' | 'month' — Preferred calendar period when agenda view is enabled
  calendarDensity: 'compacta', // 'compacta' | 'detalles' | 'lista' — Calendar cell density
  showWeekNumbers: true,
  showWeeklyView: true,
  showSunTimes: true,
  darkMode: 'system', // 'dark' | 'light' | 'system'
  timeFormat: 'system', // 'system' | '24' | '12' — Clock format for event times
  hapticFeedback: true, // Vibrate when scrolling through wheel pickers (native only)
  defaultCalendarId: 'local', // Calendar preselected for new events ('local' or a device calendar id)
  defaultReminderListId: null, // Reminders list preselected for new reminders (null = first visible list)
  syncPromptSeen: false, // First-run Apple Calendar/Reminders sync prompt already answered
  // Notification preferences
  notificationsEvents: true,
  notificationsBahaiEvents: true,
};

export function SettingsProvider({ children }) {
  const { i18n } = useTranslation();
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('bahai-cal-settings');
      return saved ? { ...DEFAULTS, ...JSON.parse(saved) } : DEFAULTS;
    } catch {
      return DEFAULTS;
    }
  });
  const [location, setLocationState] = useState(readStoredLocation);

  const patchSettings = useCallback((patch) => {
    setSettings((prev) => {
      if (!patch || typeof patch !== 'object') {
        return prev;
      }
      const next = { ...prev, ...patch };
      localStorage.setItem('bahai-cal-settings', JSON.stringify(next));
      return next;
    });
  }, []);

  const updateSetting = (key, value) => {
    patchSettings({ [key]: value });
  };

  const saveLocation = useCallback((nextLocation) => {
    const locationToSave = normalizedLocation(nextLocation);
    if (!locationToSave) return;
    setLocationState(locationToSave);
    try {
      localStorage.setItem('bahai-location', JSON.stringify(locationToSave));
    } catch {
      setLocationState(locationToSave);
    }
  }, []);

  const clearLocation = useCallback(() => {
    setLocationState(null);
    try {
      localStorage.removeItem('bahai-location');
    } catch {
      setLocationState(null);
    }
  }, []);

  const setCalendarPresentation = useCallback(
    (period, density) => {
      if (!isCalendarPeriod(period)) {
        return;
      }

      const hasDensity = density !== undefined;
      const isValidMonthDensity =
        period === 'month' && hasDensity
          ? VALID_MONTH_DENSITIES.includes(density)
          : false;
      if (period === 'month' && hasDensity && !isValidMonthDensity) {
        return;
      }

      const next = { calendarPeriod: period };
      if (isValidMonthDensity) {
        next.calendarDensity = density;
      }

      patchSettings(next);
    },
    [patchSettings],
  );

  // Effective "today" — may be tomorrow when dateShift=sunset and past sunset
  const [effectiveToday, setEffectiveToday] = useState(new Date());

  const refreshEffectiveToday = useCallback(async () => {
    const now = new Date();
    if (settings.dateShift !== 'sunset') {
      setEffectiveToday(now);
      return;
    }
    try {
      if (!location) {
        setEffectiveToday(now);
        return;
      }
      const sunset = await fetchSunsetForDate(location.lat, location.lon, now);
      if (sunset && now > sunset) {
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        setEffectiveToday(tomorrow);
      } else {
        setEffectiveToday(now);
      }
    } catch {
      setEffectiveToday(new Date());
    }
  }, [location, settings.dateShift]);

  useEffect(() => {
    refreshEffectiveToday();
  }, [refreshEffectiveToday]);

  // Resolve effective language
  const resolveSystemLang = () => {
    const navLang = navigator.language?.split('-')[0];
    return SUPPORTED_LANGS.includes(navLang) ? navLang : 'en';
  };

  const lang =
    settings.language === 'system' ? resolveSystemLang() : settings.language;

  // Sync i18next language
  useEffect(() => {
    if (i18n.language !== lang) {
      i18n.changeLanguage(lang);
    }
    localStorage.setItem('bahai-cal-lang', lang);
  }, [lang, i18n]);

  // Resolve dark mode
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark =
    settings.darkMode === 'system' ? prefersDark : settings.darkMode === 'dark';

  const selectedCalendarPeriod = isCalendarPeriod(settings.calendarPeriod)
    ? settings.calendarPeriod
    : DEFAULT_CALENDAR_PERIOD;

  const calendarPeriod =
    settings.showWeeklyView === false
      ? DEFAULT_CALENDAR_PERIOD
      : selectedCalendarPeriod;

  const agendaDayCount = AGENDA_DAY_COUNTS[calendarPeriod];

  // Sync class on <html> for Tailwind dark mode
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        updateSetting,
        setCalendarPresentation,
        location,
        saveLocation,
        clearLocation,
        lang,
        dark,
        calendarPeriod,
        agendaDayCount,
        effectiveToday,
        refreshEffectiveToday,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
