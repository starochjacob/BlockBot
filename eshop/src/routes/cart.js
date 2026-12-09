// Košík (uložený v session): přidání (i bez přenačtení stránky), úpravy, slevový kód.
const express = require('express');
const db = require('../db');
const pricing = require('../lib/pricing');
const coupons = require('../lib/coupons');
const catalogLib = require('../lib/catalog');
const helpers = require('../lib/view-helpers');
const orders = require('../services/orders');

const router = express.Router();

function safeBack(req, fallback = '/kosik') {
  const back = String(req.body.back || '');
  return back.startsWith('/') && !back.startsWith('//') ? back : fallback;
}

const wantsJson = (req) => String(req.headers.accept || '').includes('application/json');

function cartCalc(req) {
  const lines = orders.cartLines(req.session.cart);
  return pricing.calculate(lines, { user: req.user, couponCode: req.session.coupon || '', email: req.user?.email || '' });
}

router.get('/kosik', (req, res) => {
  const calc = cartCalc(req);
  const inCart = new Set(calc.items.map((i) => i.productId));
  // Tipy pod košíkem: co se kupuje spolu s prvním vínem, doplněné nejprodávanějšími.
  const tips = [];
  const pool = calc.items.length ? [...catalogLib.alsoBought(calc.items[0].product, 8), ...catalogLib.bestsellers(12)] : catalogLib.bestsellers(10);
  for (const p of pool) if (!inCart.has(p.id) && !tips.some((t) => t.id === p.id) && tips.length < 5) tips.push(p);
  res.render('shop/cart', { title: 'Košík', calc, tips, noindex: true, hideNewsletter: true });
});

router.post('/kosik/pridat', (req, res) => {
  const product = db.get('SELECT * FROM products WHERE id = ? AND active = 1', [Number(req.body.product_id)]);
  const quantity = Math.max(1, Math.min(99, Math.floor(Number(req.body.quantity) || 1)));
  let type = 'ok';
  let message;
  let added = 0;
  const cart = req.session.cart || {};
  if (!product) {
    type = 'err';
    message = 'Víno už není v nabídce.';
  } else {
    const inCart = cart[product.id] || 0;
    if (product.stock <= 0) {
      type = 'err';
      message = `${product.name} je momentálně vyprodané.`;
    } else if (inCart + quantity > product.stock) {
      added = Math.max(0, product.stock - inCart);
      cart[product.id] = product.stock;
      type = 'warn';
      message = `Skladem je ${product.stock} ks, do košíku jsme dali maximum.`;
    } else {
      added = quantity;
      cart[product.id] = inCart + quantity;
      message = `Přidáno do košíku: ${quantity} ks.`;
    }
  }
  req.session.cart = cart;

  if (wantsJson(req)) {
    const calc = cartCalc(req);
    return res.json({
      ok: type !== 'err',
      type,
      message,
      added,
      cartCount: calc.quantity,
      cartTotal: helpers.czk(calc.goodsAfterCoupon),
      product: product && {
        name: product.name,
        producer: product.producer,
        image: helpers.productImage(product, 360),
        price: helpers.czk(product.price),
      },
      cartonMissing: calc.cartonMissing,
      cartonPct: calc.cartonOfferPct,
      cartonQty: calc.cartonQty,
      freeShippingMissing: calc.remainingForFreeShipping ? helpers.czk(Math.ceil(calc.remainingForFreeShipping / 100) * 100) : '',
    });
  }
  req.flash(type, product ? `${product.name}: ${message}` : message);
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

// Slevový kód: uloží se do session a uplatní v košíku i v pokladně.
router.post('/kosik/kupon', (req, res) => {
  if (req.body.remove) {
    delete req.session.coupon;
    req.flash('ok', 'Slevový kód jsme odebrali.');
    return res.redirect('/kosik');
  }
  const code = coupons.normalize(req.body.code);
  if (!code) return res.redirect('/kosik');
  req.session.coupon = code;
  const calc = cartCalc(req);
  if (calc.couponError && !calc.coupon && !coupons.find(code)) {
    delete req.session.coupon;
    req.flash('err', calc.couponError);
  } else if (calc.couponError) {
    // Kód existuje, ale teď nejde použít (min. hodnota, vypršel…): ukážeme důvod u pole.
    if (!/Chybí vám/.test(calc.couponError)) delete req.session.coupon;
    req.flash('warn', calc.couponError);
  } else {
    req.flash('ok', `Slevový kód ${calc.couponCode} je uplatněný.`);
  }
  res.redirect('/kosik');
});

module.exports = router;
