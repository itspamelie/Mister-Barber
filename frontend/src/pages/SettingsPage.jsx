import { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  Save,
  User as UserIcon,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { getInitials, ROLE_LABELS } from '../utils/formatters';

export function SettingsPage() {
  const { user, setUser, refreshUser } = useAuth();

  // Profile form
  const [profileForm, setProfileForm] = useState({
    name: '',
    phone: '',
    email: '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState({ type: '', message: '' });

  // Password form
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    password: '',
    password_confirmation: '',
  });
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState({ type: '', message: '' });

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      name: user.name || '',
      phone: user.phone || '',
      email: user.email || '',
    });
  }, [user]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const currentPhotoUrl = photoPreview || user?.photo_url || user?.barber?.photo_url || null;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileFeedback({ type: '', message: '' });
    setSavingProfile(true);

    try {
      const fd = new FormData();
      fd.append('_method', 'PATCH');
      fd.append('name', profileForm.name.trim());
      fd.append('phone', profileForm.phone.trim());
      fd.append('email', profileForm.email.trim());
      if (photoFile) {
        fd.append('photo', photoFile);
      }

      const res = await api.postForm('/profile', fd);
      if (res?.user) {
        setUser(res.user);
      } else {
        await refreshUser();
      }
      setPhotoFile(null);
      setProfileFeedback({
        type: 'success',
        message: 'Tus datos de perfil se actualizaron correctamente.',
      });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo actualizar tu perfil.'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    setPasswordFeedback({ type: '', message: '' });

    if (passwordForm.password !== passwordForm.password_confirmation) {
      setPasswordFeedback({
        type: 'error',
        message: 'La nueva contraseña y su confirmación no coinciden.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      await api.put('/profile/password', passwordForm);
      setPasswordForm({
        current_password: '',
        password: '',
        password_confirmation: '',
      });
      setPasswordFeedback({
        type: 'success',
        message: 'Contraseña actualizada correctamente.',
      });
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo actualizar la contraseña.'),
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-obsidian">Configuración</h1>
        <p className="mt-0.5 text-sm text-muted">
          Administra tu foto de perfil, teléfono, correo electrónico y contraseña de acceso.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Profile details & photo */}
        <div className="card p-6 lg:col-span-7">
          <div className="border-b border-sand pb-4">
            <h2 className="text-base font-semibold text-obsidian">Información personal</h2>
            <p className="mt-0.5 text-xs text-muted">
              Puedes iniciar sesión con tu correo electrónico o con tu número de teléfono.
            </p>
          </div>

          {profileFeedback.message && (
            <div
              className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
                profileFeedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {profileFeedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              <span>{profileFeedback.message}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-5">
            {/* Avatar picker */}
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <div className="relative">
                {currentPhotoUrl ? (
                  <img
                    src={currentPhotoUrl}
                    alt={user?.name}
                    className="h-20 w-20 rounded-2xl border-2 border-gold/60 object-cover object-top shadow-sm"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-gold/60 bg-obsidian text-xl font-bold text-gold">
                    {getInitials(user?.name)}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-obsidian">{user?.name}</p>
                <p className="text-xs text-muted">
                  Rol: <span className="font-medium text-gold-dark">{ROLE_LABELS[user?.role] || user?.role}</span>
                </p>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-sand bg-ivory px-3 py-1.5 text-xs font-medium text-obsidian transition hover:border-gold-dark hover:bg-cream">
                  <Camera className="h-3.5 w-3.5 text-gold-dark" />
                  <span>{photoFile ? photoFile.name : 'Cambiar foto de perfil'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Nombre completo *
              </label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  required
                  value={profileForm.name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                  Teléfono *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    required
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="Ej. 5512345678"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="usuario@misterbarber.com"
                    className="input-field pl-10"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-sand pt-4">
              <button type="submit" disabled={savingProfile} className="btn-gold">
                <Save className="h-4 w-4" />
                {savingProfile ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>

        {/* Password card */}
        <div className="card p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-sand pb-4">
            <div>
              <h2 className="text-base font-semibold text-obsidian">Cambiar contraseña</h2>
              <p className="mt-0.5 text-xs text-muted">
                Usa una contraseña segura de al menos 6 caracteres.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="rounded-lg border border-sand p-2 text-muted transition hover:text-obsidian"
              title={showPasswords ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
            >
              {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {passwordFeedback.message && (
            <div
              className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
                passwordFeedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {passwordFeedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              <span>{passwordFeedback.message}</span>
            </div>
          )}

          <form onSubmit={handleSavePassword} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Contraseña actual *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  value={passwordForm.current_password}
                  onChange={(e) =>
                    setPasswordForm((p) => ({ ...p, current_password: e.target.value }))
                  }
                  placeholder="••••••••"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Nueva contraseña *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={passwordForm.password}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Mín. 6 caracteres"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
                Confirmar nueva contraseña *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={passwordForm.password_confirmation}
                  onChange={(e) =>
                    setPasswordForm((p) => ({ ...p, password_confirmation: e.target.value }))
                  }
                  placeholder="Repite la nueva contraseña"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-sand pt-4">
              <button type="submit" disabled={savingPassword} className="btn-gold w-full sm:w-auto">
                <Lock className="h-4 w-4" />
                {savingPassword ? 'Actualizando...' : 'Actualizar contraseña'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
