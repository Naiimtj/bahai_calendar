import { useMemo, useState, useEffect } from 'react';
import { useBadiYear } from '../context/BadiYearContext';
import { useSettings } from '../context/SettingsContext';
import {
  fetchCachedSunTimes,
  getCachedSunTimesForDate,
} from '../services/sunTimesApi';

function localDateKey(date) {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
}

function expandedMonthRange(startValue, endValue) {
  const dates = [startValue, endValue]
    .map((value) => (value instanceof Date ? value : new Date(value)))
    .filter((date) => !Number.isNaN(date.getTime()));
  if (!dates.length) return null;

  const earliest = new Date(Math.min(...dates.map((date) => date.getTime())));
  const latest = new Date(Math.max(...dates.map((date) => date.getTime())));
  return {
    start: new Date(earliest.getFullYear(), earliest.getMonth(), 1),
    end: new Date(latest.getFullYear(), latest.getMonth() + 1, 0),
  };
}

function calendarSunTimeRanges(startDate, endDate, selectedDate) {
  const visibleRange = expandedMonthRange(startDate, endDate);
  const selectedRange = expandedMonthRange(selectedDate, selectedDate);
  const ranges = visibleRange ? [visibleRange] : [];

  if (
    selectedRange &&
    (!visibleRange ||
      selectedRange.end < visibleRange.start ||
      selectedRange.start > visibleRange.end)
  ) {
    ranges.push(selectedRange);
  }

  return ranges.sort((first, second) => first.start - second.start);
}

export function useCalendarSunTimes({
  startDate,
  endDate,
  selectedDate,
  enabled = true,
}) {
  const { location } = useSettings();
  const ranges = calendarSunTimeRanges(startDate, endDate, selectedDate);
  const primaryStartMs = ranges[0]?.start.getTime() ?? null;
  const primaryEndMs = ranges[0]?.end.getTime() ?? null;
  const secondaryStartMs = ranges[1]?.start.getTime() ?? null;
  const secondaryEndMs = ranges[1]?.end.getTime() ?? null;
  const selectedKey = localDateKey(selectedDate);
  const locationKey = location
    ? `${Number(location.lat).toFixed(6)}|${Number(location.lon).toFixed(6)}`
    : '';
  const rangeKey = [
    primaryStartMs,
    primaryEndMs,
    secondaryStartMs,
    secondaryEndMs,
  ]
    .filter((value) => value !== null)
    .join('|');
  const requestKey =
    enabled && locationKey && rangeKey ? `${locationKey}|${rangeKey}` : '';
  const [snapshot, setSnapshot] = useState({
    key: '',
    loading: false,
    values: [],
  });

  useEffect(() => {
    if (!requestKey || !location) {
      setSnapshot({ key: requestKey, loading: false, values: [] });
      return undefined;
    }

    let active = true;
    setSnapshot({ key: requestKey, loading: true, values: [] });
    const requests = [
      fetchCachedSunTimes(
        location.lat,
        location.lon,
        new Date(primaryStartMs),
        new Date(primaryEndMs),
      ),
    ];
    if (secondaryStartMs !== null && secondaryEndMs !== null) {
      requests.push(
        fetchCachedSunTimes(
          location.lat,
          location.lon,
          new Date(secondaryStartMs),
          new Date(secondaryEndMs),
        ),
      );
    }
    Promise.all(requests)
      .then((results) => {
        if (active) {
          setSnapshot({
            key: requestKey,
            loading: false,
            values: results.flat(),
          });
        }
      })
      .catch(() => {
        if (active) {
          setSnapshot({ key: requestKey, loading: false, values: [] });
        }
      });

    return () => {
      active = false;
    };
  }, [
    location,
    primaryEndMs,
    primaryStartMs,
    requestKey,
    secondaryEndMs,
    secondaryStartMs,
  ]);

  const currentSnapshot = snapshot.key === requestKey;
  const values = currentSnapshot ? snapshot.values : [];
  const selectedSunTimes =
    (selectedKey
      ? values.find((value) => localDateKey(value?.date) === selectedKey)
      : null) ||
    (enabled && location && selectedDate
      ? getCachedSunTimesForDate(location.lat, location.lon, selectedDate)
      : null);

  return {
    sunTimes: values,
    selectedSunTimes,
    loading: Boolean(requestKey) && (!currentSnapshot || snapshot.loading),
  };
}

/**
 * Computes the current-or-next Bahá'í Fast period and, once a location is
 * saved, fetches its sunrise/sunset times. Shared by the Fasting page and the
 * notification settings so fasting alarms can be reviewed/edited from either
 * screen against the same data.
 */
export function useFastingSunTimes() {
  const { allEvents, gregorianToBadi, badiToGregorian, loading } =
    useBadiYear();
  const { location, saveLocation, clearLocation } = useSettings();
  const today = useMemo(() => new Date(), []);
  const badi = useMemo(() => gregorianToBadi(today), [gregorianToBadi, today]);

  const { fast, fastYear, isFasting, daysUntil, daysRemaining } =
    useMemo(() => {
      const year = badi?.year || 183;
      const empty = {
        fast: null,
        fastYear: year,
        isFasting: false,
        daysUntil: 0,
        daysRemaining: 0,
      };

      // Find current-or-next fasting period: the first fast whose end >= today
      const relevantEnd = allEvents.find(
        (e) => e.badi_month === 19 && e.badi_day === 19 && e.gregDate >= today,
      );

      let start, end, _fastYear;

      if (relevantEnd) {
        end = relevantEnd.gregDate;
        _fastYear = relevantEnd.gregYear - 1843;
        const relevantStart = allEvents.find(
          (e) =>
            e.badi_month === 19 &&
            e.badi_day === 1 &&
            e.gregYear === relevantEnd.gregYear,
        );
        start = relevantStart?.gregDate;
      }

      // Fallback: derive from badiToGregorian
      if (!start || !end) {
        start = badiToGregorian(year, 19, 1);
        end = badiToGregorian(year, 19, 19);
        _fastYear = year;
        // If current year's fast already passed, try next year
        if (!start || !end || end < today) {
          start = badiToGregorian(year + 1, 19, 1);
          end = badiToGregorian(year + 1, 19, 19);
          _fastYear = year + 1;
        }
      }

      if (!start || !end) return empty;

      const fasting = today >= start && today <= end;
      const _daysUntil = fasting ? 0 : Math.ceil((start - today) / 86400000);
      const _daysRemaining = fasting
        ? Math.ceil((end - today) / 86400000) + 1
        : 0;

      return {
        fast: { start, end },
        fastYear: _fastYear,
        isFasting: fasting,
        daysUntil: _daysUntil,
        daysRemaining: _daysRemaining,
      };
    }, [allEvents, badi, today, badiToGregorian]);

  // Stable timestamps to avoid object-identity re-renders in the sun-times effect
  const fastStartMs = fast?.start?.getTime() ?? null;
  const fastEndMs = fast?.end?.getTime() ?? null;

  const [sunTimes, setSunTimes] = useState(null);
  const [loadingSun, setLoadingSun] = useState(false);

  useEffect(() => {
    if (!location || fastStartMs === null || fastEndMs === null) {
      setSunTimes(null);
      return;
    }
    setLoadingSun(true);
    const controller = new AbortController();
    fetchCachedSunTimes(
      location.lat,
      location.lon,
      new Date(fastStartMs),
      new Date(fastEndMs),
      controller.signal,
    )
      .then((results) => {
        if (controller.signal.aborted) return;
        setSunTimes(results);
        setLoadingSun(false);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setLoadingSun(false);
      });
    return () => {
      controller.abort();
    };
  }, [location, fastStartMs, fastEndMs]);

  return {
    today,
    fast,
    fastYear,
    isFasting,
    daysUntil,
    daysRemaining,
    loading,
    location,
    saveLocation,
    clearLocation,
    sunTimes,
    loadingSun,
  };
}
