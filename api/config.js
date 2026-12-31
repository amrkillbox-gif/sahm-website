// GET /api/config — public config for the page.
// The Google Client ID is public by design (it appears in the browser);
// the secrets are SESSION_SECRET etc., which never leave the server.
// Google sign-in enabled 2027-01-01 (env vars set in Vercel).
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  return res.status(200).json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' });
};
