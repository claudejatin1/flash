// Stridefire: boot, main loop and mode switching.
import * as THREE from 'three';
import { G, U, V3, SAVE, store, clamp, lerp, damp, rand, line, HALF } from './js/core.js';
import { applyQuality, governor, isTouch } from './js/quality.js';
import { buildTextures } from './js/textures.js';
import { buildCity, LAND } from './js/city.js';
import { createSky } from './js/sky.js';
import { createFx } from './js/fx.js';
import { createPost } from './js/post.js';
import { createWorld } from './js/world.js';
import { Player } from './js/player.js';
import { Cam } from './js/camera.js';
import { createInput } from './js/input.js';
import { createAudio } from './js/audio.js';
import { createCombat } from './js/combat.js';
import { createDirector } from './js/missions.js';
import { createUI } from './js/ui.js';

const $ = s => document.querySelector(s), canvas = $('#view'), bar = $('#load .bar i'), msg = $('#loadmsg');
const tick = () => new Promise(r => setTimeout(r, 0)); const step = async (k, t) => { bar.style.transform = `scaleX(${k})`; msg.textContent = t; await tick(); };
let last = 0, current = null, posing = false, frameLimit = 0;

function studio(r) { // softbox environment for suit and car reflections
  const s = new THREE.Scene(); s.background = new THREE.Color(.25, .28, .34); for (const [x, y, z, w, h, c] of [[0, 8, 0, 8, 8, 3], [8, 3, 3, 3, 6, 5], [-8, 2, -2, 3, 5, 2.2], [0, 2, -8, 6, 2, 1.4]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c, c * .95, c * .88), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); } const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, .03).texture; p.dispose(); return t;
}
function resize() { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), q = G.q, d = Math.min(devicePixelRatio || 1, 2), cap = isTouch() ? 1.6 : 2; let k = Math.min(q.res * Math.min(d, cap), 2.5) * q.scale; if (isTouch()) k = Math.min(k, 1500 / Math.max(w, h)); k = Math.min(k, 3000 / w); G.renderer.setPixelRatio(1); G.renderer.setSize(Math.round(w * k), Math.round(h * k), false); G.post.resize(Math.round(w * k), Math.round(h * k)); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); G.ui?.resize(); }

async function boot() {
  applyQuality(); await step(.04, 'Starting the renderer'); let r; try { r = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { msg.textContent = 'This browser could not start WebGL 2. Try the latest Chrome, Edge, Firefox or Safari.'; return; }
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; const s = G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(62, 1, .12, 5200); await step(.1, 'Painting facades'); buildTextures(G.q.tex, Math.min(8, r.capabilities.getMaxAnisotropy())); s.environment = studio(r);
  G.sky = createSky(s); await step(.2, 'Laying out Meridian Bay'); const city = G.city = buildCity(); const n = city.steps.length; for (let i = 0; i < n; i++) { city.steps[i](); if (i % 6 === 0) await step(.2 + .4 * i / n, 'Raising the skyline'); } s.add(city.root);
  await step(.62, 'Charging the air'); G.fx = createFx(s); await step(.7, 'Waking the city'); G.world = createWorld(s, city); G.post = createPost(r); G.cam = new Cam(G.camera); G.input = createInput(canvas); G.audio = createAudio(); await step(.8, 'Suiting up'); const p = G.player = new Player(s); G.fx.attachHero(p.rig); p.dress(); G.combat = createCombat(s); G.dir = createDirector(s); G.ui = createUI(api); G.ui.buildMap(); G.ui.buildSpecs(); G.input.bindTouch($('#touch')); if (isTouch()) { G.input.touch = true; document.body.classList.add('touch'); }
  setQuality(true); resize(); addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); document.addEventListener('visibilitychange', () => { G.audio.suspend(document.hidden); if (document.hidden) { store(); if (G.mode !== 'menu') G.ui.pause(true); } }); for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => G.audio.start(), { passive: true });
  $('#upright').onclick = () => { document.body.classList.add('upright'); G.audio.start(); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); G.lost = true; $('#load').hidden = false; $('#load').style.opacity = 1; msg.textContent = 'The graphics driver restarted. Reload the page to continue.'; });
  await step(.9, 'Compiling shaders'); menu(); sim(1 / 60); try { await r.compileAsync?.(s, G.camera); } catch { /* compiled on first draw */ } draw(); await step(1, 'Ready'); $('#load').style.opacity = 0; setTimeout(() => $('#load').hidden = true, 550); if (!window.__manual) requestAnimationFrame(loop); window.__ready = true;
}

function setQuality(first) { // applies everything that can change without a reload
  const old = G.q; applyQuality(); const q = G.q, sun = G.sky.sun; sun.castShadow = q.shadow > 0; if (sun.shadow.map && sun.shadow.mapSize.x !== q.shadow) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.mapSize.setScalar(q.shadow || 512); G.camera.far = Math.max(2600, q.draw * 2.2); if (!first) { for (const k of ['pbr', 'interior', 'segs', 'debris', 'trail', 'crowd', 'cars', 'wrecks', 'trees']) q[k] = old[k]; if (q.tex !== old.tex) { buildTextures(q.tex, 4); } G.world.maxCars = q.cars; resize(); } }

// ------------------------------------------------------------------ simulation
function sim(dt) {
  const I = G.input, p = G.player; G.frame++; I.poll(dt); if (I.hit.pause && G.mode !== 'menu' && !G.paused) { I.clear(); I.unlock(); G.ui.pause(); }
  if (G.paused) { I.end(); U.uFx.value += dt * .2; return; } if (G.stop > 0) { G.stop -= dt; dt *= .12; } if (G.slow > 0) { G.slow -= dt; G.timeScale = damp(G.timeScale, .32, 20, dt); } else G.timeScale = damp(G.timeScale, 1, 9, dt); const rdt = dt; dt *= G.timeScale; G.dt = dt;
  if (G.mode === 'menu') { p.speed = 0; p.vel.set(0, 0, 0); p.t += dt; U.uSlip.value = damp(U.uSlip.value, 0, 5, dt); G.worldScale = 1; p.sf = 0; p.slipK = 0; p.after(dt); }
  else { G.freeSlip = !!G.dim; p.update(dt, I); if (G.dim) { U.uSlip.value = Math.max(U.uSlip.value, .85); if (!p.slip) G.worldScale = .55 * p.baseScale; } }
  G.wdt = dt * G.worldScale; G.time += dt; G.wtime += G.wdt; U.uTime.value = G.wtime; U.uFx.value += dt;
  if (G.mode !== 'menu') { G.combat.update(dt, G.wdt); G.dir.update(dt, G.wdt); } G.world.update(dt, G.wdt); G.cam.update(rdt, I); G.sky.update(dt, G.wdt); G.city.update(G.camera.position, dt); G.fx.frame(dt); G.world.flush(); G.audio.update(rdt); G.ui.frame(rdt); I.end();
}
function draw() { G.post.render(G.scene, G.camera); }
let acc = 0; function loop(t) { requestAnimationFrame(loop); if (G.lost) return; const raw = Math.min(.1, (t - last) / 1000 || .016); const fl = G.q.fps; if (fl && (acc += raw) < 1 / fl - .002) { last = t; return; } const d = fl ? acc : raw; acc = 0; last = t; const dt = clamp(d, .001, .05); try { sim(dt); draw(); } catch (e) { console.error(e); if ((G.errs = (G.errs || 0) + 1) > 30) throw e; } if (!G.paused && !document.hidden) governor(d, resize); }

// ------------------------------------------------------------------ modes
const tall = () => innerHeight > innerWidth;
const shotMenu = () => { const p = G.player; let a = 0; const f = () => { const q = posing ? .15 : Math.sin(G.time * .11) * .5 + .3; const y = p.yaw + q, r = (posing ? 3.3 : 4.1) * (tall() ? 1.35 : 1); return [p.pos.x + Math.sin(y) * r, p.pos.y + (posing ? 1.25 : .9), p.pos.z + Math.cos(y) * r]; }; const look = () => { const y = G.cam.from ? Math.atan2(p.pos.x - G.cam.from.x, p.pos.z - G.cam.from.z) : 0, s = tall() ? 0 : posing ? -.62 : 1.25; return [p.pos.x + Math.cos(y) * s, p.pos.y + (posing ? .98 : 1.35) - (tall() ? 1.1 : 0), p.pos.z - Math.sin(y) * s]; }; G.cam.shot({ dur: 1e6, from: f, look, fov: posing ? 40 : 47, cut: 1, ease: false }); };
function menu() { G.mode = 'menu'; G.paused = false; G.dir.clear(); const p = G.player, b = G.city.blds.filter(q => q.roof && !q.cyl && q.h > 45 && q.h < 75 && q.x < 330 && q.x > 0 && q.z < 250 && q.z > 0).sort((a, c) => a.z - c.z)[0] || G.city.blds.find(q => q.roof && q.h > 40); p.place(b.roof.x + b.roof.w / 2 - .8, b.roof.y + .95, b.roof.z - b.roof.d / 2 + .8, 2.35); p.state = 'ground'; G.hour = 18.05; G.sky.locked = true; G.sky.weather = 'clear'; G.sky.wt = 1e9; G.sky.wet = G.sky.rain = 0; G.sky.cloud = .5; U.uEra.value = 0; G.dir.eraTo = 0; G.world.reset(); posing = false; shotMenu(); G.ui.home(); store(); }
function enter(mode) { G.input.clear(); G.dir.clear(); G.fx.wipe(); G.mode = mode; G.paused = false; G.cam.endShot(); G.cam.blend = 0; G.sky.locked = false; G.sky.setWeather('clear'); G.dir.eraTo = 0; U.uEra.value = 0; G.combat.bestCombo = 0; G.t0 = G.time; G.ui.hide(); G.input.lock(); }
const finish = (r, ok, next) => { store(); G.input.unlock(); G.combat.after(0, () => { }); G.paused = true; G.ui.result(r, ok, next); };
const lose = why => { G.slow = .8; const D = G.dir, go = () => { if (D.result) finish({ ...D.result }, false); else finish({ title: 'Mission failed', sub: why, rows: [], text: 'Nothing lost. Rewind and take it again.' }, false); }; setTimeout(go, 1100); };
G.onDeath = () => { const D = G.dir; if (G.mode === 'roam') { G.ui.banner('Down', 'The suit is restarting your heart'); if (D.event) D.endEvent('You went down'); setTimeout(() => { if (G.mode !== 'roam') return; const p = G.player; G.combat.clear(); p.dead = false; p.hp = p.maxHp; p.inv = 2; p.place(LAND.lab.x, .3, LAND.lab.z, 0); }, 2400); } else D.failed = 'You went down'; };
const api = {
  roam() { current = () => api.roam(); enter('roam'); G.hour = 18.1; G.player.place(line(8) + 2.6, .1, line(7) + 34, 0); G.world.reset(); G.dir.wantEvent = 24; G.ui.banner('Meridian Bay', 'Free roam'); G.dir.tip(SAVE.stats.km < 3 ? 'sprint' : 'slip'); },
  story(i) { current = () => api.story(i); const m = G.dir.STORY[i]; enter('story'); G.hour = m.hour; G.sky.wt = 1e9; const x0 = SAVE.stats.rescued, k0 = G.combat.kills; G.dir.start(m.run(), { fail: lose, done() { const first = SAVE.story === i; G.dir.reward(first ? m.xp : m.xp / 2 | 0, first ? m.coins : m.coins / 2 | 0); if (first) SAVE.story = i + 1; G.audio.win(); const t = Math.round(G.time - G.t0); finish({ title: m.name, sub: 'Chapter ' + (i + 1) + ' complete', text: i === 7 ? 'Meridian Bay is moving again. The Solar Crown suit is waiting in Suits and gear.' : '', rows: [['Time', `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`], ['Rescued', SAVE.stats.rescued - x0], ['Defeated', G.combat.kills - k0], ['Best combo', G.combat.bestCombo], ['XP', '+' + (G.dir.stat.xp || 0)], ['Coins', '+' + (G.dir.stat.coins || 0)]] }, true, i < 7 ? 'Next chapter' : null); api.after = i + 1; } }); },
  race(i, trial) { current = () => api.race(i, trial); enter(trial ? 'trial' : 'race'); G.hour = 19.2; G.dir.start(G.dir.race(G.dir.TRACKS[i], trial), { fail: lose, done: () => finish(G.dir.result, true, i < 4 ? 'Next track' : null) }); api.after = () => i < 4 ? api.race(i + 1, trial) : menu(); }, trial(i) { api.race(i, true); },
  arena() { current = () => api.arena(); enter('arena'); G.dir.start(G.dir.arena(), { fail: lose }); }, rescue() { current = () => api.rescue(); enter('rescue'); G.player.place(line(7), .1, line(7) + 20, 0); G.world.reset(); G.dir.start(G.dir.rescue(), { fail: lose, done: () => { G.dir.event = null; finish(G.dir.result, true); } }); },
  next() { typeof api.after === 'function' ? api.after() : G.ui.brief(api.after); }, retry() { current?.(); }, quit() { menu(); }, pauseOn() { G.paused = true; G.input.unlock(); }, resume() { G.ui.hide(); G.input.clear(); G.paused = false; G.input.lock(); }, still() { G.paused = false; const p = G.player; G.sky.update(.001, 0); G.paused = true; }, quality() { setQuality(false); if (G.paused) api.still(); }, pose(on) { posing = on; },
  full() { const d = document, e = d.documentElement; try { if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; } const f = e.requestFullscreen || e.webkitRequestFullscreen; if (!f) { G.ui.toast('On iPhone, use Share, then Add to Home Screen for fullscreen'); return; } const r = f.call(e, { navigationUI: 'hide' }); r?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => G.ui.toast('Fullscreen is blocked here')); } catch { G.ui.toast('Fullscreen is blocked here'); } },
};
window.STRIDEFIRE = { G, U, SAVE, LAND, api, sim, draw, THREE };
window.claude?.hot?.snapshot?.(() => { store(); return {}; });
boot().catch(e => { console.error(e); msg.textContent = 'Something went wrong while loading: ' + e.message; });
