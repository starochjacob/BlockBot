// Dotazy pro výpis zboží: hodnocení, nejprodávanější, akce, novinky.
const db = require('../db');

// Průměr a počet zveřejněných hodnocení pro seznam produktů (přidá p.rating, p.reviews).
function withRatings(products) {
  if (!products.length) return products;
  const ids = products.map((p) => Number(p.id));
  const rows = db.all(
    `SELECT product_id AS id, AVG(rating) AS avg, COUNT(*) AS n FROM reviews
     WHERE status = 'published' AND product_id IN (${ids.map(() => '?').join(',')}) GROUP BY product_id`,
    ids,
  );
  const map = new Map(rows.map((r) => [r.id, r]));
  for (const p of products) {
    const r = map.get(p.id);
    p.rating = r ? Math.round(r.avg * 10) / 10 : 0;
    p.reviews = r ? r.n : 0;
  }
  return products;
}

// Prodané kusy za posledních 90 dní (bez stornovaných objednávek).
function salesMap() {
  const rows = db.all(
    `SELECT i.product_id AS id, SUM(i.quantity) AS sold FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.status != 'cancelled' AND o.created_at >= datetime('now', '-90 days') AND i.product_id IS NOT NULL
     GROUP BY i.product_id`,
  );
  return new Map(rows.map((r) => [r.id, r.sold]));
}

// Nejprodávanější skladem; když ještě nejsou prodeje, doplní doporučená vína.
function bestsellers(limit = 10) {
  const sold = salesMap();
  const products = db.all('SELECT * FROM products WHERE active = 1 AND stock > 0');
  products.sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0) || b.featured - a.featured || a.price - b.price);
  return withRatings(products.slice(0, limit));
}

function onSale(limit = 10) {
  return withRatings(db.all('SELECT * FROM products WHERE active = 1 AND old_price > price ORDER BY stock = 0, (old_price - price) * 1.0 / old_price DESC LIMIT ?', [limit]));
}

function newest(limit = 10) {
  return withRatings(
    db.all("SELECT * FROM products WHERE active = 1 ORDER BY stock = 0, label = 'Novinka' DESC, vintage IS NULL, vintage DESC, created_at DESC LIMIT ?", [limit]),
  );
}

// Na detailu: co zákazníci kupovali spolu s tímto vínem; doplní vína ze stejné kategorie.
function alsoBought(product, limit = 5) {
  const rows = db.all(
    `SELECT p.*, SUM(i2.quantity) AS n FROM order_items i1
     JOIN order_items i2 ON i2.order_id = i1.order_id AND i2.product_id != i1.product_id
     JOIN products p ON p.id = i2.product_id
     WHERE i1.product_id = ? AND p.active = 1 AND p.stock > 0 GROUP BY p.id ORDER BY n DESC LIMIT ?`,
    [product.id, limit],
  );
  if (rows.length < limit) {
    const have = new Set([product.id, ...rows.map((r) => r.id)]);
    const fill = db.all('SELECT * FROM products WHERE active = 1 AND stock > 0 AND category_id = ? ORDER BY featured DESC, price', [product.category_id]);
    for (const p of fill) if (rows.length < limit && !have.has(p.id)) rows.push(p);
  }
  return withRatings(rows);
}

const THEMES = ['sampanske', 'zelene', 'ruzove', 'modre', 'sede'];

// Platné bannery na úvod: jeden velký a až dva menší. K banneru se načtou lahve podle kódů.
function banners() {
  const rows = db.all(
    `SELECT * FROM banners WHERE active = 1
       AND (valid_from IS NULL OR valid_from = '' OR valid_from <= date('now', 'localtime'))
       AND (valid_to IS NULL OR valid_to = '' OR valid_to >= date('now', 'localtime'))
     ORDER BY sort, id`,
  );
  for (const b of rows) {
    const codes = String(b.product_codes || '').split(',').map((c) => c.trim()).filter(Boolean).slice(0, 5);
    const found = codes.length ? db.all(`SELECT * FROM products WHERE active = 1 AND code IN (${codes.map(() => '?').join(',')})`, codes) : [];
    b.products = codes.map((c) => found.find((p) => p.code === c)).filter(Boolean);
    if (!THEMES.includes(b.theme)) b.theme = 'sede';
  }
  return { main: rows.find((b) => b.placement === 'main') || null, side: rows.filter((b) => b.placement === 'side').slice(0, 2) };
}

// Dlaždice kategorií: dvě lahve z každé kategorie (skladem, doporučené napřed) a počet vín.
const CATEGORY_THEMES = { 'bila-vina': 'sampanske', 'cervena-vina': 'sede', 'ruzova-vina': 'ruzove', 'prosecco-a-sumiva': 'zelene' };
function categoryTiles(categories) {
  return categories.map((c) => ({
    ...c,
    theme: CATEGORY_THEMES[c.slug] || 'sede',
    count: db.get('SELECT COUNT(*) AS n FROM products WHERE active = 1 AND category_id = ?', [c.id]).n,
    products: db.all('SELECT * FROM products WHERE active = 1 AND category_id = ? ORDER BY stock = 0, featured DESC, price DESC LIMIT 2', [c.id]),
  }));
}

// Vinařství s počtem vín (odkazy na filtr v katalogu).
function producers() {
  return db.all("SELECT producer AS name, COUNT(*) AS n FROM products WHERE active = 1 AND producer != '' GROUP BY producer ORDER BY n DESC, producer");
}

module.exports = { withRatings, bestsellers, onSale, newest, alsoBought, salesMap, banners, categoryTiles, producers, THEMES };
