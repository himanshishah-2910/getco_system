const { makeToken, setCookie, safeEqual, json } = require('./_auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const user = String((body && body.username) || '').trim().toLowerCase();
  const pw = (body && body.password) || '';
  const adminUser = (process.env.APP_USER || 'admin').toLowerCase();
  const viewUser = (process.env.VIEW_USER || 'auditor').toLowerCase();
  let role = null;
  if (process.env.APP_PASSWORD && safeEqual(user, adminUser) && safeEqual(pw, process.env.APP_PASSWORD)) role = 'admin';
  else if (process.env.VIEW_PASSWORD && safeEqual(user, viewUser) && safeEqual(pw, process.env.VIEW_PASSWORD)) role = 'viewer';
  else if (process.env.COMPANY_PASSWORD && safeEqual(user, (process.env.COMPANY_USER || 'company').toLowerCase()) && safeEqual(pw, process.env.COMPANY_PASSWORD)) role = 'company';
  if (!role) { await new Promise(r => setTimeout(r, 600)); return json(res, 401, { error: 'Wrong user ID or password' }); }
  setCookie(res, makeToken(role), 7 * 86400);
  return json(res, 200, { ok: true, role });
};
