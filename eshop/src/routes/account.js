// Registrace, přihlášení, obnova hesla a zákaznický účet.
const crypto = require('node:crypto');
const express = require('express');
const db = require('../db');
const config = require('../config');
const auth = require('../lib/auth');
const loyalty = require('../lib/loyalty');
const validate = require('../lib/validate');
const mail = require('../lib/mail');
const orders = require('../services/orders');

const router = express.Router();

// back = adresa, kterou vrátil req.login() (session se při přihlášení obnovuje, returnTo v ní už není)
function afterLogin(req, res, back) {
  res.redirect(back && back.startsWith('/') && !back.startsWith('//') ? back : req.user.role === 'admin' ? '/admin' : '/ucet');
}

router.get('/prihlaseni', (req, res) => {
  if (req.user) return res.redirect('/ucet');
  const back = String(req.query.zpet || '');
  if (back === 'pokladna') req.session.returnTo = '/pokladna';
  else if (/^\/vino\/[a-z0-9-]+$/.test(back)) req.session.returnTo = `${back}#hodnoceni`;
  res.render('account/login', { title: 'Přihlášení', values: {}, error: null });
});

router.post('/prihlaseni', (req, res) => {
  const email = validate.str(req.body.email, 120);
  if (auth.isRateLimited(req, email)) {
    return res.status(429).render('account/login', {
      title: 'Přihlášení',
      values: { email },
      error: 'Příliš mnoho neúspěšných pokusů. Zkuste to za 15 minut, nebo si nechte poslat nové heslo.',
    });
  }
  const user = auth.authenticate(email, req.body.password);
  if (!user) {
    auth.recordFailure(req, email);
    return res.status(401).render('account/login', { title: 'Přihlášení', values: { email }, error: 'E-mail nebo heslo nesedí. Zkontrolujte je a zkuste to znovu.' });
  }
  auth.clearFailures(req, email);
  afterLogin(req, res, req.login(user));
});

router.post('/odhlaseni', (req, res) => {
  req.logout();
  res.redirect('/');
});

router.get('/registrace', (req, res) => {
  if (req.user) return res.redirect('/ucet');
  res.render('account/register', { title: 'Registrace', values: {}, errors: {} });
});

router.post('/registrace', (req, res) => {
  const { data, errors } = validate.contact(req.body, { requireAddress: false, requirePhone: false });
  const pwError = auth.validatePassword(req.body.password);
  if (pwError) errors.password = pwError;
  if (req.body.password !== req.body.password2) errors.password2 = 'Hesla se neshodují.';
  if (req.body.adult !== '1') errors.adult = 'Registrovat se mohou jen osoby starší 18 let.';
  if (req.body.gdpr !== '1') errors.gdpr = 'Bez souhlasu se zpracováním údajů nemůžeme účet založit.';
  if (!errors.email && db.get('SELECT 1 FROM users WHERE email = ?', [data.email])) {
    errors.email = 'Účet s tímto e-mailem už existuje. Přihlaste se, nebo si nechte poslat nové heslo.';
  }
  if (Object.keys(errors).length) {
    return res.status(422).render('account/register', { title: 'Registrace', values: { ...req.body, password: '', password2: '' }, errors });
  }
  const { lastInsertRowid } = db.run(
    `INSERT INTO users (email, password_hash, first_name, last_name, phone, company, ico, dic, street, city, zip, country, newsletter)
     VALUES (:email, :hash, :first_name, :last_name, :phone, :company, :ico, :dic, :street, :city, :zip, :country, :newsletter)`,
    { ...data, hash: auth.hashPassword(req.body.password), newsletter: req.body.newsletter === '1' ? 1 : 0 },
  );
  const userId = Number(lastInsertRowid);
  loyalty.signupBonus(userId);
  const user = db.get('SELECT * FROM users WHERE id = ?', [userId]);
  const back = req.login(user);
  mail.send({ to: user.email, subject: 'Vítejte ve věrnostním programu', template: 'welcome', data: { user } }).catch(() => {});
  const bonus = loyalty.cfg().signupBonus;
  req.flash('ok', bonus > 0 ? `Účet je založený. Na uvítanou jsme vám připsali ${bonus} bodů.` : 'Účet je založený.');
  afterLogin(req, res, back);
});

// Zapomenuté heslo – odkaz platí 1 hodinu.
router.get('/zapomenute-heslo', (req, res) => res.render('account/forgot', { title: 'Zapomenuté heslo', sent: false }));

router.post('/zapomenute-heslo', (req, res) => {
  const email = validate.str(req.body.email, 120);
  const user = db.get('SELECT * FROM users WHERE email = ?', [email]);
  if (user) {
    const token = crypto.randomBytes(32).toString('base64url');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    db.run('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [hash, user.id, Date.now() + 3600 * 1000]);
    mail
      .send({ to: user.email, subject: 'Nastavení nového hesla', template: 'password-reset', data: { user, url: `${config.baseUrl}/obnova-hesla/${token}` } })
      .catch(() => {});
  }
  // Stejná odpověď pro existující i neexistující e-mail.
  res.render('account/forgot', { title: 'Zapomenuté heslo', sent: true });
});

function resetRecord(token) {
  const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
  const rec = db.get('SELECT * FROM password_resets WHERE token_hash = ?', [hash]);
  return rec && !rec.used && rec.expires_at > Date.now() ? rec : null;
}

router.get('/obnova-hesla/:token', (req, res) => {
  const rec = resetRecord(req.params.token);
  res.render('account/reset', { title: 'Nové heslo', valid: Boolean(rec), token: req.params.token, error: null });
});

router.post('/obnova-hesla/:token', (req, res) => {
  const rec = resetRecord(req.params.token);
  if (!rec) return res.render('account/reset', { title: 'Nové heslo', valid: false, token: '', error: null });
  const error = auth.validatePassword(req.body.password) || (req.body.password !== req.body.password2 ? 'Hesla se neshodují.' : null);
  if (error) return res.status(422).render('account/reset', { title: 'Nové heslo', valid: true, token: req.params.token, error });
  db.tx(() => {
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [auth.hashPassword(req.body.password), rec.user_id]);
    db.run('UPDATE password_resets SET used = 1 WHERE user_id = ?', [rec.user_id]);
    db.run('DELETE FROM sessions WHERE user_id = ?', [rec.user_id]);
  });
  req.login(db.get('SELECT * FROM users WHERE id = ?', [rec.user_id]));
  req.flash('ok', 'Heslo je změněné a jste přihlášeni.');
  res.redirect('/ucet');
});

// ----- Můj účet -----
router.use('/ucet', auth.requireUser);

router.get('/ucet', (req, res) => {
  const recent = db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 3', [req.user.id]);
  const pending = db.get(
    "SELECT COALESCE(SUM(points_earned), 0) AS points FROM orders WHERE user_id = ? AND points_credited = 0 AND status NOT IN ('cancelled')",
    [req.user.id],
  ).points;
  res.render('account/overview', { title: 'Můj účet', overview: loyalty.overview(req.user), recent, pendingPoints: pending, tiers: loyalty.tiers() });
});

router.get('/ucet/objednavky', (req, res) => {
  const list = db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC', [req.user.id]);
  res.render('account/orders', { title: 'Moje objednávky', orders: list });
});

router.get('/ucet/objednavky/:number', (req, res, next) => {
  const order = orders.getByNumber(req.params.number);
  if (!order || order.user_id !== req.user.id) return next();
  res.redirect(`/objednavka/${order.number}/${order.access_token}`);
});

router.get('/ucet/body', (req, res) => {
  res.render('account/points', { title: 'Věrnostní body', overview: loyalty.overview(req.user), history: loyalty.history(req.user.id) });
});

router.get('/ucet/udaje', (req, res) => {
  res.render('account/profile', { title: 'Osobní údaje', values: req.user, errors: {} });
});

router.post('/ucet/udaje', (req, res) => {
  const { data, errors } = validate.contact({ ...req.body, email: req.body.email }, { requireAddress: false, requirePhone: false });
  if (!errors.email && data.email !== req.user.email.toLowerCase() && db.get('SELECT 1 FROM users WHERE email = ? AND id != ?', [data.email, req.user.id])) {
    errors.email = 'Tento e-mail už používá jiný účet.';
  }
  if (Object.keys(errors).length) return res.status(422).render('account/profile', { title: 'Osobní údaje', values: { ...req.user, ...req.body }, errors });
  db.run(
    `UPDATE users SET email = :email, first_name = :first_name, last_name = :last_name, phone = :phone, company = :company, ico = :ico, dic = :dic,
       street = :street, city = :city, zip = :zip, country = :country, newsletter = :newsletter WHERE id = :id`,
    { ...data, newsletter: req.body.newsletter === '1' ? 1 : 0, id: req.user.id },
  );
  req.flash('ok', 'Údaje jsou uložené. Použijeme je při další objednávce.');
  res.redirect('/ucet/udaje');
});

router.get('/ucet/heslo', (req, res) => res.render('account/password', { title: 'Změna hesla', error: null }));

router.post('/ucet/heslo', (req, res) => {
  let error = null;
  if (!auth.verifyPassword(req.body.current, req.user.password_hash)) error = 'Současné heslo nesedí.';
  else error = auth.validatePassword(req.body.password) || (req.body.password !== req.body.password2 ? 'Nová hesla se neshodují.' : null);
  if (error) return res.status(422).render('account/password', { title: 'Změna hesla', error });
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', [auth.hashPassword(req.body.password), req.user.id]);
  db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [req.user.id, req.sessionId]);
  req.flash('ok', 'Heslo je změněné. Ostatní zařízení jsme odhlásili.');
  res.redirect('/ucet');
});

module.exports = router;
