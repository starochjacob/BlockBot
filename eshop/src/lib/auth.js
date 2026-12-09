// Hesla (scrypt), přihlášení a ochrana proti hádání hesel.
const crypto = require('node:crypto');
const db = require('../db');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  try {
    const [alg, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, 'base64'), expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
    });
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

// Falešné ověření, aby odpověď pro neexistující e-mail trvala stejně dlouho.
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex'));

function authenticate(email, password) {
  const user = db.get('SELECT * FROM users WHERE email = ?', [String(email || '').trim()]);
  if (!user) {
    verifyPassword(password, DUMMY_HASH);
    return null;
  }
  return verifyPassword(password, user.password_hash) ? user : null;
}

// Jednoduchý limit pokusů o přihlášení (v paměti procesu).
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function rateKey(req, email) {
  return `${req.ip}|${String(email || '').toLowerCase()}`;
}

function isRateLimited(req, email) {
  const rec = attempts.get(rateKey(req, email));
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) {
    attempts.delete(rateKey(req, email));
    return false;
  }
  return rec.count >= MAX_ATTEMPTS;
}

function recordFailure(req, email) {
  const key = rateKey(req, email);
  const rec = attempts.get(key);
  if (!rec || Date.now() - rec.first > WINDOW_MS) attempts.set(key, { first: Date.now(), count: 1 });
  else rec.count += 1;
}

function clearFailures(req, email) {
  attempts.delete(rateKey(req, email));
}

function validatePassword(password) {
  if (!password || String(password).length < 8) return 'Heslo musí mít alespoň 8 znaků.';
  if (String(password).length > 200) return 'Heslo je příliš dlouhé.';
  return null;
}

function requireUser(req, res, next) {
  if (req.user) return next();
  req.session.returnTo = req.originalUrl;
  res.redirect('/prihlaseni');
}

function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  if (!req.user) {
    req.session.returnTo = req.originalUrl;
    return res.redirect('/prihlaseni');
  }
  res.status(403).render('shop/error', { title: 'Přístup odepřen', message: 'Do administrace mají přístup jen správci obchodu.' });
}

module.exports = {
  hashPassword,
  verifyPassword,
  authenticate,
  isRateLimited,
  recordFailure,
  clearFailures,
  validatePassword,
  requireUser,
  requireAdmin,
};
