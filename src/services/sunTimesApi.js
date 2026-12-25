const CONCURRENCY = 3;
const BATCH_DELAY_MS = 1000;
const SUN_TIMES_CACHE_KEY = 'bahai-suntimes-v2';
const SUN_TIMES_CACHE_VERSION = 2;
const MAX_CACHED_SUN_TIMES = 400;
const inFlightDayRequests = new Map();
const pendingDayRequests = [];
let activeDayRequests = 0;

function drainDayRequestQueue() {
  while (activeDayRequests < CONCURRENCY && pendingDayRequests.length > 0) {
    const pending = pendingDayRequests.shift();
    activeDayRequests += 1;
    Promise.resolve()
      .then(pending.task)
      .then(pending.resolve, pending.reject)
      .finally(() => {
        activeDayRequests -= 1;
        drainDayRequestQueue();
      });
  }
}

function scheduleDayRequest(task) {
  return new Promise((resolve, reject) => {
    pendingDayRequests.push({ task, resolve, reject });
    drainDayRequestQueue();
  });
}

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return localDateKey(date) === value ? date : null;
}

function normalizedCoordinates(lat, lon) {
  const hasNumericLatitude =
    typeof lat === 'number' || (typeof lat === 'string' && lat.trim() !== '');
  const hasNumericLongitude =
    typeof lon === 'number' || (typeof lon === 'string' && lon.trim() !== '');
  if (!hasNumericLatitude || !hasNumericLongitude) return null;

  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)
    return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return null;
  }
  return {
    lat: latitude,
    lon: longitude,
    key: `${latitude.toFixed(6)}|${longitude.toFixed(6)}`,
  };
}

function parsedStoredDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const localDate = parseLocalDateKey(value);
  if (localDate) return localDate;
  const timestamp = typeof value === 'string' ? new Date(value) : null;
  if (!timestamp || Number.isNaN(timestamp.getTime())) return null;
  return new Date(
    timestamp.getFullYear(),
    timestamp.getMonth(),
    timestamp.getDate(),
  );
}

function validSunTimesEntry(value) {
  const date = parsedStoredDate(value?.date);
  const sunrise = value?.sunrise ? new Date(value.sunrise) : null;
  const sunset = value?.sunset ? new Date(value.sunset) : null;
  if (!date || !sunrise || !sunset) return null;
  if (
    !Number.isFinite(sunrise.getTime()) ||
    !Number.isFinite(sunset.getTime()) ||
    sunrise.getTime() === 0 ||
    sunset.getTime() === 0
  ) {
    return null;
  }
  return { date, sunrise, sunset };
}

function emptySunTimesCache() {
  return { version: SUN_TIMES_CACHE_VERSION, entries: {} };
}

function readSunTimesCache() {
  try {
    if (typeof localStorage === 'undefined') return emptySunTimesCache();
    const serialized = localStorage.getItem(SUN_TIMES_CACHE_KEY);
    if (!serialized) return emptySunTimesCache();
    const parsed = JSON.parse(serialized);
    if (
      parsed?.version !== SUN_TIMES_CACHE_VERSION ||
      !parsed.entries ||
      typeof parsed.entries !== 'object' ||
      Array.isArray(parsed.entries)
    ) {
      return emptySunTimesCache();
    }
    return parsed;
  } catch {
    return emptySunTimesCache();
  }
}

function writeSunTimesCache(cache) {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = Object.entries(cache.entries)
      .filter(([, value]) => validSunTimesEntry(value))
      .sort(
        ([, first], [, second]) =>
          Number(first.savedAt || 0) - Number(second.savedAt || 0),
      )
      .slice(-MAX_CACHED_SUN_TIMES);
    localStorage.setItem(
      SUN_TIMES_CACHE_KEY,
      JSON.stringify({
        version: SUN_TIMES_CACHE_VERSION,
        entries: Object.fromEntries(entries),
      }),
    );
  } catch {
    // Storage is optional; network results still remain usable.
  }
}

function cacheKeyForDay(coordinatesKey, date) {
  return `${coordinatesKey}|${localDateKey(date)}`;
}

export function getCachedSunTimesForDate(lat, lon, date) {
  const coordinates = normalizedCoordinates(lat, lon);
  const parsedDate = parsedStoredDate(date);
  if (!coordinates || !parsedDate) return null;

  const cache = readSunTimesCache();
  return validSunTimesEntry(
    cache.entries[cacheKeyForDay(coordinates.key, parsedDate)],
  );
}

function requestedDates(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  if (end < start) return [];

  const dates = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function cacheEntry(value, savedAt) {
  return {
    date: localDateKey(value.date),
    sunrise: value.sunrise.toISOString(),
    sunset: value.sunset.toISOString(),
    savedAt,
  };
}

function loadLegacyRange(cache, coordinates, startDate) {
  try {
    if (typeof localStorage === 'undefined') return false;
    const legacyKey = `bahai-suntimes-${coordinates.lat.toFixed(4)}-${coordinates.lon.toFixed(4)}-${localDateKey(startDate)}`;
    const serialized = localStorage.getItem(legacyKey);
    if (!serialized) return false;
    const savedAt = Date.now();
    let loaded = false;
    JSON.parse(serialized).forEach((value) => {
      const entry = validSunTimesEntry(value);
      if (!entry) return;
      const key = cacheKeyForDay(coordinates.key, entry.date);
      if (validSunTimesEntry(cache.entries[key])) return;
      cache.entries[key] = cacheEntry(entry, savedAt);
      loaded = true;
    });
    return loaded;
  } catch {
    return false;
  }
}

function missingDateRanges(dates) {
  const ranges = [];
  dates.forEach((date) => {
    const previous = ranges.at(-1);
    if (!previous) {
      ranges.push({ start: date, end: date });
      return;
    }
    const nextDay = new Date(previous.end);
    nextDay.setDate(nextDay.getDate() + 1);
    if (localDateKey(nextDay) === localDateKey(date)) {
      previous.end = date;
      return;
    }
    ranges.push({ start: date, end: date });
  });
  return ranges;
}

/**
 * Fetches the sunset time for a single date at the given coordinates.
 * Returns a Date (UTC) or null on failure.
 */
export async function fetchSunsetForDate(lat, lon, date) {
  try {
    const [sunTimes] = await fetchCachedSunTimes(lat, lon, date, date);
    return sunTimes?.sunset || null;
  } catch {
    return null;
  }
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted)
      return reject(new DOMException('Aborted', 'AbortError'));
    const id = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(id);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

function abortableRequest(request, signal) {
  if (!signal) return request;
  if (signal.aborted)
    return Promise.reject(new DOMException('Aborted', 'AbortError'));

  return new Promise((resolve, reject) => {
    const handleAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', handleAbort, { once: true });
    request.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', handleAbort);
    });
  });
}

function fetchDay(lat, lon, date, signal) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const requestKey = `${Number(lat).toFixed(6)}|${Number(lon).toFixed(6)}|${y}-${m}-${d}`;
  let request = inFlightDayRequests.get(requestKey);

  if (!request) {
    request = scheduleDayRequest(() =>
      fetch(
        `https://api.sunrise-sunset.org/json?lat=${lat}&lng=${lon}&date=${y}-${m}-${d}&formatted=0`,
      )
        .then((response) => {
          if (response.ok === false) return null;
          return response.json();
        })
        .then((data) => {
          const value =
            data?.status === 'OK'
              ? {
                  date,
                  sunrise: new Date(data.results?.sunrise),
                  sunset: new Date(data.results?.sunset),
                }
              : null;
          return validSunTimesEntry(value);
        }),
    )
      .catch(() => null)
      .finally(() => {
        inFlightDayRequests.delete(requestKey);
      });
    inFlightDayRequests.set(requestKey, request);
  }

  return abortableRequest(request, signal);
}

/**
 * Fetches sunrise/sunset for every day between startDate and endDate
 * (inclusive), at most CONCURRENCY requests in-flight at once.
 * Pass an AbortSignal to cancel in-flight requests.
 */
export async function fetchFastingSunTimes(
  lat,
  lon,
  startDate,
  endDate,
  signal,
) {
  const dates = [];
  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const results = [];
  for (let i = 0; i < dates.length; i += CONCURRENCY) {
    if (i > 0) await delay(BATCH_DELAY_MS, signal);
    const batch = dates.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map((d) => fetchDay(lat, lon, d, signal)),
    );
    results.push(...batchResults);
  }

  return results.filter(Boolean);
}

/**
 * Returns sunrise/sunset times for a range, persisting valid results by
 * location and local date so overlapping calendar views can reuse them.
 */
async function fetchAndCacheSunTimes(lat, lon, startDate, endDate) {
  const coordinates = normalizedCoordinates(lat, lon);
  const dates = requestedDates(startDate, endDate);
  if (!coordinates || !dates.length) return [];

  const cache = readSunTimesCache();
  let cacheChanged = loadLegacyRange(cache, coordinates, dates[0]);
  const resultsByDate = new Map();
  const missingDates = [];

  dates.forEach((date) => {
    const dateKey = localDateKey(date);
    const entry = validSunTimesEntry(
      cache.entries[cacheKeyForDay(coordinates.key, date)],
    );
    if (entry) {
      resultsByDate.set(dateKey, entry);
      return;
    }
    missingDates.push(date);
  });

  for (const range of missingDateRanges(missingDates)) {
    const results = await fetchFastingSunTimes(
      coordinates.lat,
      coordinates.lon,
      range.start,
      range.end,
    );
    const savedAt = Date.now();
    results.forEach((value) => {
      const entry = validSunTimesEntry(value);
      if (!entry) return;
      const dateKey = localDateKey(entry.date);
      cache.entries[cacheKeyForDay(coordinates.key, entry.date)] = cacheEntry(
        entry,
        savedAt,
      );
      resultsByDate.set(dateKey, entry);
      cacheChanged = true;
    });
  }

  if (cacheChanged) {
    const latestCache = readSunTimesCache();
    cache.entries = { ...cache.entries, ...latestCache.entries };
    writeSunTimesCache(cache);
  }
  return dates
    .map((date) => resultsByDate.get(localDateKey(date)))
    .filter(Boolean);
}

export function fetchCachedSunTimes(lat, lon, startDate, endDate, signal) {
  return abortableRequest(
    fetchAndCacheSunTimes(lat, lon, startDate, endDate),
    signal,
  );
}
