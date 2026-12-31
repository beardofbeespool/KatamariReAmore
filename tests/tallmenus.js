// Upright screens: every button and tile of every menu is on the screen, nothing lies on something else, and the buttons at the top have the same places on the stage screens and the extra stages. In every language. Server on 8123. SHOTS=dir keeps pictures
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let bad = 0; const errs = [];
  for (const [w, h] of [[798, 1064], [744, 1000], [1024, 1290], [820, 1106], [390, 664], [390, 844], [360, 640], [430, 932], [700, 700], [768, 900]]) for (const l of w === 798 || w === 390 && h === 664 ? ['en', 'fr', 'de', 'it', 'es', 'ja'] : ['en', 'de']) {
    const c = await b.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(), out = [], tops = {}; p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => localStorage.setItem('kl_lang', l), l);
    for (const s of ['pack', 'stage', 'extra', 'mode']) for (const open of s === 'pack' || s === 'mode' ? [1] : [0, 1]) {
      await p.goto(`http://localhost:8123/menu.html?screen=${s}${open ? '&unlock=all' : ''}`); await p.waitForFunction(() => document.querySelector('.scr.on:not(.wait)') && !document.body.classList.contains('boot'), null, { timeout: 20000 }); await p.waitForTimeout(150);
      const r = await p.evaluate(() => { const q = [...document.querySelectorAll('.scr.on button, .scr.on .tile, .scr.on .xart, .scr.on .wname, .scr.on h1, .scr.on .pill')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden').map(e => { const r = e.getBoundingClientRect(); return { n: (e.id || e.className + ':' + e.textContent.trim().slice(0, 16)), e, l: r.left, t: r.top, r: r.right, b: r.bottom }; }), o = [];
        for (const a of q) if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1 || a.b > innerHeight + 1) o.push('off: ' + a.n + ' ' + Math.round(a.b - innerHeight)); for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) { const a = q[i], d = q[j]; if (a.e.contains(d.e) || d.e.contains(a.e)) continue; const x = Math.min(a.r, d.r) - Math.max(a.l, d.l), y = Math.min(a.b, d.b) - Math.max(a.t, d.t); if (x > 2 && y > 2) o.push('over: ' + a.n + ' and ' + d.n); }
        const at = id => { const e = document.querySelector('.scr.on [id$=' + id + ']'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round); }; return { o: [...new Set(o)].slice(0, 6), top: [at('Open'), at('Back')] }; });
      if (r.o.length) out.push([s, open, ...r.o]); if (s === 'stage' || s === 'extra') tops[s + open] = JSON.stringify(r.top); if (process.env.SHOTS && l === 'en') await p.screenshot({ path: `${process.env.SHOTS}/tall_${w}x${h}_${s}${open}.png` });
    }
    for (const o of [0, 1]) if (tops['stage' + o] !== tops['extra' + o]) out.push(['top buttons', o, tops['stage' + o], tops['extra' + o]]);
    if (out.length) bad++; console.log((out.length ? 'FAIL ' : 'ok   ') + w + 'x' + h + ' ' + l, out.length ? JSON.stringify(out).slice(0, 700) : ''); await c.close();
  }
  if (errs.length) { bad++; console.log('FAIL page errors', errs.slice(0, 3)); } await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})();
