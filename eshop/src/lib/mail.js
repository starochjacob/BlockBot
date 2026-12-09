// Odesílání e-mailů. Bez nastaveného SMTP se e-maily ukládají do data/outbox/*.eml,
// takže se dají zkontrolovat i při vývoji.
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const nodemailer = require('nodemailer');
const config = require('../config');
const settings = require('./settings');
const helpers = require('./view-helpers');

let transport = null;
function getTransport() {
  if (transport) return transport;
  if (config.smtp.host) {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  } else {
    transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  }
  return transport;
}

// Rozeslané, ale ještě nedokončené e-maily (kvůli čistému vypnutí serveru a testům).
const pending = new Set();

function send(options) {
  const p = deliver(options);
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}

/** Počká, až se dokončí všechny rozeslané e-maily. */
function flush() {
  return Promise.allSettled([...pending]);
}

async function deliver({ to, subject, template, data = {}, attachments = [] }) {
  const viewsDir = path.join(__dirname, '..', 'views', 'email');
  const shop = settings.get().shop;
  const locals = { ...helpers, ...data, shop, baseUrl: config.baseUrl, subject };
  const html = await ejs.renderFile(path.join(viewsDir, `${template}.ejs`), locals, { async: false });
  const text = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|tr|h\d|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const message = { from: config.smtp.from, to, subject, html, text, attachments };
  try {
    const info = await getTransport().sendMail(message);
    if (!config.smtp.host) {
      const file = path.join(config.outboxDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${template}-${Math.random().toString(36).slice(2, 7)}.eml`);
      fs.writeFileSync(file, info.message);
    }
    return true;
  } catch (err) {
    console.error(`[mail] Nepodařilo se odeslat „${subject}“ na ${to}:`, err.message);
    return false;
  }
}

module.exports = { send, flush };
