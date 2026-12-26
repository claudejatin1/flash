// Decodes the sculpted bodies, builds skinned rigs, paints suits per pixel and animates everything
// procedurally: every pose is a small array of joint angles that states write and the rig blends.
import * as THREE from 'three';
import { G, U, V3, clamp, lerp, damp, TAU, HASH_GLSL } from './core.js';
import { BONES, JOINTS, BODIES } from '../assets/bodies.js';

const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', toeL: 'footL', legR: 'hips', shinR: 'legR', footR: 'shinR', toeR: 'footR' };
const cache = {};
export function bodyGeometry(name) {
  if (cache[name]) return cache[name];
  const b = BODIES[name], bin = atob(b.d), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const n = b.n, dv = u8.buffer; let o = 0; const g = new THREE.BufferGeometry(), sp = new Int16Array(dv.slice(0, n * 6)), pos = new Float32Array(n * 3); for (let i = 0; i < pos.length; i++) pos[i] = sp[i] / 32767 * 2.5; o = n * 6;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(dv.slice(o, o + b.i * 2)), 1)); o += b.i * 2;
  const na = new Int8Array(dv.slice(o, o + n * 4)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(na, 4), 3, 0, true)); g.setAttribute('aAO', new THREE.InterleavedBufferAttribute(g.attributes.normal.data, 1, 3, true)); o += n * 4;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(dv.slice(o, o + n * 4)), 4)); o += n * 4; g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(dv.slice(o, o + n * 4)), 4, true)); o += n * 4;
  g.setAttribute('aReg', new THREE.BufferAttribute(new Uint8Array(dv.slice(o, o + n)), 1)); g.boundingSphere = new THREE.Sphere(new V3(0, 1, 0), 3); return cache[name] = g;
}

// ------------------------------------------------------------------ suits
const c3 = h => new THREE.Color(h);
export const SUITS = {
  ember: { name: 'Ember', a: 0xb03408, b: 0x14171c, c: 0xd6dbdc, g: 0x7deaff, pat: 0, cost: 0, note: 'Burnt copper over graphite, ice-lit visor. The original.' },
  tide: { name: 'Tideline', a: 0x0d3a78, b: 0x0c1420, c: 0xc9d6de, g: 0x38dcff, pat: 1, cost: 400, note: 'Deep-water blue with wave-cut plating.' },
  ivory: { name: 'Whitecap', a: 0xd8d4ca, b: 0x8c1218, c: 0x2a2c31, g: 0xff5a2a, pat: 2, cost: 700, note: 'Ceramic shell built for heat.' },
  night: { name: 'Afterdark', a: 0x15161b, b: 0x050608, c: 0x7c1016, g: 0xff2a3c, pat: 1, cost: 1000, note: 'Low-visibility night runner.' },
  verdant: { name: 'Verdigris', a: 0x0f5a48, b: 0x14201c, c: 0xc79a4a, g: 0xa8ff5c, pat: 2, cost: 1400, note: 'Oxidised copper and brass.' },
  solar: { name: 'Solar Crown', a: 0xc87a12, b: 0x5a0d10, c: 0xfff0c8, g: 0xfff2a0, pat: 0, cost: 2200, note: 'Gold-foil weave. Story reward.', story: 8 },
};
export const BOLTS = { amber: { name: 'Amber', a: 0xffa51e, b: 0xff5a0a, cost: 0 }, azure: { name: 'Azure', a: 0x46c8ff, b: 0x1a5cff, cost: 300 }, crimson: { name: 'Crimson', a: 0xff3a30, b: 0xb00818, cost: 300 }, violet: { name: 'Violet', a: 0xc070ff, b: 0x5a1ae0, cost: 500 }, white: { name: 'White-hot', a: 0xfff4e0, b: 0xffb060, cost: 800 }, jade: { name: 'Jade', a: 0x6affa0, b: 0x0aa860, cost: 800 } };

export function heroMaterial(o = {}) {
  const suit = { cA: { value: c3(SUITS.ember.a) }, cB: { value: c3(SUITS.ember.b) }, cC: { value: c3(SUITS.ember.c) }, cG: { value: c3(SUITS.ember.g) }, uPat: { value: 0 }, uPow: { value: .3 }, uHit: { value: 0 }, uFade: { value: 1 } };
  const m = new THREE.MeshStandardMaterial({ roughness: .5, metalness: .1, envMapIntensity: 1.25 }); m.userData.suit = suit; const vil = o.villain ? 1 : 0;
  m.customProgramCacheKey = () => 'hero' + vil;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, suit, { uFx: U.uFx });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAO, aReg; varying vec3 vB, vBN; varying float vAO, vReg;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position; vBN = normal; vAO = aAO; vReg = aReg;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vB, vBN; varying float vAO, vReg; uniform vec3 cA, cB, cC, cG; uniform float uPat, uPow, uHit, uFade, uFx; float sR, sM; vec3 sE; float sBump; ${HASH_GLSL}
vec3 bumpN(vec3 sp, vec3 N, float h){ vec3 sx = dFdx(sp), sy = dFdy(sp), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1); vec3 g = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2); return normalize(abs(det)*N - g); }
float ln(float d, float w){ float a = fwidth(d); return 1.-smoothstep(w, w+a+.0004, abs(d)); }
float fil(float d){ float a = fwidth(d); return 1.-smoothstep(0., a+.0004, d); }`)
      .replace('#include <map_fragment>', `
 vec3 p = vB, n = normalize(vBN); float ax = abs(p.x), front = step(0., p.z); vec3 col = cA; sR = .5; sM = .12; sE = vec3(0.); sBump = 0.;
 float torso = step(ax, .2)*step(.9, p.y)*step(p.y, 1.53), leg = step(p.y, .97)*step(ax,.26), arm = step(.2, ax)*step(1., p.y)*step(p.y,1.56), helm = step(1.575, p.y)*step(ax,.2);
 float armT = clamp((ax-.19)/.5, 0., 1.);
 // flank panels, sweeping forward toward the hips
 float flank = ax - (.098 + .05*sin((p.y-1.02)*6.5)*step(uPat,.5) + (uPat > 1.5 ? .03*step(1.22,p.y) : 0.) - .02*front); float dk = 0.;
 dk = max(dk, torso*fil(-flank)*step(p.y,1.43)); dk = max(dk, leg*fil(-( .11 - ax + (p.y-.9)*(.06+.03*uPat) ))*(1.-front*.0)*step(.5,p.y)*step(ax,.1));
 float yoke = p.y - (1.447 - ax*.42); dk = max(dk, torso*fil(-(yoke+.02*uPat)) * step(uPat,1.5));
 dk = max(dk, arm*step(.44, armT)*step(armT,.5)); dk = max(dk, step(.88, p.y)*step(p.y,1.0)*leg*fil(p.y-(.985-ax*.55)));
 col = mix(col, cB, clamp(dk,0.,1.));
 float seam = max(torso*max(ln(flank,.0022), ln(yoke+.02*uPat,.0022)), leg*ln(p.y-.985+ax*.55,.002)); seam = max(seam, torso*(1.-front)*ln(ax-.012,.0016)); seam = max(seam, leg*ln(p.y-.63-.12*abs(p.z),.0018)); seam = max(seam, arm*ln(armT-.27,.002));
 // knit
 vec3 q = p*vec3(1.,1.,1.)*430.; float knit = sin(q.x+q.z)*sin(q.y+q.z*.3); sBump += knit*.05*(1.-smoothstep(.0006,.003,fwidth(p.y))); sR = .56 - .1*knit*.3; 
 if (vReg > 4.5 && vReg < 5.5) { col = mix(cB*1.7+.02, cC, helm > .5 ? 0. : .16); sR = .3; sM = .55; }
 if (vReg > 2.5 && vReg < 3.5) { col = cB*1.35; sR = .42; sM = .3; float sole = fil(p.y-.026); col = mix(col, cC*.7, sole); float cuff = p.y-(.3+.1*p.z); col = mix(cA, col, fil(cuff)); seam = max(seam, ln(cuff,.003)); sE += cG*ln(p.y-.055-.1*max(p.z,0.),.003)*1.4; }
 if (helm > .5) {
  col = cA; sR = .24; sM = .35; float jaw = p.y - (1.642 + ax*.32 - .1*(p.z-.05)); col = mix(col, cB*1.5, fil(jaw)*step(-.05,p.z)); seam = ln(jaw,.0018)*step(-.05,p.z);
  float vy = p.y - (1.690 + ax*.2 + (vil_ > .5 ? ax*.35 : 0.)); float vis = max(abs(vy) - (.0185 - ax*.06 + .012*step(.5,uPat)*step(ax,.05)), .012 - p.z); float v = fil(vis); seam = max(seam, ln(vis-.004,.0018)*step(0.,p.z));
  col = mix(col, vec3(.01), v); sR = mix(sR,.06,v); float gl = .55 + .45*smoothstep(-.02,.02,vy) + .5*pow(max(0.,1.-abs(ax*9.-fract(uFx*.22)*3.)),3.); sE += cG*v*gl*(1.3+uPow*2.2);
  float crest = ax - .006; col = mix(col, cC, fil(crest)*step(1.76,p.y)*(1.-v)); sE += cG*ln(ax-.0095,.0022)*step(1.775,p.y)*(.7+uPow*2.); if (p.y < 1.6) col = cB;
  col = mix(col, cB*1.6, step(.0865, ax)*(1.-v)); 
 }
 // emblem: twin forward chevrons split by a runner's notch, under a thin open bracket
 if (torso > .5 && p.z > .02) { vec2 e = vec2(ax, p.y-1.352); float ch1 = max(abs(e.y+e.x*.85-.03)-.0085, e.x-.056), ch2 = max(abs(e.y+e.x*.85+.0)-.0085, e.x-.04), ch3 = max(abs(e.y+e.x*.85+.028)-.006, e.x-.022); float notch = .0035 - e.x*step(-.02,e.y); float em = min(min(ch1,ch2),ch3); em = max(em, notch);
  float ring = max(abs(e.y+e.x*.85-.058)-.0026, max(e.x-.072, .012-e.x)); if (vil_ > .5) { em = max(abs(length(e)-.05)-.006, .012-abs(e.y)); ring = max(abs(e.y),e.x-.02)-.006; }
  float E = fil(min(em, ring)); col = mix(col, cC, E*.6); sE += cG*E*(1.1+uPow*2.4); }
 // energy channels: chest to wrists, hips to heels
 float side = smoothstep(.55,.8,abs(n.x)); float ch = arm*ln(p.z+.012-.01*sin(armT*20.)*step(.5,uPat),.0032)*step(.0, n.y*.77+abs(n.x)*.64)*step(.1,armT)*step(armT,.83); ch = max(ch, leg*side*step(0., n.x*sign(p.x))*ln(p.z+.004-.03*(p.y-.5),.0034)*step(.3,p.y)*step(p.y,.86));
 float pulse = .5+.5*sin((arm > .5 ? armT*22. : p.y*18.) - uFx*(6.+uPow*20.)); sE += cG*ch*(.35 + uPow*(1.2+2.4*pulse)); seam *= 1.-ch;
 col *= 1.-.62*clamp(seam,0.,1.); sBump -= seam*.6;
 if (vReg > 5.5 && vReg < 6.5) sE += cG*2.;
 float ao = smoothstep(0.,.95,vAO); col *= mix(.38,1.,ao); sE *= mix(.7,1.,ao); col += uHit*vec3(1.2,.5,.2); diffuseColor.rgb = col;
#ifdef USE_ALPHAHASH
 diffuseColor.a = uFade;
#endif`.replaceAll('vil_', vil + '.'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sM;')
      .replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, sBump*.0035);')
      .replace('#include <emissivemap_fragment>', 'float rim = pow(1.-max(dot(normal, normalize(vViewPosition)),0.), 3.); totalEmissiveRadiance += sE + cG*rim*(.05+uPow*.4) + vec3(.1,.13,.18)*rim;');
  };
  return m;
}
export function wearSuit(mat, id) { const s = SUITS[id] || SUITS.ember, u = mat.userData.suit; u.cA.value.set(s.a); u.cB.value.set(s.b); u.cC.value.set(s.c); u.cG.value.set(s.g); u.uPat.value = s.pat; }

// palette-driven people. Regions: skin, top, trousers, shoes, hair, armour, glow, gloves
export const PEOPLE_FRAG = `
 int rg = int(vReg + .5); vec3 col = rg == 0 ? pal[0] : rg == 1 ? pal[1] : rg == 2 ? pal[2] : rg == 3 ? pal[3] : rg == 4 ? pal[4] : rg == 5 ? pal[5] : rg == 6 ? pal[6] : pal[7]; vec3 p = vB; float ax = abs(p.x); pE = vec3(0.);
 if (rg == 0 && p.y > 1.6 && p.z > .04) { float ey = length(vec2((ax-.031)*1., (p.y-1.708)*1.7)); col = mix(col, vec3(.85), 1.-smoothstep(.012,.015,ey)); col = mix(col, vec3(.05,.03,.02), 1.-smoothstep(.006,.008,ey)); col = mix(col, pal[4]*.7, (1.-smoothstep(.004,.006,abs(p.y-1.729-ax*.05)))*step(.012,ax)*step(ax,.052)); col = mix(col, col*vec3(.75,.42,.4), (1.-smoothstep(.004,.007,abs(p.y-1.648)))*step(ax,.022)); }
 if (rg == 1) { col *= 1.-.35*(1.-smoothstep(.002,.005,abs(p.x)))*step(0.,p.z)*step(p.y,1.45); }
 if (rg == 5 && p.y > 1.6) { float v = step(abs(p.y-1.705-ax*.15), .017)*step(.03,p.z); col = mix(col, vec3(.02), v); pE += pal[6]*v*1.6; }
 if (rg == 6) pE += pal[6]*2.4;
 col *= mix(.4, 1., smoothstep(0.,.95,vAO)) * (.94+.06*sin(p.y*260.)*sin(p.x*260.)); diffuseColor.rgb = col;`;
export function personMaterial(pal) {
  const M = G.q.pbr ? THREE.MeshStandardMaterial : THREE.MeshLambertMaterial, m = new M(); if (G.q.pbr) { m.roughness = .75; m.metalness = .05; }
  const u = m.userData.u = { pal: { value: pal.map(c3) }, uHit: { value: 0 }, uGone: { value: 0 }, uRim: { value: new THREE.Color(0, 0, 0) } };
  m.customProgramCacheKey = () => 'person' + G.q.pbr;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { uFx: U.uFx });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAO, aReg; varying vec3 vB; varying float vAO, vReg;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position; vAO = aAO; vReg = aReg;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB; varying float vAO, vReg; uniform vec3 pal[8]; uniform vec3 uRim; uniform float uHit, uGone, uFx; vec3 pE; ${HASH_GLSL}`)
      .replace('#include <map_fragment>', PEOPLE_FRAG + ' if (uGone > 0.) { float d = vn(vB.xy*22.)*.6+vn(vB.yz*40.)*.4; if (d < uGone) discard; pE += vec3(1.,.5,.12)*smoothstep(uGone+.09,uGone,d)*5.; } pE += uHit*vec3(1.6,1.1,.6);')
      .replace('#include <emissivemap_fragment>', 'float rim = pow(1.-max(dot(normal, normalize(vViewPosition)),0.), 3.); totalEmissiveRadiance += pE + uRim*rim;');
  };
  return m;
}

// ------------------------------------------------------------------ rig
export const PN = 30; // pose channels
export const P_ = { y: 0, pitch: 1, roll: 2, yaw: 3, hipY: 4, spX: 5, spY: 6, spZ: 7, hdX: 8, hdY: 9, aLx: 10, aLz: 11, aLy: 12, eL: 13, aRx: 14, aRz: 15, aRy: 16, eR: 17, lLx: 18, lLz: 19, kL: 20, fL: 21, lRx: 22, lRz: 23, kR: 24, fR: 25, z: 26, wL: 27, wR: 28, sc: 29 };
const REST = .76, axL = new V3(.72, .69, 0).normalize(), axR = new V3(.72, -.69, 0).normalize(), qx = new THREE.Quaternion();
export class Rig {
  constructor(body, material, scale = 1) {
    this.root = new THREE.Group(); this.inner = new THREE.Group(); this.root.add(this.inner); const bones = BONES.map(n => { const b = new THREE.Bone(); b.name = n; return b; }), by = this.b = Object.fromEntries(BONES.map((n, i) => [n, bones[i]]));
    for (const n of BONES) { const p = PARENT[n], j = JOINTS[n]; by[n].rotation.order = 'XYZ'; if (p) { const q = JOINTS[p]; by[n].position.set(j[0] - q[0], j[1] - q[1], j[2] - q[2]); by[p].add(by[n]); } else { by[n].position.set(...j); this.inner.add(by[n]); } }
    this.mesh = new THREE.SkinnedMesh(bodyGeometry(body), material); this.mesh.castShadow = true; this.mesh.receiveShadow = false; this.mesh.frustumCulled = false; this.inner.add(this.mesh); this.root.scale.setScalar(scale); this.root.updateMatrixWorld(true); this.skel = new THREE.Skeleton(bones); this.mesh.bind(this.skel, this.mesh.matrixWorld);
    this.cur = new Float32Array(PN); this.from = new Float32Array(PN); this.to = new Float32Array(PN); this.bt = 1; this.bd = .12; this.key = ''; this.spin = 0;
  }
  // write(target) fills the pose; a change of key cross-fades from whatever was on screen
  pose(key, write, dt, blend = .12) { if (key !== this.key) { this.key = key; this.from.set(this.cur); this.bt = 0; this.bd = blend; } this.bt = Math.min(1, this.bt + dt / this.bd); this.to.fill(0); write(this.to); const t = this.bt * this.bt * (3 - 2 * this.bt); for (let i = 0; i < PN; i++) this.cur[i] = lerp(this.from[i], this.to[i], t); this.apply(this.cur); }
  apply(p) {
    const b = this.b; b.hips.position.set(0, .98 + p[0], p[26]); b.hips.rotation.set(p[1], p[3] + p[4], p[2]); b.spine.rotation.set(p[5] * .45, p[6] * .4, p[7] * .5); b.chest.rotation.set(p[5] * .55, p[6] * .6, p[7] * .5); b.neck.rotation.set(p[8] * .4, p[9] * .4, 0); b.head.rotation.set(p[8] * .6, p[9] * .6, 0);
    b.armL.rotation.set(p[10], p[12], -REST + p[11]); b.armR.rotation.set(p[14], -p[16], REST - p[15]); b.foreL.quaternion.setFromAxisAngle(axL, -p[13]); b.foreR.quaternion.setFromAxisAngle(axR, -p[17]); b.handL.quaternion.setFromAxisAngle(axL, -p[27]); b.handR.quaternion.setFromAxisAngle(axR, -p[28]);
    b.legL.rotation.set(-p[18], 0, p[19]); b.legR.rotation.set(-p[22], 0, -p[23]); b.shinL.rotation.x = p[20]; b.shinR.rotation.x = p[24]; b.footL.rotation.x = p[21]; b.footR.rotation.x = p[25]; b.toeL.rotation.x = Math.max(0, p[21]) * -.5; b.toeR.rotation.x = Math.max(0, p[25]) * -.5;
  }
  joint(n, out) { return out.setFromMatrixPosition(this.b[n].matrixWorld); }
}

// ------------------------------------------------------------------ poses
const S = Math.sin, C = Math.cos, X = Math.max;
export const Pose = {
  idle(p, t, heroic = 1) { const b = S(t * 1.7); p[0] = -.012 + b * .006; p[5] = .02 + b * .018; p[8] = -.04; p[9] = S(t * .43) * .22 * heroic; p[11] = .13 * heroic; p[15] = .13 * heroic; p[10] = .1 + b * .02; p[14] = .1 - b * .02; p[13] = .32; p[17] = .32; p[19] = .13; p[23] = .13; p[18] = .06; p[22] = -.05; p[20] = .06; p[24] = .06; p[6] = S(t * .5) * .05; },
  guard(p, t) { const b = S(t * 5) * .02; p[0] = -.1 + b; p[4] = -.45; p[5] = .16; p[6] = .12; p[9] = .3; p[10] = -1.0; p[11] = .1; p[13] = 1.75; p[14] = -.85; p[15] = .2; p[17] = 1.95; p[18] = .55; p[20] = .55; p[22] = -.22; p[24] = .5; p[19] = .16; p[23] = .2; p[25] = -.2; },
  // f phase, k 0 jog .. 1 top speed, style
  run(p, f, k, style, turn = 0) {
    const A = lerp(.55, 1.02, k), kn = lerp(1.35, 2.0, k), ln = lerp(.1, .52, k), c = lerp(.22, .5, k); const leg = (q, i) => { p[i] = A * C(q) + c; p[i + 2] = .22 + kn * X(0, -S(q + .5)) ** 1.3 + .25 * X(0, S(q - .3)) * (1 - k); p[i + 3] = .35 * X(0, S(q - .9)) - .15; }; leg(f, 18); leg(f + Math.PI, 22); p[19] = p[23] = .02;
    p[0] = -.05 - .03 * k + .045 * Math.abs(S(f + .4)) * (1 - k * .4); p[1] = ln; p[2] = -turn * .5; p[4] = S(f + .3) * .16; p[6] = -C(f) * lerp(.22, .34, k); p[5] = ln * .28; p[8] = -ln * 1.12; p[9] = turn * .5; p[7] = -turn * .25;
    if (style === 'glide') { p[10] = 1.15 + S(f) * .1; p[14] = 1.15 - S(f) * .1; p[11] = p[15] = .32; p[13] = p[17] = .18; p[1] += .16 * k; p[8] -= .16 * k; }
    else if (style === 'blade') { p[10] = -C(f) * .5 + .75; p[14] = C(f) * .5 + .75; p[13] = p[17] = .5; p[11] = p[15] = .2; p[27] = p[28] = -.5; }
    else { const a = lerp(.6, 1.15, k); p[10] = C(f) * a + .22; p[14] = -C(f) * a + .22; p[13] = 1.55 - C(f) * .35; p[17] = 1.55 + C(f) * .35; p[11] = p[15] = .1; }
  },
  rise(p, t, k) { p[1] = .12 + k * .25; p[18] = 1.25; p[20] = 1.5; p[22] = -.25; p[24] = .35; p[25] = .7; p[10] = -1.9; p[13] = .5; p[14] = .7; p[17] = .9; p[11] = .2; p[15] = .35; p[8] = -.25; p[6] = .2; },
  fall(p, t, k) { const w = S(t * 7) * .1; p[1] = .15 + k * .55; p[18] = .5 + w; p[20] = .9; p[22] = -.1 - w; p[24] = .8; p[10] = -.35 + w; p[14] = -.35 - w; p[11] = 1.15; p[15] = 1.15; p[13] = p[17] = .45; p[8] = -.35 - k * .4; p[25] = p[21] = .5; },
  dive(p, t) { p[1] = 1.45; p[10] = -2.8; p[11] = .1; p[13] = .1; p[14] = .4; p[15] = .15; p[17] = .3; p[18] = .1; p[22] = -.1; p[20] = .5; p[24] = .15; p[8] = -1.0; p[21] = p[25] = .7; },
  flip(p, t) { p[18] = p[22] = 1.9; p[20] = p[24] = 2.0; p[10] = p[14] = -1.1; p[13] = p[17] = 1.6; p[5] = .7; p[8] = .3; },
  land(p, t) { p[0] = -.52; p[1] = .42; p[18] = 1.75; p[20] = 1.95; p[21] = -.3; p[22] = .55; p[24] = 2.05; p[25] = .5; p[10] = -.55; p[13] = .15; p[11] = .1; p[14] = .9; p[15] = .75; p[17] = .3; p[8] = -.45; p[5] = .25; p[19] = .22; p[23] = .25; },
  slide(p, t) { p[0] = -.72; p[1] = -.72; p[4] = .35; p[18] = 1.0; p[20] = .12; p[22] = 1.35; p[24] = 1.7; p[10] = .7; p[11] = .7; p[13] = .4; p[14] = -.5; p[15] = .7; p[17] = .9; p[8] = .6; p[6] = -.3; p[21] = .3; },
  crouch(p, t, f, mv) { p[0] = -.38; p[1] = .5; p[5] = .15; p[8] = -.5; const s = S(f) * .35 * mv; p[18] = 1.25 + s; p[20] = 1.65; p[22] = .75 - s; p[24] = 1.65; p[10] = .1 - s; p[14] = .1 + s; p[13] = p[17] = 1.1; p[19] = p[23] = .15; p[21] = p[25] = -.2; },
  dash(p) { p[1] = .95; p[18] = .9; p[20] = 1.1; p[22] = -.55; p[24] = .25; p[10] = 1.2; p[14] = 1.2; p[11] = p[15] = .35; p[13] = p[17] = .2; p[8] = -.85; p[25] = .7; },
  drift(p, t, s) { p[0] = -.34; p[1] = .28; p[2] = -s * .62; p[3] = s * .5; p[18] = .9; p[20] = 1.3; p[22] = .5; p[24] = .8; p[19] = s > 0 ? .75 : .1; p[23] = s < 0 ? .75 : .1; p[10] = .3; p[14] = .3; p[11] = s > 0 ? 1.1 : .5; p[15] = s < 0 ? 1.1 : .5; p[13] = p[17] = .5; p[8] = -.2; p[9] = -s * .5; },
  swim(p, t) { p[0] = -.35; p[1] = .7; p[8] = -.8; p[10] = -1.6 + S(t * 4) * 1.2; p[14] = -1.6 - S(t * 4) * 1.2; p[13] = p[17] = .4; p[11] = p[15] = .4; p[18] = .3 + S(t * 8) * .3; p[22] = .3 - S(t * 8) * .3; p[20] = p[24] = .4; },
  punch(p, k, side) { const e = k < .3 ? -(k / .3) * .5 : Math.min(1, (k - .3) / .18), r = k > .7 ? 1 - (k - .7) / .3 : 1, q = e * r; Pose.guard(p, 0); p[1] = .2 * X(0, q); p[6] = side * (.2 + q * .75); p[4] = side * q * .35; const i = side > 0 ? 14 : 10; p[i] = lerp(-.7, -1.62, X(0, q)); p[i + 3] = lerp(2.1, .06, X(0, q)); p[i + 1] = .04; p[i + 2] = -.3 * X(0, q); p[26] = .1 * X(0, q); p[18] = .85; p[22] = -.45; p[24] = .3; },
  hook(p, k, side) { Pose.punch(p, k, side); const q = clamp((k - .25) / .3); const i = side > 0 ? 14 : 10; p[i] = -1.45; p[i + 1] = lerp(1.2, .1, q); p[i + 3] = 1.15; p[6] = side * lerp(-.7, 1.1, q); },
  kick(p, k) { const q = S(clamp(k / .8) * Math.PI); Pose.guard(p, 0); p[1] = -.45 * q; p[3] = -.7 * q; p[22] = lerp(.2, 1.75, q); p[23] = .35 * q; p[24] = lerp(1.6, .05, q); p[18] = .05; p[20] = .22; p[4] = 0; },
  upper(p, k) { const q = clamp((k - .2) / .3); Pose.guard(p, 0); p[0] = lerp(-.35, .08, q); p[1] = lerp(.35, -.15, q); p[14] = lerp(.3, -2.75, q); p[17] = lerp(1.4, .5, q); p[6] = lerp(-.5, .7, q); p[18] = lerp(1.1, .1, q); p[20] = lerp(1.3, .2, q); p[8] = -.3 * q; },
  cast(p, k) { const q = clamp((k - .15) / .2) * (k > .75 ? 1 - (k - .75) / .25 : 1); Pose.guard(p, 0); p[1] = .12 * q; p[6] = lerp(-.7, .75, q); p[14] = lerp(-.4, -1.58, q); p[17] = lerp(1.9, .05, q); p[15] = .05; p[10] = .5; p[13] = .8; p[28] = -.6 * q; p[18] = .8; },
  raise(p, k) { const q = clamp(k / .3); p[10] = p[14] = -2.7 * q; p[11] = p[15] = .45; p[13] = p[17] = .35; p[5] = -.25 * q; p[8] = -.4 * q; p[18] = .3; p[22] = -.25; p[19] = p[23] = .2; p[0] = -.05; },
  slam(p, k) { const q = clamp(k / .25); if (q < 1) { Pose.raise(p, 1); p[18] = p[22] = 1.2; p[20] = p[24] = 1.6; } else { Pose.land(p); p[14] = -.9; p[17] = .05; p[10] = 1.0; } },
  twister(p) { p[10] = p[14] = 0; p[11] = p[15] = 1.45; p[13] = p[17] = .05; p[18] = .6; p[20] = .8; p[22] = -.1; p[24] = .3; p[0] = -.05; },
  hit(p, k) { const q = S(clamp(k) * Math.PI); Pose.guard(p, 0); p[1] = -.4 * q; p[6] = .7 * q; p[8] = -.5 * q; p[10] = -.4; p[14] = -.2; p[11] = .7 * q; p[15] = .7 * q; },
  tumble(p, t) { p[10] = -1.8 + S(t * 9) * .5; p[14] = -1.4 - S(t * 8) * .5; p[11] = p[15] = .9; p[13] = p[17] = .6; p[18] = .9 + S(t * 7) * .3; p[22] = .3; p[20] = 1.0; p[24] = .8; p[5] = -.3; },
  lie(p) { p[0] = -.84; p[1] = -1.52; p[11] = p[15] = 1.0; p[10] = p[14] = .2; p[18] = .15; p[20] = .35; p[22] = .05; p[24] = .1; p[19] = .2; p[23] = .22; },
  cower(p, t) { p[0] = -.45 + S(t * 15) * .006; p[1] = .55; p[5] = .5; p[8] = .3; p[10] = p[14] = -2.1; p[13] = p[17] = 2.2; p[11] = p[15] = .1; p[18] = 1.6; p[22] = 1.4; p[20] = p[24] = 2.0; },
  carry(p) { p[10] = p[14] = -.95; p[13] = p[17] = 1.25; p[11] = p[15] = -.08; p[5] = -.08; }, // layered over run
  held(p) { p[1] = -.25; p[18] = p[22] = 1.35; p[20] = p[24] = 1.3; p[10] = -.9; p[14] = -.5; p[13] = p[17] = .9; p[8] = .3; p[5] = .3; },
  aim(p, t, tw = 0) { Pose.guard(p, t); p[4] = -.6; p[6] = .2; p[14] = -1.5; p[17] = .15; p[15] = -.1; p[10] = -1.35; p[13] = .75; p[11] = -.25; p[9] = .35; },
  cheer(p, t) { const b = Math.abs(S(t * 6)); p[0] = b * .06 - .04; p[10] = p[14] = -2.5 - b * .3; p[11] = p[15] = .35; p[13] = p[17] = .5; p[20] = p[24] = .3 * (1 - b); p[18] = p[22] = .15 * (1 - b); p[8] = -.2; },
  victory(p, t) { Pose.idle(p, t, 0); p[14] = -.3; p[17] = 1.8; p[15] = .75; p[10] = -.3; p[13] = 1.8; p[11] = .75; p[8] = -.12; p[5] = -.08; p[19] = p[23] = .2; },
  dizzy(p, t) { p[0] = -.12; p[5] = .45 + S(t * 3) * .1; p[7] = S(t * 2.4) * .25; p[8] = .35; p[10] = p[14] = -.1; p[13] = p[17] = .25; p[18] = .4; p[20] = .6; p[22] = .1; p[24] = .5; p[2] = S(t * 2.4) * .1; },
};
