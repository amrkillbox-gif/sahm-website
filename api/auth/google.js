// POST /api/auth/google  { credential: "<Google ID token>" }
// Verifies the token on the server, then sets an httpOnly session cookie.
const { verifyGoogleIdToken, signSession, sessionCookie, SESSION_DAYS } = require('../_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const user = await verifyGoogleIdToken(body.credential);
    const session = signSession(user);
    res.setHeader('Set-Cookie', sessionCookie(session, SESSION_DAYS * 24 * 60 * 60));
    return res.status(200).json({ ok: true, user });
  } catch (err) {
    const code = String(err && err.message || 'auth_failed');
    const status = code.includes('not_configured') ? 503 : 401;
    return res.status(status).json({ error: code });
  }
};
