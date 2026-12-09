// Objednávky: vytvoření z košíku, změny stavu, faktura, body a POHODA.
const crypto = require('node:crypto');
const db = require('../db');
const config = require('../config');
const settings = require('../lib/settings');
const pricing = require('../lib/pricing');
const loyalty = require('../lib/loyalty');
const numbering = require('../lib/numbering');
const mail = require('../lib/mail');
const qr = require('../lib/qrplatba');
const sync = require('../pohoda/sync');
const { ORDER_STATUSES, plural, czk } = require('../lib/view-helpers');

class OrderError extends Error {}

function event(orderId, type, message) {
  db.run('INSERT INTO order_events (order_id, type, message) VALUES (?, ?, ?)', [orderId, type, message]);
}

function get(id) {
  return db.get('SELECT * FROM orders WHERE id = ?', [id]);
}

function getByNumber(number) {
  return db.get('SELECT * FROM orders WHERE number = ?', [number]);
}

function items(orderId) {
  return db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);
}

function events(orderId) {
  return db.all('SELECT * FROM order_events WHERE order_id = ? ORDER BY id', [orderId]);
}

// Řádky košíku -> produkty z DB (aktuální ceny a sklad).
function cartLines(cart) {
  const lines = [];
  for (const [productId, quantity] of Object.entries(cart || {})) {
    const product = db.get('SELECT * FROM products WHERE id = ? AND active = 1', [Number(productId)]);
    if (product && quantity > 0) lines.push({ product, quantity: Math.min(99, Math.floor(quantity)) });
  }
  return lines;
}

function orderUrl(order) {
  return `${config.baseUrl}/objednavka/${order.number}/${order.access_token}`;
}

/**
 * Vytvoří objednávku. input: { cart, user, contact, shipping, payment, pointsRequested, note, pickupPoint, shipTo }
 */
function create(input) {
  const s = settings.get();
  const lines = cartLines(input.cart);
  if (!lines.length) throw new OrderError('Košík je prázdný.');

  const shipping = pricing.findShipping(input.shippingCode);
  if (!shipping) throw new OrderError('Vyberte způsob dopravy.');
  const payment = pricing.findPayment(input.paymentCode, shipping.code);
  if (!payment) throw new OrderError('Vybraná platba není u této dopravy možná. Vyberte jinou.');
  if (shipping.needsPickupPoint && !input.pickupPoint) throw new OrderError('Vyberte výdejní místo Zásilkovny.');

  const order = db.tx(() => {
    // Uživatele načteme znovu uvnitř transakce (aktuální body).
    const user = input.user ? db.get('SELECT * FROM users WHERE id = ?', [input.user.id]) : null;
    for (const { product, quantity } of lines) {
      const fresh = db.get('SELECT stock, name FROM products WHERE id = ?', [product.id]);
      if (fresh.stock < quantity) {
        throw new OrderError(
          fresh.stock > 0 ? `${fresh.name}: skladem zbývá jen ${fresh.stock} ks. Upravte počet v košíku.` : `${fresh.name} je vyprodané. Odeberte ho z košíku.`,
        );
      }
    }

    const calc = pricing.calculate(lines, {
      user,
      shippingCode: shipping.code,
      paymentCode: payment.code,
      pointsRequested: input.pointsRequested,
      couponCode: input.couponCode,
      email: input.contact.email,
    });
    if (input.couponCode && calc.couponError) throw Object.assign(new OrderError(`Slevový kód ${calc.couponCode}: ${calc.couponError}`), { field: 'coupon' });
    const number = numbering.nextOrderNumber();
    const c = input.contact;
    const ship = input.shipTo || {};
    const shipSame = !shipping.needsAddress || !ship.differs;

    const { lastInsertRowid } = db.run(
      `INSERT INTO orders (number, access_token, user_id, status, email, phone, first_name, last_name, company, ico, dic, street, city, zip, country,
         ship_same, ship_name, ship_company, ship_street, ship_city, ship_zip, ship_country, pickup_point, pickup_point_id,
         shipping_method, shipping_label, shipping_price, payment_method, payment_label, payment_price,
         items_total, tier_code, tier_discount_pct, tier_discount, qty_discount_pct, qty_discount, coupon_code, coupon_discount,
         points_used, points_discount, points_earned, rounding, total,
         vat_payer, variable_symbol, note)
       VALUES (:number, :token, :userId, 'new', :email, :phone, :first_name, :last_name, :company, :ico, :dic, :street, :city, :zip, :country,
         :shipSame, :shipName, :shipCompany, :shipStreet, :shipCity, :shipZip, :shipCountry, :pickupPoint, :pickupPointId,
         :shippingCode, :shippingLabel, :shippingPrice, :paymentCode, :paymentLabel, :paymentPrice,
         :itemsTotal, :tierCode, :tierPct, :tierDiscount, :qtyPct, :qtyDiscount, :couponCode, :couponDiscount,
         :pointsUsed, :pointsDiscount, :pointsEarned, :rounding, :total,
         :vatPayer, :number, :note)`,
      {
        ...c,
        number,
        token: crypto.randomBytes(18).toString('base64url'),
        userId: user?.id ?? null,
        shipSame: shipSame ? 1 : 0,
        shipName: shipSame ? '' : ship.name || '',
        shipCompany: shipSame ? '' : ship.company || '',
        shipStreet: shipSame ? '' : ship.street || '',
        shipCity: shipSame ? '' : ship.city || '',
        shipZip: shipSame ? '' : ship.zip || '',
        shipCountry: shipSame ? c.country : ship.country || 'CZ',
        pickupPoint: shipping.needsPickupPoint ? input.pickupPoint : '',
        pickupPointId: shipping.needsPickupPoint ? input.pickupPointId || '' : '',
        shippingCode: shipping.code,
        shippingLabel: shipping.label,
        shippingPrice: calc.shippingPrice,
        paymentCode: payment.code,
        paymentLabel: payment.label,
        paymentPrice: calc.paymentPrice,
        itemsTotal: calc.itemsTotal,
        tierCode: calc.tier?.name ?? null,
        tierPct: calc.tierDiscount ? calc.tierPct : 0,
        tierDiscount: calc.tierDiscount,
        qtyPct: calc.cartonPct,
        qtyDiscount: calc.qtyDiscount,
        couponCode: calc.coupon ? calc.coupon.code : '',
        couponDiscount: calc.couponDiscount,
        pointsUsed: calc.pointsUsed,
        pointsDiscount: calc.pointsDiscount,
        pointsEarned: calc.pointsEarned,
        rounding: calc.rounding,
        total: calc.total,
        vatPayer: s.shop.vatPayer ? 1 : 0,
        note: input.note || '',
      },
    );
    const orderId = Number(lastInsertRowid);

    for (const i of calc.items) {
      db.run(
        `INSERT INTO order_items (order_id, product_id, code, name, quantity, unit_price, vat_rate, discount_pct, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, i.productId, i.code, i.name, i.quantity, i.unitPrice, i.vatRate, i.discountPct, i.lineTotal],
      );
      db.run("UPDATE products SET stock = stock - ?, updated_at = datetime('now') WHERE id = ?", [i.quantity, i.productId]);
    }
    if (calc.pointsUsed > 0) loyalty.addTransaction(user.id, -calc.pointsUsed, 'redeem', `Sleva v objednávce ${number}`, orderId);
    event(orderId, 'created', `Objednávka vytvořena (${calc.items.length} ${plural(calc.items.length, 'položka', 'položky', 'položek')}, ${czk(calc.total)}).`);
    return get(orderId);
  });

  if (s.pohoda.autoSendOrders) sync.enqueue('order', order.id);
  sendConfirmation(order).catch((err) => console.error('[mail]', err));
  return order;
}

async function sendConfirmation(order) {
  const shop = settings.get().shop;
  const attachments = [];
  let qrCid = null;
  if (order.payment_method === 'prevod') {
    const png = await qr.png({ iban: shop.iban, amount: order.total, vs: order.variable_symbol, message: `Objednavka ${order.number}` });
    if (png) {
      qrCid = 'qrplatba@eshop';
      attachments.push({ filename: 'qr-platba.png', content: png, cid: qrCid });
    }
  }
  await mail.send({
    to: order.email,
    subject: `Potvrzení objednávky ${order.number}`,
    template: 'order-confirmation',
    data: { order, items: items(order.id), url: orderUrl(order), qrCid },
    attachments,
  });
}

// Vystavení faktury (číslo z řady e-shopu, stejné číslo dostane i POHODA).
function issueInvoice(orderId) {
  const s = settings.get();
  const order = db.tx(() => {
    const o = get(orderId);
    if (!o) throw new OrderError('Objednávka neexistuje.');
    if (o.invoice_number) return o;
    if (o.status === 'cancelled') throw new OrderError('Ke stornované objednávce nelze vystavit fakturu.');
    const number = numbering.nextInvoiceNumber();
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + (Number(s.shop.invoiceDueDays) || 14) * 86400000).toISOString().slice(0, 10);
    db.run(
      "UPDATE orders SET invoice_number = ?, invoice_date = ?, invoice_tax_date = ?, invoice_due_date = ?, updated_at = datetime('now') WHERE id = ?",
      [number, today, today, due, orderId],
    );
    event(orderId, 'invoice', `Vystavena faktura ${number}.`);
    return get(orderId);
  });
  if (s.pohoda.autoSendInvoices) sync.enqueue('invoice', order.id);
  mail
    .send({
      to: order.email,
      subject: `Faktura ${order.invoice_number} k objednávce ${order.number}`,
      template: 'invoice',
      data: { order, url: `${config.baseUrl}/faktura/${order.number}/${order.access_token}` },
    })
    .catch((err) => console.error('[mail]', err));
  return order;
}

const STATUS_COLUMNS = { paid: 'paid_at', shipped: 'shipped_at', completed: 'completed_at', cancelled: 'cancelled_at' };

function changeStatus(orderId, status, { by = 'admin' } = {}) {
  const s = settings.get();
  if (!ORDER_STATUSES[status]) throw new OrderError('Neznámý stav objednávky.');
  const before = get(orderId);
  if (!before) throw new OrderError('Objednávka neexistuje.');
  if (before.status === status) return before;
  if (before.status === 'cancelled') throw new OrderError('Stornovanou objednávku už nelze měnit.');

  db.tx(() => {
    const col = STATUS_COLUMNS[status];
    db.run(`UPDATE orders SET status = ?, ${col ? `${col} = COALESCE(${col}, datetime('now')),` : ''} updated_at = datetime('now') WHERE id = ?`, [status, orderId]);
    event(orderId, 'status', `Stav změněn na „${ORDER_STATUSES[status].label}“ (${by}).`);

    if (status === 'cancelled') {
      for (const item of items(orderId)) {
        if (item.product_id) db.run('UPDATE products SET stock = stock + ? WHERE id = ?', [item.quantity, item.product_id]);
      }
      loyalty.revertOrder(get(orderId));
      if (before.pohoda_order_state === 'sent' || before.pohoda_invoice_state === 'sent') {
        event(orderId, 'pohoda', 'Doklady v POHODĚ stornujte ručně (objednávka/faktura už byla zapsána).');
      }
    }
  });

  let order = get(orderId);
  // Faktura: jakmile je zaplaceno nebo odesláno (dobírka).
  if (s.shop.autoInvoice && ['paid', 'shipped', 'completed'].includes(status) && !order.invoice_number) {
    order = issueInvoice(orderId);
  }
  // Body a útrata: při odeslání nebo vyřízení podle nastavení.
  const creditStates = s.loyalty.creditOn === 'shipped' ? ['shipped', 'completed'] : ['completed'];
  if (creditStates.includes(status) && loyalty.creditOrder(order)) {
    event(orderId, 'loyalty', `Připsáno ${order.points_earned} bodů a započítána útrata do věrnostní úrovně.`);
  }

  if (['shipped', 'cancelled', 'paid'].includes(status)) {
    mail
      .send({
        to: order.email,
        subject: `Objednávka ${order.number}: ${ORDER_STATUSES[status].customer}`,
        template: 'order-status',
        data: { order, status, url: orderUrl(order) },
      })
      .catch((err) => console.error('[mail]', err));
  }
  return get(orderId);
}

module.exports = { OrderError, create, get, getByNumber, items, events, cartLines, changeStatus, issueInvoice, orderUrl, sendConfirmation };
