// Marca de ejemplo con datos inventados, para ver el panel funcionando antes de conectar cuentas reales.
const { db, tx } = require('./db');

function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

function createDemoBrand() {
  const r = rng(42);
  const brandId = Number(db.prepare(`INSERT INTO brands(name, color, currency, site_id, demo, tax_pct, financing_pct, per_order_cost, notes)
    VALUES ('Marca de ejemplo', '#0ea5e9', 'ARS', 'MLA', 1, 3.5, 2, 800, 'Datos inventados para probar el panel.')`).run().lastInsertRowid);

  const products = [
    ['SKU-SER-01', 'Sérum facial vitamina C 30 ml', 24990, 6200],
    ['SKU-CRE-02', 'Crema hidratante ácido hialurónico', 21990, 5100],
    ['SKU-KIT-03', 'Kit rutina completa x3', 54990, 15800],
    ['SKU-CON-04', 'Contorno de ojos', 17990, 3900],
    ['SKU-PRO-05', 'Protector solar FPS 50', 15990, 4400],
    ['SKU-LIM-06', 'Gel limpiador', 12990, 2600],
  ];
  const weights = [0.3, 0.22, 0.14, 0.14, 0.12, 0.08];
  const campaigns = [
    { id: 'c1', name: 'VENTAS | Sérum | Advantage+', boost: 1.25, ads: ['Video hook dolor', 'UGC antes/después', 'Carrusel beneficios', 'Video testimonio'] },
    { id: 'c2', name: 'VENTAS | Kit rutina | Intereses', boost: 0.9, ads: ['Video unboxing', 'Imagen oferta', 'Video rutina 3 pasos', 'Estático precio'] },
    { id: 'c3', name: 'RMK | Visitantes 30 días', boost: 1.6, ads: ['Video recordatorio', 'Imagen envío gratis', 'Testimonio corto', 'Video FAQ'] },
  ];

  const start = new Date(); start.setUTCDate(start.getUTCDate() - 120);
  tx(() => {
    const insP = db.prepare('INSERT INTO products(brand_id, sku, title, unit_cost) VALUES (?,?,?,?)');
    const insIt = db.prepare(`INSERT INTO ml_items(brand_id, item_id, title, sku, price, available_quantity, status, listing_type, logistic_type, thumbnail, permalink)
      VALUES (?,?,?,?,?,?,'active',?,?,NULL,NULL)`);
    products.forEach((p, i) => {
      insP.run(brandId, p[0], p[1], p[3]);
      insIt.run(brandId, `MLA${100000 + i}`, p[1], p[0], p[2], Math.round(30 + r() * 300), i % 2 ? 'gold_special' : 'gold_pro', i < 3 ? 'fulfillment' : 'cross_docking');
    });
    const insO = db.prepare(`INSERT INTO ml_orders(id, brand_id, ml_user_id, date, datetime, status, cancelled, total_amount, paid_amount, sale_fee,
      shipping_cost, shipping_id, logistic_type, installments, taxes_amount, buyer_id, pack_id, tags, units) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,NULL,'',?)`);
    const insI = db.prepare(`INSERT INTO ml_order_items(brand_id, order_id, item_id, variation_id, sku, title, quantity, unit_price, sale_fee, listing_type)
      VALUES (?,?,?,NULL,?,?,?,?,?,?)`);
    const cols = ['spend', 'impressions', 'reach', 'clicks', 'link_clicks', 'landing_views', 'purchases', 'purchase_value', 'add_to_cart', 'checkouts',
      'messages', 'video_3s', 'thruplay', 'video_p25', 'video_p50', 'video_p75', 'video_p100'];
    const insM = db.prepare(`INSERT INTO meta_insights(brand_id, account_id, level, entity_id, date, campaign_id, campaign_name, adset_id, adset_name, ad_id, ad_name,
      ${cols.join(',')}) VALUES (?,?,?,?,?,?,?,?,?,?,?,${cols.map(() => '?').join(',')})`);
    const insAd = db.prepare('INSERT INTO meta_ads(brand_id, ad_id, status, thumbnail) VALUES (?,?,?,NULL)');
    const insObj = db.prepare('INSERT INTO meta_objects(brand_id, object_id, level, status, daily_budget) VALUES (?,?,?,?,?)');
    campaigns.forEach((c, ci) => {
      insObj.run(brandId, c.id, 'campaign', ci === 1 ? 'PAUSED' : 'ACTIVE', [45000, 30000, 15000][ci]);
      for (let s = 0; s < 2; s++) insObj.run(brandId, `${c.id}s${s}`, 'adset', 'ACTIVE', null);
      c.ads.forEach((a, ai) => insAd.run(brandId, `${c.id}a${ai}`, ai === 3 ? 'PAUSED' : 'ACTIVE'));
    });

    let orderSeq = 2000000000;
    for (let d = 0; d <= 120; d++) {
      const day = new Date(start); day.setUTCDate(day.getUTCDate() + d);
      const date = day.toISOString().slice(0, 10);
      const dow = day.getUTCDay();
      const trend = 1 + d / 240; const weekend = dow === 0 || dow === 6 ? 0.85 : 1.05;
      // Meta
      const acc = Object.fromEntries(cols.map((k) => [k, 0]));
      campaigns.forEach((c, ci) => {
        c.ads.forEach((adName, ai) => {
          const spend = (ci === 2 ? 2600 : 6500) * trend * (0.6 + r() * 0.8) * (ai === 3 ? 0.4 : 1);
          const cpm = 5200 + r() * 2600; const impressions = Math.round(spend / cpm * 1000);
          const reach = Math.round(impressions / (1.15 + r() * (ci === 2 ? 1.4 : 0.5)));
          const ctr = (0.009 + r() * 0.012) * (ai === 0 ? 1.3 : 1); const link = Math.round(impressions * ctr);
          const clicks = Math.round(link * (1.5 + r() * 0.6));
          const purchases = Math.round(link * (0.018 + r() * 0.02) * c.boost);
          const value = purchases * (22000 + r() * 14000);
          const v3 = Math.round(impressions * (0.22 + r() * 0.18) * (ai === 2 ? 0.3 : 1));
          const thru = Math.round(v3 * (0.25 + r() * 0.15));
          const row = { spend, impressions, reach, clicks, link_clicks: link, landing_views: Math.round(link * 0.8), purchases, purchase_value: value,
            add_to_cart: Math.round(purchases * 2.8), checkouts: Math.round(purchases * 1.6), messages: Math.round(r() * 3), video_3s: v3, thruplay: thru,
            video_p25: Math.round(v3 * 0.6), video_p50: Math.round(v3 * 0.38), video_p75: Math.round(v3 * 0.24), video_p100: Math.round(v3 * 0.14) };
          const sIdx = ai < 2 ? 0 : 1;
          insM.run(brandId, 'demo', 'ad', `${c.id}a${ai}`, date, c.id, c.name, `${c.id}s${sIdx}`, `${c.name.split('|')[1].trim()} | ${sIdx ? 'Abierto' : 'Lookalike 3%'}`,
            `${c.id}a${ai}`, adName, ...cols.map((k) => row[k]));
          for (const k of cols) acc[k] += row[k];
        });
      });
      insM.run(brandId, 'demo', 'account', 'demo', date, null, null, null, null, null, null, ...cols.map((k) => acc[k]));
      // Mercado Libre
      const n = Math.round((7 + r() * 9) * trend * weekend);
      for (let o = 0; o < n; o++) {
        let pick = r(); let pi = 0; while (pi < weights.length - 1 && pick > weights[pi]) { pick -= weights[pi]; pi++; }
        const p = products[pi]; const qty = r() < 0.12 ? 2 : 1;
        const listing = pi % 2 ? 'gold_special' : 'gold_pro';
        const fee = p[2] * (listing === 'gold_pro' ? 0.305 : 0.165) + (p[2] < 15000 ? 1095 : 0);
        const ship = p[2] * qty >= 33000 ? 3900 + r() * 2200 : 0;
        const cancelled = r() < 0.04 ? 1 : 0;
        const hh = String(Math.floor(r() * 24)).padStart(2, '0'); const mm = String(Math.floor(r() * 60)).padStart(2, '0');
        const id = String(orderSeq++);
        insO.run(id, brandId, 'demo', date, `${date}T${hh}:${mm}:00.000-03:00`, cancelled ? 'cancelled' : 'paid', cancelled, p[2] * qty, cancelled ? 0 : p[2] * qty,
          fee * qty, ship, `S${id}`, pi < 3 ? 'fulfillment' : 'cross_docking', r() < 0.5 ? 6 : 1, `B${Math.floor(r() * 2500)}`, qty);
        insI.run(brandId, id, `MLA${100000 + pi}`, p[0], p[1], qty, p[2], fee, listing);
      }
    }
    const insF = db.prepare('INSERT INTO fixed_costs(brand_id, month, name, amount) VALUES (?,?,?,?)');
    const months = new Set(); for (let d = 0; d <= 120; d += 10) { const x = new Date(start); x.setUTCDate(x.getUTCDate() + d); months.add(x.toISOString().slice(0, 7)); }
    months.add(new Date().toISOString().slice(0, 7));
    for (const m of months) { insF.run(brandId, m, 'Sueldos', 950000); insF.run(brandId, m, 'Fee agencia', 450000); insF.run(brandId, m, 'Depósito y herramientas', 160000); }
  });
  return brandId;
}

module.exports = { createDemoBrand };
