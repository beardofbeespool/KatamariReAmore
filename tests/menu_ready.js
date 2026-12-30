// The menu appears with its pictures in place and none of them changes afterwards (that looks like a flash); the same when going from screen to screen. And which browsers get their 2D canvases drawn by the processor. Server on 8123
const { chromium } = require('playwright');
(async () => {
  let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1200, height: 750 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const U = 'http://localhost:8123/menu.html?unlock=all&screen='; await p.goto(U + 'stage');
  const X = 'Mozilla/5.0 (', table = [
    [1, 'phone', { userAgent: X + 'Android 15; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0', maxTouchPoints: 5, platform: 'Linux armv81' }], [1, 'tablet that asks for desktop pages', { userAgent: X + 'X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0', maxTouchPoints: 5, platform: 'Linux x86_64' }],
    [1, 'the same without touch points', { userAgent: X + 'X11; Linux x86_64; rv:154.0) Gecko/20100101 Firefox/154.0', maxTouchPoints: 0, platform: 'Linux aarch64' }], [0, 'Linux computer', { userAgent: X + 'X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0', maxTouchPoints: 0, platform: 'Linux x86_64' }],
    [0, 'Windows with a touch screen', { userAgent: X + 'Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0', maxTouchPoints: 10, platform: 'Win32' }], [0, 'Mac', { userAgent: X + 'Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0', maxTouchPoints: 0, platform: 'MacIntel' }],
    [0, 'Chrome on Android', { userAgent: X + 'Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5, platform: 'Linux armv81' }], [0, 'older', { userAgent: X + 'Android 15; Mobile; rv:153.0) Gecko/153.0 Firefox/153.0', maxTouchPoints: 5, platform: 'Linux armv81' }],
    [0, 'later', { userAgent: X + 'Android 15; Mobile; rv:166.0) Gecko/166.0 Firefox/166.0', maxTouchPoints: 5, platform: 'Linux armv81' }], [0, 'nothing known', {}]];
  for (const [w, n, q] of table) ok('drawn by the processor: ' + n + ': ' + (w ? 'yes' : 'no'), await p.evaluate(q => KSoft2d(q), q) === !!w);
  // every frame: is the screen visible, is every picture in it there, and did a picture change that was already visible
  await p.addInitScript(() => {
    const seen = new Map(), R = window.__r = { blank: [], swap: [], first: 0, n: 0 };
    const look = () => {
      requestAnimationFrame(look); if (typeof KData === 'undefined' || !document.body || document.body.classList.contains('boot')) return; const s = document.querySelector('.scr.on'); if (!s || s.classList.contains('wait')) return; R.n++; if (!R.first) R.first = Math.round(performance.now());
      if (KData.pics(s)) R.blank.push(s.id + ' ' + Math.round(performance.now()));
      for (const e of [document.querySelector('#sky'), s].flatMap(r => r ? [r, ...r.querySelectorAll('*')] : [])) { if (!e.isConnected) continue; const v = getComputedStyle(e).backgroundImage; if (!/url/.test(v)) continue; const k = seen.get(e); if (k && k[0] !== v && k[1] === e.className) R.swap.push((e.id || e.className) + ' ' + v.slice(-30)); seen.set(e, [v, e.className]); }
    }; requestAnimationFrame(look);
  });
  const all = async () => { for (let i = 0; i < 120 && await p.evaluate(async () => { for (const s of KUprez.SHEETS) if (!await KPack.KStore.get('hi/' + s)) return true; return false; }); i++) await p.waitForTimeout(500); };
  for (const turn of ['first visit', 'later visits']) {
    for (const s of ['stage', 'pack', 'mode', 'extra']) { await p.goto(U + s); await p.waitForFunction(() => window.__r && __r.first, null, { timeout: 20000 }); await p.waitForTimeout(turn === 'first visit' && s === 'stage' ? 9000 : 1500); const r = await p.evaluate(() => __r); ok(`${turn}: ${s}, seen after ${r.first} ms, ${r.n} frames`, r.n > 5 && !r.blank.length && !r.swap.length, { blank: r.blank.slice(0, 4), swap: r.swap.slice(0, 4) }); }
    if (turn === 'first visit') { await p.goto(U + 'stage'); await all(); }
  }
  await p.goto(U + 'stage'); await p.waitForTimeout(1200);
  for (const [n, f] of [['records', () => document.querySelector('#sStage [data-go=rec]').click()], ['collection', () => { stageScreen(); document.querySelector('#sStage [data-go=alb]').click(); }], ['packs', () => packScreen()], ['modes', () => { st = 'S001'; modeScreen(); }], ['stages', () => stageScreen()], ['options', () => document.querySelector('#sStage [data-go=opt]').click()]]) { await p.evaluate(f).catch(e => ok(n + ' opens', false, String(e))); await p.waitForTimeout(700); const r = await p.evaluate(() => { const r = { blank: [...__r.blank], swap: [...__r.swap], on: document.querySelector('.scr.on').id }; __r.blank.length = __r.swap.length = 0; return r; }); ok('going to ' + n + ' (' + r.on + ')', !r.blank.length && !r.swap.length, r); }
  ok('no page errors', !errs.length, errs); await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
