import {
  Calendar,
  Check,
  Clock,
  Edit3,
  FileText,
  Gift,
  Mail,
  Phone,
  Scissors,
  User,
  XCircle,
} from 'lucide-react';
import { Modal } from '../Modal';
import {
  APPOINTMENT_STATUS_META,
  formatCurrency,
  formatReadableDate,
  formatTimeShort,
  getInitials,
} from '../../utils/formatters';

export function AppointmentDetailModal({
  appointment,
  open,
  onClose,
  onEdit,
  onStatusChange,
}) {
  if (!appointment) return null;

  const statusMeta = APPOINTMENT_STATUS_META[appointment.status] || {
    label: appointment.status,
    badgeClass: 'bg-cream text-obsidian border-sand',
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Detalle de la cita"
      subtitle={`Cita #${appointment.id}`}
      maxWidth="max-w-lg"
    >
      <div className="space-y-5">
        {/* Cliente y estado */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sand pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-obsidian text-xs font-semibold text-gold">
              {getInitials(appointment.display_client_name || appointment.client?.name)}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted">Cliente</p>
              <p className="text-base font-semibold text-obsidian">
                {appointment.display_client_name || appointment.client?.name || 'Cliente sin nombre'}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                {appointment.guest_name ? (
                  <span className="italic text-muted">Cliente de paso (sin teléfono registrado)</span>
                ) : (
                  <>
                    <a
                      href={`tel:${appointment.client?.phone}`}
                      className="inline-flex items-center gap-1 hover:text-gold-dark"
                    >
                      <Phone className="h-3 w-3 text-gold-dark" />
                      {appointment.client?.phone || 'Sin teléfono'}
                    </a>
                    {appointment.client?.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3 text-gold-dark" />
                        {appointment.client.email}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center border px-3 py-1 text-xs font-medium ${statusMeta.badgeClass}`}
          >
            {statusMeta.label}
          </span>
        </div>

        {/* Detalles en cuadrícula */}
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-3 border border-sand p-3">
            {appointment.barber?.photo_url ? (
              <img
                src={appointment.barber.photo_url}
                alt={appointment.barber.name}
                className="h-9 w-9 shrink-0 rounded-full border border-gold/50 object-cover object-top"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-obsidian text-xs font-semibold text-gold">
                <User className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-muted">Barbero</p>
              <p className="truncate font-medium text-obsidian">{appointment.barber?.name}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 border border-sand p-3">
            <Scissors className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-muted">
                {appointment.services?.length > 1 ? 'Servicios' : 'Servicio'}
              </p>
              <p className="font-medium text-obsidian">
                {appointment.services_summary || appointment.service?.name} (
                {appointment.total_duration_minutes || appointment.service?.duration_minutes} min)
              </p>
              <p className="text-xs font-medium text-gold-dark">
                {appointment.discount_applied && Number(appointment.discount_amount) > 0 ? (
                  <>
                    <span className="mr-1.5 line-through text-muted">
                      {formatCurrency(appointment.total_price ?? appointment.service?.price)}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {formatCurrency(
                        Math.max(
                          0,
                          Number(appointment.total_price ?? appointment.service?.price ?? 0) -
                            Number(appointment.discount_amount || 0)
                        )
                      )}
                    </span>
                  </>
                ) : (
                  formatCurrency(appointment.total_price ?? appointment.service?.price)
                )}
              </p>
              {appointment.discount_applied && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold-dark">
                  <Gift className="h-3 w-3" />
                  {appointment.discount_reason || 'Cupón fidelidad'} (-
                  {formatCurrency(appointment.discount_amount)})
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2.5 border border-sand p-3">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Fecha</p>
              <p className="mt-0.5 font-medium capitalize text-obsidian">
                {formatReadableDate(appointment.date)}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 border border-sand p-3">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Horario</p>
              <p className="mt-0.5 font-medium text-obsidian">
                {formatTimeShort(appointment.start_time)} – {formatTimeShort(appointment.end_time)}
              </p>
            </div>
          </div>
        </div>

        {appointment.notes && (
          <div className="flex items-start gap-2.5 border border-sand bg-cream/40 p-3.5 text-sm">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Notas</p>
              <p className="mt-0.5 text-obsidian">{appointment.notes}</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-sand pt-4">
          {appointment.status !== 'completada' && appointment.status !== 'cancelada' && (
            <button
              type="button"
              onClick={() => {
                onStatusChange(appointment, 'completada');
                onClose();
              }}
              className="inline-flex items-center gap-1.5 border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800 transition hover:bg-emerald-100"
            >
              <Check className="h-4 w-4" />
              Completar
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(appointment);
            }}
            className="btn-secondary"
          >
            <Edit3 className="h-4 w-4" />
            Editar / Reprogramar
          </button>

          {appointment.status !== 'cancelada' && (
            <button
              type="button"
              onClick={() => {
                onStatusChange(appointment, 'cancelada');
                onClose();
              }}
              className="btn-danger"
            >
              <XCircle className="h-4 w-4" />
              Cancelar cita
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
