const { makeToken, setCookie, safeEqual, json } = require('./_auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const pw = (body && body.password) || '';
  let role = null;
  if (process.env.APP_PASSWORD && safeEqual(pw, process.env.APP_PASSWORD)) role = 'admin';
  else if (process.env.VIEW_PASSWORD && safeEqual(pw, process.env.VIEW_PASSWORD)) role = 'viewer';
  if (!role) { await new Promise(r => setTimeout(r, 600)); return json(res, 401, { error: 'Wrong password' }); }
  setCookie(res, makeToken(role), 7 * 86400);
  return json(res, 200, { ok: true, role });
};
