import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail, Scissors } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { InstallPwaButton } from '../components/InstallPwaButton';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await login(identifier.trim(), password);
      navigate('/panel', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Credenciales inválidas.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="grid min-h-screen bg-white lg:grid-cols-12"
      style={{ fontFamily: 'var(--font-body-alt)' }}
    >
      {/* Left editorial brand panel */}
      <div className="relative hidden flex-col items-center justify-center overflow-hidden bg-obsidian p-12 text-white lg:col-span-6 lg:flex">
        <div className="absolute inset-0">
          <img
            src="/imgs/barberia.jpg"
            alt="Mister Barber"
            className="h-full w-full object-cover opacity-20"
          />
          <div className="absolute inset-0 bg-obsidian/80" />
        </div>

       
        <div className="relative z-10 mx-auto max-w-md text-center">
          <div className="relative mx-auto inline-block p-3">
            <div className="pointer-events-none absolute -right-1.5 -top-1.5 h-16 w-16 border-r-2 border-t-2 border-gold/70" />
            <div className="pointer-events-none absolute -bottom-1.5 -left-1.5 h-16 w-16 border-b-2 border-l-2 border-gold/70" />
            <img
              src="/logo.jpg"
              alt="Logotipo Mister Barber"
              className="relative h-56 w-56 border border-white/10 object-cover shadow-2xl"
            />
          </div>

          <div className="mt-8 flex items-center justify-center gap-3">
            <span className="h-px w-8 bg-gold" />
            <span
              className="text-xs font-medium uppercase tracking-[0.26em] text-gold"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Portal Interno
            </span>
            <span className="h-px w-8 bg-gold" />
          </div>

          <h1
            className="mt-3 text-3xl font-bold uppercase tracking-wide text-white xl:text-4xl"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Gestión y Agenda
          </h1>

          <p className="mt-3 text-[11px] uppercase tracking-[0.22em] text-white/50">
            High Quality Barbershop · Nuevo Casas Grandes
          </p>
        </div>
      </div>

      {/* Right clean white login panel */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-12 lg:col-span-6 lg:py-12">
        <div className="mx-auto flex w-full max-w-md items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted transition hover:text-obsidian"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-dark">
            <Scissors className="h-3.5 w-3.5" />
            Personal
          </span>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-10">
          {/* Mobile brand header */}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <div className="relative inline-block p-2">
              <div className="pointer-events-none absolute -right-1 -top-1 h-8 w-8 border-r-2 border-t-2 border-gold" />
              <div className="pointer-events-none absolute -bottom-1 -left-1 h-8 w-8 border-b-2 border-l-2 border-gold" />
              <img
                src="/logo.jpg"
                alt="Mister Barber"
                className="h-24 w-24 border border-sand object-cover"
              />
            </div>
            <p
              className="mt-3 text-xl font-bold uppercase tracking-[0.14em] text-obsidian"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Mister Barber
            </p>
          </div>

          <div className="bg-white p-8 sm:p-10">
            <div className="mb-7">
              <div className="flex items-center gap-3">
                <span className="h-px w-8 bg-gold-dark" />
                <span
                  className="text-xs font-semibold uppercase tracking-[0.24em] text-gold-dark"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Acceso de Personal
                </span>
              </div>
              <h2
                className="mt-3 text-3xl font-bold uppercase tracking-wide text-obsidian"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Iniciar sesión
              </h2>
              <p className="mt-1.5 text-sm text-muted">
                Ingresa con tu correo electrónico o número de teléfono registrado.
              </p>
            </div>

            {error && (
              <div className="mb-6 border-l-2 border-red-600 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-obsidian"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Correo o Teléfono
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="correo@misterbarber.com o 5512345678"
                    className="w-full border border-sand bg-white py-3 pl-10 pr-4 text-sm text-obsidian placeholder:text-muted/60 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-gold/25"
                  />
                </div>
              </div>

              <div>
                <label
                  className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-obsidian"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full border border-sand bg-white py-3 pl-10 pr-11 text-sm text-obsidian placeholder:text-muted/60 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-gold/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted transition hover:text-obsidian"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2.5 bg-gold-metallic px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.18em] text-ink shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                <span>{submitting ? 'Verificando...' : 'Entrar al sistema'}</span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-t border-sand pt-5 text-center">
          <InstallPwaButton variant="light" />
          <p
            className="text-[11px] uppercase tracking-[0.2em] text-muted"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Administradores · Recepción · Barberos
          </p>
        </div>
      </div>
    </div>
  );
}
