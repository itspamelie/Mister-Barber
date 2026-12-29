import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { AppointmentModal } from '../components/AppointmentModal';
import { MiniCalendar } from '../components/agenda/MiniCalendar';
import { WeeklyCalendarView } from '../components/agenda/WeeklyCalendarView';
import { DailyGanttView } from '../components/agenda/DailyGanttView';
import { AppointmentDetailModal } from '../components/agenda/AppointmentDetailModal';
import {
  formatWeekRangeLabel,
  getBarberPalette,
  getWeekDays,
} from '../components/agenda/agendaUtils';
import {
  APPOINTMENT_STATUS_META,
  findHolidayForDate,
  formatReadableDate,
  getHolidayMonthDayKey,
  getInitials,
  getTodayISO,
  shiftDateISO,
} from '../utils/formatters';

export function AgendaPage() {
  const { user, isBarbero } = useAuth();
  const feedbackRef = useRef(null);

  const [viewMode, setViewMode] = useState('week'); // 'week' | 'day'
  const [selectedDate, setSelectedDate] = useState(getTodayISO);
  const [selectedBarberIds, setSelectedBarberIds] = useState(() =>
    user?.barber?.id ? [user.barber.id] : []
  );
  const barbersInitializedRef = useRef(Boolean(user?.barber?.id));
  const servicesLoadedRef = useRef(false);
  const allBarbersLoadedRef = useRef(!isBarbero);
  const [selectedStatus, setSelectedStatus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [appointments, setAppointments] = useState([]);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [barbers, setBarbers] = useState(() =>
    isBarbero && user?.barber ? [user.barber] : []
  );
  const [services, setServices] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Booking / editing modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState(null);
  const [slotPreset, setSlotPreset] = useState({ date: '', barberId: '', startTime: '' });

  // Detail modal
  const [detailAppointment, setDetailAppointment] = useState(null);

  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const weekFrom = weekDays[0]?.iso;
  const weekTo = weekDays[6]?.iso;

  const loadAgendaCatalogs = useCallback(async () => {
    try {
      // Para barberos usamos directamente su perfil ya cargado en sesión (ahorra GET /barbers).
      // /services se carga bajo demanda solo al abrir el modal de nueva/editar cita.
      if (isBarbero && user?.barber) {
        setBarbers([user.barber]);
        if (!barbersInitializedRef.current) {
          setSelectedBarberIds([user.barber.id]);
          barbersInitializedRef.current = true;
        }
        const holidaysRes = await api.get('/holidays');
        setHolidays(holidaysRes.data || []);
        return;
      }

      const [barbersRes, holidaysRes] = await Promise.all([
        api.get('/barbers'),
        api.get('/holidays'),
      ]);
      const loadedBarbers = barbersRes.data || [];
      setBarbers(loadedBarbers);
      setHolidays(holidaysRes.data || []);

      if (!barbersInitializedRef.current && loadedBarbers.length > 0) {
        if (user?.barber?.id) {
          // Tanto barberos como la administradora (Angélica) ven por defecto sus propias citas
          setSelectedBarberIds([user.barber.id]);
        } else {
          // La recepcionista (sin perfil de barbero) ve por defecto las citas de todo el equipo
          setSelectedBarberIds(loadedBarbers.filter((b) => b.is_active).map((b) => b.id));
        }
        barbersInitializedRef.current = true;
      }
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    }
  }, [isBarbero, user?.barber]);

  const ensureServicesLoaded = useCallback(async () => {
    const tasks = [];

    if (!servicesLoadedRef.current) {
      servicesLoadedRef.current = true;
      tasks.push(
        api
          .get('/services')
          .then((res) => setServices(res.data || []))
          .catch(() => {
            servicesLoadedRef.current = false;
          })
      );
    }

    // Los barberos pueden agendar citas a sus compañeros (sin ver las citas de los demás),
    // así que al abrir el modal cargamos el listado completo de barberos bajo demanda.
    if (isBarbero && !allBarbersLoadedRef.current) {
      allBarbersLoadedRef.current = true;
      tasks.push(
        api
          .get('/barbers')
          .then((res) => setBarbers(res.data || []))
          .catch(() => {
            allBarbersLoadedRef.current = false;
          })
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }, [isBarbero]);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const query =
        viewMode === 'week'
          ? {
              date_from: weekFrom,
              date_to: weekTo,
              status: selectedStatus || undefined,
            }
          : {
              date: selectedDate,
              status: selectedStatus || undefined,
            };

      const res = await api.get('/appointments', query);
      setAppointments(res.data || []);
      setHasLoadedOnce(true);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [viewMode, weekFrom, weekTo, selectedDate, selectedStatus]);

  useEffect(() => {
    loadAgendaCatalogs();
  }, [loadAgendaCatalogs]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const showAlert = useCallback((type, message) => {
    setFeedback({ type, message });
    setTimeout(() => {
      feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  }, []);

  const holidaysByDate = useMemo(() => {
    const map = new Map();
    holidays.forEach((h) => {
      const md = getHolidayMonthDayKey(h);
      if (md) map.set(md, h);
      if (h.date) map.set(h.date, h);
    });
    return map;
  }, [holidays]);

  const holidayDateSet = useMemo(() => {
    const set = new Set();
    holidays.forEach((h) => {
      const md = getHolidayMonthDayKey(h);
      if (md) set.add(md);
    });
    return set;
  }, [holidays]);

  const visibleBarbers = useMemo(() => {
    if (isBarbero && user?.barber?.id) {
      return barbers.filter((b) => Number(b.id) === Number(user.barber.id));
    }
    if (selectedBarberIds.length === 0) return [];
    const selectedSet = new Set(selectedBarberIds.map(Number));
    return barbers.filter((b) => selectedSet.has(Number(b.id)));
  }, [barbers, selectedBarberIds, isBarbero, user]);

  const filteredAppointments = useMemo(() => {
    const allowedBarbers = new Set(visibleBarbers.map((b) => Number(b.id)));
    const q = searchQuery.trim().toLowerCase();

    return appointments.filter((appt) => {
      if (!isBarbero && !allowedBarbers.has(Number(appt.barber_id))) {
        return false;
      }
      if (!q) return true;
      return (
        (appt.display_client_name || appt.guest_name || appt.client?.name || '').toLowerCase().includes(q) ||
        (appt.client?.phone || '').toLowerCase().includes(q) ||
        (appt.services_summary || appt.service?.name || '').toLowerCase().includes(q) ||
        (appt.barber?.name || '').toLowerCase().includes(q)
      );
    });
  }, [appointments, visibleBarbers, searchQuery, isBarbero]);

  const toggleBarberSelection = (barberId) => {
    if (isBarbero) return;
    setSelectedBarberIds((prev) =>
      prev.includes(barberId) ? prev.filter((id) => id !== barberId) : [...prev, barberId]
    );
  };

  const selectAllBarbers = () => {
    if (isBarbero) return;
    setSelectedBarberIds(barbers.filter((b) => b.is_active).map((b) => b.id));
  };

  const handleNavigateRange = (direction) => {
    const step = viewMode === 'week' ? 7 * direction : direction;
    setSelectedDate((d) => shiftDateISO(d, step));
  };

  const openNewAppointment = (preset = {}) => {
    setFeedback({ type: '', message: '' });
    setEditingAppointment(null);
    setSlotPreset({
      date: preset.date || selectedDate,
      barberId: preset.barberId || '',
      startTime: preset.startTime || '',
    });
    ensureServicesLoaded();
    setModalOpen(true);
  };

  const handleStatusChange = async (appointment, newStatus) => {
    setFeedback({ type: '', message: '' });
    try {
      if (newStatus === 'cancelada') {
        await api.patch(`/appointments/${appointment.id}/cancel`);
      } else {
        await api.patch(`/appointments/${appointment.id}`, { status: newStatus });
      }
      showAlert(
        'success',
        newStatus === 'cancelada'
          ? 'Cita cancelada y horario liberado.'
          : `Cita marcada como ${APPOINTMENT_STATUS_META[newStatus]?.label?.toLowerCase()}.`
      );
      loadAppointments();
      window.dispatchEvent(new Event('mb:notifications-refresh'));
    } catch (err) {
      showAlert('error', extractErrorMessage(err));
    }
  };

  const stats = useMemo(() => {
    const active = filteredAppointments.filter((a) => a.status !== 'cancelada').length;
    const completed = filteredAppointments.filter((a) => a.status === 'completada').length;
    const cancelled = filteredAppointments.filter((a) => a.status === 'cancelada').length;
    return { total: filteredAppointments.length, active, completed, cancelled };
  }, [filteredAppointments]);

  const rangeTitle =
    viewMode === 'week' ? formatWeekRangeLabel(weekDays) : formatReadableDate(selectedDate);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Botón Nueva cita a todo lo ancho solo en dispositivos móviles */}
      <button
        type="button"
        onClick={() => openNewAppointment()}
        className="btn-gold w-full py-3 md:hidden"
      >
        <Plus className="h-4 w-4" />
        Nueva cita
      </button>

      {/* Page Title + View Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">
            {isBarbero ? 'Mi Agenda' : 'Agenda de Citas'}
          </h1>
         
        </div>

        {/* View Switcher + Nueva cita (escritorio/tablet) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="grid w-full grid-cols-2 border border-sand bg-white p-1 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium transition ${
                viewMode === 'week'
                  ? 'bg-obsidian text-gold shadow-sm'
                  : 'text-muted hover:text-obsidian'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Semanal
            </button>
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium transition ${
                viewMode === 'day'
                  ? 'bg-obsidian text-gold shadow-sm'
                  : 'text-muted hover:text-obsidian'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Diaria (Gantt)
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewAppointment()}
            className="btn-gold hidden md:inline-flex"
          >
            <Plus className="h-4 w-4" />
            Nueva cita
          </button>
        </div>
      </div>

      {/* Feedback alert */}
      {feedback.message && (
        <div
          ref={feedbackRef}
          role="alert"
          className={`flex items-start justify-between gap-3 border-l-4 px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-600 bg-red-50 font-medium text-red-800'
              : 'border-emerald-600 bg-emerald-50 text-emerald-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'error' && (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ type: '', message: '' })}
            className="shrink-0 text-xs font-semibold underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Main Split Layout: Mini-calendar & Filters (Left) + Calendar/Gantt (Right) */}
      <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Left panel */}
        <aside className={`${mobileFiltersOpen ? 'block' : 'hidden'} space-y-4 lg:block`}>
          <MiniCalendar
            selectedDate={selectedDate}
            onSelectDate={(iso) => setSelectedDate(iso)}
            holidayDates={holidayDateSet}
            viewMode={viewMode}
          />

          {/* Barber filters */}
          {!isBarbero && (
            <div className="border border-sand bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-obsidian">
                  Barberos
                </span>
                <button
                  type="button"
                  onClick={selectAllBarbers}
                  className="text-[11px] font-medium text-gold-dark hover:underline"
                >
                  Todos
                </button>
              </div>
              <div className="space-y-2.5">
                {barbers
                  .filter((b) => b.is_active)
                  .map((barber) => {
                    const palette = getBarberPalette(barber.id, barbers);
                    const checked = selectedBarberIds.includes(barber.id);
                    return (
                      <label
                        key={barber.id}
                        className="flex cursor-pointer items-center justify-between gap-2 text-sm text-obsidian"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${palette.dot}`} />
                          {barber.photo_url ? (
                            <img
                              src={barber.photo_url}
                              alt={barber.name}
                              className="h-6 w-6 shrink-0 rounded-full border border-sand object-cover object-top"
                            />
                          ) : (
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-obsidian text-[10px] font-semibold text-gold">
                              {getInitials(barber.name)}
                            </span>
                          )}
                          <span className="truncate text-xs font-medium">{barber.name}</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBarberSelection(barber.id)}
                          className="h-4 w-4 shrink-0 accent-obsidian"
                        />
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Status filter */}
          <div className="border border-sand bg-white p-4">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-obsidian">
              Estado
            </p>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="input-field py-2 text-xs"
            >
              <option value="">Todos los estados</option>
              <option value="confirmada">Confirmadas</option>
              <option value="pendiente">Pendientes</option>
              <option value="completada">Completadas</option>
              <option value="cancelada">Canceladas</option>
            </select>

           
          </div>
        </aside>

        {/* Right main calendar / Gantt canvas */}
        <div className="min-w-0 space-y-4">
          {/* Top toolbar */}
          <div className="flex flex-col gap-3 border border-sand bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={`inline-flex h-9 items-center gap-1.5 border px-2.5 text-xs font-medium transition lg:hidden ${
                  mobileFiltersOpen
                    ? 'border-obsidian bg-obsidian text-gold'
                    : 'border-sand bg-white text-obsidian hover:border-obsidian'
                }`}
                title="Mostrar calendario y filtros"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filtros</span>
              </button>

              <button
                type="button"
                onClick={() => handleNavigateRange(-1)}
                className="flex h-9 w-9 items-center justify-center border border-sand bg-white text-obsidian transition hover:border-obsidian"
                aria-label="Anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setSelectedDate(getTodayISO())}
                className="h-9 border border-sand bg-white px-3 text-xs font-medium text-obsidian transition hover:border-obsidian"
              >
                Hoy
              </button>

              <button
                type="button"
                onClick={() => handleNavigateRange(1)}
                className="flex h-9 w-9 items-center justify-center border border-sand bg-white text-obsidian transition hover:border-obsidian"
                aria-label="Siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <span className="ml-1 text-sm font-semibold capitalize text-obsidian">
                {rangeTitle}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {/* Search input */}
              <div className="relative flex-1 sm:w-56 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar cliente o servicio..."
                  className="input-field py-2 pl-8 text-xs"
                />
              </div>

              {/* Barber avatar stack */}
              {!isBarbero && visibleBarbers.length > 0 && (
                <div className="hidden items-center -space-x-2 md:flex">
                  {visibleBarbers.slice(0, 5).map((b) =>
                    b.photo_url ? (
                      <img
                        key={b.id}
                        src={b.photo_url}
                        alt={b.name}
                        title={b.name}
                        className="h-8 w-8 rounded-full border-2 border-white object-cover object-top shadow-sm"
                      />
                    ) : (
                      <span
                        key={b.id}
                        title={b.name}
                        className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-obsidian text-[10px] font-semibold text-gold shadow-sm"
                      >
                        {getInitials(b.name)}
                      </span>
                    )
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Calendar / Gantt content */}
          {loading && !hasLoadedOnce ? (
            <div className="border border-sand bg-white p-14 text-center text-sm text-muted">
              Cargando citas...
            </div>
          ) : viewMode === 'week' ? (
            <div className={loading ? 'opacity-70 transition-opacity' : ''}>
            <WeeklyCalendarView
              weekDays={weekDays}
              appointments={filteredAppointments}
              barbers={barbers}
              holidaysByDate={holidaysByDate}
              selectedDate={selectedDate}
              onSelectDate={(iso) => setSelectedDate(iso)}
              onSelectAppointment={(appt) => setDetailAppointment(appt)}
              onSelectEmptySlot={(preset) => openNewAppointment(preset)}
              onBlockedSlotClick={(reason) => showAlert('error', reason)}
              onJumpToDayGantt={(iso) => {
                setSelectedDate(iso);
                setViewMode('day');
              }}
            />
            </div>
          ) : (
            <div className={loading ? 'opacity-70 transition-opacity' : ''}>
            <DailyGanttView
              selectedDate={selectedDate}
              barbers={barbers}
              visibleBarbers={visibleBarbers}
              appointments={filteredAppointments}
              holiday={findHolidayForDate(holidays, selectedDate)}
              onSelectAppointment={(appt) => setDetailAppointment(appt)}
              onSelectEmptySlot={(preset) => openNewAppointment(preset)}
              onBlockedSlotClick={(reason) => showAlert('error', reason)}
            />
            </div>
          )}
        </div>
      </div>

      {/* Appointment Detail Modal */}
      <AppointmentDetailModal
        appointment={detailAppointment}
        open={Boolean(detailAppointment)}
        onClose={() => setDetailAppointment(null)}
        onEdit={(appt) => {
          setEditingAppointment(appt);
          ensureServicesLoaded();
          setModalOpen(true);
        }}
        onStatusChange={handleStatusChange}
      />

      {/* Create / Edit Appointment Modal */}
      <AppointmentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={(savedAppt) => {
          const bookedForOther =
            isBarbero &&
            savedAppt?.barber_id &&
            Number(savedAppt.barber_id) !== Number(user?.barber?.id);

          showAlert(
            'success',
            editingAppointment
              ? 'Cita actualizada correctamente.'
              : bookedForOther
                ? `Cita agendada correctamente para ${savedAppt.barber?.name || 'tu compañero'}.`
                : 'Cita agendada correctamente.'
          );
          loadAppointments();
          window.dispatchEvent(new Event('mb:notifications-refresh'));
        }}
        appointment={editingAppointment}
        defaultDate={slotPreset.date || selectedDate}
        defaultBarberId={slotPreset.barberId}
        defaultStartTime={slotPreset.startTime}
        barbers={barbers}
        services={services}
        holidays={holidays}
      />
    </div>
  );
}
