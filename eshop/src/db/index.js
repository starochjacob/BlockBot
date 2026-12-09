// Připojení k SQLite (vestavěný modul node:sqlite – žádné nativní závislosti).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

let db = null;

function open(file = config.dbFile) {
  if (db) return db;
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  return db;
}

// Sloupce přidané v novějších verzích – starší databáze je dostanou při startu.
const ADDED_COLUMNS = [
  ['products', 'label', "TEXT NOT NULL DEFAULT ''"],
  ['orders', 'pickup_point_id', "TEXT NOT NULL DEFAULT ''"],
  ['orders', 'qty_discount_pct', 'REAL NOT NULL DEFAULT 0'],
  ['orders', 'qty_discount', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'coupon_code', "TEXT NOT NULL DEFAULT ''"],
  ['orders', 'coupon_discount', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'payment_trans_id', "TEXT NOT NULL DEFAULT ''"],
  ['orders', 'payment_url', "TEXT NOT NULL DEFAULT ''"],
  ['orders', 'payment_state', "TEXT NOT NULL DEFAULT ''"],
];

function migrate(d) {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const cols = d.prepare(`PRAGMA table_info(${table})`).all();
    if (cols.length && !cols.some((c) => c.name === column)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

function conn() {
  return db || open();
}

const stmtCache = new Map();
function prepare(sql) {
  const d = conn();
  let st = stmtCache.get(sql);
  if (!st) {
    st = d.prepare(sql);
    // Dovolí předat celý objekt (např. řádek formuláře) – nepoužité klíče se ignorují.
    if (typeof st.setAllowUnknownNamedParameters === 'function') st.setAllowUnknownNamedParameters(true);
    stmtCache.set(sql, st);
  }
  return st;
}

// Pojmenované parametry (:name) i poziční (?) – objekt nebo pole.
function args(params) {
  if (params === undefined) return [];
  if (Array.isArray(params)) return params;
  if (params !== null && typeof params === 'object') {
    const named = {};
    for (const [k, v] of Object.entries(params)) named[k] = v === undefined ? null : typeof v === 'boolean' ? Number(v) : v;
    return [named];
  }
  return [params];
}

const plain = (row) => (row ? { ...row } : row);

module.exports = {
  open,
  conn,
  get: (sql, params) => plain(prepare(sql).get(...args(params))),
  all: (sql, params) => prepare(sql).all(...args(params)).map(plain),
  run: (sql, params) => prepare(sql).run(...args(params)),
  exec: (sql) => conn().exec(sql),
  // Transakce: vše uvnitř fn() proběhne celé, nebo vůbec.
  tx(fn) {
    const d = conn();
    if (d.isTransaction) return fn();
    d.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      d.exec('COMMIT');
      return result;
    } catch (err) {
      d.exec('ROLLBACK');
      throw err;
    }
  },
  close() {
    if (db) db.close();
    db = null;
    stmtCache.clear();
  },
};
