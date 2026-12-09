// Testy: výpočet ceny, věrnostní program, XML pro POHODU a celý tok
// objednávka -> faktura -> POHODA (proti testovacímu mServeru).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshop-test-'));
const MOCK_PORT = 45000 + Math.floor(Math.random() * 1000);
Object.assign(process.env, {
  DATA_DIR: dataDir,
  ADMIN_PASSWORD: 'admin-heslo-123',
  POHODA_URL: `http://127.0.0.1:${MOCK_PORT}`,
  POHODA_USER: 'eshop',
  POHODA_PASSWORD: 'eshop',
  POHODA_ICO: '12345678',
  SMTP_HOST: '',
});

const db = require('../src/db');
const { seed, PRODUCTS } = require('../src/db/seed');
const settings = require('../src/lib/settings');
const pricing = require('../src/lib/pricing');
const loyalty = require('../src/lib/loyalty');
const auth = require('../src/lib/auth');
const qr = require('../src/lib/qrplatba');
const validate = require('../src/lib/validate');
const xml = require('../src/pohoda/xml');
const client = require('../src/pohoda/client');
const mail = require('../src/lib/mail');
const sync = require('../src/pohoda/sync');
const orders = require('../src/services/orders');
const { createMockServer } = require('../src/pohoda/mock-server');

db.open();
seed({ quiet: true });

const product = (code) => db.get('SELECT * FROM products WHERE code = ?', [code]);

function createUser(email, extra = {}) {
  const id = Number(
    db.run("INSERT INTO users (email, password_hash, first_name, last_name) VALUES (?, ?, 'Jana', 'Nováková')", [email, auth.hashPassword('heslo-12345')])
      .lastInsertRowid,
  );
  for (const [k, v] of Object.entries(extra)) db.run(`UPDATE users SET ${k} = ? WHERE id = ?`, [v, id]);
  return db.get('SELECT * FROM users WHERE id = ?', [id]);
}

const contact = {
  email: 'jana@example.com',
  first_name: 'Jana',
  last_name: 'Nováková',
  phone: '777 123 456',
  company: '',
  ico: '',
  dic: '',
  street: 'Údolní 15',
  city: 'Brno',
  zip: '602 00',
  country: 'CZ',
};

let mock;
test.before(async () => {
  mock = createMockServer({
    ico: '12345678',
    stock: PRODUCTS.map((p) => ({ code: p.code, name: p.name, count: 40, reserved: 2, price: p.price + 10 })),
  });
  await new Promise((resolve) => mock.server.listen(MOCK_PORT, '127.0.0.1', resolve));
});
test.after(async () => {
  mock.server.close();
  sync.stop();
  await mail.flush();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('hesla: scrypt hash a ověření', () => {
  const h = auth.hashPassword('tajne-heslo');
  assert.ok(h.startsWith('scrypt$'));
  assert.equal(auth.verifyPassword('tajne-heslo', h), true);
  assert.equal(auth.verifyPassword('spatne', h), false);
});

test('validace: IČO, PSČ, e-mail', () => {
  assert.equal(validate.isIco('25596641'), true);
  assert.equal(validate.isIco('25596642'), false);
  const { errors, data } = validate.contact({ ...contact, zip: '60200' });
  assert.deepEqual(errors, {});
  assert.equal(data.zip, '602 00');
  assert.ok(validate.contact({ ...contact, email: 'x' }).errors.email);
});

test('QR platba: IBAN a SPD řetězec', () => {
  assert.equal(qr.isValidIban('CZ65 0800 0000 1920 0014 5399'), true);
  assert.equal(qr.isValidIban('CZ65 0800 0000 1920 0014 5398'), false);
  const spd = qr.spdString({ iban: 'CZ6508000000192000145399', amount: 123450, vs: '261100001', message: 'Objednávka 1' });
  assert.equal(spd, 'SPD*1.0*ACC:CZ6508000000192000145399*AM:1234.50*CC:CZK*X-VS:261100001*MSG:OBJEDNAVKA 1');
});

test('cena: host bez slevy, doprava zdarma od limitu, zaokrouhlení', () => {
  const lines = [{ product: product('BV-RR23-PS'), quantity: 2 }]; // 2 × 289
  const calc = pricing.calculate(lines, { shippingCode: 'ppl', paymentCode: 'dobirka' });
  assert.equal(calc.itemsTotal, 57800);
  assert.equal(calc.tierDiscount, 0);
  assert.equal(calc.shippingPrice, 12900);
  assert.equal(calc.paymentPrice, 3900);
  assert.equal(calc.total, 57800 + 12900 + 3900);
  assert.equal(calc.pointsEarned, 0, 'host body nezískává');
  assert.equal(calc.pointsIfRegistered, 57);

  const big = pricing.calculate([{ product: product('CV-CS20-BQ'), quantity: 4 }], { shippingCode: 'ppl', paymentCode: 'prevod' });
  assert.equal(big.shippingPrice, 0, 'nad 2 000 Kč doprava zdarma');
});

test('věrnost: úroveň podle útraty, sleva na položkách, body a strop uplatnění', () => {
  const user = createUser('znalec@example.com', { total_spent: 600000, points: 500 });
  assert.equal(loyalty.tierFor(user).code, 'znalec');
  const lines = [{ product: product('BV-RR23-PS'), quantity: 3 }]; // 3 × 289 = 867
  const calc = pricing.calculate(lines, { user, shippingCode: 'zasilkovna', paymentCode: 'prevod', pointsRequested: 9999 });
  assert.equal(calc.discountPct, 3);
  assert.equal(calc.items[0].lineTotal, Math.round(86700 * 0.97)); // 84099
  // max 30 % z 840,99 Kč = 252 bodů (1 bod = 1 Kč)
  assert.equal(calc.maxPoints, 252);
  assert.equal(calc.pointsUsed, 252);
  assert.equal(calc.pointsDiscount, 25200);
  const subtotal = 84099 - 25200 + 8900;
  assert.equal(calc.subtotal, subtotal);
  assert.equal(calc.total, Math.round(subtotal / 100) * 100);
  assert.equal(calc.rounding, calc.total - subtotal);
  // body: (840,99 - 252) / 10 × 1 = 58
  assert.equal(calc.pointsEarned, 58);

  const sommelier = { ...user, total_spent: 5000000 };
  assert.equal(loyalty.tierFor(sommelier).code, 'sommelier');
  assert.equal(loyalty.overview({ ...user, total_spent: 1000000 }).remaining, 500000);
  assert.equal(loyalty.tierFor({ ...user, tier_override: 'sberatel' }).code, 'sberatel');
});

test('XML objednávky: pořadí prvků, sleva, body, doprava', () => {
  const order = {
    number: '261100099',
    created_at: '2026-12-09 10:00:00',
    ...contact,
    ship_same: 1,
    pickup_point: '',
    shipping_method: 'ppl',
    shipping_label: 'PPL – doručení na adresu',
    shipping_price: 0,
    payment_method: 'prevod',
    payment_label: 'Bankovní převod',
    payment_price: 0,
    points_used: 100,
    points_discount: 10000,
    tier_discount_pct: 3,
    tier_code: 'Znalec',
    vat_payer: 1,
    note: 'Prosím o dárkové balení & přání <3',
  };
  const items = [{ code: 'BV-RR23-PS', name: 'Ryzlink rýnský 2023', quantity: 2, unit_price: 28900, vat_rate: 21, discount_pct: 3 }];
  const out = xml.orderXml(order, items, { ...settings.get().pohoda, paymentMethods: settings.get().payment.methods, linkStock: true, store: 'VINO' });
  assert.match(out, /<ord:orderType>receivedOrder<\/ord:orderType><ord:number><typ:numberRequested checkDuplicity="true">261100099</);
  assert.match(out, /<ord:discountPercentage>3.00<\/ord:discountPercentage><ord:homeCurrency><typ:unitPrice>289.00</);
  assert.match(out, /<typ:unitPrice>-100.00<\/typ:unitPrice>/, 'body jako záporná položka');
  assert.match(out, /<ord:stockItem><typ:store><typ:ids>VINO<\/typ:ids><\/typ:store><typ:stockItem><typ:ids>BV-RR23-PS</);
  assert.match(out, /<typ:paymentType>draft<\/typ:paymentType>/);
  assert.match(out, /dárkové balení &amp; přání &lt;3/, 'escapování textu');
  assert.match(out, /<ord:roundingDocument>math2one<\/ord:roundingDocument>/);
});

test('Windows-1250: české znaky se zakódují a zpět dekódují', () => {
  const text = '<?xml version="1.0" encoding="Windows-1250"?><a>Příliš žluťoučký kůň úpěl ďábelské ódy – ß 😀</a>';
  const buf = xml.encode(text, 'windows-1250');
  assert.equal(buf.length, text.length - 1, 'každý znak 1 bajt (emoji -> ?)');
  assert.equal(xml.decode(buf), text.replace('😀', '?'));
});

test('celý tok: objednávka -> mServer -> zaplaceno -> faktura -> vyřízeno -> body', async () => {
  settings.save('pohoda', { mode: 'mserver' });
  const user = createUser('tok@example.com', { points: 300 });
  const rr = product('BV-RR23-PS');
  const stockBefore = rr.stock;

  const order = orders.create({
    cart: { [rr.id]: 3, [product('PR-VAL-BR').id]: 2 },
    user,
    contact: { ...contact, email: 'tok@example.com', company: 'Vinný bar s.r.o.', ico: '25596641', dic: 'CZ25596641' },
    shippingCode: 'zasilkovna',
    paymentCode: 'prevod',
    pickupPoint: 'Brno, Kobližná 4',
    pointsRequested: 150,
  });
  assert.match(order.number, /^\d{2}11\d{5}$/);
  assert.equal(order.points_used, 150);
  assert.equal(db.get('SELECT points FROM users WHERE id = ?', [user.id]).points, 150, 'body se odečetly');
  assert.equal(product('BV-RR23-PS').stock, stockBefore - 3, 'sklad se snížil');

  await sync.tick();
  let o = orders.get(order.id);
  assert.equal(o.pohoda_order_state, 'sent', JSON.stringify(db.all('SELECT id, status, attempts, error, next_attempt_at FROM pohoda_jobs WHERE order_id = ?', [order.id])));
  assert.equal(o.pohoda_order_number, order.number);
  const sentOrder = mock.received.at(-1);
  assert.match(sentOrder, /<typ:company>Vinný bar s.r.o.<\/typ:company>/, 'dorazilo správně česky (Windows-1250)');
  assert.match(sentOrder, /<typ:shipToAddress>.*Kobližná 4/s);

  o = orders.changeStatus(order.id, 'paid', { by: 'test' });
  assert.ok(o.invoice_number, 'faktura vystavena po zaplacení');
  assert.match(o.invoice_number, /^\d{2}21\d{5}$/);
  await sync.tick();
  o = orders.get(order.id);
  assert.equal(o.pohoda_invoice_state, 'sent');
  const sentInvoice = mock.received.at(-1);
  assert.match(sentInvoice, /<inv:links><typ:link><typ:sourceAgenda>receivedOrder<\/typ:sourceAgenda><typ:sourceDocument><typ:number>/);
  assert.match(sentInvoice, /<inv:symVar>\d+<\/inv:symVar>/);

  o = orders.changeStatus(order.id, 'completed', { by: 'test' });
  const after = db.get('SELECT * FROM users WHERE id = ?', [user.id]);
  assert.equal(o.points_credited, 1);
  assert.equal(after.points, 150 + o.points_earned);
  assert.equal(after.total_spent, o.items_total - o.tier_discount - o.points_discount);

  // Opakované odeslání stejné faktury – mServer hlásí duplicitu, e-shop to bere jako hotové.
  sync.enqueue('invoice', order.id, { force: true });
  await sync.tick();
  const last = db.get("SELECT * FROM pohoda_jobs WHERE order_id = ? AND type = 'invoice' ORDER BY id DESC LIMIT 1", [order.id]);
  assert.equal(last.status, 'done');
  assert.equal(JSON.parse(last.result).duplicate, true);
});

test('storno vrátí body, sklad i útratu', async () => {
  settings.save('pohoda', { mode: 'off' });
  const user = createUser('storno@example.com', { points: 200 });
  const p = product('CV-FR22-PS');
  const order = orders.create({
    cart: { [p.id]: 10 },
    user,
    contact: { ...contact, email: 'storno@example.com' },
    shippingCode: 'ppl',
    paymentCode: 'dobirka',
    pointsRequested: 200,
  });
  orders.changeStatus(order.id, 'shipped');
  orders.changeStatus(order.id, 'completed');
  let u = db.get('SELECT * FROM users WHERE id = ?', [user.id]);
  assert.ok(u.total_spent > 0);
  orders.changeStatus(order.id, 'cancelled');
  u = db.get('SELECT * FROM users WHERE id = ?', [user.id]);
  assert.equal(u.points, 200, 'uplatněné body vráceny, připsané odebrány');
  assert.equal(u.total_spent, 0);
  assert.equal(product('CV-FR22-PS').stock, p.stock);
  assert.throws(() => orders.changeStatus(order.id, 'paid'), /Stornovanou/);
});

test('vyprodané zboží nelze objednat', () => {
  const sekt = product('SK-RR-BR');
  assert.equal(sekt.stock, 0);
  assert.throws(
    () => orders.create({ cart: { [sekt.id]: 1 }, user: null, contact, shippingCode: 'ppl', paymentCode: 'prevod' }),
    /vyprodané/,
  );
});

test('režim XML souboru: export obsahuje objednávku i fakturu v jednom dataPacku', () => {
  settings.save('pohoda', { mode: 'file' });
  const p = product('PR-TRE-XD');
  const order = orders.create({ cart: { [p.id]: 6 }, user: null, contact, shippingCode: 'osobni', paymentCode: 'hotove' });
  orders.changeStatus(order.id, 'paid');
  const result = sync.exportPending();
  assert.ok(result);
  assert.equal(result.count, 2);
  const text = xml.decode(result.buffer);
  assert.ok(text.indexOf('<ord:order') < text.indexOf('<inv:invoice'), 'objednávka před fakturou');
  assert.match(text, /<typ:sourceDocument><typ:number>\d+<\/typ:number>/, 'faktura odkazuje na exportovanou objednávku');
  assert.equal(sync.exportPending(), null, 'podruhé už nic');
});

test('synchronizace skladu z POHODY', async () => {
  settings.save('pohoda', { mode: 'mserver', syncPrices: true });
  const result = await sync.syncStock();
  assert.equal(result.updated, PRODUCTS.length);
  const rr = product('BV-RR23-PS');
  assert.equal(rr.stock, 38, 'počet - rezervace');
  assert.equal(rr.price, (289 + 10) * 100);
  settings.save('pohoda', { syncPrices: false, mode: 'off' });
});

test('odpověď mServeru s chybou se rozpozná', () => {
  const resp = `<?xml version="1.0" encoding="UTF-8"?><rsp:responsePack xmlns:rsp="r" xmlns:rdc="d" xmlns:inv="i" state="ok" id="x"><rsp:responsePackItem id="a" state="error"><inv:invoiceResponse state="error"><rdc:importDetails><rdc:detail><rdc:state>error</rdc:state><rdc:note>Chybné IČO.</rdc:note></rdc:detail></rdc:importDetails></inv:invoiceResponse></rsp:responsePackItem></rsp:responsePack>`;
  const parsed = client.parseResponse(resp);
  assert.equal(parsed.items[0].state, 'error');
  assert.equal(client.describeError(parsed.items[0]), 'Chybné IČO.');
});

test('fotka produktu: originál JPEG a zmenšené verze WebP pro srcset', async () => {
  const sharp = require('sharp');
  const images = require('../src/lib/images');
  const helpers = require('../src/lib/view-helpers');
  const src = path.join(dataDir, 'nahrana.png');
  await sharp({ create: { width: 3000, height: 5000, channels: 4, background: { r: 120, g: 20, b: 40, alpha: 0.5 } } }).png().toFile(src);
  const file = await images.storeProductImage(src, 'Test Lahev 1');
  assert.equal(file, 'test-lahev-1.jpg');
  const meta = await sharp(path.join(dataDir, 'uploads', file)).metadata();
  assert.ok(meta.width <= 2160 && meta.height <= 3840, 'originál se vejde do 4K na výšku');
  assert.equal(meta.hasAlpha, false, 'průhlednost se vyplní bílou');
  for (const w of images.SIZES) {
    const m = await sharp(path.join(dataDir, 'uploads', `test-lahev-1-${w}.webp`)).metadata();
    assert.equal(m.width, w);
  }
  const p = { id: 1, image: file };
  assert.equal(helpers.productImage(p, 360), '/uploads/test-lahev-1-360.webp');
  assert.match(helpers.productSrcset(p), /-1440\.webp 1440w$/);
  images.removeProductImage(file);
  assert.equal(fs.existsSync(path.join(dataDir, 'uploads', file)), false);
});
