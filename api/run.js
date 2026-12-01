// Shared latest run (the parsed extract of the 8 files) in a private Vercel Blob store.
const { readRole, json } = require('./_auth');
const KEY = 'runs/current.json';
// Runs saved before this time were cleared on request (1 Dec 2026). An old copy found is deleted.
const CLEARED_AT = '2026-12-01T14:30:00.000Z';
module.exports = async (req, res) => {
  const role = readRole(req);
  if (!role) return json(res, 401, { error: 'Not signed in' });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json(res, 501, { error: 'Shared storage is not set up' });
  const blob = await import('@vercel/blob');
  if (req.method === 'GET') {
    try {
      const r = await blob.get(KEY, { access: 'private', useCache: false });
      if (!r) return json(res, 404, { error: 'No shared run yet' });
      const txt = await new Response(r.stream).text();
      let at = ''; try { at = (JSON.parse(txt).meta || {}).parsedAt || ''; } catch (e) {}
      if (!at || at < CLEARED_AT) { try { await blob.del(KEY); } catch (e) {} return json(res, 404, { error: 'No shared run yet' }); }
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
      return res.end(txt);
    } catch (e) {
      if (/not ?found|404/i.test(String(e && (e.name + e.message)))) return json(res, 404, { error: 'No shared run yet' });
      return json(res, 500, { error: 'Could not read shared run' });
    }
  }
  if (req.method === 'PUT' || req.method === 'POST') {
    if (role !== 'admin') return json(res, 403, { error: 'Only the admin login can save a shared run' });
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'Bad JSON' }); } }
    if (!body || !body.tb || !body.meta) return json(res, 400, { error: 'Not a GETCO run' });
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
