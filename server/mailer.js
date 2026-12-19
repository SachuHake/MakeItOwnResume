// Sends email through any SMTP account (Gmail, Outlook, Zoho, Brevo, your hosting...).
// Without SMTP settings in .env, emails are printed to the server console instead (for testing).
const nodemailer = require('nodemailer');

// Where the SMTP settings come from. The super admin can set them in Control panel > Settings (stored in the database);
// those win. Otherwise SMTP_* / MAIL_FROM from the environment (.env locally, Environment tab on Render) are used.
const ENV = {
  host: (process.env.SMTP_HOST || '').trim(), port: Number(process.env.SMTP_PORT || 587), user: (process.env.SMTP_USER || '').trim(),
  pass: process.env.SMTP_PASS || '', from: (process.env.MAIL_FROM || '').trim(), secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : null,
};
let readSaved = () => null;                       // set by the server: returns the admin-saved settings, or null
function useSettings(fn) { readSaved = fn; }
function current() {
  const saved = readSaved();
  const c = saved && saved.host ? { ...saved, source: 'admin' } : { ...ENV, source: ENV.host ? 'env' : 'none' };
  c.port = Number(c.port) || 587;
  c.secure = c.secure == null ? c.port === 465 : c.secure;
  c.from = c.from || `"Ownix O (no reply)" <${/@/.test(c.user) ? c.user : 'no-reply@makeitownresume.com'}>`;
  return c;
}
const configured = () => !!current().host;
let cached = { key: '', transport: null };
function transportFor(c) {
  const key = JSON.stringify([c.host, c.port, c.secure, c.user, c.pass]);
  if (cached.key !== key) {
    cached = { key, transport: c.host
      ? nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: c.user ? { user: c.user, pass: c.pass } : undefined, connectionTimeout: 15000, greetingTimeout: 15000 })
      : nodemailer.createTransport({ jsonTransport: true }) };
  }
  return cached.transport;
}
// Mailjet: send over HTTPS with its Send API instead of SMTP. Hosts such as Render's free plan block outgoing SMTP
// ports (25, 465, 587), so SMTP times out there; HTTPS (port 443) always works. Same API key and secret key.
const isMailjet = (c) => /(^|\.)mailjet\.com$/i.test(c.host || '');
const MJ = 'https://api.mailjet.com';
async function mailjet(c, path, body) {
  const r = await fetch(MJ + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Basic ' + Buffer.from(`${c.user}:${c.pass}`).toString('base64'), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error('Mailjet refused the API key / secret key (401)');
  if (!r.ok) {
    const m = data.Messages && data.Messages[0] && data.Messages[0].Errors && data.Messages[0].Errors[0];
    throw new Error(`Mailjet: ${(m && (m.ErrorMessage || m.ErrorCode)) || data.ErrorMessage || r.status}`);
  }
  return data;
}
function parseFrom(from) {
  const m = String(from).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { Email: m[2].trim(), Name: m[1].trim() || undefined } : { Email: String(from).trim() };
}
async function sendViaMailjet(c, { to, subject, text, html }) {
  const To = String(to).split(',').map((e) => e.trim()).filter(Boolean).map((Email) => ({ Email }));
  const data = await mailjet(c, '/v3.1/send', { Messages: [{ From: parseFrom(c.from), To, ReplyTo: { Email: REPLY_TO }, Subject: subject, TextPart: text, ...(html && { HTMLPart: html }) }] });
  const st = data.Messages && data.Messages[0] && data.Messages[0].Status;
  if (st !== 'success') throw new Error(`Mailjet did not accept the email (${st || 'unknown'})`);
}

// Checks the login (Control panel > Settings > Save): Mailjet through its API, others through SMTP.
async function verifyMail(c = current()) {
  if (!c.host) throw new Error('No SMTP server is set.');
  if (isMailjet(c)) { await mailjet(c, '/v3/REST/sender?Limit=1'); return true; }
  await transportFor(c).verify(); return true;
}

// Every email is a no-reply email: it says so at the bottom, and replies go to a no-reply address (MAIL_REPLY_TO to change).
const NO_REPLY = 'This is an automated email. Please do not reply to it.';
const REPLY_TO = process.env.MAIL_REPLY_TO || 'no-reply@makeitownresume.com';
async function sendMail({ to, subject, text, html }) {
  const c = current();
  text = `${text.replace(/\s+$/, '')}\n\n${NO_REPLY}\n`;
  const foot = `<p style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;text-align:center;margin:16px 0">${NO_REPLY}</p>`;
  if (html) html = html.includes('</body>') ? html.replace('</body>', foot + '</body>') : html + foot;
  if (c.host && isMailjet(c)) await sendViaMailjet(c, { to, subject, text, html });
  else await transportFor(c).sendMail({ from: c.from, replyTo: REPLY_TO, to, subject, text, html });
  if (!c.host) console.log(`\n[mail] SMTP not configured, so this email was NOT sent. It would have gone to ${to}:\n  Subject: ${subject}\n  ${text.replace(/\n/g, '\n  ')}\n`);
  return { sent: !!c.host };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- branded emails: password reset, admin invite, payment accepted ----------
// Customers get only "payment accepted" (plus a reset code when they press Forgot password).
// The super admin can change the subject and the text above and below the box in Control panel > Settings > Email templates.
// The Ownix O header and the box (the code, or the download button) are always added, so an edit can never lose them.
// Placeholders are listed per template in `vars`. A line break in the text starts a new paragraph.
const TEMPLATE_DEFAULTS = {
  reset: {
    label: 'Password reset', vars: ['name', 'code', 'minutes'],
    subject: '{code} is your Ownix O reset code',
    intro: 'We received a request to reset your password. Use this code to set a new password:',
    note: 'The code is valid for {minutes} minutes. Open the app, go to Log in > Forgot password? > I already have a code, then enter your email, this code and a new password.\nDidn\'t ask for this? Ignore this email. Your password stays the same.',
  },
  invite: {
    label: 'Admin invite', vars: ['name', 'code', 'minutes'],
    subject: '{code}: set up your Ownix O admin login',
    intro: 'You have been given admin access to Ownix O. Use this code to set your password:',
    note: 'The code is valid for {minutes} minutes. Open the website, go to /admin > Forgot password? > I already have a code, then enter your email, this code and a new password.',
  },
  paid: {
    label: 'Payment accepted', vars: ['name', 'amount', 'order', 'plan', 'details'],
    subject: 'Payment received: {plan} ({order})',
    intro: 'We have received your payment of ₹{amount} (order {order}).\n{details}',
    note: 'Thank you for choosing Ownix O!',
  },
};
let readTemplate = () => null;                    // set by the server: the admin-saved text for a template, or null
function useTemplates(fn) { readTemplate = fn; }
function template(kind) {
  const d = TEMPLATE_DEFAULTS[kind], saved = readTemplate(kind) || {};
  return { subject: saved.subject || d.subject, intro: saved.intro || d.intro, note: saved.note || d.note, custom: !!(saved.subject || saved.intro || saved.note) };
}
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k] ?? '') : m));
// vars: the placeholder values; vars.code shows the code box, vars.link + vars.button show a button instead.
function codeEmail(kind, vars, override) {
  const t = { ...template(kind), ...(override || {}) }, v = vars, { name, code } = vars;
  const html_p = (txt, style) => txt.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => `<p style="${style}">${esc(fill(l, v))}</p>`).join('');
  const box = code
    ? `<div style="text-align:center;font-size:34px;letter-spacing:10px;font-weight:bold;color:#6d28d9;background:#f3e8ff;border-radius:12px;padding:16px 0;margin:6px 0 6px;font-family:'Courier New',monospace">${esc(code)}</div>`
    : v.link ? `<p style="margin:8px 0 4px;text-align:center"><a href="${esc(v.link)}" style="display:inline-block;background:#6d28d9;background:linear-gradient(120deg,#4f46e5,#7c3aed,#db2777);color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:15px">${esc(v.button || 'Open Ownix O')}</a></p>` : '';
  const text = `Hi ${name},\n\n${fill(t.intro, v)}\n\n${code || (v.link ? `${v.button || 'Open Ownix O'}: ${v.link}` : '')}\n\n${fill(t.note, v)}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3ff;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(76,29,149,.12)">
      <tr><td style="background:#6d28d9;background:linear-gradient(120deg,#4f46e5,#7c3aed,#db2777);padding:24px 28px;color:#fff;font-size:22px;font-weight:bold;letter-spacing:1px">Ownix<span style="color:#fcd34d">O</span><div style="font-size:13px;font-weight:normal;letter-spacing:0;opacity:.9;margin-top:4px">Your future, your way. We've got you.</div></td></tr>
      <tr><td style="padding:28px">
        <p style="margin:0 0 12px;font-size:16px">Hi ${esc(name)},</p>
        ${html_p(t.intro, 'margin:0 0 14px;font-size:15px;color:#475569')}
        ${box}
        ${html_p(t.note, 'margin:16px 0 0;font-size:14px;color:#475569')}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  return { subject: fill(t.subject, v), text, html };
}
// byAdmin: false (user asked), true (admin started it: same text as a normal reset) or 'invite' (new admin account).
function resetEmail({ name, code, minutes, byAdmin }) { return codeEmail(byAdmin === 'invite' ? 'invite' : 'reset', { name, code, minutes }); }
// Payment accepted by an admin: amount, order, plan name, what it unlocked, and a button to the account.
function paidEmail(v) { return codeEmail('paid', v); }

module.exports = { sendMail, resetEmail, paidEmail, codeEmail, template, TEMPLATE_DEFAULTS, useTemplates, verifyMail, useSettings, mailStatus: current, mailConfigured: configured };
