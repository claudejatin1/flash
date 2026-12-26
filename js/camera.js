// Third-person rig: spring follow, speed-driven framing, wall-aware pitch, collision, trauma shake
// and a cinematic track that blends in and out of play.
import * as THREE from 'three';
import { G, V3, SAVE, clamp, lerp, damp, dampAng, angDiff, smooth, rand, hyp } from './core.js';
const d = new V3(), t = new V3(), o = new V3(), q = new V3(), look = new V3(), pp = new V3(), pl = new V3();
export class Cam {
  constructor(cam) { this.c = cam; this.yaw = 0; this.pitch = .12; this.dist = 5; this.fov = 62; this.trauma = 0; this.kick = 0; this.roll = 0; this.t = 0; this.tg = new V3(); this.has = false; this.cine = null; this.blend = 0; this.side = .55; this.free = 5; this.from = new V3(); this.look = new V3(); }
  snap(yaw) { this.yaw = yaw; this.pitch = .12; this.has = false; }
  shake(k) { this.trauma = Math.min(1.1, this.trauma + k * SAVE.set.shake); }
  punch(f) { this.kick += f; }
  // shot: {dur, from:[x,y,z], to:[..], look:[..], look2, fov, follow:bool} positions may be functions
  shot(s) { this.cine = Object.assign({ t: 0, dur: 3, ease: true }, s); }
  endShot() { this.cine = null; }
  update(dt, I) {
    const P = G.player, c = this.c; this.t += dt; const wall = P.state === 'wall', sf = P.sf; if (!G.cine && !G.paused) { this.yaw -= I.lx; this.pitch = clamp(this.pitch + I.ly, -1.25, 1.2); }
    // drift back behind the hero when the player is not steering the view
    const idle = I.lookT > (I.touch ? .55 : .9); if (SAVE.set.follow && idle && P.speed > 5 && !I.held.aim && !G.lockCam) {
      if (wall) { const vert = Math.abs(P.wu) / Math.max(1, P.speed), ty = vert > .55 ? Math.atan2(-P.wn.x, -P.wn.z) : Math.atan2(P.vel.x - P.wn.x * P.speed * .35, P.vel.z - P.wn.z * P.speed * .35); this.yaw = dampAng(this.yaw, ty, 3.2, dt); this.pitch = damp(this.pitch, vert > .55 ? (P.wu > 0 ? -.72 : .85) : .02, 2.6, dt); }
      else if (P.state === 'ground' || P.speed > 20) { const h = Math.atan2(P.vel.x, P.vel.z), df = Math.abs(angDiff(this.yaw, h)); if (df < 2.5) this.yaw = dampAng(this.yaw, h, (.7 + sf * 3.2) * (I.mx && Math.abs(I.my) < .3 && sf < .1 ? .8 : 1), dt); this.pitch = damp(this.pitch, P.state === 'air' ? clamp(-P.vel.y * .012 + .1, -.2, .6) : lerp(.14, .055, sf), 1.4, dt); }
    }
    const aim = I.held.aim && !G.cine; this.fov = damp(this.fov, (aim ? 46 : lerp(62, 100, Math.pow(sf, .8))) + P.slipK * 8, 5, dt); this.kick = damp(this.kick, 0, 5, dt); this.dist = damp(this.dist, aim ? 2.9 : lerp(4.5, 3.7, sf) + (wall ? 1.6 : 0) + (G.combat?.hot > 0 && sf < .2 ? 1.8 : 0) + (P.carry ? .6 : 0), 4, dt);
    t.copy(P.pos).y += (wall ? 1.0 : 1.52) - sf * .34; if (wall) t.addScaledVector(P.wn, .8); if (!this.has) { this.tg.copy(t); this.has = true; } // vertical motion is softened so steps and landings glide
    const lag = Math.min(1.1, P.speed * .0085); this.tg.x = t.x - (P.speed > 1 ? P.vel.x / P.speed * lag : 0); this.tg.z = t.z - (P.speed > 1 ? P.vel.z / P.speed * lag : 0); this.tg.y = Math.abs(t.y - this.tg.y) > 9 ? t.y : damp(this.tg.y, t.y, wall || Math.abs(P.vel.y) > 25 ? 26 : 13, dt);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); d.set(sy * cp, -sp, cy * cp); this.side = damp(this.side, aim ? .85 : lerp(.42, .12, sf), 4, dt); o.copy(this.tg).addScaledVector(q.set(-cy, 0, sy), this.side);
    q.copy(d).negate(); const free = G.city.col.ray(o, q, this.dist + .3, true) - .3; this.free = free < this.free ? Math.max(.55, damp(this.free, free, 40, dt)) : damp(this.free, Math.min(free, this.dist), 5, dt); const L = Math.max(.6, Math.min(this.free, this.dist)); pp.copy(o).addScaledVector(d, -L); if (pp.y < P.pos.y + .28 && !wall && P.grounded) pp.y = P.pos.y + .28; if (P.surf === 'water' && pp.y < -4.4) pp.y = -4.4;
    pl.copy(o).addScaledVector(d, 14); P.rig.mesh.visible = L > .85 || !!this.cine;
    // cinematic track
    this.blend = damp(this.blend, this.cine ? 1 : 0, this.cine?.cut ? 99 : 5, dt); let fov = this.fov + this.kick; if (this.cine) { const s = this.cine; s.t += dt; let k = clamp(s.t / s.dur); if (s.ease) k = k * k * (3 - 2 * k); const g = a => typeof a === 'function' ? a() : a, a = g(s.from), b = g(s.to || s.from), l = g(s.look), m = g(s.look2 || s.look); this.from.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)); this.look.set(lerp(l[0], m[0], k), lerp(l[1], m[1], k), lerp(l[2], m[2], k)); this.cfov = lerp(s.fov || 50, s.fov2 || s.fov || 50, k); if (s.t > s.dur && s.done) { const f = s.done; s.done = null; f(); } }
    if (this.blend > .002) { const b = this.blend; pp.lerp(this.from, b); pl.sub(pp).normalize().lerp(look.copy(this.look).sub(pp).normalize(), b).normalize().multiplyScalar(14).add(pp); fov = lerp(fov, this.cfov, b); }
    this.trauma = Math.max(0, this.trauma - dt * 1.5); const s = this.trauma * this.trauma, n = (a, b) => Math.sin(this.t * a + b) * Math.sin(this.t * a * .63 + b * 2), rum = sf > .6 && !this.cine ? (sf - .6) * .05 * SAVE.set.shake : 0; pp.x += n(47, 1) * s * .7 + n(39, 5) * rum; pp.y += n(53, 2) * s * .6 + n(44, 6) * rum; pp.z += n(41, 3) * s * .7;
    c.position.copy(pp); c.up.set(0, 1, 0); c.lookAt(pl); this.roll = damp(this.roll, this.cine ? 0 : -P.turn * (.05 + sf * .2) - P.drift * .1 + (wall && Math.abs(P.ws) > Math.abs(P.wu) ? Math.sign(P.ws) * -.16 : 0), 5, dt); c.rotateZ(this.roll + n(37, 4) * s * .12); if (Math.abs(c.fov - fov) > .01) { c.fov = clamp(fov, 20, 128); } c.updateProjectionMatrix(); c.updateMatrixWorld();
    const u = G.post.u, m = SAVE.set.over.blur === 0 ? 0 : 1; u.uMb.value = damp(u.uMb.value, m * (Math.pow(sf, 1.4) * 1.5 + P.slipK * .3 + clamp(this.kick / 30) * .6), 8, dt) * (this.cine ? .4 : 1); u.uCa.value = damp(u.uCa.value, sf * .012 + P.slipK * .012 + this.trauma * .008, 8, dt); u.uWarp.value = damp(u.uWarp.value, smooth(.45, 1, sf) * .9 + P.slipK * .5, 6, dt); u.uFlashW.value = damp(u.uFlashW.value, 0, 8, dt); u.uHurt.value = damp(u.uHurt.value, P.hp < P.maxHp * .25 ? .35 + Math.sin(this.t * 6) * .1 : 0, 3, dt); u.uGray.value = damp(u.uGray.value, P.dead ? .9 : 0, 4, dt);
    if (P.speed > 8 && P.vel.lengthSq() > 1 && !this.cine) { // needs a real direction: projecting the camera's own position gives NaN
      q.copy(P.vel).normalize().multiplyScalar(60).add(c.position).project(c); const fx = clamp(q.x * .5 + .5, .3, .7), fy = clamp(q.y * .5 + .5, .3, .7); if (q.z < 1) { u.uC.value.x = damp(u.uC.value.x, fx, 5, dt); u.uC.value.y = damp(u.uC.value.y, fy, 5, dt); } } else { u.uC.value.x = damp(u.uC.value.x, .5, 4, dt); u.uC.value.y = damp(u.uC.value.y, .5, 4, dt); }
  }
}
