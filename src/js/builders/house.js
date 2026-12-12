import * as THREE from 'three';
import { Bucket, mat4, icingLine, drips, scallop, gumdrop, candyCane, wreath, snowDrift, roundedBoxGeo } from './kit.js';
import { rng, TAU } from '../util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Builds one gingerbread house in local space (front door faces +z) into a bucket.
// Returns metadata in local space: windows, chimney top, door, footprint.
export function buildHouse(spec, seed, { far = false } = {}) {
  const b = new Bucket();
  const R = rng(seed);
  const { w, d, h, rh } = spec;
  const body = 'ginger' + (spec.body ?? 0);
  const T = 0.16; // bevel
  // walls with gables: one extruded cookie slab profile
  const prof = new THREE.Shape();
  prof.moveTo(-w / 2, 0); prof.lineTo(w / 2, 0); prof.lineTo(w / 2, h); prof.lineTo(0, h + rh); prof.lineTo(-w / 2, h); prof.closePath();
  const walls = new THREE.ExtrudeGeometry(prof, { depth: d - 2 * T, bevelEnabled: true, bevelThickness: T, bevelSize: T * 0.8, bevelSegments: 2, curveSegments: 2 });
  walls.translate(0, 0, -(d - 2 * T) / 2);
  b.add(body, walls);
  const fz = d / 2 + 0.02; // front surface

  // roof slabs
  const ang = Math.atan2(rh, w / 2);
  const over = 0.55, th = far ? 0.3 : 0.34;
  const L = Math.hypot(w / 2, rh) + over;
  const roofKey = spec.roof === 'snow' ? 'snow' : 'roof.' + spec.roof;
  const roofD = d + 0.9;
  for (const side of [-1, 1]) {
    const ux = side * Math.cos(ang), uy = -Math.sin(ang);
    const nx = side * Math.sin(ang), ny = Math.cos(ang);
    const Ay = h + rh;
    const cx = ux * L / 2 + nx * th / 2, cy = Ay + uy * L / 2 + ny * th / 2;
    const g = spec.roof === 'snow' ? roundedBoxGeo(L, th + 0.14, roofD, 0.16) : new THREE.BoxGeometry(L, th, roofD);
    b.add(roofKey, g, mat4(cx, cy, 0, 0, 0, -side * ang));
    if (spec.roof !== 'snow') {
      // snow blanket on the upper part of each slope
      const sl = L * 0.58;
      const sx = ux * sl / 2 + nx * (th + 0.08), sy = Ay + uy * sl / 2 + ny * (th + 0.08);
      b.add('snow', roundedBoxGeo(sl, 0.24, roofD + 0.06, 0.11), mat4(sx, sy, 0, 0, 0, -side * ang));
    }
    if (!far) {
      const ex = ux * L + nx * th * 0.3, ey = Ay + uy * L + ny * th * 0.3;
      const a = V(ex, ey, -roofD / 2), c = V(ex, ey, roofD / 2);
      icingLine(b, [a, c], 0.11, { smooth: false });
      drips(b, a, c, R, { density: spec.roof === 'snow' ? 0.75 : 0.55, maxLen: spec.roof === 'snow' ? 0.7 : 0.4, r: 0.08 });
      for (const zz of [roofD / 2 + 0.02, -roofD / 2 - 0.02]) {
        icingLine(b, [V(ex, ey, zz), V(nx * th, Ay + ny * th, zz)], 0.1, { smooth: false });
      }
    }
  }
  // ridge
  const ridgeY = h + rh + th * 0.9;
  if (!far) {
    icingLine(b, [V(0, ridgeY, -roofD / 2), V(0, ridgeY, roofD / 2)], 0.17, { smooth: false });
    const gcols = ['glaze.red', 'glaze.mint', 'glaze.yellow', 'glaze.pink'];
    const n = Math.max(3, Math.round(roofD / 1.6));
    for (let i = 0; i < n; i++) gumdrop(b, 0, ridgeY + 0.05, -roofD / 2 + 0.6 + (i / (n - 1)) * (roofD - 1.2), 0.28, gcols[(i + seed) % 4]);
  }
  // chimney on the +x slope, toward the back
  const chX = w * 0.26, chZ = -d * 0.18;
  const slopeY = h + rh * (1 - chX / (w / 2));
  const chH = rh * 0.55 + 1.1;
  b.add('gingerDark', new THREE.BoxGeometry(0.95, chH, 0.95), mat4(chX, slopeY + chH / 2 - 0.3, chZ));
  b.add('snow', roundedBoxGeo(1.25, 0.3, 1.25, 0.12), mat4(chX, slopeY + chH - 0.2, chZ));
  if (!far) icingLine(b, [V(chX - 0.5, slopeY + chH - 0.55, chZ + 0.5), V(chX + 0.5, slopeY + chH - 0.55, chZ + 0.5)], 0.06, { smooth: false });
  const chimney = V(chX, slopeY + chH + 0.05, chZ);

  const windows = [];
  const addWin = (x, y, z, ry, ww, hh, round = false) => {
    const m = mat4(x, y, z, 0, ry);
    windows.push({ m, w: ww, h: hh });
    if (far) return;
    // icing frame + mullions
    const fr = 0.07;
    const loc = (px, py) => V(px, py, 0).applyMatrix4(m);
    if (round) {
      const pts = []; for (let i = 0; i <= 20; i++) { const a = (i / 20) * TAU; pts.push(loc(Math.cos(a) * ww / 2, Math.sin(a) * hh / 2)); }
      icingLine(b, pts, fr, { closed: true });
    } else {
      icingLine(b, [loc(-ww / 2, -hh / 2), loc(ww / 2, -hh / 2), loc(ww / 2, hh / 2), loc(-ww / 2, hh / 2)], fr, { closed: true, smooth: false });
      icingLine(b, [loc(0, -hh / 2), loc(0, hh / 2)], fr * 0.7, { smooth: false, caps: false });
      icingLine(b, [loc(-ww / 2, hh * 0.08), loc(ww / 2, hh * 0.08)], fr * 0.7, { smooth: false, caps: false });
      const sill = new THREE.BoxGeometry(ww + 0.35, 0.14, 0.32);
      b.add('snow', sill, m.clone().multiply(mat4(0, -hh / 2 - 0.08, 0.12)));
      drips(b, loc(-ww / 2 - 0.1, -hh / 2 - 0.12).add(V(0, 0, 0)), loc(ww / 2 + 0.1, -hh / 2 - 0.12), R, { density: 0.5, maxLen: 0.2, r: 0.05, step: 0.22 });
    }
  };

  // front: door + windows
  const doorW = 1.25, doorH = 2.1;
  const doorX = w > 7.2 ? -w * 0.18 : 0;
  {
    const ds = new THREE.Shape();
    ds.moveTo(-doorW / 2, 0); ds.lineTo(doorW / 2, 0); ds.lineTo(doorW / 2, doorH - doorW / 2);
    ds.absarc(0, doorH - doorW / 2, doorW / 2, 0, Math.PI, false); ds.lineTo(-doorW / 2, 0);
    const dg = new THREE.ExtrudeGeometry(ds, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
    b.add('door.' + (spec.door || 'red'), dg, mat4(doorX, 0.02, fz - 0.04));
    if (!far) {
      const pts = [V(-doorW / 2 - 0.08, 0.05, 0), V(-doorW / 2 - 0.08, doorH - doorW / 2, 0)];
      for (let i = 1; i < 12; i++) { const a = Math.PI - (i / 12) * Math.PI; pts.push(V(Math.cos(a) * (doorW / 2 + 0.08), doorH - doorW / 2 + Math.sin(a) * (doorW / 2 + 0.08), 0)); }
      pts.push(V(doorW / 2 + 0.08, doorH - doorW / 2, 0), V(doorW / 2 + 0.08, 0.05, 0));
      icingLine(b, pts.map(p => p.add(V(doorX, 0, fz + 0.12))), 0.08, { smooth: false });
      b.add('gold', new THREE.SphereGeometry(0.07, 8, 6), mat4(doorX + doorW * 0.3, 1.0, fz + 0.16));
      wreath(b, mat4(doorX, doorH - 0.55, fz + 0.18), 0.3);
      candyCane(b, doorX - doorW / 2 - 0.45, 0, fz + 0.35, 1.3, Math.PI);
      candyCane(b, doorX + doorW / 2 + 0.45, 0, fz + 0.35, 1.3, 0);
      b.add('snow', roundedBoxGeo(doorW + 0.9, 0.22, 0.9, 0.1), mat4(doorX, 0.08, fz + 0.45));
    }
  }
  const winY = Math.min(h * 0.55, 2.4);
  const fwx = doorX === 0 ? [-w * 0.3, w * 0.3] : [w * 0.2];
  for (const x of fwx) addWin(x, winY + 0.1, fz + 0.06, 0, 1.15, 1.3);
  if (spec.tall || h > 5) for (const x of [-w * 0.24, w * 0.24]) addWin(x, h - 1.0, fz + 0.06, 0, 1.0, 1.05);
  addWin(0, h + rh * 0.36, fz + 0.06, 0, 0.95, 0.95, true);
  // sides
  for (const side of [-1, 1]) {
    const sx = side * (w / 2 + 0.17);
    const n = d > 6.2 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? 0 : (i ? -d * 0.22 : d * 0.22);
      addWin(sx, winY + 0.1, z, side * Math.PI / 2, 1.05, 1.25);
    }
  }
  if (!far) {
    // front gable band of icing, corner seams, scallop over the wall
    icingLine(b, scallop(V(-w / 2 + 0.1, h - 0.05, fz + 0.1), V(w / 2 - 0.1, h - 0.05, fz + 0.1), 0.62, 0.22), 0.07, { smooth: true });
    for (const sx of [-1, 1]) for (const zz of [fz - 0.02, -fz + 0.02]) icingLine(b, [V(sx * (w / 2 + 0.1), 0.15, zz), V(sx * (w / 2 + 0.1), h - 0.1, zz)], 0.085, { smooth: false });
    // base dots
    for (let x = -w / 2 + 0.4; x < w / 2 - 0.3; x += 0.42) {
      if (Math.abs(x - doorX) < doorW / 2 + 0.6) continue;
      b.add('icing', new THREE.SphereGeometry(0.075, 6, 5), mat4(x, 0.5, fz + 0.1));
    }
    // gumdrop shrubs and snow drifts
    const shrubCols = ['glaze.green', 'glaze.darkgreen'];
    for (const side of [-1, 1]) {
      gumdrop(b, side * (w / 2 + 0.55), 0, fz - 0.6, 0.48, shrubCols[(seed + side + 2) % 2]);
      snowDrift(b, side * (w / 2 + 0.2), 0, -d * 0.1, 0.8, 0.45, d * 0.45);
    }
    snowDrift(b, 0, 0, -d / 2 - 0.25, w * 0.5, 0.5, 0.7);
    snowDrift(b, doorX === 0 ? w * 0.33 : -w * 0.33 + (doorX < 0 ? w * 0.5 : 0), 0, fz + 0.25, w * 0.18, 0.35, 0.5);
  }
  return {
    bucket: b,
    windows,
    chimney,
    door: V(doorX, 0, fz + 0.6),
    half: { x: w / 2 + 0.5, z: d / 2 + 0.5 },
    height: h + rh,
  };
}
