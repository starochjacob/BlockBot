// Session v SQLite: náhodné ID v cookie (httpOnly, SameSite=Lax), data v DB.
// Obsahuje i CSRF token a flash zprávy.
const crypto = require('node:crypto');
const db = require('../db');
const config = require('../config');

const COOKIE = 'sid';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 dní

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function cookieHeader(name, value, { maxAge, httpOnly = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax'];
  if (httpOnly) parts.push('HttpOnly');
  if (config.secureCookies) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.floor(maxAge / 1000)}`);
  return parts.join('; ');
}

function appendCookie(res, value) {
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, value) : value);
}

function newId() {
  return crypto.randomBytes(32).toString('base64url');
}

function createSession(res, data = {}, userId = null) {
  const id = newId();
  db.run('INSERT INTO sessions (id, user_id, data, expires_at) VALUES (?, ?, ?, ?)', [
    id,
    userId,
    JSON.stringify(data),
    Date.now() + MAX_AGE_MS,
  ]);
  appendCookie(res, cookieHeader(COOKIE, id, { maxAge: MAX_AGE_MS }));
  return id;
}

let lastCleanup = 0;
function cleanup() {
  if (Date.now() - lastCleanup < 60 * 60 * 1000) return;
  lastCleanup = Date.now();
  db.run('DELETE FROM sessions WHERE expires_at < ?', [Date.now()]);
  db.run('DELETE FROM password_resets WHERE expires_at < ?', [Date.now()]);
}

function middleware(req, res, next) {
  cleanup();
  req.cookies = parseCookies(req.headers.cookie);
  let row = req.cookies[COOKIE] ? db.get('SELECT * FROM sessions WHERE id = ?', [req.cookies[COOKIE]]) : null;
  if (row && row.expires_at < Date.now()) {
    db.run('DELETE FROM sessions WHERE id = ?', [row.id]);
    row = null;
  }
  let data = {};
  if (row) {
    try {
      data = JSON.parse(row.data);
    } catch {
      data = {};
    }
  }
  req.sessionId = row ? row.id : createSession(res);
  req.sessionUserId = row ? row.user_id : null;
  req.session = data;
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('base64url');

  const initial = JSON.stringify(req.session);
  let saved = false;
  const persist = () => {
    if (saved) return;
    saved = true;
    const current = JSON.stringify(req.session);
    if (current !== initial || !row || row.expires_at - Date.now() < MAX_AGE_MS - 24 * 60 * 60 * 1000) {
      db.run('UPDATE sessions SET data = ?, expires_at = ? WHERE id = ?', [current, Date.now() + MAX_AGE_MS, req.sessionId]);
    }
  };
  // Uložit dřív, než odejde odpověď (redirect i render volají end).
  const end = res.end;
  res.end = function (...args) {
    persist();
    return end.apply(this, args);
  };

  // Přihlášení: nové ID session (ochrana proti session fixation), data se přenesou.
  // Vrací uloženou adresu, kam se má zákazník po přihlášení vrátit (pokladna, hodnocení vína).
  req.login = (user) => {
    const keep = { ...req.session };
    const returnTo = keep.returnTo;
    delete keep.returnTo;
    db.run('DELETE FROM sessions WHERE id = ?', [req.sessionId]);
    keep.csrf = crypto.randomBytes(24).toString('base64url');
    req.sessionId = createSession(res, keep, user.id);
    req.session = keep;
    req.user = user;
    db.run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", [user.id]);
    return returnTo;
  };
  // Odhlášení: session se zahodí celá (včetně košíku – sdílený počítač).
  req.logout = () => {
    db.run('DELETE FROM sessions WHERE id = ?', [req.sessionId]);
    req.session = { csrf: crypto.randomBytes(24).toString('base64url') };
    req.sessionId = createSession(res, req.session);
    req.user = null;
  };

  req.flash = (type, message) => {
    req.session.flash = req.session.flash || [];
    req.session.flash.push({ type, message });
  };

  if (req.sessionUserId) {
    req.user = db.get('SELECT * FROM users WHERE id = ?', [req.sessionUserId]) || null;
  }
  next();
}

// CSRF – každý formulář posílá skrytý _csrf. Multipart formuláře ověřuje route až po zpracování těla.
function csrfProtect(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if ((req.headers['content-type'] || '').startsWith('multipart/form-data')) return next();
  return verifyCsrf(req, res, next);
}

function verifyCsrf(req, res, next) {
  const token = req.body?._csrf || req.headers['x-csrf-token'];
  const expected = req.session.csrf;
  const ok =
    typeof token === 'string' &&
    typeof expected === 'string' &&
    token.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  if (ok) return next();
  res.status(403).render('shop/error', {
    title: 'Formulář vypršel',
    message: 'Stránka byla otevřená příliš dlouho nebo se změnilo přihlášení. Vraťte se zpět, obnovte stránku a odešlete formulář znovu.',
  });
}

module.exports = { middleware, csrfProtect, verifyCsrf, parseCookies, cookieHeader, appendCookie };
