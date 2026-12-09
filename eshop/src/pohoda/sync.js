// Fronta úloh pro POHODU. Každý doklad (objednávka, faktura) je úloha v tabulce
// pohoda_jobs. Režim mserver: úloha se odešle hned a při chybě se opakuje s rostoucím
// odstupem. Režim file: XML čeká na stažení v administraci a ruční import v POHODĚ.
const fs = require('node:fs');
const path = require('node:path');
const db = require('../db');
const config = require('../config');
const settings = require('../lib/settings');
const xml = require('./xml');
const client = require('./client');

const RETRY_MINUTES = [1, 2, 5, 10, 30, 60, 120, 240];
const TYPE_LABEL = { order: 'Objednávka', invoice: 'Faktura', stock: 'Sklad' };

function cfg() {
  const s = settings.get();
  return { ...s.pohoda, paymentMethods: s.payment.methods, shippingMethods: s.shipping.methods };
}

function orderEvent(orderId, type, message) {
  db.run('INSERT INTO order_events (order_id, type, message) VALUES (?, ?, ?)', [orderId, type, message]);
}

function setOrderState(orderId, type, state, number) {
  const col = type === 'order' ? 'pohoda_order' : 'pohoda_invoice';
  if (number !== undefined) db.run(`UPDATE orders SET ${col}_state = ?, ${col}_number = ?, updated_at = datetime('now') WHERE id = ?`, [state, number, orderId]);
  else db.run(`UPDATE orders SET ${col}_state = ?, updated_at = datetime('now') WHERE id = ?`, [state, orderId]);
}

// XML položky dokladu sestavené z aktuálních dat objednávky.
function itemXml(type, orderId) {
  const c = cfg();
  const order = db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order) throw new Error(`Objednávka ${orderId} neexistuje.`);
  const items = db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);
  if (type === 'order') return { id: `obj-${order.number}`, xml: xml.orderXml(order, items, c), order };
  if (!order.invoice_number) throw new Error(`Objednávka ${order.number} zatím nemá fakturu.`);
  // Fakturu propojíme s objednávkou v POHODĚ jen tehdy, když tam objednávka opravdu je.
  const linked = ['sent', 'exported'].includes(order.pohoda_order_state) && order.pohoda_order_number;
  const forXml = { ...order, pohoda_order_number: linked ? order.pohoda_order_number : null };
  return { id: `fv-${order.invoice_number}`, xml: xml.invoiceXml(forXml, items, c), order };
}

function pack(items, note) {
  const c = cfg();
  return xml.dataPack({
    id: `eshop${Date.now().toString(36)}`,
    ico: config.pohoda.ico || settings.get().shop.ico || '00000000',
    application: c.application || 'E-shop',
    note,
    items,
    encoding: c.encoding,
  });
}

function buildRequest(job) {
  const item = itemXml(job.type, job.order_id);
  return { xmlText: pack([item], `${TYPE_LABEL[job.type]} ${item.order.number}`), order: item.order };
}

function enqueue(type, orderId, { force = false } = {}) {
  const c = cfg();
  if (c.mode === 'off') return null;
  const open = db.get("SELECT * FROM pohoda_jobs WHERE type = ? AND order_id = ? AND status IN ('pending', 'waiting_export')", [type, orderId]);
  if (open) return open.id;
  if (!force && db.get("SELECT 1 FROM pohoda_jobs WHERE type = ? AND order_id = ? AND status IN ('done', 'exported')", [type, orderId])) return null;

  const { lastInsertRowid } = db.run('INSERT INTO pohoda_jobs (type, order_id, status, next_attempt_at) VALUES (?, ?, ?, 0)', [
    type,
    orderId,
    'pending',
  ]);
  setOrderState(orderId, type, 'queued');
  const jobId = Number(lastInsertRowid);
  if (c.mode === 'file') {
    prepareForExport(jobId);
  } else {
    setImmediate(tick);
  }
  return jobId;
}

function prepareForExport(jobId) {
  const job = db.get('SELECT * FROM pohoda_jobs WHERE id = ?', [jobId]);
  try {
    const { xmlText } = buildRequest(job);
    db.run("UPDATE pohoda_jobs SET status = 'waiting_export', request_xml = ?, error = NULL, updated_at = datetime('now') WHERE id = ?", [xmlText, jobId]);
  } catch (err) {
    db.run("UPDATE pohoda_jobs SET status = 'error', error = ?, updated_at = datetime('now') WHERE id = ?", [err.message, jobId]);
    setOrderState(job.order_id, job.type, 'error');
  }
}

async function processJob(job) {
  const c = cfg();
  // Faktura počká, až bude v POHODĚ objednávka (kvůli propojení dokladů).
  if (job.type === 'invoice') {
    const pendingOrder = db.get("SELECT 1 FROM pohoda_jobs WHERE type = 'order' AND order_id = ? AND status = 'pending'", [job.order_id]);
    if (pendingOrder) {
      db.run('UPDATE pohoda_jobs SET next_attempt_at = ? WHERE id = ?', [Date.now() + 30 * 1000, job.id]);
      return;
    }
  }

  let request;
  try {
    request = buildRequest(job);
  } catch (err) {
    db.run("UPDATE pohoda_jobs SET status = 'error', error = ?, updated_at = datetime('now') WHERE id = ?", [err.message, job.id]);
    setOrderState(job.order_id, job.type, 'error');
    return;
  }

  const attempts = job.attempts + 1;
  let responseText = null;
  try {
    responseText = await client.post(xml.encode(request.xmlText, c.encoding));
    const result = client.parseResponse(responseText);
    const item = result.items[0];
    if (!item) throw new Error(result.note || 'POHODA nevrátila výsledek importu.');
    const ok = item.state === 'ok' || item.state === 'warning' || item.responseState === 'ok' || item.responseState === 'warning';
    const duplicate = !ok && /již existuje|duplicit/i.test(client.describeError(item));

    if (ok || duplicate) {
      const number = item.number || (job.type === 'order' ? (c.useEshopOrderNumber ? request.order.number : null) : request.order.invoice_number);
      const warnings = item.messages.filter((m) => m.state === 'warning').map((m) => m.note);
      db.run(
        "UPDATE pohoda_jobs SET status = 'done', attempts = ?, request_xml = ?, response_xml = ?, result = ?, error = NULL, updated_at = datetime('now') WHERE id = ?",
        [attempts, request.xmlText, responseText, JSON.stringify({ number, docId: item.docId, warnings, duplicate }), job.id],
      );
      setOrderState(job.order_id, job.type, 'sent', number);
      orderEvent(
        job.order_id,
        'pohoda',
        `${TYPE_LABEL[job.type]} ${duplicate ? 'už v POHODĚ byla' : 'zapsána do POHODY'}${number ? ` pod číslem ${number}` : ''}${warnings.length ? ` (upozornění: ${warnings.join('; ')})` : ''}.`,
      );
      return;
    }
    throw new Error(client.describeError(item));
  } catch (err) {
    const final = attempts >= RETRY_MINUTES.length;
    const delay = RETRY_MINUTES[Math.min(attempts - 1, RETRY_MINUTES.length - 1)] * 60 * 1000;
    db.run(
      `UPDATE pohoda_jobs SET status = ?, attempts = ?, next_attempt_at = ?, request_xml = ?, response_xml = ?, error = ?, updated_at = datetime('now') WHERE id = ?`,
      [final ? 'error' : 'pending', attempts, Date.now() + delay, request.xmlText, responseText, err.message, job.id],
    );
    if (final) {
      setOrderState(job.order_id, job.type, 'error');
      orderEvent(job.order_id, 'pohoda', `${TYPE_LABEL[job.type]} se nepodařilo zapsat do POHODY: ${err.message}`);
    }
  }
}

// Běhy fronty jdou vždy po sobě (nikdy dva souběžně) – každé volání tick() se zařadí za předchozí.
let chain = Promise.resolve();
async function run() {
  try {
    if (cfg().mode !== 'mserver') return;
    const due = db.all("SELECT * FROM pohoda_jobs WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY id LIMIT 20", [Date.now()]);
    for (const job of due) await processJob(job);
    await maybeSyncStock();
  } catch (err) {
    console.error('[pohoda]', err);
  }
}
function tick() {
  chain = chain.then(run);
  return chain;
}

function retry(jobId) {
  const job = db.get('SELECT * FROM pohoda_jobs WHERE id = ?', [jobId]);
  if (!job) return false;
  if (cfg().mode === 'file') {
    prepareForExport(jobId);
    return true;
  }
  db.run("UPDATE pohoda_jobs SET status = 'pending', attempts = 0, next_attempt_at = 0, updated_at = datetime('now') WHERE id = ?", [jobId]);
  if (job.order_id) setOrderState(job.order_id, job.type, 'queued');
  setImmediate(tick);
  return true;
}

// Ruční import: všechny čekající doklady v jednom souboru (objednávky před fakturami).
function exportPending() {
  const jobs = db.all("SELECT * FROM pohoda_jobs WHERE status = 'waiting_export' ORDER BY CASE type WHEN 'order' THEN 0 ELSE 1 END, id");
  if (!jobs.length) return null;
  const c = cfg();
  const items = [];
  db.tx(() => {
    // Objednávky nejdřív označit jako exportované, aby se na ně faktury v témže souboru mohly odkázat.
    for (const job of jobs.filter((j) => j.type === 'order')) {
      const order = db.get('SELECT number FROM orders WHERE id = ?', [job.order_id]);
      setOrderState(job.order_id, 'order', 'exported', c.useEshopOrderNumber ? order.number : null);
    }
    for (const job of jobs) {
      const item = itemXml(job.type, job.order_id);
      items.push(item);
      db.run("UPDATE pohoda_jobs SET status = 'exported', request_xml = ?, updated_at = datetime('now') WHERE id = ?", [pack([item], item.id), job.id]);
      if (job.type === 'invoice') setOrderState(job.order_id, 'invoice', 'exported', item.order.invoice_number);
      orderEvent(job.order_id, 'pohoda', `${TYPE_LABEL[job.type]} vyexportována do XML pro ruční import do POHODY.`);
    }
  });
  const content = pack(items, `Export z e-shopu (${items.length} dokladů)`);
  const filename = `pohoda-import-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.xml`;
  fs.writeFileSync(path.join(config.pohodaExportDir, filename), xml.encode(content, c.encoding));
  return { filename, buffer: xml.encode(content, c.encoding), count: items.length };
}

// Synchronizace skladových zásob (a volitelně cen) z POHODY do e-shopu.
let lastStockSync = 0;
async function maybeSyncStock() {
  const c = cfg();
  if (!c.stockSync || c.mode !== 'mserver') return;
  if (Date.now() - lastStockSync < Math.max(5, Number(c.stockSyncMinutes) || 30) * 60 * 1000) return;
  lastStockSync = Date.now();
  await syncStock().catch(() => {});
}

async function syncStock() {
  const c = cfg();
  const requestXml = pack([{ id: 'zasoby', xml: xml.listStockRequestXml(c) }], 'Seznam zásob pro e-shop');
  const { lastInsertRowid } = db.run("INSERT INTO pohoda_jobs (type, status, attempts, request_xml) VALUES ('stock', 'pending', 1, ?)", [requestXml]);
  const jobId = Number(lastInsertRowid);
  try {
    const text = await client.post(xml.encode(requestXml, c.encoding));
    const stock = client.parseStock(text);
    let updated = 0;
    const products = db.all('SELECT id, code, price, vat_rate FROM products');
    const byCode = new Map(stock.map((s) => [s.code.toUpperCase(), s]));
    db.tx(() => {
      for (const p of products) {
        const s = byCode.get(p.code.toUpperCase());
        if (!s) continue;
        let price = p.price;
        if (c.syncPrices && s.sellingPrice) {
          const gross = s.sellingPayVAT === false ? s.sellingPrice * (1 + p.vat_rate / 100) : s.sellingPrice;
          price = Math.round(gross * 100);
        }
        db.run("UPDATE products SET stock = ?, price = ?, updated_at = datetime('now') WHERE id = ?", [s.available, price, p.id]);
        updated++;
      }
    });
    const missing = products.filter((p) => !byCode.has(p.code.toUpperCase())).map((p) => p.code);
    // Vína, která se naskladnila, pošlou čekajícím zákazníkům e-mail „znovu skladem“.
    const alertsSent = require('../lib/stock-alerts').notify();
    const result = { updated, pohodaItems: stock.length, missing, alertsSent };
    db.run("UPDATE pohoda_jobs SET status = 'done', response_xml = ?, result = ?, updated_at = datetime('now') WHERE id = ?", [
      text.slice(0, 200000),
      JSON.stringify(result),
      jobId,
    ]);
    return result;
  } catch (err) {
    db.run("UPDATE pohoda_jobs SET status = 'error', error = ?, updated_at = datetime('now') WHERE id = ?", [err.message, jobId]);
    throw err;
  }
}

let timer = null;
function start() {
  if (timer) return;
  timer = setInterval(tick, 20 * 1000);
  timer.unref();
  setImmediate(tick);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { enqueue, retry, tick, exportPending, syncStock, start, stop, buildRequest, TYPE_LABEL };
