// Everything a stage shows is made ready behind the loading picture (warm in game.js): no program is built once the run is on, not at the first pickup either, and the picture is the same as without it. Server on 8123
const { chromium } = require('playwright');
(async () => {
  let bad = 0; const errs = [], ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  for (const [st, mode] of [['S001', 'story'], ['S004', 'eternal'], ['S007', 'extra'], ['S012', 'exact'], ['S014', 'extra'], ['S019', 'timeattack'], ['S021', 'extra']]) {
    const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), out = [];
    for (const off of [true, false]) {
      const p = await b.newPage({ viewport: { width: 600, height: 400 } }); p.on('pageerror', e => errs.push(st + ' ' + e.message)); await p.addInitScript(() => { Math.random = () => 0.4; });
      if (off) await p.route('**/game.js*', async r => { const q = await r.fetch(); await r.fulfill({ response: q, body: (await q.text()).replace('restart(KINGTALK); warm();', 'restart(KINGTALK);') }); });
      await p.goto(`http://localhost:8123/game.html?stage=${st}&mode=${mode}&nodemo=1&king=0`); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && S, null, { timeout: 90000 });
      out.push(await p.evaluate(async () => {
        G.ready = false; await new Promise(r => setTimeout(r, 100)); if (kin) kinEnd(); let n = 0; const l = gl.linkProgram; gl.linkProgram = function () { n++; return l.apply(gl, arguments); }; const now = performance.now; performance.now = () => 5000; restart(); G.ready = true; last = 5000; const px = [];
        const shot = () => { draw(1); const d = new Uint8Array(canvas.width * canvas.height * 4); gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, d); let h = 0; for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0; drawHud(); const q = hx.getImageData(0, 0, hudc.width, hudc.height).data; let g = 0; for (let i = 0; i < q.length; i++) g = (g * 31 + q[i]) | 0; px.push(h, g); };
        shot(); const o = S.objs.find(o => S.info[o.n].label && og.mods[S.info[o.n].model]); lastPick = { label: S.info[o.n].label, info: S.info[o.n], o: null, t: 0 }; shot(); G.ready = false; performance.now = now; return { px, n, err: G.err, gl: gl.getError() };
      })); await p.close();
    }
    const [a, z] = out; ok(`${st} ${mode}: same pictures`, JSON.stringify(a.px) === JSON.stringify(z.px), [a, z]); ok(`${st} ${mode}: nothing built during the run (without it: ${a.n})`, a.n > 0 && z.n === 0 && !z.err.length && !z.gl, [a, z]); await b.close();
  }
  ok('no page errors', !errs.length, errs.slice(0, 4)); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
