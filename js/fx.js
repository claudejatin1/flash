// Lightning, sparks, smoke, decals, shock rings, ribbons, clones and debris. Everything is pooled:
// nothing here allocates while the game is running.
import * as THREE from 'three';
import { G, U, V3, clamp, lerp, damp, rand, TAU, HASH_GLSL } from './core.js';
import { crackTexture } from './textures.js';
import { bodyGeometry } from './character.js';

const hyp3 = Math.hypot; const v0 = new V3(), v1 = new V3(), v2 = new V3(), v3 = new V3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), UP = new V3(0, 1, 0), Zp = new V3(0, 0, 1);

export function createFx(scene) {
  const F = {}, Q = G.q;
  // ---- glowing segments: bolts, trails, tracers and wind all share this one draw call
  const MAX = Q.segs, sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
  const sb = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * 12), 12).setUsage(THREE.DynamicDrawUsage); sg.setAttribute('sA', new THREE.InterleavedBufferAttribute(sb, 4, 0)); sg.setAttribute('sB', new THREE.InterleavedBufferAttribute(sb, 4, 4)); sg.setAttribute('sC', new THREE.InterleavedBufferAttribute(sb, 4, 8));
  const smat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 sA, sB, sC; varying vec2 vP; varying vec4 vC; varying float vL; void main(){ vec3 a = sA.xyz, b = sB.xyz; vec3 d = b-a; float L = length(d); d /= max(L,1e-4); vec3 mid = mix(a,b,position.x); float w = mix(sA.w,sB.w,position.x); float dist = distance(cameraPosition, mid); w = max(w, dist*.0011); vec3 s = normalize(cross(d, cameraPosition-mid)); vec3 p = mid + s*position.y*w + d*(position.x*2.-1.)*w*.55; vP = vec2(position.x, position.y); vC = sC; vL = L/w; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec2 vP; varying vec4 vC; varying float vL; void main(){ float y = abs(vP.y); float e = 1.; if (vL > .01) { float x = vP.x*(vL+1.1)-.55; float o = max(max(-x, x-vL), 0.)*1.8; y = sqrt(y*y+o*o); } float g = max(1.-y,0.); float core = smoothstep(.34,.08,y); gl_FragColor = vec4((vC.rgb*g*g*1.15 + mix(vC.rgb,vec3(1.),.72)*core*1.9)*vC.a, 1.); }` });
  const sm = new THREE.Mesh(sg, smat); sm.frustumCulled = false; sm.renderOrder = 20; scene.add(sm); let sn = 0; const sd = sb.array;
  const seg = F.seg = (ax, ay, az, bx, by, bz, wa, wb, r, g, b, a) => { if (sn >= MAX) return; const o = sn++ * 12; sd[o] = ax; sd[o + 1] = ay; sd[o + 2] = az; sd[o + 3] = wa; sd[o + 4] = bx; sd[o + 5] = by; sd[o + 6] = bz; sd[o + 7] = wb; sd[o + 8] = r; sd[o + 9] = g; sd[o + 10] = b; sd[o + 11] = a; };
  // midpoint-style jagged bolt drawn right now
  F.bolt = (a, b, w, c, al, jag = .16, n = 7, fork = 0) => {
    const L = a.distanceTo(b); let px = a.x, py = a.y, pz = a.z; for (let i = 1; i <= n; i++) { const t = i / n, e = i === n ? 0 : L * jag * Math.sin(t * Math.PI) ** .5; const x = lerp(a.x, b.x, t) + rand(-e, e), y = lerp(a.y, b.y, t) + rand(-e, e), z = lerp(a.z, b.z, t) + rand(-e, e); seg(px, py, pz, x, y, z, w * (1.1 - t * .5), w * (1.1 - (t + 1 / n) * .5), c.r, c.g, c.b, al); if (fork && i < n && Math.random() < fork) { const f = L * .22; seg(x, y, z, x + rand(-f, f), y + rand(-f, f), z + rand(-f, f), w * .55, w * .1, c.r, c.g, c.b, al * .8); } px = x; py = y; pz = z; }
  };
  const live = []; // bolts that persist for a few frames and re-roll their shape
  F.arc = (a, b, o = {}) => { if (live.length < 60) live.push({ a: a.clone(), b: b.clone(), t: 0, d: o.d ?? .16, w: o.w ?? .07, c: o.c || U.uHeroCol.value, jag: o.jag ?? .16, n: o.n ?? 8, fork: o.fork ?? .25, al: o.al ?? 1.4 }); };
  F.strike = (x, y, z, h = 60, w = .5) => { v0.set(x + rand(-h * .2, h * .2), y + h, z + rand(-h * .2, h * .2)); v1.set(x, y, z); F.arc(v0, v1, { d: .32, w: w * .3, n: 14, jag: .1, fork: .5, al: 2.6 }); F.arc(v0, v1, { d: .22, w: w * .14, n: 12, jag: .14, fork: .3, al: 2 }); };

  // ---- closed-form particles: written once at birth, the GPU does the rest
  const mkP = (N, add) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const b = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 16).fill(-99), 16).setUsage(THREE.DynamicDrawUsage); 'pA pB pC pD'.split(' ').forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uT: { value: 0 }, ...U },
      vertexShader: `attribute vec4 pA,pB,pC,pD; uniform float uT; varying vec2 vP; varying vec4 vC; varying float vK; varying float vS; void main(){ float t = uT-pA.w, k = t/pB.w; vP = position.xy; vC = pC; vK = k; vS = pD.w; if (k < 0. || k > 1.) { gl_Position = vec4(2.,2.,2.,1.); return; } float dr = pD.z; float f = dr > 0. ? (1.-exp(-dr*t))/dr : t; vec3 p = pA.xyz + pB.xyz*f + vec3(0.,-.5*pD.y*t*t,0.);
        vec3 vel = pB.xyz*exp(-dr*t) + vec3(0.,-pD.y*t,0.); vec3 V = cameraPosition-p; float s = pD.x; ${add ? `float sp = length(vel); vec3 d = vel/max(sp,.001); vec3 sd = normalize(cross(d,V)); p += sd*position.x*s*(1.-k*.7) + d*position.y*(s + min(sp*.028, 2.2)*(1.-k));` : `s *= .35+1.4*sqrt(k); vec3 R = normalize(cross(vec3(0,1,0),V)), Up = normalize(cross(V,R)); float a = pA.w*7.+t*.6; vec2 q = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; p += (R*q.x+Up*q.y)*s;`} gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vC; varying float vK, vS; uniform vec3 uSkyHor; uniform float uNight; ${HASH_GLSL} void main(){ float d = length(vP); if (d > 1.) discard; ${add ? 'float g = 1.-d; gl_FragColor = vec4((vC.rgb*g + vec3(1.)*pow(g,4.))*vC.a*(1.-vK*vK)*2.2, 1.);' : 'float n = vn(vP*2.2+vS*30.)*.65+vn(vP*5.+vS*9.)*.35; float a = smoothstep(1.,.15,d+(n-.5)*.9)*vC.a*(1.-vK)*smoothstep(0.,.08,vK); gl_FragColor = vec4(vC.rgb*(.45+uSkyHor*.7)*(.75+n*.5), a);'}
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
    const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = add ? 19 : 12; scene.add(me); let i = 0, lo = N, hi = 0; const a = b.array;
    return { put(x, y, z, vx, vy, vz, life, r, gg, bb, al, size, grav, drag) { const o = i * 16; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = m.uniforms.uT.value; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life; a[o + 8] = r; a[o + 9] = gg; a[o + 10] = bb; a[o + 11] = al; a[o + 12] = size; a[o + 13] = grav; a[o + 14] = drag; a[o + 15] = Math.random(); if (i < lo) lo = i; if (i > hi) hi = i; i = (i + 1) % N; }, flush() { if (hi >= lo) { b.clearUpdateRanges(); b.addUpdateRange(lo * 16, (hi - lo + 1) * 16); b.needsUpdate = true; lo = N; hi = 0; } }, m };
  };
  const spark = mkP(Q.parts * 2400 | 0 || 300, true), smoke = mkP(Q.parts * 700 | 0 || 120, false); F.time = 0;
  const cnt = n => { n *= Q.parts; return n < 1 ? (Math.random() < n ? 1 : 0) : Math.round(n); };
  F.sparks = (p, n, sp, c = U.uHeroCol.value, o = {}) => { for (let i = cnt(n); i-- > 0;) { const a = rand(TAU), u = rand(-.35, 1), s = sp * rand(.3, 1), h = Math.sqrt(1 - u * u); spark.put(p.x, p.y, p.z, Math.cos(a) * h * s + (o.vx || 0), u * s + (o.up || 0), Math.sin(a) * h * s + (o.vz || 0), rand(.2, o.life || .7), c.r, c.g, c.b, o.al || 1, o.size || .035, o.grav ?? 14, o.drag ?? 1.4); } };
  F.puff = (p, n, sp, c, o = {}) => { for (let i = cnt(n); i-- > 0;) { const a = rand(TAU), s = sp * rand(.4, 1); smoke.put(p.x + rand(-.3, .3), p.y + rand(0, .3), p.z + rand(-.3, .3), Math.cos(a) * s + (o.vx || 0), rand(.2, 1) * (o.up ?? sp * .4), Math.sin(a) * s + (o.vz || 0), rand(.5, 1) * (o.life || 1.1), c[0], c[1], c[2], o.al ?? .4, (o.size || .8) * rand(.6, 1.3), o.grav ?? -.4, o.drag ?? 2); } };
  F.spray = (p, vx, vz, k) => { for (let i = cnt(6 * k); i-- > 0;) smoke.put(p.x + rand(-.4, .4), p.y, p.z + rand(-.4, .4), vx * rand(.1, .4) + rand(-4, 4), rand(3, 11) * k, vz * rand(.1, .4) + rand(-4, 4), rand(.4, .9), .85, .95, 1, .5, rand(.3, .9), 16, .5); };
  F.ember = (p, r) => spark.put(p.x + rand(-r, r), p.y, p.z + rand(-r, r), rand(-1, 1), rand(2, 7), rand(-1, 1), rand(.8, 2), 1, .45, .1, .9, .07, -1, .3);
  F.flame = (x, y, z, s) => { spark.put(x + rand(-s, s), y, z + rand(-s, s), rand(-.6, .6), rand(3, 6), rand(-.6, .6), rand(.4, .9), 1, rand(.28, .5), .06, .55, s * rand(.35, .7), -2, .6); if (Math.random() < .35) smoke.put(x + rand(-s, s), y + 2, z + rand(-s, s), rand(-1, 1), rand(3, 6), rand(-1, 1), rand(1.5, 3), .1, .09, .09, .55, s * 1.4, -.5, .4); };

  // ---- ground decals and shock rings
  const DN = 24, dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); const db = new THREE.InstancedInterleavedBuffer(new Float32Array(DN * 12), 12); 'dA dB dC'.split(' ').forEach((n, i) => dg.setAttribute(n, new THREE.InterleavedBufferAttribute(db, 4, i * 4)));
  const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: { value: 0 }, uM: { value: crackTexture() } },
    vertexShader: `attribute vec4 dA,dB,dC; uniform float uT; varying vec2 vP; varying vec4 vC; varying float vK, vR; void main(){ float t = uT-dA.w; vK = t/dB.w; vP = position.xz; vC = dC; vR = dB.z; float s = dB.x; if (dB.z > .5) s *= 1.-pow(1.-clamp(vK,0.,1.),2.2); vec3 q = position*s; if (dB.y > .5) q = dB.y < 1.5 ? q.yxz : (dB.y < 2.5 ? q.xzy : q); vec3 p = dA.xyz+q; if (vK<0.||vK>1.) p = vec3(1e6); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec2 vP; varying vec4 vC; varying float vK, vR; uniform sampler2D uM; void main(){ float d = length(vP); if (d>1.) discard; if (vR > .5) { float r = pow(smoothstep(.45,.93,d),2.)*smoothstep(1.,.9,d); float n = .7+.3*sin(atan(vP.x,vP.y)*24.+vK*9.); gl_FragColor = vec4(vC.rgb*r*n*(1.-vK)*(1.-vK)*vC.a*1.5, r*.1*(1.-vK)); } else { float m = texture2D(uM, vP*.5+.5).r*smoothstep(1.,.6,d); float hot = exp(-vK*7.); float f = 1.-smoothstep(.75,1.,vK); gl_FragColor = vec4(vC.rgb*m*hot*5.*vC.a, (m*.85+smoothstep(.55,0.,d)*.28)*f); } }` });
  const dme = new THREE.Mesh(dg, dm); dme.frustumCulled = false; dme.renderOrder = 6; scene.add(dme); let di = 0; for (let i = 0; i < DN; i++) db.array[i * 12 + 7] = .001;
  const dec = (x, y, z, s, ori, ring, life, c, a) => { const o = di * 12, A = db.array; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = F.time; A[o + 4] = s; A[o + 5] = ori; A[o + 6] = ring; A[o + 7] = life; A[o + 8] = c.r; A[o + 9] = c.g; A[o + 10] = c.b; A[o + 11] = a; db.needsUpdate = true; di = (di + 1) % DN; };
  F.wipe = () => { for (let i = 0; i < DN; i++) db.array[i * 12 + 7] = .001; db.needsUpdate = true; }; F.crack = (p, s, c = U.uHeroCol.value) => dec(p.x, p.y + .03, p.z, s, 0, 0, 9, c, 1); F.ring = (p, s, c = U.uHeroCol.value, life = .55, ori = 0, a = 1) => dec(p.x, p.y + .08, p.z, s, ori, 1, life, c, a);

  // ---- vapour cone and shock shell for the sound barrier
  const cg = new THREE.CylinderGeometry(.3, 5, 6, 40, 6, true).rotateX(-Math.PI / 2).translate(0, 0, -2.2), cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uFx: U.uFx, uC: U.uHeroCol }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vU; uniform float uK, uFx; uniform vec3 uC; ${HASH_GLSL} void main(){ float n = vn(vec2(vU.x*26., vU.y*5.+uFx*24.)); float a = smoothstep(0.,.35,vU.y)*smoothstep(1.,.75,vU.y); gl_FragColor = vec4(mix(vec3(.75,.85,1.),uC,.35)*(.25+n*.75)*a*uK, 1.); }` });
  F.cone = new THREE.Mesh(cg, cm); F.cone.visible = false; F.cone.frustumCulled = false; F.cone.renderOrder = 18; scene.add(F.cone);

  // ---- aura shell + afterimage clones
  const skinV = extra => `#include <common>
#include <skinning_pars_vertex>
uniform float uFx, uPuff; varying vec3 vN, vV, vB; void main(){ vec3 objectNormal = normal; vec3 transformed = position; vB = position; ${extra}
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <skinning_vertex>
vec4 w = modelMatrix*vec4(transformed,1.); vN = normalize(mat3(modelMatrix)*objectNormal); vV = normalize(cameraPosition-w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }`;
  const auraMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uFx: U.uFx, uPuff: { value: .03 }, uK: { value: 0 }, uC: { value: new THREE.Color(1, .6, .1) }, uC2: { value: new THREE.Color(1, .3, .05) }, uSt: { value: 0 } },
    vertexShader: skinV('transformed += normal*uPuff*(1.+.6*sin(position.y*38.+uFx*22.)*sin(position.x*31.-uFx*17.));'),
    fragmentShader: `varying vec3 vN,vV,vB; uniform float uK,uFx,uSt; uniform vec3 uC,uC2; ${HASH_GLSL} void main(){ float f = pow(1.-abs(dot(normalize(vN),vV)),2.2); float n = vn(vB.xy*vec2(13.,9.)-vec2(0.,uFx*9.)), a; if (uSt < .5) a = f*(.45+n); else if (uSt < 1.5) a = pow(1.-abs(n-.5)*2.,9.)*1.8+f*.35; else a = smoothstep(.5,.62,sin(vB.y*70.-uFx*20.)*.5+.5)*f*1.6; gl_FragColor = vec4(mix(uC2,uC,n)*a*uK, 1.); }` });
  F.auraMat = auraMat;
  const cloneMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uFx: U.uFx, uPuff: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color(1, .55, .12) } }, vertexShader: skinV(''), fragmentShader: `varying vec3 vN,vV,vB; uniform float uK,uFx; uniform vec3 uC; void main(){ float f = pow(1.-abs(dot(normalize(vN),vV)),1.6); float s = .6+.4*sin(vB.y*120.-uFx*40.); gl_FragColor = vec4(uC*(f*1.3+.09)*s*uK, 1.); }` });
  const HN = 40; let hist = null, hi = 0, hc = 0; F.clones = [];
  F.attachHero = rig => {
    F.aura = new THREE.SkinnedMesh(bodyGeometry('heroLo'), auraMat); F.aura.bind(rig.skel, rig.mesh.bindMatrix); F.aura.frustumCulled = false; F.aura.renderOrder = 15; rig.inner.add(F.aura); F.rig = rig; const L = rig.skel.bones.length * 16; hist = Array.from({ length: HN }, () => new Float32Array(L));
    for (let i = 0; i < 9; i++) { const me = new THREE.SkinnedMesh(bodyGeometry('heroLo'), cloneMat()), sk = new THREE.Skeleton(rig.skel.bones, rig.skel.boneInverses); sk.update = () => { }; sk.boneMatrices = new Float32Array(L); sk.computeBoneTexture(); me.bind(sk, new THREE.Matrix4()); me.frustumCulled = false; me.visible = false; me.renderOrder = 14; scene.add(me); F.clones.push({ me, sk, k: 0, t: 0, d: 0, mode: 0 }); }
  };
  F.setClone = (c, mats, dx = 0, dy = 0, dz = 0, rot = 0, cx = 0, cz = 0) => { const o = c.sk.boneTexture ? c.sk.boneTexture.image.data : c.sk.boneMatrices, s = Math.sin(rot), k = Math.cos(rot); for (let i = 0; i < mats.length; i += 4) { let x = mats[i], z = mats[i + 2]; if (rot) { if (i % 16 === 12) { x -= cx; z -= cz; } const nx = x * k + z * s, nz = -x * s + z * k; x = nx; z = nz; if (i % 16 === 12) { x += cx; z += cz; } } o[i] = x; o[i + 1] = mats[i + 1]; o[i + 2] = z; o[i + 3] = mats[i + 3]; if (i % 16 === 12) { o[i] += dx; o[i + 1] += dy; o[i + 2] += dz; } } if (c.sk.boneTexture) c.sk.boneTexture.needsUpdate = true; };
  F.now = () => hist[(hi + HN - 1) % HN];
  // a posed ghost left behind at the hero's current frame
  F.ghost = (dx, dy, dz, rot, life, k = 1) => { for (let i = 5; i < 9; i++) { const c = F.clones[i]; if (c.t <= 0) { const p = G.player.pos; F.setClone(c, F.now(), dx, dy, dz, rot, p.x, p.z); c.t = c.d = life; c.k = k; return c; } } };

  // ---- debris bodies
  const RN = Q.debris, rgq = new THREE.DodecahedronGeometry(.5, 0), rm = new THREE.InstancedMesh(rgq, new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: .95, flatShading: true }), RN); rm.castShadow = true; rm.frustumCulled = false; scene.add(rm); const rb = Array.from({ length: RN }, () => ({ t: 0, p: new V3(), v: new V3(), r: new THREE.Euler(), w: new V3(), s: 1, sy: 1 })); let ri = 0; for (let i = 0; i < RN; i++) rm.setMatrixAt(i, ZERO); const tcol = new THREE.Color(); for (let i = 0; i < RN; i++) rm.setColorAt(i, tcol.set(0xffffff));
  F.debris = (p, n, sp, s, col = 0x9a958c, vx = 0, vz = 0) => { for (let i = Math.ceil(n * Q.parts); i-- > 0;) { const b = rb[ri]; b.t = rand(2, 4); b.p.set(p.x + rand(-s, s), p.y + rand(0, s), p.z + rand(-s, s)); b.v.set(rand(-1, 1) * sp + vx, rand(.4, 1.2) * sp, rand(-1, 1) * sp + vz); b.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)); b.s = s * rand(.3, 1); b.sy = rand(.4, 1); rm.setColorAt(ri, tcol.set(col)); ri = (ri + 1) % RN; } rm.instanceColor.needsUpdate = true; };

  // ---- hero trails: position histories at joints, drawn as crawling bolts
  const TR = ['handL', 'handR', 'footL', 'footR', 'chest', 'head'], TL = Q.trail, th = TR.map(() => new Float32Array(TL * 3)); let tl = 0, tc = 0, tLast = new V3(1e9, 0, 0); F.trailReset = () => { tl = 0; };
  const c2 = U.uHeroCol2 = { value: new THREE.Color(1, .3, .05) }; const jx = i => { const s = Math.sin(i * 127.1 + F.seedT * 311.7) * 43758.5; return (s - Math.floor(s)) - .5; };
  F.seedT = 0; let seedClock = 0;
  F.trails = (dt, k, style) => { // k: 0..1 intensity
    const h = G.player; if (k > .02 && h.pos.distanceTo(tLast) > lerp(.35, 1.15, h.sf)) { tLast.copy(h.pos); for (let j = 0; j < TR.length; j++) { h.rig.joint(TR[j], v0); const a = th[j], o = tc * 3; a[o] = v0.x; a[o + 1] = v0.y; a[o + 2] = v0.z; } tc = (tc + 1) % TL; tl = Math.min(TL, tl + 1); } else if (k <= .02) { tl = Math.max(0, tl - dt * 90 | 0); }
    if (tl > 1 && h.speed < 4) tl = Math.max(0, tl - Math.ceil(dt * 60)); if (tl < 2) return;
    const a = U.uHeroCol.value, b = c2.value, smoothT = style === 'silk', twin = style === 'twin', n0 = twin ? 2 : 6;
    // walk back along the recorded path in even steps, so the bolt is equally jagged at any speed
    const LEN = lerp(5, 30, clamp(h.sf * 1.3)) * (twin ? 1.3 : 1), n = Math.round(TL * .9), st = LEN / n, cam = G.camera.position;
    for (let j = 0; j < n0; j++) {
      const A = th[j]; h.rig.joint(TR[j], v0); let px = v0.x, py = v0.y, pz = v0.z, qx = px, qy = py, qz = pz, i = 0, o = ((tc - 1 + TL) % TL) * 3, sl = hyp3(A[o] - qx, A[o + 1] - qy, A[o + 2] - qz), acc = 0, walked = 0;
      for (let q = 1; q <= n && i < tl; q++) {
        let need = st; while (i < tl && need > sl - acc) { need -= sl - acc; qx = A[o]; qy = A[o + 1]; qz = A[o + 2]; i++; if (i >= tl) break; o = ((tc - 1 - i + TL * 2) % TL) * 3; sl = hyp3(A[o] - qx, A[o + 1] - qy, A[o + 2] - qz); acc = 0; if (sl > 30) i = tl; } if (i >= tl) break; acc += need; const m = acc / Math.max(sl, .001), t = q / n; walked += st;
        const am = smoothT ? .04 + .1 * t : (.1 + t * .55) * (.6 + k * .6), id = q * 7 + j * 131, x = lerp(qx, A[o], m) + jx(id) * am, y = lerp(qy, A[o + 1], m) + jx(id + 1) * am, z = lerp(qz, A[o + 2], m) + jx(id + 2) * am;
        const near = clamp((hyp3(x - cam.x, y - cam.y, z - cam.z) - .7) / 2.6), f = (1 - t) ** 1.3 * k * near * (smoothT ? 1 : .55 + jx(id + 9) * .9), w = (smoothT ? .05 : .03) * (twin ? 2 : 1) * (.6 + k * .7) * (1 - t * .7);
        seg(px, py, pz, x, y, z, w, w * .96, lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t), f * 1.7); if (style === 'forked' && k > .4 && jx(id + 3) > .3) { const fx = x + jx(id + 4) * 2.6, fy = Math.max(h.pos.y - .1, y + jx(id + 5) * 2), fz = z + jx(id + 6) * 2.6, mx = (x + fx) / 2 + jx(id + 7) * .5, my = (y + fy) / 2 + jx(id + 8) * .5; seg(x, y, z, mx, my, fz * .5 + z * .5, w * .6, w * .4, b.r, b.g, b.b, f * 1.2); seg(mx, my, fz * .5 + z * .5, fx, fy, fz, w * .4, .004, b.r, b.g, b.b, f); } px = x; py = y; pz = z;
      }
    }
  };
  F.crackle = (k) => { // arcs crawling over the body
    const J = ['handL', 'foreL', 'armL', 'chest', 'head', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR']; const R = G.player.rig; for (let i = 0; i < 3 + k * 5; i++) { if (Math.random() > .25 + k * .6) continue; const a = Math.random() * J.length | 0; R.joint(J[a], v0); R.joint(J[(a + 1 + (Math.random() * 3 | 0)) % J.length], v1); v0.x += rand(-.12, .12); v0.y += rand(-.1, .12); v0.z += rand(-.12, .12); F.bolt(v0, v1, .02 + .02 * k, Math.random() < .3 ? c2.value : U.uHeroCol.value, .7 + k, .3, 4, .15); }
    if (Math.random() < k * .35) { R.joint(J[Math.random() * J.length | 0], v0); v1.set(v0.x + rand(-1.8, 1.8), G.player.grounded ? G.player.pos.y : v0.y + rand(-1.5, 1.5), v0.z + rand(-1.8, 1.8)); F.arc(v0, v1, { d: .09, w: .03, n: 6, al: 1.2 }); }
  };
  F.wind = (cam, dir, k) => { for (let i = 0; i < k * 14 * Q.parts; i++) { const a = rand(TAU), r = rand(2, 9), z = rand(4, 60); v0.set(Math.cos(a) * r, Math.sin(a) * r * .7, 0); v1.crossVectors(dir, UP).normalize(); const x = cam.x + dir.x * z + v1.x * v0.x, y = cam.y + dir.y * z + v0.y, zz = cam.z + dir.z * z + v1.z * v0.x, l = 3 + k * 12; if (y < .2) continue; seg(x, y, zz, x - dir.x * l, y - dir.y * l, zz - dir.z * l, .012, .004, .7, .8, 1, .22 * k); } };

  F.frame = dt => { // call after the hero is posed
    const rt = dt; F.time += lerp(rt, G.wdt, .65); spark.m.uniforms.uT.value = smoke.m.uniforms.uT.value = dm.uniforms.uT.value = F.time; seedClock += rt; if (seedClock > .045) { seedClock = 0; F.seedT = Math.random(); }
    for (let i = live.length; i--;) { const b = live[i]; b.t += rt; if (b.t > b.d) { live.splice(i, 1); continue; } F.bolt(b.a, b.b, b.w, b.c, b.al * (1 - b.t / b.d), b.jag, b.n, b.fork); }
    if (hist) { const s = F.rig.skel.boneMatrices; hist[hi].set(s.subarray(0, hist[hi].length)); hi = (hi + 1) % HN; hc = Math.min(HN, hc + 1); const P = G.player, on = Q.clones && P.vis ? clamp((P.sf - .68) / .3) + (P.slip ? .5 : 0) : 0;
      for (let i = 0; i < 5; i++) { const c = F.clones[i], w = i < Q.clones && on > .03 && hc > 10; c.me.visible = w; if (w) { F.setClone(c, hist[(hi - 1 - (i + 1) * 2 + HN * 2) % HN]); c.me.material.uniforms.uK.value = on * (1 - i / 6) * .55; c.me.material.uniforms.uC.value.copy(i % 2 ? c2.value : U.uHeroCol.value); } }
      for (let i = 5; i < 9; i++) { const c = F.clones[i]; if (c.t > 0) { c.t -= rt; c.me.visible = c.t > 0; c.me.material.uniforms.uK.value = c.k * Math.max(0, c.t / c.d); c.me.material.uniforms.uC.value.copy(U.uHeroCol.value); } } }
    for (let i = 0; i < RN; i++) { const b = rb[i]; if (b.t <= 0) continue; b.t -= G.wdt; const d = G.wdt; b.v.y -= 22 * d; b.p.addScaledVector(b.v, d); const gy = G.city ? G.city.terrain(b.p.x, b.p.z, F._t ||= {}) : 0; if (b.p.y < gy + b.s * .3 && b.v.y < 0) { b.p.y = gy + b.s * .3; b.v.y *= -.35; b.v.x *= .7; b.v.z *= .7; b.w.multiplyScalar(.6); } b.r.x += b.w.x * d; b.r.y += b.w.y * d; b.r.z += b.w.z * d; const s = b.s * clamp(b.t * 2); m4.makeRotationFromEuler(b.r).scale(v0.set(s, s * b.sy, s)).setPosition(b.p); rm.setMatrixAt(i, b.t > 0 ? m4 : ZERO); } rm.instanceMatrix.needsUpdate = true;
    sg.instanceCount = sn; sb.clearUpdateRanges(); sb.addUpdateRange(0, sn * 12); sb.needsUpdate = true; sm.visible = sn > 0; F.used = sn; sn = 0; spark.flush(); smoke.flush();
  };
  return F;
}

// ------------------------------------------------------------------ streaming cloth tails
export class Tails {
  constructor(scene, n = 2) { this.n = n; this.k = 11; const N = n * this.k; this.p = Array.from({ length: N }, () => new V3()); this.o = Array.from({ length: N }, () => new V3()); const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); const u = [], ix = []; for (let t = 0; t < n; t++) for (let i = 0; i < this.k; i++) { u.push(0, i / (this.k - 1), 1, i / (this.k - 1)); if (i < this.k - 1) { const a = (t * this.k + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { cA: { value: new THREE.Color() }, cG: { value: new THREE.Color() }, uPow: { value: 0 }, ...U }, vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vW = position; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vU; varying vec3 vW; uniform vec3 cA,cG,uSkyHor,uSunCol,uSunDir; uniform float uPow,uNight,uFx; void main(){ vec3 n = normalize(cross(dFdx(vW),dFdy(vW))); float l = abs(dot(n,uSunDir)); vec3 c = cA*(uSkyHor*.6+.12+uSunCol*l*1.2); float e = smoothstep(.36,.46,abs(vU.x-.5)); c += cG*e*(.35+uPow*2.5)*(1.-vU.y*.7); c += cG*uPow*pow(vU.y,2.)*(.6+.4*sin(vU.y*30.-uFx*40.)); gl_FragColor = vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` }); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh); this.init = false; this.a = new V3(); this.s = new V3(); }
  update(rig, vel, dt, speed) {
    const { p, o, k, n, pos } = this, len = .115, sub = 2, h = Math.min(dt, .033) / sub; rig.b.chest.updateWorldMatrix(true, false); const cm = rig.b.chest.matrixWorld, A = this.a, sd = this.s; const w = Math.min(speed, 40);
    for (let t = 0; t < n; t++) { const s = t ? 1 : -1; A.set(s * .075, .17, -.115).applyMatrix4(cm); const b = t * k; if (!this.init || p[b].distanceTo(A) > 14) for (let i = 0; i < k; i++) { p[b + i].set(A.x, A.y - i * len, A.z); o[b + i].copy(p[b + i]); } // carry with the hero so 170 m/s never tears it
      const dx = (A.x - p[b].x) * .93, dy = (A.y - p[b].y) * .9, dz = (A.z - p[b].z) * .93; for (let i = 1; i < k; i++) { p[b + i].x += dx; p[b + i].y += dy; p[b + i].z += dz; o[b + i].x += dx; o[b + i].y += dy; o[b + i].z += dz; } p[b].copy(A);
      for (let q = 0; q < sub; q++) { for (let i = 1; i < k; i++) { const P = p[b + i], O = o[b + i], f = Math.sin(U.uFx.value * (16 + w * .3) - i * .9 + t * 2) * (4 + w * 1.6), vx = (P.x - O.x) * .955, vy = (P.y - O.y) * .955, vz = (P.z - O.z) * .955; O.copy(P); const L = Math.hypot(vel.x, vel.y, vel.z) || 1, fx = -vel.x / L * w * 5, fy = -vel.y / L * w * 5, fz = -vel.z / L * w * 5; P.x += vx + (fx + vel.z / L * f) * h * h * 6; P.y += vy + (fy - 9 + Math.cos(U.uFx.value * 13 - i) * w * .5) * h * h * 6; P.z += vz + (fz - vel.x / L * f) * h * h * 6; }
        for (let it = 0; it < 3; it++) for (let i = 1; i < k; i++) { const a = p[b + i - 1], c = p[b + i]; let ex = c.x - a.x, ey = c.y - a.y, ez = c.z - a.z; const d = Math.hypot(ex, ey, ez) || .001, r = len / d; c.x = a.x + ex * r; c.y = a.y + ey * r; c.z = a.z + ez * r; } }
      sd.set(1, 0, 0).transformDirection(cm); for (let i = 0; i < k; i++) { const P = p[b + i], q = i / (k - 1), wd = .052 * (1 - q * .55) * (i === k - 1 ? .25 : 1), j = (b + i) * 2; pos.setXYZ(j, P.x - sd.x * wd, P.y - sd.y * wd, P.z - sd.z * wd); pos.setXYZ(j + 1, P.x + sd.x * wd, P.y + sd.y * wd, P.z + sd.z * wd); } }
    this.init = true; pos.needsUpdate = true;
  }
}
