// Save files (saves.js): what goes out comes back, adding never takes anything away, and a broken or hostile file does no harm. No game files and no browser needed: node tests/saves.js
const assert = require('assert'), fs = require('fs'), path = require('path'), K = require('../saves.js'), root = path.join(__dirname, '..'), src = f => fs.readFileSync(path.join(root, f), 'utf8');
const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; }, J = JSON.stringify, get = (s, k) => JSON.parse(s.getItem(k));
const test = (name, f) => { f(); console.log('ok   ' + name); };

const A = () => store({
  kam_rec: J({ S001: { story: 100.5, cleared: true, newBest: true, exactMm: 12, exactTol: 20, exactPerfect: false, timeattack: 50.1, fl_timeattack: 1 }, S002: { eternal: 300 } }), kam_rec_c: J({ S001: { story: 140 } }),
  kam_col: J({ ach: { CARD: 1 }, extra: [1, 0, 0], alb: { S001: { Dice: 3, 'Ali\'s "Hat"': 1 } } }), kam_opt: J({ quiet: true, wide: false, openAll: true, mig1227: 1 }), kam_set: J({ light: 1, filter: 2, lt: 2 }), kam_vol: J({ music: 4, sfx: 9 }),
  kam_custom: J({ o: { wide: true }, light: 2, filter: 1 }), kam_keys: J({ up: ['KeyI', null, null, null] }), kmute: '1', kl_lang: 'fr', kam_demo: '1', kam_demo3: '1', kimport: '1', kam_icon: '["1","data:..."]' });

test('a save goes into an empty browser unchanged, without the import\'s own entries', () => {
  const a = A(), f = K.text(K.read(a)), b = store(); K.apply(b, K.parse(f), true);
  for (const k of ['kam_rec_c', 'kam_col', 'kam_opt', 'kam_set', 'kam_vol', 'kam_custom', 'kam_keys']) assert.deepStrictEqual(get(b, k), get(a, k), k);
  const r = get(a, 'kam_rec'); delete r.S001.newBest; assert.deepStrictEqual(get(b, 'kam_rec'), r);   // newBest is only for the result screen
  for (const k of ['kmute', 'kl_lang', 'kam_demo', 'kam_demo2', 'kam_demo3']) assert.strictEqual(b.getItem(k), a.getItem(k), k); assert(!/kimport|data:/.test(f)); assert.strictEqual(b.getItem('kimport'), null);
  assert.strictEqual(K.text(Object.assign(K.read(b), { savedAt: 0 })), K.text(Object.assign(K.read(a), { savedAt: 0 })));
});
test('of two records the better one stays, whichever way round', () => {
  const b = () => store({ kam_rec: J({ S001: { story: 90, exactMm: 30, exactTol: 20, timeattack: 60 }, S002: { cleared: true, eternal: 200 }, S007: { score: 900 } }), kam_col: J({ ach: { SKULL: 1 }, extra: [0, 0, 1], alb: { S001: { Dice: 1, Pen: 2 }, S002: { Cup: 1 } } }), kam_demo2: '1' });
  const want = { S001: { story: 90, cleared: true, exactMm: 12, exactTol: 20, exactPerfect: false, timeattack: 60 }, S002: { eternal: 300, cleared: true }, S007: { score: 900 } };
  for (const [to, from] of [[A(), b()], [b(), A()]]) { K.apply(to, K.read(from), false); assert.deepStrictEqual(get(to, 'kam_rec'), want); const c = get(to, 'kam_col');
    assert.deepStrictEqual(c.ach, { CARD: 1, SKULL: 1 }); assert.deepStrictEqual(c.extra, [1, 0, 1]); assert.deepStrictEqual(c.alb, { S001: { Dice: 3, 'Ali\'s "Hat"': 1, Pen: 2 }, S002: { Cup: 1 } }); for (const p of ['kam_demo', 'kam_demo2', 'kam_demo3']) assert.strictEqual(to.getItem(p), '1'); }
});
test('settings stay as they are unless they are asked for', () => { const b = store({ kl_lang: 'de', kam_vol: J({ music: 1, sfx: 1 }) }); K.apply(b, K.read(A()), false); assert.strictEqual(b.getItem('kl_lang'), 'de'); assert.strictEqual(get(b, 'kam_vol').music, 1); assert.strictEqual(b.getItem('kam_opt'), null); });
test('adding the same file twice changes nothing more', () => { const a = A(), f = K.parse(K.text(K.read(a))); K.apply(a, f, true); const once = J([...a.m]); K.apply(a, f, true); assert.strictEqual(J([...a.m]), once); });
test('files that are no save are refused with a text for the player', () => {
  const T = require('../lang.js').table;
  for (const t of ['', '{', 'null', '[]', '"x"', '{}', '{"format":"katamari-re-amore-save"}', '{"format":"other","version":1}', '{"format":"katamari-re-amore-save","version":"1"}', 'PK\x03\x04', '{"format":"katamari-re-amore-save","version":99}']) assert.throws(() => K.parse(t), e => { assert(T[e.message], e.message); return true; }, t);
  assert(K.parse('\uFEFF' + K.text(K.read(A()))), 'a byte order mark, as some editors write it');
});
test('nonsense inside a save is left out', () => {
  const bad = '{"format":"katamari-re-amore-save","version":1,"savedAt":"<b>","records":{"__proto__":{"story":1},"S099":{"story":1},"S001":{"story":-5,"timeattack":"9","score":1e999,"cleared":1,"x":1},"S002":[1],"S003":{"eternal":null}},' +
    '"collection":{"ach":{"<img>":1,"__proto__":{"x":1}},"extra":"abc","alb":{"S001":{"__proto__":5,"Ok":1,"No":"x"},"../x":{"a":1}}},"storySeen":"12","settings":{"options":{"__proto__":{"a":1},"wide":"yes","far":true},"look":{"light":77,"filter":-1},"volume":{"music":99,"sfx":3.4},"muted":"no","language":"<script>","webKeys":{"up":["a"],"down":["KeyS",null,1,null]},"nativeKeys":{"key.0.0":1.5,"key.1.1":7,"lang":3}}}';
  const s = K.parse(bad); assert.deepStrictEqual(s.records, { S001: { cleared: true } }); assert.deepStrictEqual(s.collection, { ach: {}, extra: [1, 1, 1].map(() => 0), alb: { S001: { Ok: 1 } } }); assert.deepStrictEqual(s.storySeen, []); assert.strictEqual(s.savedAt, null);
  assert.deepStrictEqual(s.settings, { options: { far: true }, look: { light: 0, filter: 0, lt: 2 }, volume: { sfx: 3 }, webKeys: { down: ['KeyS', null, 1, null] }, nativeKeys: { 'key.1.1': 7 } }); assert.strictEqual({}.story, undefined); assert.strictEqual({}.a, undefined);
});
test('broken entries in the browser do not stop an export', () => { assert(K.isEmpty(K.read(store({ kam_rec: '{{{', kam_col: 'null', kam_opt: '7' })))); assert(K.isEmpty(K.read(store()))); assert(!K.isEmpty(K.read(A()))); });
test('the summary counts', () => assert.deepStrictEqual(K.summary(K.read(A())), { cleared: 1, records: 5, objects: 2, achievements: 1 }));
test('every text of the page is in lang.js', () => { const T = require('../lang.js').table, h = src('saves.html'), body = h.slice(h.indexOf('<main>'), h.indexOf('</main>')); for (const m of body.matchAll(/>([^<>]+)</g)) if (m[1].trim()) assert(T[m[1].trim()], m[1].trim()); for (const m of h.matchAll(/(?:tr|say|Error)\('([^']+)'/g)) assert(T[m[1]], m[1]); for (const k in T) assert.strictEqual(T[k].length, 5, k); });
console.log('PASS saves');
