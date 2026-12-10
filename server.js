// DEC Tracker: panel de agencia para Meta Ads + Mercado Libre. Sin dependencias: node server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, getSetting, setSetting, DATA_DIR } = require('./lib/db');
const backup = require('./lib/backup');
const M = require('./lib/metrics');
const meta = require('./lib/meta');
const ml = require('./lib/ml');
const sync = require('./lib/sync');
const { createDemoBrand } = require('./lib/demo');
const A = require('./lib/auth');

const PORT = Number(process.env.PORT || 4321);
const HOST = process.env.HOST || '127.0.0.1';
// En Render, si no se cargó PUBLIC_URL, se usa la dirección que Render le da al servicio.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
if (!getSetting('state_secret')) setSetting('state_secret', crypto.randomBytes(24).toString('hex'));
M.seedMetrics();
A.bootstrapAdmin();

// ---------- permisos ----------
// Sin sesión: login, estado y la vuelta de Mercado Libre (protegida por el "state" firmado).
const PUBLIC_ROUTES = new Set(['GET /api/auth/me', 'POST /api/auth/login', 'POST /api/auth/setup', 'GET /api/ml/callback', 'GET /api/meta/callback']);
// Por defecto: leer = cualquier usuario con acceso a la marca; escribir = admin o equipo.
const PERMS = {
  'GET /api/settings': 'edit', 'PUT /api/settings': 'admin', 'GET /api/meta/adaccounts': 'edit', 'GET /api/brands/:id/ml/auth-url': 'edit', 'GET /api/brands/:id/meta/auth-url': 'edit',
  'GET /api/brands/:id/sync-log': 'edit', 'GET /api/brands/:id/fixed-costs': 'edit', 'POST /api/demo': 'admin', 'DELETE /api/brands/:id': 'admin',
  'GET /api/users': 'admin', 'POST /api/users': 'admin', 'PUT /api/users/:uid': 'admin', 'DELETE /api/users/:uid': 'admin',
  'POST /api/auth/logout': 'any', 'POST /api/auth/password': 'any',
  'GET /api/backup': 'admin', 'POST /api/backup': 'admin',
};

// ---------- utilidades ----------
const routes = [];
function route(method, pattern, handler) {
  const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  const sig = `${method} ${pattern}`;
  routes.push({ method, re, keys, handler, sig, public: PUBLIC_ROUTES.has(sig), perm: PERMS[sig] || (method === 'GET' ? 'any' : 'edit') });
}
const deny = (msg = 'No tenés permiso para esto', status = 403) => Object.assign(new Error(msg), { status });
function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}
async function readBody(req) {
  let raw = ''; for await (const c of req) raw += c;
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
}
function today() { return new Date().toISOString().slice(0, 10); }
function range(q) {
  const to = /^\d{4}-\d{2}-\d{2}$/.test(q.get('to') || '') ? q.get('to') : today();
  let from = q.get('from');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '')) { const d = new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 29); from = d.toISOString().slice(0, 10); }
  if (from > to) throw Object.assign(new Error('La fecha "desde" es posterior a "hasta"'), { status: 400 });
  return [from, to];
}
function brandOr404(id) {
  const b = db.prepare('SELECT * FROM brands WHERE id = ?').get(Number(id));
  if (!b) throw Object.assign(new Error('Marca inexistente'), { status: 404 });
  return b;
}
function parseJSON(s, def) { try { const v = s ? JSON.parse(s) : null; return v ?? def; } catch { return def; } }
function brandOut(b) {
  // Tokens y claves secretas nunca salen del servidor: solo se avisa si están cargados.
  const { meta_token: mt, meta_app_secret: mas, ml_client_secret: mls, ...rest } = b;
  return {
    ...rest, meta_token_set: !!mt, meta_token_hint: mt ? `…${mt.slice(-6)}` : '', meta_app_secret_set: !!mas, ml_secret_set: !!mls, layout: parseJSON(b.layout, M.DEFAULT_LAYOUT), ads_columns: parseJSON(b.ads_columns, M.DEFAULT_ADS_COLUMNS), targets: parseJSON(b.targets, {}),
    meta_accounts: db.prepare('SELECT id, account_id, name, currency, last_sync FROM meta_accounts WHERE brand_id = ?').all(b.id),
    ml_accounts: db.prepare('SELECT id, user_id, nickname, site_id, last_sync, expires_at FROM ml_accounts WHERE brand_id = ?').all(b.id),
    syncing: sync.isRunning(b.id),
  };
}
const BRAND_FIELDS = ['name', 'color', 'currency', 'site_id', 'notes', 'fx_meta', 'tax_pct', 'financing_pct', 'other_pct', 'per_order_cost'];

// ---------- marcas ----------
route('GET', '/api/brands', (req, q) => {
  const [from, to] = range(q);
  return db.prepare('SELECT * FROM brands ORDER BY demo, name').all().filter((b) => A.canSeeBrand(req.user, b.id))
    .map((b) => ({ ...brandOut(b), quick: M.brandQuick(b.id, from, to) }));
});
route('POST', '/api/brands', async (req) => {
  const b = await readBody(req);
  if (!b.name || !String(b.name).trim()) throw Object.assign(new Error('Poné el nombre de la marca'), { status: 400 });
  const id = db.prepare(`INSERT INTO brands(name, color, currency, site_id, notes) VALUES (?,?,?,?,?)`)
    .run(String(b.name).trim(), b.color || '#4f46e5', b.currency || 'ARS', b.site_id || 'MLA', b.notes || '').lastInsertRowid;
  return brandOut(brandOr404(id));
});
route('GET', '/api/brands/:id', (req, q, p) => brandOut(brandOr404(p.id)));
route('PUT', '/api/brands/:id', async (req, q, p) => {
  brandOr404(p.id); const b = await readBody(req);
  for (const f of BRAND_FIELDS) if (f in b) db.prepare(`UPDATE brands SET ${f} = ? WHERE id = ?`).run(b[f], Number(p.id));
  for (const f of ['layout', 'ads_columns', 'targets']) if (f in b) db.prepare(`UPDATE brands SET ${f} = ? WHERE id = ?`).run(JSON.stringify(b[f]), Number(p.id));
  // Token de Meta propio de la marca (del Business Manager del cliente). Vacío = no cambiar; meta_token_clear = quitarlo.
  if (b.meta_token_clear === true) db.prepare("UPDATE brands SET meta_token = '', meta_token_expires = 0, meta_token_user = '' WHERE id = ?").run(Number(p.id));
  else if (typeof b.meta_token === 'string' && b.meta_token.trim()) {
    const t = b.meta_token.trim();
    if (t.length > 1000 || /\s/.test(t)) throw Object.assign(new Error('Ese token no parece válido: copialo de nuevo desde Meta'), { status: 400 });
    try { await meta.checkToken(t); } catch (e) { throw Object.assign(new Error(`Meta rechazó ese token, no se guardó (${e.message.replace(/^Meta: /, '')}). Copialo de nuevo completo.`), { status: 400 }); }
    db.prepare("UPDATE brands SET meta_token = ?, meta_token_expires = 0, meta_token_user = '' WHERE id = ?").run(t, Number(p.id));
    await meta.autoAddAccounts(Number(p.id));
  }
  // Datos de las apps de Meta y Mercado Libre propias de la marca. Las claves secretas vacías no se cambian.
  // Los ID de Meta y Mercado Libre son solo números: se sacan espacios y se avisa si pegaron otra cosa.
  const NOMBRES = { meta_app_id: 'El App ID de Meta (Configuración de la app → Básica → Identificador de la app)', meta_config_id: 'El ID de configuración de Meta', ml_client_id: 'El App ID de Mercado Libre' };
  for (const f of ['meta_app_id', 'meta_config_id', 'ml_client_id']) {
    if (typeof b[f] !== 'string') continue;
    const v = b[f].replace(/\s+/g, '');
    if (v && !/^\d+$/.test(v)) throw Object.assign(new Error(`${NOMBRES[f]} son solo números. Revisá que hayas copiado el dato correcto.`), { status: 400 });
    if (f === 'meta_config_id' && v && v === String(b.meta_app_id || '').replace(/\s+/g, '')) throw Object.assign(new Error('Pusiste el mismo número en App ID y en ID de configuración. El App ID está en Configuración de la app → Básica; el de configuración, en Inicio de sesión con Facebook para empresas → Configuraciones.'), { status: 400 });
    db.prepare(`UPDATE brands SET ${f} = ? WHERE id = ?`).run(v, Number(p.id));
  }
  for (const f of ['meta_app_secret', 'ml_client_secret']) if (typeof b[f] === 'string' && b[f].trim()) db.prepare(`UPDATE brands SET ${f} = ? WHERE id = ?`).run(b[f].trim(), Number(p.id));
  return brandOut(brandOr404(p.id));
});
route('DELETE', '/api/brands/:id', (req, q, p) => {
  const id = Number(brandOr404(p.id).id);
  for (const t of ['meta_insights', 'meta_ads', 'meta_objects', 'ml_orders', 'ml_order_items', 'ml_items', 'products', 'fixed_costs', 'sync_log'])
    db.prepare(`DELETE FROM ${t} WHERE brand_id = ?`).run(id);
  db.prepare('DELETE FROM brands WHERE id = ?').run(id);
  return { ok: true };
});
route('POST', '/api/demo', () => brandOut(brandOr404(createDemoBrand())));

// ---------- tablero ----------
route('GET', '/api/brands/:id/summary', (req, q, p) => { brandOr404(p.id); const [f, t] = range(q); return M.brandSummary(Number(p.id), f, t); });
route('GET', '/api/brands/:id/ads', (req, q, p) => {
  brandOr404(p.id); const [f, t] = range(q); const level = ['campaign', 'adset', 'ad'].includes(q.get('level')) ? q.get('level') : 'campaign';
  return M.adsTable(Number(p.id), f, t, level);
});

function orderRows(brand, from, to, limit, offset, search) {
  const where = ['o.brand_id = ?', 'o.date BETWEEN ? AND ?']; const args = [brand.id, from, to];
  if (search) { where.push('(o.id LIKE ? OR EXISTS (SELECT 1 FROM ml_order_items x WHERE x.brand_id = o.brand_id AND x.order_id = o.id AND (x.title LIKE ? OR x.sku LIKE ?)))'); args.push(`%${search}%`, `%${search}%`, `%${search}%`); }
  const total = db.prepare(`SELECT COUNT(*) n FROM ml_orders o WHERE ${where.join(' AND ')}`).get(...args).n;
  const orders = db.prepare(`SELECT o.* FROM ml_orders o WHERE ${where.join(' AND ')} ORDER BY o.datetime DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  const itemsQ = db.prepare(`SELECT i.*, COALESCE(p.unit_cost, 0) unit_cost FROM ml_order_items i
    LEFT JOIN products p ON p.brand_id = i.brand_id AND p.sku = COALESCE(NULLIF(i.sku, ''), i.item_id) WHERE i.brand_id = ? AND i.order_id = ?`);
  const rows = orders.map((o) => {
    const items = itemsQ.all(brand.id, o.id);
    const cogs = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
    const taxes = o.total_amount * (brand.tax_pct || 0) / 100;
    const financing = o.total_amount * (brand.financing_pct || 0) / 100;
    const other = o.total_amount * (brand.other_pct || 0) / 100;
    const perOrder = brand.per_order_cost || 0;
    const net = o.total_amount - o.sale_fee - o.shipping_cost - taxes - financing;
    const contribution = net - other - perOrder - cogs;
    const alerts = [];
    if (o.cancelled) alerts.push('Cancelada');
    if (items.some((i) => !i.unit_cost)) alerts.push('Sin costo de producto');
    if (!o.cancelled && contribution < 0) alerts.push('Margen negativo');
    if (o.shipping_cost > 0) alerts.push('Envío a cargo');
    return { ...o, items, cogs, taxes, financing, other, per_order: perOrder, net, contribution, margin: o.total_amount ? contribution / o.total_amount : null, alerts };
  });
  return { total, rows };
}
route('GET', '/api/brands/:id/orders', (req, q, p) => {
  const b = brandOr404(p.id); const [f, t] = range(q);
  const limit = Math.min(Number(q.get('limit')) || 50, 500); const offset = Number(q.get('offset')) || 0;
  return orderRows(b, f, t, limit, offset, q.get('q') || '');
});
route('GET', '/api/brands/:id/orders.csv', (req, q, p, res) => {
  const b = brandOr404(p.id); const [f, t] = range(q);
  const { rows } = orderRows(b, f, t, 100000, 0, q.get('q') || '');
  const head = ['orden', 'fecha', 'estado', 'productos', 'unidades', 'facturacion', 'comision_ml', 'envio', 'impuestos', 'cuotas', 'otros', 'costo_por_orden', 'costo_producto', 'contribucion', 'margen', 'alertas'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.join(';')].concat(rows.map((r) => [r.id, r.datetime, r.status, r.items.map((i) => `${i.quantity}x ${i.title}`).join(' + '), r.units,
    r.total_amount, r.sale_fee, r.shipping_cost, r.taxes, r.financing, r.other, r.per_order, r.cogs, r.contribution, r.margin, r.alerts.join(', ')]
    .map((v) => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : esc(v)).join(';')));
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="ordenes_${b.name.replace(/\W+/g, '_')}_${f}_${t}.csv"` });
  res.end('﻿' + lines.join('\r\n'));
  return undefined;
});

route('GET', '/api/brands/:id/products', (req, q, p) => {
  const b = brandOr404(p.id); const [f, t] = range(q);
  const d30 = new Date(); d30.setUTCDate(d30.getUTCDate() - 29); const from30 = d30.toISOString().slice(0, 10);
  // Venta de cada línea; el envío y el costo por orden se reparten según el peso de la línea en la orden.
  const lines = db.prepare(`SELECT COALESCE(NULLIF(i.sku, ''), i.item_id) sku, i.quantity, i.unit_price, i.sale_fee, i.listing_type,
      o.total_amount, o.shipping_cost, o.id order_id
    FROM ml_order_items i JOIN ml_orders o ON o.brand_id = i.brand_id AND o.id = i.order_id
    WHERE i.brand_id = ? AND o.cancelled = 0 AND o.date BETWEEN ? AND ?`).all(b.id, f, t);
  const products = Object.fromEntries(db.prepare('SELECT * FROM products WHERE brand_id = ?').all(b.id).map((x) => [x.sku, x]));
  const stock = {};
  for (const it of db.prepare('SELECT sku, SUM(available_quantity) q, COUNT(*) n, GROUP_CONCAT(item_id) ids, MAX(price) price, MAX(listing_type) lt, MAX(logistic_type) lg, MAX(thumbnail) th FROM ml_items WHERE brand_id = ? AND status != ? GROUP BY sku').all(b.id, 'closed'))
    stock[it.sku] = it;
  const last30 = Object.fromEntries(db.prepare(`SELECT COALESCE(NULLIF(i.sku, ''), i.item_id) sku, SUM(i.quantity) u FROM ml_order_items i
    JOIN ml_orders o ON o.brand_id = i.brand_id AND o.id = i.order_id WHERE i.brand_id = ? AND o.cancelled = 0 AND o.date >= ? GROUP BY 1`).all(b.id, from30).map((x) => [x.sku, x.u]));
  const agg = {};
  const pct = ((b.tax_pct || 0) + (b.financing_pct || 0) + (b.other_pct || 0)) / 100;
  for (const l of lines) {
    const a = agg[l.sku] ||= { sku: l.sku, units: 0, sales: 0, ml_fees: 0, shipping: 0, pct_costs: 0, per_order: 0, orders: new Set(), listing: {} };
    const sale = l.unit_price * l.quantity; const share = l.total_amount ? sale / l.total_amount : 1;
    a.units += l.quantity; a.sales += sale; a.ml_fees += (l.sale_fee || 0) * l.quantity; a.shipping += l.shipping_cost * share;
    a.pct_costs += sale * pct; a.per_order += (b.per_order_cost || 0) * share; a.orders.add(l.order_id);
    a.listing[l.listing_type] = (a.listing[l.listing_type] || 0) + l.quantity;
  }
  const skus = new Set([...Object.keys(agg), ...Object.keys(products)]);
  return [...skus].map((sku) => {
    const a = agg[sku] || { units: 0, sales: 0, ml_fees: 0, shipping: 0, pct_costs: 0, per_order: 0, orders: new Set(), listing: {} };
    const pr = products[sku] || {}; const st = stock[sku];
    const cogs = a.units * (pr.unit_cost || 0);
    const contribution = a.sales - a.ml_fees - a.shipping - a.pct_costs - a.per_order - cogs;
    const daily = (last30[sku] || 0) / 30;
    return {
      sku, title: pr.title || st?.sku || sku, unit_cost: pr.unit_cost || 0, units: a.units, orders: a.orders.size, sales: a.sales, ml_fees: a.ml_fees,
      shipping: a.shipping, other_costs: a.pct_costs + a.per_order, cogs, contribution, margin: a.sales ? contribution / a.sales : null,
      unit_contribution: a.units ? contribution / a.units : null, listing: a.listing,
      stock: st ? st.q : null, listings: st ? st.n : 0, price: st?.price ?? null, logistic: st?.lg || '', thumbnail: st?.th || null,
      days_left: st && daily > 0 ? st.q / daily : null, daily_units: daily,
    };
  }).sort((x, y) => y.sales - x.sales || x.sku.localeCompare(y.sku));
});
route('PUT', '/api/brands/:id/products/:sku', async (req, q, p) => {
  brandOr404(p.id); const b = await readBody(req); const sku = decodeURIComponent(p.sku);
  db.prepare(`INSERT INTO products(brand_id, sku, title, unit_cost) VALUES (?,?,?,?)
    ON CONFLICT(brand_id, sku) DO UPDATE SET unit_cost = excluded.unit_cost, title = COALESCE(?, products.title)`)
    .run(Number(p.id), sku, b.title || sku, Number(b.unit_cost) || 0, b.title || null);
  return { ok: true };
});

// ---------- costos fijos ----------
route('GET', '/api/brands/:id/fixed-costs', (req, q, p) => db.prepare('SELECT * FROM fixed_costs WHERE brand_id = ? ORDER BY month DESC, id').all(Number(brandOr404(p.id).id)));
route('POST', '/api/brands/:id/fixed-costs', async (req, q, p) => {
  brandOr404(p.id); const b = await readBody(req);
  if (!/^\d{4}-\d{2}$/.test(b.month || '') || !b.name) throw Object.assign(new Error('Completá mes, concepto y monto'), { status: 400 });
  const months = Math.max(1, Math.min(24, Number(b.repeat) || 1));
  const [y, m] = b.month.split('-').map(Number);
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1)); const ym = d.toISOString().slice(0, 7);
    db.prepare('INSERT INTO fixed_costs(brand_id, month, name, amount) VALUES (?,?,?,?)').run(Number(p.id), ym, b.name, Number(b.amount) || 0);
  }
  return { ok: true };
});
route('PUT', '/api/fixed-costs/:fid', async (req, q, p) => {
  const b = await readBody(req);
  db.prepare('UPDATE fixed_costs SET name = COALESCE(?, name), amount = COALESCE(?, amount) WHERE id = ?').run(b.name ?? null, b.amount != null ? Number(b.amount) : null, Number(p.fid));
  return { ok: true };
});
route('DELETE', '/api/fixed-costs/:fid', (req, q, p) => { db.prepare('DELETE FROM fixed_costs WHERE id = ?').run(Number(p.fid)); return { ok: true }; });

// ---------- métricas ----------
route('GET', '/api/metrics', () => M.catalog());
route('POST', '/api/metrics', async (req) => {
  const b = await readBody(req); const defs = M.loadDefs();
  const key = String(b.key || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!/^[a-z_][a-z0-9_]*$/.test(key)) throw Object.assign(new Error('El código de la métrica tiene que empezar con letra y usar solo letras, números y _'), { status: 400 });
  if (defs[key] || M.BASE_INFO[key]) throw Object.assign(new Error('Ya existe una métrica con ese código'), { status: 400 });
  try { M.validateFormula(key, b.formula || '', defs); } catch (e) { throw Object.assign(e, { status: 400 }); }
  db.prepare('INSERT INTO metrics(key, name, formula, format, better, grp, description, builtin) VALUES (?,?,?,?,?,?,?,0)')
    .run(key, b.name || key, b.formula, b.format || 'num', b.better || 'up', b.grp || 'Personalizadas', b.description || '');
  return { ok: true, key };
});
route('PUT', '/api/metrics/:key', async (req, q, p) => {
  const b = await readBody(req); const defs = M.loadDefs();
  if (!defs[p.key]) throw Object.assign(new Error('Métrica inexistente'), { status: 404 });
  if (b.formula != null) { try { M.validateFormula(p.key, b.formula, defs); } catch (e) { throw Object.assign(e, { status: 400 }); } }
  const cur = defs[p.key];
  db.prepare('UPDATE metrics SET name = ?, formula = ?, format = ?, better = ?, grp = ?, description = ? WHERE key = ?')
    .run(b.name ?? cur.name, b.formula ?? cur.formula, b.format ?? cur.format, b.better ?? cur.better, b.grp ?? cur.grp, b.description ?? cur.description, p.key);
  return { ok: true };
});
route('DELETE', '/api/metrics/:key', (req, q, p) => {
  const defs = M.loadDefs(); const users = Object.values(defs).filter((d) => d.key !== p.key && new RegExp(`\\b${p.key}\\b`).test(d.formula));
  if (users.length) throw Object.assign(new Error(`La usan: ${users.map((u) => u.name).join(', ')}`), { status: 400 });
  db.prepare('DELETE FROM metrics WHERE key = ?').run(p.key); return { ok: true };
});
route('POST', '/api/metrics/:key/reset', (req, q, p) => {
  db.prepare('DELETE FROM metrics WHERE key = ? AND builtin = 1').run(p.key); M.seedMetrics(); return { ok: true };
});

// ---------- ajustes de agencia ----------
route('GET', '/api/settings', () => {
  return {
    meta_api_version: getSetting('meta_api_version', 'v24.0'),
    ml_redirect_uri: ml.redirectUri(), meta_redirect_uri: meta.redirectUri(), site_url: PUBLIC_URL || `http://localhost:${PORT}`, agency_name: getSetting('agency_name', 'DEC Performance'),
  };
});
route('PUT', '/api/settings', async (req) => {
  const b = await readBody(req);
  for (const k of ['meta_api_version', 'agency_name'])
    if (b[k] != null && String(b[k]).trim() !== '') setSetting(k, String(b[k]).trim());
  return { ok: true };
});

// ---------- sesión y usuarios ----------
function isLocal(req) { const ip = A.clientIp(req); return !req.headers['x-forwarded-for'] && (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'); }
route('GET', '/api/auth/me', (req) => {
  const user = A.userFromToken(A.parseCookies(req).sid);
  const needsSetup = !A.hasUsers();
  return { user: A.publicUser(user), needsSetup, setupAllowed: needsSetup && (isLocal(req) || !!process.env.SETUP_KEY), setupNeedsKey: needsSetup && !isLocal(req) && !!process.env.SETUP_KEY };
});
route('POST', '/api/auth/login', async (req, q, p, res) => {
  if (!A.loginAllowed(req)) throw deny('Demasiados intentos. Esperá 15 minutos.', 429);
  const b = await readBody(req);
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(b.email || '').trim().toLowerCase());
  if (!u || !A.checkPassword(String(b.password || ''), u.pass_hash)) { A.loginFailed(req); throw deny('Email o clave incorrectos', 401); }
  A.loginOk(req);
  res.setHeader('set-cookie', A.sessionCookie(req, A.newSession(u.id), 30 * 86400));
  return { user: A.publicUser(u) };
});
route('POST', '/api/auth/setup', async (req, q, p, res) => {
  if (A.hasUsers()) throw deny('Ya hay usuarios creados');
  const b = await readBody(req);
  const keyOk = process.env.SETUP_KEY && b.setup_key === process.env.SETUP_KEY;
  if (!isLocal(req) && !keyOk) throw deny('El primer usuario se crea desde la PC del servidor o con la clave de instalación');
  const u = A.createUser({ email: b.email, name: b.name, password: b.password, role: 'admin' });
  res.setHeader('set-cookie', A.sessionCookie(req, A.newSession(u.id), 30 * 86400));
  return { user: u };
});
route('POST', '/api/auth/logout', (req, q, p, res) => {
  A.endSession(A.parseCookies(req).sid);
  res.setHeader('set-cookie', A.sessionCookie(req, '', 0));
  return { ok: true };
});
route('POST', '/api/auth/password', async (req) => {
  const b = await readBody(req);
  if (!A.checkPassword(String(b.current || ''), req.user.pass_hash)) throw deny('La clave actual no es correcta', 400);
  if (!A.validPassword(b.password)) throw deny('La clave nueva tiene que tener al menos 8 caracteres', 400);
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(A.hashPassword(b.password), req.user.id);
  return { ok: true };
});
route('GET', '/api/users', () => db.prepare('SELECT * FROM users ORDER BY role, name').all().map(A.publicUser));
route('POST', '/api/users', async (req) => A.createUser(await readBody(req)));
route('PUT', '/api/users/:uid', async (req, q, p) => {
  const b = await readBody(req); const id = Number(p.uid);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id); if (!u) throw deny('Usuario inexistente', 404);
  if (b.role && !A.ROLES.includes(b.role)) throw deny('Rol no válido', 400);
  if (u.role === 'admin' && b.role && b.role !== 'admin' && db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin'").get().n <= 1) throw deny('Tiene que quedar al menos un administrador', 400);
  if (b.password) { if (!A.validPassword(b.password)) throw deny('La clave tiene que tener al menos 8 caracteres', 400); db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(A.hashPassword(b.password), id); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); }
  db.prepare('UPDATE users SET name = COALESCE(?, name), role = COALESCE(?, role), brand_ids = COALESCE(?, brand_ids) WHERE id = ?')
    .run(b.name ?? null, b.role ?? null, Array.isArray(b.brand_ids) ? JSON.stringify(b.brand_ids.map(Number)) : null, id);
  return A.publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
});
route('DELETE', '/api/users/:uid', (req, q, p) => {
  const id = Number(p.uid); if (id === req.user.id) throw deny('No podés borrar tu propio usuario', 400);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return { ok: true };
});

// ---------- conexiones ----------
route('GET', '/api/meta/adaccounts', async (req, q) => {
  const brand = q.get('brand');
  if (!brand) throw Object.assign(new Error('Falta la marca'), { status: 400 });
  if (!A.canSeeBrand(req.user, Number(brand))) throw deny();
  return meta.listAdAccounts(brandOr404(brand).id);
});
route('POST', '/api/brands/:id/meta-accounts', async (req, q, p) => {
  brandOr404(p.id); const b = await readBody(req);
  const acc = String(b.account_id || '').replace(/^act_/, '').trim();
  if (!/^\d+$/.test(acc)) throw Object.assign(new Error('El ID de la cuenta publicitaria son solo números (sin "act_")'), { status: 400 });
  db.prepare('INSERT OR IGNORE INTO meta_accounts(brand_id, account_id, name, currency) VALUES (?,?,?,?)').run(Number(p.id), acc, b.name || acc, b.currency || '');
  return { ok: true };
});
route('DELETE', '/api/brands/:id/meta-accounts/:acc', (req, q, p) => {
  db.prepare('DELETE FROM meta_accounts WHERE brand_id = ? AND id = ?').run(Number(p.id), Number(p.acc));
  return { ok: true };
});
// Vuelta de Meta o Mercado Libre: si quien conectó es del equipo, vuelve a la marca; si es el cliente (sin sesión), ve un "listo".
function connectedPage(req, res, where, msg) {
  if (A.userFromToken(A.parseCookies(req).sid)) { res.writeHead(302, { location: where }); res.end(); return; }
  send(res, 200, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectado</title>
    <div style="font-family:system-ui,sans-serif;max-width:440px;margin:18vh auto;text-align:center;padding:0 20px"><div style="font-size:44px">✅</div>
    <h1 style="font-size:22px">${msg}</h1><p style="color:#555">Ya está. Podés cerrar esta pestaña.</p></div>`, 'text/html; charset=utf-8');
}
route('GET', '/api/brands/:id/meta/auth-url', (req, q, p) => { brandOr404(p.id); return { url: meta.authUrl(Number(p.id)) }; });
route('GET', '/api/meta/callback', async (req, q, p, res) => {
  try {
    if (q.get('error')) throw new Error(q.get('error_description') || q.get('error_reason') || q.get('error'));
    const r = await meta.exchangeCode(q.get('code'), q.get('state'));
    if (r.added) sync.syncBrand(r.brandId).catch(() => {});
    connectedPage(req, res, `/#/marca/${r.brandId}/conexiones?meta=${r.added ? 'ok' : r.accounts ? 'elegir' : 'sin-cuentas'}`, 'Meta Ads quedó conectado');
  } catch (e) {
    send(res, 400, `<meta charset="utf-8"><p style="font-family:sans-serif">No se pudo conectar Meta: ${String(e.message).replace(/</g, '&lt;')}</p><p><a href="/">Volver</a></p>`, 'text/html; charset=utf-8');
  }
  return undefined;
});
route('GET', '/api/brands/:id/ml/auth-url', (req, q, p) => { brandOr404(p.id); return { url: ml.authUrl(Number(p.id)) }; });
route('GET', '/api/ml/callback', async (req, q, p, res) => {
  try {
    if (q.get('error')) throw new Error(q.get('error_description') || q.get('error'));
    const r = await ml.exchangeCode(q.get('code'), q.get('state'));
    sync.syncBrand(r.brandId).catch(() => {});
    connectedPage(req, res, `/#/marca/${r.brandId}/conexiones?ml=ok`, 'Mercado Libre quedó conectado');
  } catch (e) {
    send(res, 400, `<meta charset="utf-8"><p style="font-family:sans-serif">No se pudo conectar Mercado Libre: ${String(e.message).replace(/</g, '&lt;')}</p><p><a href="/">Volver</a></p>`, 'text/html; charset=utf-8');
  }
  return undefined;
});
route('POST', '/api/brands/:id/ml/manual', async (req, q, p) => {
  brandOr404(p.id); const b = await readBody(req); const txt = String(b.url || '').trim();
  let code = txt; let state = null;
  try { const u = new URL(txt); code = u.searchParams.get('code'); state = u.searchParams.get('state'); } catch { /* pegaron solo el código */ }
  if (!code) throw Object.assign(new Error('No encuentro el código en lo que pegaste'), { status: 400 });
  const r = await ml.exchangeCode(code, state, Number(p.id));
  sync.syncBrand(r.brandId).catch(() => {});
  return r;
});
route('DELETE', '/api/brands/:id/ml-accounts/:acc', (req, q, p) => {
  db.prepare('DELETE FROM ml_accounts WHERE brand_id = ? AND id = ?').run(Number(p.id), Number(p.acc));
  return { ok: true };
});
route('POST', '/api/brands/:id/sync', async (req, q, p) => {
  const b = brandOr404(p.id); if (b.demo) return { skipped: 'La marca de ejemplo no se sincroniza' };
  const body = await readBody(req);
  return sync.syncBrand(b.id, Number(body.days) || null);
});
route('GET', '/api/brands/:id/sync-log', (req, q, p) => db.prepare('SELECT * FROM sync_log WHERE brand_id = ? ORDER BY id DESC LIMIT 30').all(Number(p.id)));

// ---------- copias de datos (GitHub) ----------
route('GET', '/api/backup', () => backup.status());
route('POST', '/api/backup', () => backup.backupNow());

// ---------- servidor ----------
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  res.setHeader('referrer-policy', 'same-origin');
  if (url.pathname === '/health') return send(res, 200, { ok: true });
  if (url.pathname.startsWith('/api/')) {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.re); if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      try {
        if (!r.public) {
          req.user = A.userFromToken(A.parseCookies(req).sid);
          if (!req.user) throw deny('Tu sesión venció. Volvé a entrar.', 401);
          if (r.perm === 'admin' && !A.isAdmin(req.user)) throw deny();
          if (r.perm === 'edit' && !A.canEdit(req.user)) throw deny();
          if (params.id && r.sig.includes('/api/brands/:id') && !A.canSeeBrand(req.user, params.id)) throw deny('Marca inexistente', 404);
        }
        const out = await r.handler(req, url.searchParams, params, res);
        if (req.method !== 'GET' || r.sig === 'GET /api/ml/callback' || r.sig === 'GET /api/meta/callback') backup.markDirty(); // hubo cambios: se guarda una copia
        if (out !== undefined) send(res, 200, out);
      } catch (e) {
        if (!e.status) console.error(e);
        if (!res.headersSent) send(res, e.status || 500, { error: e.message });
      }
      return;
    }
    return send(res, 404, { error: 'No existe' });
  }
  let file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`DEC Tracker abierto en http://localhost:${PORT}`);
  sync.startScheduler();
  backup.start(db, DATA_DIR);
  if (backup.enabled()) console.log('Copias automáticas de datos en GitHub: activadas');
});
