import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  CheckCheck,
  Clock,
  MessageCircle,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { api } from '../services/api';

const TYPE_META = {
  upcoming_appointment: {
    label: 'Cita próxima',
    icon: Clock,
    iconClass: 'bg-obsidian text-gold',
    pillClass: 'border-gold/40 bg-gold/10 text-gold-dark',
  },
  daily_agenda: {
    label: 'Cortes de hoy',
    icon: Calendar,
    iconClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  inactive_client: {
    label: 'Reconectar cliente',
    icon: UserCheck,
    iconClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    pillClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
};

export function NotificationBell() {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const lastFetchedAtRef = useRef(0);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async (showSpinner = false, fresh = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await api.get('/notifications', null, { fresh });
      setNotifications(res.data || []);
      setUnreadCount(Number(res.unread_count ?? 0));
      lastFetchedAtRef.current = Date.now();
    } catch {
      // Silencioso en polling del header
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferir ligeramente la primera consulta para dar prioridad a la vista principal al iniciar sesión
    const initialTimer = setTimeout(() => {
      fetchNotifications(false, false);
    }, 350);

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchNotifications(false, true);
      }
    }, 180000);

    const handleRefreshEvent = () => {
      fetchNotifications(false, true);
    };

    window.addEventListener('mb:notifications-refresh', handleRefreshEvent);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      window.removeEventListener('mb:notifications-refresh', handleRefreshEvent);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return;

    if (Date.now() - lastFetchedAtRef.current > 15000) {
      fetchNotifications(true);
    }

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, fetchNotifications]);

  const markRead = async (notif) => {
    if (notif.read_at) return;
    try {
      const res = await api.patch(`/notifications/${notif.id}/read`);
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notif.id ? { ...item, read_at: new Date().toISOString() } : item
        )
      );
      if (res?.unread_count !== undefined) {
        setUnreadCount(Number(res.unread_count));
      } else {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/notifications/read-all');
      const nowIso = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || nowIso })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition ${
          open
            ? 'border-obsidian bg-obsidian text-gold'
            : 'border-sand bg-white text-obsidian hover:border-gold hover:text-gold-dark'
        }`}
        aria-label="Notificaciones"
        title="Notificaciones"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-50 w-[330px] max-w-[92vw] overflow-hidden rounded-xl border border-sand bg-white shadow-2xl sm:w-[390px]">
          {/* Panel header */}
          <div className="flex items-center justify-between border-b border-sand bg-ivory/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-obsidian">Notificaciones</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-obsidian px-2 py-0.5 text-[10px] font-semibold text-gold">
                  {unreadCount} {unreadCount === 1 ? 'nueva' : 'nuevas'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-gold-dark transition hover:bg-gold/10"
                  title="Marcar todas como leídas"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Leer todas
                </button>
              )}
              <button
                type="button"
                onClick={() => fetchNotifications(true, true)}
                className="rounded-md p-1.5 text-muted transition hover:bg-cream hover:text-obsidian"
                title="Actualizar notificaciones"
                aria-label="Actualizar notificaciones"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Notifications list */}
          <div className="max-h-[420px] divide-y divide-sand overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted">Cargando notificaciones...</div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center">
                <Bell className="mx-auto h-7 w-7 text-gold-soft" />
                <p className="mt-2 text-xs font-medium text-obsidian">Sin notificaciones por ahora</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Aquí aparecerán tus cortes del día, citas próximas y recordatorios de clientes sin
                  corte reciente.
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const meta = TYPE_META[notif.type] || TYPE_META.daily_agenda;
                const Icon = meta.icon;
                const isUnread = !notif.read_at;
                const whatsappUrl = notif.data?.whatsapp_url || null;

                return (
                  <div
                    key={notif.id}
                    onClick={() => markRead(notif)}
                    className={`cursor-pointer px-4 py-3 transition hover:bg-ivory/70 ${
                      isUnread ? 'bg-gold/[0.06]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.iconClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.2 text-[10px] font-semibold ${meta.pillClass}`}
                            >
                              {meta.label}
                            </span>
                            {notif.data?.source === 'el_valle' && (
                              <span className="inline-flex rounded-full border border-obsidian/20 bg-obsidian px-2 py-0.2 text-[10px] font-semibold text-gold">
                                El Valle
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {notif.notification_date && (
                              <span className="text-[10px] text-muted">
                                {notif.notification_date}
                              </span>
                            )}
                            {isUnread && (
                              <span
                                className="h-2 w-2 rounded-full bg-gold-dark"
                                title="Sin leer"
                              />
                            )}
                          </div>
                        </div>

                        <p className="mt-1 text-xs font-semibold text-obsidian">{notif.title}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                          {notif.message}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {whatsappUrl && (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                markRead(notif);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              Invitar por WhatsApp
                            </a>
                          )}

                          {(notif.type === 'upcoming_appointment' ||
                            notif.type === 'daily_agenda') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                markRead(notif);
                                setOpen(false);
                                navigate(notif.data?.route || '/panel');
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-sand bg-white px-2.5 py-1 text-[11px] font-medium text-obsidian transition hover:border-obsidian"
                            >
                              <Calendar className="h-3 w-3 text-gold-dark" />
                              {notif.data?.source === 'el_valle' ? 'Ver El Valle' : 'Ver agenda'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
