import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { BaseMenu } from './base';

const VISUALIZATION_OPTIONS = [
  {
    key: 'day',
    period: 'day',
    labelKey: 'calendar.viewDay',
    icon: 'calendar',
  },
  {
    key: 'threeDays',
    period: 'threeDays',
    labelKey: 'calendar.viewThreeDays',
    icon: 'viewWeekOutline',
  },
  {
    key: 'week',
    period: 'week',
    labelKey: 'calendar.viewWeek',
    icon: 'viewWeek',
  },
  {
    key: 'month',
    period: 'month',
    labelKey: 'calendar.viewMonth',
    icon: 'optionViewCalendar',
  },
];

export default function DensitySwitcher() {
  const { settings, calendarPeriod, setCalendarPresentation } = useSettings();
  const { t } = useTranslation();
  const options =
    settings.showWeeklyView === false
      ? VISUALIZATION_OPTIONS.filter((option) => option.period === 'month')
      : VISUALIZATION_OPTIONS;
  const selectedValue = calendarPeriod;
  const activeOption = options.find((option) => option.key === selectedValue);

  const menuOptions = options.map((option) => ({
    value: option.key,
    label: t(option.labelKey),
    icon: option.icon,
  }));

  return (
    <div className="relative flex items-center gap-0.5 rounded-full bg-gray-100/30 p-0.5 px-2 text-gray-900 shadow-md backdrop-blur-sm dark:bg-gray-100/5 dark:text-gray-300">
      <BaseMenu
        value={selectedValue}
        options={menuOptions}
        onChange={(nextValue) => {
          const nextOption = options.find((option) => option.key === nextValue);
          if (!nextOption) return;

          setCalendarPresentation(nextOption.period);
        }}
        label={t('calendar.visualization')}
        displayLabel={
          activeOption ? t(activeOption.labelKey) : t('calendar.visualization')
        }
        triggerIcon={activeOption?.icon ?? 'optionViewCalendar'}
        hideChevron
        className="text-gray-500 dark:text-gray-100"
      />
    </div>
  );
}
