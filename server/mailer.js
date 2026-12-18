// Sends email through any SMTP account (Gmail, Outlook, Zoho, Brevo, your hosting...).
// Without SMTP settings in .env, emails are printed to the server console instead (for testing).
const nodemailer = require('nodemailer');

const configured = !!process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT || 587);
const transport = configured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });
const FROM = process.env.MAIL_FROM || `"OWNOVA (no reply)" <${process.env.SMTP_USER || 'no-reply@makeitownresume.com'}>`;

// Every email is a no-reply email: it says so at the bottom, and replies go to a no-reply address (MAIL_REPLY_TO to change).
const NO_REPLY = 'This is an automated email. Please do not reply to it.';
const REPLY_TO = process.env.MAIL_REPLY_TO || 'no-reply@makeitownresume.com';
async function sendMail({ to, subject, text, html }) {
  text = `${text.replace(/\s+$/, '')}\n\n${NO_REPLY}\n`;
  const foot = `<p style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;text-align:center;margin:16px 0">${NO_REPLY}</p>`;
  if (html) html = html.includes('</body>') ? html.replace('</body>', foot + '</body>') : html + foot;
  await transport.sendMail({ from: FROM, replyTo: REPLY_TO, to, subject, text, html });
  if (!configured) console.log(`\n[mail] SMTP not configured, so this email was NOT sent. It would have gone to ${to}:\n  Subject: ${subject}\n  ${text.replace(/\n/g, '\n  ')}\n`);
  return { sent: configured };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function resetEmail({ name, code, minutes, byAdmin }) {
  const intro = byAdmin === 'invite' ? 'You have been given admin access to OWNOVA. Set your password with this code.'
    : byAdmin ? 'The admin started a password reset for your account.' : 'We received a request to reset your password.';
  const text = `Hi ${name},\n\n${intro}\nYour reset code is: ${code}\nIt is valid for ${minutes} minutes.\n\nOpen OWNOVA > Log in > Forgot password? > I already have a code, then enter your email, this code and a new password.\nIf you did not ask for this, ignore this email. Your password stays the same.`;
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3ff;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(76,29,149,.12)">
      <tr><td style="background:#6d28d9;background:linear-gradient(120deg,#4f46e5,#7c3aed,#db2777);padding:24px 28px;color:#fff;font-size:22px;font-weight:bold;letter-spacing:1px">OWN<span style="color:#fcd34d">OVA</span><div style="font-size:13px;font-weight:normal;letter-spacing:0;opacity:.9;margin-top:4px">Make Own Your Future..! Our Support..!!</div></td></tr>
      <tr><td style="padding:28px">
        <p style="margin:0 0 12px;font-size:16px">Hi ${esc(name)},</p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569">${intro} Use this code to set a new password:</p>
        <div style="text-align:center;font-size:34px;letter-spacing:10px;font-weight:bold;color:#6d28d9;background:#f3e8ff;border-radius:12px;padding:16px 0;font-family:'Courier New',monospace">${esc(code)}</div>
        <p style="margin:20px 0 0;font-size:14px;color:#475569">The code is valid for <b>${minutes} minutes</b>. Open the app, go to <b>Log in → Forgot password? → I already have a code</b>, then enter your email, this code and a new password.</p>
        <p style="margin:16px 0 0;font-size:13px;color:#94a3b8">Didn't ask for this? Ignore this email. Your password stays the same.</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  const subject = byAdmin === 'invite' ? `${code}: set up your OWNOVA admin login` : `${code} is your OWNOVA reset code`;
  return { subject, text, html };
}

module.exports = { sendMail, resetEmail, mailConfigured: configured };
