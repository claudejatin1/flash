// Procedural surface library: paints facades, roofs and paving to canvases, derives normals
// from painted height, and packs everything into two texture arrays (one draw call per chunk).
import * as THREE from 'three';
import { rng, U } from './core.js';

export const L = { glass: 0, fins: 1, office: 2, brick: 3, deco: 4, shop: 5, metal: 6, ribbon: 7, roof: 8, trim: 9, shingle: 10, wall: 11, pave: 12, grass: 13, asphalt: 14, plaza: 15 };
// metres covered by one tile, and window cells per tile
export const TILE = [[12, 14], [12, 14], [14, 14.4], [12, 13.2], [12, 14.4], [15, 4.6], [16, 12], [14, 13.6], [10, 10], [6, 6], [6, 6], [6, 6], [6, 6], [12, 12], [16, 16], [8, 8]];

export function buildTextures(size, aniso) {
  const S = size, LN = 16, alb = new Uint8Array(S * S * 4 * LN), nrm = new Uint8Array(S * S * 4 * LN);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); };
  const A = mk(), H = mk(), M = mk(); // albedo, height(r)+roughness(g), window mask
  const r = rng(77), px = v => v * S;
  let cur;
  const rect = (x, y, w, h, col, ht, rough, win) => {
    if (col) { A.fillStyle = col; A.fillRect(px(x), px(y), px(w), px(h)); }
    H.fillStyle = `rgb(${ht * 255 | 0},${rough * 255 | 0},0)`; H.fillRect(px(x), px(y), px(w), px(h));
    M.fillStyle = win ? '#fff' : '#000'; M.fillRect(px(x), px(y), px(w), px(h));
  };
  const base = (col, ht, rough) => rect(0, 0, 1, 1, col, ht, rough, 0);
  const grain = (amt, blotch = 0) => { // baked wear
    const id = A.getImageData(0, 0, S, S), d = id.data; const g = 16, n = Array.from({ length: g * g }, () => r() - .5);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * g, v = y / S * g, i = u | 0, j = v | 0, fu = u - i, fv = v - j, a = n[i + j * g], b = n[(i + 1) % g + j * g], c = n[i + (j + 1) % g * g], e = n[(i + 1) % g + (j + 1) % g * g];
      const k = 1 + (r() - .5) * amt + ((a + (b - a) * fu) * (1 - fv) + (c + (e - c) * fu) * fv) * blotch, o = (x + y * S) * 4;
      d[o] *= k; d[o + 1] *= k; d[o + 2] *= k;
    } A.putImageData(id, 0, 0);
  };
  const streaks = (n, a) => { for (let i = 0; i < n; i++) { const x = r(), y = r(), h = .1 + r() * .35, g = A.createLinearGradient(0, px(y), 0, px(y + h)); g.addColorStop(0, `rgba(20,18,16,${a})`); g.addColorStop(1, 'rgba(20,18,16,0)'); A.fillStyle = g; A.fillRect(px(x), px(y), px(.004 + r() * .02), px(h)); } };
  const glassCol = () => { const v = 26 + r() * 22 | 0; return `rgb(${v * .75 | 0},${v | 0},${v * 1.25 | 0})`; };
  const bricks = (cols, w, h, y0 = 0, y1 = 1) => { const nx = Math.round(1 / w), ny = Math.round((y1 - y0) / h); for (let j = 0; j < ny; j++) for (let i = -1; i < nx; i++) { const x = (i + (j % 2) * .5) / nx, y = y0 + j * h; A.fillStyle = cols[r() * cols.length | 0]; A.fillRect(px(x + .001), px(y + .001), px(1 / nx - .003), px(h - .004)); H.fillStyle = 'rgb(150,225,0)'; H.fillRect(px(x + .001), px(y + .001), px(1 / nx - .003), px(h - .004)); } };

  const paint = [
    () => { // 0 curtain wall
      base('#8d98a3', .62, .35);
      for (let j = 0; j < 4; j++) { rect(0, j / 4 + .2, 1, .05, '#59646e', .55, .4, 0); for (let i = 0; i < 4; i++) rect(i / 4 + .008, j / 4 + .008, .234, .192, glassCol(), .4, .06, 1); }
      for (let i = 0; i < 4; i++) rect(i / 4 - .006, 0, .014, 1, '#b8c2ca', .95, .3, 0);
    }, () => { // 1 vertical fins
      base('#23282e', .4, .4);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) rect(i / 4 + .03, j / 4 + .012, .19, .205, glassCol(), .3, .05, 1);
      for (let i = 0; i < 8; i++) rect(i / 8 - .009, 0, .02, 1, i % 2 ? '#39414a' : '#6a7681', i % 2 ? .75 : 1, .32, 0);
    }, () => { // 2 punched concrete office
      base('#b3aea4', .8, .85); grain(.1, .16);
      for (let j = 0; j < 4; j++) { rect(0, j / 4 - .004, 1, .008, '#8a857b', .6, .9, 0); for (let i = 0; i < 4; i++) { rect(i / 4 + .035, j / 4 + .045, .18, .17, '#5d5a54', .45, .7, 0); rect(i / 4 + .045, j / 4 + .057, .16, .15, glassCol(), .22, .07, 1); rect(i / 4 + .122, j / 4 + .057, .006, .15, '#3d3e40', .4, .4, 0); rect(i / 4 + .03, j / 4 + .213, .19, .012, '#c9c4b8', 1, .8, 0); } }
      streaks(26, .22);
    }, () => { // 3 brick walk-up
      base('#6b5348', .5, .95); bricks(['#8a4a38', '#7c4133', '#93523d', '#814736', '#744034', '#9a5b45'], 1 / 32, 1 / 64); grain(.14, .2);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = i / 4 + .062, y = j / 4 + .05; rect(x - .016, y - .022, .158, .024, '#cbbfa8', .85, .8, 0); rect(x, y, .126, .156, '#e4ddcf', .5, .6, 0); rect(x + .01, y + .01, .106, .066, glassCol(), .28, .07, 1); rect(x + .01, y + .082, .106, .066, glassCol(), .24, .07, 1); rect(x - .02, y + .156, .166, .018, '#d3c8b2', 1, .8, 0); }
      streaks(18, .2);
    }, () => { // 4 limestone deco
      base('#c9b994', .7, .82); grain(.08, .14);
      for (let i = 0; i < 4; i++) { rect(i / 4 - .03, 0, .06, 1, '#d8caa8', 1, .8, 0); rect(i / 4 - .012, 0, .008, 1, '#a99a78', .8, .85, 0); rect(i / 4 + .006, 0, .008, 1, '#a99a78', .8, .85, 0); for (let j = 0; j < 4; j++) { rect(i / 4 + .05, j / 4 + .02, .15, .165, glassCol(), .2, .07, 1); rect(i / 4 + .122, j / 4 + .02, .007, .165, '#4c4334', .4, .5, 0); rect(i / 4 + .05, j / 4 + .19, .15, .055, '#8f7d58', .55, .6, 0); for (let k = 0; k < 5; k++) rect(i / 4 + .058 + k * .028, j / 4 + .198, .014, .04, '#b8a47a', .85, .55, 0); } }
      streaks(20, .18);
    }, () => { // 5 street level shopfronts, 3 bays, one storey
      base('#4a4641', .75, .7); const cs = ['#7d2730', '#1f5a66', '#c98a2b'];
      for (let i = 0; i < 3; i++) { const x = i / 3; rect(x + .01, .02, .313, .15, cs[i], .95, .5, 0); rect(x + .05, .06, .2, .07, '#f1e6cf', 1, .5, 0); rect(x + .02, .2, .195, .6, '#0f1720', .2, .05, 1); rect(x + .02, .3, .195, .012, '#77716a', .6, .4, 0); rect(x + .11, .2, .008, .6, '#77716a', .6, .4, 0); rect(x + .235, .2, .075, .78, '#0d141b', .15, .06, 1); rect(x + .228, .18, .008, .8, '#a39b8e', .7, .4, 0); rect(x + .298, .55, .006, .1, '#e2c98a', .8, .3, 0); rect(x + .02, .82, .195, .16, '#5e574e', .6, .8, 0); }
      grain(.06, .08);
    }, () => { // 6 corrugated shed
      base('#7d868a', .5, .5); for (let i = 0; i < 48; i++) { H.fillStyle = `rgb(${i % 2 ? 210 : 70},130,0)`; H.fillRect(px(i / 48), 0, px(1 / 48), S); A.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.13)'; A.fillRect(px(i / 48), 0, px(1 / 48), S); }
      for (let i = 0; i < 4; i++) { rect(i / 4 + .03, .1, .19, .12, '#4a5054', .6, .6, 0); rect(i / 4 + .04, .115, .17, .09, glassCol(), .3, .1, 1); } rect(0, .5, 1, .015, '#5e6669', .8, .5, 0); grain(.1, .3); streaks(60, .32);
    }, () => { // 7 white ribbon-window modern
      base('#dcdad3', .8, .6); grain(.05, .08);
      for (let j = 0; j < 4; j++) { rect(0, j / 4 + .06, 1, .125, '#3b4248', .4, .4, 0); for (let i = 0; i < 4; i++) rect(i / 4 + .005, j / 4 + .068, .24, .108, glassCol(), .22, .05, 1); rect(0, j / 4 + .186, 1, .012, '#f4f2ec', 1, .6, 0); }
      for (let i = 0; i < 2; i++) rect(i / 2 - .003, 0, .006, 1, '#aaa79f', .5, .7, 0); streaks(14, .12);
    }, () => { base('#6a675f', .5, .95); grain(.35, .3); for (let i = 0; i < 4; i++) { rect(i / 4, 0, .008, 1, null, .75, .7, 0); A.fillStyle = 'rgba(20,20,20,.35)'; A.fillRect(px(i / 4), 0, px(.008), S); } for (let i = 0; i < 9; i++) { A.fillStyle = `rgba(30,28,26,${r() * .25})`; A.beginPath(); A.ellipse(px(r()), px(r()), px(.03 + r() * .1), px(.02 + r() * .06), 0, 0, 7); A.fill(); } },
    () => { base('#b9b6ae', .7, .75); grain(.09, .14); rect(0, 0, 1, .012, null, .4, .8, 0); rect(0, .5, 1, .012, null, .4, .8, 0); A.fillStyle = 'rgba(0,0,0,.25)'; A.fillRect(0, 0, S, px(.01)); A.fillRect(0, px(.5), S, px(.01)); streaks(12, .15); },
    () => { base('#3a3432', .3, .9); const c = ['#5d4a44', '#51423e', '#66524a', '#493c39', '#584640']; for (let j = 0; j < 16; j++) for (let i = -1; i < 16; i++) { const x = (i + (j % 2) * .5) / 16; A.fillStyle = c[r() * 5 | 0]; A.fillRect(px(x + .002), px(j / 16), px(1 / 16 - .004), px(1 / 16 - .006)); H.fillStyle = `rgb(${120 + r() * 90 | 0},220,0)`; H.fillRect(px(x + .002), px(j / 16), px(1 / 16 - .004), px(1 / 16 - .006)); } grain(.15, .2); },
    () => { base('#6b5a50', .4, .95); bricks(['#8c5744', '#7e4c3c', '#96604a', '#875340'], 1 / 20, 1 / 40); grain(.14, .28); streaks(14, .25); },
    () => { base('#5f5e5b', .4, .9); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = 142 + r() * 22 | 0; rect(i / 4 + .005, j / 4 + .005, .24, .24, `rgb(${v},${v - 3},${v - 9})`, .7, .82, 0); } grain(.13, .16); for (let i = 0; i < 22; i++) { A.fillStyle = 'rgba(40,38,36,.35)'; A.beginPath(); A.arc(px(r()), px(r()), px(.004 + r() * .006), 0, 7); A.fill(); } },
    () => { base('#42602b', .5, 1); for (let i = 0; i < S * 14; i++) { const v = r(); A.strokeStyle = `rgba(${50 + v * 60 | 0},${86 + v * 66 | 0},${28 + v * 26 | 0},.55)`; A.lineWidth = 1; const x = r() * S, y = r() * S; A.beginPath(); A.moveTo(x, y); A.lineTo(x + (r() - .5) * 6, y - r() * 7); A.stroke(); } grain(.12, .35); },
    () => { base('#3b3c3e', .5, .88); grain(.34, .2); for (let i = 0; i < 7; i++) { A.strokeStyle = 'rgba(18,18,19,.7)'; A.lineWidth = Math.max(1, S / 300); let x = r() * S, y = r() * S; A.beginPath(); A.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (r() - .5) * S * .12; y += (r() - .3) * S * .09; A.lineTo(x, y); } A.stroke(); } },
    () => { base('#4b4f55', .4, .6); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const k = (i + j) % 2, v = k ? 164 : 118; rect(i / 8 + .003, j / 8 + .003, .119, .119, `rgb(${v + r() * 10 | 0},${v - 4 + r() * 8 | 0},${v - 12 + r() * 8 | 0})`, .7, .42, 0); } grain(.07, .1); },
  ];
  for (cur = 0; cur < LN; cur++) {
    paint[cur]();
    const a = A.getImageData(0, 0, S, S).data, h = H.getImageData(0, 0, S, S).data, m = M.getImageData(0, 0, S, S).data, o = cur * S * S * 4, str = cur === 13 ? .6 : 2.2 * S / 512;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (x + y * S) * 4, f = o + (x + (S - 1 - y) * S) * 4; // flip so v is up
      alb[f] = a[i]; alb[f + 1] = a[i + 1]; alb[f + 2] = a[i + 2]; alb[f + 3] = m[i];
      const l = h[((x + S - 1) % S + y * S) * 4], rr = h[((x + 1) % S + y * S) * 4], t = h[(x + (y + S - 1) % S * S) * 4], b = h[(x + (y + 1) % S * S) * 4];
      let nx = (l - rr) / 255 * str, ny = (b - t) / 255 * str; const k = 1 / Math.hypot(nx, ny, 1);
      nrm[f] = (nx * k * .5 + .5) * 255; nrm[f + 1] = (ny * k * .5 + .5) * 255; nrm[f + 2] = h[i + 1]; nrm[f + 3] = h[i];
    }
  }
  const mkA = (d, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, LN); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  U.uAlb.value?.dispose(); U.uNrm.value?.dispose();
  U.uAlb.value = mkA(alb, true); U.uNrm.value = mkA(nrm, false);
}

const canvasTex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

export const leafTexture = () => canvasTex(256, 256, (c) => { const r = rng(5); for (let i = 0; i < 520; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 108, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, v = r(); c.fillStyle = `rgb(${60 + v * 62 | 0},${92 + v * 70 | 0},${34 + v * 34 | 0})`; c.save(); c.translate(x, y); c.rotate(r() * 6.28); c.beginPath(); c.ellipse(0, 0, 5 + r() * 6, 3 + r() * 3, 0, 0, 7); c.fill(); c.restore(); } });

export const crackTexture = () => canvasTex(256, 256, (c) => { const r = rng(9); c.fillStyle = '#000'; c.fillRect(0, 0, 256, 256); const go = (x, y, a, l, w) => { for (let s = 0; s < l; s++) { const nx = x + Math.cos(a) * 9, ny = y + Math.sin(a) * 9; c.strokeStyle = '#fff'; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); x = nx; y = ny; a += (r() - .5) * .95; w *= .88; if (r() < .3 && l > 4) go(x, y, a + (r() - .5) * 2, l - s - 2, w * .8); if (Math.hypot(x - 128, y - 128) > 120) break; } }; for (let i = 0; i < 11; i++) go(128, 128, i / 11 * 6.28 + r() * .4, 15, 6); });

export const SIGNS = ['HOTEL ORRIN', 'NOODLE BAR', 'LUMEN', 'VESPER CLUB', 'KITE & CO', 'ARCADE', 'OPEN LATE', 'MERIDIAN FM', 'PRISM LABS', 'TIDEWATER', 'CINEMA 9', 'HALYARD', 'BLOOM TEA', 'NIGHT MARKET', 'ZEPHYR AIR', 'RIVER BANK'];
export const signTexture = () => canvasTex(1024, 1024, (c) => { // 4x4 atlas of lit signs
  const cols = [['#12060a', '#ff3d5a'], ['#041416', '#35e0ff'], ['#140c02', '#ffb52e'], ['#0d0618', '#c86bff'], ['#f3efe4', '#c3202f'], ['#04120b', '#5dffa0'], ['#18181c', '#ffffff'], ['#0a2a6b', '#ffe14d']];
  c.textAlign = 'center'; c.textBaseline = 'middle';
  SIGNS.forEach((s, i) => { const x = i % 4 * 256, y = (i >> 2) * 256, [bg, fg] = cols[i % 8]; c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, 256, 256); c.clip(); c.fillStyle = bg; c.fillRect(0, 0, 256, 256); c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(12, 12, 232, 232); c.fillStyle = fg; c.globalAlpha = .22; for (let k = 0; k < 7; k++) c.fillRect(20 + k * 32, 190, 18, 40); c.beginPath(); c.arc(128, 62, 30, 0, 7); c.fill(); c.globalAlpha = 1; c.shadowColor = fg; c.shadowBlur = 18; const w = s.split(' '), f = Math.min(64, 330 / Math.max(...w.map(q => q.length))); c.font = `italic 800 ${f}px "Barlow Condensed", "Arial Narrow", sans-serif`; w.forEach((q, k) => c.fillText(q, 128, 128 + (k - (w.length - 1) / 2) * f * .98)); c.restore(); });
});
