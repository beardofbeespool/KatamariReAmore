// The three columns of the options: the checks agree with the presets, and the tag Easy is on what only Easy has. Everything stays inside the panel in every language. Server on 8123: node tests/preset_columns.js. SHOTS=dir keeps pictures.
const { chromium } = require('playwright'), assert = require('assert');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
  for (const [w, h] of [[1280, 720], [780, 360], [390, 780], [1024, 768]]) for (const l of ['en', 'fr', 'de', 'it', 'es', 'ja']) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => localStorage.setItem('kl_lang', l), l); await p.goto('http://localhost:8123/game.html?stage=S001&mode=timeattack'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready, null, { timeout: 90000 });
    const r = await p.evaluate(() => { if (kin) kinEnd(); applyPreset('amore'); setPause(true); const out = [], seen = new Set(), tags = [];
      for (const [pg, L] of PM.PAGES) { PM.page(pg); const P = document.querySelector('.pmPanel'), R = P.getBoundingClientRect(); if (P.scrollWidth > P.clientWidth + 1) out.push(pg + ' too wide');
        const head = [...P.querySelectorAll('.pmCols .pmIn > span')].map(e => [...e.children].find(c => c.offsetParent !== null)).filter(Boolean), hb = head.map(e => e.getBoundingClientRect()); for (let i = 1; i < hb.length; i++) if (hb[i].left < hb[i - 1].right) out.push(pg + ' names overlap ' + head[i].textContent);
        for (const [k, , , inv] of L) { const e = document.getElementById('pO_' + k); if (!e) continue; const m = [...e.querySelectorAll('.pmChk')]; if (PKEYS.includes(k)) { seen.add(k); ['amore', 'classic', 'easy'].forEach((n, i) => { if ((!m[i].querySelector('.n')) !== (!!PRESETS[n][1][k] !== !!inv)) out.push(k + ' ' + n); }); m.forEach((q, i) => { const a = q.getBoundingClientRect(), c = hb[i]; if (Math.abs((a.left + a.right - c.left - c.right) / 2) > 2) out.push(k + ' off its column'); }); } else if (m.length) out.push(k + ' has marks'); if (e.querySelector('.pmEasy')) tags.push(k); const q = e.getBoundingClientRect(); if (q.right > R.right + 1) out.push(k + ' outside'); } }
      return [out, seen.size === PKEYS.length, tags.sort().join()]; });
    assert.deepStrictEqual(r, [[], true, 'dashinf,minute,nocrumble,safe'], w + ' ' + l); if (process.env.SHOTS) { await p.evaluate(() => PM.page('Rolling')); await p.screenshot({ path: process.env.SHOTS + '/pc_' + w + l + '.png' }); } await p.context().close();
  }
  await b.close(); assert(!errs.length, errs.join('\n')); console.log('PASS preset_columns');
})().catch(e => { console.error(e); process.exit(1); });
