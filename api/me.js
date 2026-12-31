// GET /api/me — who is signed in, and their VIP codes.
// Codes stay empty until Paymob payment + webhook are connected
// (see SETUP-GOOGLE-EMAIL.md). Nothing is faked here.
const { readSession } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  const user = readSession(req);
  if (!user) return res.status(401).json({ user: null });
  return res.status(200).json({ user, codes: [], paymentReady: false });
};
