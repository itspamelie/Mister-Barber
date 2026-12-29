import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  Edit3,
  Gift,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  APPOINTMENT_STATUS_META,
  formatCurrency,
  formatReadableDate,
  formatTimeShort,
  getInitials,
  getTodayISO,
  shiftDateISO,
} from '../utils/formatters';
import { minutesToHourLabel, timeToMinutes } from '../components/agenda/agendaUtils';

function getNearestSaturdayISO() {
  const now = new Date();
  const day = now.getDay(); // 6 = Saturday
  const diff = (6 - day + 7) % 7;
  const sat = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const y = sat.getFullYear();
  const m = String(sat.getMonth() + 1).padStart(2, '0');
  const d = String(sat.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSaturdayISO(iso) {
  if (!iso) return false;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 6;
}

function getElValleWhatsAppUrl(client) {
  const digits = String(client.phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const cleanPhone = digits.length === 10 ? `52${digits}` : digits;
  const text = client.has_unrescheduled_cancellation
    ? `¡Hola ${client.name}! Soy Angélica de Barber El Valle. Vi que cancelaste tu cita de sábado, ¿te apartamos espacio este próximo sábado?`
    : client.is_inactive
      ? `¡Hola ${client.name}! Soy Angélica de Barber El Valle. Ya pasó más de un mes desde tu último corte, ¿te agendamos cita para este sábado?`
      : `¡Hola ${client.name}! Te escribe Angélica de Barber El Valle.`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function ElVallePage() {
  const [activeTab, setActiveTab] = useState('agenda'); // 'agenda' | 'clients' | 'stats' | 'services'
  const [selectedSaturday, setSelectedSaturday] = useState(getNearestSaturdayISO);
  const [selectedMonth, setSelectedMonth] = useState(() => getNearestSaturdayISO().slice(0, 7));

  const [appointments, setAppointments] = useState([]);
  const [clients, setClients] = useState([]);
  const [clientCounts, setClientCounts] = useState({
    all: 0,
    loyalty: 0,
    inactive: 0,
    cancelled: 0,
    followup: 0,
  });
  const [clientSearch, setClientSearch] = useState('');
  const [clientFilter, setClientFilter] = useState('all');
  const elValleFollowupCheckedRef = useRef(false);
  const [historyModal, setHistoryModal] = useState({ open: false, client: null, loading: false });
  const [followupModal, setFollowupModal] = useState({
    open: false,
    clients: [],
    total: 0,
    inactiveCount: 0,
    cancelledCount: 0,
  });
  const [services, setServices] = useState([]);
  const [dashboard, setDashboard] = useState(null);

  const [loadingAgenda, setLoadingAgenda] = useState(true);
  const [loadingClients, setLoadingClients] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Modal Cita El Valle
  const [apptModalOpen, setApptModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState(null);
  const [clientMode, setClientMode] = useState('existing');
  const [apptForm, setApptForm] = useState({
    client_id: '',
    quick_name: '',
    quick_phone: '',
    quick_email: '',
    service_ids: [],
    date: getNearestSaturdayISO(),
    start_time: '',
    status: 'confirmada',
    discount_applied: false,
    discount_amount: '',
    discount_reason: 'Cupón de fidelidad',
    notes: '',
  });
  const [availability, setAvailability] = useState(null);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [apptError, setApptError] = useState('');
  const [savingAppt, setSavingAppt] = useState(false);

  // Modal Cliente El Valle
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [clientForm, setClientForm] = useState({ name: '', phone: '', email: '', notes: '' });
  const [clientFormError, setClientFormError] = useState('');
  const [savingClient, setSavingClient] = useState(false);

  // Modal Servicio El Valle
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [serviceForm, setServiceForm] = useState({
    name: '',
    duration_minutes: '30',
    price: '180',
    is_active: true,
  });
  const [serviceError, setServiceError] = useState('');
  const [savingService, setSavingService] = useState(false);

  // Modal Detalle de Cita desde Gantt
  const [detailAppt, setDetailAppt] = useState(null);

  // Confirmaciones
  const [deleteTarget, setDeleteTarget] = useState(null); // { kind: 'appointment'|'client'|'service', item }
  const [deleting, setDeleting] = useState(false);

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

  const loadAppointments = useCallback(async () => {
    setLoadingAgenda(true);
    try {
      const res = await api.get('/el-valle/appointments', { date: selectedSaturday });
      setAppointments(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoadingAgenda(false);
    }
  }, [selectedSaturday]);

  const loadServices = useCallback(async () => {
    try {
      const res = await api.get('/el-valle/services');
      setServices(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    }
  }, []);

  const loadClients = useCallback(async (q = '', f = 'all') => {
    setLoadingClients(true);
    try {
      const res = await api.get('/el-valle/clients', {
        search: q.trim() || undefined,
        filter: f !== 'all' ? f : undefined,
      });
      setClients(res.data || []);
      if (res.counts) {
        setClientCounts(res.counts);

        const followupTotal = Number(res.counts.followup ?? 0);
        const sessionKey = 'mb_inactive_reminder_el_valle';
        const alreadyShown = (() => {
          try {
            return sessionStorage.getItem(sessionKey) === '1';
          } catch {
            return false;
          }
        })();

        if (
          !elValleFollowupCheckedRef.current &&
          !alreadyShown &&
          followupTotal > 0 &&
          !q.trim() &&
          f === 'all'
        ) {
          elValleFollowupCheckedRef.current = true;
          try {
            sessionStorage.setItem(sessionKey, '1');
          } catch {
            // ignore
          }
          const list = (res.data || []).filter(
            (c) => c.needs_follow_up || c.is_inactive || c.has_unrescheduled_cancellation
          );
          if (list.length > 0) {
            setFollowupModal({
              open: true,
              clients: list.slice(0, 5),
              total: followupTotal,
              inactiveCount: Number(res.counts.inactive ?? 0),
              cancelledCount: Number(res.counts.cancelled ?? 0),
            });
          }
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoadingClients(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const res = await api.get('/el-valle/dashboard', {
        date: selectedSaturday,
        month: selectedMonth,
      });
      setDashboard(res.data || null);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoadingDashboard(false);
    }
  }, [selectedSaturday, selectedMonth]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (activeTab === 'clients') {
      loadClients(clientSearch, clientFilter);
    } else if (activeTab === 'services') {
      loadServices();
    }
  }, [activeTab, clientSearch, clientFilter, loadClients, loadServices]);

  // Consultar disponibilidad real en sábados dentro del modal
  const serviceIdsKey = apptForm.service_ids.join(',');
  useEffect(() => {
    if (!apptModalOpen || !apptForm.date || apptForm.service_ids.length === 0) {
      setAvailability(null);
      return;
    }
    let active = true;
    setLoadingAvail(true);
    api
      .get('/el-valle/availability', {
        date: apptForm.date,
        service_ids: serviceIdsKey,
        step_minutes: 15,
        ignore_appointment_id: editingAppt?.id || undefined,
      })
      .then((res) => {
        if (active) setAvailability(res.data || null);
      })
      .catch(() => {
        if (active) setAvailability(null);
      })
      .finally(() => {
        if (active) setLoadingAvail(false);
      });
    return () => {
      active = false;
    };
  }, [apptModalOpen, apptForm.date, serviceIdsKey, apptForm.service_ids.length, editingAppt?.id]);

  const activeServices = useMemo(() => services.filter((s) => s.is_active), [services]);

  const selectedServicesList = useMemo(() => {
    const byId = new Map(services.map((s) => [String(s.id), s]));
    return apptForm.service_ids.map((id) => byId.get(String(id))).filter(Boolean);
  }, [services, apptForm.service_ids]);

  const modalTotalDuration = useMemo(
    () => selectedServicesList.reduce((acc, s) => acc + Number(s.duration_minutes || 0), 0),
    [selectedServicesList]
  );
  const modalTotalPrice = useMemo(
    () => selectedServicesList.reduce((acc, s) => acc + Number(s.price || 0), 0),
    [selectedServicesList]
  );
  const selectedModalClient = useMemo(
    () => clients.find((c) => String(c.id) === String(apptForm.client_id)) || null,
    [clients, apptForm.client_id]
  );
  const modalParsedDiscount = apptForm.discount_applied
    ? Math.min(modalTotalPrice || Infinity, Math.max(0, Number(apptForm.discount_amount) || 0))
    : 0;
  const modalFinalPrice = Math.max(0, modalTotalPrice - modalParsedDiscount);

  const openClientHistory = async (client) => {
    setHistoryModal({ open: true, client, loading: true });
    try {
      const res = await api.get(`/el-valle/clients/${client.id}`);
      setHistoryModal({ open: true, client: res.data, loading: false });
    } catch {
      setHistoryModal({ open: true, client, loading: false });
    }
  };

  const openNewAppointment = async (presetStartTime = '') => {
    setEditingAppt(null);
    setApptError('');
    setClientMode('existing');

    const [svcsRes, clisRes] = await Promise.all([
      services.length === 0 ? api.get('/el-valle/services').catch(() => ({ data: [] })) : Promise.resolve({ data: services }),
      api.get('/el-valle/clients').catch(() => ({ data: [] })),
    ]);

    const loadedServices = svcsRes.data || [];
    const loadedClients = clisRes.data || [];
    if (services.length === 0) setServices(loadedServices);
    setClients(loadedClients);

    const firstActive = loadedServices.find((s) => s.is_active);
    setApptForm({
      client_id: '',
      quick_name: '',
      quick_phone: '',
      quick_email: '',
      service_ids: firstActive ? [String(firstActive.id)] : [],
      date: selectedSaturday,
      start_time: typeof presetStartTime === 'string' ? presetStartTime : '',
      status: 'confirmada',
      discount_applied: false,
      discount_amount: '',
      discount_reason: 'Cupón de fidelidad',
      notes: '',
    });
    if (loadedClients.length === 0) setClientMode('quick');
    setApptModalOpen(true);
  };

  const openEditAppointment = async (appt) => {
    setEditingAppt(appt);
    setApptError('');
    setClientMode('existing');
    if (services.length === 0) await loadServices();
    if (clients.length === 0) await loadClients();

    const ids =
      Array.isArray(appt.services) && appt.services.length > 0
        ? appt.services.map((s) => String(s.id))
        : appt.service_id
          ? [String(appt.service_id)]
          : [];

    setApptForm({
      client_id: String(appt.client_id),
      quick_name: '',
      quick_phone: '',
      quick_email: '',
      service_ids: ids,
      date: appt.date,
      start_time: formatTimeShort(appt.start_time),
      status: appt.status,
      discount_applied: Boolean(appt.discount_applied),
      discount_amount: appt.discount_applied ? String(appt.discount_amount || '') : '',
      discount_reason: appt.discount_reason || 'Cupón de fidelidad',
      notes: appt.notes || '',
    });
    setApptModalOpen(true);
  };

  const handleSaveAppointment = async (e) => {
    e.preventDefault();
    setApptError('');

    if (!isSaturdayISO(apptForm.date)) {
      setApptError('Barber El Valle opera únicamente los días sábados. Selecciona un sábado.');
      return;
    }
    if (apptForm.service_ids.length === 0) {
      setApptError('Selecciona al menos un servicio.');
      return;
    }
    if (!apptForm.start_time) {
      setApptError('Selecciona una hora disponible.');
      return;
    }

    setSavingAppt(true);
    try {
      const payload = {
        service_ids: apptForm.service_ids.map(Number),
        date: apptForm.date,
        start_time: apptForm.start_time,
        status: apptForm.status,
        discount_applied: apptForm.discount_applied,
        discount_amount: apptForm.discount_applied ? Number(apptForm.discount_amount || 0) : 0,
        discount_reason: apptForm.discount_applied ? apptForm.discount_reason : null,
        notes: apptForm.notes.trim() || null,
      };

      if (clientMode === 'existing') {
        if (!apptForm.client_id) {
          setApptError('Selecciona un cliente o registra uno nuevo.');
          setSavingAppt(false);
          return;
        }
        payload.client_id = Number(apptForm.client_id);
      } else {
        payload.client = {
          name: apptForm.quick_name.trim(),
          phone: apptForm.quick_phone.trim(),
          email: apptForm.quick_email.trim() || null,
        };
      }

      if (editingAppt) {
        await api.patch(`/el-valle/appointments/${editingAppt.id}`, payload);
        setFeedback({ type: 'success', message: 'Cita de Barber El Valle actualizada.' });
      } else {
        await api.post('/el-valle/appointments', payload);
        setFeedback({ type: 'success', message: 'Cita de Barber El Valle agendada.' });
      }

      setApptModalOpen(false);
      setSelectedSaturday(apptForm.date);
      setSelectedMonth(apptForm.date.slice(0, 7));
      loadAppointments();
      loadDashboard();
      window.dispatchEvent(new Event('mb:notifications-refresh'));
    } catch (err) {
      setApptError(extractErrorMessage(err, 'No se pudo guardar la cita.'));
    } finally {
      setSavingAppt(false);
    }
  };

  const handleQuickStatus = async (appt, status) => {
    try {
      await api.patch(`/el-valle/appointments/${appt.id}`, { status });
      setFeedback({ type: 'success', message: `Cita marcada como ${status}.` });
      loadAppointments();
      loadDashboard();
      window.dispatchEvent(new Event('mb:notifications-refresh'));
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    }
  };

  const handleSaveClient = async (e) => {
    e.preventDefault();
    setClientFormError('');
    setSavingClient(true);
    try {
      const payload = {
        name: clientForm.name.trim(),
        phone: clientForm.phone.trim(),
        email: clientForm.email.trim() || null,
        notes: clientForm.notes.trim() || null,
      };
      if (editingClient) {
        await api.patch(`/el-valle/clients/${editingClient.id}`, payload);
        setFeedback({ type: 'success', message: 'Cliente actualizado.' });
      } else {
        await api.post('/el-valle/clients', payload);
        setFeedback({ type: 'success', message: 'Cliente de Barber El Valle registrado.' });
      }
      setClientModalOpen(false);
      loadClients(clientSearch, clientFilter);
      loadDashboard();
    } catch (err) {
      setClientFormError(extractErrorMessage(err, 'No se pudo guardar el cliente.'));
    } finally {
      setSavingClient(false);
    }
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    setServiceError('');
    setSavingService(true);
    try {
      const payload = {
        name: serviceForm.name.trim(),
        duration_minutes: Number(serviceForm.duration_minutes),
        price: Number(serviceForm.price),
        is_active: serviceForm.is_active,
      };
      if (editingService) {
        await api.patch(`/el-valle/services/${editingService.id}`, payload);
        setFeedback({ type: 'success', message: 'Servicio actualizado.' });
      } else {
        await api.post('/el-valle/services', payload);
        setFeedback({ type: 'success', message: 'Servicio creado.' });
      }
      setServiceModalOpen(false);
      loadServices();
    } catch (err) {
      setServiceError(extractErrorMessage(err, 'No se pudo guardar el servicio.'));
    } finally {
      setSavingService(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'appointment') {
        await api.delete(`/el-valle/appointments/${deleteTarget.item.id}`);
        loadAppointments();
        loadDashboard();
        window.dispatchEvent(new Event('mb:notifications-refresh'));
      } else if (deleteTarget.kind === 'client') {
        await api.delete(`/el-valle/clients/${deleteTarget.item.id}`);
        loadClients(clientSearch, clientFilter);
        loadDashboard();
      } else if (deleteTarget.kind === 'service') {
        await api.delete(`/el-valle/services/${deleteTarget.item.id}`);
        loadServices();
      }
      setFeedback({ type: 'success', message: 'Registro eliminado correctamente.' });
      setDeleteTarget(null);
    } catch (err) {
      setDeleteTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const shiftSaturday = (weeks) => {
    const next = shiftDateISO(selectedSaturday, weeks * 7);
    setSelectedSaturday(next);
    setSelectedMonth(next.slice(0, 7));
  };

  const monthlySaturdays = useMemo(() => dashboard?.monthly?.saturdays || [], [dashboard]);
  const maxSatRevenue = useMemo(
    () => Math.max(...monthlySaturdays.map((s) => Number(s.daily_revenue || 0)), 500),
    [monthlySaturdays]
  );

  // Configuración de Gráfica de Gantt (09:00 – 22:00 por defecto)
  const ganttBounds = useMemo(() => {
    let startHour = 9;
    let endHour = 22;
    appointments.forEach((a) => {
      const sH = Math.floor(timeToMinutes(a.start_time) / 60);
      const eH = Math.ceil(timeToMinutes(a.end_time) / 60);
      if (sH < startHour) startHour = sH;
      if (eH > endHour) endHour = eH;
    });
    const hours = [];
    for (let h = startHour; h < endHour; h++) {
      hours.push(h);
    }
    return {
      startHour,
      endHour,
      startMin: startHour * 60,
      endMin: endHour * 60,
      totalMinutes: (endHour - startHour) * 60,
      hours,
    };
  }, [appointments]);

  const ganttSortedAppointments = useMemo(
    () => [...appointments].sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)),
    [appointments]
  );

  const showGanttNowLine =
    selectedSaturday === getTodayISO() &&
    nowMinutes >= ganttBounds.startMin &&
    nowMinutes <= ganttBounds.endMin;
  const ganttNowLeftPct =
    ((nowMinutes - ganttBounds.startMin) / ganttBounds.totalMinutes) * 100;

  return (
    <div className="space-y-5">
      {/* Distinctive Header Banner for Barber El Valle */}
      <div className="flex flex-col gap-4 rounded-2xl border border-gold/50 bg-obsidian p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-gold px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-obsidian">
              <MapPin className="h-3 w-3" />
              Solo Sábados · 09:00 – 22:00
            </span>
            <span className="text-[11px] text-white/60">Negocio independiente de Angélica</span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-white">Barber El Valle</h1>
          <p className="mt-0.5 text-xs text-white/75">
            Agenda exclusiva de sábados, clientes propios, servicios e ingresos separados de Mister
            Barber.
          </p>
        </div>

        <button type="button" onClick={() => openNewAppointment()} className="btn-gold shrink-0">
          <Plus className="h-4 w-4" />
          Nueva cita (Sábado)
        </button>
      </div>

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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-sand pb-3">
        {[
          { id: 'agenda', label: 'Agenda Sábados', icon: Calendar },
          { id: 'clients', label: `Clientes (${dashboard?.total_clients ?? 0})`, icon: Users },
          { id: 'stats', label: 'Ingresos y Estadísticas', icon: BarChart3 },
          { id: 'services', label: 'Servicios El Valle', icon: Sparkles },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-obsidian text-gold shadow-sm'
                  : 'border border-sand bg-white text-muted hover:text-obsidian'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: AGENDA SÁBADOS ==================== */}
      {activeTab === 'agenda' && (
        <div className="space-y-4">
          {/* Saturday Selector Bar */}
          <div className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
              <button
                type="button"
                onClick={() => shiftSaturday(-1)}
                className="btn-secondary shrink-0 px-2.5 py-2"
                title="Sábado anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0 flex-1 text-center sm:min-w-[190px] sm:flex-none">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-dark">
                  Sábado seleccionado
                </p>
                <p className="truncate text-sm font-bold capitalize text-obsidian">
                  {formatReadableDate(selectedSaturday)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => shiftSaturday(1)}
                className="btn-secondary shrink-0 px-2.5 py-2"
                title="Siguiente sábado"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nearest = getNearestSaturdayISO();
                  setSelectedSaturday(nearest);
                  setSelectedMonth(nearest.slice(0, 7));
                }}
                className="btn-secondary w-full justify-center py-2 text-xs sm:w-auto"
              >
                Próximo sábado
              </button>
            </div>

            {dashboard?.daily && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="rounded-lg border border-sand bg-ivory px-3 py-1.5">
                  Citas: <strong className="text-obsidian">{dashboard.daily.appointments_count}</strong>
                </span>
                <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-800">
                  Ingresos: <strong>{formatCurrency(dashboard.daily.daily_revenue)}</strong>
                </span>
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-900">
                  Libres: <strong>{dashboard.daily.free_hours}h</strong>
                </span>
              </div>
            )}
          </div>

          {/* Upcoming Saturdays Quick Pills */}
          {dashboard?.upcoming_saturdays?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {dashboard.upcoming_saturdays.map((sat) => {
                const active = sat.date === selectedSaturday;
                return (
                  <button
                    key={sat.date}
                    type="button"
                    onClick={() => {
                      setSelectedSaturday(sat.date);
                      setSelectedMonth(sat.date.slice(0, 7));
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-obsidian bg-obsidian text-gold'
                        : 'border-sand bg-white text-obsidian hover:border-gold'
                    }`}
                  >
                    Sáb {sat.date} · {sat.appointments_count} citas · {formatCurrency(sat.daily_revenue)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Saturday Gantt Chart */}
          {loadingAgenda && appointments.length === 0 ? (
            <div className="card p-10 text-center text-sm text-muted">Cargando gráfica de Gantt...</div>
          ) : (
            <div className="space-y-4">
              {/* Desktop Horizontal Gantt */}
              <div className="hidden overflow-x-auto border border-sand bg-white md:block">
                <div className="min-w-[820px]">
                  {/* Time Header */}
                  <div className="grid grid-cols-[210px_minmax(0,1fr)] border-b border-sand bg-ivory/80">
                    <div className="flex items-center gap-2 border-r border-sand px-4 py-3 text-xs font-semibold uppercase tracking-wider text-obsidian">
                      <Scissors className="h-3.5 w-3.5 text-gold-dark" />
                      Estación El Valle
                    </div>
                    <div
                      className="grid"
                      style={{
                        gridTemplateColumns: `repeat(${ganttBounds.hours.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {ganttBounds.hours.map((hour) => (
                        <div
                          key={hour}
                          className="border-r border-sand/80 px-2 py-3 text-center text-[11px] font-semibold text-muted last:border-r-0"
                        >
                          {minutesToHourLabel(hour * 60)}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Angélica · Barber El Valle Gantt Track */}
                  <div className="grid grid-cols-[210px_minmax(0,1fr)]">
                    {/* Left label column */}
                    <div className="flex flex-col justify-center border-r border-sand bg-white px-4 py-5">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-obsidian text-xs font-bold text-gold ring-1 ring-gold/60">
                          EV
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-obsidian">Angélica</p>
                          <p className="text-[11px] text-muted">Sáb · 09:00 – 22:00</p>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px]">
                        <span className="rounded bg-obsidian px-2 py-0.5 font-semibold text-gold">
                          {appointments.filter((a) => a.status !== 'cancelada').length} activas
                        </span>
                        {dashboard?.daily && (
                          <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                            {formatCurrency(dashboard.daily.daily_revenue)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right timeline track */}
                    <div className="relative h-28 bg-white">
                      {/* Clickable empty hour slots */}
                      <div
                        className="grid h-full"
                        style={{
                          gridTemplateColumns: `repeat(${ganttBounds.hours.length}, minmax(0, 1fr))`,
                        }}
                      >
                        {ganttBounds.hours.map((hour) => {
                          const hh = `${String(hour).padStart(2, '0')}:00`;
                          return (
                            <button
                              key={hour}
                              type="button"
                              onClick={() => openNewAppointment(hh)}
                              className="group relative border-r border-sand/70 transition hover:bg-gold/10 last:border-r-0"
                              title={`Agendar en Barber El Valle a las ${hh}`}
                            >
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
                                <span className="inline-flex items-center gap-0.5 rounded bg-obsidian/90 px-1.5 py-0.5 text-[10px] font-semibold text-gold shadow-sm">
                                  <Plus className="h-2.5 w-2.5" />
                                  {hh}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Half-hour subtle guides */}
                      <div
                        className="pointer-events-none absolute inset-0 grid"
                        style={{
                          gridTemplateColumns: `repeat(${ganttBounds.hours.length * 2}, minmax(0, 1fr))`,
                        }}
                      >
                        {Array.from({ length: ganttBounds.hours.length * 2 }).map((_, i) => (
                          <div
                            key={i}
                            className={i % 2 === 0 ? 'border-r border-dashed border-sand/40' : ''}
                          />
                        ))}
                      </div>

                      {/* Current time red line */}
                      {showGanttNowLine && (
                        <div
                          style={{ left: `${ganttNowLeftPct}%` }}
                          className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-red-600"
                        >
                          <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-600" />
                        </div>
                      )}

                      {/* Appointment Gantt blocks */}
                      {ganttSortedAppointments.map((appt) => {
                        const sMin = timeToMinutes(appt.start_time);
                        const eMin = Math.max(sMin + 15, timeToMinutes(appt.end_time));
                        const leftPct = Math.max(
                          0,
                          ((sMin - ganttBounds.startMin) / ganttBounds.totalMinutes) * 100
                        );
                        const widthPct = Math.max(
                          2.2,
                          Math.min(
                            100 - leftPct,
                            ((eMin - sMin) / ganttBounds.totalMinutes) * 100
                          )
                        );

                        const blockStyle =
                          appt.status === 'cancelada'
                            ? 'border-dashed border-slate-300 bg-slate-100/90 text-slate-500 opacity-65'
                            : appt.status === 'completada'
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm hover:bg-emerald-100'
                              : appt.status === 'pendiente'
                                ? 'border-amber-500 bg-amber-50 text-amber-950 shadow-sm hover:bg-amber-100'
                                : 'border-gold bg-obsidian text-white shadow-md hover:bg-charcoal';

                        const subTextStyle =
                          appt.status === 'confirmada' ? 'text-gold' : 'text-current/75';

                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={() => setDetailAppt(appt)}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            title={`${appt.client?.name || 'Cliente'} · ${formatTimeShort(appt.start_time)}–${formatTimeShort(appt.end_time)} · ${appt.services_summary || appt.service?.name}`}
                            className={`absolute bottom-2.5 top-2.5 z-10 flex flex-col justify-between overflow-hidden rounded-lg border-l-4 border px-2 py-1.5 text-left transition ${blockStyle}`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`truncate text-[11px] font-bold leading-tight ${
                                  appt.status === 'cancelada' ? 'line-through' : ''
                                }`}
                              >
                                {appt.client?.name || 'Cliente'}
                              </p>
                              <p className={`truncate text-[10px] font-medium ${subTextStyle}`}>
                                {formatTimeShort(appt.start_time)}–{formatTimeShort(appt.end_time)}
                              </p>
                            </div>
                            <p className="truncate text-[10px] opacity-85">
                              {appt.services_summary || appt.service?.name}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Legend bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand bg-ivory/60 px-4 py-2 text-[11px] text-muted">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-obsidian ring-1 ring-gold" />
                      Confirmada
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                      Pendiente
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                      Completada
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-400 bg-slate-200" />
                      Cancelada
                    </span>
                  </div>
                  <span>Haz clic en un espacio libre para agendar o en una cita para gestionarla.</span>
                </div>
              </div>

              {/* Mobile Compact Gantt List */}
              <div className="space-y-2.5 md:hidden">
                {ganttSortedAppointments.length === 0 ? (
                  <div className="card p-8 text-center">
                    <Calendar className="mx-auto h-8 w-8 text-gold-soft" />
                    <p className="mt-2 text-sm font-semibold text-obsidian">
                      Sin citas este sábado
                    </p>
                    <button
                      type="button"
                      onClick={() => openNewAppointment('09:00')}
                      className="btn-gold mt-3 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agendar cita
                    </button>
                  </div>
                ) : (
                  ganttSortedAppointments.map((appt) => {
                    const statusMeta = APPOINTMENT_STATUS_META[appt.status] || {
                      label: appt.status,
                      badgeClass: 'bg-cream text-obsidian border-sand',
                    };
                    return (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => setDetailAppt(appt)}
                        className="card flex w-full items-center justify-between gap-3 p-3.5 text-left"
                      >
                        <div className="flex items-center gap-3">
                          <div className="rounded-lg bg-obsidian px-2.5 py-1.5 text-center text-xs font-bold text-gold">
                            <div>{formatTimeShort(appt.start_time)}</div>
                            <div className="text-[10px] font-normal text-white/65">
                              {formatTimeShort(appt.end_time)}
                            </div>
                          </div>
                          <div>
                            <p className="text-xs font-bold text-obsidian">{appt.client?.name}</p>
                            <p className="text-[11px] text-muted">
                              {appt.services_summary || appt.service?.name}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CLIENTES EL VALLE ==================== */}
      {activeTab === 'clients' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Buscar cliente de El Valle..."
                className="input-field py-1.5 pl-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'all', label: `Todos (${clientCounts.all || 0})` },
                { key: 'loyalty', label: `Cupón (${clientCounts.loyalty || 0})` },
                { key: 'inactive', label: `+1 mes (${clientCounts.inactive || 0})` },
                { key: 'cancelled', label: `Canceló (${clientCounts.cancelled || 0})` },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setClientFilter(pill.key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    clientFilter === pill.key
                      ? 'border-obsidian bg-obsidian text-gold'
                      : 'border-sand bg-white text-muted hover:text-obsidian'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setEditingClient(null);
                  setClientForm({ name: '', phone: '', email: '', notes: '' });
                  setClientFormError('');
                  setClientModalOpen(true);
                }}
                className="btn-gold py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo cliente
              </button>
            </div>
          </div>

          {loadingClients && clients.length === 0 ? (
            <div className="card p-10 text-center text-sm text-muted">Cargando clientes...</div>
          ) : clients.length === 0 ? (
            <div className="card p-10 text-center">
              <Users className="mx-auto h-9 w-9 text-gold-soft" />
              <p className="mt-2 text-sm font-semibold text-obsidian">
                Sin clientes registrados en Barber El Valle
              </p>
            </div>
          ) : (
            <div className="card divide-y divide-sand overflow-hidden">
              {clients.map((client) => {
                const waUrl = getElValleWhatsAppUrl(client);
                return (
                  <div
                    key={client.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-obsidian text-[11px] font-bold text-gold">
                        {getInitials(client.name)}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-obsidian">{client.name}</span>
                          <span className="text-xs text-muted">{client.phone}</span>
                          {client.has_loyalty_coupon && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-gold bg-gold/15 px-2 py-0.2 text-[10px] font-semibold text-gold-dark">
                              <Gift className="h-3 w-3" />
                              Cupón fidelidad
                            </span>
                          )}
                          {client.is_inactive && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.2 text-[10px] font-semibold text-amber-800">
                              +1 mes ({client.days_since_last_visit}d)
                            </span>
                          )}
                          {client.has_unrescheduled_cancellation && (
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.2 text-[10px] font-semibold text-rose-800">
                              Canceló ({client.last_cancelled_date})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted">
                          {client.completed_appointments_count} cortes completados
                          {client.last_appointment_date
                            ? ` · Último: ${client.last_appointment_date}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openClientHistory(client)}
                        className="btn-secondary px-2 py-1 text-xs"
                        title="Ver historial de citas en El Valle"
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Historial</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingClient(client);
                          setClientForm({
                            name: client.name || '',
                            phone: client.phone || '',
                            email: client.email || '',
                            notes: client.notes || '',
                          });
                          setClientFormError('');
                          setClientModalOpen(true);
                        }}
                        className="btn-secondary px-2 py-1 text-xs"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'client', item: client })}
                        className="btn-danger px-2 py-1 text-xs"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: INGRESOS Y ESTADÍSTICAS ==================== */}
      {activeTab === 'stats' && (
        <div className="space-y-5">
          <div className="flex items-center justify-end gap-2">
            <span className="text-xs font-medium text-muted">Mes:</span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="input-field w-auto py-1.5 text-xs"
            />
          </div>

          {loadingDashboard && !dashboard ? (
            <div className="card p-10 text-center text-sm text-muted">Cargando estadísticas...</div>
          ) : dashboard ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="card bg-obsidian p-5 text-ivory">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gold">
                      Ingresos del Sábado
                    </span>
                    <DollarSign className="h-4 w-4 text-gold" />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold">
                    {formatCurrency(dashboard.daily?.daily_revenue)}
                  </p>
                  <p className="mt-1 text-xs text-ivory/75">
                    {dashboard.daily?.appointments_count ?? 0} citas ({dashboard.date})
                  </p>
                </div>

                <div className="card border-emerald-200 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                      Ingresos del Mes
                    </span>
                    <TrendingUp className="h-4 w-4 text-emerald-700" />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-emerald-800">
                    {formatCurrency(dashboard.monthly?.revenue)}
                  </p>
                  <p className="mt-1 text-xs text-emerald-700">
                    {dashboard.monthly?.appointments_count ?? 0} citas en{' '}
                    {dashboard.monthly?.saturdays_count ?? 0} sábados
                  </p>
                </div>

                <div className="card border-amber-200 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                      Ocupación Mensual
                    </span>
                    <Clock className="h-4 w-4 text-amber-700" />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-amber-900">
                    {dashboard.monthly?.occupancy_rate ?? 0}%
                  </p>
                  <p className="mt-1 text-xs text-amber-800">
                    {dashboard.monthly?.booked_hours ?? 0}h ocupadas ·{' '}
                    {dashboard.monthly?.free_hours ?? 0}h libres
                  </p>
                </div>

                <div className="card p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Clientes Únicos Mes
                    </span>
                    <Users className="h-4 w-4 text-gold-dark" />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-obsidian">
                    {dashboard.monthly?.unique_clients_count ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Total cartera El Valle: {dashboard.total_clients ?? 0}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                {/* Bar Chart per Saturday of the month */}
                <div className="card p-5 lg:col-span-8">
                  <h2 className="flex items-center gap-2 border-b border-sand pb-3 text-sm font-semibold text-obsidian">
                    <BarChart3 className="h-4 w-4 text-gold-dark" />
                    Ingresos por Sábado del Mes ({dashboard.month})
                  </h2>

                  <div className="overflow-x-auto">
                    <div className="min-w-[320px]">
                      <div className="mt-5 flex h-56 items-end gap-3 border-b border-l border-sand px-3 pb-2 pt-6 sm:gap-4 sm:px-4">
                        {monthlySaturdays.map((sat) => {
                          const rev = Number(sat.daily_revenue || 0);
                          const pct = rev > 0 ? Math.max(10, Math.min(90, (rev / maxSatRevenue) * 90)) : 4;
                          return (
                            <button
                              key={sat.date}
                              type="button"
                              onClick={() => {
                                setSelectedSaturday(sat.date);
                                setActiveTab('agenda');
                              }}
                              className="group flex h-full flex-1 flex-col items-center justify-end"
                            >
                              <span className="mb-1 text-xs font-bold text-obsidian">
                                ${Math.round(rev)}
                              </span>
                              <div
                                style={{ height: `${pct}%` }}
                                className={`w-full max-w-[60px] rounded-t-lg transition-all ${
                                  rev > 0 ? 'bg-obsidian ring-1 ring-gold group-hover:bg-gold' : 'bg-sand'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex gap-3 px-3 sm:gap-4 sm:px-4">
                        {monthlySaturdays.map((sat) => (
                          <div key={sat.date} className="flex-1 text-center text-[11px]">
                            <p className="font-semibold text-obsidian">{sat.date.slice(5)}</p>
                            <p className="text-[10px] text-muted">{sat.appointments_count} citas</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Top Services */}
                <div className="card p-5 lg:col-span-4">
                  <h2 className="flex items-center gap-2 border-b border-sand pb-3 text-sm font-semibold text-obsidian">
                    <Scissors className="h-4 w-4 text-gold-dark" />
                    Servicios del Mes
                  </h2>
                  {!dashboard.monthly?.top_services?.length ? (
                    <p className="py-10 text-center text-xs text-muted">
                      Sin servicios registrados este mes.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {dashboard.monthly.top_services.map((svc) => (
                        <div
                          key={svc.name}
                          className="flex items-center justify-between rounded-lg border border-sand bg-ivory/60 px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-obsidian">{svc.name}</p>
                            <p className="text-[11px] text-muted">{svc.count} veces</p>
                          </div>
                          <span className="font-bold text-gold-dark">
                            {formatCurrency(svc.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ==================== TAB 4: SERVICIOS EL VALLE ==================== */}
      {activeTab === 'services' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingService(null);
                setServiceForm({ name: '', duration_minutes: '30', price: '180', is_active: true });
                setServiceError('');
                setServiceModalOpen(true);
              }}
              className="btn-gold text-xs"
            >
              <Plus className="h-4 w-4" />
              Nuevo servicio El Valle
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((svc) => (
              <div key={svc.id} className="card flex items-center justify-between p-4">
                <div>
                  <p className="font-semibold text-obsidian">{svc.name}</p>
                  <p className="text-xs text-muted">
                    {svc.duration_minutes} min ·{' '}
                    <strong className="text-gold-dark">{formatCurrency(svc.price)}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingService(svc);
                      setServiceForm({
                        name: svc.name,
                        duration_minutes: String(svc.duration_minutes),
                        price: String(svc.price),
                        is_active: Boolean(svc.is_active),
                      });
                      setServiceError('');
                      setServiceModalOpen(true);
                    }}
                    className="btn-secondary px-2 py-1 text-xs"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: 'service', item: svc })}
                    className="btn-danger px-2 py-1 text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== MODAL: NUEVA / EDITAR CITA EL VALLE ==================== */}
      <Modal
        open={apptModalOpen}
        onClose={() => setApptModalOpen(false)}
        title={editingAppt ? 'Editar Cita — Barber El Valle' : 'Nueva Cita — Barber El Valle'}
        subtitle="Solo disponible para días sábados (09:00 – 22:00)."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveAppointment} className="space-y-4">
          {apptError && (
            <div className="flex items-start gap-2 rounded-lg border-l-4 border-red-600 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{apptError}</span>
            </div>
          )}

          {/* Cliente */}
          <div className="rounded-xl border border-sand p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                1. Cliente El Valle
              </span>
              {!editingAppt && (
                <div className="inline-flex border border-sand text-xs">
                  <button
                    type="button"
                    onClick={() => setClientMode('existing')}
                    className={`px-2.5 py-1 font-medium ${
                      clientMode === 'existing' ? 'bg-obsidian text-gold' : 'text-muted'
                    }`}
                  >
                    Existente
                  </button>
                  <button
                    type="button"
                    onClick={() => setClientMode('quick')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 font-medium ${
                      clientMode === 'quick' ? 'bg-obsidian text-gold' : 'text-muted'
                    }`}
                  >
                    <UserPlus className="h-3 w-3" />
                    Nuevo rápido
                  </button>
                </div>
              )}
            </div>

            {clientMode === 'existing' ? (
              <div className="space-y-2.5">
                <select
                  required
                  value={apptForm.client_id}
                  onChange={(e) => setApptForm((p) => ({ ...p, client_id: e.target.value }))}
                  className="input-field text-xs"
                >
                  <option value="">Seleccionar cliente...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.phone}
                      {c.has_loyalty_coupon ? ' ★ Cupón fidelidad' : ''}
                    </option>
                  ))}
                </select>

                {(selectedModalClient?.has_loyalty_coupon || apptForm.discount_applied) && (
                  <div className="rounded-lg border border-gold/60 bg-gold/10 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-gold-dark">
                        <Gift className="h-4 w-4 shrink-0" />
                        {selectedModalClient?.has_loyalty_coupon
                          ? `Cupón de fidelidad disponible (${selectedModalClient.recent_completed_count} citas en 30 días)`
                          : 'Descuento de fidelidad aplicado'}
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-obsidian">
                        <input
                          type="checkbox"
                          checked={apptForm.discount_applied}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setApptForm((p) => ({
                              ...p,
                              discount_applied: checked,
                              discount_amount:
                                checked && !p.discount_amount && modalTotalPrice > 0
                                  ? String(Math.round(modalTotalPrice * 0.2))
                                  : p.discount_amount,
                            }));
                          }}
                          className="h-4 w-4 accent-obsidian"
                        />
                        Aplicar descuento
                      </label>
                    </div>

                    {apptForm.discount_applied && (
                      <div className="mt-2.5 grid gap-2.5 border-t border-gold/30 pt-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-obsidian">
                            Monto descuento (MXN)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max={modalTotalPrice > 0 ? modalTotalPrice : undefined}
                            step="1"
                            value={apptForm.discount_amount}
                            onChange={(e) =>
                              setApptForm((p) => ({ ...p, discount_amount: e.target.value }))
                            }
                            placeholder="Ej. 50"
                            className="input-field bg-white py-1.5 text-xs"
                          />
                          {modalTotalPrice > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {[
                                { label: '20%', val: Math.round(modalTotalPrice * 0.2) },
                                { label: '50%', val: Math.round(modalTotalPrice * 0.5) },
                                { label: 'Gratis', val: modalTotalPrice },
                              ].map((preset) => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() =>
                                    setApptForm((p) => ({
                                      ...p,
                                      discount_amount: String(preset.val),
                                    }))
                                  }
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
                              value={apptForm.discount_reason}
                              onChange={(e) =>
                                setApptForm((p) => ({ ...p, discount_reason: e.target.value }))
                              }
                              className="input-field bg-white py-1.5 text-xs"
                            />
                          </div>
                          {modalTotalPrice > 0 && (
                            <p className="mt-1.5 text-right text-[11px] text-obsidian">
                              Total a cobrar:{' '}
                              <strong className="text-sm text-emerald-800">
                                {formatCurrency(modalFinalPrice)}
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
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={apptForm.quick_name}
                  onChange={(e) => setApptForm((p) => ({ ...p, quick_name: e.target.value }))}
                  placeholder="Nombre del cliente *"
                  className="input-field text-xs"
                />
                <input
                  type="text"
                  required
                  value={apptForm.quick_phone}
                  onChange={(e) => setApptForm((p) => ({ ...p, quick_phone: e.target.value }))}
                  placeholder="Teléfono *"
                  className="input-field text-xs"
                />
              </div>
            )}
          </div>

          {/* Fecha (Sábado) */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
                Fecha (solo Sábados) *
              </label>
              <input
                type="date"
                required
                value={apptForm.date}
                onChange={(e) =>
                  setApptForm((p) => ({ ...p, date: e.target.value, start_time: '' }))
                }
                className={`input-field text-xs ${
                  !isSaturdayISO(apptForm.date) ? 'border-red-500 ring-1 ring-red-300' : ''
                }`}
              />
              {!isSaturdayISO(apptForm.date) && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  Esta fecha no es sábado. Elige un sábado.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
                Estado
              </label>
              <select
                value={apptForm.status}
                onChange={(e) => setApptForm((p) => ({ ...p, status: e.target.value }))}
                className="input-field text-xs"
              >
                <option value="confirmada">Confirmada</option>
                <option value="pendiente">Pendiente</option>
                {editingAppt && <option value="completada">Completada</option>}
                {editingAppt && <option value="cancelada">Cancelada</option>}
              </select>
            </div>
          </div>

          {/* Servicios múltiples */}
          <div className="rounded-xl border border-sand p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                2. Servicios *
              </span>
              {modalTotalDuration > 0 && (
                <span className="rounded-full bg-gold/15 px-2.5 py-0.5 text-xs font-semibold text-gold-dark">
                  {modalTotalDuration} min · {formatCurrency(modalTotalPrice)}
                </span>
              )}
            </div>
            <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {(editingAppt ? services : activeServices).map((s) => {
                const idStr = String(s.id);
                const checked = apptForm.service_ids.includes(idStr);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setApptForm((p) => ({
                        ...p,
                        service_ids: p.service_ids.includes(idStr)
                          ? p.service_ids.filter((x) => x !== idStr)
                          : [...p.service_ids, idStr],
                      }))
                    }
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      checked
                        ? 'border-obsidian bg-obsidian text-white'
                        : 'border-sand bg-ivory/60 text-obsidian hover:border-gold'
                    }`}
                  >
                    <span className="truncate font-medium">{s.name}</span>
                    <span className={checked ? 'text-gold' : 'text-muted'}>
                      {s.duration_minutes}m · {formatCurrency(s.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Horarios disponibles del sábado */}
          <div className="rounded-xl border border-sand p-3.5">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">
              3. Horarios disponibles (Sábado 09:00 – 22:00)
            </span>
            {loadingAvail ? (
              <div className="flex items-center gap-2 py-3 text-xs text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-gold-dark" />
                Consultando horarios...
              </div>
            ) : !availability?.available ? (
              <p className="text-xs font-medium text-red-700">
                {availability?.reason || 'Selecciona un sábado y servicio.'}
              </p>
            ) : (
              <div className="grid max-h-36 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
                {availability.slots.map((slot) => (
                  <button
                    key={slot.start_time}
                    type="button"
                    onClick={() => setApptForm((p) => ({ ...p, start_time: slot.start_time }))}
                    className={`rounded border py-1.5 text-xs font-semibold transition ${
                      apptForm.start_time === slot.start_time
                        ? 'border-obsidian bg-obsidian text-gold'
                        : 'border-sand bg-white text-obsidian hover:border-gold'
                    }`}
                  >
                    {slot.start_time}
                  </button>
                ))}
              </div>
            )}
          </div>

          <textarea
            rows={2}
            value={apptForm.notes}
            onChange={(e) => setApptForm((p) => ({ ...p, notes: e.target.value }))}
            placeholder="Notas (opcional)..."
            className="input-field text-xs"
          />

          <div className="flex justify-end gap-2 border-t border-sand pt-3">
            <button type="button" onClick={() => setApptModalOpen(false)} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={savingAppt} className="btn-gold">
              {savingAppt ? 'Guardando...' : editingAppt ? 'Actualizar cita' : 'Agendar cita'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Cliente El Valle */}
      <Modal
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        title={editingClient ? 'Editar Cliente El Valle' : 'Nuevo Cliente El Valle'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveClient} className="space-y-3.5">
          {clientFormError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {clientFormError}
            </div>
          )}
          <input
            type="text"
            required
            value={clientForm.name}
            onChange={(e) => setClientForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="Nombre y apellido *"
            className="input-field"
          />
          <input
            type="text"
            required
            value={clientForm.phone}
            onChange={(e) => setClientForm((p) => ({ ...p, phone: e.target.value }))}
            placeholder="Teléfono *"
            className="input-field"
          />
          <input
            type="email"
            value={clientForm.email}
            onChange={(e) => setClientForm((p) => ({ ...p, email: e.target.value }))}
            placeholder="Correo (opcional)"
            className="input-field"
          />
          <div className="flex justify-end gap-2 border-t border-sand pt-3">
            <button
              type="button"
              onClick={() => setClientModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingClient} className="btn-gold">
              {savingClient ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Servicio El Valle */}
      <Modal
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title={editingService ? 'Editar Servicio El Valle' : 'Nuevo Servicio El Valle'}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleSaveService} className="space-y-3.5">
          {serviceError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {serviceError}
            </div>
          )}
          <input
            type="text"
            required
            value={serviceForm.name}
            onChange={(e) => setServiceForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="Nombre del servicio *"
            className="input-field"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Duración (min)</label>
              <input
                type="number"
                required
                min="5"
                value={serviceForm.duration_minutes}
                onChange={(e) => setServiceForm((p) => ({ ...p, duration_minutes: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Precio (MXN)</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={serviceForm.price}
                onChange={(e) => setServiceForm((p) => ({ ...p, price: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-sand pt-3">
            <button
              type="button"
              onClick={() => setServiceModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingService} className="btn-gold">
              {savingService ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Detalle de Cita El Valle (al hacer clic en la gráfica de Gantt) */}
      <Modal
        open={Boolean(detailAppt)}
        onClose={() => setDetailAppt(null)}
        title={detailAppt?.client?.name || 'Detalle de Cita'}
        subtitle={
          detailAppt
            ? `Sábado ${detailAppt.date} · ${formatTimeShort(detailAppt.start_time)} – ${formatTimeShort(detailAppt.end_time)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {detailAppt && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2 rounded-xl border border-sand bg-ivory/70 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-muted">Estado</span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    (APPOINTMENT_STATUS_META[detailAppt.status] || {}).badgeClass ||
                    'border-sand bg-white text-obsidian'
                  }`}
                >
                  {(APPOINTMENT_STATUS_META[detailAppt.status] || {}).label || detailAppt.status}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Teléfono</span>
                <span className="font-semibold text-obsidian">{detailAppt.client?.phone || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted">Servicios</span>
                <span className="text-right font-semibold text-obsidian">
                  {detailAppt.services_summary || detailAppt.service?.name}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-sand pt-2">
                <span className="font-medium text-obsidian">Total</span>
                <span className="font-display text-base font-bold text-emerald-800">
                  {formatCurrency(
                    Math.max(
                      0,
                      Number(detailAppt.total_price || 0) -
                        (detailAppt.discount_applied ? Number(detailAppt.discount_amount || 0) : 0)
                    )
                  )}
                </span>
              </div>
              {detailAppt.notes && (
                <p className="border-t border-sand pt-2 italic text-muted">
                  Notas: {detailAppt.notes}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {detailAppt.client?.phone && (
                <a
                  href={getElValleWhatsAppUrl(detailAppt.client)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              )}
              {detailAppt.status !== 'completada' && detailAppt.status !== 'cancelada' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailAppt;
                    setDetailAppt(null);
                    handleQuickStatus(target, 'completada');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completar
                </button>
              )}
              {detailAppt.status !== 'cancelada' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailAppt;
                    setDetailAppt(null);
                    handleQuickStatus(target, 'cancelada');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancelar
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = detailAppt;
                  setDetailAppt(null);
                  openEditAppointment(target);
                }}
                className="btn-secondary py-2 text-xs"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Editar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailAppt;
                  setDetailAppt(null);
                  setDeleteTarget({ kind: 'appointment', item: target });
                }}
                className="btn-danger py-2 text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Historial Cliente El Valle */}
      <Modal
        open={historyModal.open}
        onClose={() => setHistoryModal({ open: false, client: null, loading: false })}
        title={historyModal.client?.name || 'Historial Barber El Valle'}
        subtitle={historyModal.client?.phone ? `Tel: ${historyModal.client.phone}` : ''}
      >
        {historyModal.client && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sand bg-ivory/70 px-3.5 py-2.5 text-xs">
            <span className="text-muted">
              Últimos 30 días:{' '}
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
                Cupón de fidelidad disponible
              </span>
            )}
          </div>
        )}

        {historyModal.loading ? (
          <p className="py-6 text-center text-sm text-muted">Cargando historial...</p>
        ) : !historyModal.client?.appointments?.length ? (
          <p className="py-6 text-center text-sm text-muted">
            Este cliente aún no tiene citas registradas en Barber El Valle.
          </p>
        ) : (
          <div className="space-y-2">
            {historyModal.client.appointments.map((appt) => {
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
                      Sáb {appt.date} · {formatTimeShort(appt.start_time)} –{' '}
                      {formatTimeShort(appt.end_time)}
                    </p>
                    <p className="text-xs text-muted">
                      {appt.services_summary || appt.service?.name}
                      {appt.discount_applied && (
                        <span className="ml-2 font-semibold text-gold-dark">
                          · Desc. {formatCurrency(appt.discount_amount)}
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

      {/* Modal Automático de Recordatorio WhatsApp — Clientes El Valle */}
      <Modal
        open={followupModal.open}
        onClose={() => setFollowupModal((p) => ({ ...p, open: false }))}
        title={
          followupModal.total === 1
            ? 'Barber El Valle: 1 cliente por contactar'
            : `Barber El Valle: ${followupModal.total} clientes por contactar`
        }
        subtitle="Clientes de El Valle con más de un mes sin corte o que cancelaron sin reagendar."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p className="leading-relaxed">
              Escríbeles un WhatsApp rápido para invitarlos a apartar su espacio este próximo sábado
              en Barber El Valle.
            </p>
          </div>

          <div className="max-h-72 divide-y divide-sand overflow-y-auto rounded-xl border border-sand bg-white">
            {followupModal.clients.map((client) => {
              const waUrl = getElValleWhatsAppUrl(client);
              return (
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
                            Canceló ({client.last_cancelled_date})
                          </span>
                        )}
                        {client.is_inactive && (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                            Hace {client.days_since_last_visit}d sin corte
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Enviar WhatsApp
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-sand pt-3 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={() => setFollowupModal((p) => ({ ...p, open: false }))}
              className="btn-secondary w-full sm:w-auto"
            >
              Cerrar
            </button>
            <div className="flex flex-wrap gap-2">
              {followupModal.cancelledCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFollowupModal((p) => ({ ...p, open: false }));
                    setClientFilter('cancelled');
                  }}
                  className="btn-secondary border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100"
                >
                  Cancelaron ({followupModal.cancelledCount})
                </button>
              )}
              {followupModal.inactiveCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFollowupModal((p) => ({ ...p, open: false }));
                    setClientFilter('inactive');
                  }}
                  className="btn-gold"
                >
                  <Clock className="h-4 w-4" />
                  +1 mes ({followupModal.inactiveCount})
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Confirmar eliminación"
        description="¿Estás segura de eliminar este registro de Barber El Valle? Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
