// Serves the one-time masters and the bundled FY data only to signed-in users.
const fs = require('fs');
const path = require('path');
const { readRole, json } = require('./_auth');
const FILES = { masters: 'masters.json', extract: 'extract-2025-26.json' };
module.exports = async (req, res) => {
  if (!readRole(req)) return json(res, 401, { error: 'Not signed in' });
  const f = FILES[(req.query && req.query.f) || ''];
  if (!f) return json(res, 400, { error: 'Unknown file' });
  try {
    const txt = fs.readFileSync(path.join(process.cwd(), 'data', f), 'utf8');
    res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(txt);
  } catch (e) { return json(res, 500, { error: 'Data file missing: ' + f }); }
};
