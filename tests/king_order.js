// What the King says, in which order: the menu and the stages against the original's own tables (0x88080, 0x880e2, 0x88144, 0x881a6, and 0x8780c in the binary), the slips of its texts, and even lines when a text has to wrap. Server on 8123: node tests/king_order.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'); let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad++; };
const KING = { story: i => [i, 6, 7, 8], timeattack: i => [2 * i, 2 * i + 1, 12, 13], exact: i => [i, 6, 7, 8], eternal: i => [2 * i, 12, 2 * i + 1] }, NAME = { story: 'STORY_INFO', timeattack: 'TIME_INFO', exact: 'SIZE_INFO', eternal: 'ETER_INFO' };
const START = { story: [0, 1, 2, 3], timeattack: [4, 1, 2, 5], exact: [6, 7], eternal: [8, 9], extra: [10, 11, 12, 13], gal1: [10, 11, 12], gal2: [13, 14], gal3: [15, 16] };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [], c = await b.newContext({ viewport: { width: 960, height: 640 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  // the menu: all 18 stages, 4 modes. A text is compared by its place in the table, with the fill-ins taken out
  await p.goto('http://localhost:8123/menu.html?screen=stage&pack=1&unlock=all&nodemo=1'); await p.waitForFunction(() => window.KText && document.querySelector('.scr.on')); await p.waitForTimeout(500);
  const wrong = await p.evaluate(async ([KING, NAME]) => {
    const KT = KText, bad = [], real = KT.dialog; let got = null; KT.dialog = (el, list) => { got = list; return { stop() { }, next() { } }; };
    const all = (n) => { const first = KT.group(n), T = []; for (const s of first.concat(KT.group(n + '_COM'))) T.push(s); return T; };
    const strip = s => s.replace(/\[[A-Z]+\]/g, '\u0001').split('\u0001').map(x => x.trim()).filter(Boolean);
    for (const m in KING) for (let pk = 1; pk <= 3; pk++) for (let i = 0; i < 6; i++) { mode = m; pack = pk; stageIdx = i; got = null; await brief(i); const T = all(NAME[m]), want = KING[m][i].map(k => strip(KT.clean(T[k]))); if (!got || got.length !== want.length || !want.every((w, k) => w.every(x => got[k].includes(x)))) bad.push([m, pk, i, got]); }
    KT.dialog = real; return bad; }, [Object.fromEntries(Object.entries(KING).map(([m, f]) => [m, [0, 1, 2, 3, 4, 5].map(f)])), NAME]);
  ok('King screen: 72 times in the original\'s order', !wrong.length, wrong.slice(0, 2));
  for (const [st, m, key, g] of [['S001', 'story', 'story', 0], ['S001', 'timeattack', 'timeattack', 0], ['S009', 'exact', 'exact', 1], ['S016', 'eternal', 'eternal', 1], ['S016', 'timeattack', 'timeattack', 1], ['S007', 'extra', 'extra', 6], ['S014', 'extra', 'extra', 6], ['S021', 'extra', 'gal1', 6]]) {
    await p.goto(`http://localhost:8123/game.html?stage=${st}&mode=${m}&pack=${Math.ceil(+st.slice(1) / 7)}&king=1`); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready && kin, null, { timeout: 90000 });
    const same = (rows, g) => p.evaluate(([rows, g]) => { const KT = KText, c = KT.group('START_COM'), want = [KT.group('START_GAME')[g]].concat(rows.map(k => c[k])).map(s => KT.clean(s).split(/\[[A-Z]+\]/).map(x => x.trim()).filter(Boolean)); return kin && kin.pages.length === want.length && want.every((w, k) => w.every(x => kin.pages[k].includes(x))) ? null : kin && kin.pages; }, [rows, g]);
    let r = await same(START[key], g); ok(`${st} ${m}: ${START[key].length + 1} lines`, !r, r || undefined);
    if (key === 'gal1') for (const n of [2, 3]) { await p.evaluate(n => { kinClose(); kingTalk(5 + n, () => { }); }, n); r = await same(START['gal' + n], 5 + n); ok('Galaga, before stage ' + n, !r, r || undefined); }
  }
  // slips: none of them is left in what is shown, in any language, and the Collection still finds what was saved under the original names
  for (const l of ['en', 'fr', 'de', 'it', 'es', 'ja']) {
    await p.evaluate(l => localStorage.setItem('kl_lang', l), l); await p.goto('http://localhost:8123/menu.html?screen=stage&pack=1&unlock=all'); await p.waitForFunction(() => window.KText && document.querySelector('.scr.on'));
    const r = await p.evaluate(async l => { const F = KText.FIX[l], raw = await (await fetch(`data/strings_${l}.json`)).json(), left = [], hits = new Set(), look = (a, b) => { for (const [x] of F) { if ((a + '\0').includes(x)) hits.add(x); if ((b + '\0').includes(x)) left.push(b); } };
      raw.names.forEach((n, i) => { const e = i + 1 < raw.names.length ? raw.names[i + 1][1] : raw.strings.length; for (let k = n[1]; k < e; k++) look(raw.strings[k].replace(/[\uff01-\uff5e]/g, c => l === 'ja' ? c : String.fromCharCode(c.charCodeAt(0) - 0xfee0)), ''); });
      for (const n of raw.names) KText.setPack(1), KText.group('=' + n[0].replace(/\0/g, '')).forEach(s => look('', s));
      for (let i = 1; i <= 21; i++) { const st = 'S' + String(i).padStart(3, '0'); for (const [k, f] of [['names', KText.names], ['info', KText.info]]) { const a = await (await fetch(`data/${st}/${k}_${l}.json`)).json(), b = await f(st); for (const q in a) { look(a[q], b[q]); if (l !== 'ja' && /[\uff01-\uff5e]/.test(b[q])) left.push(b[q]); } } }
      return { left: left.slice(0, 3), unused: F.map(f => f[0]).filter(f => !hits.has(f)) }; }, l);
    ok(l + ': every slip is put right', !r.left.length && !r.unused.length, r);
  }
  await p.evaluate(() => { localStorage.setItem('kl_lang', 'en'); }); await p.goto('http://localhost:8123/game.html?stage=S005&mode=timeattack'); await p.waitForFunction(() => typeof G !== 'undefined' && G.ready, null, { timeout: 90000 });
  const v = await p.evaluate(() => { const i = S.info.VIDEODECK01_C; return [i.label, i.labelEn]; }); ok('shown right, saved under the old name', /^Video Cassette /.test(v[0]) && v[1] !== v[0], v);
  const w = await p.evaluate(() => { const x = document.createElement('canvas').getContext('2d'), out = []; x.font = '15px Helvetica, Arial, sans-serif'; for (const l in WARPTXT) for (const t of WARPTXT[l]) { const r = wrapText(x, t.lines.join('\n'), 320), q = r.map(s => x.measureText(s).width); if (Math.max(...q) > 320.5 || (r.length !== t.lines.length || r.join() !== t.lines.join()) && Math.min(...q) < Math.max(...q) * 0.4 && l !== 'ja') out.push([l, r]); } return out; });
  ok('Royal Warp: no line too long, no word left over', !w.length, w.slice(0, 4)); ok('no page errors', !errs.length, errs.slice(0, 3)); await b.close(); console.log(bad ? 'FAILED' : 'PASS'); process.exit(bad ? 1 : 0);
})();
