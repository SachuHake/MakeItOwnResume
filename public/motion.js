/* Ownix O motion: plays the entrance of a screen when the address changes (styles in motion.css).
   Re-renders that are not a new screen (typing, filters, the Control panel auto-refresh) do not animate. */
(function () {
  var app = document.getElementById('app');
  if (!app || !window.MutationObserver) return;
  var GRIDS = '.tpl-grid, .resume-grid, .tool-grid, .feature-grid, .price-grid, .plans, .kpis, .up-grid, .type-grid';
  var AUTH = /^#\/(login|register)$/;
  var until = Date.now() + 1500, faded = false, swap = false, prev = location.hash;

  window.addEventListener('hashchange', function () {
    var h = location.hash;
    swap = AUTH.test(prev) && AUTH.test(h);            // Log in <-> Sign up: only refresh the form
    prev = h; until = Date.now() + 800; faded = false;
  });

  // cascade delays: quick at first, then closer together, never long
  var delay = function (i, start, step) { return Math.round(start + (i ? Math.min(420, step * Math.pow(i, 0.85)) : 0)) + 'ms'; };

  function play() {
    if (!faded) { faded = true; app.classList.remove('m-page'); void app.offsetWidth; app.classList.add('m-page'); }
    app.querySelectorAll(GRIDS).forEach(function (g) {
      Array.prototype.slice.call(g.children, 0, 14).forEach(function (c, i) {
        if (c.classList.contains('m-item')) return;
        c.style.setProperty('--d', delay(i, 0, 45)); c.classList.add('m-item'); revealLater(c);
      });
    });
    app.querySelectorAll('.home-sec > .sec-head, .stats-strip').forEach(function (el) {
      if (el.classList.contains('m-sec')) return;
      el.classList.add('m-sec'); revealLater(el);
    });
    var shell = app.querySelector('.auth-shell');
    if (shell && !shell.classList.contains('m-auth') && !shell.classList.contains('m-swap')) {
      if (swap) { shell.classList.add('m-swap'); return; }
      shell.classList.add('m-auth');
      shell.querySelectorAll('.auth-side-in > :not(ul), .auth-side-in > ul > li').forEach(function (el, i) { el.style.setProperty('--d', delay(i, 140, 55)); el.classList.add('m-in'); });
      shell.querySelectorAll('.auth-main > :not(form), #authForm > *').forEach(function (el, i) { el.style.setProperty('--d', delay(i, 200, 40)); el.classList.add('m-in'); });
    }
  }

  // a short shake when an error message appears (a wrong password, a missing field)
  function shake(el) {
    if (!el.animate || !el.textContent.trim() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ translate: '0 0' }, { translate: '-6px 0' }, { translate: '5px 0' }, { translate: '-3px 0' }, { translate: '0 0' }], { duration: 320, easing: 'ease-out' });
  }

  // ---------- every button: a small squeeze on press, a gentle spring back on release ----------
  // Uses the separate "scale" property, so it adds to each button's own press/hover movement instead of replacing it.
  // Mouse and touch only: keyboard presses are left instant.
  var PRESS = 'button, .btn, [role="button"], #nav a, .tabs a, .chip, .plan, .tool-tile, .type-btn, .link-btn, .pw-toggle, .modal-x';
  var held = null;
  function release() {
    if (!held) return;
    var h = held; held = null;
    h.a.cancel();
    h.el.animate([{ scale: String(h.s) }, { scale: String(1 + (1 - h.s) * 0.35) }, { scale: '1' }], { duration: 280, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || !Element.prototype.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var el = e.target.closest && e.target.closest(PRESS);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    var w = el.getBoundingClientRect().width, s = w > 360 ? 0.985 : w > 200 ? 0.975 : 0.955;   // big things squeeze less
    var a = el.animate([{ scale: '1' }, { scale: String(s) }], { duration: 110, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'forwards' });
    held = { el: el, s: s, a: a };
  }, true);
  ['pointerup', 'pointercancel', 'dragstart'].forEach(function (ev) {
    document.addEventListener(ev, release, true);
  });

  var calm = function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  // ---------- ripple: a soft wave spreads from exactly where the button was pressed ----------
  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || calm()) return;
    var b = e.target.closest && e.target.closest('.btn');
    if (!b || b.disabled) return;
    var r = b.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2.2;
    var w = document.createElement('span');
    w.className = 'm-ripple'; w.setAttribute('aria-hidden', 'true');
    w.style.width = w.style.height = size + 'px';
    w.style.left = (e.clientX - r.left - size / 2) + 'px'; w.style.top = (e.clientY - r.top - size / 2) + 'px';
    b.appendChild(w);
    var a = w.animate([{ scale: '0.05', opacity: 0.38 }, { scale: '1', opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.23, 1, .32, 1)' });
    a.onfinish = function () { w.remove(); };
  }, true);

  // ---------- magnetic main buttons: lean toward the mouse with a spring (computer mouse only) ----------
  var mag = null, mx = 0, my = 0, cx = 0, cy = 0, raf = 0;
  function spring() {
    cx += (mx - cx) * 0.18; cy += (my - cy) * 0.18;                   // eases toward the target every frame
    if (mag) mag.style.translate = cx.toFixed(2) + 'px ' + cy.toFixed(2) + 'px';
    if (Math.abs(mx - cx) > 0.05 || Math.abs(my - cy) > 0.05) { raf = requestAnimationFrame(spring); return; }
    raf = 0;
    if (mag && !mx && !my) { mag.style.translate = ''; mag = null; }   // back home: let go of the button
  }
  document.addEventListener('pointermove', function (e) {
    if (!finePointer.matches || calm() || e.pointerType !== 'mouse') return;
    var b = e.target.closest && e.target.closest('.btn-primary:not(:disabled)');
    if (b && b !== mag) { if (mag) mag.style.translate = ''; mag = b; cx = cy = 0; }
    if (b) {
      var r = b.getBoundingClientRect(), pull = r.width > 300 ? 3 : 5;
      mx = ((e.clientX - r.left) / r.width - 0.5) * 2 * pull; my = ((e.clientY - r.top) / r.height - 0.5) * 2 * pull * 0.6;
    } else { mx = my = 0; }
    if (mag && !raf) raf = requestAnimationFrame(spring);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { mx = my = 0; if (mag && !raf) raf = requestAnimationFrame(spring); });

  // ---------- working indicator: a light bar runs along a button while the site is busy with it ----------
  var lastPressed = null, lastAt = 0;
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.btn'); if (b) { lastPressed = b; lastAt = Date.now(); } }, true);
  document.addEventListener('submit', function (e) { var b = e.target.querySelector('button[type=submit], .btn-primary'); if (b) { lastPressed = b; lastAt = Date.now(); } }, true);
  new MutationObserver(function (recs) {
    recs.forEach(function (r) {
      var b = r.target;
      if (!b.classList || !b.classList.contains('btn')) return;
      if (b.disabled && b === lastPressed && Date.now() - lastAt < 1500) b.classList.add('m-busy');
      else if (!b.disabled) b.classList.remove('m-busy');
    });
  }).observe(document.body, { attributes: true, attributeFilter: ['disabled'], subtree: true });

  // ---------- reveal on scroll: cards and sections below the fold appear when they come into view ----------
  var io = window.IntersectionObserver && new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      en.target.style.animationPlayState = 'running'; io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  function revealLater(el) {
    if (!io || el.getBoundingClientRect().top < innerHeight * 0.92) return;
    el.style.animationPlayState = 'paused'; io.observe(el);
  }

  // ---------- login page: the sample resumes follow the mouse a little (depth) ----------
  var px = 0, py = 0, tx = 0, ty = 0, praf = 0, papers = null;
  function paperSpring() {
    px += (tx - px) * 0.08; py += (ty - py) * 0.08;
    if (papers && papers.isConnected) papers.style.translate = px.toFixed(2) + 'px ' + py.toFixed(2) + 'px';
    praf = (Math.abs(tx - px) > 0.05 || Math.abs(ty - py) > 0.05) ? requestAnimationFrame(paperSpring) : 0;
  }
  document.addEventListener('pointermove', function (e) {
    if (!finePointer.matches || calm()) return;
    var side = e.target.closest && e.target.closest('.auth-side');
    papers = side ? side.querySelector('.auth-papers') : papers;
    if (!papers || !papers.isConnected) return;
    if (side) { var r = side.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width - 0.5) * -16; ty = ((e.clientY - r.top) / r.height - 0.5) * -10; }
    else { tx = ty = 0; }
    if (!praf) praf = requestAnimationFrame(paperSpring);
  }, { passive: true });

  new MutationObserver(function (records) {
    var screen = false;
    for (var i = 0; i < records.length; i++) {
      var r = records[i], t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (r.target === app) screen = true;
      else if (t && t.classList && t.classList.contains('error')) shake(t);
    }
    if (screen && Date.now() < until) requestAnimationFrame(play);
  }).observe(app, { childList: true, subtree: true, characterData: true });
})();
