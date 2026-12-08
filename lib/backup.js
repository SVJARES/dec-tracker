// Copias automáticas de la base en GitHub, para servidores gratis sin disco permanente (por ejemplo Render).
// Se guardan como archivos adjuntos de la versión "datos" de un repositorio PRIVADO.
// Se activan solo si el servidor tiene BACKUP_REPO ("usuario/repositorio") y BACKUP_TOKEN (token de GitHub).
const fs = require('node:fs');
const path = require('node:path');

const REPO = (process.env.BACKUP_REPO || '').trim();
const TOKEN = (process.env.BACKUP_TOKEN || '').trim();
const API = (process.env.BACKUP_API || 'https://api.github.com').replace(/\/$/, '');
const UPLOADS = (process.env.BACKUP_UPLOADS || 'https://uploads.github.com').replace(/\/$/, '');
const TAG = 'datos';
const KEEP = 24; // cuántas copias se guardan (las más viejas se borran)
const EVERY_MS = Number(process.env.BACKUP_EVERY_MS) || 2 * 60 * 1000; // cada cuánto se revisa si hubo cambios

const enabled = () => !!(REPO && TOKEN);
const headers = (extra = {}) => ({
  Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'dec-tracker', ...extra,
});
async function gh(method, url, body, extra) {
  return fetch(url.startsWith('http') ? url : API + url, { method, headers: headers(extra), body });
}
async function fail(r, what) {
  let t = ''; try { t = (await r.text()).slice(0, 200); } catch { /* nada */ }
  return new Error(`GitHub respondió ${r.status} al ${what}${t ? ': ' + t : ''}`);
}

async function getRelease(create) {
  let r = await gh('GET', `/repos/${REPO}/releases/tags/${TAG}`);
  if (r.status === 404) {
    if (!create) return null;
    r = await gh('POST', `/repos/${REPO}/releases`, JSON.stringify({
      tag_name: TAG, name: 'Copias de datos de DEC Tracker', body: 'Copias automáticas de la base de datos. No borrar.', prerelease: true,
    }), { 'Content-Type': 'application/json' });
  }
  if (!r.ok) throw await fail(r, 'buscar las copias');
  return r.json();
}
async function listBackups(rel) {
  const r = await gh('GET', `/repos/${REPO}/releases/${rel.id}/assets?per_page=100`);
  if (!r.ok) throw await fail(r, 'listar las copias');
  return (await r.json()).filter((a) => /^tracker-.*\.db$/.test(a.name)).sort((a, b) => b.name.localeCompare(a.name));
}

// Al arrancar: si no hay base local, baja la copia más nueva. Si GitHub falla, tira error (mejor no arrancar que arrancar vacío y pisar los datos).
async function restore(dbFile) {
  if (!enabled()) return 'copias desactivadas (faltan BACKUP_REPO y BACKUP_TOKEN)';
  if (fs.existsSync(dbFile) && fs.statSync(dbFile).size > 0) return 'ya hay una base en el disco, no hace falta recuperar';
  const rel = await getRelease(false);
  if (!rel) return 'todavía no hay copias guardadas (primera vez)';
  const list = await listBackups(rel);
  if (!list.length) return 'todavía no hay copias guardadas (primera vez)';
  const a = list[0];
  const r = await gh('GET', `/repos/${REPO}/releases/assets/${a.id}`, undefined, { Accept: 'application/octet-stream' });
  if (!r.ok) throw await fail(r, 'bajar la copia');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 100 || buf.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw new Error('La copia descargada no es una base válida');
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  for (const ext of ['-wal', '-shm']) { try { fs.unlinkSync(dbFile + ext); } catch { /* no estaba */ } }
  fs.writeFileSync(dbFile + '.tmp', buf);
  fs.renameSync(dbFile + '.tmp', dbFile);
  return `recuperada la copia ${a.name} (${Math.round(buf.length / 1024)} KB)`;
}

let dirty = false; let busy = false; let last = null; let dbRef = null; let dirRef = null;
function markDirty() { dirty = true; }
function status() { return { enabled: enabled(), repo: REPO ? REPO.replace(/^[^/]+\//, '…/') : '', pending: dirty, busy, last }; }

async function backupNow() {
  if (!enabled() || !dbRef || busy) return status();
  busy = true; dirty = false;
  const snap = path.join(dirRef, 'copia-temporal.db');
  try {
    try { fs.unlinkSync(snap); } catch { /* no estaba */ }
    dbRef.exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`); // copia consistente de la base, sin frenar la app
    const buf = fs.readFileSync(snap);
    const rel = await getRelease(true);
    const name = `tracker-${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace('.', '-').replace('Z', '')}.db`;
    const r = await fetch(`${UPLOADS}/repos/${REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, {
      method: 'POST', headers: headers({ 'Content-Type': 'application/octet-stream' }), body: buf,
    });
    if (!r.ok) throw await fail(r, 'subir la copia');
    const list = await listBackups(rel);
    for (const old of list.slice(KEEP)) await gh('DELETE', `/repos/${REPO}/releases/assets/${old.id}`);
    last = { ok: true, at: new Date().toISOString(), name, kb: Math.round(buf.length / 1024) };
  } catch (e) {
    dirty = true; // se reintenta en la próxima vuelta
    last = { ok: false, at: new Date().toISOString(), error: e.message };
    console.error('Copia de datos:', e.message);
  } finally {
    busy = false;
    try { fs.unlinkSync(snap); } catch { /* ya no estaba */ }
  }
  return status();
}

// Revisa cada 2 minutos si hubo cambios y guarda una copia. Al apagarse el servidor, guarda la última.
function start(db, dataDir) {
  dbRef = db; dirRef = dataDir;
  if (!enabled()) return;
  setInterval(() => { if (dirty) backupNow(); }, EVERY_MS).unref();
  let closing = false;
  const bye = async () => {
    if (closing) return; closing = true;
    if (dirty) await backupNow();
    process.exit(0);
  };
  process.on('SIGTERM', bye);
  process.on('SIGINT', bye);
}

module.exports = { enabled, restore, start, markDirty, backupNow, status };
