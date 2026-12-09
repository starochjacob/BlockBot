// Testy obchodních funkcí: slevové kódy, sleva za karton, odhad doručení, platba kartou (Comgate),
// feedy pro srovnávače, hodnocení, hlídací pes a odběr novinek. Běží proti skutečné aplikaci na náhodném portu.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshop-obchod-'));
const GW_PORT = 46000 + Math.floor(Math.random() * 1000);
Object.assign(process.env, {
  DATA_DIR: dataDir,
  ADMIN_PASSWORD: 'admin-heslo-123',
  BASE_URL: 'http://obchod.test',
  COMGATE_SECRET: 'tajne-heslo-brany',
  COMGATE_URL: `http://127.0.0.1:${GW_PORT}`,
  POHODA_URL: '',
  SMTP_HOST: '',
});

const db = require('../src/db');
const { seed } = require('../src/db/seed');
const settings = require('../src/lib/settings');
const pricing = require('../src/lib/pricing');
const coupons = require('../src/lib/coupons');
const delivery = require('../src/lib/delivery');
const alerts = require('../src/lib/stock-alerts');
const auth = require('../src/lib/auth');
const mail = require('../src/lib/mail');
const xml = require('../src/pohoda/xml');
const orders = require('../src/services/orders');
const { startPayment } = require('../src/routes/payment');
const { createApp } = require('../src/server');

db.open();
seed({ quiet: true });

const product = (code) => db.get('SELECT * FROM products WHERE code = ?', [code]);
const UTC = (y, m, d) => Date.UTC(y, m - 1, d);

function createUser(email) {
  const id = Number(
    db.run("INSERT INTO users (email, password_hash, first_name, last_name) VALUES (?, ?, 'Petr', 'Svoboda')", [email, auth.hashPassword('heslo-12345')])
      .lastInsertRowid,
  );
  return db.get('SELECT * FROM users WHERE id = ?', [id]);
}

function addCoupon(code, fields = {}) {
  const c = { kind: 'percent', value: 10, min_total: 0, valid_from: null, valid_to: null, max_uses: null, once_per_email: 0, ...fields };
  db.run('INSERT INTO coupons (code, kind, value, min_total, valid_from, valid_to, max_uses, once_per_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
    code,
    c.kind,
    c.value,
    c.min_total,
    c.valid_from,
    c.valid_to,
    c.max_uses,
    c.once_per_email,
  ]);
}

const contact = (email) => ({
  email,
  first_name: 'Petr',
  last_name: 'Svoboda',
  phone: '777 555 111',
  company: '',
  ico: '',
  dic: '',
  street: 'Nádražní 8',
  city: 'Olomouc',
  zip: '779 00',
  country: 'CZ',
});

// ---------- testovací platební brána a server obchodu ----------

const gateway = { status: 'PENDING', calls: [] };
const gatewayServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const p = Object.fromEntries(new URLSearchParams(body));
    gateway.calls.push({ path: req.url, params: p });
    res.setHeader('Content-Type', 'application/x-www-form-urlencoded');
    if (p.secret !== 'tajne-heslo-brany' || p.merchant !== '471100') return res.end('code=1400&message=Chybny+merchant+nebo+secret');
    if (req.url === '/v1.0/create') {
      return res.end(new URLSearchParams({ code: '0', message: 'OK', transId: 'AB12-CD34-EF56', redirect: 'https://payments.comgate.cz/client/instructions/index?id=AB12-CD34-EF56' }).toString());
    }
    if (req.url === '/v1.0/status') {
      return res.end(new URLSearchParams({ code: '0', message: 'OK', transId: p.transId, status: gateway.status }).toString());
    }
    res.statusCode = 404;
    res.end('code=1309&message=Neznamy+pozadavek');
  });
});

let shop;
let base;
test.before(async () => {
  await new Promise((resolve) => gatewayServer.listen(GW_PORT, '127.0.0.1', resolve));
  shop = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => shop.once('listening', resolve));
  base = `http://127.0.0.1:${shop.address().port}`;
});
test.after(async () => {
  shop.close();
  shop.closeAllConnections?.();
  gatewayServer.close();
  await mail.flush();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

// Prohlížeč s cookies: sezení, přihlášení a CSRF token z formulářů.
function browser() {
  const jar = new Map();
  async function go(url, { method = 'GET', form, headers = {} } = {}) {
    const h = { ...headers };
    if (jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let body;
    if (form) {
      body = new URLSearchParams(form).toString();
      h['content-type'] = 'application/x-www-form-urlencoded';
    }
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /max-age=0/i.test(cookie)) jar.delete(name);
      else jar.set(name, value);
    }
    return res;
  }
  async function csrf(url) {
    const html = await (await go(url)).text();
    const m = html.match(/name="_csrf" value="([^"]+)"/);
    assert.ok(m, `na ${url} chybí CSRF token`);
    return m[1];
  }
  async function post(url, from, form) {
    return go(url, { method: 'POST', form: { _csrf: await csrf(from), ...form } });
  }
  return { go, csrf, post };
}

// ---------- ceny ----------

test('slevový kód: procenta, pevná částka, minimum, platnost, vyčerpání', () => {
  addCoupon('PODZIM10', { value: 10 });
  addCoupon('STOVKA', { kind: 'amount', value: 10000, min_total: 100000 });
  addCoupon('STARY', { valid_to: '2020-01-01' });
  addCoupon('BUDOUCI', { valid_from: '2099-01-01' });
  addCoupon('JEDNOU', { max_uses: 0 });

  const two = [{ product: product('BV-RR23-PS'), quantity: 2 }]; // 2 × 289 Kč
  const calc = pricing.calculate(two, { couponCode: ' podzim 10 ', shippingCode: 'ppl', paymentCode: 'prevod' });
  assert.equal(calc.couponCode, 'PODZIM10', 'kód se srovná na velká písmena bez mezer');
  assert.equal(calc.couponDiscount, 5780);
  assert.equal(calc.goodsAfterCoupon, 57800 - 5780);
  assert.equal(calc.total, Math.round((57800 - 5780 + 12900) / 100) * 100);

  const short = pricing.calculate(two, { couponCode: 'STOVKA' });
  assert.equal(short.couponDiscount, 0);
  assert.match(short.couponError, /od 1000 Kč\. Chybí vám 422 Kč/);

  const four = pricing.calculate([{ product: product('BV-RR23-PS'), quantity: 4 }], { couponCode: 'STOVKA' });
  assert.equal(four.couponDiscount, 10000, 'pevná sleva 100 Kč');

  assert.match(coupons.evaluate('STARY', 50000).error, /skončila/);
  assert.match(coupons.evaluate('BUDOUCI', 50000).error, /zatím neplatí/);
  assert.match(coupons.evaluate('JEDNOU', 50000).error, /vyčerpán/);
  assert.match(coupons.evaluate('NEEXISTUJE', 50000).error, /neznáme/);
  assert.equal(coupons.evaluate('', 50000).error, null, 'prázdný kód není chyba');
});

test('sleva za karton: od 6 lahví 5 % na řádcích, souběh s věrnostní úrovní', () => {
  const rr = product('BV-RR23-PS');
  const five = pricing.calculate([{ product: rr, quantity: 5 }]);
  assert.equal(five.cartonPct, 0);
  assert.equal(five.cartonMissing, 1, 'do kartonu chybí 1 lahev');

  // Karton se skládá z libovolných vín.
  const six = pricing.calculate([
    { product: rr, quantity: 4 },
    { product: product('PR-VAL-BR'), quantity: 2 },
  ]);
  assert.equal(six.cartonPct, 5);
  assert.equal(six.items[0].lineTotal, Math.round(4 * 28900 * 0.95));
  assert.equal(six.items[1].lineTotal, Math.round(2 * 38900 * 0.95));
  assert.equal(six.qtyDiscount, six.itemsTotal - six.goodsAfterTier);
  assert.equal(six.tierDiscount, 0);

  const user = createUser('znalec-karton@example.com');
  db.run('UPDATE users SET total_spent = 600000 WHERE id = ?', [user.id]);
  const both = pricing.calculate([{ product: rr, quantity: 6 }], { user: db.get('SELECT * FROM users WHERE id = ?', [user.id]) });
  assert.equal(both.discountPct, 8, '3 % Znalec + 5 % karton');
  const lineDiscount = 6 * 28900 - Math.round(6 * 28900 * 0.92);
  assert.equal(both.tierDiscount + both.qtyDiscount, lineDiscount);
  assert.equal(both.tierDiscount, Math.round((lineDiscount * 3) / 8));
});

test('objednávka se slevovým kódem: záporný řádek pro POHODU a kód jen jednou na e-mail', () => {
  addCoupon('VITEJ15', { value: 15, once_per_email: 1 });
  const rr = product('BV-RR23-PS');
  const input = {
    cart: { [rr.id]: 2 },
    contact: contact('kupon@example.com'),
    shippingCode: 'ppl',
    paymentCode: 'prevod',
    couponCode: 'vitej15',
  };
  const order = orders.create(input);
  assert.equal(order.coupon_code, 'VITEJ15');
  assert.equal(order.coupon_discount, Math.round(57800 * 0.15));
  assert.equal(order.total, Math.round((57800 - order.coupon_discount + 12900) / 100) * 100);

  const out = xml.orderXml(order, orders.items(order.id), { ...settings.get().pohoda, paymentMethods: settings.get().payment.methods });
  assert.match(out, /Slevový kód VITEJ15/);
  assert.match(out, /<typ:unitPrice>-86\.70<\/typ:unitPrice>/, 'sleva z kódu jako záporná položka');

  assert.throws(
    () => orders.create(input),
    (err) => err instanceof orders.OrderError && err.field === 'coupon' && /už použili/.test(err.message),
  );
  // Jiný zákazník kód použít může.
  assert.equal(orders.create({ ...input, contact: contact('jiny@example.com') }).coupon_code, 'VITEJ15');
});

// ---------- doručení ----------

test('odhad doručení: uzávěrka ve 13 h pražského času, víkend a svátky', () => {
  assert.equal(delivery.easterSunday(2026), UTC(2026, 4, 5));
  const h = delivery.holidays(2026);
  assert.ok(h.has('2026-04-03') && h.has('2026-04-06'), 'Velký pátek a Velikonoční pondělí');
  assert.ok(h.has('2026-12-24') && h.has('2026-10-28'));

  // Pátek 11. 12. 2026 v 10:00 v Praze: odešleme dnes, doručíme v pondělí.
  let e = delivery.estimate({ transitDays: 1, now: new Date('2026-12-11T09:00:00Z') });
  assert.equal(e.shipsToday, true);
  assert.equal(e.deliveryDay, UTC(2026, 12, 14));

  // Pátek ve 14:30: odešleme v pondělí, doručíme v úterý.
  e = delivery.estimate({ transitDays: 1, now: new Date('2026-12-11T13:30:00Z') });
  assert.equal(e.shipsToday, false);
  assert.equal(e.shipDay, UTC(2026, 12, 14));
  assert.equal(e.deliveryDay, UTC(2026, 12, 15));

  // Středa 23. 12. odpoledne: Štědrý den, svátky a neděle – odešleme až v pondělí 28. 12.
  e = delivery.estimate({ transitDays: 1, now: new Date('2026-12-23T14:00:00Z') });
  assert.equal(e.shipDay, UTC(2026, 12, 28));
  assert.equal(e.deliveryDay, UTC(2026, 12, 29));

  // Letní čas: 11:30 UTC je v Praze už 13:30, tedy po uzávěrce.
  assert.equal(delivery.estimate({ now: new Date('2026-07-01T11:30:00Z') }).shipsToday, false);
  assert.equal(delivery.estimate({ now: new Date('2026-07-01T10:30:00Z') }).shipsToday, true);

  const today = UTC(2026, 12, 10);
  assert.equal(delivery.dayLabel(today, today), 'dnes');
  assert.equal(delivery.dayLabel(UTC(2026, 12, 11), today), 'zítra');
  assert.equal(delivery.dayLabel(UTC(2026, 12, 14), today), 'v pondělí 14. 12.');
});

// ---------- platba kartou ----------

test('platba kartou: nabízí se až s nastavenou bránou, stav se vždy ověří dotazem na Comgate', async () => {
  assert.ok(!pricing.paymentMethods('ppl').some((m) => m.code === 'karta'), 'bez ID obchodu se karta nenabízí');
  settings.save('integrations', { comgateMerchant: '471100', comgateTest: true });
  assert.ok(pricing.paymentMethods('ppl').some((m) => m.code === 'karta'));

  const order = orders.create({
    cart: { [product('CV-FR22-PS').id]: 3 },
    contact: contact('karta@example.com'),
    shippingCode: 'ppl',
    paymentCode: 'karta',
  });
  const redirect = await startPayment(order);
  assert.equal(redirect, 'https://payments.comgate.cz/client/instructions/index?id=AB12-CD34-EF56');
  const created = gateway.calls.find((c) => c.path === '/v1.0/create').params;
  assert.equal(created.price, String(order.total), 'cena v haléřích');
  assert.equal(created.curr, 'CZK');
  assert.equal(created.refId, order.number);
  assert.equal(created.prepareOnly, 'true');
  assert.equal(created.test, 'true');
  assert.equal(orders.get(order.id).payment_trans_id, 'AB12-CD34-EF56');

  const notify = (form) =>
    fetch(`${base}/platba/comgate/notifikace`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });

  assert.equal((await notify({ transId: 'NEZNAMA-PLATBA', status: 'PAID' })).status, 404);

  // Notifikace tvrdí PAID, ale brána říká PENDING: věříme bráně.
  gateway.status = 'PENDING';
  let res = await notify({ transId: 'AB12-CD34-EF56', status: 'PAID' });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'code=0&message=OK');
  let o = orders.get(order.id);
  assert.equal(o.payment_state, 'PENDING');
  assert.equal(o.paid_at, null);

  gateway.status = 'PAID';
  res = await notify({ transId: 'AB12-CD34-EF56', status: 'PAID' });
  assert.equal(res.status, 200, 'notifikace projde bez CSRF tokenu');
  o = orders.get(order.id);
  assert.equal(o.status, 'paid');
  assert.ok(o.paid_at);
  assert.ok(o.invoice_number, 'po zaplacení se vystaví faktura');

  // Návrat zákazníka z brány vede na detail objednávky.
  res = await fetch(`${base}/platba/navrat?id=AB12-CD34-EF56&refId=${order.number}`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `/objednavka/${order.number}/${order.access_token}`);

  // Opakovaná notifikace nic nezdvojí.
  assert.equal((await notify({ transId: 'AB12-CD34-EF56' })).status, 200);
  const again = orders.get(order.id);
  assert.equal(again.paid_at, o.paid_at);
  assert.equal(again.invoice_number, o.invoice_number, 'faktura se nevystaví podruhé');
});

// ---------- feedy ----------

test('feedy Heureka, Zboží, Google a sitemap', async () => {
  const active = db.get('SELECT COUNT(*) AS n FROM products WHERE active = 1').n;

  let res = await fetch(`${base}/feed/heureka.xml`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /xml/);
  const heureka = await res.text();
  assert.equal(heureka.match(/<SHOPITEM>/g).length, active);
  assert.match(heureka, /<ITEM_ID>BV-RR23-PS<\/ITEM_ID><PRODUCTNAME>Vinařství Pod Kapličkou Ryzlink rýnský 2023, pozdní sběr<\/PRODUCTNAME>/);
  assert.match(heureka, /<URL>http:\/\/obchod\.test\/vino\/ryzlink-rynsky-2023-pozdni-sber<\/URL>/);
  assert.match(heureka, /<PRICE_VAT>289\.00<\/PRICE_VAT>/);
  assert.match(heureka, /<DELIVERY_ID>ZASILKOVNA<\/DELIVERY_ID><DELIVERY_PRICE>89\.00<\/DELIVERY_PRICE><DELIVERY_PRICE_COD>128\.00<\/DELIVERY_PRICE_COD>/);
  assert.match(heureka, /<PARAM><PARAM_NAME>Objem<\/PARAM_NAME><VAL>0,75 l<\/VAL><\/PARAM>/);
  assert.doesNotMatch(heureka, /<ITEM_ID>SK-RR-BR<\/ITEM_ID>.*<DELIVERY_DATE>/, 'vyprodané víno nemá datum dodání');

  const zbozi = await (await fetch(`${base}/feed/zbozi.xml`)).text();
  assert.match(zbozi, /<SHOP xmlns="http:\/\/www\.zbozi\.cz\/ns\/offer\/1\.0">/);
  assert.equal(zbozi.match(/<SHOPITEM>/g).length, active);

  const google = await (await fetch(`${base}/feed/google.xml`)).text();
  assert.match(google, /<g:id>BV-SA24-PS<\/g:id>/);
  assert.match(google, /<g:price>349\.00 CZK<\/g:price><g:sale_price>319\.00 CZK<\/g:sale_price>/, 'akční cena s původní');
  assert.match(google, /<g:id>SK-RR-BR<\/g:id>.*?<g:availability>out_of_stock<\/g:availability>/);

  const sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
  assert.match(sitemap, /<loc>http:\/\/obchod\.test\/vino\/ryzlink-rynsky-2023-pozdni-sber<\/loc>/);
  assert.match(sitemap, /<loc>http:\/\/obchod\.test\/kategorie\/prosecco-a-sumiva<\/loc>/);

  const robots = await (await fetch(`${base}/robots.txt`)).text();
  assert.match(robots, /Disallow: \/pokladna/);
  assert.match(robots, /Sitemap: http:\/\/obchod\.test\/sitemap\.xml/);
});

// ---------- hodnocení ----------

test('hodnocení: jen přihlášení, ověřenému kupci se zveřejní hned, ostatním po kontrole', async () => {
  const rr = product('BV-RR23-PS');
  const page = `/vino/${rr.slug}`;
  const buyer = createUser('kupec@example.com');
  orders.create({ cart: { [rr.id]: 1 }, contact: contact('kupec@example.com'), shippingCode: 'osobni', paymentCode: 'hotove' });
  createUser('neznamy@example.com');

  const guest = browser();
  let res = await guest.post(`${page}/hodnoceni`, page, { rating: '5', text: 'Bez přihlášení' });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^\/prihlaseni\?zpet=/);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM reviews WHERE product_id = ?', [rr.id]).n, 0);

  const b = browser();
  res = await b.post('/prihlaseni', `/prihlaseni?zpet=${page}`, { email: buyer.email, password: 'heslo-12345' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `${page}#hodnoceni`, 'po přihlášení zpět k hodnocení');
  const fromCheckout = await browser().post('/prihlaseni', '/prihlaseni?zpet=pokladna', { email: 'neznamy@example.com', password: 'heslo-12345' });
  assert.equal(fromCheckout.headers.get('location'), '/pokladna', 'z pokladny zpět do pokladny');

  res = await b.post(`${page}/hodnoceni`, page, { rating: '0', text: 'Bez hvězd' });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM reviews WHERE product_id = ?', [rr.id]).n, 0, 'bez hvězdiček se neuloží');

  await b.post(`${page}/hodnoceni`, page, { rating: '5', text: 'Meruňka a svěží kyselinka, k rybě skvělé.' });
  const review = db.get('SELECT * FROM reviews WHERE product_id = ? AND user_id = ?', [rr.id, buyer.id]);
  assert.equal(review.status, 'published');
  assert.equal(review.verified, 1);
  assert.equal(review.author, 'Petr S.');

  await b.post(`${page}/hodnoceni`, page, { rating: '1', text: 'Podruhé' });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM reviews WHERE user_id = ?', [buyer.id]).n, 1, 'jedno víno hodnotí zákazník jednou');

  const html = await (await guest.go(page)).text();
  assert.match(html, /Meruňka a svěží kyselinka, k rybě skvělé\./);
  assert.match(html, /"ratingValue":\s*"?5/, 'hodnocení ve strukturovaných datech');

  const other = browser();
  await other.post('/prihlaseni', '/prihlaseni', { email: 'neznamy@example.com', password: 'heslo-12345' });
  await other.post(`${page}/hodnoceni`, page, { rating: '4', text: 'Nekoupil jsem tady.' });
  const pending = db.get("SELECT * FROM reviews WHERE text = 'Nekoupil jsem tady.'");
  assert.equal(pending.status, 'pending');
  assert.equal(pending.verified, 0);
  assert.doesNotMatch(await (await guest.go(page)).text(), /Nekoupil jsem tady/, 'neschválené hodnocení se neukazuje');
});

// ---------- hlídací pes a novinky ----------

test('hlídací pes: e-mail odejde jednou, až je víno znovu skladem', async () => {
  const sekt = product('SK-RR-BR');
  assert.equal(sekt.stock, 0);
  const b = browser();
  const res = await b.post(`/vino/${sekt.slug}/hlidat`, `/vino/${sekt.slug}`, { email: 'Hlidac@Example.com' });
  assert.equal(res.status, 302);
  assert.equal(alerts.pending(sekt.id), 1);
  assert.equal(alerts.notify([sekt.id]), 0, 'dokud je vyprodáno, nic neposíláme');

  db.run('UPDATE products SET stock = 12 WHERE id = ?', [sekt.id]);
  assert.equal(alerts.notify([sekt.id]), 1);
  assert.equal(alerts.notify([sekt.id]), 0, 'podruhé už ne');
  assert.equal(alerts.pending(sekt.id), 0);
  await mail.flush();
  const sent = fs.readdirSync(path.join(dataDir, 'outbox')).filter((f) => f.includes('stock-alert'));
  assert.equal(sent.length, 1);
  assert.match(fs.readFileSync(path.join(dataDir, 'outbox', sent[0]), 'utf8'), /hlidac@example\.com/i);
});

test('odběr novinek: uvítací kód na jedno použití, při novém přihlášení se nedává znovu', async () => {
  const b = browser();
  await b.post('/newsletter', '/', { email: 'novinky@example.com', back: '/vina' });
  const sub = db.get("SELECT * FROM newsletter WHERE email = 'novinky@example.com'");
  assert.ok(sub);
  assert.match(sub.coupon_code, /^VITEJTE-[A-Z2-9]{6}$/);
  const coupon = coupons.find(sub.coupon_code);
  assert.equal(coupon.source, 'newsletter');
  assert.equal(coupon.max_uses, 1);
  assert.equal(coupons.evaluate(coupon.code, 50000, { email: 'novinky@example.com' }).discount, 5000, '10 % ze 500 Kč');

  const off = await b.go(`/newsletter/odhlasit/${sub.token}`);
  assert.ok([200, 302].includes(off.status));
  assert.ok(db.get('SELECT unsubscribed_at FROM newsletter WHERE id = ?', [sub.id]).unsubscribed_at);

  await b.post('/newsletter', '/', { email: 'novinky@example.com' });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM coupons WHERE note LIKE '%novinky@example.com%'").n, 1, 'druhý kód nevznikl');
  assert.equal(db.get('SELECT unsubscribed_at FROM newsletter WHERE id = ?', [sub.id]).unsubscribed_at, null);
});
