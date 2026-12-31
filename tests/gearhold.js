// The diving gear stays on while the ball hops out of the water for a few frames, comes off half a second after it has left, and in Classic follows the water contact. Server on 8123
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = []; let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  const p = await b.newPage({ viewport: { width: 1000, height: 600 } }); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/game.html?stage=S020&mode=story&nodemo=1'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && S && S.water, null, { timeout: 90000 });
  const r = await p.evaluate(() => {
    const T = S.water.tris, c = [(T[0] + T[3] + T[6]) / 3, 0, (T[2] + T[5] + T[8]) / 3], y = KSim.waterAt(S.water, c[0], c[2], -1e9, 1e9), R = S.diam / 2, put = (up, x) => { S.pos = [x === undefined ? c[0] : x, y + R * (1 + up), c[2]]; S.hitWater = up <= 0 && x === undefined; gearStep(); return gearOn(); }, o = {};
    paused = true; o.dry = gearOn(); o.wet = put(-0.1); o.hop = []; for (let i = 0; i < 60; i++) o.hop.push(put(0.12)); put(-0.1); o.high = []; for (let i = 0; i < 25; i++) o.high.push(put(3)); put(-0.1); o.land = []; for (let i = 0; i < 25; i++) o.land.push(put(0.05, 1e7));
    put(-0.1); const was = OPT.classic; OPT.classic = true; o.classic = put(0.12); OPT.classic = was; return o; });
  ok('on in water, and through a long low hop', !r.dry && r.wet && r.hop.every(x => x), r); const n = a => a.filter(x => x).length;
  ok('off half a second after a high jump', n(r.high) === 15 && !r.high[24], n(r.high)); ok('off half a second after the shore', n(r.land) === 15 && !r.land[24], n(r.land)); ok('Classic follows the water', r.classic === false); ok('no page errors', !errs.length, errs);
  await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
