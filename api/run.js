// Saved runs (the parsed extract of the 8 files) per period, in a private Vercel Blob store.
// FY 2025-26 Q4 keeps the original key runs/current.json. Other periods: runs/<FY>-Q<n>.json, e.g. runs/2026-27-Q1.json.
const { readRole, json } = require('./_auth');
const LEGACY = 'runs/current.json', LEGACY_P = '2025-26-Q4';
// Runs saved before this time were cleared on request (1 Dec 2026). An old copy found is deleted.
const CLEARED_AT = '2026-12-01T14:30:00.000Z';
const keyOf = p => (!p || p === LEGACY_P) ? LEGACY : 'runs/' + p + '.json';
const okP = p => !p || /^\d{4}-\d{2}-Q[1-4]$/.test(p);
async function readText(blob, key) { const r = await blob.get(key, { access: 'private', useCache: false }); return r ? new Response(r.stream).text() : null; }
module.exports = async (req, res) => {
  const role = readRole(req);
  if (!role) return json(res, 401, { error: 'Not signed in' });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json(res, 501, { error: 'Shared storage is not set up' });
  const blob = await import('@vercel/blob');
  const url = new URL(req.url, 'http://x'); const p = url.searchParams.get('p') || '';
  if (!okP(p)) return json(res, 400, { error: 'Bad period' });
  if (req.method === 'GET' && url.searchParams.get('list')) {
    try {
      const { blobs } = await blob.list({ prefix: 'runs/' });
      const periods = blobs.map(b => b.pathname === LEGACY ? LEGACY_P : (/^runs\/(\d{4}-\d{2}-Q[1-4])\.json$/.exec(b.pathname) || [])[1]).filter(Boolean);
      return json(res, 200, { periods: [...new Set(periods)].sort() });
    } catch (e) { return json(res, 500, { error: 'Could not list saved runs' }); }
  }
  const KEY = keyOf(p);
  if (req.method === 'GET') {
    try {
      const txt = await readText(blob, KEY);
      if (!txt) return json(res, 404, { error: 'No saved run for this period' });
      let at = ''; try { at = (JSON.parse(txt).meta || {}).parsedAt || ''; } catch (e) {}
      if (KEY === LEGACY && (!at || at < CLEARED_AT)) { try { await blob.del(KEY); } catch (e) {} return json(res, 404, { error: 'No saved run for this period' }); }
      if (url.searchParams.get('snap')) { const x = JSON.parse(txt); return json(res, 200, { period: p || LEGACY_P, parsedAt: x.meta.parsedAt, snap: x.meta.snap || null }); }
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
      return res.end(txt);
    } catch (e) {
      if (/not ?found|404/i.test(String(e && (e.name + e.message)))) return json(res, 404, { error: 'No saved run for this period' });
      return json(res, 500, { error: 'Could not read the saved run' });
    }
  }
  if (req.method === 'PUT' || req.method === 'POST') {
    if (role !== 'admin') return json(res, 403, { error: 'Only the admin login can save a run' });
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'Bad JSON' }); } }
    if (!body || !body.meta || (!body.tb && !body.figures)) return json(res, 400, { error: 'Not a GETCO run' });
    await blob.put(KEY, JSON.stringify(body), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' });
    return json(res, 200, { ok: true, parsedAt: body.meta.parsedAt });
  }
  if (req.method === 'DELETE') {
    if (role !== 'admin') return json(res, 403, { error: 'Only the admin login can clear data' });
    try { await blob.del(KEY); } catch (e) {}
    return json(res, 200, { ok: true });
  }
  return json(res, 405, { error: 'GET, PUT or DELETE only' });
};
