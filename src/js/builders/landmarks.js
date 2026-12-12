import * as THREE from 'three';
import { Bucket, mat4, icingLine, drips, gumdrop, candyCane, wreath, snowDrift, roundedBoxGeo, starShape } from './kit.js';
import { buildHouse } from './house.js';
import { rng, TAU, lerp } from '../util.js';
import { signTexture } from '../textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- the great tree: stacked star cookies ----------
export function buildTree() {
  const b = new Bucket();
  const R = rng(77);
  const N = 14;
  const bulbs = [], ornaments = [], cookieSlots = [];
  b.add('gingerDark', new THREE.CylinderGeometry(0.75, 0.95, 2.2, 10), mat4(0, 1.1, 0));
  b.add('ginger1', new THREE.CylinderGeometry(7.4, 7.6, 0.45, 40), mat4(0, 0.2, 0));
  icingLine(b, Array.from({ length: 41 }, (_, i) => V(Math.cos(i / 40 * TAU) * 7.45, 0.44, Math.sin(i / 40 * TAU) * 7.45)), 0.12, { smooth: false, caps: false });
  let top = 0;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const outer = lerp(6.3, 1.05, Math.pow(t, 0.92)), inner = outer * 0.72;
    const rot = (i % 2) * (Math.PI / 8) + i * 0.07;
    const y = 1.7 + i * 1.07;
    const sh = starShape(8, outer, inner, rot);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    b.add(i % 2 ? 'glaze.green' : 'glaze.darkgreen', g, mat4(0, y, 0));
    const ty = y + 0.42 + 0.12;
    // sugar-snow piped along the rim of every cookie
    const pts = [];
    for (let k = 0; k < 16; k++) { const r = (k % 2 ? inner : outer) * 0.93, a = rot + (k / 16) * TAU + Math.PI / 2; pts.push(V(Math.cos(a) * r, ty, -Math.sin(a) * r)); }
    icingLine(b, pts, 0.085, { closed: true, smooth: false });
    snowDrift(b, 0, ty, 0, inner * 0.55, 0.16, inner * 0.55, R() * TAU);
    for (let k = 0; k < 8; k++) {
      const a = rot + (k / 8) * TAU + Math.PI / 2;
      bulbs.push(V(Math.cos(a) * outer * 1.0, y + 0.3, -Math.sin(a) * outer * 1.0));
      const a2 = a + Math.PI / 8;
      if (i < N - 2 && (k + i) % 2 === 0) ornaments.push({ p: V(Math.cos(a2) * inner * 1.02, y - 0.25, -Math.sin(a2) * inner * 1.02), c: ['glaze.red', 'glaze.yellow', 'glaze.blue', 'glaze.pink', 'glaze.white'][(k + i * 3) % 5] });
    }
    if (i % 2 === 0 && i >= 2 && i <= 12) {
      const a = -Math.PI / 2 + (cookieSlots.length % 2 ? 0.75 : -0.75) + cookieSlots.length * 0.4;
      cookieSlots.push({ p: V(Math.cos(a) * inner * 1.05, y - 0.35, -Math.sin(a) * inner * 1.05 * -1), ry: Math.atan2(Math.cos(a), Math.sin(a)) });
    }
    top = ty;
  }
  for (const o of ornaments) {
    b.add(o.c, new THREE.SphereGeometry(0.26, 10, 8), mat4(o.p.x, o.p.y, o.p.z));
    b.add('gold', new THREE.CylinderGeometry(0.07, 0.07, 0.12, 6), mat4(o.p.x, o.p.y + 0.27, o.p.z));
  }
  // presents around the foot
  const giftCols = ['glaze.red', 'glaze.mint', 'glaze.white', 'glaze.purple', 'glaze.yellow', 'glaze.blue'];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3, r = 5.2 + (i % 2) * 1.3;
    const s = 0.7 + R() * 0.6;
    const m = mat4(Math.cos(a) * r, 0.45 + s / 2, Math.sin(a) * r, 0, R() * TAU);
    b.add(giftCols[i % giftCols.length], new THREE.BoxGeometry(s * 1.2, s, s * 1.1), m);
    b.add(i % 3 === 2 ? 'glaze.red' : 'gold', new THREE.BoxGeometry(s * 1.22, s * 1.02, s * 0.2), m);
    b.add(i % 3 === 2 ? 'glaze.red' : 'gold', new THREE.BoxGeometry(s * 0.2, s * 1.02, s * 1.12), m);
  }
  const starY = top + 1.25;
  return { bucket: b, bulbs, starY, cookieSlots, height: starY + 1.4 };
}
export function starMesh(mat) {
  const sh = starShape(5, 1.35, 0.6);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.1, bevelSegments: 3 });
  g.center();
  return new THREE.Mesh(g, mat);
}

// ---------- bell tower ----------
function clockFaceTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#fbf1de'; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 6, 0, TAU); x.fill();
  x.lineWidth = 16; x.strokeStyle = '#c8403a'; x.stroke();
  x.lineWidth = 6; x.strokeStyle = '#fff'; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 26, 0, TAU); x.stroke();
  x.fillStyle = '#7a3a1c'; x.font = 'bold 64px KaiTi, STKaiti, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * TAU - Math.PI / 2, r = S / 2 - 78;
    if (i % 3 === 0) x.fillText(String(i), S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r + 4);
    else { x.beginPath(); x.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 10, 0, TAU); x.fillStyle = i % 2 ? '#4fb895' : '#e0383a'; x.fill(); x.fillStyle = '#7a3a1c'; }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export function bellGeometry() {
  const p = [[0, 1.05], [0.3, 1.05], [0.38, 0.95], [0.42, 0.72], [0.47, 0.46], [0.58, 0.22], [0.76, 0.06], [0.84, 0], [0.78, -0.03], [0.68, 0.03], [0.52, 0.2], [0.4, 0.46], [0.33, 0.76], [0.0, 0.88]].map(([r, y]) => new THREE.Vector2(r, y - 1.05));
  return new THREE.LatheGeometry(p, 24);
}
export function buildTower(winSys, houseIndex, toWorld) {
  const b = new Bucket();
  const R = rng(31);
  const W = 7, Hb = 13.5;
  b.add('ginger1', roundedBoxGeo(W, Hb, W, 0.22), mat4(0, Hb / 2, 0));
  for (const y of [0.5, 5, 9.5, Hb - 0.1]) {
    const s = W / 2 + 0.1;
    icingLine(b, [V(-s, y, -s), V(s, y, -s), V(s, y, s), V(-s, y, s)], 0.12, { closed: true, smooth: false });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) icingLine(b, [V(sx * (W / 2 + 0.05), 0.3, sz * (W / 2 + 0.05)), V(sx * (W / 2 + 0.05), Hb, sz * (W / 2 + 0.05))], 0.1, { smooth: false });
  // door
  const ds = new THREE.Shape(); ds.moveTo(-0.9, 0); ds.lineTo(0.9, 0); ds.lineTo(0.9, 2.2); ds.absarc(0, 2.2, 0.9, 0, Math.PI, false); ds.lineTo(-0.9, 0);
  b.add('door.red', new THREE.ExtrudeGeometry(ds, { depth: 0.12, bevelEnabled: false }), mat4(0, 0.05, W / 2 + 0.02));
  wreath(b, mat4(0, 2.4, W / 2 + 0.2), 0.42);
  const wins = [];
  const addWin = (x, y, z, ry, w, h) => { const m = mat4(x, y, z, 0, ry); wins.push({ m, w, h }); };
  addWin(0, 6.8, W / 2 + 0.24, 0, 1.2, 1.7); addWin(0, 10.8, W / 2 + 0.24, 0, 1.2, 1.7);
  for (const s of [-1, 1]) { addWin(s * (W / 2 + 0.24), 6.8, 0, s * Math.PI / 2, 1.1, 1.6); addWin(s * (W / 2 + 0.24), 10.8, 0, s * Math.PI / 2, 1.1, 1.6); }
  // clock stage
  const Wc = 7.8, yc = Hb + 2.1;
  b.add('ginger2', roundedBoxGeo(Wc, 4.2, Wc, 0.25), mat4(0, yc, 0));
  for (const y of [Hb + 0.05, Hb + 4.15]) { const s = Wc / 2 + 0.1; icingLine(b, [V(-s, y, -s), V(s, y, -s), V(s, y, s), V(-s, y, s)], 0.14, { closed: true, smooth: false }); drips(b, V(-s, y - 0.1, s + 0.02), V(s, y - 0.1, s + 0.02), R, { density: 0.6, maxLen: 0.35 }); }
  // belfry
  const yb0 = Hb + 4.2, Hbel = 5.8;
  b.add('ginger1', new THREE.BoxGeometry(Wc - 0.4, 0.5, Wc - 0.4), mat4(0, yb0 + 0.25, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add('ginger1', roundedBoxGeo(1.2, Hbel, 1.2, 0.15), mat4(sx * 3.3, yb0 + Hbel / 2, sz * 3.3));
    icingLine(b, [V(sx * 3.3, yb0 + 0.5, sz * 3.95), V(sx * 3.3, yb0 + Hbel, sz * 3.95)], 0.08, { smooth: false });
  }
  for (const s of [-1, 1]) {
    for (const axis of ['x', 'z']) {
      const pts = [];
      for (let i = 0; i <= 14; i++) { const a = Math.PI - (i / 14) * Math.PI; const u = Math.cos(a) * 2.7, v = yb0 + Hbel - 1.6 + Math.sin(a) * 1.2; pts.push(axis === 'x' ? V(u, v, s * 3.95) : V(s * 3.95, v, u)); }
      icingLine(b, pts, 0.11);
      b.add('ginger1', new THREE.BoxGeometry(axis === 'x' ? Wc : 0.8, 0.9, axis === 'x' ? 0.8 : Wc), mat4(axis === 'x' ? 0 : s * 3.4, yb0 + Hbel - 0.45, axis === 'x' ? s * 3.4 : 0));
    }
  }
  b.add('wood', new THREE.BoxGeometry(6.6, 0.35, 0.35), mat4(0, yb0 + Hbel - 1.05, 0));
  // roof
  const roofG = new THREE.ConeGeometry(6.1, 6.2, 4, 1); roofG.rotateY(Math.PI / 4);
  b.add('roof.choc', roofG, mat4(0, yb0 + Hbel + 3.1, 0));
  const capG = new THREE.ConeGeometry(3.3, 3.4, 4, 1); capG.rotateY(Math.PI / 4);
  b.add('snow', capG, mat4(0, yb0 + Hbel + 4.55, 0));
  b.add('gold', new THREE.CylinderGeometry(0.08, 0.12, 2.4, 6), mat4(0, yb0 + Hbel + 7.2, 0));
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; drips(b, V(Math.cos(a) * 4.3, yb0 + Hbel + 0.05, Math.sin(a) * 4.3), V(Math.cos(a + Math.PI / 2) * 4.3, yb0 + Hbel + 0.05, Math.sin(a + Math.PI / 2) * 4.3), R, { density: 0.7, maxLen: 0.6 }); }
  snowDrift(b, 0, 0, W / 2 + 1.5, 3, 0.5, 1.2);
  snowDrift(b, -W / 2 - 0.6, 0, 0, 1, 0.6, 3);
  candyCane(b, -1.5, 0, W / 2 + 0.6, 1.5, Math.PI); candyCane(b, 1.5, 0, W / 2 + 0.6, 1.5, 0);

  // live parts
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.75, 48), new THREE.MeshStandardMaterial({ map: clockFaceTexture(), roughness: 0.5, emissive: '#fff1d0', emissiveIntensity: 0.25, emissiveMap: null }));
  face.position.set(0, yc, Wc / 2 + 0.27);
  const handMat = new THREE.MeshStandardMaterial({ color: '#4a2412', roughness: 0.5 });
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.06), handMat); hourHand.geometry.translate(0, 0.45, 0);
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.45, 0.06), handMat); minHand.geometry.translate(0, 0.65, 0);
  hourHand.position.set(0, yc, Wc / 2 + 0.33); minHand.position.set(0, yc, Wc / 2 + 0.37);
  const bellGeo = bellGeometry();
  const bells = [];
  const bellY = yb0 + Hbel - 1.2;
  const sizes = [1.05, 0.95, 0.86, 0.78, 0.7];
  for (let i = 0; i < 5; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(-2.6 + i * 1.3, bellY, 0);
    const bell = new THREE.Mesh(bellGeo, null);
    bell.scale.setScalar(sizes[i] * 0.78);
    bell.castShadow = true;
    pivot.add(bell);
    bells.push({ pivot, bell, swing: 0, vel: 0 });
  }
  return { bucket: b, windows: wins, face, hourHand, minHand, bells, belfryY: yb0 + Hbel * 0.5, height: yb0 + Hbel + 8.5, half: { x: 4.2, z: 4.2 } };
}

// ---------- windmill ----------
export function buildWindmill() {
  const b = new Bucket();
  const prof = [[0, 0], [3.3, 0], [3.1, 2], [2.7, 6], [2.4, 9], [0, 9]].map(([r, y]) => new THREE.Vector2(r, y));
  b.add('ginger0', new THREE.LatheGeometry(prof, 16), mat4(0, 0, 0));
  for (const y of [0.3, 3.2, 6.2, 8.9]) {
    const r = lerp(3.35, 2.45, y / 9);
    icingLine(b, Array.from({ length: 33 }, (_, i) => V(Math.cos(i / 32 * TAU) * r, y, Math.sin(i / 32 * TAU) * r)), 0.1, { smooth: false, caps: false });
  }
  b.add('roof.pink', new THREE.ConeGeometry(3.1, 3.4, 16), mat4(0, 10.7, 0));
  b.add('snow', new THREE.ConeGeometry(1.8, 1.7, 16), mat4(0, 11.55, 0));
  const ds = new THREE.Shape(); ds.moveTo(-0.6, 0); ds.lineTo(0.6, 0); ds.lineTo(0.6, 1.5); ds.absarc(0, 1.5, 0.6, 0, Math.PI, false); ds.lineTo(-0.6, 0);
  b.add('door.mint', new THREE.ExtrudeGeometry(ds, { depth: 0.2, bevelEnabled: false }), mat4(0, 0.02, 3.2));
  const wins = [{ m: mat4(0, 4.7, 2.92, -0.07, 0), w: 0.9, h: 1.1 }, { m: mat4(-2.1, 3.6, 2.2, 0, -0.75), w: 0.8, h: 1.0 }, { m: mat4(2.1, 3.6, 2.2, 0, 0.75), w: 0.8, h: 1.0 }];
  const blades = new Bucket();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const m = mat4(0, 0, 0, 0, 0, a);
    blades.add('wood', new THREE.BoxGeometry(0.28, 6.6, 0.2), m.clone().multiply(mat4(0, 3.5, 0)));
    blades.add('ginger2', new THREE.BoxGeometry(1.5, 4.6, 0.08), m.clone().multiply(mat4(0.85, 4.1, 0.02)));
    for (let k = 0; k < 6; k++) blades.add('icing', new THREE.BoxGeometry(1.6, 0.08, 0.14), m.clone().multiply(mat4(0.85, 2.0 + k * 0.84, 0.08)));
    icingLine(blades, [V(0.1, 1.8, 0.1), V(1.6, 1.8, 0.1), V(1.6, 6.4, 0.1), V(0.1, 6.4, 0.1)].map(p => p.applyMatrix4(m)), 0.06, { closed: true, smooth: false });
  }
  blades.add('glaze.red', new THREE.SphereGeometry(0.55, 12, 10), mat4(0, 0, 0.2));
  return { bucket: b, blades, windows: wins, hub: V(0, 7.6, 3.1), half: { x: 3.4, z: 3.4 } };
}

// ---------- advent calendar cabinet ----------
export function buildCabinet() {
  const b = new Bucket();
  const W = 3.6, H = 3.2, D = 1.1, y0 = 0.6;
  b.add('ginger2', roundedBoxGeo(W, H, D, 0.12), mat4(0, y0 + H / 2, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('gingerDark', new THREE.CylinderGeometry(0.12, 0.16, y0 + 0.05, 8), mat4(sx * (W / 2 - 0.25), y0 / 2, sz * (D / 2 - 0.2)));
  const ped = new THREE.Shape(); ped.moveTo(-W / 2, 0); ped.lineTo(W / 2, 0); ped.quadraticCurveTo(W / 2, 0.8, 0, 1.25); ped.quadraticCurveTo(-W / 2, 0.8, -W / 2, 0);
  b.add('ginger1', new THREE.ExtrudeGeometry(ped, { depth: D - 0.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 }), mat4(0, y0 + H, -(D - 0.2) / 2));
  icingLine(b, Array.from({ length: 21 }, (_, i) => { const t = i / 20; const x = lerp(-W / 2, W / 2, t); const y = y0 + H + 0.05 + (1 - Math.pow(Math.abs(t - 0.5) * 2, 1.6)) * 1.2; return V(x, y, D / 2 + 0.02); }), 0.07);
  icingLine(b, [V(-W / 2 - 0.02, y0 + 0.05, D / 2 + 0.03), V(W / 2 + 0.02, y0 + 0.05, D / 2 + 0.03), V(W / 2 + 0.02, y0 + H, D / 2 + 0.03), V(-W / 2 - 0.02, y0 + H, D / 2 + 0.03)], 0.06, { closed: true, smooth: false });
  b.add('noshadow.warmGlass', new THREE.PlaneGeometry(W - 0.3, H - 0.3), mat4(0, y0 + H / 2, D / 2 - 0.02));
  snowDrift(b, 0, y0 + H + 0.1, 0, W * 0.4, 0.22, D * 0.45);
  // number atlas for the doors
  const cols = 6, rows = 4, cw = 96, chh = 112;
  const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * chh;
  const x = c.getContext('2d');
  const fills = ['#c8403a', '#2f8f5b', '#f3e3c3', '#e98aa8'];
  for (let i = 0; i < 24; i++) {
    const cx = (i % cols) * cw, cy = Math.floor(i / cols) * chh;
    x.fillStyle = fills[(i * 7) % 4]; x.fillRect(cx, cy, cw, chh);
    x.strokeStyle = '#fffaf2'; x.lineWidth = 6; x.strokeRect(cx + 8, cy + 8, cw - 16, chh - 16);
    x.fillStyle = fills[(i * 7) % 4] === '#f3e3c3' ? '#7a3a1c' : '#fffaf2';
    x.font = 'bold 54px KaiTi, STKaiti, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(i + 1), cx + cw / 2, cy + chh / 2 + 3);
  }
  const atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace;
  const doorMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.5 });
  const dw = (W - 0.5) / cols, dh = (H - 0.5) / rows;
  const doors = [];
  for (let i = 0; i < 24; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const g = new THREE.BoxGeometry(dw * 0.88, dh * 0.86, 0.06);
    const uv = g.attributes.uv;
    // front face (+z) is the 5th group (indices 16..19)
    for (let k = 16; k < 20; k++) {
      const u = uv.getX(k), v = uv.getY(k);
      uv.setXY(k, (col + u) / cols, 1 - (row + 1 - v) / rows);
    }
    g.translate(dw * 0.44, 0, 0);
    const pivot = new THREE.Group();
    pivot.position.set(-W / 2 + 0.25 + col * dw + dw * 0.06, y0 + H - 0.25 - (row + 0.5) * dh, D / 2 + 0.04);
    const m = new THREE.Mesh(g, doorMat);
    pivot.add(m);
    doors.push({ pivot, open: 0, target: 0 });
  }
  return { bucket: b, doors, half: { x: W / 2 + 0.2, z: D / 2 + 0.2 } };
}

// ---------- signs, gates and small set pieces ----------
export function signMesh(text, w = 3.2, opts = {}) {
  const t = signTexture(text, opts);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (opts.h || 160) / (opts.w || 512)), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: opts.glow ?? 0.18 }));
  return m;
}

export function buildPostOffice(spec) {
  const info = buildHouse(spec, 404);
  const b = info.bucket;
  // mailbox
  b.add('glaze.red', roundedBoxGeo(0.8, 1.0, 0.6, 0.15), mat4(spec.w / 2 + 1.1, 1.3, spec.d / 2 + 0.2));
  b.add('gingerDark', new THREE.CylinderGeometry(0.08, 0.08, 0.9, 6), mat4(spec.w / 2 + 1.1, 0.45, spec.d / 2 + 0.2));
  b.add('snow', roundedBoxGeo(0.95, 0.18, 0.7, 0.08), mat4(spec.w / 2 + 1.1, 1.88, spec.d / 2 + 0.2));
  return info;
}

export function buildBakery(spec) {
  const info = buildHouse(spec, 909);
  const b = info.bucket;
  // striped awning over the front
  const aw = spec.w * 0.86;
  const g = new THREE.BoxGeometry(aw, 0.12, 1.6);
  b.add('stripe', g, mat4(0, spec.h * 0.72, spec.d / 2 + 0.8, 0.35, 0, 0));
  for (let i = 0; i <= 10; i++) {
    const x = -aw / 2 + (i / 10) * aw;
    b.add(i % 2 ? 'glaze.white' : 'glaze.red', new THREE.SphereGeometry(0.16, 8, 6, 0, TAU, 0, Math.PI / 2), mat4(x, spec.h * 0.72 - 0.3, spec.d / 2 + 1.55, Math.PI));
  }
  // a giant cookie on the roof ridge
  return info;
}

export function startGate() {
  const b = new Bucket();
  for (const s of [-1, 1]) candyCane(b, s * 5.2, 0, 0, 4.2, s < 0 ? Math.PI : 0, 0.18);
  // low enough that the chase camera rides over it rather than through it
  b.add('glaze.red', roundedBoxGeo(9.2, 1.1, 0.25, 0.1), mat4(0, 3.6, 0));
  icingLine(b, [V(-4.6, 3.05, 0.15), V(4.6, 3.05, 0.15), V(4.6, 4.15, 0.15), V(-4.6, 4.15, 0.15)], 0.06, { closed: true, smooth: false });
  return b;
}
