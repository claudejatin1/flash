// Sculpts every humanoid in the game from signed-distance muscles, meshes them with
// surface nets, bakes skin weights + ambient occlusion, and writes assets/bodies.js.
// Run:  node tools/build-bodies.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));

export const J = { // bind-pose joints (metres), character faces +z, left = +x
  hips: [0, .98, 0], spine: [0, 1.1, 0], chest: [0, 1.27, 0], neck: [0, 1.51, -.012], head: [0, 1.6, .005],
  armL: [.19, 1.455, -.012], foreL: [.412, 1.269, -.02], handL: [.607, 1.105, .004],
  legL: [.095, .95, 0], shinL: [.112, .51, .008], footL: [.12, .085, -.025], toeL: [.13, .03, .1],
};
const R = v => [-v[0], v[1], v[2]];
for (const k of Object.keys(J)) if (k.endsWith('L')) J[k.slice(0, -1) + 'R'] = R(J[k]);
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'toeL', 'legR', 'shinR', 'footR', 'toeR'];

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
function prim(o) {
  if (o.t === 'E') {
    const [cx, cy, cz] = o.c, [rx, ry, rz] = o.r, ca = Math.cos(o.a || 0), sa = Math.sin(o.a || 0), cb = Math.cos(o.b || 0), sb = Math.sin(o.b || 0);
    return (x, y, z) => {
      x -= cx; y -= cy; z -= cz;
      let y2 = y * ca + z * sa, z2 = -y * sa + z * ca;      // tilt about x
      let x2 = x * cb + y2 * sb; y2 = -x * sb + y2 * cb;     // tilt about z
      const k0 = len(x2 / rx, y2 / ry, z2 / rz), k1 = len(x2 / (rx * rx), y2 / (ry * ry), z2 / (rz * rz));
      return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    };
  }
  const [ax, ay, az] = o.p, bx = o.q[0] - ax, by = o.q[1] - ay, bz = o.q[2] - az, L = bx * bx + by * by + bz * bz, r1 = o.r1, r2 = o.r2, sx = o.sx || 1;
  return (x, y, z) => {
    x -= ax; y -= ay; z -= az;
    let h = (x * bx + y * by + z * bz) / L; h = h < 0 ? 0 : h > 1 ? 1 : h;
    return len((x - bx * h) / sx, y - by * h, z - bz * h) - (r1 + (r2 - r1) * h);
  };
}
const C = (p, q, r1, r2, k = .03, g = 0, sx) => ({ t: 'C', p, q, r1, r2, k, g, sx });
const E = (c, r, k = .03, g = 0, a = 0, b = 0) => ({ t: 'E', c, r, k, g, a, b });
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const off = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];

// Regions: 0 skin 1 top 2 trousers 3 shoes 4 hair/hat 5 armour 6 accent(glow) 7 gloves
function sculpt(o) {
  const m = o.m ?? 1, w = o.w ?? 1, waist = o.waist ?? 1, P = [];
  const S = J.armL, El = J.foreL, W = J.handL, H = J.legL, K = J.shinL, A = J.footL, T = J.toeL;
  const top = o.top ?? 1, leg = o.leg ?? 2, arm = o.arm ?? top, boot = o.boot ?? 3, hand = o.hand ?? 0;
  // torso
  P.push(E([0, 1.33, -.005], [.158 * w, .165, .102 * m], .04, top));
  P.push(E([0, 1.13, .002], [.118 * waist, .15, .085 * waist], .06, top));
  P.push(E([0, .985, -.005], [.135 * (o.hip ?? 1), .1, .1], .06, leg));
  P.push(E([.074 * w, 1.385, .062 * m], [.09 * m, .062 * m, .05 * m], .022, top, .15, -.12));      // pecs
  P.push(E([.125 * w, 1.29, -.035], [.05 * m, .13, .06 * m], .035, top, 0, .22));                     // lats
  P.push(E([.075 * w, 1.42, -.075], [.075 * m, .085, .038 * m], .035, top));                          // upper back
  P.push(C([.02, 1.52, -.03], off(S, -.03, .025, -.01), .045 * m, .042 * m, .04, top));               // traps
  if (m >= 1 && !o.soft) {
    for (let i = 0; i < 3; i++) P.push(E([.032, 1.225 - i * .058, .078 - i * .002], [.029, .025, .016], .012, top)); // abs
    P.push(E([.092, 1.14, .035], [.026, .085, .045], .025, top, 0, -.1));                              // obliques
  }
  P.push(E([.062, .945, -.062], [.078, .085, .065], .035, leg));                                       // glutes
  P.push(C([0, 1.47, -.014], [0, 1.6, .0], .058 * (o.neck ?? m), .052 * (o.neck ?? 1), .03, o.neckG ?? 0));
  // arm
  P.push(E(off(S, .012, .002, 0), [.066 * m, .07 * m, .066 * m], .03, arm, 0, -.7));
  P.push(C(S, El, .048 * m, .038 * m, .025, arm));
  P.push(E(off(mix(S, El, .5), .004, .006, .02), [.034 * m, .078, .032 * m], .02, arm, 0, .876));
  P.push(E(off(mix(S, El, .45), 0, 0, -.022), [.036 * m, .085, .032 * m], .02, arm, 0, .876));
  P.push(C(El, W, .038 * m, .026 * m, .02, o.foreG ?? arm));
  P.push(E(mix(El, W, .28), [.042 * m, .082, .04 * m], .02, o.foreG ?? arm, 0, .87));
  // fist
  const hd = [.77, -.64, 0], hp = (t, y, z) => [W[0] + hd[0] * t + .64 * y, W[1] + hd[1] * t + .77 * y, W[2] + z];
  const hs = o.hs ?? 1;
  P.push(E(hp(.045 * hs, 0, .004), [.04 * hs, .021 * hs, .042 * hs], .015, hand, 0, -.7));
  for (let i = 0; i < 4; i++) { const z = (.033 - i * .021) * hs; P.push(C(hp(.078 * hs, .002, z), hp(.092 * hs, -.026 * hs, z), .0115 * hs, .0108 * hs, .006, hand)); P.push(C(hp(.092 * hs, -.026 * hs, z), hp(.062 * hs, -.038 * hs, z), .0108 * hs, .01 * hs, .005, hand)); }
  P.push(C(hp(.03 * hs, -.008, .038 * hs), hp(.075 * hs, -.03 * hs, .043 * hs), .0135 * hs, .011 * hs, .008, hand));
  // leg
  const lm = o.lm ?? m;
  P.push(C(H, K, .082 * lm, .05 * lm, .035, leg));
  P.push(E(off(mix(H, K, .42), .012, 0, .026), [.056 * lm, .165, .05 * lm], .03, leg));                // quads
  P.push(E(off(mix(H, K, .5), 0, 0, -.03), [.05 * lm, .15, .044 * lm], .03, leg));                     // hams
  P.push(E(off(K, .001, .01, .028), [.036 * lm, .042, .026], .02, leg));                                // knee
  P.push(C(K, A, .046 * lm, .03 * lm, .03, o.shinG ?? leg));
  P.push(E(off(mix(K, A, .3), .004, 0, -.028), [.046 * lm, .11, .042 * lm], .025, o.shinG ?? leg));     // calf
  P.push(C(off(A, 0, -.03, -.015), off(T, 0, .012, 0), .042, .034, .025, boot));
  P.push(C(off(T, 0, .008, 0), off(T, .004, .002, .055), .035, .026, .02, boot));
  P.push(E(off(A, 0, -.045, -.03), [.036, .034, .042], .02, boot));
  // head
  if (o.head === 'helmet') {
    P.push(E([0, 1.705, -.002], [.088, .115, .108], .02, 5));
    P.push(E([0, 1.632, .042], [.057, .052, .06], .035, 5));
    P.push(C([.05, 1.64, .02], [.02, 1.6, .075], .026, .02, .03, 5));
    P.push(C([0, 1.79, .055], [0, 1.835, -.085], .016, .012, .03, 5));
    P.push(C([0, 1.835, -.085], [0, 1.82, -.2], .012, .004, .02, 5));
    P.push(C([.083, 1.69, .01], [.092, 1.725, -.09], .017, .013, .02, 5));
    P.push(C([.092, 1.725, -.09], [.082, 1.765, -.185], .013, .004, .014, 5));
  } else if (o.head === 'crown') {
    P.push(E([0, 1.705, -.002], [.086, .118, .106], .02, 5));
    P.push(E([0, 1.625, .04], [.05, .056, .058], .03, 5));
    P.push(C([0, 1.6, .075], [0, 1.555, .09], .02, .006, .02, 5));
    P.push(C([.03, 1.8, .03], [.05, 1.93, -.05], .02, .003, .02, 5));
    P.push(C([.07, 1.76, .01], [.12, 1.87, -.07], .018, .003, .02, 5));
    P.push(C([.085, 1.7, -.02], [.155, 1.77, -.1], .016, .003, .02, 5));
  } else {
    P.push(E([0, 1.715, -.012], [.077, .1, .095], .02, 0));
    P.push(E([0, 1.655, .03], [.055, .062, .058], .03, 0));
    P.push(E([0, 1.615, .055], [.028, .02, .02], .02, 0));
    P.push(C([0, 1.715, .083], [0, 1.678, .1], .009, .013, .012, 0));
    P.push(E([.032, 1.728, .078], [.026, .01, .014], .012, 0));
    P.push(E([.079, 1.695, -.005], [.012, .028, .018], .008, 0));
    P.push(E([0, 1.648, .083], [.024, .009, .01], .01, 0));
    if (o.hair === 'short') { P.push(E([0, 1.745, -.022], [.084, .092, .098], .012, 4)); }
    if (o.hair === 'long') { P.push(E([0, 1.745, -.024], [.09, .095, .1], .012, 4)); P.push(E([0, 1.62, -.07], [.085, .16, .05], .03, 4)); P.push(C([.075, 1.73, .01], [.082, 1.57, .005], .022, .014, .02, 4)); }
    if (o.hair === 'beanie') { P.push(E([0, 1.765, -.015], [.09, .08, .102], .006, 4)); P.push(E([0, 1.728, -.012], [.093, .018, .107], .006, 4)); }
    if (o.hair === 'cap') { P.push(E([0, 1.76, -.015], [.088, .072, .102], .006, 4)); P.push(E([0, 1.752, .1], [.062, .01, .07], .008, 4, .15)); }
    if (o.hair === 'hood') { P.push(E([0, 1.725, -.035], [.1, .118, .104], .02, 1)); P.push(E([0, 1.56, -.03], [.1, .06, .085], .04, 1)); }
    if (o.hair === 'mask') { P.push(E([0, 1.71, -.006], [.084, .108, .102], .01, 5)); P.push(E([0, 1.63, .06], [.05, .05, .05], .015, 5)); }
  }
  // clothing + armour
  if (o.jacket) { P.push(E([0, 1.12, 0], [.158, .2, .118], .05, 1)); P.push(C([.08, .98, 0], [.05, 1.0, .06], .07, .06, .04, 1)); P.push(C([.02, 1.5, .02], [.075, 1.49, -.03], .035, .035, .02, 1)); }
  if (o.vest) { P.push(E([0, 1.29, .02], [.165, .17, .125], .015, 5)); for (const x of [.045, .12]) P.push(E([x, 1.17, .125], [.032, .045, .026], .01, 5)); P.push(E([0, 1.32, -.1], [.1, .12, .05], .015, 5)); }
  if (o.plates) {
    P.push(E(off(S, .035, .045, 0), [.1, .06, .1], .012, 5, 0, -.45)); P.push(E(off(S, .05, .0, 0), [.09, .05, .092], .01, 5, 0, -.5));
    P.push(E([.085, 1.38, .1], [.1, .085, .05], .014, 5, .15)); P.push(E([0, 1.2, .1], [.1, .09, .035], .015, 5));
    P.push(C(mix(El, W, .15), mix(El, W, .95), .068, .062, .012, 5)); P.push(C(off(K, 0, -.02, .02), off(A, 0, .08, .01), .07, .06, .015, 5)); P.push(E(off(K, 0, .03, .04), [.055, .06, .04], .012, 5));
    P.push(E([0, 1.36, -.12], [.12, .14, .07], .02, 5)); P.push(C([.06, 1.45, -.17], [.07, 1.58, -.2], .032, .026, .01, 6));
  }
  if (o.hero) { // layered aero suit: collar, yoke, belt, gauntlets, knee + heel vanes
    P.push(E([0, 1.515, -.012], [.07, .03, .07], .012, 5));
    P.push(E(off(S, .018, .03, -.002), [.064, .042, .068], .01, 5, 0, -.6));
    P.push(E([0, 1.025, .0], [.133, .019, .1], .008, 5));
    P.push(C(mix(El, W, .42), mix(El, W, .97), .041, .034, .008, 5));
    P.push(C(off(mix(El, W, .8), .012, .03, -.016), off(mix(El, W, .2), .028, .05, -.05), .012, .003, .012, 5));
    P.push(E(off(K, .001, .005, .034), [.034, .056, .024], .008, 5));
    P.push(C(off(mix(K, A, .5), 0, 0, 0), off(A, 0, .02, 0), .047, .039, .01, 3));
    P.push(C(off(A, .01, .07, -.03), off(A, .02, .15, -.085), .014, .003, .014, 5));
  }
  if (o.villain) {
    P.push(E(off(S, .03, .045, -.01), [.07, .035, .07], .012, 5, 0, -.3));
    P.push(C(off(S, .03, .06, -.01), off(S, .1, .16, -.06), .02, .003, .015, 5));
    P.push(C(off(S, .06, .04, -.01), off(S, .15, .1, -.06), .017, .003, .015, 5));
    P.push(C(mix(El, W, .3), mix(El, W, .95), .042, .034, .01, 5));
    P.push(C(off(El, 0, .02, -.02), off(El, .06, .07, -.12), .015, .003, .015, 5));
    P.push(E(off(K, 0, .02, .035), [.035, .07, .028], .01, 5)); P.push(E([0, 1.03, 0], [.134, .022, .1], .01, 5));
  }
  if (o.skirt) P.push(C([.05, .98, 0], [.07, .74, 0], .1, .115, .05, 2));
  P.forEach(p => p.f = prim(p));
  return P;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function sdfOf(P) {
  const n = P.length, F = P.map(p => p.f), K = P.map(p => p.k);
  return (x, y, z) => { x = Math.abs(x); let d = F[0](x, y, z); for (let i = 1; i < n; i++) d = smin(d, F[i](x, y, z), K[i]); return d; };
}
function mesh(P, cell) {
  const f = sdfOf(P), lo = [-.86, -.03, -.3], hi = [.86, 1.99, .3];
  const N = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 1), [nx, ny, nz] = N;
  lo[0] = -(nx - 1) / 2 * cell; // symmetric grid
  const g = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[id(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const vi = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, sx = 0, sy = 0, sz = 0;
    const e = (a, b, ax, ay, az, bx, by, bz) => { const va = g[a], vb = g[b]; if ((va < 0) !== (vb < 0)) { const t = va / (va - vb); sx += ax + (bx - ax) * t; sy += ay + (by - ay) * t; sz += az + (bz - az) * t; c++; } };
    const v = (a, b, d) => id(i + a, j + b, k + d);
    for (let q = 0; q < 4; q++) { const a = q & 1, b = q >> 1; e(v(0, a, b), v(1, a, b), 0, a, b, 1, a, b); e(v(a, 0, b), v(a, 1, b), a, 0, b, a, 1, b); e(v(a, b, 0), v(a, b, 1), a, b, 0, a, b, 1); }
    if (c) { vi[id(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + sx / c) * cell, lo[1] + (j + sy / c) * cell, lo[2] + (k + sz / c) * cell); }
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, k)] < 0;
    if (s !== g[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !s);
    if (s !== g[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !s);
    if (s !== g[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !s);
  }
  // project to surface, normals, ao, regions, weights
  const n = pos.length / 3, h = .0025, out = { n, pos, idx, nor: [], ao: [], reg: [], si: [], sw: [] };
  const seg = {
    hips: [[-.07, .985, 0], [.07, .985, 0], .115], spine: [[0, 1.07, 0], [0, 1.2, 0], .125], chest: [[-.07, 1.34, 0], [.07, 1.34, 0], .155], neck: [J.neck, [0, 1.57, 0], .06], head: [[0, 1.63, 0], [0, 1.8, 0], .09],
    armL: [off(J.armL, .015, -.005, 0), J.foreL, .055], foreL: [J.foreL, J.handL, .046], handL: [J.handL, [.69, 1.03, 0], .042],
    legL: [off(J.legL, .01, -.06, 0), J.shinL, .082], shinL: [J.shinL, J.footL, .056], footL: [J.footL, [.125, .035, .06], .045], toeL: [J.toeL, [.134, .03, .16], .04],
  };
  for (const k of Object.keys(seg)) if (k.endsWith('L')) seg[k.slice(0, -1) + 'R'] = [R(seg[k][0]), R(seg[k][1]), seg[k][2]];
  const SG = BONES.map(b => seg[b]);
  for (let i = 0; i < n; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz;
    for (let it = 0; it < 2; it++) {
      gx = f(x + h, y, z) - f(x - h, y, z); gy = f(x, y + h, z) - f(x, y - h, z); gz = f(x, y, z + h) - f(x, y, z - h);
      const l = len(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      const d = Math.max(-cell * .4, Math.min(cell * .4, f(x, y, z))); x -= gx * d; y -= gy * d; z -= gz * d;
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; out.nor.push(gx, gy, gz);
    let ao = 0; for (const [s, w] of [[.02, .4], [.05, .35], [.11, .25]]) ao += w * Math.max(0, Math.min(1, f(x + gx * s, y + gy * s, z + gz * s) / s));
    out.ao.push(ao);
    let best = 9, reg = 0; const ax = Math.abs(x); for (const p of P) { const d = p.f(ax, y, z); if (d < best) { best = d; reg = p.g; } } out.reg.push(reg);
    const W = SG.map(([a, b, r], bi) => {
      const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]; let t = ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz); t = Math.max(0, Math.min(1, t));
      const d = len(x - a[0] - bx * t, y - a[1] - by * t, z - a[2] - bz * t) / r; return [bi, 1 / (Math.pow(d, 5) + .02)];
    }).sort((p, q) => q[1] - p[1]).slice(0, 4);
    const cut = W[0][1] * .03; let s = 0; for (const q of W) { if (q[1] < cut) q[1] = 0; s += q[1]; }
    let ws = W.map(q => Math.round(q[1] / s * 255)); ws[0] += 255 - ws.reduce((a, b) => a + b);
    out.si.push(...W.map(q => q[0])); out.sw.push(...ws);
  }
  return out;
}
function pack(m) {
  const wide = m.n > 65535, bytes = m.n * 19 + m.idx.length * 2; if (wide) throw Error('too many verts');
  const b = Buffer.alloc(bytes); let o = 0;
  for (const v of m.pos) { b.writeInt16LE(Math.round(v / 2.5 * 32767), o); o += 2; }
  for (const v of m.idx) { b.writeUInt16LE(v, o); o += 2; }
  for (let i = 0; i < m.n; i++) { for (let k = 0; k < 3; k++) b.writeInt8(Math.round(m.nor[i * 3 + k] * 127), o++); b.writeInt8(Math.round(m.ao[i] * 127), o++); }
  for (const v of m.si) b.writeUInt8(v, o++); for (const v of m.sw) b.writeUInt8(v, o++); for (const v of m.reg) b.writeUInt8(v, o++);
  return { n: m.n, i: m.idx.length, d: b.toString('base64') };
}
const HERO = { m: 1.0, w: 1.02, waist: .98, head: 'helmet', hero: 1, hand: 5, neckG: 1 };
const VILL = { m: 1.04, w: 1.06, waist: .9, head: 'crown', villain: 1, hand: 5, neckG: 1, boot: 5 };
const SETS = {
  hero: [HERO, .0125], heroLo: [HERO, .024],
  villain: [VILL, .016], villainLo: [VILL, .026],
  thug: [{ m: 1.02, hair: 'hood', jacket: 1, soft: 1, hand: 7 }, .021],
  gunner: [{ m: 1.0, hair: 'cap', vest: 1, soft: 1, hand: 7 }, .021],
  sprinter: [{ m: .95, waist: .95, hair: 'mask', hand: 5, foreG: 5, shinG: 5 }, .021],
  brute: [{ m: 1.4, w: 1.3, waist: 1.35, lm: 1.25, hip: 1.25, hs: 1.45, neck: 1.2, hair: 'mask', plates: 1, hand: 7 }, .021],
  man: [{ m: .92, waist: 1.02, hair: 'short', jacket: 1, soft: 1 }, .032],
  man2: [{ m: .9, waist: 1.0, hair: 'cap', soft: 1, foreG: 0 }, .032],
  woman: [{ m: .78, w: .88, waist: .88, hip: 1.04, lm: .92, hair: 'long', soft: 1, foreG: 0, neck: .8 }, .032],
  woman2: [{ m: .78, w: .88, waist: .9, hip: 1.04, lm: .9, hair: 'long', soft: 1, skirt: 1, shinG: 0, neck: .8 }, .032],
};
let js = '// Generated by tools/build-bodies.mjs. Do not edit by hand.\nexport const BONES = ' + JSON.stringify(BONES) + ';\nexport const JOINTS = ' + JSON.stringify(J) + ';\nexport const BODIES = {\n';
for (const [k, [o, c]] of Object.entries(SETS)) { const m = mesh(sculpt(o), c), p = pack(m); console.log(k, m.n, 'verts', m.idx.length / 3, 'tris', (p.d.length / 1024 | 0) + 'KB'); js += `  ${k}: { n: ${p.n}, i: ${p.i}, d: '${p.d}' },\n`; }
fs.writeFileSync(path.join(here, '../assets/bodies.js'), js + '};\n');
