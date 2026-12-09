// Feedy pro srovnávače (Heureka, Zboží.cz, Google Merchant), sitemap.xml a robots.txt.
// Adresy feedů zadejte v administraci srovnávačů; obnovují se při každém stažení.
const express = require('express');
const db = require('../db');
const config = require('../config');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const helpers = require('../lib/view-helpers');

const router = express.Router();

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const tag = (name, value) => (value === '' || value == null ? '' : `<${name}>${esc(value)}</${name}>`);
const price = (h) => (h / 100).toFixed(2);

function products() {
  return db.all(
    `SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.active = 1 ORDER BY p.id`,
  );
}

function shared() {
  const s = settings.get();
  const ship = s.shipping.methods.filter((m) => m.active && m.code !== 'osobni');
  const cod = s.payment.methods.find((m) => m.active && m.code === 'dobirka');
  // Pracovní dny do expedice pro zboží skladem (0 = dnes).
  const e = delivery.estimate({ transitDays: 0 });
  const shipDays = Math.max(0, Math.round((e.shipDay - e.today) / 86400000));
  return { s, ship, cod, shipDays };
}

// Srovnávače chtějí JPEG nebo PNG (WebP zatím všechny neberou), proto posíláme originál fotky.
const absImage = (p) => `${config.baseUrl}${helpers.productZoom(p) || helpers.productImage(p)}`;
const url = (p) => `${config.baseUrl}/vino/${p.slug}`;
const params = (p) =>
  [
    ['Odrůda', p.variety],
    ['Ročník', p.vintage],
    ['Sladkost', p.sweetness],
    ['Přívlastek', p.quality],
    ['Objem', p.volume_ml ? `${(p.volume_ml / 1000).toLocaleString('cs-CZ')} l` : ''],
    ['Alkohol', p.alcohol ? `${String(p.alcohol).replace('.', ',')} %` : ''],
    ['Země původu', p.country],
    ['Vinařská oblast', p.region],
  ].filter(([, v]) => v !== '' && v != null);

const HEUREKA_CARRIERS = { zasilkovna: 'ZASILKOVNA', ppl: 'PPL' };

router.get('/feed/heureka.xml', (req, res) => {
  const { s, ship, cod, shipDays } = shared();
  const items = products().map((p) => {
    const deliveries = ship
      .filter((m) => HEUREKA_CARRIERS[m.code])
      .map(
        (m) =>
          `<DELIVERY>${tag('DELIVERY_ID', HEUREKA_CARRIERS[m.code])}${tag('DELIVERY_PRICE', price(m.price))}${
            cod && cod.allowedShipping.includes(m.code) ? tag('DELIVERY_PRICE_COD', price(m.price + cod.price)) : ''
          }</DELIVERY>`,
      )
      .join('');
    return `<SHOPITEM>${tag('ITEM_ID', p.code)}${tag('PRODUCTNAME', `${p.producer} ${p.name}`)}${tag('PRODUCT', p.name)}${tag(
      'DESCRIPTION',
      p.short_description || p.description,
    )}${tag('URL', url(p))}${tag('IMGURL', absImage(p))}${tag('PRICE_VAT', price(p.price))}${tag('MANUFACTURER', p.producer)}${tag(
      'CATEGORYTEXT',
      s.integrations.heurekaCategory,
    )}${tag('EAN', p.ean)}${tag('DELIVERY_DATE', p.stock > 0 ? shipDays : '')}${deliveries}${params(p)
      .map(([n, v]) => `<PARAM>${tag('PARAM_NAME', n)}${tag('VAL', v)}</PARAM>`)
      .join('')}</SHOPITEM>`;
  });
  res.type('application/xml').send(`<?xml version="1.0" encoding="utf-8"?>\n<SHOP>\n${items.join('\n')}\n</SHOP>\n`);
});

router.get('/feed/zbozi.xml', (req, res) => {
  const { shipDays } = shared();
  const items = products().map(
    (p) =>
      `<SHOPITEM>${tag('ITEM_ID', p.code)}${tag('PRODUCTNAME', `${p.producer} ${p.name}`)}${tag('PRODUCT', p.name)}${tag(
        'DESCRIPTION',
        p.short_description || p.description,
      )}${tag('URL', url(p))}${tag('IMGURL', absImage(p))}${tag('PRICE_VAT', price(p.price))}${tag('MANUFACTURER', p.producer)}${tag(
        'CATEGORYTEXT',
        'Jídlo a nápoje | Alkoholické nápoje | Víno',
      )}${tag('EAN', p.ean)}${tag('DELIVERY_DATE', p.stock > 0 ? shipDays : -1)}${params(p)
        .map(([n, v]) => `<PARAM>${tag('PARAM_NAME', n)}${tag('VAL', v)}</PARAM>`)
        .join('')}</SHOPITEM>`,
  );
  res
    .type('application/xml')
    .send(`<?xml version="1.0" encoding="utf-8"?>\n<SHOP xmlns="http://www.zbozi.cz/ns/offer/1.0">\n${items.join('\n')}\n</SHOP>\n`);
});

router.get('/feed/google.xml', (req, res) => {
  const { s } = shared();
  const items = products().map((p) => {
    const onSale = p.old_price && p.old_price > p.price;
    return `<item>${tag('g:id', p.code)}${tag('title', `${p.producer} ${p.name}`)}${tag('description', p.short_description || p.description)}${tag(
      'link',
      url(p),
    )}${tag('g:image_link', absImage(p))}${tag('g:availability', p.stock > 0 ? 'in_stock' : 'out_of_stock')}${tag(
      'g:price',
      `${price(onSale ? p.old_price : p.price)} CZK`,
    )}${onSale ? tag('g:sale_price', `${price(p.price)} CZK`) : ''}${tag('g:brand', p.producer)}${p.ean ? tag('g:gtin', p.ean) : tag('g:identifier_exists', 'no')}${tag(
      'g:condition',
      'new',
    )}${tag('g:google_product_category', '421')}${tag('g:product_type', p.category_name)}${tag('g:unit_pricing_measure', `${p.volume_ml} ml`)}${tag(
      'g:unit_pricing_base_measure',
      '1 l',
    )}</item>`;
  });
  res
    .type('application/xml')
    .send(
      `<?xml version="1.0" encoding="utf-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>${tag('title', s.shop.name)}${tag(
        'link',
        config.baseUrl,
      )}${tag('description', s.shop.tagline)}\n${items.join('\n')}\n</channel>\n</rss>\n`,
    );
});

router.get('/sitemap.xml', (req, res) => {
  const urls = [
    '/',
    '/vina',
    '/akce',
    '/novinky',
    '/vernostni-program',
    '/doprava-a-platba',
    '/kontakt',
    '/obchodni-podminky',
    ...db.all('SELECT slug FROM categories ORDER BY sort').map((c) => `/kategorie/${c.slug}`),
    ...db.all('SELECT slug FROM products WHERE active = 1 ORDER BY id').map((p) => `/vino/${p.slug}`),
  ];
  res
    .type('application/xml')
    .send(
      `<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `<url><loc>${esc(config.baseUrl + u)}</loc></url>`)
        .join('\n')}\n</urlset>\n`,
    );
});

router.get('/robots.txt', (req, res) => {
  res
    .type('text/plain')
    .send(
      ['User-agent: *', 'Disallow: /admin', 'Disallow: /kosik', 'Disallow: /pokladna', 'Disallow: /ucet', 'Disallow: /objednavka/', 'Disallow: /faktura/', `Sitemap: ${config.baseUrl}/sitemap.xml`, ''].join('\n'),
    );
});

module.exports = router;
