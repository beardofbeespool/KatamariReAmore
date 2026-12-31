// The FPS counter: off at first, a switch on the UI Display page, beside the Pause button, new twice a second. Server on 8123: node tests/fps.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), c = await b.newContext({ viewport: { width: 932, height: 430 } }), p = await c.newPage(), errs = []; let bad = 0; const ok = (n, k, x) => { console.log((k ? 'ok   ' : 'FAIL ') + n, k ? '' : JSON.stringify(x)); if (!k) bad++; }; p.on('pageerror', e => errs.push(e.message));
  const go = async () => { await p.goto('http://localhost:8123/game.html?stage=S001&mode=story&nodemo=1'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && S && !kin, null, { timeout: 120000 }); await p.waitForTimeout(2500); }, txt = () => p.evaluate(() => { const e = document.querySelector('#fps'); return e && e.textContent; });
  await go(); ok('off at first', await txt() === null, await txt()); const pre = await p.evaluate(() => presetNow());
  await p.evaluate(() => { setPause(true); PM.page('UI Display'); }); await p.click('text=FPS counter'); await p.evaluate(() => setPause(false)); await p.waitForTimeout(2500); const t = await txt(), r = await p.evaluate(() => { const q = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.right, r.top]; }; return [q('#fps'), q('#bPause')]; });
  ok('on: a number beside Pause', /^[1-9]\d* FPS$/.test(t) && r[0][0] > r[1][1] && r[0][2] < 20, [t, r]); ok('it belongs to no preset', await p.evaluate(() => presetNow()) === pre); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/fps.png' });
  await go(); ok('kept', /FPS/.test(await txt()), await txt()); await p.evaluate(() => { OPT.fps = false; saveOpt(); }); await p.waitForTimeout(600); ok('off again', await txt() === null);
  ok('no page errors', !errs.length, errs); await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
