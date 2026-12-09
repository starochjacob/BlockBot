// Platba kartou přes Comgate: založení platby, návrat zákazníka a notifikace z brány.
// Notifikace chodí od Comgate bez CSRF tokenu, proto se tento router připojuje před kontrolu CSRF
// a ostatní POST požadavky v něm CSRF ověřují samy.
const crypto = require('node:crypto');
const express = require('express');
const db = require('../db');
const comgate = require('../lib/comgate');
const session = require('../lib/session');
const orders = require('../services/orders');

const router = express.Router();

function tokenMatches(order, token) {
  if (!order || typeof token !== 'string' || token.length !== order.access_token.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(order.access_token));
}

// Zapíše výsledek platby k objednávce (volá se po ověření stavu dotazem na bránu).
function applyStatus(order, state) {
  db.run("UPDATE orders SET payment_state = ?, updated_at = datetime('now') WHERE id = ?", [state, order.id]);
  if (state === 'PAID' && !order.paid_at && order.status !== 'cancelled') {
    if (['new', 'accepted'].includes(order.status)) orders.changeStatus(order.id, 'paid', { by: 'Comgate' });
    else db.run("UPDATE orders SET paid_at = datetime('now') WHERE id = ?", [order.id]);
  }
}

// Založí platbu a vrátí adresu brány; při chybě null (objednávka zůstává, zaplatit jde znovu).
async function startPayment(order) {
  if (!comgate.configured()) return null;
  try {
    const { transId, redirect } = await comgate.create(order);
    db.run("UPDATE orders SET payment_trans_id = ?, payment_url = ?, payment_state = 'PENDING' WHERE id = ?", [transId, redirect, order.id]);
    return redirect;
  } catch (err) {
    console.error('[comgate]', err.message);
    return null;
  }
}

// Opakovaná platba z detailu objednávky (zrušená nebo nedokončená platba).
router.post('/objednavka/:number/:token/zaplatit', session.verifyCsrf, async (req, res, next) => {
  const order = orders.getByNumber(req.params.number);
  if (!tokenMatches(order, req.params.token)) return next();
  const back = `/objednavka/${order.number}/${order.access_token}`;
  if (order.paid_at || order.status === 'cancelled' || order.payment_method !== 'karta') return res.redirect(back);
  const url = await startPayment(order);
  if (!url) {
    req.flash('err', 'Platební bránu se teď nepodařilo otevřít. Zkuste to prosím za chvíli, nebo nám napište.');
    return res.redirect(back);
  }
  res.redirect(303, url);
});

// Notifikace z Comgate (server → server). Údajům z požadavku nevěříme, stav si ověříme dotazem.
router.post('/platba/comgate/notifikace', async (req, res) => {
  const transId = String(req.body.transId || '').slice(0, 64);
  const order = transId ? db.get('SELECT * FROM orders WHERE payment_trans_id = ?', [transId]) : null;
  if (!order) return res.status(404).type('text/plain').send('code=1&message=Unknown transaction');
  try {
    const st = await comgate.status(transId);
    applyStatus(order, String(st.status || ''));
    res.type('text/plain').send('code=0&message=OK');
  } catch (err) {
    console.error('[comgate] notifikace:', err.message);
    res.status(500).type('text/plain').send('code=1&message=Status check failed');
  }
});

// Návrat zákazníka z brány: ?id=<transId>&refId=<číslo objednávky>
router.get('/platba/navrat', async (req, res) => {
  const transId = String(req.query.id || '').slice(0, 64);
  const order = transId ? db.get('SELECT * FROM orders WHERE payment_trans_id = ? AND number = ?', [transId, String(req.query.refId || '')]) : null;
  if (!order) return res.redirect('/');
  try {
    const st = await comgate.status(transId);
    applyStatus(order, String(st.status || ''));
  } catch (err) {
    console.error('[comgate] návrat:', err.message);
  }
  const fresh = orders.get(order.id);
  if (fresh.paid_at) req.flash('ok', 'Platba proběhla, děkujeme. Objednávku připravujeme.');
  else if (fresh.payment_state === 'CANCELLED') req.flash('warn', 'Platba byla zrušená. Objednávka zůstává přijatá, zaplatit ji můžete znovu tlačítkem níže.');
  else req.flash('warn', 'Platbu zatím banka nepotvrdila. Jakmile ji potvrdí, pošleme e-mail.');
  res.redirect(`/objednavka/${fresh.number}/${fresh.access_token}`);
});

module.exports = { router, startPayment };
