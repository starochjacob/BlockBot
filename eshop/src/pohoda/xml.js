// Tvorba XML pro POHODU (STORMWARE XML, schéma version_2).
// Pořadí prvků odpovídá XSD – POHODA prvky v jiném pořadí odmítne.
//
//  - objednávka přijatá: ord:order (orderType = receivedOrder)
//  - faktura vydaná:     inv:invoice (invoiceType = issuedInvoice), propojená s objednávkou přes inv:links
//  - seznam zásob:       lStk:listStockRequest (pro synchronizaci skladu do e-shopu)
const { toDecimal } = require('../lib/money');

const NS = {
  dat: 'http://www.stormware.cz/schema/version_2/data.xsd',
  ord: 'http://www.stormware.cz/schema/version_2/order.xsd',
  inv: 'http://www.stormware.cz/schema/version_2/invoice.xsd',
  typ: 'http://www.stormware.cz/schema/version_2/type.xsd',
  lStk: 'http://www.stormware.cz/schema/version_2/list_stock.xsd',
  ftr: 'http://www.stormware.cz/schema/version_2/filter.xsd',
};

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

const cut = (value, max) => String(value ?? '').trim().slice(0, max);

// el('typ:city', 'Brno') -> <typ:city>Brno</typ:city>; prázdné hodnoty se vynechají.
function el(name, value, attrs = '') {
  if (value === undefined || value === null || value === '') return '';
  return `<${name}${attrs ? ' ' + attrs : ''}>${esc(value)}</${name}>`;
}

function raw(name, inner, attrs = '') {
  if (!inner) return '';
  return `<${name}${attrs ? ' ' + attrs : ''}>${inner}</${name}>`;
}

function ref(name, ids) {
  return ids ? raw(name, el('typ:ids', ids)) : '';
}

const isoDate = (value) => (value ? String(value).slice(0, 10) : new Date().toISOString().slice(0, 10));

// Fakturační adresa + dodací adresa (typ:address, typ:shipToAddress).
function partnerIdentity(order) {
  const name = cut(`${order.first_name} ${order.last_name}`, 64);
  const address = [
    el('typ:company', cut(order.company, 255)),
    el('typ:name', name),
    el('typ:city', cut(order.city, 45)),
    el('typ:street', cut(order.street, 64)),
    el('typ:zip', cut(order.zip, 15)),
    el('typ:ico', cut(order.ico, 15)),
    el('typ:dic', cut(order.dic, 18)),
    raw('typ:country', el('typ:ids', order.country || 'CZ')),
    el('typ:phone', cut(order.phone, 40)),
    el('typ:email', cut(order.email, 98)),
  ].join('');

  let shipTo = '';
  if (order.pickup_point) {
    shipTo = [el('typ:company', cut(order.shipping_label, 255)), el('typ:name', name), el('typ:street', cut(order.pickup_point, 64))].join('');
  } else if (!order.ship_same) {
    shipTo = [
      el('typ:company', cut(order.ship_company, 255)),
      el('typ:name', cut(order.ship_name || name, 64)),
      el('typ:city', cut(order.ship_city, 45)),
      el('typ:street', cut(order.ship_street, 64)),
      el('typ:zip', cut(order.ship_zip, 15)),
      raw('typ:country', el('typ:ids', order.ship_country || 'CZ')),
      el('typ:phone', cut(order.phone, 40)),
    ].join('');
  }
  return raw('typ:address', address) + raw('typ:shipToAddress', shipTo);
}

function paymentType(order, cfg, prefix) {
  const method = (cfg.paymentMethods || []).find((m) => m.code === order.payment_method) || {};
  if (method.pohodaIds) return raw(`${prefix}:paymentType`, el('typ:ids', method.pohodaIds));
  return raw(`${prefix}:paymentType`, el('typ:paymentType', method.pohodaType || 'draft'));
}

function carrier(order, cfg, prefix) {
  const method = (cfg.shippingMethods || []).find((m) => m.code === order.shipping_method) || {};
  return ref(`${prefix}:carrier`, method.pohodaCarrier);
}

const rateVAT = (rate, vatPayer) => {
  if (!vatPayer) return 'none';
  if (rate >= 21) return 'high';
  if (rate >= 12) return 'low';
  return 'none';
};

// Řádky dokladu: zboží (se slevou úrovně a množstevní slevou), slevový kód, body, doprava, platba.
function documentLines(order, items, cfg, prefix) {
  const vatPayer = Boolean(order.vat_payer);
  const lines = [];
  const store = cfg.store ? raw('typ:store', el('typ:ids', cfg.store)) : '';

  for (const item of items) {
    const stock = cfg.linkStock && item.code ? raw(`${prefix}:stockItem`, store + raw('typ:stockItem', el('typ:ids', item.code))) : '';
    lines.push(
      [
        el(`${prefix}:text`, cut(item.name, 90)),
        el(`${prefix}:quantity`, item.quantity),
        prefix === 'ord' ? el('ord:delivered', 0) : '',
        el(`${prefix}:unit`, 'ks'),
        el(`${prefix}:payVAT`, 'true'),
        el(`${prefix}:rateVAT`, rateVAT(item.vat_rate, vatPayer)),
        item.discount_pct ? el(`${prefix}:discountPercentage`, Number(item.discount_pct).toFixed(2)) : '',
        raw(`${prefix}:homeCurrency`, el('typ:unitPrice', toDecimal(item.unit_price))),
        el(`${prefix}:code`, cut(item.code, 64)),
        stock,
      ].join(''),
    );
  }

  const extra = (text, price, code) =>
    [
      el(`${prefix}:text`, cut(text, 90)),
      el(`${prefix}:quantity`, 1),
      prefix === 'ord' ? el('ord:delivered', 0) : '',
      el(`${prefix}:unit`, 'ks'),
      el(`${prefix}:payVAT`, 'true'),
      el(`${prefix}:rateVAT`, rateVAT(21, vatPayer)),
      raw(`${prefix}:homeCurrency`, el('typ:unitPrice', toDecimal(price))),
      el(`${prefix}:code`, code),
    ].join('');

  if (order.coupon_discount > 0) lines.push(extra(`Slevový kód ${order.coupon_code}`, -order.coupon_discount, 'KUPON'));
  if (order.points_discount > 0) lines.push(extra(`Věrnostní body (${order.points_used} b.)`, -order.points_discount, 'BODY'));
  lines.push(extra(`Doprava: ${order.shipping_label}`, order.shipping_price, 'DOPRAVA'));
  if (order.payment_price > 0) lines.push(extra(`Platba: ${order.payment_label}`, order.payment_price, 'PLATBA'));

  const tag = prefix === 'ord' ? 'ord:orderItem' : 'inv:invoiceItem';
  return lines.map((l) => raw(tag, l)).join('');
}

function summary(prefix) {
  return raw(`${prefix}:${prefix === 'ord' ? 'orderSummary' : 'invoiceSummary'}`, el(`${prefix}:roundingDocument`, 'math2one') + el(`${prefix}:roundingVAT`, 'none'));
}

function customerNote(order) {
  const parts = [];
  if (order.note) parts.push(`Poznámka zákazníka: ${order.note}`);
  if (order.pickup_point) parts.push(`Výdejní místo: ${order.pickup_point}${order.pickup_point_id ? ` (ID ${order.pickup_point_id})` : ''}`);
  if (order.tier_discount_pct) parts.push(`Věrnostní sleva ${order.tier_discount_pct} % (úroveň ${order.tier_code})`);
  if (order.qty_discount_pct) parts.push(`Množstevní sleva ${order.qty_discount_pct} % (karton)`);
  return parts.join('\n');
}

/** Objednávka přijatá */
function orderXml(order, items, cfg) {
  const header = [
    el('ord:orderType', 'receivedOrder'),
    cfg.useEshopOrderNumber ? raw('ord:number', el('typ:numberRequested', order.number, 'checkDuplicity="true"')) : '',
    el('ord:numberOrder', order.number),
    el('ord:date', isoDate(order.created_at)),
    el('ord:text', cut(`Objednávka z e-shopu č. ${order.number}`, 240)),
    raw('ord:partnerIdentity', partnerIdentity(order)),
    paymentType(order, cfg, 'ord'),
    cfg.reserveStock ? el('ord:isReserved', 'true') : '',
    ref('ord:centre', cfg.centre),
    el('ord:note', customerNote(order)),
    carrier(order, cfg, 'ord'),
    el('ord:intNote', `E-shop: ${order.email}`),
  ].join('');

  return raw(
    'ord:order',
    raw('ord:orderHeader', header) + raw('ord:orderDetail', documentLines(order, items, cfg, 'ord')) + summary('ord'),
    'version="2.0"',
  );
}

/** Faktura vydaná (daňový doklad), napojená na objednávku přijatou */
function invoiceXml(order, items, cfg) {
  const links = order.pohoda_order_number
    ? raw(
        'inv:links',
        raw('typ:link', el('typ:sourceAgenda', 'receivedOrder') + raw('typ:sourceDocument', el('typ:number', order.pohoda_order_number))),
      )
    : '';

  const header = [
    el('inv:invoiceType', 'issuedInvoice'),
    raw('inv:number', el('typ:numberRequested', order.invoice_number, 'checkDuplicity="true"')),
    el('inv:symVar', order.variable_symbol),
    el('inv:date', isoDate(order.invoice_date)),
    el('inv:dateTax', isoDate(order.invoice_tax_date || order.invoice_date)),
    el('inv:dateAccounting', isoDate(order.invoice_date)),
    el('inv:dateDue', isoDate(order.invoice_due_date)),
    ref('inv:accounting', cfg.accounting),
    order.vat_payer ? ref('inv:classificationVAT', cfg.classificationVAT) : '',
    el('inv:text', cut(`Fakturujeme Vám zboží dle objednávky č. ${order.number}`, 240)),
    raw('inv:partnerIdentity', partnerIdentity(order)),
    el('inv:numberOrder', order.number),
    el('inv:dateOrder', isoDate(order.created_at)),
    paymentType(order, cfg, 'inv'),
    ref('inv:account', cfg.bankAccountIds),
    ref('inv:centre', cfg.centre),
    carrier(order, cfg, 'inv'),
    el('inv:note', customerNote(order)),
    el('inv:intNote', `E-shop: objednávka ${order.number}, ${order.email}`),
  ].join('');

  return raw(
    'inv:invoice',
    links + raw('inv:invoiceHeader', header) + raw('inv:invoiceDetail', documentLines(order, items, cfg, 'inv')) + summary('inv'),
    'version="2.0"',
  );
}

/** Dotaz na seznam skladových zásob */
function listStockRequestXml(cfg) {
  const filter = cfg.store ? raw('ftr:filter', raw('ftr:storage', el('typ:ids', cfg.store))) : '';
  const request = filter ? raw('lStk:requestStock', filter) : '<lStk:requestStock/>';
  return raw('lStk:listStockRequest', request, 'version="2.0" stockVersion="2.0"');
}

/** Obálka dataPack s jednou či více položkami */
function dataPack({ id, ico, application, note, items, encoding = 'windows-1250' }) {
  const nsAttrs = Object.entries(NS)
    .map(([k, v]) => `xmlns:${k}="${v}"`)
    .join(' ');
  const body = items
    .map((item) => `<dat:dataPackItem id="${esc(item.id)}" version="2.0">${item.xml}</dat:dataPackItem>`)
    .join('\n');
  return (
    `<?xml version="1.0" encoding="${encoding === 'utf-8' ? 'UTF-8' : 'Windows-1250'}"?>\n` +
    `<dat:dataPack id="${esc(id)}" ico="${esc(ico)}" application="${esc(cut(application, 30))}" version="2.0" note="${esc(cut(note, 100))}" ${nsAttrs}>\n` +
    `${body}\n</dat:dataPack>\n`
  );
}

// Převod do Windows-1250 (POHODA ho používá nativně). Znaky mimo kódovou stránku -> „?“.
let cp1250Map = null;
function encodeWindows1250(text) {
  if (!cp1250Map) {
    cp1250Map = new Map();
    const decoder = new TextDecoder('windows-1250');
    for (let b = 0; b < 256; b++) {
      const ch = decoder.decode(Uint8Array.of(b));
      if (ch !== '�' && !cp1250Map.has(ch)) cp1250Map.set(ch, b);
    }
  }
  const out = [];
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code < 0x80) out.push(code);
    else out.push(cp1250Map.has(ch) ? cp1250Map.get(ch) : 0x3f);
  }
  return Buffer.from(out);
}

function encode(xml, encoding) {
  return encoding === 'utf-8' ? Buffer.from(xml, 'utf8') : encodeWindows1250(xml);
}

function decode(buffer) {
  const head = buffer.subarray(0, 200).toString('latin1');
  const m = head.match(/encoding="([^"]+)"/i);
  const enc = (m ? m[1] : 'utf-8').toLowerCase();
  try {
    return new TextDecoder(enc === 'windows-1250' ? 'windows-1250' : 'utf-8').decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
}

module.exports = { NS, esc, orderXml, invoiceXml, listStockRequestXml, dataPack, encode, decode, encodeWindows1250 };
