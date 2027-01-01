// Save data as one file: what saves.html writes and reads. Nothing in it is tied to the browser, so the native version can use the same file one day.
//
// The game keeps its progress in the browser's localStorage, spread over several entries (kam_rec, kam_col, kam_opt, ...). That storage belongs to one
// browser at one address, and the player cannot get at it. Here it is put together into one readable JSON file:
//
//   { format: 'katamari-re-amore-save', version: 1, savedAt, savedBy: 'web' or 'native',
//     records:        { S001: { cleared, story, exactMm, exactTol, exactPerfect, timeattack, trial, eternal, score } }   the best results with Amore (and Custom)
//     recordsClassic: the same for Classic
//     collection:     { ach: { CARD: 1 }, extra: [1, 0, 0], alb: { S001: { 'Name of the object': how many } } }
//     storySeen:      [1, 2]                                                                                            packs whose opening story was shown
//     settings:       { options, look, volume, muted, language, custom, webKeys, nativeKeys } }
//
// Importing adds the file to what is there: of two records the better one stays, and nothing that was unlocked or collected is taken away.
(function (root) {
  'use strict';
  const FORMAT = 'katamari-re-amore-save', VERSION = 1, LANGUAGES = ['en', 'fr', 'de', 'it', 'es', 'ja', 'ko'];
  const STAGE = /^S0(0[1-9]|1\d|2[01])$/, ACHIEVEMENT = /^[A-Z][A-Z0-9_]{1,23}$/, OPTION = /^[a-z][a-zA-Z0-9]{1,15}$/, NATIVE_KEY = /^key\.\d{1,2}\.[0-3]$/;

  // ---- small helpers. The file comes from outside, so every value is looked at before it is used
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v), object = v => isObject(v) ? v : {};
  const isAmount = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const isFlag = v => v === true || v === false || v === 0 || v === 1;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ---- checking: only what is known and makes sense is kept, the rest is left out
  function cleanRecords(input) {
    const out = {};
    for (const [stage, r] of Object.entries(object(input))) {
      if (!STAGE.test(stage) || !isObject(r)) continue;
      const q = {};
      if (r.cleared) q.cleared = true;
      for (const k of ['story', 'timeattack', 'trial', 'eternal', 'score']) if (isAmount(r[k]) && r[k] > 0) q[k] = r[k];
      for (const k of ['timeattack', 'trial', 'eternal']) if (q[k] && r['fl_' + k]) q['fl_' + k] = 1;   // game.js: this size was rounded down when it was saved
      if (isAmount(r.exactMm)) { q.exactMm = r.exactMm; if (isAmount(r.exactTol)) q.exactTol = r.exactTol; q.exactPerfect = !!r.exactPerfect; }
      if (Object.keys(q).length) out[stage] = q;
    }
    return out;
  }
  function cleanCollection(input) {
    const c = object(input), out = { ach: {}, extra: [0, 1, 2].map(i => Array.isArray(c.extra) && c.extra[i] ? 1 : 0), alb: {} };
    for (const [id, got] of Object.entries(object(c.ach))) if (ACHIEVEMENT.test(id) && got) out.ach[id] = 1;
    for (const [stage, names] of Object.entries(object(c.alb))) {
      if (!STAGE.test(stage)) continue;
      const list = Object.entries(object(names)).filter(([name, n]) => name && name !== '__proto__' && name.length < 200 && isAmount(n) && n > 0);
      if (list.length) out.alb[stage] = Object.fromEntries(list.slice(0, 500));
    }
    return out;
  }
  function cleanSettings(input) {
    const s = object(input), out = {};
    const switches = o => Object.fromEntries(Object.entries(object(o)).filter(([k, v]) => OPTION.test(k) && isFlag(v)));
    const look = l => ({ light: [0, 1, 2, 3].includes(l.light) ? l.light : 0, filter: [0, 1, 2].includes(l.filter) ? l.filter : 0 });
    if (isObject(s.options)) out.options = switches(s.options);
    if (isObject(s.look)) out.look = Object.assign(look(s.look), { lt: 2 });   // lt 2: the present list of lights (options.js)
    if (isObject(s.volume)) { out.volume = {}; for (const k of ['music', 'sfx']) if (isAmount(s.volume[k]) && s.volume[k] <= 10) out.volume[k] = Math.round(s.volume[k]); }
    if (typeof s.muted === 'boolean') out.muted = s.muted;
    if (LANGUAGES.includes(s.language)) out.language = s.language;
    if (isObject(s.custom) && isObject(s.custom.o)) out.custom = Object.assign({ o: switches(s.custom.o) }, look(s.custom));
    if (isObject(s.webKeys)) out.webKeys = Object.fromEntries(Object.entries(s.webKeys).filter(([k, v]) => OPTION.test(k) && Array.isArray(v) && v.length === 4 && v.every((x, i) => x === null || typeof x === (i < 2 ? 'string' : 'number'))));
    if (isObject(s.nativeKeys)) out.nativeKeys = Object.fromEntries(Object.entries(s.nativeKeys).filter(([k, v]) => NATIVE_KEY.test(k) && Number.isInteger(v)));   // not used on the web, kept for the way back
    return out;
  }
  function clean(o) {
    return { format: FORMAT, version: VERSION, savedAt: typeof o.savedAt === 'string' && !isNaN(Date.parse(o.savedAt)) ? o.savedAt : null, savedBy: o.savedBy === 'native' ? 'native' : 'web',
      records: cleanRecords(o.records), recordsClassic: cleanRecords(o.recordsClassic), collection: cleanCollection(o.collection),
      storySeen: [1, 2, 3].filter(p => Array.isArray(o.storySeen) && o.storySeen.includes(p)), settings: cleanSettings(o.settings) };
  }

  // The text of a file into a save. What goes wrong is an Error with a text for the player (a key of lang.js)
  function parse(text) {
    let o; try { o = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('This is not a save file from this game.'); }
    if (!isObject(o) || o.format !== FORMAT || !Number.isInteger(o.version) || o.version < 1) throw new Error('This is not a save file from this game.');
    if (o.version > VERSION) throw new Error('This save file is from a newer version. Please update the game.');
    return clean(o);
  }

  // ---- between the save and the browser's storage. store: localStorage, or anything with its three functions
  const storyKey = pack => pack === 1 ? 'kam_demo' : 'kam_demo' + pack;   // demoKey in menu.js
  const readJson = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch (e) { return null; } };
  function read(store) {
    const settings = {}, take = (name, key) => { const v = readJson(store, key); if (isObject(v)) settings[name] = v; };
    take('options', 'kam_opt'); take('look', 'kam_set'); take('volume', 'kam_vol'); take('custom', 'kam_custom'); take('webKeys', 'kam_keys'); take('nativeKeys', 'kam_nkeys');
    if (store.getItem('kmute') !== null) settings.muted = store.getItem('kmute') === '1';
    if (store.getItem('kl_lang') !== null) settings.language = store.getItem('kl_lang');
    return clean({ savedAt: new Date().toISOString(), savedBy: 'web', records: readJson(store, 'kam_rec'), recordsClassic: readJson(store, 'kam_rec_c'), collection: readJson(store, 'kam_col'), storySeen: [1, 2, 3].filter(p => store.getItem(storyKey(p))), settings });
  }
  function writeProgress(store, save) {
    store.setItem('kam_rec', JSON.stringify(save.records)); store.setItem('kam_rec_c', JSON.stringify(save.recordsClassic)); store.setItem('kam_col', JSON.stringify(save.collection));
    for (const p of save.storySeen) store.setItem(storyKey(p), '1');
  }
  function writeSettings(store, s) {
    const put = (key, v) => { if (v !== undefined) store.setItem(key, typeof v === 'string' ? v : JSON.stringify(v)); };
    put('kam_opt', s.options); put('kam_set', s.look); put('kam_vol', s.volume); put('kam_custom', s.custom); put('kam_keys', s.webKeys); put('kam_nkeys', s.nativeKeys);
    if (s.muted !== undefined) put('kmute', s.muted ? '1' : '0'); put('kl_lang', s.language === 'ko' && store.getItem('kl_korean') !== '1' ? undefined : s.language);   // Korean is hidden unless it was asked for (lang.js)
  }

  // ---- adding one save to another
  function mergeRecords(a, b) {
    const out = {};
    for (const stage of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[stage] || {}, y = b[stage] || {}, r = out[stage] = Object.assign({}, x);
      if (y.cleared) r.cleared = true;
      if (y.story && (!x.story || y.story < x.story)) r.story = y.story;                                                                          // the shortest time
      if (y.exactMm !== undefined && (x.exactMm === undefined || y.exactMm < x.exactMm)) { r.exactMm = y.exactMm; r.exactTol = y.exactTol; r.exactPerfect = y.exactPerfect; }   // the closest
      for (const k of ['timeattack', 'trial', 'eternal', 'score']) if (y[k] && (!x[k] || y[k] > x[k])) { r[k] = y[k]; if (has(y, 'fl_' + k)) r['fl_' + k] = 1; else delete r['fl_' + k]; }   // the biggest
    }
    return out;
  }
  function mergeCollection(a, b) {
    const alb = {};
    for (const stage of new Set([...Object.keys(a.alb), ...Object.keys(b.alb)])) { const t = alb[stage] = Object.assign({}, a.alb[stage]); for (const [name, n] of Object.entries(b.alb[stage] || {})) t[name] = Math.max(has(t, name) ? t[name] : 0, n); }
    return { ach: Object.assign({}, a.ach, b.ach), extra: a.extra.map((v, i) => v || b.extra[i]), alb };
  }
  const merge = (a, b) => Object.assign({}, a, { records: mergeRecords(a.records, b.records), recordsClassic: mergeRecords(a.recordsClassic, b.recordsClassic), collection: mergeCollection(a.collection, b.collection), storySeen: [1, 2, 3].filter(p => a.storySeen.includes(p) || b.storySeen.includes(p)) });

  // What is in a save, for the player to compare
  const RESULTS = ['story', 'exactMm', 'timeattack', 'trial', 'eternal', 'score'];
  function summary(s) {
    const count = rec => Object.values(rec).reduce((n, r) => n + RESULTS.filter(k => r[k] !== undefined).length, 0);
    return { cleared: Object.values(s.records).filter(r => r.cleared).length, records: count(s.records) + count(s.recordsClassic), objects: Object.values(s.collection.alb).reduce((n, a) => n + Object.keys(a).length, 0), achievements: Object.keys(s.collection.ach).length };
  }
  const isEmpty = s => { const n = summary(s); return !n.cleared && !n.records && !n.objects && !n.achievements && !s.collection.extra.some(Boolean); };

  // Adds a save to the storage. settings: also take the switches, volume, language, and keys from it
  function apply(store, save, settings) { writeProgress(store, merge(read(store), save)); if (settings) writeSettings(store, save.settings); }

  const text = save => JSON.stringify(save, null, 1) + '\n', fileName = d => 'katamari-save-' + (d || new Date()).toISOString().slice(0, 10) + '.json';
  root.KSaves = { FORMAT, VERSION, parse, read, merge, apply, summary, isEmpty, text, fileName };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KSaves;
})(typeof window !== 'undefined' ? window : globalThis);
