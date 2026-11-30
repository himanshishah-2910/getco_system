const { readRole, json } = require('./_auth');
module.exports = async (req, res) => {
  const role = readRole(req);
  if (!role) return json(res, 401, { error: 'Not signed in' });
  return json(res, 200, { role, shared: !!process.env.BLOB_READ_WRITE_TOKEN });
};
