import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Calendar,
  CalendarOff,
  DollarSign,
  ExternalLink,
  LogOut,
  MapPin,
  Menu,
  Package,
  Scissors,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getInitials, ROLE_LABELS } from '../utils/formatters';
import { BrandMark } from './BrandMark';
import { NotificationBell } from './NotificationBell';
import { InstallPwaButton } from './InstallPwaButton';

export function Layout() {
  const { user, isAdmin, isBarbero, hasElValleAccess, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { to: '/panel', label: 'Agenda', icon: Calendar, end: true },
    { to: '/panel/clients', label: 'Clientes', icon: Users },
    { to: '/panel/inventory', label: 'Productos', icon: Package },
    ...(isBarbero || isAdmin
      ? [{ to: '/panel/my-stats', label: isBarbero ? 'Mis Estadísticas' : 'Mis Ganancias', icon: TrendingUp }]
      : []),
    { to: '/panel/barbers', label: 'Barberos', icon: Scissors },
    { to: '/panel/services', label: 'Servicios', icon: Sparkles },
    { to: '/panel/holidays', label: 'Días Inhábiles', icon: CalendarOff },
    ...(isAdmin ? [{ to: '/panel/rent-control', label: 'Control de Rentas', icon: DollarSign }] : []),
    ...(hasElValleAccess
      ? [{ to: '/panel/el-valle', label: 'Barber El Valle', badge: 'Sáb', icon: MapPin }]
      : []),
    { to: '/panel/settings', label: 'Configuración', icon: Settings },
  ];

  const currentSection =
    navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    )?.label || 'Panel';

  const userPhoto = user?.photo_url || user?.barber?.photo_url || null;

  const renderNavLinks = (onNavigate) => (
    <nav className="flex-1 px-4 py-6">
     
      <div className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 text-sm transition ${
                  isActive
                    ? 'bg-gold-metallic font-semibold text-ink shadow-sm'
                    : 'font-normal text-white/80 hover:bg-white/5 hover:text-gold'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.badge && (
                <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gold">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </div>

      <div className="mt-6 space-y-2 pt-5">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center justify-center gap-2 border border-gold/45 px-3.5 py-2.5 text-xs font-medium text-gold transition hover:bg-gold hover:text-ink"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span>Ver sitio público</span>
        </Link>
        <InstallPwaButton variant="sidebar" />
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-white text-obsidian">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-white/10 bg-obsidian text-white lg:flex">
        <Link
          to="/panel"
          className="flex items-center justify-center border-b border-white/10 px-5 py-5"
        >
          <BrandMark size="lg" />
        </Link>

        {renderNavLinks()}

        <div className="border-t border-white/10 p-4">
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 border border-white/15 px-3.5 py-2.5 text-xs font-medium text-white/80 transition hover:border-gold hover:text-gold"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-obsidian/75 backdrop-blur-[2px] lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="flex w-72 max-w-[82vw] flex-col bg-obsidian text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <BrandMark size="md" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-white/75 transition hover:text-gold"
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderNavLinks(() => setMobileMenuOpen(false))}

            <div className="border-t border-white/10 p-4">
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center justify-center gap-2 border border-white/20 px-3 py-2.5 text-xs font-medium text-white transition hover:border-gold hover:text-gold"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-sand bg-white/95 px-3 py-2.5 backdrop-blur sm:px-4 sm:py-3 lg:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="shrink-0 border border-sand p-2 text-obsidian transition hover:border-obsidian lg:hidden"
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center lg:hidden">
              <span className="truncate text-sm font-semibold text-obsidian">{currentSection}</span>
            </div>

            <div className="hidden items-center gap-2.5 text-sm lg:flex">
              <span className="h-px w-5 bg-gold-dark" />
              <span className="text-muted">Panel</span>
              <span className="text-sand">/</span>
              <span className="font-medium text-obsidian">{currentSection}</span>
            </div>
          </div>

          {/* Notifications (left of user) + User avatar + Name */}
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <NotificationBell />
            <div className="h-6 w-px bg-sand" />
            {userPhoto ? (
              <img
                src={userPhoto}
                alt={user?.name}
                title={user?.name}
                className="h-9 w-9 shrink-0 rounded-full border border-gold/60 object-cover object-top sm:h-10 sm:w-10"
              />
            ) : (
              <div
                title={user?.name}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-obsidian text-xs font-semibold text-gold sm:h-10 sm:w-10"
              >
                {getInitials(user?.name)}
              </div>
            )}
            <div className="hidden min-w-0 leading-tight sm:block">
              <p className="max-w-[160px] truncate text-sm font-semibold text-obsidian md:max-w-[220px]">
                {user?.name}
              </p>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1680px] flex-1 bg-white px-3 py-5 sm:px-4 lg:px-5">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
