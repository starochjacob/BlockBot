// Odhad expedice a doručení podle pracovních dnů (víkendy a české státní svátky).
// Čas se počítá v pražském pásmu, ať server běží kdekoli.
const settings = require('./settings');

const DAY = 86400000;
const WEEKDAYS = ['v neděli', 'v pondělí', 'v úterý', 've středu', 've čtvrtek', 'v pátek', 'v sobotu'];

// Velikonoční neděle (anonymní gregoriánský algoritmus)
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

const holidayCache = new Map();
function holidays(year) {
  if (!holidayCache.has(year)) {
    const fixed = ['01-01', '05-01', '05-08', '07-05', '07-06', '09-28', '10-28', '11-17', '12-24', '12-25', '12-26'].map((md) => `${year}-${md}`);
    const easter = easterSunday(year);
    const iso = (t) => new Date(t).toISOString().slice(0, 10);
    holidayCache.set(year, new Set([...fixed, iso(easter - 2 * DAY), iso(easter + DAY)])); // Velký pátek, Velikonoční pondělí
  }
  return holidayCache.get(year);
}

// Datum jako půlnoc UTC daného kalendářního dne (pro jednoduché počítání dnů).
const dayOf = (y, m, d) => Date.UTC(y, m - 1, d);
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);

function isWorkday(t) {
  const d = new Date(t);
  const wd = d.getUTCDay();
  return wd !== 0 && wd !== 6 && !holidays(d.getUTCFullYear()).has(isoOf(t));
}

function nextWorkday(t) {
  let x = t + DAY;
  while (!isWorkday(x)) x += DAY;
  return x;
}

function addWorkdays(t, n) {
  let x = t;
  for (let i = 0; i < n; i++) x = nextWorkday(x);
  return x;
}

// Aktuální datum a hodina v Praze.
function pragueNow(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { day: dayOf(+parts.year, +parts.month, +parts.day), hour: +parts.hour % 24 };
}

/**
 * Kdy zboží skladem odešleme a kdy dorazí.
 * @returns {{ shipDay:number, shipsToday:boolean, cutoffHour:number, deliveryDay:number }}
 */
function estimate({ transitDays = 1, now = new Date() } = {}) {
  const cutoffHour = Number(settings.get().sales.cutoffHour) || 13;
  const { day, hour } = pragueNow(now);
  const shipsToday = isWorkday(day) && hour < cutoffHour;
  const shipDay = shipsToday ? day : nextWorkday(day);
  return { shipDay, shipsToday, cutoffHour, deliveryDay: addWorkdays(shipDay, Math.max(0, transitDays)), today: day };
}

// „dnes“, „zítra“, nebo „v pátek 11. 12.“
function dayLabel(t, today = pragueNow().day) {
  if (t === today) return 'dnes';
  if (t === today + DAY) return 'zítra';
  const d = new Date(t);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}. ${d.getUTCMonth() + 1}.`;
}

// Nejrychlejší doručení z aktivních doprav (pro detail produktu a košík).
function summary(now = new Date()) {
  const methods = settings.get().shipping.methods.filter((m) => m.active);
  const delivery = methods.filter((m) => m.code !== 'osobni' && (m.transitDays ?? 1) > 0);
  const transit = delivery.length ? Math.min(...delivery.map((m) => m.transitDays ?? 1)) : 1;
  const e = estimate({ transitDays: transit, now });
  return {
    ...e,
    ship: dayLabel(e.shipDay, e.today),
    delivery: dayLabel(e.deliveryDay, e.today),
  };
}

module.exports = { estimate, summary, dayLabel, isWorkday, holidays, easterSunday, pragueNow, nextWorkday, addWorkdays };
