// Ukázková data: kategorie, sortiment vín a prosecca, účet administrátora.
// Spuštění: npm run seed  (data přidá jen tehdy, když v tabulce ještě nejsou)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./index');
const config = require('../config');
const { hashPassword } = require('../lib/auth');

const CATEGORIES = [
  { slug: 'bila-vina', name: 'Bílá vína', description: 'Svěží Ryzlinky, aromatické Pálavy a Muškáty z Mikulovska, Znojemska a Velkopavlovicka.', sort: 1 },
  { slug: 'cervena-vina', name: 'Červená vína', description: 'Frankovky, Svatovavřinecká a vína zrající v dubových sudech.', sort: 2 },
  { slug: 'ruzova-vina', name: 'Růžová vína', description: 'Lehká letní rosé na terasu i ke grilu.', sort: 3 },
  { slug: 'prosecco-a-sumiva', name: 'Prosecco a šumivá', description: 'Prosecco z Veneta a moravské sekty tradiční metodou.', sort: 4 },
];

// Ceny v Kč vč. DPH – převod na haléře níže.
const PRODUCTS = [
  // Bílá
  { cat: 'bila-vina', type: 'white', code: 'BV-RR23-PS', name: 'Ryzlink rýnský 2023, pozdní sběr', producer: 'Vinařství Pod Kapličkou', country: 'Česko', region: 'Velkopavlovická', variety: 'Ryzlink rýnský', vintage: 2023, quality: 'pozdní sběr', sweetness: 'polosuché', alcohol: 12.0, sugar: 9.8, acidity: 7.4, temp: '9–11 °C', food: 'pstruh na másle, kuřecí na smetaně, kozí sýry', price: 289, stock: 48, featured: 1, short: 'Lipový květ, meruňka a šťavnatá kyselinka, která drží víno svěží i po letech.', desc: 'Ryzlink z jižních svahů nad obcí, hrozny sbírané ručně v polovině října. Víno kvasilo pomalu v nerezu při nízké teplotě a pět měsíců zrálo na jemných kalech. Ve vůni lipový květ a zralá meruňka, v chuti citrusy a minerální závěr.' },
  { cat: 'bila-vina', type: 'white', code: 'BV-VZ24-KA', label: 'Novinka', name: 'Veltlínské zelené 2024, kabinetní', producer: 'Sklep U Lípy', country: 'Česko', region: 'Znojemská', variety: 'Veltlínské zelené', vintage: 2024, quality: 'kabinetní víno', sweetness: 'suché', alcohol: 11.5, sugar: 2.1, acidity: 6.2, temp: '8–10 °C', food: 'řízek, chřest, saláty', price: 219, stock: 64, short: 'Klasický Veltlín s typickým bílým pepřem a zeleným jablkem.', desc: 'Lehké, pitelné a suché víno ze Znojemska. Bílý pepř, zelené jablko a jemná hořčička v dochuti. Ideální víno k obědu.' },
  { cat: 'bila-vina', type: 'white', code: 'BV-SA24-PS', name: 'Sauvignon 2024, pozdní sběr', producer: 'Vinařství Na Výsluní', country: 'Česko', region: 'Mikulovská', variety: 'Sauvignon', vintage: 2024, quality: 'pozdní sběr', sweetness: 'suché', alcohol: 12.5, sugar: 3.4, acidity: 7.0, temp: '8–10 °C', food: 'kozí sýr, ryby, zeleninové rizoto', price: 319, oldPrice: 349, stock: 30, featured: 1, short: 'Angrešt, černý rybíz a kopřiva – výrazný, ale elegantní Sauvignon.', desc: 'Hrozny z vápencových půd pod Pálavou. Krátká macerace slupek zvýraznila aromatiku: angrešt, list černého rybízu a kopřiva. Svěží kyselina a dlouhý minerální závěr.' },
  { cat: 'bila-vina', type: 'white', code: 'BV-PA23-VH', name: 'Pálava 2023, výběr z hroznů', producer: 'Vinařství Na Výsluní', country: 'Česko', region: 'Mikulovská', variety: 'Pálava', vintage: 2023, quality: 'výběr z hroznů', sweetness: 'polosladké', alcohol: 12.0, sugar: 28.5, acidity: 6.4, temp: '10–12 °C', food: 'kachní paštika, asijská kuchyně, ovocné dezerty', price: 349, stock: 22, short: 'Růže, liči a med. Kořenitá odrůda, která se narodila na Moravě.', desc: 'Pálava je moravské křížení Tramínu a Müller Thurgau. Tento výběr z hroznů nabízí vůni čajové růže a liči, v chuti med, mango a příjemnou sladkost vyváženou kyselinkou.' },
  { cat: 'bila-vina', type: 'white', code: 'BV-MM24-KA', label: 'Novinka', name: 'Muškát moravský 2024, kabinetní', producer: 'Vinařství Pod Kapličkou', country: 'Česko', region: 'Velkopavlovická', variety: 'Muškát moravský', vintage: 2024, quality: 'kabinetní víno', sweetness: 'polosuché', alcohol: 11.0, sugar: 8.0, acidity: 6.0, temp: '8–10 °C', food: 'aperitiv, letní saláty, ovoce', price: 199, stock: 70, short: 'Hrozen, bezový květ a citronová kůra. Lehké víno na letní večery.', desc: 'Aromatický a lehký Muškát s nižším alkoholem. Vůně stolního hroznu a bezu, v chuti šťavnatý a osvěžující.' },
  { cat: 'bila-vina', type: 'white', code: 'BV-CH22-BQ', label: 'Tip sommeliéra', name: 'Chardonnay 2022, barrique', producer: 'Sklep U Lípy', country: 'Česko', region: 'Znojemská', variety: 'Chardonnay', vintage: 2022, quality: 'výběr z hroznů', sweetness: 'suché', alcohol: 13.5, sugar: 1.8, acidity: 5.8, temp: '11–13 °C', food: 'telecí, humr, zralé sýry', price: 459, stock: 14, featured: 1, short: 'Dvanáct měsíců v dubu: vanilka, lískový oříšek a krémová textura.', desc: 'Chardonnay zrálo dvanáct měsíců v barikových sudech z moravského dubu. Plné tělo, tóny máslové briošky, vanilky a pečeného jablka. Snese archivaci 5–7 let.' },
  // Červená
  { cat: 'cervena-vina', type: 'red', code: 'CV-FR22-PS', label: 'Tip sommeliéra', name: 'Frankovka 2022, pozdní sběr', producer: 'Vinařství Pod Kapličkou', country: 'Česko', region: 'Velkopavlovická', variety: 'Frankovka', vintage: 2022, quality: 'pozdní sběr', sweetness: 'suché', alcohol: 13.0, sugar: 1.5, acidity: 5.6, temp: '16–18 °C', food: 'svíčková, zvěřina, grilované maso', price: 279, stock: 52, featured: 1, short: 'Višně, skořice a pevné tříslo – Frankovka, jak má být.', desc: 'Velkopavlovická Frankovka z dvacetiletých vinic. Zrála 9 měsíců ve velkých dubových sudech. Vůně višní a ostružin, v chuti skořice, pepř a pevné tříslo.' },
  { cat: 'cervena-vina', type: 'red', code: 'CV-SV21-VH', name: 'Svatovavřinecké 2021, výběr z hroznů', producer: 'Vinařství Na Výsluní', country: 'Česko', region: 'Mikulovská', variety: 'Svatovavřinecké', vintage: 2021, quality: 'výběr z hroznů', sweetness: 'suché', alcohol: 13.5, sugar: 2.0, acidity: 5.4, temp: '16–18 °C', food: 'kachna, husa, houbové omáčky', price: 329, oldPrice: 369, stock: 26, short: 'Švestky, čokoláda a sametové tělo z teplého ročníku.', desc: 'Ročník 2021 přinesl plně vyzrálé hrozny. Víno voní po sušených švestkách a hořké čokoládě, je plné, sametové a dlouhé.' },
  { cat: 'cervena-vina', type: 'red', code: 'CV-RM22-PS', name: 'Rulandské modré 2022, pozdní sběr', producer: 'Sklep U Lípy', country: 'Česko', region: 'Znojemská', variety: 'Rulandské modré', vintage: 2022, quality: 'pozdní sběr', sweetness: 'suché', alcohol: 12.5, sugar: 1.2, acidity: 5.9, temp: '14–16 °C', food: 'losos, kachní prsa, houby', price: 389, stock: 18, short: 'Jahody, lesní podrost a hedvábné tříslo. Elegantní Pinot.', desc: 'Rulandské modré ze severních svahů Znojemska. Jemné, světlejší víno s vůní jahod a lesního podrostu, hedvábné tříslo a dlouhý závěr.' },
  { cat: 'cervena-vina', type: 'red', code: 'CV-CS20-BQ', label: 'Limitovaná edice', name: 'Cabernet Sauvignon 2020, barrique', producer: 'Vinařství Na Výsluní', country: 'Česko', region: 'Mikulovská', variety: 'Cabernet Sauvignon', vintage: 2020, quality: 'výběr z hroznů', sweetness: 'suché', alcohol: 14.0, sugar: 1.6, acidity: 5.5, temp: '17–18 °C', food: 'steak, jehněčí, tvrdé sýry', price: 590, stock: 9, featured: 1, short: 'Černý rybíz, cedr a tabák. Osmnáct měsíců v barikových sudech.', desc: 'Naše nejvyšší řada. Cabernet zrál 18 měsíců v nových barikových sudech a další rok v lahvi. Černý rybíz, cedrové dřevo, tabák a pevné, ale zralé tříslo. Dekantujte hodinu předem.' },
  { cat: 'cervena-vina', type: 'red', code: 'CV-ZW23-KA', name: 'Zweigeltrebe 2023, kabinetní', producer: 'Sklep U Lípy', country: 'Česko', region: 'Znojemská', variety: 'Zweigeltrebe', vintage: 2023, quality: 'kabinetní víno', sweetness: 'suché', alcohol: 12.0, sugar: 2.4, acidity: 5.8, temp: '14–16 °C', food: 'pizza, těstoviny, uzeniny', price: 209, oldPrice: 239, stock: 60, short: 'Ovocné a lehké červené na každý den.', desc: 'Šťavnaté a ovocné víno s vůní třešní a jemným kořením. Nekomplikované červené k večeři.' },
  // Růžová
  { cat: 'ruzova-vina', type: 'rose', code: 'RV-ZW24-RO', name: 'Zweigeltrebe rosé 2024', producer: 'Vinařství Pod Kapličkou', country: 'Česko', region: 'Velkopavlovická', variety: 'Zweigeltrebe rosé', vintage: 2024, quality: 'kabinetní víno', sweetness: 'polosuché', alcohol: 11.5, sugar: 7.5, acidity: 6.8, temp: '7–9 °C', food: 'grilovaná zelenina, krevety, saláty', price: 199, stock: 80, featured: 1, short: 'Jahody se smetanou a malinová kyselinka.', desc: 'Svěží rosé z krátkého naležení modrých hroznů. Vůně jahod a malin, šťavnatá chuť s jemným zbytkovým cukrem.' },
  { cat: 'ruzova-vina', type: 'rose', code: 'RV-CM24-RO', label: 'Novinka', name: 'Cabernet Moravia rosé 2024', producer: 'Vinařství Na Výsluní', country: 'Česko', region: 'Mikulovská', variety: 'Cabernet Moravia rosé', vintage: 2024, quality: 'pozdní sběr', sweetness: 'suché', alcohol: 12.0, sugar: 3.0, acidity: 6.5, temp: '7–9 °C', food: 'tuňák, středomořská kuchyně', price: 229, stock: 40, short: 'Suché rosé s tóny rybízu a grapefruitu.', desc: 'Suché, svěží rosé z moravské odrůdy Cabernet Moravia. Červený rybíz, grapefruit a minerální závěr.' },
  // Prosecco a šumivá
  { cat: 'prosecco-a-sumiva', type: 'sparkling', code: 'PR-TRE-XD', name: 'Prosecco DOC Treviso Extra Dry', producer: 'Cantina Colle Alto', country: 'Itálie', region: 'Veneto, Treviso', variety: 'Prosecco Extra Dry', vintage: null, quality: 'DOC', sweetness: 'extra dry', alcohol: 11.0, sugar: 14.0, acidity: 5.8, temp: '6–8 °C', food: 'aperitiv, prosciutto, sushi', price: 259, oldPrice: 289, stock: 120, featured: 1, short: 'Zelené jablko, hruška a akátový květ. Jemné perlení.', desc: 'Prosecco z odrůdy Glera z oblasti Treviso. Druhotné kvašení metodou Charmat ve velkých tancích zachovává svěží ovocnost: zelené jablko, hruška, akátový květ.' },
  { cat: 'prosecco-a-sumiva', type: 'sparkling', code: 'PR-VAL-BR', name: 'Prosecco Superiore Valdobbiadene DOCG Brut', producer: 'Tenuta dei Ciliegi', country: 'Itálie', region: 'Valdobbiadene', variety: 'Prosecco Superiore', vintage: null, quality: 'DOCG', sweetness: 'brut', alcohol: 11.5, sugar: 8.0, acidity: 6.0, temp: '6–8 °C', food: 'ústřice, rizoto, smažené jídlo', price: 389, stock: 45, featured: 1, short: 'Z kopců Valdobbiadene: citrusy, mandle a dlouhé jemné perlení.', desc: 'Prosecco nejvyšší kategorie DOCG ze strmých svahů mezi Conegliano a Valdobbiadene. Citrusová kůra, bílé květy, mandle a výrazně jemnější perlení než u DOC.' },
  { cat: 'prosecco-a-sumiva', type: 'sparkling', code: 'PR-ROS-24', label: 'Novinka', name: 'Prosecco Rosé DOC Millesimato 2024 Brut', producer: 'Cantina Colle Alto', country: 'Itálie', region: 'Veneto', variety: 'Prosecco Rosé', vintage: 2024, quality: 'DOC Millesimato', sweetness: 'brut', alcohol: 11.0, sugar: 9.0, acidity: 5.9, temp: '6–8 °C', food: 'losos, jahody, oslavy', price: 299, stock: 60, short: 'Glera s Pinotem Nero: lesní jahody a růžový grep.', desc: 'Prosecco Rosé musí být ročníkové (Millesimato) a obsahuje 10–15 % Pinot Nero. Vůně lesních jahod a růžového grapefruitu, jemné a svěží.' },
  { cat: 'prosecco-a-sumiva', type: 'sparkling', code: 'PR-FRZ-SP', name: 'Prosecco DOC Frizzante', producer: 'Tenuta dei Ciliegi', country: 'Itálie', region: 'Veneto', variety: 'Prosecco Frizzante', vintage: null, quality: 'DOC', sweetness: 'dry', alcohol: 10.5, sugar: 17.0, acidity: 5.6, temp: '6–8 °C', food: 'aperitiv, Aperol spritz, ovoce', price: 189, stock: 90, short: 'Jemně perlivé prosecco, ideální základ pro spritz.', desc: 'Frizzante má nižší tlak než spumante, perlí jemně a lehce. Svěží, ovocné a ideální k míchání do spritzu.' },
  { cat: 'prosecco-a-sumiva', type: 'sparkling', code: 'SK-RR-BR', name: 'Sekt Ryzlink rýnský brut, tradiční metoda', producer: 'Vinařství Pod Kapličkou', country: 'Česko', region: 'Velkopavlovická', variety: 'Ryzlink sekt', vintage: 2021, quality: 'méthode traditionnelle', sweetness: 'brut', alcohol: 12.0, sugar: 6.0, acidity: 7.2, temp: '6–8 °C', food: 'ústřice, předkrmy, slavnostní přípitek', price: 449, stock: 0, short: 'Kvašeno v lahvi, 24 měsíců na kvasinkách. Brioška a citron.', desc: 'Moravský sekt vyrobený klasickou metodou kvašení v lahvi. 24 měsíců na kvasinkách přineslo tóny briošky, toastu a citronové kůry.' },
];

// Bannery na úvodní stránce (v administraci se dají změnit, skrýt nebo časově omezit).
const BANNERS = [
  {
    placement: 'main',
    title: 'Šest lahví, sleva 5 %',
    text: 'Poskládejte si karton z libovolných vín celé nabídky. Sleva se odečte v košíku sama.',
    button: 'Vybrat vína',
    link: '/vina',
    theme: 'sampanske',
    codes: 'BV-PA23-VH,CV-FR22-PS,BV-RR23-PS,RV-ZW24-RO,PR-VAL-BR',
    sort: 1,
  },
  {
    placement: 'side',
    title: 'Prosecco od 189 Kč',
    text: 'DOC i DOCG z Veneta',
    button: 'Do nabídky',
    link: '/kategorie/prosecco-a-sumiva',
    theme: 'zelene',
    codes: 'PR-FRZ-SP,PR-ROS-24',
    sort: 2,
  },
  {
    placement: 'side',
    title: 'Vína v akci',
    text: 'Zlevněné ročníky a doprodeje',
    button: 'Zobrazit akce',
    link: '/akce',
    theme: 'ruzove',
    codes: 'BV-SA24-PS,CV-SV21-VH',
    sort: 3,
  },
];

function seed({ quiet = false } = {}) {
  db.open();
  const log = (...a) => !quiet && console.log(...a);

  if (!db.get('SELECT 1 FROM categories LIMIT 1')) {
    for (const c of CATEGORIES) db.run('INSERT INTO categories (slug, name, description, sort) VALUES (:slug, :name, :description, :sort)', c);
    log(`Kategorie: ${CATEGORIES.length}`);
  }

  if (!db.get('SELECT 1 FROM products LIMIT 1')) {
    const slug = (s) =>
      s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    db.tx(() => {
      for (const p of PRODUCTS) {
        const cat = db.get('SELECT id FROM categories WHERE slug = ?', [p.cat]);
        db.run(
          `INSERT INTO products (slug, code, name, category_id, wine_type, producer, country, region, variety, vintage, quality, sweetness,
             alcohol, residual_sugar, acidity, serving_temp, food_pairing, short_description, description, price, old_price, stock, featured, label)
           VALUES (:slug, :code, :name, :cat, :type, :producer, :country, :region, :variety, :vintage, :quality, :sweetness,
             :alcohol, :sugar, :acidity, :temp, :food, :short, :desc, :price, :oldPrice, :stock, :featured, :label)`,
          {
            ...p,
            slug: slug(p.name),
            cat: cat.id,
            price: p.price * 100,
            oldPrice: p.oldPrice ? p.oldPrice * 100 : null,
            featured: p.featured || 0,
            label: p.label || '',
          },
        );
      }
    });
    log(`Produkty: ${PRODUCTS.length}`);
  }

  attachSeedImages(log);

  if (!db.get('SELECT 1 FROM banners LIMIT 1')) {
    for (const b of BANNERS) {
      db.run(
        `INSERT INTO banners (placement, title, text, button, link, theme, product_codes, sort)
         VALUES (:placement, :title, :text, :button, :link, :theme, :codes, :sort)`,
        b,
      );
    }
    log(`Bannery: ${BANNERS.length}`);
  }

  if (!db.get("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1")) {
    const password = config.adminPassword || crypto.randomBytes(9).toString('base64url');
    db.run("INSERT INTO users (email, password_hash, role, first_name, last_name) VALUES (?, ?, 'admin', 'Správce', 'obchodu')", [
      config.adminEmail,
      hashPassword(password),
    ]);
    log('');
    log('Vytvořen účet administrátora:');
    log(`  e-mail: ${config.adminEmail}`);
    log(`  heslo:  ${config.adminPassword ? '(z ADMIN_PASSWORD v .env)' : password}`);
    log('  Přihlaste se na /prihlaseni a heslo si změňte v Můj účet → Heslo.');
    log('');
  }
}

// Fotografie ukázkových vín (src/db/seed-images/<kód>.jpg + zmenšené verze WebP).
// Připojí se jen k produktům, které zatím fotku nemají.
const SEED_IMAGES = path.join(__dirname, 'seed-images');
const SIZES = [360, 720, 1440];
function attachSeedImages(log) {
  if (!fs.existsSync(SEED_IMAGES)) return;
  let n = 0;
  for (const p of db.all('SELECT id, code, slug FROM products WHERE image IS NULL')) {
    const src = path.join(SEED_IMAGES, `${p.code}.jpg`);
    if (!fs.existsSync(src)) continue;
    const base = `${p.slug}-foto`;
    fs.copyFileSync(src, path.join(config.uploadsDir, `${base}.jpg`));
    for (const w of SIZES) {
      const v = path.join(SEED_IMAGES, `${p.code}-${w}.webp`);
      if (fs.existsSync(v)) fs.copyFileSync(v, path.join(config.uploadsDir, `${base}-${w}.webp`));
    }
    db.run("UPDATE products SET image = ?, updated_at = datetime('now') WHERE id = ?", [`${base}.jpg`, p.id]);
    n++;
  }
  if (n) log(`Fotografie produktů: ${n}`);
}

if (require.main === module) seed();

module.exports = { seed, PRODUCTS, CATEGORIES, BANNERS };
