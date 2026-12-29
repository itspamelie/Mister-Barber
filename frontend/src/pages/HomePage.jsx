import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  LogIn,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Phone,
  Scissors,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DAY_NAMES, formatCurrency, formatTimeShort, getInitials } from '../utils/formatters';

const SHOP_LOCATION = {
  addressLine1: 'Libramiento Luis R Blanco, Francisco I. Madero',
  addressLine2: 'Plaza Nogales, Nuevo Casas Grandes, Chih.',
  hours: 'Lunes a Domingo · 10:00 – 20:00',
  closedDay: '',
  phone: '636 692 7214',
  mapsUrl: 'https://maps.app.goo.gl/ZCdvYTCudQCVV1sv7',
  mapsEmbedUrl:
    'https://maps.google.com/maps?q=30.3950162,-107.9054762&t=&z=17&ie=UTF8&iwloc=&output=embed',
};

const SERVICE_DESCRIPTIONS = {
  Corte: 'Corte clásico o fade de precisión adaptado a tu estilo, perfilado con navaja y acabado impecable.',
  Barba: 'Diseño y delineado de barba con toalla caliente, vaporizador facial y bálsamo hidratante.',
  'Corte y Barba': 'Combinación completa de corte personalizado más ritual y perfilado profesional de barba.',
  VIP: 'Experiencia integral: corte, ritual completo de barba con vapor, exfoliación facial, mascarilla y masaje.',
};

function getServicePhoto(serviceName = '') {
  const normalized = serviceName.trim().toLowerCase();
  if (normalized.includes('corte') && normalized.includes('barba')) return '/imgs/barberia3.jpg';
  if (normalized.includes('barba')) return '/imgs/barba.png';
  if (normalized.includes('vip')) return '/imgs/barberia5.jpg';
  if (normalized.includes('corte')) return '/imgs/corte_cabello.jpg';
  return '/imgs/barberia.jpg';
}

const LOCAL_PHOTO_FALLBACKS = {
  angélica: '/imgs/angelica.jpg',
  angelica: '/imgs/angelica.jpg',
  chino: '/imgs/chino1.jpg',
  coby: '/imgs/coby.jpg',
  'raúl de la rosa': '/imgs/rauldelarosa.jpg',
  'raul de la rosa': '/imgs/rauldelarosa.jpg',
};

const GALLERY_PHOTOS = [
  {
    src: '/imgs/corte_cabello.jpg',
    title: 'Precisión en cada trazo',
    caption: 'Delineado limpio con navaja y degradados a detalle.',
    colClass: 'lg:col-span-4',
  },
  {
    src: '/imgs/barberia.jpg',
    title: 'Nuestro local',
    caption: 'Diseño industrial clásico con iluminación profesional.',
    colClass: 'lg:col-span-8',
  },
  {
    src: '/imgs/barberia3.jpg',
    title: 'Ritual de vapor y navaja',
    caption: 'Atención dedicada en cada estación de Mister Barber.',
    colClass: 'lg:col-span-8',
  },
  {
    src: '/imgs/barba.png',
    title: 'Diseño de barba',
    caption: 'Contornos simétricos y cuidado especializado.',
    colClass: 'lg:col-span-4',
  },
  {
    src: '/imgs/barberia5.jpg',
    title: 'Estaciones equipadas',
    caption: 'Sillones ergonómicos, higiene y confort garantizado.',
    colClass: 'lg:col-span-5',
  },
  {
    src: '/imgs/barberia4.jpg',
    title: 'Familia Mister Barber',
    caption: 'Talento y pasión al servicio de tu imagen.',
    colClass: 'lg:col-span-7',
  },
];

const FALLBACK_SERVICES = [
  { id: 1, name: 'Barba', duration_minutes: 30, price: '150.00' },
  { id: 2, name: 'Corte', duration_minutes: 40, price: '200.00' },
  { id: 3, name: 'Corte y Barba', duration_minutes: 60, price: '320.00' },
  { id: 4, name: 'VIP', duration_minutes: 90, price: '500.00' },
];

const FALLBACK_BARBERS = [
  { id: 1, name: 'Angélica', phone: '5510203041', photo_url: '/imgs/angelica.jpg', schedules: [] },
  { id: 2, name: 'Chino', phone: '5510203042', photo_url: '/imgs/chino1.jpg', schedules: [] },
  { id: 3, name: 'Coby', phone: '5510203043', photo_url: '/imgs/coby.jpg', schedules: [] },
  { id: 4, name: 'Raúl de la Rosa', phone: '5510203044', photo_url: '/imgs/rauldelarosa.jpg', schedules: [] },
];

const FALLBACK_PRODUCTS = [
  {
    id: 1,
    name: 'Gel',
    description: 'Gel fijador profesional de larga duración con acabado limpio y sin residuos.',
    price: '120.00',
    stock: 15,
    photo_url: null,
  },
  {
    id: 2,
    name: 'Aceite para Barba',
    description: 'Aceite hidratante que suaviza, nutre y aporta brillo natural a la barba.',
    price: '220.00',
    stock: 12,
    photo_url: null,
  },
  {
    id: 3,
    name: 'Minoxidil',
    description: 'Tratamiento tópico fortalecedor para estimular el crecimiento y densidad de barba y cabello.',
    price: '280.00',
    stock: 10,
    photo_url: null,
  },
];

function summarizeSchedule(schedules = []) {
  const working = schedules.filter((s) => s.is_working_day && s.start_time && s.end_time);
  if (working.length === 0) return 'Lun – Dom · 10:00 – 20:00';

  const dayMap = new Map(DAY_NAMES.map((d) => [d.value, d.short]));
  const ordered = DAY_NAMES.map((d) => working.find((w) => Number(w.day_of_week) === d.value)).filter(
    Boolean
  );

  if (ordered.length === 0) return 'Consultar horario';

  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const dayRange =
    ordered.length > 2
      ? `${dayMap.get(Number(first.day_of_week))} – ${dayMap.get(Number(last.day_of_week))}`
      : ordered.map((d) => dayMap.get(Number(d.day_of_week))).join(', ');

  return `${dayRange} · ${formatTimeShort(first.start_time)} – ${formatTimeShort(first.end_time)}`;
}

function buildWhatsAppUrl(member) {
  const digits = String(member.phone || '').replace(/\D/g, '');
  const fullNumber = digits.length === 10 ? `52${digits}` : digits;
  const text = encodeURIComponent(
    member.is_receptionist
      ? 'Hola, me gustaría agendar una cita en Mister Barber.'
      : `Hola ${member.name}, me gustaría agendar una cita en Mister Barber.`
  );
  return `https://wa.me/${fullNumber}?text=${text}`;
}

function formatDisplayPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
  }
  return phone;
}

export function HomePage() {
  const { isAuthenticated } = useAuth();
  const [services, setServices] = useState(FALLBACK_SERVICES);
  const [products, setProducts] = useState(FALLBACK_PRODUCTS);
  const [barbers, setBarbers] = useState(FALLBACK_BARBERS);
  const [receptionist, setReceptionist] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/public/showcase')
      .then((res) => {
        if (!active || !res?.data) return;
        if (Array.isArray(res.data.services) && res.data.services.length > 0) {
          setServices(res.data.services);
        }
        if (Array.isArray(res.data.products)) {
          setProducts(res.data.products);
        }
        if (Array.isArray(res.data.barbers) && res.data.barbers.length > 0) {
          setBarbers(res.data.barbers);
        }
        if (res.data.receptionist) {
          setReceptionist(res.data.receptionist);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const navLinks = [
    { href: '#inicio', label: 'Inicio' },
    { href: '#nosotros', label: 'Nosotros' },
    { href: '#servicios', label: 'Servicios' },
    { href: '#productos', label: 'Productos' },
    { href: '#equipo', label: 'Equipo' },
    { href: '#precios', label: 'Precios' },
    { href: '#galeria', label: 'Galería' },
    { href: '#ubicacion', label: 'Ubicación' },
  ];

  return (
    <div className="min-h-screen bg-white text-obsidian" style={{ fontFamily: 'var(--font-body-alt)' }}>
      {/* Transparent -> Solid Editorial Header */}
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-all duration-300 ${
          scrolled
            ? 'border-b border-white/10 bg-ink/95 py-3 shadow-lg backdrop-blur-md'
            : 'bg-gradient-to-b from-ink/85 via-ink/40 to-transparent py-5'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#inicio" className="flex items-center">
            <img
              src="/logo-mini.png"
              alt="Mister Barber"
              className="h-9 w-auto object-contain sm:h-10"
            />
          </a>

          <nav className="hidden items-center gap-7 lg:flex">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-xs font-medium uppercase tracking-[0.16em] text-ivory/85 transition hover:text-gold"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hidden lg:block">
            <Link
              to={isAuthenticated ? '/panel' : '/login'}
              className="inline-flex items-center gap-2 bg-gold-metallic px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-ink shadow-sm transition"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              <LogIn className="h-3.5 w-3.5" />
              {isAuthenticated ? 'Ir al panel' : 'Iniciar sesión'}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="p-2 text-ivory transition hover:text-gold lg:hidden"
            aria-label="Abrir menú"
          >
            {mobileNavOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {mobileNavOpen && (
          <div className="mt-3 border-t border-white/10 bg-ink px-4 pb-5 pt-3 lg:hidden">
            <div className="flex flex-col space-y-1">
              {navLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="px-3 py-2.5 text-sm uppercase tracking-[0.14em] text-ivory/85 hover:bg-charcoal hover:text-gold"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  {item.label}
                </a>
              ))}
              <Link
                to={isAuthenticated ? '/panel' : '/login'}
                onClick={() => setMobileNavOpen(false)}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 bg-gold-metallic px-5 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-ink"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                <LogIn className="h-4 w-4" />
                {isAuthenticated ? 'Ir al panel' : 'Iniciar sesión'}
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section (brber-master editorial aesthetic) */}
      <section
        id="inicio"
        className="relative flex min-h-[92vh] items-center overflow-hidden bg-ink text-white"
      >
        <div className="absolute inset-0">
          <img
            src="/imgs/barberia.jpg"
            alt="Mister Barber interior"
            className="h-full w-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink via-obsidian/85 to-ink/50" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-ink/55" />
        </div>

        {/* Outlined stroke watermark (signature brber-master detail) */}
    

        <div className="relative mx-auto w-full max-w-7xl px-4 pb-28 pt-36 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="flex items-center gap-3">
                <span className="h-px w-10 bg-gold" />
                <span
                  className="text-xs font-medium uppercase tracking-[0.28em] text-gold sm:text-sm"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  High Quality Barbershop · Est. 2025
                </span>
              </div>

              <h1
                className="mt-5 text-5xl font-bold uppercase leading-[1.04] tracking-tight text-white sm:text-6xl lg:text-7xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Nuestro estilo hace que{' '}
                <span className="text-gold">tu imagen destaque</span>
              </h1>

              <p className="mt-6 max-w-xl text-sm leading-relaxed text-ivory/80 sm:text-base">
                Cortes de precisión, ritual de barba con vapor y atención personalizada por
                barberos expertos en un ambiente clásico y moderno.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <a
                  href="#servicios"
                  className="inline-flex items-center gap-2.5 bg-gold-metallic px-8 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-ink shadow-md transition"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Explorar servicios
                  <ArrowRight className="h-4 w-4" />
                </a>

                <a
                  href="#equipo"
                  className="inline-flex items-center gap-2.5 border border-gold/60 bg-transparent px-8 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-gold transition hover:bg-gold hover:text-ink"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Contactar barbero
                </a>
              </div>
            </div>

            <div className="hidden justify-end lg:col-span-4 lg:flex">
              <div className="relative p-3">
                <div className="pointer-events-none absolute -right-2 -top-2 h-24 w-24 border-r-2 border-t-2 border-gold/70" />
                <div className="pointer-events-none absolute -bottom-2 -left-2 h-24 w-24 border-b-2 border-l-2 border-gold/70" />
                <img
                  src="/logo.jpg"
                  alt="Escudo Mister Barber"
                  className="relative h-64 w-64 border border-white/10 object-cover shadow-2xl"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-right signature CTA ribbon */}
        <a
          href="#ubicacion"
          className="group absolute bottom-0 right-0 z-10 flex items-center gap-6 bg-gold-metallic px-7 py-5 text-ink transition sm:px-10 sm:py-6"
        >
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-ink/70">
              {SHOP_LOCATION.hours}
            </span>
            <span
              className="mt-0.5 block text-sm font-semibold uppercase tracking-[0.14em] sm:text-base"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Ver ubicación en Google Maps
            </span>
          </div>
          <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
        </a>
      </section>

      {/* Nosotros / About Section */}
      <section id="nosotros" className="bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="relative lg:col-span-6">
              <div className="relative">
                <div className="pointer-events-none absolute -bottom-4 -left-4 hidden h-full w-full border-2 border-gold/50 sm:block" />
                <img
                  src="/imgs/barberia4.jpg"
                  alt="Equipo completo de Mister Barber"
                  className="relative aspect-[4/3] w-full object-cover shadow-xl"
                />
              </div>
            </div>

            <div className="lg:col-span-6 lg:pl-6">
              <div className="flex items-center gap-3">
                <span className="h-px w-8 bg-gold-dark" />
                <span
                  className="text-xs font-semibold uppercase tracking-[0.24em] text-gold-dark"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Sobre Mister Barber
                </span>
              </div>

              <h2
                className="mt-3 text-4xl font-bold uppercase leading-[1.1] text-obsidian sm:text-5xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Más que un corte, una experiencia hecha a tu medida
              </h2>

              <p className="mt-6 text-sm leading-7 text-muted sm:text-base">
                En Mister Barber combinamos la técnica tradicional de la barbería clásica con las
                tendencias actuales. Cada servicio se realiza con calma, herramientas esterilizadas
                y productos seleccionados para que salgas con tu mejor versión.
              </p>

              <p className="mt-4 text-sm leading-7 text-muted sm:text-base">
                Trabajamos con agenda organizada para respetar tu tiempo y ofrecerte un ambiente
                cómodo, moderno y profesional desde el primer minuto.
              </p>

             
            </div>
          </div>
        </div>
      </section>

      {/* Servicios con Foto y Costo de cada Servicio */}
      <section id="servicios" className="border-y border-sand bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span
              className="text-xs font-semibold uppercase tracking-[0.26em] text-gold-dark"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Servicios Profesionales
            </span>
            <h2
              className="mt-3 text-4xl font-bold uppercase leading-tight text-obsidian sm:text-5xl"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Nuestros servicios y costos
            </h2>
            <div className="mx-auto mt-4 h-0.5 w-16 bg-gold" />
          </div>

          <div className="mt-14 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((service) => {
              const isVip = service.name.toLowerCase().includes('vip');
              const fallbackPhoto = getServicePhoto(service.name);
              const photo = service.photo_url || fallbackPhoto;
              const description =
                SERVICE_DESCRIPTIONS[service.name] ||
                'Servicio profesional personalizado con acabado limpio y productos de calidad.';

              return (
                <article
                  key={service.id}
                  className={`group flex flex-col overflow-hidden border transition duration-300 hover:-translate-y-1 hover:shadow-xl ${
                    isVip
                      ? 'border-gold bg-obsidian text-ivory shadow-lg'
                      : 'border-sand bg-white text-obsidian'
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-ink">
                    <img
                      src={photo}
                      alt={service.name}
                      onError={(e) => {
                        if (e.currentTarget.src !== window.location.origin + fallbackPhoto) {
                          e.currentTarget.src = fallbackPhoto;
                        }
                      }}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/15 to-transparent" />


                    {isVip && (
                      <span className="absolute right-3.5 top-3.5 inline-flex items-center gap-1 bg-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-ink">
                        <Sparkles className="h-3 w-3" />
                        VIP
                      </span>
                    )}

                    <div className="absolute bottom-3.5 right-3.5 bg-gold px-3.5 py-1.5 text-ink shadow">
                      <span
                        className="text-lg font-bold tracking-wide"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {formatCurrency(service.price)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <h3
                        className="text-2xl font-semibold uppercase tracking-wide"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {service.name}
                      </h3>
                      <p
                        className={`mt-3 text-sm leading-relaxed ${
                          isVip ? 'text-ivory/75' : 'text-muted'
                        }`}
                      >
                        {description}
                      </p>
                    </div>

                    <div
                      className={`mt-6 flex items-center justify-between border-t pt-4 text-xs uppercase tracking-[0.16em] ${
                        isVip
                          ? 'border-white/10 text-gold'
                          : 'border-sand text-gold-dark'
                      }`}
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      <span>Duración: {service.duration_minutes} min</span>
                      <a href="#equipo" className="inline-flex items-center gap-1 hover:underline">
                        Agendar <ArrowRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Productos Disponibles en Barbería */}
      {products.length > 0 && (
        <section id="productos" className="border-t border-sand bg-ivory py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <span
                className="text-xs font-semibold uppercase tracking-[0.26em] text-gold-dark"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Cuidado Profesional
              </span>
              <h2
                className="mt-3 text-4xl font-bold uppercase leading-tight text-obsidian sm:text-5xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Nuestros Productos
              </h2>
              <p className="mt-3 text-sm text-muted">
                Lleva a casa la misma calidad de Mister Barber. Pregunta a tu barbero o en recepción
                para adquirirlos en tu próxima visita.
              </p>
              <div className="mx-auto mt-4 h-0.5 w-16 bg-gold" />
            </div>

            <div className="mt-14 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <article
                  key={product.id}
                  className="group flex flex-col overflow-hidden border border-sand bg-white transition duration-300 hover:border-gold hover:shadow-xl"
                >
                  <div className="relative h-60 w-full overflow-hidden bg-obsidian">
                    {product.photo_url ? (
                      <img
                        src={product.photo_url}
                        alt={product.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-obsidian via-charcoal to-obsidian text-gold">
                        <Package className="h-14 w-14 opacity-80" />
                        <span
                          className="mt-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/60"
                          style={{ fontFamily: 'var(--font-editorial)' }}
                        >
                          Mister Barber
                        </span>
                      </div>
                    )}

                    <div className="absolute bottom-3.5 right-3.5 bg-gold px-3.5 py-1.5 text-ink shadow">
                      <span
                        className="text-lg font-bold tracking-wide"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {formatCurrency(product.price)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <h3
                        className="text-2xl font-semibold uppercase tracking-wide text-obsidian"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {product.name}
                      </h3>
                      {product.description && (
                        <p className="mt-2.5 text-sm leading-relaxed text-muted">
                          {product.description}
                        </p>
                      )}
                    </div>

                    <div
                      className="mt-6 flex items-center justify-between border-t border-sand pt-4 text-xs uppercase tracking-[0.16em] text-gold-dark"
                      style={{ fontFamily: 'var(--font-editorial)' }}
                    >
                      <span>
                        {Number(product.stock ?? 0) > 0
                          ? 'Disponible en sucursal'
                          : 'Consultar existencia'}
                      </span>
                      <a href="#ubicacion" className="inline-flex items-center gap-1 hover:underline">
                        Visítanos <ArrowRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Equipo de Barberos (estilo brber-master + contacto directo preservado) */}
      <section id="equipo" className="bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span
              className="text-xs font-semibold uppercase tracking-[0.26em] text-gold-dark"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Equipo Profesional
            </span>
            <h2
              className="mt-3 text-4xl font-bold uppercase leading-tight text-obsidian sm:text-5xl"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Nuestros barberos expertos
            </h2>
            <p className="mt-3 text-sm text-muted">
              Contacta directamente a tu barbero favorito por llamada o WhatsApp para apartar tu
              lugar.
            </p>
            <div className="mx-auto mt-4 h-0.5 w-16 bg-gold" />
          </div>

          <div className="mt-14 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {[...barbers, ...(receptionist ? [receptionist] : [])].map((barber) => {
              const fallbackPhoto = LOCAL_PHOTO_FALLBACKS[barber.name.trim().toLowerCase()];
              const photoSrc = barber.photo_url || fallbackPhoto || null;

              return (
                <div
                  key={barber.id}
                  className="group flex flex-col border border-sand bg-white transition duration-300 hover:border-gold hover:shadow-xl"
                >
                  {/* Portrait + signature overlapping caption box */}
                  <div className="relative overflow-hidden bg-obsidian">
                    <div className="aspect-[4/4] w-full overflow-hidden">
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt={barber.name}
                          onError={(e) => {
                            if (
                              fallbackPhoto &&
                              e.currentTarget.src !== window.location.origin + fallbackPhoto
                            ) {
                              e.currentTarget.src = fallbackPhoto;
                            }
                          }}
                          className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full items-center justify-center bg-obsidian text-5xl font-bold text-gold"
                          style={{ fontFamily: 'var(--font-editorial)' }}
                        >
                          {getInitials(barber.name)}
                        </div>
                      )}
                    </div>

                    {/* Signature brber-master overlapping plate */}
                    <div className="relative -mt-10 mx-4 bg-obsidian px-4 py-4 text-center text-white shadow-lg transition duration-300 group-hover:bg-gold group-hover:text-ink">
                      {barber.is_receptionist && (
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-gold group-hover:text-ink/80">
                          {barber.role_label || 'Recepción'}
                        </span>
                      )}
                      <h3
                        className="mt-1 text-xl font-bold uppercase tracking-wide"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {barber.name}
                      </h3>
                    </div>
                  </div>

                  {/* Schedule + Direct Contact */}
                  <div className="flex flex-1 flex-col justify-between p-5 pt-4">
                    <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
                      <Clock className="h-3.5 w-3.5 text-gold-dark" />
                      {summarizeSchedule(barber.schedules)}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-sand pt-4">
                      <a
                        href={`tel:${String(barber.phone || '').replace(/\D/g, '')}`}
                        className="flex w-full items-center justify-between border border-sand bg-white px-3.5 py-2.5 text-xs font-medium text-obsidian transition hover:border-obsidian hover:bg-cream"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-gold-dark" />
                          {formatDisplayPhone(barber.phone)}
                        </span>
                        <span
                          className="text-[11px] uppercase tracking-wider text-muted"
                          style={{ fontFamily: 'var(--font-editorial)' }}
                        >
                          Llamar
                        </span>
                      </a>

                      <a
                        href={buildWhatsAppUrl(barber)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-2 bg-obsidian px-3.5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-ivory transition hover:bg-gold hover:text-ink"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-gold transition group-hover:text-current" />
                        WhatsApp directo
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Lista Clásica de Precios (signature brber-master Best Pricing layout) */}
      <section id="precios" className="relative overflow-hidden border-y border-sand bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            {/* Overlapping editorial images (left) */}
            <div className="relative lg:col-span-5">
              <div className="relative pb-12 pr-8 sm:pb-16 sm:pr-14">
                <img
                  src="/imgs/corte_cabello.jpg"
                  alt="Corte de cabello en Mister Barber"
                  className="aspect-[4/5] w-full object-cover shadow-xl"
                />
                <img
                  src="/imgs/barba.png"
                  alt="Perfilado de barba en Mister Barber"
                  className="absolute bottom-0 right-0 aspect-square w-44 border-4 border-white object-cover shadow-2xl sm:w-56"
                />
              </div>
            </div>

            {/* Dotted pricing menu (right) */}
            <div className="lg:col-span-7 lg:pl-6">
              <div className="flex items-center gap-3">
                <span className="h-px w-8 bg-gold-dark" />
                <span
                  className="text-xs font-semibold uppercase tracking-[0.26em] text-gold-dark"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Lista de Precios
                </span>
              </div>

              <h2
                className="mt-3 text-4xl font-bold uppercase leading-[1.08] text-obsidian sm:text-5xl"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Calidad superior a un precio justo
              </h2>

              <div className="mt-10 space-y-6">
                {services.map((service) => (
                  <div key={service.id} className="group">
                    <div className="flex items-baseline gap-3">
                      <span
                        className="text-lg font-semibold uppercase tracking-wide text-obsidian sm:text-xl"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {service.name}
                      </span>
                      <span className="flex-1 border-b-2 border-dotted border-gold-soft/80" />
                      <span
                        className="text-xl font-bold text-gold-dark sm:text-2xl"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        {formatCurrency(service.price)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Duración aproximada: {service.duration_minutes} minutos ·{' '}
                      {SERVICE_DESCRIPTIONS[service.name] || 'Servicio personalizado.'}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-4 ">
                <a
                  href="#equipo"
                  className="inline-flex items-center gap-2 bg-obsidian px-7 py-3.5 text-xs font-semibold uppercase tracking-[0.16em] text-gold transition hover:bg-gold hover:text-ink"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Reservar con un barbero
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Galería Asimétrica (4/8 y 8/4 como en brber-master) */}
      <section id="galeria" className="bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span
              className="text-xs font-semibold uppercase tracking-[0.26em] text-gold-dark"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Nuestra Galería
            </span>
            <h2
              className="mt-3 text-4xl font-bold uppercase leading-tight text-obsidian sm:text-5xl"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Imágenes de nuestra barbería
            </h2>
            <div className="mx-auto mt-4 h-0.5 w-16 bg-gold" />
          </div>

          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-12">
            {GALLERY_PHOTOS.map((photo) => (
              <button
                key={photo.src}
                type="button"
                onClick={() => setLightboxPhoto(photo)}
                className={`group relative h-72 overflow-hidden bg-obsidian text-left sm:h-80 ${photo.colClass}`}
              >
                <img
                  src={photo.src}
                  alt={photo.title}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-ink/20 transition duration-300 group-hover:bg-ink/60" />
                <div className="pointer-events-none absolute inset-4 border border-gold/0 transition duration-300 group-hover:border-gold/80" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <p
                    className="text-xl font-semibold uppercase tracking-wide text-white transition group-hover:text-gold"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    {photo.title}
                  </p>
                  <p className="mt-1 text-xs text-ivory/80">{photo.caption}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Ubicación del Local con Google Maps */}
      <section id="ubicacion" className="bg-obsidian py-24 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-stretch gap-8 lg:grid-cols-12">
            <div className="flex flex-col justify-between border border-white/15 bg-obsidian p-8 sm:p-10 lg:col-span-5">
              <div>
                <div className="flex items-center gap-3">
                  <span className="h-px w-8 bg-gold" />
                  <span
                    className="text-xs font-semibold uppercase tracking-[0.26em] text-gold"
                    style={{ fontFamily: 'var(--font-editorial)' }}
                  >
                    Ubicación
                  </span>
                </div>

                <h2
                  className="mt-3 text-4xl font-bold uppercase text-white"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  Visítanos en el local
                </h2>

                <p className="mt-4 text-sm leading-relaxed text-ivory/75">
                  Encuéntranos fácilmente y disfruta de una experiencia de barbería profesional en
                  un espacio diseñado para ti.
                </p>

                <div className="mt-8 space-y-6 text-sm">
                  <div className="flex items-start gap-4">
                    <div className="border border-gold/40 bg-gold/10 p-2.5 text-gold">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <p
                        className="text-xs font-semibold uppercase tracking-[0.18em] text-gold"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        Dirección
                      </p>
                      <p className="mt-1 text-ivory/90">{SHOP_LOCATION.addressLine1}</p>
                      <p className="text-ivory/70">{SHOP_LOCATION.addressLine2}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="border border-gold/40 bg-gold/10 p-2.5 text-gold">
                      <Clock className="h-4 w-4" />
                    </div>
                    <div>
                      <p
                        className="text-xs font-semibold uppercase tracking-[0.18em] text-gold"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        Horarios
                      </p>
                      <p className="mt-1 text-ivory/90">{SHOP_LOCATION.hours}</p>
                      <p className="text-xs text-ivory/60">{SHOP_LOCATION.closedDay}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="border border-gold/40 bg-gold/10 p-2.5 text-gold">
                      <Phone className="h-4 w-4" />
                    </div>
                    <div>
                      <p
                        className="text-xs font-semibold uppercase tracking-[0.18em] text-gold"
                        style={{ fontFamily: 'var(--font-editorial)' }}
                      >
                        Teléfono de recepción
                      </p>
                      <a
                        href={`tel:${SHOP_LOCATION.phone.replace(/\s/g, '')}`}
                        className="mt-1 inline-block text-ivory/90 transition hover:text-gold"
                      >
                        {SHOP_LOCATION.phone}
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-9">
                <a
                  href={SHOP_LOCATION.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2.5 bg-gold-metallic px-6 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-ink shadow-md transition"
                  style={{ fontFamily: 'var(--font-editorial)' }}
                >
                  <MapPin className="h-4 w-4" />
                  Abrir en Google Maps
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>

            <div className="relative min-h-[380px] overflow-hidden border border-white/15 bg-obsidian lg:col-span-7">
              <iframe
                title="Ubicación Mister Barber en Google Maps"
                src={SHOP_LOCATION.mapsEmbedUrl}
                className="h-full min-h-[380px] w-full border-0 grayscale-[20%] contrast-[1.06]"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
              <a
                href={SHOP_LOCATION.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-5 right-5 inline-flex items-center gap-2 border border-gold/50 bg-obsidian/95 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-gold shadow-xl backdrop-blur transition hover:bg-gold hover:text-ink"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Cómo llegar
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Dark Footer */}
      <footer className="border-t border-white/15 bg-obsidian text-white/75">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-3 lg:px-8">
          <div>
            <div className="flex items-center">
              <img
                src="/logo-mini.png"
                alt="Mister Barber"
                className="h-10 w-auto object-contain"
              />
            </div>
            <p className="mt-4 max-w-xs text-xs leading-6 text-ivory/65">
              Tradición, estilo y atención profesional para el cuidado personal masculino.
            </p>
          </div>

          <div>
            <p
              className="text-sm font-semibold uppercase tracking-[0.18em] text-white"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              Navegación
            </p>
            <div className="mt-4 grid grid-cols-2 gap-y-2 text-xs">
              {navLinks.map((item) => (
                <a key={item.href} href={item.href} className="transition hover:text-gold">
                  {item.label}
                </a>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <div>
              <p
                className="text-sm font-semibold uppercase tracking-[0.18em] text-white"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                Acceso interno
              </p>
              <p className="mt-3 text-xs leading-6 text-ivory/65">
                Portal exclusivo para administradores, recepción y barberos de Mister Barber.
              </p>
            </div>
            <div className="mt-5">
              <Link
                to={isAuthenticated ? '/panel' : '/login'}
                className="inline-flex items-center gap-2 border border-gold/60 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-gold transition hover:bg-gold hover:text-ink"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                <LogIn className="h-3.5 w-3.5" />
                {isAuthenticated ? 'Ir al panel' : 'Iniciar sesión'}
              </Link>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 py-5 text-center text-xs text-ivory/50">
          © {new Date().getFullYear()} Mister Barber · Todos los derechos reservados
        </div>
      </footer>

      {/* Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/90 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLightboxPhoto(null);
          }}
        >
          <div className="relative max-h-[90vh] max-w-4xl overflow-hidden border border-gold/40 bg-obsidian shadow-2xl">
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="absolute right-3 top-3 z-10 bg-ink/85 p-2 text-ivory transition hover:bg-gold hover:text-ink"
              aria-label="Cerrar imagen"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxPhoto.src}
              alt={lightboxPhoto.title}
              className="max-h-[75vh] w-full bg-ink object-contain"
            />
            <div className="border-t border-white/10 px-6 py-4 text-ivory">
              <p
                className="text-xl font-semibold uppercase tracking-wide text-gold"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {lightboxPhoto.title}
              </p>
              <p className="mt-1 text-xs text-ivory/80">{lightboxPhoto.caption}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
