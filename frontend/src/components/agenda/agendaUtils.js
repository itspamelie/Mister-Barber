export const BARBER_PALETTES = [
  {
    name: 'gold',
    bar: 'bg-[#C9A646]',
    bg: 'bg-[#FDF9EE]',
    border: 'border-[#C9A646]',
    text: 'text-[#6E5412]',
    link: 'text-[#947424]',
    dot: 'bg-[#C9A646]',
    ring: 'ring-[#C9A646]',
  },
  {
    name: 'emerald',
    bar: 'bg-emerald-500',
    bg: 'bg-emerald-50/90',
    border: 'border-emerald-500',
    text: 'text-emerald-950',
    link: 'text-emerald-700',
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-500',
  },
  {
    name: 'sky',
    bar: 'bg-sky-500',
    bg: 'bg-sky-50/90',
    border: 'border-sky-500',
    text: 'text-sky-950',
    link: 'text-sky-700',
    dot: 'bg-sky-500',
    ring: 'ring-sky-500',
  },
  {
    name: 'rose',
    bar: 'bg-rose-500',
    bg: 'bg-rose-50/90',
    border: 'border-rose-500',
    text: 'text-rose-950',
    link: 'text-rose-700',
    dot: 'bg-rose-500',
    ring: 'ring-rose-500',
  },
  {
    name: 'violet',
    bar: 'bg-violet-500',
    bg: 'bg-violet-50/90',
    border: 'border-violet-500',
    text: 'text-violet-950',
    link: 'text-violet-700',
    dot: 'bg-violet-500',
    ring: 'ring-violet-500',
  },
  {
    name: 'orange',
    bar: 'bg-orange-500',
    bg: 'bg-orange-50/90',
    border: 'border-orange-500',
    text: 'text-orange-950',
    link: 'text-orange-700',
    dot: 'bg-orange-500',
    ring: 'ring-orange-500',
  },
];

export const CANCELLED_PALETTE = {
  bar: 'bg-slate-400',
  bg: 'bg-slate-100/90',
  border: 'border-slate-300',
  text: 'text-slate-500',
  link: 'text-slate-500',
  dot: 'bg-slate-400',
  ring: 'ring-slate-300',
};

export function getBarberPalette(barberId, barbers = []) {
  const index = barbers.findIndex((b) => Number(b.id) === Number(barberId));
  const safeIdx = index >= 0 ? index : Number(barberId || 0);
  return BARBER_PALETTES[safeIdx % BARBER_PALETTES.length];
}

export function parseISODate(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Devuelve los 7 días (Lunes a Domingo) de la semana que contiene `dateISO`.
 */
export function getWeekDays(dateISO) {
  const dt = parseISODate(dateISO);
  const day = dt.getDay(); // 0=Dom, 1=Lun, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);

  const shortNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const days = [];
  for (let i = 0; i < 7; i++) {
    const current = new Date(monday);
    current.setDate(monday.getDate() + i);
    days.push({
      iso: toISODate(current),
      dayOfWeek: current.getDay(),
      dayNumber: current.getDate(),
      shortName: shortNames[current.getDay()],
      dateObj: current,
    });
  }
  return days;
}

export function formatWeekRangeLabel(weekDays) {
  if (!weekDays.length) return '';
  const first = weekDays[0].dateObj;
  const last = weekDays[weekDays.length - 1].dateObj;
  const fmtMonth = (d) =>
    new Intl.DateTimeFormat('es-MX', { month: 'short' }).format(d).replace('.', '');

  if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) {
    return `${first.getDate()} – ${last.getDate()} ${fmtMonth(last)} ${last.getFullYear()}`;
  }
  if (first.getFullYear() === last.getFullYear()) {
    return `${first.getDate()} ${fmtMonth(first)} – ${last.getDate()} ${fmtMonth(last)} ${last.getFullYear()}`;
  }
  return `${first.getDate()} ${fmtMonth(first)} ${first.getFullYear()} – ${last.getDate()} ${fmtMonth(last)} ${last.getFullYear()}`;
}

export function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = String(timeStr).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToHourLabel(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatCompactHour(hour24) {
  if (hour24 === 0) return '12 AM';
  if (hour24 < 12) return `${hour24} AM`;
  if (hour24 === 12) return '12 PM';
  return `${hour24 - 12} PM`;
}

/**
 * Calcula carriles horizontales (laneIndex / totalLanes) para citas que se empalman
 * en un mismo día (por ejemplo, de distintos barberos) en la vista semanal.
 */
export function layoutDayAppointments(appointments = []) {
  const sorted = [...appointments]
    .map((appt) => ({
      appt,
      startMin: timeToMinutes(appt.start_time),
      endMin: Math.max(timeToMinutes(appt.end_time), timeToMinutes(appt.start_time) + 15),
    }))
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  // Agrupar en clusters conectados de solapamiento
  const clusters = [];
  let currentCluster = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (currentCluster.length === 0 || item.startMin < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const laidOut = [];
  for (const cluster of clusters) {
    const laneEnds = [];
    const placed = [];

    for (const item of cluster) {
      let laneIndex = laneEnds.findIndex((end) => end <= item.startMin);
      if (laneIndex === -1) {
        laneIndex = laneEnds.length;
        laneEnds.push(item.endMin);
      } else {
        laneEnds[laneIndex] = item.endMin;
      }
      placed.push({ ...item, laneIndex });
    }

    const totalLanes = laneEnds.length;
    for (const p of placed) {
      laidOut.push({ ...p, totalLanes });
    }
  }

  return laidOut;
}

/**
 * Calcula el rango horario visible (startHour .. endHour) según horarios de barberos y citas.
 */
export function computeHourBounds(barbers = [], appointments = []) {
  let minHour = 10;
  let maxHour = 20;

  barbers.forEach((b) => {
    (b.schedules || []).forEach((s) => {
      if (s.is_working_day && s.start_time && s.end_time) {
        const sh = Math.floor(timeToMinutes(s.start_time) / 60);
        const eh = Math.ceil(timeToMinutes(s.end_time) / 60);
        if (sh < minHour) minHour = sh;
        if (eh > maxHour) maxHour = eh;
      }
    });
  });

  appointments.forEach((a) => {
    const sh = Math.floor(timeToMinutes(a.start_time) / 60);
    const eh = Math.ceil(timeToMinutes(a.end_time) / 60);
    if (sh < minHour) minHour = sh;
    if (eh > maxHour) maxHour = eh;
  });

  return {
    startHour: Math.max(6, minHour),
    endHour: Math.min(23, Math.max(maxHour, minHour + 6)),
  };
}
