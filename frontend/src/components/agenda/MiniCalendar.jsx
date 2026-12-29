import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getWeekDays, parseISODate, toISODate } from './agendaUtils';
import { getTodayISO } from '../../utils/formatters';

const WEEKDAY_HEADERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export function MiniCalendar({ selectedDate, onSelectDate, holidayDates = new Set(), viewMode = 'week' }) {
  const initial = parseISODate(selectedDate);
  const [cursorMonth, setCursorMonth] = useState(
    () => new Date(initial.getFullYear(), initial.getMonth(), 1)
  );

  useEffect(() => {
    const dt = parseISODate(selectedDate);
    setCursorMonth((prev) => {
      if (prev.getFullYear() === dt.getFullYear() && prev.getMonth() === dt.getMonth()) {
        return prev;
      }
      return new Date(dt.getFullYear(), dt.getMonth(), 1);
    });
  }, [selectedDate]);

  const todayISO = getTodayISO();

  const activeWeekSet = useMemo(() => {
    if (viewMode !== 'week') return new Set([selectedDate]);
    return new Set(getWeekDays(selectedDate).map((d) => d.iso));
  }, [selectedDate, viewMode]);

  const cells = useMemo(() => {
    const year = cursorMonth.getFullYear();
    const month = cursorMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startDow = firstOfMonth.getDay(); // 0=Dom..6=Sáb
    const offset = startDow === 0 ? 6 : startDow - 1; // lunes primero

    const gridStart = new Date(year, month, 1 - offset);
    const list = [];
    for (let i = 0; i < 42; i++) {
      const dt = new Date(gridStart);
      dt.setDate(gridStart.getDate() + i);
      list.push({
        iso: toISODate(dt),
        day: dt.getDate(),
        inCurrentMonth: dt.getMonth() === month,
      });
    }
    return list;
  }, [cursorMonth]);

  const monthTitle = new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
  }).format(cursorMonth);

  return (
    <div className="border border-sand bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold capitalize text-obsidian">{monthTitle}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setCursorMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
            }
            className="flex h-7 w-7 items-center justify-center border border-sand text-muted transition hover:border-obsidian hover:text-obsidian"
            aria-label="Mes anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setCursorMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
            }
            className="flex h-7 w-7 items-center justify-center border border-sand text-muted transition hover:border-obsidian hover:text-obsidian"
            aria-label="Mes siguiente"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-muted">
        {WEEKDAY_HEADERS.map((d, i) => (
          <span key={i} className="py-1">
            {d}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
        {cells.map((cell) => {
          const isSelected = cell.iso === selectedDate;
          const isInWeek = activeWeekSet.has(cell.iso);
          const isToday = cell.iso === todayISO;
          const isHoliday = holidayDates.has(cell.iso) || holidayDates.has(cell.iso.slice(5));

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelectDate(cell.iso)}
              className={`relative mx-auto flex h-8 w-full items-center justify-center transition ${
                isSelected
                  ? 'bg-obsidian font-semibold text-gold'
                  : isInWeek
                    ? 'bg-gold/15 font-medium text-obsidian'
                    : cell.inCurrentMonth
                      ? 'text-obsidian hover:bg-cream'
                      : 'text-muted/45 hover:bg-cream'
              } ${isToday && !isSelected ? 'ring-1 ring-inset ring-gold' : ''}`}
            >
              <span>{cell.day}</span>
              {isHoliday && (
                <span
                  className="absolute bottom-0.5 h-1 w-1 rounded-full bg-amber-500"
                  title="Día inhábil"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
