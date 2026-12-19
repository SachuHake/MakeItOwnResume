/* Keeps people out of the browser's developer tools (Inspect, Console, Network) as far as a website can:
   - blocks the shortcuts that open them, and "view source"
   - if the tools are opened anyway from the browser menu, the page is covered until they are closed,
     and the tools keep stopping on a breakpoint
   - the site writes nothing to the Console
   A determined person can still get round this, so nothing secret may rely on it: the server checks
   every payment, credit and admin action. */
(function () {
  // ---------- shortcuts ----------
  function blocked(e) {
    var k = (e.key || '').toLowerCase(), c = e.code || '', ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'F12' || e.keyCode === 123) return true;                                   // F12
    if (ctrl && e.shiftKey && /^(i|j|c|k|e|m)$/.test(k)) return true;                         // Ctrl+Shift+I/J/C (Chrome, Edge), K/E (Firefox console, network), M
    if (e.metaKey && e.altKey && (/^(i|j|c|u)$/.test(k) || /^Key(I|J|C|U)$/.test(c))) return true;  // Mac: Cmd+Option+I/J/C/U
    if (ctrl && !e.shiftKey && (k === 'u' || k === 's')) return true;                         // Ctrl+U view source, Ctrl+S save page
    return false;
  }
  window.addEventListener('keydown', function (e) { if (blocked(e)) { e.preventDefault(); e.stopPropagation(); } }, true);

  // Right-click stays on (copy, paste). Choosing "Inspect" there opens the tools, which covers the page (below).

  // ---------- Console: the site writes nothing there ----------
  try {
    var warn = console.log.bind(console);
    warn('%cStop!', 'color:#c62828;font:800 40px sans-serif');
    warn('%cThis part of the browser is for developers. If someone told you to paste something here, it is a scam.', 'font:16px sans-serif');
    ['log', 'info', 'warn', 'error', 'debug', 'table', 'trace', 'dir', 'dirxml', 'group', 'groupCollapsed', 'time', 'timeEnd', 'count', 'assert']
      .forEach(function (m) { try { console[m] = function () {}; } catch (x) {} });
  } catch (x) {}

  // ---------- tools opened from the browser menu: cover the page until they are closed ----------
  var cover;
  function show(on) {
    if (on && !cover) {
      cover = document.createElement('div');
      cover.setAttribute('role', 'alert');
      cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;background:#f5f3ee;color:#1c1a26;font:600 18px/1.5 system-ui,sans-serif';
      cover.textContent = 'Developer tools are not allowed on this site. Please close them to continue.';
      (document.body || document.documentElement).appendChild(cover);
    } else if (!on && cover) { cover.remove(); cover = null; }
  }
  setInterval(function () {
    var t = performance.now();
    // With the developer tools open this line pauses here; closed, it does nothing.
    debugger; // eslint-disable-line no-debugger
    show(performance.now() - t > 150);
  }, 1000);
})();
