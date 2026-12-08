// Conector de Meta Ads (Marketing API).
// Usa el token de la marca (usuario del sistema del Business Manager del cliente) y, si la marca no tiene, el de la agencia.
const { db, getSetting, tx } = require('./db');

function apiBase() { return `https://graph.facebook.com/${getSetting('meta_api_version', 'v24.0')}`; }
function token(brandId) {
  if (brandId) {
    const r = db.prepare('SELECT meta_token FROM brands WHERE id = ?').get(Number(brandId));
    if (r && r.meta_token) return r.meta_token;
  }
  const t = getSetting('meta_token');
  if (!t) throw new Error('Falta el token de Meta. Cargalo en la marca (Conexiones) o en Ajustes de agencia.');
  return t;
}

async function graph(path, params = {}, tok) {
  const url = new URL(path.startsWith('http') ? path : apiBase() + path);
  if (!path.startsWith('http')) {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : v);
    url.searchParams.set('access_token', tok || token());
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url);
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const err = body.error || {};
    // Límite de uso: esperar y reintentar.
    if ([4, 17, 32, 613, 80000, 80004].includes(err.code) && attempt < 3) { await sleep(15000 * (attempt + 1)); continue; }
    throw new Error(`Meta: ${err.message || res.statusText}`);
  }
}
async function graphAll(path, params, tok) {
  const out = []; let page = await graph(path, params, tok);
  while (page) { out.push(...(page.data || [])); page = page.paging?.next ? await graph(page.paging.next) : null; }
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Cuentas publicitarias a las que tiene acceso el token (propias y de clientes del Business Manager).
async function listAdAccounts(brandId) {
  const tok = token(brandId);
  const fields = 'account_id,name,currency,account_status,business_name';
  const seen = new Map();
  for (const a of await graphAll('/me/adaccounts', { fields, limit: 200 }, tok)) seen.set(a.account_id, a);
  try {
    const businesses = await graphAll('/me/businesses', { fields: 'id,name', limit: 100 }, tok);
    for (const b of businesses) {
      for (const edge of ['owned_ad_accounts', 'client_ad_accounts']) {
        try { for (const a of await graphAll(`/${b.id}/${edge}`, { fields, limit: 200 }, tok)) if (!seen.has(a.account_id)) seen.set(a.account_id, a); } catch { /* sin permiso para ese borde */ }
      }
    }
  } catch { /* el token puede no tener business_management */ }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function actionVal(list, types) {
  if (!Array.isArray(list)) return 0;
  for (const t of types) { const a = list.find((x) => x.action_type === t); if (a) return parseFloat(a.value) || 0; }
  return 0;
}
const PURCHASE = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_web_purchase'];
const ATC = ['omni_add_to_cart', 'add_to_cart', 'offsite_conversion.fb_pixel_add_to_cart'];
const CHECKOUT = ['omni_initiated_checkout', 'initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout'];
const MESSAGES = ['onsite_conversion.messaging_conversation_started_7d'];

function rowFromInsight(r) {
  return {
    spend: +r.spend || 0, impressions: +r.impressions || 0, reach: +r.reach || 0, clicks: +r.clicks || 0,
    link_clicks: +r.inline_link_clicks || 0, landing_views: actionVal(r.actions, ['landing_page_view', 'omni_landing_page_view']),
    purchases: actionVal(r.actions, PURCHASE), purchase_value: actionVal(r.action_values, PURCHASE),
    add_to_cart: actionVal(r.actions, ATC), checkouts: actionVal(r.actions, CHECKOUT), messages: actionVal(r.actions, MESSAGES),
    video_3s: actionVal(r.actions, ['video_view']), thruplay: actionVal(r.video_thruplay_watched_actions, ['video_view']),
    video_p25: actionVal(r.video_p25_watched_actions, ['video_view']), video_p50: actionVal(r.video_p50_watched_actions, ['video_view']),
    video_p75: actionVal(r.video_p75_watched_actions, ['video_view']), video_p100: actionVal(r.video_p100_watched_actions, ['video_view']),
  };
}

const INSIGHT_FIELDS = 'spend,impressions,reach,clicks,inline_link_clicks,actions,action_values,video_thruplay_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p100_watched_actions';

async function syncAccount(brandId, accountId, since, until) {
  const tok = token(brandId);
  const act = `/act_${accountId}`;
  const range = { since, until };
  const adRows = await graphAll(`${act}/insights`, {
    level: 'ad', time_increment: 1, time_range: range, limit: 500,
    fields: 'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,' + INSIGHT_FIELDS,
  }, tok);
  const accRows = await graphAll(`${act}/insights`, { level: 'account', time_increment: 1, time_range: range, limit: 500, fields: INSIGHT_FIELDS }, tok);
  const ads = await graphAll(`${act}/ads`, { fields: 'id,effective_status,creative{thumbnail_url}', limit: 200 }, tok).catch(() => []);
  const campaigns = await graphAll(`${act}/campaigns`, { fields: 'id,effective_status,daily_budget', limit: 200 }, tok).catch(() => []);
  const adsets = await graphAll(`${act}/adsets`, { fields: 'id,effective_status,daily_budget', limit: 200 }, tok).catch(() => []);

  const cols = ['spend', 'impressions', 'reach', 'clicks', 'link_clicks', 'landing_views', 'purchases', 'purchase_value', 'add_to_cart',
    'checkouts', 'messages', 'video_3s', 'thruplay', 'video_p25', 'video_p50', 'video_p75', 'video_p100'];
  const ins = db.prepare(`INSERT OR REPLACE INTO meta_insights(brand_id, account_id, level, entity_id, date, campaign_id, campaign_name,
    adset_id, adset_name, ad_id, ad_name, ${cols.join(',')}) VALUES (?,?,?,?,?,?,?,?,?,?,?,${cols.map(() => '?').join(',')})`);
  tx(() => {
    db.prepare(`DELETE FROM meta_insights WHERE brand_id = ? AND account_id = ? AND date BETWEEN ? AND ?`).run(brandId, accountId, since, until);
    for (const r of adRows) {
      const v = rowFromInsight(r);
      ins.run(brandId, accountId, 'ad', r.ad_id, r.date_start, r.campaign_id, r.campaign_name, r.adset_id, r.adset_name, r.ad_id, r.ad_name, ...cols.map((c) => v[c]));
    }
    for (const r of accRows) {
      const v = rowFromInsight(r);
      ins.run(brandId, accountId, 'account', accountId, r.date_start, null, null, null, null, null, null, ...cols.map((c) => v[c]));
    }
    const insAd = db.prepare('INSERT OR REPLACE INTO meta_ads(brand_id, ad_id, status, thumbnail) VALUES (?,?,?,?)');
    for (const a of ads) insAd.run(brandId, a.id, a.effective_status, a.creative?.thumbnail_url || null);
    const insObj = db.prepare('INSERT OR REPLACE INTO meta_objects(brand_id, object_id, level, status, daily_budget) VALUES (?,?,?,?,?)');
    for (const c of campaigns) insObj.run(brandId, c.id, 'campaign', c.effective_status, c.daily_budget ? c.daily_budget / 100 : null);
    for (const s of adsets) insObj.run(brandId, s.id, 'adset', s.effective_status, s.daily_budget ? s.daily_budget / 100 : null);
    db.prepare("UPDATE meta_accounts SET last_sync = datetime('now') WHERE brand_id = ? AND account_id = ?").run(brandId, accountId);
  });
  return { adRows: adRows.length, days: accRows.length };
}

async function syncBrand(brandId, since, until) {
  const accounts = db.prepare('SELECT * FROM meta_accounts WHERE brand_id = ?').all(brandId);
  const out = [];
  for (const a of accounts) out.push({ account: a.account_id, ...(await syncAccount(brandId, a.account_id, since, until)) });
  return out;
}

// Prueba un token antes de guardarlo: si Meta lo rechaza, tira el error de Meta.
async function checkToken(t) { return graph('/me', { fields: 'id,name' }, t); }

module.exports = { listAdAccounts, syncBrand, checkToken };
