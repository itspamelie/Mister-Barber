import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarOff, Scissors } from 'lucide-react';
import {
  CANCELLED_PALETTE,
  computeHourBounds,
  getBarberPalette,
  layoutDayAppointments,
  minutesToHourLabel,
} from './agendaUtils';
import {
  formatReadableDate,
  formatTimeShort,
  getInitials,
  getTodayISO,
} from '../../utils/formatters';

const HOUR_HEIGHT = 72; // px por hora (escritorio)
const MOBILE_HOUR_HEIGHT = 64; // px por hora (móvil)

export function WeeklyCalendarView({
  weekDays,
  appointments,
  barbers,
  holidaysByDate,
  selectedDate,
  onSelectDate,
  onSelectAppointment,
  onSelectEmptySlot,
  onBlockedSlotClick,
  onJumpToDayGantt,
}) {
  const todayISO = getTodayISO();
  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const { startHour, endHour } = useMemo(
    () => computeHourBounds(barbers, appointments),
    [barbers, appointments]
  );

  const hours = useMemo(() => {
    const list = [];
    for (let h = startHour; h < endHour; h++) {
      list.push(h);
    }
    return list;
  }, [startHour, endHour]);

  const totalHeight = hours.length * HOUR_HEIGHT;
  const mobileTotalHeight = hours.length * MOBILE_HOUR_HEIGHT;
  const startMinutes = startHour * 60;
  const endMinutes = endHour * 60;

  const appointmentsByDay = useMemo(() => {
    const map = new Map();
    weekDays.forEach((d) => map.set(d.iso, []));
    appointments.forEach((appt) => {
      if (map.has(appt.date)) {
        map.get(appt.date).push(appt);
      }
    });
    const laidOut = new Map();
    map.forEach((list, iso) => {
      laidOut.set(iso, layoutDayAppointments(list));
    });
    return laidOut;
  }, [weekDays, appointments]);

  const showNowLineDesktop =
    weekDays.some((d) => d.iso === todayISO) &&
    nowMinutes >= startMinutes &&
    nowMinutes <= endMinutes;

  const nowTopPx = ((nowMinutes - startMinutes) / 60) * HOUR_HEIGHT;

  const getHolidayForIso = (iso) =>
    iso ? holidaysByDate.get(iso.slice(5)) || holidaysByDate.get(iso) || null : null;

  // Día activo para la vista móvil (siempre pertenece a weekDays)
  const mobileDay = useMemo(
    () => weekDays.find((d) => d.iso === selectedDate) || weekDays[0],
    [weekDays, selectedDate]
  );
  const mobileHoliday = mobileDay ? getHolidayForIso(mobileDay.iso) : null;
  const mobileItems = mobileDay ? appointmentsByDay.get(mobileDay.iso) || [] : [];
  const showNowLineMobile =
    mobileDay?.iso === todayISO && nowMinutes >= startMinutes && nowMinutes <= endMinutes;
  const nowTopMobilePx = ((nowMinutes - startMinutes) / 60) * MOBILE_HOUR_HEIGHT;

  const handleCellClick = (day, hour) => {
    const holiday = getHolidayForIso(day.iso);
    if (holiday) {
      onBlockedSlotClick?.(
        `No se pueden agendar citas el ${day.iso} porque es día inhábil (${holiday.reason}).`
      );
      return;
    }
    onSelectEmptySlot({
      date: day.iso,
      startTime: `${String(hour).padStart(2, '0')}:00`,
    });
  };

  return (
    <>
      {/* ==================== VISTA MÓVIL (< md) ==================== */}
      <div className="space-y-3 md:hidden">
        {/* Selector compacto de los 7 días de la semana */}
        <div className="grid grid-cols-7 border border-sand bg-white">
          {weekDays.map((day) => {
            const isSelected = day.iso === mobileDay?.iso;
            const isToday = day.iso === todayISO;
            const holiday = getHolidayForIso(day.iso);
            const dayCount = (appointmentsByDay.get(day.iso) || []).filter(
              (item) => item.appt.status !== 'cancelada'
            ).length;

            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => onSelectDate?.(day.iso)}
                className={`relative flex flex-col items-center justify-center border-r border-sand py-2.5 text-center transition last:border-r-0 ${
                  isSelected
                    ? 'bg-obsidian text-white'
                    : isToday
                      ? 'bg-gold/15 text-obsidian'
                      : 'bg-white text-obsidian'
                }`}
              >
                <span
                  className={`text-[10px] font-medium ${
                    isSelected ? 'text-gold' : 'text-muted'
                  }`}
                >
                  {day.shortName}
                </span>
                <span className="mt-0.5 text-sm font-bold">{day.dayNumber}</span>
                <div className="mt-1 flex h-1.5 items-center gap-0.5">
                  {holiday ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" title={holiday.reason} />
                  ) : dayCount > 0 ? (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-gold' : 'bg-obsidian'
                      }`}
                    />
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {/* Sub-header del día móvil */}
        {mobileDay && (
          <div className="flex items-center justify-between border border-sand bg-white px-3.5 py-2.5">
            <span className="text-xs font-semibold capitalize text-obsidian">
              {formatReadableDate(mobileDay.iso)}
            </span>
            <button
              type="button"
              onClick={() => onJumpToDayGantt(mobileDay.iso)}
              className="inline-flex items-center gap-1 text-xs font-medium text-gold-dark hover:underline"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Ver Gantt
            </button>
          </div>
        )}

        {mobileHoliday && (
          <div
            role="alert"
            className="flex items-center gap-2.5 border-l-4 border-red-600 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            <CalendarOff className="h-4 w-4 shrink-0 text-red-600" />
            <span>Día inhábil: {mobileHoliday.reason}. No se pueden agendar citas hoy.</span>
          </div>
        )}

        {/* Línea de tiempo de 1 día a ancho completo */}
        {mobileDay && (
          <div className="border border-sand bg-white">
            <div className="relative grid grid-cols-[58px_1fr]">
              {/* Columna de horas */}
              <div
                className="relative border-r border-sand bg-white"
                style={{ height: mobileTotalHeight }}
              >
                {hours.map((hour, idx) => (
                  <div
                    key={hour}
                    style={{ top: idx * MOBILE_HOUR_HEIGHT, height: MOBILE_HOUR_HEIGHT }}
                    className="absolute inset-x-0 flex items-start justify-end border-b border-sand/60 pr-2 pt-1.5 text-[11px] font-medium text-muted"
                  >
                    {String(hour).padStart(2, '0')}:00
                  </div>
                ))}

                {showNowLineMobile && (
                  <div
                    style={{ top: nowTopMobilePx }}
                    className="pointer-events-none absolute right-0 z-20 -translate-y-1/2"
                  >
                    <span className="inline-block bg-obsidian px-1.5 py-0.5 text-[9px] font-semibold text-gold">
                      {minutesToHourLabel(nowMinutes)}
                    </span>
                  </div>
                )}
              </div>

              {/* Columna del día activo */}
              <div
                style={{ height: mobileTotalHeight }}
                className={`relative ${mobileHoliday ? 'bg-red-50/25' : 'bg-white'}`}
              >
                {hours.map((hour, idx) => (
                  <button
                    key={hour}
                    type="button"
                    onClick={() => handleCellClick(mobileDay, hour)}
                    style={{ top: idx * MOBILE_HOUR_HEIGHT, height: MOBILE_HOUR_HEIGHT }}
                    className="absolute inset-x-0 border-b border-sand/60 text-left transition hover:bg-gold/5"
                    aria-label={`Agendar el ${mobileDay.iso} a las ${String(hour).padStart(2, '0')}:00`}
                  >
                    <span className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-sand/40" />
                  </button>
                ))}

                {mobileItems.map(({ appt, startMin, endMin, laneIndex, totalLanes }) => {
                  const top = ((startMin - startMinutes) / 60) * MOBILE_HOUR_HEIGHT;
                  const rawHeight = ((endMin - startMin) / 60) * MOBILE_HOUR_HEIGHT;
                  const height = Math.max(rawHeight - 4, 38);
                  const widthPct = 100 / totalLanes;
                  const leftPct = laneIndex * widthPct;

                  const isCancelled = appt.status === 'cancelada';
                  const palette = isCancelled
                    ? CANCELLED_PALETTE
                    : getBarberPalette(appt.barber_id, barbers);

                  return (
                    <button
                      key={appt.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAppointment(appt);
                      }}
                      style={{
                        top: top + 2,
                        height,
                        left: `calc(${leftPct}% + 4px)`,
                        width: `calc(${widthPct}% - 8px)`,
                      }}
                      className={`absolute z-10 flex flex-col justify-between overflow-hidden rounded-md border border-l-[3px] px-2.5 py-1.5 text-left shadow-sm ${palette.bg} ${palette.border} ${
                        isCancelled ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p
                            className={`truncate text-xs font-semibold ${palette.text} ${
                              isCancelled ? 'line-through' : ''
                            }`}
                          >
                            {appt.display_client_name || appt.guest_name || appt.client?.name || 'Cliente'}
                          </p>
                          <span className="shrink-0 text-[10px] font-medium text-obsidian/70">
                            {formatTimeShort(appt.start_time)}–{formatTimeShort(appt.end_time)}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-obsidian/75">
                          {appt.services_summary || appt.service?.name} · {appt.barber?.name}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {showNowLineMobile && (
                <div
                  style={{ top: nowTopMobilePx }}
                  className="pointer-events-none absolute left-[58px] right-0 z-20 flex items-center"
                >
                  <span className="-ml-1 h-2 w-2 rounded-full bg-gold ring-2 ring-white" />
                  <div className="h-[2px] flex-1 bg-gold" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ==================== VISTA ESCRITORIO / TABLET (md+) ==================== */}
      <div className="hidden border border-sand bg-white md:block">
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            {/* Header row: Time label + 7 days */}
            <div className="grid grid-cols-[72px_repeat(7,minmax(0,1fr))] border-b border-sand bg-white">
              <div className="flex items-center justify-center border-r border-sand py-3 text-[11px] font-medium text-muted">
                Hora
              </div>
              {weekDays.map((day) => {
                const isToday = day.iso === todayISO;
                const isSelected = day.iso === selectedDate;
                const holiday = getHolidayForIso(day.iso);

                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => onJumpToDayGantt(day.iso)}
                    title="Ver este día en gráfica de Gantt"
                    className={`flex flex-col items-center justify-center border-r border-sand px-2 py-2.5 text-center transition last:border-r-0 hover:bg-cream/60 ${
                      isToday ? 'bg-gold/15' : isSelected ? 'bg-cream/50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-xs ${
                          isToday ? 'font-semibold text-obsidian' : 'font-medium text-muted'
                        }`}
                      >
                        {day.shortName}
                      </span>
                      <span
                        className={`inline-flex h-6 min-w-6 items-center justify-center px-1 text-xs font-semibold ${
                          isToday ? 'bg-obsidian text-gold' : 'text-obsidian'
                        }`}
                      >
                        {day.dayNumber}
                      </span>
                    </div>
                    {holiday && (
                      <span className="mt-1 inline-flex max-w-full items-center gap-1 truncate bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                        <CalendarOff className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{holiday.reason}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Time Grid Body */}
            <div className="relative grid grid-cols-[72px_repeat(7,minmax(0,1fr))]">
              {/* Left time column */}
              <div
                className="relative border-r border-sand bg-white"
                style={{ height: totalHeight }}
              >
                {hours.map((hour, index) => (
                  <div
                    key={hour}
                    style={{ top: index * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                    className="absolute inset-x-0 flex items-start justify-end border-b border-sand/60 pr-2.5 pt-1.5 text-[11px] font-medium text-muted"
                  >
                    {String(hour).padStart(2, '0')}:00
                  </div>
                ))}

                {showNowLineDesktop && (
                  <div
                    style={{ top: nowTopPx }}
                    className="pointer-events-none absolute right-0 z-20 -translate-y-1/2"
                  >
                    <span className="inline-block bg-obsidian px-2 py-0.5 text-[10px] font-semibold text-gold shadow-sm">
                      {minutesToHourLabel(nowMinutes)}
                    </span>
                  </div>
                )}
              </div>

              {/* 7 Day columns */}
              {weekDays.map((day) => {
                const holiday = getHolidayForIso(day.iso);
                const items = appointmentsByDay.get(day.iso) || [];

                return (
                  <div
                    key={day.iso}
                    style={{ height: totalHeight }}
                    className={`relative border-r border-sand last:border-r-0 ${
                      holiday ? 'bg-red-50/30' : 'bg-white'
                    }`}
                  >
                    {/* Clickable hour slots */}
                    {hours.map((hour, idx) => (
                      <button
                        key={hour}
                        type="button"
                        onClick={() => handleCellClick(day, hour)}
                        style={{ top: idx * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                        className={`group absolute inset-x-0 border-b border-sand/60 text-left transition ${
                          holiday ? 'cursor-not-allowed hover:bg-red-50/60' : 'hover:bg-gold/5'
                        }`}
                        aria-label={`Agendar el ${day.iso} a las ${String(hour).padStart(2, '0')}:00`}
                      >
                        <span className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-sand/40" />
                      </button>
                    ))}

                    {/* Appointment cards */}
                    {items.map(({ appt, startMin, endMin, laneIndex, totalLanes }) => {
                      const top = ((startMin - startMinutes) / 60) * HOUR_HEIGHT;
                      const rawHeight = ((endMin - startMin) / 60) * HOUR_HEIGHT;
                      const height = Math.max(rawHeight - 4, 34);
                      const widthPct = 100 / totalLanes;
                      const leftPct = laneIndex * widthPct;

                      const isCancelled = appt.status === 'cancelada';
                      const palette = isCancelled
                        ? CANCELLED_PALETTE
                        : getBarberPalette(appt.barber_id, barbers);

                      const compact = height < 56;
                      const showFooter = height >= 68;

                      return (
                        <button
                          key={appt.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectAppointment(appt);
                          }}
                          style={{
                            top: top + 2,
                            height,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`,
                          }}
                          className={`group/card absolute z-10 flex flex-col justify-between overflow-hidden rounded-md border border-l-[3px] px-2 py-1.5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:z-20 hover:shadow-md ${palette.bg} ${palette.border} ${
                            isCancelled ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-start justify-between gap-1">
                              <p
                                className={`truncate text-xs font-semibold leading-tight ${palette.text} ${
                                  isCancelled ? 'line-through' : ''
                                }`}
                              >
                                {appt.display_client_name || appt.guest_name || appt.client?.name || 'Cliente'}
                              </p>
                              {!compact && (
                                <Scissors className={`mt-0.5 h-3 w-3 shrink-0 ${palette.link}`} />
                              )}
                            </div>

                            <p className="mt-0.5 truncate text-[11px] leading-tight text-obsidian/70">
                              {formatTimeShort(appt.start_time)} – {formatTimeShort(appt.end_time)}
                              {!compact && (appt.services_summary || appt.service?.name)
                                ? ` · ${appt.services_summary || appt.service?.name}`
                                : ''}
                            </p>
                          </div>

                          {showFooter && (
                            <div className="mt-1 flex items-center justify-between gap-1 pt-1">
                              <div className="flex min-w-0 items-center gap-1.5">
                                {appt.barber?.photo_url ? (
                                  <img
                                    src={appt.barber.photo_url}
                                    alt={appt.barber.name}
                                    className="h-5 w-5 shrink-0 rounded-full border border-white object-cover object-top"
                                  />
                                ) : (
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-obsidian text-[9px] font-semibold text-gold">
                                    {getInitials(appt.barber?.name)}
                                  </span>
                                )}
                                <span className="truncate text-[10px] font-medium text-obsidian/75">
                                  {appt.barber?.name}
                                </span>
                              </div>

                              {totalLanes === 1 && (
                                <span
                                  className={`shrink-0 text-[10px] font-semibold underline decoration-current/50 ${palette.link}`}
                                >
                                  Ver detalles
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}

              {/* Current time indicator line across all 7 columns */}
              {showNowLineDesktop && (
                <div
                  style={{ top: nowTopPx }}
                  className="pointer-events-none absolute left-[72px] right-0 z-20 flex items-center"
                >
                  <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-white" />
                  <div className="h-[2px] flex-1 bg-gold" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
