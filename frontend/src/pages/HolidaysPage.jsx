import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarOff, Edit3, Plus, Repeat, Trash2 } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MONTH_NAMES, formatHolidayMonthDay } from '../utils/formatters';

export function HolidaysPage() {
  const { isAdmin } = useAuth();

  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ month: '12', day: '25', reason: '' });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadHolidays = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/holidays');
      setHolidays(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHolidays();
  }, [loadHolidays]);

  const maxDaysInMonth = useMemo(() => {
    const found = MONTH_NAMES.find((m) => m.value === Number(form.month));
    return found ? found.days : 31;
  }, [form.month]);

  const dayOptions = useMemo(() => {
    const list = [];
    for (let d = 1; d <= maxDaysInMonth; d++) {
      list.push(d);
    }
    return list;
  }, [maxDaysInMonth]);

  const openCreate = () => {
    setEditing(null);
    setForm({ month: '1', day: '1', reason: '' });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (holiday) => {
    setEditing(holiday);
    setForm({
      month: String(holiday.month || 1),
      day: String(holiday.day || 1),
      reason: holiday.reason || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleMonthChange = (nextMonth) => {
    const monthMeta = MONTH_NAMES.find((m) => m.value === Number(nextMonth));
    const maxDay = monthMeta ? monthMeta.days : 31;
    setForm((prev) => ({
      ...prev,
      month: nextMonth,
      day: String(Math.min(Number(prev.day) || 1, maxDay)),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      const payload = {
        month: Number(form.month),
        day: Number(form.day),
        reason: form.reason.trim(),
      };

      if (editing) {
        await api.patch(`/holidays/${editing.id}`, payload);
        setFeedback({ type: 'success', message: 'Día inhábil actualizado.' });
      } else {
        await api.post('/holidays', payload);
        setFeedback({ type: 'success', message: 'Día inhábil recurrente registrado.' });
      }

      setModalOpen(false);
      loadHolidays();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'No se pudo guardar el día inhábil.'));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback({ type: '', message: '' });
    try {
      await api.delete(`/holidays/${deleteTarget.id}`);
      setFeedback({ type: 'success', message: `Día inhábil "${deleteTarget.reason}" eliminado.` });
      setDeleteTarget(null);
      loadHolidays();
    } catch (err) {
      setDeleteTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">Días Inhábiles</h1>
          <p className="mt-0.5 text-sm text-muted">
            Fechas recurrentes por día y mes que se bloquean automáticamente todos los años.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openCreate} className="btn-gold">
            <Plus className="h-4 w-4" />
            Agregar día inhábil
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
        <div className="card p-12 text-center text-sm text-muted">Cargando días inhábiles...</div>
      ) : holidays.length === 0 ? (
        <div className="card p-12 text-center">
          <CalendarOff className="mx-auto h-10 w-10 text-gold-soft" />
          <h3 className="mt-3 text-base font-semibold text-obsidian">
            No hay días inhábiles registrados
          </h3>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="divide-y divide-sand">
            {holidays.map((holiday) => {
              const monthObj = MONTH_NAMES.find((m) => m.value === Number(holiday.month));
              const shortMonth = monthObj ? monthObj.label.slice(0, 3).toUpperCase() : '';

              return (
                <div
                  key={holiday.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-obsidian text-gold">
                      <span className="text-[10px] font-semibold leading-none tracking-wider text-gold/80">
                        {shortMonth}
                      </span>
                      <span className="mt-0.5 text-base font-bold leading-none">
                        {String(holiday.day).padStart(2, '0')}
                      </span>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-obsidian">{holiday.reason}</p>
                        <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold-dark">
                          <Repeat className="h-3 w-3" />
                          Todos los años
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs capitalize text-muted">
                        Cada {formatHolidayMonthDay(holiday)}
                      </p>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(holiday)}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(holiday)}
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
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Día Inhábil' : 'Nuevo Día Inhábil'}
        subtitle="Se capturan únicamente día y mes, y se aplican automáticamente cada año."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Día *
              </label>
              <select
                required
                value={form.day}
                onChange={(e) => setForm((p) => ({ ...p, day: e.target.value }))}
                className="input-field"
              >
                {dayOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Mes *
              </label>
              <select
                required
                value={form.month}
                onChange={(e) => handleMonthChange(e.target.value)}
                className="input-field"
              >
                {MONTH_NAMES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Motivo / Descripción *
            </label>
            <input
              type="text"
              required
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Ej. Navidad, Año Nuevo, Día de la Independencia..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="btn-gold">
              {submitting ? 'Guardando...' : editing ? 'Actualizar' : 'Guardar día inhábil'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar día inhábil"
        description={
          deleteTarget
            ? `¿Estás seguro de eliminar el día inhábil "${deleteTarget.reason}" (${formatHolidayMonthDay(deleteTarget)})? Se volverán a permitir citas en esa fecha.`
            : ''
        }
        confirmLabel="Eliminar día"
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
