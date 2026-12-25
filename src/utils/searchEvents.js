/**
 * Fuzzy event search — prioritizes text similarity, then date proximity.
 * Normalizes: trims, lowercases, removes accents/diacritics and commas.
 */

function normalize(str) {
  return str
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,]/g, '');
}

function eventName(event) {
  return event.event || event.title || event.name || '';
}

function searchableText(event) {
  return [eventName(event), event.location, event.notes, event.desc]
    .filter(Boolean)
    .join(' ');
}

function eventDate(event) {
  const value = event.gregDate || event.start;
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function textScore(eventText, query) {
  const name = normalize(eventText || '');
  const q = normalize(query || '');
  if (!q) return 0;

  // Exact match
  if (name === q) return 100;

  // Contains full query
  if (name.includes(q)) {
    // Bonus for starting with query
    if (name.startsWith(q)) return 90;
    return 80;
  }

  // Check if all query words appear in the name
  const qWords = q.split(/\s+/).filter(Boolean);
  const allWordsMatch = qWords.every((w) => name.includes(w));
  if (allWordsMatch) return 70;

  // Partial word matches — count how many query chars appear in sequence
  let matchLen = 0;
  let nameIdx = 0;
  for (let i = 0; i < q.length; i++) {
    const found = name.indexOf(q[i], nameIdx);
    if (found !== -1) {
      matchLen++;
      nameIdx = found + 1;
    }
  }
  const ratio = matchLen / q.length;
  if (ratio >= 0.7) return Math.round(ratio * 60);

  return 0;
}

/**
 * Search Bahá'í and personal events and return sorted results.
 * @param {Array} events - normalized Bahá'í or personal event records
 * @param {string} query - user search input
 * @param {Date} referenceDate - today or current view date for proximity scoring
 * @returns {Array} sorted results with { name, gregDate, score }
 */
export function searchEvents(events, query, referenceDate) {
  if (!query || !query.trim()) return [];

  const refTime = referenceDate.getTime();
  const results = [];

  for (const event of events) {
    const gregDate = eventDate(event);
    if (!gregDate) continue;
    const name = eventName(event);
    const score = textScore(searchableText(event), query);
    if (score > 0) {
      const daysDiff = Math.abs(gregDate.getTime() - refTime) / 86400000;
      const dateBonus = Math.max(0, 10 - (daysDiff / 365) * 10);
      results.push({
        ...event,
        gregDate,
        score: score + dateBonus,
        name,
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 20);
}
