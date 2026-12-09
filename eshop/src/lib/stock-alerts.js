// Hlídací pes dostupnosti: zákazník zadá e-mail u vyprodaného vína a jakmile je víno
// znovu skladem (uložení v administraci nebo synchronizace skladu z POHODY), dostane jeden e-mail.
const db = require('../db');
const mail = require('./mail');

function subscribe(productId, email) {
  db.run('INSERT INTO stock_alerts (product_id, email) VALUES (?, ?) ON CONFLICT(product_id, email) DO UPDATE SET notified_at = NULL', [productId, email]);
}

// Pošle upozornění u vín, která jsou skladem a mají čekající hlídání. Vrací počet e-mailů.
function notify(productIds = null) {
  const filter = productIds ? `AND p.id IN (${productIds.map(() => '?').join(',')})` : '';
  const rows = db.all(
    `SELECT a.id, a.email, p.id AS product_id FROM stock_alerts a JOIN products p ON p.id = a.product_id
     WHERE a.notified_at IS NULL AND p.active = 1 AND p.stock > 0 ${filter}`,
    productIds || [],
  );
  for (const r of rows) {
    const product = db.get('SELECT * FROM products WHERE id = ?', [r.product_id]);
    mail.send({ to: r.email, subject: `Znovu skladem: ${product.name}`, template: 'stock-alert', data: { product } });
    db.run("UPDATE stock_alerts SET notified_at = datetime('now') WHERE id = ?", [r.id]);
  }
  return rows.length;
}

function pending(productId) {
  return db.get('SELECT COUNT(*) AS n FROM stock_alerts WHERE product_id = ? AND notified_at IS NULL', [productId]).n;
}

module.exports = { subscribe, notify, pending };
