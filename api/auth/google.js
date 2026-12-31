// POST /api/auth/google  { credential: "<Google ID token>" }
// Verifies the token on the server, then sets an httpOnly session cookie.
// On a user's first sign-in in this browser, also sends the welcome email
// (only when RESEND_API_KEY is configured; a mail failure never blocks login).
const { verifyGoogleIdToken, signSession, sessionCookie, SESSION_DAYS } = require('../_lib');
const { sendWelcomeEmail, alreadyWelcomed, welcomeCookie } = require('../_email');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const user = await verifyGoogleIdToken(body.credential);
    const session = signSession(user);
    const cookies = [sessionCookie(session, SESSION_DAYS * 24 * 60 * 60)];
    if (!alreadyWelcomed(req, user.sub)) {
      try {
        const mail = await sendWelcomeEmail(user);
        if (mail.sent) cookies.push(welcomeCookie(req, user.sub));
      } catch { /* welcome email is best-effort; login already succeeded */ }
    }
    res.setHeader('Set-Cookie', cookies);
    return res.status(200).json({ ok: true, user });
  } catch (err) {
    const code = String(err && err.message || 'auth_failed');
    const status = code.includes('not_configured') ? 503 : 401;
    return res.status(status).json({ error: code });
  }
};
