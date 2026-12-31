// The options, kept in this browser (kam_opt, kam_set): the switches, the presets, and what older saved settings turn into. Shared by game.html and menu.html
'use strict';
// Optional improvements (default off, the original behaviour stays the default). Saved in the browser; changed from the pause menu.
// The picture fills the whole screen of a phone, also beside the camera. What has to stay clear of it (numbers, buttons) keeps this far from the edges, in CSS pixels: KSafe.l, r, and t, and --sl, --sr, and --st in the style sheets.
// Some browsers tell this only to the outer page, so inside play.html that one is asked too
const KSafe = (() => {
  const v = { l: 0, r: 0, t: 0 }, ask = w => { try { const d = w.document, e = d.createElement('div'); e.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)'; d.body.append(e); const c = w.getComputedStyle(e), n = k => parseFloat(c[k]) || 0, q = [n('paddingLeft'), n('paddingRight'), n('paddingTop')]; e.remove(); return q; } catch (e) { return [0, 0, 0]; } };
  function read() {
    if (typeof document === 'undefined' || !document.body || !document.documentElement || !document.documentElement.style) return false; const a = ask(window), b = window.parent !== window ? ask(window.parent) : a, q = a.map((x, i) => Math.max(x, b[i]) || 0), was = [v.l, v.r, v.t]; [v.l, v.r, v.t] = q;
    ['--sl', '--sr', '--st'].forEach((k, i) => document.documentElement.style.setProperty(k, q[i] + 'px')); return q.some((x, i) => x !== was[i]);
  }
  read(); const late = () => { read(); setTimeout(() => { if (read()) dispatchEvent(new Event('resize')); }, 350); };   // after a turn some phones tell the new edges a moment later
  if (window.addEventListener) { window.addEventListener('resize', e => { if (e.isTrusted) late(); }); window.addEventListener('orientationchange', late); } return v;
})();
const OPT = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem('kam_opt') || '{}') || {}; } catch (e) {} return o; })();
if (!OPT.mig1222) { OPT.mig1222 = 1; OPT.ballflat = true; }   // the original draws the ball core unlit (Big City Story video nJTY_2nk_MY: the same bright pink on every side while the objects on it are shaded), so it is on once for everybody, Classic included
if (OPT.far === undefined) OPT.far = true;   // long draw distance is the default: videos of the original show no distance clipping. The switch turns it off.
if (OPT.wide === undefined) { try { if (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700) OPT.wide = true; } catch (e) {} }   // wide view is the default on phones; the switch still turns it off
if (OPT.rumble === undefined) OPT.rumble = true;   // the gamepad shakes; a switch of its own, not part of the presets
const saveOpt = () => { try { if (typeof syncClassic === 'function') syncClassic(); } catch (e) {} try { localStorage.setItem('kam_opt', JSON.stringify(OPT)); } catch (e) {} };
// Presets: Amore is the recommended set (the port's improvements on), Classic is the original unchanged, Easy is Amore plus an extra minute, unlimited dash and no objects shaken off by a crash. Every option stays a switch of its own.
const PHONE = (() => { try { return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700; } catch (e) { return false; } })();
const AMORE = { perfect: 1, refill: 1, ballflat: 1, kbsmooth: 0, bkclock: 1, climb: 1, sizeroll: 1, pachud: 1, far: 1, wide: 1, combo3: 1, modetext: 1, pickleft: 1, royalwarp: 1, settle: 1, gatepass: 1, quiet: 1, climbfast: 1, dots: 1 };
const PRESETS = { amore: ['Amore (recommended)', AMORE], classic: ['Classic (original)', { far: 1, climb: 1, pachud: 1, wide: 0, ballflat: 1 }], easy: ['Easy', Object.assign({}, AMORE, { minute: 1, dashinf: 1, nocrumble: 1, safe: 1 })] };
const PKEYS = ['minute', 'quiet', 'wide', 'climb', 'far', 'cutout', 'cutbig', 'ballflat', 'kbsmooth', 'sizeroll', 'convfast', 'refill', 'perfect', 'pachud', 'dashinf', 'nocrumble', 'combo3', 'modetext', 'pickleft', 'royalwarp', 'settle', 'bkclock', 'gatepass', 'climbfast', 'dots', 'safe'];
function applyPreset(name, alsoLook) { const set = PRESETS[name][1]; for (const k of PKEYS) OPT[k] = !!set[k]; if (alsoLook) { SET.light = 0; SET.filter = 0; } }
const presetNow = () => Object.keys(PRESETS).find(n => PKEYS.every(k => !!OPT[k] === !!PRESETS[n][1][k])) || null;
try { if (localStorage.getItem('kam_opt') === null) { for (const k of PKEYS) OPT[k] = !!AMORE[k]; saveOpt(); } } catch (e) {}   // first visit: the recommended set
if (OPT.gatepass === undefined) { const c = PKEYS.every(k => k === 'gatepass' || !!OPT[k] === !!PRESETS.classic[1][k]); OPT.gatepass = !c; saveOpt(); }   // new switch: on for saved settings, except the Classic set
if (OPT.climbfast === undefined) { const c = PKEYS.every(k => k === 'climbfast' || !!OPT[k] === !!PRESETS.classic[1][k]); OPT.climbfast = !c; if (!c) OPT.quiet = true; saveOpt(); }   // two more: the faster climb, and the repeating object sounds only in Classic
if (OPT.dots === undefined) { const c = PKEYS.every(k => k === 'dots' || k === 'wide' || !!OPT[k] === !!PRESETS.classic[1][k]); OPT.dots = !c; saveOpt(); }   // the dotted line to the last object: on, except in Classic
if (!OPT.mig1227) { OPT.mig1227 = 1; if (!OPT.wide && !PHONE) for (const n of ['amore', 'easy']) if (PKEYS.every(k => k === 'wide' || k === 'safe' || !!OPT[k] === !!PRESETS[n][1][k])) OPT.wide = true; saveOpt(); }   // Wide view belongs to Amore and Easy: on once for whoever plays one of these sets
if (OPT.safe === undefined) { OPT.safe = PKEYS.every(k => k === 'safe' || !!OPT[k] === !!PRESETS.easy[1][k]); saveOpt(); }   // ghosts and bullets do no harm: on for saved Easy settings only
const syncClassic = () => { const c = presetNow() === 'classic'; if (!!OPT.classic !== c) { OPT.classic = c; return true; } return false; };   // for the pages without the presets (menu.js, pack.js): Classic keeps the original's looks
if (syncClassic()) saveOpt();
// The look: lighting and texture filtering. The original's own values are not in the data
const LIGHTS = [['Original', 0.5, 1, 1], ['Soft', 0.55, 0.45, 0], ['Flat', 1, 0, 0], ['Strong', 0.3, 0.7, 0]], FILTERS = ['Smooth', 'Sharp', 'Pixel'], SET = { light: 0, filter: 0 };
try { const s = JSON.parse(localStorage.getItem('kam_set') || '{}'); SET.light = s.lt === 2 ? s.light | 0 : 0; SET.filter = s.filter | 0; } catch (e) {}   // lt 2 = the preset list with Original first; older saved values meant the old list, so they fall back to Original
if (!LIGHTS[SET.light]) SET.light = 0; if (!FILTERS[SET.filter]) SET.filter = 0;
function saveSet() { try { localStorage.setItem('kam_set', JSON.stringify({ light: SET.light, filter: SET.filter, lt: 2 })); } catch (e) {} }
