// DEC Tracker — interfaz (sin frameworks).
'use strict';

// ---------- utilidades ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/api/auth/')) { ME = null; showLogin(); }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
let ME = null;
const canEdit = () => ME && (ME.role === 'admin' || ME.role === 'equipo');
const isAdmin = () => ME && ME.role === 'admin';
const ROLE_NAMES = { admin: 'Administrador', equipo: 'Equipo', cliente: 'Cliente' };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
const iso = (d) => d.toISOString().slice(0, 10);
function addDays(s, n) { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
function todayStr() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function fmtDate(s) { if (!s) return ''; const [y, m, d] = s.slice(0, 10).split('-'); return `${d}/${m}/${y.slice(2)}`; }
function fmtDateTime(s) { if (!s) return ''; return `${fmtDate(s)} ${s.slice(11, 16)}`; }

let CURRENCY = 'ARS';
function fmt(v, format, opts = {}) {
  if (v == null || Number.isNaN(v)) return '—';
  const cur = opts.currency || CURRENCY;
  switch (format) {
    case 'money': {
      const digits = Math.abs(v) < 100 && Math.round(v) !== v ? 2 : 0;
      try { return new Intl.NumberFormat('es-AR', { style: 'currency', currency: cur, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v); }
      catch { return `$ ${v.toFixed(digits)}`; }
    }
    case 'pct': return new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: Math.abs(v) < 0.1 ? 2 : 1 }).format(v);
    case 'ratio': return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(v) + (opts.x === false ? '' : 'x');
    case 'int': return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(v);
    default: return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(v);
  }
}
function compact(v, format) {
  if (v == null) return '';
  if (format === 'pct') return fmt(v, 'pct');
  if (format === 'ratio') return fmt(v, 'ratio');
  const a = Math.abs(v); const s = a >= 1e9 ? (v / 1e9).toFixed(1) + ' MM' : a >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : a >= 1e3 ? (v / 1e3).toFixed(0) + ' k' : v.toFixed(a < 10 ? 1 : 0);
  return (format === 'money' ? '$ ' : '') + s.replace('.', ',');
}

// ---------- estado ----------
const S = {
  brands: [], catalog: null, metricsByKey: {},
  range: JSON.parse(localStorage.getItem('range') || 'null') || { preset: '30d' },
  chartKeys: JSON.parse(localStorage.getItem('chartKeys') || '["sales","spend"]'),
};
const PRESETS = [
  ['today', 'Hoy'], ['yesterday', 'Ayer'], ['7d', 'Últimos 7 días'], ['14d', 'Últimos 14 días'], ['30d', 'Últimos 30 días'],
  ['90d', 'Últimos 90 días'], ['month', 'Este mes'], ['lastmonth', 'Mes pasado'], ['custom', 'Personalizado'],
];
function rangeDates() {
  const t = todayStr(); const r = S.range;
  switch (r.preset) {
    case 'today': return [t, t];
    case 'yesterday': return [addDays(t, -1), addDays(t, -1)];
    case '7d': return [addDays(t, -6), t];
    case '14d': return [addDays(t, -13), t];
    case '90d': return [addDays(t, -89), t];
    case 'month': return [t.slice(0, 8) + '01', t];
    case 'lastmonth': { const first = t.slice(0, 8) + '01'; const end = addDays(first, -1); return [end.slice(0, 8) + '01', end]; }
    case 'custom': return [r.from || addDays(t, -29), r.to || t];
    default: return [addDays(t, -29), t];
  }
}
function rangeQS() { const [f, t] = rangeDates(); return `from=${f}&to=${t}`; }
function saveRange() { localStorage.setItem('range', JSON.stringify(S.range)); }

async function loadCatalog() {
  S.catalog = await api('GET', '/api/metrics');
  S.metricsByKey = {};
  for (const m of [...S.catalog.base, ...S.catalog.formulas]) S.metricsByKey[m.key] = m;
}
const mInfo = (k) => S.metricsByKey[k] || { key: k, name: k, format: 'num', better: 'up' };

async function loadBrands() {
  S.brands = await api('GET', '/api/brands?' + rangeQS());
  renderSide();
}
function renderSide() {
  const cur = location.hash.match(/marca\/(\d+)/)?.[1];
  $('#side-brands').innerHTML = S.brands.map((b) => `<a href="#/marca/${b.id}/resumen" title="${esc(b.name)}" class="${String(b.id) === cur ? 'on' : ''}">
    <span class="dot" style="background:${esc(b.color)}"></span><span class="grow">${esc(b.name)}</span>${b.demo ? '<span class="badge demo">demo</span>' : ''}</a>`).join('')
    || '<div class="muted" style="padding:6px 10px;font-size:13px">Todavía no hay marcas</div>';
  $$('.side-nav a').forEach((a) => a.classList.toggle('on', (a.dataset.nav === 'home' && (location.hash === '' || location.hash === '#/')) || (a.dataset.nav !== 'home' && location.hash.startsWith('#/' + a.dataset.nav))));
  if (ME) {
    $('#side-user').innerHTML = `<div class="who" title="${esc(ME.email)}">${esc(ME.name || ME.email)}</div><div class="role">${ROLE_NAMES[ME.role] || ''} · ${esc(ME.email)}</div>
      <button id="pw-btn" class="side-btn" title="Cambiar mi clave"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L20 3M16 7l3 3M18 5l2 2"/></svg><span class="t">Cambiar mi clave</span></button>
      <button id="logout-btn" class="side-btn" title="Salir"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg><span class="t">Salir</span></button>`;
    $('#logout-btn').onclick = async () => { await api('POST', '/api/auth/logout'); ME = null; showLogin(); };
    $('#pw-btn').onclick = changeMyPassword;
  }
}
function applyRole() {
  document.body.classList.toggle('ro', !canEdit());
  document.body.classList.toggle('is-admin', isAdmin());
  document.body.classList.toggle('logged-out', !ME);
}

// ---------- login ----------
async function showLogin() {
  applyRole();
  const st = await api('GET', '/api/auth/me').catch(() => ({}));
  if (st.user) { ME = st.user; return start(); }
  const setup = st.needsSetup;
  const app = $('#app');
  app.innerHTML = `<div class="login-wrap"><div class="card login-card">
    <div class="logo">${$('.side .logo')?.innerHTML || 'DEC Performance'}</div>
    ${setup ? (st.setupAllowed
      ? `<h2 style="margin:0 0 4px">Crear el usuario administrador</h2><p class="sub">Es la primera vez que se abre. Este usuario va a poder crear los demás.</p>
        <div class="field"><label>Nombre</label><input type="text" id="l-name" autocomplete="name"></div>`
      : '<h2 style="margin:0 0 4px">Falta configurar el administrador</h2><p class="sub">Definí ADMIN_EMAIL y ADMIN_PASSWORD en el servidor y reinicialo.</p>')
    : '<h2 style="margin:0 0 4px">Entrar</h2><p class="sub">Con el usuario que te dio la agencia.</p>'}
    ${!setup || st.setupAllowed ? `
    <div class="field"><label>Email</label><input type="text" id="l-email" autocomplete="username" inputmode="email"></div>
    <div class="field"><label>Clave</label><input type="password" id="l-pass" autocomplete="${setup ? 'new-password' : 'current-password'}">${setup ? '<span class="hint">Mínimo 8 caracteres.</span>' : ''}</div>
    ${st.setupNeedsKey ? '<div class="field"><label>Clave de instalación</label><input type="password" id="l-key"><span class="hint">La que está en SETUP_KEY del servidor.</span></div>' : ''}
    <div class="err" id="l-err"></div>
    <button class="btn primary" id="l-go" style="width:100%;margin-top:18px;padding:10px">${setup ? 'Crear y entrar' : 'Entrar'}</button>` : ''}
  </div></div>`;
  const go = async () => {
    try {
      const body = { email: $('#l-email').value, password: $('#l-pass').value };
      const r = setup ? await api('POST', '/api/auth/setup', { ...body, name: $('#l-name')?.value, setup_key: $('#l-key')?.value }) : await api('POST', '/api/auth/login', body);
      ME = r.user; start();
    } catch (e) { $('#l-err').textContent = e.message; }
  };
  $('#l-go')?.addEventListener('click', go);
  $$('#app input').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }));
  $('#app input')?.focus();
}
function changeMyPassword() {
  const m = modal(`<h2>Cambiar mi clave</h2>
    <div class="field"><label>Clave actual</label><input type="password" id="p-cur" autocomplete="current-password"></div>
    <div class="field"><label>Clave nueva</label><input type="password" id="p-new" autocomplete="new-password"><span class="hint">Mínimo 8 caracteres.</span></div>
    <div class="err" id="p-err"></div>
    <div class="modal-actions"><button class="btn" id="p-cancel">Cancelar</button><button class="btn primary" id="p-ok">Guardar</button></div>`);
  $('#p-cancel', m).onclick = closeModal;
  $('#p-ok', m).onclick = async () => {
    try { await api('POST', '/api/auth/password', { current: $('#p-cur', m).value, password: $('#p-new', m).value }); closeModal(); toast('Clave cambiada'); }
    catch (e) { $('#p-err', m).textContent = e.message; }
  };
}

// ---------- modal ----------
function modal(html, { wide = false } = {}) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
  const back = $('.modal-back', root);
  back.addEventListener('mousedown', (e) => { if (e.target === back) closeModal(); });
  document.addEventListener('keydown', escClose);
  return $('.modal', root);
}
function escClose(e) { if (e.key === 'Escape') closeModal(); }
function closeModal() { $('#modal-root').innerHTML = ''; document.removeEventListener('keydown', escClose); }

// ---------- selector de fechas ----------
function rangeControl() {
  const [f, t] = rangeDates();
  return `<div class="row">
    <select id="preset">${PRESETS.map(([k, n]) => `<option value="${k}" ${S.range.preset === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    ${S.range.preset === 'custom' ? `<input type="date" id="rf" value="${f}"><span class="muted">a</span><input type="date" id="rt" value="${t}">` : `<span class="muted num" style="font-size:13px">${fmtDate(f)} – ${fmtDate(t)}</span>`}
  </div>`;
}
function bindRange(onChange) {
  $('#preset')?.addEventListener('change', (e) => {
    const [f, t] = rangeDates();
    S.range = e.target.value === 'custom' ? { preset: 'custom', from: f, to: t } : { preset: e.target.value };
    saveRange(); onChange();
  });
  for (const id of ['rf', 'rt']) $('#' + id)?.addEventListener('change', () => {
    S.range = { preset: 'custom', from: $('#rf').value, to: $('#rt').value }; saveRange(); onChange();
  });
}

// ---------- router ----------
async function router() {
  if (!ME) return showLogin();
  const h = location.hash.replace(/^#/, '') || '/';
  renderSide();
  const app = $('#app');
  try {
    let m;
    if (h === '/' || h === '') return await viewHome(app);
    if (h.startsWith('/ajustes') && canEdit()) return await viewSettings(app);
    if (h.startsWith('/usuarios') && isAdmin()) return await viewUsers(app);
    if ((m = h.match(/^\/marca\/(\d+)(?:\/(\w+))?/))) return await viewBrand(app, Number(m[1]), m[2] || 'resumen');
    location.hash = '#/';
  } catch (e) {
    app.innerHTML = `<div class="card empty"><h3>Algo falló</h3><p>${esc(e.message)}</p></div>`;
  }
}
window.addEventListener('hashchange', router);

// ---------- vista: marcas ----------
async function viewHome(app) {
  app.innerHTML = '<div class="loading">Cargando marcas…</div>';
  await loadBrands();
  const q = S.brands;
  app.innerHTML = `
    <div class="page-head">
      <div><h1>Marcas</h1><p class="sub">Cada marca que nos contrata para llevarle Meta Ads y Mercado Libre.</p></div>
      <div class="toolbar">${rangeControl()}<button class="btn primary edit-only" id="add-brand">+ Agregar marca</button></div>
    </div>
    ${!q.length ? `<div class="card empty"><h3>Todavía no hay marcas</h3><p>Agregá la primera marca y conectá su cuenta de Meta Ads y de Mercado Libre.</p>
      <div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary edit-only" id="add-brand-2">+ Agregar marca</button><button class="btn edit-only" id="demo">Ver una marca de ejemplo</button></div></div>` : ''}
    <div class="brand-grid">
      ${q.map((b) => brandCard(b)).join('')}
      ${q.length ? '<button class="add-card edit-only" id="add-brand-3">+ Agregar marca</button>' : ''}
    </div>`;
  for (const id of ['add-brand', 'add-brand-2', 'add-brand-3']) $('#' + id)?.addEventListener('click', openAddBrand);
  $('#demo')?.addEventListener('click', async () => { const b = await api('POST', '/api/demo'); location.hash = `#/marca/${b.id}/resumen`; });
  bindRange(() => viewHome(app));
}
function brandCard(b) {
  CURRENCY = b.currency || 'ARS';
  const k = b.quick || {};
  const metaOk = b.meta_accounts.length; const mlOk = b.ml_accounts.length;
  const profitCls = k.profit == null ? '' : k.profit >= 0 ? 'good' : 'bad';
  return `<a class="card brand-card" href="#/marca/${b.id}/resumen">
    <div class="top"><span class="dot" style="background:${esc(b.color)};width:12px;height:12px"></span><span class="name grow">${esc(b.name)}</span>
      ${b.demo ? '<span class="badge demo">ejemplo</span>' : ''}</div>
    <div class="kpis">
      <div><div class="kpi-label">Facturación</div><div class="kpi-val num">${fmt(k.sales, 'money')}</div></div>
      <div><div class="kpi-label">Inversión Meta</div><div class="kpi-val num">${fmt(k.spend, 'money')}</div></div>
      <div><div class="kpi-label">Ganancia neta</div><div class="kpi-val num" style="color:var(--${profitCls || 'ink'})">${fmt(k.profit, 'money')}</div></div>
      <div><div class="kpi-label">ROAS real</div><div class="kpi-val num">${fmt(k.roas_real, 'ratio')}</div></div>
    </div>
    <div class="conns">
      <span class="badge ${metaOk || b.demo ? 'good' : 'warn'}">Meta ${metaOk ? `· ${metaOk} cuenta${metaOk > 1 ? 's' : ''}` : b.demo ? '· ejemplo' : '· sin conectar'}</span>
      <span class="badge ${mlOk || b.demo ? 'good' : 'warn'}">Mercado Libre ${mlOk ? '· ' + esc(b.ml_accounts.map((a) => a.nickname).join(', ')) : b.demo ? '· ejemplo' : '· sin conectar'}</span>
    </div></a>`;
}

const SITES = [['MLA', 'Argentina'], ['MLM', 'México'], ['MLC', 'Chile'], ['MCO', 'Colombia'], ['MLU', 'Uruguay'], ['MPE', 'Perú'], ['MLB', 'Brasil'], ['MEC', 'Ecuador']];
const SITE_CUR = { MLA: 'ARS', MLM: 'MXN', MLC: 'CLP', MCO: 'COP', MLU: 'UYU', MPE: 'PEN', MLB: 'BRL', MEC: 'USD' };
const COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6', '#64748b'];
function openAddBrand() {
  const m = modal(`<h2>Agregar marca</h2><p class="sub">Después la conectás a su cuenta de Meta Ads y de Mercado Libre.</p>
    <div class="field"><label>Nombre de la marca</label><input type="text" id="nb-name" placeholder="Ej.: Kurema" autofocus></div>
    <div class="grid2">
      <div class="field"><label>País de Mercado Libre</label><select id="nb-site">${SITES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
      <div class="field"><label>Moneda del panel</label><input type="text" id="nb-cur" value="ARS" maxlength="3"></div>
    </div>
    <div class="field"><label>Color</label><div class="row" id="nb-colors">${COLORS.map((c, i) => `<label style="cursor:pointer"><input type="radio" name="nbc" value="${c}" ${i === 0 ? 'checked' : ''} style="display:none"><span class="dot" style="background:${c};width:24px;height:24px;display:inline-block;outline-offset:2px"></span></label>`).join('')}</div></div>
    <div class="field"><label>Notas (opcional)</label><input type="text" id="nb-notes" placeholder="Rubro, responsable, lo que haga falta"></div>
    <div class="err" id="nb-err"></div>
    <div class="modal-actions"><button class="btn" id="nb-cancel">Cancelar</button><button class="btn primary" id="nb-ok">Crear y conectar</button></div>`);
  const paint = () => $$('#nb-colors label', m).forEach((l) => { l.querySelector('.dot').style.outline = l.querySelector('input').checked ? '2px solid #fff' : 'none'; });
  paint(); $$('#nb-colors input', m).forEach((i) => i.addEventListener('change', paint));
  $('#nb-site', m).addEventListener('change', (e) => { $('#nb-cur', m).value = SITE_CUR[e.target.value] || 'USD'; });
  $('#nb-cancel', m).onclick = closeModal;
  $('#nb-ok', m).onclick = async () => {
    try {
      const b = await api('POST', '/api/brands', { name: $('#nb-name', m).value, site_id: $('#nb-site', m).value, currency: $('#nb-cur', m).value.toUpperCase(), color: $('input[name=nbc]:checked', m).value, notes: $('#nb-notes', m).value });
      closeModal(); await loadBrands(); location.hash = `#/marca/${b.id}/conexiones`;
    } catch (e) { $('#nb-err', m).textContent = e.message; }
  };
  $('#nb-name', m).focus();
}

// ---------- vista: panel de marca ----------
const CLIENT_TABS = ['resumen', 'anuncios', 'ordenes', 'productos'];
const TABS = [['resumen', 'Resumen'], ['anuncios', 'Anuncios Meta'], ['ordenes', 'Órdenes'], ['productos', 'Productos'], ['costos', 'Costos'], ['conexiones', 'Conexiones'], ['metricas', 'Métricas']];
let BRAND = null;
async function viewBrand(app, id, tab) {
  if (!S.catalog) await loadCatalog();
  if (!S.brands.length) await loadBrands();
  BRAND = await api('GET', `/api/brands/${id}`);
  CURRENCY = BRAND.currency || 'ARS';
  renderSide();
  const noConn = !BRAND.demo && !BRAND.meta_accounts.length && !BRAND.ml_accounts.length;
  app.innerHTML = `
    <div class="page-head">
      <div class="row">
        <span class="dot" style="background:${esc(BRAND.color)};width:14px;height:14px"></span>
        <select class="brand-switch" id="brand-switch">${S.brands.map((b) => `<option value="${b.id}" ${b.id === id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
        ${BRAND.demo ? '<span class="badge demo">Marca de ejemplo · datos inventados</span>' : ''}
      </div>
      <div class="toolbar">${['resumen', 'anuncios', 'ordenes', 'productos'].includes(tab) ? rangeControl() : ''}
        ${!BRAND.demo ? `<button class="btn edit-only" id="sync-btn" ${BRAND.syncing ? 'disabled' : ''}>${BRAND.syncing ? 'Sincronizando…' : '↻ Actualizar datos'}</button>` : ''}</div>
    </div>
    <nav class="tabs">${TABS.filter(([k]) => canEdit() || CLIENT_TABS.includes(k)).map(([k, n]) => `<a href="#/marca/${id}/${k}" class="${k === tab ? 'on' : ''}">${n}</a>`).join('')}</nav>
    ${noConn && tab !== 'conexiones' ? `<div class="notice edit-only">Esta marca todavía no tiene cuentas conectadas. <a href="#/marca/${id}/conexiones">Conectá Meta Ads y Mercado Libre</a> para ver sus datos.</div>` : ''}
    <div id="tab"><div class="loading">Cargando…</div></div>`;
  $('#brand-switch').onchange = (e) => { location.hash = `#/marca/${e.target.value}/${tab}`; };
  bindRange(() => viewBrand(app, id, tab));
  $('#sync-btn')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Sincronizando…';
    try {
      const r = await api('POST', `/api/brands/${id}/sync`, {});
      const errs = Object.entries(r).filter(([, v]) => v && v.ok === false).map(([k, v]) => `${k === 'ml' ? 'Mercado Libre' : 'Meta'}: ${v.error}`);
      toast(errs.length ? errs.join(' · ') : r.skipped || 'Datos actualizados');
    } catch (err) { toast(err.message); }
    viewBrand(app, id, tab);
  });
  const el = $('#tab');
  if (!canEdit() && !CLIENT_TABS.includes(tab)) tab = 'resumen';
  const views = { resumen: tabSummary, anuncios: tabAds, ordenes: tabOrders, productos: tabProducts, costos: tabCosts, conexiones: tabConnections, metricas: tabMetrics };
  await (views[tab] || tabSummary)(el, id);
}

// ----- Resumen -----
async function tabSummary(el, id) {
  const [sum, camps, prods] = await Promise.all([
    api('GET', `/api/brands/${id}/summary?${rangeQS()}`),
    api('GET', `/api/brands/${id}/ads?level=campaign&${rangeQS()}`),
    api('GET', `/api/brands/${id}/products?${rangeQS()}`),
  ]);
  const v = sum.values; const p = sum.prev; const targets = BRAND.targets || {};
  const cards = BRAND.layout.filter((k) => S.metricsByKey[k]);
  S.chartKeys = S.chartKeys.filter((k) => S.metricsByKey[k]).slice(0, 2);
  if (!S.chartKeys.length) S.chartKeys = ['sales'];
  el.innerHTML = `
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <span class="muted" style="font-size:13px">Comparado con ${fmtDate(sum.prevFrom)} – ${fmtDate(sum.prevTo)} · tocá una tarjeta para verla en el gráfico</span>
      <button class="btn small edit-only" id="edit-layout">Editar tablero</button>
    </div>
    <div class="metric-grid">${cards.map((k) => metricCard(k, v[k], p[k], targets[k])).join('')}</div>
    <div class="two">
      <div class="card card-pad"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">Evolución diaria</h2><div class="legend" id="legend"></div></div><div class="chart" id="chart"></div></div>
      <div class="card card-pad waterfall"><h2>De la facturación a la ganancia</h2>${waterfall(v)}</div>
    </div>
    <div class="two-eq">
      <div class="card"><div class="card-pad" style="padding-bottom:6px"><h2>Campañas de Meta</h2></div>${miniCampaigns(camps)}</div>
      <div class="card"><div class="card-pad" style="padding-bottom:6px"><h2>Productos</h2></div>${miniProducts(prods)}</div>
    </div>`;
  let prevSeries = null;
  drawChart($('#chart'), sum.series, S.chartKeys);
  // Período anterior para la línea punteada del gráfico.
  api('GET', `/api/brands/${id}/summary?from=${sum.prevFrom}&to=${sum.prevTo}`).then((ps) => {
    prevSeries = ps.series; if ($('#chart')) drawChart($('#chart'), sum.series, S.chartKeys, prevSeries);
  }).catch(() => {});
  $$('.metric', el).forEach((c) => c.addEventListener('click', () => {
    const k = c.dataset.k; let keys = S.chartKeys.filter((x) => x !== k);
    if (keys.length === S.chartKeys.length) keys = [...keys, k].slice(-2);
    if (!keys.length) keys = [k];
    S.chartKeys = keys; localStorage.setItem('chartKeys', JSON.stringify(keys));
    $$('.metric', el).forEach((x) => x.classList.toggle('sel', keys.includes(x.dataset.k)));
    drawChart($('#chart'), sum.series, keys, prevSeries);
  }));
  $$('.metric', el).forEach((x) => x.classList.toggle('sel', S.chartKeys.includes(x.dataset.k)));
  $('#edit-layout').onclick = () => openLayoutEditor(id);
}
function metricCard(k, val, prev, target) {
  const info = mInfo(k);
  let delta = '<span class="delta flat">sin datos previos</span>';
  if (val != null && prev != null && prev !== 0) {
    const ch = (val - prev) / Math.abs(prev);
    const good = info.better === 'down' ? ch < 0 : ch > 0;
    delta = Math.abs(ch) < 0.005 ? '<span class="delta flat">= igual que antes</span>'
      : `<span class="delta ${good ? 'good' : 'bad'}">${ch > 0 ? '▲' : '▼'} ${fmt(Math.abs(ch), 'pct')} <span class="muted">vs ${compact(prev, info.format)}</span></span>`;
  }
  let tgt = '';
  if (target != null && target !== '' && val != null) {
    const t = Number(target); const ok = info.better === 'down' ? val <= t : val >= t;
    const pct = info.better === 'down' ? Math.min(1, t / (val || 1)) : Math.min(1, val / (t || 1));
    tgt = `<div class="target"><span>Objetivo ${compact(t, info.format)}</span><span class="bar"><i style="width:${Math.max(4, pct * 100)}%;background:${ok ? 'var(--good)' : 'var(--warn)'}"></i></span></div>`;
  }
  return `<div class="card metric" data-k="${esc(k)}" title="${esc(info.description || info.formula || '')}">
    <div class="label"><span>${esc(info.name)}</span></div>
    <div class="value num">${fmt(val, info.format)}</div>${delta}${tgt}</div>`;
}
function waterfall(v) {
  const L = (name, val, cls = 'neg') => `<div class="line ${cls}"><span>${name}</span><span class="num">${fmt(val, 'money')}</span></div>`;
  return L('Facturación', v.sales, '') +
    L('− Comisiones Mercado Libre', -v.ml_fees) + L('− Envíos', -v.shipping_cost) + L('− Impuestos', -v.taxes) + L('− Costo de cuotas', -v.financing) +
    L('− Costo de producto', -v.cogs) + L('− Otros variables y por orden', -(v.other_variable + v.order_costs)) +
    L('= Margen de contribución', v.contribution, 'total') + L('− Inversión Meta', -v.spend) + L('− Gastos fijos', -v.fixed_costs) +
    `<div class="line total" style="color:${(v.profit ?? 0) >= 0 ? 'var(--good)' : 'var(--bad)'}"><span>= Ganancia neta</span><span class="num">${fmt(v.profit, 'money')}</span></div>`;
}
function miniCampaigns(rows) {
  if (!rows.length) return '<div class="empty" style="padding:24px">Sin datos de Meta en estas fechas.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Campaña</th><th>Inversión</th><th>ROAS Meta</th><th>CPA Meta</th><th>Ganancia est.</th></tr></thead><tbody>
    ${rows.slice(0, 6).map((r) => `<tr><td class="name-cell" title="${esc(r.name)}">${statusDot(r.status)}${esc(r.name)}</td><td class="num">${fmt(r.values.spend, 'money')}</td>
      <td class="num">${fmt(r.values.roas_meta, 'ratio')}</td><td class="num">${fmt(r.values.cpa_meta, 'money')}</td>
      <td class="num" style="color:${(r.values.est_profit ?? 0) >= 0 ? 'var(--good)' : 'var(--bad)'}">${fmt(r.values.est_profit, 'money')}</td></tr>`).join('')}
    </tbody></table></div>`;
}
function miniProducts(rows) {
  rows = rows.filter((r) => r.units > 0);
  if (!rows.length) return '<div class="empty" style="padding:24px">Sin ventas en estas fechas.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Producto</th><th>Unidades</th><th>Facturación</th><th>Contribución</th><th>Margen</th></tr></thead><tbody>
    ${rows.slice(0, 6).map((r) => `<tr><td class="name-cell" title="${esc(r.title)}">${esc(r.title)}</td><td class="num">${fmt(r.units, 'int')}</td>
      <td class="num">${fmt(r.sales, 'money')}</td><td class="num">${fmt(r.contribution, 'money')}</td><td class="num">${marginBadge(r.margin)}</td></tr>`).join('')}
    </tbody></table></div>`;
}
const marginBadge = (m) => m == null ? '—' : `<span class="badge ${m >= 0.15 ? 'good' : m >= 0 ? 'warn' : 'bad'}">${fmt(m, 'pct')}</span>`;
function statusDot(s) {
  if (!s) return '';
  const on = s === 'ACTIVE'; return `<span class="dot" title="${esc(s)}" style="display:inline-block;width:7px;height:7px;margin-right:7px;background:${on ? 'var(--good)' : 'var(--ink-3)'}"></span>`;
}

// Gráfico de líneas, con el estilo de DEC Performance: línea azul con relleno suave, período anterior punteado,
// objetivo en amarillo y el mejor día marcado. Hasta 2 métricas, cada una con su escala.
const SERIES_COLORS = ['#5B8DEF', '#47CD89'];
const CH = { grid: '#222B3B', axis: '#6B7689', prev: '#7D8899', goal: '#FDB022', bg: '#141B27' };
function drawChart(el, series, keys, prevSeries) {
  const dates = Object.keys(series).sort();
  const single = keys.length === 1;
  const k0 = keys[0]; const info0 = mInfo(k0);
  const prevDates = single && prevSeries ? Object.keys(prevSeries).sort() : [];
  const prevVals = prevDates.map((d) => prevSeries[d][k0]);
  // Objetivo: solo para métricas que se pueden mirar día a día (ROAS, porcentajes, costos por unidad).
  const tRaw = BRAND?.targets?.[k0];
  const goal = single && tRaw != null && tRaw !== '' && ['ratio', 'pct'].includes(info0.format) ? Number(tRaw) : null;
  const W = el.clientWidth || 700; const H = el.clientHeight || 300;
  const pad = { l: 60, r: keys.length > 1 ? 62 : (goal != null ? 78 : 20), t: 26, b: 34 };
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const x = (i, n = dates.length) => pad.l + (n < 2 ? iw / 2 : (i / (n - 1)) * iw);
  const scales = keys.map((k, si) => {
    const vals = dates.map((d) => series[d][k]).filter((v) => v != null);
    if (si === 0) { vals.push(...prevVals.filter((v) => v != null)); if (goal != null) vals.push(goal); }
    let min = Math.min(0, ...vals); let max = Math.max(0, ...vals); if (max === min) max = min + 1;
    max += (max - min) * 0.12; // aire arriba para la etiqueta del mejor día
    return { k, min, max, y: (v) => pad.t + ih - ((v - min) / (max - min)) * ih, fmt: mInfo(k).format };
  });
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = pad.t + ih - f * ih; const s0 = scales[0]; const s1 = scales[1];
    return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="${CH.grid}"/>
      <text x="${pad.l - 10}" y="${y + 4}" font-size="11.5" text-anchor="end" fill="${CH.axis}">${esc(compact(s0.min + f * (s0.max - s0.min), s0.fmt))}</text>
      ${s1 ? `<text x="${W - pad.r + 10}" y="${y + 4}" font-size="11.5" fill="${CH.axis}">${esc(compact(s1.min + f * (s1.max - s1.min), s1.fmt))}</text>` : ''}`;
  }).join('');
  const step = Math.max(1, Math.ceil(dates.length / 7));
  const xl = dates.map((d, i) => ((i % step === 0 && dates.length - 1 - i >= step * 0.6) || i === dates.length - 1) ? `<text x="${x(i)}" y="${H - 8}" font-size="11.5" text-anchor="middle" fill="${CH.axis}">${d.slice(8, 10)}/${d.slice(5, 7)}</text>` : '').join('');
  const gid = 'g' + Math.random().toString(36).slice(2, 8);
  const defs = `<defs>${SERIES_COLORS.map((c, i) => `<linearGradient id="${gid}${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".32"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>`).join('')}</defs>`;
  const pathOf = (pts) => { let p = ''; let pen = false; for (const pt of pts) { if (!pt) { pen = false; continue; } p += `${pen ? 'L' : 'M'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`; pen = true; } return p; };
  // Período anterior (punteado gris), alineado día por día con el actual.
  let prev = '';
  if (prevDates.length > 1) {
    const s = scales[0];
    const pts = prevVals.map((v, i) => v == null ? null : [x(i, prevDates.length), s.y(v)]);
    prev = `<path d="${pathOf(pts)}" fill="none" stroke="${CH.prev}" stroke-width="1.6" stroke-dasharray="5 5" stroke-linejoin="round" opacity=".75"/>`;
  }
  const paths = scales.map((s, si) => {
    const pts = dates.map((d, i) => series[d][s.k] == null ? null : [x(i), s.y(series[d][s.k])]);
    const dPath = pathOf(pts); const base = s.y(Math.max(s.min, 0));
    const area = si === 0 && pts.every(Boolean) && pts.length > 1 ? `<path d="${dPath}L${x(dates.length - 1)},${base}L${x(0)},${base}Z" fill="url(#${gid}${si})"/>` : '';
    const ends = pts.length ? [pts[0], pts[pts.length - 1]].filter(Boolean).map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${SERIES_COLORS[si]}"/>`).join('') : '';
    return `${area}<path d="${dPath}" fill="none" stroke="${SERIES_COLORS[si]}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${ends}`;
  }).join('');
  // Mejor día de la métrica principal: círculo y valor arriba.
  let peak = '';
  const v0 = dates.map((d) => series[d][k0]);
  const best = info0.better === 'down' ? Math.min(...v0.filter((v) => v != null && v > 0)) : Math.max(...v0.filter((v) => v != null));
  const bi = v0.findIndex((v) => v === best);
  if (bi >= 0 && Number.isFinite(best) && dates.length > 1) {
    const px = x(bi); const py = scales[0].y(best);
    peak = `<circle cx="${px}" cy="${py}" r="5.5" fill="${CH.bg}" stroke="${SERIES_COLORS[0]}" stroke-width="2.4"/>
      <text x="${px}" y="${py - 12}" font-size="12.5" font-weight="700" text-anchor="middle" fill="#fff">${esc(compact(best, info0.format))}</text>`;
  }
  let goalLine = '';
  if (goal != null) {
    const gy = scales[0].y(goal);
    goalLine = `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" stroke="${CH.goal}" stroke-width="1.6" stroke-dasharray="3 4"/>
      <text x="${W - pad.r + 8}" y="${gy - 2}" font-size="12" font-weight="700" fill="#fff">Objetivo</text>
      <text x="${W - pad.r + 8}" y="${gy + 13}" font-size="11.5" fill="${CH.axis}">${esc(compact(goal, info0.format))}</text>`;
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${defs}${grid}${xl}${goalLine}${prev}${paths}${peak}<line id="hover-line" y1="${pad.t}" y2="${pad.t + ih}" stroke="#3A475E" stroke-dasharray="3 3" style="display:none"/><circle id="hover-dot" r="5" fill="${SERIES_COLORS[0]}" stroke="#fff" stroke-width="2" style="display:none"/></svg><div class="tip"></div>`;
  $('#legend').innerHTML = scales.map((s, i) => `<span><i style="border-color:${SERIES_COLORS[i]}"></i>${esc(mInfo(s.k).name)}${i === 1 ? ' (eje derecho)' : ''}</span>`).join('')
    + (prev ? `<span><i class="dash" style="border-color:${CH.prev}"></i>Período anterior</span>` : '')
    + (goal != null ? `<span><i class="dot" style="border-color:${CH.goal}"></i>Objetivo ${esc(compact(goal, info0.format))}</span>` : '');
  const svg = $('svg', el); const tip = $('.tip', el); const hl = $('#hover-line', el); const hd = $('#hover-dot', el);
  svg.addEventListener('mousemove', (e) => {
    const r = svg.getBoundingClientRect(); const mx = (e.clientX - r.left) * (W / r.width);
    const i = Math.max(0, Math.min(dates.length - 1, Math.round(((mx - pad.l) / iw) * (dates.length - 1))));
    const d = dates[i]; hl.setAttribute('x1', x(i)); hl.setAttribute('x2', x(i)); hl.style.display = '';
    const v = series[d][k0]; if (v != null) { hd.setAttribute('cx', x(i)); hd.setAttribute('cy', scales[0].y(v)); hd.style.display = ''; } else hd.style.display = 'none';
    const pv = prevDates.length ? prevSeries[prevDates[Math.min(i, prevDates.length - 1)]]?.[k0] : null;
    tip.innerHTML = `<b>${fmtDate(d)}</b><br>` + scales.map((s, si) => `<span style="color:${SERIES_COLORS[si]}">●</span> ${esc(mInfo(s.k).name)}: <b>${fmt(series[d][s.k], s.fmt)}</b>`).join('<br>')
      + (prev && pv != null ? `<br><span style="color:${CH.prev}">●</span> Período anterior: ${fmt(pv, info0.format)}` : '');
    tip.style.display = 'block'; tip.style.left = (x(i) / W) * r.width + 'px'; tip.style.top = '34px';
  });
  svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; hl.style.display = 'none'; hd.style.display = 'none'; });
}

// Editor del tablero: qué métricas, en qué orden y con qué objetivo.
function openLayoutEditor(id) {
  let layout = [...BRAND.layout]; const targets = { ...(BRAND.targets || {}) };
  const all = [...S.catalog.formulas, ...S.catalog.base.filter((b) => b.key !== 'contribution_ratio')];
  const m = modal(`<h2>Editar tablero</h2><p class="sub">Elegí qué métricas se ven en el Resumen de esta marca, en qué orden y con qué objetivo.</p>
    <div class="two-eq" style="margin-top:14px;margin-bottom:0">
      <div><div class="field" style="margin-top:0"><label>En el tablero (arriba = primero)</label></div><div class="layout-list" id="ll"></div></div>
      <div><div class="field" style="margin-top:0"><label>Agregar métrica</label><input type="text" id="ll-q" placeholder="Buscar: CTR, CPC, margen…"></div><div class="layout-list" id="la" style="margin-top:8px"></div></div>
    </div>
    <div class="modal-actions"><button class="btn" id="ll-reset">Volver al de fábrica</button><span class="grow"></span><button class="btn" id="ll-cancel">Cancelar</button><button class="btn primary" id="ll-save">Guardar</button></div>`, { wide: true });
  function paint() {
    $('#ll', m).innerHTML = layout.map((k, i) => `<div class="layout-item"><span class="grow">${esc(mInfo(k).name)}</span>
      <input type="number" step="any" placeholder="Objetivo" data-t="${esc(k)}" value="${targets[k] ?? ''}" title="Objetivo (${mInfo(k).format === 'pct' ? 'en decimal: 0,25 = 25 %' : 'valor'})">
      <button class="btn small" data-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn small" data-dn="${i}" ${i === layout.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="btn small danger" data-rm="${i}">✕</button></div>`).join('');
    const q = $('#ll-q', m).value.toLowerCase();
    $('#la', m).innerHTML = all.filter((x) => !layout.includes(x.key) && (!q || x.name.toLowerCase().includes(q) || x.key.includes(q)))
      .map((x) => `<div class="layout-item"><span class="grow">${esc(x.name)} <span class="muted">· ${esc(x.grp)}</span></span><button class="btn small" data-add="${esc(x.key)}">+ Agregar</button></div>`).join('');
  }
  m.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.up) { const i = +d.up; [layout[i - 1], layout[i]] = [layout[i], layout[i - 1]]; paint(); }
    if (d.dn) { const i = +d.dn; [layout[i + 1], layout[i]] = [layout[i], layout[i + 1]]; paint(); }
    if (d.rm) { layout.splice(+d.rm, 1); paint(); }
    if (d.add) { layout.push(d.add); paint(); }
  });
  m.addEventListener('input', (e) => { if (e.target.dataset.t) targets[e.target.dataset.t] = e.target.value === '' ? undefined : Number(e.target.value); if (e.target.id === 'll-q') paint(); });
  $('#ll-cancel', m).onclick = closeModal;
  $('#ll-reset', m).onclick = async () => { await api('PUT', `/api/brands/${id}`, { layout: null }); closeModal(); router(); };
  $('#ll-save', m).onclick = async () => {
    const clean = Object.fromEntries(Object.entries(targets).filter(([, v]) => v != null && !Number.isNaN(v)));
    await api('PUT', `/api/brands/${id}`, { layout, targets: clean }); closeModal(); toast('Tablero guardado'); router();
  };
  paint();
}

// ----- Anuncios -----
let ADS_LEVEL = 'campaign'; let ADS_SORT = { k: 'spend', dir: -1 };
async function tabAds(el, id) {
  const [rows, sum] = await Promise.all([api('GET', `/api/brands/${id}/ads?level=${ADS_LEVEL}&${rangeQS()}`), api('GET', `/api/brands/${id}/summary?${rangeQS()}`)]);
  const cols = BRAND.ads_columns.filter((k) => S.metricsByKey[k]);
  const sorted = [...rows].sort((a, b) => ((a.values[ADS_SORT.k] ?? -Infinity) - (b.values[ADS_SORT.k] ?? -Infinity)) * ADS_SORT.dir);
  const lvlName = { campaign: 'Campaña', adset: 'Conjunto', ad: 'Anuncio' }[ADS_LEVEL];
  el.innerHTML = `
    <div class="row" style="justify-content:space-between;margin-bottom:12px">
      <div class="row">${[['campaign', 'Campañas'], ['adset', 'Conjuntos'], ['ad', 'Anuncios']].map(([k, n]) => `<button class="btn small ${ADS_LEVEL === k ? 'primary' : ''}" data-lvl="${k}">${n}</button>`).join('')}</div>
      <div class="row"><span class="muted" style="font-size:12.5px">Ganancia est. = valor de compras de Meta × margen de contribución de la marca (${fmt(sum.values.contribution_ratio, 'pct')}) − gasto</span>
        <button class="btn small edit-only" id="cols">Columnas</button></div>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th class="text">${lvlName}</th>${ADS_LEVEL !== 'campaign' ? '<th class="text">Campaña</th>' : ''}<th class="text">Estado</th>
        ${cols.map((k) => `<th data-sort="${esc(k)}" title="${esc(mInfo(k).description || mInfo(k).formula || '')}">${esc(mInfo(k).name)}${ADS_SORT.k === k ? (ADS_SORT.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead>
      <tbody>${sorted.map((r) => `<tr><td class="name-cell" title="${esc(r.name)}">${r.thumbnail ? `<img class="thumb" src="${esc(r.thumbnail)}" loading="lazy" alt="">` : ''}${esc(r.name || r.id)}</td>
        ${ADS_LEVEL !== 'campaign' ? `<td class="text name-cell muted" style="max-width:220px" title="${esc(r.campaign_name)}">${esc(r.campaign_name)}</td>` : ''}
        <td class="text">${r.status ? `<span class="badge ${r.status === 'ACTIVE' ? 'good' : ''}">${r.status === 'ACTIVE' ? 'Activo' : r.status === 'PAUSED' ? 'Pausado' : esc(r.status.toLowerCase())}</span>` : ''}</td>
        ${cols.map((k) => `<td class="num" ${k === 'est_profit' ? `style="color:${(r.values[k] ?? 0) >= 0 ? 'var(--good)' : 'var(--bad)'}"` : ''}>${fmt(r.values[k], mInfo(k).format)}</td>`).join('')}</tr>`).join('')
        || `<tr><td colspan="${cols.length + 3}" class="empty">Sin datos de Meta en estas fechas.</td></tr>`}</tbody>
      ${rows.length ? `<tfoot><tr><td>Total de la cuenta</td>${ADS_LEVEL !== 'campaign' ? '<td></td>' : ''}<td></td>${cols.map((k) => `<td class="num">${fmt(sum.values[k], mInfo(k).format)}</td>`).join('')}</tr></tfoot>` : ''}
    </table></div></div>`;
  $$('[data-lvl]', el).forEach((b) => b.onclick = () => { ADS_LEVEL = b.dataset.lvl; tabAds(el, id); });
  $$('[data-sort]', el).forEach((th) => th.onclick = () => { const k = th.dataset.sort; ADS_SORT = { k, dir: ADS_SORT.k === k ? -ADS_SORT.dir : -1 }; tabAds(el, id); });
  $('#cols').onclick = () => openColumns(id, el);
}
function openColumns(id, el) {
  const usable = [...S.catalog.base.filter((b) => b.ads && !['contribution_ratio', 'days'].includes(b.key)), ...S.catalog.formulas.filter((f) => f.ads)];
  const cur = new Set(BRAND.ads_columns);
  const groups = {}; for (const u of usable) (groups[u.grp] ||= []).push(u);
  const m = modal(`<h2>Columnas de la tabla de anuncios</h2><p class="sub">Solo aparecen las métricas que se pueden calcular por campaña, conjunto o anuncio (las que dependen de datos de Meta).</p>
    <div class="pick-list">${Object.entries(groups).map(([g, list]) => `<div class="pick-group">${esc(g)}</div>` + list.map((u) => `<label><input type="checkbox" value="${esc(u.key)}" ${cur.has(u.key) ? 'checked' : ''}>${esc(u.name)}</label>`).join('')).join('')}</div>
    <div class="modal-actions"><button class="btn" id="c-cancel">Cancelar</button><button class="btn primary" id="c-save">Guardar</button></div>`, { wide: true });
  $('#c-cancel', m).onclick = closeModal;
  $('#c-save', m).onclick = async () => {
    const picked = $$('input:checked', m).map((i) => i.value);
    const ordered = [...BRAND.ads_columns.filter((k) => picked.includes(k)), ...picked.filter((k) => !BRAND.ads_columns.includes(k))];
    BRAND = await api('PUT', `/api/brands/${id}`, { ads_columns: ordered }); closeModal(); tabAds(el, id);
  };
}

// ----- Órdenes -----
let ORD = { offset: 0, q: '' };
async function tabOrders(el, id) {
  const limit = 50;
  const data = await api('GET', `/api/brands/${id}/orders?${rangeQS()}&limit=${limit}&offset=${ORD.offset}&q=${encodeURIComponent(ORD.q)}`);
  el.innerHTML = `
    <div class="row" style="justify-content:space-between;margin-bottom:12px">
      <input type="text" id="oq" placeholder="Buscar por nº de orden, producto o SKU" value="${esc(ORD.q)}" style="width:320px">
      <a class="btn small" href="/api/brands/${id}/orders.csv?${rangeQS()}&q=${encodeURIComponent(ORD.q)}">Exportar a Excel (CSV)</a>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th class="text">Fecha</th><th class="text">Orden</th><th class="text">Productos</th><th class="text">Avisos</th><th>Total</th><th>Comisión ML</th><th>Envío</th><th>Costo producto</th><th>Contribución</th><th>Margen</th></tr></thead>
      <tbody>${data.rows.map((o, i) => `<tr class="click" data-i="${i}">
        <td class="text num">${fmtDateTime(o.datetime)}</td><td class="text num">${esc(o.id)}</td>
        <td class="text name-cell" style="max-width:260px" title="${esc(o.items.map((x) => `${x.quantity}× ${x.title}`).join(' + '))}">${esc(o.items.map((x) => `${x.quantity}× ${x.title}`).join(' + '))}</td>
        <td class="text">${o.alerts.length ? o.alerts.map((a) => `<span class="badge ${a === 'Cancelada' || a === 'Margen negativo' ? 'bad' : 'warn'}">${esc(a)}</span>`).join(' ') : '<span class="badge good">Todo bien</span>'}</td>
        <td class="num">${fmt(o.total_amount, 'money')}</td><td class="num">${fmt(o.sale_fee, 'money')}</td><td class="num">${fmt(o.shipping_cost, 'money')}</td>
        <td class="num">${fmt(o.cogs, 'money')}</td><td class="num">${o.cancelled ? '—' : fmt(o.contribution, 'money')}</td><td class="num">${o.cancelled ? '—' : marginBadge(o.margin)}</td></tr>`).join('')
        || '<tr><td colspan="10" class="empty">Sin órdenes en estas fechas.</td></tr>'}</tbody>
    </table></div>
    <div class="pager"><span>${fmt(data.total, 'int')} órdenes · mostrando ${data.total ? ORD.offset + 1 : 0}–${Math.min(ORD.offset + limit, data.total)}</span>
      <div class="row"><button class="btn small" id="prev" ${ORD.offset === 0 ? 'disabled' : ''}>← Anteriores</button><button class="btn small" id="next" ${ORD.offset + limit >= data.total ? 'disabled' : ''}>Siguientes →</button></div></div></div>`;
  let t; $('#oq').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { ORD = { offset: 0, q: e.target.value }; tabOrders(el, id).then(() => { const i = $('#oq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 350); });
  $('#prev').onclick = () => { ORD.offset = Math.max(0, ORD.offset - limit); tabOrders(el, id); };
  $('#next').onclick = () => { ORD.offset += limit; tabOrders(el, id); };
  $$('tr.click', el).forEach((tr) => tr.onclick = () => orderDetail(data.rows[+tr.dataset.i]));
}
function orderDetail(o) {
  const L = (n, v, strong) => `<div class="line ${strong ? 'total' : 'neg'}"><span>${n}</span><span class="num">${fmt(v, 'money')}</span></div>`;
  const m = modal(`<h2>Orden ${esc(o.id)}</h2><p class="sub">${fmtDateTime(o.datetime)} · ${esc(o.status)}${o.logistic_type ? ' · logística ' + esc(o.logistic_type) : ''}${o.installments ? ` · ${o.installments} cuota${o.installments > 1 ? 's' : ''}` : ''}</p>
    <div class="card" style="margin-top:14px"><table><thead><tr><th class="text">Producto</th><th>Cant.</th><th>Precio</th><th>Costo unit.</th><th class="text">Publicación</th></tr></thead>
      <tbody>${o.items.map((i) => `<tr><td class="text name-cell" style="max-width:240px">${esc(i.title)}<div class="muted" style="font-size:12px">${esc(i.sku || i.item_id)}</div></td><td class="num">${i.quantity}</td>
      <td class="num">${fmt(i.unit_price, 'money')}</td><td class="num">${i.unit_cost ? fmt(i.unit_cost, 'money') : '<span class="badge warn">sin cargar</span>'}</td><td class="text">${listingName(i.listing_type)}</td></tr>`).join('')}</tbody></table></div>
    <div class="waterfall" style="margin-top:14px">
      ${L('Total de la orden', o.total_amount, false).replace('neg', '')}${L('− Comisión Mercado Libre', -o.sale_fee)}${L('− Envío a cargo del vendedor', -o.shipping_cost)}
      ${L('− Impuestos', -o.taxes)}${L('− Costo de cuotas', -o.financing)}${L('= Neto', o.net, true)}${L('− Costo de producto', -o.cogs)}${L('− Otros costos', -(o.other + o.per_order))}
      <div class="line total" style="color:${o.contribution >= 0 ? 'var(--good)' : 'var(--bad)'}"><span>= Contribución (${fmt(o.margin, 'pct')})</span><span class="num">${fmt(o.contribution, 'money')}</span></div>
    </div>
    <div class="modal-actions"><button class="btn primary" id="od-ok">Cerrar</button></div>`);
  $('#od-ok', m).onclick = closeModal;
}
const listingName = (t) => ({ gold_pro: 'Premium', gold_special: 'Clásica', free: 'Gratuita', gold: 'Oro', silver: 'Plata', bronze: 'Bronce' }[t] || esc(t || ''));

// ----- Productos -----
async function tabProducts(el, id) {
  const rows = await api('GET', `/api/brands/${id}/products?${rangeQS()}`);
  const missing = rows.filter((r) => !r.unit_cost && r.units > 0).length;
  const tot = rows.reduce((a, r) => { for (const k of ['units', 'sales', 'ml_fees', 'shipping', 'other_costs', 'cogs', 'contribution']) a[k] = (a[k] || 0) + r[k]; return a; }, {});
  el.innerHTML = `
    ${missing ? `<div class="notice">${missing} producto${missing > 1 ? 's' : ''} con ventas no tiene${missing > 1 ? 'n' : ''} costo cargado: la ganancia sale inflada hasta que lo cargues en la columna "Costo unitario".</div>` : ''}
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th class="text">Producto / SKU</th><th>Costo unitario</th><th>Unidades</th><th>Facturación</th><th>Comisiones</th><th>Envíos</th><th>Otros</th><th>Costo producto</th><th>Contribución</th><th>Por unidad</th><th>Margen</th><th>Stock</th><th>Días de stock</th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td class="name-cell" style="max-width:280px" title="${esc(r.title)}">${esc(r.title)}<div class="muted" style="font-size:12px">${esc(r.sku)}${r.listings > 1 ? ` · ${r.listings} publicaciones` : ''}${r.logistic === 'fulfillment' ? ' · FULL' : ''}${Object.keys(r.listing || {}).length ? ' · ' + Object.keys(r.listing).map(listingName).join('/') : ''}</div></td>
        <td><input class="cost-input num" type="number" min="0" step="any" data-sku="${esc(r.sku)}" value="${r.unit_cost || ''}" placeholder="cargar" ${canEdit() ? '' : 'disabled'}></td>
        <td class="num">${fmt(r.units, 'int')}</td><td class="num">${fmt(r.sales, 'money')}</td><td class="num">${fmt(r.ml_fees, 'money')}</td><td class="num">${fmt(r.shipping, 'money')}</td>
        <td class="num">${fmt(r.other_costs, 'money')}</td><td class="num">${fmt(r.cogs, 'money')}</td><td class="num">${fmt(r.contribution, 'money')}</td><td class="num">${fmt(r.unit_contribution, 'money')}</td>
        <td class="num">${marginBadge(r.margin)}</td><td class="num">${r.stock == null ? '—' : fmt(r.stock, 'int')}</td>
        <td class="num">${r.days_left == null ? '—' : `<span class="badge ${r.days_left < 7 ? 'bad' : r.days_left < 20 ? 'warn' : 'good'}">${fmt(r.days_left, 'int')} días</span>`}</td></tr>`).join('')
        || '<tr><td colspan="13" class="empty">Todavía no hay productos. Aparecen solos al sincronizar Mercado Libre.</td></tr>'}</tbody>
      ${rows.length ? `<tfoot><tr><td>Total</td><td></td><td class="num">${fmt(tot.units, 'int')}</td><td class="num">${fmt(tot.sales, 'money')}</td><td class="num">${fmt(tot.ml_fees, 'money')}</td><td class="num">${fmt(tot.shipping, 'money')}</td><td class="num">${fmt(tot.other_costs, 'money')}</td><td class="num">${fmt(tot.cogs, 'money')}</td><td class="num">${fmt(tot.contribution, 'money')}</td><td></td><td class="num">${marginBadge(tot.sales ? tot.contribution / tot.sales : null)}</td><td></td><td></td></tr></tfoot>` : ''}
    </table></div></div>
    <p class="muted" style="font-size:12.5px">La contribución por producto no descuenta la publicidad: Mercado Libre no informa de qué anuncio vino cada venta. La publicidad se descuenta en el Resumen.</p>`;
  $$('.cost-input', el).forEach((inp) => inp.addEventListener('change', async () => {
    await api('PUT', `/api/brands/${id}/products/${encodeURIComponent(inp.dataset.sku)}`, { unit_cost: Number(inp.value) || 0 });
    toast('Costo guardado'); tabProducts(el, id);
  }));
}

// ----- Costos -----
async function tabCosts(el, id) {
  const fixed = await api('GET', `/api/brands/${id}/fixed-costs`);
  const byMonth = {}; for (const f of fixed) (byMonth[f.month] ||= []).push(f);
  const thisMonth = todayStr().slice(0, 7);
  el.innerHTML = `
    <div class="two-eq">
      <div class="card card-pad"><h2>Costos variables de la marca</h2><p class="sub" style="margin-top:-6px">Se aplican sobre cada venta. Las comisiones de Mercado Libre y los envíos ya vienen solos de la API.</p>
        <div class="grid2">
          <div class="field"><label>Impuestos sobre ventas (%)</label><input type="number" step="any" id="c-tax" value="${BRAND.tax_pct}"><span class="hint">IIBB, percepciones, etc.</span></div>
          <div class="field"><label>Costo de cuotas (%)</label><input type="number" step="any" id="c-fin" value="${BRAND.financing_pct}"><span class="hint">Si ofrecés cuotas sin interés.</span></div>
          <div class="field"><label>Otros costos variables (%)</label><input type="number" step="any" id="c-oth" value="${BRAND.other_pct}"><span class="hint">Lo que sea un % de la venta.</span></div>
          <div class="field"><label>Costo fijo por orden ($)</label><input type="number" step="any" id="c-po" value="${BRAND.per_order_cost}"><span class="hint">Empaque, etiqueta, preparación.</span></div>
          <div class="field"><label>Tipo de cambio de Meta</label><input type="number" step="any" id="c-fx" value="${BRAND.fx_meta}"><span class="hint">Si la cuenta de Meta factura en USD y la marca en ${esc(BRAND.currency)}, poné cuánto vale 1 USD. Si es la misma moneda, 1.</span></div>
          <div class="field"><label>Moneda del panel</label><input type="text" id="c-cur" maxlength="3" value="${esc(BRAND.currency)}"></div>
        </div>
        <div class="modal-actions" style="margin-top:16px"><button class="btn primary" id="c-save">Guardar</button></div>
      </div>
      <div class="card card-pad"><h2>Gastos fijos por mes</h2><p class="sub" style="margin-top:-6px">Sueldos, fee de agencia, depósito, herramientas… Se reparten por día en el Resumen.</p>
        <div class="grid2" style="grid-template-columns:1fr 1.4fr 1fr 0.9fr auto;gap:8px;align-items:end">
          <div class="field"><label>Mes</label><input type="month" id="f-month" value="${thisMonth}"></div>
          <div class="field"><label>Concepto</label><input type="text" id="f-name" placeholder="Ej.: Sueldos"></div>
          <div class="field"><label>Monto</label><input type="number" step="any" id="f-amount"></div>
          <div class="field"><label>Repetir</label><select id="f-rep">${[1, 3, 6, 12].map((n) => `<option value="${n}">${n === 1 ? 'Solo ese mes' : n + ' meses'}</option>`).join('')}</select></div>
          <button class="btn primary" id="f-add" style="height:36px">Agregar</button>
        </div>
        <div style="margin-top:16px">${Object.keys(byMonth).length ? Object.entries(byMonth).map(([mo, list]) => `
          <div style="margin-top:12px"><div class="row" style="justify-content:space-between"><b>${monthName(mo)}</b><span class="num muted">${fmt(list.reduce((s, x) => s + x.amount, 0), 'money')}</span></div>
          ${list.map((f) => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line-2)"><span class="grow">${esc(f.name)}</span>
            <input class="cost-input num" type="number" step="any" data-fid="${f.id}" value="${f.amount}"><button class="btn small danger" data-del="${f.id}">✕</button></div>`).join('')}</div>`).join('')
          : '<p class="muted">Todavía no cargaste gastos fijos.</p>'}</div>
      </div>
    </div>`;
  $('#c-save').onclick = async () => {
    BRAND = await api('PUT', `/api/brands/${id}`, { tax_pct: +$('#c-tax').value || 0, financing_pct: +$('#c-fin').value || 0, other_pct: +$('#c-oth').value || 0,
      per_order_cost: +$('#c-po').value || 0, fx_meta: +$('#c-fx').value || 1, currency: $('#c-cur').value.toUpperCase() || 'ARS' });
    toast('Costos guardados');
  };
  $('#f-add').onclick = async () => {
    try { await api('POST', `/api/brands/${id}/fixed-costs`, { month: $('#f-month').value, name: $('#f-name').value, amount: +$('#f-amount').value || 0, repeat: +$('#f-rep').value }); tabCosts(el, id); }
    catch (e) { toast(e.message); }
  };
  $$('[data-fid]', el).forEach((i) => i.addEventListener('change', async () => { await api('PUT', `/api/fixed-costs/${i.dataset.fid}`, { amount: +i.value || 0 }); toast('Guardado'); tabCosts(el, id); }));
  $$('[data-del]', el).forEach((b) => b.onclick = async () => { await api('DELETE', `/api/fixed-costs/${b.dataset.del}`); tabCosts(el, id); });
}
function monthName(ym) { const [y, m] = ym.split('-'); return ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][+m - 1] + ' ' + y; }

// ----- Conexiones -----
async function tabConnections(el, id) {
  const [settings, log] = await Promise.all([api('GET', '/api/settings'), api('GET', `/api/brands/${id}/sync-log`)]);
  const h = location.hash;
  const metaApp = !!((BRAND.meta_app_id && BRAND.meta_app_secret_set) || (settings.meta_app_id && settings.meta_app_secret_set));
  const mlApp = !!((BRAND.ml_client_id && BRAND.ml_secret_set) || (settings.ml_client_id && settings.ml_secret_set));
  const dis = BRAND.demo ? 'disabled' : '';
  const fecha = (ms) => new Date(ms).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const diasMeta = BRAND.meta_token_expires ? Math.floor((BRAND.meta_token_expires - Date.now()) / 86400000) : null;
  const metaEstado = !BRAND.meta_token_set
    ? (settings.meta_token_set ? '<span class="badge">usa el token de la agencia</span>' : '<span class="badge warn">sin conectar</span>')
    : diasMeta != null && diasMeta < 0 ? '<span class="badge bad">venció: conectá de nuevo</span>'
    : `<span class="badge good">conectado${BRAND.meta_token_user ? ' como ' + esc(BRAND.meta_token_user) : ''}</span>${diasMeta != null ? ` <span class="badge ${diasMeta < 10 ? 'warn' : ''}">renovar antes del ${fecha(BRAND.meta_token_expires)}</span>` : ''}`;
  const copiar = (txt) => `<div class="row" style="margin:6px 0 10px"><input type="text" readonly value="${esc(txt)}" class="grow" onclick="this.select()"><button class="btn small" data-copy="${esc(txt)}">Copiar</button></div>`;
  el.innerHTML = `
    ${h.includes('ml=ok') ? '<div class="notice info">Mercado Libre quedó conectado. Ya empezó a traer los últimos 90 días de ventas.</div>' : ''}
    ${h.includes('meta=ok') ? '<div class="notice info">Meta quedó conectado y la cuenta publicitaria se agregó sola. Ya empezó a traer los últimos 90 días.</div>' : ''}
    ${h.includes('meta=elegir') ? '<div class="notice info">Meta quedó conectado. Ese Facebook ve varias cuentas publicitarias: elegí cuál es la de esta marca.</div>' : ''}
    ${h.includes('meta=sin-cuentas') ? '<div class="notice">Meta quedó conectado, pero ese Facebook no ve ninguna cuenta publicitaria. Conectá con el Facebook que administra la cuenta de la marca.</div>' : ''}
    ${BRAND.demo ? '<div class="notice info">Esta es la marca de ejemplo: sus datos son inventados y no se conecta a nada. Creá una marca real para conectar cuentas.</div>' : ''}
    <div class="two-eq">
      <div class="card card-pad"><h2>Meta Ads</h2>
        <p style="margin:-4px 0 12px">${metaEstado}</p>
        ${BRAND.meta_accounts.map((a) => `<div class="conn"><div class="conn-logo" style="background:#1877f2">f</div><div class="grow"><b>${esc(a.name)}</b><div class="muted" style="font-size:12.5px">act_${esc(a.account_id)}${a.currency ? ' · ' + esc(a.currency) : ''} · ${a.last_sync ? 'actualizada ' + esc(a.last_sync) + ' (UTC)' : 'todavía sin sincronizar'}</div></div>
          <button class="btn small danger" data-meta-del="${a.id}">Quitar</button></div>`).join('')}
        ${metaApp ? `
          <div class="row" style="margin-top:12px"><button class="btn primary" id="meta-connect" ${dis}>${BRAND.meta_token_set ? 'Volver a conectar con Facebook' : 'Conectar con Facebook'}</button>
            <button class="btn" id="meta-copy" ${dis}>Copiar enlace para el cliente</button></div>
          <ol class="steps"><li>Entrá con el Facebook <b>que administra la cuenta publicitaria de la marca</b> y tocá "Continuar".</li><li>Vuelve sola: si ve una sola cuenta publicitaria la conecta; si ve varias, elegís cuál.</li></ol>`
        : '<div class="notice">Para el botón "Conectar con Facebook" falta cargar la app de Meta (abajo, en "Datos de la app de Meta"). Es una sola vez.</div>'}
        ${(BRAND.meta_token_set || settings.meta_token_set) ? `<div class="row" style="margin-top:12px"><button class="btn" id="meta-pick" ${dis}>+ Elegir cuenta publicitaria</button></div>` : ''}
        <details style="margin-top:14px" ${metaApp ? '' : 'open'}><summary><b>Datos de la app de Meta</b> ${BRAND.meta_app_id ? '<span class="badge good">de esta marca</span>' : settings.meta_app_id ? '<span class="badge">usa la de la agencia</span>' : '<span class="badge warn">falta</span>'}</summary>
          <p class="hint">developers.facebook.com → tu app → Configuración de la app → Básica. Con la app de la agencia cargada en Ajustes, esto se deja vacío.</p>
          <div class="grid2"><div class="field"><label>App ID</label><input type="text" id="mapp-id" value="${esc(BRAND.meta_app_id || '')}" ${dis}></div>
          <div class="field"><label>Clave secreta ${BRAND.meta_app_secret_set ? '<span class="badge good">cargada</span>' : ''}</label><input type="password" id="mapp-sec" autocomplete="off" placeholder="${BRAND.meta_app_secret_set ? 'Dejá vacío para no cambiarla' : ''}" ${dis}></div></div>
          <div class="field"><label>ID de configuración (solo si la app usa "Facebook Login para empresas")</label><input type="text" id="mapp-cfg" value="${esc(BRAND.meta_config_id || '')}" ${dis}></div>
          <span class="hint">En la app de Meta, en el inicio de sesión con Facebook, agregá esta dirección como URI de redirección válida:</span>${copiar(settings.meta_redirect_uri)}
          <button class="btn primary" id="mapp-save" ${dis}>Guardar</button>
        </details>
        <details style="margin-top:10px"><summary>Otra forma: pegar un token de Meta</summary>
          <div class="row" style="margin-top:8px"><input type="password" id="mt-token" class="grow" autocomplete="off" placeholder="${BRAND.meta_token_set ? 'Dejá vacío para no cambiarlo' : 'Pegá el token (empieza con EAA…)'}" ${dis}>
          <button class="btn" id="mt-save" ${dis}>Guardar</button>${BRAND.meta_token_set ? '<button class="btn danger" id="mt-clear">Desconectar</button>' : ''}</div>
          <div class="muted" id="mt-out" style="font-size:12.5px;margin-top:4px"></div>
          <div class="row" style="margin-top:10px"><input type="text" id="meta-manual" placeholder="o pegá el ID de la cuenta publicitaria (solo números)" class="grow" ${dis}><button class="btn" id="meta-add" ${dis}>Agregar</button></div>
        </details>
      </div>
      <div class="card card-pad"><h2>Mercado Libre</h2>
        <p style="margin:-4px 0 12px">${BRAND.ml_accounts.length ? '<span class="badge good">conectado</span>' : '<span class="badge warn">sin conectar</span>'}</p>
        ${BRAND.ml_accounts.map((a) => `<div class="conn"><div class="conn-logo" style="background:#ffe600;color:#2d3277">ML</div><div class="grow"><b>${esc(a.nickname)}</b><div class="muted" style="font-size:12.5px">Vendedor ${esc(a.user_id)} · ${esc(a.site_id)} · ${a.last_sync ? 'actualizada ' + esc(a.last_sync) + ' (UTC)' : 'todavía sin sincronizar'}</div></div>
          <button class="btn small danger" data-ml-del="${a.id}">Quitar</button></div>`).join('')}
        ${mlApp ? `
          <div class="row" style="margin-top:12px"><button class="btn primary" id="ml-connect" ${dis}>${BRAND.ml_accounts.length ? 'Conectar otra cuenta' : 'Conectar Mercado Libre'}</button>
            <button class="btn" id="ml-copy" ${dis}>Copiar enlace para el cliente</button></div>
          <ol class="steps"><li>Entrá con la cuenta de Mercado Libre <b>de la marca</b> y tocá "Permitir".</li><li>Vuelve sola y empieza a traer las ventas.</li></ol>
          <details style="margin-top:6px"><summary>¿No volvió sola o quedó una página en blanco?</summary>
            <p class="hint">Copiá la dirección completa de esa pestaña y pegala acá:</p>
            <div class="row"><input type="text" id="ml-url" placeholder="Empieza con ${esc(settings.ml_redirect_uri.split('/api')[0])}" class="grow" ${dis}><button class="btn" id="ml-paste" ${dis}>Conectar</button></div>
          </details>`
        : '<div class="notice">Para el botón "Conectar Mercado Libre" falta cargar la app de Mercado Libre (abajo). Es una sola vez.</div>'}
        <details style="margin-top:14px" ${mlApp ? '' : 'open'}><summary><b>Datos de la app de Mercado Libre</b> ${BRAND.ml_client_id ? '<span class="badge good">de esta marca</span>' : settings.ml_client_id ? '<span class="badge">usa la de la agencia</span>' : '<span class="badge warn">falta</span>'}</summary>
          <p class="hint">developers.mercadolibre.com.ar/devcenter → tu aplicación. Con la app de la agencia cargada en Ajustes, esto se deja vacío.</p>
          <div class="grid2"><div class="field"><label>App ID</label><input type="text" id="mlapp-id" value="${esc(BRAND.ml_client_id || '')}" ${dis}></div>
          <div class="field"><label>Clave secreta ${BRAND.ml_secret_set ? '<span class="badge good">cargada</span>' : ''}</label><input type="password" id="mlapp-sec" autocomplete="off" placeholder="${BRAND.ml_secret_set ? 'Dejá vacío para no cambiarla' : ''}" ${dis}></div></div>
          <span class="hint">En la app de Mercado Libre, en "URIs de redirección", poné exactamente:</span>${copiar(settings.ml_redirect_uri)}
          <button class="btn primary" id="mlapp-save" ${dis}>Guardar</button>
        </details>
      </div>
    </div>
    <div class="two-eq">
      <div class="card card-pad"><h2>Datos de la marca</h2>
        <div class="grid2">
          <div class="field"><label>Nombre</label><input type="text" id="b-name" value="${esc(BRAND.name)}"></div>
          <div class="field"><label>Color</label><input type="text" id="b-color" value="${esc(BRAND.color)}"></div>
          <div class="field"><label>País de Mercado Libre</label><select id="b-site">${SITES.map(([k, n]) => `<option value="${k}" ${BRAND.site_id === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="field"><label>Notas</label><input type="text" id="b-notes" value="${esc(BRAND.notes)}"></div>
        </div>
        <div class="modal-actions"><button class="btn danger" id="b-del">Borrar marca</button><span class="grow"></span><button class="btn primary" id="b-save">Guardar</button></div>
      </div>
      <div class="card card-pad"><h2>Sincronización</h2>
        <p class="sub" style="margin-top:-6px">Se actualiza sola cada hora (últimos 3 días). La primera vez trae 90 días.</p>
        <div class="row" style="margin:10px 0"><span>Traer de nuevo los últimos</span><select id="s-days">${[7, 30, 90, 180, 365].map((n) => `<option value="${n}" ${n === 30 ? 'selected' : ''}>${n} días</option>`).join('')}</select><button class="btn" id="s-run" ${BRAND.demo ? 'disabled' : ''}>Sincronizar</button></div>
        <div class="table-wrap" style="max-height:230px"><table><thead><tr><th class="text">Cuándo (UTC)</th><th class="text">Fuente</th><th class="text">Resultado</th></tr></thead><tbody>
          ${log.map((l) => `<tr><td class="text num">${esc(l.started)}</td><td class="text">${l.source === 'ml' ? 'Mercado Libre' : 'Meta'}</td>
            <td class="text name-cell" style="max-width:300px" title="${esc(l.message)}">${l.ok === 1 ? `<span class="badge good">OK</span> ${esc(summLog(l.message))}` : l.ok === 0 ? `<span class="badge bad">Error</span> ${esc(l.message)}` : '<span class="badge">en curso</span>'}</td></tr>`).join('')
            || '<tr><td colspan="3" class="muted text">Sin sincronizaciones todavía.</td></tr>'}</tbody></table></div>
      </div>
    </div>`;
  const on = (sel, fn) => { const x = $(sel, el); if (x) x.onclick = fn; };
  const abrir = (path) => async () => { try { const { url } = await api('GET', path); location.href = url; } catch (e) { toast(e.message); } };
  const copiarUrl = (path) => async () => { try { const { url } = await api('GET', path); await navigator.clipboard.writeText(url); toast('Enlace copiado: mandáselo al dueño de la cuenta'); } catch (e) { toast(e.message); } };
  $$('[data-copy]', el).forEach((b) => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copiado'); } catch { toast('Seleccioná el texto y copialo'); } });
  on('#meta-connect', abrir(`/api/brands/${id}/meta/auth-url`));
  on('#meta-copy', copiarUrl(`/api/brands/${id}/meta/auth-url`));
  on('#meta-pick', () => pickMetaAccount(id, el));
  on('#mapp-save', async () => {
    try { BRAND = await api('PUT', `/api/brands/${id}`, { meta_app_id: $('#mapp-id').value, meta_app_secret: $('#mapp-sec').value, meta_config_id: $('#mapp-cfg').value }); toast('Guardado. Ya podés tocar "Conectar con Facebook".'); router(); }
    catch (e) { toast(e.message); }
  });
  on('#mlapp-save', async () => {
    try { BRAND = await api('PUT', `/api/brands/${id}`, { ml_client_id: $('#mlapp-id').value, ml_client_secret: $('#mlapp-sec').value }); toast('Guardado. Ya podés tocar "Conectar Mercado Libre".'); router(); }
    catch (e) { toast(e.message); }
  });
  on('#mt-save', async () => {
    const v = $('#mt-token').value.trim(); if (!v) { toast('Pegá el token primero'); return; }
    try {
      $('#mt-out').textContent = 'Probando el token con Meta…';
      BRAND = await api('PUT', `/api/brands/${id}`, { meta_token: v }); $('#mt-token').value = '';
      if (BRAND.meta_accounts.length) { toast('Token guardado y cuenta publicitaria conectada'); afterConnect(id); return; }
      const l = await api('GET', `/api/meta/adaccounts?brand=${id}`);
      toast(`Token guardado: ve ${l.length} cuenta${l.length === 1 ? '' : 's'} publicitaria${l.length === 1 ? '' : 's'}`); router();
      if (l.length > 1) pickMetaAccount(id, el);
    } catch (e) { $('#mt-out').textContent = e.message; toast(e.message); }
  });
  on('#mt-clear', async () => {
    if (!confirm('¿Desconectar Meta de esta marca? Los datos ya traídos se conservan.')) return;
    BRAND = await api('PUT', `/api/brands/${id}`, { meta_token_clear: true }); router();
  });
  on('#meta-add', async () => { try { await api('POST', `/api/brands/${id}/meta-accounts`, { account_id: $('#meta-manual').value }); afterConnect(id); } catch (e) { toast(e.message); } });
  $$('[data-meta-del]', el).forEach((b) => b.onclick = async () => { if (!confirm('¿Quitar esta cuenta de la marca? Los datos ya traídos se conservan.')) return; await api('DELETE', `/api/brands/${id}/meta-accounts/${b.dataset.metaDel}`); router(); });
  $$('[data-ml-del]', el).forEach((b) => b.onclick = async () => { if (!confirm('¿Desconectar esta cuenta de Mercado Libre? Los datos ya traídos se conservan.')) return; await api('DELETE', `/api/brands/${id}/ml-accounts/${b.dataset.mlDel}`); router(); });
  on('#ml-connect', abrir(`/api/brands/${id}/ml/auth-url`));
  on('#ml-copy', copiarUrl(`/api/brands/${id}/ml/auth-url`));
  on('#ml-paste', async () => {
    try { const r = await api('POST', `/api/brands/${id}/ml/manual`, { url: $('#ml-url').value }); toast(`Conectada: ${r.nickname}. Trayendo ventas…`); router(); }
    catch (e) { toast(e.message); }
  });
  if (h.includes('meta=elegir') && !BRAND.meta_accounts.length && !BRAND.demo) pickMetaAccount(id, el);
  $('#b-save').onclick = async () => { await api('PUT', `/api/brands/${id}`, { name: $('#b-name').value, color: $('#b-color').value, site_id: $('#b-site').value, notes: $('#b-notes').value }); await loadBrands(); toast('Guardado'); router(); };
  $('#b-del').onclick = async () => {
    const name = prompt(`Esto borra la marca y todos sus datos guardados acá (no toca nada en Meta ni en Mercado Libre).\nPara confirmar, escribí el nombre: ${BRAND.name}`);
    if (name !== BRAND.name) { if (name != null) toast('El nombre no coincide: no se borró'); return; }
    await api('DELETE', `/api/brands/${id}`); await loadBrands(); location.hash = '#/';
  };
  $('#s-run').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Sincronizando…';
    try { await api('POST', `/api/brands/${id}/sync`, { days: +$('#s-days').value }); toast('Listo'); } catch (err) { toast(err.message); }
    router();
  };
}
function summLog(msg) {
  try { return JSON.parse(msg).map((x) => x.orders != null ? `${x.orders} órdenes, ${x.items} publicaciones` : `${x.days} días, ${x.adRows} filas de anuncios`).join(' · '); } catch { return msg || ''; }
}
async function afterConnect(id) {
  toast('Cuenta agregada. Trayendo datos…'); router();
  try { await api('POST', `/api/brands/${id}/sync`, {}); toast('Datos de Meta actualizados'); } catch (e) { toast(e.message); }
  router();
}
async function pickMetaAccount(id, el) {
  const m = modal('<h2>Elegir cuenta publicitaria</h2><p class="sub">Cuentas que ve el token de esta marca (o el de la agencia).</p><div class="loading">Buscando cuentas…</div>', { wide: true });
  try {
    const list = await api('GET', `/api/meta/adaccounts?brand=${id}`);
    const used = new Set(BRAND.meta_accounts.map((a) => a.account_id));
    m.innerHTML = `<h2>Elegir cuenta publicitaria</h2><p class="sub">${list.length} cuentas encontradas.</p>
      <input type="text" id="ma-q" placeholder="Buscar por nombre o ID" style="width:100%;margin-top:10px">
      <div class="table-wrap" style="max-height:50vh;margin-top:10px"><table><thead><tr><th class="text">Cuenta</th><th class="text">Business</th><th class="text">Moneda</th><th></th></tr></thead><tbody id="ma-body"></tbody></table></div>
      <div class="modal-actions"><button class="btn" id="ma-close">Cerrar</button></div>`;
    const paint = () => {
      const q = $('#ma-q', m).value.toLowerCase();
      $('#ma-body', m).innerHTML = list.filter((a) => !q || a.name.toLowerCase().includes(q) || a.account_id.includes(q)).map((a) => `<tr>
        <td class="text">${esc(a.name)}<div class="muted" style="font-size:12px">act_${esc(a.account_id)}${a.account_status !== 1 ? ' · <span style="color:var(--bad)">inactiva</span>' : ''}</div></td>
        <td class="text muted">${esc(a.business_name || '')}</td><td class="text">${esc(a.currency)}</td>
        <td>${used.has(a.account_id) ? '<span class="badge good">Conectada</span>' : `<button class="btn small primary" data-acc="${esc(a.account_id)}">Conectar</button>`}</td></tr>`).join('');
    };
    paint(); $('#ma-q', m).oninput = paint; $('#ma-close', m).onclick = closeModal;
    m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-acc]'); if (!b) return;
      const a = list.find((x) => x.account_id === b.dataset.acc);
      await api('POST', `/api/brands/${id}/meta-accounts`, { account_id: a.account_id, name: a.name, currency: a.currency });
      if (a.currency && a.currency !== BRAND.currency && BRAND.fx_meta === 1) toast(`Ojo: la cuenta factura en ${a.currency}. Cargá el tipo de cambio en Costos.`);
      closeModal(); afterConnect(id);
    });
  } catch (e) { m.innerHTML = `<h2>No se pudieron traer las cuentas</h2><p class="err">${esc(e.message)}</p><div class="modal-actions"><button class="btn" onclick="closeModal()">Cerrar</button></div>`; }
}

// ----- Métricas -----
async function tabMetrics(el, id) {
  await loadCatalog();
  const groups = {}; for (const f of S.catalog.formulas) (groups[f.grp] ||= []).push(f);
  el.innerHTML = `
    <div class="row" style="justify-content:space-between;margin-bottom:12px">
      <p class="sub" style="margin:0">Todas las métricas se calculan con estas fórmulas y valen para todas las marcas. Podés cambiarlas o crear las tuyas.</p>
      <div class="row"><button class="btn" id="vars">Ver datos disponibles</button><button class="btn primary" id="new-m">+ Nueva métrica</button></div>
    </div>
    ${Object.entries(groups).map(([g, list]) => `<div class="card" style="margin-bottom:14px"><div class="card-pad" style="padding-bottom:4px"><h2>${esc(g)}</h2></div>
      <div class="table-wrap"><table><thead><tr><th class="text">Métrica</th><th class="text">Fórmula</th><th class="text">Formato</th><th class="text">Mejor si</th><th></th></tr></thead><tbody>
      ${list.map((f) => `<tr><td class="text"><b>${esc(f.name)}</b><div class="muted" style="font-size:12px">${esc(f.key)}${f.builtin ? '' : ' · creada por vos'}</div></td>
        <td class="text"><code>${esc(f.formula)}</code></td><td class="text">${FORMATS[f.format] || f.format}</td><td class="text">${f.better === 'down' ? 'baja' : 'sube'}</td>
        <td><button class="btn small" data-edit="${esc(f.key)}">Editar</button></td></tr>`).join('')}</tbody></table></div></div>`).join('')}`;
  $('#new-m').onclick = () => editMetric(null, el, id);
  $('#vars').onclick = showVars;
  $$('[data-edit]', el).forEach((b) => b.onclick = () => editMetric(S.metricsByKey[b.dataset.edit], el, id));
}
const FORMATS = { money: 'Dinero', pct: 'Porcentaje', ratio: 'Multiplicador (x)', int: 'Número entero', num: 'Número' };
function varsHTML() {
  const groups = {}; for (const b of S.catalog.base) (groups[b.grp] ||= []).push(b);
  return Object.entries(groups).map(([g, list]) => `<div class="pick-group">${esc(g)}</div>` + list.map((b) => `<div style="font-size:12.5px;padding:3px 0"><code>${esc(b.key)}</code> ${esc(b.name)}</div>`).join('')).join('')
    + '<div class="pick-group">Otras métricas</div><div style="font-size:12.5px">También podés usar el código de cualquier métrica (p. ej. <code>contribution</code>, <code>profit</code>).</div>'
    + '<div class="pick-group">Funciones</div><div style="font-size:12.5px"><code>min(a,b)</code> <code>max(a,b)</code> <code>abs(a)</code> <code>round(a,2)</code> <code>if(condición, a, b)</code> y comparaciones <code>&gt; &lt; &gt;= &lt;= ==</code></div>';
}
function showVars() { const m = modal(`<h2>Datos disponibles para las fórmulas</h2><div class="pick-list" style="display:block">${varsHTML()}</div><div class="modal-actions"><button class="btn primary" id="v-ok">Cerrar</button></div>`, { wide: true }); $('#v-ok', m).onclick = closeModal; }
function editMetric(f, el, id) {
  const isNew = !f; f = f || { key: '', name: '', formula: '', format: 'money', better: 'up', grp: 'Personalizadas', description: '' };
  const m = modal(`<h2>${isNew ? 'Nueva métrica' : 'Editar métrica'}</h2>
    <div class="grid2"><div class="field"><label>Nombre</label><input type="text" id="m-name" value="${esc(f.name)}" placeholder="Ej.: Ganancia después de agencia"></div>
      <div class="field"><label>Código (para usarla en otras fórmulas)</label><input type="text" id="m-key" value="${esc(f.key)}" ${isNew ? '' : 'disabled'} placeholder="ganancia_post_agencia"></div></div>
    <div class="field"><label>Fórmula</label><input type="text" id="m-formula" value="${esc(f.formula)}" placeholder="profit - spend * 0.1" style="font-family:Consolas,monospace"><span class="hint">Ejemplo: <code>profit - spend * 0.1</code> = ganancia menos 10 % de la inversión.</span></div>
    <div class="grid2"><div class="field"><label>Formato</label><select id="m-format">${Object.entries(FORMATS).map(([k, n]) => `<option value="${k}" ${f.format === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label>Es mejor cuando</label><select id="m-better"><option value="up" ${f.better !== 'down' ? 'selected' : ''}>Sube</option><option value="down" ${f.better === 'down' ? 'selected' : ''}>Baja</option></select></div>
      <div class="field"><label>Grupo</label><input type="text" id="m-grp" value="${esc(f.grp)}"></div>
      <div class="field"><label>Descripción</label><input type="text" id="m-desc" value="${esc(f.description)}"></div></div>
    <details style="margin-top:12px"><summary style="cursor:pointer;color:var(--ink-2)">Datos que podés usar</summary><div class="pick-list" style="display:block">${varsHTML()}</div></details>
    <div class="err" id="m-err"></div>
    <div class="modal-actions">${!isNew && f.builtin ? '<button class="btn" id="m-reset">Volver a la fórmula original</button>' : ''}${!isNew && !f.builtin ? '<button class="btn danger" id="m-del">Borrar</button>' : ''}
      <span class="grow"></span><button class="btn" id="m-cancel">Cancelar</button><button class="btn primary" id="m-save">Guardar</button></div>`, { wide: true });
  $('#m-cancel', m).onclick = closeModal;
  $('#m-save', m).onclick = async () => {
    const body = { name: $('#m-name', m).value, formula: $('#m-formula', m).value, format: $('#m-format', m).value, better: $('#m-better', m).value, grp: $('#m-grp', m).value, description: $('#m-desc', m).value };
    try {
      if (isNew) await api('POST', '/api/metrics', { ...body, key: $('#m-key', m).value || body.name });
      else await api('PUT', `/api/metrics/${f.key}`, body);
      closeModal(); toast('Métrica guardada'); tabMetrics(el, id);
    } catch (e) { $('#m-err', m).textContent = e.message; }
  };
  $('#m-del', m)?.addEventListener('click', async () => { try { await api('DELETE', `/api/metrics/${f.key}`); closeModal(); tabMetrics(el, id); } catch (e) { $('#m-err', m).textContent = e.message; } });
  $('#m-reset', m)?.addEventListener('click', async () => { await api('POST', `/api/metrics/${f.key}/reset`); closeModal(); toast('Fórmula original restaurada'); tabMetrics(el, id); });
}

// ---------- vista: ajustes de agencia ----------
async function viewSettings(app) {
  const s = await api('GET', '/api/settings');
  app.innerHTML = `
    <div class="page-head"><div><h1>Ajustes de agencia</h1><p class="sub">Se cargan una sola vez y sirven para todas las marcas.</p></div></div>
    <div class="two-eq">
      <div class="card card-pad"><h2>Meta Ads</h2>
        <p class="sub" style="margin-top:-6px">Opcional. Si cargás acá la app de Meta de la agencia, todas las marcas tienen el botón "Conectar con Facebook" sin cargar nada más.</p>
        <div class="grid2"><div class="field"><label>App ID</label><input type="text" id="s-mappid" value="${esc(s.meta_app_id)}"></div>
        <div class="field"><label>Clave secreta ${s.meta_app_secret_set ? '<span class="badge good">cargada</span>' : ''}</label><input type="password" id="s-mappsec" placeholder="${s.meta_app_secret_set ? 'Dejá vacío para no cambiarla' : ''}"></div></div>
        <div class="field"><label>ID de configuración (solo con "Facebook Login para empresas")</label><input type="text" id="s-mcfg" value="${esc(s.meta_config_id)}"></div>
        <div class="field"><label>URI de redirección para la app de Meta</label><input type="text" readonly value="${esc(s.meta_redirect_uri)}" onclick="this.select()"></div>
        <div class="field"><label>Token de usuario del sistema de la agencia (opcional) ${s.meta_token_set ? `<span class="badge good">cargado ${esc(s.meta_token_hint)}</span>` : '<span class="badge warn">falta</span>'}</label><input type="password" id="s-token" placeholder="${s.meta_token_set ? 'Dejá vacío para no cambiarlo' : 'EAAG…'}"></div>
        <div class="field"><label>Versión de la API</label><input type="text" id="s-ver" value="${esc(s.meta_api_version)}"></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" id="s-meta">Guardar</button><button class="btn" id="s-test">Probar conexión</button><span id="s-test-out" class="muted"></span></div>
      </div>
      <div class="card card-pad"><h2>Mercado Libre</h2>
        <p class="sub" style="margin-top:-6px">Opcional. Si cargás acá la app de Mercado Libre de la agencia, todas las marcas tienen el botón "Conectar Mercado Libre" sin cargar nada más.</p>
        <div class="field"><label>App ID (client_id)</label><input type="text" id="s-mlid" value="${esc(s.ml_client_id)}"></div>
        <div class="field"><label>Clave secreta (client_secret) ${s.ml_secret_set ? '<span class="badge good">cargada</span>' : '<span class="badge warn">falta</span>'}</label><input type="password" id="s-mlsec" placeholder="${s.ml_secret_set ? 'Dejá vacío para no cambiarla' : ''}"></div>
        <div class="field"><label>URL de redirección</label><input type="text" id="s-mlred" value="${esc(s.ml_redirect_uri)}"><span class="hint">Tiene que ser exactamente la misma que cargaste en la app de Mercado Libre.</span></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" id="s-ml">Guardar</button></div>
      </div>
    </div>
    <div class="card card-pad"><h2>Marca de ejemplo</h2><p class="sub" style="margin-top:-6px">Crea una marca con datos inventados para mostrar cómo se ve el panel.</p><button class="btn" id="s-demo">Crear marca de ejemplo</button></div>`;
  $('#s-meta').onclick = async () => { await api('PUT', '/api/settings', { meta_token: $('#s-token').value, meta_api_version: $('#s-ver').value, meta_app_id: $('#s-mappid').value, meta_app_secret: $('#s-mappsec').value, meta_config_id: $('#s-mcfg').value }); toast('Guardado'); viewSettings(app); };
  $('#s-test').onclick = async () => {
    $('#s-test-out').textContent = 'Probando…';
    try { const l = await api('GET', '/api/meta/adaccounts'); $('#s-test-out').textContent = `OK: ve ${l.length} cuentas publicitarias`; }
    catch (e) { $('#s-test-out').textContent = e.message; }
  };
  $('#s-ml').onclick = async () => { await api('PUT', '/api/settings', { ml_client_id: $('#s-mlid').value, ml_client_secret: $('#s-mlsec').value, ml_redirect_uri: $('#s-mlred').value }); toast('Guardado'); viewSettings(app); };
  $('#s-demo').onclick = async () => { const b = await api('POST', '/api/demo'); await loadBrands(); location.hash = `#/marca/${b.id}/resumen`; };
}

// ---------- vista: usuarios ----------
async function viewUsers(app) {
  const users = await api('GET', '/api/users');
  if (!S.brands.length) await loadBrands();
  const bName = Object.fromEntries(S.brands.map((b) => [b.id, b.name]));
  app.innerHTML = `
    <div class="page-head"><div><h1>Usuarios</h1><p class="sub">Quién puede entrar y qué ve cada uno.</p></div><button class="btn primary" id="u-add">+ Agregar usuario</button></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th class="text">Nombre</th><th class="text">Email</th><th class="text">Rol</th><th class="text">Ve</th><th class="text">Último ingreso (UTC)</th><th></th></tr></thead>
      <tbody>${users.map((u) => `<tr><td class="text"><b>${esc(u.name)}</b>${u.id === ME.id ? ' <span class="badge">vos</span>' : ''}</td><td class="text">${esc(u.email)}</td>
        <td class="text"><span class="badge ${u.role === 'admin' ? 'good' : u.role === 'cliente' ? 'demo' : ''}">${ROLE_NAMES[u.role]}</span></td>
        <td class="text name-cell" style="max-width:280px">${u.role === 'cliente' ? (u.brand_ids.map((id) => esc(bName[id] || `#${id}`)).join(', ') || '<span class="muted">ninguna marca</span>') : 'Todas las marcas'}</td>
        <td class="text num muted">${esc(u.last_login || 'nunca')}</td>
        <td><button class="btn small" data-edit="${u.id}">Editar</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card card-pad" style="margin-top:16px"><h2>Qué puede hacer cada rol</h2>
      <ul class="steps"><li><b>Administrador</b>: todo, incluidos los ajustes de agencia (tokens de Meta y Mercado Libre) y los usuarios.</li>
      <li><b>Equipo</b>: ve y edita todas las marcas (conexiones, costos, métricas, tablero). No toca tokens ni usuarios.</li>
      <li><b>Cliente</b>: solo ve las marcas que le asignes, sin poder cambiar nada (Resumen, Anuncios, Órdenes y Productos).</li></ul></div>`;
  $('#u-add').onclick = () => editUser(null, app);
  $$('[data-edit]', app).forEach((b) => b.onclick = () => editUser(users.find((u) => u.id === +b.dataset.edit), app));
}
function editUser(u, app) {
  const isNew = !u; u = u || { email: '', name: '', role: 'equipo', brand_ids: [] };
  const m = modal(`<h2>${isNew ? 'Agregar usuario' : 'Editar usuario'}</h2>
    <div class="grid2"><div class="field"><label>Nombre</label><input type="text" id="u-name" value="${esc(u.name)}"></div>
      <div class="field"><label>Email</label><input type="text" id="u-email" value="${esc(u.email)}" ${isNew ? '' : 'disabled'}></div></div>
    <div class="grid2"><div class="field"><label>Rol</label><select id="u-role">${Object.entries(ROLE_NAMES).map(([k, n]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label>${isNew ? 'Clave' : 'Clave nueva (opcional)'}</label><input type="text" id="u-pass" placeholder="${isNew ? 'mínimo 8 caracteres' : 'dejá vacío para no cambiarla'}" autocomplete="off"></div></div>
    <div class="field" id="u-brands-f"><label>Marcas que ve este cliente</label><div class="pick-list" style="max-height:30vh">${S.brands.map((b) => `<label><input type="checkbox" value="${b.id}" ${u.brand_ids.includes(b.id) ? 'checked' : ''}>${esc(b.name)}</label>`).join('') || '<span class="muted">No hay marcas</span>'}</div></div>
    <div class="err" id="u-err"></div>
    <div class="modal-actions">${!isNew && u.id !== ME.id ? '<button class="btn danger" id="u-del">Borrar usuario</button>' : ''}<span class="grow"></span><button class="btn" id="u-cancel">Cancelar</button><button class="btn primary" id="u-save">Guardar</button></div>`);
  const sync = () => { $('#u-brands-f', m).style.display = $('#u-role', m).value === 'cliente' ? '' : 'none'; };
  sync(); $('#u-role', m).onchange = sync;
  $('#u-cancel', m).onclick = closeModal;
  $('#u-save', m).onclick = async () => {
    const body = { name: $('#u-name', m).value, role: $('#u-role', m).value, brand_ids: $$('#u-brands-f input:checked', m).map((i) => +i.value) };
    const pw = $('#u-pass', m).value;
    try {
      if (isNew) await api('POST', '/api/users', { ...body, email: $('#u-email', m).value, password: pw });
      else await api('PUT', `/api/users/${u.id}`, { ...body, ...(pw ? { password: pw } : {}) });
      closeModal(); toast('Usuario guardado'); viewUsers(app);
    } catch (e) { $('#u-err', m).textContent = e.message; }
  };
  $('#u-del', m)?.addEventListener('click', async () => {
    if (!confirm(`¿Borrar el usuario ${u.email}? Ya no va a poder entrar.`)) return;
    await api('DELETE', `/api/users/${u.id}`); closeModal(); viewUsers(app);
  });
}

// ---------- inicio ----------
$('#side-add').onclick = openAddBrand;
// Barra izquierda contraíble, como en el tablero DEC Performance (se acuerda de cómo la dejaste).
function setCollapsed(on) {
  document.body.classList.toggle('collapsed', on);
  const b = $('#side-collapse'); b.title = on ? 'Expandir barra' : 'Contraer barra'; $('.t', b).textContent = on ? 'Expandir barra' : 'Contraer barra';
  $$('.side-nav a').forEach((a) => { a.title = on ? $('.t', a).textContent : ''; });
  localStorage.setItem('sideCollapsed', on ? '1' : '0');
}
$('#side-collapse').onclick = () => setCollapsed(!document.body.classList.contains('collapsed'));
setCollapsed(localStorage.getItem('sideCollapsed') === '1');
async function start() {
  applyRole();
  await loadCatalog(); await loadBrands(); router();
}
(async () => {
  const st = await api('GET', '/api/auth/me').catch(() => ({}));
  if (st.user) { ME = st.user; start(); } else showLogin();
})();
