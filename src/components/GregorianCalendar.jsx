import { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { useBadiYear } from '../context/BadiYearContext';
import { usePersonalEvents } from '../context/PersonalEventsContext';
import { useCalendarSunTimes } from '../hooks/useFastingSunTimes';
import CalendarHeader from './CalendarHeader';
import CalendarBottomBar from './CalendarBottomBar';
import MonthPager from './MonthPager';
import WeekEventLanes from './WeekEventLanes';
import SelectedDayEvents from './SelectedDayEvents';
import {
  getMonthName,
  getGregorianMonthName,
  reorderWeekdays,
  getFirstDayColumn,
  getAgendaDates,
} from '../lib/badiDate';
import BaseSpinner from './base/BaseSpinner';

const MAX_DOTS = 6;

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function buildAgendaData(
  anchorDate,
  weekStart,
  dayCount,
  today,
  { gregorianToBadi, getHolyDayForDate, isRidvanPeriod },
) {
  const dates = getAgendaDates(anchorDate, weekStart, dayCount);
  const cells = dates.map((date) => {
    const badi = gregorianToBadi(date);
    const holyDay = getHolyDayForDate(date);
    const ridvan = isRidvanPeriod(date);
    const isToday =
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear();
    return {
      day: date.getDate(),
      date,
      badi,
      holyDay,
      ridvan,
      isToday,
    };
  });
  return {
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    cells,
  };
}

function formatAgendaRange(startDate, endDate, lang) {
  const locale = lang === 'fa' ? 'fa-u-ca-gregory' : lang;
  const monthDay = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
  });
  if (startDate.getTime() === endDate.getTime()) {
    return monthDay.format(startDate);
  }
  const sameYear = startDate.getFullYear() === endDate.getFullYear();
  const endMonthDay = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return `${monthDay.format(startDate)} - ${endMonthDay.format(endDate)}`;
}

export default function GregorianCalendar({ onMenuClick }) {
  const {
    settings,
    lang,
    effectiveToday,
    calendarPeriod: period,
    agendaDayCount,
  } = useSettings();
  const { t } = useTranslation();
  const {
    gregorianToBadi,
    getHolyDayForDate,
    isRidvanPeriod,
    loading,
    allMonthStarts,
    allEvents,
  } = useBadiYear();
  const { eventsForDate } = usePersonalEvents();
  const density = settings.calendarDensity || 'compacta';
  const today = effectiveToday;
  const [userYear, setUserYear] = useState(null);
  const [userMonth, setUserMonth] = useState(null);
  const [weekAnchorDate, setWeekAnchorDate] = useState(today);
  const viewYear = userYear ?? today.getFullYear();
  const viewMonth = userMonth ?? today.getMonth();
  const [selectedDate, setSelectedDate] = useState(today);
  const [weekDateSelected, setWeekDateSelected] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const gregFirstDay = new Date(viewYear, viewMonth, 1).getDay();
  const firstDay = getFirstDayColumn(gregFirstDay, settings.weekStart);
  const rawHeaders = t('weekdaysMin', { returnObjects: true });
  const headers = reorderWeekdays(rawHeaders, settings.weekStart);
  const monthName = getGregorianMonthName(viewMonth, lang);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setUserMonth(11);
      setUserYear(viewYear - 1);
    } else {
      setUserMonth(viewMonth - 1);
    }
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setUserMonth(0);
      setUserYear(viewYear + 1);
    } else {
      setUserMonth(viewMonth + 1);
    }
  };
  const goToday = () => {
    setUserYear(null);
    setUserMonth(null);
    setWeekAnchorDate(today);
    setSelectedDate(today);
    setWeekDateSelected(false);
  };

  useEffect(() => {
    if (!selectedDate) return;
    setWeekAnchorDate(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    if (period === 'month' || selectedDate || weekDateSelected) return;
    setWeekAnchorDate(new Date(viewYear, viewMonth, 1));
  }, [period, selectedDate, weekDateSelected, viewYear, viewMonth]);

  const handleSelectDate = (date) => {
    setWeekDateSelected(true);
    if (period !== 'month') setWeekAnchorDate(date);
    setSelectedDate((prev) =>
      prev?.getTime() === date.getTime() && density !== 'lista' ? null : date,
    );
  };

  const isAgenda = period !== 'month';
  const agendaStep = agendaDayCount || 7;

  const handlePrev = () => {
    if (!isAgenda) {
      prevMonth();
      return;
    }
    setWeekDateSelected(false);
    setWeekAnchorDate((prev) => {
      const base = prev || selectedDate || today;
      const next = new Date(base);
      next.setDate(next.getDate() - agendaStep);
      return next;
    });
  };

  const handleNext = () => {
    if (!isAgenda) {
      nextMonth();
      return;
    }
    setWeekDateSelected(false);
    setWeekAnchorDate((prev) => {
      const base = prev || selectedDate || today;
      const next = new Date(base);
      next.setDate(next.getDate() + agendaStep);
      return next;
    });
  };

  // Build grid cells
  const cells = useMemo(() => {
    const arr = [];
    // Empty cells before first day
    for (let i = 0; i < firstDay; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(viewYear, viewMonth, d);
      const badi = gregorianToBadi(date);
      const holyDay = getHolyDayForDate(date);
      const ridvan = isRidvanPeriod(date);
      const isToday =
        d === today.getDate() &&
        viewMonth === today.getMonth() &&
        viewYear === today.getFullYear();
      arr.push({ day: d, date, badi, holyDay, ridvan, isToday });
    }
    return arr;
  }, [
    viewYear,
    viewMonth,
    firstDay,
    daysInMonth,
    today,
    gregorianToBadi,
    getHolyDayForDate,
    isRidvanPeriod,
  ]);

  const weeks = useMemo(() => {
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) {
      const row = cells.slice(i, i + 7);
      while (row.length < 7) row.push(null);
      rows.push(row);
    }
    return rows;
  }, [cells]);

  const agendaData = useMemo(
    () =>
      buildAgendaData(
        weekAnchorDate || selectedDate || today,
        settings.weekStart,
        agendaDayCount || 7,
        today,
        { gregorianToBadi, getHolyDayForDate, isRidvanPeriod },
      ),
    [
      weekAnchorDate,
      selectedDate,
      today,
      settings.weekStart,
      agendaDayCount,
      gregorianToBadi,
      getHolyDayForDate,
      isRidvanPeriod,
    ],
  );
  const { selectedSunTimes } = useCalendarSunTimes({
    startDate: isAgenda
      ? agendaData.startDate
      : new Date(viewYear, viewMonth, 1),
    endDate: isAgenda
      ? agendaData.endDate
      : new Date(viewYear, viewMonth + 1, 0),
    selectedDate,
    enabled: settings.showSunTimes !== false,
  });

  const headerPrimary = isAgenda
    ? formatAgendaRange(agendaData.startDate, agendaData.endDate, lang)
    : monthName;
  const headerSecondary = isAgenda
    ? agendaData.endDate.getFullYear() === agendaData.startDate.getFullYear()
      ? String(agendaData.startDate.getFullYear())
      : `${agendaData.startDate.getFullYear()} - ${agendaData.endDate.getFullYear()}`
    : String(viewYear);

  const selectedInfo = selectedDate
    ? (() => {
        const badi = gregorianToBadi(selectedDate);
        const holyDay = getHolyDayForDate(selectedDate);
        return { badi, holyDay };
      })()
    : null;

  const getCellEvents = (cell) => {
    if (!cell) return [];
    const evs = [];
    if (cell.holyDay) {
      evs.push({
        color: 'bg-gold-500',
        name: cell.holyDay[lang] || cell.holyDay.en,
        suspend: cell.holyDay.suspend,
        desc: cell.holyDay.desc || '',
        time_note: cell.holyDay.time_note || '',
        url: cell.holyDay.url || '',
        gregDate: cell.date,
      });
    }
    if (cell.ridvan && !cell.holyDay) {
      const ridvanEvent = allEvents.find(
        (event) => event.badi_month === 2 && event.badi_day === 13,
      );
      evs.push({
        color: 'bg-primary',
        name: 'Riḍván',
        desc: ridvanEvent?.desc || '',
        url: ridvanEvent?.url || '',
        gregDate: cell.date,
      });
    }
    if (
      cell.badi &&
      cell.badi.day === 1 &&
      cell.badi.month >= 1 &&
      cell.badi.month <= 19
    ) {
      const feast = allMonthStarts.find(
        (entry) =>
          entry.badiMonth === cell.badi.month &&
          entry.start.getTime() === cell.date.getTime(),
      );
      evs.push({
        color: 'bg-blue-400',
        name: t('calendar.feastShort', {
          name: getMonthName(cell.badi.month, 'ar'),
        }),
        desc: feast?.desc || '',
        time_note: feast?.info || '',
        gregDate: cell.date,
      });
    }
    evs.push(...eventsForDate(cell.date));
    return evs;
  };

  const selectedEvents = useMemo(() => {
    if (!selectedInfo) return [];
    const evs = [];
    if (selectedInfo.holyDay) {
      evs.push({
        color: 'bg-gold-500',
        name: selectedInfo.holyDay[lang] || selectedInfo.holyDay.en,
        suspend: selectedInfo.holyDay.suspend,
        desc: selectedInfo.holyDay.desc || '',
        time_note: selectedInfo.holyDay.time_note || '',
        url: selectedInfo.holyDay.url || '',
        gregDate: selectedDate,
      });
    }
    if (selectedDate && isRidvanPeriod(selectedDate) && !selectedInfo.holyDay) {
      const ridvanEv = allEvents.find(
        (e) => e.badi_month === 2 && e.badi_day === 13,
      );
      evs.push({
        color: 'bg-primary',
        name: 'Riḍván',
        desc: ridvanEv?.desc || '',
        url: ridvanEv?.url || '',
        gregDate: selectedDate,
      });
    }
    if (
      selectedInfo.badi &&
      selectedInfo.badi.day === 1 &&
      selectedInfo.badi.month >= 1 &&
      selectedInfo.badi.month <= 19
    ) {
      const d0 = new Date(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        selectedDate.getDate(),
      );
      const monthEntry = allMonthStarts.find(
        (m) =>
          m.badiMonth === selectedInfo.badi.month &&
          m.start.getTime() === d0.getTime(),
      );
      evs.push({
        color: 'bg-blue-400',
        name: t('calendar.feast', {
          name: getMonthName(selectedInfo.badi.month, lang, true),
        }),
        desc: monthEntry?.desc || '',
        time_note: monthEntry?.info || '',
        gregDate: selectedDate,
      });
    }
    evs.push(...eventsForDate(selectedDate));
    return evs;
  }, [
    selectedDate,
    selectedInfo,
    lang,
    isRidvanPeriod,
    t,
    eventsForDate,
    allMonthStarts,
    allEvents,
  ]);

  const renderAgenda = (offset) => {
    const shiftedAnchor = new Date(agendaData.startDate);
    shiftedAnchor.setDate(shiftedAnchor.getDate() + offset * agendaStep);
    const pageData =
      offset === 0
        ? agendaData
        : buildAgendaData(
            shiftedAnchor,
            settings.weekStart,
            agendaDayCount || 7,
            today,
            { gregorianToBadi, getHolyDayForDate, isRidvanPeriod },
          );

    return (
      <WeekEventLanes
        view="agenda"
        cells={pageData.cells}
        getCellEvents={getCellEvents}
        getCellDate={(cell) => cell.date}
        onColumnClick={(cell) => handleSelectDate(cell.date)}
      />
    );
  };

  if (loading)
    return (
      <div className="flex-1 flex items-center justify-center">
        <BaseSpinner />
      </div>
    );

  return (
    <div className="relative flex flex-col h-full">
      <CalendarHeader
        yearLabel={headerSecondary}
        monthName={headerPrimary}
        centerLabel={isAgenda ? headerSecondary : ''}
        onYearClick={() => {
          setUserYear(null);
          setUserMonth(null);
        }}
        onPrev={handlePrev}
        onNext={handleNext}
        showSearch={showSearch}
        onToggleSearch={() => setShowSearch((v) => !v)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onMenuClick={onMenuClick}
        selectedDate={selectedDate}
        sunTimes={isAgenda ? selectedSunTimes : null}
        onSelectDate={(date) => {
          setWeekAnchorDate(date);
          setUserYear(date.getFullYear());
          setUserMonth(date.getMonth());
          setSelectedDate(date);
        }}
      />

      {/* Weekday headers */}
      {!isAgenda && (
        <div className="grid grid-cols-7 px-2">
          {headers.map((h, i) => (
            <div
              key={i}
              className="text-center text-xs font-medium text-gray-500 py-1"
            >
              {h}
            </div>
          ))}
        </div>
      )}

      {/* Day grid */}
      <div className="flex min-h-0 flex-1 flex-col px-2">
        {isAgenda ? (
          <MonthPager
            pageKey={agendaData.startDate.toISOString()}
            renderMonth={renderAgenda}
            onPrev={handlePrev}
            onNext={handleNext}
            mobileOnly
          />
        ) : (
          weeks.map((week, weekIndex) => (
            <div key={weekIndex} className="grid grid-cols-7 gap-y-1">
              {week.map((cell, cellIndex) => {
                if (!cell) return <div key={`empty-${cellIndex}`} />;
                const isSelected =
                  selectedDate?.getTime() === cell.date.getTime();
                return (
                  <button
                    key={cell.day}
                    onClick={() => handleSelectDate(cell.date)}
                    className={`relative flex flex-col items-center transition-colors ${
                      density === 'detalles' ? 'py-1 min-w-0 w-full' : 'py-1'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 flex items-center justify-center rounded-full text-sm font-medium
                      ${cell.isToday ? 'bg-red-500 text-white' : ''}
                      ${isSelected && !cell.isToday ? 'bg-gray-300 dark:bg-gray-600' : ''}
                      ${cell.holyDay && !cell.isToday && !isSelected ? 'text-gold-500' : ''}
                    `}
                    >
                      {cell.day}
                    </span>

                    {/* Compacta & Lista: dots */}
                    {(density === 'compacta' || density === 'lista') && (
                      <div className="flex gap-0.5 mt-0.5">
                        {cell.holyDay && (
                          <span className="w-1.5 h-1.5 rounded-full bg-gold-500" />
                        )}
                        {cell.ridvan && !cell.holyDay && (
                          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                        )}
                        {cell.badi &&
                          cell.badi.day === 1 &&
                          cell.badi.month >= 1 &&
                          cell.badi.month <= 19 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                          )}
                        {eventsForDate(cell.date)
                          .slice(
                            0,
                            MAX_DOTS -
                              [
                                cell.holyDay,
                                cell.ridvan && !cell.holyDay,
                                cell.badi &&
                                  cell.badi.day === 1 &&
                                  cell.badi.month >= 1 &&
                                  cell.badi.month <= 19,
                              ].filter(Boolean).length,
                          )
                          .map((ev, pi) => (
                            <span
                              key={`p-${pi}`}
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: ev.color }}
                            />
                          ))}
                      </div>
                    )}

                    {/* Detalles: events handled by WeekEventLanes below */}
                  </button>
                );
              })}
              {density === 'detalles' && (
                <div className="col-span-7">
                  <WeekEventLanes
                    cells={week}
                    getCellEvents={getCellEvents}
                    getCellDate={(cell) => cell.date}
                    onColumnClick={(cell) => handleSelectDate(cell.date)}
                  />
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Selected day events */}
      {!isAgenda &&
        selectedDate &&
        (density === 'lista' || selectedEvents.length >= 0) && (
          <SelectedDayEvents
            events={selectedEvents}
            selectedDate={selectedDate}
            calendarMode="gregorian"
            sunTimes={selectedSunTimes}
          />
        )}

      <CalendarBottomBar onToday={goToday} />
    </div>
  );
}
