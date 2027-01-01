// Galaga with a gamepad: either stick moves the ball to its side of the screen, like the keys
const { chromium } = require('playwright'); (async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } }); let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, x); if (!c) bad++; };
  await p.addInitScript(() => { window.__gp = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), connected: true, id: 'fake', mapping: 'standard' }; navigator.getGamepads = () => [window.__gp]; });
  await p.goto('http://localhost:8123/game.html?mode=extra&stage=S021'); await p.waitForFunction(() => typeof S !== 'undefined' && S && G.ready, null, { timeout: 60000 }); await p.evaluate(() => { if (kin) kinEnd(); }); await p.waitForFunction(() => S.frame > 60, null, { timeout: 60000 });
  const go = async (a, key) => { await p.evaluate(a => { S.pos[0] = 0; S.v[0] = 0; __gp.axes = a; }, a); if (key) await p.keyboard.down(key); await p.waitForTimeout(500); const x = await p.evaluate(() => S.pos[0]); await p.evaluate(() => { __gp.axes = [0, 0, 0, 0]; }); if (key) await p.keyboard.up(key); await p.waitForTimeout(500); return x; };
  const key = await go([0, 0, 0, 0], 'ArrowLeft'), L = await go([-1, 0, 0, 0]), R = await go([0, 0, 1, 0]), N = await go([0, 0, 0, 0]);
  ok('the left key moves the ball', Math.abs(key) > 5, key); ok('left stick to the left: the same side', L * key > 0 && Math.abs(L) > 5, L); ok('right stick to the right: the other side', R * key < 0 && Math.abs(R) > 5, R); ok('no stick: it stays', Math.abs(N) < 3, N);
  await b.close(); process.exit(bad ? 1 : 0);
})();
