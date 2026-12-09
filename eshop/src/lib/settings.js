// Nastavení obchodu upravitelné v administraci. Výchozí hodnoty níže,
// uložené změny v tabulce settings (JSON po sekcích).
const db = require('../db');

const DEFAULTS = {
  shop: {
    name: 'Vinotéka Sklípek',
    tagline: 'Moravská vína a prosecco',
    email: 'obchod@example.com',
    phone: '+420 000 000 000',
    companyName: 'Vaše firma s.r.o.',
    street: 'Ulice 1',
    city: 'Město',
    zip: '000 00',
    country: 'Česká republika',
    ico: '',
    dic: '',
    registry: '',
    bankAccount: '', // např. 123456789/0800 (zobrazí se zákazníkovi)
    iban: '', // pro QR platbu, např. CZ65 0800 0000 1920 0014 5399
    vatPayer: true,
    invoiceDueDays: 14,
    orderSeries: '11', // číslo objednávky = RR + řada + pořadí (např. 261100001)
    invoiceSeries: '21', // číslo faktury  = RR + řada + pořadí (např. 262100001)
    autoInvoice: true, // vystavit fakturu, jakmile je objednávka zaplacená nebo odeslaná
    pickupAddress: 'Vinotéka, Ulice 1, Město – po–pá 10–18 h',
    hours: 'po–pá 9–17 h', // kdy zvedáte telefon (zobrazí se v hlavičce a patičce)
  },
  shipping: {
    freeFrom: 200000, // doprava zdarma od 2 000 Kč (u metod s freeEligible)
    methods: [
      {
        code: 'zasilkovna',
        label: 'Zásilkovna – výdejní místo',
        description: 'Doručení na vybrané výdejní místo obvykle do 2 pracovních dnů.',
        price: 8900,
        transitDays: 1,
        freeEligible: true,
        needsPickupPoint: true,
        needsAddress: false,
        pohodaCarrier: '',
        active: true,
      },
      {
        code: 'ppl',
        label: 'PPL – doručení na adresu',
        description: 'Kurýr doručí zásilku na vaši adresu, lahve balíme do bezpečných krabic.',
        price: 12900,
        transitDays: 1,
        freeEligible: true,
        needsPickupPoint: false,
        needsAddress: true,
        pohodaCarrier: '',
        active: true,
      },
      {
        code: 'osobni',
        label: 'Osobní odběr ve vinotéce',
        description: 'Připravíme do druhého pracovního dne, ozveme se e-mailem.',
        price: 0,
        transitDays: 0,
        freeEligible: false,
        needsPickupPoint: false,
        needsAddress: false,
        pohodaCarrier: '',
        active: true,
      },
    ],
  },
  payment: {
    methods: [
      {
        code: 'karta',
        label: 'Kartou online',
        description: 'Visa, Mastercard, Apple Pay nebo Google Pay. Zaplatíte hned po odeslání objednávky přes zabezpečenou bránu Comgate.',
        price: 0,
        gateway: 'comgate', // nabízí se jen tehdy, když je brána nastavená (Administrace → Nastavení)
        pohodaType: 'creditcard',
        pohodaIds: '',
        allowedShipping: ['zasilkovna', 'ppl', 'osobni'],
        active: true,
      },
      {
        code: 'prevod',
        label: 'Bankovní převod',
        description: 'Po odeslání objednávky dostanete platební údaje a QR kód pro mobilní bankovnictví.',
        price: 0,
        pohodaType: 'draft',
        pohodaIds: '',
        allowedShipping: ['zasilkovna', 'ppl', 'osobni'],
        active: true,
      },
      {
        code: 'dobirka',
        label: 'Dobírka',
        description: 'Zaplatíte při převzetí zásilky.',
        price: 3900,
        pohodaType: 'delivery',
        pohodaIds: '',
        allowedShipping: ['zasilkovna', 'ppl'],
        active: true,
      },
      {
        code: 'hotove',
        label: 'Hotově nebo kartou při převzetí',
        description: 'Platíte až ve vinotéce.',
        price: 0,
        pohodaType: 'cash',
        pohodaIds: '',
        allowedShipping: ['osobni'],
        active: true,
      },
    ],
  },
  sales: {
    cartonQty: 6, // množstevní sleva od tohoto počtu lahví v košíku (0 = vypnuto)
    cartonDiscountPct: 5,
    cutoffHour: 13, // objednávky do této hodiny v pracovní den odešleme ještě ten den
    newsletterCoupon: true, // za přihlášení k odběru novinek pošleme slevový kód
    newsletterKind: 'percent', // percent | amount
    newsletterValue: 10, // 10 % (u amount v Kč)
    newsletterMinTotal: 0, // minimální nákup v Kč
    newsletterValidDays: 60,
    reviewsAutoPublishVerified: true, // hodnocení od zákazníků, kteří víno koupili, zveřejnit hned
  },
  integrations: {
    packetaApiKey: '', // klíč pro widget výdejních míst Zásilkovny (client.packeta.com → Klientská podpora)
    comgateMerchant: '', // ID obchodu v Comgate; tajný klíč patří do .env (COMGATE_SECRET)
    comgateTest: true, // testovací režim brány
    heurekaCategory: 'Heureka.cz | Jídlo a nápoje | Alkoholické nápoje | Víno',
  },
  loyalty: {
    enabled: true,
    czkPerPoint: 10, // 1 bod za každých 10 Kč utracených za zboží
    pointValue: 100, // hodnota 1 bodu při uplatnění v haléřích (100 = 1 Kč)
    signupBonus: 100,
    minRedeem: 100, // minimum bodů pro uplatnění
    maxRedeemPct: 30, // body pokryjí nejvýše 30 % ceny zboží
    creditOn: 'completed', // body se připíší při stavu shipped | completed
    tiers: [
      { code: 'ochutnavac', name: 'Ochutnávač', minSpent: 0, discountPct: 0, pointsMultiplier: 1 },
      { code: 'znalec', name: 'Znalec', minSpent: 500000, discountPct: 3, pointsMultiplier: 1 },
      { code: 'sberatel', name: 'Sběratel', minSpent: 1500000, discountPct: 5, pointsMultiplier: 1.25 },
      { code: 'sommelier', name: 'Sommelier', minSpent: 4000000, discountPct: 8, pointsMultiplier: 1.5 },
    ],
  },
  pohoda: {
    mode: 'off', // off | mserver (automaticky přes mServer) | file (XML k ručnímu importu)
    autoSendOrders: true,
    autoSendInvoices: true,
    useEshopOrderNumber: true, // číslo objednávky z e-shopu použít i v POHODĚ (numberRequested)
    reserveStock: true, // rezervovat zásoby u objednávky přijaté
    linkStock: true, // párovat položky se skladovými zásobami podle kódu
    store: '', // zkratka skladu v POHODĚ (prázdné = výchozí)
    stockSync: false,
    stockSyncMinutes: 30,
    syncPrices: false,
    encoding: 'windows-1250', // windows-1250 | utf-8
    classificationVAT: 'UD', // členění DPH (UD = tuzemské plnění)
    accounting: '', // předkontace, např. 3Fv
    bankAccountIds: '', // zkratka bankovního účtu v POHODĚ
    centre: '', // středisko
    application: 'E-shop',
  },
};

let cache = null;

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function merge(base, over) {
  if (!isObject(base) || !isObject(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObject(base[k]) && isObject(v) ? merge(base[k], v) : v;
  return out;
}

function load() {
  const rows = db.all('SELECT key, value FROM settings');
  let s = structuredClone(DEFAULTS);
  for (const row of rows) {
    try {
      s[row.key] = merge(s[row.key] || {}, JSON.parse(row.value));
    } catch {
      /* poškozená hodnota – ponechat výchozí */
    }
  }
  // Uložené seznamy doprav a plateb doplníme o nové výchozí způsoby a chybějící vlastnosti.
  for (const section of ['shipping', 'payment']) {
    const defaults = DEFAULTS[section].methods;
    const saved = s[section].methods.map((m) => ({ ...(defaults.find((d) => d.code === m.code) || {}), ...m }));
    for (const d of defaults) if (!saved.some((m) => m.code === d.code)) saved.splice(defaults.indexOf(d), 0, structuredClone(d));
    s[section].methods = saved;
  }
  return s;
}

function get() {
  if (!cache) cache = load();
  return cache;
}

function save(section, value) {
  if (!(section in DEFAULTS)) throw new Error(`Neznámá sekce nastavení: ${section}`);
  const merged = merge(get()[section], value);
  db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
    section,
    JSON.stringify(merged),
  ]);
  cache = null;
  return get();
}

function reset() {
  cache = null;
}

module.exports = { DEFAULTS, get, save, reset };
