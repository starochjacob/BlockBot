// Klient pro POHODA mServer (HTTP server POHODY pro XML komunikaci).
// mServer přijímá dataPack metodou POST na /xml, autorizace hlavičkou
// STW-Authorization: Basic base64(uživatel:heslo) – účet uživatele POHODY.
const { XMLParser } = require('fast-xml-parser');
const config = require('../config');
const xml = require('./xml');

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  isArray: (name) => ['responsePackItem', 'detail', 'stock'].includes(name),
});

function isConfigured() {
  return Boolean(config.pohoda.url && config.pohoda.user && config.pohoda.ico);
}

function authHeader() {
  return `Basic ${Buffer.from(`${config.pohoda.user}:${config.pohoda.password}`).toString('base64')}`;
}

async function post(body) {
  if (!isConfigured()) throw new Error('POHODA mServer není nastaven (POHODA_URL, POHODA_USER, POHODA_ICO v .env).');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.pohoda.timeoutMs);
  try {
    const res = await fetch(`${config.pohoda.url}/xml`, {
      method: 'POST',
      headers: {
        'STW-Authorization': authHeader(),
        'Content-Type': 'text/xml',
        'STW-Application': 'Eshop',
      },
      body,
      signal: controller.signal,
    });
    const buffer = Buffer.from(await res.arrayBuffer());
    const text = xml.decode(buffer);
    if (res.status === 401) throw new Error('mServer odmítl přihlášení (401) – zkontrolujte POHODA_USER a POHODA_PASSWORD.');
    if (!res.ok) throw new Error(`mServer vrátil HTTP ${res.status}: ${text.slice(0, 300)}`);
    return text;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`mServer neodpověděl do ${Math.round(config.pohoda.timeoutMs / 1000)} s.`);
    if (err.cause?.code === 'ECONNREFUSED') throw new Error(`mServer na ${config.pohoda.url} neběží nebo není dostupný (ECONNREFUSED).`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Stav mServeru (GET /status) – pro tlačítko „Otestovat spojení“.
async function status() {
  if (!isConfigured()) return { ok: false, message: 'Chybí POHODA_URL, POHODA_USER nebo POHODA_ICO v .env.' };
  try {
    const res = await fetch(`${config.pohoda.url}/status`, {
      headers: { 'STW-Authorization': authHeader() },
      signal: AbortSignal.timeout(10000),
    });
    const text = xml.decode(Buffer.from(await res.arrayBuffer()));
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
    const parsed = parser.parse(text);
    const st = parsed?.mServer?.status || parsed?.status || 'odpovídá';
    const company = parsed?.mServer?.company || parsed?.mServer?.name || '';
    return { ok: true, message: `mServer ${typeof st === 'string' ? st : 'odpovídá'}${company ? ` (${company})` : ''}` };
  } catch (err) {
    return { ok: false, message: err.cause?.code === 'ECONNREFUSED' ? 'Spojení odmítnuto – běží mServer?' : err.message };
  }
}

/**
 * Rozbor odpovědi responsePack. Vrací položky ve tvaru
 * { id, state, number, docId, messages: [{state, note}] }
 */
function parseResponse(text) {
  const parsed = parser.parse(text);
  const pack = parsed?.responsePack;
  if (!pack) throw new Error('Neočekávaná odpověď POHODY (chybí responsePack).');
  const items = (pack.responsePackItem || []).map((item) => {
    const responseKey = Object.keys(item).find((k) => !k.startsWith('@_') && /Response$|^listStock$/.test(k));
    const response = responseKey ? item[responseKey] : null;
    const produced = response?.producedDetails || {};
    const details = response?.importDetails?.detail || [];
    const messages = details.map((d) => ({ state: d.state, note: d.note || d.message || '', xpath: d.XPath || '' }));
    return {
      id: item['@_id'],
      state: item['@_state'] || response?.['@_state'],
      note: item['@_note'] || '',
      responseState: response?.['@_state'],
      number: produced.number ? String(produced.number) : null,
      docId: produced.id ? String(produced.id) : null,
      messages,
      raw: response,
    };
  });
  return { state: pack['@_state'], note: pack['@_note'] || '', items };
}

function describeError(item) {
  const errors = item.messages.filter((m) => m.state === 'error').map((m) => m.note);
  if (errors.length) return errors.join(' | ');
  return item.note || `POHODA vrátila stav ${item.state}`;
}

// Zásoby z odpovědi listStock -> [{ code, count, available, sellingPrice, sellingPayVAT, name }]
function parseStock(text) {
  const parsed = parser.parse(text);
  const pack = parsed?.responsePack;
  if (!pack) throw new Error('Neočekávaná odpověď POHODY (chybí responsePack).');
  if (pack['@_state'] === 'error') throw new Error(pack['@_note'] || 'POHODA odmítla dotaz na zásoby.');
  const out = [];
  for (const item of pack.responsePackItem || []) {
    if (item['@_state'] === 'error') throw new Error(item['@_note'] || 'POHODA odmítla dotaz na zásoby.');
    for (const stock of item.listStock?.stock || []) {
      const h = stock.stockHeader || {};
      const price = h.sellingPrice;
      const priceValue = typeof price === 'object' ? price['#text'] : price;
      const payVAT = typeof price === 'object' ? price['@_payVAT'] : undefined;
      const count = Number(h.count || 0);
      const reserved = Number(h.countReceivedOrders || 0);
      out.push({
        code: h.code ? String(h.code) : '',
        name: h.name || '',
        count,
        available: Math.max(0, Math.floor(count - reserved)),
        sellingPrice: priceValue !== undefined && priceValue !== '' ? Number(priceValue) : null,
        sellingPayVAT: payVAT === undefined ? null : String(payVAT) === 'true',
        rateVAT: h.sellingRateVAT || null,
      });
    }
  }
  return out;
}

module.exports = { isConfigured, post, status, parseResponse, describeError, parseStock };
