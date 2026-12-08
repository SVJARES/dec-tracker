// Sincronización: manual por marca y automática cada hora.
const { db } = require('./db');
const meta = require('./meta');
const ml = require('./ml');

const running = new Set();
const today = () => new Date().toISOString().slice(0, 10);
function daysAgo(n) { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }

async function syncBrand(brandId, days) {
  if (running.has(brandId)) return { skipped: 'ya se está sincronizando' };
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId);
  if (!brand || brand.demo) return { skipped: 'marca demo' };
  running.add(brandId);
  const results = {};
  try {
    for (const [source, mod] of [['meta', meta], ['ml', ml]]) {
      const table = source === 'meta' ? 'meta_accounts' : 'ml_accounts';
      const accounts = db.prepare(`SELECT last_sync FROM ${table} WHERE brand_id = ?`).all(brandId);
      if (!accounts.length) continue;
      // Primera vez: 90 días de historia. Después: lo pedido (por defecto 3 días, porque Meta y ML corrigen datos recientes).
      const n = days || (accounts.some((a) => !a.last_sync) ? 90 : 3);
      const log = db.prepare("INSERT INTO sync_log(brand_id, source, started) VALUES (?, ?, datetime('now'))").run(brandId, source);
      try {
        const r = await mod.syncBrand(brandId, daysAgo(n - 1), today());
        results[source] = { ok: true, detail: r };
        db.prepare("UPDATE sync_log SET finished = datetime('now'), ok = 1, message = ? WHERE id = ?").run(JSON.stringify(r), log.lastInsertRowid);
      } catch (e) {
        results[source] = { ok: false, error: e.message };
        db.prepare("UPDATE sync_log SET finished = datetime('now'), ok = 0, message = ? WHERE id = ?").run(e.message, log.lastInsertRowid);
      }
    }
  } finally { running.delete(brandId); require('./backup').markDirty(); }
  if (!Object.keys(results).length) return { skipped: 'Esta marca todavía no tiene cuentas conectadas' };
  return results;
}

function isRunning(brandId) { return running.has(brandId); }

function startScheduler() {
  const tick = async () => {
    for (const b of db.prepare('SELECT id FROM brands WHERE demo = 0').all()) {
      try { await syncBrand(b.id); } catch (e) { console.error('sync', b.id, e.message); }
    }
  };
  setTimeout(tick, 20 * 1000);
  setInterval(tick, 60 * 60 * 1000);
}

module.exports = { syncBrand, startScheduler, isRunning };
