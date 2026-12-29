import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Clock,
  DollarSign,
  Download,
  Image as ImageIcon,
  Scissors,
  Share2,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  formatCurrency,
  formatReadableDate,
  getTodayISO,
} from '../utils/formatters';
import { POSTER_TEMPLATES, renderAvailabilityPoster } from '../utils/availabilityPoster';

function formatShortDayLabel(dateISO) {
  if (!dateISO) return '';
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(dt)
    .replace(/\./g, '');
}

export function BarberStatsPage() {
  const { user, isAdmin } = useAuth();
  const canvasRef = useRef(null);

  const [selectedDate, setSelectedDate] = useState(getTodayISO);
  const [selectedMonth, setSelectedMonth] = useState(() => getTodayISO().slice(0, 7));
  const [barbers, setBarbers] = useState([]);
  const [selectedBarberId, setSelectedBarberId] = useState(() =>
    user?.barber?.id ? String(user.barber.id) : ''
  );

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Social Media Poster Controls
  const [posterTemplate, setPosterTemplate] = useState('obsidian'); // 'obsidian' | 'editorial' | 'photo'
  const [posterFormat, setPosterFormat] = useState('story'); // 'story' | 'post'
  const [posterMode, setPosterMode] = useState('week'); // 'week' | 'day'
  const [posterDayISO, setPosterDayISO] = useState(getTodayISO);
  const [ctaText, setCtaText] = useState(
    'Manda DM para apartar tu lugar antes de que se llene la agenda.'
  );
  const [showPhone, setShowPhone] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    api
      .get('/barbers', { is_active: true })
      .then((res) => {
        if (!active) return;
        const list = res.data || [];
        setBarbers(list);
        setSelectedBarberId((prev) => {
          if (prev) return prev;
          const ownId = user?.barber?.id ? String(user.barber.id) : '';
          return ownId || (list[0] ? String(list[0].id) : '');
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, user?.barber?.id]);

  const loadStats = useCallback(async () => {
    if (isAdmin && !selectedBarberId) {
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/barber-stats', {
        date: selectedDate,
        month: selectedMonth,
        barber_id: isAdmin && selectedBarberId ? selectedBarberId : undefined,
      });
      setStats(res.data || null);
      setPosterDayISO(selectedDate);
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudieron cargar las estadísticas.'));
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedMonth, isAdmin, selectedBarberId]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const upcomingDays = useMemo(() => stats?.upcoming_days || [], [stats]);

  const selectedPosterDay = useMemo(() => {
    return (
      upcomingDays.find((d) => d.date === posterDayISO) ||
      stats?.daily ||
      upcomingDays[0] ||
      null
    );
  }, [upcomingDays, posterDayISO, stats]);

  // Re-render canvas preview whenever data or poster options change
  useEffect(() => {
    if (!canvasRef.current || !stats?.barber) return;
    renderAvailabilityPoster(canvasRef.current, {
      template: posterTemplate,
      format: posterFormat,
      mode: posterMode,
      barber: stats.barber,
      selectedDay: selectedPosterDay,
      upcomingDays,
      ctaText,
      showPhone,
    });
  }, [stats, posterTemplate, posterFormat, posterMode, selectedPosterDay, upcomingDays, ctaText, showPhone]);

  const handleDownloadPoster = () => {
    const canvas = canvasRef.current;
    if (!canvas || !stats?.barber) return;
    const safeName = stats.barber.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    const filename = `disponibilidad-${safeName}-${posterTemplate}-${posterMode === 'week' ? 'dias' : posterDayISO}-${posterFormat}.png`;

    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const daily = stats?.daily;
  const monthly = stats?.monthly;
  const emptiest = stats?.emptiest_upcoming_day;

  return (
    <div className="space-y-6">
      {/* Header & filters */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">
            {isAdmin ? 'Estadísticas de Barberos' : 'Mis Estadísticas'}
          </h1>
          <p className="mt-0.5 text-sm text-muted">
            Ingresos diarios y mensuales, horas libres en agenda e imágenes listas para publicar en
            tus redes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && barbers.length > 0 && (
            <select
              value={selectedBarberId}
              onChange={(e) => setSelectedBarberId(e.target.value)}
              className="input-field w-auto py-2 text-xs font-medium"
            >
              {barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted">Día:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (!e.target.value) return;
                setSelectedDate(e.target.value);
                setSelectedMonth(e.target.value.slice(0, 7));
              }}
              className="input-field w-auto py-2 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted">Mes:</span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="input-field w-auto py-2 text-xs"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !stats ? (
        <div className="card p-12 text-center text-sm text-muted">Cargando estadísticas...</div>
      ) : !stats ? null : (
        <>
          {/* 4 Main KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card bg-obsidian p-5 text-ivory">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                  Ingresos del Día
                </p>
                <DollarSign className="h-4 w-4 text-gold" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-ivory">
                {formatCurrency(daily?.daily_revenue)}
              </p>
              <p className="mt-1 text-xs text-ivory/75">
                {daily?.appointments_count ?? 0}{' '}
                {daily?.appointments_count === 1 ? 'cita' : 'citas'} · Neto est.:{' '}
                <strong className="text-gold">{formatCurrency(daily?.daily_net_income)}</strong>
              </p>
            </div>

            <div className="card border-emerald-200/80 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Ingresos del Mes
                </p>
                <TrendingUp className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-emerald-800">
                {formatCurrency(monthly?.revenue)}
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                {monthly?.appointments_count ?? 0} citas · {monthly?.unique_clients_count ?? 0}{' '}
                clientes únicos
              </p>
            </div>

            <div className="card border-amber-200/80 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                  Horas Libres Hoy
                </p>
                <Clock className="h-4 w-4 text-amber-700" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-amber-900">
                {daily?.is_working_day && !daily?.is_holiday
                  ? `${daily.free_hours} hrs`
                  : daily?.is_holiday
                    ? 'Inhábil'
                    : 'Descanso'}
              </p>
              <p className="mt-1 text-xs text-amber-800">
                {daily?.is_working_day && !daily?.is_holiday
                  ? `${daily.booked_hours}h ocupadas de ${daily.working_hours}h (${daily.occupancy_rate}%)`
                  : daily?.holiday_reason || 'Sin turno programado'}
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Promedio Libre / Día
                </p>
                <Users className="h-4 w-4 text-gold-dark" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-obsidian">
                {monthly?.free_hours_avg_per_day ?? 0} hrs/día
              </p>
              <p className="mt-1 text-xs text-muted">
                Ocupación mensual: <strong className="text-obsidian">{monthly?.occupancy_rate ?? 0}%</strong>{' '}
                · Neto mes: {formatCurrency(monthly?.net_income)}
              </p>
            </div>
          </div>

          {/* Actionable recommendation banner */}
          {emptiest && emptiest.free_hours >= 2 && (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-gold/50 bg-gold/10 px-4 py-3 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5 text-xs text-obsidian">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" />
                <div>
                  <p className="font-semibold">
                    Oportunidad para conseguir más clientes:{' '}
                    <span className="capitalize">{formatReadableDate(emptiest.date)}</span>
                  </p>
                  <p className="mt-0.5 text-muted">
                    Tienes <strong>{emptiest.free_hours} horas sin clientes</strong> (ocupación del{' '}
                    {emptiest.occupancy_rate}%). Publica tus espacios disponibles en redes sociales
                    para llenar tu agenda.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPosterMode('day');
                  setPosterDayISO(emptiest.date);
                  document.getElementById('social-poster-studio')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="btn-gold shrink-0 px-3 py-1.5 text-xs"
              >
                <Share2 className="h-3.5 w-3.5" />
                Promocionar este día
              </button>
            </div>
          )}

          {/* 7-Day Availability Chart + Top Services */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Next 7 days occupancy */}
            <div className="card p-5 lg:col-span-8">
              <div className="flex items-center justify-between border-b border-sand pb-3.5">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-obsidian">
                    <Calendar className="h-4 w-4 text-gold-dark" />
                    Disponibilidad de los próximos 7 días
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Evalúa qué días tienen más horas libres para promocionar tu agenda.
                  </p>
                </div>
                <div className="hidden items-center gap-3 text-[11px] text-muted sm:flex">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-obsidian" />
                    Ocupado
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-gold/40" />
                    Libre
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-2.5">
                {upcomingDays.map((day) => {
                  const isOff = !day.is_working_day || day.is_holiday;
                  const bookedPct = isOff ? 0 : Math.min(100, Number(day.occupancy_rate || 0));
                  const isSelectedForPoster = posterMode === 'day' && posterDayISO === day.date;

                  return (
                    <div
                      key={day.date}
                      className={`rounded-xl border px-3.5 py-2.5 transition ${
                        isSelectedForPoster
                          ? 'border-gold bg-gold/[0.05]'
                          : 'border-sand bg-ivory/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-24 font-semibold capitalize text-obsidian">
                            {formatShortDayLabel(day.date)}
                          </span>
                          {isOff ? (
                            <span className="rounded-full bg-cream px-2 py-0.5 text-[10px] font-medium text-muted">
                              {day.is_holiday ? `Inhábil (${day.holiday_reason})` : 'Descanso'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted">
                              <strong>{day.appointments_count}</strong>{' '}
                              {day.appointments_count === 1 ? 'cita' : 'citas'} ·{' '}
                              <strong className="text-amber-800">{day.free_hours}h libres</strong> /{' '}
                              {day.working_hours}h
                            </span>
                          )}
                        </div>

                        {!isOff && (
                          <button
                            type="button"
                            onClick={() => {
                              setPosterMode('day');
                              setPosterDayISO(day.date);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold-dark hover:underline"
                          >
                            <ImageIcon className="h-3 w-3" />
                            Usar en imagen
                          </button>
                        )}
                      </div>

                      {!isOff && (
                        <>
                          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-gold/25">
                            <div
                              className="h-full rounded-full bg-obsidian transition-all"
                              style={{ width: `${bookedPct}%` }}
                            />
                          </div>
                          {day.free_ranges?.length > 0 && (
                            <p className="mt-1.5 text-[11px] text-muted">
                              Espacios libres:{' '}
                              <span className="font-medium text-obsidian">
                                {day.free_ranges.join(' · ')}
                              </span>
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top services & monthly summary */}
            <div className="card flex flex-col justify-between p-5 lg:col-span-4">
              <div>
                <h2 className="flex items-center gap-2 border-b border-sand pb-3.5 text-base font-semibold text-obsidian">
                  <Scissors className="h-4 w-4 text-gold-dark" />
                  Servicios del mes
                </h2>

                {!monthly?.top_services?.length ? (
                  <p className="py-8 text-center text-xs text-muted">
                    Aún no hay servicios registrados en este mes.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {monthly.top_services.map((svc) => (
                      <div
                        key={svc.name}
                        className="flex items-center justify-between rounded-lg border border-sand bg-ivory/50 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-obsidian">{svc.name}</p>
                          <p className="text-[11px] text-muted">
                            {svc.count} {svc.count === 1 ? 'vez' : 'veces'}
                          </p>
                        </div>
                        <span className="font-bold text-gold-dark">
                          {formatCurrency(svc.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-1.5 rounded-xl border border-sand bg-obsidian p-4 text-xs text-ivory">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gold">
                  Balance estimado del mes
                </p>
                <div className="flex justify-between">
                  <span className="text-ivory/75">Ingresos brutos</span>
                  <span className="font-semibold">{formatCurrency(monthly?.revenue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ivory/75">Renta estimada</span>
                  <span className="font-semibold text-amber-300">
                    -{formatCurrency(monthly?.estimated_rent)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-white/15 pt-1.5 text-sm">
                  <span className="font-semibold text-gold">Ganancia neta</span>
                  <span className="font-bold text-white">
                    {formatCurrency(monthly?.net_income)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Social Media Availability Image Generator */}
          <div id="social-poster-studio" className="card p-6">
            <div className="flex flex-col gap-2 border-b border-sand pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-obsidian">
                  <Share2 className="h-4 w-4 text-gold-dark" />
                  Exportar Imagen de Disponibilidad para Redes Sociales
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Descarga una imagen con el logo de Mister Barber y tus días disponibles lista para
                  subir a historias de Instagram o publicaciones en redes.
                </p>
              </div>
              <button type="button" onClick={handleDownloadPoster} className="btn-gold">
                <Download className="h-4 w-4" />
                Descargar imagen PNG
              </button>
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-12">
              {/* Controls */}
              <div className="space-y-4 lg:col-span-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                    Estilo de plantilla
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {POSTER_TEMPLATES.map((tpl) => {
                      const active = posterTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setPosterTemplate(tpl.id)}
                          className={`flex flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left transition ${
                            active
                              ? 'border-obsidian bg-obsidian text-white shadow-sm ring-1 ring-gold'
                              : 'border-sand bg-white text-obsidian hover:border-gold hover:bg-cream/60'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            {tpl.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="h-3.5 w-3.5 rounded-full border border-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <div>
                            <p
                              className={`text-[11px] font-bold leading-tight ${
                                active ? 'text-gold' : 'text-obsidian'
                              }`}
                            >
                              {tpl.name}
                            </p>
                            <p
                              className={`mt-0.5 text-[10px] leading-tight ${
                                active ? 'text-white/70' : 'text-muted'
                              }`}
                            >
                              {tpl.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                    Formato de imagen
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPosterFormat('story')}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        posterFormat === 'story'
                          ? 'border-obsidian bg-obsidian text-gold'
                          : 'border-sand bg-white text-obsidian hover:bg-cream'
                      }`}
                    >
                      Historia / Estado (9:16)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosterFormat('post')}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        posterFormat === 'post'
                          ? 'border-obsidian bg-obsidian text-gold'
                          : 'border-sand bg-white text-obsidian hover:bg-cream'
                      }`}
                    >
                      Post Cuadrado (1:1)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                    Contenido de la agenda
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPosterMode('week')}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        posterMode === 'week'
                          ? 'border-obsidian bg-obsidian text-gold'
                          : 'border-sand bg-white text-obsidian hover:bg-cream'
                      }`}
                    >
                      Días disponibles
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosterMode('day')}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        posterMode === 'day'
                          ? 'border-obsidian bg-obsidian text-gold'
                          : 'border-sand bg-white text-obsidian hover:bg-cream'
                      }`}
                    >
                      Un solo día
                    </button>
                  </div>
                </div>

                {posterMode === 'day' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                      Día a publicar
                    </label>
                    <select
                      value={posterDayISO}
                      onChange={(e) => setPosterDayISO(e.target.value)}
                      className="input-field text-xs"
                    >
                      {upcomingDays.map((day) => (
                        <option key={day.date} value={day.date}>
                          {formatShortDayLabel(day.date)} —{' '}
                          {day.is_holiday
                            ? `Inhábil (${day.holiday_reason})`
                            : !day.is_working_day
                              ? 'Descanso'
                              : `${day.free_hours}h libres`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                    Mensaje de invitación
                  </label>
                  <textarea
                    rows={2}
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    className="input-field text-xs"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      'Manda DM para apartar tu lugar antes de que se llene la agenda.',
                      'Lugares limitados esta semana. ¡Manda DM para agendar tu corte!',
                      'Agenda abierta. Escríbenos por DM y asegura tu espacio.',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCtaText(preset)}
                        className="rounded-md border border-sand bg-ivory px-2 py-0.5 text-[10px] text-muted transition hover:border-gold hover:text-obsidian"
                      >
                        {preset.slice(0, 34)}…
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-obsidian">
                  <input
                    type="checkbox"
                    checked={showPhone}
                    onChange={(e) => setShowPhone(e.target.checked)}
                    className="h-4 w-4 accent-obsidian"
                  />
                  Mostrar mi número de teléfono en la imagen (opcional)
                </label>

                <button
                  type="button"
                  onClick={handleDownloadPoster}
                  className="btn-gold w-full justify-center"
                >
                  <Download className="h-4 w-4" />
                  Descargar PNG en Alta Calidad
                </button>
              </div>

              {/* Live Canvas Preview */}
              <div className="flex items-center justify-center rounded-2xl border border-sand bg-cream/60 p-4 lg:col-span-7">
                <canvas
                  ref={canvasRef}
                  className={`rounded-xl shadow-xl ${
                    posterFormat === 'story' ? 'max-h-[480px] w-auto' : 'max-h-[420px] w-auto'
                  }`}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
