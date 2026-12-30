// When a run is over the moving objects stand still, also in the picture. Server on 8123: node tests/end_still.js
const { chromium } = require('playwright'), assert = require('assert');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
  for (const [st, n] of [['S001', 'WDECK'], ['S002', 'ALPACA'], ['S019', 'TROLLEY']]) {
    const p = await b.newPage({ viewport: { width: 480, height: 270 } }); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/game.html?stage=' + st + '&mode=timeattack'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready, null, { timeout: 90000 });
    const r = await p.evaluate(async n => {
      const w = ms => new Promise(r => setTimeout(r, ms)), o = S.objs.find(o => o.n === n && o.path), at = [], f3 = M.fromR3; if (kin) kinEnd(); seen = () => true;   // also what the camera does not see
      M.fromR3 = (R, q, s) => { if (Math.hypot(q[0] - o.pos[0], q[1] - o.pos[1], q[2] - o.pos[2]) <= 60 && R === o.rot) at.push([q[0].toFixed(4), q[2].toFixed(4)].join()); return f3(R, q, s); };
      await w(900); const run = new Set(at).size; S.won = true; await w(400); at.length = 0; await w(900); const end = new Set(at).size; return [run, end, at.length];
    }, n);
    console.log(st, n, 'places while rolling', r[0], '| after the end', r[1], 'in', r[2], 'pictures'); assert(r[0] > 5 && r[1] === 1 && r[2] > 5); await p.close();
  }
  await b.close(); assert(!errs.length, errs.join('\n')); console.log('PASS end_still');
})().catch(e => { console.error(e); process.exit(1); });
