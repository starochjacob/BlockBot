// Administrace: bannery na úvodu, slevové kódy, hodnocení zákazníků a odběratelé novinek.
// Připojuje se z admin.js (už za kontrolou přihlášení administrátora).
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const db = require('../db');
const config = require('../config');
const session = require('../lib/session');
const validate = require('../lib/validate');
const coupons = require('../lib/coupons');
const catalogLib = require('../lib/catalog');
const { parseCzk } = require('../lib/money');

const router = express.Router();
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

// ----- Bannery -----
router.get('/bannery', (req, res) => {
  const banners = db.all("SELECT * FROM banners ORDER BY placement = 'side', sort, id");
  const live = catalogLib.banners();
  const liveIds = new Set([live.main?.id, ...live.side.map((b) => b.id)].filter(Boolean));
  res.render('admin/banners', { title: 'Bannery na úvodu', banners, liveIds });
});

const bannerUpload = multer({
  storage: multer.diskStorage({
    destination: config.uploadsDir,
    filename: (req, file, cb) => cb(null, `tmp-${crypto.randomBytes(8).toString('hex')}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

function renderBanner(res, banner, errors = {}, status = 200) {
  res.status(status).render('admin/banner-form', {
    title: banner.id ? 'Upravit banner' : 'Nový banner',
    banner,
    errors,
    themes: catalogLib.THEMES,
    products: db.all('SELECT code, name FROM products WHERE active = 1 ORDER BY name'),
  });
}

router.get('/bannery/novy', (req, res) => renderBanner(res, { placement: 'main', theme: 'sampanske', active: 1, sort: 10, link: '/vina', button: 'Zobrazit' }));
router.get('/bannery/:id', (req, res, next) => {
  const banner = db.get('SELECT * FROM banners WHERE id = ?', [Number(req.params.id)]);
  if (!banner) return next();
  renderBanner(res, banner);
});

async function saveBanner(req, res, existing) {
  const b = req.body;
  const link = validate.str(b.link, 200);
  const data = {
    placement: b.placement === 'side' ? 'side' : 'main',
    title: validate.str(b.title, 80),
    text: validate.str(b.text, 200),
    button: validate.str(b.button, 30),
    link: link.startsWith('/') || /^https:\/\//.test(link) ? link : '/',
    theme: catalogLib.THEMES.includes(b.theme) ? b.theme : 'sede',
    product_codes: [].concat(b.product_codes || []).map((c) => validate.str(c, 40)).filter(Boolean).slice(0, 5).join(','),
    sort: Math.floor(Number(b.sort) || 0),
    active: b.active === '1' ? 1 : 0,
    valid_from: isDate(b.valid_from) ? b.valid_from : null,
    valid_to: isDate(b.valid_to) ? b.valid_to : null,
    image: existing?.image || null,
  };
  const errors = {};
  if (!data.title) errors.title = 'Vyplňte nadpis.';
  if (req.file) {
    if (!Object.keys(errors).length) {
      // Vlastní grafika: převedeme na WebP (max. 2400 px na šířku).
      const name = `banner-${crypto.randomBytes(6).toString('hex')}.webp`;
      try {
        await sharp(req.file.path).rotate().resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 84 }).toFile(path.join(config.uploadsDir, name));
        data.image = name;
      } catch {
        errors.image = 'Soubor se nepodařilo načíst jako obrázek.';
      }
    }
    fs.rmSync(req.file.path, { force: true });
  }
  if (b.remove_image === '1') data.image = null;
  if (Object.keys(errors).length) return renderBanner(res, { ...existing, ...data, id: existing?.id }, errors, 422);
  if (existing?.image && existing.image !== data.image) fs.rmSync(path.join(config.uploadsDir, existing.image), { force: true });
  const cols = Object.keys(data);
  if (existing) db.run(`UPDATE banners SET ${cols.map((c) => `${c} = :${c}`).join(', ')} WHERE id = :id`, { ...data, id: existing.id });
  else db.run(`INSERT INTO banners (${cols.join(', ')}) VALUES (${cols.map((c) => `:${c}`).join(', ')})`, data);
  req.flash('ok', `Banner „${data.title}“ je uložený.`);
  res.redirect('/admin/bannery');
}

router.post('/bannery/novy', bannerUpload.single('image'), session.verifyCsrf, (req, res) => saveBanner(req, res, null));
router.post('/bannery/:id', bannerUpload.single('image'), session.verifyCsrf, (req, res, next) => {
  const banner = db.get('SELECT * FROM banners WHERE id = ?', [Number(req.params.id)]);
  if (!banner) return next();
  saveBanner(req, res, banner);
});
router.post('/bannery/:id/smazat', (req, res) => {
  const banner = db.get('SELECT * FROM banners WHERE id = ?', [Number(req.params.id)]);
  if (banner) {
    if (banner.image) fs.rmSync(path.join(config.uploadsDir, banner.image), { force: true });
    db.run('DELETE FROM banners WHERE id = ?', [banner.id]);
    req.flash('ok', `Banner „${banner.title}“ je smazaný.`);
  }
  res.redirect('/admin/bannery');
});

// ----- Slevové kódy -----
router.get('/kupony', (req, res) => {
  const source = req.query.zdroj === 'newsletter' ? 'newsletter' : 'admin';
  const list = db.all(
    `SELECT c.*, (SELECT COUNT(*) FROM orders o WHERE o.coupon_code = c.code AND o.status != 'cancelled') AS used,
            (SELECT COALESCE(SUM(o.coupon_discount), 0) FROM orders o WHERE o.coupon_code = c.code AND o.status != 'cancelled') AS given
     FROM coupons c WHERE c.source = ? ORDER BY c.active DESC, c.id DESC LIMIT 300`,
    [source],
  );
  res.render('admin/coupons', { title: 'Slevové kódy', list, source, values: {}, errors: {} });
});

router.post('/kupony', (req, res) => {
  const b = req.body;
  const kind = b.kind === 'amount' ? 'amount' : 'percent';
  const rawValue = Number(String(b.value || '').replace(',', '.'));
  const values = {
    code: coupons.normalize(b.code),
    kind,
    value: kind === 'amount' ? parseCzk(b.value) || 0 : Math.round(rawValue),
    min_total: parseCzk(b.min_total) || 0,
    valid_from: isDate(b.valid_from) ? b.valid_from : null,
    valid_to: isDate(b.valid_to) ? b.valid_to : null,
    max_uses: String(b.max_uses || '').trim() ? Math.max(1, Math.floor(Number(b.max_uses) || 1)) : null,
    once_per_email: b.once_per_email === '1' ? 1 : 0,
    note: validate.str(b.note, 200),
  };
  const errors = {};
  if (!/^[A-Z0-9-]{3,40}$/.test(values.code)) errors.code = 'Kód: 3–40 znaků, jen písmena bez diakritiky, číslice a pomlčka.';
  else if (coupons.find(values.code)) errors.code = 'Tento kód už existuje.';
  if (kind === 'percent' && !(values.value >= 1 && values.value <= 90)) errors.value = 'Procento zadejte 1–90.';
  if (kind === 'amount' && !(values.value > 0)) errors.value = 'Zadejte částku v Kč.';
  if (Object.keys(errors).length) {
    const list = db.all("SELECT c.*, 0 AS used, 0 AS given FROM coupons c WHERE c.source = 'admin' ORDER BY c.active DESC, c.id DESC LIMIT 300");
    return res.status(422).render('admin/coupons', { title: 'Slevové kódy', list, source: 'admin', values: b, errors });
  }
  db.run(
    `INSERT INTO coupons (code, kind, value, min_total, valid_from, valid_to, max_uses, once_per_email, source, note)
     VALUES (:code, :kind, :value, :min_total, :valid_from, :valid_to, :max_uses, :once_per_email, 'admin', :note)`,
    values,
  );
  req.flash('ok', `Slevový kód ${values.code} je vytvořený.`);
  res.redirect('/admin/kupony');
});

router.post('/kupony/:id/aktivni', (req, res) => {
  const c = db.get('SELECT * FROM coupons WHERE id = ?', [Number(req.params.id)]);
  if (c) {
    db.run('UPDATE coupons SET active = ? WHERE id = ?', [c.active ? 0 : 1, c.id]);
    req.flash('ok', `Kód ${c.code} je ${c.active ? 'vypnutý' : 'zapnutý'}.`);
  }
  res.redirect(`/admin/kupony${c?.source === 'newsletter' ? '?zdroj=newsletter' : ''}`);
});

// ----- Hodnocení -----
router.get('/hodnoceni', (req, res) => {
  const status = ['pending', 'published', 'hidden'].includes(req.query.stav) ? req.query.stav : 'pending';
  const reviews = db.all(
    `SELECT r.*, p.name AS product_name, p.slug AS product_slug, u.email FROM reviews r
     JOIN products p ON p.id = r.product_id LEFT JOIN users u ON u.id = r.user_id
     WHERE r.status = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 200`,
    [status],
  );
  const counts = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM reviews GROUP BY status').map((r) => [r.status, r.n]));
  res.render('admin/reviews', { title: 'Hodnocení', reviews, status, counts });
});

router.post('/hodnoceni/:id', (req, res) => {
  const r = db.get('SELECT * FROM reviews WHERE id = ?', [Number(req.params.id)]);
  const back = `/admin/hodnoceni?stav=${r?.status || 'pending'}`;
  if (!r) return res.redirect(back);
  const action = String(req.body.action || '');
  if (action === 'delete') {
    db.run('DELETE FROM reviews WHERE id = ?', [r.id]);
    req.flash('ok', 'Hodnocení je smazané.');
  } else {
    const status = action === 'publish' ? 'published' : action === 'hide' ? 'hidden' : r.status;
    db.run('UPDATE reviews SET status = ?, reply = ? WHERE id = ?', [status, validate.str(req.body.reply, 1000), r.id]);
    req.flash('ok', status === 'published' ? 'Hodnocení je zveřejněné.' : status === 'hidden' ? 'Hodnocení je skryté.' : 'Uloženo.');
  }
  res.redirect(back);
});

// ----- Odběratelé novinek -----
function subscribers() {
  // Odběratelé z formuláře + zákazníci, kteří souhlasili při registraci
  return db.all(
    `SELECT email, created_at, coupon_code, 'formulář' AS source FROM newsletter WHERE unsubscribed_at IS NULL
     UNION
     SELECT email, created_at, NULL, 'registrace' FROM users WHERE newsletter = 1 AND role = 'customer'
       AND email NOT IN (SELECT email FROM newsletter)
     ORDER BY created_at DESC`,
  );
}

router.get('/odberatele', (req, res) => {
  const list = subscribers();
  const unsubscribed = db.get('SELECT COUNT(*) AS n FROM newsletter WHERE unsubscribed_at IS NOT NULL').n;
  res.render('admin/subscribers', { title: 'Odběratelé novinek', list, unsubscribed });
});

router.get('/odberatele.csv', (req, res) => {
  const rows = subscribers();
  const csv = ['email;prihlasen;zdroj', ...rows.map((r) => [r.email, r.created_at, r.source].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))].join('\r\n');
  res.set('Content-Disposition', 'attachment; filename="odberatele.csv"').type('text/csv; charset=utf-8').send(`﻿${csv}\r\n`);
});

module.exports = router;
