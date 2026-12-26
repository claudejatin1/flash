// The hero: momentum, six speed tiers, wall and water running, drifting, air moves, and the
// procedural animation that goes with each of them.
import * as THREE from 'three';
import { G, U, V3, SAVE, clamp, lerp, damp, dampAng, angDiff, smooth, rand, hyp, TAU, WATER, HALF, levelOf } from './core.js';
import { Rig, Pose, heroMaterial, wearSuit, BOLTS, SUITS } from './character.js';
import { Tails } from './fx.js';

export const MAX = 170, TIERS = [0, 2, 17, 38, 72, 115, 158], TNAMES = ['Standing', 'Run', 'Fast', 'Superhuman', 'Extreme', 'Lightning', 'Overlight'];
const v = new V3(), w = new V3(), n3 = new V3(), up = new V3(), fw = new V3(), rt = new V3(), M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Y = new V3(0, 1, 0);
const RAD = .42, HGT = 1.8;

export class Player {
  constructor(scene) {
    this.mat = heroMaterial(); this.rig = new Rig('hero', this.mat); scene.add(this.rig.root); this.tails = new Tails(scene); this.pos = new V3(0, 0, 0); this.vel = new V3(); this.yaw = 0; this.speed = 0; this.sf = 0; this.tier = 0; this.state = 'ground'; this.grounded = true; this.wn = new V3(); this.wc = null; this.g = {}; this.hit = {}; this.phase = 0; this.t = 0; this.vis = true; this.turn = 0; this.drift = 0; this.jumps = 0; this.act = null; this.slideT = 0; this.crouch = false; this.dashT = 0; this.dashCd = 0; this.air = 0; this.flip = 0; this.inv = 0; this.lock = 0; this.boomed = false; this.boomT = 0; this.slip = false; this.slipK = 0; this.brakeT = 0; this.cd = {}; this.carry = null; this.quat = new THREE.Quaternion(); this.hist = []; this.hT = 0; this.rew = null; this.ws = 0; this.wu = 0; this.drain = 0; this.control = true; this.landT = 0; this.combo = 0; this.stats(); this.hp = this.maxHp; this.flux = this.maxFlux; this.dress(); this.smashD = 0; this.stepSide = 0; this.rootOff = new V3();
  }
  stats() { this.lv = levelOf(SAVE.xp); this.maxHp = 100 + (this.lv - 1) * 8; this.maxFlux = 100 + (this.lv - 1) * 5; this.dmg = 1 + (this.lv - 1) * .07; }
  dress() { const s = SAVE.wear, b = BOLTS[s.bolt] || BOLTS.amber; wearSuit(this.mat, s.suit); U.uHeroCol.value.set(b.a); if (U.uHeroCol2) U.uHeroCol2.value.set(b.b); const t = this.tails.mat.uniforms; t.cA.value.set((SUITS[s.suit] || SUITS.ember).a); t.cG.value.set((SUITS[s.suit] || SUITS.ember).g); const a = G.fx?.auraMat; if (a) { a.uniforms.uC.value.set(b.a); a.uniforms.uC2.value.set(b.b); a.uniforms.uSt.value = { corona: 0, plasma: 1, pulse: 2 }[s.aura] || 0; } }
  place(x, y, z, yaw = 0) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.state = 'air'; this.speed = 0; this.act = null; this.rew = null; this.hist.length = 0; this.tails.init = false; this.quat.setFromAxisAngle(Y, yaw); G.fx?.trailReset(); G.cam?.snap(yaw); }
  hurt(d, from, kb = 6) { if (this.inv > 0 || this.dead || this.rew || G.cine) return false; this.hp -= d; this.inv = .35; G.post.u.uHurt.value = Math.min(1, G.post.u.uHurt.value + .35 + d * .015); G.cam.shake(.25 + d * .012); G.audio.hurt(); if (!this.act && this.state !== 'wall') this.play('hit', .32, (p, k) => Pose.hit(p, k)); if (from) { v.subVectors(this.pos, from).setY(0).normalize(); this.vel.addScaledVector(v, kb); } G.combat?.dropCombo(); if (this.hp <= 0) { this.hp = 0; this.dead = true; G.onDeath?.(); } return true; }
  heal(h) { this.hp = Math.min(this.maxHp, this.hp + h); }
  gain(f) { this.flux = Math.min(this.maxFlux, this.flux + f); }
  play(key, d, write, o = {}) { this.act = { key: key + (this.stepSide++), d, t: 0, write, ...o }; }
  toggleSlip(force) { const on = force ?? !this.slip; if (on === this.slip) return; if (on && this.flux < 12) { G.ui.toast('Not enough Flux. Run to charge it.'); G.audio.deny(); return; } this.slip = on; G.audio.slip(on); G.cam.punch(on ? 18 : -10); G.post.u.uFlashW.value = on ? .55 : .25; v.copy(this.pos); G.fx.ring(v, 22, U.uHeroCol.value, .7); if (on) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; w.set(v.x + Math.cos(a) * 9, v.y + rand(0, 7), v.z + Math.sin(a) * 9); n3.copy(v).setY(v.y + 1); G.fx.arc(n3, w, { d: .35, w: .08, fork: .4 }); } G.onSlip?.(on); }

  update(dt, I) {
    const city = G.city; this.t += dt; for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= dt; this.inv -= dt; this.dashCd -= dt; this.dashT -= dt; this.lock -= dt; this.landT -= dt; this.boomT -= dt; this.brakeT -= dt;
    // the world slows as he speeds up: at top speed one second of his is half a second of ours
    this.sf = clamp(this.speed / MAX); const base = lerp(1, .5, smooth(.1, 1, this.sf)); this.slipK = damp(this.slipK, this.slip ? 1 : 0, this.slip ? 6 : 4, dt); this.baseScale = base; G.worldScale = lerp(base * (this.brakeT > 0 ? .22 : 1), .035, this.slipK); U.uSlip.value = this.slipK;
    if (this.slip) { this.flux -= dt * (G.freeSlip ? 0 : 8.5); if (this.flux <= 0) { this.flux = 0; this.toggleSlip(false); } } else this.gain(dt * (1.2 + this.sf * 9));
    if (this.rew) { this.rewind(dt); this.after(dt); return; }
    this.hT -= dt; if (this.hT < 0) { this.hT = .08; this.hist.push([this.pos.x, this.pos.y, this.pos.z, this.yaw, this.hp]); if (this.hist.length > 56) this.hist.shift(); }
    const ctl = this.control && !this.dead && !G.cine; let mx = ctl ? I.mx : 0, my = ctl ? I.my : 0; const mag = Math.min(1, hyp(mx, my)); const cy = G.cam.yaw, s = Math.sin(cy), c = Math.cos(cy); let wx = s * my - c * mx, wz = c * my + s * mx; const wl = hyp(wx, wz); if (wl > .01) { wx /= wl; wz /= wl; } this.wish = mag > .1; this.wx = wx; this.wz = wz;
    const hit = ctl ? I.hit : {}, held = ctl ? I.held : {}; if (this.auto) { wx = this.auto.x; wz = this.auto.z; this.wish = true; }
    if (hit.slip) this.toggleSlip(); if (hit.rewind) this.startRewind(); if (hit.dash) this.dash(wx, wz);
    const sprint = ctl && I.sprint || this.auto; this.sprinting = sprint; this.pushT = this.sprinting ? Math.max(0, (this.pushT || 0) - dt * 20) : 0; let top = (sprint ? MAX : 15.5) * (this.wish ? Math.max(mag, this.auto ? 1 : 0) : 0); if (this.carry) top = Math.min(top, 95); if (this.cap) top = Math.min(top, this.cap); top *= 1 - this.drain; if (this.lock > 0) top = 0;
    const steps = Math.max(1, Math.ceil(Math.max(this.speed, Math.abs(this.vel.y)) * dt / .8)), h = dt / steps;
    if (this.state === 'wall') this.wall(dt, h, steps, wx, wz, top, hit, held); else this.move(dt, h, steps, wx, wz, top, hit, held);
    // tier changes, the barrier, and contact with street life
    let t = 0; for (let i = 1; i < 7; i++) if (this.speed >= TIERS[i]) t = i; if (t > this.tier) { if (t >= 3) { G.cam.punch(t * 2.2); G.audio.tier(t); G.fx.ring(this.pos, 3 + t * 1.6, U.uHeroCol.value, .4); } } this.tier = t;
    this.mach = this.speed / this.baseScale / 343; if (this.mach > .985 && !this.boomed) this.boom(); if (this.mach < .8) this.boomed = false; SAVE.stats.top = Math.max(SAVE.stats.top, this.mph = this.speed / G.worldScale * 2.237 * (this.slipK > .02 ? 1 : 1)); SAVE.stats.km += this.speed * dt / 1000;
    if (this.speed > 18 && (this.smashD += this.speed * dt) > 1.4) { this.smashD = 0; const k = G.world.smash(this.pos.x, this.pos.y, this.pos.z, 1.7, this.vel.x, this.vel.z); if (k) G.cam.shake(.12); }
    if (this.pos.y < 14) this.cars(dt);
    this.after(dt);
  }
  dash(wx, wz) { if (this.dashCd > 0 || this.lock > 0) return; this.dashCd = .55; this.dashT = .2; this.inv = Math.max(this.inv, .28); const f = this.wish ? [wx, wz] : [Math.sin(this.yaw), Math.cos(this.yaw)]; const s = Math.max(this.speed + 26, 46); if (this.state === 'wall') { const k = s / Math.max(1, hyp(this.ws, this.wu)); this.ws *= k; this.wu *= k; } else { this.vel.x = f[0] * s; this.vel.z = f[1] * s; this.yaw = Math.atan2(f[0], f[1]); if (this.state === 'air') this.vel.y = Math.max(this.vel.y, 2); } this.speed = s; G.fx.ghost(0, 0, 0, 0, .35, .9); v.copy(this.pos).setY(this.pos.y + 1); G.fx.sparks(v, 26, 12); G.audio.dash(); G.cam.punch(9); }

  move(dt, h, steps, wx, wz, top, hit, held) {
    const p = this.pos, vel = this.vel, city = G.city, g = this.g; const grounded = this.state === 'ground', water = grounded && this.surf === 'water'; let sp = hyp(vel.x, vel.z);
    if (this.dashT <= 0 && this.lock <= 0) {
      const dir = sp > .5 ? Math.atan2(vel.x, vel.z) : this.yaw, want = this.wish ? Math.atan2(wx, wz) : dir, df = angDiff(dir, want), ad = Math.abs(df), k = this.sf;
      if (grounded) {
        const sliding = this.slideT > 0; let turn = 0;
        if (this.wish && sp > .5) {
          const reversing = ad > 2.3 && sp > 6; if (reversing) { sp = Math.max(0, sp - (70 + sp * 1.6) * dt); this.skid = .15; if (sp < 6) this.yaw = want; }
          else { const dr = ad > .5 && k > .17; this.drift = damp(this.drift, dr ? Math.sign(df) * smooth(.45, 1.2, ad) : 0, 9, dt); const rate = (lerp(13, 2.5, Math.sqrt(k)) * (dr ? 1.45 : 1)) * (sliding ? .6 : 1); turn = clamp(df, -rate * dt, rate * dt); const nd = dir + turn; if (dr) sp -= sp * .16 * dt * Math.abs(this.drift); vel.x = Math.sin(nd) * sp; vel.z = Math.cos(nd) * sp; }
        } else this.drift = damp(this.drift, 0, 9, dt);
        this.turn = damp(this.turn, clamp(turn / dt / 3, -1, 1), 8, dt);
        const acc = this.slip ? 95 : lerp(40, 21, k) * (this.over || 1); if (sliding) { this.slideT -= dt; sp -= sp * .22 * dt; if (!held.slide && this.slideT < .75 || sp < 4) this.slideT = 0; } else if (sp < top) sp = Math.min(top, sp + acc * dt); else sp = Math.max(top, sp - (this.wish ? 14 + sp * .35 : 26 + sp * 1.15) * dt);
        const nd = sp > .3 && hyp(vel.x, vel.z) > .3 ? Math.atan2(vel.x, vel.z) : want; vel.x = Math.sin(nd) * sp; vel.z = Math.cos(nd) * sp; if (sp > .4) this.yaw = dampAng(this.yaw, nd, 18, dt);
        if (hit.slide && !this.act) { if (sp > 5) { this.slideT = 1.15; sp = Math.min(sp + 6, MAX); G.audio.slide(); } } this.crouch = held.slide && sp < 6; if (this.crouch && sp > 3.4) { vel.x *= 3.4 / sp; vel.z *= 3.4 / sp; }
      } else { const a = 34 * dt; if (this.wish) { vel.x += wx * a; vel.z += wz * a; const ns = hyp(vel.x, vel.z), lim = Math.max(sp, 16); if (ns > lim) { vel.x *= lim / ns; vel.z *= lim / ns; } if (ns > 1) this.yaw = dampAng(this.yaw, Math.atan2(vel.x, vel.z), 9, dt); } else { vel.x *= 1 - .5 * dt; vel.z *= 1 - .5 * dt; } this.drift = damp(this.drift, 0, 6, dt); this.crouch = false; }
    } else if (this.lock > 0 && grounded) { vel.x *= Math.exp(-7 * dt); vel.z *= Math.exp(-7 * dt); }
    // jumping
    if (hit.jump && this.lock <= .1) { if (grounded || this.air < .12) this.jump(water ? 14 : 13 + this.sf * 5); else if (this.jumps < 2) { this.jumps = 2; vel.y = 14; this.flip = 1; v.copy(p); G.fx.ring(v, 3.2); G.fx.sparks(v, 20, 8); G.audio.jump(1); if (this.wish) { const s = Math.max(hyp(vel.x, vel.z), 12); vel.x = lerp(vel.x, wx * s, .6); vel.z = lerp(vel.z, wz * s, .6); } } }
    if (this.state === 'air' && hit.slide && !this.slam && this.lock <= 0) { this.slam = true; vel.y = -62; vel.x *= .35; vel.z *= .35; G.audio.dash(); }
    this.air = this.state === 'air' ? this.air + dt : 0;
    for (let i = 0; i < steps; i++) {
      const ox = p.x, oz = p.z, oy = p.y, gr = this.state === 'ground'; if (this.state === 'air') { const gv = this.slam ? 40 : this.hover ? 0 : vel.y > 0 && held.jump ? 24 : 34; vel.y = Math.max(-85, vel.y - gv * h); p.y += vel.y * h; } p.x += vel.x * h; p.z += vel.z * h;
      const step = gr ? .6 + this.sf * .8 : .35; city.collide(p, RAD, HGT, step, this.hit); if (this.hit.n && this.bump(gr, wx, wz)) return;
      // ceilings
      city.ground(p.x, p.z, p.y, step + (this.surf === 'water' && gr ? .2 : 0), g);
      if (g.blocked) { if (p.y < WATER + 2.4) { const q = city.terrain(p.x, p.z, {}); p.y = q; vel.y = 6; this.state = 'air'; this.surf = ''; v.copy(p); G.fx.spray(v, vel.x, vel.z, 1); } else { p.x = ox; p.z = oz; vel.x *= .2; vel.z *= .2; } continue; }
      let gy = g.h; if (g.type === 'water') { const sp2 = hyp(vel.x, vel.z); gy = sp2 > 15 ? WATER : lerp(WATER - 1.2, WATER, smooth(6, 15, sp2)); }
      if (this.state === 'air') { if (p.y <= gy && vel.y <= 0) { p.y = gy; this.land(-vel.y, g.type); } }
      else { const dr = p.y - gy; if (dr > .7 + this.speed * h * .5) { this.state = 'air'; this.jumps = 1; this.air = .02; vel.y = 0; } else { p.y = Math.abs(dr) > .02 && dr > 0 ? Math.max(gy, p.y - Math.max(12, this.speed * 1.2) * h) : gy; vel.y = 0; this.surf = g.type; } }
    }
    this.speed = hyp(vel.x, vel.z); this.grounded = this.state === 'ground'; const lim = HALF + 900; if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) { vel.x -= Math.sign(p.x) * (Math.abs(p.x) > lim ? 120 * dt : 0); vel.z -= Math.sign(p.z) * (Math.abs(p.z) > lim ? 120 * dt : 0); p.x = clamp(p.x, -lim - 40, lim + 40); p.z = clamp(p.z, -lim - 40, lim + 40); }
  }
  jump(vy) { this.vel.y = vy; this.state = 'air'; this.grounded = false; this.jumps = 1; this.air = .2; this.slideT = 0; this.slam = false; v.copy(this.pos); G.fx.puff(v, 6, 4, [.6, .57, .52]); if (this.sf > .2) G.fx.ring(v, 4); G.audio.jump(0); }
  // returns true when the contact turned into a wall run
  bump(gr, wx, wz) {
    const { nx, nz, c } = this.hit, vel = this.vel, sp = hyp(vel.x, vel.z), into = -(vel.x * nx + vel.z * nz) / Math.max(sp, .01); if (into <= 0) return false; const push = -(wx * nx + wz * nz); const tall = c.y1 - this.pos.y > 2.4 && c.kind !== 'rail';
    if (tall && this.lock <= 0 && !this.slam && this.wish && ((into > .55 && sp > 9 && push > .3) || (!gr && sp > 8 && push > -.35))) { this.state = 'wall'; this.grounded = false; this.wn.set(nx, 0, nz); this.wc = c; const tx = nz, tz = -nx, along = vel.x * tx + vel.z * tz; this.ws = along; this.wu = gr ? into * sp * .92 + 4 : Math.max(vel.y * .5, into * sp * .92) + (into < .5 ? 4 : 6); this.speed = hyp(this.ws, this.wu); this.jumps = 0; this.flip = 0; v.copy(this.pos); G.fx.sparks(v, 14, 7); G.audio.step(1.2); G.cam.shake(.12 + this.sf * .2); return true; }
    if (tall && gr && this.sprinting && push > .6 && this.lock <= 0 && (this.pushT += 1) > 14) { this.pushT = 0; vel.x = -nx * 13; vel.z = -nz * 13; return this.bump(gr, wx, wz); } // leaning into a wall from a standstill also starts the climb
    const k = into * sp; vel.x += nx * k; vel.z += nz * k; if (into > .3) { vel.x *= 1 - into * .3; vel.z *= 1 - into * .3; if (sp > 25) { v.set(this.pos.x - nx * RAD, this.pos.y + 1, this.pos.z - nz * RAD); G.fx.sparks(v, 6, 8); } } return false;
  }
  wall(dt, h, steps, wx, wz, top, hit, held) {
    const p = this.pos, n = this.wn, c = this.wc; let tx = n.z, tz = -n.x; let sp = hyp(this.ws, this.wu); const a = wx * tx + wz * tz; let b = -(wx * n.x + wz * n.z); const lb = this.dashT > 0;
    if (this.wish) { const wa = Math.atan2(a, b), ca = Math.atan2(this.ws, this.wu), df = angDiff(ca, wa); if (Math.abs(df) > 2.5 && sp > 8) sp -= (40 + sp) * dt; else { const na = ca + clamp(df, -1, 1) * Math.min(1, lerp(9, 3, Math.sqrt(this.sf)) * dt); this.ws = Math.sin(na) * sp; this.wu = Math.cos(na) * sp; } this.turn = damp(this.turn, clamp(df, -1, 1) * .6, 6, dt); }
    const acc = this.slip ? 80 : lerp(30, 15, this.sf); const t2 = Math.max(top, 0); if (!lb) sp = sp < t2 ? Math.min(t2, sp + acc * dt) : Math.max(t2, sp - (12 + sp * .5) * dt); const o = hyp(this.ws, this.wu) || 1; this.ws *= sp / o; this.wu *= sp / o; if (Math.abs(this.wu) < sp * .5) this.wu -= 5 * dt;
    if (hit.jump) { const s = Math.max(9, sp * .4); this.vel.set(n.x * s + tx * this.ws * .85, 11 + Math.max(0, this.wu) * .3, n.z * s + tz * this.ws * .85); this.state = 'air'; this.jumps = 1; this.air = .2; this.flip = 1; this.yaw = Math.atan2(this.vel.x, this.vel.z); v.copy(p); G.fx.sparks(v, 26, 10); G.fx.ring(v, 4, undefined, .45, n.x ? 1 : 2); G.audio.jump(0); this.speed = hyp(this.vel.x, this.vel.z); return; }
    if (sp < 5.5 || !this.wish && sp < 12 || hit.slide) { this.vel.set(n.x * 4 + tx * this.ws * .5, this.wu * .3, n.z * 4 + tz * this.ws * .5); this.state = 'air'; this.jumps = 1; this.speed = hyp(this.vel.x, this.vel.z); return; }
    for (let i = 0; i < steps; i++) {
      p.y += this.wu * h; p.x += tx * this.ws * h; p.z += tz * this.ws * h;
      if (c.cyl) { let dx = p.x - c.cx, dz = p.z - c.cz; const d = hyp(dx, dz) || 1; n.set(dx / d, 0, dz / d); p.x = c.cx + n.x * (c.r + RAD); p.z = c.cz + n.z * (c.r + RAD); tx = n.z; tz = -n.x; } else { if (n.x) p.x = n.x > 0 ? c.x1 + RAD : c.x0 - RAD; else p.z = n.z > 0 ? c.z1 + RAD : c.z0 - RAD; if (n.x ? p.z < c.z0 - .1 || p.z > c.z1 + .1 : p.x < c.x0 - .1 || p.x > c.x1 + .1) { this.vel.set(tx * this.ws - n.x * 5, Math.max(this.wu, 0) * .8 + 3, tz * this.ws - n.z * 5); this.state = 'air'; this.jumps = 1; this.speed = hyp(this.vel.x, this.vel.z); this.yaw = Math.atan2(this.vel.x, this.vel.z); return; } }
      if (p.y >= c.y1 - .1) { // over the lip: keep the momentum and carry it across the roof
        p.y = c.y1 + .06; p.x -= n.x * (RAD + .7); p.z -= n.z * (RAD + .7); const k = Math.max(9, this.wu * .82); this.vel.set(-n.x * k + tx * this.ws, 5 + this.sf * 7, -n.z * k + tz * this.ws); this.state = 'air'; this.jumps = 0; this.air = .01; this.yaw = Math.atan2(this.vel.x, this.vel.z); this.speed = hyp(this.vel.x, this.vel.z); v.copy(p); G.fx.sparks(v, 18, 9); G.cam.shake(.15); return; }
      const g = G.city.ground(p.x, p.z, p.y, .3, this.g); if (this.wu < 0 && p.y <= Math.max(g.h, -90) + .05) { p.y = g.h; const k = Math.max(8, -this.wu); this.vel.set(n.x * k + tx * this.ws, 0, n.z * k + tz * this.ws); this.state = 'ground'; this.surf = g.type; this.grounded = true; this.yaw = Math.atan2(this.vel.x, this.vel.z); this.speed = hyp(this.vel.x, this.vel.z); return; }
    }
    this.speed = hyp(this.ws, this.wu); this.vel.set(tx * this.ws, this.wu, tz * this.ws);
  }
  land(v0, type) {
    this.state = 'ground'; this.grounded = true; this.surf = type; this.jumps = 0; this.vel.y = 0; this.flip = 0; v.copy(this.pos); const big = this.slam || v0 > 40; if (type === 'water') { G.fx.spray(v, this.vel.x, this.vel.z, 2); G.audio.splash(); this.slam = false; return; }
    if (big) { const k = clamp((v0 - 20) / 50, .4, 1.2); G.fx.crack(v, 4 + k * 5); G.fx.ring(v, 10 + k * 8); G.fx.debris(v, 14 * k + 6, 9 + k * 6, .5); G.fx.puff(v, 16, 10, [.55, .52, .47], { size: 1.6, up: 3 }); G.fx.sparks(v, 60, 18); for (let i = 0; i < 6; i++) { const a = rand(TAU), r = rand(2, 6); w.set(v.x + Math.cos(a) * r, v.y + rand(0, 1.5), v.z + Math.sin(a) * r); n3.copy(v).setY(v.y + .3); G.fx.arc(n3, w, { d: .25, w: .07 }); } G.cam.shake(.55 + k * .4); G.audio.slam(k); U.uQuake.value.set(v.x, v.z, 0, 1.6); this.landT = .42; if (this.slam) this.lock = .28; G.combat?.blast(v, 7 + k * 6, 30 * k * this.dmg, 'slam'); G.world.smash(v.x, v.y, v.z, 5, 0, 0); }
    else if (v0 > 9) { G.fx.puff(v, 6 + v0 * .3, 4, [.6, .57, .52]); G.audio.step(1.5); this.landT = this.speed < 12 ? .16 : 0; if (v0 > 22) { G.fx.ring(v, 4); G.cam.shake(.15); } }
    this.slam = false;
  }
  boom() { this.boomed = true; this.boomT = 1.6; v.copy(this.pos).setY(this.pos.y + 1); G.fx.ring(this.pos, 34, U.uHeroCol.value, .9); G.fx.ring(this.pos, 20, new THREE.Color(1, 1, 1), .6); G.cam.shake(.8); G.cam.punch(22); G.post.u.uFlashW.value = .5; G.audio.boom(); U.uQuake.value.set(v.x, v.z, 0, 2); for (let i = 0; i < 14; i++) { const a = rand(TAU), r = rand(6, 16); w.set(v.x + Math.cos(a) * r, v.y + rand(-1, 8), v.z + Math.sin(a) * r); G.fx.arc(v, w, { d: .3, w: .1, fork: .5 }); } G.fx.sparks(v, 120, 30); G.world.smash(v.x, this.pos.y, v.z, 9, this.vel.x, this.vel.z); G.combat?.blast(this.pos, 14, 26 * this.dmg, 'boom'); G.ui.banner('Sound barrier broken'); G.onBoom?.(); }
  cars(dt) {
    const p = this.pos; for (const c of G.world.cars) { if (c.wk && (c.half || this.speed > 8)) continue; const dx = p.x - c.x, dz = p.z - c.z; if (dx > 8 || dx < -8 || dz > 8 || dz < -8 || p.y > c.y + 2.2 || p.y < c.y - 1.2) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), lz = dx * s + dz * k, lx = dx * k - dz * s, hl = G.world.LEN[c.kind] / 2 + .3, hw = 1.35; if (Math.abs(lz) > hl || Math.abs(lx) > hw) { if (this.speed > 60 && c.bump < .2 && Math.abs(lx) < 4) G.world.ripple(c); continue; }
      if (this.speed > 17 || this.slip) { if (c.ctrl && c.bump < .6) { G.world.ripple(c); v.set(p.x, p.y + 1, p.z); G.fx.sparks(v, 16, 9); G.audio.zap(.4); w.set(c.x, c.y + 1.2, c.z); G.fx.arc(v, w, { d: .15 }); } continue; }
      const px = hw - Math.abs(lx), pz = hl - Math.abs(lz); if (px < pz) { const q = Math.sign(lx) * px; p.x += k * q; p.z -= s * q; } else { const q = Math.sign(lz) * pz; p.x += s * q; p.z += k * q; } }
  }
  startRewind() { if (this.rew || this.hist.length < 12) return; if (this.flux < 25) { G.ui.toast('Rewind needs 25 Flux'); G.audio.deny(); return; } this.flux -= 25; this.rew = { i: this.hist.length - 1, t: 0 }; if (this.slip) this.toggleSlip(false); this.act = null; G.audio.rewind(); G.combat?.rewind(4); }
  rewind(dt) { const r = this.rew, H = this.hist; r.i -= dt * 62; const i = Math.max(0, r.i | 0), a = H[i], b = H[Math.max(0, i - 1)], f = r.i - i; this.pos.set(lerp(b[0], a[0], f), lerp(b[1], a[1], f), lerp(b[2], a[2], f)); this.yaw = a[3]; this.hp = Math.max(this.hp, a[4]); G.post.u.uGray.value = .75; this.vel.set(0, 0, 0); this.speed = 60; v.copy(this.pos).setY(this.pos.y + 1); G.fx.sparks(v, 5, 6); if (r.i <= 1) { this.rew = null; this.hist.length = 0; this.speed = 0; this.state = 'air'; this.inv = .8; this.jumps = 0; G.fx.ring(this.pos, 8); } }

  after(dt) { // animation, orientation, effects
    const R = this.rig, st = this.state, k = this.sf, p = this.pos, sty = SAVE.wear.run, fast = clamp((this.speed - 6) / 90); const cad = this.speed < .4 ? 0 : lerp(1.45, 3.7, Math.sqrt(clamp(this.speed / 90))) * TAU; const ph0 = this.phase; this.phase += cad * dt; if (st !== 'air' && this.speed > 2 && Math.floor(ph0 / Math.PI) !== Math.floor(this.phase / Math.PI)) { G.audio.step(.3 + k * .8, k); if (this.speed > 12 && this.surf !== 'water') { v.copy(p); G.fx.puff(v, 1 + k * 4, 2 + k * 6, [.58, .55, .5], { vx: -this.vel.x * .05, vz: -this.vel.z * .05, size: .5 + k }); } }
    const a = this.act; let up3 = Y, yaw = this.yaw, spin = 0; if (a) { a.t += dt; if (a.t >= a.d) { this.act = null; a.end?.(); } }
    if (this.act) { const q = this.act.t / this.act.d; R.pose(this.act.key, t => this.act.write(t, q, this.act), dt, .05); if (this.act.spin) spin = this.act.spin(q); }
    else if (this.rew) R.pose('rew', t => Pose.run(t, -this.phase, 1, sty), dt);
    else if (this.dead) R.pose('dead', t => Pose.lie(t), dt, .4);
    else if (st === 'wall') R.pose('run', t => Pose.run(t, this.phase, clamp(fast * .8), 'classic', this.turn), dt, .1);
    else if (st === 'air') { if (this.slam) R.pose('slam', t => Pose.dive(t), dt, .08); else if (this.flip > 0) { this.flip -= dt * 2.1; R.pose('flip', t => Pose.flip(t), dt, .09); spin = (1 - Math.max(0, this.flip)) * TAU; } else if (this.vel.y > 1) R.pose('rise', t => Pose.rise(t, this.t, k), dt, .12); else R.pose('fall', t => Pose.fall(t, this.t, k), dt, .25); }
    else if (this.dashT > 0) R.pose('dash', t => Pose.dash(t), dt, .04); else if (this.surf === 'water' && this.speed < 14) R.pose('swim', t => Pose.swim(t, this.t), dt, .2); else if (this.landT > 0 && this.speed < 20) R.pose('land', t => Pose.land(t), dt, .05); else if (this.slideT > 0) R.pose('slide', t => Pose.slide(t), dt, .1);
    else if (Math.abs(this.drift) > .45) R.pose('drift' + Math.sign(this.drift), t => Pose.drift(t, this.t, Math.sign(this.drift)), dt, .14); else if (this.crouch) R.pose('crouch', t => Pose.crouch(t, this.t, this.phase * 1.6, clamp(this.speed / 3)), dt, .14); else if (this.speed > .8) R.pose('run', t => { Pose.run(t, this.phase, fast, sty, this.turn); if (this.speed < 8) { const q = this.speed / 8; for (const i of [18, 20, 22, 24, 10, 14]) t[i] *= lerp(.55, 1, q); } if (this.carry) { const e = [t[1], t[8]]; Pose.carry(t); t[1] = e[0] * .5; t[8] = e[1] * .5; } }, dt, .14);
    else R.pose(G.combat?.hot > 0 ? 'guard' : 'idle', t => { G.combat?.hot > 0 ? Pose.guard(t, this.t) : Pose.idle(t, this.t); if (this.carry) Pose.carry(t); }, dt, .22);
    // orient to surface
    if (st === 'wall') { up.copy(this.wn); fw.set(this.wn.z * this.ws, this.wu, -this.wn.x * this.ws).normalize(); rt.crossVectors(up, fw).normalize(); M.makeBasis(rt, up, fw); Qt.setFromRotationMatrix(M); this.quat.slerp(Qt, 1 - Math.exp(-20 * dt)); } else { Qt.setFromAxisAngle(Y, yaw + (this.act?.twist ? this.act.twist * this.act.t : 0)); this.act?.twist ? this.quat.copy(Qt) : this.quat.slerp(Qt, 1 - Math.exp(-(st === 'air' ? 11 : 24) * dt)); }
    R.root.position.copy(p); if (st === 'wall') R.root.position.addScaledVector(this.wn, -RAD + .03); R.root.quaternion.copy(this.quat); R.root.visible = this.vis; this.tails.mesh.visible = this.vis; if (spin) { R.inner.position.set(0, .95, 0); R.inner.rotation.x = spin; v.set(0, -.95, 0).applyAxisAngle(rt.set(1, 0, 0), spin); R.inner.position.add(v); } else { R.inner.rotation.x = 0; R.inner.position.set(0, 0, 0); }
    R.root.updateMatrixWorld(true); R.skel.update();
    v.copy(this.vel); if (this.rew) v.set(0, 0, 0); this.tails.update(R, v, dt, this.speed);
    // power glow scales with speed
    const pw = clamp(k * 1.1 + this.slipK * .7 + (this.act ? .25 : 0) + (this.boomT > 0 ? .4 : 0), .12, 1.5), un = this.mat.userData.suit; un.uPow.value = damp(un.uPow.value, pw, 8, dt); this.tails.mat.uniforms.uPow.value = un.uPow.value * .8; const F = G.fx; if (F.aura) { F.auraMat.uniforms.uK.value = damp(F.auraMat.uniforms.uK.value, this.vis ? smooth(.2, .9, k) * .85 + this.slipK * .8 : 0, 6, dt); F.auraMat.uniforms.uPuff.value = .02 + k * .05 + this.slipK * .03; F.aura.visible = F.auraMat.uniforms.uK.value > .03; }
    U.uHero.value.set(p.x, p.y + 1.1, p.z, this.vis ? .12 + pw * 2.6 * (.85 + Math.random() * .3) : 0);
    if (this.vis) { const tk = clamp((this.speed - 14) / 110) + this.slipK * .5; F.trails(dt, Math.min(1.2, tk), SAVE.wear.trail); if (k > .1 || this.slip) F.crackle(clamp(k * 1.2 + this.slipK * .5)); const ev = this.speed * dt;
      if (this.speed > 14 && st !== 'air') { v.copy(p); if (Math.random() < ev * .22) F.sparks(v, 3 + k * 8, 4 + k * 9, undefined, { vx: this.vel.x * .3, vz: this.vel.z * .3, up: 2 }); if (Math.abs(this.drift) > .4 || this.skid > 0 || this.slideT > 0) { F.sparks(v, 7, 11, undefined, { vx: this.vel.x * .5, vz: this.vel.z * .5, up: 3, size: .045 }); if (Math.random() < .5) { R.joint(Math.random() < .5 ? 'footL' : 'footR', w); n3.set(w.x + rand(-2.5, 2.5), p.y + .05, w.z + rand(-2.5, 2.5)); F.arc(w, n3, { d: .12, w: .04 }); } } }
      if (this.surf === 'water' && st === 'ground' && this.speed > 14) { v.copy(p); F.spray(v, this.vel.x, this.vel.z, .5 + k); } if (this.surf === 'water' && st === 'ground' && this.speed < 14 && Math.random() < .1) { v.copy(p).setY(WATER); F.puff(v, 1, 1, [.8, .9, 1], { size: .5 }); } } this.skid = Math.max(0, (this.skid || 0) - dt);
    const cn = F.cone; cn.visible = this.boomT > 0 || this.mach > 1 && this.sf > .97; if (cn.visible) { cn.position.copy(p).setY(p.y + 1); v.copy(this.vel).normalize(); cn.quaternion.setFromUnitVectors(rt.set(0, 0, 1), v); cn.material.uniforms.uK.value = this.boomT > 0 ? clamp(this.boomT) * .8 : .14; }
    if (this.speed > 45 && this.vis) { v.copy(this.vel).normalize(); F.wind(G.camera.position, v, clamp((this.speed - 40) / 110)); }
    const uq = U.uQuake.value; if (uq.w > 0) { uq.z += dt * 38; uq.w = Math.max(0, uq.w - dt * 2.4); }
  }
}
