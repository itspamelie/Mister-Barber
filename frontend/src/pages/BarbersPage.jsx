import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  DollarSign,
  Edit3,
  Phone,
  Plus,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DAY_NAMES, formatCurrency, formatTimeShort, getInitials } from '../utils/formatters';

function buildScheduleRows(existing = []) {
  const byDay = new Map(existing.map((s) => [Number(s.day_of_week), s]));
  return DAY_NAMES.map(({ value, label }) => {
    const found = byDay.get(value);
    const isWorking = found ? Boolean(found.is_working_day) : value !== 0;
    return {
      day_of_week: value,
      label,
      is_working_day: isWorking,
      start_time: found?.start_time ? formatTimeShort(found.start_time) : '10:00',
      end_time: found?.end_time ? formatTimeShort(found.end_time) : '20:00',
    };
  });
}

export function BarbersPage() {
  const { isAdmin } = useAuth();

  const [barbers, setBarbers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Create / Edit barber modal
  const [barberModalOpen, setBarberModalOpen] = useState(false);
  const [editingBarber, setEditingBarber] = useState(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    daily_rent_amount: '350',
    pays_rent: true,
    is_active: true,
    create_account: false,
    email: '',
    password: '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Schedule modal
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleBarber, setScheduleBarber] = useState(null);
  const [scheduleRows, setScheduleRows] = useState([]);
  const [scheduleError, setScheduleError] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Delete confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadBarbers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/barbers');
      setBarbers(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBarbers();
  }, [loadBarbers]);

  const openCreateBarber = () => {
    setEditingBarber(null);
    setForm({
      name: '',
      phone: '',
      daily_rent_amount: '350',
      pays_rent: true,
      is_active: true,
      create_account: true,
      email: '',
      password: '',
    });
    setPhotoFile(null);
    setFormError('');
    setBarberModalOpen(true);
  };

  const openEditBarber = (barber) => {
    setEditingBarber(barber);
    setForm({
      name: barber.name || '',
      phone: barber.phone || '',
      daily_rent_amount: String(barber.daily_rent_amount ?? 350),
      pays_rent: barber.pays_rent !== undefined ? Boolean(barber.pays_rent) : Number(barber.daily_rent_amount ?? 0) > 0,
      is_active: Boolean(barber.is_active),
      create_account: false,
      email: barber.user?.email || '',
      password: '',
    });
    setPhotoFile(null);
    setFormError('');
    setBarberModalOpen(true);
  };

  const openScheduleModal = (barber) => {
    setScheduleBarber(barber);
    setScheduleRows(buildScheduleRows(barber.schedules || []));
    setScheduleError('');
    setScheduleModalOpen(true);
  };

  const handleSaveBarber = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('name', form.name.trim());
      fd.append('phone', form.phone.trim());
      fd.append('pays_rent', form.pays_rent ? '1' : '0');
      fd.append('daily_rent_amount', form.pays_rent ? form.daily_rent_amount || '350' : '0');
      fd.append('is_active', form.is_active ? '1' : '0');

      if (photoFile) {
        fd.append('photo', photoFile);
      }

      if (editingBarber) {
        fd.append('_method', 'PATCH');
        await api.postForm(`/barbers/${editingBarber.id}`, fd);
        setFeedback({ type: 'success', message: 'Barbero actualizado correctamente.' });
      } else {
        if (form.create_account) {
          fd.append('create_account', '1');
          fd.append('email', form.email.trim());
          fd.append('password', form.password);
        }
        await api.postForm('/barbers', fd);
        setFeedback({ type: 'success', message: 'Barbero registrado con horario inicial.' });
      }

      setBarberModalOpen(false);
      loadBarbers();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'No se pudo guardar el barbero.'));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDeleteBarber = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback({ type: '', message: '' });
    try {
      await api.delete(`/barbers/${deleteTarget.id}`);
      setFeedback({ type: 'success', message: `Barbero "${deleteTarget.name}" eliminado correctamente.` });
      setDeleteTarget(null);
      loadBarbers();
    } catch (err) {
      setDeleteTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveSchedules = async (e) => {
    e.preventDefault();
    if (!scheduleBarber) return;
    setScheduleError('');
    setSavingSchedule(true);

    try {
      await api.put(`/barbers/${scheduleBarber.id}/schedules`, {
        schedules: scheduleRows.map((row) => ({
          day_of_week: row.day_of_week,
          is_working_day: row.is_working_day,
          start_time: row.is_working_day ? row.start_time : null,
          end_time: row.is_working_day ? row.end_time : null,
        })),
      });
      setScheduleModalOpen(false);
      setFeedback({
        type: 'success',
        message: `Horarios de ${scheduleBarber.name} actualizados.`,
      });
      loadBarbers();
    } catch (err) {
      setScheduleError(extractErrorMessage(err, 'No se pudieron actualizar los horarios.'));
    } finally {
      setSavingSchedule(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">Barberos y Horarios</h1>
          <p className="mt-0.5 text-sm text-muted">
            Equipo de barberos, cuota de renta diaria y disponibilidad semanal.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openCreateBarber} className="btn-gold">
            <Plus className="h-4 w-4" />
            Nuevo barbero
          </button>
        )}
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

      {loading ? (
        <div className="card p-12 text-center text-sm text-muted">Cargando barberos...</div>
      ) : barbers.length === 0 ? (
        <div className="card p-12 text-center">
          <Scissors className="mx-auto h-10 w-10 text-gold-soft" />
          <h3 className="mt-3 text-base font-semibold text-obsidian">Sin barberos registrados</h3>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {barbers.map((barber) => {
            const scheduleByDay = new Map(
              (barber.schedules || []).map((s) => [Number(s.day_of_week), s])
            );

            return (
              <div key={barber.id} className="card flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      {barber.photo_url ? (
                        <img
                          src={barber.photo_url}
                          alt={barber.name}
                          className="h-14 w-14 rounded-xl border border-sand object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-obsidian text-base font-bold text-gold">
                          {getInitials(barber.name)}
                        </div>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold text-obsidian">{barber.name}</h2>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              barber.is_active
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {barber.is_active ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-gold-dark" />
                            {barber.phone}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <DollarSign className="h-3.5 w-3.5 text-gold-dark" />
                            {barber.pays_rent === false
                              ? 'Exento de renta'
                              : `Renta: 30% (máx. ${formatCurrency(barber.daily_rent_amount || 350)}/día)`}
                          </span>
                        </div>
                        {barber.user?.email && (
                          <p className="mt-0.5 text-xs text-muted">Acceso: {barber.user.email}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Weekly schedule summary */}
                  <div className="mt-4 grid grid-cols-7 gap-1.5 border-t border-sand pt-4">
                    {DAY_NAMES.map(({ value, short }) => {
                      const sched = scheduleByDay.get(value);
                      const working = sched?.is_working_day;
                      return (
                        <div
                          key={value}
                          className={`rounded-lg border px-1 py-2 text-center ${
                            working
                              ? 'border-sand bg-ivory text-obsidian'
                              : 'border-transparent bg-cream/60 text-muted/60'
                          }`}
                        >
                          <p className="text-[11px] font-semibold">{short}</p>
                          <p className="mt-0.5 text-[10px] leading-tight">
                            {working
                              ? `${formatTimeShort(sched.start_time)}\n${formatTimeShort(sched.end_time)}`
                              : 'Libre'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isAdmin && (
                  <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-sand pt-4">
                    <button
                      type="button"
                      onClick={() => openScheduleModal(barber)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Horarios
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditBarber(barber)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(barber)}
                      className="btn-danger px-2.5 py-1.5 text-xs"
                      title="Eliminar"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Barber Create / Edit Modal */}
      <Modal
        open={barberModalOpen}
        onClose={() => setBarberModalOpen(false)}
        title={editingBarber ? 'Editar Barbero' : 'Nuevo Barbero'}
        subtitle="Configura datos del barbero, fotografía y cuota de renta diaria."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveBarber} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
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
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Tope máx. renta diaria (MXN)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={!form.pays_rent}
                value={form.pays_rent ? form.daily_rent_amount : '0'}
                onChange={(e) => setForm((p) => ({ ...p, daily_rent_amount: e.target.value }))}
                className="input-field disabled:bg-cream/70 disabled:text-muted"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Fotografía (opcional)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-sand bg-ivory px-3.5 py-2.5 text-xs text-muted hover:border-gold-dark hover:text-obsidian">
                <Upload className="h-4 w-4 shrink-0 text-gold-dark" />
                <span className="truncate">{photoFile ? photoFile.name : 'Seleccionar imagen...'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2.5 text-sm text-obsidian">
              <input
                type="checkbox"
                checked={form.pays_rent}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    pays_rent: e.target.checked,
                    daily_rent_amount:
                      e.target.checked && Number(p.daily_rent_amount) <= 0
                        ? '350'
                        : p.daily_rent_amount,
                  }))
                }
                className="h-4 w-4 rounded border-sand accent-obsidian"
              />
              Paga renta diaria (30% de ingresos del día, tope máximo)
            </label>

            <label className="flex items-center gap-2.5 text-sm text-obsidian">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                className="h-4 w-4 rounded border-sand accent-obsidian"
              />
              Barbero activo (disponible para agendar citas)
            </label>
          </div>

          {!editingBarber && (
            <div className="space-y-3 rounded-xl border border-sand bg-ivory/70 p-4">
              <label className="flex items-center gap-2.5 text-sm font-medium text-obsidian">
                <input
                  type="checkbox"
                  checked={form.create_account}
                  onChange={(e) => setForm((p) => ({ ...p, create_account: e.target.checked }))}
                  className="h-4 w-4 rounded border-sand accent-obsidian"
                />
                Crear cuenta de acceso para que gestione su propia agenda
              </label>

              {form.create_account && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Correo *</label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="barbero@misterbarber.com"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">
                      Contraseña *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder="Mín. 6 caracteres"
                      className="input-field"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button
              type="button"
              onClick={() => setBarberModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="btn-gold">
              {submitting ? 'Guardando...' : editingBarber ? 'Actualizar' : 'Guardar barbero'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Schedule Modal */}
      <Modal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title={`Horarios — ${scheduleBarber?.name || ''}`}
        subtitle="Define qué días trabaja y su horario de entrada y salida."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveSchedules} className="space-y-4">
          {scheduleError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {scheduleError}
            </div>
          )}

          <div className="space-y-2.5">
            {scheduleRows.map((row, idx) => (
              <div
                key={row.day_of_week}
                className="grid grid-cols-1 items-center gap-3 rounded-xl border border-sand bg-ivory/60 px-4 py-3 sm:grid-cols-12"
              >
                <label className="flex items-center gap-2.5 sm:col-span-4">
                  <input
                    type="checkbox"
                    checked={row.is_working_day}
                    onChange={(e) =>
                      setScheduleRows((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, is_working_day: e.target.checked } : item
                        )
                      )
                    }
                    className="h-4 w-4 rounded border-sand accent-obsidian"
                  />
                  <span className="text-sm font-medium text-obsidian">{row.label}</span>
                </label>

                {row.is_working_day ? (
                  <div className="grid grid-cols-2 gap-2 sm:col-span-8">
                    <input
                      type="time"
                      required
                      value={row.start_time}
                      onChange={(e) =>
                        setScheduleRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, start_time: e.target.value } : item
                          )
                        )
                      }
                      className="input-field py-1.5"
                    />
                    <input
                      type="time"
                      required
                      value={row.end_time}
                      onChange={(e) =>
                        setScheduleRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, end_time: e.target.value } : item
                          )
                        )
                      }
                      className="input-field py-1.5"
                    />
                  </div>
                ) : (
                  <div className="text-xs italic text-muted sm:col-span-8">Día de descanso</div>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button
              type="button"
              onClick={() => setScheduleModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingSchedule} className="btn-gold">
              {savingSchedule ? 'Guardando...' : 'Guardar horarios'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar barbero"
        description={
          deleteTarget
            ? `¿Estás seguro de eliminar a "${deleteTarget.name}" del equipo? Si tiene citas registradas, te recomendamos desactivarlo en su lugar.`
            : ''
        }
        confirmLabel="Eliminar barbero"
        loading={deleting}
        onConfirm={confirmDeleteBarber}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
