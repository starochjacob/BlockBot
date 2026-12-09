// Vstupní bod e-shopu.
const path = require('node:path');
const express = require('express');
const config = require('./config');
const db = require('./db');
const { seed } = require('./db/seed');
const session = require('./lib/session');
const settings = require('./lib/settings');
const helpers = require('./lib/view-helpers');
const loyalty = require('./lib/loyalty');
const comgate = require('./lib/comgate');
const delivery = require('./lib/delivery');
const pricing = require('./lib/pricing');
const orders = require('./services/orders');
const sync = require('./pohoda/sync');

function createApp() {
  db.open();
  seed({ quiet: !require.main || require.main.filename !== __filename });

  const app = express();
  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  // Bezpečnostní hlavičky
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // Zásilkovna: widget pro výběr výdejního místa (skript + okno). Comgate: po odeslání objednávky
    // přesměrujeme na platební bránu, prohlížeč to bere jako odeslání formuláře (form-action).
    const integ = settings.get().integrations;
    const packeta = integ.packetaApiKey ? ' https://widget.packeta.com' : '';
    const gate = comgate.configured() ? ` ${comgate.origin()}` : '';
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; img-src 'self' data:${packeta}; style-src 'self' 'unsafe-inline'; script-src 'self'${packeta}; frame-src 'self'${packeta}; connect-src 'self'; font-src 'self'; form-action 'self'${gate}; frame-ancestors 'self'; base-uri 'self'`,
    );
    if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  const staticOpts = { maxAge: config.isProduction ? '7d' : 0 };
  app.use('/static', express.static(path.join(config.root, 'public'), staticOpts));
  app.use('/fonts/libre-caslon-text', express.static(path.join(config.root, 'node_modules/@fontsource/libre-caslon-text/files'), { maxAge: '30d' }));
  app.use('/fonts/libre-franklin', express.static(path.join(config.root, 'node_modules/@fontsource/libre-franklin/files'), { maxAge: '30d' }));
  app.use('/uploads', express.static(config.uploadsDir, staticOpts));

  app.use(express.urlencoded({ extended: false, limit: '200kb' }));
  app.use(session.middleware);

  // Společné proměnné pro šablony
  app.use((req, res, next) => {
    const s = settings.get();
    Object.assign(res.locals, helpers);
    res.locals.shop = s.shop;
    res.locals.loyaltyCfg = s.loyalty;
    res.locals.freeFrom = s.shipping.freeFrom;
    res.locals.maxTierPct = Math.max(0, ...loyalty.tiers().map((t) => t.discountPct));
    res.locals.user = req.user || null;
    res.locals.tier = req.user ? loyalty.tierFor(req.user) : null;
    res.locals.csrfToken = req.session.csrf;
    res.locals.path = req.path;
    res.locals.query = req.query;
    res.locals.currentUrl = req.originalUrl;
    const cart = req.session.cart || {};
    res.locals.cartCount = Object.values(cart).reduce((a, b) => a + b, 0);
    // Částka v hlavičce: zboží po slevách (věrnost, karton, kód), bez dopravy.
    res.locals.cartTotal = res.locals.cartCount
      ? pricing.calculate(orders.cartLines(cart), { user: req.user, couponCode: req.session.coupon || '', email: req.user?.email || '' }).goodsAfterCoupon
      : 0;
    res.locals.sales = s.sales;
    res.locals.integrations = { packeta: Boolean(s.integrations.packetaApiKey), card: comgate.configured() };
    res.locals.shippingList = pricing.shippingMethods();
    res.locals.paymentList = pricing.paymentMethods();
    res.locals.dispatch = delivery.summary();
    res.locals.flash = req.session.flash || [];
    res.locals.ageConfirmed = req.cookies.age_ok === '1';
    res.locals.categories = db.all('SELECT * FROM categories ORDER BY sort');
    delete req.session.flash;
    next();
  });
  app.use(require('./routes/payment').router);
  app.use(session.csrfProtect);

  app.use(require('./routes/feeds'));
  app.use(require('./routes/shop'));
  app.use(require('./routes/cart'));
  app.use(require('./routes/checkout'));
  app.use(require('./routes/account'));
  app.use('/admin', require('./routes/admin'));

  app.use((req, res) => {
    res.status(404).render('shop/error', { title: 'Stránka nenalezena', message: 'Tahle stránka neexistuje nebo byla přesunuta. Zkuste katalog vín.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return;
    if (!res.locals.shop) return res.status(500).type('text/plain').send('Na naší straně nastala chyba. Zkuste to prosím za chvíli znovu.');
    res.status(500).render('shop/error', { title: 'Něco se pokazilo', message: 'Na naší straně nastala chyba. Zkuste to prosím za chvíli znovu.' });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`E-shop běží na ${config.baseUrl} (port ${config.port})`);
    console.log(`Napojení na POHODU: ${settings.get().pohoda.mode}`);
  });
  sync.start();

  // Čisté vypnutí (systemd, Docker, Ctrl+C): dokončit e-maily a zavřít databázi.
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    sync.stop();
    server.close();
    server.closeIdleConnections?.();
    await require('./lib/mail').flush();
    db.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { createApp };
