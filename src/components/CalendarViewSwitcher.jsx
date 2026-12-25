import { useSettings } from '../context/SettingsContext';
import { useBadiYear } from '../context/BadiYearContext';
import { BaseIcon } from './base';

const VIEW_OPTIONS = [
  { key: 'gregorian', icon: 'calendarGregorian' },
  { key: 'mixed', icon: 'calendarMixed' },
  { key: 'badi', icon: 'calendarBadi' },
];

export default function CalendarViewSwitcher() {
  const { settings, updateSetting } = useSettings();
  const { error } = useBadiYear();
  const current = settings.calendarView;

  if (error) return null;

  return (
    <div className="flex items-center gap-0.5 rounded-full bg-gray-100/30 text-gray-900 shadow-md backdrop-blur-sm dark:bg-gray-100/5 dark:text-gray-300 px-2">
      {VIEW_OPTIONS.map(({ key, icon }) => (
        <BaseIcon
          key={key}
          icon={icon}
          size="large"
          color="currentColor"
          role="button"
          onClick={() => updateSetting('calendarView', key)}
          className={`h-10 w-10 md:p-2 transition-colors max-lg:h-7 max-lg:w-7 ${
            current === key
              ? 'text-btn-primary-active dark:text-btn-primary '
              : 'text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300'
          }`}
          wrapperClassName={`p-2 max-lg:p-2.5 rounded-full transition-colors `}
          title={key}
        />
      ))}
    </div>
  );
}
