// Public pages that Google reads: the home page head (SEO), policy pages, robots.txt, sitemap.xml, 404.
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const APP = 'Ownix O';
const TAGLINE = "Your future, your way. We've got you.";
const DESCRIPTION = 'Make a professional, ATS-friendly resume online in minutes. 27 modern templates, free to build and preview, download a print-ready PDF';
// The prices exactly as set in the Control panel, with only the plans that are on sale.
const passOffer = (st) => `with the ${st.passDays}-day pass for ₹${st.pricePass} (${st.passDailyLimit ? `${st.passDailyLimit} download${st.passDailyLimit === 1 ? '' : 's'} a day` : 'unlimited downloads'})`;
// Per-resume price: one amount, or a range when templates are priced by level (Simple … Elegant).
const tiers = (st) => (st.priceTiers && st.priceStep > 0 ? st.priceTiers : null);
const singleRange = (st) => { const t = tiers(st); return t ? `₹${t[0].price} to ₹${t[t.length - 1].price}` : `₹${st.priceSingle}`; };
const priceText = (st) => [st.singleOn !== false && `for ${tiers(st) ? 'from ' : ''}₹${st.priceSingle} per resume`, st.passOn !== false && passOffer(st)].filter(Boolean).join(', or ');
const shortPrice = (st) => st.singleOn !== false ? ` for ${tiers(st) ? 'from ' : ''}₹${st.priceSingle}` : st.passOn !== false ? ` with a ${st.passDays}-day pass for ₹${st.pricePass}` : '';
const UPDATED = '9 December 2026';

let indexCache = { mtime: 0, html: '' };
function indexHtml() {
  const file = path.join(PUBLIC, 'index.html');
  const m = fs.statSync(file).mtimeMs;
  if (m !== indexCache.mtime) indexCache = { mtime: m, html: fs.readFileSync(file, 'utf8') };
  return indexCache.html;
}

const LEGAL_PAGES = {
  privacy: 'Privacy Policy',
  terms: 'Terms and Conditions',
  refund: 'Cancellation and Refund Policy',
  shipping: 'Shipping and Delivery Policy',
  contact: 'Contact Us',
};
const LEGAL = Object.keys(LEGAL_PAGES);

function footerLinks() {
  return LEGAL.map((s) => `<a href="/${s}">${esc(LEGAL_PAGES[s].replace(' and Conditions', ' & Conditions'))}</a>`).join('');
}

// <head> tags for the home page: canonical, Open Graph, Twitter card, structured data and Search Console verification.
function home(st, site) {
  const desc = `${DESCRIPTION}${shortPrice(st)}.`;
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'WebApplication', name: APP, alternateName: `${APP} – ${TAGLINE}`, url: site + '/',
      description: desc, applicationCategory: 'BusinessApplication', operatingSystem: 'Web, Android',
      image: site + '/ownova-swing-share.png', inLanguage: 'en-IN',
      offers: [
        ...(st.singleOn === false ? [] : [tiers(st)
          ? { '@type': 'AggregateOffer', name: 'One resume download', lowPrice: String(tiers(st)[0].price), highPrice: String(tiers(st)[tiers(st).length - 1].price), offerCount: String(tiers(st).length), priceCurrency: 'INR' }
          : { '@type': 'Offer', name: 'One resume download', price: String(st.priceSingle), priceCurrency: 'INR' }]),
        ...(st.passOn === false ? [] : [{ '@type': 'Offer', name: `${st.passDays}-day download pass`, price: String(st.pricePass), priceCurrency: 'INR' }]),
      ],
    },
    {
      '@context': 'https://schema.org', '@type': 'Organization', name: st.bizName || APP, slogan: TAGLINE, url: site + '/', logo: site + '/ownova-swing-512.png',
      ...(st.supportEmail || st.supportPhone ? { contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', areaServed: 'IN',
        ...(st.supportEmail ? { email: st.supportEmail } : {}), ...(st.supportPhone ? { telephone: st.supportPhone } : {}) }] } : {}),
    },
  ];
  const verify = process.env.GOOGLE_SITE_VERIFICATION ? `<meta name="google-site-verification" content="${esc(process.env.GOOGLE_SITE_VERIFICATION)}" />` : '';
  const head = `
  <link rel="canonical" href="${esc(site)}/" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  ${verify}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${APP}" />
  <meta property="og:title" content="${APP} – ${TAGLINE}" />
  <meta property="og:description" content="${esc(desc)}" />
  <meta property="og:url" content="${esc(site)}/" />
  <meta property="og:image" content="${esc(site)}/ownova-swing-share.png" />
  <meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />
  <meta property="og:locale" content="en_IN" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${APP} – ${TAGLINE}" />
  <meta name="twitter:description" content="${esc(desc)}" />
  <meta name="twitter:image" content="${esc(site)}/ownova-swing-share.png" />
  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  return indexHtml()
    .replace('<!--SEO-->', head)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(desc)}" />`)
    .replace(/<!--PRICE_TEXT-->/g, esc(`Download a print-ready PDF${priceText(st) ? ' ' + priceText(st) : ''}.`));
}

function shell(title, body, st, { noindex = false, site = '', slug = '' } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} | ${APP}</title>
<meta name="description" content="${esc(title)} of ${esc(st.bizName || APP)}, the online resume builder." />
${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(site)}/${slug}" />`}
<meta name="theme-color" content="#0a6272" />
<link rel="icon" href="/ownova-swing-favicon.ico" sizes="48x48" /><link rel="icon" href="/ownova-swing-anim.svg" type="image/svg+xml" /><script src="/https-only.js"></script><script src="/no-devtools.js"></script><script src="/ownova-swing-favicon.js" defer></script>
<link rel="apple-touch-icon" href="/ownova-swing-apple-touch.png" />
<link href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/ownix-name.css" />
<style>
:root{--ink:#1c1a26;--muted:#67636f;--line:#e3dfd6;--brand:#5326c9;--bg:#f5f3ee;--card:#fff}
@media (prefers-color-scheme:dark){:root{--ink:#efece6;--muted:#b4afa6;--line:#34313b;--brand:#b39cff;--bg:#17151c;--card:#201e26}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:820px;margin:0 auto;padding:0 16px}
header{display:flex;align-items:center;gap:10px;padding-top:18px;padding-bottom:18px}
header .zname{padding-top:.4em;letter-spacing:.04em;font-size:22px}
header a{display:flex;align-items:center;gap:10px;color:var(--ink);text-decoration:none;font-weight:700}
main{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:28px 24px}
h1{font-size:28px;line-height:1.25;margin:0 0 6px}h2{font-size:19px;margin:26px 0 6px}
.muted{color:var(--muted);font-size:14px}a{color:var(--brand)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px}dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}
footer{padding-top:22px;padding-bottom:30px;font-size:14px;color:var(--muted)}footer nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:8px}
.ok{font-size:44px}.btn{display:inline-block;background:var(--brand);color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
@media (max-width:560px){main{padding:22px 16px}dl{grid-template-columns:1fr}dd{margin-bottom:8px}}
</style>
</head>
<body>
<header><a href="/"><img src="/ownova-swing-anim.svg" alt="${APP} logo" width="42" height="42" /> <span style="display:flex;flex-direction:column;line-height:1.1"><span class="zname">Ownix<span class="zoka-o">O</span></span><small class="zoka-tag">${TAGLINE}</small></span></a></header>
<main>${body}</main>
<footer><nav><a href="/">Home</a>${footerLinks()}</nav>© ${new Date().getFullYear()} ${esc(st.bizName || APP)}</footer>
</body>
</html>`;
}

function contactBlock(st) {
  const rows = [
    ['Business name', esc(st.bizName || APP)],
    ['Email', st.supportEmail ? `<a href="mailto:${esc(st.supportEmail)}">${esc(st.supportEmail)}</a>` : ''],
    ['Phone', st.supportPhone ? `<a href="tel:${esc(st.supportPhone.replace(/[\s-]/g, ''))}">${esc(st.supportPhone)}</a>` : ''],
    ['Address', esc(st.bizAddress)],
  ].filter((r) => r[1]);
  return `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
const reachUs = (st) => (st.supportEmail ? `email <a href="mailto:${esc(st.supportEmail)}">${esc(st.supportEmail)}</a>` : 'use the details on our <a href="/contact">Contact Us</a> page');

function legal(slug, st, site) {
  const biz = esc(st.bizName || APP);
  const pass = `${esc(st.passDays)}-day pass`;
  const bodies = {
    privacy: `
<p>${biz} ("we", "us") runs the ${APP} website and Android app. This policy explains what personal data we collect, why, and the choices you have.</p>
<h2>What we collect</h2>
<ul><li><b>Account details:</b> your name, email address and a securely hashed password.</li>
<li><b>Resume content:</b> the information you type into your resumes, such as contact details, work history, education, skills and an optional photo.</li>
<li><b>Payment records:</b> the plan you bought, the amount, the date, and the payment or UPI reference number. Your UPI PIN and bank login details stay in your UPI app. We never see or store them.</li>
<li><b>Technical data:</b> basic server logs such as IP address, browser type and the time of each request, used for security and fixing problems.</li></ul>
<h2>How we use it</h2>
<ul><li>To create your account, save your resumes and produce your PDF downloads.</li>
<li>To check payments and unlock downloads.</li>
<li>To send emails you ask for, such as password reset codes.</li>
<li>To keep the service secure and prevent fraud.</li></ul>
<p>We do not sell your data and do not use your resume content for advertising.</p>
<h2>Who we share it with</h2>
<ul><li><b>UPIGateway</b> (upigateway.com) creates the UPI QR code and payment page and confirms payments to us, under its own privacy policy. It receives your name, email, mobile number and the amount.</li>
<li><b>Our hosting and email providers</b> store data and send emails on our behalf.</li>
<li><b>Authorities</b>, when Indian law requires it.</li></ul>
<h2>Cookies and storage</h2>
<p>We keep your login in your browser's local storage. We do not use advertising or tracking cookies. UPIGateway's payment page may set its own cookies needed to process a payment.</p>
<h2>Keeping and deleting data</h2>
<p>Your data is kept while your account exists.${st.inactiveDays ? ` A customer account that has not been used for <b>${esc(st.inactiveDays)} days</b> is deleted automatically, with its resumes and payment records (not while a pass is running or a payment is waiting for approval).` : ''} You can delete any resume at any time. To delete your whole account and data, ${reachUs(st)} from your registered email address and we will do it within 30 days. Payment records may be kept for as long as tax laws require.</p>
<h2>Security</h2>
<p>Passwords are hashed with scrypt, all traffic uses HTTPS, and only authorised admins can see payment records.</p>
<h2>Children</h2><p>The service is meant for people aged 16 and over.</p>
<h2>Changes and contact</h2>
<p>We may update this policy and will change the date above when we do. For privacy questions, ${reachUs(st)}.</p>`,
    terms: `
<p>These terms apply when you use the ${APP} website and Android app, run by ${biz}. By creating an account or making a payment, you agree to them.</p>
<h2>The service</h2>
<p>${APP} lets you build resumes from templates and preview them for free. Downloading a resume as a PDF needs one of these paid plans:</p>
<ul>${st.singleOn === false ? '' : `<li><b>One resume: ${esc(singleRange(st))}.</b>${tiers(st) ? ` The price depends on the template's style: ${tiers(st).map((t) => `${esc(t.label)} ₹${esc(t.price)}`).join(', ')}. If you switch a paid resume to a higher-priced template before downloading it, you pay only the difference.` : ''} Covers one version of that resume. You can edit freely until the first download, and download that same version again at any time. Changing the resume (details, template or colour) after downloading it needs a new payment.</li>`}
${st.passOn === false ? '' : `<li><b>${pass}: ₹${esc(st.pricePass)}.</b> For ${esc(st.passDays)} days from the moment of payment: unlimited edits to all your resumes and ${st.passDailyLimit ? `up to <b>${esc(st.passDailyLimit)} PDF download${st.passDailyLimit === 1 ? '' : 's'} per day</b> (each different resume version counts once a day; the count resets at midnight India time)` : 'unlimited PDF downloads'}.</li>`}</ul>
<p>Prices are in Indian Rupees and include any applicable taxes. A price change does not affect plans already paid for.</p>
<h2>Your account</h2>
<p>Keep your password safe. You are responsible for what happens under your account. Give true information, and don't share or resell your access.</p>
<h2>Your content</h2>
<p>You own your resume content. You allow us to store and process it only to provide the service. Do not upload unlawful, false or someone else's personal content.</p>
<h2>Payments</h2>
<p>All payments are made online by UPI (Google Pay, PhonePe, Paytm, BHIM or any UPI or bank app) through UPIGateway's secure payment page. A payment unlocks downloads as soon as it is confirmed. <b>All payments are final and are not refunded</b>; see our <a href="/refund">Cancellation and Refund Policy</a>.</p>
${st.referralOn === false ? '' : `<h2>Refer a friend</h2>
<p>Every customer can share a personal referral link. A friend who creates a new account with it gets 5 free career-tool credits. When that friend's first payment is accepted, the customer who referred them gets 1 free resume download (worth the Simple template price; for a higher template only the difference is paid) and 5 credits${st.referralLimit ? `, for up to ${st.referralLimit} friends` : ''}. Rewards have no cash value, cannot be exchanged for money, and are lost if the account is deleted. We may withhold rewards that come from fake or duplicate accounts, and we may change or end the programme at any time; rewards already given stay.</p>`}
<h2>Acceptable use</h2>
<p>Do not misuse the service, including trying to break its security, scraping it, overloading it, or getting downloads without paying. We may suspend accounts that do.</p>
<h2>Templates and the brand</h2>
<p>The templates, design, logo and software belong to ${biz}. Your downloaded PDFs are yours to use for any personal or job-seeking purpose.</p>
<h2>No guarantee of results</h2>
<p>We work to keep the service available and the templates ATS-friendly, but we cannot promise any job, interview, or that every applicant tracking system will read a resume in the same way. To the extent the law allows, our total liability is limited to the amount you paid us in the last 3 months.</p>
<h2>Governing law</h2>
<p>These terms are governed by the laws of India. Disputes are subject to the courts where ${biz} is registered.</p>
<h2>Contact</h2><p>For questions about these terms, ${reachUs(st)}.</p>`,
    refund: `
<p>${APP} sells digital access: PDF downloads of the resumes you build. Access starts as soon as a payment is confirmed, so building and previewing every resume and template is free. Please check your resume in the free preview before you pay.</p>
<h2>No refunds</h2>
<p><b>All payments are final. Once a payment is made, it is not refunded</b>, whatever the reason, including:</p>
<ul><li>a change of mind, or not using the download;</li>
<li>the unused days, or unused daily downloads, of a ${pass};</li>
<li>a new payment needed because a resume was changed after it was downloaded;</li>
<li>buying the wrong plan or paying for the same resume twice.</li></ul>
<h2>If your download doesn't unlock</h2>
<p>If your payment went through but the download didn't unlock, ${reachUs(st)} with your registered email, the order number (starting MIOR-) and the UPI transaction ID (UTR) from your UPI app. We'll unlock what you paid for. Your purchase is delivered as access, not as money back.</p>
<h2>Failed payments</h2>
<p>If money left your account but the payment failed or wasn't completed, no purchase was made. Your bank usually returns that money to the original payment method automatically within 5–7 working days. This happens between you and your bank and isn't a refund from us.</p>
<h2>Cancellation</h2>
<p>Plans are one-time payments, not subscriptions. Nothing renews automatically, so there is nothing to cancel. A ${pass} simply ends after ${esc(st.passDays)} days.</p>`,
    shipping: `
<p>${APP} sells only digital services. Nothing is shipped physically, and there are no delivery charges.</p>
<h2>Delivery</h2>
<p>All payments are made by UPI. Your download unlocks immediately after the payment succeeds, usually within seconds.</p>
<p>Download your PDF from the editor with the <b>Download</b> button in your account, on the website or in the Android app. Downloads are not emailed.</p>
<h2>Delivery problems</h2>
<p>If your download hasn't unlocked within 30 minutes of paying, ${reachUs(st)} with your order number and we'll unlock what you paid for. Payments are not refunded; see our <a href="/refund">Cancellation and Refund Policy</a>.</p>`,
    contact: `
<p>We're happy to help with your account, payments or anything else about ${APP}.</p>
${contactBlock(st)}
<p class="muted">We reply to emails within 2 working days (Monday to Saturday, 10 am to 6 pm IST). For payment questions, include your order number (starting MIOR-) and the UPI transaction ID (UTR).</p>
<p>Forgot your password? Use <b>Log in → Forgot password?</b> on the <a href="/">website</a> to get a reset code by email.</p>`,
  };
  const updated = slug === 'contact' ? '' : `<p class="muted">Last updated: ${UPDATED}</p>`;
  return shell(LEGAL_PAGES[slug], `<h1>${LEGAL_PAGES[slug]}</h1>${updated}${bodies[slug]}`, st, { site, slug });
}

function payDone(st, ok, code, resumeId) {
  const back = resumeId ? `/#/pay/${resumeId}` : '/#/payments';
  const body = ok
    ? `<div class="ok">✅</div><h1>Payment received</h1><p>Order <b>${esc(code)}</b> is paid and your download is unlocked.</p><p>If you started on another tab or in the ${APP} app, go back there: the payment page updates by itself within a few seconds. You can close this tab.</p><p><a class="btn" href="${back}">Download my resume</a></p>`
    : `<h1>Payment not completed</h1><p>We couldn't confirm a successful payment${code ? ` for order <b>${esc(code)}</b>` : ''}. If money was taken from your account, it is confirmed automatically within a few minutes. If not, ${reachUs(st)}.</p><p><a class="btn" href="${back}">Back to ${APP}</a></p>`;
  return shell(ok ? 'Payment received' : 'Payment not completed', body, st, { noindex: true });
}

function notFound(st) {
  return shell('Page not found', `<h1>Page not found</h1><p>This page doesn't exist. Start again from the <a href="/">${APP} home page</a>.</p>`, st, { noindex: true });
}

const robots = (site) => `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /pay/\nDisallow: /download/\nDisallow: /admin\n\nSitemap: ${site}/sitemap.xml\n`;

function sitemap(site) {
  const urls = [['/', 'weekly', '1.0'], ...LEGAL.map((s) => ['/' + s, 'yearly', '0.3'])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(([u, f, p]) => `  <url><loc>${esc(site + u)}</loc><changefreq>${f}</changefreq><priority>${p}</priority></url>`).join('\n')}\n</urlset>\n`;
}

module.exports = { home, legal, payDone, notFound, robots, sitemap, LEGAL, LEGAL_PAGES };
