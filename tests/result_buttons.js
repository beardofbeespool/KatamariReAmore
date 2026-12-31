// Retry and Stage Select after the King's last words are the pause menu's blue buttons, next to each other in every language, and a gamepad reaches them. Server on 8123. SHOTS=dir keeps pictures
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = []; let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  for (const [lang, end] of [['en', 'lost'], ['en', 'won'], ['fr', 'lost'], ['ja', 'won']]) {
    const c = await b.newContext({ viewport: { width: 960, height: 600 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => { localStorage.setItem('kl_lang', l); }, lang);
    await p.goto('http://localhost:8123/game.html?stage=S001&mode=story&nodemo=1'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && S, null, { timeout: 90000 }); await p.evaluate(e => { if (kin) kinEnd(); if (e === 'won') S.won = true; else lost = true; }, end);
    await p.waitForFunction(() => { if ($('res').style.display === 'block' && dlgRes) dlgRes.next(); return $('rRetry').style.display === 'block'; }, null, { timeout: 90000, polling: 200 }); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const a = $('rRetry').getBoundingClientRect(), m = $('rMenu').getBoundingClientRect(), s = getComputedStyle($('rMenu')); return { gap: m.left - a.right, same: a.top === m.top && a.height === m.height, font: s.fontFamily.split(',')[0].replace(/"/g, ''), blue: /linear-gradient/.test(s.backgroundImage) && /143, 209, 255/.test(s.backgroundImage), fits: $('rMenu').scrollWidth <= $('rMenu').clientWidth && m.right < innerWidth, h: a.height, text: [$('rRetry').textContent, $('rMenu').textContent] }; });
    ok(lang + ' ' + end, r.gap > 4 && r.gap < 40 && r.same && r.font === 'KRound' && r.blue && r.fits, r); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/r_' + lang + end + '.png' });
    if (lang === 'en' && end === 'lost') { const f = await p.evaluate(() => { const seen = []; KPad.nav(1, 0); seen.push((document.querySelector('.padfocus') || {}).id); KPad.nav(1, 0); seen.push((document.querySelector('.padfocus') || {}).id); return seen; }).catch(e => String(e)); ok('a gamepad goes from one to the other', JSON.stringify(f) === '["rRetry","rMenu"]', f); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/r_pad.png' }); }
    await c.close();
  }
  ok('no page errors', !errs.length, errs); await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})();
