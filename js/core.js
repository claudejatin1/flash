// Shared state, maths and uniforms. Every other module reads the live game through G and U.
import * as THREE from 'three';

export const G = {
  scene: null, camera: null, renderer: null, player: null, city: null,
  mode: 'menu',          // menu | roam | story | race | arena | rescue | trial
  paused: false, dt: 0, wdt: 0, time: 0, wtime: 0, frame: 0,
  timeScale: 1,          // cinematic slow motion, affects everything
  worldScale: 1,         // how slowly the world moves relative to the hero
  hour: 18.6, input: null, ui: null, audio: null, fx: null, q: null, save: null,
};
export const V3 = THREE.Vector3;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
export const TAU = Math.PI * 2;
export const hyp = Math.hypot;
export function rng(seed) { let s = seed >>> 0 || 1; const f = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.r = (a, b) => a + f() * (b - a); f.i = (a, b) => a + Math.floor(f() * (b - a + 1)); f.p = a => a[f() * a.length | 0]; f.c = p => f() < p; return f; }

// ---- world layout -------------------------------------------------------
export const N = 16, P = 130, HALF = N * P / 2, ROAD = 9, PAD = .16, WATER = -5;
export const line = i => i * P - HALF;                 // world coordinate of road line i
export const blockC = i => (i + .5) * P - HALF;        // centre of block i
export const RIVER = 6;                                // block row filled by the river
export const BRIDGES = [1, 4, 8, 12, 15];
export const HWY = { row: 10, y: 11, half: 10 };       // elevated highway above road line 10
export const UNDER = { col: 8, j0: 8, j1: 13, y: -9, half: 7.6 }; // underpass along road line 8

export const U = {
  uTime: { value: 0 }, uFx: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSlip: { value: 0 }, uEra: { value: 0 },
  uSunDir: { value: new V3(.4, .5, .3).normalize() }, uSunCol: { value: new THREE.Color(1, .9, .7) },
  uSkyTop: { value: new THREE.Color(.1, .25, .6) }, uSkyHor: { value: new THREE.Color(.7, .7, .75) },
  uHero: { value: new THREE.Vector4(0, 0, 0, 0) }, uHeroCol: { value: new THREE.Color(1, .55, .12) },
  uCloud: { value: .4 }, uFlash: { value: 0 }, uOrg: { value: new THREE.Vector2(-HALF, -HALF) },
  uAlb: { value: null }, uNrm: { value: null }, uQuake: { value: new THREE.Vector4(0, 0, 0, 0) },
};
export const SKY_GLSL = /* glsl */`
uniform vec3 uSkyTop, uSkyHor, uSunDir, uSunCol; uniform float uSlip, uNight, uFlash, uEra, uTime, uFx;
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.);
  vec3 c = mix(uSkyHor, uSkyTop, 1. - exp(-h * 3.6));
  float s = max(dot(d, uSunDir), 0.);
  c += uSunCol * (pow(s, 6.) * .16 + pow(s, 48.) * .35);
  c = mix(c, vec3(.16,.06,.34) + vec3(.05,.42,.5) * exp(-h * 5.), uSlip * .85);
  return c + uFlash * vec3(.5,.55,.7);
}`;
export const HASH_GLSL = /* glsl */`
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`;

const saved = (() => { try { return JSON.parse(localStorage.getItem('stridefire.save') || '{}'); } catch { return {}; } })();
export const SAVE = Object.assign({ v: 1, xp: 0, coins: 0, story: 0, best: {}, own: { suit: ['ember'], bolt: ['amber'], trail: ['forked'], run: ['classic'], aura: ['corona'] }, wear: { suit: 'ember', bolt: 'amber', trail: 'forked', run: 'classic', aura: 'corona' }, set: null, stats: { rescued: 0, defeated: 0, km: 0, top: 0 } }, saved);
G.save = SAVE;
export function store() { try { localStorage.setItem('stridefire.save', JSON.stringify(SAVE)); } catch { /* private mode */ } }
export const levelOf = xp => 1 + Math.floor(Math.sqrt(xp / 220));
