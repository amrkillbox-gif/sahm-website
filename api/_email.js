// Welcome email via Brevo (connected 2027-01-01) (preferred, works without owning a domain once the
// sender email is verified) or Resend (needs a verified domain to mail
// anyone other than the account owner).
// Secrets come ONLY from environment variables:
//   BREVO_API_KEY  - API key from Brevo (secret, Vercel only)
//   RESEND_API_KEY - API key from Resend (secret, Vercel only)
//   EMAIL_FROM     - sender email verified in the provider, e.g. you@gmail.com
// If no key is set, sending is skipped quietly (login still works).
const crypto = require('crypto');

const WELCOME_COOKIE = 'sahm_welcomed';

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Short stable marker for a user, so the welcome email is sent once per browser.
function welcomeMark(sub) {
  const secret = process.env.SESSION_SECRET || 'sahm';
  return crypto.createHmac('sha256', secret).update('welcome:' + sub)
    .digest('hex').slice(0, 24);
}

function alreadyWelcomed(req, sub) {
  const cookie = (req.headers && req.headers.cookie) || '';
  const match = cookie.split(';').map(s => s.trim())
    .find(s => s.startsWith(WELCOME_COOKIE + '='));
  if (!match) return false;
  return decodeURIComponent(match.slice(WELCOME_COOKIE.length + 1))
    .split('.').includes(welcomeMark(sub));
}

function welcomeCookie(req, sub) {
  const cookie = (req.headers && req.headers.cookie) || '';
  const match = cookie.split(';').map(s => s.trim())
    .find(s => s.startsWith(WELCOME_COOKIE + '='));
  const old = match ? decodeURIComponent(match.slice(WELCOME_COOKIE.length + 1)) : '';
  const marks = [...new Set([...old.split('.').filter(Boolean), welcomeMark(sub)])].slice(-5);
  return WELCOME_COOKIE + '=' + encodeURIComponent(marks.join('.')) +
    '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + (365 * 24 * 60 * 60);
}

function welcomeHtml(name) {
  const first = esc((name || '').trim().split(/\s+/)[0] || 'صديقنا');
  return `<!doctype html>
<html lang="ar" dir="rtl"><body style="margin:0;background:#f6f3ff;font-family:Tahoma,Arial,sans-serif;color:#241b3a">
<div style="max-width:520px;margin:0 auto;padding:28px 18px">
  <div style="background:#ffffff;border-radius:20px;padding:32px 26px;border:1px solid #e7defc">
    <div style="font-size:26px;font-weight:bold;color:#7C3AED">محرك سهم</div>
    <h1 style="font-size:22px;margin:18px 0 8px">أهلًا بيك يا ${first} 👋</h1>
    <p style="line-height:1.9;margin:0 0 14px">حسابك في محرك سهم بقى جاهز. دلوقتي تقدر تصنع لعبتك من موبايلك وبالعربي، من غير ما تحتاج كمبيوتر.</p>
    <p style="line-height:1.9;margin:0 0 22px">ولو اشتركت في VIP بعد كده، كود التفعيل هيوصلك على نفس الإيميل ده وهيظهر كمان في حسابك على الموقع.</p>
    <a href="https://sahm-engine.vercel.app" style="display:inline-block;background:#7C3AED;color:#ffffff;text-decoration:none;padding:13px 26px;border-radius:999px;font-weight:bold">افتح موقع محرك سهم</a>
    <p style="line-height:1.9;color:#6b6285;font-size:13px;margin:24px 0 0">لو ما سجلتش حساب عندنا، تجاهل الرسالة دي ومش هيوصلك حاجة تاني.</p>
  </div>
  <p style="text-align:center;color:#8a81a6;font-size:12px;margin:16px 0 0">محرك سهم — اصنع لعبتك من موبايلك</p>
</div></body></html>`;
}

const SUBJECT = 'أهلًا بيك في محرك سهم 🎮 حسابك بقى جاهز';

async function sendWelcomeEmail(user) {
  const fromEmail = (process.env.EMAIL_FROM || '').replace(/^.*<([^>]+)>.*$/, '$1').trim();
  if (process.env.BREVO_API_KEY && fromEmail) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { name: 'محرك سهم', email: fromEmail },
        to: [{ email: user.email, name: user.name || undefined }],
        subject: SUBJECT,
        htmlContent: welcomeHtml(user.name)
      })
    });
    if (!res.ok) throw new Error('email_send_failed_' + res.status);
    return { sent: true };
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: false, reason: 'not_configured' };
  const from = process.env.EMAIL_FROM || 'محرك سهم <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [user.email],
      subject: SUBJECT,
      html: welcomeHtml(user.name)
    })
  });
  if (!res.ok) throw new Error('email_send_failed_' + res.status);
  return { sent: true };
}

module.exports = { sendWelcomeEmail, alreadyWelcomed, welcomeCookie };
