import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { usePersonalEvents } from '../context/PersonalEventsContext';
import { BaseModal, BaseButton } from './base';
import {
  supportsNativeReminders,
  requestRemindersAccess,
} from '../services/calendarSync';
import { requestDeviceCalendarAccess } from '../services/personalCalendar';
import {
  DefaultCalendarSelect,
  DeviceCalendarList,
  RemindersListSection,
} from './DeviceCalendarSettings';

/** First-run flow (native iOS only): explains Calendar and Reminders access, then lets people pick their calendars. */
export default function DeviceSyncPrompt() {
  const { t } = useTranslation();
  const { settings, updateSetting } = useSettings();
  const { config, setDeviceCalendarEnabled } = usePersonalEvents();
  const [step, setStep] = useState('intro');
  const [busy, setBusy] = useState(false);
  const [remindersGranted, setRemindersGranted] = useState(false);

  const visible =
    supportsNativeReminders() &&
    !settings.syncPromptSeen &&
    (step === 'choose' || !config.deviceCalendarEnabled);

  const dismiss = () => updateSetting('syncPromptSeen', true);

  const handleContinue = async () => {
    setBusy(true);
    try {
      if (!(await requestDeviceCalendarAccess())) {
        dismiss();
        return;
      }
      setRemindersGranted(await requestRemindersAccess().catch(() => false));
      setDeviceCalendarEnabled(true);
      setStep('choose');
    } catch {
      dismiss();
    } finally {
      setBusy(false);
    }
  };

  if (step === 'choose') {
    return (
      <BaseModal
        visible={visible}
        title={t('syncPrompt.chooseTitle')}
        onClose={dismiss}
      >
        <p className="text-sm text-center text-gray-600 dark:text-gray-300 mb-4">
          {t('syncPrompt.chooseHint')}
        </p>
        <DefaultCalendarSelect />
        <DeviceCalendarList />
        {remindersGranted && <RemindersListSection />}
        <BaseButton surface className="w-full mt-2 mb-4" onClick={dismiss}>
          {t('settings.done')}
        </BaseButton>
      </BaseModal>
    );
  }

  // HIG pre-alert screen: one button and no way to leave without the system alert.
  return (
    <BaseModal
      visible={visible}
      title={t('syncPrompt.title')}
      closeHidden
      closeButtonHidden
    >
      <p className="text-sm text-center text-gray-600 dark:text-gray-300 mb-6">
        {t('syncPrompt.message')}
      </p>
      <div className="flex flex-col gap-3 mb-4">
        <BaseButton surface disabled={busy} onClick={handleContinue}>
          {t('syncPrompt.continue')}
        </BaseButton>
      </div>
      <p className="text-xs text-center text-gray-400 dark:text-gray-500 mb-4">
        {t('syncPrompt.hint')}
      </p>
    </BaseModal>
  );
}
