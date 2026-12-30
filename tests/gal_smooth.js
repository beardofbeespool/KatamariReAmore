// Galaga, drawn at 60 pictures a second: no ship streaks across the screen when it enters or comes back, and a dive goes on evenly. Classic keeps the steps of the original. Server on 8123: node tests/gal_smooth.js
const { chromium } = require('playwright'), assert = require('assert');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [], R = {};
  for (const set of ['easy', 'classic']) { const p = await (await b.newContext({ viewport: { width: 320, height: 180 } })).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/menu.html'); await p.evaluate(s => { applyPreset(s); saveOpt(); }, set);
    await p.goto('http://localhost:8123/game.html?stage=S021&mode=extra'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready, null, { timeout: 90000 }); await p.waitForTimeout(300);
    R[set] = await p.evaluate(() => { window.requestAnimationFrame = () => 0; seen = () => true; let t = performance.now(), rot = new Map(), cur = new Map(); const f3 = M.fromR3, d0 = draw, hist = new Map(), n = { streak: 0, uneven: 0, seen: 0 }; draw = a => { rot = new Map(S.objs.map(o => [o.rot, o])); d0(a); }; M.fromR3 = (r, q, s) => { const o = rot.get(r); if (o && o.state === 'map') cur.set(o, [q[0], q[2]]); return f3(r, q, s); };
      for (let i = 0; i < 4600 && !S.won && !lost; i++) { t += 1000 / 60; if (kin) kinEnd(); cur = new Map(); frame(t); for (const o of S.objs) { const c = cur.get(o), h = hist.get(o) || []; if (!c) { hist.delete(o); continue; } h.push(c); if (h.length > 4) h.shift(); hist.set(o, h); if (h.length < 4) continue; n.seen++; const l = [1, 2, 3].map(k => Math.hypot(h[k][0] - h[k - 1][0], h[k][1] - h[k - 1][1])); if (l[1] > 12 && l[0] > 12) n.streak++; if (Math.max(...l) < 12 && l[1] > 0.3 && l[2] > 0.3 && Math.abs(l[1] - l[2]) > 0.35 * Math.max(l[1], l[2])) n.uneven++; } }
      return n; }); await p.context().close(); }
  console.log(JSON.stringify(R)); assert(R.easy.streak === 0 && R.classic.streak === 0 && R.easy.uneven < R.easy.seen * 0.003 && R.easy.uneven < R.classic.uneven / 4 && R.easy.seen > 50000);
  await b.close(); assert(!errs.length, errs.join('\n')); console.log('PASS gal_smooth');
})().catch(e => { console.error(e); process.exit(1); });
