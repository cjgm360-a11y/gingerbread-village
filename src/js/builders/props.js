import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Bucket, mat4, icingLine, tube, roundedBoxGeo } from './kit.js';
import { terrainHeight } from '../terrain.js';
import { TAU, lerp } from '../util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function colored(geo, hex, m) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone());
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(hex);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

export function pineGeometry() {
  const parts = [colored(new THREE.CylinderGeometry(0.22, 0.3, 1.4, 6), '#5a3520', mat4(0, 0.7, 0))];
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const r = lerp(2.0, 0.75, i / (tiers - 1)), h = lerp(2.2, 1.6, i / (tiers - 1)), y = 1.1 + i * 1.05;
    parts.push(colored(new THREE.ConeGeometry(r, h, 9), i % 2 ? '#2b6b4f' : '#245c45', mat4(0, y + h / 2, 0, 0, i * 0.4)));
    parts.push(colored(new THREE.ConeGeometry(r * 0.62, h * 0.5, 9, 1, true), '#f2f6ff', mat4(0, y + h * 0.78, 0, 0, i * 0.4)));
    parts.push(colored(new THREE.TorusGeometry(r * 0.92, 0.1, 4, 9), '#f2f6ff', mat4(0, y + 0.06, 0, Math.PI / 2, 0, 0, 1, 1, 0.5)));
  }
  return mergeGeometries(parts);
}

export function lampParts() {
  const pole = tube([V(0, 0, 0), V(0, 3.3, 0), V(0.25, 3.75, 0), V(0.65, 3.85, 0), V(0.95, 3.6, 0)], 0.1, { smooth: true, radial: 8, perUnit: 6 });
  const head = mergeGeometries([
    roundedBoxGeo(0.62, 0.12, 0.62, 0.04).toNonIndexed(),
    new THREE.ConeGeometry(0.46, 0.32, 4).toNonIndexed().rotateY(Math.PI / 4).translate(0, 0.2, 0),
  ].map(g => { g.deleteAttribute('uv'); return g; }));
  head.translate(0, 0.38, 0);
  const base = roundedBoxGeo(0.62, 0.12, 0.62, 0.04).toNonIndexed(); base.deleteAttribute('uv'); base.translate(0, -0.38, 0);
  const frame = mergeGeometries([head, base]);
  const glass = new THREE.BoxGeometry(0.46, 0.66, 0.46);
  const snowCap = new THREE.SphereGeometry(0.42, 10, 6, 0, TAU, 0, Math.PI / 2); snowCap.scale(1, 0.4, 1); snowCap.translate(0, 0.5, 0);
  return { pole, frame, glass, snowCap, headOffset: V(0.95, 3.05, 0) };
}

export function buildSnowman(mats, scarf = '#d8433f') {
  const g = new THREE.Group();
  const snow = mats.snow;
  const add = (geo, mat, x, y, z, s = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.setScalar(s); m.castShadow = true; g.add(m); return m; };
  const sph = new THREE.SphereGeometry(1, 18, 14);
  add(sph, snow, 0, 0.75, 0, 0.85);
  add(sph, snow, 0, 1.85, 0, 0.62);
  add(sph, snow, 0, 2.7, 0, 0.45);
  const eye = new THREE.SphereGeometry(0.06, 6, 5);
  add(eye, mats.coal, -0.15, 2.8, 0.4); add(eye, mats.coal, 0.15, 2.8, 0.4);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 8), mats.carrot); nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.7, 0.62); g.add(nose);
  for (let i = 0; i < 3; i++) add(eye, mats.coal, 0, 1.6 + i * 0.25, 0.6 - Math.abs(i - 1) * 0.03);
  const scarfMat = new THREE.MeshStandardMaterial({ color: scarf, roughness: 0.8 });
  const sc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.11, 6, 16), scarfMat); sc.rotation.x = Math.PI / 2; sc.position.y = 2.33; g.add(sc);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.08), scarfMat); tail.position.set(0.3, 2.0, 0.38); tail.rotation.z = 0.25; g.add(tail);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.45, 12), mats.coal); hat.position.set(0, 3.2, 0); g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 14), mats.coal); brim.position.set(0, 2.99, 0); g.add(brim);
  const arm = tube([V(0, 0, 0), V(0.5, 0.3, 0), V(0.9, 0.42, 0)], 0.04, { smooth: true });
  const a1 = new THREE.Mesh(arm, mats.gingerDark); a1.position.set(0.5, 1.95, 0); g.add(a1);
  const a2 = new THREE.Mesh(arm, mats.gingerDark); a2.position.set(-0.5, 1.95, 0); a2.rotation.y = Math.PI; g.add(a2);
  return g;
}

// A kicker of packed snow with a candy-striped lip, sampled from the analytic ramp shape.
export function rampGeometry(r) {
  const NA = 12, NB = 7;
  const pos = [], idx = [];
  const P = (a, b, top) => {
    const x = r.ox + r.tx * a + r.nx * b, z = r.oz + r.tz * a + r.nz * b;
    const base = terrainHeight(x, z);
    const h = top ? r.H * Math.pow(a / r.L, 1.6) : 0;
    return [x, base + h + (top ? 0.02 : -0.2), z];
  };
  // top surface
  for (let i = 0; i <= NA; i++) for (let j = 0; j <= NB; j++) pos.push(...P((i / NA) * r.L, (j / NB - 0.5) * r.W, true));
  for (let i = 0; i < NA; i++) for (let j = 0; j < NB; j++) {
    const a = i * (NB + 1) + j, b = a + NB + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  // front lip and the two sides
  const addQuadStrip = (top, bottom) => {
    const start = pos.length / 3;
    top.forEach(p => pos.push(...p)); bottom.forEach(p => pos.push(...p));
    const n = top.length;
    for (let k = 0; k < n - 1; k++) idx.push(start + k, start + n + k, start + k + 1, start + k + 1, start + n + k, start + n + k + 1);
  };
  const lipT = [], lipB = [];
  for (let j = 0; j <= NB; j++) { lipT.push(P(r.L, (j / NB - 0.5) * r.W, true)); lipB.push(P(r.L, (j / NB - 0.5) * r.W, false)); }
  addQuadStrip(lipB, lipT);
  for (const side of [-0.5, 0.5]) {
    const t = [], bb = [];
    for (let i = 0; i <= NA; i++) { t.push(P((i / NA) * r.L, side * r.W, true)); bb.push(P((i / NA) * r.L, side * r.W, false)); }
    side < 0 ? addQuadStrip(bb, t) : addQuadStrip(t, bb);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  const lip = [];
  for (let j = 0; j <= NB; j++) { const p = P(r.L, (j / NB - 0.5) * r.W, true); lip.push(V(p[0], p[1] + 0.04, p[2])); }
  return { geo: g, lip };
}

export function buildGate(f, half = 3.7) {
  const b = new Bucket();
  const L = V(f.x - f.nx * half, f.y, f.z - f.nz * half), Rr = V(f.x + f.nx * half, f.y, f.z + f.nz * half);
  const H = 4.4;
  b.add('stripe', tube([L, V(L.x, L.y + H, L.z)], 0.16, { smooth: false }));
  b.add('stripe', tube([Rr, V(Rr.x, Rr.y + H, Rr.z)], 0.16, { smooth: false }));
  const arc = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; const p = V(lerp(L.x, Rr.x, t), f.y + H + Math.sin(t * Math.PI) * 1.2, lerp(L.z, Rr.z, t)); arc.push(p); }
  icingLine(b, arc, 0.13);
  b.add('glaze.darkgreen', new THREE.SphereGeometry(0.3, 8, 6), mat4(L.x, L.y + H, L.z));
  b.add('glaze.darkgreen', new THREE.SphereGeometry(0.3, 8, 6), mat4(Rr.x, Rr.y + H, Rr.z));
  const lanternPos = V(f.x, f.y + H + 0.45, f.z);
  b.add('gold', new THREE.CylinderGeometry(0.03, 0.03, 0.7, 4), mat4(lanternPos.x, lanternPos.y + 0.75, lanternPos.z));
  b.add('gold', new THREE.CylinderGeometry(0.34, 0.4, 0.14, 10), mat4(lanternPos.x, lanternPos.y + 0.45, lanternPos.z));
  b.add('gold', new THREE.CylinderGeometry(0.4, 0.34, 0.14, 10), mat4(lanternPos.x, lanternPos.y - 0.45, lanternPos.z));
  return { bucket: b, lanternPos };
}
