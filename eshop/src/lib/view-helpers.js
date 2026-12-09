// Pomocné funkce dostupné ve všech šablonách.
const { formatCzk } = require('./money');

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

function productImage(p) {
  return p.image ? `/uploads/${p.image}` : `/img/lahev/${p.id}.svg?v=${encodeURIComponent(p.updated_at || '')}`;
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
  wineMeta,
  ORDER_STATUSES,
  WINE_TYPES,
  POINT_TYPES,
};
