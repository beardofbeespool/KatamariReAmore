// The Prince in the corner is shocked after a failed run, but not in Classic and not after a win. Server on 8123: node tests/shock.js. SHOTS=dir keeps pictures.
const { chromium } = require('playwright'), assert = require('assert');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
  for (const [set, win, want] of [['amore', 0, true], ['easy', 0, true], ['classic', 0, false], ['amore', 1, false]]) {
    const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/menu.html'); await p.evaluate(s => { applyPreset(s); saveOpt(); }, set);
    await p.goto('http://localhost:8123/game.html?stage=S003&mode=story&king=1&pack=1'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready, null, { timeout: 90000 });
    const r = await p.evaluate(async win => {
      const w = ms => new Promise(r => setTimeout(r, ms)), f = hx.drawImage; let n = 0; hx.drawImage = function (i, x, y, ...a) { if (i === UI.OUJI2 && x === 2 && y === 350) n++; return f.call(this, i, x, y, ...a); };
      if (kin) kinEnd(); await w(500); const before = n; if (win) S.won = true; else S.timeLimit = S.frame / 30 + 0.2; for (let i = 0; i < 60 && !(kin && kin.ph === 'talk'); i++) await w(100); n = 0; await w(400); const end = n; kinEnd(); restart(); await w(400); n = 0; await w(300); return [before, end, n];
    }, win);
    if (process.env.SHOTS && !win) { await p.evaluate(() => { S.timeLimit = S.frame / 30 + 0.1; }); await p.waitForTimeout(3500); await p.screenshot({ path: process.env.SHOTS + '/shock_' + set + '.png' }); }
    console.log(set, win ? 'won' : 'failed', 'before, at the end, after a restart:', r.join(' ')); assert(r[0] === 0 && r[1] > 0 === want && r[2] === 0); await p.context().close();
  }
  await b.close(); assert(!errs.length, errs.join('\n')); console.log('PASS shock');
})().catch(e => { console.error(e); process.exit(1); });
