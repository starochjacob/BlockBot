// Pomocné funkce dostupné ve všech šablonách.
const { formatCzk } = require('./money');
const fs = require('node:fs');
const path = require('node:path');
const images = require('./images');

const ORDER_STATUSES = {
  new: { label: 'Nová', tone: 'info', customer: 'Přijali jsme ji' },
  accepted: { label: 'Ve zpracování', tone: 'info', customer: 'Připravujeme' },
  paid: { label: 'Zaplacená', tone: 'ok', customer: 'Zaplaceno, připravujeme' },
  shipped: { label: 'Odeslaná', tone: 'ok', customer: 'Na cestě k vám' },
  completed: { label: 'Vyřízená', tone: 'ok', customer: 'Doručeno' },
  cancelled: { label: 'Stornovaná', tone: 'err', customer: 'Stornováno' },
};

const WINE_TYPES = {
  white: 'Bílé víno',
  red: 'Červené víno',
  rose: 'Růžové víno',
  sparkling: 'Prosecco a šumivé',
};

const POINT_TYPES = {
  bonus: 'Bonus',
  earn: 'Nákup',
  redeem: 'Uplatněno',
  refund: 'Vráceno',
  revert: 'Odebráno',
  adjust: 'Úprava',
};

function formatDate(value, { time = false } = {}) {
  if (!value) return '';
  const d = new Date(String(value).includes('T') || String(value).endsWith('Z') ? value : `${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return String(value);
  const opts = { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague' };
  if (time) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleString('cs-CZ', opts);
}

function plural(n, one, few, many) {
  const a = Math.abs(n);
  if (a === 1) return one;
  if (a >= 2 && a <= 4) return few;
  return many;
}

function points(n) {
  return `${Number(n || 0).toLocaleString('cs-CZ').replace(/\s/g, ' ')} ${plural(n, 'bod', 'body', 'bodů')}`;
}

// Obrázek produktu v dané šířce (360/720/1440 px). Bez fotografie se použije kresba lahve.
function productImage(p, width = 720) {
  if (!p.image) return `/img/lahev/${p.id}.svg?v=${encodeURIComponent(p.updated_at || '')}`;
  if (images.hasVariants(p.image)) return `/uploads/${images.stem(p.image)}-${width}.webp`;
  return `/uploads/${p.image}`;
}

function productSrcset(p) {
  if (!p.image || !images.hasVariants(p.image)) return '';
  return images.SIZES.map((w) => `/uploads/${images.stem(p.image)}-${w}.webp ${w}w`).join(', ');
}

// Plné rozlišení pro zvětšení na detailu
function productZoom(p) {
  return p.image ? `/uploads/${p.image}` : null;
}

// Atmosférické fotografie v public/img/foto jako <název>-<šířka>.webp. Dostupné šířky se zjistí ze souborů.
const PHOTO_DIR = path.join(__dirname, '../../public/img/foto');
const photoWidths = new Map();
function widthsOf(name) {
  if (!photoWidths.has(name)) {
    let files = [];
    try {
      files = fs.readdirSync(PHOTO_DIR);
    } catch {
      /* složka chybí */
    }
    const re = new RegExp(`^${name.replace(/[^a-z0-9-]/gi, '')}-(\\d+)\\.webp$`);
    const w = files.map((f) => (f.match(re) || [])[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    photoWidths.set(name, w.length ? w : [1600]);
  }
  return photoWidths.get(name);
}
function photoSrcset(name) {
  return widthsOf(name).map((w) => `/static/img/foto/${name}-${w}.webp ${w}w`).join(', ');
}
function photo(name, width = 1600) {
  const ws = widthsOf(name);
  const w = ws.find((x) => x >= width) || ws[ws.length - 1];
  return `/static/img/foto/${name}-${w}.webp`;
}

function wineMeta(p) {
  return [p.variety && p.variety !== p.name ? p.variety : null, p.vintage, p.quality, p.sweetness].filter(Boolean).join(', ');
}

module.exports = {
  czk: formatCzk,
  date: formatDate,
  plural,
  points,
  productImage,
  productSrcset,
  productZoom,
  photo,
  photoSrcset,
  wineMeta,
  ORDER_STATUSES,
  WINE_TYPES,
  POINT_TYPES,
};
