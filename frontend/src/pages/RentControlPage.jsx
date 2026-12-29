import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  Edit3,
  Scissors,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { Modal } from '../components/Modal';
import {
  formatCurrency,
  formatReadableDate,
  getInitials,
  getTodayISO,
  shiftDateISO,
} from '../utils/formatters';

export function RentControlPage() {
  const [selectedDate, setSelectedDate] = useState(getTodayISO);
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'paid' | 'pending'
  const [hoveredBarberId, setHoveredBarberId] = useState(null);

  const [dailyData, setDailyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Payment detail modal
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [form, setForm] = useState({ amount: '', status: 'pagado', notes: '' });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/rent-payments/daily', { date: selectedDate });
      setDailyData(res.data || null);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadDaily();
  }, [loadDaily]);

  const displayedRecords = useMemo(() => {
    if (!dailyData) return [];
    if (filterTab === 'paid') return dailyData.paid || [];
    if (filterTab === 'pending') return dailyData.pending || [];
    return dailyData.records || [];
  }, [dailyData, filterTab]);

  const barberIncome = useMemo(() => dailyData?.barber_income || [], [dailyData]);

  const chartStats = useMemo(() => {
    const revenues = barberIncome.map((b) => Number(b.daily_revenue || 0));
    const maxRevenue = Math.max(...revenues, 0);
    const totalRevenue = revenues.reduce((acc, v) => acc + v, 0);
    const avgRevenue = barberIncome.length > 0 ? totalRevenue / barberIncome.length : 0;
    const scaleMax = maxRevenue > 0 ? Math.max(maxRevenue * 1.15, 200) : 1000;
    return { maxRevenue, totalRevenue, avgRevenue, scaleMax };
  }, [barberIncome]);

  const focusedBarber = useMemo(() => {
    if (!barberIncome.length) return null;
    if (hoveredBarberId) {
      return barberIncome.find((b) => b.barber_id === hoveredBarberId) || barberIncome[0];
    }
    return barberIncome[0];
  }, [barberIncome, hoveredBarberId]);

  const handleQuickToggle = async (row, nextStatus) => {
    setFeedback({ type: '', message: '' });
    try {
      await api.post('/rent-payments', {
        barber_id: row.barber_id,
        date: selectedDate,
        amount: Number(row.amount),
        status: nextStatus,
        notes: row.notes || null,
      });
      setFeedback({
        type: 'success',
        message:
          nextStatus === 'pagado'
            ? `Pago de renta de ${row.barber_name} registrado.`
            : `Renta de ${row.barber_name} marcada como pendiente.`,
      });
      loadDaily();
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    }
  };

  const openPaymentModal = (row) => {
    setSelectedRow(row);
    setForm({
      amount: String(row.amount ?? row.calculated_rent ?? 0),
      status: row.status === 'pagado' ? 'pagado' : 'pagado',
      notes: row.notes || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (!selectedRow) return;
    setFormError('');
    setSubmitting(true);

    try {
      await api.post('/rent-payments', {
        barber_id: selectedRow.barber_id,
        date: selectedDate,
        amount: Number(form.amount),
        status: form.status,
        notes: form.notes.trim() || null,
      });
      setModalOpen(false);
      setFeedback({
        type: 'success',
        message: `Registro de renta de ${selectedRow.barber_name} actualizado.`,
      });
      loadDaily();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'No se pudo guardar el registro.'));
    } finally {
      setSubmitting(false);
    }
  };

  const summary = dailyData?.summary || {
    total_barbers: 0,
    paid_count: 0,
    pending_count: 0,
    expected_total: '0.00',
    collected_total: '0.00',
    pending_total: '0.00',
    total_shop_revenue: '0.00',
    total_appointments: 0,
    rent_rate_percent: 30,
    default_max_rent: '350.00',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">
            Control de Rentas e Ingresos Diarios
          </h1>
          <p className="mt-0.5 text-sm capitalize text-muted">
            {formatReadableDate(selectedDate)}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            Regla de renta: <strong>{summary.rent_rate_percent ?? 30}%</strong> de los servicios del
            día con tope máximo de <strong>{formatCurrency(summary.default_max_rent ?? 350)}</strong>
            . Barberos exentos no aparecen en adeudos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateISO(d, -1))}
            className="btn-secondary px-2.5 py-2"
            aria-label="Día anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="input-field w-auto py-2"
          />
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftDateISO(d, 1))}
            className="btn-secondary px-2.5 py-2"
            aria-label="Día siguiente"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(getTodayISO())}
            className="btn-secondary py-2 text-xs"
          >
            Hoy
          </button>
        </div>
      </div>

      {feedback.message && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback({ type: '', message: '' })}
            className="text-xs font-semibold underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card bg-obsidian p-5 text-ivory">
          <p className="text-xs font-semibold uppercase tracking-wider text-gold">
            Renta del Día
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-ivory">
            {formatCurrency(summary.expected_total)}
          </p>
          <p className="mt-1 text-xs text-ivory/75">
            {summary.total_barbers} barberos sujetos a renta · 30% máx.{' '}
            {formatCurrency(summary.default_max_rent ?? 350)}
          </p>
        </div>

        <div className="card border-emerald-200/80 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Renta Recaudada
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-emerald-800">
            {formatCurrency(summary.collected_total)}
          </p>
          <p className="mt-1 text-xs text-emerald-700">{summary.paid_count} pagados</p>
        </div>

        <div className="card border-amber-200/80 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
            Adeudo Pendiente
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-amber-900">
            {formatCurrency(summary.pending_total)}
          </p>
          <p className="mt-1 text-xs text-amber-800">{summary.pending_count} pendientes</p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Cumplimiento
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-obsidian">
            {summary.total_barbers > 0
              ? `${Math.round((summary.paid_count / summary.total_barbers) * 100)}%`
              : '0%'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {summary.paid_count} de {summary.total_barbers} al corriente ·{' '}
            {summary.total_appointments} {summary.total_appointments === 1 ? 'cita' : 'citas'} hoy
          </p>
        </div>
      </div>

      {/* Daily Income Bar Chart by Barber */}
      <div className="card p-5">
        <div className="flex flex-col gap-2 border-b border-sand pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-gold-dark" />
              <h2 className="text-base font-semibold text-obsidian">
                Ingresos y Cortes del Día por Barbero
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Comparativa de ingresos por servicios de todos los barberos activos (ordenado de mayor
              a menor).
            </p>
          </div>
          {chartStats.avgRevenue > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-sand bg-ivory px-3 py-1.5 text-xs text-muted">
              <TrendingUp className="h-3.5 w-3.5 text-gold-dark" />
              Promedio por barbero:{' '}
              <strong className="text-obsidian">{formatCurrency(chartStats.avgRevenue)}</strong>
            </div>
          )}
        </div>

        {loading && !dailyData ? (
          <div className="py-12 text-center text-sm text-muted">Cargando gráfica...</div>
        ) : barberIncome.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted">
            No hay barberos activos para mostrar en la gráfica.
          </div>
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-12">
            {/* Bar chart canvas */}
            <div className="overflow-x-auto lg:col-span-8">
              <div className="min-w-[420px]">
              <div className="relative flex h-64 items-end gap-3 border-b border-l border-sand px-3 pb-2 pt-8 sm:gap-5 sm:px-5">
                {/* Horizontal guide lines */}
                {[0.25, 0.5, 0.75, 1].map((step) => (
                  <div
                    key={step}
                    style={{ bottom: `${step * 88}%` }}
                    className="pointer-events-none absolute inset-x-0 border-t border-dashed border-sand/80"
                  />
                ))}

                {/* Average dashed reference line */}
                {chartStats.avgRevenue > 0 && (
                  <div
                    style={{
                      bottom: `${Math.min(92, (chartStats.avgRevenue / chartStats.scaleMax) * 88)}%`,
                    }}
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed border-gold-dark/70"
                  >
                    <span className="absolute -top-5 right-1 rounded bg-ivory px-1.5 py-0.5 text-[10px] font-semibold text-gold-dark">
                      Prom. {formatCurrency(chartStats.avgRevenue)}
                    </span>
                  </div>
                )}

                {barberIncome.map((item, idx) => {
                  const revenue = Number(item.daily_revenue || 0);
                  const heightPct =
                    revenue > 0
                      ? Math.max(8, Math.min(88, (revenue / chartStats.scaleMax) * 88))
                      : 3;
                  const isFocused = focusedBarber?.barber_id === item.barber_id;
                  const isLowest =
                    chartStats.maxRevenue > 0 &&
                    item.is_working_day &&
                    revenue < chartStats.avgRevenue * 0.6;

                  return (
                    <button
                      key={item.barber_id}
                      type="button"
                      onMouseEnter={() => setHoveredBarberId(item.barber_id)}
                      onFocus={() => setHoveredBarberId(item.barber_id)}
                      onClick={() => setHoveredBarberId(item.barber_id)}
                      className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end focus:outline-none"
                    >
                      {/* Value above bar */}
                      <span
                        className={`mb-1.5 text-[11px] font-bold transition ${
                          revenue > 0 ? 'text-obsidian' : 'text-muted/60'
                        }`}
                      >
                        {revenue > 0 ? `$${Math.round(revenue)}` : '$0'}
                      </span>

                      {/* Vertical bar */}
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full max-w-[54px] rounded-t-lg transition-all duration-300 ${
                          revenue === 0
                            ? 'bg-sand/80'
                            : idx === 0
                              ? 'bg-obsidian ring-1 ring-gold'
                              : isLowest
                                ? 'bg-amber-400/90'
                                : 'bg-gold'
                        } ${isFocused ? 'scale-[1.03] shadow-md ring-2 ring-obsidian/40' : 'opacity-90 group-hover:opacity-100'}`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* X-axis barber names + cuts count */}
              <div className="mt-2.5 flex items-start gap-3 px-3 sm:gap-5 sm:px-5">
                {barberIncome.map((item) => {
                  const isFocused = focusedBarber?.barber_id === item.barber_id;
                  return (
                    <button
                      key={item.barber_id}
                      type="button"
                      onClick={() => setHoveredBarberId(item.barber_id)}
                      className="flex min-w-0 flex-1 flex-col items-center text-center"
                    >
                      <span
                        className={`w-full truncate text-xs font-semibold ${
                          isFocused ? 'text-gold-dark' : 'text-obsidian'
                        }`}
                        title={item.barber_name}
                      >
                        {item.barber_name.split(' ')[0]}
                      </span>
                      <span className="mt-0.5 text-[10px] text-muted">
                        {item.appointments_count}{' '}
                        {item.appointments_count === 1 ? 'cita' : 'citas'}
                      </span>
                      {!item.is_working_day && (
                        <span className="mt-0.5 rounded bg-cream px-1.5 py-0.2 text-[9px] text-muted">
                          Descanso
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              </div>
            </div>

            {/* Selected Barber Detail Panel */}
            {focusedBarber && (
              <div className="flex flex-col justify-between rounded-xl border border-sand bg-ivory/70 p-4 lg:col-span-4">
                <div>
                  <div className="flex items-center gap-3">
                    {focusedBarber.barber_photo_url ? (
                      <img
                        src={focusedBarber.barber_photo_url}
                        alt={focusedBarber.barber_name}
                        className="h-11 w-11 rounded-xl border border-sand object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obsidian text-xs font-bold text-gold">
                        {getInitials(focusedBarber.barber_name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-obsidian">
                        {focusedBarber.barber_name}
                      </p>
                      <p className="text-xs text-muted">
                        {focusedBarber.is_working_day ? 'En turno hoy' : 'Día de descanso'} ·{' '}
                        {focusedBarber.pays_rent ? 'Sujeto a renta' : 'Exento de renta'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-sand pb-2">
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        <Scissors className="h-3.5 w-3.5 text-gold-dark" />
                        Citas del día
                      </span>
                      <span className="font-semibold text-obsidian">
                        {focusedBarber.appointments_count} ({focusedBarber.completed_appointments_count}{' '}
                        comp.)
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-b border-sand pb-2">
                      <span className="text-muted">Ingresos por servicios</span>
                      <span className="font-semibold text-obsidian">
                        {formatCurrency(focusedBarber.daily_revenue)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-b border-sand pb-2">
                      <span className="text-muted">Renta del día (30%, máx. $350)</span>
                      <span className="font-semibold text-gold-dark">
                        {focusedBarber.pays_rent
                          ? formatCurrency(focusedBarber.rent_amount)
                          : 'Exento ($0.00)'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="font-medium text-obsidian">Neto estimado barbero</span>
                      <span className="text-sm font-bold text-emerald-800">
                        {formatCurrency(focusedBarber.net_barber_income)}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="mt-4 text-[10px] text-muted">
                  Haz clic o pasa el cursor sobre cualquier barra para ver su desglose del día.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'all', label: `Todos (${summary.total_barbers})` },
            { key: 'paid', label: `Pagados (${summary.paid_count})` },
            { key: 'pending', label: `Adeudos (${summary.pending_count})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterTab(tab.key)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                filterTab === tab.key
                  ? 'bg-obsidian text-gold shadow-sm'
                  : 'border border-sand bg-white text-muted hover:text-obsidian'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rent Records list (excludes exempt barbers like Angélica) */}
      {loading && !dailyData ? (
        <div className="card p-12 text-center text-sm text-muted">Cargando control de rentas...</div>
      ) : displayedRecords.length === 0 ? (
        <div className="card p-12 text-center">
          <DollarSign className="mx-auto h-10 w-10 text-gold-soft" />
          <h3 className="mt-3 text-base font-semibold text-obsidian">
            Sin registros en esta categoría
          </h3>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="divide-y divide-sand">
            {displayedRecords.map((row) => {
              const isPaid = row.status === 'pagado';
              return (
                <div
                  key={row.barber_id}
                  className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3.5">
                    {row.barber_photo_url ? (
                      <img
                        src={row.barber_photo_url}
                        alt={row.barber_name}
                        className="h-11 w-11 rounded-xl border border-sand object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-obsidian text-xs font-bold text-gold">
                        {getInitials(row.barber_name)}
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-obsidian">{row.barber_name}</h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            isPaid
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isPaid ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {isPaid ? 'Pagado' : 'Pendiente'}
                        </span>
                        {!row.is_working_day && (
                          <span className="rounded-full border border-sand bg-cream px-2 py-0.5 text-[10px] font-medium text-muted">
                            Descanso
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        <strong>{row.appointments_count}</strong>{' '}
                        {row.appointments_count === 1 ? 'cita' : 'citas'} · Servicios:{' '}
                        <strong className="text-obsidian">
                          {formatCurrency(row.daily_revenue)}
                        </strong>{' '}
                        · Renta (30%):{' '}
                        <strong className="text-gold-dark">{formatCurrency(row.amount)}</strong>
                        {row.paid_at && (
                          <>
                            {' · '}Pagado a las{' '}
                            {new Date(row.paid_at).toLocaleTimeString('es-MX', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </>
                        )}
                      </p>
                      {row.notes && (
                        <p className="mt-0.5 text-xs italic text-muted">Obs: {row.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isPaid ? (
                      <button
                        type="button"
                        onClick={() => handleQuickToggle(row, 'pagado')}
                        className="btn-gold px-3.5 py-2 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Registrar pago
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleQuickToggle(row, 'pendiente')}
                        className="btn-secondary px-3 py-2 text-xs"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Marcar pendiente
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openPaymentModal(row)}
                      className="btn-secondary px-3 py-2 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Detalles
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Renta diaria — ${selectedRow?.barber_name || ''}`}
        subtitle={`Fecha: ${selectedDate}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          {selectedRow && (
            <div className="rounded-lg border border-sand bg-ivory/70 px-3.5 py-2.5 text-xs text-muted">
              <p>
                Citas del día: <strong className="text-obsidian">{selectedRow.appointments_count}</strong>{' '}
                · Ingresos:{' '}
                <strong className="text-obsidian">
                  {formatCurrency(selectedRow.daily_revenue)}
                </strong>
              </p>
              <div className="mt-1 flex items-center justify-between">
                <span>
                  Renta calculada (30%, tope {formatCurrency(selectedRow.daily_rent_amount)}):{' '}
                  <strong className="text-gold-dark">
                    {formatCurrency(selectedRow.calculated_rent)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({ ...p, amount: String(selectedRow.calculated_rent ?? 0) }))
                  }
                  className="text-[11px] font-semibold text-obsidian underline hover:text-gold-dark"
                >
                  Usar calculada
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Monto (MXN) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Estado *
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="input-field"
              >
                <option value="pagado">Pagado</option>
                <option value="pendiente">Pendiente</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Observaciones (opcional)
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Ej. Pago en efectivo / transferencia..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="btn-gold">
              {submitting ? 'Guardando...' : 'Guardar registro'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
