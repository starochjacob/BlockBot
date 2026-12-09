// Věrnostní program: (1) úrovně podle celkové útraty = trvalá procentní sleva,
// (2) body za každý nákup, které lze uplatnit jako slevu v pokladně.
const db = require('../db');
const settings = require('./settings');

function cfg() {
  return settings.get().loyalty;
}

function sortedTiers() {
  return [...cfg().tiers].sort((a, b) => a.minSpent - b.minSpent);
}

// Úroveň zákazníka (ruční nastavení adminem má přednost před útratou).
function tierFor(user) {
  const tiers = sortedTiers();
  if (!user) return null;
  if (user.tier_override) {
    const forced = tiers.find((t) => t.code === user.tier_override);
    if (forced) return forced;
  }
  let current = tiers[0];
  for (const t of tiers) if ((user.total_spent || 0) >= t.minSpent) current = t;
  return current;
}

function nextTier(user) {
  const current = tierFor(user);
  const tiers = sortedTiers();
  const idx = tiers.findIndex((t) => t.code === current?.code);
  return idx >= 0 && idx < tiers.length - 1 ? tiers[idx + 1] : null;
}

// Přehled pro účet zákazníka: úroveň, kolik zbývá do další, průběh v %.
function overview(user) {
  const current = tierFor(user);
  const next = nextTier(user);
  const spent = user?.total_spent || 0;
  let progress = 100;
  let remaining = 0;
  if (next) {
    const span = next.minSpent - current.minSpent;
    progress = span > 0 ? Math.max(0, Math.min(100, Math.round(((spent - current.minSpent) / span) * 100))) : 100;
    remaining = Math.max(0, next.minSpent - spent);
  }
  return { current, next, spent, progress, remaining, points: user?.points || 0, pointsValue: (user?.points || 0) * cfg().pointValue };
}

// Kolik bodů lze v objednávce uplatnit.
function maxRedeemable(user, goodsAfterTier) {
  const c = cfg();
  if (!c.enabled || !user) return 0;
  const byOrder = Math.floor(((goodsAfterTier * c.maxRedeemPct) / 100) / c.pointValue);
  const max = Math.min(user.points || 0, byOrder);
  return max >= c.minRedeem ? max : 0;
}

// Body za nákup: ze zboží po všech slevách (doprava se nepočítá), násobeno koeficientem úrovně.
function pointsForPurchase(goodsPaid, tier) {
  const c = cfg();
  if (!c.enabled || goodsPaid <= 0) return 0;
  const multiplier = tier?.pointsMultiplier || 1;
  return Math.floor((goodsPaid / 100 / c.czkPerPoint) * multiplier);
}

function addTransaction(userId, points, type, note = '', orderId = null) {
  if (!points) return;
  db.tx(() => {
    db.run('INSERT INTO loyalty_transactions (user_id, order_id, points, type, note) VALUES (?, ?, ?, ?, ?)', [
      userId,
      orderId,
      points,
      type,
      note,
    ]);
    db.run('UPDATE users SET points = MAX(0, points + ?) WHERE id = ?', [points, userId]);
  });
}

function signupBonus(userId) {
  const c = cfg();
  if (c.enabled && c.signupBonus > 0) addTransaction(userId, c.signupBonus, 'bonus', 'Bonus za registraci');
}

// Po vyřízení objednávky: připsat body a započítat útratu do úrovně.
function creditOrder(order) {
  if (!order.user_id || order.points_credited) return false;
  db.tx(() => {
    const goodsPaid = order.items_total - order.tier_discount - order.points_discount;
    if (order.points_earned > 0) addTransaction(order.user_id, order.points_earned, 'earn', `Nákup – objednávka ${order.number}`, order.id);
    db.run('UPDATE users SET total_spent = total_spent + ? WHERE id = ?', [Math.max(0, goodsPaid), order.user_id]);
    db.run('UPDATE orders SET points_credited = 1 WHERE id = ?', [order.id]);
  });
  return true;
}

// Storno: vrátit uplatněné body a odebrat již připsané.
function revertOrder(order) {
  if (!order.user_id) return;
  db.tx(() => {
    if (order.points_used > 0) addTransaction(order.user_id, order.points_used, 'refund', `Vrácení bodů – storno ${order.number}`, order.id);
    if (order.points_credited) {
      const goodsPaid = order.items_total - order.tier_discount - order.points_discount;
      if (order.points_earned > 0) addTransaction(order.user_id, -order.points_earned, 'revert', `Odebrání bodů – storno ${order.number}`, order.id);
      db.run('UPDATE users SET total_spent = MAX(0, total_spent - ?) WHERE id = ?', [Math.max(0, goodsPaid), order.user_id]);
      db.run('UPDATE orders SET points_credited = 0 WHERE id = ?', [order.id]);
    }
  });
}

function history(userId, limit = 100) {
  return db.all(
    `SELECT lt.*, o.number AS order_number FROM loyalty_transactions lt
     LEFT JOIN orders o ON o.id = lt.order_id WHERE lt.user_id = ? ORDER BY lt.id DESC LIMIT ?`,
    [userId, limit],
  );
}

module.exports = {
  cfg,
  tiers: sortedTiers,
  tierFor,
  nextTier,
  overview,
  maxRedeemable,
  pointsForPurchase,
  addTransaction,
  signupBonus,
  creditOrder,
  revertOrder,
  history,
};
