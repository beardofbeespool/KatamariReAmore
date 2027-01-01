// A stand-in for the game's data, for tests that only need menus and saves: invented objects and texts, nothing from the game. node tests/fake_game.js <folder>, or require it
const fs = require('fs'), path = require('path');
const LANGS = ['en', 'fr', 'de', 'it', 'es', 'ja'], id = n => 'S' + String(n).padStart(3, '0');
// 40 objects in every stage, so both halves of the native version's bits are used. TWIN1 and TWIN2 have one name, NONAME has none, and one name needs escaping in JSON
function objects(stage) { const o = {}; for (let i = 0; i < 36; i++) o['THING' + i] = 'Thing ' + stage + '-' + i; return Object.assign({ TWIN1: 'Twin', QUOTE: 'The "big" \\ one' }, o, { TWIN2: 'Twin', NONAME: undefined }); }
function write(dir) {
  const put = (f, v) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v)); };
  for (let s = 1; s <= 21; s++) { const o = objects(s), names = Object.fromEntries(Object.entries(o).filter(([, v]) => v));
    put('data/' + id(s) + '/play.json', { info: Object.fromEntries(Object.entries(o).map(([k, label]) => [k, { label, boxvol: 1, vol_ratio: 1, model: k }])), mis: {} });
    put('data/' + id(s) + '/stage.json', { mono: Object.keys(o).map(name => ({ name })) }); for (const l of LANGS) put('data/' + id(s) + '/names_' + l + '.json', names); }
  for (const l of LANGS) put('data/strings_' + l + '.json', { names: [['STAGE_NAME', 0], ['QUESTION', 1]], strings: ['Stage', '?'] });
}
module.exports = { write, objects, id }; if (require.main === module) { write(process.argv[2]); console.log('written to ' + process.argv[2]); }
