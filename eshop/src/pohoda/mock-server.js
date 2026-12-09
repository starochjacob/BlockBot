// Testovací náhrada POHODA mServeru – pro vývoj a testy bez POHODY.
// Kontroluje autorizaci, pořadí prvků podle XSD a duplicitní čísla dokladů,
// odpovídá ve formátu responsePack (Windows-1250) jako skutečný mServer.
//
// Spuštění: npm run pohoda:mock   (port 4444, uživatel "eshop", heslo "eshop")
const http = require('node:http');
const { XMLParser } = require('fast-xml-parser');
const xml = require('./xml');

// Pořadí prvků dle XSD (shodné s order.xsd / invoice.xsd / type.xsd verze 2.0).
const ORDER = {
  orderHeader: ['extId', 'orderType', 'number', 'numberOrder', 'date', 'dateDelivery', 'dateFrom', 'dateTo', 'text', 'partnerIdentity', 'myIdentity', 'paymentType', 'priceLevel', 'isExecuted', 'isReserved', 'centre', 'activity', 'contract', 'regVATinEU', 'MOSS', 'evidentiaryResourcesMOSS', 'accountingPeriodMOSS', 'note', 'carrier', 'intNote', 'markRecord'],
  orderItem: ['text', 'quantity', 'delivered', 'unit', 'coefficient', 'payVAT', 'rateVAT', 'percentVAT', 'discountPercentage', 'homeCurrency', 'foreignCurrency', 'typeServiceMOSS', 'note', 'code', 'stockItem', 'centre', 'activity', 'contract', 'PDP'],
  invoiceHeader: ['extId', 'invoiceType', 'number', 'symVar', 'originalDocument', 'originalDocumentNumber', 'symPar', 'date', 'dateTax', 'dateAccounting', 'dateKHDPH', 'dateDue', 'dateApplicationVAT', 'dateDelivery', 'accounting', 'classificationVAT', 'classificationKVDPH', 'numberKHDPH', 'text', 'partnerIdentity', 'myIdentity', 'order', 'numberOrder', 'dateOrder', 'paymentType', 'priceLevel', 'account', 'symConst', 'symSpec', 'paymentAccount', 'paymentTerminal', 'centre', 'activity', 'contract', 'regVATinEU', 'MOSS', 'evidentiaryResourcesMOSS', 'accountingPeriodMOSS', 'dateTaxOriginalDocumentMOSS', 'correctionMOSS', 'carrier', 'note', 'intNote'],
  invoiceItem: ['text', 'quantity', 'unit', 'coefficient', 'payVAT', 'rateVAT', 'percentVAT', 'discountPercentage', 'homeCurrency', 'foreignCurrency', 'typeServiceMOSS', 'note', 'code', 'guarantee', 'guaranteeType', 'stockItem', 'accounting', 'classificationVAT', 'classificationKVDPH', 'centre', 'activity', 'contract', 'expirationDate', 'PDP', 'recyclingContrib'],
  address: ['company', 'division', 'name', 'city', 'street', 'zip', 'ico', 'dic', 'VATPayerType', 'icDph', 'country', 'phone', 'mobilPhone', 'fax', 'email'],
  shipToAddress: ['company', 'division', 'name', 'city', 'street', 'zip', 'country', 'phone', 'email', 'defaultShipAddress'],
  order: ['links', 'orderHeader', 'orderDetail', 'orderSummary'],
  invoice: ['links', 'invoiceHeader', 'invoiceDetail', 'invoiceSummary'],
  orderSummary: ['roundingDocument', 'roundingVAT', 'homeCurrency', 'foreignCurrency'],
  invoiceSummary: ['roundingDocument', 'roundingVAT', 'homeCurrency', 'foreignCurrency'],
  // ord:stockItem / inv:stockItem (vnořený typ:stockItem má stejný název, proto klíč s rodičem)
  'orderItem/stockItem': ['store', 'stockItem', 'insertAttachStock', 'applyUserSettingsFilterOnTheStore', 'serialNumber'],
  'invoiceItem/stockItem': ['store', 'stockItem', 'insertAttachStock', 'applyUserSettingsFilterOnTheStore', 'serialNumber'],
};
const ALLOWED_PAYMENT_TYPES = ['draft', 'cash', 'postal', 'delivery', 'creditcard', 'advance', 'encashment', 'cheque', 'compensation'];

const ordered = new XMLParser({ preserveOrder: true, ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false });
const plain = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, isArray: (n) => ['dataPackItem', 'orderItem', 'invoiceItem'].includes(n) });

const tagOf = (node) => Object.keys(node).find((k) => k !== ':@' && k !== '#text');

// Projde strom a ověří pořadí potomků u prvků, které známe.
function checkOrder(nodes, problems, trail = '', parent = '') {
  for (const node of nodes) {
    const tag = tagOf(node);
    if (!tag) continue;
    const children = node[tag];
    if (!Array.isArray(children)) continue;
    const expected = ORDER[`${parent}/${tag}`] || (tag === 'stockItem' ? null : ORDER[tag]);
    if (expected) {
      let last = -1;
      for (const child of children) {
        const ct = tagOf(child);
        if (!ct) continue;
        const idx = expected.indexOf(ct);
        if (idx === -1) problems.push(`${trail}/${tag}: neznámý prvek <${ct}>`);
        else if (idx < last) problems.push(`${trail}/${tag}: prvek <${ct}> je ve špatném pořadí`);
        else last = idx;
      }
    }
    checkOrder(children, problems, `${trail}/${tag}`, tag);
  }
}

function createMockServer({ user = 'eshop', password = 'eshop', ico = '12345678', stock = [] } = {}) {
  const numbers = { receivedOrder: new Set(), issuedInvoice: new Set() };
  const received = [];
  let seq = { order: 0, invoice: 0 };

  function respondItem(item) {
    const id = item['@_id'];
    if (item.order) {
      const header = item.order.orderHeader || {};
      const requested = header.number?.numberRequested?.['#text'] ?? header.number?.numberRequested;
      if (!item.order.orderDetail?.orderItem?.length) return error(id, 'order', 'Doklad neobsahuje žádné položky.');
      if (!header.partnerIdentity?.address?.name && !header.partnerIdentity?.address?.company) return error(id, 'order', 'Chybí jméno nebo firma odběratele.');
      const pt = header.paymentType?.paymentType;
      if (pt && !ALLOWED_PAYMENT_TYPES.includes(pt)) return error(id, 'order', `Neplatný typ úhrady ${pt}.`);
      const number = requested || `26OP${String(++seq.order).padStart(4, '0')}`;
      if (numbers.receivedOrder.has(String(number))) return error(id, 'order', `Doklad s číslem ${number} již existuje.`);
      numbers.receivedOrder.add(String(number));
      return ok(id, 'order', number, 1000 + numbers.receivedOrder.size);
    }
    if (item.invoice) {
      const header = item.invoice.invoiceHeader || {};
      const requested = header.number?.numberRequested?.['#text'] ?? header.number?.numberRequested;
      if (!item.invoice.invoiceDetail?.invoiceItem?.length) return error(id, 'invoice', 'Doklad neobsahuje žádné položky.');
      const link = item.invoice.links?.link?.sourceDocument?.number;
      if (link && !numbers.receivedOrder.has(String(link))) return error(id, 'invoice', `Zdrojový doklad ${link} nebyl nalezen.`);
      const number = requested || `26FV${String(++seq.invoice).padStart(4, '0')}`;
      if (numbers.issuedInvoice.has(String(number))) return error(id, 'invoice', `Doklad s číslem ${number} již existuje.`);
      numbers.issuedInvoice.add(String(number));
      return ok(id, 'invoice', number, 5000 + numbers.issuedInvoice.size);
    }
    if (item.listStockRequest) {
      const rows = stock
        .map(
          (s, i) =>
            `<lStk:stock version="2.0"><stk:stockHeader><stk:id>${i + 1}</stk:id><stk:stockType>card</stk:stockType><stk:code>${xml.esc(s.code)}</stk:code><stk:name>${xml.esc(s.name)}</stk:name><stk:count>${s.count}</stk:count><stk:countReceivedOrders>${s.reserved || 0}</stk:countReceivedOrders><stk:sellingPrice payVAT="true">${s.price}</stk:sellingPrice></stk:stockHeader></lStk:stock>`,
        )
        .join('');
      return `<rsp:responsePackItem version="2.0" id="${xml.esc(id)}" state="ok"><lStk:listStock version="2.0" dateTimeStamp="${new Date().toISOString().slice(0, 19)}" state="ok">${rows}</lStk:listStock></rsp:responsePackItem>`;
    }
    return `<rsp:responsePackItem version="2.0" id="${xml.esc(id)}" state="error" note="Nepodporovaná agenda."/>`;
  }

  function ok(id, kind, number, docId) {
    return `<rsp:responsePackItem version="2.0" id="${xml.esc(id)}" state="ok"><${kind === 'order' ? 'ord:orderResponse' : 'inv:invoiceResponse'} version="2.0" state="ok"><rdc:producedDetails><rdc:id>${docId}</rdc:id><rdc:number>${xml.esc(number)}</rdc:number><rdc:actionType>add</rdc:actionType></rdc:producedDetails><rdc:importDetails/></${kind === 'order' ? 'ord:orderResponse' : 'inv:invoiceResponse'}></rsp:responsePackItem>`;
  }

  function error(id, kind, message) {
    const tag = kind === 'order' ? 'ord:orderResponse' : 'inv:invoiceResponse';
    return `<rsp:responsePackItem version="2.0" id="${xml.esc(id)}" state="error"><${tag} version="2.0" state="error"><rdc:importDetails><rdc:detail><rdc:state>error</rdc:state><rdc:errno>101</rdc:errno><rdc:note>${xml.esc(message)}</rdc:note></rdc:detail></rdc:importDetails></${tag}></rsp:responsePackItem>`;
  }

  function wrap(packId, state, body, note = '') {
    return xml.encodeWindows1250(
      `<?xml version="1.0" encoding="Windows-1250"?>\n<rsp:responsePack version="2.0" id="${xml.esc(packId)}" state="${state}" programVersion="mock" ico="${ico}" application="mock" note="${xml.esc(note)}" xmlns:rsp="http://www.stormware.cz/schema/version_2/response.xsd" xmlns:rdc="http://www.stormware.cz/schema/version_2/documentresponse.xsd" xmlns:ord="http://www.stormware.cz/schema/version_2/order.xsd" xmlns:inv="http://www.stormware.cz/schema/version_2/invoice.xsd" xmlns:lStk="http://www.stormware.cz/schema/version_2/list_stock.xsd" xmlns:stk="http://www.stormware.cz/schema/version_2/stock.xsd">${body}</rsp:responsePack>`,
    );
  }

  const server = http.createServer((req, res) => {
    const expected = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
    if (req.headers['stw-authorization'] !== expected) {
      res.writeHead(401, { 'Content-Type': 'text/plain' });
      return res.end('Unauthorized');
    }
    if (req.method === 'GET' && req.url === '/status') {
      res.writeHead(200, { 'Content-Type': 'text/xml' });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?><mServer><name>Mock mServer</name><status>idle</status><company>Testovací účetní jednotka</company></mServer>`);
    }
    if (req.method !== 'POST' || req.url !== '/xml') {
      res.writeHead(404);
      return res.end();
    }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const buffer = Buffer.concat(chunks);
      const text = xml.decode(buffer);
      received.push(text);
      res.writeHead(200, { 'Content-Type': 'text/xml; charset=Windows-1250' });
      let packId = 'unknown';
      try {
        const problems = [];
        checkOrder(ordered.parse(text), problems);
        const doc = plain.parse(text);
        const packNode = doc.dataPack;
        packId = packNode?.['@_id'] || packId;
        if (!packNode) return res.end(wrap(packId, 'error', '', 'Chybí dat:dataPack.'));
        if (packNode['@_ico'] !== ico) return res.end(wrap(packId, 'error', '', `IČO ${packNode['@_ico']} neodpovídá otevřené účetní jednotce.`));
        if (problems.length) return res.end(wrap(packId, 'error', '', `XML neodpovídá schématu: ${problems.join('; ')}`));
        const items = packNode.dataPackItem || [];
        const body = items.map(respondItem).join('');
        const anyError = body.includes('state="error"');
        res.end(wrap(packId, anyError ? 'warning' : 'ok', body));
      } catch (err) {
        res.end(wrap(packId, 'error', '', `Nelze načíst XML: ${err.message}`));
      }
    });
  });

  return { server, received, numbers };
}

if (require.main === module) {
  const { PRODUCTS } = require('../db/seed');
  const port = Number(process.env.MOCK_PORT || 4444);
  const stock = PRODUCTS.map((p) => ({ code: p.code, name: p.name, count: Math.max(0, p.stock - 3), reserved: 1, price: p.price }));
  const { server } = createMockServer({ ico: process.env.POHODA_ICO || '12345678', stock });
  server.listen(port, () => {
    console.log(`Testovací POHODA mServer běží na http://localhost:${port}`);
    console.log('Do .env:  POHODA_URL=http://localhost:' + port + '  POHODA_USER=eshop  POHODA_PASSWORD=eshop  POHODA_ICO=' + (process.env.POHODA_ICO || '12345678'));
  });
}

module.exports = { createMockServer, ORDER };
