// Motor de métricas: variables base (sumas de Meta y Mercado Libre) + métricas con fórmula editable.
const { db } = require('./db');

// ---------- Variables base ----------
const META_VARS = ['spend', 'impressions', 'reach', 'clicks', 'link_clicks', 'landing_views', 'meta_purchases',
  'meta_value', 'add_to_cart', 'checkouts', 'messages', 'video_3s', 'thruplay', 'video_p25', 'video_p50',
  'video_p75', 'video_p100'];
const ML_VARS = ['sales', 'orders', 'units', 'ml_fees', 'shipping_cost', 'cogs', 'taxes', 'financing',
  'other_variable', 'order_costs', 'fixed_costs', 'cancelled_orders', 'cancelled_amount'];
// Variables que también existen en la tabla de anuncios (se calculan para todo el período de la marca).
const AD_CONTEXT_VARS = ['contribution_ratio', 'days'];

const BASE_INFO = {
  sales: ['Facturación', 'money', 'Suma de las órdenes no canceladas de Mercado Libre.'],
  orders: ['Órdenes', 'int', 'Órdenes no canceladas.'],
  units: ['Unidades vendidas', 'int', ''],
  ml_fees: ['Comisiones Mercado Libre', 'money', 'Cargo por venta que cobra ML (comisión + cargo fijo).'],
  shipping_cost: ['Costo de envíos', 'money', 'Lo que paga el vendedor por cada envío.'],
  cogs: ['Costo de producto', 'money', 'Unidades × costo cargado en Productos.'],
  taxes: ['Impuestos', 'money', 'Facturación × % de impuestos de la marca (Costos).'],
  financing: ['Costo de cuotas', 'money', 'Facturación × % de cuotas de la marca (Costos).'],
  other_variable: ['Otros costos variables', 'money', 'Facturación × % de otros costos (Costos).'],
  order_costs: ['Costos por orden', 'money', 'Órdenes × costo por orden (empaque, etc.).'],
  fixed_costs: ['Gastos fijos', 'money', 'Gastos fijos del mes, repartidos por día.'],
  cancelled_orders: ['Órdenes canceladas', 'int', ''],
  cancelled_amount: ['Facturación cancelada', 'money', ''],
  spend: ['Inversión Meta', 'money', 'Gasto en Meta Ads (convertido con el tipo de cambio de la marca).'],
  impressions: ['Impresiones', 'int', ''],
  reach: ['Alcance', 'int', 'Suma del alcance diario (no es alcance único del período).'],
  clicks: ['Clics (todos)', 'int', ''],
  link_clicks: ['Clics en el enlace', 'int', ''],
  landing_views: ['Visitas a la página de destino', 'int', ''],
  meta_purchases: ['Compras (Meta)', 'int', 'Compras que informa Meta.'],
  meta_value: ['Valor de compras (Meta)', 'money', 'Valor de compras que informa Meta.'],
  add_to_cart: ['Agregados al carrito', 'int', ''],
  checkouts: ['Pagos iniciados', 'int', ''],
  messages: ['Conversaciones iniciadas', 'int', ''],
  video_3s: ['Reproducciones de 3 s', 'int', ''],
  thruplay: ['ThruPlays', 'int', ''],
  video_p25: ['Video visto 25 %', 'int', ''],
  video_p50: ['Video visto 50 %', 'int', ''],
  video_p75: ['Video visto 75 %', 'int', ''],
  video_p100: ['Video visto 100 %', 'int', ''],
  contribution_ratio: ['Margen de contribución (ratio)', 'pct', 'Margen de contribución ÷ facturación de la marca en el período.'],
  days: ['Días del período', 'int', ''],
};
const BASE_VARS = Object.keys(BASE_INFO);

// ---------- Métricas por defecto (todas editables desde la pestaña Métricas) ----------
const DEFAULT_METRICS = [
  // Resultado
  ['profit', 'Ganancia neta', 'sales - total_costs', 'money', 'up', 'Resultado', 'Lo que queda después de todos los costos, la publicidad y los gastos fijos.'],
  ['margin', 'Margen neto', 'profit / sales', 'pct', 'up', 'Resultado', ''],
  ['net_sales', 'Facturación neta', 'sales - ml_fees - shipping_cost - taxes - financing', 'money', 'up', 'Resultado', 'Lo que te deposita ML menos impuestos.'],
  ['contribution', 'Margen de contribución', 'sales - variable_costs', 'money', 'up', 'Resultado', 'Lo que deja la venta antes de publicidad y gastos fijos.'],
  ['profit_per_order', 'Ganancia por orden', 'profit / orders', 'money', 'up', 'Resultado', ''],
  ['variable_costs', 'Costos variables', 'ml_fees + shipping_cost + cogs + taxes + financing + other_variable + order_costs', 'money', 'down', 'Costos', ''],
  ['total_costs', 'Costos totales', 'variable_costs + spend + fixed_costs', 'money', 'down', 'Costos', ''],
  ['fees_pct', '% comisiones ML', 'ml_fees / sales', 'pct', 'down', 'Costos', ''],
  ['shipping_pct', '% envíos', 'shipping_cost / sales', 'pct', 'down', 'Costos', ''],
  ['cogs_pct', '% costo de producto', 'cogs / sales', 'pct', 'down', 'Costos', ''],
  // Ventas
  ['aov', 'Ticket promedio', 'sales / orders', 'money', 'up', 'Ventas', ''],
  ['units_per_order', 'Unidades por orden', 'units / orders', 'ratio', 'up', 'Ventas', ''],
  ['cancel_rate', 'Tasa de cancelación', 'cancelled_orders / (orders + cancelled_orders)', 'pct', 'down', 'Ventas', ''],
  ['sales_per_day', 'Facturación por día', 'sales / days', 'money', 'up', 'Ventas', ''],
  // Publicidad: retorno
  ['roas_real', 'ROAS real', 'sales / spend', 'ratio', 'up', 'Retorno', 'Facturación real de ML ÷ inversión en Meta.'],
  ['roas_meta', 'ROAS Meta', 'meta_value / spend', 'ratio', 'up', 'Retorno', 'El ROAS que informa Meta.'],
  ['roas_be', 'ROAS de equilibrio', 'sales / contribution', 'ratio', 'down', 'Retorno', 'ROAS mínimo para no perder plata antes de gastos fijos.'],
  ['poas', 'POAS', 'contribution / spend', 'ratio', 'up', 'Retorno', 'Margen de contribución ÷ inversión.'],
  ['acos', 'Inversión sobre ventas (TACoS)', 'spend / sales', 'pct', 'down', 'Retorno', ''],
  ['est_profit', 'Ganancia estimada (Meta)', 'meta_value * contribution_ratio - spend', 'money', 'up', 'Retorno', 'Valor de compras de Meta × margen de contribución − gasto. Sirve por campaña o anuncio.'],
  // Publicidad: costos
  ['cpa_real', 'CPA real (costo por venta)', 'spend / orders', 'money', 'down', 'Costos de anuncios', 'Inversión ÷ órdenes reales de ML.'],
  ['cpa_meta', 'CPA Meta', 'spend / meta_purchases', 'money', 'down', 'Costos de anuncios', ''],
  ['cpa_be', 'CPA máximo (equilibrio)', 'contribution / orders', 'money', 'up', 'Costos de anuncios', 'Lo máximo que podés pagar por venta sin perder.'],
  ['cpc', 'CPC (enlace)', 'spend / link_clicks', 'money', 'down', 'Costos de anuncios', ''],
  ['cpc_all', 'CPC (todos)', 'spend / clicks', 'money', 'down', 'Costos de anuncios', ''],
  ['cpm', 'CPM', 'spend / impressions * 1000', 'money', 'down', 'Costos de anuncios', ''],
  ['cost_per_lpv', 'Costo por visita', 'spend / landing_views', 'money', 'down', 'Costos de anuncios', ''],
  ['cost_per_atc', 'Costo por carrito', 'spend / add_to_cart', 'money', 'down', 'Costos de anuncios', ''],
  ['cost_per_message', 'Costo por conversación', 'spend / messages', 'money', 'down', 'Costos de anuncios', ''],
  // Publicidad: rendimiento
  ['ctr', 'CTR (todos)', 'clicks / impressions', 'pct', 'up', 'Rendimiento de anuncios', ''],
  ['ctr_link', 'CTR (enlace)', 'link_clicks / impressions', 'pct', 'up', 'Rendimiento de anuncios', ''],
  ['frequency', 'Frecuencia', 'impressions / reach', 'ratio', 'down', 'Rendimiento de anuncios', ''],
  ['conv_rate_meta', 'Conversión (Meta)', 'meta_purchases / link_clicks', 'pct', 'up', 'Rendimiento de anuncios', ''],
  ['click_to_order', 'Conversión clic → venta ML', 'orders / link_clicks', 'pct', 'up', 'Rendimiento de anuncios', 'Órdenes reales ÷ clics en el enlace.'],
  ['hook_rate', 'Hook rate', 'video_3s / impressions', 'pct', 'up', 'Rendimiento de anuncios', 'Reproducciones de 3 s ÷ impresiones.'],
  ['hold_rate', 'Hold rate', 'thruplay / video_3s', 'pct', 'up', 'Rendimiento de anuncios', 'ThruPlays ÷ reproducciones de 3 s.'],
  ['video_completion', 'Video completo', 'video_p100 / video_3s', 'pct', 'up', 'Rendimiento de anuncios', ''],
];

const DEFAULT_LAYOUT = ['sales', 'spend', 'profit', 'roas_real', 'margin', 'orders', 'cpa_real', 'roas_be',
  'aov', 'roas_meta', 'ctr_link', 'cpc', 'cpm', 'contribution', 'acos', 'frequency'];
const DEFAULT_ADS_COLUMNS = ['spend', 'impressions', 'ctr_link', 'cpc', 'cpm', 'link_clicks', 'meta_purchases',
  'cpa_meta', 'roas_meta', 'est_profit', 'hook_rate', 'frequency'];

function seedMetrics() {
  const ins = db.prepare(`INSERT OR IGNORE INTO metrics(key, name, formula, format, better, grp, description, builtin, sort)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`);
  DEFAULT_METRICS.forEach((m, i) => ins.run(m[0], m[1], m[2], m[3], m[4], m[5], m[6], i));
}

// ---------- Fórmulas: parser seguro (sin eval) ----------
function tokenize(src) {
  const toks = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) { let j = i; while (j < src.length && /[0-9.]/.test(src[j])) j++; toks.push({ t: 'num', v: parseFloat(src.slice(i, j)) }); i = j; continue; }
    if (/[A-Za-z_]/.test(c)) { let j = i; while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++; toks.push({ t: 'id', v: src.slice(i, j) }); i = j; continue; }
    const two = src.slice(i, i + 2);
    if (['>=', '<=', '==', '!='].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/(),<>%'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`Carácter no válido en la fórmula: "${c}"`);
  }
  return toks;
}
const FUNCS = {
  min: (...a) => Math.min(...a), max: (...a) => Math.max(...a), abs: (a) => Math.abs(a),
  round: (a, d = 0) => { const f = 10 ** d; return Math.round(a * f) / f; },
  if: (c, a, b) => (c ? a : b),
};
function parse(src) {
  const toks = tokenize(src); let p = 0;
  const peek = () => toks[p]; const eat = (v) => { const t = toks[p]; if (!t || (v && t.v !== v)) throw new Error(`Se esperaba "${v || 'algo'}" en la fórmula`); p++; return t; };
  function cmp() { let l = add(); while (peek() && ['>', '<', '>=', '<=', '==', '!='].includes(peek().v)) { const op = eat().v; const r = add(); l = { op, l, r }; } return l; }
  function add() { let l = mul(); while (peek() && ['+', '-'].includes(peek().v)) { const op = eat().v; const r = mul(); l = { op, l, r }; } return l; }
  function mul() { let l = un(); while (peek() && ['*', '/', '%'].includes(peek().v)) { const op = eat().v; const r = un(); l = { op, l, r }; } return l; }
  function un() { if (peek() && peek().v === '-') { eat(); return { op: 'neg', l: un() }; } return prim(); }
  function prim() {
    const t = peek(); if (!t) throw new Error('La fórmula termina antes de tiempo');
    if (t.t === 'num') { p++; return { num: t.v }; }
    if (t.v === '(') { eat('('); const e = cmp(); eat(')'); return e; }
    if (t.t === 'id') {
      p++;
      if (peek() && peek().v === '(') {
        if (!FUNCS[t.v]) throw new Error(`Función desconocida: ${t.v}`);
        eat('('); const args = []; if (peek() && peek().v !== ')') { args.push(cmp()); while (peek() && peek().v === ',') { eat(','); args.push(cmp()); } }
        eat(')'); return { fn: t.v, args };
      }
      return { id: t.v };
    }
    throw new Error(`No entiendo "${t.v}" en la fórmula`);
  }
  const ast = cmp(); if (p < toks.length) throw new Error(`Sobra "${toks[p].v}" en la fórmula`);
  return ast;
}
function idsOf(ast, out = new Set()) {
  if (!ast) return out;
  if (ast.id) out.add(ast.id);
  if (ast.l) idsOf(ast.l, out); if (ast.r) idsOf(ast.r, out);
  if (ast.args) ast.args.forEach((a) => idsOf(a, out));
  return out;
}

const astCache = new Map();
function getAst(formula) { if (!astCache.has(formula)) astCache.set(formula, parse(formula)); return astCache.get(formula); }

function loadDefs() {
  const rows = db.prepare('SELECT * FROM metrics ORDER BY sort, name').all();
  const defs = {}; for (const r of rows) defs[r.key] = { ...r };
  return defs;
}

// Evalúa una métrica (base o fórmula) con un juego de variables. null = no se puede calcular (p. ej. división por 0).
function evaluator(vars, defs) {
  const cache = {};
  function val(key, stack = []) {
    if (key in cache) return cache[key];
    if (BASE_INFO[key] !== undefined && !(defs[key])) return (cache[key] = vars[key] ?? 0);
    const def = defs[key];
    if (!def) return null;
    if (stack.includes(key)) throw new Error(`La métrica "${key}" se usa a sí misma (${stack.concat(key).join(' → ')})`);
    const ast = getAst(def.formula);
    const r = run(ast, [...stack, key]);
    return (cache[key] = (r == null || !isFinite(r)) ? null : r);
  }
  function run(n, stack) {
    if ('num' in n) return n.num;
    if (n.id) return val(n.id, stack);
    if (n.fn) { const a = n.args.map((x) => run(x, stack)); if (n.fn !== 'if' && a.some((x) => x == null)) return null; return FUNCS[n.fn](...a); }
    const l = run(n.l, stack); if (n.op === 'neg') return l == null ? null : -l;
    const r = run(n.r, stack); if (l == null || r == null) return null;
    switch (n.op) {
      case '+': return l + r; case '-': return l - r; case '*': return l * r;
      case '/': return r === 0 ? null : l / r; case '%': return r === 0 ? null : l % r;
      case '>': return l > r ? 1 : 0; case '<': return l < r ? 1 : 0; case '>=': return l >= r ? 1 : 0;
      case '<=': return l <= r ? 1 : 0; case '==': return l === r ? 1 : 0; case '!=': return l !== r ? 1 : 0;
    }
    return null;
  }
  return val;
}

// Verifica una fórmula nueva antes de guardarla.
function validateFormula(key, formula, defs) {
  const ast = parse(formula);
  const unknown = [...idsOf(ast)].filter((id) => !BASE_INFO[id] && !defs[id] && id !== key);
  if (unknown.length) throw new Error(`No existe: ${unknown.join(', ')}`);
  const test = { ...defs, [key]: { key, formula } };
  evaluator(Object.fromEntries(BASE_VARS.map((v) => [v, 1])), test)(key);
  return true;
}

// Variables base que usa una métrica (incluyendo las de las métricas de las que depende).
function baseDeps(key, defs, seen = new Set()) {
  if (seen.has(key)) return new Set(); seen.add(key);
  if (!defs[key]) return new Set(BASE_INFO[key] ? [key] : []);
  const out = new Set();
  for (const id of idsOf(getAst(defs[key].formula))) for (const d of baseDeps(id, defs, seen)) out.add(d);
  return out;
}
function usableForAds(key, defs) {
  if (!defs[key] && META_VARS.includes(key)) return true;
  const deps = baseDeps(key, defs);
  return deps.size > 0 && [...deps].every((d) => META_VARS.includes(d) || AD_CONTEXT_VARS.includes(d));
}

// ---------- Datos ----------
function dateList(from, to) {
  const out = []; const d = new Date(from + 'T12:00:00Z'); const end = new Date(to + 'T12:00:00Z');
  while (d <= end) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

function emptyVars() { return Object.fromEntries(BASE_VARS.map((v) => [v, 0])); }

// Variables base por día para una marca.
function dailyBase(brandId, from, to) {
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId);
  if (!brand) throw new Error('Marca inexistente');
  const days = {}; for (const d of dateList(from, to)) days[d] = { ...emptyVars(), days: 1 };

  for (const r of db.prepare(`SELECT date,
      SUM(CASE WHEN cancelled = 0 THEN 1 ELSE 0 END) orders,
      SUM(CASE WHEN cancelled = 0 THEN total_amount ELSE 0 END) sales,
      SUM(CASE WHEN cancelled = 0 THEN units ELSE 0 END) units,
      SUM(CASE WHEN cancelled = 0 THEN sale_fee ELSE 0 END) ml_fees,
      SUM(CASE WHEN cancelled = 0 THEN shipping_cost ELSE 0 END) shipping_cost,
      SUM(cancelled) cancelled_orders,
      SUM(CASE WHEN cancelled = 1 THEN total_amount ELSE 0 END) cancelled_amount
    FROM ml_orders WHERE brand_id = ? AND date BETWEEN ? AND ? GROUP BY date`).all(brandId, from, to)) {
    Object.assign(days[r.date], { orders: r.orders, sales: r.sales, units: r.units, ml_fees: r.ml_fees, shipping_cost: r.shipping_cost, cancelled_orders: r.cancelled_orders, cancelled_amount: r.cancelled_amount });
  }
  for (const r of db.prepare(`SELECT o.date, SUM(i.quantity * COALESCE(p.unit_cost, 0)) cogs
      FROM ml_order_items i JOIN ml_orders o ON o.brand_id = i.brand_id AND o.id = i.order_id
      LEFT JOIN products p ON p.brand_id = i.brand_id AND p.sku = COALESCE(NULLIF(i.sku, ''), i.item_id)
      WHERE i.brand_id = ? AND o.cancelled = 0 AND o.date BETWEEN ? AND ? GROUP BY o.date`).all(brandId, from, to)) {
    days[r.date].cogs = r.cogs || 0;
  }
  const fx = brand.fx_meta || 1;
  for (const r of db.prepare(`SELECT date, SUM(spend) spend, SUM(impressions) impressions, SUM(reach) reach, SUM(clicks) clicks,
      SUM(link_clicks) link_clicks, SUM(landing_views) landing_views, SUM(purchases) meta_purchases, SUM(purchase_value) meta_value,
      SUM(add_to_cart) add_to_cart, SUM(checkouts) checkouts, SUM(messages) messages, SUM(video_3s) video_3s, SUM(thruplay) thruplay,
      SUM(video_p25) video_p25, SUM(video_p50) video_p50, SUM(video_p75) video_p75, SUM(video_p100) video_p100
    FROM meta_insights WHERE brand_id = ? AND level = 'account' AND date BETWEEN ? AND ? GROUP BY date`).all(brandId, from, to)) {
    const d = days[r.date]; if (!d) continue;
    for (const k of META_VARS) d[k] = r[k] || 0;
    d.spend *= fx; d.meta_value *= fx;
  }
  const fixed = db.prepare('SELECT month, SUM(amount) amount FROM fixed_costs WHERE brand_id = ? GROUP BY month').all(brandId);
  const fixedByMonth = Object.fromEntries(fixed.map((f) => [f.month, f.amount / daysInMonth(f.month)]));
  for (const [date, d] of Object.entries(days)) {
    d.taxes = d.sales * (brand.tax_pct || 0) / 100;
    d.financing = d.sales * (brand.financing_pct || 0) / 100;
    d.other_variable = d.sales * (brand.other_pct || 0) / 100;
    d.order_costs = d.orders * (brand.per_order_cost || 0);
    d.fixed_costs = fixedByMonth[date.slice(0, 7)] || 0;
  }
  return days;
}

function sumVars(list) {
  const t = emptyVars();
  for (const v of list) for (const k of BASE_VARS) t[k] += v[k] || 0;
  return t;
}
function withContext(vars, defs) {
  const ev = evaluator(vars, defs);
  const c = ev('contribution'); vars.contribution_ratio = vars.sales ? (c ?? 0) / vars.sales : 0;
  return vars;
}

function shiftPeriod(from, to) {
  const n = dateList(from, to).length;
  const end = new Date(from + 'T12:00:00Z'); end.setUTCDate(end.getUTCDate() - 1);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - (n - 1));
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}

// Resumen completo de una marca para el tablero.
function brandSummary(brandId, from, to) {
  const defs = loadDefs();
  const daily = dailyBase(brandId, from, to);
  const totals = withContext(sumVars(Object.values(daily)), defs);
  const [pf, pt] = shiftPeriod(from, to);
  const prevTotals = withContext(sumVars(Object.values(dailyBase(brandId, pf, pt))), defs);
  const keys = [...new Set([...BASE_VARS, ...Object.keys(defs)])];
  const ev = evaluator(totals, defs); const evp = evaluator(prevTotals, defs);
  const values = {}; const prev = {};
  for (const k of keys) { values[k] = safe(() => ev(k)); prev[k] = safe(() => evp(k)); }
  const series = {};
  for (const [date, v] of Object.entries(daily)) {
    withContext(v, defs); const e = evaluator(v, defs);
    series[date] = Object.fromEntries(keys.map((k) => [k, safe(() => e(k))]));
  }
  return { from, to, prevFrom: pf, prevTo: pt, values, prev, series };
}
function safe(fn) { try { return fn(); } catch { return null; } }

// Totales rápidos para la lista de marcas.
function brandQuick(brandId, from, to) {
  const defs = loadDefs();
  const totals = withContext(sumVars(Object.values(dailyBase(brandId, from, to))), defs);
  const ev = evaluator(totals, defs);
  const keys = ['sales', 'spend', 'profit', 'roas_real', 'orders', 'margin', 'cpa_real'];
  return Object.fromEntries(keys.map((k) => [k, safe(() => ev(k))]));
}

// Tabla de anuncios: por campaña, conjunto o anuncio.
function adsTable(brandId, from, to, level) {
  const defs = loadDefs();
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId);
  const ctxTotals = withContext(sumVars(Object.values(dailyBase(brandId, from, to))), defs);
  const fx = brand.fx_meta || 1;
  const idCol = level === 'campaign' ? 'campaign_id' : level === 'adset' ? 'adset_id' : 'ad_id';
  const nameCol = level === 'campaign' ? 'campaign_name' : level === 'adset' ? 'adset_name' : 'ad_name';
  const rows = db.prepare(`SELECT ${idCol} id, MAX(${nameCol}) name, MAX(campaign_name) campaign_name, MAX(adset_name) adset_name,
      SUM(spend) spend, SUM(impressions) impressions, SUM(reach) reach, SUM(clicks) clicks, SUM(link_clicks) link_clicks,
      SUM(landing_views) landing_views, SUM(purchases) meta_purchases, SUM(purchase_value) meta_value, SUM(add_to_cart) add_to_cart,
      SUM(checkouts) checkouts, SUM(messages) messages, SUM(video_3s) video_3s, SUM(thruplay) thruplay, SUM(video_p25) video_p25,
      SUM(video_p50) video_p50, SUM(video_p75) video_p75, SUM(video_p100) video_p100
    FROM meta_insights WHERE brand_id = ? AND level = 'ad' AND date BETWEEN ? AND ?
    GROUP BY ${idCol} ORDER BY spend DESC`).all(brandId, from, to);
  const statusRows = level === 'ad'
    ? db.prepare('SELECT ad_id id, status, thumbnail FROM meta_ads WHERE brand_id = ?').all(brandId)
    : db.prepare('SELECT object_id id, status, daily_budget FROM meta_objects WHERE brand_id = ? AND level = ?').all(brandId, level);
  const st = Object.fromEntries(statusRows.map((r) => [r.id, r]));
  const keys = [...new Set([...META_VARS, ...Object.keys(defs).filter((k) => usableForAds(k, defs))])];
  return rows.map((r) => {
    const vars = { ...emptyVars(), contribution_ratio: ctxTotals.contribution_ratio, days: ctxTotals.days };
    for (const k of META_VARS) vars[k] = r[k] || 0;
    vars.spend *= fx; vars.meta_value *= fx;
    const ev = evaluator(vars, defs);
    return {
      id: r.id, name: r.name, campaign_name: r.campaign_name, adset_name: r.adset_name,
      status: st[r.id]?.status || null, thumbnail: st[r.id]?.thumbnail || null, daily_budget: st[r.id]?.daily_budget ?? null,
      values: Object.fromEntries(keys.map((k) => [k, safe(() => ev(k))])),
    };
  });
}

function catalog() {
  const defs = loadDefs();
  const base = BASE_VARS.map((k) => ({ key: k, name: BASE_INFO[k][0], format: BASE_INFO[k][1], description: BASE_INFO[k][2], base: true,
    grp: META_VARS.includes(k) ? 'Datos de Meta' : ML_VARS.includes(k) ? 'Datos de Mercado Libre y costos' : 'Contexto', ads: usableForAds(k, defs) || AD_CONTEXT_VARS.includes(k) }));
  const formulas = Object.values(defs).map((d) => ({ ...d, base: false, ads: usableForAds(d.key, defs) }));
  return { base, formulas };
}

module.exports = {
  seedMetrics, loadDefs, validateFormula, catalog, brandSummary, brandQuick, adsTable, dailyBase, evaluator,
  DEFAULT_LAYOUT, DEFAULT_ADS_COLUMNS, BASE_INFO, dateList, withContext, sumVars,
};
