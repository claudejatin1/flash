// Keyboard + mouse, touch and gamepad all write into the same small state object.
import { G, SAVE, clamp } from './core.js';
import { isTouch, foundMouse } from './quality.js';
const KEYS = { Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', ControlLeft: 'slide', KeyX: 'slide', KeyC: 'dash', KeyE: 'special', KeyQ: 'slip', KeyF: 'interact', KeyR: 'rewind', KeyT: 'cycle', Tab: 'cycle', Digit1: 'n1', Digit2: 'n2', Digit3: 'n3', Digit4: 'n4', Digit5: 'n5', Digit6: 'n6', KeyV: 'finish', Escape: 'pause', KeyP: 'pause' };
export function createInput(canvas) {
  const I = { mx: 0, my: 0, lx: 0, ly: 0, held: {}, hit: {}, touch: isTouch(), locked: false, free: false, last: 'key', lookT: 0, sprintLatch: false, sx: 0, sy: 0 }, down = {};
  const press = I.press = n => { if (!I.held[n]) I.hit[n] = true; I.held[n] = true; }, release = I.release = n => { I.held[n] = false; };
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; down[e.code] = 1; const a = KEYS[e.code]; if (a) { if (!e.repeat) press(a); if (G.mode !== 'menu' || a === 'pause') { if (e.code !== 'Escape') e.preventDefault(); } } if (e.code.startsWith('Arrow') || e.code === 'Space') if (G.mode !== 'menu') e.preventDefault(); I.last = 'key'; });
  addEventListener('keyup', e => { down[e.code] = 0; const a = KEYS[e.code]; if (a) release(a); });
  addEventListener('blur', () => { for (const k in down) down[k] = 0; for (const k in I.held) I.held[k] = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault()); let drag = false;
  const playing = () => G.mode !== 'menu' && !G.paused;
  I.lock = () => { if (I.touch || I.locked) return; try { const p = canvas.requestPointerLock(); p?.catch?.(noLock); } catch { noLock(); } };
  // Some embedded pages refuse to capture the mouse. Then the bare mouse turns the camera, and resting it near a side edge keeps turning.
  let edge = 0; const noLock = () => { I.free = !I.locked; }; document.addEventListener('pointerlockerror', noLock); document.addEventListener('mouseleave', () => { edge = 0; });
  canvas.addEventListener('mousedown', e => { if (I.touch || !playing() || e.sourceCapabilities?.firesTouchEvents) return; I.last = 'mouse'; if (!I.locked) { I.lock(); drag = true; } if (e.button === 0) press('attack'); if (e.button === 2) press('aim'); if (e.button === 1) press('cycle'); });
  addEventListener('mouseup', e => { drag = false; if (e.button === 0) release('attack'); if (e.button === 2) release('aim'); if (e.button === 1) release('cycle'); });
  addEventListener('mousemove', e => { if (I.touch || e.sourceCapabilities?.firesTouchEvents) return; if (I.locked || drag || I.free && playing()) look(e.movementX * .0023, e.movementY * .0021); const x = e.clientX / innerWidth; edge = I.locked ? 0 : x < .06 ? x / .06 - 1 : x > .94 ? (x - .94) / .06 : 0; });
  addEventListener('wheel', e => { if (playing() && Math.abs(e.deltaY) > 4) { const n = performance.now(); if (n - (I._w || 0) > 160) { I._w = n; I.hit.cycle = true; I.cycleDir = Math.sign(e.deltaY); } } }, { passive: true });
  document.addEventListener('pointerlockchange', () => { const was = I.locked; I.locked = document.pointerLockElement === canvas; if (I.locked) { I.free = false; edge = 0; } if (was && !I.locked && playing() && !I.quietUnlock) G.ui?.pause(true); I.quietUnlock = false; });
  I.unlock = () => { if (I.locked) { I.quietUnlock = true; document.exitPointerLock?.(); } };
  const look = I.look = (x, y) => { const s = SAVE.set.sens; I.lx += x * s; I.ly += y * s * (SAVE.set.invert ? -1 : 1); I.lookT = 0; };

  const desk = () => { if (!foundMouse()) return; I.touch = false; I.sx = I.sy = 0; I.sprintLatch = false; document.body.classList.remove('touch'); document.getElementById('touch').hidden = true; dispatchEvent(new Event('resize')); };
  addEventListener('keydown', e => { if (KEYS[e.code] || /^(Key[WASD]|Arrow)/.test(e.code)) desk(); }, true); addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') desk(); }, true);

  // ---- touch
  I.bindTouch = (root) => {
    const stick = root.querySelector('#stick'), nub = root.querySelector('#nub'), zone = root.querySelector('#lookzone'), mz = root.querySelector('#movezone'); let sid = null, lid = null, ox = 0, oy = 0, px = 0, py = 0; const R = () => stick.offsetWidth * .42;
    const setStick = (x, y) => { const r = R(), d = Math.hypot(x, y), k = d > r ? r / d : 1; nub.style.transform = `translate(${x * k}px,${y * k}px)`; const m = clamp((Math.min(d, r) / r - .12) / .88); I.sx = d ? x / d * m : 0; I.sy = d ? -y / d * m : 0; if (d > r * 1.75) I.sprintLatch = true; stick.classList.toggle('hot', I.sprintLatch); };
    mz.addEventListener('pointerdown', e => { if (sid !== null) return; sid = e.pointerId; try { mz.setPointerCapture(sid); } catch { /* synthetic */ } const b = mz.getBoundingClientRect(), w = stick.offsetWidth / 2; ox = clamp(e.clientX, b.left + w * .8, b.right - w * .5); oy = clamp(e.clientY, b.top + w * .8, b.bottom - w * .8); stick.style.left = ox - b.left - w + 'px'; stick.style.top = oy - b.top - w + 'px'; stick.style.bottom = 'auto'; stick.classList.add('on'); setStick(e.clientX - ox, e.clientY - oy); e.preventDefault(); });
    mz.addEventListener('pointermove', e => { if (e.pointerId === sid) setStick(e.clientX - ox, e.clientY - oy); }); const end = e => { if (e.pointerId !== sid) return; sid = null; I.sx = I.sy = 0; I.sprintLatch = false; nub.style.transform = ''; stick.style.left = stick.style.top = stick.style.bottom = ''; stick.classList.remove('on', 'hot'); }; mz.addEventListener('pointerup', end); mz.addEventListener('pointercancel', end);
    zone.addEventListener('pointerdown', e => { if (lid !== null) return; lid = e.pointerId; try { zone.setPointerCapture(lid); } catch { /* synthetic */ } px = e.clientX; py = e.clientY; e.preventDefault(); }); zone.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; look((e.clientX - px) * .0062, (e.clientY - py) * .0052); px = e.clientX; py = e.clientY; }); const le = e => { if (e.pointerId === lid) lid = null; }; zone.addEventListener('pointerup', le); zone.addEventListener('pointercancel', le);
    root.querySelectorAll('[data-btn]').forEach(b => { const n = b.dataset.btn; b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); navigator.vibrate?.(8); if (n === 'sprint') { I.sprintLatch = !I.sprintLatch; I.held.sprint = I.sprintLatch; stick.classList.toggle('hot', I.sprintLatch); return; } press(n); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } }); const up = () => { b.classList.remove('on'); if (n !== 'sprint') release(n); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); });
  };
  for (const n of ['touchmove', 'gesturestart', 'dblclick']) document.addEventListener(n, e => { if (!e.target.closest?.('.scrolls')) e.preventDefault(); }, { passive: false });

  const pad = {}; const PAD = { 0: 'jump', 1: 'slide', 2: 'attack', 3: 'special', 4: 'slip', 5: 'dash', 7: 'sprint', 6: 'aim', 9: 'pause', 10: 'sprint', 12: 'cycle', 13: 'rewind', 14: 'interact', 15: 'finish' };
  I.poll = dt => {
    let x = (down.KeyD || down.ArrowRight ? 1 : 0) - (down.KeyA || down.ArrowLeft ? 1 : 0), y = (down.KeyW || down.ArrowUp ? 1 : 0) - (down.KeyS || down.ArrowDown ? 1 : 0); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } if (I.sx || I.sy) { x = I.sx; y = I.sy; }
    const g = navigator.getGamepads?.()[0]; if (g) { const dz = v => Math.abs(v) < .16 ? 0 : v; if (dz(g.axes[0]) || dz(g.axes[1])) { x = dz(g.axes[0]); y = -dz(g.axes[1]); } if (dz(g.axes[2]) || dz(g.axes[3])) look(dz(g.axes[2]) * dt * 3, dz(g.axes[3]) * dt * 2.2); for (const b in PAD) { const on = g.buttons[b]?.pressed; if (on !== !!pad[b]) { pad[b] = on; on ? press(PAD[b]) : release(PAD[b]); } } }
    if (I.free && edge && playing()) look(edge * dt * 2.4, 0);
    I.mx = x; I.my = y; I.sprint = I.held.sprint || I.sprintLatch; I.lookT += dt; };
  I.end = () => { I.hit = {}; I.lx = I.ly = 0; };
  I.clear = () => { I.hit = {}; I.held = {}; I.sprintLatch = false; I.lx = I.ly = 0; document.getElementById('stick')?.classList.remove('hot'); };
  return I;
}
