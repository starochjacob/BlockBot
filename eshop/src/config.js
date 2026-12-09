// Konfigurace z proměnných prostředí (.env). Vše, co je tajné (hesla, klíče),
// patří sem – ostatní nastavení obchodu se upravuje v administraci (tabulka settings).
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

const env = (name, fallback = '') => (process.env[name] !== undefined && process.env[name] !== '' ? process.env[name] : fallback);
const bool = (name, fallback = false) => {
  const v = env(name, '');
  if (v === '') return fallback;
  return ['1', 'true', 'yes', 'ano', 'on'].includes(String(v).toLowerCase());
};

const isProduction = env('NODE_ENV') === 'production';

const config = {
  root: ROOT,
  isProduction,
  port: Number(env('PORT', 3000)),
  baseUrl: env('BASE_URL', 'http://localhost:3000').replace(/\/$/, ''),
  dataDir: path.resolve(ROOT, env('DATA_DIR', 'data')),
  // Session cookie se v produkci posílá jen přes HTTPS.
  secureCookies: bool('SECURE_COOKIES', isProduction),
  trustProxy: bool('TRUST_PROXY', false),

  // Účet administrátora vytvořený při prvním spuštění (heslo hned změňte).
  adminEmail: env('ADMIN_EMAIL', 'admin@example.com'),
  adminPassword: env('ADMIN_PASSWORD', ''),

  smtp: {
    host: env('SMTP_HOST'),
    port: Number(env('SMTP_PORT', 587)),
    secure: bool('SMTP_SECURE', false),
    user: env('SMTP_USER'),
    pass: env('SMTP_PASS'),
    from: env('MAIL_FROM', 'Vinotéka <obchod@example.com>'),
  },

  // Platební brána Comgate – ID obchodu se zadává v administraci, tajný klíč sem.
  comgate: {
    secret: env('COMGATE_SECRET'),
    url: env('COMGATE_URL', 'https://payments.comgate.cz').replace(/\/$/, ''),
  },

  // POHODA mServer – přihlašovací údaje uživatele POHODY s právem na XML import.
  pohoda: {
    url: env('POHODA_URL', '').replace(/\/$/, ''), // např. http://192.168.1.10:444
    user: env('POHODA_USER'),
    password: env('POHODA_PASSWORD'),
    ico: env('POHODA_ICO'), // IČO účetní jednotky v POHODĚ (musí sedět, jinak POHODA import odmítne)
    timeoutMs: Number(env('POHODA_TIMEOUT_MS', 60000)),
  },
};

config.dbFile = path.join(config.dataDir, 'eshop.sqlite');
config.uploadsDir = path.join(config.dataDir, 'uploads');
config.outboxDir = path.join(config.dataDir, 'outbox');
config.pohodaExportDir = path.join(config.dataDir, 'pohoda-export');

for (const dir of [config.dataDir, config.uploadsDir, config.outboxDir, config.pohodaExportDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

module.exports = config;
