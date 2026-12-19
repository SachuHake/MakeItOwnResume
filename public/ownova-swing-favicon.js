/* Ownix O झोका: makes the browser-tab icon swing like the logo in the page.
   Chrome does not animate SVG tab icons, so frames are drawn on a canvas. */
(function () {
  if (!document.createElement('canvas').getContext) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  var g = c.getContext('2d'), T = 2600, PIVOT = [256, 80];
  var dots = [];
  for (var i = 0; i <= 12; i++) { var a = (-35 + (70 * i) / 12) * Math.PI / 180; dots.push([256 + 322 * Math.sin(a), 80 + 322 * Math.cos(a)]); }
  function star(cx, cy, r) {
    g.beginPath(); g.moveTo(cx, cy - r);
    g.quadraticCurveTo(cx + r * 0.12, cy - r * 0.12, cx + r, cy); g.quadraticCurveTo(cx + r * 0.12, cy + r * 0.12, cx, cy + r);
    g.quadraticCurveTo(cx - r * 0.12, cy + r * 0.12, cx - r, cy); g.quadraticCurveTo(cx - r * 0.12, cy - r * 0.12, cx, cy - r); g.fill();
  }
  function frame(now) {
    var ang = -35 * Math.cos((Math.PI * now) / T) * Math.PI / 180;
    g.setTransform(S / 512, 0, 0, S / 512, 0, 0); g.clearRect(0, 0, 512, 512);
    var bg = g.createLinearGradient(0, 0, 512, 512);
    bg.addColorStop(0, '#0a6272'); bg.addColorStop(0.5, '#1d4e9e'); bg.addColorStop(1, '#5326c9');
    g.fillStyle = bg; g.beginPath();
    if (g.roundRect) g.roundRect(0, 0, 512, 512, 116); else g.rect(0, 0, 512, 512);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)';
    dots.forEach(function (d) { g.beginPath(); g.arc(d[0], d[1], 9, 0, 7); g.fill(); });
    g.save(); g.translate(PIVOT[0], PIVOT[1]); g.rotate(-ang); g.translate(-PIVOT[0], -PIVOT[1]);
    g.strokeStyle = '#fff'; g.lineCap = 'round';
    g.lineWidth = 22; g.beginPath(); g.moveTo(256, 80); g.lineTo(256, 242); g.stroke();
    g.lineWidth = 48; g.beginPath(); g.arc(256, 310, 70, 0, 7); g.stroke();
    g.restore();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(256, 80, 22, 0, 7); g.fill();
    g.fillStyle = '#fcd34d'; star(446, 104, 46);
    return c.toDataURL('image/png');
  }
  var link;
  function start() {
    document.querySelectorAll('link[rel~="icon"]').forEach(function (l) { l.parentNode.removeChild(l); });
    link = document.createElement('link'); link.rel = 'icon'; link.type = 'image/png'; link.sizes = '64x64';
    document.head.appendChild(link);
    var t0 = Date.now();
    setInterval(function () { link.href = frame(Date.now() - t0); }, 120);
    link.href = frame(0);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
