// Server-side PDF: renders the resume with the same templates as the website in headless Chrome.
// The PDF has real, selectable text (readable by ATS software), not a picture of the page.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const puppeteer = require('puppeteer');

const PUB = path.join(__dirname, '..', 'public');

// Load public/templates.js (written for the browser) inside a sandbox; reload when the file changes.
let cache = { mtime: 0, T: null };
function templates() {
  const file = path.join(PUB, 'templates.js');
  const mtime = fs.statSync(file).mtimeMs;
  if (mtime !== cache.mtime) {
    const ctx = { window: {} };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
    cache = { mtime, T: ctx.window.ResumeTemplates };
  }
  return cache.T;
}

// Same Google Fonts as the website (taken from index.html, so there is one list to maintain).
function fontsLink() {
  const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  const m = html.match(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^"]+" rel="stylesheet" \/>/);
  return m ? m[0] : '';
}

// Starting Chrome. If the host has no copy of Chrome (a fresh deploy whose download was lost: "Could not find Chrome"),
// it is downloaded once (about a minute) and the start is tried again, so PDF downloads repair themselves.
const launch = () => puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let installing = null;
function installChrome() {
  if (!installing) {
    console.error('[pdf] Chrome is missing. Downloading it now (puppeteer browsers install chrome)...');
    installing = new Promise((resolve, reject) => require('child_process').execFile(process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['puppeteer', 'browsers', 'install', 'chrome'], { cwd: path.join(__dirname, '..'), timeout: 5 * 60000, env: process.env },
      (err, out, errOut) => (err ? reject(new Error('Chrome could not be downloaded: ' + (errOut || err.message))) : (console.error('[pdf] Chrome downloaded.'), resolve()))));
    installing.catch(() => {}).then(() => { installing = null; });
  }
  return installing;
}
async function launchChrome() {
  try { return await launch(); }
  catch (e) {
    console.error('[pdf] Chrome did not start: ' + e.message);
    if (!/Could not find (Chrome|browser)|Browser was not found|no such file|ENOENT/i.test(e.message)) throw e;
    await installChrome();
    return launch();
  }
}
let browserPromise = null;
function browser() {
  if (!browserPromise) {
    browserPromise = launchChrome();
    browserPromise.then((b) => b.on('disconnected', () => { browserPromise = null; })).catch(() => { browserPromise = null; });
  }
  return browserPromise;
}

async function resumePdf(data, template) {
  const T = templates();
  const css = fs.readFileSync(path.join(PUB, 'templates.css'), 'utf8');
  const html = `<!doctype html><html><head><meta charset="utf-8">${fontsLink()}
    <style>${css}
      @page { size: A4; margin: 0; }
      html, body { margin: 0; padding: 0; background: #fff; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .resume { box-shadow: none !important; min-height: 296.6mm; }
      .resume aside { min-height: 0 !important; }
    </style></head><body>${T.renderResume(data, template)}</body></html>`;
  const b = await browser();
  const page = await b.newPage();
  try {
    // The page is user content: no JavaScript, and no requests except Google Fonts and inline (data:) images,
    // so nothing in a resume can make the server fetch other addresses.
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (rq) => {
      const u = rq.url();
      if (u.startsWith('data:') || u === 'about:blank' || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) rq.continue();
      else rq.abort('blockedbyclient');
    });
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForNetworkIdle({ idleTime: 200, timeout: 10000 }).catch(() => {});   // fonts (JS is off, so no document.fonts.ready)
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    await page.close();
  }
}

// A letter or email as a plain A4 page (career tools). The text is escaped: nothing in it runs or loads.
async function textPdf(text) {
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = `<!doctype html><html><head><meta charset="utf-8">${fontsLink()}
    <style>@page { size: A4; margin: 22mm 22mm 20mm; } html, body { margin: 0; }
      body { font: 11.5pt/1.6 Inter, Arial, sans-serif; color: #111827; white-space: pre-wrap; overflow-wrap: anywhere; }</style></head><body>${esc(text)}</body></html>`;
  return lockedPdf(html);
}
// Our own HTML as a PDF, with scripts off and nothing loaded except the fonts.
async function lockedPdf(html, landscape = false) {
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (rq) => {
      const u = rq.url();
      if (u.startsWith('data:') || u === 'about:blank' || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) rq.continue();
      else rq.abort('blockedbyclient');
    });
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForNetworkIdle({ idleTime: 200, timeout: 10000 }).catch(() => {});
    return await page.pdf({ format: 'A4', landscape, printBackground: true, preferCSSPageSize: true });
  } finally {
    await page.close();
  }
}
// A course certificate (Education): one landscape A4 page. Every value is escaped.
async function certificatePdf({ name, course, date, code, site }) {
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = `<!doctype html><html><head><meta charset="utf-8">${fontsLink()}
    <style>@page { size: A4 landscape; margin: 0; } html, body { margin: 0; height: 100%; }
      body { font-family: Inter, Arial, sans-serif; color: #1e1b4b; background: #fff; }
      .frame { position: absolute; inset: 10mm; border: 2.5pt solid #6d28d9; border-radius: 6mm; }
      .frame::after { content: ''; position: absolute; inset: 2.2mm; border: .8pt solid #c4b5fd; border-radius: 4.5mm; }
      .in { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 0 30mm; }
      .brand { font-weight: 800; letter-spacing: .32em; font-size: 15pt; color: #6d28d9; }
      h1 { font-size: 34pt; margin: 7mm 0 2mm; letter-spacing: .02em; }
      .sub { font-size: 12pt; color: #64748b; }
      .name { font-size: 30pt; font-weight: 700; margin: 9mm 0 3mm; padding: 0 12mm 3mm; border-bottom: 1.2pt solid #c4b5fd; overflow-wrap: anywhere; }
      .course { font-size: 19pt; font-weight: 700; color: #6d28d9; margin: 3mm 0 0; }
      .meta { margin-top: 12mm; font-size: 10.5pt; color: #475569; display: flex; gap: 22mm; }
      .meta b { display: block; color: #1e1b4b; font-size: 12pt; }
      .note { position: absolute; bottom: 17mm; left: 0; right: 0; font-size: 8.5pt; color: #94a3b8; }</style></head>
    <body><div class="frame"></div><div class="in">
      <div class="brand">Ownix O</div><h1>Certificate of Completion</h1><div class="sub">This certifies that</div>
      <div class="name">${esc(name)}</div><div class="sub">has completed every lesson and passed every quiz of the course</div>
      <div class="course">${esc(course)}</div>
      <div class="meta"><div><b>${esc(date)}</b>Date completed</div><div><b>${esc(code)}</b>Certificate number</div></div>
      <div class="note">Course completion certificate from ${esc(site)}. It is not a certificate from an examination board or a software vendor.</div></div></body></html>`;
  return lockedPdf(html, true);
}

module.exports = { resumePdf, textPdf, certificatePdf, templates };