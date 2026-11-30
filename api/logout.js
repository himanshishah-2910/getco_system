const { setCookie, json } = require('./_auth');
module.exports = async (req, res) => { setCookie(res, '', 0); return json(res, 200, { ok: true }); };
