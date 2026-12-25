import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBadiYear } from '../context/BadiYearContext';
import { usePersonalEvents } from '../context/PersonalEventsContext';
import { useSettings } from '../context/SettingsContext';
import {
  buildWidgetSnapshot,
  loadSavedLocation,
  pushWidgetSnapshot,
} from '../services/widgetSnapshot';
import { useWidgetSync } from './useWidgetSync';

const reactMocks = vi.hoisted(() => ({
  useEffect: vi.fn((effect) => effect()),
}));
vi.mock('react', () => reactMocks);
vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: vi.fn() },
  useTranslation: () => ({
    t: (key, options) =>
      options?.returnObjects ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] : key,
  }),
}));
vi.mock('../context/SettingsContext', () => ({ useSettings: vi.fn() }));
vi.mock('../context/BadiYearContext', () => ({ useBadiYear: vi.fn() }));
vi.mock('../context/PersonalEventsContext', () => ({
  usePersonalEvents: vi.fn(),
}));
vi.mock('../services/widgetSnapshot', () => ({
  buildWidgetSnapshot: vi.fn(() => ({ days: [{}] })),
  isWidgetSyncSupported: () => true,
  loadSavedLocation: vi.fn(),
  pushWidgetSnapshot: vi.fn(() => Promise.resolve(true)),
}));

describe('useWidgetSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    useBadiYear.mockReturnValue({
      loading: false,
      gregorianToBadi: vi.fn(),
      getHolyDayForDate: vi.fn(),
      isRidvanPeriod: vi.fn(),
    });
    usePersonalEvents.mockReturnValue({ eventsForDate: vi.fn() });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the reactive settings location for sunset snapshots', async () => {
    const location = { lat: 40.4168, lon: -3.7038 };
    useSettings.mockReturnValue({
      settings: { weekStart: 'monday', dateShift: 'sunset' },
      lang: 'en',
      location,
    });
    loadSavedLocation.mockReturnValue({ lat: 10, lon: 20 });

    useWidgetSync();
    await vi.advanceTimersByTimeAsync(1500);

    expect(buildWidgetSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ sunsetLocation: location }),
    );
    expect(reactMocks.useEffect).toHaveBeenCalledWith(
      expect.any(Function),
      expect.arrayContaining([location]),
    );
    expect(pushWidgetSnapshot).toHaveBeenCalledOnce();
  });
});
