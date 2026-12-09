// Administrace obchodu.
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const multer = require('multer');
const db = require('../db');
const config = require('../config');
const auth = require('../lib/auth');
const session = require('../lib/session');
const settings = require('../lib/settings');
const loyalty = require('../lib/loyalty');
const validate = require('../lib/validate');
const qr = require('../lib/qrplatba');
const images = require('../lib/images');
const { parseCzk } = require('../lib/money');
const { ORDER_STATUSES } = require('../lib/view-helpers');
const orders = require('../services/orders');
const sync = require('../pohoda/sync');
const client = require('../pohoda/client');
const alerts = require('../lib/stock-alerts');

const router = express.Router();
router.use(auth.requireAdmin);
router.use((req, res, next) => {
  res.locals.admin = true;
  res.locals.pohodaErrors = db.get("SELECT COUNT(*) AS n FROM pohoda_jobs WHERE status = 'error' AND type != 'stock'").n;
  res.locals.newOrders = db.get("SELECT COUNT(*) AS n FROM orders WHERE status = 'new'").n;
  res.locals.pendingReviews = db.get("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'").n;
  next();
});

router.use(require('./admin-marketing'));

const PAGE_SIZE = 50;
const num = (v, fallback = 0) => (Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : fallback);

// ----- Přehled -----
router.get('/', (req, res) => {
  const s = settings.get();
  const stats = {
    today: db.get("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS sum FROM orders WHERE status != 'cancelled' AND date(created_at) = date('now')"),
    month: db.get("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS sum FROM orders WHERE status != 'cancelled' AND created_at >= datetime('now', '-30 days')"),
    customers: db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'").n,
    pointsOutstanding: db.get("SELECT COALESCE(SUM(points), 0) AS n FROM users WHERE role = 'customer'").n,
  };
  const toHandle = db.all("SELECT * FROM orders WHERE status IN ('new', 'accepted', 'paid') ORDER BY id DESC LIMIT 10");
  const lowStock = db.all('SELECT * FROM products WHERE active = 1 AND stock <= 6 ORDER BY stock, name LIMIT 10');
  const checklist = [
    { done: Boolean(s.shop.ico), text: 'IČO a fakturační údaje obchodu', href: '/admin/nastaveni' },
    { done: qr.isValidIban(s.shop.iban), text: 'Bankovní účet (IBAN) pro QR platbu', href: '/admin/nastaveni' },
    { done: s.pohoda.mode !== 'off', text: 'Napojení na POHODU', href: '/admin/pohoda' },
    { done: Boolean(config.smtp.host), text: 'Odesílání e-mailů (SMTP v .env)', href: '/admin/nastaveni#email' },
  ];
  const tierCounts = loyalty.tiers().map((t) => ({ tier: t, n: 0 }));
  for (const u of db.all("SELECT total_spent, tier_override FROM users WHERE role = 'customer'")) {
    const t = loyalty.tierFor(u);
    const row = tierCounts.find((r) => r.tier.code === t?.code);
    if (row) row.n++;
  }
  res.render('admin/dashboard', { title: 'Přehled', stats, toHandle, lowStock, checklist, tierCounts });
});

// ----- Objednávky -----
router.get('/objednavky', (req, res) => {
  const where = [];
  const params = {};
  const status = ORDER_STATUSES[req.query.stav] ? req.query.stav : '';
  if (status) {
    where.push('status = :status');
    params.status = status;
  }
  const q = validate.str(req.query.q, 60);
  if (q) {
    where.push("(number LIKE :q OR email LIKE :q OR (first_name || ' ' || last_name) LIKE :q OR invoice_number LIKE :q)");
    params.q = `%${q}%`;
  }
  if (req.query.pohoda === 'chyba') where.push("(pohoda_order_state = 'error' OR pohoda_invoice_state = 'error')");
  const page = Math.max(1, Math.floor(num(req.query.strana, 1)));
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.get(`SELECT COUNT(*) AS n FROM orders ${clause}`, params).n;
  const list = db.all(`SELECT * FROM orders ${clause} ORDER BY id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params);
  res.render('admin/orders', { title: 'Objednávky', orders: list, status, q, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total });
});

function loadOrder(req, res, next) {
  const order = orders.get(Number(req.params.id));
  if (!order) return res.status(404).render('shop/error', { title: 'Objednávka nenalezena', message: 'Objednávka s tímto číslem neexistuje.' });
  req.order = order;
  next();
}

router.get('/objednavky/:id', loadOrder, (req, res) => {
  const order = req.order;
  const customer = order.user_id ? db.get('SELECT * FROM users WHERE id = ?', [order.user_id]) : null;
  res.render('admin/order', {
    title: `Objednávka ${order.number}`,
    order,
    items: orders.items(order.id),
    events: orders.events(order.id),
    jobs: db.all('SELECT * FROM pohoda_jobs WHERE order_id = ? ORDER BY id DESC', [order.id]),
    customer,
    pohodaMode: settings.get().pohoda.mode,
  });
});

function handle(fn) {
  return (req, res) => {
    try {
      fn(req, res);
    } catch (err) {
      if (!(err instanceof orders.OrderError)) throw err;
      req.flash('err', err.message);
    }
    res.redirect(`/admin/objednavky/${req.params.id}`);
  };
}

router.post(
  '/objednavky/:id/stav',
  loadOrder,
  handle((req) => {
    const order = orders.changeStatus(req.order.id, String(req.body.status), { by: req.user.email });
    req.flash('ok', `Stav objednávky: ${ORDER_STATUSES[order.status].label}.`);
  }),
);

router.post(
  '/objednavky/:id/faktura',
  loadOrder,
  handle((req) => {
    const order = orders.issueInvoice(req.order.id);
    req.flash('ok', `Faktura ${order.invoice_number} je vystavená.`);
  }),
);

router.post(
  '/objednavky/:id/pohoda',
  loadOrder,
  handle((req) => {
    const type = req.body.type === 'invoice' ? 'invoice' : 'order';
    if (settings.get().pohoda.mode === 'off') throw new orders.OrderError('Napojení na POHODU je vypnuté. Zapněte ho v sekci POHODA.');
    if (type === 'invoice' && !req.order.invoice_number) throw new orders.OrderError('Objednávka ještě nemá fakturu.');
    const id = sync.enqueue(type, req.order.id, { force: true });
    req.flash('ok', id ? `${sync.TYPE_LABEL[type]} je ve frontě pro POHODU.` : 'Doklad už v POHODĚ je.');
  }),
);

router.post(
  '/objednavky/:id/poznamka',
  loadOrder,
  handle((req) => {
    db.run("UPDATE orders SET internal_note = ?, updated_at = datetime('now') WHERE id = ?", [validate.str(req.body.internal_note, 2000), req.order.id]);
    req.flash('ok', 'Interní poznámka je uložená.');
  }),
);

// ----- Produkty -----
router.get('/produkty', (req, res) => {
  const q = validate.str(req.query.q, 60);
  const products = db.all(
    `SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id
     ${q ? 'WHERE p.name LIKE :q OR p.code LIKE :q OR p.producer LIKE :q' : ''} ORDER BY p.active DESC, c.sort, p.name`,
    q ? { q: `%${q}%` } : undefined,
  );
  res.render('admin/products', { title: 'Produkty', products, q });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadsDir,
    filename: (req, file, cb) => cb(null, `${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

function productFromForm(body) {
  const price = parseCzk(body.price);
  const oldPrice = parseCzk(body.old_price);
  const data = {
    name: validate.str(body.name, 120),
    code: validate.str(body.code, 40).toUpperCase(),
    ean: validate.str(body.ean, 20),
    slug: validate.slugify(body.slug || body.name),
    category_id: num(body.category_id, null),
    wine_type: ['white', 'red', 'rose', 'sparkling'].includes(body.wine_type) ? body.wine_type : 'white',
    producer: validate.str(body.producer, 80),
    country: validate.str(body.country, 40),
    region: validate.str(body.region, 60),
    variety: validate.str(body.variety, 60),
    vintage: num(body.vintage, null),
    quality: validate.str(body.quality, 60),
    sweetness: validate.str(body.sweetness, 30),
    volume_ml: num(body.volume_ml, 750),
    alcohol: num(String(body.alcohol || '').replace(',', '.'), null),
    residual_sugar: num(String(body.residual_sugar || '').replace(',', '.'), null),
    acidity: num(String(body.acidity || '').replace(',', '.'), null),
    serving_temp: validate.str(body.serving_temp, 30),
    food_pairing: validate.str(body.food_pairing, 200),
    short_description: validate.str(body.short_description, 300),
    description: validate.str(body.description, 4000),
    price,
    old_price: oldPrice && oldPrice > price ? oldPrice : null,
    vat_rate: [0, 12, 21].includes(num(body.vat_rate, 21)) ? num(body.vat_rate, 21) : 21,
    stock: Math.max(0, Math.floor(num(body.stock, 0))),
    featured: body.featured === '1' ? 1 : 0,
    label: validate.str(body.label, 30),
    active: body.active === '1' ? 1 : 0,
  };
  const errors = {};
  if (!data.name) errors.name = 'Vyplňte název.';
  if (!data.code) errors.code = 'Vyplňte kód – musí být stejný jako kód zásoby v POHODĚ.';
  if (!price || price <= 0) errors.price = 'Zadejte prodejní cenu vč. DPH, např. 289.';
  if (!data.slug) errors.slug = 'Vyplňte adresu stránky.';
  return { data, errors };
}

function renderProductForm(res, product, errors = {}, status = 200) {
  res.status(status).render('admin/product-form', {
    title: product.id ? product.name : 'Nový produkt',
    product,
    errors,
    allCategories: db.all('SELECT * FROM categories ORDER BY sort'),
    alertsPending: product.id ? alerts.pending(product.id) : 0,
  });
}

router.get('/produkty/novy', (req, res) => renderProductForm(res, { active: 1, vat_rate: 21, volume_ml: 750, wine_type: 'white', stock: 0 }));

async function saveProduct(req, res, existing) {
  const { data, errors } = productFromForm(req.body);
  const conflict = db.get('SELECT id, code, slug FROM products WHERE (code = ? OR slug = ?) AND id != ?', [data.code, data.slug, existing?.id || 0]);
  if (conflict?.code === data.code) errors.code = 'Tento kód už má jiný produkt.';
  else if (conflict) errors.slug = 'Tuto adresu už má jiný produkt.';
  if (req.file && Object.keys(errors).length) fs.rmSync(req.file.path, { force: true });
  if (Object.keys(errors).length) return renderProductForm(res, { ...existing, ...req.body, id: existing?.id }, errors, 422);

  if (req.file) {
    // originál zmenšíme na 4K JPEG a vytvoříme webové velikosti; nahraný soubor pak smažeme
    try {
      data.image = await images.storeProductImage(req.file.path, `${data.slug}-${crypto.randomBytes(3).toString('hex')}`);
    } catch (err) {
      fs.rmSync(req.file.path, { force: true });
      return renderProductForm(res, { ...existing, ...req.body, id: existing?.id }, { image: 'Soubor se nepodařilo načíst jako obrázek. Nahrajte JPG, PNG nebo WebP.' }, 422);
    }
    fs.rmSync(req.file.path, { force: true });
  } else if (req.body.remove_image === '1') data.image = null;
  else data.image = existing?.image || null;
  if (existing?.image && data.image !== existing.image) {
    images.removeProductImage(existing.image);
    images.forget(existing.image);
  }

  const cols = Object.keys(data);
  let id = existing?.id;
  if (existing) {
    db.run(`UPDATE products SET ${cols.map((c) => `${c} = :${c}`).join(', ')}, updated_at = datetime('now') WHERE id = :id`, { ...data, id });
  } else {
    id = Number(db.run(`INSERT INTO products (${cols.join(', ')}) VALUES (${cols.map((c) => `:${c}`).join(', ')})`, data).lastInsertRowid);
  }
  const notified = alerts.notify([id]);
  req.flash('ok', `Produkt ${data.name} je uložený.${notified ? ` Upozornění „znovu skladem“ odešlo ${notified} ${notified === 1 ? 'zákazníkovi' : 'zákazníkům'}.` : ''}`);
  res.redirect(`/admin/produkty/${id}`);
}

router.post('/produkty/novy', upload.single('image'), session.verifyCsrf, (req, res) => saveProduct(req, res, null));

router.get('/produkty/:id', (req, res, next) => {
  const product = db.get('SELECT * FROM products WHERE id = ?', [Number(req.params.id)]);
  if (!product) return next();
  renderProductForm(res, product);
});

router.post('/produkty/:id', upload.single('image'), session.verifyCsrf, (req, res, next) => {
  const product = db.get('SELECT * FROM products WHERE id = ?', [Number(req.params.id)]);
  if (!product) return next();
  saveProduct(req, res, product);
});

// ----- Zákazníci a věrnost -----
router.get('/zakaznici', (req, res) => {
  const q = validate.str(req.query.q, 60);
  const customers = db.all(
    `SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count FROM users u
     WHERE u.role = 'customer' ${q ? "AND (u.email LIKE :q OR (u.first_name || ' ' || u.last_name) LIKE :q OR u.company LIKE :q)" : ''}
     ORDER BY u.total_spent DESC, u.id DESC LIMIT 500`,
    q ? { q: `%${q}%` } : undefined,
  ).map((u) => ({ ...u, tier: loyalty.tierFor(u) }));
  res.render('admin/customers', { title: 'Zákazníci', customers, q });
});

router.get('/zakaznici/:id', (req, res, next) => {
  const customer = db.get('SELECT * FROM users WHERE id = ?', [Number(req.params.id)]);
  if (!customer) return next();
  res.render('admin/customer', {
    title: `${customer.first_name} ${customer.last_name}`.trim() || customer.email,
    customer,
    overview: loyalty.overview(customer),
    history: loyalty.history(customer.id, 200),
    orders: db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC', [customer.id]),
    tiers: loyalty.tiers(),
  });
});

router.post('/zakaznici/:id/body', (req, res) => {
  const id = Number(req.params.id);
  const points = Math.trunc(num(req.body.points, 0));
  if (points) {
    loyalty.addTransaction(id, points, 'adjust', validate.str(req.body.note, 200) || `Ruční úprava (${req.user.email})`);
    req.flash('ok', `Body upraveny o ${points > 0 ? '+' : ''}${points}.`);
  }
  res.redirect(`/admin/zakaznici/${id}`);
});

router.post('/zakaznici/:id/uroven', (req, res) => {
  const id = Number(req.params.id);
  const code = loyalty.tiers().some((t) => t.code === req.body.tier) ? req.body.tier : null;
  db.run('UPDATE users SET tier_override = ? WHERE id = ?', [code, id]);
  req.flash('ok', code ? 'Úroveň je nastavená ručně.' : 'Úroveň se znovu počítá podle útraty.');
  res.redirect(`/admin/zakaznici/${id}`);
});

router.get('/vernost', (req, res) => res.render('admin/loyalty', { title: 'Věrnostní program', cfg: loyalty.cfg(), errors: {} }));

router.post('/vernost', (req, res) => {
  const b = req.body;
  const tiers = [];
  for (let i = 0; i < 8; i++) {
    const name = validate.str(b[`tier_name_${i}`], 40);
    if (!name) continue;
    tiers.push({
      code: validate.slugify(b[`tier_code_${i}`] || name) || `uroven-${i}`,
      name,
      minSpent: Math.max(0, parseCzk(b[`tier_min_${i}`]) || 0),
      discountPct: Math.max(0, Math.min(50, num(String(b[`tier_pct_${i}`]).replace(',', '.'), 0))),
      pointsMultiplier: Math.max(0, Math.min(10, num(String(b[`tier_mult_${i}`]).replace(',', '.'), 1))),
    });
  }
  tiers.sort((a, b2) => a.minSpent - b2.minSpent);
  if (tiers.length) tiers[0].minSpent = 0;
  settings.save('loyalty', {
    enabled: b.enabled === '1',
    czkPerPoint: Math.max(1, num(b.czkPerPoint, 10)),
    pointValue: Math.max(1, parseCzk(b.pointValue) || 100),
    signupBonus: Math.max(0, Math.floor(num(b.signupBonus, 0))),
    minRedeem: Math.max(1, Math.floor(num(b.minRedeem, 100))),
    maxRedeemPct: Math.max(0, Math.min(100, num(b.maxRedeemPct, 30))),
    creditOn: b.creditOn === 'shipped' ? 'shipped' : 'completed',
    tiers: tiers.length ? tiers : settings.DEFAULTS.loyalty.tiers,
  });
  req.flash('ok', 'Pravidla věrnostního programu jsou uložená.');
  res.redirect('/admin/vernost');
});

// ----- Nastavení obchodu, dopravy a plateb -----
router.get('/nastaveni', (req, res) => {
  const s = settings.get();
  res.render('admin/settings', {
    title: 'Nastavení obchodu',
    s,
    smtpConfigured: Boolean(config.smtp.host),
    ibanValid: qr.isValidIban(s.shop.iban),
    comgateSecret: Boolean(config.comgate.secret),
    baseUrl: config.baseUrl,
  });
});

router.post('/nastaveni', (req, res) => {
  const b = req.body;
  const s = settings.get();
  const text = (k, max = 200) => validate.str(b[k], max);
  settings.save('shop', {
    name: text('name', 80) || s.shop.name,
    tagline: text('tagline', 120),
    email: text('email', 120),
    phone: text('phone', 40),
    companyName: text('companyName', 120),
    street: text('street', 80),
    city: text('city', 60),
    zip: text('zip', 10),
    country: text('country', 40),
    ico: text('ico', 12).replace(/\s/g, ''),
    dic: text('dic', 14).replace(/\s/g, '').toUpperCase(),
    registry: text('registry', 200),
    bankAccount: text('bankAccount', 40),
    iban: text('iban', 42).replace(/\s/g, '').toUpperCase(),
    vatPayer: b.vatPayer === '1',
    invoiceDueDays: Math.max(0, Math.floor(num(b.invoiceDueDays, 14))),
    orderSeries: text('orderSeries', 4).replace(/\D/g, ''),
    invoiceSeries: text('invoiceSeries', 4).replace(/\D/g, ''),
    autoInvoice: b.autoInvoice === '1',
    pickupAddress: text('pickupAddress', 200),
    hours: text('hours', 60),
  });
  const pct = (k, fallback) => Math.max(0, Math.min(50, num(String(b[k] ?? '').replace(',', '.'), fallback)));
  settings.save('sales', {
    cartonQty: Math.max(0, Math.floor(num(b.cartonQty, s.sales.cartonQty))),
    cartonDiscountPct: pct('cartonDiscountPct', s.sales.cartonDiscountPct),
    cutoffHour: Math.max(0, Math.min(23, Math.floor(num(b.cutoffHour, s.sales.cutoffHour)))),
    newsletterCoupon: b.newsletterCoupon === '1',
    newsletterKind: b.newsletterKind === 'amount' ? 'amount' : 'percent',
    newsletterValue: Math.max(0, num(String(b.newsletterValue ?? '').replace(',', '.'), s.sales.newsletterValue)),
    newsletterMinTotal: Math.max(0, num(b.newsletterMinTotal, s.sales.newsletterMinTotal)),
    newsletterValidDays: Math.max(1, Math.floor(num(b.newsletterValidDays, s.sales.newsletterValidDays))),
    reviewsAutoPublishVerified: b.reviewsAutoPublishVerified === '1',
  });
  settings.save('integrations', {
    packetaApiKey: text('packetaApiKey', 40).replace(/[^a-z0-9]/gi, ''),
    comgateMerchant: text('comgateMerchant', 20).replace(/\D/g, ''),
    comgateTest: b.comgateTest === '1',
    heurekaCategory: text('heurekaCategory', 200) || s.integrations.heurekaCategory,
  });
  settings.save('shipping', {
    freeFrom: parseCzk(b.freeFrom) ?? s.shipping.freeFrom,
    methods: s.shipping.methods.map((m) => ({
      ...m,
      label: text(`ship_label_${m.code}`, 80) || m.label,
      description: text(`ship_desc_${m.code}`, 200),
      price: parseCzk(b[`ship_price_${m.code}`]) ?? m.price,
      active: b[`ship_active_${m.code}`] === '1',
      pohodaCarrier: text(`ship_pohoda_${m.code}`, 40),
    })),
  });
  settings.save('payment', {
    methods: s.payment.methods.map((m) => ({
      ...m,
      label: text(`pay_label_${m.code}`, 80) || m.label,
      description: text(`pay_desc_${m.code}`, 200),
      price: parseCzk(b[`pay_price_${m.code}`]) ?? m.price,
      active: b[`pay_active_${m.code}`] === '1',
      pohodaIds: text(`pay_pohoda_${m.code}`, 40),
    })),
  });
  req.flash('ok', 'Nastavení je uložené.');
  res.redirect('/admin/nastaveni');
});

// ----- POHODA -----
router.get('/pohoda', (req, res) => {
  const filter = ['pending', 'error', 'done', 'waiting_export', 'exported'].includes(req.query.stav) ? req.query.stav : '';
  const jobs = db.all(
    `SELECT j.*, o.number AS order_number, o.invoice_number FROM pohoda_jobs j LEFT JOIN orders o ON o.id = j.order_id
     ${filter ? 'WHERE j.status = :status' : ''} ORDER BY j.id DESC LIMIT 200`,
    filter ? { status: filter } : undefined,
  );
  const counts = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM pohoda_jobs GROUP BY status').map((r) => [r.status, r.n]));
  const exportsList = fs
    .readdirSync(config.pohodaExportDir)
    .filter((f) => f.endsWith('.xml'))
    .sort()
    .reverse()
    .slice(0, 10);
  res.render('admin/pohoda', {
    title: 'POHODA',
    cfg: settings.get().pohoda,
    env: { url: config.pohoda.url, user: config.pohoda.user, ico: config.pohoda.ico, hasPassword: Boolean(config.pohoda.password) },
    configured: client.isConfigured(),
    jobs,
    counts,
    filter,
    exportsList,
    testResult: req.session.pohodaTest || null,
  });
  delete req.session.pohodaTest;
});

router.post('/pohoda', (req, res) => {
  const b = req.body;
  const mode = ['off', 'mserver', 'file'].includes(b.mode) ? b.mode : 'off';
  if (mode === 'mserver' && !client.isConfigured()) {
    req.flash('warn', 'Režim mServer je uložený, ale v .env chybí POHODA_URL, POHODA_USER nebo POHODA_ICO. Do jejich doplnění se nic neodešle.');
  }
  settings.save('pohoda', {
    mode,
    autoSendOrders: b.autoSendOrders === '1',
    autoSendInvoices: b.autoSendInvoices === '1',
    useEshopOrderNumber: b.useEshopOrderNumber === '1',
    reserveStock: b.reserveStock === '1',
    linkStock: b.linkStock === '1',
    store: validate.str(b.store, 20),
    stockSync: b.stockSync === '1',
    stockSyncMinutes: Math.max(5, Math.floor(num(b.stockSyncMinutes, 30))),
    syncPrices: b.syncPrices === '1',
    encoding: b.encoding === 'utf-8' ? 'utf-8' : 'windows-1250',
    classificationVAT: validate.str(b.classificationVAT, 10),
    accounting: validate.str(b.accounting, 20),
    bankAccountIds: validate.str(b.bankAccountIds, 20),
    centre: validate.str(b.centre, 20),
    application: validate.str(b.application, 30) || 'E-shop',
  });
  req.flash('ok', 'Nastavení napojení na POHODU je uložené.');
  res.redirect('/admin/pohoda');
});

router.post('/pohoda/test', async (req, res) => {
  req.session.pohodaTest = await client.status();
  res.redirect('/admin/pohoda');
});

router.post('/pohoda/sklad', async (req, res) => {
  try {
    const r = await sync.syncStock();
    req.flash(
      'ok',
      `Sklad načten z POHODY: aktualizováno ${r.updated} produktů.${r.missing.length ? ` V POHODĚ chybí kódy: ${r.missing.slice(0, 10).join(', ')}${r.missing.length > 10 ? '…' : ''}` : ''}`,
    );
  } catch (err) {
    req.flash('err', `Načtení skladu se nepovedlo: ${err.message}`);
  }
  res.redirect('/admin/pohoda');
});

router.post('/pohoda/export', (req, res) => {
  const result = sync.exportPending();
  if (!result) {
    req.flash('warn', 'Žádné doklady nečekají na export.');
    return res.redirect('/admin/pohoda');
  }
  res.set('Content-Type', 'text/xml').attachment(result.filename).send(result.buffer);
});

router.get('/pohoda/export/:file', (req, res, next) => {
  const file = path.basename(String(req.params.file));
  const full = path.join(config.pohodaExportDir, file);
  if (!file.endsWith('.xml') || !fs.existsSync(full)) return next();
  res.download(full, file);
});

router.post('/pohoda/uloha/:id/znovu', (req, res) => {
  sync.retry(Number(req.params.id));
  req.flash('ok', 'Úloha je znovu ve frontě.');
  res.redirect(req.body.back === 'order' && req.body.order_id ? `/admin/objednavky/${Number(req.body.order_id)}` : '/admin/pohoda');
});

router.get('/pohoda/uloha/:id', (req, res, next) => {
  const job = db.get('SELECT j.*, o.number AS order_number FROM pohoda_jobs j LEFT JOIN orders o ON o.id = j.order_id WHERE j.id = ?', [Number(req.params.id)]);
  if (!job) return next();
  // Náhled XML: pokud úloha ještě nemá uložený požadavek, sestaví se z aktuálních dat.
  let requestXml = job.request_xml;
  if (!requestXml && job.order_id) {
    try {
      requestXml = sync.buildRequest(job).xmlText;
    } catch (err) {
      requestXml = `<!-- ${err.message} -->`;
    }
  }
  res.render('admin/job', { title: `Úloha #${job.id}`, job, requestXml });
});

router.get('/pohoda/uloha/:id/xml', (req, res, next) => {
  const job = db.get('SELECT * FROM pohoda_jobs WHERE id = ?', [Number(req.params.id)]);
  if (!job?.request_xml) return next();
  const xml = require('../pohoda/xml');
  res
    .set('Content-Type', 'text/xml')
    .attachment(`pohoda-${job.type}-${job.id}.xml`)
    .send(xml.encode(job.request_xml, /encoding="UTF-8"/i.test(job.request_xml.slice(0, 100)) ? 'utf-8' : 'windows-1250'));
});

module.exports = router;
