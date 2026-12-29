import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Gift,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  APPOINTMENT_STATUS_META,
  formatCurrency,
  formatTimeShort,
  getInitials,
} from '../utils/formatters';

const FILTER_OPTIONS = [
  { key: 'all', label: 'Todos' },
  { key: 'loyalty', label: 'Cupón fidelidad' },
  { key: 'inactive', label: '+1 mes sin corte' },
  { key: 'cancelled', label: 'Canceló sin reagendar' },
  { key: 'active', label: 'Activos' },
  { key: 'no_visits', label: 'Sin visitas' },
];

function getPaginationRange(currentPage, lastPage) {
  if (lastPage <= 5) {
    return Array.from({ length: lastPage }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(lastPage - 1, currentPage + 1);

  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < lastPage - 1) pages.push('...');
  pages.push(lastPage);

  return pages;
}

function getWhatsAppLink(client, isInactive, barberName = '') {
  const digits = String(client.phone || '').replace(/\D/g, '');
  const cleanPhone = digits.length === 10 ? `52${digits}` : digits;
  const sender = barberName ? `Soy ${barberName} de Mister Barber.` : 'Te escribimos de Mister Barber.';
  const message = client.has_unrescheduled_cancellation
    ? `¡Hola ${client.name}! ${sender} Vi que se canceló tu cita del ${client.last_cancelled_date} y aún no has reagendado, ¿te gustaría apartar un nuevo horario esta semana?`
    : isInactive
      ? `¡Hola ${client.name}! ${sender} Ya pasó más de un mes desde tu último corte, ¿te gustaría programar una cita esta semana?`
      : client.has_loyalty_coupon
        ? `¡Hola ${client.name}! Gracias por tu preferencia en Mister Barber, tienes un cupón de descuento de fidelidad disponible para tu próxima cita.`
        : `¡Hola ${client.name}! ${sender}`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

export function ClientsPage() {
  const { user, isAdmin, isBarbero } = useAuth();
  const inactivePromptCheckedRef = useRef(false);
  const barberDisplayName = user?.barber?.name || '';

  const [clients, setClients] = useState([]);
  const [counts, setCounts] = useState({
    all: 0,
    loyalty: 0,
    inactive: 0,
    cancelled: 0,
    followup: 0,
    active: 0,
    no_visits: 0,
  });
  const [perPage, setPerPage] = useState(20);
  const [meta, setMeta] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 20,
    total: 0,
    from: 0,
    to: 0,
  });

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [historyModal, setHistoryModal] = useState({ open: false, client: null, loading: false });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Modal de recordatorio de clientes por contactar (>1 mes sin corte o cancelaron sin reagendar)
  const [inactiveModal, setInactiveModal] = useState({
    open: false,
    clients: [],
    total: 0,
    inactiveCount: 0,
    cancelledCount: 0,
  });

  const loadClients = useCallback(
    async (queryText = '', activeFilter = 'all', targetPage = 1, pageSize = 20) => {
      setLoading(true);
      try {
        const res = await api.get('/clients', {
          search: queryText.trim() || undefined,
          filter: activeFilter !== 'all' ? activeFilter : undefined,
          per_page: pageSize,
          page: targetPage,
        });
        setClients(res.data || []);
        setHasLoadedOnce(true);
        if (res.meta) {
          setMeta(res.meta);
        }
        if (res.counts) {
          setCounts(res.counts);

          // Al entrar a Clientes, si el barbero (o admin-barbero) tiene clientes con >1 mes sin corte,
          // mostrar una sola vez por sesión un modal invitándolo a escribirles por WhatsApp
          const canShowInactivePrompt = isBarbero || Boolean(user?.barber);
          const sessionKey = `mb_inactive_reminder_${user?.id || 'guest'}`;
          const alreadyShown = (() => {
            try {
              return sessionStorage.getItem(sessionKey) === '1';
            } catch {
              return false;
            }
          })();

          const followupTotal = Number(res.counts.followup ?? res.counts.inactive ?? 0);
          const inactiveCount = Number(res.counts.inactive ?? 0);
          const cancelledCount = Number(res.counts.cancelled ?? 0);

          if (
            canShowInactivePrompt &&
            !inactivePromptCheckedRef.current &&
            !alreadyShown &&
            followupTotal > 0 &&
            !queryText.trim() &&
            activeFilter === 'all'
          ) {
            inactivePromptCheckedRef.current = true;
            try {
              sessionStorage.setItem(sessionKey, '1');
            } catch {
              // ignore
            }

            const followupFromPage = (res.data || []).filter(
              (c) => c.needs_follow_up || c.is_inactive || c.has_unrescheduled_cancellation
            );
            if (followupFromPage.length >= Math.min(5, followupTotal)) {
              setInactiveModal({
                open: true,
                clients: followupFromPage.slice(0, 5),
                total: followupTotal,
                inactiveCount,
                cancelledCount,
              });
            } else {
              api
                .get('/clients', { filter: 'followup', per_page: 5, page: 1 })
                .then((followupRes) => {
                  const list = followupRes.data || [];
                  if (list.length > 0) {
                    setInactiveModal({
                      open: true,
                      clients: list.slice(0, 5),
                      total: followupTotal,
                      inactiveCount,
                      cancelledCount,
                    });
                  }
                })
                .catch(() => {});
            }
          }
        }
      } catch (err) {
        setFeedback({ type: 'error', message: extractErrorMessage(err) });
      } finally {
        setLoading(false);
      }
    },
    [isBarbero, user?.barber, user?.id]
  );

  useEffect(() => {
    const delay = search.trim() ? 180 : 0;
    const timer = setTimeout(() => {
      loadClients(search, filter, page, perPage);
    }, delay);
    return () => clearTimeout(timer);
  }, [search, filter, page, perPage, loadClients]);

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleFilterChange = (nextFilter) => {
    setFilter(nextFilter);
    setPage(1);
  };

  const handlePerPageChange = (nextSize) => {
    setPerPage(nextSize);
    setPage(1);
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', phone: '', email: '' });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (client) => {
    setEditing(client);
    setForm({
      name: client.name || '',
      phone: client.phone || '',
      email: client.email || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const openHistory = async (client) => {
    setHistoryModal({ open: true, client, loading: true });
    try {
      const res = await api.get(`/clients/${client.id}`);
      setHistoryModal({ open: true, client: res.data, loading: false });
    } catch {
      setHistoryModal({ open: true, client, loading: false });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
      };

      if (editing) {
        await api.patch(`/clients/${editing.id}`, payload);
        setFeedback({ type: 'success', message: 'Cliente actualizado correctamente.' });
      } else {
        await api.post('/clients', payload);
        setFeedback({ type: 'success', message: 'Cliente registrado correctamente.' });
      }

      setModalOpen(false);
      loadClients(search, filter, page, perPage);
    } catch (err) {
      setFormError(extractErrorMessage(err, 'No se pudo guardar el cliente.'));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback({ type: '', message: '' });
    try {
      await api.delete(`/clients/${deleteTarget.id}`);
      setFeedback({ type: 'success', message: `Cliente "${deleteTarget.name}" eliminado correctamente.` });
      setDeleteTarget(null);
      loadClients(search, filter, page, perPage);
    } catch (err) {
      setDeleteTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const paginationItems = useMemo(
    () => getPaginationRange(meta.current_page, meta.last_page),
    [meta.current_page, meta.last_page]
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">Mis Clientes</h1>
          <p className="text-xs text-muted">
            Fidelidad: más de 4 citas completadas en 30 días desbloquean descuento a consideración
            del barbero.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn-gold">
          <Plus className="h-4 w-4" />
          Nuevo cliente
        </button>
      </div>

      {/* Feedback */}
      {feedback.message && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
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

      {/* Search + Filter pills */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Buscar nombre, teléfono o correo..."
            className="input-field py-1.5 pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key;
            const count = counts[opt.key] ?? 0;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleFilterChange(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-obsidian bg-obsidian text-gold shadow-sm'
                    : opt.key === 'loyalty' && count > 0
                      ? 'border-gold/50 bg-gold/10 text-gold-dark hover:bg-gold/20'
                      : opt.key === 'inactive' && count > 0
                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : opt.key === 'cancelled' && count > 0
                          ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                          : 'border-sand bg-white text-muted hover:text-obsidian'
                }`}
              >
                {opt.key === 'loyalty' && <Gift className="h-3 w-3" />}
                {opt.key === 'inactive' && <Clock className="h-3 w-3" />}
                {opt.key === 'cancelled' && <AlertTriangle className="h-3 w-3" />}
                <span>{opt.label}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] font-semibold ${
                    active ? 'bg-white/15 text-gold' : 'bg-black/5 text-current'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ultra-compact collapsible client table */}
      {loading && !hasLoadedOnce ? (
        <div className="card p-8 text-center text-sm text-muted">Cargando clientes...</div>
      ) : clients.length === 0 ? (
        <div className="card p-8 text-center">
          <Users className="mx-auto h-8 w-8 text-gold-soft" />
          <h3 className="mt-2 text-sm font-semibold text-obsidian">Sin clientes encontrados</h3>
          <p className="mt-0.5 text-xs text-muted">
            Prueba cambiando el filtro o registra un cliente manualmente.
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Desktop table header */}
          <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto] items-center gap-3 border-b border-sand bg-ivory/80 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted lg:grid">
            <span>Cliente / Contacto</span>
            <span>Última visita</span>
            <span>Fidelidad (30 días)</span>
            <span className="text-right">Acciones</span>
          </div>

          <div className="divide-y divide-sand">
            {clients.map((client) => {
              const lastVisitDate = client.last_appointment_date;
              const daysSince = client.days_since_last_visit;
              const isInactive = Boolean(client.is_inactive);
              const hasCancelledNoReschedule = Boolean(client.has_unrescheduled_cancellation);
              const recentCount = Number(client.recent_completed_count ?? 0);
              const goal = Number(client.loyalty_goal ?? 5);
              const hasCoupon = Boolean(client.has_loyalty_coupon);
              const totalCompleted = Number(client.completed_appointments_count ?? 0);
              const progressPct = Math.min(100, Math.round((recentCount / goal) * 100));

              return (
                <div
                  key={client.id}
                  className={`grid grid-cols-1 items-center gap-2 px-3.5 py-2 transition hover:bg-ivory/60 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto] lg:gap-3 ${
                    hasCoupon ? 'bg-gold/[0.04]' : ''
                  }`}
                >
                  {/* 1. Identity & contact */}
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-obsidian text-[10px] font-semibold text-gold">
                      {getInitials(client.name)}
                      {hasCoupon && (
                        <span
                          className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-white bg-emerald-500"
                          title="Cupón de fidelidad disponible"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0">
                        <p className="truncate text-xs font-semibold text-obsidian">
                          {client.name}
                        </p>
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                          <Phone className="h-3 w-3 shrink-0 text-gold-dark" />
                          {client.phone}
                        </span>
                        {client.email && (
                          <span className="hidden max-w-[160px] items-center gap-1 truncate text-[11px] text-muted xl:inline-flex">
                            <Mail className="h-3 w-3 shrink-0 text-gold-dark" />
                            <span className="truncate">{client.email}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 2. Last visit */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {lastVisitDate ? (
                      <>
                        <span className="font-medium text-obsidian">{lastVisitDate}</span>
                        {isInactive ? (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                            +1 mes ({daysSince}d)
                          </span>
                        ) : (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.2 text-[10px] font-medium text-emerald-700">
                            {daysSince === 0 ? 'Hoy' : `${daysSince}d`}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="italic text-muted/70">Sin cortes</span>
                    )}
                    {hasCancelledNoReschedule && (
                      <span
                        className="rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.2 text-[10px] font-semibold text-rose-800"
                        title={`Canceló el ${client.last_cancelled_date} sin reagendar`}
                      >
                        Canceló ({client.last_cancelled_date})
                      </span>
                    )}
                  </div>

                  {/* 3. Loyalty */}
                  <div className="flex items-center gap-2">
                    {hasCoupon ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-gold bg-gold/15 px-2 py-0.5 text-[10px] font-semibold text-gold-dark">
                        <Gift className="h-3 w-3 shrink-0" />
                        Cupón ({recentCount} citas)
                      </span>
                    ) : (
                      <div className="flex w-full max-w-[160px] items-center gap-1.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand">
                          <div
                            className="h-full rounded-full bg-gold"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[10px] text-muted">
                          <strong className="text-obsidian">{recentCount}</strong>/{goal} ({totalCompleted})
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 4. Compact Actions */}
                  <div className="flex flex-wrap items-center gap-1 lg:justify-end">
                    {client.phone && (
                      <a
                        href={getWhatsAppLink(client, isInactive, barberDisplayName)}
                        target="_blank"
                        rel="noreferrer"
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                          hasCancelledNoReschedule
                            ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                            : isInactive
                              ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              : hasCoupon
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-sand bg-white text-obsidian hover:bg-cream'
                        }`}
                        title={
                          hasCancelledNoReschedule
                            ? 'Invitar a reagendar por WhatsApp'
                            : isInactive
                              ? 'Enviar recordatorio por WhatsApp'
                              : hasCoupon
                                ? 'Avisar cupón de fidelidad por WhatsApp'
                                : 'Escribir por WhatsApp'
                        }
                      >
                        <MessageCircle className="h-3 w-3" />
                        {hasCancelledNoReschedule
                          ? 'Reagendar'
                          : isInactive
                            ? 'Recordar'
                            : hasCoupon
                              ? 'Avisar'
                              : 'WA'}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => openHistory(client)}
                      className="btn-secondary px-2 py-1 text-[11px]"
                      title="Ver historial de citas"
                    >
                      <Calendar className="h-3 w-3" />
                      <span className="hidden sm:inline">Historial</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(client)}
                      className="btn-secondary px-2 py-1 text-[11px]"
                      title="Editar cliente"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(client)}
                        className="btn-danger px-2 py-1 text-[11px]"
                        title="Eliminar cliente"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Windowed Pagination Bar (never overflows width) */}
      {!loading && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sand pt-3 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Mostrando <strong className="text-obsidian">{meta.from}</strong>–
              <strong className="text-obsidian">{meta.to}</strong> de{' '}
              <strong className="text-obsidian">{meta.total}</strong>
            </span>

            <label className="inline-flex items-center gap-1.5">
              <span>Ver:</span>
              <select
                value={perPage}
                onChange={(e) => handlePerPageChange(Number(e.target.value))}
                className="rounded-md border border-sand bg-white px-2 py-1 text-xs font-medium text-obsidian focus:border-gold-dark focus:outline-none"
              >
                <option value={10}>10 / pág.</option>
                <option value={20}>20 / pág.</option>
                <option value={50}>50 / pág.</option>
              </select>
            </label>
          </div>

          {meta.last_page > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={meta.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-sand bg-white px-2 text-xs font-medium text-obsidian transition hover:border-obsidian disabled:opacity-40"
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Anterior</span>
              </button>

              {paginationItems.map((item, idx) =>
                item === '...' ? (
                  <span key={`ellipsis-${idx}`} className="px-1.5 text-xs text-muted">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPage(item)}
                    className={`h-8 min-w-8 rounded-lg border px-2 text-xs font-semibold transition ${
                      item === meta.current_page
                        ? 'border-obsidian bg-obsidian text-gold'
                        : 'border-sand bg-white text-obsidian hover:bg-cream'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={meta.current_page >= meta.last_page}
                onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-sand bg-white px-2 text-xs font-medium text-obsidian transition hover:border-obsidian disabled:opacity-40"
                aria-label="Página siguiente"
              >
                <span className="hidden sm:inline">Siguiente</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Cliente' : 'Nuevo Cliente'}
        subtitle="Nombre y teléfono son obligatorios para poder agendar citas."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Nombre y apellido *
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ej. Miguel Ángel Rivera"
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Teléfono *
            </label>
            <input
              type="text"
              required
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="Ej. 6361234567"
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Correo electrónico (opcional)
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="correo@ejemplo.com"
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="btn-gold">
              {submitting ? 'Guardando...' : editing ? 'Actualizar' : 'Guardar cliente'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Client History Modal */}
      <Modal
        open={historyModal.open}
        onClose={() => setHistoryModal({ open: false, client: null, loading: false })}
        title={historyModal.client?.name || 'Historial'}
        subtitle={historyModal.client?.phone ? `Tel: ${historyModal.client.phone}` : ''}
      >
        {historyModal.client && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sand bg-ivory/70 px-3.5 py-2.5 text-xs">
            <span className="text-muted">
              Citas completadas (últimos 30 días):{' '}
              <strong className="text-obsidian">
                {historyModal.client.recent_completed_count ?? 0}
              </strong>{' '}
              · Total histórico:{' '}
              <strong className="text-obsidian">
                {historyModal.client.completed_appointments_count ?? 0}
              </strong>
            </span>
            {historyModal.client.has_loyalty_coupon && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold bg-gold/15 px-2.5 py-0.5 font-semibold text-gold-dark">
                <Gift className="h-3.5 w-3.5" />
                Descuento de fidelidad disponible
              </span>
            )}
          </div>
        )}

        {historyModal.loading ? (
          <p className="py-6 text-center text-sm text-muted">Cargando historial...</p>
        ) : !historyModal.client?.client_appointments?.length ? (
          <p className="py-6 text-center text-sm text-muted">
            Este cliente aún no tiene citas registradas.
          </p>
        ) : (
          <div className="space-y-2">
            {historyModal.client.client_appointments.map((appt) => {
              const metaStatus = APPOINTMENT_STATUS_META[appt.status] || {
                label: appt.status,
                badgeClass: 'bg-cream text-obsidian border-sand',
              };
              return (
                <div
                  key={appt.id}
                  className="flex items-center justify-between rounded-xl border border-sand bg-ivory/60 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-obsidian">
                      {appt.date} · {formatTimeShort(appt.start_time)} –{' '}
                      {formatTimeShort(appt.end_time)}
                    </p>
                    <p className="text-xs text-muted">
                      {appt.services_summary || appt.service?.name} con {appt.barber?.name}
                      {appt.discount_applied && (
                        <span className="ml-2 inline-flex items-center gap-1 font-semibold text-gold-dark">
                          · Descuento {formatCurrency(appt.discount_amount)}
                        </span>
                      )}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${metaStatus.badgeClass}`}
                  >
                    {metaStatus.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar cliente"
        description={
          deleteTarget
            ? `¿Estás seguro de eliminar a "${deleteTarget.name}" (${deleteTarget.phone})? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar cliente"
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Inactive / Cancelled Follow-Up WhatsApp Suggestion Modal */}
      <Modal
        open={inactiveModal.open}
        onClose={() => setInactiveModal((prev) => ({ ...prev, open: false }))}
        title={
          inactiveModal.total === 1
            ? 'Tienes 1 cliente por contactar para agendar cita'
            : `Tienes ${inactiveModal.total} clientes por contactar para agendar cita`
        }
        subtitle="Clientes con más de un mes sin corte o que cancelaron su cita y no han vuelto a agendar."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p className="leading-relaxed">
              {isBarbero
                ? 'Detectamos clientes tuyos sin visita reciente o con una cita cancelada sin reagendar. Escríbeles un WhatsApp para invitarlos a programar su cita.'
                : 'Detectamos clientes con más de 30 días sin corte o con una cita cancelada sin reagendar. Escríbeles por WhatsApp para reactivar su cita.'}
            </p>
          </div>

          <div className="max-h-72 divide-y divide-sand overflow-y-auto rounded-xl border border-sand bg-white">
            {inactiveModal.clients.map((client) => (
              <div
                key={client.id}
                className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-obsidian text-[11px] font-semibold text-gold">
                    {getInitials(client.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-obsidian">{client.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                      <span>{client.phone}</span>
                      {client.has_unrescheduled_cancellation && (
                        <span className="rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.2 text-[10px] font-semibold text-rose-800">
                          Canceló ({client.last_cancelled_date}) sin reagendar
                        </span>
                      )}
                      {client.is_inactive && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                          Hace {client.days_since_last_visit} días sin corte
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {client.phone && (
                  <a
                    href={getWhatsAppLink(client, Boolean(client.is_inactive), barberDisplayName)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Enviar WhatsApp
                  </a>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-sand pt-3 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={() => setInactiveModal((prev) => ({ ...prev, open: false }))}
              className="btn-secondary w-full sm:w-auto"
            >
              Cerrar
            </button>
            <div className="flex flex-wrap gap-2">
              {inactiveModal.cancelledCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInactiveModal((prev) => ({ ...prev, open: false }));
                    handleFilterChange('cancelled');
                  }}
                  className="btn-secondary w-full border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100 sm:w-auto"
                >
                  Cancelaron ({inactiveModal.cancelledCount})
                </button>
              )}
              {inactiveModal.inactiveCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInactiveModal((prev) => ({ ...prev, open: false }));
                    handleFilterChange('inactive');
                  }}
                  className="btn-gold w-full sm:w-auto"
                >
                  <Clock className="h-4 w-4" />
                  +1 mes sin corte ({inactiveModal.inactiveCount})
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
