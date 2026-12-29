export const DAY_NAMES = [
  { value: 1, label: 'Lunes', short: 'Lun' },
  { value: 2, label: 'Martes', short: 'Mar' },
  { value: 3, label: 'Miércoles', short: 'Mié' },
  { value: 4, label: 'Jueves', short: 'Jue' },
  { value: 5, label: 'Viernes', short: 'Vie' },
  { value: 6, label: 'Sábado', short: 'Sáb' },
  { value: 0, label: 'Domingo', short: 'Dom' },
];

export const MONTH_NAMES = [
  { value: 1, label: 'Enero', days: 31 },
  { value: 2, label: 'Febrero', days: 29 },
  { value: 3, label: 'Marzo', days: 31 },
  { value: 4, label: 'Abril', days: 30 },
  { value: 5, label: 'Mayo', days: 31 },
  { value: 6, label: 'Junio', days: 30 },
  { value: 7, label: 'Julio', days: 31 },
  { value: 8, label: 'Agosto', days: 31 },
  { value: 9, label: 'Septiembre', days: 30 },
  { value: 10, label: 'Octubre', days: 31 },
  { value: 11, label: 'Noviembre', days: 30 },
  { value: 12, label: 'Diciembre', days: 31 },
];

export function getMonthDayKey(dateISO) {
  if (!dateISO || typeof dateISO !== 'string') return '';
  const parts = dateISO.split('-');
  if (parts.length === 3) {
    return `${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
  }
  return dateISO;
}

export function getHolidayMonthDayKey(holiday) {
  if (!holiday) return '';
  if (holiday.month_day) return holiday.month_day;
  if (holiday.month && holiday.day) {
    return `${String(holiday.month).padStart(2, '0')}-${String(holiday.day).padStart(2, '0')}`;
  }
  return getMonthDayKey(holiday.date);
}

export function findHolidayForDate(holidays = [], dateISO) {
  if (!dateISO || !Array.isArray(holidays) || holidays.length === 0) return null;
  const targetKey = getMonthDayKey(dateISO);
  return holidays.find((h) => getHolidayMonthDayKey(h) === targetKey) || null;
}

export function formatHolidayMonthDay(holiday) {
  if (!holiday) return '';
  if (holiday.formatted_date) return holiday.formatted_date;
  const monthObj = MONTH_NAMES.find((m) => m.value === Number(holiday.month));
  if (monthObj && holiday.day) {
    return `${holiday.day} de ${monthObj.label.toLowerCase()}`;
  }
  return holiday.date || '';
}

export const APPOINTMENT_STATUS_META = {
  pendiente: {
    label: 'Pendiente',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  confirmada: {
    label: 'Confirmada',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  completada: {
    label: 'Completada',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  cancelada: {
    label: 'Cancelada',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

export const ROLE_LABELS = {
  admin: 'Administrador',
  recepcionista: 'Recepcionista',
  barbero: 'Barbero',
  cliente: 'Cliente',
};

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateISO(dateISO, days) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function formatReadableDate(dateISO) {
  if (!dateISO) return '';
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatTimeShort(timeStr) {
  if (!timeStr) return '';
  return String(timeStr).slice(0, 5);
}

export function formatCurrency(amount) {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (Number.isNaN(num)) return '—';
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
  }).format(num);
}

export function getInitials(name) {
  if (!name) return 'MB';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}
