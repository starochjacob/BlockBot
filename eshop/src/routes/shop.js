// Veřejná část: úvod, katalog s filtry, akce a novinky, detail vína s hodnocením,
// hlídání dostupnosti, odběr novinek, věrnostní program, informační stránky.
const crypto = require('node:crypto');
const express = require('express');
const db = require('../db');
const config = require('../config');
const bottle = require('../lib/bottle');
const loyalty = require('../lib/loyalty');
const settings = require('../lib/settings');
const session = require('../lib/session');
const catalogLib = require('../lib/catalog');
const coupons = require('../lib/coupons');
const alerts = require('../lib/stock-alerts');
const mail = require('../lib/mail');
const helpers = require('../lib/view-helpers');
const { str, isEmail } = require('../lib/validate');

const router = express.Router();

router.get('/', (req, res) => {
  const sale = catalogLib.onSale(10);
  const newest = catalogLib.newest(10);
  const saleRows = db.all('SELECT price, old_price FROM products WHERE active = 1 AND old_price > price');
  res.render('shop/home', {
    title: null,
    canonical: `${config.baseUrl}/`,
    promo: catalogLib.banners(),
    tiles: catalogLib.categoryTiles(res.locals.categories),
    bestsellers: catalogLib.bestsellers(10),
    sale,
    newest,
    newestVintage: db.get('SELECT MAX(vintage) AS v FROM products WHERE active = 1').v,
    saleCount: saleRows.length,
    maxSale: Math.max(0, ...saleRows.map((p) => helpers.salePct(p))),
    producerList: catalogLib.producers(),
  });
});

// ---------- Katalog ----------

const PAGE_SIZE = 24;
const SORTS = {
  doporucene: { label: 'Doporučujeme', sql: 'p.stock = 0, p.featured DESC, c.sort, p.price' },
  nejprodavanejsi: { label: 'Nejprodávanější', sql: 'p.stock = 0, p.featured DESC, p.price' },
  'cena-vzestupne': { label: 'Nejlevnější', sql: 'p.stock = 0, p.price ASC' },
  'cena-sestupne': { label: 'Nejdražší', sql: 'p.stock = 0, p.price DESC' },
  rocnik: { label: 'Nejmladší ročník', sql: 'p.stock = 0, p.vintage IS NULL, p.vintage DESC, p.price' },
  hodnoceni: { label: 'Nejlépe hodnocené', sql: 'p.stock = 0, p.featured DESC, p.price' },
};

// Filtry s více hodnotami: parametr v adrese → sloupec a nadpis.
const FACETS = [
  { key: 'sladkost', column: 'sweetness', label: 'Sladkost' },
  { key: 'odruda', column: 'variety', label: 'Odrůda' },
  { key: 'vinarstvi', column: 'producer', label: 'Vinařství' },
  { key: 'zeme', column: 'country', label: 'Země' },
  { key: 'rocnik', column: 'vintage', label: 'Ročník', desc: true },
  { key: 'privlastek', column: 'quality', label: 'Přívlastek a označení' },
];

const SCOPES = {
  akce: { title: 'Akce', lead: 'Zlevněná vína a doprodeje ročníků. Sleva platí, dokud je víno skladem.', where: 'p.old_price > p.price' },
  novinky: {
    title: 'Novinky',
    lead: 'Nové ročníky a vína, která jsme do nabídky přidali naposledy.',
    where: "(p.label = 'Novinka' OR p.vintage >= (SELECT MAX(vintage) FROM products WHERE active = 1))",
  },
};

function list(v, max = 20) {
  return [].concat(v ?? []).map((x) => str(x, 80)).filter(Boolean).slice(0, max);
}

function catalog(req, res, { category = null, scope = null, path }) {
  const base = ['p.active = 1'];
  const params = {};
  if (category) {
    base.push('p.category_id = :cat');
    params.cat = category.id;
  }
  if (scope) base.push(SCOPES[scope].where);

  const q = str(req.query.q, 60);
  const chosen = Object.fromEntries(FACETS.map((f) => [f.key, list(req.query[f.key])]));
  const priceFrom = Math.max(0, Math.round(Number(req.query.cena_od) || 0));
  const priceTo = Math.max(0, Math.round(Number(req.query.cena_do) || 0));
  const inStock = Boolean(req.query.skladem);
  const onSale = Boolean(req.query.akce) && scope !== 'akce';
  const sort = SORTS[req.query.razeni] ? String(req.query.razeni) : 'doporucene';

  const where = [...base];
  if (q) {
    where.push('(p.name LIKE :q OR p.variety LIKE :q OR p.producer LIKE :q OR p.region LIKE :q OR p.code LIKE :q)');
    params.q = `%${q}%`;
  }
  for (const f of FACETS) {
    const values = chosen[f.key];
    if (!values.length) continue;
    where.push(`p.${f.column} IN (${values.map((_, i) => `:${f.key}${i}`).join(',')})`);
    values.forEach((v, i) => (params[`${f.key}${i}`] = f.column === 'vintage' ? Number(v) || 0 : v));
  }
  if (priceFrom) {
    where.push('p.price >= :priceFrom');
    params.priceFrom = priceFrom * 100;
  }
  if (priceTo) {
    where.push('p.price <= :priceTo');
    params.priceTo = priceTo * 100;
  }
  if (inStock) where.push('p.stock > 0');
  if (onSale) where.push('p.old_price > p.price');

  let products = db.all(
    `SELECT p.* FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ${where.join(' AND ')} ORDER BY ${SORTS[sort].sql}`,
    params,
  );
  catalogLib.withRatings(products);
  if (sort === 'nejprodavanejsi') {
    const sold = catalogLib.salesMap();
    products.sort((a, b) => (a.stock <= 0) - (b.stock <= 0) || (sold.get(b.id) || 0) - (sold.get(a.id) || 0));
  } else if (sort === 'hodnoceni') {
    products.sort((a, b) => (a.stock <= 0) - (b.stock <= 0) || b.rating - a.rating || b.reviews - a.reviews);
  }

  // Počty u filtrů se počítají v rámci kategorie / akce / novinek.
  const baseParams = Object.fromEntries(Object.entries(params).filter(([k]) => k === 'cat'));
  const facets = FACETS.map((f) => {
    const rows = db.all(
      `SELECT p.${f.column} AS value, COUNT(*) AS n FROM products p WHERE ${base.join(' AND ')} AND p.${f.column} IS NOT NULL AND p.${f.column} != ''
       GROUP BY p.${f.column} ORDER BY ${f.desc ? 'value DESC' : 'n DESC, value'}`,
      baseParams,
    );
    return { ...f, values: rows.map((r) => ({ value: String(r.value), n: r.n })), chosen: chosen[f.key] };
  }).filter((f) => f.values.length > 1 || f.chosen.length);
  const range = db.get(`SELECT MIN(p.price) AS min, MAX(p.price) AS max FROM products p WHERE ${base.join(' AND ')}`, baseParams);

  // Adresy pro řazení, stránky a rušení filtrů
  const state = { q, ...chosen, cena_od: priceFrom || '', cena_do: priceTo || '', skladem: inStock ? '1' : '', akce: onSale ? '1' : '', razeni: sort === 'doporucene' ? '' : sort };
  const url = (patch = {}) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...state, ...patch })) for (const x of [].concat(v ?? [])) if (x !== '' && x != null) u.append(k, x);
    const s = u.toString();
    return s ? `${path}?${s}` : path;
  };
  const active = [];
  if (q) active.push({ label: `Hledání: ${q}`, url: url({ q: '' }) });
  for (const f of FACETS) for (const v of chosen[f.key]) active.push({ label: v, url: url({ [f.key]: chosen[f.key].filter((x) => x !== v) }) });
  if (priceFrom) active.push({ label: `od ${priceFrom} Kč`, url: url({ cena_od: '' }) });
  if (priceTo) active.push({ label: `do ${priceTo} Kč`, url: url({ cena_do: '' }) });
  if (inStock) active.push({ label: 'Skladem', url: url({ skladem: '' }) });
  if (onSale) active.push({ label: 'V akci', url: url({ akce: '' }) });

  const total = products.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(req.query.strana, 10) || 1));
  products = products.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Rychlé odkazy nad výpisem: v kategorii odrůdy, jinde kategorie
  let chips;
  if (category) {
    chips = (facets.find((f) => f.key === 'odruda')?.values || []).slice(0, 10).map((v) => ({
      label: v.value,
      n: v.n,
      url: `${path}?odruda=${encodeURIComponent(v.value)}`,
      current: chosen.odruda.length === 1 && chosen.odruda[0] === v.value,
    }));
  } else {
    chips = res.locals.categories.map((c) => ({ label: c.name, url: `/kategorie/${c.slug}`, current: false }));
  }

  const title = category ? category.name : scope ? SCOPES[scope].title : q ? `Hledání „${q}“` : 'Všechna vína';
  res.render('shop/catalog', {
    title,
    heading: title,
    lead: category ? category.description : scope ? SCOPES[scope].lead : '',
    canonical: `${config.baseUrl}${path}`,
    noindex: Boolean(q || active.length || page > 1),
    category,
    scope,
    products,
    total,
    page,
    pages,
    facets,
    range,
    chips,
    active,
    sorts: Object.entries(SORTS).map(([key, s]) => ({ key, label: s.label, url: url({ razeni: key === 'doporucene' ? '' : key, strana: '' }), current: key === sort })),
    pageUrl: (n) => url({ strana: n > 1 ? n : '' }),
    clearUrl: q ? `${path}?q=${encodeURIComponent(q)}` : path,
    filters: { q, priceFrom, priceTo, inStock, onSale, sort },
  });
}

router.get('/vina', (req, res) => catalog(req, res, { path: '/vina' }));
router.get('/akce', (req, res) => catalog(req, res, { scope: 'akce', path: '/akce' }));
router.get('/novinky', (req, res) => catalog(req, res, { scope: 'novinky', path: '/novinky' }));

router.get('/kategorie/:slug', (req, res, next) => {
  const category = db.get('SELECT * FROM categories WHERE slug = ?', [req.params.slug]);
  if (!category) return next();
  catalog(req, res, { category, path: `/kategorie/${category.slug}` });
});

// ---------- Detail vína ----------

function findProduct(slug) {
  return db.get(
    'SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.active = 1',
    [slug],
  );
}

// Koupil přihlášený zákazník toto víno (nestornovaná objednávka)?
function boughtBy(user, productId) {
  if (!user) return false;
  return Boolean(
    db.get(
      `SELECT 1 FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE i.product_id = ? AND o.status != 'cancelled' AND (o.user_id = ? OR o.email = ?) LIMIT 1`,
      [productId, user.id, user.email],
    ),
  );
}

router.get('/vino/:slug', (req, res, next) => {
  const product = findProduct(req.params.slug);
  if (!product) return next();
  const s = settings.get();
  const tier = req.user ? loyalty.tierFor(req.user) : loyalty.tiers()[0];
  const unitAfterTier = Math.round(product.price * (1 - (tier?.discountPct || 0) / 100));

  const reviews = db.all("SELECT * FROM reviews WHERE product_id = ? AND status = 'published' ORDER BY created_at DESC, id DESC", [product.id]);
  const dist = [5, 4, 3, 2, 1].map((r) => ({ rating: r, n: reviews.filter((x) => x.rating === r).length }));
  const avg = reviews.length ? Math.round((reviews.reduce((a, r) => a + r.rating, 0) / reviews.length) * 10) / 10 : 0;
  const ownReview = req.user ? db.get('SELECT * FROM reviews WHERE product_id = ? AND user_id = ?', [product.id, req.user.id]) : null;

  const url = `${config.baseUrl}/vino/${product.slug}`;
  const image = product.image ? `${config.baseUrl}${helpers.productImage(product, 1440)}` : undefined;
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.code,
    ...(product.ean ? { gtin13: product.ean } : {}),
    brand: { '@type': 'Brand', name: product.producer },
    description: product.short_description,
    ...(image ? { image } : {}),
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'CZK',
      price: (product.price / 100).toFixed(2),
      availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
    ...(reviews.length ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: avg, reviewCount: reviews.length } } : {}),
  };

  const cartonPct = Number(s.sales.cartonDiscountPct) || 0;
  res.render('shop/product', {
    title: product.name,
    description: product.short_description || undefined,
    canonical: url,
    ogImage: image,
    jsonld,
    product,
    related: catalogLib.alsoBought(product, 5),
    tierPrice: req.user && tier?.discountPct ? unitAfterTier : null,
    pointsPerBottle: loyalty.pointsForPurchase(unitAfterTier, tier),
    cartonPrice: cartonPct ? Math.round(product.price * (1 - cartonPct / 100)) : null,
    reviews,
    dist,
    avg,
    canReview: Boolean(req.user && req.user.role !== 'admin' && !ownReview),
    ownReview,
    alertEmail: req.user ? req.user.email : '',
  });
});

// Hlídací pes: e-mail, až bude víno znovu skladem
router.post('/vino/:slug/hlidat', (req, res, next) => {
  const product = findProduct(req.params.slug);
  if (!product) return next();
  const email = str(req.body.email, 120).toLowerCase();
  if (!isEmail(email)) {
    req.flash('err', 'Zadejte prosím platný e-mail.');
  } else {
    alerts.subscribe(product.id, email);
    req.flash('ok', `Hotovo. Jakmile bude ${product.name} skladem, pošleme e-mail na ${email}.`);
  }
  res.redirect(`/vino/${product.slug}#hlidat`);
});

// Hodnocení může napsat přihlášený zákazník. Ověřeným kupcům se zveřejní hned (lze vypnout v nastavení).
router.post('/vino/:slug/hodnoceni', (req, res, next) => {
  const product = findProduct(req.params.slug);
  if (!product) return next();
  const back = `/vino/${product.slug}#hodnoceni`;
  if (!req.user) {
    req.flash('warn', 'Hodnocení mohou psát přihlášení zákazníci.');
    return res.redirect(`/prihlaseni?zpet=${encodeURIComponent(`/vino/${product.slug}`)}`);
  }
  const rating = Number.parseInt(req.body.rating, 10);
  const text = str(req.body.text, 2000);
  if (!(rating >= 1 && rating <= 5)) {
    req.flash('err', 'Vyberte počet hvězdiček.');
    return res.redirect(back);
  }
  if (db.get('SELECT 1 FROM reviews WHERE product_id = ? AND user_id = ?', [product.id, req.user.id])) {
    req.flash('warn', 'Toto víno už jste hodnotili.');
    return res.redirect(back);
  }
  const verified = boughtBy(req.user, product.id);
  const publish = verified && settings.get().sales.reviewsAutoPublishVerified;
  const author = [req.user.first_name, req.user.last_name ? `${req.user.last_name[0]}.` : ''].filter(Boolean).join(' ') || 'Zákazník';
  db.run('INSERT INTO reviews (product_id, user_id, author, rating, text, verified, status) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    product.id,
    req.user.id,
    author,
    rating,
    text,
    verified ? 1 : 0,
    publish ? 'published' : 'pending',
  ]);
  req.flash('ok', publish ? 'Děkujeme, hodnocení je zveřejněné.' : 'Děkujeme, hodnocení zveřejníme po kontrole.');
  res.redirect(back);
});

// Zástupný obrázek lahve pro produkty bez fotografie
router.get('/img/lahev/:file', (req, res, next) => {
  const id = Number(String(req.params.file).replace(/\.svg$/, ''));
  const product = Number.isInteger(id) ? db.get('SELECT * FROM products WHERE id = ?', [id]) : null;
  if (!product) return next();
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(bottle.svg(product));
});

// ---------- Odběr novinek ----------

router.post('/newsletter', (req, res) => {
  const email = str(req.body.email, 120).toLowerCase();
  const back = str(req.body.back, 300);
  const to = back.startsWith('/') && !back.startsWith('//') ? back : '/';
  if (!isEmail(email)) {
    req.flash('err', 'Zadejte prosím platný e-mail.');
    return res.redirect(to);
  }
  const existing = db.get('SELECT * FROM newsletter WHERE email = ?', [email]);
  if (existing && !existing.unsubscribed_at) {
    req.flash('ok', 'Tento e-mail už novinky odebírá.');
    return res.redirect(to);
  }
  let coupon = null;
  let token;
  if (existing) {
    // Návrat po odhlášení: odběr obnovíme, druhý uvítací kód nedáváme.
    token = existing.token;
    db.run('UPDATE newsletter SET unsubscribed_at = NULL WHERE id = ?', [existing.id]);
  } else {
    coupon = coupons.createWelcome(email);
    token = crypto.randomBytes(18).toString('base64url');
    db.run('INSERT INTO newsletter (email, coupon_code, source, token) VALUES (?, ?, ?, ?)', [email, coupon?.code || null, 'web', token]);
  }
  mail.send({
    to: email,
    subject: coupon ? `Váš slevový kód ${coupon.code}` : 'Odběr novinek je zapnutý',
    template: 'newsletter-welcome',
    data: { coupon, describe: coupons.describe(coupon), token },
  });
  req.flash(
    'ok',
    coupon
      ? `Děkujeme. Váš kód na první nákup je ${coupon.code} (sleva ${coupons.describe(coupon)}). Poslali jsme ho i e-mailem.`
      : 'Děkujeme, odběr novinek je zapnutý.',
  );
  res.redirect(to);
});

router.get('/newsletter/odhlasit/:token', (req, res) => {
  const row = db.get('SELECT * FROM newsletter WHERE token = ?', [str(req.params.token, 64)]);
  if (row && !row.unsubscribed_at) db.run("UPDATE newsletter SET unsubscribed_at = datetime('now') WHERE id = ?", [row.id]);
  res.render('shop/error', {
    title: row ? 'Odběr zrušen' : 'Odkaz neplatí',
    message: row ? `Na ${row.email} už novinky posílat nebudeme.` : 'Tento odkaz pro odhlášení neznáme. Napište nám a odběr zrušíme ručně.',
    noindex: true,
  });
});

// ---------- Ostatní stránky ----------

router.get('/vernostni-program', (req, res) => {
  res.render('shop/loyalty', {
    title: 'Věrnostní program',
    tiers: loyalty.tiers(),
    overview: req.user && req.user.role !== 'admin' ? loyalty.overview(req.user) : null,
  });
});

const PAGES = {
  'doprava-a-platba': 'Doprava a platba',
  'obchodni-podminky': 'Obchodní podmínky',
  'ochrana-osobnich-udaju': 'Ochrana osobních údajů',
  kontakt: 'Kontakt',
};

for (const [slug, title] of Object.entries(PAGES)) {
  router.get(`/${slug}`, (req, res) => {
    const s = settings.get();
    res.render(`pages/${slug}`, { title, shipping: s.shipping, payment: s.payment });
  });
}

// Potvrzení věku 18+ (funguje i bez JavaScriptu)
router.post('/overeni-veku', (req, res) => {
  session.appendCookie(res, session.cookieHeader('age_ok', '1', { maxAge: 365 * 24 * 3600 * 1000, httpOnly: false }));
  const back = String(req.body.back || '/');
  res.redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/');
});

module.exports = router;
