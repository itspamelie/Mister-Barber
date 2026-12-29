const imageCache = new Map();

export const POSTER_TEMPLATES = [
  {
    id: 'obsidian',
    name: 'Negro & Oro',
    description: 'Clásico elegante oscuro',
    swatches: ['#0B0B0D', '#C9A646', '#FFFFFF'],
  },
  {
    id: 'editorial',
    name: 'Marfil Editorial',
    description: 'Limpio, claro y revista',
    swatches: ['#F7F3EA', '#111114', '#C9A646'],
  },
  {
    id: 'photo',
    name: 'Barbershop Foto',
    description: 'Fondo fotográfico urbano',
    swatches: ['#18181B', '#E5C76B', '#27272A'],
  },
];

function loadImageSafe(src) {
  if (!src) {
    return Promise.resolve(null);
  }
  if (imageCache.has(src)) {
    return imageCache.get(src);
  }
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      resolve(null);
    };
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function format12Hour(hhmm) {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = mStr || '00';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${suffix}`;
}

function formatDateUpper(dateISO) {
  if (!dateISO) return '';
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(dt)
    .toUpperCase();
}

function formatShortDayParts(dateISO) {
  if (!dateISO) return { weekday: '', shortWeekday: '', dayNum: '', month: '', label: '' };
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'long' })
    .format(dt)
    .toUpperCase();
  const shortWeekday = new Intl.DateTimeFormat('es-MX', { weekday: 'short' })
    .format(dt)
    .replace(/\./g, '')
    .toUpperCase();
  const month = new Intl.DateTimeFormat('es-MX', { month: 'short' })
    .format(dt)
    .replace(/\./g, '')
    .toUpperCase();
  return {
    weekday,
    shortWeekday,
    dayNum: String(d),
    month,
    label: `${shortWeekday} ${d} ${month}`,
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatRangeList(ranges = [], maxCount = 2) {
  return ranges
    .slice(0, maxCount)
    .map((r) => {
      const [a, b] = r.split('–').map((s) => s.trim());
      return `${format12Hour(a)} – ${format12Hour(b)}`;
    })
    .join('   ·   ');
}

function drawFramedLogo(ctx, logoImg, x, y, size, borderColor = 'rgba(201, 166, 70, 0.85)') {
  ctx.save();

  // Resplandor dorado sutil detrás del logo para destacarlo visualmente
  const cx = x + size / 2;
  const cy = y + size / 2;
  const halo = ctx.createRadialGradient(cx, cy, size * 0.25, cx, cy, size * 0.9);
  halo.addColorStop(0, 'rgba(201, 166, 70, 0.34)');
  halo.addColorStop(0.6, 'rgba(201, 166, 70, 0.10)');
  halo.addColorStop(1, 'rgba(201, 166, 70, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Marco doble elegante
  drawRoundedRect(ctx, x - 9, y - 9, size + 18, size + 18, 22);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawRoundedRect(ctx, x - 3, y - 3, size + 6, size + 6, 17);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawRoundedRect(ctx, x, y, size, size, 15);
  ctx.clip();
  if (logoImg) {
    ctx.drawImage(logoImg, x, y, size, size);
  } else {
    ctx.fillStyle = '#19191D';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#C9A646';
    ctx.font = `700 ${Math.round(size * 0.42)}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MB', x + size / 2, y + size / 2 + 2);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

function drawBarberAvatar(ctx, photoImg, barberName, cx, cy, radius, ringColor, bgColor, textColor) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (photoImg) {
    const scale = Math.max((radius * 2) / photoImg.width, (radius * 2) / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    ctx.drawImage(photoImg, cx - dw / 2, cy - radius, dw, dh);
  } else {
    ctx.fillStyle = bgColor;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    const initials = (barberName || 'MB')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
    ctx.fillStyle = textColor;
    ctx.font = `700 ${Math.round(radius * 0.72)}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

function getThemePalette(template) {
  if (template === 'editorial') {
    return {
      cardBg: '#FFFFFF',
      cardBorder: '#D8CEBC',
      cardLeftAccent: null,
      dateBoxType: 'obsidian',
      dateBoxText: '#E8CA70',
      dateBoxSubText: '#FFFFFF',
      dayTitleColor: '#111114',
      hoursTextColor: '#4E4A42',
      pillBg: '#F6EED9',
      pillBorder: '#C9A646',
      pillText: '#8E6D1F',
      sectionLabelColor: '#6D6559',
      slotBg: '#FFFFFF',
      slotBorder: '#111114',
      slotText: '#111114',
      dateBannerBg: '#111114',
      dateBannerText: '#E8CA70',
      otherChipBg: '#FFFFFF',
      otherChipBorder: '#C9A646',
      otherChipText: '#111114',
      emptyTextColor: '#4E4A42',
      barberCardBg: '#FFFFFF',
      barberCardBorder: '#111114',
      barberKickerColor: '#9A7520',
      barberNameColor: '#111114',
      barberBadgeBg: '#111114',
      barberBadgeBorder: '#111114',
      barberBadgeText: '#E8CA70',
      barberRingColor: '#C9A646',
      ctaStyle: 'obsidian',
      footerColor: '#726A5E',
    };
  }

  if (template === 'photo') {
    return {
      cardBg: 'rgba(14, 14, 17, 0.84)',
      cardBorder: 'rgba(229, 199, 107, 0.45)',
      cardLeftAccent: '#E5C76B',
      dateBoxType: 'darkGold',
      dateBoxText: '#F3D882',
      dateBoxSubText: 'rgba(255,255,255,0.75)',
      dayTitleColor: '#FFFFFF',
      hoursTextColor: 'rgba(255,255,255,0.84)',
      pillBg: 'rgba(229, 199, 107, 0.18)',
      pillBorder: 'rgba(229, 199, 107, 0.8)',
      pillText: '#F5DE93',
      sectionLabelColor: '#E5C76B',
      slotBg: 'rgba(14, 14, 17, 0.84)',
      slotBorder: '#E5C76B',
      slotText: '#FFFFFF',
      dateBannerBg: '#E5C76B',
      dateBannerText: '#0B0B0D',
      otherChipBg: 'rgba(14, 14, 17, 0.85)',
      otherChipBorder: 'rgba(229, 199, 107, 0.65)',
      otherChipText: '#FFFFFF',
      emptyTextColor: 'rgba(255,255,255,0.85)',
      barberCardBg: 'rgba(14, 14, 17, 0.84)',
      barberCardBorder: 'rgba(229, 199, 107, 0.55)',
      barberKickerColor: '#E5C76B',
      barberNameColor: '#FFFFFF',
      barberBadgeBg: '#E5C76B',
      barberBadgeBorder: '#E5C76B',
      barberBadgeText: '#0B0B0D',
      barberRingColor: '#E5C76B',
      ctaStyle: 'goldSolid',
      footerColor: 'rgba(255, 255, 255, 0.62)',
    };
  }

  // Default: 'obsidian' (Negro & Oro)
  return {
    cardBg: 'rgba(255, 255, 255, 0.055)',
    cardBorder: 'rgba(201, 166, 70, 0.42)',
    cardLeftAccent: null,
    dateBoxType: 'goldGradient',
    dateBoxText: '#0B0B0D',
    dateBoxSubText: '#0B0B0D',
    dayTitleColor: '#FFFFFF',
    hoursTextColor: 'rgba(255, 255, 255, 0.78)',
    pillBg: 'rgba(201, 166, 70, 0.14)',
    pillBorder: 'rgba(201, 166, 70, 0.65)',
    pillText: '#F0D582',
    sectionLabelColor: 'rgba(255, 255, 255, 0.65)',
    slotBg: 'rgba(255, 255, 255, 0.055)',
    slotBorder: 'rgba(201, 166, 70, 0.65)',
    slotText: '#FFFFFF',
    dateBannerBg: 'goldGradient',
    dateBannerText: '#0B0B0D',
    otherChipBg: 'rgba(201, 166, 70, 0.10)',
    otherChipBorder: 'rgba(201, 166, 70, 0.45)',
    otherChipText: '#FFFFFF',
    emptyTextColor: 'rgba(255, 255, 255, 0.8)',
    barberCardBg: 'rgba(255, 255, 255, 0.05)',
    barberCardBorder: 'rgba(201, 166, 70, 0.45)',
    barberKickerColor: '#C9A646',
    barberNameColor: '#FFFFFF',
    barberBadgeBg: 'rgba(201, 166, 70, 0.16)',
    barberBadgeBorder: 'rgba(201, 166, 70, 0.7)',
    barberBadgeText: '#F0D582',
    barberRingColor: '#C9A646',
    ctaStyle: 'goldOutline',
    footerColor: 'rgba(255, 255, 255, 0.5)',
  };
}

/**
 * Dibuja la plantilla promocional de espacios disponibles de Mister Barber en un <canvas>.
 */
export async function renderAvailabilityPoster(canvas, options) {
  const {
    template = 'obsidian', // 'obsidian' | 'editorial' | 'photo'
    format = 'story', // 'story' (1080x1920) | 'post' (1080x1080)
    mode = 'week', // 'week' | 'day'
    barber = {},
    selectedDay = null,
    upcomingDays = [],
    ctaText = 'Manda DM para apartar tu lugar antes de que se llene la agenda.',
    showPhone = false,
  } = options;

  const isStory = format === 'story';
  const W = 1080;
  const H = isStory ? 1920 : 1080;
  const pad = 42;
  const palette = getThemePalette(template);

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const [logoImg, photoImg, backdropImg] = await Promise.all([
    loadImageSafe('/logo.jpg'),
    loadImageSafe(barber.photo_url),
    template === 'photo' ? loadImageSafe('/imgs/barberia.jpg') : Promise.resolve(null),
  ]);

  // =========================================================================
  // 1. FONDO + MARCO + ENCABEZADO (ÚNICO PARA CADA TEMPLATE)
  // =========================================================================
  let y = 0;

  if (template === 'editorial') {
    // --- TEMPLATE 2: MARFIL EDITORIAL ---
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(0, 0, W, H);

    // Sutil textura de franja crema en la zona central
    ctx.fillStyle = '#EFE9DC';
    ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);

    // Marco doble arquitectónico
    ctx.strokeStyle = '#111114';
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

    ctx.strokeStyle = 'rgba(201, 166, 70, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad + 10, pad + 10, W - (pad + 10) * 2, H - (pad + 10) * 2);

    // Banda superior estilo portada editorial en negro obsidiana
    const bandX = pad + 10;
    const bandY = pad + 10;
    const bandW = W - (pad + 10) * 2;
    const bandH = isStory ? 432 : 176;

    ctx.fillStyle = '#111114';
    ctx.fillRect(bandX, bandY, bandW, bandH);

    // Filete dorado inferior de la banda
    ctx.fillStyle = '#C9A646';
    ctx.fillRect(bandX, bandY + bandH - 4, bandW, 4);

    if (isStory) {
      const logoSize = 188;
      drawFramedLogo(ctx, logoImg, W / 2 - logoSize / 2, bandY + 26, logoSize, '#C9A646');

      ctx.textAlign = 'center';
      ctx.fillStyle = '#C9A646';
      ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText('M I S T E R   B A R B E R', W / 2, bandY + 252);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 56px "Segoe UI", Arial, sans-serif';
      ctx.fillText('ESPACIOS', W / 2, bandY + 318);

      ctx.fillStyle = '#E8CA70';
      ctx.font = '800 56px "Segoe UI", Arial, sans-serif';
      ctx.fillText('DISPONIBLES', W / 2, bandY + 380);

      y = bandY + bandH + 28;
    } else {
      const logoSize = 124;
      const logoX = bandX + 34;
      const logoY = bandY + (bandH - logoSize) / 2;
      drawFramedLogo(ctx, logoImg, logoX, logoY, logoSize, '#C9A646');

      const tx = logoX + logoSize + 34;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#C9A646';
      ctx.font = '700 19px "Segoe UI", Arial, sans-serif';
      ctx.fillText('M I S T E R   B A R B E R', tx, logoY + 46);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px "Segoe UI", Arial, sans-serif';
      ctx.fillText('ESPACIOS DISPONIBLES', tx, logoY + 98);

      y = bandY + bandH + 20;
    }
  } else if (template === 'photo') {
    // --- TEMPLATE 3: BARBERSHOP FOTO (CINEMATOGRÁFICO URBANO) ---
    ctx.fillStyle = '#0B0B0D';
    ctx.fillRect(0, 0, W, H);

    if (backdropImg) {
      ctx.save();
      drawCoverImage(ctx, backdropImg, 0, 0, W, H);
      ctx.restore();
    }

    // Viñeta cinematográfica oscura sobre la foto
    const photoOverlay = ctx.createLinearGradient(0, 0, 0, H);
    photoOverlay.addColorStop(0, 'rgba(9, 9, 12, 0.72)');
    photoOverlay.addColorStop(0.32, 'rgba(9, 9, 12, 0.80)');
    photoOverlay.addColorStop(0.7, 'rgba(9, 9, 12, 0.88)');
    photoOverlay.addColorStop(1, 'rgba(9, 9, 12, 0.96)');
    ctx.fillStyle = photoOverlay;
    ctx.fillRect(0, 0, W, H);

    // Franja diagonal sutil dorada decorativa
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(W * 0.65, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H * 0.28);
    ctx.lineTo(W * 0.42, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(201, 166, 70, 0.09)';
    ctx.fill();
    ctx.restore();

    // Barra vertical dorada minimalista a la izquierda
    ctx.fillStyle = '#E5C76B';
    ctx.fillRect(pad, pad, 6, H - pad * 2);

    // Encabezado asimétrico editorial (título grande a la izquierda, logo protagonista a la derecha)
    const contentLeft = pad + 38;
    const logoSize = isStory ? 196 : 126;
    const logoX = W - pad - logoSize - 14;
    const logoY = isStory ? 76 : 54;
    drawFramedLogo(ctx, logoImg, logoX, logoY, logoSize, '#E5C76B');

    ctx.textAlign = 'left';
    if (isStory) {
      // Etiqueta superior
      drawRoundedRect(ctx, contentLeft, 82, 290, 38, 6);
      ctx.fillStyle = '#E5C76B';
      ctx.fill();
      ctx.fillStyle = '#0B0B0D';
      ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('MISTER BARBER · NCG', contentLeft + 22, 82 + 19);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 68px "Segoe UI", Arial, sans-serif';
      ctx.fillText('ESPACIOS', contentLeft, 200);

      ctx.fillStyle = '#E5C76B';
      ctx.font = '900 68px "Segoe UI", Arial, sans-serif';
      ctx.fillText('DISPONIBLES', contentLeft, 274);

      // Subrayado dorado grueso
      ctx.fillStyle = '#E5C76B';
      ctx.fillRect(contentLeft, 306, 140, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(contentLeft + 154, 308, W - pad - (contentLeft + 154) - 10, 2);

      y = 358;
    } else {
      ctx.fillStyle = '#E5C76B';
      ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
      ctx.fillText('MISTER BARBER  ·  AGENDA ABIERTA', contentLeft, 94);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 46px "Segoe UI", Arial, sans-serif';
      ctx.fillText('ESPACIOS DISPONIBLES', contentLeft, 148);

      ctx.fillStyle = '#E5C76B';
      ctx.fillRect(contentLeft, 168, 120, 4);

      y = 202;
    }
  } else {
    // --- TEMPLATE 1: NEGRO & ORO (CLÁSICO ELEGANTE) ---
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#121215');
    bgGrad.addColorStop(0.45, '#0B0B0D');
    bgGrad.addColorStop(1, '#100F0D');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const topGlow = ctx.createRadialGradient(W * 0.5, isStory ? 240 : 140, 20, W * 0.5, isStory ? 240 : 140, W * 0.65);
    topGlow.addColorStop(0, 'rgba(201, 166, 70, 0.24)');
    topGlow.addColorStop(0.5, 'rgba(201, 166, 70, 0.06)');
    topGlow.addColorStop(1, 'rgba(11, 11, 13, 0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, W, H);

    const bottomGlow = ctx.createRadialGradient(W * 0.5, H * 0.92, 20, W * 0.5, H * 0.92, W * 0.55);
    bottomGlow.addColorStop(0, 'rgba(201, 166, 70, 0.14)');
    bottomGlow.addColorStop(1, 'rgba(11, 11, 13, 0)');
    ctx.fillStyle = bottomGlow;
    ctx.fillRect(0, 0, W, H);

    // Marco fino dorado + esquinas
    ctx.strokeStyle = 'rgba(201, 166, 70, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

    const cornerLen = 48;
    ctx.strokeStyle = '#C9A646';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pad, pad + cornerLen);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + cornerLen, pad);
    ctx.moveTo(W - pad - cornerLen, pad);
    ctx.lineTo(W - pad, pad);
    ctx.lineTo(W - pad, pad + cornerLen);
    ctx.moveTo(pad, H - pad - cornerLen);
    ctx.lineTo(pad, H - pad);
    ctx.lineTo(pad + cornerLen, H - pad);
    ctx.moveTo(W - pad - cornerLen, H - pad);
    ctx.lineTo(W - pad, H - pad);
    ctx.lineTo(W - pad, H - pad - cornerLen);
    ctx.stroke();

    const logoSize = isStory ? 196 : 124;
    const logoX = isStory ? W / 2 - logoSize / 2 : pad + 44;
    const logoY = isStory ? 76 : 58;
    drawFramedLogo(ctx, logoImg, logoX, logoY, logoSize);

    if (isStory) {
      let hy = logoY + logoSize + 36;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#C9A646';
      ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
      ctx.fillText('M I S T E R   B A R B E R', W / 2, hy);

      hy += 60;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 60px "Segoe UI", Arial, sans-serif';
      ctx.fillText('ESPACIOS', W / 2, hy);

      hy += 62;
      const goldTextGrad = ctx.createLinearGradient(W * 0.25, hy - 48, W * 0.75, hy);
      goldTextGrad.addColorStop(0, '#DFC06A');
      goldTextGrad.addColorStop(0.5, '#F5E09B');
      goldTextGrad.addColorStop(1, '#C9A646');
      ctx.fillStyle = goldTextGrad;
      ctx.font = '800 60px "Segoe UI", Arial, sans-serif';
      ctx.fillText('DISPONIBLES', W / 2, hy);

      hy += 28;
      ctx.fillStyle = 'rgba(201, 166, 70, 0.55)';
      ctx.fillRect(W / 2 - 140, hy, 280, 2);
      ctx.fillStyle = '#C9A646';
      ctx.fillRect(W / 2 - 36, hy - 1.5, 72, 5);

      y = hy + 34;
    } else {
      const tx = logoX + logoSize + 34;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#C9A646';
      ctx.font = '700 19px "Segoe UI", Arial, sans-serif';
      ctx.fillText('M I S T E R   B A R B E R', tx, logoY + 46);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px "Segoe UI", Arial, sans-serif';
      ctx.fillText('ESPACIOS DISPONIBLES', tx, logoY + 98);

      const lineY = logoY + logoSize + 18;
      ctx.fillStyle = 'rgba(201, 166, 70, 0.35)';
      ctx.fillRect(pad + 44, lineY, W - (pad + 44) * 2, 1.5);
      y = lineY + 18;
    }
  }

  // =========================================================================
  // 2. TARJETA DEL BARBERO
  // =========================================================================
  const cardW = W - 160;
  const barberCardH = isStory ? 116 : 82;
  const cardX = (W - cardW) / 2;

  drawRoundedRect(ctx, cardX, y, cardW, barberCardH, 18);
  ctx.fillStyle = palette.barberCardBg;
  ctx.fill();
  ctx.strokeStyle = palette.barberCardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (palette.cardLeftAccent) {
    drawRoundedRect(ctx, cardX + 10, y + 16, 6, barberCardH - 32, 3);
    ctx.fillStyle = palette.cardLeftAccent;
    ctx.fill();
  }

  const avR = isStory ? 40 : 29;
  const avX = cardX + (isStory ? 68 : 52);
  const avY = y + barberCardH / 2;
  drawBarberAvatar(
    ctx,
    photoImg,
    barber.name,
    avX,
    avY,
    avR,
    palette.barberRingColor,
    '#1D1D22',
    '#C9A646'
  );

  const nameTextX = avX + avR + (isStory ? 28 : 22);
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.barberKickerColor;
  ctx.font = `700 ${isStory ? 17 : 13}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText('AGENDA ABIERTA CON', nameTextX, y + (isStory ? 44 : 31));

  ctx.fillStyle = palette.barberNameColor;
  ctx.font = `800 ${isStory ? 38 : 27}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText(String(barber.name || 'Barbero').toUpperCase(), nameTextX, y + (isStory ? 88 : 63));

  const badgeText = 'CITAS POR DM';
  ctx.font = `700 ${isStory ? 16 : 13}px "Segoe UI", Arial, sans-serif`;
  const bPad = isStory ? 26 : 18;
  const bW = ctx.measureText(badgeText).width + bPad * 2;
  const bH = isStory ? 40 : 30;
  const bX = cardX + cardW - bW - (isStory ? 24 : 18);
  const bY = y + (barberCardH - bH) / 2;

  drawRoundedRect(ctx, bX, bY, bW, bH, bH / 2);
  ctx.fillStyle = palette.barberBadgeBg;
  ctx.fill();
  ctx.strokeStyle = palette.barberBadgeBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.barberBadgeText;
  ctx.fillText(badgeText, bX + bW / 2, bY + bH / 2 + 1);
  ctx.textBaseline = 'alphabetic';

  y += barberCardH + (isStory ? 48 : 26);

  // =========================================================================
  // 3. BLOQUE PRINCIPAL: DÍAS DISPONIBLES O UN SOLO DÍA
  // =========================================================================
  const openDays = upcomingDays.filter(
    (d) => d.is_working_day && !d.is_holiday && (d.free_ranges?.length || 0) > 0
  );

  if (mode === 'day' && selectedDay) {
    const dateText = formatDateUpper(selectedDay.date);
    ctx.textAlign = 'center';
    ctx.font = `700 ${isStory ? 27 : 21}px "Segoe UI", Arial, sans-serif`;
    const pillW = Math.min(cardW, Math.max(500, ctx.measureText(dateText).width + 96));
    const pillH = isStory ? 62 : 46;

    drawRoundedRect(ctx, W / 2 - pillW / 2, y, pillW, pillH, 12);
    if (palette.dateBannerBg === 'goldGradient') {
      const pillGrad = ctx.createLinearGradient(W / 2 - pillW / 2, y, W / 2 + pillW / 2, y);
      pillGrad.addColorStop(0, '#C9A646');
      pillGrad.addColorStop(0.5, '#E5C76B');
      pillGrad.addColorStop(1, '#C9A646');
      ctx.fillStyle = pillGrad;
    } else {
      ctx.fillStyle = palette.dateBannerBg;
    }
    ctx.fill();

    ctx.fillStyle = palette.dateBannerText;
    ctx.textBaseline = 'middle';
    ctx.fillText(dateText, W / 2, y + pillH / 2 + 1);
    ctx.textBaseline = 'alphabetic';

    y += pillH + (isStory ? 40 : 24);

    const slots = selectedDay.free_slots || [];
    const ranges = selectedDay.free_ranges || [];

    if (!selectedDay.is_working_day || selectedDay.is_holiday || (slots.length === 0 && ranges.length === 0)) {
      ctx.fillStyle = palette.emptyTextColor;
      ctx.font = `700 ${isStory ? 34 : 24}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText(
        selectedDay.is_holiday
          ? `CERRADO · ${selectedDay.holiday_reason}`
          : !selectedDay.is_working_day
            ? 'DÍA DE DESCANSO'
            : 'AGENDA LLENA POR HOY',
        W / 2,
        y + 80
      );
    } else if (slots.length <= (isStory ? 15 : 9)) {
      const cols = 3;
      const gapX = 20;
      const gapY = isStory ? 20 : 14;
      const itemW = (cardW - gapX * (cols - 1)) / cols;
      const itemH = isStory ? 76 : 54;

      slots.forEach((slot, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const bx = cardX + col * (itemW + gapX);
        const by = y + row * (itemH + gapY);

        drawRoundedRect(ctx, bx, by, itemW, itemH, 14);
        ctx.fillStyle = palette.slotBg;
        ctx.fill();
        ctx.strokeStyle = palette.slotBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = palette.slotText;
        ctx.font = `700 ${isStory ? 29 : 22}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(format12Hour(slot), bx + itemW / 2, by + itemH / 2 + 1);
        ctx.textBaseline = 'alphabetic';
      });

      const rowsUsed = Math.ceil(slots.length / cols);
      y += rowsUsed * (itemH + gapY) + (isStory ? 28 : 10);
    } else {
      const rowH = isStory ? 96 : 66;
      const gap = isStory ? 22 : 14;
      const visibleRanges = ranges.slice(0, isStory ? 5 : 4);

      visibleRanges.forEach((range, idx) => {
        const [fromStr, toStr] = range.split('–').map((s) => s.trim());
        const prettyRange = `${format12Hour(fromStr)}   –   ${format12Hour(toStr)}`;
        const ry = y + idx * (rowH + gap);

        drawRoundedRect(ctx, cardX, ry, cardW, rowH, 16);
        ctx.fillStyle = palette.cardBg;
        ctx.fill();
        ctx.strokeStyle = palette.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        drawRoundedRect(ctx, cardX + 14, ry + 18, 6, rowH - 36, 3);
        ctx.fillStyle = '#C9A646';
        ctx.fill();

        ctx.fillStyle = palette.dayTitleColor;
        ctx.font = `700 ${isStory ? 38 : 27}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(prettyRange, W / 2, ry + rowH / 2 + 1);
        ctx.textBaseline = 'alphabetic';
      });

      y += visibleRanges.length * (rowH + gap) + (isStory ? 34 : 16);
    }

    // Franja inferior con otros días disponibles (en Historia)
    const otherOpenDays = openDays.filter((d) => d.date !== selectedDay.date).slice(0, 4);
    if (isStory && otherOpenDays.length > 0 && y < H - 470) {
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.sectionLabelColor;
      ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText('TAMBIÉN TENEMOS DISPONIBILIDAD', W / 2, y + 16);

      const chipGap = 14;
      const chipW = 205;
      const chipH = 54;
      const totalChipsW = otherOpenDays.length * chipW + (otherOpenDays.length - 1) * chipGap;
      let cx = (W - totalChipsW) / 2;
      const cy = y + 38;

      otherOpenDays.forEach((d) => {
        const parts = formatShortDayParts(d.date);
        drawRoundedRect(ctx, cx, cy, chipW, chipH, 12);
        ctx.fillStyle = palette.otherChipBg;
        ctx.fill();
        ctx.strokeStyle = palette.otherChipBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = palette.otherChipText;
        ctx.font = '700 21px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(parts.label, cx + chipW / 2, cy + chipH / 2 + 1);
        ctx.textBaseline = 'alphabetic';
        cx += chipW + chipGap;
      });
    }
  } else {
    // MODO SEMANA: Días con disponibilidad
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.sectionLabelColor;
    ctx.font = `700 ${isStory ? 20 : 15}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText('DÍAS CON DISPONIBILIDAD PRÓXIMAMENTE', W / 2, y);

    y += isStory ? 30 : 18;

    const maxItems = isStory ? 6 : 5;
    const visibleDays = openDays.slice(0, maxItems);
    const rowH = isStory ? 116 : 72;
    const gap = isStory ? 18 : 11;

    if (visibleDays.length === 0) {
      drawRoundedRect(ctx, cardX, y + 20, cardW, 130, 18);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = palette.emptyTextColor;
      ctx.font = `700 ${isStory ? 32 : 24}px "Segoe UI", Arial, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText('AGENDA COMPLETA ESTA SEMANA', W / 2, y + 85);
      ctx.textBaseline = 'alphabetic';
    } else {
      visibleDays.forEach((day, idx) => {
        const parts = formatShortDayParts(day.date);
        const ry = y + idx * (rowH + gap);

        drawRoundedRect(ctx, cardX, ry, cardW, rowH, 16);
        ctx.fillStyle = palette.cardBg;
        ctx.fill();
        ctx.strokeStyle = palette.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Bloque de fecha a la izquierda
        const dateBoxW = isStory ? 132 : 96;
        const dateBoxH = rowH - (isStory ? 24 : 16);
        const dateBoxX = cardX + (isStory ? 14 : 10);
        const dateBoxY = ry + (rowH - dateBoxH) / 2;

        drawRoundedRect(ctx, dateBoxX, dateBoxY, dateBoxW, dateBoxH, 12);
        if (palette.dateBoxType === 'goldGradient') {
          const boxGrad = ctx.createLinearGradient(dateBoxX, dateBoxY, dateBoxX, dateBoxY + dateBoxH);
          boxGrad.addColorStop(0, '#E2C36B');
          boxGrad.addColorStop(1, '#B89232');
          ctx.fillStyle = boxGrad;
          ctx.fill();
        } else if (palette.dateBoxType === 'obsidian') {
          ctx.fillStyle = '#111114';
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(229, 199, 107, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(229, 199, 107, 0.7)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = palette.dateBoxText;
        ctx.font = `800 ${isStory ? 38 : 26}px "Segoe UI", Arial, sans-serif`;
        ctx.fillText(parts.dayNum, dateBoxX + dateBoxW / 2, dateBoxY + (isStory ? 50 : 34));

        ctx.fillStyle = palette.dateBoxSubText;
        ctx.font = `700 ${isStory ? 19 : 13}px "Segoe UI", Arial, sans-serif`;
        ctx.fillText(parts.month, dateBoxX + dateBoxW / 2, dateBoxY + (isStory ? 80 : 52));

        // Nombre del día y horarios disponibles
        const infoX = dateBoxX + dateBoxW + (isStory ? 28 : 20);
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.dayTitleColor;
        ctx.font = `800 ${isStory ? 30 : 21}px "Segoe UI", Arial, sans-serif`;
        ctx.fillText(parts.weekday, infoX, ry + (isStory ? 50 : 31));

        const rangeText = formatRangeList(day.free_ranges || [], 2);
        ctx.fillStyle = palette.hoursTextColor;
        ctx.font = `500 ${isStory ? 23 : 16}px "Segoe UI", Arial, sans-serif`;
        ctx.fillText(rangeText, infoX, ry + (isStory ? 88 : 57));

        // Etiqueta "DISPONIBLE"
        const pillLabel = 'DISPONIBLE';
        ctx.font = `700 ${isStory ? 15 : 12}px "Segoe UI", Arial, sans-serif`;
        const pW = ctx.measureText(pillLabel).width + (isStory ? 30 : 22);
        const pH = isStory ? 34 : 26;
        const pX = cardX + cardW - pW - (isStory ? 20 : 14);
        const pY = ry + (isStory ? 24 : 14);

        drawRoundedRect(ctx, pX, pY, pW, pH, pH / 2);
        ctx.fillStyle = palette.pillBg;
        ctx.fill();
        ctx.strokeStyle = palette.pillBorder;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.pillText;
        ctx.fillText(pillLabel, pX + pW / 2, pY + pH / 2 + 1);
        ctx.textBaseline = 'alphabetic';
      });
    }
  }

  // =========================================================================
  // 4. BLOQUE INFERIOR DE LLAMADO A LA ACCIÓN (SOLO DM)
  // =========================================================================
  const ctaBoxW = cardW;
  const ctaBoxH = isStory ? 236 : 162;
  const ctaBoxX = cardX;
  const ctaBoxY = H - pad - (isStory ? 56 : 40) - ctaBoxH;

  drawRoundedRect(ctx, ctaBoxX, ctaBoxY, ctaBoxW, ctaBoxH, 20);

  if (palette.ctaStyle === 'obsidian') {
    ctx.fillStyle = '#111114';
    ctx.fill();
    ctx.strokeStyle = '#C9A646';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (palette.ctaStyle === 'goldSolid') {
    const solidGrad = ctx.createLinearGradient(ctaBoxX, ctaBoxY, ctaBoxX + ctaBoxW, ctaBoxY + ctaBoxH);
    solidGrad.addColorStop(0, '#C9A646');
    solidGrad.addColorStop(0.5, '#E8CA70');
    solidGrad.addColorStop(1, '#C9A646');
    ctx.fillStyle = solidGrad;
    ctx.fill();
  } else {
    const ctaBg = ctx.createLinearGradient(ctaBoxX, ctaBoxY, ctaBoxX + ctaBoxW, ctaBoxY + ctaBoxH);
    ctaBg.addColorStop(0, 'rgba(201, 166, 70, 0.18)');
    ctaBg.addColorStop(1, 'rgba(201, 166, 70, 0.06)');
    ctx.fillStyle = ctaBg;
    ctx.fill();
    ctx.strokeStyle = '#C9A646';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const isGoldSolidCta = palette.ctaStyle === 'goldSolid';

  ctx.textAlign = 'center';
  ctx.fillStyle = isGoldSolidCta ? '#0B0B0D' : '#F5E09B';
  ctx.font = `800 ${isStory ? 34 : 23}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText('¡NO TE QUEDES SIN TU LUGAR!', W / 2, ctaBoxY + (isStory ? 52 : 34));

  ctx.fillStyle = isGoldSolidCta ? '#1F1A0D' : '#FFFFFF';
  ctx.font = `600 ${isStory ? 24 : 17}px "Segoe UI", Arial, sans-serif`;
  const ctaLines = wrapText(ctx, ctaText, ctaBoxW - 70).slice(0, 2);
  ctaLines.forEach((line, i) => {
    ctx.fillText(line, W / 2, ctaBoxY + (isStory ? 92 : 62) + i * (isStory ? 32 : 22));
  });

  const dmBtnText = showPhone && barber.phone
    ? `MANDA DM  ·  TEL: ${barber.phone}`
    : 'MANDA DM PARA AGENDAR';
  ctx.font = `800 ${isStory ? 24 : 17}px "Segoe UI", Arial, sans-serif`;
  const dmBtnW = Math.min(ctaBoxW - 60, ctx.measureText(dmBtnText).width + (isStory ? 84 : 60));
  const dmBtnH = isStory ? 56 : 40;
  const dmBtnY = ctaBoxY + ctaBoxH - dmBtnH - (isStory ? 22 : 14);

  drawRoundedRect(ctx, W / 2 - dmBtnW / 2, dmBtnY, dmBtnW, dmBtnH, dmBtnH / 2);
  if (isGoldSolidCta) {
    ctx.fillStyle = '#0B0B0D';
    ctx.fill();
    ctx.fillStyle = '#F0D582';
  } else {
    const btnGrad = ctx.createLinearGradient(W / 2 - dmBtnW / 2, dmBtnY, W / 2 + dmBtnW / 2, dmBtnY);
    btnGrad.addColorStop(0, '#C9A646');
    btnGrad.addColorStop(0.5, '#E8CA70');
    btnGrad.addColorStop(1, '#C9A646');
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.fillStyle = '#0B0B0D';
  }

  ctx.textBaseline = 'middle';
  ctx.fillText(dmBtnText, W / 2, dmBtnY + dmBtnH / 2 + 1);
  ctx.textBaseline = 'alphabetic';

  // Footer
  ctx.fillStyle = palette.footerColor;
  ctx.font = `600 ${isStory ? 17 : 13}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText('MISTER BARBER  ·  PLAZA NOGALES  ·  NUEVO CASAS GRANDES', W / 2, H - pad - (isStory ? 20 : 14));
}
