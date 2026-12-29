import { useEffect, useState } from 'react';
import { Download, Share, Smartphone } from 'lucide-react';
import { Modal } from './Modal';

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIOSDevice() {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function InstallPwaButton({ variant = 'sidebar', className = '' }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(isRunningStandalone);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) {
    return null;
  }

  const handleClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }

    // Fallback para Safari iOS o navegadores donde el prompt automático aún no se disparó
    setHelpOpen(true);
  };

  const buttonClass =
    variant === 'sidebar'
      ? `flex w-full items-center justify-center gap-2 border border-white/20 bg-white/5 px-3.5 py-2.5 text-xs font-medium text-white/90 transition hover:border-gold hover:text-gold ${className}`
      : `inline-flex items-center justify-center gap-2 border border-sand bg-ivory px-4 py-2 text-xs font-semibold text-obsidian transition hover:border-gold hover:text-gold-dark ${className}`;

  const ios = isIOSDevice();

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        {deferredPrompt ? (
          <Download className="h-3.5 w-3.5 shrink-0 text-gold" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-gold" />
        )}
        <span>Instalar App</span>
      </button>

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Instalar App de Mister Barber"
        subtitle="Acceso directo en pantalla completa sin pasar por tiendas."
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs text-obsidian">
          {ios ? (
            <div className="space-y-2.5 rounded-xl border border-sand bg-ivory/70 p-4">
              <p className="font-semibold text-obsidian">En iPhone / iPad (Safari):</p>
              <ol className="list-decimal space-y-1.5 pl-4 text-muted">
                <li>
                  Toca el botón <strong className="text-obsidian">Compartir</strong>{' '}
                  <Share className="inline h-3.5 w-3.5 text-gold-dark" /> en la barra inferior de
                  Safari.
                </li>
                <li>
                  Desliza hacia abajo y elige{' '}
                  <strong className="text-obsidian">&quot;Agregar a inicio&quot;</strong>.
                </li>
                <li>
                  Toca <strong className="text-obsidian">Agregar</strong> arriba a la derecha.
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5 rounded-xl border border-sand bg-ivory/70 p-3.5">
                <p className="font-semibold text-obsidian">En computadora (Chrome / Edge):</p>
                <ol className="list-decimal space-y-1 pl-4 text-muted">
                  <li>
                    Asegúrate de abrir el sitio con <strong className="text-obsidian">HTTPS</strong>{' '}
                    (tu dominio ya subido) o <strong className="text-obsidian">localhost</strong>.
                  </li>
                  <li>
                    Haz clic en el menú <strong className="text-obsidian">⋮</strong> (arriba a la
                    derecha) → <strong className="text-obsidian">Guardar y compartir / Aplicaciones</strong>{' '}
                    → <strong className="text-obsidian">Instalar Mister Barber</strong>.
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5 rounded-xl border border-sand bg-ivory/70 p-3.5">
                <p className="font-semibold text-obsidian">En Android (Chrome):</p>
                <ol className="list-decimal space-y-1 pl-4 text-muted">
                  <li>
                    Toca el menú <strong className="text-obsidian">⋮</strong> arriba a la derecha.
                  </li>
                  <li>
                    Elige <strong className="text-obsidian">&quot;Instalar aplicación&quot;</strong>{' '}
                    o <strong className="text-obsidian">&quot;Agregar a pantalla principal&quot;</strong>.
                  </li>
                </ol>
              </div>
            </div>
          )}

          <div className="flex justify-end border-t border-sand pt-3">
            <button type="button" onClick={() => setHelpOpen(false)} className="btn-gold text-xs">
              Entendido
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
