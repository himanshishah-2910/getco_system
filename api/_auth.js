// Shared helpers: signed session cookie (no database needed).
const crypto = require('crypto');
const COOKIE = 'getco_session';
const secret = () => process.env.AUTH_SECRET || 'change-me';
function sign(payload) { return crypto.createHmac('sha256', secret()).update(payload).digest('base64url'); }
function makeToken(role, days = 7) { const exp = Date.now() + days * 864e5; const p = role + '.' + exp; return p + '.' + sign(p); }
function readRole(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return null;
  const [role, exp, sig] = decodeURIComponent(raw.slice(COOKIE.length + 1)).split('.');
  if (!role || !exp || !sig) return null;
  const good = sign(role + '.' + exp);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  if (Date.now() > +exp) return null;
  return role;
}
function setCookie(res, token, maxAgeSec) {
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`);
}
function safeEqual(a, b) { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function json(res, code, obj) { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); }
module.exports = { makeToken, readRole, setCookie, safeEqual, json };
