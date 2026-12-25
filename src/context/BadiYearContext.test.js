import { describe, expect, it } from 'vitest';
import { isDateInRidvanPeriod } from '../lib/badiCalendar';

describe('isDateInRidvanPeriod', () => {
  const events = [
    { badi_month: 2, badi_day: 13, gregDate: new Date(2025, 3, 20) },
    { badi_month: 2, badi_day: 13, gregDate: new Date(2026, 3, 21) },
    { badi_month: 2, badi_day: 13, gregDate: new Date(2027, 3, 21) },
  ];

  it('matches the current and next-year Ridvan ranges', () => {
    expect(isDateInRidvanPeriod(new Date(2025, 4, 1), events)).toBe(true);
    expect(isDateInRidvanPeriod(new Date(2026, 4, 2), events)).toBe(true);
    expect(isDateInRidvanPeriod(new Date(2027, 4, 1), events)).toBe(true);
  });

  it('rejects dates outside all loaded Ridvan ranges', () => {
    expect(isDateInRidvanPeriod(new Date(2026, 4, 3), events)).toBe(false);
  });
});
