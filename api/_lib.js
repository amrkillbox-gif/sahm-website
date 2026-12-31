// Shared helpers for Sahm Google sign-in (Vercel serverless).
// Secrets come ONLY from environment variables:
//   GOOGLE_CLIENT_ID  - OAuth 2.0 Web client ID from Google Cloud
//   SESSION_SECRET    - long random string used to sign session cookies
// No passwords are collected or stored anywhere.
const crypto = require('crypto');

const COOKIE_NAME = 'sahm_session';
const SESSION_DAYS = 30;

function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64');
}
function b64urlEncode(buf) {
  return Buffer.from(buf).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

let jwksCache = { keys: null, at: 0 };
async function googleKeys() {
  if (jwksCache.keys && Date.now() - jwksCache.at < 60 * 60 * 1000) return jwksCache.keys;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new Error('jwks_fetch_failed');
  const data = await res.json();
  jwksCache = { keys: data.keys || [], at: Date.now() };
  return jwksCache.keys;
}

// Verify a Google ID token (JWT, RS256) without external dependencies.
async function verifyGoogleIdToken(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error('google_not_configured');
  if (!credential || typeof credential !== 'string') throw new Error('missing_credential');

  const parts = credential.split('.');
  if (parts.length !== 3) throw new Error('bad_token');
  let header, payload;
  try {
    header = JSON.parse(b64urlDecode(parts[0]).toString('utf8'));
    payload = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
  } catch { throw new Error('bad_token'); }
  if (header.alg !== 'RS256' || !header.kid) throw new Error('bad_token_alg');

  const keys = await googleKeys();
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error('unknown_kid');
  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const ok = crypto.verify(
    'RSA-SHA256',
    Buffer.from(parts[0] + '.' + parts[1]),
    publicKey,
    b64urlDecode(parts[2])
  );
  if (!ok) throw new Error('bad_signature');

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== clientId) throw new Error('bad_aud');
  if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
    throw new Error('bad_iss');
  }
  if (!payload.exp || payload.exp <= now) throw new Error('expired');
  if (payload.email_verified !== true && payload.email_verified !== 'true') {
    throw new Error('email_not_verified');
  }
  if (!payload.sub || !payload.email) throw new Error('missing_claims');

  return {
    sub: payload.sub,
    email: payload.email,
    name: payload.name || '',
    picture: payload.picture || ''
  };
}

function signSession(user) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('session_not_configured');
  const payload = {
    sub: user.sub, email: user.email, name: user.name, picture: user.picture,
    exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60
  };
  const body = b64urlEncode(JSON.stringify(payload));
  const sig = b64urlEncode(crypto.createHmac('sha256', secret).update(body).digest());
  return body + '.' + sig;
}

function readSession(req) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;
  const cookie = (req.headers && req.headers.cookie) || '';
  const match = cookie.split(';').map(s => s.trim())
    .find(s => s.startsWith(COOKIE_NAME + '='));
  if (!match) return null;
  const value = decodeURIComponent(match.slice(COOKIE_NAME.length + 1));
  const [body, sig] = value.split('.');
  if (!body || !sig) return null;
  const expected = b64urlEncode(crypto.createHmac('sha256', secret).update(body).digest());
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body).toString('utf8'));
    if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return { sub: payload.sub, email: payload.email, name: payload.name, picture: payload.picture };
  } catch { return null; }
}

function sessionCookie(value, maxAgeSeconds) {
  return COOKIE_NAME + '=' + encodeURIComponent(value) +
    '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAgeSeconds;
}

module.exports = { verifyGoogleIdToken, signSession, readSession, sessionCookie, SESSION_DAYS };
