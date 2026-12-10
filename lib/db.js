// Base de datos local (SQLite integrado en Node 24, sin dependencias externas).
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'tracker.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#4f46e5',
  currency TEXT DEFAULT 'ARS',
  site_id TEXT DEFAULT 'MLA',
  notes TEXT DEFAULT '',
  demo INTEGER DEFAULT 0,
  fx_meta REAL DEFAULT 1,            -- multiplica el gasto de Meta (p. ej. cuenta en USD y marca en ARS)
  tax_pct REAL DEFAULT 0,            -- percepciones / IIBB / impuestos sobre ventas (%)
  financing_pct REAL DEFAULT 0,      -- costo de cuotas sobre ventas (%)
  other_pct REAL DEFAULT 0,          -- otros costos variables sobre ventas (%)
  per_order_cost REAL DEFAULT 0,     -- empaque u otros costos fijos por orden
  layout TEXT DEFAULT NULL,          -- JSON: métricas del tablero
  ads_columns TEXT DEFAULT NULL,     -- JSON: columnas de la tabla de anuncios
  targets TEXT DEFAULT '{}',         -- JSON: objetivo por métrica
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meta_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  name TEXT,
  currency TEXT,
  last_sync TEXT,
  UNIQUE(brand_id, account_id)
);

CREATE TABLE IF NOT EXISTS ml_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  nickname TEXT,
  site_id TEXT,
  access_token TEXT,
  refresh_token TEXT,
  expires_at INTEGER,
  last_sync TEXT,
  UNIQUE(brand_id, user_id)
);

CREATE TABLE IF NOT EXISTS meta_insights (
  brand_id INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  level TEXT NOT NULL,               -- 'ad' o 'account'
  entity_id TEXT NOT NULL,
  date TEXT NOT NULL,
  campaign_id TEXT, campaign_name TEXT,
  adset_id TEXT, adset_name TEXT,
  ad_id TEXT, ad_name TEXT,
  spend REAL DEFAULT 0, impressions REAL DEFAULT 0, reach REAL DEFAULT 0,
  clicks REAL DEFAULT 0, link_clicks REAL DEFAULT 0, landing_views REAL DEFAULT 0,
  purchases REAL DEFAULT 0, purchase_value REAL DEFAULT 0,
  add_to_cart REAL DEFAULT 0, checkouts REAL DEFAULT 0, messages REAL DEFAULT 0,
  video_3s REAL DEFAULT 0, thruplay REAL DEFAULT 0,
  video_p25 REAL DEFAULT 0, video_p50 REAL DEFAULT 0, video_p75 REAL DEFAULT 0, video_p100 REAL DEFAULT 0,
  PRIMARY KEY (brand_id, level, entity_id, date)
);
CREATE INDEX IF NOT EXISTS ix_mi_brand_date ON meta_insights(brand_id, level, date);

CREATE TABLE IF NOT EXISTS meta_ads (
  brand_id INTEGER NOT NULL,
  ad_id TEXT NOT NULL,
  status TEXT, thumbnail TEXT,
  PRIMARY KEY (brand_id, ad_id)
);
CREATE TABLE IF NOT EXISTS meta_objects (
  brand_id INTEGER NOT NULL,
  object_id TEXT NOT NULL,
  level TEXT, status TEXT, daily_budget REAL,
  PRIMARY KEY (brand_id, object_id)
);

CREATE TABLE IF NOT EXISTS ml_orders (
  id TEXT NOT NULL,
  brand_id INTEGER NOT NULL,
  ml_user_id TEXT,
  date TEXT NOT NULL,                -- AAAA-MM-DD (hora local de ML)
  datetime TEXT,
  status TEXT,
  cancelled INTEGER DEFAULT 0,
  total_amount REAL DEFAULT 0,       -- suma de productos
  paid_amount REAL DEFAULT 0,
  sale_fee REAL DEFAULT 0,           -- comisión ML total de la orden
  shipping_cost REAL DEFAULT 0,      -- lo que paga el vendedor por el envío
  shipping_id TEXT,
  logistic_type TEXT,
  installments INTEGER,
  taxes_amount REAL DEFAULT 0,
  buyer_id TEXT,
  pack_id TEXT,
  tags TEXT,
  units INTEGER DEFAULT 0,
  PRIMARY KEY (brand_id, id)
);
CREATE INDEX IF NOT EXISTS ix_mo_brand_date ON ml_orders(brand_id, date);

CREATE TABLE IF NOT EXISTS ml_order_items (
  brand_id INTEGER NOT NULL,
  order_id TEXT NOT NULL,
  item_id TEXT, variation_id TEXT, sku TEXT, title TEXT,
  quantity INTEGER, unit_price REAL, sale_fee REAL, listing_type TEXT
);
CREATE INDEX IF NOT EXISTS ix_moi ON ml_order_items(brand_id, order_id);

CREATE TABLE IF NOT EXISTS ml_items (
  brand_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT, sku TEXT, price REAL, available_quantity INTEGER,
  status TEXT, listing_type TEXT, logistic_type TEXT, thumbnail TEXT, permalink TEXT,
  PRIMARY KEY (brand_id, item_id)
);

CREATE TABLE IF NOT EXISTS products (
  brand_id INTEGER NOT NULL,
  sku TEXT NOT NULL,
  title TEXT,
  unit_cost REAL DEFAULT 0,
  PRIMARY KEY (brand_id, sku)
);

CREATE TABLE IF NOT EXISTS fixed_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  month TEXT NOT NULL,               -- AAAA-MM
  name TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS metrics (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  formula TEXT NOT NULL,
  format TEXT DEFAULT 'num',         -- money | pct | num | ratio | int
  better TEXT DEFAULT 'up',          -- up | down
  grp TEXT DEFAULT 'Personalizadas',
  description TEXT DEFAULT '',
  builtin INTEGER DEFAULT 0,
  sort INTEGER DEFAULT 1000
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'equipo',   -- admin | equipo | cliente
  brand_ids TEXT DEFAULT '[]',           -- JSON: marcas que ve un cliente
  created_at TEXT DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER,
  source TEXT,
  started TEXT,
  finished TEXT,
  ok INTEGER,
  message TEXT
);
`);

// Columnas agregadas después de la primera versión (las bases viejas se actualizan solas).
const brandCols = db.prepare('PRAGMA table_info(brands)').all().map((c) => c.name);
if (!brandCols.includes('meta_token')) db.exec("ALTER TABLE brands ADD COLUMN meta_token TEXT DEFAULT ''"); // token de Meta propio de la marca
// Datos de conexión de cada marca: cada cliente conecta su propio Meta y su propio Mercado Libre.
for (const [col, def] of [['meta_token_expires', 'INTEGER DEFAULT 0'], ['meta_token_user', "TEXT DEFAULT ''"],
  ['meta_app_id', "TEXT DEFAULT ''"], ['meta_app_secret', "TEXT DEFAULT ''"], ['meta_config_id', "TEXT DEFAULT ''"],
  ['ml_client_id', "TEXT DEFAULT ''"], ['ml_client_secret', "TEXT DEFAULT ''"]]) {
  if (!brandCols.includes(col)) db.exec(`ALTER TABLE brands ADD COLUMN ${col} ${def}`);
}
// Cada cuenta de Mercado Libre recuerda con qué app se conectó, para poder renovar su token con la misma.
const mlCols = db.prepare('PRAGMA table_info(ml_accounts)').all().map((c) => c.name);
for (const col of ['client_id', 'client_secret']) if (!mlCols.includes(col)) db.exec(`ALTER TABLE ml_accounts ADD COLUMN ${col} TEXT DEFAULT ''`);
// Ya no existen conexiones de la agencia: se borran el token y las apps que se hubieran cargado en Ajustes de agencia.
db.exec("DELETE FROM settings WHERE key IN ('meta_token', 'meta_app_id', 'meta_app_secret', 'meta_config_id', 'ml_client_id', 'ml_client_secret', 'ml_redirect_uri')");

function getSetting(key, def = '') {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? r.value : def;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value == null ? '' : String(value));
}

// Ejecuta varias escrituras en una sola transacción.
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, getSetting, setSetting, tx, DATA_DIR };
