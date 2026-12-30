// a running tractor beam is a wall for a ball that rolls in from the side, and catches and holds a ball that is under it when it comes on. Run: QS="?stage=S021&mode=extra" SCRIPT=tests/gal_beamwall.js node tests/game_smoke.js
const assert = require('assert');
module.exports = async ({ g, ctx, step, K }) => {
  const S = g.S, ex = () => g.ex(), O = S.objs; const keys = require('vm').runInContext('keys', ctx);
  step(3); step(30 * 60);
  const GA = ex().GAL, KG = ctx.window.KGal;
  const take = GA.slots.filter(q => q.st === 3 && q.row[6] !== 0 && !O[q.mono].noPick && O[q.mono].state === 'map').slice(0, 5);
  for (const q of take) { const oo = O[q.mono]; S.pos[0] = oo.pos[0]; S.pos[2] = oo.pos[2]; S.pos[1] = S.diam / 2 + 2; S.v = [0, 0]; step(2); }
  const n0 = S.attached.filter(o => o.state === 'ball').length; assert(n0 >= 3, 'picked enough ' + n0);
  const boss = GA.slots.find(q => q.row[6] === 0 && q.beam === 0 && q.st === 3 && O[q.mono].state === 'map'); assert(boss, 'boss in formation');
  const beam = () => { S.pos[0] = -60; S.pos[2] = -60; S.pos[1] = S.diam / 2 + 2; S.v = [0, 0]; GA.timers.forEach(t => { t.on = false; }); boss.lives = 3; KG.startDive(GA, boss, 3); };
  // from the side: stopped at the edge, never caught
  beam(); let f = 0; for (; f < 400 && !GA.beams[0].on; f++) { const b = O[boss.mono]; S.pos[0] = b.pos[0] > 0 ? -60 : 60; step(1); } assert(GA.beams[0].on, 'beam on');
  const bx = GA.beams[0].x, from = bx > 0 ? -1 : 1, edge = 10.05 + S.diam / 2; let minD = 1e9;
  for (const kk of ['ArrowLeft', 'ArrowRight']) { S.pos[0] = bx + from * (edge + 12); S.v = [0, 0]; keys[kk] = true; for (let i = 0; i < 60 && GA.beams[0].on; i++) { step(1); minD = Math.min(minD, Math.abs(S.pos[0] - bx)); assert(!GA.beams[0].cap, 'caught from the side'); } keys[kk] = false; }
  console.log('from the side: closest', minD.toFixed(1), 'edge', edge.toFixed(1)); assert(minD > 10.05 && minD < edge + 1, 'stopped at the edge: ' + minD.toFixed(1));
  for (f = 0; f < 600 && GA.beams[0].on; f++) step(1);
  // under it when it comes on: caught, held, and no way out
  for (f = 0; f < 900 && !(boss.st === 3 && O[boss.mono].state === 'map'); f++) step(1);
  beam(); for (f = 0; f < 400 && !GA.beams[0].on; f++) { S.pos[0] = Math.max(-60, Math.min(60, O[boss.mono].pos[0])); S.v = [0, 0]; step(1); } assert(GA.beams[0].on, 'second beam on');
  step(2); assert(GA.beams[0].cap, 'caught under the beam'); let far = 0; keys.ArrowRight = true; for (let i = 0; i < 100 && GA.beams[0].on; i++) { step(1); far = Math.max(far, Math.abs(S.pos[0] - GA.beams[0].x)); } keys.ArrowRight = false;
  console.log('held: at most', far.toFixed(1), 'from the middle'); assert(far < 10.05, 'left the beam');
  console.log('PASS beam');
};
