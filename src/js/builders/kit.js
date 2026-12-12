import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU } from '../util.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();

export function mat4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

// Collects geometry by material key and merges it into a handful of meshes.
export class Bucket {
  constructor() { this.map = new Map(); }
  add(key, geo, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.morphAttributes = {};
    g.clearGroups();
    if (matrix) g.applyMatrix4(matrix);
    if (!this.map.has(key)) this.map.set(key, []);
    this.map.get(key).push(g);
    return g;
  }
  merge(other, matrix) {
    for (const [k, list] of other.map) for (const g of list) this.add(k, g, matrix);
  }
  build(resolve, { cast = true, receive = true } = {}) {
    const group = new THREE.Group();
    for (const [key, list] of this.map) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      if (!merged) { console.warn('merge failed for', key); continue; }
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, resolve(key));
      mesh.castShadow = cast && !key.startsWith('noshadow');
      mesh.receiveShadow = receive;
      mesh.name = key;
      group.add(mesh);
    }
    return group;
  }
}

class PolyCurve extends THREE.Curve {
  constructor(points, closed = false) {
    super();
    this.pts = closed ? [...points, points[0]] : points;
    const L = [0];
    for (let i = 1; i < this.pts.length; i++) L.push(L[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.L = L; this.total = L[L.length - 1] || 1;
  }
  getPoint(t, out = new THREE.Vector3()) {
    const d = t * this.total;
    let i = 1;
    while (i < this.L.length - 1 && this.L[i] < d) i++;
    const a = this.pts[i - 1], b = this.pts[i], seg = this.L[i] - this.L[i - 1] || 1;
    return out.copy(a).lerp(b, (d - this.L[i - 1]) / seg);
  }
}

export function tube(points, r, { closed = false, smooth = true, radial = 6, perUnit = 5 } = {}) {
  const curve = smooth && points.length > 2
    ? new THREE.CatmullRomCurve3(points, closed, 'centripetal')
    : new PolyCurve(points, closed);
  const len = curve.getLength ? curve.getLength() : 1;
  const segs = Math.max(4, Math.ceil(len * perUnit));
  return new THREE.TubeGeometry(curve, segs, r, radial, closed);
}

// A piped line of royal icing with optional drips hanging off it.
export function icingLine(b, points, r, { key = 'icing', closed = false, smooth = true, caps = true } = {}) {
  b.add(key, tube(points, r, { closed, smooth }));
  if (caps && !closed) {
    const s = new THREE.SphereGeometry(r * 1.05, 8, 6);
    b.add(key, s, mat4(points[0].x, points[0].y, points[0].z));
    const l = points[points.length - 1];
    b.add(key, s, mat4(l.x, l.y, l.z));
  }
}
export function drips(b, a, c, R, { density = 0.55, r = 0.07, maxLen = 0.45, step = 0.32, key = 'icing' } = {}) {
  const len = a.distanceTo(c);
  const n = Math.floor(len / step);
  for (let i = 1; i < n; i++) {
    if (R() > density) continue;
    const t = i / n;
    const p = new THREE.Vector3().lerpVectors(a, c, t);
    const L = 0.08 + R() * maxLen;
    const g = new THREE.CapsuleGeometry(r * (0.75 + R() * 0.4), L, 3, 6);
    b.add(key, g, mat4(p.x, p.y - L / 2, p.z));
  }
}
export function scallop(a, c, size, depth, up = new THREE.Vector3(0, -1, 0)) {
  const pts = [];
  const len = a.distanceTo(c), n = Math.max(2, Math.round(len / size));
  for (let i = 0; i <= n * 6; i++) {
    const t = i / (n * 6);
    const p = new THREE.Vector3().lerpVectors(a, c, t);
    const k = Math.abs(Math.sin(t * n * Math.PI));
    p.addScaledVector(up, k * depth);
    pts.push(p);
  }
  return pts;
}

const gumdropGeo = (() => {
  const pts = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * 1, Math.sin(a) * 1.05 + 0.25)); }
  pts.unshift(new THREE.Vector2(1, 0)); pts.unshift(new THREE.Vector2(0.0, 0));
  return new THREE.LatheGeometry(pts.reverse().map(v => v), 12);
})();
export function gumdrop(b, x, y, z, r, key) { b.add(key, gumdropGeo, mat4(x, y, z, 0, 0, 0, r, r, r)); }

export function candyCane(b, x, y, z, h, ry = 0, r = 0.09) {
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h * 0.8, 0)];
  const hr = h * 0.14;
  for (let i = 0; i <= 8; i++) { const a = Math.PI - (i / 8) * Math.PI; pts.push(new THREE.Vector3(hr + Math.cos(a) * hr, h * 0.8 + Math.sin(a) * hr, 0)); }
  pts.push(new THREE.Vector3(hr * 2, h * 0.8 - hr * 0.6, 0));
  b.add('stripe', tube(pts, r, { smooth: true, radial: 8, perUnit: 8 }), mat4(x, y, z, 0, ry));
}

export function wreath(b, m, r = 0.42) {
  const t = new THREE.TorusGeometry(r, r * 0.32, 8, 20);
  b.add('glaze.darkgreen', t, m);
  const s = new THREE.SphereGeometry(r * 0.12, 6, 5);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    const mm = m.clone().multiply(mat4(Math.cos(a) * r, Math.sin(a) * r, r * 0.25));
    b.add('glaze.red', s, mm);
  }
  const bow = new THREE.SphereGeometry(r * 0.22, 8, 6);
  b.add('glaze.red', bow, m.clone().multiply(mat4(-r * 0.22, -r, r * 0.2, 0, 0, 0.6, 1.3, 0.8, 0.6)));
  b.add('glaze.red', bow, m.clone().multiply(mat4(r * 0.22, -r, r * 0.2, 0, 0, -0.6, 1.3, 0.8, 0.6)));
}

export function snowDrift(b, x, y, z, sx, sy, sz, ry = 0) {
  b.add('snow', new THREE.SphereGeometry(1, 12, 8, 0, TAU, 0, Math.PI / 2), mat4(x, y - 0.02, z, 0, ry, 0, sx, sy, sz));
}

export function roundedBoxGeo(w, h, d, r = 0.1, seg = 2) {
  const shape = new THREE.Shape();
  const x = -w / 2 + r, y = -h / 2 + r, ww = w - 2 * r, hh = h - 2 * r;
  shape.moveTo(x, y - r);
  shape.lineTo(x + ww, y - r); shape.absarc(x + ww, y, r, -Math.PI / 2, 0);
  shape.lineTo(x + ww + r, y + hh); shape.absarc(x + ww, y + hh, r, 0, Math.PI / 2);
  shape.lineTo(x, y + hh + r); shape.absarc(x, y + hh, r, Math.PI / 2, Math.PI);
  shape.lineTo(x - r, y); shape.absarc(x, y, r, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, d - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.98, bevelSegments: seg, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * r) / 2);
  return g;
}

export function starShape(points, outer, inner, rot = 0) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer, a = rot + (i / (points * 2)) * TAU + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  s.closePath();
  return s;
}
