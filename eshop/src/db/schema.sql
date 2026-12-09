-- Schéma databáze e-shopu (SQLite). Částky jsou v haléřích (celá čísla), ceny vč. DPH.

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer',      -- customer | admin
  first_name    TEXT NOT NULL DEFAULT '',
  last_name     TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  company       TEXT NOT NULL DEFAULT '',
  ico           TEXT NOT NULL DEFAULT '',
  dic           TEXT NOT NULL DEFAULT '',
  street        TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL DEFAULT '',
  zip           TEXT NOT NULL DEFAULT '',
  country       TEXT NOT NULL DEFAULT 'CZ',
  newsletter    INTEGER NOT NULL DEFAULT 0,
  points        INTEGER NOT NULL DEFAULT 0,             -- aktuální zůstatek bodů
  total_spent   INTEGER NOT NULL DEFAULT 0,             -- útrata za vyřízené objednávky (haléře, zboží po slevách)
  tier_override TEXT,                                   -- ručně nastavená úroveň (admin), jinak podle útraty
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
  data       TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id                INTEGER PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  code              TEXT NOT NULL UNIQUE,               -- kód zásoby (stejný jako v POHODĚ)
  ean               TEXT NOT NULL DEFAULT '',
  name              TEXT NOT NULL,
  category_id       INTEGER REFERENCES categories(id),
  wine_type         TEXT NOT NULL DEFAULT 'white',      -- white | red | rose | sparkling
  producer          TEXT NOT NULL DEFAULT '',
  country           TEXT NOT NULL DEFAULT '',
  region            TEXT NOT NULL DEFAULT '',
  variety           TEXT NOT NULL DEFAULT '',
  vintage           INTEGER,
  quality           TEXT NOT NULL DEFAULT '',           -- přívlastek / DOC / DOCG
  sweetness         TEXT NOT NULL DEFAULT '',
  volume_ml         INTEGER NOT NULL DEFAULT 750,
  alcohol           REAL,
  residual_sugar    REAL,
  acidity           REAL,
  serving_temp      TEXT NOT NULL DEFAULT '',
  food_pairing      TEXT NOT NULL DEFAULT '',
  short_description TEXT NOT NULL DEFAULT '',
  description       TEXT NOT NULL DEFAULT '',
  price             INTEGER NOT NULL,                   -- haléře vč. DPH
  old_price         INTEGER,
  vat_rate          INTEGER NOT NULL DEFAULT 21,
  stock             INTEGER NOT NULL DEFAULT 0,
  image             TEXT,
  featured          INTEGER NOT NULL DEFAULT 0,
  label             TEXT NOT NULL DEFAULT '',           -- štítek na kartě: Novinka, Tip sommeliéra…
  active            INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS products_category ON products(category_id);

CREATE TABLE IF NOT EXISTS counters (
  name  TEXT NOT NULL,
  year  INTEGER NOT NULL,
  value INTEGER NOT NULL,
  PRIMARY KEY (name, year)
);

CREATE TABLE IF NOT EXISTS orders (
  id                INTEGER PRIMARY KEY,
  number            TEXT NOT NULL UNIQUE,
  access_token      TEXT NOT NULL,                      -- odkaz na objednávku pro nepřihlášené
  user_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status            TEXT NOT NULL DEFAULT 'new',        -- new | accepted | paid | shipped | completed | cancelled
  email             TEXT NOT NULL,
  phone             TEXT NOT NULL DEFAULT '',
  first_name        TEXT NOT NULL DEFAULT '',
  last_name         TEXT NOT NULL DEFAULT '',
  company           TEXT NOT NULL DEFAULT '',
  ico               TEXT NOT NULL DEFAULT '',
  dic               TEXT NOT NULL DEFAULT '',
  street            TEXT NOT NULL DEFAULT '',
  city              TEXT NOT NULL DEFAULT '',
  zip               TEXT NOT NULL DEFAULT '',
  country           TEXT NOT NULL DEFAULT 'CZ',
  ship_same         INTEGER NOT NULL DEFAULT 1,
  ship_name         TEXT NOT NULL DEFAULT '',
  ship_company      TEXT NOT NULL DEFAULT '',
  ship_street       TEXT NOT NULL DEFAULT '',
  ship_city         TEXT NOT NULL DEFAULT '',
  ship_zip          TEXT NOT NULL DEFAULT '',
  ship_country      TEXT NOT NULL DEFAULT 'CZ',
  pickup_point      TEXT NOT NULL DEFAULT '',
  pickup_point_id   TEXT NOT NULL DEFAULT '',             -- ID výdejního místa Zásilkovny (z widgetu)
  shipping_method   TEXT NOT NULL,
  shipping_label    TEXT NOT NULL,
  shipping_price    INTEGER NOT NULL DEFAULT 0,
  payment_method    TEXT NOT NULL,
  payment_label     TEXT NOT NULL,
  payment_price     INTEGER NOT NULL DEFAULT 0,
  items_total       INTEGER NOT NULL,                   -- zboží před slevami
  tier_code         TEXT,
  tier_discount_pct REAL NOT NULL DEFAULT 0,
  tier_discount     INTEGER NOT NULL DEFAULT 0,
  qty_discount_pct  REAL NOT NULL DEFAULT 0,              -- množstevní sleva (karton)
  qty_discount      INTEGER NOT NULL DEFAULT 0,
  coupon_code       TEXT NOT NULL DEFAULT '',
  coupon_discount   INTEGER NOT NULL DEFAULT 0,
  points_used       INTEGER NOT NULL DEFAULT 0,
  points_discount   INTEGER NOT NULL DEFAULT 0,
  points_earned     INTEGER NOT NULL DEFAULT 0,
  points_credited   INTEGER NOT NULL DEFAULT 0,
  rounding          INTEGER NOT NULL DEFAULT 0,
  total             INTEGER NOT NULL,
  vat_payer         INTEGER NOT NULL DEFAULT 1,
  variable_symbol   TEXT NOT NULL,
  note              TEXT NOT NULL DEFAULT '',
  internal_note     TEXT NOT NULL DEFAULT '',
  invoice_number    TEXT,
  invoice_date      TEXT,
  invoice_tax_date  TEXT,
  invoice_due_date  TEXT,
  pohoda_order_state    TEXT,                           -- queued | sent | exported | error
  pohoda_order_number   TEXT,
  pohoda_invoice_state  TEXT,
  pohoda_invoice_number TEXT,
  payment_trans_id  TEXT NOT NULL DEFAULT '',             -- platební brána: ID transakce
  payment_url       TEXT NOT NULL DEFAULT '',             -- platební brána: odkaz na zaplacení
  payment_state     TEXT NOT NULL DEFAULT '',             -- platební brána: PENDING | PAID | CANCELLED
  paid_at           TEXT,
  shipped_at        TEXT,
  completed_at      TEXT,
  cancelled_at      TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  id           INTEGER PRIMARY KEY,
  order_id     INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id   INTEGER REFERENCES products(id) ON DELETE SET NULL,
  code         TEXT NOT NULL,
  name         TEXT NOT NULL,
  quantity     INTEGER NOT NULL,
  unit_price   INTEGER NOT NULL,                        -- haléře vč. DPH před slevou
  vat_rate     INTEGER NOT NULL,
  discount_pct REAL NOT NULL DEFAULT 0,
  line_total   INTEGER NOT NULL                         -- po slevě
);
CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id         INTEGER PRIMARY KEY,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id   INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  points     INTEGER NOT NULL,                          -- kladné = připsáno, záporné = čerpáno
  type       TEXT NOT NULL,                             -- bonus | earn | redeem | refund | revert | adjust
  note       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS loyalty_user ON loyalty_transactions(user_id);

CREATE TABLE IF NOT EXISTS pohoda_jobs (
  id              INTEGER PRIMARY KEY,
  type            TEXT NOT NULL,                        -- order | invoice | stock
  order_id        INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'pending',      -- pending | done | error | waiting_export | exported
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  request_xml     TEXT,
  response_xml    TEXT,
  result          TEXT,
  error           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS pohoda_jobs_status ON pohoda_jobs(status, next_attempt_at);

-- Hodnocení vín od zákazníků (zveřejní se po schválení, ověřený nákup hned)
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  author      TEXT NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text        TEXT NOT NULL DEFAULT '',
  verified    INTEGER NOT NULL DEFAULT 0,                 -- autor víno u nás koupil
  status      TEXT NOT NULL DEFAULT 'pending',            -- pending | published | hidden
  reply       TEXT NOT NULL DEFAULT '',                   -- odpověď obchodu
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS reviews_product ON reviews(product_id, status);

-- Slevové kódy
CREATE TABLE IF NOT EXISTS coupons (
  id             INTEGER PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  kind           TEXT NOT NULL DEFAULT 'percent',         -- percent | amount
  value          INTEGER NOT NULL,                        -- procenta, nebo haléře
  min_total      INTEGER NOT NULL DEFAULT 0,              -- minimální hodnota zboží (haléře)
  valid_from     TEXT,                                    -- YYYY-MM-DD
  valid_to       TEXT,
  max_uses       INTEGER,                                 -- NULL = bez omezení
  once_per_email INTEGER NOT NULL DEFAULT 1,
  source         TEXT NOT NULL DEFAULT 'admin',           -- admin | newsletter
  note           TEXT NOT NULL DEFAULT '',
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Odběratelé novinek
CREATE TABLE IF NOT EXISTS newsletter (
  id              INTEGER PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  coupon_code     TEXT,
  source          TEXT NOT NULL DEFAULT 'web',
  token           TEXT NOT NULL,                          -- pro odhlášení odkazem
  unsubscribed_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Hlídací pes: e-mail, až bude víno znovu skladem
CREATE TABLE IF NOT EXISTS stock_alerts (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  email       TEXT NOT NULL COLLATE NOCASE,
  notified_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (product_id, email)
);

-- Bannery na úvodní stránce
CREATE TABLE IF NOT EXISTS banners (
  id            INTEGER PRIMARY KEY,
  placement     TEXT NOT NULL DEFAULT 'main',             -- main (velký) | side (menší vpravo)
  title         TEXT NOT NULL,
  text          TEXT NOT NULL DEFAULT '',
  button        TEXT NOT NULL DEFAULT '',
  link          TEXT NOT NULL DEFAULT '/',
  theme         TEXT NOT NULL DEFAULT 'sede',             -- barva pozadí: sampanske, zelene, ruzove, modre, sede
  product_codes TEXT NOT NULL DEFAULT '',                 -- kódy lahví, které se v banneru ukážou
  image         TEXT,                                     -- vlastní grafika místo lahví
  sort          INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  valid_from    TEXT,
  valid_to      TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
