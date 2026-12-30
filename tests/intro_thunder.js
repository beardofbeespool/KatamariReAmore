// The thunder in the first opening story ends when the script says so (29.9 s), and at once on a skip. Server on 8123: node tests/intro_thunder.js
const { chromium } = require('playwright'), assert = require('assert');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), errs = [];
  for (const skip of [false, true]) {
    const p = await (await b.newContext()).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/menu.html?screen=pack&nodemo=1'); await p.waitForTimeout(1000); await p.mouse.click(5, 400); await p.waitForTimeout(500);
    const r = await p.evaluate(async skip => {
      const wait = ms => new Promise(z => setTimeout(z, ms)), log = [], real = performance.now.bind(performance); let off = 0, T0 = 0; const now = () => (real() + off - T0) / 1000;
      const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop; AudioBufferSourceNode.prototype.start = function (...a) { if (Math.abs(this.buffer.duration - 9) < 0.2) { log.push(['start', now()]); this.addEventListener('ended', () => log.push(['end', now()])); } return st.apply(this, a); };
      await new Promise(z => { KSnd.preload(['KD_SE_over_00']); setTimeout(z, 1500); });
      const cv = document.createElement('canvas'); cv.width = 480; cv.height = 320; const h = await KIntro.play({ pack: 1, canvas: cv, texts: [], done() {} }); await wait(200); T0 = real(); performance.now = () => real() + off; off = 24200; await wait(2500); if (skip) h.skip(); await wait(skip ? 800 : 6500); h.stop(); return log.map(([a, t]) => [a, +t.toFixed(1)]); }, skip);
    console.log(skip ? 'skipped' : 'played', JSON.stringify(r)); assert(r.length === 2 && r[0][0] === 'start' && r[1][0] === 'end'); const d = r[1][1] - r[0][1]; assert(skip ? d < 2.6 : d > 4.5 && d < 5.4, 'lasted ' + d); await p.context().close();
  }
  await b.close(); assert(!errs.length, errs.join('\n')); console.log('PASS intro_thunder');
})().catch(e => { console.error(e); process.exit(1); });
