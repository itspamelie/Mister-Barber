import { useEffect, useMemo, useState } from 'react';
import { CalendarOff, Clock, Plus } from 'lucide-react';
import {
  CANCELLED_PALETTE,
  computeHourBounds,
  getBarberPalette,
  minutesToHourLabel,
  parseISODate,
  timeToMinutes,
} from './agendaUtils';
import {
  APPOINTMENT_STATUS_META,
  formatTimeShort,
  getInitials,
  getTodayISO,
} from '../../utils/formatters';

const HATCH_STYLE = {
  backgroundImage:
    'repeating-linear-gradient(135deg, rgba(107,114,128,0.08) 0px, rgba(107,114,128,0.08) 6px, transparent 6px, transparent 12px)',
};

export function DailyGanttView({
  selectedDate,
  barbers,
  visibleBarbers,
  appointments,
  holiday,
  onSelectAppointment,
  onSelectEmptySlot,
  onBlockedSlotClick,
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

  const dayOfWeek = useMemo(() => parseISODate(selectedDate).getDay(), [selectedDate]);

  const dayAppointments = useMemo(
    () => appointments.filter((a) => a.date === selectedDate),
    [appointments, selectedDate]
  );

  const { startHour, endHour } = useMemo(
    () => computeHourBounds(visibleBarbers, dayAppointments),
    [visibleBarbers, dayAppointments]
  );

  const hours = useMemo(() => {
    const list = [];
    for (let h = startHour; h < endHour; h++) {
      list.push(h);
    }
    return list;
  }, [startHour, endHour]);

  const startMin = startHour * 60;
  const endMin = endHour * 60;
  const totalMinutes = endMin - startMin;

  const showNowLine =
    selectedDate === todayISO && nowMinutes >= startMin && nowMinutes <= endMin;
  const nowLeftPct = ((nowMinutes - startMin) / totalMinutes) * 100;

  const appointmentsByBarber = useMemo(() => {
    const map = new Map();
    visibleBarbers.forEach((b) => map.set(b.id, []));
    dayAppointments.forEach((appt) => {
      if (!map.has(appt.barber_id)) {
        map.set(appt.barber_id, []);
      }
      map.get(appt.barber_id).push(appt);
    });
    map.forEach((list) => list.sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)));
    return map;
  }, [visibleBarbers, dayAppointments]);

  const handleTrackCellClick = (barber, hour, withinShift, isWorking) => {
    if (holiday) {
      onBlockedSlotClick?.(
        `No se pueden agendar citas el ${selectedDate} porque es día inhábil (${holiday.reason}).`
      );
      return;
    }
    if (!isWorking) {
      onBlockedSlotClick?.(`${barber.name} no labora en la fecha seleccionada (${selectedDate}).`);
      return;
    }
    if (!withinShift) {
      onBlockedSlotClick?.(
        `Las ${String(hour).padStart(2, '0')}:00 están fuera del horario laboral de ${barber.name}.`
      );
      return;
    }
    onSelectEmptySlot({
      barberId: barber.id,
      date: selectedDate,
      startTime: `${String(hour).padStart(2, '0')}:00`,
    });
  };

  return (
    <div className="space-y-4">
      {holiday && (
        <div
          role="alert"
          className="flex items-center gap-3 border-l-4 border-red-600 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <CalendarOff className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Día inhábil: {holiday.reason}</p>
            <p className="text-xs text-red-800">
              No se permiten citas nuevas en esta fecha según el calendario de días inhábiles.
            </p>
          </div>
        </div>
      )}

      {visibleBarbers.length === 0 ? (
        <div className="border border-sand bg-white p-10 text-center text-sm text-muted">
          Selecciona al menos un barbero en el filtro para ver su gráfica de Gantt.
        </div>
      ) : (
        <>
          {/* ==================== GANTT MÓVIL (< md) ==================== */}
          <div className="space-y-3 md:hidden">
            {visibleBarbers.map((barber) => {
              const palette = getBarberPalette(barber.id, barbers);
              const schedule = (barber.schedules || []).find(
                (s) => Number(s.day_of_week) === dayOfWeek
              );
              const isWorking =
                !holiday &&
                barber.is_active &&
                Boolean(schedule?.is_working_day && schedule?.start_time && schedule?.end_time);

              const workStartMin = isWorking ? timeToMinutes(schedule.start_time) : endMin;
              const workEndMin = isWorking ? timeToMinutes(schedule.end_time) : startMin;

              const preOffPct = isWorking
                ? Math.max(0, ((workStartMin - startMin) / totalMinutes) * 100)
                : 100;
              const postOffStartPct = isWorking
                ? Math.min(100, Math.max(0, ((workEndMin - startMin) / totalMinutes) * 100))
                : 100;
              const postOffWidthPct = isWorking ? Math.max(0, 100 - postOffStartPct) : 0;

              const barberAppts = appointmentsByBarber.get(barber.id) || [];
              const activeCount = barberAppts.filter((a) => a.status !== 'cancelada').length;

              return (
                <div key={barber.id} className="border border-sand bg-white p-4">
                  {/* Cabecera del barbero */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative shrink-0">
                        {barber.photo_url ? (
                          <img
                            src={barber.photo_url}
                            alt={barber.name}
                            className="h-10 w-10 rounded-full border border-sand object-cover object-top"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-obsidian text-xs font-semibold text-gold">
                            {getInitials(barber.name)}
                          </div>
                        )}
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${palette.dot}`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-obsidian">
                          {barber.name}
                        </p>
                        <p className="flex items-center gap-1 text-xs text-muted">
                          <Clock className="h-3 w-3 text-gold-dark" />
                          {isWorking
                            ? `${formatTimeShort(schedule.start_time)} – ${formatTimeShort(schedule.end_time)}`
                            : holiday
                              ? 'Inhábil'
                              : 'Descanso'}
                          {' · '}
                          <span className="font-medium text-gold-dark">{activeCount} citas</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (holiday) {
                          onBlockedSlotClick?.(
                            `No se pueden agendar citas el ${selectedDate} porque es día inhábil (${holiday.reason}).`
                          );
                          return;
                        }
                        if (!isWorking) {
                          onBlockedSlotClick?.(
                            `${barber.name} no labora en la fecha seleccionada (${selectedDate}).`
                          );
                          return;
                        }
                        onSelectEmptySlot({ barberId: barber.id, date: selectedDate });
                      }}
                      className="btn-secondary shrink-0 px-2.5 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agendar
                    </button>
                  </div>

                  {/* Barra visual Gantt proporcional del día */}
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[10px] font-medium text-muted">
                      <span>{String(startHour).padStart(2, '0')}:00</span>
                      <span>
                        {String(Math.floor((startHour + endHour) / 2)).padStart(2, '0')}:00
                      </span>
                      <span>{String(endHour).padStart(2, '0')}:00</span>
                    </div>
                    <div className="relative h-7 w-full overflow-hidden border border-sand bg-white">
                      {preOffPct > 0 && (
                        <div
                          style={{ ...HATCH_STYLE, left: 0, width: `${preOffPct}%` }}
                          className="absolute inset-y-0 bg-cream/70"
                        />
                      )}
                      {postOffWidthPct > 0 && (
                        <div
                          style={{
                            ...HATCH_STYLE,
                            left: `${postOffStartPct}%`,
                            width: `${postOffWidthPct}%`,
                          }}
                          className="absolute inset-y-0 bg-cream/70"
                        />
                      )}
                      {showNowLine && (
                        <div
                          style={{ left: `${nowLeftPct}%` }}
                          className="pointer-events-none absolute inset-y-0 z-20 w-[2px] bg-gold"
                        />
                      )}
                      {barberAppts.map((appt) => {
                        const apptStart = Math.max(timeToMinutes(appt.start_time), startMin);
                        const apptEnd = Math.min(
                          Math.max(timeToMinutes(appt.end_time), apptStart + 15),
                          endMin
                        );
                        if (apptEnd <= apptStart) return null;
                        const leftPct = ((apptStart - startMin) / totalMinutes) * 100;
                        const widthPct = ((apptEnd - apptStart) / totalMinutes) * 100;
                        const isCancelled = appt.status === 'cancelada';
                        const barPalette = isCancelled ? CANCELLED_PALETTE : palette;

                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={() => onSelectAppointment(appt)}
                            style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, 3)}%` }}
                            className={`absolute bottom-1 top-1 z-10 rounded-sm ${barPalette.bar} ${
                              isCancelled ? 'opacity-45' : ''
                            }`}
                            title={`${appt.display_client_name || appt.client?.name} (${formatTimeShort(appt.start_time)}–${formatTimeShort(appt.end_time)})`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Tarjetas legibles de las citas de este barbero */}
                  {barberAppts.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {barberAppts.map((appt) => {
                        const isCancelled = appt.status === 'cancelada';
                        const barPalette = isCancelled ? CANCELLED_PALETTE : palette;
                        const statusMeta = APPOINTMENT_STATUS_META[appt.status];

                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={() => onSelectAppointment(appt)}
                            className={`flex w-full items-center justify-between gap-2 rounded-md border border-l-[3px] px-3 py-2 text-left ${barPalette.bg} ${barPalette.border} ${
                              isCancelled ? 'opacity-65' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`truncate text-xs font-semibold ${barPalette.text} ${
                                  isCancelled ? 'line-through' : ''
                                }`}
                              >
                                {appt.display_client_name || appt.guest_name || appt.client?.name || 'Cliente'}
                              </p>
                              <p className="truncate text-[11px] text-obsidian/75">
                                {formatTimeShort(appt.start_time)} –{' '}
                                {formatTimeShort(appt.end_time)} ·{' '}
                                {appt.services_summary || appt.service?.name}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 border px-2 py-0.5 text-[10px] font-medium ${
                                statusMeta?.badgeClass || 'border-sand bg-white text-obsidian'
                              }`}
                            >
                              {statusMeta?.label || appt.status}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-2.5 text-xs text-muted">
                      {isWorking ? 'Sin citas agendadas para este día.' : 'No disponible este día.'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* ==================== GANTT ESCRITORIO / TABLET (md+) ==================== */}
          <div className="hidden border border-sand bg-white md:block">
            <div className="overflow-x-auto">
              <div className="min-w-[880px]">
                {/* Gantt X-Axis Header */}
                <div className="grid grid-cols-[220px_1fr] border-b border-sand bg-white">
                  <div className="flex items-center justify-between border-r border-sand px-4 py-3 text-xs font-semibold text-obsidian">
                    <span>Barbero</span>
                    <span className="text-[11px] font-normal text-muted">Turno</span>
                  </div>

                  <div className="relative">
                    <div
                      className="grid"
                      style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}
                    >
                      {hours.map((hour) => (
                        <div
                          key={hour}
                          className="border-r border-sand px-2 py-3 text-xs font-medium text-muted last:border-r-0"
                        >
                          {String(hour).padStart(2, '0')}:00
                        </div>
                      ))}
                    </div>

                    {showNowLine && (
                      <div
                        style={{ left: `${nowLeftPct}%` }}
                        className="pointer-events-none absolute bottom-0 z-20 -translate-x-1/2"
                      >
                        <span className="inline-block bg-obsidian px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                          {minutesToHourLabel(nowMinutes)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Gantt Rows */}
                <div className="divide-y divide-sand">
                  {visibleBarbers.map((barber) => {
                    const palette = getBarberPalette(barber.id, barbers);
                    const schedule = (barber.schedules || []).find(
                      (s) => Number(s.day_of_week) === dayOfWeek
                    );
                    const isWorking =
                      !holiday &&
                      barber.is_active &&
                      Boolean(
                        schedule?.is_working_day && schedule?.start_time && schedule?.end_time
                      );

                    const workStartMin = isWorking ? timeToMinutes(schedule.start_time) : endMin;
                    const workEndMin = isWorking ? timeToMinutes(schedule.end_time) : startMin;

                    const preOffPct = isWorking
                      ? Math.max(0, ((workStartMin - startMin) / totalMinutes) * 100)
                      : 100;
                    const postOffStartPct = isWorking
                      ? Math.min(100, Math.max(0, ((workEndMin - startMin) / totalMinutes) * 100))
                      : 100;
                    const postOffWidthPct = isWorking ? Math.max(0, 100 - postOffStartPct) : 0;

                    const barberAppts = appointmentsByBarber.get(barber.id) || [];
                    const activeCount = barberAppts.filter((a) => a.status !== 'cancelada').length;

                    return (
                      <div key={barber.id} className="grid grid-cols-[220px_1fr] items-stretch">
                        {/* Barber Row Label */}
                        <div className="flex items-center gap-3 border-r border-sand bg-white px-4 py-4">
                          <div className="relative shrink-0">
                            {barber.photo_url ? (
                              <img
                                src={barber.photo_url}
                                alt={barber.name}
                                className="h-10 w-10 rounded-full border border-sand object-cover object-top"
                              />
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-obsidian text-xs font-semibold text-gold">
                                {getInitials(barber.name)}
                              </div>
                            )}
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${palette.dot}`}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-obsidian">
                              {barber.name}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
                              <Clock className="h-3 w-3 text-gold-dark" />
                              {isWorking
                                ? `${formatTimeShort(schedule.start_time)} – ${formatTimeShort(schedule.end_time)}`
                                : holiday
                                  ? 'Inhábil'
                                  : 'Descanso'}
                            </p>
                            <p className="mt-0.5 text-[11px] font-medium text-gold-dark">
                              {activeCount} {activeCount === 1 ? 'cita activa' : 'citas activas'}
                            </p>
                          </div>
                        </div>

                        {/* Gantt Timeline Track */}
                        <div className="relative min-h-[88px] bg-white">
                          {/* Clickable hour cells */}
                          <div
                            className="absolute inset-0 grid"
                            style={{
                              gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))`,
                            }}
                          >
                            {hours.map((hour) => {
                              const cellStartMin = hour * 60;
                              const withinShift =
                                isWorking &&
                                cellStartMin >= workStartMin &&
                                cellStartMin < workEndMin;

                              return (
                                <button
                                  key={hour}
                                  type="button"
                                  onClick={() =>
                                    handleTrackCellClick(barber, hour, withinShift, isWorking)
                                  }
                                  title={
                                    withinShift
                                      ? `Agendar con ${barber.name} a las ${String(hour).padStart(2, '0')}:00`
                                      : holiday
                                        ? `Día inhábil: ${holiday.reason}`
                                        : 'Fuera de horario laboral'
                                  }
                                  className={`group/cell relative border-r border-sand last:border-r-0 ${
                                    withinShift
                                      ? 'hover:bg-gold/10'
                                      : 'cursor-not-allowed hover:bg-red-50/40'
                                  }`}
                                >
                                  <span className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-sand/50" />
                                  {withinShift && (
                                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover/cell:opacity-100">
                                      <Plus className="h-3.5 w-3.5 text-gold-dark" />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {/* Non-working shift shading */}
                          {preOffPct > 0 && (
                            <div
                              style={{ ...HATCH_STYLE, left: 0, width: `${preOffPct}%` }}
                              className="pointer-events-none absolute inset-y-0 bg-cream/60"
                            />
                          )}
                          {postOffWidthPct > 0 && (
                            <div
                              style={{
                                ...HATCH_STYLE,
                                left: `${postOffStartPct}%`,
                                width: `${postOffWidthPct}%`,
                              }}
                              className="pointer-events-none absolute inset-y-0 bg-cream/60"
                            />
                          )}

                          {/* Vertical current-time indicator */}
                          {showNowLine && (
                            <div
                              style={{ left: `${nowLeftPct}%` }}
                              className="pointer-events-none absolute inset-y-0 z-20 w-[2px] bg-gold"
                            />
                          )}

                          {/* Horizontal Gantt Appointment Bars */}
                          {barberAppts.map((appt) => {
                            const apptStart = timeToMinutes(appt.start_time);
                            const apptEnd = Math.max(
                              timeToMinutes(appt.end_time),
                              apptStart + 15
                            );
                            const clampedStart = Math.max(apptStart, startMin);
                            const clampedEnd = Math.min(apptEnd, endMin);

                            if (clampedEnd <= clampedStart) return null;

                            const leftPct = ((clampedStart - startMin) / totalMinutes) * 100;
                            const widthPct = ((clampedEnd - clampedStart) / totalMinutes) * 100;

                            const isCancelled = appt.status === 'cancelada';
                            const barPalette = isCancelled ? CANCELLED_PALETTE : palette;
                            const statusMeta = APPOINTMENT_STATUS_META[appt.status];

                            return (
                              <button
                                key={appt.id}
                                type="button"
                                onClick={() => onSelectAppointment(appt)}
                                style={{
                                  left: `calc(${leftPct}% + 2px)`,
                                  width: `calc(${widthPct}% - 4px)`,
                                }}
                                title={`${appt.display_client_name || appt.client?.name} · ${appt.services_summary || appt.service?.name} (${formatTimeShort(appt.start_time)} – ${formatTimeShort(appt.end_time)}) · ${statusMeta?.label || appt.status}`}
                                className={`absolute bottom-2.5 top-2.5 z-10 flex flex-col justify-center overflow-hidden rounded-md border border-l-[4px] px-2.5 py-1.5 text-left shadow-sm transition hover:z-30 hover:shadow-md ${barPalette.bg} ${barPalette.border} ${
                                  isCancelled ? 'opacity-60' : ''
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span
                                    className={`truncate text-xs font-semibold ${barPalette.text} ${
                                      isCancelled ? 'line-through' : ''
                                    }`}
                                  >
                                    {appt.display_client_name || appt.guest_name || appt.client?.name || 'Cliente'}
                                  </span>
                                  <span
                                    className={`h-2 w-2 shrink-0 rounded-full ${
                                      appt.status === 'completada'
                                        ? 'bg-emerald-600'
                                        : appt.status === 'pendiente'
                                          ? 'bg-amber-500'
                                          : appt.status === 'cancelada'
                                            ? 'bg-slate-400'
                                            : barPalette.dot
                                    }`}
                                  />
                                </div>

                                <p className="mt-0.5 truncate text-[11px] text-obsidian/75">
                                  {formatTimeShort(appt.start_time)}–
                                  {formatTimeShort(appt.end_time)}
                                  {appt.services_summary || appt.service?.name
                                    ? ` · ${appt.services_summary || appt.service?.name}`
                                    : ''}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
