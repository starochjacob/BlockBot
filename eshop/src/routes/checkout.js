// Pokladna, potvrzení objednávky a faktura.
const crypto = require('node:crypto');
const express = require('express');
const db = require('../db');
const pricing = require('../lib/pricing');
const loyalty = require('../lib/loyalty');
const settings = require('../lib/settings');
const validate = require('../lib/validate');
const auth = require('../lib/auth');
const qr = require('../lib/qrplatba');
const mail = require('../lib/mail');
const { vatFromGross } = require('../lib/money');
const orders = require('../services/orders');
const { startPayment } = require('./payment');

const router = express.Router();

function formDefaults(req) {
  const u = req.user || {};
  return {
    email: u.email || '',
    first_name: u.first_name || '',
    last_name: u.last_name || '',
    phone: u.phone || '',
    company: u.company || '',
    ico: u.ico || '',
    dic: u.dic || '',
    street: u.street || '',
    city: u.city || '',
    zip: u.zip || '',
    country: u.country || 'CZ',
    shipping: pricing.shippingMethods()[0]?.code || '',
    payment: '',
    points: '',
  };
}

function renderCheckout(req, res, values, errors = {}) {
  const lines = orders.cartLines(req.session.cart);
  const shippingCode = pricing.findShipping(values.shipping) ? values.shipping : pricing.shippingMethods()[0]?.code;
  const payments = pricing.paymentMethods(shippingCode);
  const paymentCode = payments.find((p) => p.code === values.payment) ? values.payment : payments[0]?.code;
  const calc = pricing.calculate(lines, {
    user: req.user,
    shippingCode,
    paymentCode,
    pointsRequested: values.points,
    couponCode: req.session.coupon || '',
    email: values.email || '',
  });
  res.status(Object.keys(errors).length ? 422 : 200).render('shop/checkout', {
    title: 'Pokladna',
    noindex: true,
    hideNewsletter: true,
    values: { ...values, shipping: shippingCode, payment: paymentCode },
    errors,
    calc,
    shippingMethods: pricing.shippingMethods(),
    paymentMethods: pricing.paymentMethods(),
    packetaKey: settings.get().integrations.packetaApiKey || '',
  });
}

router.get('/pokladna', (req, res) => {
  if (!orders.cartLines(req.session.cart).length) return res.redirect('/kosik');
  renderCheckout(req, res, { ...formDefaults(req), ...(req.session.checkoutDraft || {}) });
});

// Souhrn objednávky pro průběžný přepočet (fetch z pokladny).
router.get('/pokladna/souhrn', (req, res) => {
  const lines = orders.cartLines(req.session.cart);
  const shippingCode = String(req.query.doprava || '');
  const payments = pricing.paymentMethods(shippingCode);
  const paymentCode = payments.find((p) => p.code === req.query.platba) ? String(req.query.platba) : payments[0]?.code;
  const calc = pricing.calculate(lines, {
    user: req.user,
    shippingCode,
    paymentCode,
    pointsRequested: req.query.body,
    couponCode: req.session.coupon || '',
    email: req.user?.email || '',
  });
  res.render('partials/summary', { calc, compact: false, allowedPayments: payments.map((p) => p.code), selectedPayment: paymentCode }, (err, html) => {
    if (err) throw err;
    res.json({ html, allowedPayments: payments.map((p) => p.code), selectedPayment: paymentCode, total: calc.total });
  });
});

router.post('/pokladna', async (req, res) => {
  const lines = orders.cartLines(req.session.cart);
  if (!lines.length) return res.redirect('/kosik');

  const b = req.body;
  const shipping = pricing.findShipping(b.shipping);
  const { data: contact, errors } = validate.contact(b, { requireAddress: true });
  const values = { ...b, ...contact, shipping: b.shipping, payment: b.payment, points: b.points };

  if (!shipping) errors.shipping = 'Vyberte způsob dopravy.';
  if (shipping && !pricing.findPayment(b.payment, shipping.code)) errors.payment = 'Tuto platbu u zvolené dopravy nenabízíme. Vyberte jinou.';
  // Výdejní místo: s klíčem Zásilkovny z widgetu (ID + název), jinak ručně napsaná adresa.
  const pickupPoint = validate.str(b.pickup_point, 160);
  const pickupPointId = /^\d{1,12}$/.test(String(b.pickup_point_id || '')) ? String(b.pickup_point_id) : '';
  const packeta = Boolean(settings.get().integrations.packetaApiKey);
  if (shipping?.needsPickupPoint && (!pickupPoint || (packeta && !pickupPointId))) {
    errors.pickup_point = packeta ? 'Vyberte výdejní místo na mapě.' : 'Napište adresu nebo název výdejního místa.';
  }

  const shipTo = {
    differs: b.ship_differs === '1',
    name: validate.str(b.ship_name, 64),
    company: validate.str(b.ship_company, 120),
    street: validate.str(b.ship_street, 64),
    city: validate.str(b.ship_city, 45),
    zip: validate.normalizeZip(b.ship_zip),
    country: ['CZ', 'SK'].includes(String(b.ship_country)) ? String(b.ship_country) : 'CZ',
  };
  if (shipping?.needsAddress && shipTo.differs) {
    if (!shipTo.name) errors.ship_name = 'Vyplňte jméno příjemce.';
    if (!shipTo.street) errors.ship_street = 'Vyplňte ulici.';
    if (!shipTo.city) errors.ship_city = 'Vyplňte město.';
    if (!/^\d{3} \d{2}$/.test(shipTo.zip)) errors.ship_zip = 'PSČ má 5 číslic.';
  }
  if (b.terms !== '1') errors.terms = 'Pro odeslání objednávky je potřeba souhlas s obchodními podmínkami.';
  if (b.adult !== '1') errors.adult = 'Alkohol prodáváme jen osobám starším 18 let.';

  const wantsAccount = !req.user && b.create_account === '1';
  if (wantsAccount) {
    const pwError = auth.validatePassword(b.password);
    if (pwError) errors.password = pwError;
    else if (db.get('SELECT 1 FROM users WHERE email = ?', [contact.email])) errors.password = 'Účet s tímto e-mailem už existuje. Přihlaste se a objednávku dokončete.';
  }

  if (Object.keys(errors).length) {
    req.session.checkoutDraft = { ...values, password: '' };
    return renderCheckout(req, res, { ...values, password: '' }, errors);
  }

  if (wantsAccount) {
    const { lastInsertRowid } = db.run(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone, company, ico, dic, street, city, zip, country, newsletter)
       VALUES (:email, :hash, :first_name, :last_name, :phone, :company, :ico, :dic, :street, :city, :zip, :country, :newsletter)`,
      { ...contact, hash: auth.hashPassword(b.password), newsletter: b.newsletter === '1' ? 1 : 0 },
    );
    loyalty.signupBonus(Number(lastInsertRowid));
    req.login(db.get('SELECT * FROM users WHERE id = ?', [Number(lastInsertRowid)]));
    mail.send({ to: contact.email, subject: 'Vítejte ve věrnostním programu', template: 'welcome', data: { user: req.user } }).catch(() => {});
  }

  try {
    const order = orders.create({
      cart: req.session.cart,
      user: req.user,
      contact,
      shippingCode: shipping.code,
      paymentCode: b.payment,
      pointsRequested: req.user ? b.points : 0,
      pickupPoint,
      pickupPointId,
      couponCode: req.session.coupon || '',
      shipTo,
      note: validate.str(b.note, 500),
    });
    req.session.cart = {};
    delete req.session.checkoutDraft;
    delete req.session.coupon;
    req.session.lastOrder = order.number;
    const orderPage = `/objednavka/${order.number}/${order.access_token}`;
    // Platba kartou: rovnou na platební bránu. Když se nepovede, zaplatí se z detailu objednávky.
    const payment = pricing.findPayment(order.payment_method, order.shipping_method);
    if (payment?.gateway) {
      const url = await startPayment(order);
      if (url) return res.redirect(303, url);
      req.flash('warn', 'Objednávka je přijatá, ale platební bránu se nepodařilo otevřít. Zaplatit můžete tlačítkem níže.');
    }
    res.redirect(orderPage);
  } catch (err) {
    if (!(err instanceof orders.OrderError)) throw err;
    req.flash('err', err.message);
    req.session.checkoutDraft = { ...values, password: '' };
    res.redirect(err.field === 'coupon' || err.message.includes('košík') || err.message.includes('vyprodané') || err.message.includes('skladem') ? '/kosik' : '/pokladna');
  }
});

function tokenMatches(order, token) {
  if (!order || typeof token !== 'string' || token.length !== order.access_token.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(order.access_token));
}

function canSee(req, order, token) {
  return tokenMatches(order, token) || (req.user && (req.user.role === 'admin' || req.user.id === order.user_id));
}

router.get('/objednavka/:number/:token', async (req, res, next) => {
  const order = orders.getByNumber(req.params.number);
  if (!order || !canSee(req, order, req.params.token)) return next();
  const shop = settings.get().shop;
  const qrSvg =
    order.payment_method === 'prevod' && !order.paid_at && order.status !== 'cancelled'
      ? await qr.svg({ iban: shop.iban, amount: order.total, vs: order.variable_symbol, message: `Objednavka ${order.number}` })
      : null;
  res.render('shop/order', {
    title: `Objednávka ${order.number}`,
    order,
    items: orders.items(order.id),
    qrSvg,
    justPlaced: req.session.lastOrder === order.number,
  });
});

router.get('/faktura/:number/:token', (req, res, next) => {
  const order = orders.getByNumber(req.params.number);
  if (!order || !order.invoice_number || !canSee(req, order, req.params.token)) return next();
  const items = orders.items(order.id);
  // Rekapitulace DPH po sazbách (doprava, platba a body spadají do základní sazby).
  let vat = null;
  if (order.vat_payer) {
    const groups = new Map();
    const add = (rate, amount) => groups.set(rate, (groups.get(rate) || 0) + amount);
    for (const i of items) add(i.vat_rate, i.line_total);
    add(21, order.shipping_price + order.payment_price - order.points_discount - order.coupon_discount);
    vat = [...groups.entries()]
      .filter(([, gross]) => gross !== 0)
      .sort((a, b) => b[0] - a[0])
      .map(([rate, gross]) => ({ rate, gross, ...vatFromGross(gross, rate) }));
  }
  res.render('shop/invoice', { title: `Faktura ${order.invoice_number}`, order, items, vat });
});

module.exports = router;
