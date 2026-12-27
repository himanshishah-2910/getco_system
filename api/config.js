// Shared masters change log, adjustments register, file format profiles and settings, kept in the private Blob store.
// Everyone signed in can read it; only the admin login can change it. Nothing is ever deleted: changes are undone,
// adjustments are reversed. The server stamps who and when.
const { readRole, json } = require('./_auth');
const CFG = require('../public/cfg-core.js');
const KEY = 'config/config.json';
const WHO = { admin: 'admin', viewer: 'auditor', company: 'company' };
async function load(blob) {
  try {
    const r = await blob.get(KEY, { access: 'private', useCache: false });
    if (!r) return CFG.emptyCfg();
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) {
    if (/not ?found|404/i.test(String(e && (e.name + e.message)))) return CFG.emptyCfg();
    throw e;
  }
}
module.exports = async (req, res) => {
  const role = readRole(req);
  if (!role) return json(res, 401, { error: 'Not signed in' });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json(res, 501, { error: 'Shared storage is not set up' });
  const blob = await import('@vercel/blob');
  let cfg;
  try { cfg = await load(blob); } catch (e) { return json(res, 500, { error: 'Could not read the masters log' }); }
  if (req.method === 'GET') return json(res, 200, cfg);
  if (req.method !== 'POST' && req.method !== 'PUT') return json(res, 405, { error: 'GET or POST only' });
  if (role !== 'admin') return json(res, 403, { error: 'Only the admin login can change masters or adjustments' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'Bad JSON' }); } }
  if (!body || !body.type) return json(res, 400, { error: 'No action' });
  if (body.baseVersion != null && +body.baseVersion !== (cfg.version || 0)) return json(res, 409, { error: 'Someone else changed the masters a moment ago. The page has been refreshed — please check and try again.', cfg });
  try { cfg = CFG.act(cfg, body, WHO[role] || role, new Date().toISOString()); }
  catch (e) { return json(res, e.status || 500, { error: e.message }); }
  await blob.put(KEY, JSON.stringify(cfg), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' });
  return json(res, 200, cfg);
};
