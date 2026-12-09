// Košík (uložený v session).
const express = require('express');
const db = require('../db');
const pricing = require('../lib/pricing');
const orders = require('../services/orders');

const router = express.Router();

function safeBack(req, fallback = '/kosik') {
  const back = String(req.body.back || '');
  return back.startsWith('/') && !back.startsWith('//') ? back : fallback;
}

router.get('/kosik', (req, res) => {
  const lines = orders.cartLines(req.session.cart);
  const calc = pricing.calculate(lines, { user: req.user });
  const warnings = lines.filter((l) => l.product.stock < l.quantity).map((l) => l.product);
  res.render('shop/cart', { title: 'Košík', calc, warnings });
});

router.post('/kosik/pridat', (req, res) => {
  const product = db.get('SELECT id, name, stock FROM products WHERE id = ? AND active = 1', [Number(req.body.product_id)]);
  const quantity = Math.max(1, Math.min(99, Math.floor(Number(req.body.quantity) || 1)));
  if (!product) {
    req.flash('err', 'Víno už není v nabídce.');
    return res.redirect(safeBack(req, '/vina'));
  }
  const cart = req.session.cart || {};
  const inCart = cart[product.id] || 0;
  if (product.stock <= 0) {
    req.flash('err', `${product.name} je momentálně vyprodané.`);
  } else if (inCart + quantity > product.stock) {
    cart[product.id] = product.stock;
    req.flash('warn', `${product.name}: skladem je ${product.stock} ks, do košíku jsme dali maximum.`);
  } else {
    cart[product.id] = inCart + quantity;
    req.flash('ok', `${product.name} – přidáno do košíku (${quantity} ks).`);
  }
  req.session.cart = cart;
  res.redirect(safeBack(req, '/kosik'));
});

router.post('/kosik/upravit', (req, res) => {
  const cart = req.session.cart || {};
  for (const [key, value] of Object.entries(req.body)) {
    const m = key.match(/^qty_(\d+)$/);
    if (!m || !(m[1] in cart)) continue;
    const q = Math.floor(Number(value));
    if (!Number.isFinite(q)) continue;
    if (q <= 0) delete cart[m[1]];
    else cart[m[1]] = Math.min(99, q);
  }
  if (req.body.remove) delete cart[String(req.body.remove)];
  req.session.cart = cart;
  res.redirect('/kosik');
});

module.exports = router;
