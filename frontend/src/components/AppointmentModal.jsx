import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Clock,
  Gift,
  Loader2,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal } from './Modal';
import { findHolidayForDate, formatCurrency, formatTimeShort } from '../utils/formatters';

export function AppointmentModal({
  open,
  onClose,
  onSaved,
  appointment = null,
  defaultDate,
  defaultBarberId = '',
  defaultStartTime = '',
  barbers = [],
  services = [],
  holidays = [],
}) {
  const { user, isBarbero } = useAuth();
  const isEditing = Boolean(appointment);
  const errorBannerRef = useRef(null);

  const activeBarbers = useMemo(() => barbers.filter((b) => b.is_active), [barbers]);
  const activeServices = useMemo(() => services.filter((s) => s.is_active), [services]);

  const [clientMode, setClientMode] = useState('existing'); // 'existing' | 'quick'
  const [clients, setClients] = useState([]);
  const [clientSearch, setClientSearch] = useState('');
  const [loadingClients, setLoadingClients] = useState(false);

  const [clientId, setClientId] = useState('');
  const [quickClient, setQuickClient] = useState({ name: '', phone: '', email: '' });
  const [barberId, setBarberId] = useState('');
  const [serviceIds, setServiceIds] = useState([]);
  const [date, setDate] = useState(defaultDate || '');
  const [startTime, setStartTime] = useState('');
  const [status, setStatus] = useState('confirmada');
  const [notes, setNotes] = useState('');
  const [discountApplied, setDiscountApplied] = useState(false);
  const [discountAmount, setDiscountAmount] = useState('');
  const [discountReason, setDiscountReason] = useState('Cupón de fidelidad');

  const [availability, setAvailability] = useState(null);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Inicializar valores cuando abre el modal
  useEffect(() => {
    if (!open) return;

    setError('');
    setAvailability(null);
    setClientSearch('');

    if (appointment) {
      setClientMode('existing');
      setClientId(String(appointment.client_id));
      setQuickClient({ name: '', phone: '', email: '' });
      setBarberId(String(appointment.barber_id));
      const existingIds =
        Array.isArray(appointment.services) && appointment.services.length > 0
          ? appointment.services.map((s) => String(s.id))
          : appointment.service_id
            ? [String(appointment.service_id)]
            : [];
      setServiceIds(existingIds);
      setDate(appointment.date);
      setStartTime(formatTimeShort(appointment.start_time));
      setStatus(appointment.status);
      setNotes(appointment.notes || '');
      setDiscountApplied(Boolean(appointment.discount_applied));
      setDiscountAmount(
        appointment.discount_applied && Number(appointment.discount_amount) > 0
          ? String(appointment.discount_amount)
          : ''
      );
      setDiscountReason(appointment.discount_reason || 'Cupón de fidelidad');
    } else {
      setClientMode('existing');
      setClientId('');
      setQuickClient({ name: '', phone: '', email: '' });
      const ownBarberId = isBarbero && user?.barber?.id ? String(user.barber.id) : '';
      const prefilledBarber =
        ownBarberId ||
        (defaultBarberId ? String(defaultBarberId) : '') ||
        (activeBarbers[0] ? String(activeBarbers[0].id) : '');
      setBarberId(prefilledBarber);
      setServiceIds(activeServices[0] ? [String(activeServices[0].id)] : []);
      setDate(defaultDate || '');
      setStartTime(defaultStartTime || '');
      setStatus('confirmada');
      setNotes('');
      setDiscountApplied(false);
      setDiscountAmount('');
      setDiscountReason('Cupón de fidelidad');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, appointment, defaultDate, defaultBarberId, defaultStartTime, isBarbero, user?.barber?.id]);

  // Si los servicios se cargan bajo demanda al abrir el modal de nueva cita, preselecciona el primero
  useEffect(() => {
    if (!open || isEditing) return;
    if (serviceIds.length === 0 && activeServices.length > 0) {
      setServiceIds([String(activeServices[0].id)]);
    }
  }, [open, isEditing, activeServices, serviceIds.length]);

  // Cargar clientes al abrir
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingClients(true);
    api
      .get('/clients')
      .then((res) => {
        if (active) setClients(res.data || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingClients(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  // Detectar si la fecha elegida es día inhábil recurrente inmediatamente
  const matchedHoliday = useMemo(
    () => findHolidayForDate(holidays, date),
    [holidays, date]
  );

  const serviceIdsKey = serviceIds.join(',');

  // Consultar disponibilidad en tiempo real al cambiar barbero, fecha o servicios
  useEffect(() => {
    if (!open || !barberId || !date || serviceIds.length === 0) {
      setAvailability(null);
      return;
    }

    let cancelled = false;
    setLoadingAvailability(true);

    api
      .get('/availability', {
        barber_id: barberId,
        date,
        service_ids: serviceIdsKey,
        step_minutes: 15,
        ignore_appointment_id: appointment?.id || undefined,
      })
      .then((res) => {
        if (!cancelled) {
          setAvailability(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailability(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingAvailability(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, barberId, date, serviceIdsKey, serviceIds.length, appointment?.id]);

  // Hacer scroll automático hacia la alerta si aparece un error al guardar
  useEffect(() => {
    if (error && errorBannerRef.current) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [clients, clientSearch]);

  const selectableServices = useMemo(
    () => (isEditing ? services : activeServices),
    [isEditing, services, activeServices]
  );

  const selectedServices = useMemo(() => {
    const byId = new Map(services.map((s) => [String(s.id), s]));
    return serviceIds.map((id) => byId.get(String(id))).filter(Boolean);
  }, [services, serviceIds]);

  const totalDurationMinutes = useMemo(
    () => selectedServices.reduce((acc, s) => acc + Number(s.duration_minutes || 0), 0),
    [selectedServices]
  );

  const servicePrice = useMemo(
    () => selectedServices.reduce((acc, s) => acc + Number(s.price || 0), 0),
    [selectedServices]
  );

  const selectedClient = useMemo(
    () => clients.find((c) => String(c.id) === String(clientId)) || null,
    [clients, clientId]
  );

  const parsedDiscount = discountApplied ? Math.min(servicePrice || Infinity, Math.max(0, Number(discountAmount) || 0)) : 0;
  const finalPrice = Math.max(0, servicePrice - parsedDiscount);

  const calculatedEndTime = useMemo(() => {
    if (!startTime || !totalDurationMinutes) return '';
    const match = startTime.match(/^(\d{2}):(\d{2})$/);
    if (!match) return '';
    const totalMinutes = Number(match[1]) * 60 + Number(match[2]) + totalDurationMinutes;
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }, [startTime, totalDurationMinutes]);

  const toggleService = (idStr) => {
    setError('');
    setServiceIds((prev) =>
      prev.includes(idStr) ? prev.filter((item) => item !== idStr) : [...prev, idStr]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (matchedHoliday) {
      setError(
        `No se pueden agendar citas el ${date} porque es día inhábil (${matchedHoliday.reason}).`
      );
      return;
    }

    if (availability && !availability.available) {
      setError(
        availability.reason ||
          'No es posible agendar en la fecha u horario seleccionado.'
      );
      return;
    }

    if (serviceIds.length === 0) {
      setError('Selecciona al menos un servicio para la cita.');
      return;
    }

    if (!startTime) {
      setError('Selecciona una hora de inicio disponible para la cita.');
      return;
    }

    setSubmitting(true);

    try {
      const numericServiceIds = serviceIds.map(Number);
      const payload = {
        barber_id: Number(barberId),
        service_id: numericServiceIds[0],
        service_ids: numericServiceIds,
        date,
        start_time: startTime,
        status,
        discount_applied: discountApplied,
        discount_amount: discountApplied ? Number(discountAmount || 0) : 0,
        discount_reason: discountApplied ? discountReason.trim() || 'Cupón de fidelidad' : null,
        notes: notes.trim() || null,
      };

      if (clientMode === 'existing') {
        if (!clientId) {
          setError('Selecciona un cliente o cambia a "Nuevo cliente rápido".');
          setSubmitting(false);
          return;
        }
        payload.client_id = Number(clientId);
      } else {
        payload.client = {
          name: quickClient.name.trim(),
          phone: quickClient.phone.trim(),
          email: quickClient.email.trim() || null,
        };
      }

      let savedResponse;
      if (isEditing) {
        savedResponse = await api.patch(`/appointments/${appointment.id}`, payload);
      } else {
        savedResponse = await api.post('/appointments', payload);
      }

      onSaved(savedResponse?.data);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudo guardar la cita.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Reprogramar / Editar Cita' : 'Nueva Cita'}
      subtitle="La duración y disponibilidad se validan en tiempo real con el horario del barbero."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div
            ref={errorBannerRef}
            role="alert"
            className="flex items-start gap-2.5 border-l-4 border-red-600 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Cliente */}
        <div className="border border-sand bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              1. Cliente
            </span>
            {!isEditing && (
              <div className="inline-flex border border-sand bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setClientMode('existing')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium transition ${
                    clientMode === 'existing'
                      ? 'bg-gold-dark text-white'
                      : 'text-muted hover:text-gold-dark'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Existente
                </button>
                <button
                  type="button"
                  onClick={() => setClientMode('quick')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium transition ${
                    clientMode === 'quick'
                      ? 'bg-gold-dark text-white'
                      : 'text-muted hover:text-gold-dark'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Nuevo cliente rápido
                </button>
              </div>
            )}
          </div>

          {clientMode === 'existing' ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Filtrar cliente por nombre o teléfono..."
                  className="input-field pl-9"
                />
              </div>
              <select
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="input-field"
                disabled={loadingClients}
              >
                <option value="">
                  {loadingClients
                    ? 'Cargando clientes...'
                    : filteredClients.length === 0
                      ? 'Sin resultados — usa "Nuevo cliente rápido"'
                      : 'Seleccionar cliente...'}
                </option>
                {filteredClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.phone}
                    {c.has_loyalty_coupon ? ' ★ Cupón fidelidad' : ''}
                  </option>
                ))}
              </select>

              {(selectedClient?.has_loyalty_coupon || discountApplied) && (
                <div className="rounded-lg border border-gold/60 bg-gold/10 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-gold-dark">
                      <Gift className="h-4 w-4 shrink-0" />
                      {selectedClient?.has_loyalty_coupon
                        ? `Cupón de fidelidad disponible (${selectedClient.recent_completed_count} citas completadas este mes)`
                        : 'Descuento de fidelidad aplicado'}
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-obsidian">
                      <input
                        type="checkbox"
                        checked={discountApplied}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setDiscountApplied(checked);
                          if (checked && !discountAmount && servicePrice > 0) {
                            setDiscountAmount(String(Math.round(servicePrice * 0.2)));
                          }
                        }}
                        className="h-4 w-4 accent-obsidian"
                      />
                      Aplicar descuento (a consideración del barbero)
                    </label>
                  </div>

                  {discountApplied && (
                    <div className="mt-2.5 grid gap-2.5 border-t border-gold/30 pt-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-obsidian">
                          Monto del descuento (MXN)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={servicePrice > 0 ? servicePrice : undefined}
                          step="1"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                          placeholder="Ej. 50"
                          className="input-field bg-white py-1.5 text-xs"
                        />
                        {servicePrice > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {[
                              { label: '20%', val: Math.round(servicePrice * 0.2) },
                              { label: '50%', val: Math.round(servicePrice * 0.5) },
                              { label: 'Gratis (100%)', val: servicePrice },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => setDiscountAmount(String(preset.val))}
                                className="rounded border border-gold/50 bg-white px-2 py-0.5 text-[10px] font-medium text-obsidian hover:bg-gold/20"
                              >
                                {preset.label} ({formatCurrency(preset.val)})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col justify-between">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-obsidian">
                            Motivo
                          </label>
                          <input
                            type="text"
                            value={discountReason}
                            onChange={(e) => setDiscountReason(e.target.value)}
                            placeholder="Cupón de fidelidad"
                            className="input-field bg-white py-1.5 text-xs"
                          />
                        </div>
                        {servicePrice > 0 && (
                          <p className="mt-1.5 text-right text-[11px] text-obsidian">
                            Total a cobrar:{' '}
                            <strong className="text-sm text-emerald-800">
                              {formatCurrency(finalPrice)}
                            </strong>
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Nombre y apellido *
                </label>
                <input
                  type="text"
                  required
                  value={quickClient.name}
                  onChange={(e) => setQuickClient((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ej. Roberto Sánchez"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Teléfono *</label>
                <input
                  type="text"
                  required
                  value={quickClient.phone}
                  onChange={(e) => setQuickClient((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="Ej. 6361234567"
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">
                  Correo electrónico (opcional)
                </label>
                <input
                  type="email"
                  value={quickClient.email}
                  onChange={(e) => setQuickClient((p) => ({ ...p, email: e.target.value }))}
                  placeholder="cliente@correo.com"
                  className="input-field"
                />
              </div>
            </div>
          )}
        </div>

        {/* Barbero y Fecha */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Barbero *
            </label>
            <select
              required
              value={barberId}
              onChange={(e) => {
                setBarberId(e.target.value);
                setStartTime('');
                setError('');
              }}
              disabled={isBarbero && isEditing}
              className="input-field"
            >
              <option value="">Seleccionar...</option>
              {(isEditing ? barbers : activeBarbers).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Fecha *
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setStartTime('');
                setError('');
              }}
              className={`input-field ${matchedHoliday ? 'border-red-500 ring-1 ring-red-300' : ''}`}
            />
          </div>
        </div>

        {/* Servicios múltiples (suma automática de duración y precio) */}
        <div className="border border-sand bg-white p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              2. Servicios * (puedes elegir varios)
            </span>
            {selectedServices.length > 0 && (
              <span className="rounded-full border border-gold/50 bg-gold/10 px-2.5 py-0.5 text-xs font-semibold text-gold-dark">
                {totalDurationMinutes} min · {formatCurrency(servicePrice)}
              </span>
            )}
          </div>

          <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {selectableServices.length === 0 ? (
              <div className="col-span-full flex items-center gap-2 py-3 text-xs text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-dark" />
                Cargando servicios...
              </div>
            ) : (
              selectableServices.map((s) => {
              const idStr = String(s.id);
              const checked = serviceIds.includes(idStr);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleService(idStr)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    checked
                      ? 'border-obsidian bg-obsidian text-white shadow-sm'
                      : 'border-sand bg-ivory/50 text-obsidian hover:border-gold hover:bg-cream'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                        checked
                          ? 'border-gold bg-gold text-obsidian'
                          : 'border-sand bg-white text-transparent'
                      }`}
                    >
                      ✓
                    </span>
                    <span className="truncate font-medium">{s.name}</span>
                  </span>
                  <span
                    className={`shrink-0 text-[11px] ${checked ? 'text-gold' : 'text-muted'}`}
                  >
                    {s.duration_minutes}m · {formatCurrency(s.price)}
                  </span>
                </button>
              );
            }))}
          </div>

          {selectedServices.length > 0 && (
            <p className="mt-2.5 border-t border-sand pt-2 text-xs text-muted">
              Seleccionados:{' '}
              <strong className="text-obsidian">
                {selectedServices.map((s) => s.name).join(' + ')}
              </strong>{' '}
              — Duración total: <strong className="text-obsidian">{totalDurationMinutes} min</strong>
            </p>
          )}
        </div>

        {/* Alerta inmediata de día inhábil */}
        {matchedHoliday && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border-l-4 border-red-600 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">Día inhábil: {matchedHoliday.reason}</p>
              <p className="mt-0.5 text-xs text-red-700">
                No se pueden registrar citas en esta fecha. Selecciona otro día en el calendario.
              </p>
            </div>
          </div>
        )}

        {/* Disponibilidad en tiempo real */}
        <div className="border border-sand bg-white p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <Clock className="h-3.5 w-3.5 text-gold-dark" />
              Horarios disponibles
            </span>
            {availability?.working_hours && (
              <span className="text-xs text-muted">
                Turno: {availability.working_hours.start_time} – {availability.working_hours.end_time}
              </span>
            )}
          </div>

          {loadingAvailability ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-gold-dark" />
              Consultando disponibilidad...
            </div>
          ) : !availability ? (
            <p className="py-2 text-xs text-muted">
              Selecciona barbero, servicio y fecha para consultar horarios libres.
            </p>
          ) : !availability.available ? (
            <div className="flex items-center gap-2 border-l-4 border-red-500 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{availability.reason || 'Sin horarios disponibles para esta fecha.'}</span>
            </div>
          ) : (
            <div className="max-h-40 overflow-y-auto pr-1">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {availability.slots.map((slot) => {
                  const selected = startTime === slot.start_time;
                  return (
                    <button
                      key={slot.start_time}
                      type="button"
                      onClick={() => {
                        setStartTime(slot.start_time);
                        setError('');
                      }}
                      className={`border px-2 py-2 text-center text-xs font-medium transition ${
                        selected
                          ? 'border-obsidian bg-obsidian text-gold shadow-sm'
                          : 'border-sand bg-white text-obsidian hover:border-gold hover:bg-cream'
                      }`}
                    >
                      {slot.start_time}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hora manual y hora fin calculada */}
          <div className="mt-4 grid gap-3 border-t border-sand pt-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Hora inicio *</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  setError('');
                }}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Hora fin (automática)
              </label>
              <div className="flex h-[42px] items-center gap-1.5 border border-sand bg-cream px-3 text-sm font-medium text-obsidian">
                {calculatedEndTime ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>{calculatedEndTime}</span>
                  </>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Estado</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="input-field"
              >
                <option value="confirmada">Confirmada</option>
                <option value="pendiente">Pendiente</option>
                {isEditing && <option value="completada">Completada</option>}
                {isEditing && <option value="cancelada">Cancelada</option>}
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
            Notas (opcional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferencias del cliente, observaciones..."
            className="input-field"
          />
        </div>

        {/* Repite alerta de error justo arriba de los botones para visibilidad inmediata en móvil */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border-l-4 border-red-600 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2.5 border-t border-sand pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn-secondary w-full sm:w-auto">
            Cancelar
          </button>
          <button type="submit" disabled={submitting} className="btn-gold w-full sm:w-auto">
            {submitting
              ? 'Guardando...'
              : isEditing
                ? 'Guardar cambios'
                : 'Confirmar cita'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
