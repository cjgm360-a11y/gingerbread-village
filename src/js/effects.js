import * as THREE from 'three';
import { TREE } from './layout.js';
import { TAU } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PALETTES = [
  [[1, 0.75, 0.35], [1, 0.95, 0.7]], [[1, 0.35, 0.3], [1, 0.8, 0.6]], [[0.45, 1, 0.75], [0.9, 1, 0.9]],
  [[1, 0.55, 0.85], [1, 0.9, 1]], [[0.55, 0.7, 1], [0.9, 0.95, 1]],
];
const BELL_NOTES = [60, 62, 64, 67, 72];
export const TUNES = {
  jingle: [[2, 0], [2, 0.3], [2, 0.6], [2, 1.2], [2, 1.5], [2, 1.8], [2, 2.4], [3, 2.7], [0, 3.0], [1, 3.45], [2, 3.6]],
  midnight: [[4, 0], [3, 0.5], [2, 1.0], [0, 1.5], [0, 2.6], [2, 3.1], [3, 3.6], [4, 4.1], [0, 5.2], [1, 5.2], [2, 5.2], [3, 5.2], [4, 5.2]],
};

// Fireworks, sky lanterns, shooting stars and the tower carillon.
export class Effects {
  constructor(G) {
    this.G = G;
    this.rockets = []; this.events = []; this.t = 0;
    const glow = G.world.fx.glow;
    this.lanternPool = Array.from({ length: 48 }, () => ({ g: glow.add(V(0, -100, 0), '#ffb35c', 1.6, 0), on: false }));
    this.rocketGlows = Array.from({ length: 10 }, () => glow.add(V(0, -100, 0), '#fff1c8', 1.4, 0));
  }
  at(delay, fn) { this.events.push({ t: this.t + delay, fn }); }
  firework(x, z, h = 38 + Math.random() * 18) {
    const gi = this.rocketGlows.find(g => !this.rockets.some(r => r.gi === g));
    if (gi === undefined) return;
    const y0 = 1;
    this.rockets.push({ p: V(x, y0, z), v: V((Math.random() - 0.5) * 3, h * 0.95, (Math.random() - 0.5) * 3), fuse: 0.95 + Math.random() * 0.2, gi, pal: PALETTES[(Math.random() * PALETTES.length) | 0] });
    this.G.audio.play('whoosh');
  }
  burstAt(p, pal, big = 1) {
    const S = this.G.world.fx.sparks;
    const n = Math.round(160 * big), sp = 15 * big;
    const ring = Math.random() < 0.3;
    for (let i = 0; i < n; i++) {
      let dx, dy, dz;
      if (ring) { const a = (i / n) * TAU; dx = Math.cos(a); dy = Math.sin(a) * 0.3; dz = Math.sin(a); }
      else { const u = Math.random() * 2 - 1, a = Math.random() * TAU, r = Math.sqrt(1 - u * u); dx = r * Math.cos(a); dy = u; dz = r * Math.sin(a); }
      const v = sp * (0.75 + Math.random() * 0.25);
      const c = pal[i % 2];
      S.emit(p.x, p.y, p.z, dx * v, dy * v, dz * v, { color: c.map(x => x * 3), size: 0.9 + Math.random() * 0.6, life: 1.6 + Math.random() * 0.9, drag: 1.3, gravity: -3.2 });
    }
    this.G.audio.play('firework', { v: big });
    this.G.world.extraFlash = Math.max(this.G.world.extraFlash || 0, 0.6 * big);
  }
  show(duration = 16, center = TREE, rate = 0.9) {
    for (let t = 0; t < duration; t += rate * (0.6 + Math.random() * 0.8)) {
      this.at(t, () => this.firework(center.x + (Math.random() - 0.5) * 50, center.z + (Math.random() - 0.5) * 30 - 10));
    }
  }
  skyLanterns(n = 30, center = TREE, spread = 30) {
    let k = 0;
    for (const L of this.lanternPool) {
      if (L.on || k >= n) continue;
      k++;
      L.on = true;
      L.p = V(center.x + (Math.random() - 0.5) * spread, 1 + Math.random() * 3, center.z + (Math.random() - 0.5) * spread);
      L.v = 1.1 + Math.random() * 0.9; L.ph = Math.random() * TAU; L.life = 0; L.delay = Math.random() * 6;
    }
  }
  shootingStars(duration = 40) {
    for (let t = 0.5; t < duration; t += 2.5 + Math.random() * 4) this.at(t, () => this.shootingStar());
  }
  shootingStar() {
    const S = this.G.world.fx.sparks;
    const a = Math.random() * TAU;
    const p = V(Math.cos(a) * 160, 120 + Math.random() * 50, Math.sin(a) * 160 - 60);
    const d = V(-Math.cos(a) * 0.6 + (Math.random() - 0.5), -0.35, -Math.sin(a) * 0.6 + (Math.random() - 0.5)).normalize();
    for (let i = 0; i < 40; i++) {
      const q = p.clone().addScaledVector(d, i * 1.8);
      this.at(i * 0.012, () => S.emit(q.x, q.y, q.z, d.x * 4, d.y * 4, d.z * 4, { color: [2.4, 2.4, 2.8], size: 6 - i * 0.1, life: 0.9, drag: 0.5, gravity: 0 }));
    }
  }
  carillon(name = 'jingle', strength = 1) {
    for (const [b, t] of TUNES[name]) this.at(t, () => { this.G.world.ringBell(b, strength); this.G.audio.play('towerbell', { note: BELL_NOTES[b], v: 0.3 * strength }); });
  }
  update(dt) {
    this.t += dt;
    for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].t <= this.t) { const e = this.events[i]; this.events.splice(i, 1); e.fn(); }
    const glow = this.G.world.fx.glow, S = this.G.world.fx.sparks;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.fuse -= dt; r.v.y -= 18 * dt; r.p.addScaledVector(r.v, dt);
      glow.setPos(r.gi, r.p); glow.set(r.gi, 1);
      if (Math.random() < 0.8) S.emit(r.p.x, r.p.y, r.p.z, 0, -2, 0, { color: [2, 1.4, 0.7], size: 0.5, life: 0.5, drag: 2, gravity: -1 });
      if (r.fuse <= 0) { glow.set(r.gi, 0); this.burstAt(r.p, r.pal, 0.8 + Math.random() * 0.5); this.rockets.splice(i, 1); }
    }
    for (const L of this.lanternPool) {
      if (!L.on) continue;
      if (L.delay > 0) { L.delay -= dt; continue; }
      L.life += dt;
      L.p.y += L.v * dt; L.p.x += Math.sin(L.life * 0.4 + L.ph) * 0.6 * dt + 0.5 * dt; L.p.z += Math.cos(L.life * 0.3 + L.ph) * 0.4 * dt;
      const a = Math.min(1, L.life / 2) * (1 - Math.min(1, Math.max(0, (L.p.y - 70) / 30)));
      glow.setPos(L.g, L.p); glow.set(L.g, a * (0.85 + 0.15 * Math.sin(L.life * 5 + L.ph)), 1.8);
      if (L.p.y > 100) { L.on = false; glow.set(L.g, 0); }
    }
  }
}
