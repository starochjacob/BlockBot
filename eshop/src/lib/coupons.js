// Slevové kódy: ověření platnosti a výpočet slevy. Sleva z kódu je v objednávce
// samostatný záporný řádek (stejně jako body), POHODA ho dostane jako položku.
const crypto = require('node:crypto');
const db = require('../db');
const settings = require('./settings');

const normalize = (code) =>
  String(code || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 40);

function find(code) {
  const c = normalize(code);
  return c ? db.get('SELECT * FROM coupons WHERE code = ?', [c]) : null;
}

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }); // YYYY-MM-DD

function uses(coupon) {
  return db.get("SELECT COUNT(*) AS n FROM orders WHERE coupon_code = ? AND status != 'cancelled'", [coupon.code]).n;
}

/**
 * Ověří kód pro danou hodnotu zboží (po věrnostní a množstevní slevě).
 * @returns {{ coupon: object|null, discount: number, error: string|null }}
 */
function evaluate(code, goods, { email = '' } = {}) {
  const norm = normalize(code);
  if (!norm) return { coupon: null, discount: 0, error: null };
  const coupon = find(norm);
  const fail = (error) => ({ coupon: null, code: norm, discount: 0, error });
  if (!coupon || !coupon.active) return fail('Tento slevový kód neznáme. Zkontrolujte, jestli je opsaný správně.');
  const d = today();
  if (coupon.valid_from && d < coupon.valid_from) return fail('Slevový kód zatím neplatí.');
  if (coupon.valid_to && d > coupon.valid_to) return fail('Platnost slevového kódu skončila.');
  if (coupon.max_uses != null && uses(coupon) >= coupon.max_uses) return fail('Slevový kód už byl vyčerpán.');
  if (email && coupon.once_per_email) {
    const used = db.get("SELECT 1 FROM orders WHERE coupon_code = ? AND email = ? COLLATE NOCASE AND status != 'cancelled'", [coupon.code, email]);
    if (used) return fail('Tento slevový kód jste už použili.');
  }
  if (goods < coupon.min_total) {
    const missing = coupon.min_total - goods;
    return { coupon, code: coupon.code, discount: 0, error: `Kód platí pro nákup od ${Math.round(coupon.min_total / 100)} Kč. Chybí vám ${Math.ceil(missing / 100)} Kč.` };
  }
  const discount = coupon.kind === 'amount' ? Math.min(coupon.value, goods) : Math.round((goods * coupon.value) / 100);
  return { coupon, code: coupon.code, discount, error: null };
}

function describe(coupon) {
  if (!coupon) return '';
  return coupon.kind === 'amount' ? `${Math.round(coupon.value / 100)} Kč` : `${coupon.value} %`;
}

// Jednorázový kód pro nového odběratele novinek.
function createWelcome(email) {
  const s = settings.get().sales;
  if (!s.newsletterCoupon) return null;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = 'VITEJTE-' + Array.from(crypto.randomBytes(6), (b) => alphabet[b % alphabet.length]).join('');
  } while (find(code));
  const validTo = new Date(Date.now() + (Number(s.newsletterValidDays) || 60) * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  const value = s.newsletterKind === 'amount' ? Math.round(Number(s.newsletterValue) * 100) : Math.round(Number(s.newsletterValue));
  db.run(
    `INSERT INTO coupons (code, kind, value, min_total, valid_to, max_uses, once_per_email, source, note)
     VALUES (?, ?, ?, ?, ?, 1, 1, 'newsletter', ?)`,
    [code, s.newsletterKind === 'amount' ? 'amount' : 'percent', value, Math.round(Number(s.newsletterMinTotal || 0) * 100), validTo, `Odběr novinek: ${email}`],
  );
  return find(code);
}

module.exports = { normalize, find, evaluate, describe, uses, createWelcome };
