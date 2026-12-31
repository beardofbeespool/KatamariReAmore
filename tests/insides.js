// Models with open edges show their insides outside Classic, and nothing that was there before changes. Server on 8123. SHOTS=dir keeps pictures
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = []; let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  const p = await b.newPage({ viewport: { width: 1000, height: 600 } }); p.on('pageerror', e => errs.push(e.message));
  for (const [st, name] of (process.env.STAGES ? process.env.STAGES.split(',').map(s => s.split(':')) : [['S020', 'BUILDING07_G']])) {
    await p.goto('http://localhost:8123/game.html?stage=' + st + '&mode=timeattack&nodemo=1'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && S, null, { timeout: 90000 });
    const r = await p.evaluate(name => { paused = true; const i = S.info[name], m = og.mods[i.model], t0 = performance.now(), blob = null; const o = S.objs.find(o => o.n === name); return { open: m.open, n: Object.values(og.mods).filter(m => m.open).length, all: Object.values(og.mods).length, there: !!o, pos: o && o.pos, reach: m.reach }; }, name); ok(st + ' ' + name + ' has open edges', r.open && r.there, r); console.log('     ' + r.n + ' of ' + r.all + ' models of the stage');
    // from above: the same moment with and without
    const see = async inside => p.evaluate(([pos, reach, inside]) => { const was = M.look; const e = [pos[0] + reach * 0.9, pos[1] + reach * 1.5, pos[2] + reach * 1.6]; M.look = (a, t, u) => { for (let i = 0; i < 3; i++) a[i] = e[i]; return was.call(M, e, pos, u); }; if (!inside) OPT.classic = true; try { drawScene(1); } finally { M.look = was; OPT.classic = false; } const d = new Uint8Array(4 * gl.drawingBufferWidth * gl.drawingBufferHeight); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, d); window['__' + inside] = d; return gl.getError(); }, [r.pos, r.reach, inside]);
    const e1 = await see(false); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/in_' + st + '_0.png' }); const e2 = await see(true); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/in_' + st + '_1.png' });
    const diff = await p.evaluate(() => { const a = __false, b = __true; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n / (a.length / 4); }); ok(st + ': a part of the picture is new, the rest the same', diff > 0.0005 && diff < 0.2 && !e1 && !e2, [diff, e1, e2]); console.log('     ' + (diff * 100).toFixed(2) + '% of the picture');
  }
  ok('no page errors', !errs.length, errs.slice(0, 3)); await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
