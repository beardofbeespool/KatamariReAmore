// One-stick control: off by default, either stick alone rolls and steers like the touch stick, and the two-stick rules stay when it is off
const { chromium } = require('playwright'); (async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } }); let bad = 0; const errs = [], ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; }; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.__gp = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), connected: true, id: 'fake', mapping: 'standard' }; navigator.getGamepads = () => [window.__gp]; });
  await p.goto('http://localhost:8123/game.html?stage=S001&mode=timeattack&nodemo=1'); await p.waitForFunction(() => typeof S !== 'undefined' && S && S.frame > 5, null, { timeout: 60000 });
  ok('off by default', await p.evaluate(() => !OPT.onestick && presetNow() === 'amore'));
  const read = async a => { await p.evaluate(a => { __gp.axes = a; }, a); await p.waitForTimeout(120); return p.evaluate(() => { const i = readInput(), s = i.pad ? KSim.padSticks(...i.pad) : i.sticks, c = s ? KSim.readCtrl(s[0], s[1]) : { turn: 0, power: 0, dir: 0 }; return [Math.sign(c.turn), +c.power.toFixed(2), c.dir]; }); }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok('off: one stick turns on the spot', same(await read([0, -1, 0, 0]), [1, 0, 0]));
  await p.evaluate(() => { setPause(true); PM.page('Controls'); $('pO_onestick').click(); }); ok('switched on in the menu, still Amore', await p.evaluate(() => OPT.onestick && presetNow() === 'amore')); await p.evaluate(() => setPause(false)); await p.waitForTimeout(200);
  const W = { up: [0, -1, [0, 1, 1]], down: [0, 1, [0, 1, -1]], 'up and right': [0.6, -0.8, [1, null, 1]], 'up and left': [-0.6, -0.8, [-1, null, 1]], left: [-1, 0, [-1, 0, 0]], right: [1, 0, [1, 0, 0]] };
  for (const k in W) { const [x, y, w] = W[k], L = await read([x, y, 0, 0]), R = await read([0, 0, x, y]); ok(k, L[0] === w[0] && L[2] === w[2] && (w[1] === null ? L[1] > 0.5 : L[1] === w[1]), L); ok(k + ', right stick: the same', same(L, R), [L, R]); }
  ok('no stick: nothing', same(await read([0, 0, 0, 0]), [0, 0, 0]));
  const d = await p.evaluate(async () => { const x = S.pos.slice(); __gp.axes = [0, 0, 0, -1]; await new Promise(r => setTimeout(r, 900)); __gp.axes = [0, 0, 0, 0]; return Math.hypot(S.pos[0] - x[0], S.pos[2] - x[2]); }); ok('the right stick alone rolls the ball', d > 5, d);
  ok('no page errors', !errs.length, errs); await b.close(); process.exit(bad ? 1 : 0);
})();
