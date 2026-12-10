// Conector de Mercado Libre: OAuth por marca + órdenes, comisiones, envíos y stock.
const { db, getSetting, tx } = require('./db');
const crypto = require('node:crypto');

const API = 'https://api.mercadolibre.com';
const AUTH_DOMAIN = {
  MLA: 'auth.mercadolibre.com.ar', MLM: 'auth.mercadolibre.com.mx', MLC: 'auth.mercadolibre.cl', MCO: 'auth.mercadolibre.com.co',
  MLU: 'auth.mercadolibre.com.uy', MPE: 'auth.mercadolibre.com.pe', MLB: 'auth.mercadolivre.com.br', MEC: 'auth.mercadolibre.com.ec',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function redirectUri() {
  const base = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '') || `https://localhost:${process.env.PORT || 4321}`;
  return getSetting('ml_redirect_uri') || `${base}/api/ml/callback`;
}
// App de Mercado Libre a usar: la de la marca si cargó una; si no, la de la agencia.
function appCreds(brandId) {
  const b = brandId ? db.prepare('SELECT ml_client_id, ml_client_secret FROM brands WHERE id = ?').get(Number(brandId)) : null;
  if (b && b.ml_client_id && b.ml_client_secret) return { id: b.ml_client_id, secret: b.ml_client_secret, redirect: redirectUri() };
  const id = getSetting('ml_client_id'); const secret = getSetting('ml_client_secret');
  if (!id || !secret) throw new Error('Faltan el App ID y la Clave secreta de Mercado Libre. Cargalos en la marca (Conexiones → Mercado Libre).');
  return { id, secret, redirect: redirectUri() };
}

// El "state" firma el id de la marca para que el código vuelva a la marca correcta.
function signState(brandId) {
  const nonce = crypto.randomBytes(6).toString('hex');
  const sig = crypto.createHmac('sha256', getSetting('state_secret')).update(`${brandId}.${nonce}`).digest('hex').slice(0, 16);
  return `${brandId}.${nonce}.${sig}`;
}
function readState(state) {
  const [b, n, s] = String(state || '').split('.');
  const sig = crypto.createHmac('sha256', getSetting('state_secret')).update(`${b}.${n}`).digest('hex').slice(0, 16);
  if (!b || sig !== s) throw new Error('El enlace de autorización no es válido o es de otra instalación.');
  return Number(b);
}

function authUrl(brandId) {
  const { id, redirect } = appCreds(brandId);
  const brand = db.prepare('SELECT site_id FROM brands WHERE id = ?').get(brandId);
  const domain = AUTH_DOMAIN[brand?.site_id] || AUTH_DOMAIN.MLA;
  const u = new URL(`https://${domain}/authorization`);
  u.searchParams.set('response_type', 'code'); u.searchParams.set('client_id', id);
  u.searchParams.set('redirect_uri', redirect); u.searchParams.set('state', signState(brandId));
  return u.toString();
}

async function tokenRequest(params) {
  const res = await fetch(`${API}/oauth/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(params),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Libre: ${body.message || body.error || res.statusText}`);
  return body;
}

// Recibe el código (por el callback o pegando la URL) y guarda la cuenta en la marca.
async function exchangeCode(code, state, brandIdFallback) {
  const brandId = state ? readState(state) : brandIdFallback;
  if (!brandId) throw new Error('No se sabe a qué marca conectar esta cuenta.');
  const { id, secret, redirect } = appCreds(brandId);
  const t = await tokenRequest({ grant_type: 'authorization_code', client_id: id, client_secret: secret, code, redirect_uri: redirect });
  const me = await (await fetch(`${API}/users/me`, { headers: { authorization: `Bearer ${t.access_token}` } })).json();
  db.prepare(`INSERT INTO ml_accounts(brand_id, user_id, nickname, site_id, access_token, refresh_token, expires_at, client_id, client_secret)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(brand_id, user_id) DO UPDATE SET nickname = excluded.nickname, site_id = excluded.site_id,
    access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at,
    client_id = excluded.client_id, client_secret = excluded.client_secret`)
    .run(brandId, String(t.user_id || me.id), me.nickname || '', me.site_id || '', t.access_token, t.refresh_token || '',
      Date.now() + (t.expires_in || 21600) * 1000, id, secret);
  return { brandId, nickname: me.nickname, userId: String(t.user_id || me.id) };
}

async function accessToken(acc) {
  if (acc.expires_at - Date.now() > 5 * 60 * 1000) return acc.access_token;
  if (!acc.refresh_token) throw new Error(`La cuenta ${acc.nickname} venció y no tiene permiso offline_access: volvé a conectarla.`);
  // Se renueva con la misma app con la que se conectó (las cuentas viejas no la guardaron: usan la de la marca o la de agencia).
  const { id, secret } = acc.client_id && acc.client_secret ? { id: acc.client_id, secret: acc.client_secret } : appCreds(acc.brand_id);
  const t = await tokenRequest({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: acc.refresh_token });
  db.prepare('UPDATE ml_accounts SET access_token = ?, refresh_token = ?, expires_at = ? WHERE id = ?')
    .run(t.access_token, t.refresh_token || acc.refresh_token, Date.now() + (t.expires_in || 21600) * 1000, acc.id);
  acc.access_token = t.access_token; acc.expires_at = Date.now() + (t.expires_in || 21600) * 1000;
  return t.access_token;
}

async function mlGet(acc, path, headers = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(API + path, { headers: { authorization: `Bearer ${await accessToken(acc)}`, accept: 'application/json', ...headers } });
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(`Mercado Libre ${path}: ${body.message || res.statusText}`); e.status = res.status; throw e; }
    return body;
  }
  throw new Error(`Mercado Libre ${path}: demasiados reintentos`);
}

// Corre tareas con concurrencia limitada.
async function pool(items, n, fn) {
  let i = 0; const workers = Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } });
  await Promise.all(workers);
}

function skuOf(item) {
  if (item.seller_sku) return item.seller_sku;
  if (item.seller_custom_field) return item.seller_custom_field;
  const a = (item.attributes || []).find((x) => x.id === 'SELLER_SKU');
  return a?.value_name || '';
}

async function fetchOrders(acc, since, until) {
  const out = [];
  // Ventanas de 7 días para no pasar el límite de paginado de la búsqueda.
  let start = new Date(since + 'T00:00:00Z'); const end = new Date(until + 'T23:59:59Z');
  while (start <= end) {
    const winEnd = new Date(Math.min(start.getTime() + 7 * 86400000 - 1000, end.getTime()));
    let offset = 0; let total = 1;
    while (offset < total) {
      const q = `/orders/search?seller=${acc.user_id}&order.date_created.from=${start.toISOString().slice(0, 19)}.000-00:00&order.date_created.to=${winEnd.toISOString().slice(0, 19)}.999-00:00&sort=date_asc&limit=50&offset=${offset}`;
      const page = await mlGet(acc, q);
      out.push(...(page.results || []));
      total = Math.min(page.paging?.total || 0, 10000); offset += 50;
    }
    start = new Date(winEnd.getTime() + 1000);
  }
  return out;
}

async function syncAccount(brandId, acc, since, until) {
  const orders = await fetchOrders(acc, since, until);

  // Costo de envío para el vendedor y tipo de logística, uno por envío.
  const shipIds = [...new Set(orders.map((o) => o.shipping?.id).filter(Boolean))];
  const ship = {};
  await pool(shipIds, 4, async (sid) => {
    try {
      const costs = await mlGet(acc, `/shipments/${sid}/costs`);
      const sender = (costs.senders || []).find((s) => String(s.user_id) === String(acc.user_id)) || (costs.senders || [])[0];
      const info = await mlGet(acc, `/shipments/${sid}`, { 'x-format-new': 'true' }).catch(() => ({}));
      ship[sid] = { cost: sender?.cost || 0, logistic: info.logistic?.type || info.logistic_type || '' };
    } catch { ship[sid] = { cost: 0, logistic: '' }; }
  });
  // Un pack (carrito) comparte el envío: se cobra una sola vez.
  const shipCharged = new Set();

  const insO = db.prepare(`INSERT OR REPLACE INTO ml_orders(id, brand_id, ml_user_id, date, datetime, status, cancelled, total_amount, paid_amount,
    sale_fee, shipping_cost, shipping_id, logistic_type, installments, taxes_amount, buyer_id, pack_id, tags, units) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const delI = db.prepare('DELETE FROM ml_order_items WHERE brand_id = ? AND order_id = ?');
  const insI = db.prepare(`INSERT INTO ml_order_items(brand_id, order_id, item_id, variation_id, sku, title, quantity, unit_price, sale_fee, listing_type)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const insP = db.prepare('INSERT OR IGNORE INTO products(brand_id, sku, title, unit_cost) VALUES (?,?,?,0)');
  tx(() => {
    for (const o of orders) {
      const items = o.order_items || [];
      const units = items.reduce((s, i) => s + (i.quantity || 0), 0);
      const total = items.reduce((s, i) => s + (i.unit_price || 0) * (i.quantity || 0), 0) || o.total_amount || 0;
      const fee = items.reduce((s, i) => s + (i.sale_fee || 0) * (i.quantity || 0), 0);
      const pay = (o.payments || [])[0] || {};
      const sid = o.shipping?.id; let shipCost = 0;
      if (sid && !shipCharged.has(sid)) { shipCost = ship[sid]?.cost || 0; shipCharged.add(sid); }
      const cancelled = o.status === 'cancelled' || o.status === 'invalid' ? 1 : 0;
      const dt = o.date_created || o.date_closed || '';
      insO.run(String(o.id), brandId, acc.user_id, dt.slice(0, 10), dt, o.status, cancelled, total, o.paid_amount || 0, fee, shipCost,
        sid ? String(sid) : null, ship[sid]?.logistic || '', pay.installments || null, pay.taxes_amount || 0, String(o.buyer?.id || ''),
        o.pack_id ? String(o.pack_id) : null, (o.tags || []).join(','), units);
      delI.run(brandId, String(o.id));
      for (const i of items) {
        const sku = skuOf(i.item || {}) || i.item?.id;
        insI.run(brandId, String(o.id), i.item?.id, i.item?.variation_id ? String(i.item.variation_id) : null, sku, i.item?.title,
          i.quantity, i.unit_price, i.sale_fee, i.listing_type_id);
        insP.run(brandId, sku, i.item?.title || sku);
      }
    }
    db.prepare("UPDATE ml_accounts SET last_sync = datetime('now') WHERE id = ?").run(acc.id);
  });

  // Publicaciones activas: stock, precio, tipo de publicación.
  const ids = []; let scroll = null;
  for (let guard = 0; guard < 200; guard++) {
    const page = await mlGet(acc, `/users/${acc.user_id}/items/search?search_type=scan&limit=100${scroll ? `&scroll_id=${scroll}` : ''}`).catch(() => null);
    if (!page || !page.results?.length) break;
    ids.push(...page.results); scroll = page.scroll_id; if (!scroll) break;
  }
  const items = [];
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20);
    const res = await mlGet(acc, `/items?ids=${chunk.join(',')}&attributes=id,title,price,available_quantity,status,listing_type_id,thumbnail,permalink,seller_custom_field,attributes,shipping`).catch(() => []);
    for (const r of res) if (r.code === 200 && r.body) items.push(r.body);
  }
  const insIt = db.prepare(`INSERT OR REPLACE INTO ml_items(brand_id, item_id, title, sku, price, available_quantity, status, listing_type, logistic_type, thumbnail, permalink)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  tx(() => {
    for (const it of items) {
      const sku = skuOf(it) || it.id;
      insIt.run(brandId, it.id, it.title, sku, it.price, it.available_quantity, it.status, it.listing_type_id, it.shipping?.logistic_type || '', it.thumbnail, it.permalink);
      insP.run(brandId, sku, it.title);
    }
  });
  return { orders: orders.length, items: items.length };
}

async function syncBrand(brandId, since, until) {
  const accounts = db.prepare('SELECT * FROM ml_accounts WHERE brand_id = ?').all(brandId);
  const out = [];
  for (const a of accounts) out.push({ account: a.nickname, ...(await syncAccount(brandId, a, since, until)) });
  return out;
}

module.exports = { authUrl, exchangeCode, syncBrand, redirectUri };
