// Graphics presets, per-option overrides and the adaptive resolution governor.
import { G, SAVE, store, clamp } from './core.js';
export const PRESETS = {
  ultra: { res: 1.5, shadow: 2048, shadowR: 130, parts: 1.3, draw: 2200, aa: 2, blur: 10, bloom: 1, tex: 512, fps: 0, pbr: true, interior: true, post: true, clones: 5, crowd: 520, cars: 190, wrecks: 34, detail: 700, trail: 44, segs: 1800, debris: 90, trees: 700 },
  high: { res: 1.15, shadow: 2048, shadowR: 110, parts: 1, draw: 1700, aa: 1, blur: 8, bloom: 1, tex: 512, fps: 0, pbr: true, interior: true, post: true, clones: 5, crowd: 400, cars: 160, wrecks: 28, detail: 520, trail: 40, segs: 1500, debris: 70, trees: 500 },
  medium: { res: 1, shadow: 1024, shadowR: 75, parts: .6, draw: 1150, aa: 0, blur: 5, bloom: 1, tex: 256, fps: 0, pbr: true, interior: false, post: true, clones: 3, crowd: 260, cars: 115, wrecks: 18, detail: 300, trail: 32, segs: 1000, debris: 40, trees: 260 },
  low: { res: .8, shadow: 0, shadowR: 60, parts: .35, draw: 800, aa: 0, blur: 4, bloom: 1, tex: 256, fps: 0, pbr: false, interior: false, post: true, clones: 2, crowd: 150, cars: 75, wrecks: 12, detail: 190, trail: 24, segs: 650, debris: 24, trees: 140 },
  verylow: { res: .62, shadow: 0, shadowR: 60, parts: .2, draw: 560, aa: 0, blur: 0, bloom: 0, tex: 128, fps: 30, pbr: false, interior: false, post: false, clones: 0, crowd: 64, cars: 44, wrecks: 7, detail: 130, trail: 18, segs: 420, debris: 14, trees: 70 },
};
export const PRESET_NAMES = { ultra: 'Ultra', high: 'High', medium: 'Medium', low: 'Low', verylow: 'Very low' };
// Phones and tablets get the touch controls. A computer never does, even one with a touchscreen: what counts is the
// main pointer, not whether the screen can be touched. iPads call themselves Macs, but no Mac has a touchscreen.
const ua = navigator.userAgent, mobile = /Android|iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
const detectTouch = () => {
  const coarse = matchMedia('(pointer: coarse)').matches, mouse = matchMedia('(any-pointer: fine)').matches;
  return mobile || coarse && !(mouse && /Windows|CrOS/.test(ua));
};
let touch; export const isTouch = () => touch ??= detectTouch();
// A computer can still be taken for a tablet. The first real mouse or keyboard use there settles it.
export const foundMouse = () => { if (mobile || !isTouch()) return false; touch = false; return true; };
export function guess() { const t = isTouch(), m = navigator.deviceMemory || 4, c = navigator.hardwareConcurrency || 4; if (t) return m <= 2 || c <= 4 ? 'low' : 'medium'; let gpu = ''; try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); gpu = g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); g.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* no info */ } if (/swiftshader|llvmpipe|software/i.test(gpu)) return 'verylow'; if (/RTX|RX [67]\d|M[1-9] (Pro|Max|Ultra)/i.test(gpu)) return 'ultra'; if (/Intel|UHD|Iris/i.test(gpu)) return 'medium'; return 'high'; }
export const defaults = () => ({ preset: guess(), adapt: true, sens: 1, invert: false, music: .55, sfx: .8, shake: 1, follow: true, over: {} });
export function applyQuality() { const s = SAVE.set ||= defaults(); const q = Object.assign({}, PRESETS[s.preset] || PRESETS.medium, s.over); q.fog = q.draw < 900 ? 900 / q.draw * 1.25 : q.draw < 1300 ? 1.25 : 1; q.scale = 1; G.q = q; return q; }

let acc = 0, n = 0, hold = 0;
export function governor(raw, resize) { // nudges resolution so the frame rate holds, never below 55%
  const s = SAVE.set; if (!s.adapt || raw > .25) return; acc += raw; n++; if (acc < 1.2) return; const fps = n / acc; acc = n = 0; G.fps = fps; const want = G.q.fps || 60, q = G.q; if (hold > 0) { hold--; return; }
  if (fps < want * .82 && q.scale > .55) { q.scale = clamp(q.scale - (fps < want * .6 ? .16 : .08), .55, 1); hold = 1; resize(); } else if (fps > want * .97 && q.scale < 1) { q.scale = clamp(q.scale + .05, .55, 1); hold = 5; resize(); }
}
