import { useCallback, useEffect, useState } from 'react';
import { Clock, Edit3, Image as ImageIcon, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatCurrency } from '../utils/formatters';

function getDefaultServicePhoto(serviceName = '') {
  const normalized = serviceName.trim().toLowerCase();
  if (normalized.includes('corte') && normalized.includes('barba')) return '/imgs/barberia3.jpg';
  if (normalized.includes('barba')) return '/imgs/barba.png';
  if (normalized.includes('vip')) return '/imgs/barberia5.jpg';
  if (normalized.includes('corte')) return '/imgs/corte_cabello.jpg';
  return '/imgs/barberia.jpg';
}

export function ServicesPage() {
  const { isAdmin } = useAuth();

  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    duration_minutes: '30',
    price: '',
    is_active: true,
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/services');
      setServices(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', duration_minutes: '30', price: '', is_active: true });
    setPhotoFile(null);
    setRemovePhoto(false);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (service) => {
    setEditing(service);
    setForm({
      name: service.name || '',
      duration_minutes: String(service.duration_minutes ?? 30),
      price: service.price !== null && service.price !== undefined ? String(service.price) : '',
      is_active: Boolean(service.is_active),
    });
    setPhotoFile(null);
    setRemovePhoto(false);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('name', form.name.trim());
      fd.append('duration_minutes', String(Number(form.duration_minutes)));
      if (form.price !== '') {
        fd.append('price', String(Number(form.price)));
      }
      fd.append('is_active', form.is_active ? '1' : '0');

      if (photoFile) {
        fd.append('photo', photoFile);
      } else if (editing && removePhoto) {
        fd.append('remove_photo', '1');
      }

      if (editing) {
        fd.append('_method', 'PATCH');
        await api.postForm(`/services/${editing.id}`, fd);
        setFeedback({ type: 'success', message: 'Servicio actualizado correctamente.' });
      } else {
        await api.postForm('/services', fd);
        setFeedback({ type: 'success', message: 'Servicio creado correctamente.' });
      }

      setModalOpen(false);
      loadServices();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'No se pudo guardar el servicio.'));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback({ type: '', message: '' });
    try {
      await api.delete(`/services/${deleteTarget.id}`);
      setFeedback({ type: 'success', message: `Servicio "${deleteTarget.name}" eliminado correctamente.` });
      setDeleteTarget(null);
      loadServices();
    } catch (err) {
      setDeleteTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const modalPreviewSrc =
    photoPreview ||
    (!removePhoto && editing?.photo_url) ||
    getDefaultServicePhoto(form.name || editing?.name || '');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">Servicios</h1>
          <p className="mt-0.5 text-sm text-muted">
            Catálogo de categorías de cita, duración automática, precios e imágenes para el sitio
            público.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openCreate} className="btn-gold">
            <Plus className="h-4 w-4" />
            Nuevo servicio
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
        <div className="card p-12 text-center text-sm text-muted">Cargando servicios...</div>
      ) : services.length === 0 ? (
        <div className="card p-12 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-gold-soft" />
          <h3 className="mt-3 text-base font-semibold text-obsidian">Sin servicios</h3>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((service) => {
            const fallbackPhoto = getDefaultServicePhoto(service.name);
            const photoSrc = service.photo_url || fallbackPhoto;

            return (
              <div key={service.id} className="card flex flex-col justify-between overflow-hidden">
                <div>
                  <div className="relative h-32 w-full overflow-hidden bg-obsidian">
                    <img
                      src={photoSrc}
                      alt={service.name}
                      onError={(e) => {
                        if (e.currentTarget.src !== window.location.origin + fallbackPhoto) {
                          e.currentTarget.src = fallbackPhoto;
                        }
                      }}
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute right-2.5 top-2.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm ${
                        service.is_active
                          ? 'border-emerald-200 bg-emerald-50/95 text-emerald-800'
                          : 'border-slate-200 bg-slate-100/95 text-slate-600'
                      }`}
                    >
                      {service.is_active ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>

                  <div className="p-4">
                    <h2 className="text-base font-semibold text-obsidian">{service.name}</h2>

                    <p className="mt-2 font-display text-2xl font-bold text-obsidian">
                      {formatCurrency(service.price)}
                    </p>

                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
                      <Clock className="h-3.5 w-3.5 text-gold-dark" />
                      Duración: {service.duration_minutes} minutos
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex justify-end gap-2 border-t border-sand px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openEdit(service)}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(service)}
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Servicio' : 'Nuevo Servicio'}
        subtitle="La duración define automáticamente el tiempo bloqueado en la agenda y la imagen se refleja en el sitio público."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {formError}
            </div>
          )}

          {/* Service image preview & upload */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Imagen del servicio
            </label>
            <div className="overflow-hidden rounded-xl border border-sand bg-ivory">
              <div className="relative h-36 w-full bg-obsidian">
                <img
                  src={modalPreviewSrc}
                  alt={form.name || 'Vista previa'}
                  className="h-full w-full object-cover"
                />
                {!photoFile && !(!removePhoto && editing?.photo_url) && (
                  <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-obsidian/80 px-2 py-0.5 text-[10px] font-medium text-gold">
                    <ImageIcon className="h-3 w-3" />
                    Imagen predeterminada
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sand bg-white px-3 py-1.5 text-xs font-medium text-obsidian transition hover:border-gold-dark hover:bg-cream">
                  <Upload className="h-3.5 w-3.5 text-gold-dark" />
                  <span className="max-w-[180px] truncate">
                    {photoFile ? photoFile.name : 'Cambiar imagen...'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setPhotoFile(file);
                      if (file) setRemovePhoto(false);
                    }}
                  />
                </label>

                {(photoFile || (editing?.photo_url && !removePhoto)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      if (editing?.photo_url) setRemovePhoto(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                  >
                    <X className="h-3.5 w-3.5" />
                    Restaurar default
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Nombre del servicio *
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ej. Corte y Barba"
              className="input-field"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Duración (minutos) *
              </label>
              <input
                type="number"
                required
                min="5"
                max="480"
                value={form.duration_minutes}
                onChange={(e) => setForm((p) => ({ ...p, duration_minutes: e.target.value }))}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Precio (MXN)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                placeholder="200.00"
                className="input-field"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-obsidian">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 rounded border-sand accent-obsidian"
            />
            Servicio activo
          </label>

          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="btn-gold">
              {submitting ? 'Guardando...' : editing ? 'Actualizar' : 'Guardar servicio'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar servicio"
        description={
          deleteTarget
            ? `¿Estás seguro de eliminar el servicio "${deleteTarget.name}"? Si ya tiene citas asociadas, te recomendamos desactivarlo en su lugar.`
            : ''
        }
        confirmLabel="Eliminar servicio"
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
