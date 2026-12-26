// Meridian Bay: procedural districts, landmarks, colliders and the surface shaders they share.
import * as THREE from 'three';
import { G, U, V3, N, P, HALF, ROAD, PAD, WATER, RIVER, BRIDGES, HWY, UNDER, line, blockC, clamp, lerp, rng, hyp, TAU, SKY_GLSL, HASH_GLSL } from './core.js';
import { L, TILE, signTexture } from './textures.js';

// ------------------------------------------------------------------ colliders
const CELL = 40, OFFC = 60;
export class Colliders {
  constructor() { this.map = new Map(); this.stamp = 0; this.all = []; this.ramps = []; }
  key(x, z) { return (Math.floor(x / CELL) + OFFC) * 1024 + Math.floor(z / CELL) + OFFC; }
  add(c) {
    c.s = 0; this.all.push(c);
    for (let i = Math.floor(c.x0 / CELL); i <= Math.floor(c.x1 / CELL); i++) for (let j = Math.floor(c.z0 / CELL); j <= Math.floor(c.z1 / CELL); j++) { const k = (i + OFFC) * 1024 + j + OFFC; let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(c); }
    return c;
  }
  box(x0, x1, y0, y1, z0, z1, kind = 'wall') { return this.add({ x0, x1, y0, y1, z0, z1, kind }); }
  cyl(cx, cz, r, y0, y1, kind = 'wall') { return this.add({ cyl: 1, cx, cz, r, x0: cx - r, x1: cx + r, z0: cz - r, z1: cz + r, y0, y1, kind }); }
  remove(c) { for (const a of this.map.values()) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } }
  near(x, z, r, out) {
    out.length = 0; const st = ++this.stamp;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const a = this.map.get((i + OFFC) * 1024 + j + OFFC); if (a) for (const c of a) if (c.s !== st) { c.s = st; out.push(c); } }
    return out;
  }
  // distance along a ray to the first solid, or max
  ray(o, d, max, skipThin) {
    let best = max; const st = ++this.stamp; const steps = Math.ceil(max * hyp(d.x, d.z) / (CELL * .5)) + 1;
    for (let s = 0; s <= steps; s++) {
      const t0 = max * s / steps; if (t0 > best + CELL) break;
      const a = this.map.get(this.key(o.x + d.x * t0, o.z + d.z * t0)); if (!a) continue;
      for (const c of a) { if (c.s === st) continue; c.s = st; if (skipThin && c.kind === 'rail') continue; const t = rayBox(o, d, c); if (t < best) best = t; }
    }
    if (d.y < -1e-4) { const t = ((o.y < -.5 ? UNDER.y : 0) - o.y) / d.y; if (t > 0 && t < best) best = t; }
    return best;
  }
}
function rayBox(o, d, c) {
  let t0 = 0, t1 = 1e9;
  for (const [p, v, a, b] of [[o.x, d.x, c.x0, c.x1], [o.y, d.y, c.y0, c.y1], [o.z, d.z, c.z0, c.z1]]) {
    if (Math.abs(v) < 1e-7) { if (p < a || p > b) return 1e9; } else { let q = (a - p) / v, r = (b - p) / v; if (q > r) { const s = q; q = r; r = s; } if (q > t0) t0 = q; if (r < t1) t1 = r; if (t0 > t1) return 1e9; }
  }
  return t0;
}

// ------------------------------------------------------------------ geometry builder
class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; this.l = []; this.c = []; this.i = []; this.v = 0; }
  quad(a, b, c, d, n, uv, layer, seed, col, glow = 0) {
    this.p.push(...a, ...b, ...c, ...d); const nx = n[0] * 127, ny = n[1] * 127, nz = n[2] * 127;
    for (let k = 0; k < 4; k++) { this.n.push(nx, ny, nz); this.l.push(layer, seed); this.c.push(col[0] * 255, col[1] * 255, col[2] * 255, (1 - glow) * 255); }
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); const v = this.v; this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
  }
  // extruded convex footprint; windows are snapped so none are ever cut in half
  prism(poly, y0, y1, layer, seed, col, o = {}) {
    const m = poly.length, [tw, th] = TILE[layer], snap = layer < 8, ny = snap ? (layer === 5 ? 1 : 4) : 1, nx = layer === 5 ? 3 : 4;
    const v1 = snap ? Math.max(1, Math.round((y1 - y0) / th * ny)) / ny : (y1 - y0) / th;
    for (let i = 0; i < m; i++) {
      const a = poly[i], b = poly[(i + 1) % m], dx = b[0] - a[0], dz = b[1] - a[1], w = hyp(dx, dz); if (w < .02) continue;
      const u1 = snap ? Math.max(w < 1.6 ? .25 : 1, Math.round(w / tw * nx)) / nx : w / tw, n = [dz / w, 0, -dx / w];
      this.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], n, [0, 0, u1, v1], layer, seed, col, o.glow);
    }
    if (!o.open) this.cap(poly, y1, o.top ?? L.roof, seed, o.topCol ?? [1, 1, 1], 1, o.glow);
    if (o.under) this.cap(poly, y0, L.trim, seed, [.6, .6, .6], -1);
  }
  cap(poly, y, layer, seed, col, dir = 1, glow = 0) {
    const [tw, th] = TILE[layer], v = this.v;
    for (const q of poly) { this.p.push(q[0], y, q[1]); this.n.push(0, 127 * dir, 0); this.l.push(layer, seed); this.c.push(col[0] * 255, col[1] * 255, col[2] * 255, (1 - glow) * 255); this.u.push(q[0] / tw, q[1] / th); }
    for (let i = 1; i < poly.length - 1; i++) dir > 0 ? this.i.push(v, v + i + 1, v + i) : this.i.push(v, v + i, v + i + 1);
    this.v += poly.length;
  }
  box(x0, x1, y0, y1, z0, z1, layer, seed, col, o) { this.prism([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y0, y1, layer, seed, col, o); }
  tri(a, b, c, n, layer, seed, col) { this.quad(a, b, c, c, n, [0, 0, 1, 1], layer, seed, col); }
  // sloped slab between two edges, for roofs, ramps and awnings
  slope(a, b, c, d, layer, seed, col, glow) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = hyp(...n) || 1, [tw, th] = TILE[layer];
    this.quad(a, b, c, d, n.map(q => q / l), [0, 0, hyp(...e) / tw, hyp(...f) / th], layer, seed, col, glow);
  }
  beam(a, b, r, col, glow = 0, layer = L.trim) { // square strut between two points
    const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = Math.abs(d.y) > .9 ? new V3(1, 0, 0) : new V3(0, 1, 0), x = new V3().crossVectors(d, s).normalize().multiplyScalar(r), y = new V3().crossVectors(x, d).normalize().multiplyScalar(r);
    const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => [x.x * p + y.x * q, x.y * p + y.y * q, x.z * p + y.z * q]);
    for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4], n = [p[0] + q[0], p[1] + q[1], p[2] + q[2]], l = hyp(...n); this.quad([a[0] + q[0], a[1] + q[1], a[2] + q[2]], [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]], n.map(k => k / l), [0, 0, .1, 1], layer, 3, col, glow); }
  }
  build() {
    const g = new THREE.BufferGeometry(); if (!this.v) return g;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('aL', new THREE.BufferAttribute(new Uint8Array(this.l), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true));
    g.setIndex(this.v > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); this.p = this.n = this.u = this.l = this.c = this.i = null; return g;
  }
}
const ngon = (cx, cz, r, n, a0 = 0, sq = 1) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * TAU; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r * sq]; });
const chamf = (x0, x1, z0, z1, c) => [[x0 + c, z0], [x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c]];
const inset = (x0, x1, z0, z1, d) => [x0 + d, x1 - d, z0 + d, z1 - d];

// ------------------------------------------------------------------ surface shaders
const POOL = /* glsl */`
uniform vec4 uHero; uniform vec3 uHeroCol; uniform float uWet; uniform vec2 uOrg; uniform vec4 uQuake;
vec2 gridF(vec3 w){ return (fract((w.xz - uOrg) / ${P}. + .5) - .5) * ${P}.; }
float lampPools(vec3 w){ vec2 f = gridF(w); vec2 a = vec2(abs(fract(f.x/32.5)-.5), abs(fract(f.y/32.5)-.5))*32.5; vec2 b = abs(abs(f)-10.2);
  float d1 = a.y*a.y + b.x*b.x, d2 = a.x*a.x + b.y*b.y; return (exp(-d1*.018) + exp(-d2*.018)) * step(-1., w.y) * step(w.y, 4.); }
vec3 heroLight(vec3 w, vec3 n){ vec3 d = uHero.xyz - w; float r2 = dot(d,d); return uHeroCol * uHero.w * max(dot(n, d)*inversesqrt(r2+.01)*.6+.4, 0.) / (1. + r2*.09); }`;

export function surfaceMaterial(road) {
  const q = G.q, M = q.pbr ? THREE.MeshStandardMaterial : THREE.MeshLambertMaterial;
  const m = new M({ vertexColors: false }); if (q.pbr) { m.roughness = .8; m.metalness = 0; m.envMapIntensity = .6; }
  m.customProgramCacheKey = () => 'surf' + road + q.pbr + q.interior;
  m.onBeforeCompile = s => {
    for (const k of ['uTime', 'uFx', 'uNight', 'uWet', 'uSlip', 'uEra', 'uSunDir', 'uSunCol', 'uSkyTop', 'uSkyHor', 'uHero', 'uHeroCol', 'uFlash', 'uOrg', 'uAlb', 'uNrm', 'uQuake']) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 aL; attribute vec4 color; varying vec2 vU; varying vec3 vW, vWN; varying vec4 vC; flat varying vec2 vL2;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vU = uv; vW = (modelMatrix * vec4(position, 1.)).xyz; vWN = normal; vC = color; vL2 = aL;`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>
uniform highp sampler2DArray uAlb, uNrm; varying vec2 vU; varying vec3 vW, vWN; varying vec4 vC; flat varying vec2 vL2;
${SKY_GLSL}${HASH_GLSL}${POOL}
vec3 gWN; float gWin, gRough, gH; vec3 gEm; float gWater;`);
    const road_ = `
 vec2 f = gridF(vW), af = abs(f); vec3 col = texture(uAlb, vec3(vW.xz/16., 14.)).rgb; vec4 nr = texture(uNrm, vec3(vW.xz/16., 14.));
 float big = vn(vW.xz*.05); col *= .8 + .4*big;
 bool rx = af.x < 9.05, rz = af.y < 9.05; vec2 lat = rx && !rz ? f : f.yx; float al = abs(lat.x), lo = abs(lat.y); float px = fwidth(lat.x) + .001, py = fwidth(lat.y) + .001; float pmk = 0., pye = 0.;
 if (rx != rz) {
  col *= 1. - .16*exp(-pow((abs(al-4.5)-.9)*1.7, 2.));
  pye = (1.-smoothstep(.07, .07+px, abs(al-.17))) * step(14., lo);
  pmk = (1.-smoothstep(.07, .07+px, abs(al-4.5))) * smoothstep(-py, py, fract(lo/9.)*9.-5.5) * step(16., lo);
  pmk = max(pmk, 1.-smoothstep(.06, .06+px, abs(al-8.5)));
  float zb = smoothstep(-px, px, abs(fract(lat.x/1.2)-.5)*1.2-.3); zb = mix(zb, .5, smoothstep(.25,.7,px)); pmk = max(pmk, zb*step(9.7, lo)*step(lo, 12.6)*step(al, 8.4));
  pmk = max(pmk, step(13.2, lo)*step(lo, 13.7)*step(al, 8.4));
 }
 float worn = smoothstep(.25, .6, vn(vW.xz*2.3)*.6 + vn(vW.xz*9.)*.4);
 col = mix(col, vec3(.72,.71,.67), pmk*worn*.85); col = mix(col, vec3(.72,.44,.06), pye*worn*.9);
 vec2 mh = fract(vW.xz/43.)*43.-vec2(6.,30.); float md = length(mh); col = mix(col, vec3(.09)+.05*step(.5, fract(mh.x*4.))*step(.5,fract(mh.y*4.)), 1.-smoothstep(.5,.53,md));
 gWin = 0.; gRough = nr.b; gH = nr.a; vec3 tN = nr.xyz*2.-1.; gWN = normalize(vec3(tN.x, 1., tN.y)); gEm = vec3(0.);
 diffuseColor.rgb = col;`;
    const wall_ = `
 float lay = floor(vL2.x + .5), sd = vL2.y; vec4 t = texture(uAlb, vec3(vU, lay)); vec4 nr = texture(uNrm, vec3(vU, lay));
 vec3 N0 = normalize(vWN), T = abs(N0.y) > .97 ? vec3(1,0,0) : normalize(cross(vec3(0,1,0), N0)), B = abs(N0.y) > .97 ? vec3(0,0,1) : cross(N0, T);
 vec2 tn = nr.xy*2.-1.; gWN = normalize(T*tn.x + B*tn.y + N0*sqrt(max(0.,1.-dot(tn,tn))));
 gWin = lay < 7.5 ? smoothstep(.35,.65,t.a) : 0.; gRough = nr.b; gH = nr.a; gEm = vec3(0.);
 diffuseColor.rgb = t.rgb * vC.rgb * 1.12;
 float grime = lay < 11.5 ? mix(.72, 1., smoothstep(0., 9., vW.y)) : 1.; diffuseColor.rgb *= grime;
 if (gWin > .01) {
  vec2 nc = lay > 4.5 && lay < 5.5 ? vec2(3.,1.) : vec2(4.); vec2 cu = vU*nc, id = floor(cu), q = fract(cu); float h = h21(id + sd*7.13), h2 = h21(id*1.7 + sd*3.1 + 9.);
  float shop = lay > 4.5 && lay < 5.5 ? 1. : 0.; float on = max(step(h, .36 + .12*sin(sd)), shop * step(h, .93));
  vec3 warm = mix(vec3(1.,.62,.28), vec3(.78,.88,1.), step(.62, fract(sd*.37) + h2*.35)); if (shop > .5) warm = mix(vec3(1.,.74,.42), vec3(.7,.9,1.), step(.6, h2));
  vec3 V = normalize(vW - cameraPosition); float room = 1.;
#ifdef INTERIOR
  vec3 d = vec3(dot(V,T), dot(V,B), -dot(V,N0)); vec3 inv = 1./max(abs(d), 1e-3); vec2 wall = mix(q, 1.-q, step(0., d.xy)); float tx = wall.x*inv.x*3., ty = wall.y*inv.y*3.4, tz = 4.2*inv.z; float tt = min(tx, min(ty, tz));
  vec3 hit = vec3(q*vec2(3.,3.4) + d.xy*tt, tt*abs(d.z)); room = tz <= tt+.001 ? .62 + .3*step(.5, h21(floor(hit.xy*vec2(1.3,1.1)+.01) + id)) : (ty <= tt+.001 ? (d.y > 0. ? 1.25 : .38) : .72); room *= exp(-hit.z*.13);
  float cur = step(h2, .45); room = mix(room, .62 + .04*sin(q.x*60.)*(1.-smoothstep(.01,.06,fwidth(q.x))), cur*smoothstep(.55, .56, q.x*h2*2.2+.2));
#else
  room = .55 + .45*q.y;
#endif
  float fw = max(fwidth(cu.x), fwidth(cu.y)); room = mix(room, .62, smoothstep(.06,.3,fw));
  float lit = on * mix(shop*.35, 1., uNight) * (lay < 1.5 ? .62 : .85);
  vec3 era = mix(warm, .5+.5*cos(6.283*(h2*.4+vec3(.5,.35,.9)+sd*.1)), clamp(uEra,0.,1.)*step(uEra,1.5)); era = mix(era, vec3(1.,.5,.16)*.8, step(1.5, uEra));
  gEm += gWin * lit * era * room * (.55 + h*.5) * mix(1.15, 1.7, shop);
  vec3 R = reflect(V, normalize(gWN + (h21(id+sd)-.5)*.018)); float fr = .16 + .84*pow(1.-abs(dot(V, gWN)), 4.);
  vec3 sk = skyBase(R); float sil = step(R.y, .1 + .22*h11(floor(atan(R.x,R.z)*14.)+sd)); sk = mix(sk, sk*.32 + vec3(.012,.016,.024), sil*step(-.2,R.y));
  gEm += gWin * sk * fr * (lay < 1.5 ? .85 : .6) * (1.-.6*lit); diffuseColor.rgb *= 1.-gWin*.75;
 }
 gEm += (1.-vC.a) * vC.rgb * mix(1.1, 3.2, max(uNight, uSlip));
 { float seam = smoothstep(.47,.5,abs(fract(vU.x*4.)-.5)) + smoothstep(.47,.5,abs(fract(vU.y*4.)-.5)); float run = fract(vW.y*.02 + (vW.x+vW.z)*.013 - uFx*.35 + sd*.1);
   if (lay < 11.5) gEm += uSlip * seam * vec3(.1,.75,.95) * (.05 + 1.3*pow(run, 14.)); }`;
    f = f.replace('#include <map_fragment>', road ? road_ : wall_);
    f = f.replace('#include <map_fragment>', '');
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(gRough, .12, gWin), .05, 1.);');
    f = f.replace('#include <normal_fragment_maps>', `
 float flat_ = smoothstep(.8, .95, vWN.y), pud = 0.;
 if (uWet > .01 && flat_ > .5) { pud = smoothstep(.5,.72, vn(vW.xz*.13)*.7 + vn(vW.xz*.6)*.3 + uWet*.18) * uWet; diffuseColor.rgb *= 1.-.45*uWet; gWN = normalize(mix(gWN, vec3(0,1,0), pud)); }
 normal = normalize((viewMatrix * vec4(gWN, 0.)).xyz);`);
    f = f.replace('#include <emissivemap_fragment>', `
 vec3 V2 = normalize(vW - cameraPosition);
 if (flat_ > .5) { float lp = lampPools(vW) * uNight; gEm += diffuseColor.rgb * vec3(1.,.72,.4) * lp * 1.5;
  if (uWet > .01) { vec3 R = reflect(V2, normalize(gWN + vec3(vn(vW.xz*3.+uTime*2.)-.5,0.,vn(vW.zx*3.-uTime*2.)-.5)*.06)); float fr = .06 + .9*pow(1.-max(dot(-V2,gWN),0.), 4.); gEm += (skyBase(R) + vec3(1.,.72,.4)*lp*.8) * fr * (.3*uWet + pud*.7); }
  gEm += uSlip * vec3(.08,.6,.8) * pow(1.-abs(fract(length(vW.xz-uHero.xz)*.05 - uFx*.8)-.5)*2., 9.) * .5;
 }
 if (uQuake.w > 0.) { float qd = length(vW.xz-uQuake.xy); gEm += uHeroCol*exp(-abs(qd-uQuake.z)*.7)*uQuake.w*.45*smoothstep(1.,6.,uQuake.z); }
 gEm += diffuseColor.rgb * heroLight(vW, gWN);
 totalEmissiveRadiance += gEm;`);
    s.fragmentShader = (q.interior ? '#define INTERIOR\n' : '') + f;
  };
  return m;
}

// ------------------------------------------------------------------ districts
const D = { DOWN: 0, MID: 1, OLD: 2, RES: 3, IND: 4, PARK: 5, NEON: 6, SPIRE: 7, STAD: 8, OBS: 9, CLOCK: 10, WHEEL: 11, WATER: 12 };
export const DNAME = ['Downtown', 'Midtown', 'Old Quarter', 'Fernhill', 'Harbor Works', 'Aldergate Park', 'Lumen Row', 'Spire Plaza', 'Comet Stadium', 'Prism Observatory', 'Clock Square', 'Tidewheel Pier', 'Meridian River'];
export function district(i, j) {
  if (j === RIVER) return D.WATER; if (i < 0 || j < 0 || i >= N || j >= N) return D.WATER;
  if (i === 9 && j === 9) return D.SPIRE; if (i === 2 && j === 12) return D.STAD; if (i === 8 && j === 0) return D.OBS; if (i === 6 && j === 3) return D.CLOCK; if (i === 5 && j === 15) return D.WHEEL;
  if ((i === 4 || i === 5) && (j === 8 || j === 9)) return D.PARK; if (i === 11 && j === 3) return D.PARK;
  if (i >= 5 && i <= 7 && j >= 11 && j <= 13) return D.NEON;
  if (i >= 13 && j >= 7) return D.IND;
  if (j > RIVER) { const d = hyp(i - 9.2, j - 10); return d < 2.7 ? D.DOWN : d < 5.2 ? D.MID : D.RES; }
  if (j >= 3) return i > 3 && i < 12 ? D.OLD : D.MID; return i > 5 && i < 11 && j === 2 ? D.OLD : D.RES;
}
export function districtAt(x, z) { return DNAME[district(Math.floor((x + HALF) / P), Math.floor((z + HALF) / P))]; }

export const LAND = {}; // landmark positions used by missions and the map

export function buildCity(onProgress) {
  const col = new Colliders(), root = new THREE.Group(), r = rng(20417), city = { col, root, props: {}, chunks: [], details: [], blds: [], signs: [], spin: [], lamps: [] };
  const mat = surfaceMaterial(0), roadMat = surfaceMaterial(1); city.mat = mat; city.roadMat = roadMat;
  const place = (t, x, y, z, rot = 0, s = 1, c = 0xffffff) => { (city.props[t] ||= []).push({ x, y, z, rot, s, c }); };
  city.place = place;
  const inUnder = (x, z) => Math.abs(x - line(UNDER.col)) < UNDER.half && z > line(UNDER.j0) + 12 && z < line(UNDER.j1 + 1) - 12;
  const uz0 = line(UNDER.j0) + 12, uz1 = line(UNDER.j1 + 1) - 12, RL = 92; city.under = { x: line(UNDER.col), z0: uz0, z1: uz1, rl: RL };

  // terrain under every solid
  city.terrain = (x, z, out) => {
    out.type = 'road';
    if (Math.abs(x) > HALF + 22 || Math.abs(z) > HALF + 22) { out.type = 'water'; return out.h = WATER; }
    if (z > line(RIVER) + ROAD && z < line(RIVER + 1) - ROAD) { out.type = 'water'; return out.h = WATER; }
    if (inUnder(x, z)) { const a = clamp((z - uz0) / RL), b = clamp((uz1 - z) / RL); return out.h = UNDER.y * Math.min(a, b); }
    const fx = Math.abs(((x + HALF) / P + .5 - Math.floor((x + HALF) / P + .5) - .5) * P), fz = Math.abs(((z + HALF) / P + .5 - Math.floor((z + HALF) / P + .5) - .5) * P);
    if (fx > ROAD && fz > ROAD || Math.abs(x) > HALF + ROAD || Math.abs(z) > HALF + ROAD) { out.type = 'pave'; return out.h = PAD; }
    return out.h = 0;
  };

  // ---- one building
  const W = [1, 1, 1];
  function tower(B, X, x0, x1, z0, z1, h, style, o = {}) {
    const w = x1 - x0, d = z1 - z0, sd = r.i(0, 250), tint = o.tint || (() => { const v = r.r(.82, 1.1), k = r.r(-.06, .06); return [Math.min(1, v + k), Math.min(1, v), Math.min(1, v - k)]; })();
    const b = { x0, x1, z0, z1, h, x: (x0 + x1) / 2, z: (z0 + z1) / 2, style }; city.blds.push(b);
    let y = PAD; const shop = o.shop !== false;
    const cor = (q, yy, e = .45, t = .55, c = [.95, .94, .9]) => X.box(q[0] - e, q[1] + e, yy - t, yy + .12, q[2] - e, q[3] + e, L.trim, sd, c, { top: L.roof, under: 1 });
    if (o.cyl) {
      const R = Math.min(w, d) / 2, cx = b.x, cz = b.z; b.cyl = R;
      if (shop) { B.prism(ngon(cx, cz, R + .6, 28), y, y + 4.8, L.shop, sd, tint); y += 4.8; X.prism(ngon(cx, cz, R + 1.8, 28), y - .5, y, L.trim, sd, W, { under: 1, top: L.trim }); }
      B.prism(ngon(cx, cz, R, 28), y, h, style, sd, tint); X.prism(ngon(cx, cz, R + .35, 28), h - .4, h + 1, L.trim, sd, W, { open: 1 }); X.prism(ngon(cx, cz, R * .5, 16), h, h + 5, L.trim, sd, [.7, .72, .75]);
      col.cyl(cx, cz, R, 0, h); col.cyl(cx, cz, R * .5, h, h + 5); if (h > 90) mast(X, cx, h + 5, cz, r.r(12, 26)); return b;
    }
    let q = [x0, x1, z0, z1], ch = o.chamf || 0; const tiers = h > 120 ? r.i(2, 4) : h > 55 ? r.i(1, 3) : 1;
    if (shop) { B.box(...[q[0], q[1], y, y + 4.8, q[2], q[3]], L.shop, sd, W); y += 4.8; cor(q, y, .7, .6); if (r.c(.7)) awn(X, q, sd); }
    let top = y; const hs = []; for (let t = 0; t < tiers; t++) hs.push(t === tiers - 1 ? h : lerp(y, h, (t + 1) / tiers * r.r(.85, 1.05)));
    for (let t = 0; t < tiers; t++) {
      const y1 = hs[t], p = ch ? chamf(...q, ch) : [[q[0], q[2]], [q[1], q[2]], [q[1], q[3]], [q[0], q[3]]];
      B.prism(p, top, y1, style, sd, tint); col.box(q[0], q[1], t ? top - 1 : 0, y1, q[2], q[3]);
      const pr = inset(...q, 0); // parapet
      for (const [a, b2, c, d2] of [[pr[0], pr[1], pr[2], pr[2] + .4], [pr[0], pr[1], pr[3] - .4, pr[3]], [pr[0], pr[0] + .4, pr[2], pr[3]], [pr[1] - .4, pr[1], pr[2], pr[3]]]) if (!ch) X.box(a, b2, y1, y1 + .9, c, d2, L.trim, sd, W, { top: L.trim });
      if (style === L.deco || style === L.brick || style === L.office) cor(q, y1, .5, .7, tint);
      if (style === L.fins || (style === L.glass && r.c(.3))) { const nf = Math.floor((q[1] - q[0]) / 6); for (let i = 0; i <= nf; i++) { const fx = lerp(q[0] + ch, q[1] - ch, i / nf); X.box(fx - .12, fx + .12, top, y1 + 1.5, q[2] - .7, q[2], L.trim, sd, [.5, .54, .6]); X.box(fx - .12, fx + .12, top, y1 + 1.5, q[3], q[3] + .7, L.trim, sd, [.5, .54, .6]); } }
      top = y1; if (t < tiers - 1) { const s = Math.min(q[1] - q[0], q[3] - q[2]) * r.r(.07, .15); q = [q[0] + s * r.r(.4, 1.5), q[1] - s, q[2] + s, q[3] - s * r.r(.4, 1.5)]; }
    }
    const rw = q[1] - q[0], rd = q[3] - q[2], cx = (q[0] + q[1]) / 2, cz = (q[2] + q[3]) / 2; b.roof = { y: h, x: cx, z: cz, w: rw, d: rd };
    if (style === L.brick || style === L.wall) { if (h < 40 && r.c(.75)) escape(X, x0, x1, z0, h, sd); if (r.c(.5)) tank(X, q[0] + rw * .25, h, q[2] + rd * .3); }
    if (o.balc) { for (let yy = 8; yy < h - 3; yy += 3.4) for (const zz of [z0 - 1.3, z1]) { const nb = Math.max(1, Math.floor(w / 7)); for (let i = 0; i < nb; i++) { const bx = lerp(x0, x1, (i + .5) / nb); X.box(bx - 1.7, bx + 1.7, yy, yy + .18, zz, zz + 1.3, L.trim, sd, W, { under: 1, top: L.trim }); X.box(bx - 1.7, bx + 1.7, yy + .18, yy + 1.1, zz + (zz < z0 ? 0 : 1.24), zz + (zz < z0 ? .06 : 1.3), L.trim, sd, [.35, .42, .48], { open: 1 }); } } }
    if (rw > 9 && rd > 9) { // rooftop plant, stair head, ducts
      const bh = r.r(2.6, 4.5), bx = cx + r.r(-.2, .2) * rw, bz = cz + r.r(-.2, .2) * rd, bw = Math.min(6, rw * .3), bd = Math.min(5, rd * .3); X.box(bx - bw / 2, bx + bw / 2, h, h + bh, bz - bd / 2, bz + bd / 2, L.wall, sd, [.8, .8, .8]); col.box(bx - bw / 2, bx + bw / 2, h, h + bh, bz - bd / 2, bz + bd / 2);
      for (let i = 0, n = Math.min(9, rw * rd / 60 | 0); i < n; i++) { const ax = lerp(q[0] + 2, q[1] - 2, r()), az = lerp(q[2] + 2, q[3] - 2, r()); if (Math.abs(ax - bx) < bw / 2 + 1.5 && Math.abs(az - bz) < bd / 2 + 1.5) continue; place('ac', ax, h, az, r.i(0, 3) * Math.PI / 2, r.r(.8, 1.4)); }
      if (h > 60) { if (r.c(.55)) mast(X, bx, h + bh, bz, r.r(8, h * .16)); else X.prism(ngon(cx, cz, Math.min(rw, rd) * .32, 24), h + .9, h + 1.05, L.trim, sd, [.5, .5, .52]); }
    }
    return b;
  }
  const mast = (X, x, y, z, h) => { X.prism(ngon(x, z, .5, 6), y, y + h * .6, L.trim, 0, [.75, .75, .78]); X.prism(ngon(x, z, .18, 5), y + h * .6, y + h, L.trim, 0, [.85, .3, .25]); X.prism(ngon(x, z, .4, 6), y + h, y + h + .7, L.trim, 0, [1, .12, .08], { glow: 1 }); };
  const awn = (X, q, sd) => { const cs = [[.7, .16, .2], [.1, .4, .45], [.85, .6, .2], [.2, .25, .5]][sd % 4]; const n = Math.max(1, (q[1] - q[0]) / 9 | 0); for (let i = 0; i < n; i++) { const a = lerp(q[0], q[1], (i + .15) / n), b = lerp(q[0], q[1], (i + .8) / n); X.slope([a, 3.1, q[3] + 1.9], [b, 3.1, q[3] + 1.9], [b, 3.9, q[3] + .1], [a, 3.9, q[3] + .1], L.trim, sd, cs); X.slope([b, 3.1, q[2] - 1.9], [a, 3.1, q[2] - 1.9], [a, 3.9, q[2] - .1], [b, 3.9, q[2] - .1], L.trim, sd, cs); } };
  const tank = (X, x, y, z) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) X.beam([x + a, y, z + b], [x + a, y + 3, z + b], .1, [.3, .25, .22]); X.prism(ngon(x, z, 1.7, 14), y + 3, y + 6.4, L.wall, 9, [.75, .55, .4]); const n = 14, q = ngon(x, z, 1.85, n); for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; X.slope([b[0], y + 6.4, b[1]], [a[0], y + 6.4, a[1]], [x, y + 7.7, z], [x, y + 7.7, z], L.shingle, 0, [.6, .6, .6]); } };
  const escape = (X, x0, x1, z0, h, sd) => { const cx = lerp(x0, x1, .3), c = [.16, .15, .15]; for (let y = 6.5; y < h - 2; y += 3.3) { X.box(cx - 2.4, cx + 2.4, y, y + .1, z0 - 1.3, z0, L.trim, sd, c, { under: 1, top: L.trim }); X.box(cx - 2.4, cx + 2.4, y + .9, y + 1, z0 - 1.32, z0 - 1.26, L.trim, sd, c); for (let k = 0; k < 7; k++) X.box(cx - 2.4 + k * .78, cx - 2.35 + k * .78, y, y + .95, z0 - 1.32, z0 - 1.27, L.trim, sd, c, { open: 1 }); if (y + 3.3 < h - 2) X.beam([cx - 1.6, y + .1, z0 - .7], [cx + 1.6, y + 3.3, z0 - .7], .09, c); } };

  function house(B, X, x0, x1, z0, z1, face) {
    const sd = r.i(0, 250), h = r.p([5.6, 6, 8.6]), st = r.p([L.brick, L.ribbon, L.wall]), t = r.p([[.95, .92, .85], [.75, .85, .9], [.92, .8, .68], [.8, .88, .76], [1, 1, 1]]), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rh = h + (x1 - x0) * .32;
    B.box(x0, x1, PAD, h, z0, z1, st === L.wall ? L.brick : st, sd, t, { open: 1 }); const e = .7, c = r.p([[.8, .75, .75], [.6, .65, .72], [.95, .6, .5]]);
    B.slope([x0 - e, h - .3, z1 + e], [x0 - e, h - .3, z0 - e], [cx, rh, z0 - e], [cx, rh, z1 + e].slice(), L.shingle, sd, c); B.slope([x1 + e, h - .3, z0 - e], [x1 + e, h - .3, z1 + e], [cx, rh, z1 + e], [cx, rh, z0 - e], L.shingle, sd, c);
    // gables
    B.quad([x0, h, z1], [x1, h, z1], [cx, rh - .2, z1], [cx, rh - .2, z1], [0, 0, 1], [0, 0, 1, 1], L.wall, sd, t); B.quad([x1, h, z0], [x0, h, z0], [cx, rh - .2, z0], [cx, rh - .2, z0], [0, 0, -1], [0, 0, 1, 1], L.wall, sd, t);
    X.box(x1 - 2.2, x1 - 1.2, h, rh + .8, cz - .5, cz + .5, L.wall, sd, [.9, .7, .6]); // chimney
    const f = face > 0 ? z1 : z0, s = face; X.box(cx - 2.4, cx + 2.4, PAD, .5, Math.min(f, f + s * 2.2), Math.max(f, f + s * 2.2), L.trim, sd, W, { top: L.trim }); X.box(cx - 2.6, cx + 2.6, 3, 3.25, Math.min(f, f + s * 2.4), Math.max(f, f + s * 2.4), L.trim, sd, W, { top: L.shingle, under: 1 }); for (const q of [-2.3, 2.3]) X.box(cx + q - .1, cx + q + .1, .5, 3, f + s * 2 - .1, f + s * 2 + .1, L.trim, sd, W, { open: 1 });
    X.box(cx - .55, cx + .55, .5, 2.7, f + (s > 0 ? 0 : -.06), f + (s > 0 ? .06 : 0), L.trim, sd, [.35, .14, .12]);
    col.box(x0, x1, 0, h + (rh - h) * .45, z0, z1); city.blds.push({ x0, x1, z0, z1, h, x: cx, z: cz, house: 1, style: st });
  }
  const sign = (x, y, z, w, h, rot, id) => city.signs.push({ x, y, z, w, h, rot, id });

  function split(x0, x1, z0, z1, s, out) { const w = x1 - x0, d = z1 - z0; if (w < s * 1.7 && d < s * 1.7) { out.push([x0, x1, z0, z1]); return; } if (w > d) { const m = x0 + w * r.r(.4, .6); split(x0, m, z0, z1, s, out); split(m, x1, z0, z1, s, out); } else { const m = z0 + d * r.r(.4, .6); split(x0, x1, z0, m, s, out); split(x0, x1, m, z1, s, out); } }

  function block(i, j, B, X) {
    const d = district(i, j); if (d === D.WATER) return; const cx = blockC(i), cz = blockC(j), hs = P / 2 - ROAD, x0 = cx - hs, x1 = cx + hs, z0 = cz - hs, z1 = cz + hs;
    const pad = (a, b, c, e, layer, y = PAD, colr = W) => B.box(a, b, y - .5, y, c, e, L.trim, 0, [.8, .8, .8], { top: layer, topCol: colr });
    // underpass ramps bite into the two blocks beside road line 8 only within the road, so pads stay whole
    if (d === D.PARK) {
      const g = [.95, 1, .9]; for (const [a, b] of [[x0, cx - 4], [cx + 4, x1]]) for (const [c, e] of [[z0, cz - 4], [cz + 4, z1]]) { const a2 = a === x0 ? a + 4 : a, b2 = b === x1 ? b - 4 : b, c2 = c === z0 ? c + 4 : c, e2 = e === z1 ? e - 4 : e; pad(a2, b2, c2, e2, L.grass, PAD, g); }
      pad(x0, x1, z0, z0 + 4, L.pave); pad(x0, x1, z1 - 4, z1, L.pave); pad(x0, x0 + 4, z0 + 4, z1 - 4, L.pave); pad(x1 - 4, x1, z0 + 4, z1 - 4, L.pave); pad(cx - 4, cx + 4, z0 + 4, z1 - 4, L.plaza); pad(x0 + 4, cx - 4, cz - 4, cz + 4, L.plaza); pad(cx + 4, x1 - 4, cz - 4, cz + 4, L.plaza);
      X.prism(ngon(cx, cz, 7, 24), PAD, .9, L.trim, 0, W, { top: L.plaza }); X.prism(ngon(cx, cz, 2, 16), .9, 2.6, L.trim, 0, W, { top: L.trim }); X.prism(ngon(cx, cz, 1.2, 12), 2.6, 4.2, L.trim, 0, [.3, .8, 1], { glow: .7 }); col.cyl(cx, cz, 7, 0, .9, 'low'); col.cyl(cx, cz, 2, .9, 4.2);
      for (let k = 0; k < 74; k++) { const a = r.r(x0 + 7, x1 - 7), c = r.r(z0 + 7, z1 - 7); if (Math.abs(a - cx) < 6 || Math.abs(c - cz) < 6 || hyp(a - cx, c - cz) < 11) continue; place('tree', a, PAD, c, r() * 6, r.r(.9, 1.7)); }
      for (let k = 0; k < 12; k++) place('bench', cx + (k % 2 ? 4.6 : -4.6), PAD, z0 + 12 + k * 7.5, k % 2 ? -Math.PI / 2 : Math.PI / 2);
      return;
    }
    pad(x0, x1, z0, z1, d === D.RES ? L.grass : L.pave);
    if (d === D.RES) { for (const [a, b, c, e] of [[x0, x1, z0, z0 + 3.4], [x0, x1, z1 - 3.4, z1], [x0, x0 + 3.4, z0 + 3.4, z1 - 3.4], [x1 - 3.4, x1, z0 + 3.4, z1 - 3.4]]) pad(a, b, c, e, L.pave, PAD + .03); }
    // street furniture
    for (let k = 0; k < 4; k++) { const s = -P / 2 + 16.25 + k * 32.5; for (const [x, z, q] of [[cx + s, z0 + 1.2, -Math.PI / 2], [cx + s, z1 - 1.2, Math.PI / 2], [x0 + 1.2, cz + s, Math.PI], [x1 - 1.2, cz + s, 0]]) { place('lamp', x, PAD, z, q); } }
    for (const [a, c, q] of [[x0 + 1, z0 + 1, 0], [x1 - 1, z0 + 1, Math.PI / 2], [x1 - 1, z1 - 1, Math.PI], [x0 + 1, z1 - 1, -Math.PI / 2]]) place('signal', a, PAD, c, q, 1, (Math.abs(q) < .1 || q > 3) ? 0xffffff : 0xfffffe);
    const treeP = d === D.RES ? .9 : d === D.IND ? .1 : .6; for (let k = 0; k < 9; k++) { const s = -48 + k * 12; for (const [x, z, sd] of [[cx + s, z0 + 2.4, 0], [cx + s, z1 - 2.4, 1], [x0 + 2.4, cz + s, 2], [x1 - 2.4, cz + s, 3]]) { const q = r(); if (q < treeP * .55) place('tree', x, PAD, z, r() * 6, r.r(.65, 1.05)); else if (q < treeP * .55 + .06) place('hydrant', x, PAD, z); else if (q < treeP * .55 + .13) place('bin', x, PAD, z); else if (q < treeP * .55 + .2) place('bench', x, PAD, z, sd < 2 ? (sd ? Math.PI : 0) : (sd === 2 ? Math.PI / 2 : -Math.PI / 2)); else if (q < treeP * .55 + .24) place('news', x, PAD, z, sd * 1.57); } }
    for (let k = 0; k < 8; k++) { if (r() < .5) { const s = -42 + k * 11, q = r.i(0, 3); const pc = [0xb9c0c6, 0x2b3038, 0x7c1f24, 0x274b73, 0xdedbd2, 0x3d5a48, 0xc48a2a][r.i(0, 6)]; if (q < 2) place('parked', cx + s, 0, q ? z1 + 1.3 : z0 - 1.3, q ? Math.PI / 2 : -Math.PI / 2, 1, pc); else if (i !== 8 && i !== 7) place('parked', q === 2 ? x0 - 1.3 : x1 + 1.3, 0, cz + s, q === 2 ? 0 : Math.PI, 1, pc); } }

    const m = 5, bx0 = x0 + m, bx1 = x1 - m, bz0 = z0 + m, bz1 = z1 - m;
    if (d === D.SPIRE) { // tapering landmark tower on an open plaza
      LAND.spire = { x: cx, y: 330, z: cz }; pad(x0 + 8, x1 - 8, z0 + 8, z1 - 8, L.plaza, PAD + .06); let R = 24; const ys = [0, 60, 130, 205, 270]; const cs = [.72, .82, .95];
      for (let t = 0; t < 4; t++) { B.prism(ngon(cx, cz, R, 12, .26), ys[t], ys[t + 1], t % 2 ? L.fins : L.glass, 40 + t, cs); col.cyl(cx, cz, R * .985, ys[t], ys[t + 1]); X.prism(ngon(cx, cz, R + 1.4, 12, .26), ys[t + 1] - 1, ys[t + 1] + .5, L.trim, 0, [1, .55, .2], { glow: .8, under: 1, top: L.trim }); if (t < 3) for (let k = 0; k < 12; k++) { const a = .26 + k / 12 * TAU; X.beam([cx + Math.cos(a) * (R + .5), ys[t], cz + Math.sin(a) * (R + .5)], [cx + Math.cos(a) * (R + .5), ys[t + 1], cz + Math.sin(a) * (R + .5)], .35, [.8, .84, .9]); } R *= .77; }
      X.prism(ngon(cx, cz, 17, 30), 262, 267, L.ribbon, 6, W, { under: 1 }); col.cyl(cx, cz, 17, 262, 267); X.prism(ngon(cx, cz, 5, 12), 270, 296, L.trim, 0, [.8, .84, .9]); col.cyl(cx, cz, 5, 270, 296); mast(X, cx, 296, cz, 34);
      for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; place('tree', cx + Math.cos(a) * 40, PAD, cz + Math.sin(a) * 40, a, .9); } return;
    }
    if (d === D.STAD) {
      LAND.stadium = { x: cx, y: 0, z: cz }; const n = 40, seg = (R0, h0, R1, h1, c, l) => { for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, p = (R, h, t) => [cx + Math.cos(t) * R, h, cz + Math.sin(t) * R * .82]; B.slope(p(R0, h0, b), p(R0, h0, a), p(R1, h1, a), p(R1, h1, b), l, 7, c); } };
      seg(50, PAD, 53, 20, [.9, .92, .95], L.ribbon); seg(53, 20, 44, 24, W, L.trim); seg(44, 24, 38, 19, [.3, .32, .36], L.trim); seg(36, 17, 26, 1.5, [.55, .2, .2], L.metal); B.cap(ngon(cx, cz, 26.5, n, 0, .82), PAD + .06, L.grass, 0, [.8, 1, .7]);
      for (let k = 0; k < n; k++) { if (k % 10 === 0) continue; const a = (k + .5) / n * TAU, x = cx + Math.cos(a) * 44, z = cz + Math.sin(a) * 44 * .82; col.box(x - 4, x + 4, 0, 19, z - 4, z + 4); } for (const a of [.8, 2.3, 3.9, 5.4]) { const x = cx + Math.cos(a) * 52, z = cz + Math.sin(a) * 46; X.beam([x, 0, z], [x, 38, z], .5, [.6, .62, .65]); X.box(x - 4, x + 4, 36, 40, z - .4, z + .4, L.trim, 0, [1, .96, .85], { glow: .9 }); } return;
    }
    if (d === D.OBS) {
      LAND.lab = { x: cx, y: PAD, z: cz + 34 }; const p = [cx - 34, cx + 34, cz - 24, cz + 16]; B.box(p[0], p[1], PAD, 12, p[2], p[3], L.ribbon, 12, W); col.box(p[0], p[1], 0, 12, p[2], p[3]); X.box(p[0] - .8, p[1] + .8, 11.4, 12.4, p[2] - .8, p[3] + .8, L.trim, 0, W, { under: 1 });
      const R = 17, n = 28; B.prism(ngon(cx, cz - 4, R, n), 12, 18, L.deco, 3, W); col.cyl(cx, cz - 4, R, 12, 26); for (let v = 0; v < 6; v++) for (let k = 0; k < n; k++) { const f = (a, b) => [cx + Math.cos(a) * Math.cos(b) * R, 18 + Math.sin(b) * R, cz - 4 + Math.sin(a) * Math.cos(b) * R], a0 = k / n * TAU, a1 = (k + 1) / n * TAU, b0 = v / 6 * 1.57, b1 = (v + 1) / 6 * 1.57; const slit = k === 7 && v < 5; B.slope(f(a1, b0), f(a0, b0), f(a0, b1), f(a1, b1), L.trim, 0, slit ? [.3, .85, 1] : [.86, .9, .95], slit ? 1 : 0); }
      X.beam([cx, 24, cz + 4], [cx, 34, cz + 24], 1.3, [.7, .72, .78]); for (let k = 0; k < 40; k++) { const a = r.r(x0 + 6, x1 - 6), c = r.r(z0 + 6, z1 - 6); if (a > p[0] - 5 && a < p[1] + 5 && c > p[2] - 5) continue; place('tree', a, PAD, c, r() * 6, r.r(1, 1.6)); } pad(cx - 8, cx + 8, p[3], z1, L.plaza, PAD + .03); return;
    }
    if (d === D.CLOCK) {
      LAND.clock = { x: cx, y: 62, z: cz }; pad(x0 + 6, x1 - 6, z0 + 6, z1 - 6, L.plaza, PAD + .06); B.box(cx - 5, cx + 5, 0, 46, cz - 5, cz + 5, L.deco, 21, W); col.box(cx - 5, cx + 5, 0, 57, cz - 5, cz + 5); X.box(cx - 6, cx + 6, 45, 46.5, cz - 6, cz + 6, L.trim, 0, W, { under: 1, top: L.trim }); B.box(cx - 5.2, cx + 5.2, 46.5, 57, cz - 5.2, cz + 5.2, L.trim, 0, [1, .95, .85], { top: L.trim });
      for (const [a, b] of [[0, 5.3], [5.3, 0], [0, -5.3], [-5.3, 0]]) { const n = 20; for (let k = 0; k < n; k++) { const f = q => a ? [cx + a, 51.7 + Math.sin(q) * 3.8, cz - Math.sign(a) * Math.cos(q) * 3.8] : [cx + Math.sign(b) * Math.cos(q) * 3.8, 51.7 + Math.sin(q) * 3.8, cz + b], o = a ? [cx + a, 51.7, cz] : [cx, 51.7, cz + b]; X.slope(o, f(k / n * TAU), f((k + 1) / n * TAU), o, L.trim, 0, [1, .9, .66], .75); } }
      const q = [[cx - 5.6, cz - 5.6], [cx + 5.6, cz - 5.6], [cx + 5.6, cz + 5.6], [cx - 5.6, cz + 5.6]]; for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; B.slope([b[0], 57, b[1]], [a[0], 57, a[1]], [cx, 70, cz], [cx, 70, cz], L.shingle, 0, [.5, .75, .7]); }
      for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; place(k % 3 ? 'tree' : 'bench', cx + Math.cos(a) * 34, PAD, cz + Math.sin(a) * 34, -a - Math.PI / 2, .85); } for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + .2; place('stall', cx + Math.cos(a) * 21, PAD, cz + Math.sin(a) * 21, -a + Math.PI / 2, 1, [0xc23b3b, 0x2f7f8c, 0xd99a2b, 0xe8e2d2][k % 4]); } return;
    }
    if (d === D.WHEEL) { LAND.wheel = { x: cx, y: 40, z: cz }; pad(x0 + 6, x1 - 6, z0 + 6, z1 - 6, L.plaza, PAD + .06); for (const s of [-5, 5]) { X.beam([cx - 16, 0, cz + s * 1.6], [cx, 38, cz + s], .7, W); X.beam([cx + 16, 0, cz + s * 1.6], [cx, 38, cz + s], .7, W); } city.wheel = { x: cx, y: 38, z: cz }; for (let k = 0; k < 14; k++) place('stall', cx - 42 + k % 7 * 14, PAD, cz + (k < 7 ? -38 : 38), k < 7 ? 0 : Math.PI, 1, [0xc23b3b, 0x2f7f8c, 0xd99a2b][k % 3]); return; }
    if (d === D.IND) {
      const lots = []; split(bx0, bx1, bz0, bz1, 48, lots); for (const [a, b, c, e] of lots) { const g = inset(a, b, c, e, 2.5), k = r(); if (k < .5) { const h = r.r(8, 13); tower(B, X, ...g, h, L.metal, { shop: false, tint: r.p([[.8, .9, 1], [1, .75, .6], [.9, .95, .8], [1, 1, 1]]) }); } else if (k < .72) { for (let q = 0; q < 4; q++) { const R = Math.min(g[1] - g[0], g[3] - g[2]) * .2, x = lerp(g[0], g[1], q % 2 ? .75 : .25), z = lerp(g[2], g[3], q > 1 ? .75 : .25), h = r.r(9, 15); B.prism(ngon(x, z, R, 24), PAD, h, L.trim, 0, [.9, .92, .92]); X.prism(ngon(x, z, R + .15, 24), h * .6, h * .6 + .5, L.trim, 0, [.85, .35, .15]); col.cyl(x, z, R, 0, h); } } else { for (let q = 0; q < 26; q++) { const x = lerp(g[0] + 4, g[1] - 4, (q % 4) / 3), z = lerp(g[2] + 2, g[3] - 2, (q % 13) / 12), lv = r.i(1, 3); for (let y = 0; y < lv; y++) B.box(x - 3, x + 3, PAD + y * 2.6, PAD + (y + 1) * 2.6 - .06, z - 1.2, z + 1.2, L.metal, r.i(0, 99), r.p([[.95, .35, .25], [.25, .5, .75], [.95, .7, .2], [.35, .6, .45], [.85, .85, .85]]), { top: L.trim }); col.box(x - 3, x + 3, 0, PAD + lv * 2.6, z - 1.2, z + 1.2); } } }
      if (i === 15) { const x = x1 - 8; for (const z of [cz - 25, cz + 25]) { for (const [a, b] of [[-6, -7], [6, -7], [6, 7], [-6, 7]]) X.beam([x + a, 0, z + b], [x + a * .8, 34, z + b * .8], .6, [.95, .45, .12]); X.box(x - 26, x + 34, 34, 36, z - 2, z + 2, L.trim, 0, [.95, .45, .12], { under: 1 }); X.beam([x, 36, z], [x, 50, z], .6, [.95, .45, .12]); X.beam([x, 50, z], [x + 32, 36, z], .2, [.3, .3, .3]); X.beam([x, 50, z], [x - 24, 36, z], .2, [.3, .3, .3]); col.box(x - 26, x + 34, 34, 36, z - 2, z + 2); X.beam([x + 24, 34, z], [x + 24, 16, z], .08, [.2, .2, .2]); } }
      for (let q = 0; q < 14; q++) place(q % 2 ? 'crate' : 'barrel', r.r(x0 + 4, x1 - 4), PAD, r.p([z0 + 4, z1 - 4]) + r.r(-1, 1), r() * 6, r.r(.9, 1.2)); return;
    }
    if (d === D.RES && !(r() < .16)) {
      const n = 5, w = (bx1 - bx0) / n; for (const [zz, f] of [[bz0 + 5, -1], [bz1 - 20, 1]]) for (let k = 0; k < n; k++) { const a = bx0 + k * w + r.r(2.2, 4), hw = r.r(11, 13.5); house(B, X, a, a + hw, zz + (f < 0 ? 0 : r.r(2, 4)), zz + 14, f); place('tree', a + hw + 1.5, PAD, zz + 7 + r.r(-6, 6), r() * 6, r.r(.8, 1.3)); }
      for (let k = 0; k < 14; k++) place('tree', r.r(bx0 + 4, bx1 - 4), PAD, cz + r.r(-17, 17), r() * 6, r.r(.9, 1.5)); X.box(bx0, bx1, PAD, 1.5, cz - .08, cz + .08, L.trim, 0, [.8, .72, .6]); return;
    }
    const cfg = { [D.DOWN]: [40, 70, 230, [L.glass, L.fins, L.glass, L.office, L.deco]], [D.MID]: [31, 26, 82, [L.office, L.deco, L.ribbon, L.brick, L.glass]], [D.OLD]: [24, 13, 34, [L.brick, L.brick, L.deco, L.brick, L.office]], [D.RES]: [36, 24, 46, [L.brick, L.ribbon]], [D.NEON]: [27, 18, 62, [L.fins, L.brick, L.office, L.glass]] }[d];
    const lots = []; split(bx0, bx1, bz0, bz1, cfg[0], lots); let big = 0;
    for (const [a, b, c, e] of lots) {
      const g = inset(a, b, c, e, r.c(.35) ? 2.4 : .8), core = 1 - hyp(i - 9.2, j - 10) / 9, h = d === D.DOWN ? cfg[1] + (cfg[2] - cfg[1]) * Math.pow(r(), 1.7) * (big++ < 2 ? 1 : .6) * (.6 + core * .5) : r.r(cfg[1], cfg[2]), st = r.p(cfg[3]);
      const sq = Math.min(g[1] - g[0], g[3] - g[2]) / Math.max(g[1] - g[0], g[3] - g[2]);
      const bl = tower(B, X, ...g, h, st, { cyl: d === D.DOWN && sq > .75 && r.c(.22), chamf: (st === L.glass || st === L.fins) && r.c(.5) ? r.r(2, 3.6) : 0, balc: (st === L.brick || st === L.ribbon) && h > 24 && r.c(.55) });
      if (!bl.cyl && (d === D.NEON || r.c(d === D.DOWN ? .35 : .15))) { // lit signs on the street faces
        for (const [ax, side] of [[a - bx0 < 1, -1], [bx1 - b < 1, 1]]) if (ax) { const x = side < 0 ? g[0] - .5 : g[1] + .5; if (r.c(.7)) sign(x + side * .1, r.r(9, Math.min(h - 6, 20)), lerp(g[2], g[3], r.r(.25, .75)), 7, 7, side * Math.PI / 2, r.i(0, 15)); }
        for (const [az, side] of [[c - bz0 < 1, -1], [bz1 - e < 1, 1]]) if (az && r.c(.7)) sign(lerp(g[0], g[1], r.r(.25, .75)), r.r(9, Math.min(h - 6, 20)), (side < 0 ? g[2] : g[3]) + side * .7, 7, 7, side < 0 ? Math.PI : 0, r.i(0, 15));
        if (d === D.NEON) X.box(g[0] - .12, g[1] + .12, h - 1.2, h - .9, g[2] - .12, g[3] + .12, L.trim, 0, r.p([[1, .2, .4], [.2, .85, 1], [1, .65, .15]]), { glow: 1, open: 1 });
      }
    }
  }

  // ---- build blocks into 2x2 chunks, details per block
  const jobs = []; for (let a = 0; a < N / 2; a++) for (let b = 0; b < N / 2; b++) jobs.push([a, b]);
  const runJob = ([a, b]) => {
    const B = new Builder(); for (let k = 0; k < 4; k++) { const i = a * 2 + (k & 1), j = b * 2 + (k >> 1), X = new Builder(); block(i, j, B, X); if (X.v) { const m = new THREE.Mesh(X.build(), mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m); city.details.push({ m, x: blockC(i), z: blockC(j) }); } }
    if (B.v) { const m = new THREE.Mesh(B.build(), mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m); city.chunks.push({ m, x: line(a * 2 + 1), z: line(b * 2 + 1) }); }
  };

  function infra() {
    const B = new Builder(), R = new Builder(), X = new Builder(), H = HALF, zr0 = line(RIVER) + ROAD, zr1 = line(RIVER + 1) - ROAD;
    // road plane: strips only, so nothing overlaps the pavements
    const e = []; for (let i = 0; i <= N; i++) e.push(line(i) - ROAD, line(i) + ROAD); const uc = line(UNDER.col), hole = (x, z) => Math.abs(x - uc) < 8 && ((z > uz0 && z < uz0 + RL) || (z > uz1 - RL && z < uz1));
    const xs = [...e, uc - 8, uc + 8].sort((a, b) => a - b), zs = [...e, uz0, uz0 + RL, uz1 - RL, uz1].sort((a, b) => a - b), isR = v => { const f = Math.abs(((v + H) / P + .5 - Math.floor((v + H) / P + .5) - .5) * P); return f < ROAD; };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) { const mx = (xs[i] + xs[i + 1]) / 2, mz = (zs[j] + zs[j + 1]) / 2; if ((!isR(mx) && !isR(mz)) || (mz > zr0 && mz < zr1) || hole(mx, mz)) continue; R.cap([[xs[i], zs[j]], [xs[i + 1], zs[j]], [xs[i + 1], zs[j + 1]], [xs[i], zs[j + 1]]], 0, L.asphalt, 0, W); }
    // promenade ring + seawall
    for (const [a, b, c, d] of [[-H - 22, H + 22, -H - 22, -H - ROAD], [-H - 22, H + 22, H + ROAD, H + 22], [-H - 22, -H - ROAD, -H - ROAD, zr0], [-H - 22, -H - ROAD, zr1, H + ROAD], [H + ROAD, H + 22, -H - ROAD, zr0], [H + ROAD, H + 22, zr1, H + ROAD]]) B.box(a, b, -8, PAD, c, d, L.wall, 0, [.62, .62, .64], { top: L.plaza });
    for (const z of [zr0, zr1]) B.quad(...(z === zr0 ? [[-H - 9, -8, z], [H + 9, -8, z], [H + 9, 0, z], [-H - 9, 0, z]] : [[H + 9, -8, z], [-H - 9, -8, z], [-H - 9, 0, z], [H + 9, 0, z]]), [0, 0, z === zr0 ? 1 : -1], [0, 0, H / 3, 1.3], L.wall, 0, [.62, .62, .64]);
    const rail = (x0, z0, x1, z1, y = PAD) => { const l = hyp(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 6)); X.beam([x0, y + 1, z0], [x1, y + 1, z1], .06, [.25, .28, .32]); X.beam([x0, y + .55, z0], [x1, y + .55, z1], .035, [.25, .28, .32]); for (let k = 0; k <= n; k++) { const t = k / n; X.beam([lerp(x0, x1, t), y, lerp(z0, z1, t)], [lerp(x0, x1, t), y + 1.05, lerp(z0, z1, t)], .07, [.25, .28, .32]); } };
    let px = -H - 9; for (const b of [...BRIDGES, null]) { const to = b === null ? H + 9 : line(b) - 11; for (const z of [zr0 + .1, zr1 - .1]) rail(px, z, to, z, 0); px = b === null ? 0 : line(b) + 11; }
    for (let k = -H; k < H; k += 65) { place('lamp', k + 30, PAD, -H - 20, Math.PI / 2); place('lamp', k + 30, PAD, H + 20, -Math.PI / 2); place('bench', k, PAD, H + 17, 0); place('tree', k + 12, PAD, -H - 15, k, 1); place('tree', k + 12, PAD, H + 14, k, .9); }
    // bridges
    LAND.bridges = BRIDGES.map(b => ({ x: line(b), y: 0, z: (zr0 + zr1) / 2, i: b }));
    for (const b of BRIDGES) {
      const x = line(b), w = 11, susp = b === 8 || b === 12, zm = (zr0 + zr1) / 2; R.cap([[x - ROAD, zr0], [x + ROAD, zr0], [x + ROAD, zr1], [x - ROAD, zr1]], 0, L.asphalt, 0, W);
      B.box(x - w, x - ROAD, -1.2, PAD, zr0, zr1, L.trim, 0, W, { top: L.pave, under: 1 }); B.box(x + ROAD, x + w, -1.2, PAD, zr0, zr1, L.trim, 0, W, { top: L.pave, under: 1 }); B.cap([[x - ROAD, zr0], [x + ROAD, zr0], [x + ROAD, zr1], [x - ROAD, zr1]], -1.2, L.trim, 0, [.5, .5, .5], -1);
      col.box(x - w, x + w, -1.2, 0, zr0 - .5, zr1 + .5, 'deck');
      if (susp) { const c = b === 8 ? [.78, .2, .16] : [.32, .5, .55], T = 34; for (const z of [zr0 + 20, zr1 - 20]) { for (const s of [-1, 1]) { X.box(x + s * 10.4 - .9, x + s * 10.4 + .9, -8, T, z - 1.2, z + 1.2, L.trim, 0, c, { top: L.trim }); col.box(x + s * 10.4 - .9, x + s * 10.4 + .9, -8, T, z - 1.2, z + 1.2); } for (const y of [16, 24, T - 1]) X.box(x - 10, x + 10, y, y + 1.4, z - .7, z + .7, L.trim, 0, c, { under: 1, top: L.trim }); X.prism(ngon(x - 10.4, z, .5, 6), T, T + .8, L.trim, 0, [1, .15, .1], { glow: 1 }); X.prism(ngon(x + 10.4, z, .5, 6), T, T + .8, L.trim, 0, [1, .15, .1], { glow: 1 }); }
        for (const s of [-1, 1]) { const X0 = x + s * 10.4, za = zr0 + 20, zb = zr1 - 20, f = z => z < za ? lerp(1, T, (z - zr0) / 20) : z > zb ? lerp(1, T, (zr1 - z) / 20) : 5 + (T - 5) * Math.pow((z - zm) / (zb - zm), 2); let p = zr0; for (let k = 1; k <= 28; k++) { const z = lerp(zr0, zr1, k / 28); X.beam([X0, f(p), p], [X0, f(z), z], .2, c); if (k < 28) X.beam([X0, 0, z], [X0, f(z), z], .05, [.6, .6, .62]); p = z; } rail(X0, zr0, X0, zr1); } }
      else { for (const s of [-1, 1]) { rail(x + s * 10.6, zr0, x + s * 10.6, zr1); for (let k = 0; k < 3; k++) { const z = lerp(zr0, zr1, (k + .5) / 3); B.box(x + s * 7 - 1.4, x + s * 7 + 1.4, -8, -1.2, z - 2, z + 2, L.wall, 0, [.7, .7, .7]); } } }
      for (let k = 0; k < 4; k++) { const z = lerp(zr0, zr1, (k + .5) / 4); place('lamp', x - 10.2, PAD, z, Math.PI); place('lamp', x + 10.2, PAD, z, 0); }
    }
    // elevated highway
    const hz = line(HWY.row), y = HWY.y, hw = HWY.half, hx = H - 6, rl = 96; LAND.highway = { x: 0, y, z: hz };
    R.box(-hx + rl, hx - rl, y - .02, y, hz - hw, hz + hw, L.asphalt, 0, W); B.box(-hx + rl, hx - rl, y - 1.6, y - .02, hz - hw - .4, hz + hw + .4, L.trim, 0, [.85, .85, .83], { under: 1, open: 1 }); col.box(-hx + rl, hx - rl, y - 1.6, y, hz - hw - .4, hz + hw + .4, 'deck');
    for (const s of [-1, 1]) { const a = s * (hx - rl), b = s * hx; const q = s > 0 ? [[a, y, hz + hw], [b, 0, hz + hw], [b, 0, hz - hw], [a, y, hz - hw]] : [[b, 0, hz + hw], [a, y, hz + hw], [a, y, hz - hw], [b, 0, hz - hw]]; R.slope(...q, L.asphalt, 0, W); for (const z of [hz - hw, hz + hw]) { const t = z < hz ? -1 : 1; const v = [[a, y, z], [b, 0, z], [b, 0, z], [a, 0, z]]; B.quad(...((t > 0) === (s > 0) ? [v[3], v[1], v[1], v[0]] : [v[1], v[3], v[0], v[1]]), [0, 0, t], [0, 0, 16, 2], L.trim, 0, [.85, .85, .83]); }
      col.ramps.push({ x0: Math.min(a, b), x1: Math.max(a, b), z0: hz - hw, z1: hz + hw, y0: s > 0 ? y : 0, y1: s > 0 ? 0 : y, axis: 'x' }); }
    for (const s of [-1, 1]) { const z = hz + s * hw; B.box(-hx + rl, hx - rl, y, y + .9, z - .2, z + .2, L.trim, 0, W, { top: L.trim }); X.box(-hx + rl, hx - rl, y + .92, y + 1, z - .1, z + .1, L.trim, 0, [1, .5, .15], { glow: .55 }); col.box(-hx + rl, hx - rl, y - .5, y + .9, z - .2, z + .2, 'rail'); }
    for (let x = -hx + rl + 10; x < hx - rl; x += 32.5) { const xx = Math.round((x + H - 16.25) / 32.5) * 32.5 - H + 16.25; B.box(xx - 1.3, xx + 1.3, 0, y - 1.6, hz - 1.1, hz + 1.1, L.trim, 0, [.8, .8, .78], { open: 1 }); B.box(xx - 1.6, xx + 1.6, y - 3, y - 1.6, hz - 7, hz + 7, L.trim, 0, [.8, .8, .78], { under: 1 }); col.box(xx - 1.3, xx + 1.3, 0, y - 1.6, hz - 1.1, hz + 1.1); place('lamp', xx, y, hz + hw - .5, Math.PI / 2, 1); place('lamp', xx, y, hz - hw + .5, -Math.PI / 2, 1); }
    // underpass
    const ux = uc, uh = UNDER.half, Y = UNDER.y, cz0 = uz0 + RL, cz1 = uz1 - RL; LAND.under = { x: ux, y: Y, z: (cz0 + cz1) / 2, z0: uz0, z1: uz1 };
    B.cap([[ux - uh, cz0], [ux + uh, cz0], [ux + uh, cz1], [ux - uh, cz1]], Y, L.plaza, 0, [.7, .7, .74]); B.cap([[ux - 8, cz0], [ux + 8, cz0], [ux + 8, cz1], [ux - 8, cz1]], -1.2, L.trim, 0, [.55, .55, .6], -1); col.box(ux - 9, ux + 9, -1.2, -.02, cz0, cz1, 'deck');
    B.slope([ux - uh, Y, cz0], [ux + uh, Y, cz0], [ux + uh, 0, uz0], [ux - uh, 0, uz0], L.plaza, 0, [.75, .75, .78]); B.slope([ux + uh, Y, cz1], [ux - uh, Y, cz1], [ux - uh, 0, uz1], [ux + uh, 0, uz1], L.plaza, 0, [.75, .75, .78]);
    for (const s of [-1, 1]) { const x = ux + s * uh; B.quad(...(s < 0 ? [[x, Y - .2, uz1], [x, Y - .2, uz0], [x, .02, uz0], [x, .02, uz1]] : [[x, Y - .2, uz0], [x, Y - .2, uz1], [x, .02, uz1], [x, .02, uz0]]), [-s, 0, 0], [0, 0, (uz1 - uz0) / 6, 1.5], L.trim, 0, [.62, .7, .78]); col.box(Math.min(x, x + s * 1.2), Math.max(x, x + s * 1.2), Y - 1, -.05, uz0, uz1);
      for (const yy of [-7.6, -2.4]) X.box(Math.min(x, x - s * .12), Math.max(x, x - s * .12), yy, yy + .16, cz0, cz1, L.trim, 0, yy < -5 ? [.15, .75, 1] : [1, .55, .15], { glow: 1 });
      for (const [a, b] of [[uz0, cz0], [cz1, uz1]]) { X.box(x - .2, x + .2, 0, 1, a, b, L.trim, 0, W, { top: L.trim }); col.box(x - .2, x + .2, -.1, 1, a, b, 'rail'); } }
    for (let z = cz0 + 8; z < cz1; z += 14) X.box(ux - 5, ux + 5, -1.34, -1.2, z - .25, z + .25, L.trim, 0, [.95, .97, 1], { glow: .9, under: 1 });
    for (const z of [cz0, cz1]) { X.box(ux - 9.4, ux + 9.4, -1.2, 1.4, z - .5, z + .5, L.trim, 0, [.9, .9, .9], { top: L.trim, under: 1 }); X.box(ux - 5, ux + 5, -.4, .7, z - .56, z + .56, L.trim, 0, [.2, .8, 1], { glow: .8 }); }
    for (const [b, m] of [[B, mat], [R, roadMat], [X, mat]]) { const me = new THREE.Mesh(b.build(), m); me.receiveShadow = true; me.castShadow = m === mat; me.matrixAutoUpdate = false; root.add(me); if (m === roadMat) me.renderOrder = 1; }
  }
  function wheelMesh() { // turning landmark
    const w = city.wheel, X = new Builder(), n = 24, R = 32; for (const s of [-3, 3]) for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU; X.beam([Math.cos(a) * R, Math.sin(a) * R, s], [Math.cos(b) * R, Math.sin(b) * R, s], .3, [.95, .95, 1]); X.beam([Math.cos(a) * (R + .6), Math.sin(a) * (R + .6), s], [Math.cos(b) * (R + .6), Math.sin(b) * (R + .6), s], .16, k % 2 ? [1, .3, .35] : [.25, .8, 1], 1); if (k % 2) X.beam([0, 0, s], [Math.cos(a) * R, Math.sin(a) * R, s], .12, [.8, .84, .9]); } X.beam([0, 0, -6], [0, 0, 6], 1.4, [.8, .8, .85]);
    const g = new THREE.Mesh(X.build(), mat); g.position.set(w.x, w.y, w.z); g.castShadow = true; root.add(g); city.spin.push(g); const C = new Builder(); C.box(-1.6, 1.6, -3, 0, -1.6, 1.6, L.ribbon, 4, [1, .8, .8], { under: 1 }); const cg = C.build(); const im = new THREE.InstancedMesh(cg, mat, 12); im.frustumCulled = false; root.add(im); city.cabins = im; col.box(w.x - 3, w.x + 3, 34, 41, w.z - 6, w.z + 6);
  }
  function signMesh() {
    const n = city.signs.length, p = [], u = [], ix = []; const v = new V3(), eu = new THREE.Euler(); city.signs.forEach((s, k) => { eu.set(0, s.rot, 0); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(a * s.w / 2, b * s.h / 2, 0).applyEuler(eu); p.push(v.x + s.x, v.y + s.y, v.z + s.z); u.push((s.id % 4 + (a + 1) / 2) / 4, 1 - ((s.id >> 2) + (1 - b) / 2) / 4); } const o = k * 4; ix.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); city.signMat = new THREE.MeshBasicMaterial({ map: signTexture(), color: 0xffffff }); const m = new THREE.Mesh(g, city.signMat); m.frustumCulled = false; root.add(m);
  }
  city.steps = [...jobs.map(j => () => runJob(j)), infra, wheelMesh, signMesh]; city.runJob = runJob;

  const m4 = new THREE.Matrix4();
  city.update = (cam, dt) => {
    const dd = G.q.draw, det = G.q.detail; for (const c of city.chunks) c.m.visible = hyp(c.x - cam.x, c.z - cam.z) < dd + 184; for (const c of city.details) c.m.visible = hyp(c.x - cam.x, c.z - cam.z) < det;
    const a = G.wtime * .07; for (const s of city.spin) s.rotation.z = a; if (city.cabins) { for (let k = 0; k < 12; k++) { const q = a + k / 12 * TAU; m4.makeTranslation(city.wheel.x + Math.cos(q) * 32, city.wheel.y + Math.sin(q) * 32 - .4, city.wheel.z); city.cabins.setMatrixAt(k, m4); } city.cabins.instanceMatrix.needsUpdate = true; }
    city.signMat?.color.setScalar(lerp(.75, 1.9, U.uNight.value));
  };
  // ---- physics queries
  const tmp = [], tr = { h: 0, type: '' };
  city.ground = (x, z, y, step, out) => { // highest support at or below y + step
    let h = -99, type = 'road', c0 = null; const t = city.terrain(x, z, tr); if (t <= y + step) { h = t; type = tr.type; }
    for (const p of col.ramps) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) { const q = lerp(p.y0, p.y1, p.axis === 'x' ? (x - p.x0) / (p.x1 - p.x0) : (z - p.z0) / (p.z1 - p.z0)); if (q <= y + step && q > h) { h = q; type = 'road'; } }
    col.near(x, z, .3, tmp); for (const c of tmp) { if (c.y1 <= y + step && c.y1 > h && x > c.x0 - .25 && x < c.x1 + .25 && z > c.z0 - .25 && z < c.z1 + .25 && (!c.cyl || hyp(x - c.cx, z - c.cz) < c.r + .2)) { h = c.y1; type = c.kind === 'deck' ? 'road' : 'roof'; c0 = c; } }
    out.h = h; out.type = type; out.c = c0; out.blocked = t > y + step; return out;
  };
  // pushes a vertical capsule out of walls; returns the strongest contact
  const near2 = [];
  city.collide = (pos, rad, h, step, hit) => {
    hit.n = 0; col.near(pos.x, pos.z, rad + 1, near2);
    for (const c of near2) {
      if (pos.y + h < c.y0 || pos.y + step >= c.y1) continue;
      if (c.cyl) { const dx = pos.x - c.cx, dz = pos.z - c.cz, d = hyp(dx, dz) || .001, o = c.r + rad - d; if (o > 0) { pos.x += dx / d * o; pos.z += dz / d * o; hit.n++; hit.nx = dx / d; hit.nz = dz / d; hit.c = c; } continue; }
      const qx = clamp(pos.x, c.x0, c.x1), qz = clamp(pos.z, c.z0, c.z1), dx = pos.x - qx, dz = pos.z - qz, d2 = dx * dx + dz * dz; if (d2 >= rad * rad) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), o = rad - d; pos.x += dx / d * o; pos.z += dz / d * o; hit.n++; if (Math.abs(dx) > Math.abs(dz)) { hit.nx = Math.sign(dx); hit.nz = 0; } else { hit.nx = 0; hit.nz = Math.sign(dz); } hit.c = c; }
      else { const a = pos.x - c.x0, b = c.x1 - pos.x, e = pos.z - c.z0, f = c.z1 - pos.z, m = Math.min(a, b, e, f); hit.nx = hit.nz = 0; if (m === a) { pos.x = c.x0 - rad; hit.nx = -1; } else if (m === b) { pos.x = c.x1 + rad; hit.nx = 1; } else if (m === e) { pos.z = c.z0 - rad; hit.nz = -1; } else { pos.z = c.z1 + rad; hit.nz = 1; } hit.n++; hit.c = c; }
    }
    return hit;
  };
  return city;
}
