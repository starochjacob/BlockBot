// Veřejná část: úvod, katalog, detail vína, věrnostní program, informační stránky.
const express = require('express');
const db = require('../db');
const bottle = require('../lib/bottle');
const loyalty = require('../lib/loyalty');
const settings = require('../lib/settings');
const session = require('../lib/session');

const router = express.Router();

router.get('/', (req, res) => {
  const featured = db.all('SELECT * FROM products WHERE active = 1 AND featured = 1 ORDER BY stock = 0, category_id, price LIMIT 8');
  const shelves = res.locals.categories.map((c) => ({
    category: c,
    products: db.all('SELECT * FROM products WHERE active = 1 AND category_id = ? ORDER BY stock = 0, featured DESC, price LIMIT 4', [c.id]),
  }));
  const heroBottles = ['white', 'rose', 'red', 'sparkling', 'white']
    .map((type, i) => db.get('SELECT * FROM products WHERE active = 1 AND wine_type = ? ORDER BY featured DESC, id LIMIT 1 OFFSET ?', [type, i === 4 ? 1 : 0]))
    .filter(Boolean);
  res.render('shop/home', { title: null, featured, shelves, heroBottles, tiers: loyalty.tiers(), freeFrom: settings.get().shipping.freeFrom });
});

const SORTS = {
  doporucene: 'p.stock = 0, p.featured DESC, c.sort, p.price',
  'cena-vzestupne': 'p.stock = 0, p.price ASC',
  'cena-sestupne': 'p.stock = 0, p.price DESC',
  rocnik: 'p.stock = 0, p.vintage IS NULL, p.vintage DESC',
};

function catalog(req, res, category) {
  const where = ['p.active = 1'];
  const params = {};
  if (category) {
    where.push('p.category_id = :cat');
    params.cat = category.id;
  }
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q) {
    where.push('(p.name LIKE :q OR p.variety LIKE :q OR p.producer LIKE :q OR p.region LIKE :q)');
    params.q = `%${q}%`;
  }
  const sweetness = [].concat(req.query.sladkost || []).map(String).slice(0, 8);
  if (sweetness.length) {
    where.push(`p.sweetness IN (${sweetness.map((_, i) => `:sw${i}`).join(',')})`);
    sweetness.forEach((v, i) => (params[`sw${i}`] = v));
  }
  const country = String(req.query.zeme || '');
  if (country) {
    where.push('p.country = :country');
    params.country = country;
  }
  const maxPrice = Number(req.query.do) || 0;
  if (maxPrice > 0) {
    where.push('p.price <= :maxPrice');
    params.maxPrice = maxPrice * 100;
  }
  if (req.query.skladem) where.push('p.stock > 0');
  const sort = SORTS[req.query.razeni] ? req.query.razeni : 'doporucene';

  const products = db.all(
    `SELECT p.* FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ${where.join(' AND ')} ORDER BY ${SORTS[sort]}`,
    params,
  );
  const scope = category ? 'WHERE active = 1 AND category_id = :cat' : 'WHERE active = 1';
  const facets = {
    sweetness: db.all(`SELECT sweetness AS value, COUNT(*) AS n FROM products ${scope} AND sweetness != '' GROUP BY sweetness ORDER BY n DESC`, category ? { cat: category.id } : undefined),
    countries: db.all(`SELECT country AS value, COUNT(*) AS n FROM products ${scope} AND country != '' GROUP BY country ORDER BY n DESC`, category ? { cat: category.id } : undefined),
  };
  res.render('shop/catalog', {
    title: category ? category.name : q ? `Hledání: ${q}` : 'Všechna vína',
    category,
    products,
    facets,
    filters: { q, sweetness, country, maxPrice, inStock: Boolean(req.query.skladem), sort },
  });
}

router.get('/vina', (req, res) => catalog(req, res, null));

router.get('/kategorie/:slug', (req, res, next) => {
  const category = db.get('SELECT * FROM categories WHERE slug = ?', [req.params.slug]);
  if (!category) return next();
  catalog(req, res, category);
});

router.get('/vino/:slug', (req, res, next) => {
  const product = db.get(
    'SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.active = 1',
    [req.params.slug],
  );
  if (!product) return next();
  const related = db.all('SELECT * FROM products WHERE active = 1 AND category_id = ? AND id != ? ORDER BY stock = 0, featured DESC LIMIT 4', [
    product.category_id,
    product.id,
  ]);
  const tier = req.user ? loyalty.tierFor(req.user) : loyalty.tiers()[0];
  const unitAfterTier = Math.round(product.price * (1 - (tier?.discountPct || 0) / 100));
  res.render('shop/product', {
    title: product.name,
    product,
    related,
    tierPrice: req.user && tier?.discountPct ? unitAfterTier : null,
    pointsPerBottle: loyalty.pointsForPurchase(unitAfterTier, tier),
  });
});

// Ilustrace lahve (pro produkty bez fotografie)
router.get('/img/lahev/:file', (req, res, next) => {
  const id = Number(String(req.params.file).replace(/\.svg$/, ''));
  const product = Number.isInteger(id) ? db.get('SELECT * FROM products WHERE id = ?', [id]) : null;
  if (!product) return next();
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(bottle.svg(product));
});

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
