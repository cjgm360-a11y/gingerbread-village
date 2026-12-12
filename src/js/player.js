import * as THREE from 'three';
import { groundHeight, groundNormal, onIce, track } from './terrain.js';
import { WORLD, TRACK_HALF } from './layout.js';
import { clamp, damp, dampAngle, wrapAngle, lerp, TAU } from './util.js';

const G = 22;
const tmpN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// Uniform grid over the colliders so each frame only tests nearby ones.
class ColliderGrid {
  constructor(list, cell = 8) {
    this.cell = cell; this.map = new Map();
    for (const c of list) {
      const r = c.type === 'circle' ? c.r : Math.hypot(c.hx, c.hz);
      const x0 = Math.floor((c.x - r) / cell), x1 = Math.floor((c.x + r) / cell), z0 = Math.floor((c.z - r) / cell), z1 = Math.floor((c.z + r) / cell);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i * 4099 + j; if (!this.map.has(k)) this.map.set(k, []); this.map.get(k).push(c); }
    }
  }
  near(x, z) {
    const k = Math.floor(x / this.cell) * 4099 + Math.floor(z / this.cell);
    return this.map.get(k) || [];
  }
}

export class Sled {
  constructor(obj, colliders) {
    this.obj = obj;
    this.grid = new ColliderGrid(colliders);
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0;       // yaw, 0 = +z
    this.vy = 0;
    this.grounded = true;
    this.air = 0;
    this.lean = 0;
    this.pitch = 0; this.roll = 0;
    this.spin = 0; this.spinTotal = 0;
    this.speed = 0;
    this.normal = new THREE.Vector3(0, 1, 0);
    this.squash = 0;
    this.events = [];
    this.mode = 'free';
    this.trackS = 0; this.trackU = 0;
    this.boostT = 0;
    this.stunT = 0;
  }
  place(x, z, heading) {
    this.pos.set(x, groundHeight(x, z), z);
    this.vel.set(0, 0, 0); this.vy = 0; this.heading = heading; this.grounded = true; this.air = 0;
    this.spin = 0; this.lean = 0;
    this.syncObject(1);
  }
  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  // input: { steer -1..1, throttle -1..1, boost bool, jump bool (edge) }
  update(dt, input) {
    const ev = this.events; ev.length = 0;
    const f = this.forward();
    const right = new THREE.Vector3(f.z, 0, -f.x);
    const run = this.mode === 'run';
    const ice = onIce(this.pos.x, this.pos.z);
    let along = this.vel.dot(f), side = this.vel.dot(right);
    // --- steering ---
    const spd = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded) {
      const turnRate = (run ? 1.55 : 2.1) * (0.55 + 0.45 * clamp(1 - spd / 40, 0, 1)) * (along < -0.5 ? -1 : 1);
      this.heading -= input.steer * turnRate * dt * clamp(0.35 + spd / 6, 0, 1.15) + (spd < 0.6 ? input.steer * dt * 1.6 : 0);
      if (run) {
        // gentle assist that keeps the nose pointing down the course
        const fr = track.frame(this.trackS);
        const want = Math.atan2(fr.tx, fr.tz);
        this.heading = dampAngle(this.heading, want, input.steer === 0 ? 1.2 : 0.35, dt);
      }
    } else {
      this.spin += input.steer * dt * 7.5;
      this.spinTotal += Math.abs(input.steer) * dt * 7.5;
    }
    // --- forces on the ground ---
    if (this.grounded) {
      const n = groundNormal(this.pos.x, this.pos.z, tmpN);
      this.normal.lerp(n, 1 - Math.exp(-12 * dt));
      const gx = n.x * G * 0.78, gz = n.z * G * 0.78;
      this.vel.x += gx * dt; this.vel.z += gz * dt;
      f.set(Math.sin(this.heading), 0, Math.cos(this.heading)); right.set(f.z, 0, -f.x);
      along = this.vel.dot(f); side = this.vel.dot(right);
      // runners grip: lateral velocity bleeds away (less on ice -> drift)
      const grip = ice ? 1.6 : (run ? 9 : 7.5);
      side *= Math.exp(-grip * dt);
      // pushing and braking
      const cruise = run ? 0 : (input.boost ? 17 : 11);
      if (input.throttle > 0) { if (along < cruise) along += input.throttle * (input.boost ? 12 : 8) * dt; }
      else if (input.throttle < 0) { along -= (along > 0 ? 16 : 4) * dt * -input.throttle; if (along < -4) along = -4; }
      if (run) {
        const minS = this.stunT > 0 ? 6 : 13;
        if (along < minS) along += 9 * dt;
        if (this.boostT > 0) { along += 16 * dt; this.boostT -= dt; }
        if (input.throttle < 0) along -= 6 * dt;
      }
      // snow drag
      const drag = run ? 0.06 : 0.22;
      along -= along * drag * dt + Math.sign(along) * (ice ? 0.15 : 0.7) * dt * (run ? 0 : 1);
      if (!run && input.throttle === 0 && Math.abs(along) < 0.4 && Math.abs(side) < 0.4) { along *= Math.exp(-4 * dt); }
      const maxV = run ? 34 : 24;
      along = clamp(along, -6, maxV);
      this.vel.set(f.x * along + right.x * side, 0, f.z * along + right.z * side);
      if (input.jump) { this.vy = run ? 7.8 : 7; this.grounded = false; this.air = 0; this.spin = 0; this.spinTotal = 0; ev.push({ type: 'jump' }); }
    } else {
      this.normal.lerp(UP, 1 - Math.exp(-3 * dt));
      this.vel.multiplyScalar(Math.exp(-0.05 * dt));
    }
    if (this.stunT > 0) this.stunT -= dt;
    // --- integrate ---
    const ox = this.pos.x, oz = this.pos.z, oy = this.pos.y;
    let nx = ox + this.vel.x * dt, nz = oz + this.vel.z * dt;
    // run mode: soft walls keep the sled on the course
    if (run) {
      const nr = track.nearest(nx, nz, 20);
      if (nr) {
        this.trackS = Math.max(this.trackS - 4, Math.min(this.trackS + 30, nr.s));
        this.trackU = nr.u;
        const lim = TRACK_HALF + 1.3;
        if (Math.abs(nr.u) > lim) {
          const fr = track.frame(nr.s);
          const push = (Math.abs(nr.u) - lim) * Math.sign(nr.u);
          nx -= fr.nx * push; nz -= fr.nz * push;
          const vn = this.vel.x * fr.nx + this.vel.z * fr.nz;
          if (vn * Math.sign(nr.u) > 0) { this.vel.x -= fr.nx * vn * 1.2; this.vel.z -= fr.nz * vn * 1.2; }
        }
      }
    }
    // collisions
    const hits = this.collide(nx, nz);
    nx = hits.x; nz = hits.z;
    // world edge
    const r = Math.hypot(nx, nz);
    if (r > WORLD.PLAY_R) { nx *= WORLD.PLAY_R / r; nz *= WORLD.PLAY_R / r; const vr = (this.vel.x * nx + this.vel.z * nz) / WORLD.PLAY_R; if (vr > 0) { this.vel.x -= nx / WORLD.PLAY_R * vr * 1.3; this.vel.z -= nz / WORLD.PLAY_R * vr * 1.3; } }
    const gh = groundHeight(nx, nz);
    if (this.grounded) {
      const vyGround = (gh - oy) / Math.max(dt, 1e-4);
      if (this.vyPrev !== undefined && this.vyPrev - vyGround > 4.2 && spd > 7) {
        // the ground fell away faster than we can follow: take off
        this.grounded = false; this.vy = Math.min(this.vyPrev, 11) * 0.95; this.air = 0; this.spin = 0; this.spinTotal = 0;
        this.pos.set(nx, oy + this.vy * dt, nz);
        ev.push({ type: 'launch' });
      } else {
        this.pos.set(nx, gh, nz);
        this.vyPrev = clamp(vyGround, -30, 30);
      }
    } else {
      this.vy -= G * dt;
      this.air += dt;
      let ny = oy + this.vy * dt;
      if (ny <= gh) {
        ny = gh; this.grounded = true;
        const impact = -this.vy;
        this.squash = clamp(impact / 14, 0.15, 0.6);
        const spins = Math.round(this.spin / TAU);
        const clean = Math.abs(wrapAngle(this.spin)) < 0.9;
        ev.push({ type: 'land', impact, air: this.air, spins: clean ? Math.abs(spins) : 0, crash: !clean && Math.abs(this.spin) > 1 });
        this.heading -= clean ? 0 : 0;
        this.spin = 0; this.vyPrev = 0; this.vy = 0;
        if (!clean) { this.vel.multiplyScalar(0.55); this.stunT = 0.8; }
      }
      this.pos.set(nx, ny, nz);
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    // lean into the turn, settle squash
    this.lean = damp(this.lean, input.steer * clamp(this.speed / 14, 0, 1) * 0.32, 8, dt);
    this.squash = damp(this.squash, 0, 7, dt);
    this.syncObject(dt);
    return ev;
  }
  collide(nx, nz) {
    const R0 = 1.15;
    let hit = null;
    for (const c of this.grid.near(nx, nz)) {
      if (c.type === 'circle') {
        const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), m = c.r + R0;
        if (d < m && d > 1e-5) {
          if (c.tag === 'snowman' && c.ref.broken) continue;
          if (!this.grounded && this.pos.y > groundHeight(c.x, c.z) + (c.tag === 'snowman' ? 2.4 : 6)) continue;
          const ux = dx / d, uz = dz / d;
          nx = c.x + ux * m; nz = c.z + uz * m;
          const vn = this.vel.x * ux + this.vel.z * uz;
          if (vn < 0) {
            const soft = c.tag === 'snowman';
            this.vel.x -= ux * vn * (soft ? 1.0 : 1.5); this.vel.z -= uz * vn * (soft ? 1.0 : 1.5);
            if (soft) this.vel.multiplyScalar(0.7);
            hit = { tag: c.tag, ref: c.ref, speed: -vn, c };
          }
        }
      } else {
        const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
        const dx = nx - c.x, dz = nz - c.z;
        let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        const hx = c.hx + R0 * 0.85, hz = c.hz + R0 * 0.85;
        if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
          const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
          let ux, uz;
          if (px < pz) { lx = Math.sign(lx) * hx; ux = Math.sign(lx); uz = 0; } else { lz = Math.sign(lz) * hz; ux = 0; uz = Math.sign(lz); }
          nx = c.x + lx * cs + lz * sn; nz = c.z - lx * sn + lz * cs;
          const wx = ux * cs + uz * sn, wz = -ux * sn + uz * cs;
          const vn = this.vel.x * wx + this.vel.z * wz;
          if (vn < 0) { this.vel.x -= wx * vn * 1.4; this.vel.z -= wz * vn * 1.4; hit = { tag: c.tag, ref: c.ref, speed: -vn, c }; }
        }
      }
    }
    if (hit) this.events.push({ type: 'hit', ...hit });
    return { x: nx, z: nz };
  }
  syncObject(dt) {
    const o = this.obj;
    o.position.copy(this.pos);
    // align to the ground normal, then yaw, lean and air spin
    const q = new THREE.Quaternion().setFromUnitVectors(UP, this.normal);
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, this.heading + this.spin);
    o.quaternion.copy(q).multiply(yaw);
    const body = o.userData.body;
    body.rotation.z = this.lean;
    body.rotation.x = this.grounded ? 0 : clamp(-this.vy * 0.025, -0.35, 0.35);
    body.scale.set(1 + this.squash * 0.25, 1 - this.squash * 0.35, 1 + this.squash * 0.1);
    const rider = o.userData.rider;
    if (rider) rider.rotation.z = -this.lean * 0.9;
  }
  serialize() { return { x: +this.pos.x.toFixed(2), z: +this.pos.z.toFixed(2), heading: +this.heading.toFixed(3) }; }
}
