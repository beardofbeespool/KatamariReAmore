// From the logos to the title: white all the way, no black picture between them, also after quick taps and in Japanese. Server on 8123
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = []; let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  for (const [lang, quick] of [['en', false], ['en', true], ['ja', false], ['ja', true]]) {
    const c = await b.newContext({ viewport: { width: 844, height: 390 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => localStorage.setItem('kl_lang', l), lang);
    await p.goto('http://localhost:8123/menu.html'); await p.waitForFunction(() => document.querySelector('#sLogo.on') && !document.body.classList.contains('boot'), null, { timeout: 30000, polling: 5 });
    await p.evaluate(() => { window.__f = []; const go = () => { const v = id => { const e = document.getElementById(id); return e.classList.contains('on') && !e.classList.contains('wait'); }; __f.push(v('sLogo') ? 'logo' : v('sTitle') ? +getComputedStyle(document.getElementById('tBlk')).opacity : 'BLACK'); requestAnimationFrame(go); }; go(); });
    if (quick) { await p.mouse.click(420, 200); await p.waitForTimeout(60); await p.mouse.click(420, 200); } await p.waitForFunction(() => document.querySelector('#sTitle.on:not(.wait)'), null, { timeout: 30000 }); await p.waitForTimeout(1400);
    const r = await p.evaluate(() => { const t = __f.filter(x => typeof x === 'number'); return { black: __f.filter(x => x === 'BLACK').length, first: t[0], last: t[t.length - 1], n: __f.length, ja: !!document.getElementById('tLogoJ') }; }); ok(lang + (quick ? ', two quick taps' : ''), r.black === 0 && r.first > 0.9 && r.last < 0.05 && r.ja === (lang === 'ja'), r); await c.close();
  }
  ok('no page errors', !errs.length, errs.slice(0, 3)); await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
