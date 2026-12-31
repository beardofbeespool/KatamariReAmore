// The Skip buttons carry an icon like the other buttons, also after their words were translated. Server on 8123. SHOTS=dir keeps pictures
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  const see = (p, id) => p.evaluate(id => { const e = document.getElementById(id), i = getComputedStyle(e, '::before'), r = e.getBoundingClientRect(); return { w: parseFloat(i.width), clip: i.clipPath.slice(0, 7), text: e.textContent.trim(), bw: r.width, bh: r.height, left: r.left, right: innerWidth - r.right, lines: e.scrollHeight }; }, id);
  for (const lang of ['en', 'de', 'ja']) {
    const c = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }), p = await c.newPage(); await p.addInitScript(l => localStorage.setItem('kl_lang', l), lang);
    await p.goto('http://localhost:8123/game.html?stage=S001&mode=story&nodemo=1&king=1'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && S && kin, null, { timeout: 90000 }); await p.waitForTimeout(500);
    const g = await see(p, 'kinSkip'); ok(lang + ': in a stage', g.w === 12 && g.clip === 'polygon' && g.text && g.right >= 0 && g.bh < 60, g); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/skip_game_' + lang + '.png' });
    await p.goto('http://localhost:8123/menu.html'); await p.waitForTimeout(1500);
    for (const id of ['kSkip', 'dSkip']) { await p.evaluate(id => { document.querySelectorAll('.scr').forEach(s => s.classList.remove('on')); document.getElementById(id).closest('.scr').classList.add('on'); }, id); await p.waitForTimeout(200); const m = await see(p, id); ok(lang + ': ' + id, m.w === 12 && m.text && m.bw > 40, m); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + id + '_' + lang + '.png' }); }
    await c.close();
  }
  await b.close(); console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
