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

let browserPromise = null;
function browser() {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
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

module.exports = { resumePdf, templates };
