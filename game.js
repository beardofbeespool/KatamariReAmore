var KSnd = window.KSnd || { bgm() {}, stopBgm() {}, se() {}, start() {}, setMuted() {}, isMuted: () => false };   // audio.js is optional (tests run without it)
'use strict';
// Katamari Amore web port: playable stage. Rendering only; all rules are in sim.js, P entries).
const $ = id => document.getElementById(id), tr = window.KLang ? KLang.tr : (s => s);   // the port's own texts in the chosen language (lang.js)
if (window.KLang) KLang.dom(document.body);
const canvas = $('c');
const SLOW = (() => { try { return +sessionStorage.getItem('kam_res') < 1 && !!sessionStorage.getItem('kam_res'); } catch (e) { return false; } })();   // the last stage needed fewer pixels (autoRes): this one goes without smoothed edges too
const gl = canvas.kgl = canvas.getContext('webgl', { antialias: !SLOW, alpha: false, powerPreference: 'high-performance' });
const qs = new URLSearchParams(location.search);
const OFFSW = (qs.get('off') || '').split(',').map(v => v.trim());   // test switches for the white lines on dash: ?off=lines (speed lines), puffs (dust), echo (zoom echo), btn (dash button hidden but still tappable), or all. Not for play
const OFF = k => OFFSW.includes(k) || OFFSW.includes('all');
const STAGE = qs.get('stage') || 'S001', MODE0 = qs.get('mode') || 'story', TRIAL = MODE0 === 'trial', MODE = TRIAL ? 'timeattack' : MODE0;   // Trial Level: stage 1 Time Attack with the free version's own object sets and the 120 s limit
const STAGE_N = parseInt(STAGE.slice(1), 10), PACK = STAGE_N <= 7 ? 1 : STAGE_N <= 14 ? 2 : 3, LOCAL = (STAGE_N - 1) % 7;   // 7 stage slots per pack: the sixth is the mini-game extra (FUN_00041520: pack digit, stage mod 7)   // story: catch the target; timeattack: biggest in the time limit; eternal: no limit
if (!qs.has('stage') && location.replace) location.replace('menu.html');
const G = { err: [], ready: false, S: null, frames: 0 };
window.__kg = G;   // test hook
window.addEventListener('error', e => G.err.push(String(e.message)));

// ---- mat4, column-major ----
const M = {
  persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2), nf = 1 / (n - fa); return [-t / a,0,0,0,   /* x negated: the game's visual data is left-handed, this flips the picture to match */ 0,t,0,0, 0,0,(fa + n) * nf,-1, 0,0,2 * fa * n * nf,0]; },
  mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k*4+r] * b[c*4+k]; o[c*4+r] = s; } return o; },
  look(e, t, u) { let z = [e[0]-t[0], e[1]-t[1], e[2]-t[2]]; let l = Math.hypot(...z); z = z.map(v => v / l);
    let x = [u[1]*z[2]-u[2]*z[1], u[2]*z[0]-u[0]*z[2], u[0]*z[1]-u[1]*z[0]]; l = Math.hypot(...x); x = x.map(v => v / l);
    const y = [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]];
    return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]), -(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]), -(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]), 1]; },
  // 3x3 row-major rotation (sim) + translation + uniform scale -> column-major 4x4
  // Always the same 16 numbers, to be used at once: a new list for every object and picture gives the browser a lot to clean up
  m16: new Float32Array(16),
  fromR3(R, t, s) { const m = M.m16; m[0] = R[0]*s; m[1] = R[3]*s; m[2] = R[6]*s; m[4] = R[1]*s; m[5] = R[4]*s; m[6] = R[7]*s; m[8] = R[2]*s; m[9] = R[5]*s; m[10] = R[8]*s; m[3] = m[7] = m[11] = 0; m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1; return m; },
  I: () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1],
};

// ---- shader (same look as the viewer) ----
function prog(vs, fs) {
  const p = gl.createProgram();
  for (const [ty, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  ['aPos', 'aNrm', 'aUv'].forEach((n, i) => { if (vs.includes(n)) gl.bindAttribLocation(p, i, n); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const P = prog(`
  attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;
  uniform mat4 uVP; uniform mat4 uModel; varying vec3 vN; varying vec2 vUv; varying vec4 vClip; varying float vY;
  void main() { vec4 w = uModel * vec4(aPos, 1.0); vY = w.y; gl_Position = uVP * w; vClip = gl_Position; vN = mat3(uModel) * aNrm; vUv = aUv; }`,
`
  precision mediump float; varying vec3 vN; varying vec2 vUv; varying vec4 vClip; varying float vY; uniform float uFloor; uniform vec4 uCut; uniform float uAsp; uniform sampler2D uMask; uniform float uShape; uniform sampler2D uTex; uniform float uUseTex; uniform vec3 uTint; uniform vec3 uLight; uniform float uAlpha; uniform float uFlat;
  void main() {
    vec4 c = uUseTex > 0.5 ? texture2D(uTex, vUv) : vec4(uTint, 1.0);
    if (uCut.z > 0.0 && vClip.w < uCut.w && vY > uFloor) {   // optional see-through cutout: screen-door fade round the ball for surfaces that are in front of it, but not the floor it stands on
      vec2 q = (vClip.xy / vClip.w - uCut.xy) * vec2(uAsp, 1.0) / uCut.z; float dd = length(q), fade = 1.0 - smoothstep(0.6, 1.0, dd);
      if (uShape > 0.0) { vec2 t = q / 2.7 + 0.5; fade = max(1.0 - smoothstep(uShape * 0.9, uShape * 1.15, dd), t == clamp(t, 0.0, 1.0) ? texture2D(uMask, t).a : 0.0); }   // the outline of the object the King wants, and always a round hole for the ball
      fade *= 0.9;
      if (fract(dot(floor(gl_FragCoord.xy), vec2(0.754877666, 0.569840296))) < fade) discard;
    }
    if (c.a < 0.002) discard;   // the engine's alpha test is GL_NOTEQUAL 0; the rest of the alpha is blended below
    vec3 n = normalize(vN);
    // uLight.z = 1: the engine's fixed-function light. Ambient 0.3 (light) + 0.2 (GL default scene ambient), diffuse 1.0, direction (42, -349, -29) from the binary with y flipped for our y-up frame. Others: presets of this port
    float l = uLight.z > 0.5 ? min(uLight.x + uLight.y * max(dot(n, normalize(vec3(42.0, 349.0, -29.0))), 0.0), 1.0) : uLight.x + uLight.y * abs(dot(n, normalize(vec3(0.4, 0.8, 0.5))));
    gl_FragColor = vec4(c.rgb * (uFlat > 0.5 ? 1.0 : l), c.a * uAlpha);
  }`);
// The same picture for textures without see-through parts, which are nine of ten: nothing is blended or thrown away, so a graphics chip can leave out what lies behind something else
const Q = prog(`
  attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv; uniform mat4 uVP; uniform mat4 uModel; varying vec3 vN; varying vec2 vUv;
  void main() { gl_Position = uVP * (uModel * vec4(aPos, 1.0)); vN = mat3(uModel) * aNrm; vUv = aUv; }`,
`
  precision mediump float; varying vec3 vN; varying vec2 vUv; uniform sampler2D uTex; uniform vec3 uLight;
  void main() {
    vec3 n = normalize(vN); float l = uLight.z > 0.5 ? min(uLight.x + uLight.y * max(dot(n, normalize(vec3(42.0, 349.0, -29.0))), 0.0), 1.0) : uLight.x + uLight.y * abs(dot(n, normalize(vec3(0.4, 0.8, 0.5))));
    gl_FragColor = vec4(texture2D(uTex, vUv).rgb * l, 1.0);
  }`), LQ = { vp: gl.getUniformLocation(Q, 'uVP'), model: gl.getUniformLocation(Q, 'uModel'), tex: gl.getUniformLocation(Q, 'uTex'), light: gl.getUniformLocation(Q, 'uLight') };
let solidOn = false, solidNow = false;   // allowed in this part of the picture, and the program in use
function solidStart(vp) { full(); gl.useProgram(Q); gl.uniformMatrix4fv(LQ.vp, false, vp); gl.uniform1i(LQ.tex, 0); gl.uniform3f(LQ.light, LIGHTS[SET.light][1], LIGHTS[SET.light][2], LIGHTS[SET.light][3]); gl.useProgram(P); solidOn = true; }
function full() { if (solidNow) { gl.useProgram(P); gl.enable(gl.BLEND); solidNow = false; } }
let alphaCx = null;
function isSolid(img) {
  try { const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; if (!alphaCx) alphaCx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const c = alphaCx.canvas; if (c.width < w) c.width = w; if (c.height < h) c.height = h; alphaCx.clearRect(0, 0, w, h); alphaCx.drawImage(img, 0, 0); const d = alphaCx.getImageData(0, 0, w, h).data; for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return false; return true; } catch (e) { return false; }
}
const L = { pos: gl.getAttribLocation(P, 'aPos'), nrm: gl.getAttribLocation(P, 'aNrm'), uv: gl.getAttribLocation(P, 'aUv'),
  vp: gl.getUniformLocation(P, 'uVP'), model: gl.getUniformLocation(P, 'uModel'),
  tex: gl.getUniformLocation(P, 'uTex'), use: gl.getUniformLocation(P, 'uUseTex'), tint: gl.getUniformLocation(P, 'uTint'), light: gl.getUniformLocation(P, 'uLight'), alpha: gl.getUniformLocation(P, 'uAlpha'), flat: gl.getUniformLocation(P, 'uFlat'), cut: gl.getUniformLocation(P, 'uCut'), asp: gl.getUniformLocation(P, 'uAsp'), mask: gl.getUniformLocation(P, 'uMask'), floor: gl.getUniformLocation(P, 'uFloor'), shape: gl.getUniformLocation(P, 'uShape') };

// ---- loading (same data layout as the viewer) ----
const pow2 = n => (n & (n - 1)) === 0;
function loadImage0(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('img ' + url)); i.src = url; }); }
// the one data layer (pack.js): files come from the mounted pack when it has them, from the web otherwise. Without pack.js (tests) it is plain fetch.
const KD = window.KData || { ready: Promise.resolve(), has: () => false, buf: async u => (await fetch(u)).arrayBuffer(), json: async u => (await fetch(u)).json(), img: loadImage0 };
const loadImage = KD.img, loadModelTex = KD.tex || KD.img;
// ---- settings: lighting and texture filtering, kept in localStorage. The original's own values are not in the data, so these are choices, not a copy ----
// Back-face culling (A8): the engine enables GL_CULL_FACE with glFrontFace(GL_CW) (FUN_0000dd90) and the model data agrees: the signed volume of every closed object is negative, i.e. faces are clockwise seen from outside in data axes. The port mirrors x in the projection, so on screen the front faces turn counter-clockwise: default GL front face
// Clock. Classic (the original): the white digit is the whole minutes left, 03 for the first minute of 3, and the hand sweeps slowly from 12 o'clock to the start of the red wedge (295.2 degrees on GiTIMER.png, 0.82 of a turn) over all but the last minute, then the face turns into the red circle and the hand makes one turn a minute. Amore and Easy (like Beautiful Katamari): the digit is the minutes left minus one, and the hand makes one turn every minute.
const CLOCK_WEDGE = 295.2 / 360;
function clockDigit(left, bk, el) { return left <= 60 ? Math.ceil(left) : Math.ceil(left / 60) - (bk && el !== 0 ? 1 : 0); }   // the white digit: seconds in the last minute, else minutes. Until the clock starts it shows all of them
function clockTurn(el, left, T, bk) { return bk ? (el % 60) / 60 : left <= 60 ? (60 - left) / 60 : Math.min(1, el / Math.max(1, T - 60)) * CLOCK_WEDGE; }   // the hand, in turns from 12 o'clock
const VIEWWIDE = new URLSearchParams(location.search).get('view') === 'wide' || !!OPT.wide;   // keeps the 3:2 vertical view angle (33 degrees) on wider windows (not the original)
const CAMSIDE = new URLSearchParams(location.search).get('camside') || '1';   // '2' brings back the two-sided camera ray
const FARMODE = new URLSearchParams(location.search).get('far') || 'engine';
const CULLMODE = new URLSearchParams(location.search).get('cull') || 'ccw';
const setCull = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);  if (CULLMODE === 'off') gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace((CULLMODE === 'cw') !== galMirror ? gl.CW : gl.CCW); } };
const ALLTEX = [];
function texFilter(t, mip) {
  gl.bindTexture(gl.TEXTURE_2D, t); const f = SET.filter;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f === 2 ? (mip ? gl.NEAREST_MIPMAP_NEAREST : gl.NEAREST) : mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f === 0 ? gl.LINEAR : gl.NEAREST);
}
function applyFilter() { for (const q of ALLTEX) texFilter(q.t, q.mip); }
function makeTex(img) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  const ok = pow2(img.width) && pow2(img.height);
  if (ok) gl.generateMipmap(gl.TEXTURE_2D);
  const wrap = ok ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  t.solid = isSolid(img);
  ALLTEX.push({ t, mip: ok }); texFilter(t, ok);
  return t;
}
const NOLOAD = { step() {}, set() {}, grow() {}, expect() {}, label() {}, end() {} };   // used when load.js is absent (tests)
async function getBuf(url, task, units) {   // units = how much of the progress bar this file is worth; moves as bytes arrive
  if (!window.KLoad || KD.has(url)) return KD.buf(url);
  let sent = 0; const b = await KLoad.fetchBuf(url, (d, t) => { const u = units * d / Math.max(t, 1); task.step(u - sent); sent = u; }); task.step(units - sent); return b;
}
// Whether a model has open edges: a side of a triangle that no other triangle runs along the other way. Such a model shows its inside somewhere, like the wall round the roof of a building
function openEdges(blob, fv, m) {
  const id = new Map(), E = new Set(), P = [0, 0, 0], at = k => { const o = (m.voff >> 2) + k * 8, s = Math.round(fv[o] * 1000) + ',' + Math.round(fv[o + 1] * 1000) + ',' + Math.round(fv[o + 2] * 1000); let n = id.get(s); if (n === undefined) id.set(s, n = id.size); return n; };
  for (const q of m.subs) { const ix = new Uint16Array(blob, q.off, q.n); for (let i = 0; i + 2 < ix.length; i += 3) { for (let k = 0; k < 3; k++) P[k] = at(ix[i + k]); if (P[0] === P[1] || P[1] === P[2] || P[0] === P[2]) continue; for (let k = 0; k < 3; k++) E.add(P[k] * 65536 + P[(k + 1) % 3]); } }
  for (const e of E) if (!E.has((e % 65536) * 65536 + Math.floor(e / 65536))) return true; return false;
}
async function loadGroup(stage, tag, task) {
  task = task || NOLOAD; const base = `data/${stage}/`;
  task.grow(5); const man = await KD.json(`${base}${tag}.json?v=13`); task.step(1);
  const blob = await getBuf(`${base}${tag}.bin?v=13`, task, 4);
  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, blob, gl.STATIC_DRAW);
  const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, blob, gl.STATIC_DRAW);
  const texs = {};
  task.grow(man.tex.length); await Promise.all(man.tex.map(async n => { texs[n] = makeTex(await loadModelTex(`${base}tex/${n}.png`)); task.step(1); }));
  const mods = {}, fv = new Float32Array(blob, 0, blob.byteLength >> 2); for (const m of man.models) {   // how far each model reaches: from its own origin for the objects, from the middle of its box for the pieces of the map
    mods[m.name] = m; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let far = 0; for (const q of m.subs) { const ix = new Uint16Array(blob, q.off, q.n); for (let i = 0; i < ix.length; i++) { const o = (m.voff >> 2) + ix[i] * 8, x = fv[o], y = fv[o + 1], z = fv[o + 2]; far = Math.max(far, x * x + y * y + z * z); if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y; if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z; } }
    m.lo = lo; m.hi = hi; if (tag === 'obj') m.open = openEdges(blob, fv, m); m.reach = Math.sqrt(far); m.mid = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2); m.half = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  }
  return { man, vbo, ibo, texs, mods, blob: tag === 'core' ? blob : null };
}

// ---- the ball: generated UV sphere, procedural texture (a stand-in) ----
function makeBall() {
  const nu = 32, nv = 16, v = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const th = j / nv * Math.PI, ph = i / nu * Math.PI * 2, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
    v.push(x, y, z, x, y, z, i / nu, j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); const data = new Float32Array(v); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#2f8ea3'; g.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 14; k++) { g.fillStyle = k % 2 ? '#4fb0c2' : '#216f82'; g.fillRect(Math.random() * 128, Math.random() * 128, 18 + Math.random() * 30, 8 + Math.random() * 18); }
  g.fillStyle = '#9fe0ea'; for (let k = 0; k < 4; k++) g.fillRect(k * 32, 0, 5, 128);
  const nvv = data.length / 8, base = new Float32Array(nvv * 3), dir = new Float32Array(nvv * 3);
  for (let i = 0; i < nvv; i++) for (let k = 0; k < 3; k++) { base[i * 3 + k] = data[i * 8 + k]; dir[i * 3 + k] = data[i * 8 + k]; }
  return { vbo, ibo, n: idx.length, tex: makeTex(c), data, base, dir, mult: new Float32Array(nvv).fill(1), dirty: false };
}
// the real core mesh from GAMEDATA (GiCorM01..21 with GiCorT01..21, one per stage): a faceted ball with a pattern per stage. Scaled so its mean radius is 1
function makeBallCore(cg, no) {
  const m = cg.mods['GiCorM' + String(no).padStart(2, '0')] || cg.mods.GiCorM01, sub = m.subs[0], nv = m.nv;
  // half a turn about the side axis: Kuma starts upside down with his face to the player, as in the original's videos
  const data = new Float32Array(cg.blob.slice(m.voff, m.voff + nv * 32)), base = new Float32Array(nv * 3), dir = new Float32Array(nv * 3);
  let rs = 0; for (let i = 0; i < nv; i++) rs += Math.hypot(data[i * 8], data[i * 8 + 1], data[i * 8 + 2]); const rm = rs / nv;
  for (let i = 0; i < nv; i++) { const o = i * 8, x = data[o] / rm, y = -data[o + 1] / rm, z = -data[o + 2] / rm, l = Math.hypot(x, y, z) || 1; data[o + 4] = -data[o + 4]; data[o + 5] = -data[o + 5]; data[o] = base[i * 3] = x; data[o + 1] = base[i * 3 + 1] = y; data[o + 2] = base[i * 3 + 2] = z; dir[i * 3] = x / l; dir[i * 3 + 1] = y / l; dir[i * 3 + 2] = z / l; }
  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cg.blob.slice(sub.off, sub.off + sub.n * 2)), gl.STATIC_DRAW);
  return { vbo, ibo, n: sub.n, tex: cg.texs[sub.tex], data, base, dir, mult: new Float32Array(nv).fill(1), dirty: true };
}

// the ripple model GiFx02 from GAMEDATA: four points at +-50 cm in x and z, normal up, uv 1/64 in from the edges (read with tools/mdl.py)
let ripQ = null;
function makeRippleQuad() {
  const v = new Float32Array([-50,0,-50, 0,1,0, 0.015625,0.984375,  50,0,-50, 0,1,0, 0.984375,0.984375,  50,0,50, 0,1,0, 0.984375,0.015625,  -50,0,50, 0,1,0, 0.015625,0.015625]);
  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
  return { vbo, ibo, tex: UI.FX2 ? makeTex(UI.FX2) : null };
}
// ---- state ----
let play = null, og = null, mg = null, ou = null, ball = null, S = null;
const CAM_FRAMES = 32;   // frames a camera row change takes (mission struct word 4, FUN_00010d20)
const cam = { yaw: 0, ready: false, idx: 0, trans: 0, far: 800, back: 20, up: 8, ahead: 8, lookUp: 0 }; G.cam = cam; G.ex = () => ({ EX, PAC, GAL });   // test hook
const keys = {};
const pads = { S: null };                    // touch stick: {id, ox, oy, x, y}. One floating stick on the left, like the original
let touchDash = false, touchFlip = false, lastPick = null;   // lastPick.t: seconds since it was rolled up
let last_dt = 0.016, acc = 0, last = 0, prevPos = [0,0,0], prevYaw = 0, lost = false, overN = 0, ouji = { pat: 0, t: 0, hs: 1, hf: 0, ht: 0 };
const UI = {};                                // HUD images


// CATCH_SE = [2, 0, n, 0, every]: n is the catchSeNo, every = repeat interval in frames. requestMonoSe (FUN_00045d88) plays the sound id found in a table at 0x89260:
// one row of four ids per STAGE (global stage index 0 to 20, so S007, S014 and S021 are empty rows), indexed by n. Id 87 and up is KD2_SE_mono_01 and up (id - 86)
const catchSeFile = (stage, n) => { const N = parseInt(stage.slice(1), 10), row = N <= 6 ? [[1, 2], [3, 4], [5, 6], [7, 8, 9], [10, 11], [12, 13]][N - 1] : N >= 8 && N <= 13 ? [14 + 2 * (N - 8), 15 + 2 * (N - 8)] : N >= 15 && N <= 20 ? [26 + 2 * (N - 15), 27 + 2 * (N - 15)] : []; return row[n] || 0; };   // 0 = no sound
let activeCatch = null, paused = false, talk = false;
// restart builds the whole stage again, which blocks the page for a moment on the big stages, so show the spinner first
// The prince's two animations, from the binary (0x26eb4 for the one at the ball, 0x33a88 for the portrait in the corner), in 1/4096 of a pose per frame.
// At the ball: walking 1024 (a pose every 4 frames), dash 2048, braking or spinning up a dash 4096; with no input he walks on while the ball still rolls and stands straight when it stops; straight during the quick turn.
// Portrait: walk 2048, idle 1024, dash, spin or brake 4096. A new state starts at its first picture. The video of the original agrees (John's Room time attack: a walk picture every 2 to 3 video frames).
let hudN = 0;   // steps for the pictures in the corners: they go on while the King speaks before and after a run, when the game's own count stands (John's Room video it-HudKBopc at 12 and 137 s)
// The diving gear. Objects on the ball make it hop out of the water for a few frames, and the original takes the gear off each time. Outside Classic it stays on while the ball is above the water by less than a quarter of its radius, and for half a second after
function gearStep() { const R = S.diam / 2; if (S.hitWater) S.gear = 16; else if (S.gear > 0 && !(S.water && KSim.waterAt(S.water, S.pos[0], S.pos[2], S.pos[1] - R * 1.25, S.pos[1] + 10 * S.diam) !== null)) S.gear--; }
const gearOn = () => S.hitWater || (!OPT.classic && S.gear > 0);
function princeAnim(input, over) {   // over: the run has ended, or 'king': the King speaks. He stands, as in the Pac-Man and Kuma videos; in Galaga he goes on walking (hoL553PoUCA)
  if (over === 'king' || over && !(MODE === 'extra' && EXG === 3)) { if (ouji.hs !== 1) { ouji.hs = 1; ouji.ht = ouji.hf = 0; } ouji.pat = 0; ouji.ht += 1024; ouji.hf = (ouji.hf + (ouji.ht >> 12)) % 4; ouji.ht &= 4095; return; } if (over) input = true;
  const stop = S.speed < 0.05, hop = S.flipT > 0, hard = S.brake || S.wheelSpin; let sp = hop ? 0 : S.dash ? 2048 : 1024;
  if (hop || (!input && !S.dash && stop)) { ouji.pat = 0; sp = 0; } if (hard) sp = 4096;
  ouji.t += sp; if (ouji.t >= 4096) { ouji.pat = (ouji.pat + (ouji.t >> 12)) % 4; ouji.t &= 4095; }
  // Outside Classic: the running pictures when he rolls forward or back, faster in a dash; the walking ones when he turns or sidesteps; the leaning ones when he brakes; all slower than the original's
  let st, add;
  if (OPT.classic) { st = hard ? 2 : hop ? 1 : S.dash ? 2 : !input && stop ? 1 : 0; add = [2048, 1024, 4096][st]; }
  else {
    const dy = Math.atan2(Math.sin(S.yaw - prevYaw), Math.cos(S.yaw - prevYaw)), v = S.v || [0, 0], along = Math.abs(v[0] * Math.sin(S.yaw) + v[1] * Math.cos(S.yaw)) >= Math.hypot(v[0], v[1]) * 0.6; ouji.steer = hop ? 0 : (ouji.steer || 0) * 0.7 + dy * 0.3;
    st = S.wheelSpin || S.dash ? 2 : S.brake ? 3 : hop ? 1 : MODE === 'extra' && EXG === 3 ? (input || !stop ? 0 : 1) : !stop ? (along ? 2 : 0) : Math.abs(ouji.steer) > 0.01 ? 0 : input ? 2 : 1; add = st === 3 ? 768 : S.wheelSpin || S.dash ? 2048 : 1024;
  }
  if (st !== ouji.hs) { ouji.hs = st; ouji.ht = ouji.hf = 0; } else { ouji.ht += add; ouji.hf = (ouji.hf + (ouji.ht >> 12)) % 4; ouji.ht &= 4095; }
}
// Rumble: a gamepad shakes when the ball bumps into something too big, harder the faster it was, and on what else happens to it. Only while the gamepad is what plays. The console games shake on bumps too, but how hard is not known, so the strengths are a choice
function shake(strong, weak, ms) { if (OPT.rumble && window.KPad && KPad.rumble && KPad.state.used > lastKb) KPad.rumble(strong, weak, ms); }
let bumpAt = -99;
function rumble(sp0) {
  const v = Math.min(1, sp0 / (KSim.tableParams(S).speed || 1)); let big = 0;
  for (const e of S.events) {
    if (e.type === 'crumble') shake(0.9, 0.7, 320); else if (e.type === 'crush') { const k = S.frame - bumpAt < 20 && S.frame >= bumpAt ? 0.4 : 1; bumpAt = S.frame; shake((0.25 + 0.55 * v) * k, (0.2 + 0.3 * v) * k, 160); }   // pushing on against the same thing: only a little
    else if (e.type === 'dash') shake(0.25, 0.5, 180); else if (e.type === 'recover') shake(0.7, 0.4, 400); else if (e.type === 'splash') shake(0.2, 0.4, 200);
    else if (e.type === 'pickup') big = Math.max(big, e.add / Math.max(1e-9, S.volume));
  }
  if (big > 0.01) shake(0, Math.min(0.6, 0.15 + big * 3), 70);   // something big for this ball: a short tick
  if (S.grounded && airT > 10) shake(Math.min(0.6, airT / 50), 0.2, 140);   // landing after a fall
}
function restartUI(quick) { if (KSnd.stopSe) KSnd.stopSe(true); const t = window.KLoad ? KLoad.begin('Restarting', { now: true }) : NOLOAD; setTimeout(() => { const talk = KINGTALK && quick !== true; restart(talk); if (talk) kinIntro(); t.end(); }, 40); }   // the King talks again after a retry: it is a new scene in the original. The R key too
let liveN = 0;   // frames the ball may still bounce while the King opens the stage
function restart(intro) {
  if (kin) kinClose(); kinDone = false; failSnd = false; bad = null; kbF = kbL = 0;   // the rain and thunder of a failed run end with it, also with the R key
  if (KSnd.stopJingles) KSnd.stopJingles();   // a restart is a new scene in the original: the stage jingle of the old run does not play on under the new one
  S = KSim.create(play, Object.assign(MODE === 'story' ? {} : { noTarget: true }, { set: TRIAL ? 'F' : { story: 'S', timeattack: 'T', exact: 'J', eternal: 'E', extra: 'T' }[MODE] || 'S' }, qs.get('catch') ? { catchMode: qs.get('catch') } : {}, qs.get('cull') === 'off' ? { noCull: true } : {}, qs.get('ceil') === 'off' ? { noCeil: true } : {}, qs.get('hit') === 'sphere' ? { ray: false } : {}, { climbLock: !!OPT.climb })); G.S = S; talk = false; applyOptSim(); if (MODE === 'extra') { S.noWin = true; exInit(); } resShown = false; activeCatch = null; pulse = 0; puffs.length = 0; bang = -9999; airT = 0; lastPick = null; if (dlgRes) { dlgRes.stop(); dlgRes = null; } $('res').style.display = 'none';
  liveN = intro === true && !OPT.settle && MODE !== 'extra' ? 150 : 0;   // Calm start off: the ball drops and bounces in view while the King appears, as in the original (Port Town story video 8Okk5MYXjsM: the last bounces are on screen for 33 to 35 frames, and here the ball comes to rest 69 frames after it is let go, so 34 stay hidden)
  for (let i = 0; i < (liveN ? 34 : 60); i++) KSim.step(S, { fwd: 0, turn: 0 });   // settle on the floor, same as the bot test
  // a big ball (S012) was still bouncing after these 60 frames. The original's first frame has the ball at rest (reference video, Port Town story: the ball size does not change over the first 1.6 s), so with the switch on we go on, up to 240 frames, until it has been on the ground and still for 6 frames in a row
  if (OPT.settle) for (let i = 0, still = 0; i < 180 && still < 6; i++) { KSim.step(S, { fwd: 0, turn: 0 }); still = S.grounded && Math.abs(S.vy) < 1e-3 ? still + 1 : 0; }
  if (MODE === 'extra' && EXG === 3) galFix();   // the ball is at its place while the King speaks, not only from the first step on (the original's video hoL553PoUCA at 4 s)
  KSim.pathReset(S);   // the settle steps above also moved the path followers: they start at the beginning of their curve, on the first run and on every restart
  S.frame = 0; S.events.length = 0;
  runSet.help = runSet.amore = false; rlook.k = 0; rlook.on = rlook.in = false; prevPos = S.pos.slice(); prevYaw = S.yaw; prevR = null; cam.yaw = S.yaw; cam.ready = false; echo.on = echo.want = false; lost = false; overN = 0; ouji = { pat: 0, t: 0, hs: 1, hf: 0, ht: 0 }; activeCatch = null; toast = null; warp = null; for (const k in runItems) delete runItems[k]; ghostGot.clear(); if (MODE === 'extra' && (EXG === 1 || EXG === 3)) KSnd.stopBgm(); else KSnd.bgm(MODE === 'extra' && EXG === 2 ? 'BGM_ST14' : MODE === 'timeattack' || MODE === 'extra' ? 'BGM_ST00' : 'BGM_ST' + String(parseInt(STAGE.slice(1), 10)).padStart(2, '0'));   // time attack plays BGM id 3 (BGM_ST00) on every stage; the other modes use the stage's own track (FUN_0002d244, mode field == 1)
  { const tl = play.mis.time_limit_n || [240, 120, 300, 240, 10000, 10000]; S.timeLimit = { story: tl[2], timeattack: TRIAL ? tl[1] : tl[3], exact: tl[4], eternal: tl[5], extra: tl[1] }[MODE]; if (!(S.timeLimit < 10000)) S.timeLimit = Infinity; else if (OPT.minute) S.timeLimit += 60; }   // TIME_LIMIT_1: [par, ?, story, time attack, exact, eternal]; 10000 s means no limit
  if (MODE === 'extra' && EXG === 3) S.timeLimit = Infinity;   // Galaga has no time limit; it ends after stage 3
  if (MODE === 'exact') S.goal = play.mis.exact_mm / 10;   // MISSION_DATA_EXT: the exact-size target, in mm
  $('msg').style.display = 'none'; acc = 0;
  $('bStop').style.display = MODE === 'exact' || MODE === 'eternal' ? 'block' : 'none';   // the result screen hides it; a retry brings it back
}

// Royal Look, as in Beautiful Katamari: hold RB (or V) and the camera goes around the ball with a stick or the arrow keys, the triggers change the distance. The ball gets no push meanwhile, the clock goes on. Let go and the camera swings back behind the Prince.
// Amore has nothing like it, so not in Classic, and not in Galaga, where the camera is fixed
const SCUBA = [[24, 15], [24, 13], [23, 13], [24, 12], [23, 11], [25, 12], [24, 12], [23, 11], [24, 11], [26, 11], [23, 10], [24, 8]];   // where the scuba head goes on each of the 12 pictures
const OUJI_EYE = 3.5;   // his eyes, cm above the floor
const lookM = { x: 0, y: 0, z: 0 }, rlook = { k: 0, yaw: 0, pit: 0, zoom: 1, on: false, eyes: false, in: false };
function lookStep(dt) {
  const gp = window.KPad && KPad.state, pad = gp && gp.connected ? gp : null, is = a => act(a) || !!(pad && pad.force(a) > 0.4), eyes = is('eyes'), held = eyes || is('look'), q = rlook; if (held && eyes !== q.eyes) { q.eyes = eyes; q.k = 0; } q.on = held && !kin && !S.won && !lost && !(warp && warp.ph === 1) && !(MODE === 'extra' && EXG === 3) && presetNow() !== 'classic';
  if (q.on && q.k === 0) { q.yaw = q.pit = 0; q.zoom = 1; }
  if (q.on) {
    let x = kbX(), y = kbY(), z = 0;
    if (pad) { const far = (a, b) => (Math.abs(a) > Math.abs(b) ? a : b); x = x || far(pad.lx, pad.rx); y = y || -far(pad.ly, pad.ry); }
    z = (act('turn') ? 1 : 0) - (act('dash') ? 1 : 0) + (pad ? pad.force('turn') - pad.force('dash') : 0);   // dash = nearer, U-turn = farther, on the keyboard too
    const lo = q.eyes ? 0.25 : 0.6, hi = q.eyes ? 1 : 2.2, m = q.eyes ? q.zoom : 1;   // his own eyes: near and far is the angle of the view, and a near view turns slower
    q.yaw += lookM.x * 0.007 * m; q.pit = Math.max(-1.2, Math.min(1.2, q.pit + lookM.y * 0.005 * m)); q.zoom = Math.max(lo, Math.min(hi, q.zoom * Math.exp(lookM.z * 0.0012)));   // the mouse and its wheel
    q.yaw += x * 2.4 * dt * m; q.pit = Math.max(-1.2, Math.min(1.2, q.pit - y * 1.3 * dt * m)); q.zoom = Math.max(lo, Math.min(hi, q.zoom * Math.exp(z * 1.4 * dt)));
  } else q.yaw = Math.atan2(Math.sin(q.yaw), Math.cos(q.yaw));   // the short way back
  lookM.x = lookM.y = lookM.z = 0; q.k = Math.max(0, Math.min(1, q.k + (q.on ? dt / 0.12 : -dt / 0.3))); q.in = q.eyes && q.k > 0.5;
}
// Prince Look, as in the console games: hold LB (or C) and see the stage as the Prince does. He stands behind the ball, which is out of the way; for a big ball the eyes are higher, or there would be nothing but floor
function princeEye(eye, tgt, pos, R) {
  const q = rlook, k = q.k * q.k * (3 - 2 * q.k), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); let off = KSim.tableParams(S).oujiZ; const t = KSim.rayHit(S, pos[0], pos[1] - R * 0.5, pos[2], -fx, 0, -fz, off + 1.5); if (t !== null) off = Math.max(0, t - 1.5);
  let up = Math.max(OUJI_EYE, S.diam * 0.55); const top = KSim.rayHit(S, pos[0] - fx * off, pos[1] - R * 0.5, pos[2] - fz * off, 0, 1, 0, up); if (top !== null) up = Math.min(up, Math.max(R * 0.6, R * 0.5 + top * 0.8));
  const at = [pos[0] - fx * off, pos[1] - R + up, pos[2] - fz * off], yaw = cam.yaw + q.yaw, e = -0.08 - q.pit, dir = [Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e)], l = Math.hypot(eye[0] - tgt[0], eye[1] - tgt[1], eye[2] - tgt[2]) || 1;
  const mix = (a, b) => a + (b - a) * k; return { eye: [0, 1, 2].map(i => mix(eye[i], at[i])), tgt: [0, 1, 2].map(i => mix(tgt[i], at[i] + dir[i] * l)) };
}
// the eye, moved around the point the camera looks at. In front of a wall it comes nearer
function lookEye(eye, tgt, pos, R) {
  const q = rlook, k = q.k * q.k * (3 - 2 * q.k); if (k <= 0) return null; const c = [0, 1, 2].map(i => tgt[i] + (pos[i] - tgt[i]) * k), d = [0, 1, 2].map(i => eye[i] - tgt[i]), len = Math.hypot(...d) || 1, yaw = Math.atan2(d[0], d[2]) + q.yaw * k, e0 = Math.asin(Math.max(-1, Math.min(1, d[1] / len))), e = e0 + (Math.max(0.05, Math.min(1.45, e0 + q.pit)) - e0) * k;
  let l = len * (1 + (q.zoom - 1) * k); const v = [Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e)], t = q.on ? KSim.rayHit(S, pos[0], pos[1], pos[2], v[0], v[1], v[2], l, CAMSIDE !== '2') : null; if (t !== null) l = Math.max(R * 1.6, t * 0.92);
  return { tgt: c, eye: [c[0] + v[0] * l, Math.max(pos[1] - R + 0.1, c[1] + v[1] * l), c[2] + v[2] * l] };
}
// ---- input ----
// Keyboard (easy mode): forward/back and left/right are mixed into two stick values. Touch: drag on the left half = left stick, right half = right stick.
let kbF = 0, kbL = 0;
let lastKb = 0;   // the last keyboard or touch input, so the gamepad only takes over when it was used after them
function readInput() {
  if (rlook.on) return { L: 0, R: 0, dash: false, flip: false };
  const gp = window.KPad && KPad.state;
  if (gp && gp.connected && gp.used > lastKb && (gp.l[0] || gp.l[1] || gp.r[0] || gp.r[1] || !(kbX() || kbY()))) {
    // both sticks go to the engine as full vectors, so the ball rolls at any angle (sim readCtrl, OujiCtrl4.cppi). Before, only straight up or down and sideways got through
    if (OPT.onestick) { const v = Math.hypot(...gp.r) > Math.hypot(...gp.l) ? gp.r : gp.l, sk = KSim.padSticks(v[0], v[1]), cl = x => Math.max(-1, Math.min(1, x)); return { L: cl(sk[0][1]), R: cl(sk[1][1]), pad: v, dash: gp.dash || act('dash'), flip: gp.flip || act('turn') }; }   // option: either stick alone, with the steering of the touch stick
    const l = gp.l, r = gp.r, len = v => Math.hypot(v[0], v[1]) * (v[1] < 0 ? -1 : 1);
    return { L: len(l), R: len(r), sticks: [l, r], dash: gp.dash || act('dash'), flip: gp.flip || act('turn') };
  }   // console layout: the sticks are the two sides of the ball (pad.js)
  const dash = act('dash') || touchDash || !!(gp && gp.dash), flip = act('turn') || touchFlip || !!(gp && gp.flip);
  const p = pads.S;
  const ctl = qs.get('ctl');
  if (ctl === 'pad' || (p && ctl !== 'tank' && ctl !== 'stick')) {   // the engine's one-pad mapping (sim padSticks), the touch default since. ?ctl=tank brings back the old mix
    let r = 0, f = 0;
    if (p) { r = (p.x - p.ox) / padR(); f = -(p.y - p.oy) / padR(); } else { f = kbY(); r = (kbX()) * (f > 0 ? 0.3 : 1); }
    const sk = KSim.padSticks(r, f), cl = v => Math.max(-1, Math.min(1, v)); return { L: cl(sk[0][1]), R: cl(sk[1][1]), pad: [r, f], dash, flip };
  }
  if (ctl === 'stick') {   // ?ctl=stick: one stick vector drives both sticks, the engine's angle rule steers (sim readCtrl). Default stays the tank mix below
    let x = 0, y = 0;
    if (p) { x = (p.x - p.ox) / PAD_R; y = -(p.y - p.oy) / PAD_R; } else { x = kbX(); y = kbY(); }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    const t = KSim.tank(y, -x * 0.5); return { L: t.L, R: t.R, sx: x, sz: y, dash, flip };   // L and R only feed the HUD and the prince animation
  }
  if (p) {   // one stick: up = forward, sideways = steer, mixed into the two track values the sim wants (same mix as the keyboard)
    let x = (p.x - p.ox) / PAD_R, y = -(p.y - p.oy) / PAD_R; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    const t = KSim.tank(y, -x * (Math.abs(y) > 0.2 ? 0.5 : 1)); return { L: t.L, R: t.R, dash, flip, P: Math.abs(y) > 0.2 ? Math.min(1, Math.abs(y) / 0.85) : undefined };   // P: push strength for the speed curve, kept apart from steering
  }
  let fwd = kbY();
  let left = -kbX();
  if (OPT.kbsmooth) {   // option (not the original): the keys ramp like a stick (quick to push, slow to let go) and up plus left or right turns a bit faster
    const dt = Math.min(0.1, last_dt || 0.017), ramp = (v, t, up, down) => { const r = (Math.abs(t) > Math.abs(v) || t * v < 0 ? up : down) * dt; return Math.abs(t - v) <= r ? t : v + Math.sign(t - v) * r; };
    kbF = ramp(kbF, fwd, 7, 2.5); kbL = ramp(kbL, left, 8, 4); fwd = kbF; left = kbL;
    const t = KSim.tank(fwd, left * (Math.abs(fwd) > 0.2 ? 0.7 : 1));
    return { L: t.L, R: t.R, dash, flip, P: Math.abs(fwd) > 0.2 ? Math.min(1, Math.abs(fwd)) : undefined };
  }
  const t = KSim.tank(fwd, left * (fwd ? 0.5 : 1));     // while driving, steer gently; standing still, spin
  return { L: t.L, R: t.R, dash, flip, P: fwd ? 1 : undefined };
}
// the keys and mouse buttons go through the table in pad.js (KKeys)
const act = a => { const m = KKeys.map[a]; return !!(keys[m[0]] || keys[m[1]]); }, held2 = a => (act(a) || (window.KPad && KPad.state.force(a) > 0.5) ? 1 : 0), kbX = () => held2('right') - held2('left'), kbY = () => held2('up') - held2('down');
const HOLD = { up: 1, down: 1, left: 1, right: 1, dash: 1, turn: 1, look: 1, eyes: 1 };
function doAct(a) { if (a === 'again') { if (!paused) restartUI(); } else if (a === 'pause') { if (kin && !paused) kinSkipIt(); else setPause(!paused); } else if (a === 'sound') { KSnd.setMuted(!KSnd.isMuted()); syncSnd(); } else if (a === 'stop') { if (G.ready && !paused && !kin && $('bStop').style.display === 'block') $('bStop').click(); } }
function pressed(c, e) { const a = KKeys.of(c); if (e.repeat && !keys[c]) return a; if (HOLD[a]) { lastKb = performance.now(); if (document.body) document.body.classList.add('noscreen'); } keys[c] = true; if (a && !e.repeat) doAct(a); return a; }
window.addEventListener('keydown', e => { const typing = e.target && e.target.tagName === 'TEXTAREA', c = KKeys.norm(e.code); if (typing) return; if (e.code === 'Escape') { if (paused) PM.leave(); else setPause(true); return; } if (e.metaKey || (e.ctrlKey && c !== 'Control' && !KKeys.of('Control'))) return; const a = pressed(c, e); if (a || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
window.addEventListener('keyup', e => { keys[KKeys.norm(e.code)] = false; });
window.addEventListener('mousedown', e => { if (e.button === 0) return; const c = 'Mouse' + e.button; if (paused || kin) return; if (pressed(c, e)) e.preventDefault(); });
window.addEventListener('mouseup', e => { if (e.button === 0) return; keys['Mouse' + e.button] = false; if (KKeys.of('Mouse' + e.button)) e.preventDefault(); });
window.addEventListener('contextmenu', e => { if (KKeys.of('Mouse2') && !paused && !(e.target && e.target.tagName === 'TEXTAREA')) e.preventDefault(); });
window.addEventListener('mousemove', e => { if (rlook.on) { lookM.x += e.movementX || 0; lookM.y += e.movementY || 0; } });
window.addEventListener('wheel', e => { if (rlook.on) { lookM.z += e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1); e.preventDefault(); } }, { passive: false });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; touchDash = touchFlip = false; pads.S = null; });   // the stick too: its release may never arrive
const PAD_R = 70;   // the old stick modes (?ctl=stick, ?ctl=tank and the keyboard HUD)
const padR = () => Math.max(40, 32 * (window.innerWidth - KSafe.l - KSafe.r) / 480);   // the engine's full push is 32 points on a 480 point wide screen; scaled with the screen width, never under 40 px
window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.pointerType === 'pen') { $('bDash').style.display = 'block'; lastKb = performance.now(); document.body.classList.remove('noscreen'); } }, true);   // a touch screen on a PC (ROG Ally, tablets with a mouse): the media query says fine pointer, so show the dash button on the first touch
canvas.addEventListener('pointerdown', e => {
  if (e.clientX > window.innerWidth * 0.62 || pads.S || (e.pointerType === 'mouse' && e.button !== 0)) return;
  pads.S = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); G.touched = true; lastKb = performance.now();   // a mouse drag takes over from a connected gamepad too
});
canvas.addEventListener('pointermove', e => { const p = pads.S; if (p && p.id === e.pointerId) { p.x = e.clientX; p.y = e.clientY; } });
const endPad = e => { if (pads.S && pads.S.id === e.pointerId) pads.S = null; };
canvas.addEventListener('pointerup', endPad); canvas.addEventListener('pointercancel', endPad);
$('bAgain').onclick = restartUI;
$('bTurn').addEventListener('pointerdown', e => { touchFlip = true; lastKb = performance.now(); e.stopPropagation(); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('bTurn').addEventListener(ev, () => { touchFlip = false; });
if (OFF('btn')) { $('bDash').style.opacity = '0.02'; $('bDash').style.transition = 'none'; }
$('bDash').addEventListener('pointerdown', e => { touchDash = true; lastKb = performance.now(); e.stopPropagation(); }); $('bDash').addEventListener('pointerup', () => { touchDash = false; }); for (const ev of ['pointercancel', 'pointerleave']) $('bDash').addEventListener(ev, () => { touchDash = false; });

// ---- drawing ----
function bindGroup(g) { gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo); }
// An object with open edges is drawn a second time, only the insides, a little behind the outsides so that they never cover one. The original leaves the insides out, and so does Classic. Not with the camera in the object: it would look at its walls
let camEye = null;
function drawObj(m, mat) {
  drawModel(og, m, mat); if (!m.open || OPT.classic || !camEye || CULLMODE === 'off') return;
  const x = camEye[0] - mat[12], y = camEye[1] - mat[13], z = camEye[2] - mat[14], s = mat[0] * mat[0] + mat[1] * mat[1] + mat[2] * mat[2]; let out = false; for (let k = 0; k < 3; k++) { const v = (x * mat[k * 4] + y * mat[k * 4 + 1] + z * mat[k * 4 + 2]) / s; if (v < m.lo[k] || v > m.hi[k]) { out = true; break; } } if (!out) return;
  gl.cullFace(gl.FRONT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 2); drawModel(og, m, mat); gl.disable(gl.POLYGON_OFFSET_FILL); gl.cullFace(gl.BACK);
}
// What the camera cannot see is not drawn: the six sides of its view, and a sphere against them
let sides = null;
function viewSides(vp) { if (!sides) sides = [0, 1, 2, 3, 4, 5].map(() => [0, 0, 0, 0]); for (let i = 0; i < 6; i++) { const q = sides[i], d = i & 1 ? -1 : 1, r = i >> 1; for (let k = 0; k < 4; k++) q[k] = vp[k * 4 + 3] + d * vp[k * 4 + r]; const n = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]) || 1; for (let k = 0; k < 4; k++) q[k] /= n; } }
function seen(p, r) { for (let i = 0; i < 6; i++) { const q = sides[i]; if (q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] < -r) return false; } return true; }
function drawModel(g, m, mat) {
  gl.vertexAttribPointer(L.pos, 3, gl.FLOAT, false, 32, m.voff); gl.vertexAttribPointer(L.nrm, 3, gl.FLOAT, false, 32, m.voff + 12); gl.vertexAttribPointer(L.uv, 2, gl.FLOAT, false, 32, m.voff + 24); let inP = false, inQ = false;
  for (const s of m.subs) {
    const t = g.texs[s.tex];
    if (solidOn && t && t.solid) { if (!solidNow) { gl.useProgram(Q); gl.disable(gl.BLEND); solidNow = true; } if (!inQ) { gl.uniformMatrix4fv(LQ.model, false, mat); inQ = true; } }
    else { full(); if (!inP) { gl.uniformMatrix4fv(L.model, false, mat); inP = true; } gl.uniform1f(L.use, t ? 1 : 0); if (!t) gl.uniform3f(L.tint, 1, 0, 1); }
    if (t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); }
    gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, s.off); G.tris += s.n / 3;
  }
}
// The see-through view opens in the outline of the object the King wants on this stage, taken once from its own model: from the front, or from the side when that is the wider view. The extra stages have no such object and keep the circle
let cutMask;
function makeCutMask() {
  const n = play.mis.target, i = MODE !== 'extra' && n && play.info[n], m = i && og && og.mods[i.model]; if (!m) return null;
  const N = 256, t = gl.createTexture(), fb = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  if (ok) {
    const c = [0, 1, 2].map(k => (i.lo[k] + i.hi[k]) / 2), w = i.hi[0] - i.lo[0], h = i.hi[1] - i.lo[1], d = i.hi[2] - i.lo[2], side = d > w, k = 1.9 / Math.max(h, side ? d : w), D = 0.5 / Math.max(w, h, d);
    gl.viewport(0, 0, N, N); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1i(L.mask, 0); gl.uniform4f(L.cut, 0, 0, 0, 0); gl.uniform1f(L.alpha, 1); gl.uniform1f(L.flat, 1); gl.uniformMatrix4fv(L.model, false, M.I());   // the shader must not read the picture that is being drawn
    gl.uniformMatrix4fv(L.vp, false, side ? [0, 0, D, 0, 0, k, 0, 0, k, 0, 0, 0, -k * c[2], -k * c[1], -D * c[0], 1] : [-k, 0, 0, 0, 0, k, 0, 0, 0, 0, D, 0, k * c[0], -k * c[1], -D * c[2], 1]);
    bindGroup(og); drawModel(og, m, M.I()); gl.enable(gl.DEPTH_TEST); setCull();
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); return ok ? t : null;
}
const AT = [0, 0, 0], R9 = [0, 0, 0, 0, 0, 0, 0, 0, 0];   // a place and a rotation, used again for every object
function objMat(R3, t) { return M.fromR3(R3, t, 1); }
// ---- lumps: the sim lifts the ball over them. The mesh itself stays round: the original draws the core with a rotation matrix only (mDistort is a copy of mLocalWorld, KatamariHit.cppi) ----
function drawIcon(now) { if (kin && kin.target) modelIcon(now, kin.target, $('kinTg').getContext('2d'), [0.97, 0.83, 0.56], kin.dark); if (kin && kin.mini) { kin.mini = false; ballIcon(); } }
// On a ROG Ally in Firefox the frame came out with its ground colour and no object in it. The first pictures are read back: when nothing was drawn, or the browser does not let a page read them, thumb.js draws them in a canvas of its own
// On the first Story stage of a session the first pictures there were right and later ones were not (video RjDLxl_efSc), so the look goes on: ten pictures in a row, then every 30th. A good picture has the ground colour in its corners and an object in the middle
let iconMode = qs.get('icon') === 'thumb' ? 'thumb' : '', iconBad = 0, iconN = 0, iconBusy = Promise.resolve(), iconWait = 0, thumbCv = null, thumbCv2 = null;
function iconLook(cx, bg) { try { const d = cx.getImageData(0, 0, 128, 128).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - bg[0] * 255) + Math.abs(d[k + 1] - bg[1] * 255) + Math.abs(d[k + 2] - bg[2] * 255) > 24) n++; return n; } catch (e) { return -1; } }
function iconGood(cx, bg) { const n = iconLook(cx, bg); if (n <= 40) return false; const d = cx.getImageData(0, 0, 128, 1).data; return [0, 127 * 4].every(k => Math.abs(d[k] - bg[0] * 255) + Math.abs(d[k + 1] - bg[1] * 255) + Math.abs(d[k + 2] - bg[2] * 255) <= 24); }
function thumbIcon(now, i, cx, bg, dark) {
  if (!window.KThumb || iconWait > 2) return; if (!thumbCv) { thumbCv = document.createElement('canvas'); thumbCv.width = thumbCv.height = 128; } if (!KThumb.init(thumbCv)) return; iconWait++;
  iconBusy = iconBusy.then(() => KThumb.draw(STAGE, i.model, now / 1000 * 1.4)).then(ok => { cx.fillStyle = `rgb(${bg.map(v => Math.round(v * 255)).join(',')})`; cx.fillRect(0, 0, 128, 128); if (ok) { if (dark) { const t = thumbCv2 || (thumbCv2 = document.createElement('canvas')); t.width = t.height = 128; const q = t.getContext('2d'); q.drawImage(thumbCv, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillRect(0, 0, 128, 128); cx.drawImage(t, 0, 0); } else cx.drawImage(thumbCv, 0, 0); } }).catch(() => {}).then(() => { iconWait--; });
}
function modelView(now, i, m, dark) {   // one object, turning, over the whole of the viewport
  const c = [0, 1, 2].map(k => (i.lo[k] + i.hi[k]) / 2), r = 0.5 * Math.hypot(i.hi[0] - i.lo[0], i.hi[1] - i.lo[1], i.hi[2] - i.lo[2]) || 1, a = now / 1000 * 1.4, ca = Math.cos(a), sa = Math.sin(a);
  const Rs = [ca, 0, sa, 0, 1, 0, -sa, 0, ca], t = [-(Rs[0] * c[0] + Rs[1] * c[1] + Rs[2] * c[2]), -(Rs[3] * c[0] + Rs[4] * c[1] + Rs[5] * c[2]), -(Rs[6] * c[0] + Rs[7] * c[1] + Rs[8] * c[2])];
  const vp = M.mul(M.persp(0.5, 1, r * 0.2, r * 10), M.look([0, r * 1.3, r * 3.4], [0, 0, 0], [0, 1, 0]));
  gl.useProgram(P); gl.uniform1f(L.alpha, 1); gl.uniform1f(L.flat, 0); gl.uniform4f(L.cut, 0, 0, 0, 0); if (dark) gl.uniform3f(L.light, 0, 0, 0); else gl.uniform3f(L.light, LIGHTS[SET.light][1], LIGHTS[SET.light][2], LIGHTS[SET.light][3]); gl.uniformMatrix4fv(L.vp, false, vp); gl.uniform1i(L.tex, 0);
  gl.enableVertexAttribArray(L.pos); gl.enableVertexAttribArray(L.nrm); gl.enableVertexAttribArray(L.uv); bindGroup(og); drawModel(og, m, M.fromR3(Rs, t, 1));
}
let pickT1 = 0;   // the dots to the last object window: when the last object was rolled up
function modelIcon(now, i, iconCx, bg, dark) {   // renders a model into the bottom left 128 px of the canvas, copies it into a small canvas, and the scene is cleared and drawn over it
  if (!og || canvas.width < 128 || canvas.height < 128) return; const m = og.mods[i.model]; if (!m) return; if (iconMode === 'thumb') { thumbIcon(now, i, iconCx, bg, dark); return; }
  gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 128, 128); gl.viewport(0, 0, 128, 128); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); setCull();
  if (!iconMode) { iconCx.drawImage(canvas, 0, canvas.height - 128, 128, 128, 0, 0, 128, 128); if (iconLook(iconCx, bg) !== 0) iconMode = 'thumb'; }   // only the ground colour so far: anything else means reading is not allowed here
  modelView(now, i, m, dark);
  iconCx.clearRect(0, 0, 128, 128); iconCx.drawImage(canvas, 0, canvas.height - 128, 128, 128, 0, 0, 128, 128); iconN++; if (iconN < 40 || iconBad || iconN % 30 === 0) { if (iconGood(iconCx, bg)) { iconMode = 'gl'; iconBad = 0; } else if (++iconBad > 3) iconMode = 'thumb'; }
  gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, canvas.width, canvas.height); { const c = play.mis.clear || [0.55, 0.75, 0.95]; gl.clearColor(c[0], c[1], c[2], 1); } gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);   // the stage's own clear colour (the old fixed sky blue painted over black stages once the target icon showed)
}
// a dotted line from the object just rolled up to its window, as in the first Katamari Damacy: it is there at once, stays while you go on rolling things up, and fades (a switch in Port options, off in Classic).
// The dots stand still at the window and the other end follows the object, from the same in-between picture that draws the ball (it used the last step of the game, and the whole line jumped to and fro). While the object is on the far side, no dot lies on the ball
function dotsFrom(vp, bpos) {
  const o = lastPick && lastPick.o; let p = bpos; if (o) { if (!o.lpos || o.state === 'map' || o.state === 'fly') return null; const q = KSim.mvec(ballR, o.lpos); p = [0, 1, 2].map(k => bpos[k] + q[k]); }
  const at = q => { const w = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15]; return w > 0.01 && [(vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12]) / w * 0.5 + 0.5, 0.5 - (vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13]) / w * 0.5, w]; }, a = at(p), b = at(bpos);
  return a && b && { x: a[0], y: a[1], bx: b[0], by: b[1], br: o && a[2] > b[2] && G.ballScr ? G.ballScr.r : 0 };
}
function pickDots(x1, y1, r1, W, H) {
  const now = performance.now(), a = Math.min(1, (900 - (now - pickT1)) / 300), q = G.dots; if (!pickT1 || a <= 0 || !q || !OPT.dots) return;
  const dx = q.x * W - x1, dy = q.y * H - y1, len = Math.hypot(dx, dy), gap = r1 * 0.42, n = Math.floor((len - r1) / gap); if (n < 1) return;
  hx.save(); hx.fillStyle = '#fff'; hx.shadowColor = '#0009'; hx.shadowBlur = 3; hx.globalAlpha = a * 0.9;
  for (let i = 1; i <= n; i++) { const d = r1 + (i - 0.5) * gap, x = x1 + dx * d / len, y = y1 + dy * d / len; if (q.br && Math.hypot(x - q.bx * W, y - q.by * H) < q.br * H * 1.03) break; hx.beginPath(); hx.arc(x, y, r1 * (0.1 - 0.05 * i / n), 0, Math.PI * 2); hx.fill(); }
  hx.restore();
}
// the finished katamari as a small picture for the King's hand on the result screen: the core and everything on it, on a green ground that is then cut out
function ballIcon() {
  if (!og || !ball || !S || canvas.width < 128 || canvas.height < 128) return; const R = S.diam / 2;
  gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 128, 128); gl.viewport(0, 0, 128, 128); gl.clearColor(0, 1, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); setCull();
  const vp = M.mul(M.persp(0.5, 1, R * 0.5, R * 30), M.look([0, R * 2.4, R * 7], [0, 0, 0], [0, 1, 0]));
  gl.useProgram(P); gl.uniform1f(L.alpha, 1); gl.uniform1f(L.flat, 0); gl.uniform4f(L.cut, 0, 0, 0, 0); gl.uniform3f(L.light, LIGHTS[SET.light][1], LIGHTS[SET.light][2], LIGHTS[SET.light][3]); gl.uniformMatrix4fv(L.vp, false, vp); gl.uniform1i(L.tex, 0);
  gl.enableVertexAttribArray(L.pos); gl.enableVertexAttribArray(L.nrm); gl.enableVertexAttribArray(L.uv); bindGroup(og);
  for (const o of S.attached) { const m = og.mods[o.model]; if (m) drawModel(og, m, objMat(KSim.mmul(S.R, o.lrot), KSim.mvec(S.R, o.lpos))); }
  drawCore([0, 0, 0]);
  const c = $('rMini').getContext('2d'); c.clearRect(0, 0, 128, 128); c.drawImage(canvas, 0, canvas.height - 128, 128, 128, 0, 0, 128, 128);
  try { const im = c.getImageData(0, 0, 128, 128), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 150 && d[i] < 90 && d[i + 2] < 90) d[i + 3] = 0; c.putImageData(im, 0, 0); } catch (e) {}
  gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, canvas.width, canvas.height); { const q = play.mis.clear || [0.55, 0.75, 0.95]; gl.clearColor(q[0], q[1], q[2], 1); } gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
}
let _sf = null, _sfPlay = null;
function stageFar() {   // optional long draw distance: the stage's whole object spread (diagonal of the box around every object, plus 20%), so no distance clipping is left. The engine clips at the first GRAPHICS far only
  if (_sfPlay === play) return _sf;
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const o of play.objs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], o.p[k]); hi[k] = Math.max(hi[k], o.p[k]); }
  _sf = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 1.2; _sfPlay = play; return _sf;
}
const eulY = a => KSim.eulerView(0, a * 180 / Math.PI, 0);   // eulerView takes degrees; the mini-game code works in radians
const GALOLD = qs.get('galcam') === 'old' || !!OPT.galcam_old;   // the old Galaga camera (eye below the floor, rolled 180 degrees: thrown things fell up the screen) stays reachable with ?galcam=old
let galMirror = false;   // Galaga new camera: the picture is mirrored in x to keep the left and right of the old one, so the winding of faces flips
const GALROLL = () => !OPT.galliteral;   // rolled 180 degrees about the view axis so the player is at the bottom and the formation at the top (`galliteral` in kam_opt keeps the code's (0,1,0) up vector)
const GALCAM_EYE = [0, -100, -200], GALCAM_EYE2 = [0, 100, -200];   // GALCAM_EYE2: the same spot mirrored above the floor, up vector (0,1,0), x flipped: the same layout on screen, and gravity pulls down the screen   // FUN_0000c578(eye, 0, -100, -200) and FUN_0000c578(target, 0, 0, 0) in FUN_0002918c when selectedMiniGame is 3
// the camera's own numbers change once a sim step (30 a second); the picture is drawn in between, so the last step's numbers are kept and blended in draw(). Without this the quick turn moved up to 21 degrees at once and then stood still (stutter)
let prevR = null, ballR = null;   // the ball's rotation before the last step, and the one to draw now
// The ball turns about 19 degrees a step at normal speed. Drawn as it is, it spins in 30 jumps a second on any screen, so the picture gets the last step's turn only as far as alpha says
function spinAt(alpha) {
  const R = S.R, P = prevR; if (!P || alpha >= 1) return R; const D = KSim.mmul(R, [P[0], P[3], P[6], P[1], P[4], P[7], P[2], P[5], P[8]]), x = D[7] - D[5], y = D[2] - D[6], z = D[3] - D[1], n = Math.hypot(x, y, z), th = Math.atan2(n, D[0] + D[4] + D[8] - 1); return n < 1e-7 ? R : turned(R, [x / n, y / n, z / n], -(1 - alpha) * th);
}
function turned(R, ax, a) {   // R turned by the angle a about the world axis ax
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, X = ax[0], Y = ax[1], Z = ax[2]; return KSim.mmul([t * X * X + c, t * X * Y - s * Z, t * X * Z + s * Y, t * X * Y + s * Z, t * Y * Y + c, t * Y * Z - s * X, t * X * Z - s * Y, t * Y * Z + s * X, t * Z * Z + c], R);
}
function camMark() { prevR = S.R.slice ? S.R.slice() : Array.from(S.R); cam.pv = { hop: cam.hop || 0, back: cam.back, up: cam.up, ahead: cam.ahead, lookUp: cam.lookUp }; }
function camInit() {   // gYm_CameraInit: the row for the current size, no transition
  const idx = KSim.cameraRow(S), cp = KSim.cameraParams(S, idx);
  cam.hop = 0; cam.idx = idx; cam.back = cp.back; cam.up = cp.up; cam.ahead = cp.ahead; cam.lookUp = cp.lookUp; cam.far = cp.far; cam.trans = 0; cam.sw = undefined; cam.ready = true; camMark();
}
function camStep() {   // once per sim frame. A new row is picked only when the ball outgrows the current row and no move is running (FUN_00029948); the offsets then move linearly over 32 frames (FUN_0002918c), the far plane at once
  cam.hop = S.flipT > 0 ? Math.min(1, (cam.hop || 0) + 0.3) : (cam.hop || 0) * 0.91;   // read from the original's U-turn clip at 30 frames a second: overhead within about 4 frames, held while he is in the air, then down over about a second. The rule in the binary was not found, so this is a fit
  if (echo.on) { echo.x += echo.dx; echo.y += echo.dy; if (--echo.n <= 0) echo.on = false; }
  if (!cam.ready) camInit();
  if (cam.trans > 0) {
    cam.back += cam.vel.back; cam.up += cam.vel.up; cam.ahead += cam.vel.ahead; cam.lookUp += cam.vel.lookUp;
    if (--cam.trans === 0) { const t = cam.target; cam.back = t.back; cam.up = t.up; cam.ahead = t.ahead; cam.lookUp = t.lookUp; }
    return;
  }
  const idx = S.cam.length ? KSim.cameraNext(S, cam.idx) : -1; if (idx < 0 || idx === cam.idx) return;
  const t = KSim.cameraParams(S, idx), N = CAM_FRAMES;
  cam.idx = idx; cam.target = t; cam.far = t.far; cam.trans = N;
  cam.vel = { back: (t.back - cam.back) / N, up: (t.up - cam.up) / N, ahead: (t.ahead - cam.ahead) / N, lookUp: (t.lookUp - cam.lookUp) / N };
  echoStart(); KSnd.se('KD_SE_game_14');   // sound id 0x14 (game_14) plays when the camera starts pulling back (FUN_00029948)
}
// Flat shapes in the 3D canvas: a disc, everything round a disc, or a picture. Copying the 3D canvas into a 2D one makes some browsers wait for the graphics chip, so the object window and the zoom echo are drawn here
let flatP = null;
function flatDraw(kind, x, y, hx_, hy, z, c, tex) {
  if (!flatP) { const p = prog('attribute vec2 aQ; uniform vec4 uR; uniform float uZ; varying vec2 q; void main() { q = aQ; gl_Position = vec4(uR.xy + aQ * uR.zw, uZ, 1.0); }', 'precision mediump float; varying vec2 q; uniform float uK; uniform vec4 uC; uniform sampler2D uT; void main() { if (uK < 1.5 && (length(q) > 1.0) == (uK < 0.5)) discard; gl_FragColor = uK > 1.5 ? vec4(texture2D(uT, q * 0.5 + 0.5).rgb, uC.a) : uC; }'), u = n => gl.getUniformLocation(p, n), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); flatP = { p, b, q: gl.getAttribLocation(p, 'aQ'), R: u('uR'), Z: u('uZ'), K: u('uK'), C: u('uC'), T: u('uT') }; }
  const f = flatP; gl.useProgram(f.p); gl.bindBuffer(gl.ARRAY_BUFFER, f.b); gl.enableVertexAttribArray(f.q); gl.vertexAttribPointer(f.q, 2, gl.FLOAT, false, 0, 0); gl.uniform4f(f.R, x, y, hx_, hy); gl.uniform1f(f.Z, z); gl.uniform1f(f.K, kind); gl.uniform4f(f.C, c[0], c[1], c[2], c[3]); gl.uniform1i(f.T, 0); gl.activeTexture(gl.TEXTURE0); if (tex) gl.bindTexture(gl.TEXTURE_2D, tex); gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.useProgram(P); setCull();
}
// the window with the last object, in the HUD's units: its corner and size, and the round hole through which the object shows
function monoAt(W, H) { const ts = Math.max(64, Math.min(96, Math.min(W, H) * 0.16)), ms = ts * 1.1, L = !!OPT.pickleft, e = edges(); return { L, ms, mx: L ? 14 + e.l : W - ms - 14 - e.r, my: L ? H - ms - ms * 0.3 - 14 : 12 + ts + 16 + e.t, r: ms * 0.36 }; }
function drawPick(w, h, now) {
  if (!lastPick || !UI.MONO) return; const i = lastPick.info, m = og.mods[i.model]; if (!m) return; const cw = hudc.clientWidth, ch = hudc.clientHeight, US = uiScale(cw, ch), q = monoAt(cw / US, ch / US), k = US * w / cw, r = Math.ceil(q.r * k), x = Math.round((q.mx + q.ms / 2) * k), y = Math.round(h - (q.my + q.ms / 2) * k);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(x - r, y - r, 2 * r, 2 * r); gl.viewport(x - r, y - r, 2 * r, 2 * r); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.colorMask(false, false, false, false); flatDraw(1, 0, 0, 1, 1, -0.9999, [0, 0, 0, 1]); gl.colorMask(true, true, true, true); flatDraw(0, 0, 0, 1, 1, 0.9999, [0.6, 0.6, 0.6, 1]);
  modelView(now, i, m, false); gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, w, h);
}
// Zoom echo when the camera steps out (FUN_00034e58, 34e90, 34f94, called from FUN_00029948 with 0, 3.0 and 30 frames): the frame as it was is kept, and for 30 frames four copies are drawn over the scene.
// x runs 1 to 3 and y 1 to 0 in equal steps; copy i (4 down to 1) is scaled max(x - i/10, 1) about the centre at alpha 0.25 * y
const echo = { on: false, want: false, x: 1, y: 1, dx: 0, dy: 0, n: 0, tex: null };
function echoStart() { if (OFF('echo')) return; echo.want = true; echo.on = false; echo.x = 1; echo.y = 1; echo.dx = (3 - 1) / 30; echo.dy = (0 - 1) / 30; echo.n = 30; }
function echoDraw(w, h) {   // at the end of the 3D picture
  if (echo.want) { echo.want = false; if (!echo.tex) { echo.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, echo.tex); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, echo.tex); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0); echo.on = true; }
  if (!echo.on) return; gl.disable(gl.DEPTH_TEST);
  for (let i = 4; i >= 1; i--) { const sc = Math.max(echo.x - i / 10, 1); flatDraw(2, 0, 0, sc, sc, 0, [0, 0, 0, Math.max(0, 0.25 * echo.y)], echo.tex); } gl.enable(gl.DEPTH_TEST);
}
let still = false;   // the objects stand: the run is over, or the King speaks before it
// When a device cannot keep up, the 3D picture gets fewer pixels, step by step; numbers and buttons stay sharp. Every 60 pictures the middle time between two of them is looked at. A step that does not help is taken back and nothing more is tried
const auto = { k: 1, on: !navigator.webdriver || qs.has('autores'), t: [], was: 0, prev: 1, wait: 60 }; try { auto.k = +sessionStorage.getItem('kam_res') || 1; } catch (e) {} if (!auto.on) auto.k = 1;
function autoRes(ms) {
  if (!auto.on || document.hidden) return; if (auto.wait > 0) { auto.wait--; return; } auto.t.push(ms); if (auto.t.length < 60) return;
  const m = auto.t.sort((a, b) => a - b)[30]; auto.t = []; const set = k => { auto.k = k; auto.wait = 20; try { sessionStorage.setItem('kam_res', k); } catch (e) {} };
  if (auto.was && m > auto.was * 0.92) { set(auto.prev); auto.on = false; return; } auto.was = 0; if (m < 21) return;
  const next = [0.8, 0.65, 0.5].find(k => k < auto.k - 0.01); if (!next || Math.min(canvas.clientWidth, canvas.clientHeight) * Math.min(window.devicePixelRatio || 1, 2) * next < 360) return; auto.was = m; auto.prev = auto.k; set(next);
}
const SWING = { far: 1.35, time: 0.22 };   // how far behind the eye a wall is noticed, in eye distances, and the seconds of the swing
function swing(x, v, to, dt) { const w = 2 / SWING.time, k = w * dt, ex = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k), d = x - to, t = (v + w * d) * dt; const y = to + (d + t) * ex; return y < 0 ? [0, 0] : [y, (v - w * t) * ex]; }   // a damped spring: from x at the speed v towards to
function draw(alpha) { drawScene(alpha); full(); solidOn = false; if (G.ready && S && og) { echoDraw(canvas.width, canvas.height); drawPick(canvas.width, canvas.height, performance.now()); } }
function drawScene(alpha) {
  const oa = still ? 1 : alpha;   // in the original the end of a run stops the objects and their pictures (flag +0x25, set at 0x24270). Drawn between their last two places they jumped to and fro
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * auto.k;
  const w = Math.floor(canvas.clientWidth * dpr), h = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  { const c = play.mis.clear || [0.55, 0.75, 0.95]; gl.viewport(0, 0, w, h); gl.clearColor(c[0], c[1], c[2], 1); }   // the stage's own clear colour from GRAPHICS; S015 and S017 have no GRAPHICS section and keep the old blue
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); setCull();
  if (!G.ready || !S) return;
  drawIcon(performance.now());
  const seeThrough = (OPT.cutout || OPT.cutbig) && !rlook.in;
  if (seeThrough && cutMask === undefined) { gl.useProgram(P); gl.uniform1i(L.tex, 0); for (const a of [L.pos, L.nrm, L.uv]) gl.enableVertexAttribArray(a); cutMask = makeCutMask(); const c = play.mis.clear || [0.55, 0.75, 0.95]; gl.viewport(0, 0, w, h); gl.clearColor(c[0], c[1], c[2], 1); }
  G.tris = 0;
  const R = KSim.radius(S);
  const pos = [0,1,2].map(k => prevPos[k] + (S.pos[k] - prevPos[k]) * alpha);
  // camera from the stage's CAMERA_DATA table. The engine puts the eye at ball + (prince to ball direction) * row offset with no easing (FUN_00028cb8), the prince
  // sitting exactly behind the ball along his own yaw (FUN_000271a4), so the heading is the interpolated yaw. Rows change by camStep
  if (!cam.ready) camInit();
  cam.yaw = prevYaw + (S.yaw - prevYaw) * alpha;
  const cfx = Math.sin(cam.yaw), cfz = Math.cos(cam.yaw), pv = cam.pv || cam, mix = k => (pv[k] || 0) + ((cam[k] || 0) - (pv[k] || 0)) * alpha, cHop = mix('hop'), cBack = mix('back'), cUp = mix('up'), cAhead = mix('ahead'), cLook = mix('lookUp');
  const GALCAM = MODE === 'extra' && EXG === 3 && GAL && !OPT.galcam_off;   // Galaga: FUN_0002918c overwrites eye and target with fixed world points after the table camera
  const eyeFull = GALCAM ? (GALOLD ? GALCAM_EYE : GALCAM_EYE2).slice() : [pos[0] - cfx * cBack, pos[1] + cUp, pos[2] - cfz * cBack];
  // keep the camera inside the room, as the engine does (FUN_000295ec). One ray from the ball to the wanted eye against the stage's camera hit data. No hit: nothing changes. A hit at fraction f of the way
  // swings the eye straight up, about the horizontal axis across the view, by 10 degrees + 75 degrees * (1 - f), but never past 85 degrees of elevation, at the same distance and with no easing; the eye is then kept
  // at least 0.1 cm above the floor. cam.L is the eye distance, used below to hide the prince when the camera is on top of the ball
  const hopA = cAhead * (1 - Math.min(1, cHop));   // over the ball the look-at point comes back to it, so the ball stays in the picture
  const tgt = GALCAM ? [0, 0, 0] : [pos[0] + cfx * hopA, pos[1] + cLook, pos[2] + cfz * hopA];
  const rb = [eyeFull[0] - pos[0], eyeFull[1] - pos[1], eyeFull[2] - pos[2]], lb = Math.hypot(rb[0], rb[1], rb[2]) || 1;   // the test ray: ball to the wanted eye
  const d0 = [eyeFull[0] - tgt[0], eyeFull[1] - tgt[1], eyeFull[2] - tgt[2]], len0 = Math.hypot(d0[0], d0[1], d0[2]) || 1, hz = Math.hypot(d0[0], d0[2]) || 1, e0 = Math.atan2(d0[1], hz);   // the swing turns the eye round the look-at point (c60c: eye = look + R * (eye - look))
  let e = e0, sw = 0; const looks = !(GALCAM || (EXG === 2 && S.hitWater) || (MODE === 'extra' && EXG === 1 && !OPT.pacray)) && !rlook.in; { const t = GALCAM || (EXG === 2 && S.hitWater) || (MODE === 'extra' && EXG === 1 && !OPT.pacray) ? null : KSim.rayHit(S, pos[0], pos[1], pos[2], rb[0] / lb, rb[1] / lb, rb[2] / lb, OPT.classic ? lb : lb * SWING.far, CAMSIDE !== '2');
    if (t !== null) { const f = t / lb; sw = Math.max(0, Math.min(f > 1 ? 10 * (SWING.far - f) / (SWING.far - 1) : 10 + 75 * Math.min(1, Math.max(0, 1 - f)), 85 - e0 * 180 / Math.PI)); }   // outside Classic the swing begins before the wall is reached
    const now = performance.now(), dt = Math.min(0.1, (now - cam.swT) / 1000); if (OPT.classic || cam.sw === undefined) { cam.sw = sw; cam.sv = 0; } else if (dt > 0) [cam.sw, cam.sv] = swing(cam.sw, cam.sv || 0, sw, dt); cam.swT = now; e = e0 + cam.sw * Math.PI / 180; }   // outside Classic the swing takes about half a second, without a jerk at its start or end
  if (cHop > 0.001 && !GALCAM) e = Math.max(e, e + (82 * Math.PI / 180 - e) * cHop);   // the U-turn: up over the ball while the prince hops, then back down
  const eyeAt = e => [tgt[0] + d0[0] / hz * Math.cos(e) * len0, Math.max(pos[1] - R + 0.1, tgt[1] + Math.sin(e) * len0), tgt[2] + d0[2] / hz * Math.cos(e) * len0];
  if (looks && !OPT.classic) {   // the slow swing must not leave the eye behind a wall (a quick turn next to one showed a gray screen): up until the ball is in view, or straight to where the swing ends
    const free = e => { const q = eyeAt(e), v = [q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]], n = Math.hypot(v[0], v[1], v[2]) || 1; return KSim.rayHit(S, pos[0], pos[1], pos[2], v[0] / n, v[1] / n, v[2] / n, n, CAMSIDE !== '2') === null; };
    if (!free(e)) { const end = e0 + sw * Math.PI / 180, was = e; let q = e; while (q < 1.48 && !free(q)) q += 0.08; if (q < 1.48) { let lo = q - 0.08; for (let i = 0; i < 7; i++) { const m = (lo + q) / 2; if (free(m)) q = m; else lo = m; } e = q + 0.002; } else e = free(end) ? end : was; if (e !== was && cHop < 0.3) { cam.sw = (e - e0) * 180 / Math.PI; cam.sv = Math.max(0, cam.sv); } }
  }
  cam.e = e; cam.L = lb;
  const eye = GALCAM ? eyeFull : eyeAt(e);
  if (rlook.k > 0 && !GALCAM) { const q = (rlook.eyes ? princeEye : lookEye)(eye, tgt, pos, R); if (q) for (let i = 0; i < 3; i++) { eye[i] = q.eye[i]; tgt[i] = q.tgt[i]; } cam.L = Math.hypot(eye[0] - pos[0], eye[1] - pos[1], eye[2] - pos[2]); }
  cam.eyeY = eye[1];
  const far = OPT.far ? Math.max(play.mis.far || 800, stageFar()) : FARMODE === 'old' ? Math.max(cam.far, play.mis.far || 800, play.mis.far2 || 0, cam.back * 3) : (play.mis.far || 800);   // The scene camera (the singleton FUN_0002bca8 draws the world with) gets the FIRST near/far pair of GRAPHICS; the second pair goes to another object. Far is fixed per stage, 800 cm in stage 1. ?far=old brings back an older, longer clip range
  // The original's scene camera is perspective(fov 48 degrees HORIZONTAL, aspect = height / width): FUN_0002a8b8, fov 0x42400000 set in FUN_0002c5xx. Vertical is 33 degrees at 3:2
  const near = rlook.eyes && rlook.k > 0 && !GALCAM ? 1 + (rlook.zoom - 1) * rlook.k : 1;
  const pj = M.persp(2 * Math.atan(near * Math.tan(Math.max(2 * Math.atan(Math.tan(24 * Math.PI / 180) * h / w), VIEWWIDE ? 2 * Math.atan(Math.tan(24 * Math.PI / 180) / 1.5) : 0) / 2)), w / h, Math.max(R * 0.03, 0.05), far);
  galMirror = GALCAM && !GALOLD; if (galMirror) pj[0] = -pj[0];
  if (GALCAM && GALOLD && !OPT.galshift_off) pj[9] = -0.19;   // Galaga: the picture sits 9.5 percent of the screen height higher (original video 136040 points: ball at 68 percent of the height, first ship row at 18; the port had 82 and 27)
  camEye = eye; const vp = M.mul(pj, M.look(eye, tgt, GALCAM && GALOLD && GALROLL() ? [0,-1,0] : [0,1,0]));
  gl.useProgram(P); gl.uniform1f(L.alpha, 1); gl.uniform1f(L.flat, 0); gl.uniform3f(L.light, LIGHTS[SET.light][1], LIGHTS[SET.light][2], LIGHTS[SET.light][3]); gl.uniformMatrix4fv(L.vp, false, vp); gl.uniform1i(L.tex, 0);
  gl.enableVertexAttribArray(L.pos); gl.enableVertexAttribArray(L.nrm); gl.enableVertexAttribArray(L.uv);
  { // see-through cutout (option, off by default): map and loose objects that are nearer the camera than the ball centre fade out round the ball on screen. The original has no such thing
    const fy = Math.max(2 * Math.atan(Math.tan(24 * Math.PI / 180) * h / w), VIEWWIDE ? 2 * Math.atan(Math.tan(24 * Math.PI / 180) / 1.5) : 0), cw = vp[3] * pos[0] + vp[7] * pos[1] + vp[11] * pos[2] + vp[15];
    if (seeThrough && !GALCAM && cw > 0.05) gl.uniform4f(L.cut, (vp[0] * pos[0] + vp[4] * pos[1] + vp[8] * pos[2] + vp[12]) / cw, (vp[1] * pos[0] + vp[5] * pos[1] + vp[9] * pos[2] + vp[13]) / cw, Math.min(OPT.cutbig ? 0.85 : 0.6, (OPT.cutbig ? 2.6 : 1.6) * R / (cw * Math.tan(fy / 2))), cw - R * 0.9); else gl.uniform4f(L.cut, 0, 0, 0, 0);
    gl.uniform1f(L.asp, w / h); gl.uniform1f(L.floor, Math.max(pos[1] - R * 0.8, (S.hitWater || S.gear > 0) && S.waterPos ? S.waterPos[1] + R * 0.02 : -1e9));   // the surface of the water is a floor too: it stands higher on the ball, and the bottom of the pond showed through
    gl.uniform1i(L.mask, 1); gl.uniform1f(L.shape, cutMask ? 1 / (OPT.cutbig ? 2.6 : 1.6) : 0);
  }
  // map
  viewSides(vp); if (!seeThrough || GALCAM) solidStart(vp); bindGroup(mg); for (const m of mg.man.models) if (seen(m.mid, m.half)) drawModel(mg, m, M.I());
  // loose objects
  bindGroup(og);
  for (const o of S.objs) { if ((o.state !== 'map' && o.state !== 'fly') || o.stopped) continue; const an = S.info[o.n].anim; let m = og.mods[an ? an.frames[Math.floor((o.aph || 0) + oa * an.speed) % an.frames.length] : o.model] || og.mods[o.model]; if (!m) continue;   // flip-book monos
    let sc = o.sc !== undefined ? o.sc : 1; if (o.born !== undefined) { const d = Math.hypot(o.pos[0] - pos[0], o.pos[2] - pos[2]); const k = (S.frame + oa - o.born - Math.min(d / 40, 24)) / 10; if (k <= 0) continue; if (k < 1) { const c = 1.70158, x = k - 1; sc = 1 + (c + 1) * x * x * x + c * x * x; } }   // grow in over ~0.35 s, nearer ones first
    const p0 = o.d0 && o.state === 'map' ? o.d0 : o.ppos, p1 = p0 === o.d0 && p0 ? o.d1 : o.pos; let at = o.pos; if (p0) { at = AT; for (let q = 0; q < 3; q++) at[q] = p0[q] + (p1[q] - p0[q]) * oa; } if (seen(at, m.reach * sc)) drawObj(m, M.fromR3(o.state === 'fly' && o.spin && o.ppos ? turned(o.rot, o.spin.ax, -(1 - oa) * o.spin.w) : o.rot, at, sc)); }
  full();
  // water ripples: the engine draws the GiFx02 quad (100 cm, flat) at the water point with depth test GL_ALWAYS (FUN_00034d58). Lighting state, blend mode and draw order are guesses: unlit, normal alpha blend, before the ball
  if (S.ripples && S.ripples.length) {
    if (!ripQ) ripQ = makeRippleQuad();
    if (ripQ.tex) {
      gl.bindBuffer(gl.ARRAY_BUFFER, ripQ.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ripQ.ibo);
      gl.vertexAttribPointer(L.pos, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(L.nrm, 3, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(L.uv, 2, gl.FLOAT, false, 32, 24);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ripQ.tex); gl.uniform1f(L.use, 1); gl.uniform1f(L.flat, 1);
      gl.disable(gl.CULL_FACE); if (OPT.classic) gl.depthFunc(gl.ALWAYS); else { gl.depthFunc(gl.LEQUAL); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-4, -8); } gl.depthMask(false);   // outside Classic a roof or a wall in front hides them
      for (const r of S.ripples) { gl.uniform1f(L.alpha, r.alpha); gl.uniformMatrix4fv(L.model, false, M.fromR3([1,0,0, 0,1,0, 0,0,1], r.pos, r.scale)); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); }
      gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.POLYGON_OFFSET_FILL); gl.uniform1f(L.alpha, 1); gl.uniform1f(L.flat, 0); setCull(); bindGroup(og);   // the ripple quad bound its own buffers; the attached objects drawn next need the object buffers back (they vanished in water)
    }
  }
  gl.uniform4f(L.cut, 0, 0, 0, 0); if (!solidOn) solidStart(vp);   // the ball, its attached objects and the prince are never cut
  const bpos = pos; ballR = spinAt(alpha);
  G.vp = vp.slice ? vp.slice() : vp;
  { const cw = vp[3] * bpos[0] + vp[7] * bpos[1] + vp[11] * bpos[2] + vp[15]; if (cw > 0.01) { const k = pj[5] * Math.tan(24 * Math.PI / 180) / 1.5; G.ballScr = { k, x: (vp[0] * bpos[0] + vp[4] * bpos[1] + vp[8] * bpos[2] + vp[12]) / cw * 0.5 + 0.5, y: 0.5 - (vp[1] * bpos[0] + vp[5] * bpos[1] + vp[9] * bpos[2] + vp[13]) / cw * 0.5, r: R / cw * 0.5 / Math.tan(0.45) * k }; } }   // screen position and radius (as a fraction of screen height) for the 2D effects. k: how large things are against that height, 1 on a wide screen, less on an upright phone
  G.dots = dotsFrom(vp, bpos);
  // attached objects: world = T(ball) * R * [lrot | lpos]
  const blink = (rlook.in && !GALCAM) || (kin && kin.gone) || (MODE === 'extra' && EXG === 1 && PAC && PAC.blinkOff);   // Pac-Man stunned: ball, prince and models flash, 10 frames on and 10 off (FUN_00050a4c)
  for (const o of (blink || (MODE === 'extra' && EXG === 1) ? [] : S.attached)) {   // Pac-Man eats what it picks up: nothing is drawn on its model
    const an = S.info[o.n].anim, m = og.mods[an ? an.frames[Math.floor((o.aph || 0) + oa * an.speed * 3) % an.frames.length] : o.model] || og.mods[o.model]; if (!m) continue;   // stuck monos animate at three times the speed
    const l = o.lpos, a = ballR, b = o.lrot; for (let i = 0; i < 3; i++) AT[i] = bpos[i] + (a[i*3] * l[0] + a[i*3+1] * l[1] + a[i*3+2] * l[2]);
    if (!seen(AT, m.reach)) continue; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R9[i*3+j] = a[i*3] * b[j] + a[i*3+1] * b[3+j] + a[i*3+2] * b[6+j]; drawObj(m, objMat(R9, AT));
  }
  // prince, behind the ball (placement, scale, walk cycle order and which way the model faces are guesses)
  if (ou && !blink && S.diam < 100 && (cam.L === undefined || cam.L > R * 3.5)) {   // hidden if the clipped camera is right on top of it
    const yawI = prevYaw + (S.yaw - prevYaw) * alpha + (GAL && GALCAM ? galSwing : 0), m = ou.mods['GiOujiM' + (S.flipT > 0 ? 0 : [0, 1, 0, 2][ouji.pat % 4])], fx = Math.sin(yawI), fz = Math.cos(yawI);
    let off = KSim.tableParams(S).oujiZ; {   // distance behind the ball centre: the speed table's column 17 (f32OujiOffsetZ)
      const t = KSim.rayHit(S, pos[0], pos[1] - R * 0.5, pos[2], -fx, 0, -fz, off + 1.5); if (t !== null) off = Math.max(R * 0.6, t - 1.5); }   // do not stand inside a wall behind the ball
    const c = Math.cos(yawI), sn = Math.sin(yawI), Ry = [-c,0,-sn, 0,1,0, sn,0,-c];    // rotY(yaw + 180 degrees), like the original's prince matrix (FUN_00025bf4): the model's -z face points along the roll direction
    const galFlip = GALCAM && GALOLD && GALROLL();   // Galaga: the camera is rolled 180 degrees, so the prince is turned over and stands on the screen-bottom side of the ball, head up on screen
    const ppos = [pos[0] - fx * off, galFlip ? pos[1] + R : pos[1] - R, pos[2] - fz * off];
    if (S.flipT > 0) {   // quick turn: FUN_00026f24 puts him on a straight line over the ball along the heading the hop started with, from z0 behind to z0 in front, peak 2 x diameter high (sin of progress x pi)
      const t = Math.max(0, Math.min(1, 1 - (S.flipT - oa) / S.flipN)), f0x = Math.sin(S.flipYaw0), f0z = Math.cos(S.flipYaw0), z0 = KSim.tableParams(S).oujiZ;
      ppos[0] = pos[0] + f0x * z0 * (2 * t - 1); ppos[2] = pos[2] + f0z * z0 * (2 * t - 1); ppos[1] += Math.sin(Math.PI * t) * 2 * S.diam; G.princeScr = true;
    }
    // lean into the roll and bob with each step. The model faces -z, so a lean about its x axis tips the head forward
    const moving = S.speed > 0.05, lean = S.dash || (galFlip && moving) ? 0.28 : moving ? Math.min(0.1, S.speed * 0.03) : 0, ca = Math.cos(lean), sa = Math.sin(lean);
    const gs = galFlip ? -1 : 1, Ml = [1, 0, 0, 0, ca, -sa * gs, 0, sa * gs, ca]; const Rl = galFlip ? KSim.mmul(KSim.mmul(Ry, [-1, 0, 0, 0, -1, 0, 0, 0, 1]), Ml) : KSim.mmul(Ry, Ml);   // Galaga: turn over first, then lean in the prince's own frame so he tips toward the push side ppos[1] += (moving ? Math.abs(Math.sin((ouji.pat + ouji.t / 4) * Math.PI / 2)) * 0.12 : 0) * (galFlip ? -1 : 1);
    bindGroup(ou); if (m) drawModel(ou, m, M.fromR3(Rl, ppos, 1));
  }
  // ball
  if (blink) return;
  if (MODE === 'extra' && EXG === 1 && PAC && og) {   // Pac-Man: the Pac-Man model (the powered one while the ghosts are blue) takes the place of the ball core, turned the way the camera looks (FUN_00050c74: yaw + pi; the size is a guess)
    const nm = PAC.fright > 0 ? 'PACMAN3' : 'PACMAN', pi = S.info[nm], pm = pi && og.mods[pi.model];
    if (pm) { const R0 = S.startDiam / 2, Rd = R0 + (R - R0) * 0.38, yw = prevYaw + (S.yaw - prevYaw) * alpha; bindGroup(og); drawModel(og, pm, M.fromR3(eulY(-yw + Math.PI), bpos, Rd / R0)); return; }
  }
  drawCore(bpos);
}
function drawCore(bpos) {
  full();
  const R = S.diam / 2;
  gl.bindBuffer(gl.ARRAY_BUFFER, ball.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ball.ibo);
  gl.vertexAttribPointer(L.pos, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(L.nrm, 3, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(L.uv, 2, gl.FLOAT, false, 32, 24);
  { const R0 = S.startDiam / 2, Rd = EXG === 2 && MODE === 'extra' ? (S.diam + S.attached.length * 0.1) / 2 : R0 + (R - R0) * 0.38;   // Kuma (FUN_0002bca8, mini game 2): the core is drawn at the full size, scale = (d - 10) / 100 + 0.1 + objects / 1000 of a 100 cm model, so it swallows what sticks to it. Elsewhere the core is drawn smaller than the physical ball: diameter = start + (d - start) * DispScaleRatio 0.38 (KatamariMain.cppi gYm_KatamariMakeScaleMatrix, drawn with mScaleDisp)
    gl.uniformMatrix4fv(L.model, false, M.fromR3(ballR, bpos, Rd)); } gl.uniform1f(L.use, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ball.tex);
  if (OPT.ballflat) gl.uniform1f(L.flat, 1);   // E7 option: the ball is drawn without lighting, the objects keep the chosen lighting
  gl.drawElements(gl.TRIANGLES, ball.n, gl.UNSIGNED_SHORT, 0);
  gl.uniform1f(L.flat, 0);
}

// ---- HUD: original art (GAMEDATA / IMAGE .dat), the layout is this port's ----
const hudc = $('hud'); let hx = hudc.getContext('2d');
// Texts with a soft shadow are slow to draw. Each is kept as a picture and drawn again only when it changes
const stamps = {};
function stamp(id, key, x, y, w, h, paint) {
  const k = hx.getTransform().a; key = [key, k, w, h, document.fonts ? document.fonts.status + document.fonts.size : ''].join('|'); const q = stamps[id] || (stamps[id] = { cv: document.createElement('canvas') });
  if (q.key !== key) { q.key = key; q.cv.width = Math.ceil(w * k); q.cv.height = Math.ceil(h * k); const c = q.cx || (q.cx = q.cv.getContext('2d')), was = hx; c.setTransform(k, 0, 0, k, 0, 0); hx = c; try { paint(); } finally { hx = was; } }
  hx.save(); hx.setTransform(1, 0, 0, 1, 0, 0); hx.drawImage(q.cv, Math.round(x * k), Math.round(y * k)); hx.restore();
}
const IMGS = { CRASH: 'art/nonny/CRASH.png', EXTEK: 'ui/GAMEDT2x/GiEXTEKE.png', EXTEKJ: 'ui/GAMEDT2x/GiEXTEKJ.png', EXGAL1: 'ui/GAMEDT2x/GiEXGAL1.png', KFACE: 'ui/IMAGE/SYSIMG04.png', KFLOW: 'ui/IMAGE/SYSIMG03.png', SIZEB: 'ui/GAMEDT2x/GiSIZEB.png', SIZEF: 'ui/GAMEDT2x/GiSIZEF.png', NUMW: 'ui/GAMEDT2x/GiNUM_W.png', NUMO: 'ui/GAMEDT2x/GiNUM_O.png', TIMER: 'ui/GAMEDT2x/GiTIMER.png', PAD: 'ui/IMAGE/SYSPAD.png', PADC: 'ui/IMAGE/SYSPADC.png', FX1: 'ui/GAMEDT2x/GiFx01.png', FX2: 'ui/GAMEDT2x/GiFx02.png', FX3: 'ui/GAMEDT2x/GiFx03.png', MONO: 'ui/GAMEDT2x/GiMONO.png', TIMERH: 'ui/GAMEDT2x/GiTIMERH.png', EARTH: 'ui/GAMEDT2x/GiEARTH.png', OUJI: 'ui/GAMEDT2x/GiOUJI.png', HAND: 'ui/GAMEDT2x/GiHAND.png', OUJI2: 'ui/GAMEDT2x/GiOUJI2.png', OUJINS: 'ui/GAMEDT2x/GiOUJI_NS.png', OUJIPUFF: 'ui/GAMEDT2x/OUJI_TIRED_PUFF.png' };
async function loadUI(task) { await Promise.all(Object.entries(IMGS).map(async ([k, u]) => { try { const i = await loadImage(u); if (i.decode) await i.decode().catch(() => {}); UI[k] = i; } catch (e) { G.err.push(String(e)); } task && task.step(1); })); }
// glyph cells of the number sheets. big: 44x56, digits 0-4 on row 0, 5-9 on row 1. small: 32x40 on rows 2-3, row 3 also has c (cell 5) and m (cell 6)
function glyph(ch) {
  if (ch >= '0' && ch <= '9') { const d = +ch; return { x: (d % 5) * 44, y: d < 5 ? 0 : 56, w: 44, h: 56 }; }
  if (ch === 'c') return { x: 160, y: 152, w: 32, h: 40 }; if (ch === 'm') return { x: 192, y: 152, w: 32, h: 40 }; return null;
}
// The size numbers with the original's spacing, in units of the sheet (a digit is 49 high). Digits advance by their cell; the letters sit close together, measured on the South American Ruins and Big City videos
const NUMX = [[4, 39], [20, 39], [4, 39], [4, 39], [4, 39], [3, 39], [4, 39], [4, 39], [4, 39], [4, 39]];
function drawNum(str, x, y, hgt, sheet) {   // returns the width
  const img = UI[sheet]; if (!img) return 0; const k = hgt / 49; let pen = 0, last = '';
  for (const ch of str) {
    if (ch === 'c' || ch === 'm') { const w = ch === 'c' ? 12 : 20; pen += last === 'c' ? 5.5 : last === 'm' ? 4.5 : ch === 'c' ? 4 : 1.5; hx.drawImage(img, ch === 'c' ? 168 : 196, 172, w, 16, x + pen * k, y + 33 * k, w * k, 16 * k); pen += w; }
    else if (ch >= '0' && ch <= '9') { const d = +ch, [a, b] = NUMX[d]; if (last === 'c' || last === 'm') pen += 1; hx.drawImage(img, (d % 5) * 44 + a, d < 5 ? 4 : 60, b - a + 1, 49, x + (pen + a) * k, y, (b - a + 1) * k, hgt); pen += 44; }
    last = ch;
  }
  return pen * k;
}
function fmtDiamHud(cm) {   // as the original shows it: 6cm4mm, 1m24cm1mm
  const t = Math.floor(Math.fround(Math.fround(cm) * 10) + 1e-6), m = Math.floor(t / 1000), c = Math.floor((t % 1000) / 10), mm = t % 10;
  return m > 0 ? m + 'm' + String(c).padStart(2, '0') + 'cm' + mm + 'mm' : c > 0 ? c + 'cm' + mm + 'mm' : mm + 'mm';   // 4.028632 m is 4m02cm8mm
}
function fmtDiam(cm) { return fmtDiamHud(cm); }
// GiEXGAL1 holds the art STAGE 1, STAGE 2 and STAGE 3 (rows 37, 109 and 178 of the 512 x 256 sheet); the binary's draw call for it was not found, so the place, size and time (2.5 s, fading) are guesses
// Tekken trick popup: GiEXTEKE / GiEXTEKJ hold the seven trick names, six trick icons and COMBO2 / COMBO3 (FUN_0003279c picks them by trick index; the name rows are in category order, row 6 is NO SKILL).
// The binary scales a popup object in 15 frame pulses (FUN_00032880); where it draws and how it stacks was not found, so the port pops one line per pulse, centred, newest on the bottom
const TEK_NAME = { e: [[122,14,416,52],[51,77,481,120],[99,141,436,182],[29,205,484,245],[36,265,479,306],[66,332,463,375],[23,386,246,441]], j: [[34,9,477,54],[126,69,402,125],[65,133,437,185],[104,198,384,250],[34,261,485,310],[120,325,392,380],[15,386,245,446]] };
const TEK_ICON = [[265,386,291,424],[301,390,340,420],[344,386,381,422],[385,388,425,421],[428,398,469,414],[471,392,511,421]], TEK_COMBO = [null, null, [11,459,247,505], [262,459,493,505]];
function tekPopup(W, H) {
  const q = MODE === 'extra' && EXG === 2 && EX && EX.seq; if (!q || q.st !== 3) return;
  const ja = window.KText && KText.lang === 'ja', img = ja ? UI.EXTEKJ : UI.EXTEK, tab = ja ? TEK_NAME.j : TEK_NAME.e; if (!img) return;
  const t = EX.techs, b = EX.bonus || 0, items = t.length ? t.map(k => ({ r: tab[k], ic: TEK_ICON[k] })) : [{ r: tab[6] }];
  if (b >= 2) items.push({ r: TEK_COMBO[OPT.combo3 && t.length === 3 ? 3 : b] });   // combo3: any three tricks show the x3 picture, the score stays the binary's
  const shown = Math.min(q.i + 1, items.length), lh = Math.min(H * 0.13, 60), sc = lh / 52, cy0 = H * 0.5 - (items.length - 1) * lh * 0.5, prog = 1 - Math.max(q.p, 0) / 15;
  items.slice(0, shown).forEach((it, k) => {
    const [x0, y0, x1, y1] = it.r, w = (x1 - x0) * sc, h = (y1 - y0) * sc, pop = k === shown - 1 && q.i < items.length ? 1 + 0.5 * (1 - prog) : 1, ic = it.ic, iw = ic ? (ic[2] - ic[0]) * sc : 0, tot = w + (ic ? iw + 10 : 0);
    hx.save(); hx.translate(W / 2, cy0 + k * lh); hx.scale(pop, pop); hx.globalAlpha = k === shown - 1 && q.i < items.length ? Math.min(1, 0.4 + prog) : 1;
    let x = -tot / 2; if (ic) { hx.drawImage(img, ic[0], ic[1], ic[2] - ic[0], ic[3] - ic[1], x, -(ic[3] - ic[1]) * sc / 2, iw, (ic[3] - ic[1]) * sc); x += iw + 10; }
    hx.drawImage(img, x0, y0, x1 - x0, y1 - y0, x, -h / 2, w, h); hx.restore();
  });
}
// Tekken item counter (from a screenshot of the original): the six trick items as icons with two digit counts, three rows in two columns under the size, a count turns red (the orange digit sheet) when it
// reaches the number the trick needs (8 mushrooms, 8 grapes, 8 beehives, 10 rabbits, 10 fish, 10 boars). Order and icons are the sheet's; the exact position is a guess from the screenshot
function tekHud(W, H, gs) {
  if (!(MODE === 'extra' && EXG === 2) || !UI.EXTEK) return;
  const cnt = EX.tek ? EX.tek.slice() : [0, 0, 0, 0, 0, 0];
  const rh = Math.max(16, gs * 0.17), x0 = 10 + edges().l, y0 = gs * 0.64 + gs * 0.26 + 26, colW = rh * 3.3;
  for (let k = 0; k < 6; k++) {
    const col = k < 3 ? 0 : 1, row = k % 3, x = x0 + col * colW, y = y0 + row * rh * 1.05, ic = TEK_ICON[k], iw = ic[2] - ic[0], ih = ic[3] - ic[1], sc = rh * 0.9 / 40;
    hx.drawImage(UI.EXTEK, ic[0], ic[1], iw, ih, x + (rh * 0.9 - iw * sc) / 2, y + (rh * 0.9 - ih * sc) / 2, iw * sc, ih * sc);
    hx.save(); hx.shadowColor = '#000a'; hx.shadowBlur = 3; drawNum(String(Math.min(99, cnt[k])).padStart(2, '0'), x + rh * 1.1, y, rh * 0.9, cnt[k] >= TEK_MIN[k] ? 'NUMO' : 'NUMW'); hx.restore();
  }
}
// Pac-Man maze map. The art for it was not found, so this draws the walkways from the maze table (north up, the ball facing +z at yaw 0), with the dots, the ghosts and Pac-Man. Position and look are guesses
function pacMap(W, H, gs) {
  if (!(MODE === 'extra' && EXG === 1) || !MAZE || !PAC) return;
  const N = MAZE.nodes, sz = Math.min(150, W * 0.3), pad = 6, sx = (sz - 2 * pad) / 300, x0 = 10 + edges().l, y0 = gs * 0.64 + gs * 0.26 + 52, X = x => x0 + pad + (x + 150) * sx, Z = z => y0 + pad + (150 - z) * sx;
  hx.save(); hx.globalAlpha = 0.8; hx.fillStyle = '#000b'; hx.fillRect(x0, y0, sz, sz); hx.strokeStyle = '#3aa0ff'; hx.lineWidth = 2; hx.beginPath();
  for (const e of MAZE.edges) { hx.moveTo(X(N[e[0]][0]), Z(-N[e[0]][1])); hx.lineTo(X(N[e[1]][0]), Z(-N[e[1]][1])); }
  hx.stroke(); hx.fillStyle = '#ffd890';
  for (const o of S.objs) if ((o.n === 'COCKIE' || o.n === 'PCOCKIE') && o.state === 'map' && !o.dropped)   /* thrown-off dots are not drawn on the small map */ hx.fillRect(X(o.pos[0]) - 1, Z(o.pos[2]) - 1, o.n === 'PCOCKIE' ? 4 : 2, o.n === 'PCOCKIE' ? 4 : 2);
  const cols = ['#ff3030', '#40b0ff', '#ff9a30', '#ff80c0']; PAC.ghosts.forEach((g, i) => { const q = KPac.pose(PAC, g); hx.fillStyle = g.st === 1 ? '#5060ff' : g.st === 2 ? '#fff' : cols[i]; hx.beginPath(); hx.arc(X(q.x), Z(-q.z), 3.5, 0, 7); hx.fill(); });
  hx.fillStyle = '#ffe800'; hx.beginPath(); hx.arc(X(S.pos[0]), Z(S.pos[2]), 4.5, 0, 7); hx.fill(); hx.restore();
}
function galBanner(W, H) {
  const b = typeof EX !== 'undefined' && EX && EX.banner; if (!(MODE === 'extra' && EXG === 3 && b && UI.EXGAL1)) return;
  const age = (S.frame - b.f) / KSim.FPS, T = 2.5; if (age < 0 || age > T) return;
  const rows = [[37, 31], [109, 31], [178, 31]][b.n - 1], sw = 270, sh = rows[1] + 6, dw = Math.min(W * 0.5, 300), dh = dw * sh / sw;
  hx.save(); hx.globalAlpha = age < 0.3 ? age / 0.3 : age > T - 0.5 ? (T - age) / 0.5 : 1; hx.drawImage(UI.EXGAL1, 118, rows[0] - 3, sw, sh, (W - dw) / 2, H * 0.38, dw, dh); hx.restore();
}
// One HUD scale for everything drawn on the HUD canvas and for the page buttons (--us, --gs): 1 up to a 700 px short side (phones and iPads keep the sizes they had), then it grows with the window, so a desktop window gets a bigger clock, rolled-up window and size gauge
const uiScale = (w, h) => Math.max(1, Math.min(2.4, Math.min(w, h) / 700));
const edges = () => { const k = uiScale(hudc.clientWidth, hudc.clientHeight); return { l: KSafe.l / k, r: KSafe.r / k, t: KSafe.t / k }; };   // the part of the screen beside a phone's camera, in HUD units. Only the pictures that sit in a corner (gauge, earth) go into it
function syncUiScale() { if (!document.documentElement || !document.documentElement.style || !window.innerWidth) return; const w = window.innerWidth, h = window.innerHeight, us = uiScale(w, h), r = document.documentElement.style; r.setProperty('--us', us.toFixed(3)); r.setProperty('--gs', Math.round(us * Math.max(120, Math.min(190, Math.min(w, h) / us * 0.3))) + 'px'); }
if (window.addEventListener) window.addEventListener('resize', syncUiScale); syncUiScale();
// The shocked picture has no diving gear. The goggles and the snorkel come from the first scuba head, on the player's device: everything blue in it and the mouthpiece, turned a little to sit on this face. Two rows of skin under the mouthpiece cover the end of his open mouth
let gearPic = null;
function shockGear() {
  if (gearPic) return gearPic; const N = 70, a = document.createElement('canvas'); a.width = a.height = N; const x = a.getContext('2d', { willReadFrequently: true }); x.drawImage(UI.OUJI2, 2, 2, N, N, 0, 0, N, N); const im = x.getImageData(0, 0, N, N), d = im.data;
  for (let i = 0; i < N * N; i++) { const X = i % N, Y = i / N | 0, k = i * 4, at = X > 38 && X < 58; if (at && X < 48 && X > 39 && (Y === 41 || Y === 42)) { d[k] = 242; d[k + 1] = 208; d[k + 2] = 166; d[k + 3] = 255; } else if (!(d[k + 3] > 128 && ((d[k + 2] - d[k] > 25 && d[k + 2] >= d[k + 1]) || (at && Y > 31 && Y < 41 && d[k] < 200)))) d[k + 3] = 0; } x.putImageData(im, 0, 0);
  const c = document.createElement('canvas'), K = 3; c.width = 120 * K; c.height = 160 * K; const y = c.getContext('2d'); y.scale(K, K); y.translate(GEAR.x, GEAR.y); y.rotate(GEAR.a); y.drawImage(a, -GEAR.cx, -GEAR.cy); return gearPic = c;
}
const GEAR = { cx: 43.5, cy: 24.6, x: 69.8, y: 35, a: 0.05 };   // the point between the eyes in the scuba head and in the shocked picture, and the turn
function drawHud() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * (window.KSOFT2D ? 0.75 : 1); drawHud0(dpr); hx.setTransform(dpr, 0, 0, dpr, 0, 0);   // the popups after this draw in plain pixels
}
function drawHud0(dpr) {
  const cw = hudc.clientWidth, ch = hudc.clientHeight, US = uiScale(cw, ch), W = cw / US, H = ch / US;
  if (hudc.width !== Math.floor(cw * dpr) || hudc.height !== Math.floor(ch * dpr)) { hudc.width = Math.floor(cw * dpr); hudc.height = Math.floor(ch * dpr); }
  hx.setTransform(dpr, 0, 0, dpr, 0, 0); hx.clearRect(0, 0, cw, ch); hx.setTransform(dpr * US, 0, 0, dpr * US, 0, 0);
  if (!G.ready || !S) return;
  galBanner(W, H); tekPopup(W, H); const edge = edges();
  const gs = Math.max(120, Math.min(190, Math.min(W, H) * 0.3));
  // size gauge (FUN_00031568): the green back gear (GiSIZEB) and the rainbow front gear (GiSIZEF) are both scaled from the screen corner by s = 0.3 + 0.7 * min(1.5, (diameter - start) / (goal - start)), and pulse against each other:
  // back * (1 + 0.05 sin a), front * (1 - 0.05 sin a), where a steps by 45 degrees every 3 frames (24 frame cycle). Which of the two takes the plus sign is a guess (the back one is drawn first); gs is the full size
  const prog = MODE === 'exact' ? 0 : Math.min(1.5, (S.diam - S.startDiam) / Math.max(S.goal - S.startDiam, 1e-6)), gsc = 0.3 + 0.7 * prog, pul = 0.05 * Math.sin(Math.PI / 4 * (Math.floor(hudN / 3) + 1));
  hx.save(); hx.globalAlpha = 0.78;   // the gauge is a little see-through and sits behind the other HUD text
  if (UI.SIZEB && MODE !== 'exact') { const w = gs * gsc * (1 + pul); hx.drawImage(UI.SIZEB, 0, 0, w, w); }
  if (UI.SIZEF && MODE !== 'exact') { const w = gs * gsc * (1 - pul); hx.drawImage(UI.SIZEF, 0, 0, w, w); }
  hx.restore(); tekHud(W, H, gs); pacMap(W, H, gs);
  // size number
  const nh = gs * 0.26; if (MODE !== 'exact') { const n = MODE === 'extra' && EXG === 1 && OPT.pachud ? String(pacRemain()) : fmtDiamHud(S.diam); stamp('size', n, edge.l, gs * 0.64 - 8, nh * 9 + 20, nh + 16, () => { hx.shadowColor = '#000a'; hx.shadowBlur = 4; drawNum(n, 10, 8, nh, 'NUMW'); }); }   // Exact Size: the size is the puzzle, so it is not shown
  // goal marker text
  { const gf = Math.round(gs * 0.078), l1 = MODE === 'extra' ? exHud() : !OPT.modetext ? '' : MODE === 'exact' || MODE === 'story' ? tr('Goal') + ': ' + (MODE === 'story' && S.targetLabel ? S.targetLabel : fmtDiam(S.goal)) : modeTxt(), l2 = MODE !== 'extra' && OPT.modetext ? tr('Objects') + ': ' + S.picked : '';   // the counter is back, under the goal
    if (l1 || l2) stamp('goal', l1 + '|' + l2, edge.l, gs * 0.64 + (MODE === 'exact' ? gf : nh + gf * 1.25) - gf * 1.5, Math.min(W, gf * 34), gf * 3.4, () => { hx.fillStyle = '#fff'; hx.font = `${gf}px KRound, "Arial Rounded MT Bold", system-ui, sans-serif`; hx.shadowColor = '#000'; hx.shadowBlur = 3; hx.fillText(l1, 12, gf * 1.5); if (l2) hx.fillText(l2, 12, gf * 2.8); }); }
  // timer, as in the original: the white digit is the minutes left rounded up, 03 for the first minute of a 3 minute stage, read from the Pac-Man and John's Room Time Attack videos): minutes left in white beside a clock whose needle sweeps once a minute. The last minute turns red and counts seconds
  const inf = !isFinite(S.timeLimit), el = tFrame() / KSim.FPS, left = inf ? el : Math.max(0, S.timeLimit - el), ts = Math.max(64, Math.min(96, Math.min(W, H) * 0.16)), tx = W - ts - 12 - edge.r, ty = 12 + edge.t;
  const lastMin = !inf && left <= 60, face = lastMin ? UI.TIMERH : UI.TIMER;
  const showTimer = MODE !== 'exact' && MODE !== 'eternal' && !(MODE === 'extra' && EXG === 3);   // no clock in Exact Size and Eternal
  if (face && showTimer) hx.drawImage(face, tx, ty, ts, ts);
  if (showTimer && UI.HAND) { const a = clockTurn(el, left, S.timeLimit, OPT.bkclock) * Math.PI * 2, k = ts / 128; hx.save(); hx.translate(tx + ts / 2, ty + ts / 2); hx.rotate(a); hx.drawImage(UI.HAND, 0, 0, 24, 76, -12 * k, -63 * k, 24 * k, 76 * k); hx.restore(); }   // GiHAND is the clock's needle, at the size of the face, turned about its round end (checked against the Big City and City Square videos)
  if (showTimer) { const n = clockDigit(left, OPT.bkclock, el), str = String(Math.min(99, n)).padStart(2, '0'), sh = lastMin ? 'NUMO' : 'NUMW', nh2 = ts * 0.46;
    hx.save(); hx.globalAlpha = 0; const w = drawNum(str, 0, 0, nh2, sh); hx.restore();
    stamp('time', str + sh, tx - w - 16, ty + ts * 0.08 - 8, w + 16, nh2 + 16, () => { hx.shadowColor = '#0008'; hx.shadowBlur = 3; drawNum(str, 8, 8, nh2, sh); }); }
  // last thing picked up: round tag with the object drawn in it and its name under it (the object is drawn in the 3D picture, drawPick)
  if (lastPick && UI.MONO) {
    const { L, ms, mx, my, r } = monoAt(W, H);
    pickDots(mx + ms / 2, my + ms / 2, ms * 0.5, W, H);
    hx.drawImage(UI.MONO, mx, my, ms, ms);
    hx.save(); hx.beginPath(); hx.arc(mx + ms / 2, my + ms / 2, r, 0, Math.PI * 2); hx.globalCompositeOperation = 'destination-out'; hx.fill(); hx.restore();   // the object itself is in the 3D picture behind (drawPick)
    { const f = Math.round(ms * 0.19), w = Math.min(W, ms * 5); stamp('pick', lastPick.label + L, L ? edge.l : W - w - edge.r, my + ms + ms * 0.2 - f * 1.4, w, f * 2.2, () => { hx.font = `bold ${f}px system-ui, sans-serif`; hx.textAlign = L ? 'left' : 'right'; hx.fillStyle = '#fff'; hx.shadowColor = '#000'; hx.shadowBlur = 4; hx.fillText(lastPick.label, L ? 8 : w - 8, f * 1.4); }); }
  }
  // prince in the bottom right corner over the earth, like the original (GiOUJI frames: walk cycle, idle, running when dashing or braking)
  if (UI.EARTH && UI.OUJI) {
    const es = Math.max(120, Math.min(260, H * 0.3)); hx.drawImage(UI.EARTH, 32, 26, 126, 132, W - es * 126 / 132, H - es, es * 126 / 132, es);   // the picture's own edges sit on the screen corner
    const fr = [[0, 1, 2, 3], OPT.idle_off ? [0, 0, 0, 0] : [4, 5, 6, 5], [8, 9, 10, 9], [7, 11, 7, 11]][ouji.hs][ouji.hf], ph = es * 0.66;   // walk, idle, dash or brake: ouji.hs and hf are stepped in princeAnim
    // the whole 60 x 80 cell of the sheet (table 0x8785c: x 1 + 61 col, y 0, 82, 163), so the frames sit on each other like in the original
    const rw = ph * 96 / 152, uk = rw / 96, ux = W - rw - es * 0.04 - 22 * uk, uy = H - ph - es * 0.02 - 12 * uk, fc = fr & 3, fw = fr >> 2;
    const shock = lost && !OPT.classic && UI.OUJI2;   // a failed run: the shocked picture. The original has it beside the crying ones (table 0x879b8) and never shows it, so Classic does not either
    if (shock) { hx.drawImage(UI.OUJI2, 2, 350, 120, 160, ux, uy, 120 * uk, 160 * uk); if (gearOn()) hx.drawImage(shockGear(), ux, uy, 120 * uk, 160 * uk); }
    else hx.drawImage(S.dashCool > 0 && UI.OUJINS ? UI.OUJINS : UI.OUJI, 2 + 122 * fc, [0, 164, 326][fw], 120, 160, ux, uy, 120 * uk, 160 * uk);
    if (!shock && S.dashCool > 0 && UI.OUJIPUFF && !OFF('puff')) {   // while the dash is forbidden the tired prince breathes out a puff with a tired face (picture by Nonny): it drifts up and left from his head, grows and fades, once every 1.2 s
      // each puff leaves the head in a new random direction, kept on the upper half so it stays on the screen and off his face
      const k = rw / 96, px = W - rw - es * 0.04, py = H - ph - es * 0.02, pn = Math.floor(performance.now() / 1200), t = (performance.now() % 1200) / 1200, h = Math.sin(pn * 127.1 + 3.7) * 43758.5453, a = Math.PI * (0.3 + 0.75 * (h - Math.floor(h)));
      const pw = 56 * k * (0.55 + 0.3 * t), pH = 75 * k * (0.55 + 0.3 * t), d = rw * (0.5 + 0.22 * t), hcx = px + rw * 0.5 + Math.cos(a) * d, hcy = py + ph * 0.24 - Math.sin(a) * d;
      hx.save(); hx.shadowColor = '#5a3a1099'; hx.shadowBlur = Math.max(2, rw * 0.05); hx.globalAlpha = 0.92 * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8); hx.drawImage(UI.OUJIPUFF, Math.min(W - pw, hcx - pw / 2), hcy - pH / 2, pw, pH); hx.restore();
    }
    if (!shock && gearOn() && UI.OUJI2) { const lean = !OPT.classic && fc === 3 && fw, [sx, sy] = OPT.classic ? [24, 10] : SCUBA[fr]; hx.drawImage(UI.OUJI2, 2 + 72 * (lean ? fw - 1 : fc), 2 + 72 * (lean ? 3 : fw), 70, 70, ux + sx * uk, uy + sy * uk, 70 * uk, 70 * uk); }   // in water: the scuba head (GiOUJI2, cells at 1 + 36 col, 1 + 36 row, table 0x878ac), always 12 right and 5 down of the cell (0x33d58). That is up to 5 pixels off, and leaning he has none: outside Classic each head sits where it fits his own, and the two leaning heads of the sheet are used
  }
  // touch stick: drawn where it is held, and parked at the lower left on touch screens while idle
  { const p = pads.S, coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches && !(document.body.classList.contains('noscreen') && !OPT.keeptouch); if (p || coarse) { const ps = 150, bx = p ? p.ox : ps * 0.75 + 14 + KSafe.l, by = p ? p.oy : ch - ps * 0.75 - 18;
    hx.save(); hx.scale(1 / US, 1 / US); hx.globalAlpha = p ? 0.9 : 0.5; if (UI.PAD) { const rs = ps * 110 / 128; hx.drawImage(UI.PAD, 0, 0, 110, 110, bx - rs / 2, by - rs / 2, rs, rs); }   // the ring fills 110 of the picture's 128 pixels
    let kx = 0, ky = 0; if (p) { kx = p.x - p.ox; ky = p.y - p.oy; const R0 = (qs.get('ctl') === 'stick' || qs.get('ctl') === 'tank') ? PAD_R : padR() * 2, m = Math.hypot(kx, ky); if (m > R0) { kx *= R0 / m; ky *= R0 / m; } kx *= 0.6; ky *= 0.6; }
    if (UI.PADC) hx.drawImage(UI.PADC, bx + kx - 32, by + ky - 32, 64, 64); hx.restore(); } }
}
G.setToast = t => { toast = t; };   // test hook
// The in-game banner (FUN_00034418): 30 frames fade in (1/30 per frame), then the dialog engine types the text at one character per frame (FUN_0003fa9c state 5) and, with the end marker set, finishes on the next frame (state 6 to 7), then 30 frames fade out. No fixed hold: 60 + characters + 2 frames.
const TOASTX = 57;   // frames before the text starts
const bannerToast = text => { const n = TOASTX + Math.ceil(text.length * 2) + 72; return { t: n, t0: n, face: true, text }; };
let warp = null, toast = null, resShown = false, dlgRes = null, failSnd = false, failN = 0;

// Easy: after the score the King adds that it was too easy. Wording: We and Us in English, nous and vous in French, wir and du in German, nos and tu in Spanish, the singular the Italian King uses, and the katakana of the Japanese one. Two versions for each, never the same one twice in a row
const EASYTXT = {"en": {"story": [["But wait, Prince.\nWas that not a little easy?", "An extra minute, endless dashing...\nWe could do that in Our sleep.\nWe HAVE done that in Our sleep.", "Try it without all the help.\nWe dare you. Royally."], ["Look at you. Not even out of breath.\nHow suspicious.", "When We were young, everything\nfell off Our katamari. Everything!\nIt built character.", "You might like some character too.\nIt is in the other modes."]], "timeattack": [["Big? Yes, yes, very big.\nBut you had a whole extra minute.", "Do you know what We can do\nin a minute? A moon.\nWe can make a moon.", "Next time, leave Easy\nto the little cousins, Prince."], ["Nothing fell off. Nothing at all!\nIs it glue? Did you use glue?", "It was too easy, that is what it was.\nThe katamari looks bored.", "Give it a challenge, Prince.\nIt is asking nicely."]], "extra": [["What a score! How easy you made it look!\nBecause it was. Easy, We mean.", "Come back in another mode\nand impress Us properly."], ["We are clapping, do you see?\nClap. Clap.\nThat was the Easy clap.", "The big applause is kept\nin another mode, Prince."]]}, "fr": {"story": [["Mais attendez, Prince.\nN'était-ce pas un peu facile ?", "Une minute de plus, un sprint sans fin...\nNous le ferions en dormant.\nNous l'AVONS fait en dormant.", "Essayez donc sans toute cette aide.\nNous vous mettons au défi. Royalement."], ["Regardez-vous. Même pas essoufflé.\nC'est louche.", "Quand nous étions jeune, tout tombait\nde notre katamari. Tout !\nÇa forge le caractère.", "Un peu de caractère vous irait bien.\nIl y en a dans les autres modes."]], "timeattack": [["Gros ? Oui, oui, très gros.\nMais vous aviez une minute de plus.", "Savez-vous ce que nous faisons\nen une minute ? Une lune.\nNous faisons une lune.", "La prochaine fois, laissez le mode\nFacile aux petits cousins, Prince."], ["Rien n'est tombé. Rien du tout !\nC'est de la colle ? Avouez !", "C'était trop facile, voilà tout.\nLe katamari a l'air de s'ennuyer.", "Offrez-lui un défi, Prince.\nIl le demande gentiment."]], "extra": [["Quel score ! Ça avait l'air si facile !\nParce que ça l'était.", "Revenez dans un autre mode\net là, impressionnez-nous."], ["Nous applaudissons, vous voyez ?\nClap. Clap.\nC'était pour le mode Facile.", "Les vrais applaudissements\nsont dans un autre mode, Prince."]]}, "de": {"story": [["Aber warte, Prinz.\nWar das nicht etwas leicht?", "Eine Minute extra, endlos sprinten ...\nDas könnten wir im Schlaf.\nWir HABEN das schon im Schlaf gemacht.", "Versuch es ohne die ganze Hilfe.\nWir fordern dich heraus. Königlich."], ["Sieh dich an. Nicht mal außer Atem.\nSehr verdächtig.", "Als wir jung waren, fiel uns alles\nvom Katamari. Alles!\nDas formt den Charakter.", "Etwas Charakter täte dir auch gut.\nDen gibt es in den anderen Modi."]], "timeattack": [["Groß? Ja, ja, sehr groß.\nAber du hattest eine ganze Minute mehr.", "Weißt du, was wir in einer Minute\nschaffen? Einen Mond.\nWir machen einen Mond.", "Überlass Leicht nächstes Mal\nden kleinen Cousins, Prinz."], ["Nichts ist abgefallen. Gar nichts!\nIst das Kleber? Hast du geklebt?", "Es war zu leicht, das war es.\nDer Katamari wirkt gelangweilt.", "Gib ihm eine Herausforderung, Prinz.\nEr bittet höflich darum."]], "extra": [["Was für Punkte! Das sah so leicht aus!\nWeil es leicht war.", "Komm in einem anderen Modus wieder\nund beeindrucke uns richtig."], ["Wir klatschen, siehst du?\nKlatsch. Klatsch.\nDas war der Leicht-Applaus.", "Den großen Applaus gibt es\nin einem anderen Modus, Prinz."]]}, "it": {"story": [["Aspetta un attimo, Principe.\nNon era un po' facile?", "Un minuto in più, scatti infiniti...\nLo farei anche dormendo.\nL'HO fatto, dormendo.", "Provaci senza tutto questo aiuto.\nTi sfido. Regalmente."], ["Guardati. Nemmeno il fiatone.\nMolto sospetto.", "Quando ero giovane, dalla mia\nkatamari cadeva tutto. Tutto!\nForma il carattere.", "Un po' di carattere serve anche a te.\nSi trova nelle altre modalità."]], "timeattack": [["Grande? Sì, sì, molto grande.\nMa avevi un minuto intero in più.", "Sai cosa faccio io in un minuto?\nUna luna.\nFaccio una luna.", "La prossima volta lascia Facile\nai cuginetti, Principe."], ["Non è caduto niente. Niente!\nÈ colla? Hai usato la colla?", "Era troppo facile, ecco cos'era.\nLa katamari sembra annoiata.", "Dalle una sfida, Principe.\nTe lo chiede per favore."]], "extra": [["Che punteggio! Sembrava così facile!\nPerché lo era.", "Torna in un'altra modalità\ne stupiscimi sul serio."], ["Sto applaudendo, vedi?\nClap. Clap.\nEra l'applauso per Facile.", "Quello grande lo tengo\nper un'altra modalità, Principe."]]}, "es": {"story": [["Pero espera, Príncipe.\n¿No ha sido un poco fácil?", "Un minuto más, correr sin parar...\nEso lo hacemos dormidos.\nLo HEMOS hecho dormidos.", "Prueba sin tanta ayuda.\nTe retamos. Majestuosamente."], ["Mírate. Ni siquiera estás cansado.\nQué sospechoso.", "Cuando éramos jóvenes, se nos caía\ntodo del katamari. ¡Todo!\nEso forja el carácter.", "A ti también te vendría bien.\nEstá en los otros modos."]], "timeattack": [["¿Grande? Sí, sí, muy grande.\nPero tenías un minuto entero de más.", "¿Sabes qué hacemos en un minuto?\nUna luna.\nHacemos una luna.", "La próxima vez, deja el modo Fácil\na los primitos, Príncipe."], ["No se cayó nada. ¡Nada de nada!\n¿Es pegamento? ¿Usaste pegamento?", "Fue demasiado fácil, eso es.\nEl katamari parece aburrido.", "Dale un reto, Príncipe.\nTe lo pide por favor."]], "extra": [["¡Qué puntaje! ¡Parecía tan fácil!\nPorque lo era.", "Vuelve en otro modo\ne impresiónanos de verdad."], ["Estamos aplaudiendo, ¿lo ves?\nPlas. Plas.\nEse era el aplauso del modo Fácil.", "El grande lo guardamos\npara otro modo, Príncipe."]]}, "ja": {"story": [["チョット待ッテ、王子。\n今ノ、カンタンスギナイ？", "1分オマケデ、ダッシュシ放題…\n王様ナラ寝テテモデキマス。\nトイウカ、寝テヤリマシタ。", "次ハオ助ケナシデ、ヤッテミヨ。\n王様カラノ、ロイヤルナ挑戦デス。"], ["アレ、息モ切レテナイネ。\nアヤシイナァ。", "王様ノ若イコロハ、塊カラ\nナンデモポロポロ落チマシタ。\nソレデ強クナッタノデス。", "王子モ、強クナッテミル？\n他ノ難易度デ待ッテマス。"]], "timeattack": [["デカイ？ウン、デカイヨ。\nデモ、1分モオマケシタモンネ。", "1分アッタラ、王様ナニスルト思ウ？\n月デス。\n月、作レチャイマス。", "次ハ「カンタン」ナンテ\nイトコタチニ譲リナサイ、王子。"], ["ナンニモ落チナカッタネ。ナンニモ！\nノリ？ノリデ貼ッタノ？", "カンタンスギタノデス。\n塊モ、タイクツソウデス。", "モット難シイコト、シテヨ、王子。\n塊カラノオ願イデス。"]], "extra": [["スゴイ点数！カンタンソウダッタネ！\nダッテ、カンタンダモンネ。", "他ノ難易度デ、王様ヲ\nチャントビックリサセテミヨ。"], ["王様、拍手シテマス。見エル？\nパチ。パチ。\n今ノハ「カンタン」用ノ拍手デス。", "大キナ拍手ハ、他ノ難易度ニ\nトッテアリマス、王子。"]]}};
let easyLast = -1;
function easyLines() {
  if (presetNow() !== 'easy' || !S.won) return null; const t = ((window.KKo && KText.lang === 'ko' ? KKo.easy : EASYTXT[(window.KText && KText.lang) || 'en']) || EASYTXT.en)[MODE]; if (!t) return null;
  easyLast = easyLast < 0 ? Math.floor(Math.random() * t.length) : (easyLast + 1) % t.length; return t[easyLast];
}
// The result card appears with all its pictures at once. Until they are unpacked it stays invisible over black (not opacity 0: some browsers then leave them packed)
function resIn() {
  const b = $('rbox'), two = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); $('res').style.display = 'block'; if (!(window.KData && KData.pics) || typeof requestAnimationFrame !== 'function') return Promise.resolve();
  b.style.opacity = '.001'; return Promise.race([Promise.resolve().then(() => KData.pics($('res'))).then(two), new Promise(r => setTimeout(r, 3000))]).catch(() => { }).then(() => { b.style.opacity = ''; });
}
// End of a run: the King comments in his own words (STRING.dat). The rules below are the original's own (FUN_00041520)
function showResult() {
  resShown = true; $('bStop').style.display = 'none'; const KT = window.KText; if (!KT) return; saveRecord(); saveAlbum();
  const elapsed = S.frame / KSim.FPS, v = { goal: S.targetLabel || '', time: KT.fmtTime(elapsed), size: fmtDiam(S.diam) }, mm = Math.floor(S.diam * 10 + 1e-6), mis = play.mis, par = (mis.time_limit_n || [])[0];
  let names;
  if (MODE === 'story') names = S.won ? [PACK === 2 && LOCAL === 0 ? '=STORY_RES002' : 'STORY_RES01', elapsed > par ? 'STORY_RES02' : 'STORY_RES03'] : ['STORY_FAIL'];   // caught it: the King tells the time, then judges it against the par time (TIME_LIMIT_1[0])
  else if (MODE === 'exact') { const e = exactErr(); names = [e === 0 ? 'SIZE_RES03' : e > mis.exact_tol_mm ? 'SIZE_RES02' : 'SIZE_RES01']; v.size = fmtDiam(e === 0 ? endDiam() : e <= mis.exact_tol_mm ? S.diam : S.goal); }   // [SIZE] is the player's size in SIZE_RES03 and the target in SIZE_RES02 ("to make the katamari [SIZE]"); spot on / outside the tolerance / inside it (MISSION_DATA_EXT) / outside the tolerance / inside it (MISSION_DATA_EXT)
  else if (MODE === 'eternal') names = ['ETER_RES'];
  else if (MODE === 'extra') { v.score = EX.score + ptUnit(); names = ['EXTRA_RES0' + (EX.score < EXG_T[EXG][0] ? 1 : EX.score < EXG_T[EXG][1] ? 2 : EX.score < EXG_T[EXG][2] ? 3 : 4)]; }   // FUN_00041520, selectedMiniGame 1/2: <2000, <5500, <10000, more; 3: <15000, <50000, <90000, more
  else names = ['TIME_RES01', mm < mis.ta_goal_mm ? 'TIME_RES02' : 'TIME_RES03'];   // time attack: under the stage's size threshold or not
  { const e = easyLines(); if (e) names.push(e); }
  const said = kinDone;   // the goodbye and the Royal Rainbow were already shown inside the stage
  if (S.won && !said) names.unshift({ story: 'STORY_END', timeattack: 'TIME_END', exact: 'SIZE_END', eternal: 'ETER_END', extra: 'TIME_END' }[MODE], 'END_COM');   // the success path (FUN_00033544 > FUN_00033620) plays the mode's own two-line goodbye, then END_COM ("Royal Rainbow!", FUN_0004014c right after the goodbye) before the result; the failure path (FUN_0003342c) goes straight to STORY_FAIL
  const endN = S.won && !said ? KT.pages([names[0], names[1]], v).length : 0, pages = KT.pages(names, v);
  const fPage = [].concat(...names.map(n => Array.isArray(n) ? n : KT.group(n))).map(t => /(^|\n)F[1-9]/.test(t)); let res01 = false;   // the F1 line marker sets the dialog's value at +0x18; the result scene plays res_01 once, the first time that value is non-zero (FUN_000419c8)
  const shown = resIn(); $('rRetry').style.display = $('rMenu').style.display = 'none';
  { const sc = $('rScore'), ln = []; if (MODE === 'extra') { ln.push(EX.score + ptUnit()); if (EXG !== 3) ln.push(KT.fmtTime(tFrame() / KSim.FPS)); if (EXG !== 1) ln.push(fmtDiam(endDiam())); ln.push(String(S.picked)); } else { if (MODE === 'story') ln.push(KT.fmtTime(elapsed)); ln.push(fmtDiam(endDiam())); if (MODE === 'exact') ln.push('(' + fmtDiam(S.goal) + ')'); ln.push(String(S.picked)); }   // the final score on the result screen: size, time, and the object total below it. Extra stages: score, time (not in Galaga), size (not in Pac-Man), and objects, read from the three videos
    sc.textContent = ''; for (const t of ln) { const d = document.createElement('div'); d.textContent = t; sc.appendChild(d); } sc.style.display = 'none'; }
  resLook(!S.won ? 'bad' : MODE === 'extra' ? 'extra' : 'win');
  const done = () => { $('rRetry').textContent = tr('Retry'); $('rRetry').style.display = $('rMenu').style.display = 'block'; };
  if (dlgRes) dlgRes.stop(); dlgRes = null; const talkNow = () => { if (!resShown) return; $('rDlg').style.visibility = ''; dlgRes = KT.dialog($('rDlg'), pages, done, i => { if (fPage[i] && !res01) { res01 = true; KSnd.se('KD_SE_res_01'); } if (S.won && (fPage[i] || !fPage.includes(true) || i === pages.length - 1 || (MODE === 'extra' && i >= endN))) $('rScore').style.display = 'block';   /* no numbers on Game Over, as in the original (video TZwm489i73g) */ if (S.won && i === endN) { if (!said) KSnd.se('KD_SE_res_00'); setTimeout(() => { if (resShown) KSnd.bgm('KD_BGM_04'); }, said ? 0 : 2600); } }); }; if (S.won) shown.then(talkNow); else setTimeout(talkNow, 600);   // success: res_00 once the end dialog is over
  $('res').onclick = e => { if (dlgRes && !$('rDlg').contains(e.target) && !e.target.closest('button') && $('rRetry').style.display !== 'block') dlgRes.next(); };   // a tap anywhere goes on
  failSnd = !S.won;   // over_01 now, then the thunder of badStart, with the flash
}
$('rRetry').onclick = () => { failSnd = false; restartUI(); }; $('rMenu').onclick = () => { failSnd = false; location.href = 'menu.html?screen=stage&pack=' + PACK + '&mode=' + MODE0; };
if (window.KText) { KText.fit($('rbox')); KText.fit($('kinbox')); }
function resPics(k) { $('rBg').style.backgroundImage = `url(ui/GAMEDT2x/${k === 'extra' ? 'GiEXRSLT' : 'GiRes00'}.png)`; $('rKing').style.backgroundImage = `url(ui/GAMEDT2x/${k === 'extra' ? 'GiEXRSOS' : 'GiRes01'}.png)`; }
// which picture the result card shows: 'win' and 'extra' are the original's own (videos of John's Room and Kuma), 'bad' is the scene of a failed run, 'old' the standing King for the Galaga hand-over
function resLook(k) {
  $('rOld').style.display = k === 'old' ? 'block' : 'none'; $('rNew').style.display = k === 'old' || k === 'bad' ? 'none' : 'block'; $('rBad').style.display = k === 'bad' ? 'block' : 'none'; if (k === 'bad') badStart();
  resPics(k); $('rMini').style.display = MODE === 'extra' && EXG !== 2 ? 'none' : 'block';
  $('rScore').style.top = k === 'extra' ? '107px' : '';
  $('rDlg').classList.toggle('badK', k === 'bad'); const d = $('rDlg').style; d.visibility = k === 'bad' ? 'hidden' : ''; d.left = k === 'old' || k === 'bad' ? '240px' : ''; d.top = k === 'old' ? '136px' : k === 'bad' ? '90px' : '';
}

// ---- the failed run (class at 0x35984 of the original: setup, 0x35bcc: a step, 0x35ea0: drawing; video TZwm489i73g): black, the King's face, the prince on his knees, rain. Every 1 to 5 s (the first after 2 s) a white flash with the King's body behind it, gone in 30 frames, and thunder.
// Places in the 480 x 320 picture, pictures twice that size. The rain is 50 lines in new random places each frame, from (x, y - 30) to (x - 20, y + 30)
let bad = null;
function badPics() { return window.KData && !UI.RBAD ? Promise.all([['RBAD', 'ui/GAMEDT2x/GiResBad.png'], ['RCRY', 'ui/GAMEDT2x/GiOUJI2.png']].map(([k, u]) => KData.img(u).then(async i => { if (i.decode) await i.decode().catch(() => { }); UI[k] = i; }).catch(() => { }))) : null; }
function badStart() {
  badPics(); bad = { a: 0, t: 2 * KSim.FPS, n: 0, f: 0, acc: 0, last: performance.now(), in: 0 };
  KSnd.se('KD_SE_over_01'); requestAnimationFrame(badLoop);
}
function badLoop(now) {
  if (!bad || !failSnd && bad.f > 2 || $('rBad').style.display === 'none') { bad = null; return; } requestAnimationFrame(badLoop);
  bad.acc = Math.min(bad.acc + (now - bad.last) / 1000 * KSim.FPS, 4); bad.last = now; if (bad.acc < 1) return;
  while (bad.acc >= 1) { bad.acc--; bad.f++; bad.in = Math.min(1, bad.in + 1 / 15); if (--bad.t < 0) { bad.a = 1; bad.t = KSim.FPS + Math.floor(Math.random() * 4 * KSim.FPS); KSnd.se(bad.n++ % 2 ? 'KD_SE_over_00_2' : 'KD_SE_over_00'); } else bad.a = Math.max(0, bad.a - 1 / 30); }
  const x = $('rBad').getContext('2d'), b = UI.RBAD, p = UI.RCRY, spr = (im, sx, sy, w, h, dx, dy, a) => { if (im && a > 0) { x.globalAlpha = a; x.drawImage(im, sx * 2, sy * 2, w * 2, h * 2, dx, dy, w, h); } };
  x.setTransform(2, 0, 0, 2, 0, 0); x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, 480, 320); x.globalAlpha = bad.a; x.fillStyle = '#fff'; x.fillRect(0, 0, 480, 320);
  spr(b, 1, 1, 240, 274, 120, 35, bad.a); spr(b, 1, 479, 480, 32, 0, 288, 1); spr(b, 241, 1, 49, 87, 210, 11, 1); spr(p, bad.f & 2 ? 184 : 123, 175, 60, 80, 210, 224, 1);
  x.globalAlpha = 0.6; x.strokeStyle = '#ccffff'; x.lineWidth = 0.5; x.beginPath(); for (let i = 0; i < 50; i++) { const u = Math.floor(Math.random() * 490), v = Math.floor(Math.random() * 350); x.moveTo(u, v - 30); x.lineTo(u - 20, v + 30); } x.stroke();
  if (bad.in < 1) { x.globalAlpha = 1 - bad.in; x.fillStyle = '#000'; x.fillRect(0, 0, 480, 320); } x.globalAlpha = 1;
}

// ---- the King inside the stage, from the original's John's Room Story and Kuma videos: his head on a purple flower comes up over the stage, a pale blue box types the text, and in Story the target turns on a card.
// After a win he says goodbye, the Royal Rainbow comes out of his mouth, takes the ball, and the screen fades to the result picture. Sizes are in the 480 x 320 picture, times in seconds, both read from the videos at 5 and 6 frames a second
// The King's flower: seven soft petals that swell in turn, and the whole thing turns 4 degrees a frame, one round in 3 seconds (measured frame by frame in the John's Room story video)
function kingBlob(x, cx, cy, t, flow) {
  if (flow <= 0) return; x.save(); x.globalAlpha = 0.92 * flow; x.translate(cx, cy); x.rotate(t * 2.13); x.beginPath(); const r0 = 50 * (0.45 + 0.55 * flow);
  for (let i = 0; i <= 84; i++) { const a = i / 84 * Math.PI * 2, r = r0 * (1 + 0.1 * Math.cos(7 * a - t * 2.2) + 0.035 * Math.sin(3 * a - t * 2.6)); x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } x.clip();
  if (UI.KFLOW) x.drawImage(UI.KFLOW, -58, -58, 116, 116); else { x.fillStyle = '#3b1450'; x.fillRect(-60, -60, 120, 120); } x.restore();
}
function kingFace(x, cx, y, a, open) { if (a > 0 && UI.KFACE) { x.save(); x.globalAlpha = a; x.drawImage(UI.KFACE, open ? 64 : 0, 0, 64, 118, cx - 19.2, y, 38.5, 71); x.restore(); } }   // the mouth only opens for the rainbow, it does not move while he talks (same video)
const KINGTALK = !!qs.get('king') && !!window.KText;   // the menu asks for it; a direct stage link starts at once
let kin = null, kinDone = false, kinDlg = null;
KSnd.quiet = () => !(window.KPad && KPad.state.connected) && (!G.ready || !!kin || resShown);   // no button for the sound here: the King’s talk and the results are tapped anyway (a gamepad’s buttons do not count for the browser)
const RBCOL = ['#ff0000', '#f7941d', '#ffe600', '#00ff00', '#0000ff', '#662d91', '#ff00ff'];
function kinOpen(o) { kin = Object.assign({ t: 0, ph: 'in', p: 0, flow: 0, face: 0, rb: 0, blk: 0 }, o); document.body.classList.add('kin'); $('kin').style.display = 'block'; $('kinDlg').style.display = $('kinTg').style.display = 'none'; touchDash = touchFlip = false; for (const k in keys) keys[k] = false; }
function kinClose() { if (kinDlg) { kinDlg.stop(); kinDlg = null; } kin = null; document.body.classList.remove('kin'); $('kin').style.display = 'none'; $('kinBlk').style.opacity = 0; }
function kinEnd() { const f = kin && kin.done; kinClose(); if (f) f(); }
function kinTalkOn() {
  $('kinDlg').style.display = 'flex'; if (kin.target) $('kinTg').style.display = 'block'; if (kinDlg) kinDlg.stop();
  kinDlg = KText.dialog($('kinDlg'), kin.pages, () => { kinDlg.stop(); kinDlg = null; $('kinDlg').style.display = $('kinTg').style.display = 'none'; kin.ph = kin.rainbow ? 'rain' : 'out'; kin.p = 0; }, null, kin.rbw);
}
// Skip at the end only skips the talk: the Royal Rainbow still comes. A second press ends that too
function kinSkipIt() { if (!kin) return; if (kin.rainbow && kin.ph !== 'rain') { if (kinDlg) { kinDlg.stop(); kinDlg = null; } $('kinDlg').style.display = $('kinTg').style.display = 'none'; kin.flow = kin.face = 1; kin.ph = 'rain'; kin.p = 0; }
  else if (kin.ph === 'in' || kin.ph === 'talk') { if (kinDlg) { kinDlg.stop(); kinDlg = null; } $('kinDlg').style.display = $('kinTg').style.display = 'none'; kin.f0 = kin.flow; kin.c0 = kin.face; kin.b0 = kin.blk; kin.ph = 'out'; kin.p = 0; }   // he still leaves the way he always does
  else kinEnd(); }
$('kinSkip').onclick = e => { e.stopPropagation(); kinSkipIt(); }; $('kin').onclick = e => { if (kin && kinDlg && e.target !== $('kinSkip') && !$('kinDlg').contains(e.target)) $('kinDlg').click(); };
function recOf() { try { return JSON.parse(localStorage.getItem('kam_rec') || '{}')[STAGE] || {}; } catch (e) { return {}; } }
function kinIntro() {
  const KT = KText, g = KT.group('START_GAME'), c = KT.group('START_COM'), tl = play.mis.time_limit_n || [], v = { goal: KT.group('TARGET_ID')[LOCAL] || S.targetLabel || '', size: fmtDiam(S.goal) }; let l;
  if (MODE === 'story') { v.time = KT.fmtTime(tl[2] || 300); l = [g[LOCAL]].concat(c.slice(0, 4)); }
  else if (MODE === 'exact') l = [g[LOCAL]].concat(c.slice(6, 8));
  else if (MODE === 'eternal') l = [g[LOCAL]].concat(c.slice(8, 10));
  else if (MODE === 'extra') { v.time = KT.fmtTime(tl[1] || 180); l = [g[6]].concat(EXG === 3 ? c.slice(10, 13) : c.slice(10, 14)); }
  else { v.time = KT.fmtTime((TRIAL ? tl[1] : tl[3]) || 240); l = [g[LOCAL], c[4], c[1], c[2], c[5]]; }   // which lines follow each other is a table in the binary, 0x8780c
  kinOpen({ pages: KT.pages([l.filter(Boolean)], v), target: MODE === 'story' ? S.info[play.mis.target] : null, dark: LOCAL > 0 && !(presetNow() !== 'classic' && (recOf().cleared || recOf().story)),   /* not dark any more once you have cleared the stage */   /* the first stage of a pack shows the object, the others only its black shape (story videos of stages 1 to 6) */ blk: 1, fadeIn: true });
}
function kinOutro() {
  const KT = KText, nm = { story: 'STORY_END', timeattack: 'TIME_END', exact: 'SIZE_END', eternal: 'ETER_END', extra: 'TIME_END' }[MODE], pages = KT.pages([nm, 'END_COM']);
  if (toast) { if (toast.news && toast.t0 - toast.t < TOASTX + toast.text.length * 2 + 30) pages.unshift(toast.text); toast = null; }   // news on the last object: he says it first in his goodbye, instead of being on the screen twice
  const raw = String(KT.group('END_COM')[0] || ''), a = raw.indexOf('#'), b = raw.indexOf('#', a + 1);
  $('bStop').style.display = 'none'; if (KSnd.preBgm) KSnd.preBgm(['KD_BGM_04']); kinOpen({ pages, rainbow: true, mini: true, rbw: a >= 0 && b > a ? { page: pages.length - 1, from: a, to: b - 1 } : null, done: () => { kinDone = true; showResult(); } });
}
function kinStep() {
  const k = kin, dt = paused ? 0 : Math.min(last_dt, 0.1); k.t += dt; k.p += dt; const cl = v => Math.max(0, Math.min(1, v));
  if (k.ph === 'in') { k.blk = k.fadeIn ? 1 - cl(k.p / 0.3) : 0; k.flow = cl((k.p - 0.15) / 0.45); k.face = cl((k.p - 0.55) / 0.5); if (k.p > 1.25) { k.ph = 'talk'; k.p = 0; kinTalkOn(); } }
  else if (k.ph === 'out') { k.flow = (k.f0 === undefined ? 1 : k.f0) * (1 - cl((k.p - 0.15) / 0.4)); k.face = (k.c0 === undefined ? 1 : k.c0) * (1 - cl(k.p / 0.35)); k.blk = (k.b0 || 0) * (1 - cl(k.p / 0.3)); if (k.p > 0.6) { kinEnd(); return; } }
  else if (k.ph === 'rain') {   // out in 1.0 s, back in 1.0 s, then black in 0.6 s
    if (!k.snd && k.p > 0.15) { k.snd = true; KSnd.se('KD_SE_res_00'); }
    k.rb = k.p < 0.15 ? 0 : k.p < 1.15 ? (k.p - 0.15) : k.p < 1.3 ? 1 : cl(1 - (k.p - 1.3) / 1.0); if (k.p > 1.15) k.gone = true; k.blk = cl((k.p - 2.4) / 0.6); if (k.p > 3.05) { kinEnd(); return; }
  }
  $('kinBlk').style.opacity = k.blk;
  const cv = $('kinCv'), x = cv.getContext('2d'); x.setTransform(2, 0, 0, 2, 0, 0); x.clearRect(0, 0, 480, 320);
  // While he explains the stage the head goes 10 up and down and the flower 5, one round in 36 frames; at the goodbye both stand still (measured frame by frame in the John's Room story video)
  const bob = k.rainbow || k.t < 0.55 ? 0 : Math.sin((k.t - 0.55) / 1.2 * Math.PI * 2), cx = 240, cy = 53 + 5 * bob, fy = 13.3 + 10 * bob;
  kingBlob(x, cx, cy, k.t, k.flow); kingFace(x, cx, fy, k.face, k.rb > 0);
  if (k.rb > 0) {   // the seven bands of GiRB_T from the mouth to past the lower edge, with the wavy soft end of the picture
    const ax = cx, ay = 67, len = 262 * k.rb, half = 0.96 * len; x.save();
    for (let i = 0; i < 7; i++) { const u0 = -1 + i * 2 / 7, u1 = u0 + 2 / 7, end = len * (1 - 0.05 * Math.sin((i + 0.5) * 1.9)); const gr = x.createLinearGradient(0, ay, 0, ay + end); gr.addColorStop(0, RBCOL[i]); gr.addColorStop(0.86, RBCOL[i]); gr.addColorStop(1, RBCOL[i] + '00');
      x.fillStyle = gr; x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax + u0 * half, ay + len * 1.05); x.lineTo(ax + u1 * half + 0.4, ay + len * 1.05); x.closePath(); x.fill(); } x.restore();
  }
}

// ---- dust kicked up by the ball (GiFx03, small soft puffs), and a picture over the ball when things fall off. Original sprites; the timing is a guess ----
const puffs = []; let bang = -9999, airT = 0;   // -9999: with 0 the star showed for the first 0.8 s of the page
function addPuff(x, y, z, vx, vy, vz, size, life) { if (puffs.length < 90) puffs.push({ p: [x, y, z], v: [vx, vy, vz], s: size, t0: performance.now(), life }); }
function burst(n) { const R = KSim.radius(S); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; addPuff(S.pos[0] + Math.cos(a) * R * 0.8, S.pos[1] - R * 0.9, S.pos[2] + Math.sin(a) * R * 0.8, Math.cos(a) * R * 1.2, R * 0.5 + Math.random() * R * 0.4, Math.sin(a) * R * 1.2, R * (0.35 + Math.random() * 0.25), 500 + Math.random() * 300); } }
function spawnDust(over) {
  if (!S || over) return; const R = KSim.radius(S), sp = S.speed, vmax = KSim.tableParams(S).speed;
  if (S.cw && S.cw.on) { airT = 0; return; }                              // wall climb: no landing puff
  if (!S.grounded) { airT++; return; }
  if (airT > 6) { burst(Math.min(14, 4 + airT / 3)); KSnd.se('KD_SE_game_07'); } airT = 0;   // landing after a fall or a ramp. The engine sets LandingSe when the fly time reaches 0.1 of 70 frames, i.e. 7 frames, and plays id 0x0d = game_07
  if (sp < vmax * 0.5) return;
  const k = Math.min(1, (sp / vmax - 0.5) / 1.2) * (S.dash ? 1.6 : 0.8); if (Math.random() > k) return;
  const dx = S.v[0] / sp, dz = S.v[1] / sp, side = (Math.random() - 0.5) * R;
  addPuff(S.pos[0] - dx * R * 0.7 - dz * side, S.pos[1] - R * 0.95, S.pos[2] - dz * R * 0.7 + dx * side, -dx * sp * 8 + (Math.random() - 0.5) * R, R * 0.35, -dz * sp * 8 + (Math.random() - 0.5) * R, R * (0.25 + Math.random() * 0.2), 450 + Math.random() * 300);
}
function projPt(x, y, z) { const m = G.vp; if (!m) return null; const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 0.05) return null; return { x: (m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5, y: 0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5, w }; }
function drawPuffs(W, H, now) {
  if (!UI.FX3 || OFF('puffs') || rlook.in) return; const bp = projPt(S.pos[0], S.pos[1], S.pos[2]), bw = bp && bp.w;
  for (let i = puffs.length - 1; i >= 0; i--) {
    const q = puffs[i], age = now - q.t0; if (age >= q.life) { puffs.splice(i, 1); continue; }
    const dt = last_dt || 0.016; q.v[1] -= 0.5 * dt * KSim.radius(S) * 4; for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt; { const f = Math.pow(0.96, dt * 60); q.v[0] *= f; q.v[2] *= f; }
    const f = age / q.life, a = projPt(q.p[0], q.p[1], q.p[2]), b = projPt(q.p[0], q.p[1] + q.s * (1 + f), q.p[2]); if (!a || !b) continue;
    const sz = Math.abs(b.y - a.y) * H * 1.3, near = bw ? Math.min(1, (a.w / bw - 0.4) / 0.3) : 1; if (sz < 1 || near <= 0) continue;   // a puff that passes the camera covered the whole screen for a frame: it fades out on the way to the camera
    hx.save(); hx.globalAlpha = 0.55 * (1 - f) * Math.min(1, f * 8) * near; hx.drawImage(UI.FX3, 0, 0, 32, 32, a.x * W - sz / 2, a.y * H - sz / 2, sz, sz); hx.restore();
  }
}
// a crash that shakes things off: a star (picture by Nonny)
function drawBang(W, H, now) {
  const age = now - bang, im = UI.CRASH; if (!im || age > 800 || rlook.in) return; const sc = G.ballScr; if (!sc) return;
  const k = Math.min(1, age / 200), pop = 0.08 + 1.17 * k * (2 - k), fade = age > 350 ? 1 - (age - 350) / 450 : 1, h = H * sc.k * 0.2 * pop, w = h * im.width / im.height;   // it starts tiny, grows fast, and fades away
  hx.save(); hx.globalAlpha = fade; hx.drawImage(im, sc.x * W - w / 2, (sc.y - sc.r - sc.k * 0.13) * H - h / 2, w, h); hx.restore();
}
// ---- effects on the 2D layer: speed lines while dashing (GiFx01), a ring when something sticks (GiFx02). Original sprites; the timing is a guess ----
let fxDash = 0;
function drawFx() {
  const sc = G.ballScr, W = hudc.clientWidth, H = hudc.clientHeight, now = performance.now(), over = S.won || lost;
  fxDash = (S.dash && !over && S.speed > 0.1) ? Math.min(1, fxDash + 0.12) : Math.max(0, fxDash - 0.08);
  if (fxDash > 0 && UI.FX1 && qs.get('lines') === '1') {   // off by default, the original shows no lines on dash; ?lines=1 shows them
    hx.save(); hx.globalAlpha = 0.5 * fxDash;
    for (let k = 0; k < 16; k++) {
      const side = k % 2 ? 1 : -1, spread = ((k * 0.6180339) % 1) * 0.26, x = 0.5 + side * (0.26 + spread) , ph = ((now / 260 + k * 0.37) % 1), y = ph * 1.3 - 0.15, len = H * (0.22 + 0.1 * ((k * 0.37) % 1));
      hx.drawImage(UI.FX1, 0, 0, 32, 32, x * W - W * 0.01, y * H - len / 2, W * 0.02, len);
    }
    hx.restore();
  }
  drawPuffs(W, H, now); drawBang(W, H, now);
}
let hudT = 0, hudPick = null;
function hud() {
  const t = performance.now(); if (t - hudT < (pads.S || t - pickT1 < 1000 ? 13 : 29) && lastPick === hudPick && !toast && !warp && !kin && !S.won && !lost) return; hudT = t; hudPick = lastPick;   // 30 times a second, like the game itself; 60 while a finger steers or the dotted line is there
  drawHud();
  if (S && G.ready) drawFx();
  if (!S) return;
  if (warp) drawWarp(); { const q = warp && warp.ph === 2 ? 'warpsay' : ''; if (q !== warpCls) { document.body.classList.toggle('warpsay', !!q); warpCls = q; } }
  if (toast) { drawToast(); toast.t -= last_dt * KSim.FPS; if (toast.t <= 0) toast = null; } else toastVoice(false);   // counted in game time, not per drawn frame, so a 120 Hz screen does not run it twice as fast
  if (warp && (S.won || lost)) { warp = null; if (KSnd.talk) KSnd.talk(false); }   // the run ended while the King was still sorry
  if (kin) kinStep(); else if ((S.won || lost) && !resShown) { if ((S.won || MODE === 'story') && KINGTALK && !kinDone) kinOutro();   /* a failed run gets the goodbye and the Royal Rainbow too (video TZwm489i73g) */ else showResult(); }
}

// Royal Warp (not in Classic; after Katamari Damacy REROLL): when the ball falls out of the map the screen goes dark, then the ball is back and the King says a line.
// The first two are the King's own Royal Warp lines, the rest and the translations are this port's
const WARPTXT = {
  en: [{ lines: ["Tada! That was the Royal Warp.", "The katamari just slipped right through.", "Many apologies. Good, good, and goodbye."] }, { lines: ["Sorry, We are sorry. What you saw was the Royal Warp.", "Slipped right through solid ground. That is so embarrassing.", "Carry on, Prince."] }, { lines: ["Whoops! There was a hole there.", "Who put a hole there? Was it Us?", "It was Us. Sorry, sorry. Roll on!"] }, { lines: ["Up, up, and there you are!", "The ground let go of you. How rude of it.", "We gave it a stern look. All better now."] }, { lines: ["Ta-da! Did you enjoy the ride?", "We meant to do that. Mostly.", "Fine, We did not. Off you go, Prince."] }, { lines: ["Nobody saw that. Did anybody see that?", "Falling off the Earth, honestly. So embarrassing.", "Let Us never speak of it. Bye-bye!"] }, { lines: ["Got you! Our reflexes are magnificent.", "The world has edges. We keep forgetting.", "Pardon Us. Now, roll, roll, roll!"] }, { lines: ["Oh, was that floor not finished?", "Our mistake. We got distracted by Our own reflection.", "So sorry. So handsome. Carry on."] }],
  fr: [{ lines: ["Tada ! C'était la téléportation royale.", "Le katamari est passé tout droit au travers.", "Mille excuses. Bien, bien, et au revoir."] }, { lines: ["Pardon, nous sommes désolé. C'était la téléportation royale.", "Passer à travers le sol, comme c'est gênant.", "Continuez, Prince."] }, { lines: ["Oups ! Il y avait un trou.", "Qui a mis un trou là ? Serait-ce nous ?", "C'était nous. Pardon, pardon. Roulez !"] }, { lines: ["Hop, hop, et vous voilà !", "Le sol vous a lâché. Quel malpoli.", "Nous l'avons regardé sévèrement. Tout va mieux."] }, { lines: ["Tada ! Le voyage vous a plu ?", "C'était voulu. Enfin, presque.", "Bon, non, pas du tout. Allez, filez, Prince."] }, { lines: ["Personne n'a rien vu. Quelqu'un a vu ?", "Tomber de la Terre, franchement. Quelle honte.", "N'en parlons plus jamais. Salut !"] }, { lines: ["Nous vous tenons ! Nos réflexes sont magnifiques.", "Le monde a des bords. Nous l'oublions toujours.", "Pardonnez-nous. Et maintenant, roulez, roulez !"] }, { lines: ["Oh, ce sol n'était pas terminé ?", "Notre faute. Nous admirions notre reflet.", "Vraiment désolé. Vraiment beau. Continuez."] }],
  de: [{ lines: ["Tada! Das war der Königliche Warp.", "Der Katamari ist einfach durchgerutscht.", "Tausendmal Verzeihung. Gut, gut, und auf Wiedersehen."] }, { lines: ["Verzeihung, es tut uns leid. Das war der Königliche Warp.", "Mitten durch den festen Boden. Wie peinlich.", "Mach weiter, Prinz."] }, { lines: ["Hoppla! Da war ein Loch.", "Wer hat da ein Loch gemacht? Etwa wir?", "Das waren wir. Verzeihung. Roll weiter!"] }, { lines: ["Hoch, hoch, und schon bist du da!", "Der Boden hat dich losgelassen. Wie unhöflich.", "Wir haben ihn streng angesehen. Alles wieder gut."] }, { lines: ["Tada! War die Reise schön?", "Das war Absicht. Größtenteils.", "Na gut, war es nicht. Ab mit dir, Prinz."] }, { lines: ["Das hat niemand gesehen. Oder etwa doch?", "Von der Erde fallen, also wirklich. Wie peinlich.", "Reden wir nie wieder davon. Tschüss!"] }, { lines: ["Hab dich! Unsere Reflexe sind prächtig.", "Die Welt hat Ränder. Das vergessen wir immer.", "Verzeih uns. Und jetzt roll, roll, roll!"] }, { lines: ["Oh, war der Boden noch nicht fertig?", "Unser Fehler. Wir haben unser Spiegelbild bewundert.", "Es tut uns so leid. Wir sind so schön. Mach weiter."] }],
  es: [{ lines: ["¡Tachán! Ese fue el teletransporte real.", "El katamari se coló de lado a lado.", "Mil disculpas. Bien, bien, y adiós."] }, { lines: ["Perdón, lo sentimos. Eso fue el teletransporte real.", "Atravesar el suelo firme. Qué vergüenza.", "Sigue, Príncipe."] }, { lines: ["¡Ups! Ahí había un agujero.", "¿Quién puso ahí un agujero? ¿Fuimos nosotros?", "Fuimos nosotros. Perdón, perdón. ¡A rodar!"] }, { lines: ["¡Arriba, arriba, y ya estás!", "El suelo te soltó. Qué maleducado.", "Lo miramos muy serios. Ya está mejor."] }, { lines: ["¡Tachán! ¿Te gustó el viaje?", "Fue a propósito. Más o menos.", "Bueno, no lo fue. Anda, vete, Príncipe."] }, { lines: ["Nadie vio eso. ¿Alguien vio eso?", "Caerse de la Tierra, de verdad. Qué vergüenza.", "No hablemos nunca más de ello. ¡Adiosito!"] }, { lines: ["¡Te tenemos! Nuestros reflejos son magníficos.", "El mundo tiene bordes. Siempre se nos olvida.", "Perdónanos. Y ahora, ¡a rodar, a rodar!"] }, { lines: ["Oh, ¿ese suelo no estaba terminado?", "Culpa nuestra. Mirábamos nuestro reflejo.", "Lo sentimos tanto. Somos tan guapos. Sigue."] }],
  it: [{ lines: ["Tadà! Quello era il teletrasporto reale.", "La katamari è passata dritta dall'altra parte.", "Mille scuse. Bene, bene, e arrivederci."] }, { lines: ["Scusa, mi dispiace. Quello era il teletrasporto reale.", "Passare attraverso il terreno solido. Che imbarazzo.", "Continua, Principe."] }, { lines: ["Ops! Lì c'era un buco.", "Chi ha messo lì un buco? Sono stato io?", "Sono stato io. Scusa, scusa. Rotola!"] }, { lines: ["Su, su, ed eccoti qua!", "Il terreno ti ha mollato. Che maleducato.", "L'ho guardato male. Ora va meglio."] }, { lines: ["Tadà! Ti è piaciuto il viaggio?", "L'ho fatto apposta. Più o meno.", "E va bene, no. Vai pure, Principe."] }, { lines: ["Nessuno ha visto niente. Vero?", "Cadere dalla Terra, davvero. Che imbarazzo.", "Non parliamone mai più. Ciao ciao!"] }, { lines: ["Preso! I miei riflessi sono magnifici.", "Il mondo ha dei bordi. Me ne scordo sempre.", "Perdonami. E adesso rotola, rotola!"] }, { lines: ["Oh, quel pavimento non era finito?", "Colpa mia. Ammiravo il mio riflesso.", "Mi dispiace tanto. Sono così bello. Continua."] }],
  ja: [{ lines: ["ジャジャーン！", "今ノガ、ロイヤルワープデス。", "塊、スルット抜ケチャイマシタ。", "ゴメンゴメン。ハイハイ、サヨウナラ。"] }, { lines: ["ゴメンネ、王様ゴメンネ。", "今ノガ、ロイヤルワープデス。", "固イ地面ヲスリ抜ケルナンテ、", "ハズカシイ！続ケテネ、王子。"] }, { lines: ["オット！穴、開イテマシタ。", "誰ガ開ケタノ？王様？", "王様デシタ。ゴメンゴメン。転ガセ！"] }, { lines: ["ヨイショ、ヨイショ、ハイ到着！", "地面ガ手ヲ離スナンテ、失礼デス。", "王様、ニランデオキマシタ。モウ大丈夫。"] }, { lines: ["ジャジャーン！旅ハ楽シカッタ？", "ワザトデス。ダイタイハ。", "ウソデス。ホラ行ケ、王子ヨ。"] }, { lines: ["誰モ見テナイヨネ？見テナイヨネ？", "地球カラ落チルナンテ、ハズカシイ。", "コノ話、モウオシマイ。バイバーイ！"] }, { lines: ["ツカマエタ！王様ノ反射神経、スゴーイ！", "世界ニハ端ガアルノデス。ツイ忘レマス。", "許シテネ。サア、転ガセ転ガセ！"] }, { lines: ["アレ、ソノ床、マダ未完成ダッタ？", "王様ノセイデス。鏡ニ見トレテマシタ。", "ゴメンネ。美シスギテ。続ケテネ。"] }],
};
let warpCls = '', warpLast = -1;   // Royal Warp picks one of the King lines at random, never the same one twice in a row
// The lines of a text at most maxW wide. Its own line ends stay when they all fit. Otherwise it runs on as one text, in as few lines as it needs, all about as long: no single word is left over.
// Breaks between words, and in Japanese between any two letters, but not before a closing mark
function wrapText(x, text, maxW) {
  const W = s => x.measureText(s).width, own = text.split('\n').map(l => l.trim()); if (own.every(l => W(l) <= maxW)) return own;
  const cjk = /[\u3000-\u9fff\uff00-\uffef]/, one = own.reduce((a, b) => a + (cjk.test(a.slice(-1)) || cjk.test(b[0]) ? '' : ' ') + b), tok = one.match(/[\u3000-\u9fff\uff00-\uffef][\u3001\u3002\uff01\uff1f\u30fc\uff0c\uff09\u300d\u2026]*|[^\s\u3000-\u9fff\uff00-\uffef]+|\s+/g) || [];
  const flow = w => { const out = []; let cur = ''; for (const t of tok) { if (cur && W((cur + t).trimEnd()) > w) { out.push(cur.trimEnd()); cur = t.trimStart(); } else cur += t; } out.push(cur.trimEnd()); return out; };
  const n = flow(maxW).length; let lo = maxW * 0.5, hi = maxW; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (flow(m).length <= n) hi = m; else lo = m; } return flow(hi);
}
// the same with the width of the widest line, kept until the text changes: measuring is slow and this is asked for every picture
let wrapped = {};
function wrapKept(x, text, maxW) { const k = [x.font, maxW, document.fonts ? document.fonts.status + document.fonts.size : '', text].join('|'); if (wrapped.k !== k) { const rows = wrapText(x, text, maxW); wrapped = { k, rows, w: Math.max(...rows.map(r => x.measureText(r).width)) }; } return wrapped; }
function drawWarp() {
  const x = hx, D = hx.getTransform().a || 1, W = $('hud').width / D, H = $('hud').height / D, tv = (window.KKo && KText.lang === 'ko' ? KKo.warp : WARPTXT[(window.KText && KText.lang) || 'en']) || WARPTXT.en, tx = tv[warp.v % tv.length], k = last_dt * KSim.FPS, IN = 24;
  warp.t += k; const line = tx.lines.join('\n'), total = line.length, typed = Math.floor((warp.t - IN) / 1.5); KSnd.talk && KSnd.talk(warp.ph === 2 && typed >= 0 && typed < total);
  if (warp.ph === 1) {
    const a = Math.min(1, warp.t / 12, (40 - warp.t) / 12); x.save(); x.globalAlpha = Math.max(0, Math.min(1, a)); x.fillStyle = '#05030f'; x.fillRect(0, 0, W, H);
    x.restore();
    if (warp.t >= 40) { warp.ph = 2; warp.t = 0; }
    return;
  }
  // laid out like his words before a stage (kinStep, #kinDlg), in the 480 x 320 picture: the flower at the top, his head on it, and the box below. The pause button behind him still works
  const cl = v => Math.max(0, Math.min(1, v)), left = IN + total * 1.5 + 90 - warp.t, out = cl(left / 12), u = Math.min(W / 480, H / 320), lh = 16, e = warp.t / 30, bob = Math.sin(e / 1.2 * Math.PI * 2);
  if (left <= 0) { warp = null; KSnd.talk && KSnd.talk(false); return; }
  x.save(); x.translate((W - 480 * u) / 2, (H - 320 * u) / 2); x.scale(u, u); x.shadowBlur = 0; kingBlob(x, 240, 53 + 5 * bob, e, cl(warp.t / 12) * out); kingFace(x, 240, 13.3 + 10 * bob, cl((warp.t - 8) / 12) * out, false);
  x.globalAlpha = cl((warp.t - 16) / 8) * cl((left - 8) / 8); x.font = '15px Helvetica, Arial, system-ui, sans-serif'; const { rows, w } = wrapKept(x, line, 320), bw = Math.max(140, w) + 20, bh = Math.max(67, rows.length * lh + 14), bx = 240 - bw / 2, by = 104;
  x.fillStyle = 'rgba(148,192,232,.74)'; x.beginPath(); x.roundRect ? x.roundRect(bx, by, bw, bh, 8) : x.rect(bx, by, bw, bh); x.moveTo(236, by); x.lineTo(240, by - 14); x.lineTo(244, by); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.shadowColor = '#12284ecc'; x.shadowBlur = 2 * u; x.shadowOffsetY = u; let k2 = typed; rows.forEach((l, i) => { x.fillText(l.slice(0, Math.max(0, k2)), bx + 10, by + bh / 2 + (i - (rows.length - 1) / 2) * lh); k2 -= l.length + 1; }); x.restore();
}

// The in-game message (FUN_000341a0): the King on his flower at the upper left, over the size, and a pale blue box beside him that types the text with his voice. Places and times from the John's Room Time Attack video at "1 minute remaining":
// flower 0.4 s, face 0.4 s, box from 1.1 s, text from 1.9 s at 15 letters a second, the box goes 2.2 s after the last letter. Plain messages with no head stay centred.
let toastTalk = false;
function toastVoice(on) { if (on !== toastTalk) { toastTalk = on; if (KSnd.talk) KSnd.talk(on); } }
function drawToast() {
  const cv = $('hud'), x = cv.getContext('2d'), cw = cv.clientWidth, ch = cv.clientHeight;   // plain pixels: drawHud leaves the canvas scaled by the pixel ratio, so the canvas size in device pixels made everything twice too big on an iPad
  if (toast.face && UI.KFACE) {
    const e = (toast.t0 - toast.t) / 30, left = toast.t / 30, cl = v => Math.max(0, Math.min(1, v)), u = Math.min(cw / 480, ch / 320), n = Math.floor((e - TOASTX / 30) * 15), len = toast.text.length;
    x.save(); x.translate(KSafe.l, KSafe.t); x.scale(u, u); x.shadowBlur = 0; const out = cl(left / 0.35); kingBlob(x, 46, 73, e, cl(e / 0.4) * out); kingFace(x, 46, 35, cl((e - 0.4) / 0.4) * out, false);
    const ba = cl((e - 1.1) / 0.4) * cl((left - 0.35) / 0.2); if (ba > 0) {
      const fs = 13, lh = 16; x.font = `${fs}px KRound, "Arial Rounded MT Bold", system-ui, sans-serif`; const maxW = Math.max(120, (cw - KSafe.l - KSafe.r) / u - 170 - 70), { rows: lines, w } = wrapKept(x, toast.text, maxW);
      const bw = Math.max(140, w) + 20, bh = Math.max(67, lines.length * lh + 14), bx = 160, by = 47; x.globalAlpha = ba; x.fillStyle = 'rgba(148,192,232,.8)'; x.beginPath(); x.roundRect ? x.roundRect(bx, by, bw, bh, 8) : x.rect(bx, by, bw, bh); x.fill();
      x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.shadowColor = '#12284ecc'; x.shadowBlur = 2 * u; x.shadowOffsetY = u; let k = Math.max(0, n); lines.forEach((l, i) => { x.fillText(l.slice(0, Math.max(0, k)), bx + 10, by + bh / 2 + (i - (lines.length - 1) / 2) * lh); k -= l.length + 1; });
    }
    x.restore(); toastVoice(n >= 0 && n < len && left > 0.4); return;
  }
  const a = Math.min(1, toast.t / 30, toast.t0 ? (toast.t0 - toast.t) / 30 : 1), fs = Math.round(ch * 0.035);
  x.save(); x.globalAlpha = a; x.font = `bold ${fs}px sans-serif`; x.shadowColor = '#000c'; x.shadowBlur = 6; x.fillStyle = '#fff'; x.textAlign = 'center'; toast.text.split('\n').forEach((ln, k) => x.fillText(ln, cw / 2, ch * (0.2 + 0.045 * k))); x.restore();
}

function tFrame() { return MODE === 'extra' && EXG === 2 && EX && EX.freezeF !== undefined ? EX.freezeF : S.frame; }   // Kuma: the timer stops when the Heihachi statue is touched
addEventListener('pagehide', () => { G.ready = false; play = og = mg = ou = ball = S = null; });   // the browser may keep this page for the Back button; it keeps nothing big (audio.js lets the pictures and sounds go)
// How many pictures a second the browser shows, beside the Pause button, new twice a second. An option, off at first
const fpsC = { n: 0, t: 0, el: null };
function fpsTick(now) {
  if (!OPT.fps) { if (fpsC.el) { fpsC.el.remove(); fpsC.el = null; } fpsC.t = 0; return; }
  if (!fpsC.el) { fpsC.el = document.createElement('div'); fpsC.el.id = 'fps'; document.body.append(fpsC.el); } if (!fpsC.t) { fpsC.t = now; fpsC.n = 0; return; }
  fpsC.n++; if (now - fpsC.t >= 500) { fpsC.el.textContent = Math.round(fpsC.n * 1000 / (now - fpsC.t)) + ' FPS'; fpsC.t = now; fpsC.n = 0; }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!G.ready) return; fpsTick(now);
  const dt = Math.min((now - last) / 1000, 0.25); if (!paused && !talk && !kin && dt < 0.25) autoRes(now - last); last = now; last_dt = dt;
  if (paused || talk) { acc = 0; toastVoice(false); if (warp && KSnd.talk) KSnd.talk(false); return; }
  helpStep(dt); lookStep(dt); if (lastPick && (lastPick.t += dt) > 3.5) lastPick = null;   // the window goes 3.5 s after the last pickup, at once (seven times in the video 21gYIvH6-7E)
  acc += dt; const stepDt = 1 / KSim.FPS;
  const inp = MODE === 'extra' && EXG === 3 && GAL ? galRead() : readInput();
  let n = 0;
  while (acc >= stepDt && n < 5) {
    prevPos = S.pos.slice(); prevYaw = S.yaw; camMark(); still = true; hudN++;
    const over = S.won || lost;
    if (over) { if (S.won) camStep(); princeAnim(false, true); }   // the pull-back of the camera and the prince go on, nothing else
    if (kin && liveN > 0 && !over) { liveN--; KSim.step(S, { fwd: 0, turn: 0 }); KSim.pathReset(S); S.frame = 0; S.events.length = 0; }
    if (kin && !over) princeAnim(false, 'king'); if (kin) { acc -= stepDt; n++; continue; }   // the King is speaking inside the stage: nothing else moves
    liveN = 0;
    if (warp && warp.ph === 1) { acc -= stepDt; n++; continue; }   // Royal Warp: the world stands still while the screen is dark
    if (over && !(MODE === 'extra' && EXG === 2 && (overN = (overN || 0) + 1) <= 90)) { acc -= stepDt; n++; G.frames++; continue; }   // the stage is over (time up, goal cleared, caught): the sim and the timer stop at once. Kuma keeps 3 s of zero-input rolling so the ball slows and settles after the statue
    if (!over) runMark();
    if (MODE === 'extra' && !over) exPre();
    still = false; const sp0 = Math.hypot(S.v[0], S.v[1]);
    KSim.step(S, over || (EXG === 2 && EX.hit) ? { L: 0, R: 0 } : MODE === 'extra' && EXG === 3 && GAL ? galInp(inp) : inp); if (MODE === 'extra' && EXG === 3 && GAL) galFix(); camStep();
    if (!over) rumble(sp0);
    let gotPick = false;
    for (const ev of S.events) { if (ev.type === 'spin') KSnd.se('KD_SE_game_09'); else if (ev.type === 'dash') KSnd.se('KD_SE_game_10'); }   // SND_SE_SPIN (id 15) on the stroke that starts the wheel spin, SND_SE_DASH (id 16) on the one that starts the dash (OujiDash.cppi)
    for (const ev of S.events) {                                             // sound cues (guesses: P23)
      if (ev.type === 'pickup') gotPick = true;
      if (ev.type === 'pickup') collect(ev.name);
      if (ev.type === 'pickup' && MODE === 'extra') exPick(ev.name);
      if (ev.type === 'pickup') { const i = S.info[ev.name === 'MIJIKEB' ? 'MIJIKE' : ev.name];   /* the flashing ghost shows as the blue one (0x31afa) */ if (i) { lastPick = { label: i.label || ev.name, info: i, o: MODE === 'extra' && EXG === 1 ? null : S.attached.filter(o => o.n === ev.name).pop(), t: 0 }; pickT1 = performance.now(); } }
      if (ev.type === 'pickup') { const i = S.info[ev.name], cs = i && i.catch_se; if (cs) { const f = catchSeFile(STAGE, cs[2]); activeCatch = OPT.quiet ? null : { se: f, every: cs[4] || 300, next: S.frame + (cs[4] || 300) }; if (f) KSnd.se('KD2_SE_mono_' + String(f).padStart(2, '0')); } }   // requestMonoSe at the catch, then catchSE every N frames while it is the active one
      else if (ev.type === 'crush') KSnd.se(S.diam * 10 < 1000 ? 'KD_SE_game_03' : 'KD_SE_game_04');   // reqCrush (FUN_00045cb8): id 9 under 1 m, id 10 from 1 m
      else if (ev.type === 'crumble') { KSnd.se(S.diam * 10 < 1000 ? 'KD_SE_game_05' : 'KD_SE_game_06'); bang = performance.now(); }   // reqCrumble (FUN_00045cf4): id 11 under 1 m, 12 from 1 m
      else if (ev.type === 'flip') { KSnd.se('KD_SE_game_13'); burst(10); }   // Jump180 start plays sound id 0x13 = game_13 (FUN_00025e30)
      else if (ev.type === 'brake') { if (!(MODE === 'extra' && EXG === 3)) KSnd.se('KD_SE_game_12'); }   // no skid sound in Galaga
      else if (ev.type === 'ibitsu' && (ev.len - 1) / 1.5 >= 0.3) KSnd.se('KD_SE_game_11');   // gYm_SeGameReq_Ibitsu (FUN_00021d94): SND_SE_IBITSU = id 0x11 = game_11 when (lump length - R) / (2.5 R - R) >= _IBITSU_RATE 0.30 as a lump rock starts
      else if (ev.type === 'splash') KSnd.se('KD_SE_game_29');   // SND_SE_SPLASH = id 28 = game_29: first frame in water while flying (KatamariHit.cppi sReaction)   // SND_SE_BRAKE = id 0x12 = game_12 (FUN_0001ee7c)
      else if (ev.type === 'won') { KSnd.stopBgm(); KSnd.se('KD_SE_game_20'); }   // end of a successful run: the end whistle (id 0x51 = game_20); res_00 comes after the King's end dialog
    }
    if (gotPick && !(MODE === 'extra' && EXG === 1)) KSnd.se(MODE === 'extra' && EXG === 2 ? 'kuma_dm_s_0' + (1 + Math.floor(Math.random() * 3)) : 'KD_SE_game_0' + Math.floor(Math.random() * 3));   // Pac-Man has its own pick-up sounds (FUN_0001446c); Tekken picks one of ids 53 to 55 (MonoHit.cppi SND_SE_TEKKEN07 to 09)   // MonoHit: when anything was picked up this frame, one of SND_SE_CATCH0..2 (ids 6 to 8 = game_00 to game_02) at random
    if (activeCatch && !over && S.frame >= activeCatch.next) { if (activeCatch.se) KSnd.se('KD2_SE_mono_' + String(activeCatch.se).padStart(2, '0')); activeCatch.next = S.frame + activeCatch.every; }   // the original repeats the object's own sound every N frames while it sits on the ball (MonoMain catchSE)
    if (S.events.some(e => e.type === 'recover')) { prevPos = S.pos.slice(); prevYaw = S.yaw; prevR = null; cam.yaw = S.yaw; cam.ready = false; if (OPT.royalwarp) { let v; do v = Math.floor(Math.random() * WARPTXT.en.length); while (v === warpLast); warpLast = v; warp = { ph: 1, t: 0, v }; } else toast = { t: 2 * KSim.FPS, text: tr('Back on the map') }; }   // fell out of the map: respawn at the recover point
    if (!over && isFinite(S.timeLimit) && S.timeLimit * KSim.FPS - S.frame <= 30 * KSim.FPS && S.frame % KSim.FPS === 0) KSnd.se('KD_SE_game_19');   // last 30 seconds: a 1 s sound (id 0x19, game_19) is restarted whenever it is not playing
    if (isFinite(S.timeLimit) && S.timeLimit > 60 && S.frame === Math.round((S.timeLimit - 60) * KSim.FPS) && window.KText) toast = bannerToast(KText.clean(KText.group('REMAIN_1MIN')[0]));   // "1 minute remaining", from FUN_00024xxx: shown when the remaining-frames counter hits 60 s
    if (MODE === 'extra' && !over) exTick();
    if (!over && tFrame() / KSim.FPS >= S.timeLimit) { if (MODE === 'timeattack' || MODE === 'extra') { S.won = true; KSnd.stopBgm(); KSnd.se('KD_SE_game_20'); } else { lost = true; KSnd.stopBgm(); } }   // time attack: running out the clock is how the run ends (sCheckTime), story: failed
    if (!over) { gearStep(); princeAnim(Math.abs(inp.L) > 0.2 || Math.abs(inp.R) > 0.2); }
    spawnDust(over);
    acc -= stepDt; n++; G.frames++;
  }
  if (n === 5) acc = 0;
  draw(Math.min(acc / stepDt, 1));
  hud();
}

// Behind the loading picture everything the stage can show is drawn once, very small. A graphics driver does a part of its work only when a picture, a model, or a program is used for the first time, and the first pickup of a run is a bad moment for that
function warm() {
  const pick = lastPick, g = G.ready; try {
    gl.viewport(0, 0, 4, 4); setCull(); gl.useProgram(P); gl.uniform1f(L.alpha, 1); gl.uniform1f(L.flat, 0); gl.uniform4f(L.cut, 0, 0, 0, 0); gl.uniform1i(L.tex, 0); gl.uniformMatrix4fv(L.vp, false, M.I()); for (const a of [L.pos, L.nrm, L.uv]) gl.enableVertexAttribArray(a);
    for (const short of [false, true]) { if (short) solidStart(M.I()); else { full(); solidOn = false; } for (const q of [mg, og, ou]) if (q) { bindGroup(q); for (const m of Object.values(q.mods)) drawModel(q, m, M.I()); } } full(); solidOn = false;
    ballR = [1, 0, 0, 0, 1, 0, 0, 0, 1]; drawCore(S.pos); if (!ripQ) ripQ = makeRippleQuad(); if (ripQ.tex) flatDraw(2, 0, 0, 1, 1, 0, [0, 0, 0, 1], ripQ.tex);
    const o = S.objs.find(o => og.mods[S.info[o.n].model]); if (o) lastPick = { label: S.info[o.n].label || o.n, info: S.info[o.n], o: null, t: 0 }; echo.want = true; echoDraw(canvas.width, canvas.height); echo.on = false; if (o) drawPick(canvas.width, canvas.height, 0);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // waits until all of it is done
    G.ready = true; drawHud(); if (UI.OUJI2) shockGear(); for (const f of ['15px Helvetica, Arial, system-ui, sans-serif', '13px KRound, "Arial Rounded MT Bold", system-ui, sans-serif', 'bold 20px sans-serif']) { hx.font = f; hx.fillStyle = '#fff'; hx.fillText(lastPick ? lastPick.label : 'A', 4, 20); } for (const k in UI) hx.drawImage(UI[k], 0, 0, 4, 4); hx.clearRect(0, 0, hudc.width, hudc.height); for (const k in stamps) stamps[k].key = '';
  } catch (e) { G.err.push('warm ' + e.message); } G.ready = g; lastPick = pick;
}
// The sounds of this stage are unpacked before they are needed, one after the other: the first pickup is heard at once. Then what the end of the run shows and plays
async function warmSounds() {
  const n = i => 'KD_SE_game_' + String(i).padStart(2, '0'), a = [0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 19, 20, 21, 29].map(n), c = new Set(); for (const k in play.info) { const q = play.info[k].catch_se, f = q && catchSeFile(STAGE, q[2]); if (f) c.add('KD2_SE_mono_' + String(f).padStart(2, '0')); }
  const x = MODE !== 'extra' ? [] : EXG === 1 ? ['s03', 's09', 's10', 's11', 's12', 's15'] : EXG === 2 ? ['kuma_dm_s_01', 'kuma_dm_s_02', 'kuma_dm_s_03', 'kuma_at_m_02', 'kuma_at_m_03', 'kuma_dm_l_02', 'kuma_down', 'kuma_waza01', 'kuma_waza02', 'kuma_waza03'] : EXG === 3 ? [4, 5, 9, 17, 19, 23].map(i => 'galaga_' + String(i).padStart(2, '0')) : [];
  if (KSnd.ready) await KSnd.ready([...a, ...c, ...x, 'KD_SE_common_00', 'KD_SE_common_02', 'KD_SE_res_00', 'KD_SE_res_01', 'KD_SE_over_00', 'KD_SE_over_00_2', 'KD_SE_over_01']);
  await badPics(); if (!resShown) resPics(MODE === 'extra' ? 'extra' : 'win'); if (window.KData && KData.pics) await KData.pics($('res')); if (KSnd.preBgm) KSnd.preBgm(['KD_BGM_04']);
}

(async function init() {
  const task = window.KLoad ? KLoad.begin('Loading stage', { expect: 8, cover: true }) : NOLOAD;
  try {
    await KD.ready; play = await KD.json(`data/${STAGE}/play.json?v=40`); if (MODE === 'extra' && EXG === 1) MAZE = await KD.json('data/S007/maze.json?v=1'); if (MODE === 'extra' && EXG === 3) GALD = await KD.json('data/S021/galaga.json?v=2'); task.step(2); if (window.KText && !(window.__noText)) { try { await KText.load(); KText.setPack(PACK); { const nm = await KText.names(STAGE); for (const k in nm || {}) if (play.info[k]) { play.info[k].labelEn = play.info[k].label; play.info[k].label = nm[k]; } } }   // object names in the chosen language (MONONAME.dat). labelEn, the name as the original has it, is what the Collection is saved under
         catch (e) { G.err.push('text ' + e.message); } } task.step(1);
    mg = await loadGroup(STAGE, 'map', task); og = await loadGroup(STAGE, 'obj', task);
    try { const cg = await loadGroup('common', 'core', task); ball = makeBallCore(cg, parseInt(STAGE.slice(1), 10)); } catch (e) { G.err.push('core ' + e); ball = makeBall(); }
    try { ou = await loadGroup('common', 'ouji', task); } catch (e) { G.err.push('ouji ' + e); }
    task.grow(Object.keys(IMGS).length); await loadUI(task);
    await Promise.race([window.KText && KText.font ? KText.font() : null, new Promise(r => setTimeout(r, 3000))]);   // the letters are there with the first picture
    task.label('Setting up the stage'); task.grow(3); await new Promise(r => setTimeout(r, 30)); task.step(1);   // let the bar paint before the blocking part
    restart(KINGTALK); warm(); task.step(2); if (KINGTALK) kinIntro(); warmSounds().catch(() => {}); G.ready = true; $('load').style.display = 'none';
  } catch (e) { G.err.push(String(e)); $('load').textContent = 'load failed: ' + e; }
  task.end();
  requestAnimationFrame(t => { last = t; frame(t); });
})();

// ---- pause menu and bug report ----
// The catch rule can be switched here. It reloads the page with ?catch=goal or without it.
function reportText() {
  const now = performance.now(); const fps = Math.round(1000 / Math.max(1, last_dt * 1000));
  return ['Katamari Re-Amore report', 'url: ' + location.href, 'stage: ' + STAGE + '  mode: ' + MODE + '  catch: ' + (qs.get('catch') || 'default'),
    'time: ' + (S.frame / KSim.FPS).toFixed(1) + ' s of ' + (S.timeLimit === Infinity ? 'no limit' : S.timeLimit) + '  diameter: ' + fmtDiam(S.diam) + '  goal: ' + fmtDiam(S.goal),
    'picked: ' + S.picked + '  layer: ' + S.layer + '  pos: ' + S.pos.map(v => v.toFixed(1)).join(', ') + '  target: ' + (S.targetLabel || 'none'),
    'fps ~' + fps + '  window: ' + innerWidth + 'x' + innerHeight + '  touch: ' + ('ontouchstart' in window), 'sound: ' + (KSnd.info ? KSnd.info() : ''), 'ua: ' + navigator.userAgent].join('\n');
}
$('bStop').style.display = MODE === 'exact' || MODE === 'eternal' ? 'block' : 'none'; $('bStop').textContent = tr(MODE === 'exact' ? 'Stop with This Size' : 'Stop Rolling');   // a visible way to end Exact Size and Eternal, under the size gauge; it asks the same question as the pause menu
// the on screen Stop button asks on its own card.
const YESNO = { en: ['Are you sure?', 'Yes', 'No'], fr: ['Êtes-vous sûr ?', 'Oui', 'Non'], de: ['Bist du sicher?', 'Ja', 'Nein'], it: ['Sei sicuro?', 'Sì', 'No'], es: ['¿Seguro?', 'Sí', 'No'], ja: ['よろしいですか？', 'はい', 'いいえ'] };
// the pause menu is in pause.js
function helpText() {   // which keys do what, as they are set now
  const n = a => KKeys.map[a].slice(0, 2).filter(x => x).map(KKeys.name).join(' / '), t = tr, one = i => ['up', 'left', 'down', 'right'].map(a => KKeys.map[a][i]), roll = [0, 1].filter(i => one(i).every(x => x)).map(i => one(i).map(KKeys.name).join(' ')).join(' / ');
  const L = [['Roll and steer', roll], ['Dash', n('dash')], ['U-turn', n('turn')]]; if (presetNow() !== 'classic') L.push(['Royal Look', n('look')], ['Prince Look', n('eyes')]); L.push(['Restart', n('again')], ['Pause', ['Esc', n('pause')].filter(x => x).join(' / ')]);
  $('help').replaceChildren(...L.filter(x => x[1]).map(([a, k]) => { const e = document.createElement('span'); e.textContent = t(a) + ': ' + k; e.style.cssText = 'display:inline-block;margin-right:1.2em'; return e; }));
}
helpText();
let helpT = 0; try { if (localStorage.getItem('kl_helped')) $('help').style.display = 'none'; } catch (e) { }   // the keys are shown until the ball has rolled for 8 s once on this device; after that they are in the pause menu, under Controls
function helpStep(dt) { if (helpT < 0 || !S || S.speed < 0.2 * S.diam / 10) return; helpT += dt; if (helpT > 8) { helpT = -1; $('help').style.display = 'none'; try { localStorage.setItem('kl_helped', '1'); } catch (e) { } } }
function applyOptSim() { if (document.body) document.body.classList.toggle('keeptouch', !!OPT.keeptouch); if (!S) return; S.climbLock = !!OPT.climb; S.climbFast = !!OPT.climbfast; S.convMul = OPT.convfast ? 4 : 1; S.dashRefill = !!OPT.refill; S.dashInf = !!OPT.dashinf; S.noCrumble = !!OPT.nocrumble; S.soft = presetNow() !== 'classic'; S.gatePass = !!OPT.gatepass; }


// ---- achievements, mini-game items and the album (MonoHit.cppi) ----
// Picking up a mono whose id STARTS WITH one of the pack's 14 achievement ids (strncmp on the id's length) for the first time shows ACHIEVEMENT; the pack's own extra id (PACMAN, TEKKENKUMA, GALAGA) shows UNLOCK_EX once.
// The ids and their order are the strings in the binary (AchievementIDs; 14 per pack, the last being COMPLETEPACKn which is not a pickup). The original gates the achievement on Game Center and shows the King's dialog; the port shows the same text as a banner and keeps the state in localStorage
const ACH_IDS = (window.KText ? KText.ACH : [[], [], []]).map(p => p.map(a => a[0])), EXTRA_ID = ['PACMAN', 'TEKKENKUMA', 'GALAGA'];
const ghostGot = new Set(), runItems = {};                                        // what is stuck on the ball this run, by label (the album keeps it when the stage is cleared)
function colLoad() { try { const c = JSON.parse(localStorage.getItem('kam_col') || '{}'); c.ach = c.ach || {}; c.extra = c.extra || [0, 0, 0]; c.alb = c.alb || {}; return c; } catch (e) { return { ach: {}, extra: [0, 0, 0], alb: {} }; } }
function colSave(c) { try { localStorage.setItem('kam_col', JSON.stringify(c)); } catch (e) {} }
function collect(name) {
  const inf = S.info[name], lab = (inf && (inf.labelEn || inf.label)) || name; runItems[lab] = (runItems[lab] || 0) + 1;
  const KT = window.KText; if (!KT) return; const c = colLoad(); let msg = null;
  if (name.startsWith(EXTRA_ID[PACK - 1]) && !c.extra[PACK - 1]) { c.extra[PACK - 1] = 1; msg = KT.clean(KT.group('UNLOCK_EX')[0] || ''); }
  for (const id of ACH_IDS[PACK - 1]) { if (!name.startsWith(id) || c.ach[id]) continue; if (id === 'GUARD' && STAGE_N !== 18) continue;   // index 34 only counts in stage 17 (0-based), as the original does
    c.ach[id] = 1; if (!msg) msg = KT.clean(KT.group('ACHIEVEMENT')[0] || ''); }
  if (msg) { colSave(c); toast = bannerToast(msg); toast.news = true; }
}
function saveAlbum() { if (!S.won) return;   // every mode counts: the result builder (FUN_00040e20) calls the album update (FUN_000413b4) whatever the mode. Whether a failed Story run counts is not known, so only finished runs are kept
  const c = colLoad(), a = c.alb[STAGE] = c.alb[STAGE] || {}; for (const k in runItems) if (onBall(k)) a[k] = Math.max(a[k] || 0, runItems[k]); colSave(c); }
// In the original an object that falls off is taken back (FUN_0000a978), so only what is on the ball at the end counts. Classic does the same; Amore and Easy keep it. A blue ghost never stays on the ball, its credit does
function onBall(lab) { if (presetNow() !== 'classic' || ghostGot.has(lab)) return true; return S.objs.some(o => { if (o.state !== 'ball' && o.state !== 'buried') return false; const i = S.info[o.n]; return ((i && (i.labelEn || i.label)) || o.n) === lab; }); }

// Mode text lines (the Amore preset): this port's wording. The original draws nothing here in Time Attack and Eternal
const MODETXT = { en: { timeattack: 'Grow large within the time limit', eternal: 'No goals, roll to your heart\u2019s content' }, fr: { timeattack: "Grandissez dans le temps imparti", eternal: "Pas d'objectif, roulez à votre guise" }, de: { timeattack: "Wachse groß, bevor die Zeit abläuft", eternal: "Keine Ziele, roll einfach, wie du willst" }, es: { timeattack: "Hazte grande antes de que acabe el tiempo", eternal: "Sin objetivos, rueda a tu antojo" }, it: { timeattack: "Fatti grande prima che finisca il tempo", eternal: "Niente obiettivi, rotola come ti pare" }, ja: { timeattack: "時間内に大きく成長しよう", eternal: "目標はなし、思いっきり転がろう" } };
function modeTxt() { const L = (window.KText && KText.lang) || 'en', t = (window.KKo && L === 'ko' ? KKo.modetext : MODETXT[L]) || MODETXT.en; return t[MODE] || ''; }

// ---- records (localStorage, per stage and mode): best clear time for story, biggest ball for the other two ----
// Amore and Classic keep their own. A run belongs to Classic only if it was Classic all the way, and one that had any of Easy's helps, for a moment even, counts for none. What was there before is Amore's. A custom mix without those helps counts as Amore. Cleared stages are the same for all
const runSet = { help: false, amore: false }, recKey = () => (runSet.amore ? 'kam_rec' : 'kam_rec_c');
function runMark() { if (OPT.minute || OPT.dashinf || OPT.nocrumble || (OPT.safe && MODE === 'extra')) runSet.help = true; if (!runSet.amore && presetNow() !== 'classic') runSet.amore = true; }
function saveRecord() {
  runMark(); if (MODE === 'story' && S.won && !runSet.amore) { try { const rec = JSON.parse(localStorage.getItem('kam_rec') || '{}'); (rec[STAGE] = rec[STAGE] || {}).cleared = true; localStorage.setItem('kam_rec', JSON.stringify(rec)); } catch (e) { } }
  if (runSet.help) { if (MODE === 'story' && S.won) { try { const rec = JSON.parse(localStorage.getItem('kam_rec') || '{}'); (rec[STAGE] = rec[STAGE] || {}).cleared = true; localStorage.setItem('kam_rec', JSON.stringify(rec)); } catch (e) { } } return; }   // it still opens the next stage: in Easy, where the minute is on, it did not). A run with the extra minute is not comparable with the original's records
  try {
    const rec = JSON.parse(localStorage.getItem(recKey()) || '{}'), r = rec[STAGE] = rec[STAGE] || {}, el = S.frame / KSim.FPS;
    if (MODE === 'story') { if (S.won && (!r.story || el < r.story)) { r.story = Math.floor(el * 100 + 1e-6) / 100; r.newBest = true; } r.cleared = r.cleared || !!S.won; }
    else if (MODE === 'exact') { const e = exactErr(); if (r.exactMm === undefined || e < r.exactMm) { r.exactMm = e; r.exactTol = play.mis.exact_tol_mm; r.exactPerfect = !!(OPT.perfect && e === 0 && exactRaw() > 0); r.newBest = true; } }   // a Perfect counts as the target, on the result screen and in the Records alike
    else if (MODE === 'extra') { if (!r.score || EX.score > r.score) { r.score = EX.score; r.newBest = true; } }
    else {   // biggest ball. older builds stored the size rounded up to the next mm (248.65 as 248.7), so an old best could sit 1 mm above what the result screen says. A record without the floor stamp is healed by any run that matches it within 1 mm
      const k = TRIAL ? 'trial' : MODE, f = Math.floor(S.diam * 10 + 1e-6) / 10, o = r[k], stamp = 'fl_' + k, heal = o && !r[stamp] && f >= o - 0.1 - 1e-9;
      if (!o || f > o + 1e-9 || heal) { r[k] = f; r.newBest = f > (o || 0) + 1e-9 || !o; }
      if (o ? (f > o + 1e-9 || heal) : true) r[stamp] = 1;
    }
    localStorage.setItem(recKey(), JSON.stringify(rec)); return r.newBest;
  } catch (e) { return false; }
}

// ---- extra stages: S007 Pac-Man, S014 Tekken, S021 Galaga run as ordinary stages with a score instead of a size ----
// The judgment thresholds, the Pac-Man rules (pacman.js) and the Tekken score rules and tables are the binary's (FUN_00041520, FUN_00052bb8, FUN_00052d48, tables at 0x89d00 and 0x89d94).
const EXG = { S007: 1, S014: 2, S021: 3 }[STAGE] || 0, EXG_T = [null, [2000, 5500, 10000], [2000, 5500, 10000], [15000, 50000, 90000]];
const TEK_CATS = [4, 8, 12, 13, 18, 22], TEK_MIN = [8, 8, 8, 10, 10, 10];   // the code's mono name indexes 5, 9, 0xd, 0xe, 0x13, 0x17 are MONOLIST position + 1 (the Heihachi statue is 0x1a there and 25 in the list): mushroom, grapes, beehive, rabbit, fish, boar
const TEK_DOUBLE = [[400, 0, 1], [800, 0, 2], [1000, 1, 2], [1600, 1, 3], [1200, 2, 1], [1600, 2, 3], [2000, 2, 5], [2000, 4, 2], [2400, 5, 2], [3200, 5, 1], [4800, 5, 3], [6400, 5, 4]];
const TEK_TRIPLE = [[1600, 0, 1, 3], [3200, 0, 2, 1], [4000, 1, 2, 3], [4800, 2, 1, 3], [8000, 4, 2, 1], [9600, 5, 2, 1], [12800, 5, 1, 3]];
let EX = { score: 0, chain: 0, chainT: -999, dots: 0, hit: false, techs: [] }, MAZE = null, PAC = null, GALD = null, GAL = null;
function exInit() { if (EXG === 1) S.noWallCrumble = true;   // Pac-Man: a wall hit never shakes dots off, only a ghost does
  if (EXG === 2) { const ks = Object.keys(play.info); S.keepKinds = new Set(TEK_CATS.map(i => ks[i])); }   // Tekken: the six trick items never fall off the ball
  EX = { score: 0, chain: 0, chainT: -999, dots: S.objs.filter(o => o.n === 'COCKIE' || o.n === 'PCOCKIE').length, hit: false, techs: [], waka: false, musicAt: -1, tek: [0, 0, 0, 0, 0, 0] }; if (EXG === 1 && MAZE) pacInit(); if (EXG === 3 && GALD) galInit(); }
const ptUnit = () => ({ ja: '点', ko: '점' }[window.KText && KText.lang] || ' pt');
function exHud() { return tr('Score') + ': ' + EX.score + (OPT.modetext ? '   ' + tr('Objects') + ': ' + S.picked : '') + (EXG === 1 && !OPT.pachud ? '   ' + tr('Dots left') + ': ' + pacRemain() : ''); }
// ---- Pac-Man (FUN_00050a4c per frame before the step, FUN_00050698 after it, FUN_000508c8 at the start) ----
// The objects are the stage's own list in the binary's order (Pacman::LAYOUT_*): 0..3 ghosts, 4..7 frightened, 8..11 frightened and flashing, 12..15 eyes, 16..20 fruit, 21..24 power pellets, 25..27 the three Pac-Man models
const PAC_LAYOUT = ['MRED', 'MBLUE', 'MORANGE', 'MPINK', 'MIJIKE', 'MIJIKE', 'MIJIKE', 'MIJIKE', 'MIJIKEB', 'MIJIKEB', 'MIJIKEB', 'MIJIKEB', 'MIJIKE_EYE', 'MIJIKE_EYE', 'MIJIKE_EYE', 'MIJIKE_EYE', 'APPLE', 'BERRY', 'CHERRY', 'MELON', 'ORANGE', 'PCOCKIE', 'PCOCKIE', 'PCOCKIE', 'PCOCKIE', 'PACMAN', 'PACMAN2', 'PACMAN3'];
const PAC_FRUIT = [17, 16, 20, 19];   // which fruit a power pellet brings out: BERRY, APPLE, ORANGE, MELON (FUN_00050698)
const pacDot = o => (o.n === 'COCKIE' || o.n === 'PCOCKIE');
function pacRemain() { let n = 0; for (const o of S.objs) if (pacDot(o) && o.state === 'map' && !o.stopped) n++; return n; }   // FUN_00050498: on the map, not hidden, not thrown off and stopped
function xshow(o, on) { if (o.state === 'map' && !on) { o.state = 'xhid'; o.ppos = o.d0 = o.m0 = o.mid = null; } else if (o.state === 'xhid' && on) { o.state = 'map'; o.ppos = o.d0 = o.m0 = o.mid = null; } }   // the original's hidden flag (+0xc): drawn, hit and picked only when clear
function pacInit() {
  const O = S.objs; PAC = KPac.create(MAZE, (Math.random() * 4294967296) >>> 0);
  PAC_LAYOUT.forEach((n, i) => { if (!O[i] || O[i].n !== n) G.err.push('pacman layout ' + i + ' ' + (O[i] && O[i].n)); });
  for (let i = 0; i < 16; i++) O[i].noPick = i < 4 || i >= 12;   // MonoHit.cppi: ghost objects are only tested while powered, and only the frightened ones are ever shown then
  for (const i of [16, 17, 19, 20]) xshow(O[i], false);   // the cherry is there from the start (FUN_000508c8 hides the other four; video 21gYIvH6-7E)
  for (let i = 25; i <= 27; i++) { O[i].noPick = true; xshow(O[i], false); }   // the models are drawn in place of the ball core
  S.pickRaw = true; S.noClimbAll = true;   // sCheckHitMono returns true at once, sCheckClimbWall and sCheckClimbMono return 0 (MonoHit.cppi, KatamariHit.cppi)
  pacPlace(); EX.musicAt = 4 * KSim.FPS; KSnd.se('s00');   // the intro jingle (id 30, FUN_0002d244 for stage index 6) runs 4 s, then the music (FUN_00045964 id 0x22)
}
// Puts a ghost or a ship at x, z. The picture goes there from its last place, but not when it was hidden or when it jumps (a ship that enters, comes back at the top, a ghost in the tunnel): it streaked across the screen
// The ships of Galaga move 2 and 1 in turn (the speed nibbles of the original's path table), which trembles when the picture is smooth. Outside Classic the picture goes from middle to middle of these steps (o.d0 to o.d1), half a step late. Hits use o.pos
function placeAt(o, x, z, was) { const p = o.pos, near = was && Math.hypot(x - p[0], z - p[2]) < 12; o.ppos = near ? p.slice() : null; if (near && EXG === 3 && !OPT.classic) { o.d0 = o.m0 || p.slice(); o.d1 = o.mid = [(p[0] + x) / 2, p[1], (p[2] + z) / 2]; } else o.d0 = o.m0 = o.mid = null; p[0] = x; p[2] = z; }
function pacPlace() {
  const O = S.objs, sh = KPac.shown(PAC);
  PAC.ghosts.forEach((g, i) => { const q = KPac.pose(PAC, g); for (const j of [i, i + 4, i + 8, i + 12]) { const o = O[j]; if (o.state !== 'map' && o.state !== 'xhid') continue; placeAt(o, q.x, -q.z, o.state === 'map'); o.rot = eulY(q.face + Math.PI); o.top = o.pos[1] + o.hi[1]; } });   // + pi: rendered from four sides, the eyes were on the back in 12 of 12 samples
  for (let j = 0; j < 16; j++) xshow(O[j], sh[j]);
}
function pacPlay(n) { if (PAC.mus !== n) { PAC.mus = n; KSnd.bgm(n); } }   // FUN_000454cc: asking for the track that is already loaded changes nothing
// FUN_00045964(id 0x22): nothing happens while the current mini-game track id is 0x22 (34); otherwise the loop is picked by the dot count (48, 96, 144, 192, 240 and over: back to 0x22) and its id is kept. FUN_0004595c clears the id.
// So once the first loop plays the music only steps up after a power pellet's music has ended, as in the binary
function pacTierCall() { if (PAC.cur === 34) return; const c = PAC.cookies, id = c < 48 ? 34 : c < 96 ? 35 : c < 144 ? 36 : c < 192 ? 37 : c < 240 ? 38 : 34; PAC.cur = id; pacPlay('s' + String(id - 30).padStart(2, '0')); }
function pacTierReset() { PAC.cur = 0; pacTierCall(); }
function pacDrop() {   // FUN_00050790: 20% of the attached pac-dots come off, 10 points each are taken off the score
  const att = S.objs.filter(o => o.n === 'COCKIE' && o.state === 'ball'); if (!att.length) return;
  const k = KPac.dropCount(att.length); PAC.score -= KPac.PTS[0] * k; let left = k;   // the first one is thrown before the count is tested, so at least one comes off
  for (const o of att) { o.stopLand = true; o.dropped = true; KSim.crumbleOne(S, S.attached.indexOf(o), 1.0); KSnd.se('KD_SE_game_05'); if (--left < 1) break; }
}
function pacPre() {
  const O = S.objs, P = PAC;
  if (Math.abs(Math.trunc(S.pos[2])) <= 16 && (S.pos[0] < -KPac.TUNNEL || S.pos[0] >= KPac.TUNNEL)) {   // the side tunnel: out of one end, in at the other, turned to face the maze (FUN_000509fc)
    const left = S.pos[0] < 0; S.pos[0] = left ? 140 : -140; S.yaw = left ? -1.57 : 1.57; prevPos = S.pos.slice(); prevYaw = S.yaw; prevR = null; cam.yaw = S.yaw; cam.ready = false;
  }
  if (P.stun === 0) {
    P.blinkOff = false; let hit = false;
    if (!OPT.safe) for (let i = 0; i < 4; i++) if (KPac.touch(P, i, S.pos, O[i].pos)) hit = true;   // Easy: ghosts do nothing
    if (hit) { KSnd.se('s15'); shake(0.9, 0.6, 400); P.stun = KPac.STUN; S.ctrlOff = KPac.STUN; pacDrop(); }   // id 45; 3 s without control and without pick-ups (Ouji s16NoCtrlTime, KatamariHit.cppi)
  } else { P.stun--; P.blinkOff = (Math.trunc(P.stun / 10) & 1) === 1; }
  S.noPick = P.stun > 0;
  for (let i = 0; i < 4; i++) { const ev = KPac.stepGhost(P, P.ghosts[i]); if (ev === 'home' && P.fright > KSim.FPS) pacPlay('s09'); }   // eyes arrived: the frightened music comes back if more than a second is left (FUN_0005129c, id 0x27)
  pacPlace();
  for (let i = 0; i < 4; i++) P.pel[i] = O[21 + i].state !== 'map' && O[21 + i].state !== 'xhid';   // FUN_000504f8
}
function pacPost() {
  const O = S.objs, P = PAC; let fresh = false;
  for (let i = 0; i < 4; i++) if (!P.pel[i] && O[21 + i].state !== 'map' && O[21 + i].state !== 'xhid') { xshow(O[PAC_FRUIT[i]], true); KPac.powerUp(P); fresh = true; pacPlay('s09'); }   // FUN_000500a8: a pellet is gone: the fruit in the opposite corner appears, 20 s of fright
  if (P.stun === 0 && !fresh && KPac.tick(P) === 'end') pacTierReset();   // FUN_00050698: the frightened timer ran out
  if ((P.lastCount || 0) < P.cookies && P.fright === 0) pacTierCall();   // the same function: the dot count rose and no pellet is active
  P.lastCount = P.cookies;
  for (let i = 0; i < 8; i++) { const o = O[4 + i]; if (o.state !== 'ball') continue;   // a frightened ghost was picked up: the bonus, out of the ball, back as eyes (FUN_0005011c)
    const k = S.attached.indexOf(o); if (k >= 0) S.attached.splice(k, 1); const j = S.ibiList.indexOf(o); if (j >= 0) S.ibiList.splice(j, 1); S.picked--; o.state = 'xhid'; o.ppos = null;
    KPac.eat(P); P.ghosts[i % 4].st = 2; pacPlay('s10'); for (const n of [PAC_LAYOUT[i % 4], o.n]) { const f = S.info[n]; ghostGot.add((f && (f.labelEn || f.label)) || n); } collect(PAC_LAYOUT[i % 4]); }   // Blinky, Inky, Clyde, or Pinky counts for the Collection too, as in the original (0x147c4: after the blue ghost the ghost with the same place gets its catch)
  EX.score = P.score + P.mscore;
  if (EX.musicAt >= 0 && S.frame >= EX.musicAt) { EX.musicAt = -1; pacTierReset(); }
}
function exPre() { if (EXG === 1 && PAC) pacPre(); if (EXG === 3 && GAL) galPre(); }
function exPick(name) {
  if (EXG === 2 && EX.tek) { const k = TEK_CATS.indexOf(Object.keys(play.info).indexOf(name)); if (k >= 0) EX.tek[k]++; }   // cumulative trick item counts (P10: the HUD count never goes down)
  if (EXG === 1 && PAC) {
    const k = KPac.NAMES.indexOf(name); if (k >= 0) PAC.score += KPac.PTS[k];   // FUN_0005054c
    if (name === 'COCKIE') { PAC.cookies++; KSnd.se(EX.waka ? 's12' : 's11'); EX.waka = !EX.waka; }   // FUN_0001446c: ids 0x29 and 0x2a alternate
    else if (k >= 2) KSnd.se('s03');   // fruit: id 0x21
  }
}
// Time bonus: the original's 24750 point run (Kuma video, 2 min 36 s of the 300 s limit) is the tricks' 17600 plus 143 whole seconds left times 50. One data point; the rule is read from it, not from the binary
function tekTimeBonus() { const lim = S.timeLimit; if (!isFinite(lim)) return 0; return Math.floor(Math.max(0, lim - tFrame() / KSim.FPS)) * 50; }
function tekScore() {   // ExTekken::calcScore (the original counts the monos attached at the end; the trick items never fall off here, so the pickup counts are the same)
  const cnt = EX.tek ? EX.tek.slice() : [0, 0, 0, 0, 0, 0];
  const t = []; for (let n = 0; n < 3; n++) { let best = -1, run = 0; for (let i = 0; i < 6; i++) { if (cnt[i] >= run && cnt[i] >= TEK_MIN[i]) { best = i; run = cnt[i]; } } if (best < 0) break; t.push(best); cnt[best] = 0; }
  let sc = 0; for (const k of t) sc += Math.floor(2 ** k * 200);
  const tri = TEK_TRIPLE.find(r => r[1] === t[0] && r[2] === t[1] && r[3] === t[2]);
  const d = tri ? null : TEK_DOUBLE.find(r => r[1] === t[0] && r[2] === t[1]); if (tri) sc += tri[0]; else if (d) sc += d[0];
  EX.techs = t; EX.bonus = tri ? 3 : d ? 2 : 0; return sc;
}
// ---- Galaga (S021): the enemy flow is galaga.js. The monos are the T-set instances in the binary's order: 0 to 19 BOSSGALAGA, 20 to 27 GALBOSS, 28 to 55 GOEI, 56 to 67 TONBO, 68 to 119 GALAGA, 120 to 123 ENEMYSHOT, 124 on beam and capture models, which are never shown here
function galInit() {
  const O = S.objs; if (O.length < 149) { G.err.push('galaga: ' + O.length + ' monos'); return; }
  for (let i = 0; i < O.length; i++) { O[i].noPick = i >= 120; if (i >= 120) O[i].catchMm = 0; xshow(O[i], false); }   // the bullets, the beam and the capture models are never solid: the beam model was a 16 cm wide wall that kept the ball outside the 10 cm capture range
  S.pickRaw = true; S.noClimbAll = true;
  const ctx = {
    show: (i, on) => xshow(O[i], on),
    place: (i, x, z, a) => { const o = O[i]; if (o.state !== 'map' && o.state !== 'xhid') return; placeAt(o, x, -z, o.state === 'map'); o.rot = eulY(-a); },   // eulerView turns the other way from the path angle (the path heading is (sin a, cos a) in world x and z), so ships point along their motion
    att: i => O[i].state === 'ball',
    drop: f => galDrop(f), safe: () => !!OPT.safe,   // Easy: bullets do nothing
    // tractor beam: BOSSBEAM[0] is mono 0x7c, the three TRACTOR monos 0x88 to 0x8a, one CAPTAMA (0x8b + beam) hangs behind a boss that carries captured things
    beamPlace: (x, z) => { const o = O[124]; xshow(o, true); o.ppos = null; o.pos[0] = x; o.pos[2] = -z; o.rot = eulY(Math.PI); o.sc = 1; },
    beamOff: () => { for (const i of [124, 136, 137, 138]) xshow(O[i], false); },
    tractor: (x, z) => { for (const i of [137, 138, 136]) { const o = O[i]; xshow(o, true); o.ppos = null; o.pos[0] = x; o.pos[2] = -z; o.rot = eulY(0); o.sc = 0.5; } },
    cap: (i, x, z, sc) => { const o = O[139 + i]; if (!o) return; const was = o.state === 'map'; if (sc <= 0) { xshow(o, false); return; } xshow(o, true); placeAt(o, x, -z, was); o.rot = eulY(0); o.sc = sc; },
    attCount: () => S.attached.filter(o => o.state === 'ball').length,
    attached: () => { const keys = Object.keys(play.info); return S.attached.filter(o => o.state === 'ball').map(o => ({ mono: O.indexOf(o), type: keys.indexOf(o.n) + 1 })); },
    takeOff: mono => { const o = O[mono], k = S.attached.indexOf(o); if (k < 0) return; KSim.takeOff(S, k); const sl = GAL.slots.find(q => q.mono === mono); if (sl) { sl.dropped = true; sl.lives = 0; } o.state = 'xhid'; o.pos[0] = 1000; o.pos[2] = -1000; },   // FUN_00054b48: hidden and parked at 1000, 1000
    release: list => { const R = KSim.radius(S); for (const mono of list) { const o = O[mono], a = Math.random() * Math.PI * 2; o.state = 'map'; o.stopped = false; o.vel = null; o.ppos = o.d0 = o.m0 = o.mid = null; o.pos = [S.pos[0] + Math.cos(a) * R * 0.8, 2.851, S.pos[2] + Math.sin(a) * R * 0.8]; o.rot = eulY(a); o.top = o.pos[1] + o.hi[1]; } }   // FUN_00053cf4: back at the ball with a random turn, free to be picked up again
  };
  GAL = KGal.create(GALD, ctx, 1); EX.started = false;
}
function galRead() {   // OujiCtrlGalaga_GetMoveParam: only left and right, a dead zone of 0.3, power (|input| - 0.3) / 0.7, no dash and no U-turn
  let x = kbX(); const p = pads.S, gp = window.KPad && KPad.state; if (p) x = (p.x - p.ox) / PAD_R; else if (gp && gp.connected && gp.used > lastKb && (gp.lx || gp.rx)) x = Math.abs(gp.lx) > Math.abs(gp.rx) ? gp.lx : gp.rx; x = Math.max(-1, Math.min(1, x));
  const pw = Math.abs(x) < 0.3 ? 0 : (Math.abs(x) - 0.3) / 0.7;
  return { L: pw, R: pw, side: pw ? Math.sign(x) * (GALROLL() ? -1 : 1) : 0, pw, dash: false, flip: false };
}
// Galaga: he walks round the ball to the side away from the push, about 34 degrees at a full push and there within 5 frames, and he is back under the ball as soon as the stick is let go (136040 points video, hoL553PoUCA at 53.8 s, read frame by frame)
let galSwing = 0;
function galInp(inp) { const w = 0.6 * (inp.side || 0) * Math.max(0, Math.min(1, (Math.abs(inp.pw) - 0.35) / 0.45)); galSwing = w && Math.sign(w) === Math.sign(galSwing || w) ? galSwing + Math.max(-0.15, Math.min(0.15, w - galSwing)) : 0; if (inp.side) S.yaw = inp.side > 0 ? Math.PI / 2 : -Math.PI / 2; return { fwd: inp.pw, turn: 0, dash: false, flip: false }; }   // the ball walks sideways: the prince turns to the side for the step, then the camera yaw (0) comes back
function galFix() {   // FUN_00055338: x between -70 and 70, z fixed at -60
  S.yaw = 0; if (S.pos[0] > KGal.PLAYER_X) { S.pos[0] = KGal.PLAYER_X; if (S.v[0] > 0) S.v[0] = 0; } else if (S.pos[0] < -KGal.PLAYER_X) { S.pos[0] = -KGal.PLAYER_X; if (S.v[0] < 0) S.v[0] = 0; }
  S.pos[2] = -60; S.v[1] = 0;
  if (GAL && GAL.lockX !== null) { const dx = GAL.lockX - S.pos[0]; S.pos[0] += Math.sign(dx) * Math.min(Math.abs(dx), Math.max(Math.abs(dx) * 0.12, 0.4)); S.v[0] = 0; }   // held in the beam at its x: it is drawn in to the beam centre in a few frames instead of jumping there ('pushes sideways instead of grabbing'; the speed is a guess)
  if (GAL && GAL.pushX !== null && GAL.lockX === null) { const dx = GAL.pushX - S.pos[0]; S.pos[0] += Math.sign(dx) * (Math.abs(dx) <= 4 ? Math.abs(dx) : Math.max(Math.abs(dx) * 0.6, 2)); if (S.v[0] * dx < 0) S.v[0] = 0; }   // a used beam acts as a soft wall at its edge: a ball that rolls in is put back on the edge, one that was under it when the beam came on is pushed out in a few frames (the speed is a guess)
  if (GAL) { const keys = Object.keys(play.info); const v = KGal.virt(GAL, ty => { const i = play.info[keys[ty - 1]]; return i ? i.boxvol * i.add_ratio : 0; }); KSim.setVvol(S, v * (S.addRows && S.addRows.length ? KSim.interpRows(S.addRows, S.diam, 1) : 1)); }   // virtual volume of the captured enemies (FUN_000533b8 times the add-volume ratio, FUN_0001de50)
}
function galScore() { const keys = Object.keys(play.info); return KGal.score(GAL, S.attached.filter(o => o.state === 'ball').map(o => keys.indexOf(o.n) + 1)); }
function galDrop(f) {   // FUN_00054618: a shot throws off 20% of what is attached (at least one), picked at random; the thrown enemies are out of the game (they stop, and a stopped mono is not displayed)
  const att = S.attached.filter(o => o.state === 'ball' && S.objs.indexOf(o) < 143); const n = att.length; if (!n) return;
  let k = Math.max(Math.floor(n * f), 1); for (let i = att.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [att[i], att[j]] = [att[j], att[i]]; }
  for (const o of att.slice(0, k)) { const sl = GAL.slots.find(q => q.mono === S.objs.indexOf(o)); if (sl) { sl.dropped = true; sl.lives = 0; } o.stopLand = true; KSim.crumbleOne(S, S.attached.indexOf(o), 1.0); }
}
// The King speaks between Galaga stages: the start text index is stage % 7 + galaga stage - 1 (FUN_00041520 area, text group at 0x8783e), so pack 3's START_GAME entries 6, 7 and 8 are the stage 1, 2 and 3 lines
// ("Next is Stage 2. Concentrate!"). The port shows entries 7 and 8 over the King screen at the stage hand-over, with the game held, then starts the stage banner
function kingTalk(idx, done) {
  const KT = window.KText; if (!KT) { done(); return; }
  if (KINGTALK) { const c = KT.group('START_COM'); kinOpen({ pages: KT.pages([[KT.group('START_GAME')[idx] || ''].concat(idx === 7 ? c.slice(13, 15) : c.slice(15, 17))]), done }); return; }   // stage 2 warns about the beam, stage 3 is the last one: each block of START_COM3 ends with the '$' marker
  resLook('old');
  talk = true; $('rRetry').style.display = $('rMenu').style.display = 'none'; resIn(); $('rScore').style.display = 'none';
  const pages = KT.pages([[KT.group('START_GAME')[idx] || '']]);
  if (dlgRes) dlgRes.stop();
  dlgRes = KT.dialog($('rDlg'), pages, () => { dlgRes.stop(); $('res').style.display = 'none'; talk = false; done(); });
}
function galPre() {
  if (!EX.started) { EX.started = true; KSnd.se('galaga_11'); EX.banner = { n: 1, f: S.frame }; }   // stage intro, id 0x43
  for (const o of S.objs) if (o.state === 'map' && !o.vel && !o.path) { if (o.ppos) o.ppos = null; o.m0 = o.mid; o.mid = null; o.d0 = o.m0 || null; o.d1 = o.d0 && o.pos.slice(); }   // a ship that has stopped is not placed again, so its old position has to go or it slides into its place again on every frame
  KGal.step(GAL, { x: S.pos[0], z: KGal.PLAYER_Z, diam: S.diam });
  for (const e of GAL.events.splice(0)) {
    if (e.t === 'dive') KSnd.se('galaga_19'); else if (e.t === 'shot') KSnd.se('galaga_04'); else if (e.t === 'hit') { KSnd.se('galaga_23'); shake(0.9, 0.6, 300); } else if (e.t === 'beam') KSnd.se('galaga_05'); else if (e.t === 'beamBack') KSnd.se('galaga_09'); else if (e.t === 'rescue') KSnd.se('galaga_17');   // ids 0x3d, 0x41, 0x49   // ids 0x4b, 0x3c, 0x4f
    else if (e.t === 'stage' && (e.stage === 2 || e.stage === 3)) { const n = e.stage; kingTalk(6 + n - 1, () => { KSnd.se(n === 2 ? 'galaga_13' : 'galaga_20'); EX.banner = { n, f: S.frame }; }); }   // ids 0x45, 0x4c
    else if (e.t === 'clear' && !EX.done) { EX.done = true; S.won = true; KSnd.stopBgm(); KSnd.se('KD_SE_game_20'); }
  }
}
function tekSeq() {   // FUN_00032880: state 2 waits for kuma_down (id 46) and 31 frames (1 when there is no trick), state 3 plays one 15 frame pulse per step (a 60 frame one for the fourth) with the sounds of ids 47 to 52, then the run ends
  const q = EX.seq, tc = EX.techs.length, b = EX.bonus || 0;
  if (q.st === 2) {
    if (++q.c < 29 || q.c < q.dur) return;   // kuma_down is 0.94 s = 29 frames
    const n = Math.max(tc, 1) + (b > 0 ? b - 1 : 0); q.pd = n === 1 ? 1 : n + 1; q.st = 3; q.i = 0; q.p = 15;
    KSnd.se(EX.tech ? 'kuma_waza01' : 'kuma_dm_l_02'); return;
  }
  if (q.st !== 3 || --q.p > 0) return;
  q.p = 15; const i0 = q.i++;
  if (q.i >= q.pd) { q.st = 4; S.won = true; KSnd.stopBgm(); KSnd.se('KD_SE_game_20'); return; }
  const at = b === 2 ? 'kuma_at_m_02' : null;
  const snd = i0 === 0 ? 'kuma_waza02' : i0 === 1 ? (tc === 2 ? at : 'kuma_waza03') : i0 === 2 ? (b === 3 ? 'kuma_at_m_03' : at) : null;
  if (snd) KSnd.se(snd);
  if (i0 === 3) q.p = 60;
}
function exTick() {
  if (EXG === 2 && !EX.hit) { const R = S.diam / 2; for (const o of S.objs) if (o.n === 'HEIHACHI' && o.state === 'map' && Math.hypot(o.pos[0] - S.pos[0], o.pos[1] - S.pos[1], o.pos[2] - S.pos[2]) <= R + o.maxlen) { EX.hit = true; EX.freezeF = S.frame; EX.tech = tekScore(); EX.score = EX.tech + tekTimeBonus(); if (!o.noStatueRoll && (EX.techs.length || S.diam * 10 >= o.catchMm)) { const sv = [o.pos[0] - S.pos[0], o.pos[1] - S.pos[1], o.pos[2] - S.pos[2]]; KSim.attachMono(S, o, sv); } /* only with at least one trick, or with a ball over the statue's own catch size (445.7 cm): MonoHit.cppi sets sw_size ON when techCount is not 0; without a trick the run just ends. The statue is rolled up when it triggers the run's end: it counts and adds its size */ EX.seq = { c: 0, st: 2, dur: EX.techs.length ? 31 : 1, i: 0, p: 15, pd: 0 }; KSnd.se('kuma_down'); break; } }   // touching the statue (mono name index 0x1a, MonoHit) sets clearFlag 1 and plays id 46; the run is over when the trick popup (FUN_00032880) reaches clearFlag 4
  if (EXG === 2 && EX.seq) tekSeq();
  if (EXG === 3 && GAL) EX.score = galScore();
  if (EXG === 1 && PAC) { pacPost(); if (EX.dots && pacRemain() === 0) { S.won = true; KSnd.stopBgm(); KSnd.se('KD_SE_game_20'); } }   // Game::sCheck1P: no pac-dot or pellet left on the map is a success (GameClear.cppi)
}

// ---- exact size mode ----
// Roll to the target size, then "Stop with This Size" in the pause menu (the King's own line asks for it). Target and tolerance come from the stage's MISSION_DATA_EXT.
const perfMm = () => Math.max(5, Math.floor((play.mis.exact_mm || 0) * 0.01 + 1e-9));   // the Perfect option counts a miss of 1 percent of the goal or less (5 mm at least, for the 45 cm of Kids' Room)
function exactRaw() { return Math.abs(Math.floor(S.diam * 10 + 1e-6) - play.mis.exact_mm); }   // the real miss in whole mm
const endDiam = () => MODE === 'exact' && exactErr() === 0 ? S.goal : S.diam;   // a Perfect shows the target itself
function exactErr() { const e = exactRaw(); return OPT.perfect && e <= perfMm() ? 0 : e; }   // whole mm away from the target; with the Perfect option a miss of perfMm or less counts as exact for the King's line and the label

// ---- gamepad (pad.js): Start pauses, B resumes, the pause menu and the result card work with the D-pad and A ----
if (window.KPad) {
  KPad.on('start', () => { if (kin && !paused) { kinSkipIt(); return; } if (resShown && dlgRes && $('rRetry').style.display !== 'block') { dlgRes.next(); return; } if (G.ready && !(S && (S.won || lost))) setPause(!paused); });
  KPad.ownEsc = true;   // Esc also opens the pause menu, so this page has it
  for (const a of ['stop', 'again', 'sound', 'pause']) KPad.on(a, () => { if (!kin) doAct(a); });
  KPad.on('menuback', () => { if (paused) PM.leave(); });
  KPad.navRoot(() => kin && !paused ? $('kin') : paused ? $('pause') : ($('res') && $('res').style.display !== 'none' && $('res').style.display ? $('res') : null));
}
// the pause menu (pause.js): opened by the tab, the keys, and when the page is hidden
function setPause(on, s) { if (S && (S.won || lost)) on = false; if (on === paused && !s) return; if (on) { paused = true; if (!s && !document.hidden) KSnd.se('KD_SE_common_00'); PM.open(s); } else PM.close(); }
$('bPause').onclick = () => setPause(true);
$('bStop').onclick = () => { if (S && !S.won && !lost) { KSnd.se('KD_SE_common_00'); setPause(true, MODE === 'exact' ? 'stop' : 'quit'); } };   // a visible way to end Exact Size and Eternal, with the same question
document.addEventListener('visibilitychange', () => { if (document.hidden && S && !S.won && !lost) setPause(true); });
if (window.KUprez) setTimeout(() => KUprez.use(/KING|GiRes/), 3000);   // the bigger pictures for the results, when the menu or the import has made them
