// Ownix O (Your future, your way. We've got you.) - single page app (website + Android app share this code).
(function () {
  const { TEMPLATES, CATEGORIES, COLORS, SAMPLE, DEFAULT_TITLES, renderResume, PRICE_LEVELS = [] } = window.ResumeTemplates;
  const tplById = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
  let appInfo = { apk: false };
  const API = window.API_BASE || '';
  const $app = document.getElementById('app');
  const $nav = document.getElementById('nav');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isAdmin = (u) => !!u && (u.role === 'admin' || u.role === 'superadmin');
  const isSuper = (u) => !!u && u.role === 'superadmin';
  const ROLE_LABEL = { superadmin: 'Super admin', admin: 'Admin' };
  const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  // ---------- state ----------
  const store = {
    get token() { try { return localStorage.getItem('mior_token'); } catch { return null; } },
    set token(v) { try { v ? localStorage.setItem('mior_token', v) : localStorage.removeItem('mior_token'); } catch {} },
  };
  let me = null;          // current user
  let config = { priceSingle: 50, pricePass: 199, passDays: 15 };
  // Plans on sale (the super admin can switch each one ON or OFF in Settings).
  const singleOn = () => config.singleOn !== false, passOn = () => config.passOn !== false;
  // "₹50 for that resume or ₹199 for a 15-day pass", with only the plans that are on sale.
  // Template price levels (Control panel > Settings): Simple costs the lowest price, each level up adds the difference.
  const tplLevel = (id) => { const t = TEMPLATES.find((x) => x.id === id); return Math.max(0, t ? PRICE_LEVELS.findIndex((cats) => [].concat(cats).includes(t.cat)) : 0); };
  const tplPrice = (id) => (+config.priceSingle || 0) + tplLevel(id) * (+config.priceStep || 0);
  const tiered = () => (+config.priceStep || 0) > 0;
  const tierList = () => (config.priceTiers || []).map((t) => `${t.label} ₹${t.price}`).join(' · ');
  const planPrices = (what = 'that resume', price = null) => [singleOn() && `${price != null ? '₹' + price : (tiered() ? 'from ' : '') + '₹' + config.priceSingle} for ${what}`, passOn() && `₹${config.pricePass} for a ${config.passDays}-day pass`].filter(Boolean).join(' or ');
  // "2 downloads a day" / "unlimited downloads" for the pass, from Settings.
  const passDl = () => (config.passDailyLimit ? `${config.passDailyLimit} download${config.passDailyLimit === 1 ? '' : 's'} a day` : 'unlimited downloads');
  // Career tools (public/career.js): on / off, and the templates only members can download.
  const toolsOn = () => !!(config.career && config.career.on) || isAdmin(me);
  const premiumTpl = (id) => !!(config.career && (config.career.premium || []).includes(id));
  const proOn = () => !!(config.career && config.career.on && config.career.pro && config.career.pro.on);
  const fmtDate = (sqlUtc) => new Date(sqlUtc.replace(' ', 'T') + 'Z').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  // ---------- api ----------
  // The server renews the login on every request (5-minute sliding session): keep the newest token.
  // Only when the stored login is still the one this request sent: another tab may have logged in since.
  function takeToken(res, sent) { const t = res.headers.get('X-Session-Token'); if (t && store.token && store.token === sent) { store.token = t; lastServer = Date.now(); } }
  let lastServer = Date.now();
  async function api(path, opts = {}) {
    const sent = store.token;
    const res = await fetch(API + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(sent ? { Authorization: 'Bearer ' + sent } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    takeToken(res, sent);
    const data = await res.json().catch(() => ({}));
    // An expired login is cleared only if it is still the stored one (an old tab must not log out a new login).
    if (res.status === 401 && sent) {
      if (store.token === sent) {
        // The login ran out while this page was open: go to the login screen (it brings them back here afterwards).
        const was = me, wasAdmin = was && isAdmin(was);
        store.token = null; me = null;
        // Only when the page showed them as logged in (an old saved login found on opening the site is just dropped).
        if (was) {
          if (!/^#\/(login|register|forgot|admin$)/.test(location.hash)) sessionStorage.setItem('mior_next', location.hash);
          const to = wasAdmin ? '#/admin' : '#/login';
          setTimeout(() => { renderNav(); if (location.hash === to) route(); else location.hash = to; toast('Your login has expired. Please log in again.', true); }, 0);
        }
      } else me = null;
    }
    // The super admin switched the website OFF while this page was open: show the closed screen.
    if (res.status === 503 && data.closed && !config.closed) { config.closed = true; config.closedMessage = data.error; setTimeout(route); }
    if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status, data });
    return data;
  }

  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = 'toast'), 2800);
  }

  async function loadMe() {
    if (!store.token) { me = null; return null; }
    try { const r = await api('/api/me'); me = r.user; markActive(); } catch { me = null; }
    return me;
  }

  // UI icons (stroke style, inherit text colour)
  const UI = {
    trend: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
    cloud: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    sparkles: '<path d="M12 3l1.9 5.8 5.8 1.9-5.8 1.9L12 18.4l-1.9-5.8-5.8-1.9 5.8-1.9z"/><path d="M19 3v4M21 5h-4"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    bars: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
    phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
    palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 1 0 0 20c1 0 1.7-.8 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7H16a6 6 0 0 0 6-6c0-4.4-4.5-8.4-10-8.4z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
    star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    layers: '<path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
    idcard: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h2M15 12h2M7 16h6"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    ticket: '<path d="M2 9a3 3 0 0 0 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 0 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    rupee: '<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3c6.7 0 6.7-10 0-10"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',
    trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    arrowL: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  };
  const ui = (name, size = 18) => `<svg class="ui-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI[name] || ''}</svg>`;

  // ---------- colour set per login ----------
  // Every login gets a new light colour set (ownova-themes.css), never the same one twice in a row for that person.
  // The choice is kept on this device per user, so it stays the same until they log out and in again.
  // Logged out, the site shows Peacock.
  const THEMES = ['peacock', 'lotus', 'marigold', 'monsoon', 'tulsi', 'jamun'];
  const themeKey = () => me && 'mior_theme_' + me.id;
  function applyTheme() {
    let t = null; try { t = me && localStorage.getItem(themeKey()); } catch {}
    const el = document.documentElement;
    if (t && t !== 'peacock' && THEMES.includes(t)) { if (el.dataset.theme !== t) el.dataset.theme = t; }
    else if (el.dataset.theme) delete el.dataset.theme;
  }
  function pickTheme() {
    if (!me) return;
    let prev = 'peacock'; try { prev = localStorage.getItem(themeKey()) || 'peacock'; } catch {}
    const choices = THEMES.filter((t) => t !== prev), t = choices[Math.floor(Math.random() * choices.length)];
    try { localStorage.setItem(themeKey(), t); } catch {}
    document.documentElement.classList.add('theme-fade'); setTimeout(() => document.documentElement.classList.remove('theme-fade'), 600);
    applyTheme();
  }

  function renderNav() {
    applyTheme();
    const h = location.hash || '#/';
    const link = (href, label, icon) => `<a href="${href}" title="${label}" aria-label="${label}" class="${h.startsWith(href) && href !== '#/' ? 'active' : ''}">${icon ? ui(icon, 16) : ''}<span>${label}</span></a>`;
    const chip = () => `<span class="user-chip" title="${esc(me.email)}"><span class="av">${esc((me.name || '?').trim()[0] || '?').toUpperCase()}</span><span class="nm">${esc((me.name || '').trim())}</span>${isAdmin(me) ? `<span class="role-tag ${me.role}">${ROLE_LABEL[me.role]}</span>` : ''}</span>`;
    $nav.classList.toggle('nav-admin', !!me && isAdmin(me));
    if (!me) {
      // Customers see no Log in / Sign up: the account page appears only when they press Download.
      // Admins use their own link, /admin.
      $nav.innerHTML = `${link('#/templates', 'Templates', 'grid')}${toolsOn() ? link('#/tools', 'Career tools', 'sparkles') + link('#/learn', 'Education', 'cap') : ''}`;
    } else if (isAdmin(me)) {
      $nav.innerHTML = `<a href="#/admin" title="Control panel" aria-label="Control panel" class="cp-link ${h.startsWith('#/admin') ? 'active' : ''}">${ui('shield', 16)}<span>Control panel</span></a>${link('#/dashboard', 'My resumes', 'file')}${link('#/tools', 'Career tools', 'sparkles')}${link('#/learn', 'Education', 'cap')}${link('#/jobs', 'Jobs', 'briefcase')}${chip()}<button id="logout" title="Log out">${ui('logout', 16)}</button>`;
    } else {
      // Credits (or the member badge) sit in the bar, so the customer always sees what they have left.
      const wallet = !toolsOn() ? '' : `<a href="#/upgrade" class="wallet ${me.member ? 'pro' : ''} ${h.startsWith('#/upgrade') ? 'active' : ''}" title="${me.member ? 'Member: unlimited career tools' : 'Your credits for the career tools'}">${ui(me.member ? 'star' : 'zap', 14)}<b>${me.member ? 'Member' : (me.credits ?? 0)}</b></a>`;
      $nav.innerHTML = `${link('#/dashboard', 'My resumes', 'file')}${toolsOn() ? link('#/tools', 'Career tools', 'sparkles') + link('#/learn', 'Education', 'cap') + link('#/jobs', 'Jobs', 'briefcase') : ''}${link('#/templates', 'Templates', 'grid')}${link('#/payments', 'Payments', 'rupee')}${wallet}${chip()}<button id="logout" title="Log out">${ui('logout', 16)}</button>`;
    }
    const lo = document.getElementById('logout');
    if (lo) lo.onclick = () => {
      const wasAdmin = isAdmin(me), to = wasAdmin ? '#/admin' : '#/';
      store.token = null; me = null;
      if (location.hash === to) route(); else location.hash = to;   // same address: draw the page again
      toast('Logged out');
    };
  }

  const careerExt = {};   // filled by public/career.js (see the end of this file)

  // ---------- router ----------
  const routes = [
    [/^#?\/?$/, viewHome],
    [/^#\/templates$/, viewTemplates],
    [/^#\/login$/, () => viewAuth('login')],
    [/^#\/register$/, () => viewAuth('register')],
    [/^#\/forgot$/, viewForgot],
    [/^#\/dashboard$/, guard(viewDashboard)],
    [/^#\/edit\/new$/, () => viewEditor('new')],     // guest draft: build first, sign up only when downloading
    [/^#\/edit\/(\d+)$/, guard(viewEditor)],
    [/^#\/pay\/(\d+)$/, guard(viewPay)],
    [/^#\/pass$/, guard(() => viewPay(null))],
    [/^#\/payments$/, guard(viewPayments)],
    // /admin: the Control panel for admins; anyone else (logged out, or a customer account) gets the Admin login.
    [/^#\/admin$/, () => (me && isAdmin(me) ? viewAdmin() : viewAdminLogin())],
  ];
  function guard(fn, admin) {
    return (...args) => {
      if (!me) { sessionStorage.setItem('mior_next', location.hash); location.hash = '#/login'; return; }
      if (admin && !isAdmin(me)) { location.hash = '#/dashboard'; return; }
      return fn(...args);
    };
  }
  // Prices and plans can be changed in the Control panel at any time, so every page change fetches the latest
  // settings (a tab or the Android app may stay open for days). Skipped when fetched in the last few seconds.
  let configAt = 0;
  async function refreshConfig() {
    if (Date.now() - configAt < 3000) return;
    try { config = await api('/api/config'); configAt = Date.now(); } catch {}
  }
  async function route() {
    await refreshConfig();
    renderNav();
    window.scrollTo(0, 0);
    const h = location.hash || '#/';
    // Website switched OFF by the super admin: only admins get in. The login page stays, so an admin can log in.
    if (config.closed && !isAdmin(me) && !/^#\/(login|forgot|reset|admin$)/.test(h)) {
      $app.innerHTML = `<div class="card" style="max-width:520px;margin:60px auto;text-align:center;padding:36px 24px">
        <div style="font-size:44px;line-height:1">🔒</div>
        <h1 style="margin:14px 0 8px;font-size:24px">We are closed right now</h1>
        <p class="muted" id="closedMsg" style="margin:0 0 22px"></p>
        <a class="small muted" href="#/admin">Admin login</a></div>`;
      document.getElementById('closedMsg').textContent = config.closedMessage || 'The website is closed right now. Please come back later.';
      return;
    }
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) { try { await fn(...m.slice(1)); } catch (e) { if (config.closed && !isAdmin(me)) return route(); $app.innerHTML = `<div class="card">${esc(e.message)}</div>`; } return; }
    }
    location.hash = '#/';
  }
  window.addEventListener('hashchange', route);

  // ---------- views ----------
  function thumb(tplId, data = SAMPLE, inner = '') {
    return `<div class="tpl-thumb"><div class="scale">${renderResume(data, tplId)}</div>${inner}</div>`;
  }
  // Scale every thumbnail so the A4 page fills its card width exactly.
  function fitThumbs() {
    document.querySelectorAll('.tpl-thumb').forEach((t) => {
      const sc = t.querySelector('.scale'); if (!sc || !t.clientWidth) return;
      const k = t.clientWidth / 794;
      sc.style.transform = `scale(${k})`;
      t.style.height = Math.round(t.clientWidth * 1.15) + 'px';
    });
  }
  new MutationObserver(() => requestAnimationFrame(fitThumbs)).observe(document.body, { childList: true, subtree: true });

  // ---------- 3D tilt ----------
  // On a computer with a mouse, resume, template, tool, course and plan cards tilt toward the pointer and a soft light
  // follows it (styles in ownova-3d.css). Phones, touch screens and "reduce motion" keep them flat.
  (function tilt3d() {
    if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const SEL = '.tpl-card, .r-card, .tool-tile, .l-card, .plan, .price-card, .kpi', MAX = 6;
    let cur = null, raf = 0, last = null;
    const reset = (el) => { el.classList.remove('is-tilting'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); };
    document.addEventListener('pointerover', (e) => { const el = e.target.closest && e.target.closest(SEL); if (el) el.classList.add('tilt3d'); }, { passive: true });
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest && e.target.closest(SEL);
      if (cur && cur !== el) reset(cur);
      cur = el; last = e;
      if (!el || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (!cur || !last) return;
        const r = cur.getBoundingClientRect(), x = (last.clientX - r.left) / r.width, y = (last.clientY - r.top) / r.height;
        cur.classList.add('tilt3d', 'is-tilting');
        const m = cur.matches('.plan, .price-card') ? 3 : cur.matches('.kpi') ? 8 : MAX;   // cards full of text tilt less, so the words stay crisp
        cur.style.setProperty('--ry', ((x - .5) * 2 * m).toFixed(2) + 'deg');
        cur.style.setProperty('--rx', ((.5 - y) * 2 * m).toFixed(2) + 'deg');
        cur.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); cur.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (cur) reset(cur); cur = null; }, { passive: true });
    window.addEventListener('blur', () => { if (cur) reset(cur); cur = null; });
  })();

  // ---------- rupee sign ----------
  // Some browsers and phones draw ₹ from a font where it has almost no width, so it lands on top of the digits (₹5 → "₹" over "5").
  // Every ₹ on screen is put in its own small box (.rs in theme.css) that always keeps its room, whatever font draws it.
  const RS_SKIP = 'script,style,textarea,input,select,option,title,.rs,.resume,[contenteditable]';
  function wrapRupees(root) {
    if (!root || !root.querySelectorAll) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.nodeValue.includes('₹') && !(n.parentElement && n.parentElement.closest(RS_SKIP)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const list = []; while (walk.nextNode()) list.push(walk.currentNode);
    list.forEach((n) => {
      const frag = document.createDocumentFragment();
      n.nodeValue.split('₹').forEach((part, i) => {
        if (i) { const sp = document.createElement('span'); sp.className = 'rs'; sp.textContent = '₹'; frag.appendChild(sp); }
        if (part) frag.appendChild(document.createTextNode(part));
      });
      n.replaceWith(frag);
    });
  }
  let rsQueued = false;
  new MutationObserver(() => { if (!rsQueued) { rsQueued = true; requestAnimationFrame(() => { rsQueued = false; wrapRupees(document.body); }); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', () => requestAnimationFrame(fitThumbs));
  // Template card: thumbnail, badge, hover actions.
  function tplCard(t, data = SAMPLE, active = false) {
    return `<div class="tpl-card ${active ? 'active' : ''}" data-cat="${t.cat}" data-ats="${t.ats ? 1 : 0}">
      ${t.tag ? `<span class="tpl-tag tag-${t.tag.toLowerCase()}">${t.tag}</span>` : ''}
      ${thumb(t.id, data, `<div class="tpl-actions"><button class="btn btn-primary btn-sm" data-use="${t.id}">${active ? '✓ In use' : 'Use this template'}</button><button class="btn btn-ghost btn-sm" data-preview="${t.id}">Preview</button></div>`)}
      <div class="meta"><b>${t.name}${t.ats ? ' <span class="ats-chip">ATS ✓</span>' : ''}${premiumTpl(t.id) ? ' <span class="prem-chip" title="Members can download this template">★ Premium</span>' : ''}</b><span class="small muted">${t.desc}</span><span class="swatch" style="background:${t.accent}"></span>${premiumTpl(t.id) ? '<span class="tpl-price" title="Included in membership">Members</span>' : singleOn() ? `<span class="tpl-price" title="Download price for this template">₹${tplPrice(t.id)}</span>` : ''}</div>
    </div>`;
  }
  // Simple modal dialog. Returns the panel element; closes on backdrop click, ✕ or Escape.
  function openModal(html, wide) {
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `<div class="modal-panel ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><button class="modal-x" aria-label="Close">✕</button>${html}</div>`;
    // Closing fades out quickly (motion.css), then the pop-up is removed.
    const close = () => { if (wrap.classList.contains('m-out')) return; document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; wrap.classList.add('m-out'); setTimeout(() => wrap.remove(), 150); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.classList.contains('modal-x')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap); document.body.style.overflow = 'hidden';
    wrap.close = close;
    return wrap;
  }
  function previewTemplate(id, data, onUse) {
    const t = tplById(id);
    const m = openModal(`<div class="row" style="margin-bottom:12px"><h2 style="margin:0">${t.name}</h2><span class="muted small">${t.desc}</span><span class="spacer"></span>
      <button class="btn btn-primary btn-sm" id="mUse">Use this template</button></div>
      <div class="modal-preview"><div class="modal-scale">${renderResume(data || SAMPLE, id)}</div></div>`, true);
    const box = m.querySelector('.modal-preview'), sc = m.querySelector('.modal-scale');
    const k = Math.min(1, (box.clientWidth - 8) / 794); sc.style.transform = `scale(${k})`; box.style.height = sc.firstElementChild.offsetHeight * k + 8 + 'px';
    m.querySelector('#mUse').onclick = () => { m.close(); onUse(id); };
  }
  const appButton = () => appInfo.apk && !isNative()
    ? `<a class="btn btn-app" href="/download/app" download><svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85a.637.637 0 0 0-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67a.643.643 0 0 0-.87-.2c-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52M7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5m10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5"/></svg> Download Android app</a>` : '';

  function viewHome() {
    const paper = (id, cls) => `<div class="float-paper ${cls}"><div class="fp-scale">${renderResume(SAMPLE, id)}</div></div>`;
    const features = [
      ['eye', 'Live preview', 'Every change appears on your resume instantly while you type.'],
      ['palette', `${TEMPLATES.length} designer templates`, `Creative, professional, elegant and ATS-friendly designs in ${COLORS.length} colours.`],
      ['edit', 'Rename any section', 'Call it “Work History”, add “Internships”, or create any section you need.'],
      ['camera', 'Photo &amp; personal details', 'Photo, date of birth, address and declaration: everything Indian resumes need.'],
      ['bars', 'Skill ratings', 'Add a level like React:5 and get rating bars or dots automatically.'],
      ['phone', 'Android app', 'The same account and resumes on your phone. Free to download.'],
    ];
    const faqs = [
      ['Is it free?', `Building, editing and previewing are completely free, with all ${TEMPLATES.length} templates. You pay only when you download a clean PDF.`],
      ['How do I pay?', `Press Download, ${singleOn() && passOn() ? 'choose' : 'pay'} ${planPrices()}, pay with any UPI app (Google Pay, PhonePe, Paytm, BHIM…), and the PDF downloads straight away.`],
      ['When does my download unlock?', 'Within seconds of a successful payment. The payment page shows "Payment received" and a Download PDF now button.'],
      ...(singleOn() && tiered() ? [['Why do templates have different prices?', `The download price depends on the template's style: ${tierList()}. If you switch a paid resume to a higher-priced template before downloading it, you pay only the difference.${passOn() ? ` The ${config.passDays}-day pass covers every template.` : ''}`]] : []),
      ['Can I edit after paying?', `Yes, until you download. ${tiered() ? 'The template price' : '₹' + config.priceSingle} covers one version: make your changes, download, and download that same version again whenever you like. Changing it after downloading needs a new payment.${passOn() ? ` Want to keep editing? The ${config.passDays}-day pass allows unlimited changes with ${passDl()}.` : ''}`],
      ['Will my resume pass ATS filters?', `Pick any template marked “ATS ✓” (${TEMPLATES.filter((t) => t.ats).length} of them, see the ATS-friendly filter). Every PDF is made with real, selectable text, so applicant tracking systems can read it.`],
    ];
    $app.innerHTML = `
      <section class="home-hero bleed">
        <div class="mesh"><i class="m1"></i><i class="m2"></i><i class="m3"></i></div>
        <div class="hero-grid">
          <div class="hero-copy">
            <div class="hero-kicker">${ui('sparkles', 14)} ${TEMPLATES.length} designer templates · free to build</div>
            <h1>Make your <span class="grad-text">own resume</span> that gets noticed.</h1>
            <p class="lead">Pick a stunning template, fill in your details and watch your resume come alive. Download a polished PDF in one click.</p>
            <div class="cta-row">
              <a class="btn btn-primary btn-lg" href="${me ? '#/dashboard' : '#/templates'}">${ui('zap', 18)} ${me ? 'Go to my resumes' : 'Create my resume free'}</a>
              <a class="btn btn-ghost btn-lg" href="#/templates">${ui('layers', 18)} Browse templates</a>
            </div>
            <ul class="ticks"><li>${ui('check', 16)} Free to build &amp; preview</li><li>${ui('check', 16)} ATS-friendly options</li><li>${ui('check', 16)} Works on Android</li></ul>
          </div>
          <div class="hero-stage" aria-hidden="true">
            ${paper('timeline', 'fp1')}${paper('coder', 'fp2')}${paper('aurora', 'fp3')}
            <div class="float-chip c1">${ui('check', 14)} Auto-saved</div>
            <div class="float-chip c2">${ui('download', 14)} PDF ready</div>
            <div class="float-chip c3">${ui('palette', 14)} ${COLORS.length} colours</div>
          </div>
        </div>
      </section>

      <section class="stats-strip">
        <div><b>${TEMPLATES.length}</b><span>Templates</span></div>
        <div><b>${COLORS.length}</b><span>Colours</span></div>
        <div><b>15+</b><span>Resume sections</span></div>
        <div><b>1-click</b><span>PDF download</span></div>
      </section>

      <section class="home-sec">
        <div class="sec-head center"><span class="eyebrow">Why Ownix O</span><h2>Everything you need for a standout resume</h2></div>
        <div class="feature-grid">${features.map(([i, t, d]) => `<div class="feature"><div class="f-ico">${ui(i, 22)}</div><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
      </section>

      ${toolsOn() && careerExt.homeSection ? careerExt.homeSection() : ''}

      <section class="home-sec">
        <div class="sec-head split"><div><span class="eyebrow">Templates</span><h2>Designed to impress</h2></div><a class="btn btn-ghost" href="#/templates">See all ${TEMPLATES.length} →</a></div>
        <div class="tpl-grid">${TEMPLATES.slice(0, 8).map((t) => tplCard(t)).join('')}</div>
      </section>

      <section class="home-sec">
        <div class="sec-head center"><span class="eyebrow">How it works</span><h2>Your resume in 3 easy steps</h2></div>
        <div class="steps3">
          <div class="step"><div class="step-n">1</div><div class="step-ico">${ui('grid', 24)}</div><h3>Choose a template</h3><p>Browse ${TEMPLATES.length} designs and preview each one full size.</p></div>
          <div class="step"><div class="step-n">2</div><div class="step-ico">${ui('edit', 24)}</div><h3>Fill in your details</h3><p>Type your experience, education and skills. Everything saves automatically.</p></div>
          <div class="step"><div class="step-n">3</div><div class="step-ico">${ui('download', 24)}</div><h3>Download your PDF</h3><p>Pay securely by UPI, card or net banking when you are happy with it, and download a clean PDF.</p></div>
        </div>
      </section>

      <section class="home-sec" id="pricing">
        <div class="sec-head center"><span class="eyebrow">Pricing</span><h2>Simple, honest pricing</h2><p class="muted">Build and preview free. Pay only when you download.</p></div>
        <div class="price-grid">
          <div class="price-card"><div class="p-ico">${ui('edit', 20)}</div><h3>Free</h3><div class="amt">₹0</div><p class="muted small">To build and preview</p>
            <ul><li>${ui('check', 15)} All ${TEMPLATES.length} templates</li><li>${ui('check', 15)} Unlimited edits</li><li>${ui('check', 15)} Live preview &amp; auto-save</li></ul>
            <a class="btn btn-ghost" href="${me ? '#/dashboard' : '#/templates'}">Start free</a></div>
          ${!singleOn() ? '' : `<div class="price-card"><div class="p-ico">${ui('file', 20)}</div><h3>Single resume</h3><div class="amt">${tiered() ? '<small>from </small>' : ''}₹${config.priceSingle}<small> / resume</small></div><p class="muted small">${tiered() ? `By template style: ${tierList()}` : 'One-time, for one resume'}</p>
            <ul><li>${ui('check', 15)} Clean PDF, no watermark</li><li>${ui('check', 15)} Re-download the same version free</li><li>${ui('check', 15)} UPI, card or net banking</li></ul>
            <a class="btn btn-ghost" href="${me ? '#/dashboard' : '#/templates'}">Get started</a></div>`}
          ${!passOn() ? '' : `<div class="price-card featured"><span class="ribbon">Best value</span><div class="p-ico">${ui('ticket', 20)}</div><h3>${config.passDays}-day pass</h3><div class="amt">₹${config.pricePass}</div><p class="small">Perfect while job hunting</p>
            <ul><li>${ui('check', 15)} Unlimited edits, ${passDl()}</li><li>${ui('check', 15)} All your resumes</li><li>${ui('check', 15)} Every template &amp; colour</li></ul>
            <a class="btn btn-white" href="${me ? '#/dashboard' : '#/templates'}">Get the pass</a></div>`}
          ${!proOn() ? '' : `<div class="price-card"><div class="p-ico">${ui('star', 20)}</div><h3>Membership</h3><div class="amt">₹${config.career.pro.month}<small> / month</small></div><p class="muted small">or ₹${config.career.pro.year} a year</p>
            <ul><li>${ui('check', 15)} Unlimited career tools</li><li>${ui('check', 15)} Unlimited resume downloads</li><li>${ui('check', 15)} Premium templates</li></ul>
            <a class="btn btn-ghost" href="#/upgrade">See membership</a></div>`}
        </div>
      </section>

      <section class="home-sec faq">
        <div class="sec-head center"><span class="eyebrow">FAQ</span><h2>Questions? Answers.</h2></div>
        ${faqs.map(([q, a], i) => `<details class="faq-item" ${i === 0 ? 'open' : ''}><summary>${q}</summary><p>${a}</p></details>`).join('')}
      </section>

      <section class="cta-band">
        <div><h2>Ready to build your resume?</h2><p>Start now. It's free to build and preview.</p></div>
        <div class="cta-row"><a class="btn btn-white btn-lg" href="${me ? '#/dashboard' : '#/templates'}">${ui('zap', 18)} ${me ? 'Open my resumes' : 'Create my resume'}</a>${appButton()}</div>
      </section>

      <footer class="site-foot">
        <div class="brand-foot"><img src="/ownova-swing-anim.svg" alt="" width="36" height="36"><div><b>Ownix<span class="zoka-o">O</span></b><span>Your future, your way. We've got you.</span></div></div>
        <nav><a href="#/templates">Templates</a><a href="#/" data-pricing>Pricing</a>${me ? '<a href="#/dashboard">My resumes</a>' : ''}${appInfo.apk && !isNative() ? '<a href="/download/app" download>Android app</a>' : ''}</nav>
        <div class="copy">© ${new Date().getFullYear()} Ownix O</div>
      </footer>`;
    bindTplCards($app, createResume);
    const pr = $app.querySelector('[data-pricing]');
    if (pr) pr.onclick = (e) => { e.preventDefault(); document.getElementById('pricing').scrollIntoView({ behavior: 'smooth' }); };
  }
  function bindTplCards(root, onUse, data) {
    root.querySelectorAll('[data-use]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); onUse(b.dataset.use); }));
    root.querySelectorAll('[data-preview]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); previewTemplate(b.dataset.preview, data, onUse); }));
    root.querySelectorAll('.tpl-card').forEach((c) => (c.onclick = () => previewTemplate(c.querySelector('[data-preview]').dataset.preview, data, onUse)));
  }

  function viewTemplates() {
    $app.innerHTML = `
      <div class="page-head"><span class="eyebrow">Templates</span><h1>Choose a template</h1></div>
      <p class="muted">${TEMPLATES.length} designs. Tap one to preview it. You can switch template and colour any time while editing.</p>
      <div class="filters" id="filters">${CATEGORIES.map(([k, l]) => `<button data-f="${k}" class="${k === 'all' ? 'active' : ''}">${l} <span>${k === 'all' ? TEMPLATES.length : TEMPLATES.filter((t) => (k === 'ats' ? t.ats : t.cat === k)).length}</span></button>`).join('')}</div>
      <div class="tpl-grid" id="tplGrid">${TEMPLATES.map((t) => tplCard(t)).join('')}</div>`;
    bindTplCards($app, createResume);
    $app.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => {
      $app.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('active', x === b));
      $app.querySelectorAll('#tplGrid .tpl-card').forEach((c) => (c.style.display = b.dataset.f === 'all' || c.dataset.cat === b.dataset.f || (b.dataset.f === 'ats' && c.dataset.ats === '1') ? '' : 'none'));
    }));
  }

  // A guest's resume lives on this device until they sign up (asked only when they press Download).
  const draft = {
    get() { try { const d = JSON.parse(localStorage.getItem('mior_draft') || 'null'); return d && d.template && d.data ? d : null; } catch { return null; } },
    set(d) { try { localStorage.setItem('mior_draft', JSON.stringify(d)); return true; } catch { return false; } },
    clear() { localStorage.removeItem('mior_draft'); sessionStorage.removeItem('mior_draft_pay'); },
  };
  // After log in / sign up: put the guest's draft into their account. Returns the new resume, or null when there is none.
  async function claimDraft() {
    const d = draft.get();
    if (!d) return null;
    const data = { ...d.data };
    if (!data.fullName) data.fullName = me.name;
    if (!data.email) data.email = me.email;
    const r = await api('/api/resumes', { method: 'POST', body: { title: d.title || 'My Resume', template: d.template, data } });
    draft.clear();
    return r;
  }
  async function createResume(template) {
    if (!me) {
      // No account needed yet: start (or keep) a draft on this device and open the editor.
      const old = draft.get();
      if (old && !confirm('You already started a resume on this device.\n\nOK: start a new one with this template (the old one is replaced).\nCancel: keep the old one and open it.')) { location.hash = '#/edit/new'; return; }
      draft.set({ title: 'My Resume', template, data: { customSections: [], accent: tplById(template).accent, experience: [{}], education: [{}], nationality: 'Indian', declaration: 'I hereby declare that the information given above is true to the best of my knowledge.' } });
      location.hash = '#/edit/new';
      return;
    }
    let r;
    try {
      r = await api('/api/resumes', { method: 'POST', body: { title: 'My Resume', template, data: { customSections: [], fullName: me.name, email: me.email, accent: tplById(template).accent, experience: [{}], education: [{}], nationality: 'Indian', declaration: 'I hereby declare that the information given above is true to the best of my knowledge.' } } });
    } catch (ex) { toast(ex.message, true); location.hash = '#/dashboard'; return; }
    location.hash = '#/edit/' + r.id;
  }

  // Admin login: its own page at /admin (#/admin). Only admin accounts get in.
  // Ownix O logo + name + tagline, used on every login screen (customer and admin).
  const BRAND_TAG = "Your future, your way. We've got you.";
  const brandLock = (cls = '') => `<div class="brand-lock ${cls}"><img src="/ownova-swing-anim.svg" alt="Ownix O logo" width="56" height="56"><div><div class="bl-name">Ownix<b class="zoka-o">O</b></div><div class="bl-tag">${BRAND_TAG}</div></div></div>`;

  function viewAdminLogin() {
    $app.innerHTML = `
      <div class="admin-login card">
        ${brandLock('center')}
        <div class="eyebrow">${ui('shield', 13)} Control centre</div>
        <h1>Admin login</h1>
        <p class="muted small">For the website's administrators only.</p>
        ${me && !isAdmin(me) ? `<div class="notice warn small" style="text-align:left;margin:-6px 0 16px">You are logged in as the customer <b>${esc(me.name)}</b> (${esc(me.email)}). Log in with an admin account below to open the Control panel.</div>` : ''}
        <form id="adminForm" novalidate>
          <div class="field"><label for="email">Email</label><div class="input-ico">${ui('mail', 17)}<input id="email" type="email" autocomplete="username" placeholder="admin@email.com" required></div></div>
          <div class="field"><div class="row" style="justify-content:space-between"><label for="password">Password</label><a class="small" href="#/forgot">Forgot password?</a></div>
            <div class="input-ico">${ui('lock', 17)}<input id="password" type="password" autocomplete="current-password" placeholder="Your password" required>
            <button type="button" class="pw-toggle" aria-label="Show password">${ui('eye', 17)}</button></div></div>
          <div class="error" id="err"></div>
          <button class="btn btn-primary btn-lg" style="width:100%" type="submit">${ui('shield', 17)} Log in to Control panel</button>
        </form>
      </div>`;
    $app.querySelector('.pw-toggle').onclick = (e) => { const i = document.getElementById('password'); i.type = i.type === 'password' ? 'text' : 'password'; e.currentTarget.classList.toggle('on'); };
    document.getElementById('adminForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const r = await api('/api/auth/login', { method: 'POST', body: { email: email.value, password: password.value } });
        store.token = r.token; await loadMe();
        if (!isAdmin(me)) { store.token = null; me = null; renderNav(); throw new Error('This login is only for admins.'); }
        pickTheme();
        toast(`Welcome back, ${me.name}`);
        sessionStorage.removeItem('mior_next');
        location.hash = '#/admin'; route();
      } catch (err) { document.getElementById('err').textContent = err.message; btn.disabled = false; }
    };
  }

  function viewAuth(mode) {
    if (me) { location.hash = isAdmin(me) ? '#/admin' : '#/dashboard'; return; }
    const login = mode === 'login';
    $app.innerHTML = `
      <div class="auth-shell">
        <div class="auth-side">
          <div class="mesh"><i class="m1"></i><i class="m2"></i></div>
          <div class="auth-side-in">
            ${brandLock('light')}
            <h2>${login ? 'Welcome back!' : 'Your next job starts here.'}</h2>
            <p>${login ? 'Log in to continue editing your resumes.' : `Create a free account and build a resume with ${TEMPLATES.length} designer templates.`}</p>
            <ul class="ticks light"><li>${ui('check', 16)} Live preview while you type</li><li>${ui('check', 16)} Rename and add your own sections</li><li>${ui('check', 16)} Free to build &amp; preview</li></ul>
            <div class="auth-papers"><div class="ap ap1"><div class="fp-scale">${renderResume(SAMPLE, 'elegant')}</div></div><div class="ap ap2"><div class="fp-scale">${renderResume(SAMPLE, 'infographic')}</div></div></div>
          </div>
        </div>
        <div class="auth-main">
          <div class="tabs"><button data-m="login" class="${login ? 'active' : ''}">Log in</button><button data-m="register" class="${login ? '' : 'active'}">Sign up</button></div>
          <h1 class="auth-title">${login ? 'Log in to your account' : 'Create your free account'}</h1>
          ${draft.get() && sessionStorage.getItem('mior_draft_pay') === '1' ? `<div class="notice info small" id="draftNote" style="margin-bottom:12px">${ui('check', 14)} <b>Your resume is ready.</b> ${login ? 'Log in' : 'Create a free account'} to save it and go to payment. Nothing you typed is lost.</div>` : ''}
          <form id="authForm" novalidate>
            ${login ? '' : `<div class="field"><label for="name">Full name</label><div class="input-ico">${ui('user', 17)}<input id="name" autocomplete="name" placeholder="e.g. Priya Sharma" required></div></div>`}
            <div class="field"><label for="email">Email</label><div class="input-ico">${ui('mail', 17)}<input id="email" type="email" autocomplete="email" placeholder="you@email.com" required></div></div>
            <div class="field"><div class="row" style="justify-content:space-between"><label for="password">Password</label>${login ? '<a class="small" href="#/forgot">Forgot password?</a>' : ''}</div>
              <div class="input-ico">${ui('lock', 17)}<input id="password" type="password" autocomplete="${login ? 'current-password' : 'new-password'}" placeholder="${login ? 'Your password' : 'At least 8 characters'}" required ${login ? '' : 'minlength="8"'}>
              <button type="button" class="pw-toggle" aria-label="Show password">${ui('eye', 17)}</button></div></div>
            <div class="error" id="err"></div>
            <button class="btn btn-primary btn-lg" style="width:100%" type="submit">${login ? 'Log in' : 'Create account'}</button>
          </form>
          <p class="small muted center" style="margin-top:16px">${login ? `New here? <a href="#/register">Create a free account</a>` : `Already have an account? <a href="#/login">Log in</a>`}</p>
        </div>
      </div>`;
    $app.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => (location.hash = '#/' + b.dataset.m)));
    $app.querySelector('.pw-toggle').onclick = (e) => { const i = document.getElementById('password'); i.type = i.type === 'password' ? 'text' : 'password'; e.currentTarget.classList.toggle('on'); };
    // Logged in (log in or sign-up): carry on where the visitor was going.
    async function signedIn(r) {
        store.token = r.token; await loadMe(); pickTheme();
        toast(mode === 'login' ? `Welcome back, ${me.name}` : `Account created${toolsOn() && me.credits ? `. You have ${me.credits} free credits for the career tools` : ''}`);
        const newTpl = sessionStorage.getItem('mior_newtpl'); sessionStorage.removeItem('mior_newtpl');
        const next = sessionStorage.getItem('mior_next'); sessionStorage.removeItem('mior_next');
        // The resume built before signing up goes into the account; if they pressed Download, straight on to payment.
        if (draft.get() && !isAdmin(me)) {
          const toPay = sessionStorage.getItem('mior_draft_pay') === '1';
          try { const saved = await claimDraft(); location.hash = (toPay ? '#/pay/' : '#/edit/') + saved.id; return; }
          catch (ex) { toast('Your resume could not be saved to your account: ' + ex.message, true); }
        }
        if (newTpl && !isAdmin(me)) return createResume(newTpl);
        location.hash = next || (isAdmin(me) ? '#/admin' : '#/dashboard');
    }

    document.getElementById('authForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const refCode = (() => { try { const r = JSON.parse(localStorage.getItem('mior_ref') || 'null'); return r && Date.now() - r.at < 30 * 86400000 ? r.code : ''; } catch { return ''; } })();
        const body = { email: email.value, password: password.value, ...(mode === 'register' ? { name: document.getElementById('name').value, ...(refCode && { ref: refCode }) } : {}) };
        const r = await api('/api/auth/' + mode, { method: 'POST', body });
        if (mode === 'register') try { localStorage.removeItem('mior_ref'); } catch {}
        await signedIn(r);
      } catch (err) { document.getElementById('err').textContent = err.message; btn.disabled = false; }
    };
  }

  const paiseText = (v) => (v % 100 ? (v / 100).toFixed(2) : String(v / 100));
  const rupees = (p) => '₹' + (p.amount_paise != null ? paiseText(p.amount_paise) : p.amount);

  function viewForgot() {
    let email = '', cooldown = 0, timer = null;
    const shell = (inner) => { $app.innerHTML = `<div class="auth-wrap card">${inner}<p class="small" style="margin-top:14px"><a href="#/login">← Back to log in</a></p></div>`; };
    function stepEmail() {
      shell(`${brandLock('center')}
        <h2>Forgot password?</h2>
        <p class="muted small">Enter the email you signed up with. We'll email you a 6-digit code to set a new password.</p>
        <form id="fg" novalidate>
          <div class="field"><label for="fgEmail">Email</label><div class="input-ico">${ui('mail', 17)}<input id="fgEmail" type="email" autocomplete="email" placeholder="you@email.com" value="${esc(email)}" required></div></div>
          <div class="error" id="err"></div>
          <button class="btn btn-primary btn-lg" style="width:100%" type="submit">Email me a code</button>
        </form>
        <p class="small center" style="margin-top:12px"><button class="link-btn" id="haveCode" type="button">I already have a code</button></p>`);
      document.getElementById('haveCode').onclick = () => {
        email = fgEmail.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { document.getElementById('err').textContent = 'Enter your email first.'; fgEmail.focus(); return; }
        stepCode(true);
      };
      document.getElementById('fg').onsubmit = async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button'); btn.disabled = true;
        try { email = fgEmail.value.trim(); await api('/api/auth/forgot', { method: 'POST', body: { email } }); stepCode(); }
        catch (err) { document.getElementById('err').textContent = err.message; btn.disabled = false; }
      };
    }
    function stepCode(haveCode = false) {
      shell(`${brandLock('center')}
        <h2>Check your email</h2>
        <p class="muted small">${haveCode ? `Enter the 6-digit code from your email for <b>${esc(email)}</b>, then choose a password.` : `If <b>${esc(email)}</b> has an account, we sent a 6-digit code to it. It is valid for 15 minutes. Check your spam folder too.`}</p>
        <form id="rs" novalidate>
          <div class="field"><label for="code">6-digit code</label><input id="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" required></div>
          <div class="field"><label for="np">New password</label><div class="input-ico">${ui('lock', 17)}<input id="np" type="password" autocomplete="new-password" placeholder="At least 8 characters" minlength="8" required>
            <button type="button" class="pw-toggle" aria-label="Show password">${ui('eye', 17)}</button></div></div>
          <div class="field"><label for="np2">Repeat new password</label><div class="input-ico">${ui('lock', 17)}<input id="np2" type="password" autocomplete="new-password" required></div></div>
          <div class="error" id="err"></div>
          <button class="btn btn-primary btn-lg" style="width:100%" type="submit">Set new password</button>
        </form>
        <div class="row small" style="margin-top:12px;justify-content:space-between"><a href="#" id="chg">Use a different email</a><button class="link-btn" id="resend" type="button"></button></div>`);
      const codeIn = document.getElementById('code');
      codeIn.oninput = () => { codeIn.value = codeIn.value.replace(/\D/g, '').slice(0, 6); };
      codeIn.focus();
      $app.querySelector('.pw-toggle').onclick = (e) => { [np, np2].forEach((i) => (i.type = i.type === 'password' ? 'text' : 'password')); e.currentTarget.classList.toggle('on'); };
      document.getElementById('chg').onclick = (e) => { e.preventDefault(); clearInterval(timer); stepEmail(); };
      const resend = document.getElementById('resend');
      const tick = () => { resend.disabled = cooldown > 0; resend.textContent = cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'; if (cooldown > 0) cooldown--; else clearInterval(timer); };
      cooldown = haveCode ? 0 : 60; clearInterval(timer); timer = setInterval(tick, 1000); tick();
      resend.onclick = async () => { try { await api('/api/auth/forgot', { method: 'POST', body: { email } }); toast('A new code was sent'); cooldown = 60; clearInterval(timer); timer = setInterval(tick, 1000); tick(); } catch (err) { toast(err.message, true); } };
      document.getElementById('rs').onsubmit = async (e) => {
        e.preventDefault();
        const err = document.getElementById('err');
        if (codeIn.value.length !== 6) { err.textContent = 'Enter the 6-digit code from the email.'; return; }
        if (np.value !== np2.value) { err.textContent = 'The two passwords do not match.'; return; }
        try {
          const r = await api('/api/auth/reset', { method: 'POST', body: { email, code: codeIn.value, password: np.value } });
          clearInterval(timer); store.token = r.token; await loadMe();
          toast('Password changed. You are logged in.');
          location.hash = isAdmin(me) ? '#/admin' : '#/dashboard';
        } catch (ex) { err.textContent = ex.message; }
      };
    }
    stepEmail();
  }

  function accessNotice() {
    if (me.member && !isAdmin(me)) return `<div class="notice ok">✔ You are a member until <b>${esc(fmtDate(me.memberUntil))}</b>: unlimited career tools and resume downloads. <a href="#/upgrade">Membership</a></div>`;
    if (me.passUntil) return `<div class="notice ok">✔ ${config.passDays}-day pass active until <b>${esc(fmtDate(me.passUntil))}</b>: ${passDl()}, any resume.${passOn() ? ' <a href="#/pass">Extend it</a>' : ''}</div>`;
    return `<div class="notice info">Build and preview for free. When you press <b>Download</b>, pay ${planPrices()}${passOn() ? ` (${passDl()})` : ''}.</div>`;
  }

  async function viewDashboard() {
    await loadMe(); renderNav();
    const list = await api('/api/resumes');
    if (location.hash !== '#/dashboard') return; // user moved on while loading
    const ready = list.filter((r) => r.canDownload).length;
    // A normal user keeps at most 3 resumes (config.maxResumes): at the limit, one must be deleted before adding another.
    const maxRes = isAdmin(me) ? 20 : (config.maxResumes || 3), full = list.length >= maxRes;
    const fullMsg = `You already have ${list.length} resumes, the most you can keep (${maxRes}). Delete one first, then add a new one.`;
    const first = esc((me.name || '').trim().split(/\s+/)[0] || 'there');
    $app.innerHTML = `
      <section class="dash-hero">
        <div class="mesh"><i class="m1"></i><i class="m2"></i></div>
        <div class="dash-hero-in">
          <div><div class="eyebrow light">My workspace</div><h1>Hi, <span class="nm">${first}</span></h1>
          <p>${me.member && !isAdmin(me) ? `You are a member until <b>${esc(fmtDate(me.memberUntil))}</b>: unlimited career tools and resume downloads.` : me.passUntil ? `Your ${config.passDays}-day pass is active until <b>${esc(fmtDate(me.passUntil))}</b>: ${passDl()}, any resume.` : 'Build and preview for free. Pay only when you download.'}</p></div>
          <div class="row" style="gap:10px;flex-wrap:wrap"><a class="btn btn-white btn-lg" id="newResumeBtn" href="#/templates" ${full ? 'data-full="1" aria-disabled="true" style="opacity:.6"' : ''}>${ui('plus', 18)} New resume</a>
            ${isAdmin(me) || !passOn() || me.member ? '' : `<a class="btn btn-ghost btn-lg" id="passBtn" href="#/pass">${ui('ticket', 18)} ${me.passUntil ? 'Extend pass' : 'Get the pass'}</a>`}</div>
        </div>
      </section>
      <div class="dash-stats">
        <div class="dstat"><span class="d-ico c1">${ui('file', 20)}</span><div><b>${list.length}${isAdmin(me) ? '' : ` of ${maxRes}`}</b><span>Resumes</span></div></div>
        <div class="dstat"><span class="d-ico c2">${ui('download', 20)}</span><div><b>${ready}</b><span>Ready to download</span></div></div>
        <div class="dstat"><span class="d-ico c3">${ui('ticket', 20)}</span><div><b>${me.member && !isAdmin(me) ? 'Member' : me.passUntil ? 'Active' : 'No pass'}</b><span>${me.passUntil ? 'until ' + esc(fmtDate(me.passUntil)) : passOn() ? `${config.passDays}-day pass · ₹${config.pricePass}` : 'Pay per resume'}${me.member && !isAdmin(me) ? ' · <a href="#/upgrade">Membership</a>' : passOn() ? ` · <a href="#/pass">${me.passUntil ? 'Extend' : 'Buy'}</a>` : ''}</span></div></div>
      </div>
      <div id="hubBox"></div>
      <div id="referBox"></div>
      <h2 class="sub-h">Your resumes</h2>
      ${full ? `<div class="notice warn small" id="resumeLimit" style="margin-bottom:12px">${ui('lock', 14)} <b>Limit reached: ${list.length} of ${maxRes} resumes.</b> Delete one (the bin button on its card) to add a new one.</div>` : ''}
      <div class="resume-grid">
        <a class="new-card" href="#/templates" ${full ? 'data-full="1" aria-disabled="true" style="opacity:.55"' : ''}><span class="nc-ico">${ui(full ? 'lock' : 'plus', 26)}</span><span class="nc-txt"><b>${full ? 'Resume limit reached' : 'Create new resume'}</b><span>${full ? `Delete one to add a new one (max ${maxRes})` : `Choose from ${TEMPLATES.length} templates`}</span></span></a>
        ${list.map((r) => `
        <div class="r-card">
          <a class="r-thumb" href="#/edit/${r.id}">${thumb(r.template, r.data)}<span class="r-open">${ui('edit', 16)} Open editor</span></a>
          <div class="r-body">
            <div class="r-title">${esc(r.title)}</div>
            <div class="r-meta"><span class="chip">${esc(tplById(r.template).name)}</span><span>${ui('clock', 13)} ${esc(fmtDate(r.updatedAt))}</span></div>
            <div class="r-foot">${r.canDownload ? `<span class="status ok">${ui('check', 13)} ${r.downloadedVersion ? 'Downloaded' : 'Unlocked'}</span>` : r.changedSinceDownload ? `<span class="status lock" title="Changed after download: pay again to download">${ui('lock', 13)} Edited</span>` : `<span class="status lock" title="Pay when you download">${ui('lock', 13)} Locked</span>`}
              <span class="spacer"></span>
              <a class="icon-btn" href="#/edit/${r.id}" title="Edit">${ui('edit', 16)}</a>
              <button class="icon-btn danger" data-del="${r.id}" title="Delete">${ui('trash', 16)}</button></div>
          </div>
        </div>`).join('')}
      </div>
      <div class="account-card">
        <div class="row"><span class="d-ico c4">${ui('lock', 18)}</span><div><b>Account &amp; security</b><div class="small muted">${esc(me.email)}</div></div></div>
        <form id="pw" class="pw-form"><input type="password" id="pwc" placeholder="Current password" required><input type="password" id="pwn" placeholder="New password (8+ characters)" title="At least 8 characters" minlength="8" required><button class="btn btn-ghost">Change password</button></form>
      </div>`;
    if (toolsOn() && careerExt.dashboard) careerExt.dashboard(document.getElementById('hubBox'));
    if (!isAdmin(me)) referCard(document.getElementById('referBox'));
    $app.querySelectorAll('[data-full]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); toast(fullMsg, true); }));
    $app.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!confirm('Delete this resume? This cannot be undone.')) return;
      await api('/api/resumes/' + b.dataset.del, { method: 'DELETE' }); toast('Resume deleted'); viewDashboard();
    }));
    document.getElementById('pw').onsubmit = async (e) => {
      e.preventDefault();
      try { const r = await api('/api/me/password', { method: 'POST', body: { current: pwc.value, next: pwn.value } }); if (r.token) store.token = r.token; toast('Password updated. Other devices are logged out.'); e.target.reset(); }
      catch (err) { toast(err.message, true); }
    };
  }

  // ---------- refer a friend (server/referral.js) ----------
  async function referCard(box) {
    let r; try { r = await api('/api/referral'); } catch { return; }
    if (!r.on || !box || !document.body.contains(box)) return;
    const left = Math.max(0, r.limit - r.rewarded);
    const msg = `I build my resume on Ownix O. Join with my link and get ${r.friendCredits} free credits: ${r.link}`;
    box.innerHTML = `<div class="refer-card">
      <div class="refer-top"><span class="refer-ico">${ui('gift', 24)}</span>
        <div><h3>Refer a friend</h3>
          <p>Your friend gets <b>${r.friendCredits} free credits</b> when they sign up with your link. When their first payment is accepted, you get <b>${r.referrerDownloads} free resume download</b> + <b>${r.referrerCredits} credits</b>${r.limit ? ` (up to ${r.limit} friends)` : ''}.</p></div></div>
      <div class="refer-link"><input id="refLink" readonly value="${esc(r.link)}" aria-label="Your referral link">
        <button class="btn btn-primary btn-sm" id="refCopy" type="button">${ui('copy', 15)} Copy</button>
        <a class="btn btn-sm refer-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Share on WhatsApp</a>
        ${navigator.share ? `<button class="btn btn-ghost btn-sm" id="refShare" type="button">More…</button>` : ''}</div>
      <div class="refer-stats">
        <div><b>${r.joined}</b><span>friends joined</span></div>
        <div><b>${r.rewarded}${r.limit ? ` / ${r.limit}` : ''}</b><span>rewards earned</span></div>
        <div><b>${r.freeDownloads}</b><span>free download${r.freeDownloads === 1 ? '' : 's'} to use</span></div>
      </div>
      ${r.freeDownloads ? `<p class="small muted" style="margin:10px 0 0">To use a free download, open a resume and press <b>Download</b>: the payment page shows <b>Use free download</b>. It covers the Simple template price; for a higher template you pay only the difference.</p>` : ''}
      ${r.limit && !left ? '<p class="small muted" style="margin:8px 0 0">You have earned all your referral rewards. Thank you for spreading the word!</p>' : ''}
    </div>`;
    document.getElementById('refCopy').onclick = async () => {
      const i = document.getElementById('refLink');
      try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); }
      toast('Link copied. Share it with your friends!');
    };
    const sh = document.getElementById('refShare');
    if (sh) sh.onclick = () => navigator.share({ title: 'Ownix O', text: msg, url: r.link }).catch(() => {});
  }

  // ---------- editor ----------
  const SEC_ICON = { experience: 'briefcase', education: 'cap', projects: 'code', customSections: 'layers' };
  // Rough completeness score shown as "Resume strength".
  function strength(d) {
    const filled = (v) => String(v || '').trim().length > 0;
    const checks = [filled(d.fullName), filled(d.jobTitle), filled(d.email), filled(d.phone), filled(d.location), String(d.summary || '').trim().length > 40,
      (d.experience || []).some((e) => filled(e.role) && filled(e.company)), (d.experience || []).some((e) => filled(e.details)),
      (d.education || []).some((e) => filled(e.degree)), String(d.skills || '').split(',').filter((x) => x.trim()).length >= 4,
      filled(d.languages), filled(d.photo) || filled(d.website), filled(d.certifications) || (d.projects || []).some((p) => filled(p.name))];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }
  const REPEAT = {
    experience: { label: 'Experience', item: 'Job', fields: [['role', 'Job title'], ['company', 'Company'], ['location', 'City'], ['start', 'Start (e.g. Jan 2022)'], ['end', 'End (or Present)'], ['details', 'Key achievements (one per line)', 'textarea']] },
    education: { label: 'Education', item: 'Education', fields: [['degree', 'Degree / Course'], ['school', 'College / School'], ['start', 'Start year'], ['end', 'End year'], ['score', 'Grade / CGPA / %']] },
    projects: { label: 'Projects', item: 'Project', fields: [['name', 'Project name'], ['link', 'Link'], ['details', 'Description (one point per line)', 'textarea']] },
    customSections: { label: 'Custom sections', item: 'Section', custom: true, fields: [['title', 'Section name (e.g. Achievements, Internships, Volunteering)'], ['content', 'Content (one point per line)', 'textarea']] },
  };

  // Editor banner: what the customer's payment covers for this resume right now.
  function editorNotice(r, q) {
    const price = planPrices('this resume', tplPrice(r.template));
    // Premium template: only members can download it (a version already paid for stays downloadable).
    if (r.premiumLocked || (r.guest && premiumTpl(r.template))) return `<div class="notice warn small">${ui('star', 14)} <b>Premium template.</b> You can build and preview with it for free. To download it, <a href="#/upgrade">become a member</a>${proOn() ? ` (from ₹${config.career.pro.month})` : ''}, or switch to another template.</div>`;
    if (r.guest) return `<div class="notice info small">Fill in your details and choose a template: no account needed. The preview has a watermark. When you press <b>Download PDF</b> you create a free account (or log in), then pay (${price}) and get a clean PDF.</div>`;
    if (r.pass && !r.unlocked) {
      if (!q || !q.dailyLimit) return '';
      return q.limitReached && !q.again
        ? `<div class="notice warn small">${ui('clock', 14)} <b>Today's ${q.dailyLimit} pass downloads are used.</b> More downloads from midnight (India time)${singleOn() ? `, or buy this resume for ₹${tplPrice(r.template)}` : ''}.</div>`
        : `<div class="notice ok small">${ui('ticket', 14)} <b>Pass:</b> ${q.dailyLeft} of ${q.dailyLimit} downloads left today. Downloading the same version again today doesn't count. Resets at midnight (India time).</div>`;
    }
    if (r.pass) return '';
    if (r.upgrade) return `<div class="notice warn small">${ui('rupee', 14)} <b>Higher-priced template.</b> You paid ₹${r.paidPrice} for this resume; this template costs ₹${r.price}. Pay only the difference, <b>₹${r.due}</b>, to download it, or switch back to a ₹${r.paidPrice} template to download free.</div>`;
    if (r.changedSinceDownload) return `<div class="notice warn small">${ui('lock', 14)} <b>You changed this resume after downloading it.</b> Your payment covered the version you downloaded, so this new version needs a new payment (${price}). Undo your changes to download the old version again for free.</div>`;
    if (r.downloadedVersion) return `<div class="notice ok small">${ui('check', 14)} <b>Downloaded.</b> You can download this same version again for free. Any change to the details, template or colour needs a new payment.</div>`;
    if (r.canDownload) return `<div class="notice ok small">${ui('check', 14)} <b>Paid.</b> Make your final changes, then download. After the first download, further changes need a new payment.</div>`;
    return `<div class="notice info small">Fill in your details and choose a template. The preview has a watermark. Press <b>Download PDF</b> to pay (${price}) and get a clean PDF.</div>`;
  }

  async function viewEditor(id) {
    const guest = id === 'new';
    if (guest && me && !isAdmin(me) && draft.get()) {          // logged in with a draft waiting: move it into the account
      try { const saved = await claimDraft(); location.hash = '#/edit/' + saved.id; }
      catch (ex) { toast(ex.message + ' Your new resume is kept on this device until then.', true); location.hash = '#/dashboard'; }
      return;
    }
    if (guest && !draft.get()) { location.hash = '#/templates'; return; }
    let [r, quota] = guest ? [{ ...draft.get(), guest: true }, { allowed: false }]
      : await Promise.all([api('/api/resumes/' + id), api(`/api/resumes/${id}/can-download`)]);
    if (location.hash !== '#/edit/' + id) return;
    const state = { title: r.title, template: r.template, data: { accent: tplById(r.template).accent, experience: [], education: [], projects: [], ...r.data } };
    let saveTimer = null, saving = false;

    $app.innerHTML = `
      <div class="ed-bar">
        <a class="icon-btn" href="${guest ? '#/templates' : '#/dashboard'}" title="${guest ? 'Back to templates' : 'Back to my resumes'}">${ui('arrowL', 18)}</a>
        <div class="ed-title">${ui('edit', 15)}<input id="title" value="${esc(state.title)}" aria-label="Resume name"></div>
        <span class="save-pill" id="saveState">Saved</span>
        <div class="strength" title="How complete your resume is"><span>Resume strength</span><div class="s-bar"><i id="strBar"></i></div><b id="strPct">0%</b></div>
        <span class="spacer"></span>
        ${!guest && toolsOn() ? `<a class="btn btn-ghost ed-ats" href="#/tools/ats/${id}" title="See how a company's software reads this resume">${ui('shield', 16)} <span>ATS score</span></a>` : ''}
        <button class="btn btn-primary" id="download">${ui('download', 17)} Download PDF</button>
      </div>
      <div id="edNotice">${editorNotice(r, quota)}</div>
      <div class="editor">
        <div class="editor-form" id="form"></div>
        <div class="editor-preview">
          <div class="row" style="margin-bottom:10px">
            <button class="btn btn-ghost btn-sm" id="tplPick">${ui('palette', 16)} Template: <b id="tplName"></b> ▾</button>
            <span class="spacer"></span>
            <div class="color-dots" id="colors">${COLORS.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
          </div>
          <div class="preview-scroll" id="pscroll"><div id="pwrap"><div class="preview-frame" id="preview"></div></div></div>
        </div>
      </div>
      <div class="ed-mobilebar">
        <div class="ed-switch"><button type="button" data-v="form" class="active">${ui('edit', 16)} Edit</button><button type="button" data-v="preview">${ui('eye', 16)} Preview</button></div>
        <button class="btn btn-primary" id="downloadM" type="button">${ui('download', 17)} PDF</button>
      </div>`;

    const $form = document.getElementById('form');
    const $preview = document.getElementById('preview');
    // Phones: switch between the form and the preview instead of scrolling past the whole form.
    const $editor = $app.querySelector('.editor');
    $editor.dataset.view = 'form';
    $app.querySelectorAll('.ed-switch [data-v]').forEach((b) => (b.onclick = () => {
      $editor.dataset.view = b.dataset.v;
      $app.querySelectorAll('.ed-switch [data-v]').forEach((x) => x.classList.toggle('active', x === b));
      window.scrollTo(0, 0);
      if (b.dataset.v === 'preview') requestAnimationFrame(fitPreview);
    }));
    document.getElementById('downloadM').onclick = () => document.getElementById('download').click();
    const $saveState = document.getElementById('saveState');

    function field(key, label, type, val, attrs = '') {
      const v = esc(val || '');
      return `<div class="field"><label>${label}</label>${type === 'textarea' ? `<textarea ${attrs} data-k="${key}">${v}</textarea>` : `<input ${attrs} data-k="${key}" value="${v}">`}</div>`;
    }

    // Small input to rename a section heading on the resume.
    function heading(key) {
      const v = (state.data.sectionTitles || {})[key] || '';
      return `<div class="field heading-field"><label>✎ Heading on resume</label><input data-t="${key}" value="${esc(v)}" placeholder="${esc(DEFAULT_TITLES[key])}"></div>`;
    }
    const titleOf = (key) => esc(((state.data.sectionTitles || {})[key] || '').trim() || DEFAULT_TITLES[key]);

    function buildForm() {
      const d = state.data;
      const open = new Set([...$form.querySelectorAll('details[open]')].map((x) => x.dataset.sec));
      if (!open.size) open.add('personal');
      $form.innerHTML = `
        <details class="sec" data-sec="personal" ${open.has('personal') ? 'open' : ''}><summary><span class="s-ico">${ui('user', 17)}</span>Personal details</summary><div class="body">
          <div class="grid2">${field('fullName', 'Full name', 'input', d.fullName)}${field('jobTitle', 'Job title', 'input', d.jobTitle)}
          ${field('email', 'Email', 'input', d.email, 'type="email"')}${field('phone', 'Phone', 'input', d.phone, 'type="tel"')}
          ${field('location', 'City, Country', 'input', d.location)}${field('website', 'LinkedIn / Website', 'input', d.website)}</div>
          ${state.template === 'modern' ? heading('contact') : ''}
          ${heading('summary')}
          ${field('summary', 'Summary text', 'textarea', d.summary, 'rows="4"')}
        </div></details>
        ${Object.entries(REPEAT).map(([key, cfg]) => `
          <details class="sec" data-sec="${key}" ${open.has(key) ? 'open' : ''}><summary><span class="s-ico">${ui(SEC_ICON[key], 17)}</span><span class="s-name">${cfg.custom ? cfg.label : titleOf(key)}</span><span class="count">${(d[key] || []).length}</span></summary><div class="body">
            ${cfg.custom ? '<p class="small muted" style="margin-top:0">Add any section you need and give it your own name.</p>' : heading(key)}
            ${(d[key] || []).map((e, i) => `<div class="entry"><div class="entry-head"><span>${cfg.item} ${i + 1}</span>
              <span class="row">${i > 0 ? `<button class="btn btn-ghost btn-sm" data-up="${key}:${i}" title="Move up">↑</button>` : ''}<button class="btn btn-bad btn-sm" data-rm="${key}:${i}">Remove</button></span></div>
              <div class="grid2">${cfg.fields.filter((f) => f[2] !== 'textarea').map(([f, l]) => field(`${key}.${i}.${f}`, l, 'input', e[f])).join('')}</div>
              ${cfg.fields.filter((f) => f[2] === 'textarea').map(([f, l]) => field(`${key}.${i}.${f}`, l, 'textarea', e[f], 'rows="3"')).join('')}
            </div>`).join('')}
            <button class="btn btn-ghost btn-sm" data-add="${key}">+ Add ${cfg.custom ? 'custom section' : cfg.item.toLowerCase()}</button>
          </div></details>`).join('')}
        <details class="sec" data-sec="more" ${open.has('more') ? 'open' : ''}><summary><span class="s-ico">${ui('star', 17)}</span>Skills, certifications &amp; languages</summary><div class="body">
          ${heading('skills')}${field('skills', 'Skills, separated by commas. Optional level 1-5 for rating bars, e.g. React:5, SQL:3', 'textarea', d.skills, 'rows="2"')}<hr class="sep">
          ${heading('certifications')}${field('certifications', 'Certifications (one per line)', 'textarea', d.certifications, 'rows="3"')}<hr class="sep">
          ${heading('languages')}${field('languages', 'Languages, separated by commas. Optional level 1-5, e.g. English:5, Hindi:4', 'input', d.languages)}<hr class="sep">
          ${heading('hobbies')}${field('hobbies', 'Hobbies / interests (separate with commas)', 'input', d.hobbies)}
        </div></details>
        <details class="sec" data-sec="extra" ${open.has('extra') ? 'open' : ''}><summary><span class="s-ico">${ui('idcard', 17)}</span>Photo, personal info &amp; declaration</summary><div class="body">
          <div class="field"><label>Photo (optional)</label><div class="row">
            ${d.photo ? `<img src="${esc(d.photo)}" alt="" style="width:56px;height:56px;border-radius:50%;object-fit:cover">` : ''}
            <input type="file" id="photoIn" accept="image/png,image/jpeg,image/webp" style="max-width:240px">
            ${d.photo ? '<button class="btn btn-bad btn-sm" id="photoRm" type="button">Remove</button>' : ''}</div></div>
          <div class="grid2">${field('dob', 'Date of birth', 'input', d.dob)}
            <div class="field"><label>Gender</label><select data-k="gender">${['', 'Male', 'Female', 'Other'].map((g) => `<option ${d.gender === g ? 'selected' : ''} value="${g}">${g || '—'}</option>`).join('')}</select></div>
            ${field('nationality', 'Nationality', 'input', d.nationality)}
            <div class="field"><label>Marital status</label><select data-k="maritalStatus">${['', 'Single', 'Married'].map((g) => `<option ${d.maritalStatus === g ? 'selected' : ''} value="${g}">${g || '—'}</option>`).join('')}</select></div></div>
          ${field('address', 'Address', 'textarea', d.address, 'rows="2"')}
          ${heading('personal')}<hr class="sep">
          ${heading('declaration')}
          ${field('declaration', 'Declaration text', 'textarea', d.declaration, 'rows="2"')}
          ${field('place', 'Place (shown under the declaration)', 'input', d.place)}
          <p class="small muted">Leave any field empty to hide it from the resume.</p>
        </div></details>
        <button class="btn btn-ghost btn-sm" id="fillSample">${ui('sparkles', 15)} Fill with sample data</button>`;

      $form.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('input', () => {
        const path = el.dataset.k.split('.');
        if (path.length === 1) state.data[path[0]] = el.value;
        else state.data[path[0]][+path[1]][path[2]] = el.value;
        changed();
      }));
      $form.querySelectorAll('[data-t]').forEach((el) => el.addEventListener('input', () => {
        state.data.sectionTitles = { ...(state.data.sectionTitles || {}), [el.dataset.t]: el.value };
        const sum = el.closest('details')?.querySelector('summary');
        const key = el.dataset.t, cfg = REPEAT[key];
        const nm = sum && cfg && sum.querySelector('.s-name'); if (nm) nm.textContent = titleOf(key);
        changed();
      }));
      $form.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => { const k = b.dataset.add; (state.data[k] = state.data[k] || []).push({}); buildForm(); changed(); }));
      $form.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { const [k, i] = b.dataset.rm.split(':'); state.data[k].splice(+i, 1); buildForm(); changed(); }));
      $form.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => { const [k, i] = b.dataset.up.split(':'); const a = state.data[k]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; buildForm(); changed(); }));
      document.getElementById('photoIn').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { state.data.photo = await shrinkImage(f, 320); buildForm(); changed(); } catch { toast('Could not read that image', true); }
      };
      const rm = document.getElementById('photoRm');
      if (rm) rm.onclick = () => { delete state.data.photo; buildForm(); changed(); };
      document.getElementById('fillSample').onclick = () => {
        if (!confirm('Replace your current details with sample data?')) return;
        state.data = { ...JSON.parse(JSON.stringify(SAMPLE)), accent: state.data.accent }; buildForm(); changed();
      };
    }

    function renderPreview() {
      $preview.innerHTML = renderResume(state.data, state.template, { watermark: !r.canDownload });
      document.getElementById('tplName').textContent = tplById(state.template).name;
      const st = strength(state.data);
      document.getElementById('strPct').textContent = st + '%';
      const sb = document.getElementById('strBar'); sb.style.width = st + '%'; sb.className = st >= 80 ? 'good' : st >= 50 ? 'mid' : 'low';
      document.querySelectorAll('#colors button').forEach((b) => b.classList.toggle('active', b.dataset.c === state.data.accent));
      fitPreview();
    }
    function fitPreview() {
      const box = document.getElementById('pscroll'); if (!box || !box.clientWidth) return;   // hidden (phone, Edit view)
      const cs = getComputedStyle(box);
      const scale = Math.min(1, (box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / 794);
      $preview.style.transform = `scale(${scale})`;
      const page = $preview.firstElementChild;
      document.getElementById('pwrap').style.height = (page ? page.offsetHeight : 1123) * scale + 'px';
      $preview.style.marginLeft = scale < 1 ? '0' : 'auto';
    }
    window.onresize = fitPreview;

    function changed() {
      renderPreview();
      $saveState.textContent = 'Saving…'; $saveState.className = 'save-pill busy';
      clearTimeout(saveTimer); saveTimer = setTimeout(save, 700);
    }
    // After each save the server says whether this version is still covered by the payment; update banner and watermark.
    function applyAccess(fresh) {
      const key = () => [r.canDownload, r.downloadedVersion, r.changedSinceDownload, r.template, r.upgrade, r.due, r.premiumLocked].join();
      const was = key(), wasUpgrade = !!r.upgrade;
      r = { ...r, template: fresh.template, canDownload: fresh.canDownload, downloadedVersion: fresh.downloadedVersion, changedSinceDownload: fresh.changedSinceDownload, pass: fresh.pass,
        price: fresh.price, due: fresh.due, upgrade: fresh.upgrade, paidPrice: fresh.paidPrice, premium: fresh.premium, premiumLocked: fresh.premiumLocked };
      if (was === key()) return;
      if (r.upgrade && !wasUpgrade) toast(`This template costs ₹${r.price}. Pay only ₹${r.due} more to download it.`, true);
      document.getElementById('edNotice').innerHTML = editorNotice(r, quota);
      renderPreview();
      if (r.changedSinceDownload) toast('Changed after download: downloading this version needs a new payment.', true);
    }
    async function save() {
      if (guest) {      // no account yet: keep it on this device
        const kept = draft.set(state);
        $saveState.textContent = kept ? 'Saved on this device' : 'Not saved: storage is full'; $saveState.className = kept ? 'save-pill' : 'save-pill err';
        return;
      }
      if (saving) { saveTimer = setTimeout(save, 400); return; }
      saving = true;
      try { applyAccess(await api('/api/resumes/' + id, { method: 'PUT', body: state })); $saveState.textContent = 'Saved'; $saveState.className = 'save-pill'; }
      catch (e) { $saveState.textContent = 'Not saved – ' + e.message; $saveState.className = 'save-pill err'; }
      saving = false;
    }

    document.getElementById('title').addEventListener('input', (e) => { state.title = e.target.value; changed(); });
    const useTemplate = (id) => {
      state.template = id; state.data.accent = tplById(id).accent; buildForm(); changed();
      if (guest) { r.template = id; document.getElementById('edNotice').innerHTML = editorNotice(r, quota); }
      toast(`Template changed to ${tplById(id).name}${singleOn() && tiered() ? ` (₹${tplPrice(id)})` : ''}`);
    };
    document.getElementById('tplPick').onclick = () => {
      const m = openModal(`<h2 style="margin-top:0">Change template</h2><p class="muted small">Your details stay the same. Only the design changes.</p>
        <div class="tpl-grid">${TEMPLATES.map((t) => tplCard(t, { ...state.data, accent: t.accent }, t.id === state.template)).join('')}</div>`, true);
      bindTplCards(m, (id) => { m.close(); useTemplate(id); }, { ...state.data, accent: undefined });
    };
    document.querySelectorAll('#colors button').forEach((b) => (b.onclick = () => { state.data.accent = b.dataset.c; changed(); }));
    document.getElementById('download').onclick = async (e) => {
      const btn = e.currentTarget;
      clearTimeout(saveTimer); await save();
      if (guest) {      // first time an account is needed: sign up or log in, then on to payment
        sessionStorage.setItem('mior_draft_pay', '1');
        toast('Create a free account (or log in) to download. Your resume is kept.');
        location.hash = '#/register';
        return;
      }
      quota = await api(`/api/resumes/${id}/can-download`);
      if (quota.premium) { toast('This is a premium template. Become a member to download it.', true); location.hash = '#/upgrade'; return; }
      if (quota.limitReached) {
        document.getElementById('edNotice').innerHTML = editorNotice(r, quota);
        if (!singleOn()) toast(`You have used today's ${quota.dailyLimit} pass downloads. More downloads are available from midnight (India time).`, true);
        else if (confirm(`You have used today's ${quota.dailyLimit} pass downloads. More downloads are available from midnight (India time).\n\nBuy this resume for ₹${tplPrice(state.template)} to download it now?`)) location.hash = '#/pay/' + id;
        return;
      }
      if (!quota.allowed) { location.hash = '#/pay/' + id; return; }
      btn.disabled = true; btn.textContent = 'Preparing PDF…';
      try {
        clearTimeout(saveTimer); await save(); await downloadPdf(id, state); toast('PDF downloaded');
        quota = await api(`/api/resumes/${id}/can-download`);
        applyAccess(await api('/api/resumes/' + id));
        document.getElementById('edNotice').innerHTML = editorNotice(r, quota);
      }
      catch (err) { toast('Could not create PDF: ' + err.message, true); }
      btn.disabled = false; btn.textContent = '⬇ Download PDF';
    };

    buildForm();
    renderPreview();
  }

  // Resize a photo to a small square JPEG data URL so it fits in the saved resume.
  function shrinkImage(file, size) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = size;
        const s = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject; img.src = URL.createObjectURL(file);
    });
  }

  // The PDF is made on the server (real text, ATS-readable) and only for paid resumes.
  async function downloadPdf(id, state) {
    const sent = store.token;
    const res = await fetch(`${API}/api/resumes/${id}/pdf`, { headers: { Authorization: 'Bearer ' + sent } });
    takeToken(res, sent);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not create the PDF');
    const blob = await res.blob();
    const fileName = ((state.data.fullName || 'resume').trim().replace(/[^\w]+/g, '_') || 'resume') + '_Resume.pdf';
    if (isNative()) {
      // Android: WebView cannot download blobs, so save to the app cache and open the share sheet.
      const base64 = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = bad; r.readAsDataURL(blob); });
      const { Filesystem, Share } = window.Capacitor.Plugins;
      const saved = await Filesystem.writeFile({ path: fileName, data: base64, directory: 'CACHE' });
      await Share.share({ title: fileName, text: 'My resume', url: saved.uri, dialogTitle: 'Save or share your resume' });
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }

  // ---------- pay (opened from the Download button): UPI, in-house (server/houseupi.js) or through UPIGateway ----------
  // resumeId null (#/pass): buy the pass on its own, or extend a running pass (days are added to its end).
  async function viewPay(resumeId) {
    await loadMe(); renderNav();
    const passOnly = !resumeId;
    const here = location.hash;
    const [resume, check] = passOnly ? [null, { allowed: false }]
      : await Promise.all([api('/api/resumes/' + resumeId), api(`/api/resumes/${resumeId}/can-download`)]);
    if (location.hash !== here) return;
    if (check.premium) { toast('This is a premium template. Become a member to download it.', true); location.hash = '#/upgrade'; return; }
    if (check.allowed) {
      $app.innerHTML = `<div class="card auth-wrap"><h2>Download unlocked</h2><p>“${esc(resume.title)}” is ready to download.</p><a class="btn btn-primary" href="#/edit/${resumeId}">Open and download</a>
        ${me.passUntil ? `<p class="small muted" style="margin-top:14px">Your pass runs until <b>${esc(fmtDate(me.passUntil))}</b>.${passOn() ? ` <a href="#/pass">Extend it by ${config.passDays} days</a>` : ''}</p>` : ''}</div>`;
      return;
    }
    if (!(config.upi && config.upi.enabled)) {
      $app.innerHTML = `<div class="card auth-wrap"><h2>Payments are not available right now</h2>
        <p class="muted">Online payment is being set up. Please try again a little later. Your resume is saved.</p>
        <a class="btn btn-ghost" href="${passOnly ? '#/dashboard' : '#/edit/' + resumeId}">← Back</a></div>`;
      return;
    }
    let order = null, poller = null;
    if (passOnly && !passOn()) { $app.innerHTML = `<div class="card" style="max-width:520px;margin:40px auto;text-align:center"><h2>The pass is not on sale right now</h2><p class="muted">You can still pay for one resume at a time from <a href="#/dashboard">My resumes</a>.</p></div>`; return; }
    let plan = passOnly ? 'pass15' : sessionStorage.getItem('mior_plan') || 'single';
    if (plan === 'single' && !singleOn()) plan = 'pass15';
    if (plan === 'pass15' && !passOn()) plan = 'single';
    const preview = passOnly ? '' : `<div class="pay-thumb">${thumb(resume.template, resume.data, '<div class="wm-mini">PREVIEW</div>')}</div>`;
    // A running pass is extended from its end date, so show the date it will run to after paying.
    const passEnd = (() => {
      const now = Date.now(), cur = me.passUntil ? Date.parse(me.passUntil.replace(' ', 'T') + 'Z') : 0;
      return new Date(Math.max(now, cur) + config.passDays * 86400000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    })();
    const head = passOnly
      ? `<div class="row" style="margin-bottom:8px"><div class="page-head" style="margin:0"><span class="eyebrow">Download pass</span><h1>${me.passUntil ? 'Extend your pass' : `Get the ${config.passDays}-day pass`}</h1></div><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#/dashboard">← My resumes</a></div>
        <div class="notice ${me.passUntil ? 'ok' : 'info'} small" id="passNote">${ui('ticket', 14)} ${me.passUntil
          ? `Your pass runs until <b>${esc(fmtDate(me.passUntil))}</b>. Paying adds ${config.passDays} days to the end: it will run until <b>${esc(passEnd)}</b>.`
          : `The pass runs for ${config.passDays} days from payment, until <b>${esc(passEnd)}</b>.`}</div>`
      : `<div class="row" style="margin-bottom:8px"><div class="page-head" style="margin:0"><span class="eyebrow">Almost there</span><h1>Download your resume</h1></div><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#/edit/${resumeId}">← Back to editor</a></div>`;
    $app.innerHTML = `
      ${head}
      ${check.changed ? `<div class="notice warn small">${ui('lock', 14)} You changed “${esc(resume.title)}” after downloading it. Your earlier payment covered the downloaded version, so this new version needs a new payment. The ${config.passDays}-day pass covers unlimited changes with ${passDl()}.</div>` : ''}
      ${!passOnly && me.freeDownloads > 0 && !resume.upgrade && !check.premium ? `<div class="notice ok free-dl"><span>${ui('gift', 16)} You have <b>${me.freeDownloads} free download${me.freeDownloads === 1 ? '' : 's'}</b> from referring friends. ${tplLevel(resume.template) > 0 ? `It covers the Simple template price (₹${config.priceSingle}); this template is ₹${resume.price}, so you would then pay only ₹${resume.price - config.priceSingle}.` : 'It covers this resume completely.'}</span>
        <button class="btn btn-primary btn-sm" id="useFree" type="button">Use 1 free download</button></div>` : ''}
      ${check.limitReached ? `<div class="notice warn small">${ui('clock', 14)} You have used today's ${check.dailyLimit} pass downloads. More downloads from midnight (India time), or buy this resume now.</div>` : ''}
      <p class="muted">${passOnly ? (config.upi && config.upi.house ? 'Pay with any UPI app. The pass starts as soon as we accept your payment.' : 'Pay with any UPI app. The pass starts as soon as the payment goes through.') : (config.upi && config.upi.house ? 'Choose a plan and pay with any UPI app. Your download unlocks as soon as we accept your payment.' : 'Choose a plan and pay with any UPI app. Your download unlocks as soon as the payment goes through.')}</p>
      <div class="plans">
        ${passOnly || !singleOn() ? '' : `<button class="plan" data-plan="single"><div class="plan-name">${resume.upgrade ? 'Upgrade to this template' : 'This resume'}</div><div class="price">₹${resume.due}</div>
          <div class="small muted">${resume.upgrade ? `You already paid ₹${resume.paidPrice}. This template costs ₹${resume.price}, so you pay only the difference.` : `Download this version of “${esc(resume.title)}”${tiered() ? ` (${esc((CATEGORIES.find(([k]) => k === (TEMPLATES.find((t) => t.id === resume.template) || {}).cat) || [, ''])[1])} template)` : ''}. Re-download it free; changes after downloading need a new payment.`}</div></button>`}
        ${!passOn() ? '' : `<button class="plan" data-plan="pass15">${singleOn() && !passOnly ? '<span class="tag">Best value</span>' : ''}<div class="plan-name">${config.passDays}-day pass</div><div class="price">₹${config.pricePass}</div>
          <div class="small muted">Unlimited edits, ${passDl()}, all your resumes and templates for ${config.passDays} days.</div></button>`}
      </div>
      <div class="pay">
        <div class="card" style="text-align:center" id="payBox"></div>
        <div class="card">
          ${preview}
          <h3 style="margin-top:14px">How it works</h3>
          <ol class="small" style="padding-left:18px">
            <li>Enter your mobile number and press <b>Pay with UPI</b>. The UPI payment page opens ${isNative() ? 'in your browser (come back to the app afterwards)' : 'in a new tab'}.</li>
            <li>${isNative() ? 'Choose your UPI app' : 'Scan the QR code with any UPI app'} and pay.</li>
            ${config.upi && config.upi.house ? `<li>On the payment page, enter the <b>UTR / Transaction No.</b> (8 to 12 digits) from your UPI app and press <b>I have paid</b>.</li>
            <li>We check the payment and accept it. You get an email, and ${passOnly ? 'your pass starts then. Download any resume from <b>My resumes</b>.' : 'this resume unlocks. Then press <b>Download</b>.'}</li>`
            : `<li>The box shows <b>Payment received</b> and your payment reference fills in by itself.</li>
            <li>${passOnly ? 'Your pass is active straight away. Download any resume from <b>My resumes</b>.' : 'Press <b>Download PDF now</b>.'}</li>`}</ol>
          <div class="order-ref" id="orderRef"></div>
          <div id="paidBox" hidden>
            <div class="field"><label for="utr">Payment reference (UPI transaction ID / UTR)</label><input id="utr" readonly class="filled"></div>
            <button class="btn btn-primary" type="button" id="dlNow">Download PDF now</button>
          </div>
        </div>
      </div>`;

    // Ask the server every 4 s whether this order is paid; keeps checking for 30 min.
    function startPolling(code) {
      clearInterval(poller);
      const started = Date.now();
      poller = setInterval(async () => {
        if (location.hash !== here || !order || order.code !== code || Date.now() - started > (config.upi && config.upi.house ? 12 * 60 : 30) * 60000) { clearInterval(poller); return; }
        try { const st = await api(`/api/pay/order/${code}/status`); if (st.status === 'paid') { clearInterval(poller); paymentReceived(st); } } catch {}
      }, 4000);
    }

    // The UPI order is created when the customer presses Pay (not on page load).
    function selectPlan(p) {
      plan = p; sessionStorage.setItem('mior_plan', p);
      $app.querySelectorAll('[data-plan]').forEach((b) => b.classList.toggle('active', b.dataset.plan === p));
      clearInterval(poller); order = null; document.getElementById('orderRef').innerHTML = '';
      const amt = p === 'single' ? resume.due : config.pricePass;
      const mob = String((me && me.phone) || (resume && resume.data && resume.data.phone) || '').replace(/\D/g, '').slice(-10);
      document.getElementById('payBox').innerHTML = `
        <div class="upi-box">
          <div class="qr-head"><span class="small muted">Amount to pay</span><div class="price" id="payAmt">₹${amt}</div></div>
          <div class="qr-frame upi-frame" id="upiFrame" hidden><div class="qr-paid" id="qrPaid"><div class="tick">${ui('check', 34)}</div><b>Payment received</b><span id="paidAmt">₹${amt}</span></div></div>
          <div class="upi-methods" id="upiMethods"><span>Google Pay</span><span>PhonePe</span><span>Paytm</span><span>BHIM</span><span>Any UPI app</span></div>
          <div class="field upi-mobile" id="upiMobile"><label for="mobile">Mobile number <span class="req">*</span></label><input id="mobile" type="tel" inputmode="numeric" maxlength="16" placeholder="10-digit mobile number" value="${esc(mob)}" autocomplete="tel" required aria-required="true">
            <div class="small muted" id="mobileHint"></div></div>
          <button class="btn btn-primary btn-lg" id="payBtn" type="button" disabled>${ui('lock', 16)} <span>Pay <span class="rs">₹</span>${amt} with UPI</span></button>
          <div id="upiState"></div>
          <div class="upi-secure">${ui('shield', 14)} ${config.upi && config.upi.house ? 'Secure UPI payment, straight to our bank account' : 'Secure UPI payment via UPIGateway'}</div>
          <div class="pay-terms"><b>Payments are final and non-refundable.</b> By paying you agree to our <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/refund" target="_blank" rel="noopener">Refund policy</a>.</div>
        </div>`;
      const btn = document.getElementById('payBtn');
      const stateEl = document.getElementById('upiState');
      const waiting = (txt) => { stateEl.innerHTML = `<div class="qr-waiting"><span class="dot"></span> ${txt}</div>`; };
      // The mobile number is mandatory: the Pay button stays switched off until a valid 10-digit number is entered.
      const mobileEl = document.getElementById('mobile'), mobileHint = document.getElementById('mobileHint');
      const mobileCheck = () => {
        if (order) return;                                  // order already made: the button now reopens the payment page
        // Only digits, and only 10 of them: letters, spaces and + are dropped as they are typed.
        // (A pasted +91 or leading 0 in front of a full number is removed first, so the real 10 digits are kept.)
        const d = mobileEl.value.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '').slice(0, 10);
        if (mobileEl.value !== d) mobileEl.value = d;
        const good = /^[6-9]\d{9}$/.test(d);
        btn.disabled = !good;
        mobileHint.style.color = good ? '#15803d' : '';
        mobileHint.textContent = good ? 'Mobile number entered. You can pay now.'
          : d.length >= 10 || (d && !/^[6-9]/.test(d)) ? 'Enter a valid 10-digit mobile number (it starts with 6, 7, 8 or 9).'
          : `Required. Enter your 10-digit mobile number to switch on the Pay button${d.length ? ` (${d.length} of 10 digits)` : ''}.`;
      };
      mobileEl.addEventListener('input', mobileCheck); mobileCheck();
      const openPage = (url, tab) => { if (tab && !tab.closed) tab.location.href = url; else if (isNative() || !window.open(url, '_blank')) location.href = url; };
      btn.onclick = async () => {
        const mobile = document.getElementById('mobile').value.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
        if (!/^[6-9]\d{9}$/.test(mobile)) { stateEl.innerHTML = '<div class="error">Enter your 10-digit mobile number.</div>'; return; }
        btn.disabled = true; stateEl.innerHTML = '';
        // Open the tab now, while the click still counts, so pop-up blockers allow it; it is pointed at the payment page below.
        const tab = isNative() ? null : window.open('about:blank', '_blank');
        try {
          order = await api('/api/pay/upi', { method: 'POST', body: { plan: p, resumeId: +resumeId, mobile } });
          if (me) me.phone = mobile;
          if (location.hash !== here) { if (tab) tab.close(); return; }
          document.getElementById('orderRef').innerHTML = `${ui('ticket', 15)} Order <b>${esc(order.code)}</b> · ₹${esc(order.amount)}`;
          // The amount of this order, as the server made it (the price from Settings).
          document.getElementById('payAmt').textContent = '₹' + order.amount;
          document.getElementById('paidAmt').textContent = '₹' + order.amount;
          startPolling(order.code);
          openPage(order.paymentUrl, tab);
          waiting(isNative() ? (config.upi && config.upi.house ? 'Pay in your browser, enter your UTR / Transaction No. (8 to 12 digits) there and press "I have paid", then come back here. It unlocks as soon as we accept the payment.' : 'Finish the payment in your browser, then come back here. It confirms automatically.')
            : config.upi && config.upi.house ? 'Pay in the new tab (scan the QR code with any UPI app), then enter your UTR / Transaction No. (8 to 12 digits) there and press "I have paid". We check each payment by hand, and this page unlocks as soon as it is accepted.'
            : 'Finish the payment in the new tab (scan the QR code with any UPI app). This page confirms automatically.');
          const again = order.paymentUrl;
          btn.disabled = false; btn.innerHTML = `${ui('lock', 16)} Open the payment page again`;
          btn.onclick = () => openPage(again);
        } catch (ex) { if (tab) tab.close(); btn.disabled = false; stateEl.innerHTML = `<div class="error">${esc(ex.message)}</div>`; }
      };
    }

    function paymentReceived(st) {
      if (document.getElementById('qrPaid')?.classList.contains('show')) return;   // already shown (verify + poll)
      document.getElementById('upiFrame').hidden = false;
      document.getElementById('qrPaid').classList.add('show');
      ['upiMethods', 'upiMobile', 'upiState', 'payBtn'].forEach((k) => { const el = document.getElementById(k); if (el) el.hidden = true; });
      $app.querySelectorAll('[data-plan]').forEach((b) => (b.disabled = true));
      document.getElementById('utr').value = st.utr || '';
      document.getElementById('paidBox').hidden = false;
      document.getElementById('orderRef').innerHTML = `${ui('check', 15)} Order <b>${esc(order.code)}</b> paid · Ref <b>${esc(st.utr || '—')}</b>`;
      document.getElementById('orderRef').classList.add('paid');
      const dl = document.getElementById('dlNow');
      if (passOnly) {
        dl.textContent = 'Go to my resumes'; dl.onclick = () => { location.hash = '#/dashboard'; };
        loadMe().then(() => {
          if (me.passUntil) document.getElementById('passNote').innerHTML = `${ui('check', 14)} <b>Pass active until ${esc(fmtDate(me.passUntil))}.</b>`;
          renderNav();
        });
        toast('Payment received! Your pass is active.');
        return;
      }
      dl.onclick = async () => {
        dl.disabled = true; dl.textContent = 'Preparing PDF…';
        try { await downloadPdf(resumeId, resume); toast('PDF downloaded'); } catch (ex) { toast(ex.message, true); }
        dl.disabled = false; dl.textContent = 'Download PDF again';
      };
      toast('Payment received! Your download is unlocked.');
    }
    $app.querySelectorAll('[data-plan]').forEach((b) => (b.onclick = () => selectPlan(b.dataset.plan)));
    // Refer-a-friend reward: one free download on this resume (pays the Simple level; a higher template leaves the difference).
    const useFree = document.getElementById('useFree');
    if (useFree) useFree.onclick = async () => {
      const higher = tplLevel(resume.template) > 0;
      if (!confirm(higher ? `Use 1 free download on "${resume.title}"?\n\nIt covers ₹${config.priceSingle} (Simple level). You then pay only the ₹${resume.price - config.priceSingle} difference for this template.` : `Use 1 free download on "${resume.title}"?`)) return;
      useFree.disabled = true;
      try {
        const r = await api(`/api/resumes/${resumeId}/use-free`, { method: 'POST', body: {} });
        await loadMe();
        toast(r.resume.canDownload ? 'Free download used. Your resume is unlocked: press Download PDF.' : 'Free download used. Pay the difference below to download this template.');
        if (r.resume.canDownload) location.hash = '#/edit/' + resumeId; else viewPay(resumeId);
      } catch (ex) { toast(ex.message, true); useFree.disabled = false; }
    };
    selectPlan(plan);
  }

  async function viewPayments() {
    await loadMe(); renderNav();
    const history = await api('/api/payments/mine');
    if (location.hash !== '#/payments') return;
    $app.innerHTML = `<h1>My payments</h1>${accessNotice()}
      <div class="card table-wrap">${history.length ? `<table><tr><th>Date</th><th>Plan</th><th>Order</th><th>Reference</th><th>Amount</th><th>Status</th></tr>
        ${history.map((p) => `<tr><td class="small">${esc(fmtDate(p.created_at))}</td><td>${planLabel(p)}</td><td class="small">${esc(p.order_code || '—')}</td><td><code>${esc(p.utr)}</code></td><td>${rupees(p)}</td>
          <td>${statusBadge(p.status)}${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}</td></tr>`).join('')}</table>` : '<div class="empty">No payments yet. You pay when you press Download on a resume.</div>'}</div>`;
  }
  const PLAN_NAMES = { credits: 'Credit pack', pro_month: 'Monthly membership', pro_year: 'Yearly membership' };
  const planLabel = (p) => PLAN_NAMES[p.plan] || (p.plan === 'pass15' ? `${config.passDays}-day pass` : `Resume: ${esc(p.resume_title || '(deleted)')}`);
  const statusBadge = (s) => `<span class="badge ${s === 'approved' ? 'ok' : s === 'rejected' ? 'bad' : 'warn'}">${s === 'approved' ? 'paid' : s}</span>`;

  // ---------- admin ----------
  async function viewAdmin() {
    // Worked out on every draw: switching UPI payments ON or OFF in Settings adds or removes "Approve payments".
    const TAB_ICONS = { all: 'rupee', approve: 'check', users: 'users', career: 'sparkles', admins: 'shield', settings: 'gear' };
    const tabsNow = () => [['all', 'Payments'], ...(config.upi && config.upi.house ? [['approve', 'Approve payments']] : []), ['users', 'Users'], ['career', 'Career tools'], ...(isSuper(me) ? [['admins', 'Admins'], ['settings', 'Settings']] : [])];
    let tab = sessionStorage.getItem('mior_admintab') || 'all';
    if (!tabsNow().some(([k]) => k === tab)) tab = 'all';
    let edited = false;
    let qTyped = null;
    async function draw(auto) {
      const y = window.scrollY, qEl = document.getElementById('q'); qTyped = auto && qEl ? qEl.value : null;
      const TABS = tabsNow();
      const [stats, rows] = await Promise.all([
        api('/api/admin/stats'),
        tab === 'users' ? api('/api/admin/users?q=' + encodeURIComponent(sessionStorage.getItem('mior_q') || ''))
          : tab === 'admins' ? api('/api/admin/admins')
          : tab === 'career' ? api('/api/admin/career')
          : tab === 'settings' ? api('/api/admin/settings')
          : tab === 'approve' ? api('/api/admin/upi-orders?view=' + (sessionStorage.getItem('mior_apview') || 'review'))
          : api('/api/admin/payments' + (tab === 'all' ? '' : '?status=' + tab)),
      ]);
      if (location.hash !== '#/admin') return;
      $app.innerHTML = `
        <div class="page-head"><div><div class="eyebrow">Control centre</div><h1>Control panel</h1></div>
          <div class="sync-note"><span class="small muted" id="syncAt" title="The figures and lists refresh by themselves every 5 minutes, with no click needed">${ui('refresh', 14)} Synced ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · next in <b id="syncNext">${syncLeft()}</b></span><button class="btn btn-ghost btn-sm" id="syncNow" type="button">${ui('refresh', 14)} Refresh</button></div></div>
        ${config.closed ? `<div class="card" style="border:2px solid #dc2626;color:#991b1b;margin-bottom:14px;padding:12px 16px"><b>The website is OFF.</b> Customers cannot use it. ${isSuper(me) ? 'Switch it ON in Settings.' : 'Only a super admin can switch it ON.'}</div>` : ''}
        <div class="stats kpis">
          <div class="kpi kpi-feat"><span class="kpi-ico">${ui('rupee', 22)}</span><span class="kpi-lbl">Revenue</span><b class="kpi-val">₹${Number(stats.revenue).toLocaleString('en-IN')}</b><span class="kpi-sub">from approved payments</span></div>
          <div class="kpi k-indigo"><span class="kpi-ico">${ui('users', 20)}</span><span class="kpi-lbl">Users</span><b class="kpi-val">${stats.users}</b><span class="kpi-sub">registered customers</span></div>
          <div class="kpi k-pink"><span class="kpi-ico">${ui('ticket', 20)}</span><span class="kpi-lbl">Active passes</span><b class="kpi-val">${stats.activePasses}</b><span class="kpi-sub">running right now</span></div>
          <div class="kpi k-green"><span class="kpi-ico">${ui('check', 20)}</span><span class="kpi-lbl">Payments</span><b class="kpi-val">${stats.payments}</b><span class="kpi-sub">approved</span></div>
          <div class="kpi k-amber"><span class="kpi-ico">${ui('file', 20)}</span><span class="kpi-lbl">Resumes</span><b class="kpi-val">${stats.resumes}</b><span class="kpi-sub">saved by users</span></div>
          <div class="kpi k-indigo"><span class="kpi-ico">${ui('star', 20)}</span><span class="kpi-lbl">Members</span><b class="kpi-val">${stats.members || 0}</b><span class="kpi-sub">memberships running</span></div>
        </div>
        <div class="tabs admin-tabs" role="tablist">${TABS.map(([k, l]) => `<button data-tab="${k}" role="tab" aria-selected="${tab === k}" class="${tab === k ? 'active' : ''}">${ui(TAB_ICONS[k] || 'grid', 16)}<span>${l}</span></button>`).join('')}</div>
        <div class="card table-wrap">${tab === 'career' ? careerExt.adminHtml(rows, isSuper(me)) : tab === 'users' ? usersTable(rows) : tab === 'admins' ? adminsTable(rows) : tab === 'settings' ? settingsForm(rows) : tab === 'approve' ? approveTable(rows) : paymentsTable(rows)}</div>`;
      if (tab === 'admins') bindAdmins();
      if (tab === 'career') careerExt.adminBind(rows, draw);
      if (tab === 'approve') bindApprove();
      // How many payments wait for a yes or no, on the tab itself.
      if (config.upi && config.upi.house) api('/api/admin/upi-orders?view=count').then((c) => { const b = $app.querySelector('[data-tab="approve"]'); if (b && c.review) b.textContent = `Approve payments (${c.review})`; }).catch(() => {});
      if (tab === 'settings') bindSettings();
      edited = false;
      if (auto) { window.scrollTo(0, y); if (qTyped != null && document.getElementById('q')) document.getElementById('q').value = qTyped; }
      document.getElementById('syncNow').onclick = () => { nextSync = Date.now() + ADMIN_SYNC_MS; draw(); };
      $app.addEventListener('input', () => { edited = true; }, { once: true });
      $app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; sessionStorage.setItem('mior_admintab', tab); draw(); }));
      $app.querySelectorAll('[data-access]').forEach((b) => (b.onclick = async () => {
        const [uid, val] = b.dataset.access.split(':');
        if (val === '0' && !confirm('End this user\'s pass now?')) return;
        await api(`/api/admin/users/${uid}/access`, { method: 'POST', body: { grant: val === '1' } }); toast(val === '1' ? `${config.passDays}-day pass given` : 'Pass ended'); draw();
      }));
      $app.querySelectorAll('[data-credits]').forEach((b) => (b.onclick = async () => {
        const n = prompt(`Credits to give ${b.dataset.name} (for example 20). Use a minus sign to take credits away (for example -5).`, '20');
        if (n === null) return;
        try { const r = await api(`/api/admin/users/${b.dataset.credits}/credits`, { method: 'POST', body: { amount: Number(n) } }); toast(`${b.dataset.name} now has ${r.credits} credits`); draw(); } catch (ex) { toast(ex.message, true); }
      }));
      $app.querySelectorAll('[data-member]').forEach((b) => (b.onclick = async () => {
        const [uid, what] = b.dataset.member.split(':');
        if (what === 'end' && !confirm(`End the membership of ${b.dataset.name} now?`)) return;
        try { await api(`/api/admin/users/${uid}/member`, { method: 'POST', body: what === 'end' ? { end: true } : { days: 30 } }); toast(what === 'end' ? 'Membership ended' : '30-day membership given'); draw(); } catch (ex) { toast(ex.message, true); }
      }));
      $app.querySelectorAll('[data-deluser]').forEach((b) => (b.onclick = async () => {
        const { deluser: uid, name, email } = b.dataset;
        const m = openModal(`<div class="del-pop">
            <div class="del-ico">${ui('trash', 26)}</div>
            <h3>Are you sure you want to delete this user?</h3>
            <p><b>${esc(name)}</b><br><span class="muted">${esc(email)}</span></p>
            <p class="small muted">Their account, resumes, payment records, credits and career-tool data will be removed. This cannot be undone.</p>
            <div class="del-actions"><button class="btn btn-ghost" data-no type="button">No, keep</button><button class="btn btn-bad" data-yes type="button">${ui('trash', 15)} Yes, delete</button></div>
          </div>`);
        const yes = m.querySelector('[data-yes]');
        m.querySelector('[data-no]').onclick = () => m.close();
        yes.focus();
        yes.onclick = async () => {
          yes.disabled = true; yes.textContent = 'Deleting…';
          try { await api(`/api/admin/users/${uid}`, { method: 'DELETE', body: { confirm: email } }); m.close(); toast(`${name} was deleted`); draw(); }
          catch (ex) { toast(ex.message, true); m.close(); }
        };
      }));
      const q = document.getElementById('q');
      if (q) q.onkeydown = (e) => { if (e.key === 'Enter') { sessionStorage.setItem('mior_q', q.value); draw(); } };
    }
    function paymentsTable(rows) {
      if (!rows.length) return `<div class="empty">No payments yet.</div>`;
      return `<p class="small muted" style="margin-top:0">${config.upi && config.upi.house
        ? 'All payments are UPI payments straight to your own bank account. Each one is accepted by an admin in <b>Approve payments</b> after checking the bank account. Find any of them in your bank statement by the UTR (reference) and amount.'
        : 'All payments are UPI payments through UPIGateway and are confirmed automatically. Find any of them in the UPIGateway portal by the order number (MIOR-…) or in your bank statement by the UTR.'}</p>
        <table><tr><th>Date</th><th>User</th><th>Plan</th><th>Order</th><th>Reference</th><th>Amount</th><th>Status</th></tr>
        ${rows.map((p) => `<tr><td class="small">${esc(fmtDate(p.created_at))}</td>
          <td>${esc(p.name)}<div class="small muted">${esc(p.email)}</div></td><td class="small">${planLabel(p)}</td><td><b class="small">${esc(p.order_code || '—')}</b></td><td><code>${esc(p.utr)}</code></td><td><b>${rupees(p)}</b></td>
          <td>${statusBadge(p.status)}${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}${p.reviewer ? `<div class="small muted">by ${esc(p.reviewer)}</div>` : ''}</td>
</tr>`).join('')}</table>`;
    }
    // ---- super admin: admin accounts ----
    function adminsTable(rows) {
      return `<div class="admin-split">
        <div>
          <h3 class="tbl-title">${ui('shield', 18)} Admin logins <span class="count">${rows.length}</span></h3>
          <p class="small muted" style="margin-top:0"><b>Admins</b> can see payments, manage users and send reset emails. <b>Super admins</b> can also add or remove admins and change prices.</p>
          <table><tr><th>Name</th><th>Email</th><th>Role</th><th>Added</th><th></th></tr>
          ${rows.map((a) => `<tr><td><b>${esc(a.name)}</b>${a.id === me.id ? ' <span class="small muted">(you)</span>' : ''}</td><td>${esc(a.email)}</td>
            <td><span class="role-tag ${a.role}">${ROLE_LABEL[a.role]}</span></td><td class="small">${esc(fmtDate(a.createdAt))}</td>
            <td>${a.id === me.id ? '' : `<div class="row">
              ${a.role === 'admin' ? `<button class="btn btn-ghost btn-sm" data-role="${a.id}:superadmin">Make super admin</button>` : `<button class="btn btn-ghost btn-sm" data-role="${a.id}:admin">Make admin</button>`}
              <button class="btn btn-bad btn-sm" data-remove="${a.id}" data-name="${esc(a.name)}">Remove access</button></div>`}</td></tr>`).join('')}
          </table>
        </div>
        <form id="newAdmin" class="side-form">
          <h3 class="tbl-title">${ui('plus', 18)} Add an admin</h3>
          <div class="field"><label>Name</label><input id="naName" required placeholder="e.g. Rahul Verma"></div>
          <div class="field"><label>Email (their admin login)</label><input id="naEmail" type="email" required placeholder="name@email.com"></div>
          <div class="field"><label>Access</label><select id="naRole"><option value="admin">Admin</option><option value="superadmin">Super admin</option></select></div>
          <div class="field"><label>Password <span class="muted">(optional)</span></label><input id="naPw" type="password" minlength="8" placeholder="Leave empty to email a set-up code"></div>
          <p class="small muted">Leave the password empty and they'll get an email with a code to set their own password.</p>
          <div class="error" id="naErr"></div>
          <button class="btn btn-primary" style="width:100%">Create admin login</button>
        </form></div>`;
    }
    function bindAdmins() {
      document.getElementById('newAdmin').onsubmit = async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button'); btn.disabled = true;
        try {
          const r = await api('/api/admin/admins', { method: 'POST', body: { name: naName.value, email: naEmail.value, role: naRole.value, password: naPw.value } });
          toast(r.emailed === null ? `${r.admin.name} can now log in` : r.emailed ? `Admin created. Set-up code emailed to ${r.admin.email}` : 'Admin created. Email is not set up, so the set-up code was printed in the server console');
          draw();
        } catch (ex) { document.getElementById('naErr').textContent = ex.message; btn.disabled = false; }
      };
      $app.querySelectorAll('[data-role]').forEach((b) => (b.onclick = async () => {
        const [id, role] = b.dataset.role.split(':');
        try { await api(`/api/admin/admins/${id}/role`, { method: 'POST', body: { role } }); toast(role === 'superadmin' ? 'Now a super admin' : 'Now an admin'); draw(); } catch (ex) { toast(ex.message, true); }
      }));
      $app.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = async () => {
        if (!confirm(`Remove admin access for ${b.dataset.name}? Their admin login will be deleted.`)) return;
        try { await api(`/api/admin/admins/${b.dataset.remove}`, { method: 'DELETE' }); toast('Admin access removed'); draw(); } catch (ex) { toast(ex.message, true); }
      }));
    }

    // ---- super admin: prices, UPIGateway, business details ----
    // In-house UPI: ON / OFF switch, UPI ID and payee name (super admin). The QR code customers scan pays this UPI ID.
    function houseUpiSettings(st) {
      return `<h3 class="tbl-title" style="margin-top:10px">${ui('lock', 18)} <span>UPI payments <span class="muted small" style="font-weight:400">QR to your UPI ID</span></span> <span class="badge ${st.houseUpi ? 'ok' : 'bad'}">${st.houseUpi ? 'ON' : 'OFF'}</span></h3>
        <label class="row" style="gap:10px;align-items:center;cursor:pointer;margin-bottom:6px"><input type="checkbox" class="tgl" role="switch" id="stHouseOn" ${st.houseUpi ? 'checked' : ''}> <b id="stHouseLbl">${st.houseUpi ? 'ON: customers pay by scanning a UPI QR code' : 'OFF: customers cannot pay by UPI QR'}</b></label>
        <div class="grid2">
          <div class="field"><label>Your UPI ID</label><input id="stHouseVpa" maxlength="320" autocomplete="off" spellcheck="false" placeholder="yourname@oksbi" value="${esc(st.houseVpa || '')}"></div>
          <div class="field"><label>Name customers see</label><input id="stHousePayee" maxlength="50" placeholder="Ownix O" value="${esc(st.housePayee || '')}"></div>
        </div>
        <p class="small muted" style="margin:-4px 0 8px">Customers scan a QR code and pay the plan price straight to this UPI ID, with no payment gateway. The UPI ID is never shown to them as text, only inside the QR. After paying, the customer enters the UTR and presses "I have paid"; you check your bank account and accept it in <b>Approve payments</b>.</p>
        ${st.mailReady ? '' : '<p class="small" style="margin:-4px 0 8px;color:#b45309">Email is not set up (no SMTP settings), so the "payment to approve" emails are not being sent. Payments still appear in <b>Approve payments</b>.</p>'}`;
    }

    // Email (SMTP) for payment accepted, password resets and payment alerts. Super admins only; the secret key is never shown.
    function emailSettings(st) {
      const m = st.mail; if (!m) return '';
      const src = m.source === 'admin' ? '<span class="badge ok">on · saved here</span>' : m.source === 'env' ? '<span class="badge ok">on · from server settings</span>' : '<span class="badge bad">not set up</span>';
      return `<h3 class="tbl-title" style="margin-top:10px">${ui('mail', 18)} <span>Email <span class="muted small tbl-sub">payment accepted, password resets, payment alerts</span></span> ${src}</h3>
        ${m.ready ? '' : '<p class="small" style="margin:0 0 8px;color:#b45309">Email is not set up, so "payment accepted" and password reset emails are not being sent.</p>'}
        <div class="grid2">
          <div class="field"><label>SMTP server</label><input id="mlHost" autocomplete="off" spellcheck="false" placeholder="in-v3.mailjet.com" value="${esc(m.host)}"></div>
          <div class="field"><label>Port <span class="muted">· 587 (or 465)</span></label><input id="mlPort" type="number" min="1" max="65535" value="${esc(m.port || 587)}"></div>
          <div class="field"><label>Username <span class="muted">· Mailjet: API key</span></label><input id="mlUser" autocomplete="off" spellcheck="false" value="${esc(m.user)}"></div>
          <div class="field"><label>Password <span class="muted">· Mailjet: Secret key</span></label><input id="mlPass" type="password" autocomplete="new-password" placeholder="${m.passSet ? 'Saved. Type to replace' : 'Paste the secret key'}"></div>
        </div>
        <div class="field"><label>Sender (From) <span class="muted">· must be verified with your email provider</span></label><input id="mlFrom" type="text" spellcheck="false" placeholder="Ownix O &lt;resumemaker.noreply@gmail.com&gt;" value="${esc(m.from)}"></div>
        <div class="error" id="mlErr"></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px">
          <button type="button" class="btn btn-sm btn-primary" id="mlSave">${ui('check', 15)} Save email settings</button>
          <button type="button" class="btn btn-sm btn-ghost" id="mlTest" ${m.ready ? '' : 'disabled'}>${ui('mail', 15)} Send test email to ${esc(me.email)}</button>
          ${m.source === 'admin' ? '<button type="button" class="btn btn-sm btn-ghost" id="mlClear">Remove saved settings</button>' : ''}
        </div>
        <p class="small muted" style="margin:0 0 8px">Saving checks the login with the email server first, so wrong details are never saved. Settings saved here are used instead of the server's SMTP settings.</p>
        ${emailTemplates(st)}`;
    }
    // Email templates: subject + text above and below the code, per email. The Ownix O header and the code box are always added.
    function emailTemplates(st) {
      const T = st.mailTemplates; if (!T) return '';
      const kind = sessionStorage.getItem('mior_tplkind') || 'paid', t = T[kind] || T.paid;
      return `<h3 class="tbl-title" style="margin-top:14px">${ui('file', 18)} <span>Email templates <span class="muted small tbl-sub">what customers read in their emails</span></span></h3>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">${Object.entries(T).map(([k, v]) => `<button type="button" class="btn btn-sm ${k === kind ? 'btn-primary' : 'btn-ghost'}" data-tplkind="${k}">${esc(v.label)}${v.custom ? ' ✎' : ''}</button>`).join('')}</div>
        <div class="field"><label>Subject</label><input id="etSubject" maxlength="150" value="${esc(t.subject)}"></div>
        <div class="field"><label>Text above the ${kind === 'paid' ? 'button' : 'code'}</label><textarea id="etIntro" rows="3" maxlength="1500">${esc(t.intro)}</textarea></div>
        <div class="tpl-codebox ${kind === 'paid' ? 'is-btn' : ''}" aria-hidden="true">${kind === 'paid' ? '<span class="tpl-btn">Download my resume</span>' : '4 8 2 9 1 3'} <span class="muted small">· the ${kind === 'paid' ? 'button' : 'code box'} is always added here</span></div>
        <div class="field"><label>Text below the ${kind === 'paid' ? 'button' : 'code'}</label><textarea id="etNote" rows="4" maxlength="1500">${esc(t.note)}</textarea></div>
        <p class="small muted" style="margin:-4px 0 8px">You can use ${(t.vars || []).map((v) => `<code>{${v}}</code>`).join(', ')}${kind === 'paid' ? ' (<code>{details}</code> says what was unlocked, e.g. the resume or the pass)' : ''}. Each new line becomes a new paragraph. The Ownix O header, "Hi {name}," and the ${kind === 'paid' ? 'button' : 'code box'} are added automatically. ${kind === 'paid' ? 'Sent when an admin accepts a payment.' : kind === 'reset' ? 'Sent only when a customer presses Forgot password.' : 'Sent to a new admin.'} ${t.custom ? '<b>Edited</b> (✎).' : 'Using the default text.'}</p>
        <div class="error" id="etErr"></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <button type="button" class="btn btn-sm btn-primary" id="etSave">${ui('check', 15)} Save template</button>
          <button type="button" class="btn btn-sm btn-ghost" id="etPreview">Preview</button>
          <button type="button" class="btn btn-sm btn-ghost" id="etTest" ${st.mail && st.mail.ready ? '' : 'disabled'}>${ui('mail', 15)} Send test to ${esc(me.email)}</button>
          ${t.custom ? '<button type="button" class="btn btn-sm btn-ghost" id="etReset">Reset to default</button>' : ''}
        </div>
        <div id="etView"></div>`;
    }
    function bindTemplates() {
      const save = document.getElementById('etSave'); if (!save) return;
      const err = document.getElementById('etErr'), kind = sessionStorage.getItem('mior_tplkind') || 'paid';
      const body = () => ({ kind, subject: etSubject.value, intro: etIntro.value, note: etNote.value });
      $app.querySelectorAll('[data-tplkind]').forEach((b) => (b.onclick = () => { sessionStorage.setItem('mior_tplkind', b.dataset.tplkind); draw(); }));
      save.onclick = async () => { err.textContent = ''; try { await api('/api/admin/mail/template', { method: 'PUT', body: body() }); toast('Email template saved. New emails use it straight away.'); draw(); } catch (ex) { err.textContent = ex.message; } };
      document.getElementById('etPreview').onclick = async () => {
        err.textContent = '';
        try {
          const r = await api('/api/admin/mail/template/preview', { method: 'POST', body: body() });
          const view = document.getElementById('etView');
          view.innerHTML = `<div class="et-preview"><div class="small"><b>Subject:</b> ${esc(r.subject)}</div><iframe title="Email preview" sandbox=""></iframe></div>`;
          view.querySelector('iframe').srcdoc = r.html;
        } catch (ex) { err.textContent = ex.message; }
      };
      const test = document.getElementById('etTest');
      if (test) test.onclick = async () => { err.textContent = ''; test.disabled = true; try { const r = await api('/api/admin/mail/template/test', { method: 'POST', body: body() }); toast('Test email sent to ' + r.to); } catch (ex) { err.textContent = ex.message; } test.disabled = false; };
      const rs = document.getElementById('etReset');
      if (rs) rs.onclick = async () => { if (!confirm('Go back to the default text for this email?')) return; try { await api('/api/admin/mail/template', { method: 'PUT', body: { kind, reset: true } }); toast('Back to the default text'); draw(); } catch (ex) { err.textContent = ex.message; } };
    }
    function bindEmail() {
      const save = document.getElementById('mlSave'); if (!save) return;
      const err = document.getElementById('mlErr');
      save.onclick = async () => {
        err.textContent = ''; save.disabled = true; const t = save.innerHTML; save.textContent = 'Checking the login…';
        try {
          await api('/api/admin/mail', { method: 'PUT', body: { host: mlHost.value.trim(), port: +mlPort.value, user: mlUser.value.trim(), pass: mlPass.value, from: mlFrom.value.trim() } });
          toast('Email settings saved. Login to the email server works.'); draw();
        } catch (ex) { err.textContent = ex.message; save.disabled = false; save.innerHTML = t; }
      };
      const test = document.getElementById('mlTest');
      if (test) test.onclick = async () => {
        err.textContent = ''; test.disabled = true;
        try { const r = await api('/api/admin/mail/test', { method: 'POST', body: {} }); toast('Test email sent to ' + r.to + '. Check the inbox (and Spam).'); }
        catch (ex) { err.textContent = ex.message; }
        test.disabled = false;
      };
      const clr = document.getElementById('mlClear');
      if (clr) clr.onclick = async () => {
        if (!confirm('Remove the email settings saved here?\n\nThe server\'s own SMTP settings are used instead, if it has any. Without email, payment and password reset emails are not sent.')) return;
        try { await api('/api/admin/mail', { method: 'PUT', body: { clear: true } }); toast('Saved email settings removed'); draw(); } catch (ex) { err.textContent = ex.message; }
      };
    }

    // In-house UPI: customers who pressed "I have paid", waiting for an admin to check the bank account and say yes or no.
    function approveTable(data) {
      const view = sessionStorage.getItem('mior_apview') || 'review';
      const rows = data.rows || [];
      const head = `<div class="row" style="margin-bottom:10px;gap:8px"><button class="btn btn-sm ${view === 'review' ? 'btn-primary' : 'btn-ghost'}" data-apview="review">Waiting for you (${data.review || 0})</button><button class="btn btn-sm ${view === 'all' ? 'btn-primary' : 'btn-ghost'}" data-apview="all">All unpaid orders (7 days)</button></div>
        <p class="small muted" style="margin-top:0">These customers say they have paid. Find the <b>UTR</b> and <b>amount</b> in your bank account or UPI app, then accept (the download unlocks at once) or reject. "All unpaid orders" also lists customers who never entered a UTR, in case one paid and contacts you.</p>`;
      if (!rows.length) return head + `<div class="empty">${view === 'review' ? 'Nothing waiting. No customer has a payment to approve.' : 'No unpaid orders in the last 7 days.'}</div>`;
      return head + `<table><tr><th>When</th><th>Customer</th><th>For</th><th>Order</th><th>Amount</th><th>UTR</th><th></th></tr>
        ${rows.map((o) => `<tr><td class="small">${esc(fmtDate(o.claimed_at || o.created_at))}</td>
          <td>${esc(o.name)}<div class="small muted">${esc(o.email)}${o.phone ? ' · ' + esc(o.phone) : ''}</div></td>
          <td class="small">${o.plan === 'single' ? 'One resume' + (o.resume_title ? `<div class="muted">${esc(o.resume_title)}</div>` : '') : PLAN_NAMES[o.plan] || 'Pass'}</td>
          <td><b class="small">${esc(o.code)}</b></td><td><b>₹${paiseText(o.amount_paise)}</b></td>
          <td>${o.claimed_utr ? `<code>${esc(o.claimed_utr)}</code>` : '<span class="small muted">not entered</span>'}${o.rejected_at ? `<div><span class="badge bad">rejected</span>${o.reject_note ? `<div class="small muted">${esc(o.reject_note)}</div>` : ''}</div>` : ''}</td>
          <td><div class="row" style="gap:6px"><button class="btn btn-primary btn-sm" data-apaccept="${esc(o.code)}" data-amt="${o.amount_paise}" data-utr="${esc(o.claimed_utr || '')}" data-name="${esc(o.name)}">Accept</button>
            ${o.rejected_at ? '' : `<button class="btn btn-bad btn-sm" data-apreject="${esc(o.code)}">Reject</button>`}</div></td></tr>`).join('')}</table>`;
    }
    function bindApprove() {
      $app.querySelectorAll('[data-apview]').forEach((b) => (b.onclick = () => { sessionStorage.setItem('mior_apview', b.dataset.apview); draw(); }));
      $app.querySelectorAll('[data-apaccept]').forEach((b) => (b.onclick = async () => {
        const code = b.dataset.apaccept, amt = paiseText(+b.dataset.amt);
        let utr = b.dataset.utr;
        if (!utr) {
          utr = prompt(`${b.dataset.name} did not enter a UTR for ${code} (₹${amt}).\n\nEnter the UTR / Transaction No. (8 to 12 digits) of this payment from your bank account (or leave empty to accept without one):`, '');
          if (utr === null) return;
        } else if (!confirm(`Accept ₹${amt} from ${b.dataset.name} for ${code}?\n\nUTR ${utr}\n\nOnly accept after you have seen this payment in your bank account. The download unlocks at once.`)) return;
        b.disabled = true;
        try { await api(`/api/admin/upi-orders/${code}/accept`, { method: 'POST', body: { utr: b.dataset.utr ? '' : utr } }); toast(`${code} accepted. The customer can download now.`); draw(); }
        catch (ex) { toast(ex.message, true); b.disabled = false; }
      }));
      $app.querySelectorAll('[data-apreject]').forEach((b) => (b.onclick = async () => {
        const reason = prompt('Reject this payment? The customer will see this reason and can enter the UTR again.', 'No payment with this UTR found');
        if (reason === null) return;
        try { await api(`/api/admin/upi-orders/${b.dataset.apreject}/reject`, { method: 'POST', body: { reason } }); toast('Rejected'); draw(); }
        catch (ex) { toast(ex.message, true); }
      }));
    }

    function settingsForm(st) {
      return `<form id="settingsForm" class="settings-grid">
        <div>
          <h3 class="tbl-title">${ui('lock', 18)} Website ${st.siteOpen ? '<span class="badge ok">ON</span>' : '<span class="badge bad">OFF</span>'}</h3>
          <label class="row" style="gap:10px;align-items:center;cursor:pointer;margin-bottom:6px"><input type="checkbox" class="tgl" role="switch" id="stOpen" ${st.siteOpen ? 'checked' : ''}> <b id="stOpenLbl">${st.siteOpen ? 'ON: customers can use the website' : 'OFF: only admins can use the website'}</b></label>
          <p class="small muted" style="margin:0 0 8px">Switch OFF to close the website and the Android app for customers. They cannot log in, sign up, build, pay or download until you switch it ON again. Admins can still log in and work.</p>
          <div class="field"><label>Message customers see while it is OFF</label><input id="stClosedMsg" maxlength="200" placeholder="The website is closed right now. Please come back later." value="${esc(st.closedMessage || '')}"></div>
          <h3 class="tbl-title">${ui('rupee', 18)} Plans on sale</h3>
          <div class="grid2" style="margin-bottom:4px">
            <label class="row" style="gap:10px;align-items:center;cursor:pointer"><input type="checkbox" class="tgl" role="switch" id="stSingleOn" ${st.singleOn ? 'checked' : ''}> <span><b>Price per resume</b> <span class="badge ${st.singleOn ? 'ok' : 'bad'}">${st.singleOn ? 'ON' : 'OFF'}</span></span></label>
            <label class="row" style="gap:10px;align-items:center;cursor:pointer"><input type="checkbox" class="tgl" role="switch" id="stPassOn" ${st.passOn ? 'checked' : ''}> <span><b>Pass</b> <span class="badge ${st.passOn ? 'ok' : 'bad'}">${st.passOn ? 'ON' : 'OFF'}</span></span></label>
          </div>
          <p class="small muted" style="margin:0 0 10px">Switch a plan OFF to stop selling it: it is hidden from customers and cannot be bought. Passes already bought keep running. At least one plan must stay ON.</p>
          <h3 class="tbl-title">${ui('rupee', 18)} Prices</h3>
          <div class="grid2">
            <div class="field"><label>Lowest price per resume (₹) <span class="muted">· Simple templates</span></label><input id="stSingle" type="number" min="1" max="100000" step="1" value="${st.priceSingle}" required></div>
            <div class="field"><label>Difference per template level (₹) <span class="muted">· 0 = same price for all</span></label><input id="stStep" type="number" min="0" max="100000" step="1" value="${st.priceStep || 0}" required></div>
            <div class="field"><label>Pass price (₹)</label><input id="stPass" type="number" min="1" max="100000" step="1" value="${st.pricePass}" required></div>
            <div class="field"><label>Pass length (days)</label><input id="stDays" type="number" min="1" max="365" step="1" value="${st.passDays}" required></div>
            <div class="field"><label>Pass downloads per day <span class="muted">(0 = no limit)</span></label><input id="stDaily" type="number" min="0" max="100" step="1" value="${st.passDailyLimit}" required></div>
          </div>

          ${houseUpiSettings(st)}
          ${st.houseUpi ? '' : `<h3 class="tbl-title" style="margin-top:10px">${ui('lock', 18)} UPI payments (UPIGateway) ${st.upiMock ? '<span class="badge warn">mock mode</span>' : st.upiKeySet ? '<span class="badge ok">on</span>' : '<span class="badge warn">off</span>'}</h3>
          <p class="small muted" style="margin:0 0 8px">Customers pay with any UPI app and the money goes straight to the UPI / bank account linked in your <a href="https://portal.ekqr.in" target="_blank" rel="noopener">UPIGateway portal</a>. Downloads unlock automatically. Without a key, customers can't pay.</p>
          <div class="field"><label>UPIGateway API key</label><input id="stUpiKey" type="password" autocomplete="new-password" placeholder="${st.upiKeySet ? 'Saved. Type to replace' : 'Paste the API key from the UPIGateway portal'}"></div>
          <p class="small muted" style="margin:-4px 0 8px">In the UPIGateway portal, set the <b>Webhook URL</b> to <code class="wrap-any">${esc(st.webhookUrl)}</code> (recommended; payments also confirm without it). ${st.upiKeySet ? '<label class="small" style="display:inline-flex;gap:6px;align-items:center;margin-left:4px"><input type="checkbox" id="stUpiClear" style="width:auto"> Turn UPI payments off (remove key)</label>' : ''}</p>
          ${st.upiMock ? '<p class="small" style="margin:-4px 0 8px;color:#b45309">Mock mode is on (UPIGATEWAY_MOCK=1 in .env): payments are fake. Remove it before going live.</p>' : ''}`}

          <h3 class="tbl-title" style="margin-top:10px">${ui('gift', 18)} <span>Refer a friend <span class="muted small tbl-sub">rewards for bringing new customers</span></span> <span class="badge ${st.referralOn ? 'ok' : 'bad'}">${st.referralOn ? 'ON' : 'OFF'}</span></h3>
          <div class="grid2">
            <label class="row" style="gap:10px;align-items:center;cursor:pointer"><input type="checkbox" class="tgl" role="switch" id="stRefOn" ${st.referralOn ? 'checked' : ''}> <span>Customers can share their referral link</span></label>
            <div class="field"><label>Rewarded friends per customer <span class="muted">· 0 = no rewards</span></label><input id="stRefLimit" type="number" min="0" max="1000" step="1" value="${st.referralLimit}"></div>
          </div>
          <p class="small muted" style="margin:-4px 0 10px">A friend who signs up with a customer's link gets 5 free credits. When that friend's first payment is accepted, the customer gets 1 free resume download (Simple template price) + 5 credits.</p>

          <h3 class="tbl-title" style="margin-top:10px">${ui('idcard', 18)} <span>Business details <span class="muted small tbl-sub">shown on Contact, Terms and Privacy pages</span></span></h3>
          <div class="grid2">
            <div class="field"><label>Business / owner name</label><input id="stBiz" value="${esc(st.bizName || '')}" maxlength="100"></div>
            <div class="field"><label>Support email</label><input id="stMail" type="email" value="${esc(st.supportEmail || '')}" placeholder="support@yourdomain.com"></div>
            <div class="field"><label>Support phone</label><input id="stPhone" value="${esc(st.supportPhone || '')}" placeholder="+91 98765 43210"></div>
          </div>
          <div class="field"><label>Business address</label><textarea id="stAddr" rows="2" maxlength="300" placeholder="Street, city, state, PIN">${esc(st.bizAddress || '')}</textarea></div>
          ${!st.supportEmail || !st.supportPhone || !st.bizAddress ? '<p class="small" style="margin:-4px 0 8px;color:#b45309">Customers and Google need a real email, phone and address on the Contact page.</p>' : ''}
          <p class="small muted" style="margin:0 0 8px">Public pages: <a href="/contact" target="_blank">Contact</a> · <a href="/terms" target="_blank">Terms</a> · <a href="/privacy" target="_blank">Privacy</a> · <a href="/refund" target="_blank">Refunds</a> · <a href="/shipping" target="_blank">Shipping</a></p>
          ${emailSettings(st)}
          <div class="error" id="stErr"></div>
          <button class="btn btn-primary">Save settings</button>
          <p class="small muted">Saved prices apply straight away to the payment page, the home page and new payments.</p>
        </div>
        <div class="st-preview" id="stPreview"></div>
      </form>`;
    }

    function bindSettings() {
      const prev = () => {
        const one = +stSingle.value || 0, step = +document.getElementById('stStep').value || 0, pass = +stPass.value || 0, days = +stDays.value || 0, daily = +stDaily.value || 0;
        const names = Object.fromEntries(CATEGORIES);
        document.getElementById('stPreview').innerHTML = `<div class="small muted" style="margin-bottom:8px">What users will see</div>
          <div class="plan active" style="margin-bottom:10px"><div class="plan-name">This resume · by template level</div>
            <div class="tier-list">${PRICE_LEVELS.map((cats, i) => (cats = [].concat(cats), `<div class="tier"><span class="tier-n">${i + 1}</span><span>${cats.map((c) => names[c] || c).join(' & ')} <span class="muted small">(${TEMPLATES.filter((t) => cats.includes(t.cat)).length})</span></span><b>₹${one + i * step}</b></div>`)).join('')}</div>
            <div class="small muted">Per resume, one-time. Switching up a level after paying costs only the difference.</div></div>
          <div class="plan"><div class="plan-name">${days}-day pass</div><div class="price">₹${pass}</div><div class="small muted">${daily ? `${daily} download${daily === 1 ? '' : 's'} a day` : 'Unlimited downloads'} for ${days} days</div></div>`;
      };
      ['stSingle', 'stStep', 'stPass', 'stDays', 'stDaily'].forEach((id) => document.getElementById(id).addEventListener('input', prev));
      prev();
      bindEmail();
      bindTemplates();
      const stOpen = document.getElementById('stOpen');
      const stHouseOn = document.getElementById('stHouseOn');
      stHouseOn.onchange = () => { document.getElementById('stHouseLbl').textContent = stHouseOn.checked ? 'ON: customers pay by scanning a UPI QR code (press Save)' : 'OFF: customers cannot pay by UPI QR (press Save)'; };
      stOpen.onchange = () => { document.getElementById('stOpenLbl').textContent = stOpen.checked ? 'ON: customers can use the website' : 'OFF: only admins can use the website (press Save)'; };
      document.getElementById('settingsForm').onsubmit = async (e) => {
        e.preventDefault();
        try {
          if (!stOpen.checked && !config.closed && !confirm('Switch the website OFF?\n\nCustomers will not be able to log in, sign up, pay or download until you switch it ON again.')) return;
          if (!stHouseOn.checked && config.upi && config.upi.house && !confirm('Switch UPI payments OFF?\n\nCustomers will not be able to pay by UPI QR until you switch it ON again.')) return;
          const clear = document.getElementById('stUpiClear')?.checked;
          if (clear && !confirm('Turn off UPI payments? Customers will not be able to pay until a new key is added.')) return;
          const st = await api('/api/admin/settings', { method: 'PUT', body: { priceSingle: +stSingle.value, priceStep: +document.getElementById('stStep').value, pricePass: +stPass.value, passDays: +stDays.value, passDailyLimit: +stDaily.value,
            upiKey: document.getElementById('stUpiKey')?.value || '', upiClear: !!clear,
            houseUpiOn: stHouseOn.checked, houseVpa: document.getElementById('stHouseVpa').value.trim(), housePayee: document.getElementById('stHousePayee').value.trim(),
            siteOpen: stOpen.checked, closedMessage: document.getElementById('stClosedMsg').value,
            singleOn: document.getElementById('stSingleOn').checked, passOn: document.getElementById('stPassOn').checked,
            referralOn: document.getElementById('stRefOn').checked, referralLimit: +document.getElementById('stRefLimit').value,
            bizName: stBiz.value, supportEmail: stMail.value, supportPhone: stPhone.value, bizAddress: stAddr.value } });
          Object.assign(config, st); config.upi = { enabled: !!(st.houseUpi || st.upiKeySet || st.upiMock), house: !!st.houseUpi, mock: !!st.upiMock };
          config.closed = !st.siteOpen; config.closedMessage = st.closedMessage;
          toast(st.siteOpen ? 'Settings saved. The website is ON.' : 'Settings saved. The website is OFF for customers.'); draw();
        } catch (ex) { document.getElementById('stErr').textContent = ex.message; }
      };
    }

    function usersTable(rows) {
      const days = rows[0] && rows[0].inactiveDays;
      return `${days ? `<p class="small muted" style="margin-top:0">A user who has not used the site for <b>${days} days</b> is deleted automatically, with their resumes and payment records. Admins are never deleted, nor is anyone with a running pass or a payment waiting for approval.</p>` : ''}<div class="row" style="margin-bottom:10px"><input id="q" placeholder="Search name or email, press Enter" value="${esc(sessionStorage.getItem('mior_q') || '')}" style="max-width:320px"></div>
        ${rows.length ? `<table><tr><th>Name</th><th>Email</th><th>Joined</th><th>Last active</th><th>Resumes</th><th>Pass</th><th>Tools</th><th></th></tr>
        ${rows.map((u) => `<tr><td>${esc(u.name)}${u.referredBy ? `<div class="small muted" title="${esc(u.referredBy.email)}">${ui('gift', 12)} via ${esc(u.referredBy.name)}${u.referredBy.rewarded ? ' · rewarded' : ''}</div>` : ''}${u.referrals && u.referrals.joined ? `<div class="small muted">${ui('users', 12)} referred ${u.referrals.joined} · rewarded ${u.referrals.rewarded}${u.referrals.freeDownloads ? ` · ${u.referrals.freeDownloads} free dl` : ''}</div>` : ''}</td><td>${esc(u.email)}</td><td class="small">${esc(fmtDate(u.createdAt))}</td><td class="small">${esc(fmtDate(u.lastActive))}</td><td>${u.resumeCount}</td>
          <td>${u.passUntil ? `<span class="badge ok">until ${esc(fmtDate(u.passUntil))}</span>` : '<span class="badge warn">none</span>'}</td>
          <td class="small">${u.member ? `<span class="badge ok">Member</span><div class="muted">until ${esc(fmtDate(u.memberUntil))}</div>` : `<b>${u.credits ?? 0}</b> credits`}</td>
          <td><div class="row"><button class="btn btn-ghost btn-sm" data-credits="${u.id}" data-name="${esc(u.name)}">± Credits</button><button class="btn btn-ghost btn-sm" data-member="${u.id}:${u.member ? 'end' : '30'}" data-name="${esc(u.name)}">${u.member ? 'End membership' : '+30 days member'}</button><button class="btn btn-ghost btn-sm" data-access="${u.id}:1">+${config.passDays} days</button>${u.passUntil ? `<button class="btn btn-bad btn-sm" data-access="${u.id}:0">End pass</button>` : ''}<button class="btn btn-bad btn-sm" data-deluser="${u.id}" data-name="${esc(u.name)}" data-email="${esc(u.email)}" title="Delete this account">${ui('trash', 14)} Delete</button></div></td></tr>`).join('')}</table>` : '<div class="empty">No users found.</div>'}`;
    }
    nextSync = Date.now() + ADMIN_SYNC_MS;
    await draw();
    // Auto refresh: every 5 minutes, with no click needed, the open tab reloads its figures and lists (as if Refresh
    // were pressed). Switching tabs does not move the timer; pressing Refresh starts a new 5 minutes.
    // It only holds off while a popup is open or Settings has changes not yet saved, so nothing being edited is lost.
    clearInterval(adminSync);
    adminSync = setInterval(() => {
      if (location.hash !== '#/admin' || !me) { clearInterval(adminSync); return; }
      const left = document.getElementById('syncNext');
      if (Date.now() < nextSync) { if (left) left.textContent = syncLeft(); return; }
      if (document.querySelector('.modal:not(.m-out)') || (tab === 'settings' && edited)) { if (left) left.textContent = 'after you save or close'; return; }
      nextSync = Date.now() + ADMIN_SYNC_MS;
      draw(true).catch(() => {});
    }, 1000);
  }
  const ADMIN_SYNC_MS = 5 * 60 * 1000; let adminSync = 0, nextSync = 0;
  const syncLeft = () => { const t = Math.max(0, Math.ceil((nextSync - Date.now()) / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

  // ---------- tables on phones ----------
  // Every table gets its column names on each cell (data-label), so on a phone each row shows as a labelled card
  // instead of a table wider than the screen (see "Tables on phones" in theme.css).
  function stackTables() {
    $app.querySelectorAll('table').forEach((tb) => {
      const rows = [...tb.rows], head = rows[0];
      if (!head || !head.cells.length || head.cells[0].tagName !== 'TH') return;
      const labels = [...head.cells].map((c) => c.textContent.trim());
      head.classList.add('t-head'); tb.classList.add('t-stack');
      rows.slice(1).forEach((r) => [...r.cells].forEach((c, i) => { if (!c.hasAttribute('data-label')) c.setAttribute('data-label', labels[i] || ''); }));
    });
  }
  new MutationObserver(stackTables).observe($app, { childList: true, subtree: true });

  // ---------- optional automatic logout after no activity ----------
  // Off by default (sessionMinutes 0): users and admins stay logged in until they press Log out.
  // Any click, tap, key, scroll or typing counts as activity (shared by all tabs through localStorage).
  // While the person is active, the login is renewed about once a minute; after sessionMinutes (5) with
  // no activity they are logged out and sent to Log in, which brings them back to the same page.
  // A payment page is never interrupted: the customer may be in their UPI app.
  const ACTIVE_KEY = 'mior_active';
  const markActive = () => { try { localStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch {} };
  const lastActive = () => { try { return +localStorage.getItem(ACTIVE_KEY) || 0; } catch { return 0; } };
  let markT = 0;
  ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart', 'input'].forEach((ev) =>
    window.addEventListener(ev, () => { if (Date.now() - markT > 5000) { markT = Date.now(); markActive(); } }, { passive: true, capture: true }));
  function idleCheck() {
    if (!me || !store.token || !config.sessionMinutes) return;
    const limit = (config.sessionMinutes || 5) * 60 * 1000, idle = Date.now() - lastActive();
    const paying = /^#\/(pay\/\d+|pass|buy\/\w+)$/.test(location.hash);
    if (idle >= limit && !paying) {
      const wasAdmin = isAdmin(me);
      store.token = null; me = null;
      if (!/^#\/(login|register|forgot|admin$)/.test(location.hash)) sessionStorage.setItem('mior_next', location.hash);
      const to = wasAdmin ? '#/admin' : '#/login';
      if (location.hash === to) route(); else location.hash = to;
      const m = config.sessionMinutes || 5;
      setTimeout(() => toast(`You were logged out after ${m} minute${m === 1 ? '' : 's'} of no activity. Please log in again.`, true), 300);
      return;
    }
    // Active (or paying) but nothing sent to the server for a minute: renew the login now.
    if ((idle < 60 * 1000 || paying) && Date.now() - lastServer > 60 * 1000) api('/api/me').catch(() => {});
  }
  setInterval(idleCheck, 15 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) idleCheck(); });

  // ---------- career tools (public/career.js) ----------
  // The career screens live in their own file. It registers itself in window.OwnovaExt before this file runs
  // and gets the helpers below; its routes are added to the router.
  const ctx = {
    api, esc, ui, toast, openModal, $app, store, API, fmtDate, isAdmin, isSuper, isNative, guard, route, renderNav, loadMe, takeToken, thumb, tplById, paiseText,
    get me() { return me; }, get config() { return config; },
  };
  (window.OwnovaExt || []).forEach((make) => { const e = make(ctx); Object.assign(careerExt, e); routes.push(...(e.routes || [])); });

  // ---------- boot ----------
  (async function boot() {
    // Refer a friend: a link like /?ref=CODE is remembered (30 days) and sent with the sign-up; the address is cleaned up.
    try {
      const u = new URL(location.href), ref = (u.searchParams.get('ref') || '').trim();
      if (ref) {
        localStorage.setItem('mior_ref', JSON.stringify({ code: ref.slice(0, 12), at: Date.now() }));
        u.searchParams.delete('ref'); history.replaceState(null, '', u.pathname + u.search + u.hash);
      }
    } catch {}
    try { [config, appInfo] = await Promise.all([api('/api/config'), api('/api/app-info')]); configAt = Date.now(); } catch {}
    await loadMe();
    // Opening the site (or the app) with no page in the address starts on the Templates page.
    // The logo and "#/" links still open the home page.
    // A logged-out visitor never starts on Log in / Sign up: a phone reopening a saved login link, or a
    // saved members-only page (which would bounce to login), also starts on Templates.
    // The Log in and Sign up buttons still work, since they change the page after this start-up.
    const startsOnLogin = !me && /^#\/(login|register|dashboard|edit\/\d+|pay\/\d+|pass|payments|jobs|upgrade|buy\/\w+|tools\/[\w/]+|learn\/[\w/-]+)$/.test(location.hash);
    if (!location.hash || location.hash === '#' || location.hash === '#/' || startsOnLogin) history.replaceState(null, '', '#/templates');
    // Admins always start on the Control panel (website and app).
    if (me && isAdmin(me) && /^(#?\/?|#\/(templates|login|register))$/.test(location.hash)) history.replaceState(null, '', '#/admin');
    route();
  })();
})();
