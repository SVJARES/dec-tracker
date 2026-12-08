// Usuarios, sesiones y permisos.
const crypto = require('node:crypto');
const { db } = require('./db');

const SESSION_DAYS = 30;
const ROLES = ['admin', 'equipo', 'cliente'];

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}
function validPassword(pw) { return typeof pw === 'string' && pw.length >= 8; }

function publicUser(u) {
  if (!u) return null;
  let brands = []; try { brands = JSON.parse(u.brand_ids || '[]'); } catch { /* vacío */ }
  return { id: u.id, email: u.email, name: u.name, role: u.role, brand_ids: brands, last_login: u.last_login, created_at: u.created_at };
}

function createUser({ email, name, password, role = 'equipo', brand_ids = [] }) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error('Email no válido'), { status: 400 });
  if (!validPassword(password)) throw Object.assign(new Error('La clave tiene que tener al menos 8 caracteres'), { status: 400 });
  if (!ROLES.includes(role)) throw Object.assign(new Error('Rol no válido'), { status: 400 });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw Object.assign(new Error('Ya existe un usuario con ese email'), { status: 400 });
  const id = db.prepare('INSERT INTO users(email, name, pass_hash, role, brand_ids) VALUES (?,?,?,?,?)')
    .run(email, name || email.split('@')[0], hashPassword(password), role, JSON.stringify(brand_ids.map(Number))).lastInsertRowid;
  return publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}

function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(token, user_id, expires) VALUES (?,?,?)').run(token, userId, Date.now() + SESSION_DAYS * 86400000);
  db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(userId);
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  return token;
}
function userFromToken(token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!s || s.expires < Date.now()) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id) || null;
}
function endSession(token) { if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token); }

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isHttps(req) { return req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted; }
function sessionCookie(req, token, maxAgeSec) {
  return `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps(req) ? '; Secure' : ''}`;
}

// Freno a los intentos de clave por IP.
const attempts = new Map();
// Detrás del proxy del servidor la IP real es la última de x-forwarded-for (la primera la puede inventar cualquiera).
function clientIp(req) { const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean); return xff.length ? xff[xff.length - 1] : String(req.socket.remoteAddress || ''); }
function loginAllowed(req) {
  const a = attempts.get(clientIp(req));
  return !a || a.count < 8 || Date.now() - a.first > 15 * 60 * 1000;
}
function loginFailed(req) {
  const ip = clientIp(req); const a = attempts.get(ip);
  if (!a || Date.now() - a.first > 15 * 60 * 1000) attempts.set(ip, { count: 1, first: Date.now() });
  else a.count++;
}
function loginOk(req) { attempts.delete(clientIp(req)); }

// Permisos
function brandIdsFor(user) {
  if (!user) return [];
  if (user.role === 'cliente') return publicUser(user).brand_ids;
  return null; // null = todas
}
function canSeeBrand(user, brandId) {
  const ids = brandIdsFor(user);
  return ids === null || ids.includes(Number(brandId));
}
const canEdit = (user) => user && (user.role === 'admin' || user.role === 'equipo');
const isAdmin = (user) => user && user.role === 'admin';

// Si no hay usuarios y el servidor tiene ADMIN_EMAIL y ADMIN_PASSWORD, crea el primer administrador.
function bootstrapAdmin() {
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (n > 0) return;
  const email = process.env.ADMIN_EMAIL; const pw = process.env.ADMIN_PASSWORD;
  if (email && pw) { createUser({ email, password: pw, role: 'admin', name: process.env.ADMIN_NAME || 'Administrador' }); console.log(`Administrador creado: ${email}`); }
}
function hasUsers() { return db.prepare('SELECT COUNT(*) n FROM users').get().n > 0; }

module.exports = {
  ROLES, hashPassword, checkPassword, validPassword, publicUser, createUser, newSession, userFromToken, endSession, parseCookies,
  sessionCookie, loginAllowed, loginFailed, loginOk, brandIdsFor, canSeeBrand, canEdit, isAdmin, bootstrapAdmin, hasUsers, clientIp,
};
