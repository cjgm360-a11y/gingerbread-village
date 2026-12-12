import * as THREE from 'three';
import { groundHeight } from './terrain.js';
import { clamp, damp, dampAngle, easeInOut, lerp } from './util.js';
import { TREE } from './layout.js';

const V = () => new THREE.Vector3();
const TREE_CLEAR = 11;
// The follow camera swings behind the sled, which near the plaza can put it inside the tree.
function clearTree(p) {
  const dx = p.x - TREE.x, dz = p.z - TREE.z, d = Math.hypot(dx, dz);
  if (d >= TREE_CLEAR) return;
  const k = TREE_CLEAR / Math.max(d, 0.01);
  p.x = TREE.x + dx * k; p.z = TREE.z + dz * k;
  p.y = Math.max(p.y, groundHeight(p.x, p.z) + 6);
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'follow';
    this.yaw = 0; this.yawOff = 0; this.pitch = 0.3; this.pitchOff = 0;
    this.dist = 10; this.zoom = 1;
    this.pos = V(); this.look = V();
    this.idleDrag = 0;
    this.shake = 0;
    this.fovBase = 52;
    this.shot = null;
    this.orbitT = 0;
  }
  drag(dx, dy) { this.yawOff -= dx * 0.006; this.pitchOff = clamp(this.pitchOff + dy * 0.004, -0.22, 0.75); this.idleDrag = 0; }
  wheel(d) { this.zoom = clamp(this.zoom * (1 + d * 0.001), 0.55, 2.2); }
  snapBehind(sled) {
    this.yaw = sled.heading + Math.PI; this.yawOff = 0; this.pitchOff = 0;
    this.computeFollow(sled, 1, true);
  }
  computeFollow(sled, dt, snap = false) {
    const run = sled.mode === 'run';
    const spd = sled.speed;
    const want = sled.heading + Math.PI;
    this.yaw = snap ? want : dampAngle(this.yaw, want, run ? 3.2 : (spd > 2 ? 2.2 : 0.6), dt);
    this.idleDrag += dt;
    if (this.idleDrag > 2.5 && spd > 3) { this.yawOff = damp(this.yawOff, 0, 1.2, dt); this.pitchOff = damp(this.pitchOff, 0, 1.2, dt); }
    const portrait = this.camera.aspect < 1;
    const baseDist = (run ? 10.5 + spd * 0.12 : 9 + spd * 0.08) * this.zoom * (portrait ? 1.25 : 1);
    this.dist = snap ? baseDist : damp(this.dist, baseDist, 3, dt);
    const pitch = clamp((run ? 0.34 : 0.32) + this.pitchOff, 0.06, 1.1);
    const y = this.yaw + this.yawOff;
    const fwd = V().set(Math.sin(sled.heading), 0, Math.cos(sled.heading));
    const look = V().copy(sled.pos).add(V().set(0, 1.5, 0)).addScaledVector(fwd, run ? 4 : 2);
    const p = V().set(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch)).multiplyScalar(this.dist).add(look);
    const gh = groundHeight(p.x, p.z) + 1.4;
    if (p.y < gh) p.y = gh;
    clearTree(p);
    // ride over low arches (the start gate banner) instead of through them
    if (this.liftsFn) for (const L of this.liftsFn()) {
      const d = Math.hypot(p.x - L.x, p.z - L.z);
      if (d < L.r && p.y < L.y) p.y = lerp(p.y, L.y, 1 - clamp((d - L.r * 0.35) / (L.r * 0.65), 0, 1));
    }
    if (snap) { this.pos.copy(p); this.look.copy(look); }
    else {
      const k = 1 - Math.exp(-(run ? 7 : 5) * dt);
      this.pos.lerp(p, k); this.look.lerp(look, 1 - Math.exp(-10 * dt));
      const gh2 = groundHeight(this.pos.x, this.pos.z) + 1.2;
      if (this.pos.y < gh2) this.pos.y = gh2;
      clearTree(this.pos);
    }
    const fov = this.fovBase + (this.camera.aspect < 1 ? 14 : 0) + clamp(spd - 8, 0, 26) * (run ? 0.55 : 0.3);
    this.camera.fov = snap ? fov : damp(this.camera.fov, fov, 3, dt);
  }
  // Scripted move from wherever the camera is to (pos, look) over dur seconds.
  moveTo(pos, look, dur = 2, { fov } = {}) {
    this.shot = { p0: this.camera.position.clone(), l0: this.look.clone(), p1: pos.clone(), l1: look.clone(), t: 0, dur, f0: this.camera.fov, f1: fov ?? this.camera.fov };
    this.mode = 'shot';
    return new Promise(res => { this.shot.done = res; });
  }
  // Path through several points: [{p, l, t}] with t = seconds at each key.
  path(keys, { fov } = {}) {
    this.shot = { keys, t: 0, dur: keys[keys.length - 1].t, f0: this.camera.fov, f1: fov ?? this.camera.fov, path: true };
    this.mode = 'shot';
    return new Promise(res => { this.shot.done = res; });
  }
  orbit(center, radius, height, speed = 0.05) { this.mode = 'orbit'; this.orbitC = center.clone(); this.orbitR = radius; this.orbitH = height; this.orbitS = speed; }
  update(dt, sled) {
    const cam = this.camera;
    if (this.mode === 'follow' && sled) {
      this.computeFollow(sled, dt);
      cam.position.copy(this.pos);
    } else if (this.mode === 'shot' && this.shot) {
      const s = this.shot;
      s.t += dt;
      const k = clamp(s.t / s.dur, 0, 1);
      if (s.path) {
        const keys = s.keys;
        let i = 0; while (i < keys.length - 2 && s.t > keys[i + 1].t) i++;
        const a = keys[i], b = keys[i + 1];
        const u = easeInOut(clamp((s.t - a.t) / Math.max(0.001, b.t - a.t), 0, 1));
        cam.position.lerpVectors(a.p, b.p, u);
        this.look.lerpVectors(a.l, b.l, u);
      } else {
        const u = easeInOut(k);
        cam.position.lerpVectors(s.p0, s.p1, u);
        this.look.lerpVectors(s.l0, s.l1, u);
      }
      cam.fov = lerp(s.f0, s.f1, easeInOut(k));
      this.pos.copy(cam.position);
      if (k >= 1) { const d = s.done; this.shot = null; this.mode = 'hold'; d && d(); }
    } else if (this.mode === 'orbit') {
      this.orbitT += dt * this.orbitS;
      cam.position.set(this.orbitC.x + Math.sin(this.orbitT) * this.orbitR, this.orbitH, this.orbitC.z + Math.cos(this.orbitT) * this.orbitR);
      this.look.copy(this.orbitC);
      this.pos.copy(cam.position);
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      const a = this.shake * this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * a; cam.position.y += (Math.random() - 0.5) * a; cam.position.z += (Math.random() - 0.5) * a;
    }
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();
  }
}
