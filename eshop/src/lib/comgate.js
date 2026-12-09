// Platební brána Comgate (protokol HTTP POST v1.0).
// Postup: e-shop založí platbu na pozadí (create, prepareOnly) a pošle zákazníka na vrácenou adresu.
// Výsledek přijde notifikací na /platba/comgate/notifikace; stav vždy ověříme dotazem na bránu (status).
// V klientském portálu Comgate nastavte:
//   URL pro předání výsledku platby:  https://váš-web/platba/comgate/notifikace
//   URL pro návrat (zaplaceno, zrušeno, čeká):  https://váš-web/platba/navrat?id=${id}&refId=${refId}
const config = require('../config');
const settings = require('./settings');

function cfg() {
  const i = settings.get().integrations;
  return { merchant: String(i.comgateMerchant || '').trim(), test: Boolean(i.comgateTest), secret: config.comgate.secret, url: config.comgate.url };
}

function configured() {
  const c = cfg();
  return Boolean(c.merchant && c.secret);
}

function origin() {
  try {
    return new URL(cfg().url).origin;
  } catch {
    return '';
  }
}

async function call(endpoint, params) {
  const c = cfg();
  const body = new URLSearchParams({ merchant: c.merchant, secret: c.secret, ...params });
  const res = await fetch(`${c.url}/v1.0/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  const data = Object.fromEntries(new URLSearchParams(text));
  if (!res.ok || data.code !== '0') {
    const err = new Error(`Comgate ${endpoint}: ${data.message || `HTTP ${res.status}`}`);
    err.code = data.code;
    throw err;
  }
  return data;
}

// Založí platbu k objednávce. Vrací { transId, redirect }.
async function create(order) {
  const c = cfg();
  const data = await call('create', {
    test: c.test ? 'true' : 'false',
    price: String(order.total), // v haléřích
    curr: 'CZK',
    label: `Obj. ${order.number}`.slice(0, 16),
    refId: order.number,
    method: 'ALL',
    email: order.email,
    phone: order.phone || '',
    country: order.country === 'SK' ? 'SK' : 'CZ',
    lang: 'cs',
    prepareOnly: 'true',
  });
  if (!data.transId || !data.redirect) throw new Error('Comgate create: chybí transId nebo redirect.');
  return { transId: data.transId, redirect: data.redirect };
}

// Aktuální stav platby: PAID | CANCELLED | PENDING | AUTHORIZED
async function status(transId) {
  return call('status', { transId });
}

module.exports = { configured, cfg, create, status, origin };
