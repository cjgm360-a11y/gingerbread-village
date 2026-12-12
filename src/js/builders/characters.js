import * as THREE from 'three';
import { Bucket, mat4, icingLine, tube, roundedBoxGeo, gumdrop } from './kit.js';
import { TAU } from '../util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function personShape() {
  const s = new THREE.Shape();
  s.moveTo(-0.16, 1.15);
  s.lineTo(-0.36, 1.04);
  s.quadraticCurveTo(-0.44, 0.9, -0.4, 0.62);
  s.quadraticCurveTo(-0.46, 0.3, -0.44, 0.1);
  s.quadraticCurveTo(-0.42, -0.02, -0.26, 0.0);
  s.quadraticCurveTo(-0.12, 0.02, -0.1, 0.12);
  s.quadraticCurveTo(-0.06, 0.4, 0, 0.42);
  s.quadraticCurveTo(0.06, 0.4, 0.1, 0.12);
  s.quadraticCurveTo(0.12, 0.02, 0.26, 0.0);
  s.quadraticCurveTo(0.42, -0.02, 0.44, 0.1);
  s.quadraticCurveTo(0.46, 0.3, 0.4, 0.62);
  s.quadraticCurveTo(0.44, 0.9, 0.36, 1.04);
  s.lineTo(0.16, 1.15);
  s.absarc(0, 1.55, 0.43, Math.atan2(-0.4, 0.16), Math.atan2(-0.4, -0.16), false);
  s.closePath();
  return s;
}
let _personGeo = null;
function personGeo() {
  if (!_personGeo) {
    _personGeo = new THREE.ExtrudeGeometry(personShape(), { depth: 0.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 3, curveSegments: 10 });
    _personGeo.translate(0, 0, -0.1);
  }
  return _personGeo;
}

const scarfMats = new Map();
const scarfMat = (c) => { if (!scarfMats.has(c)) scarfMats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })); return scarfMats.get(c); };

// A gingerbread villager. Arms are separate so they can wave.
export function buildPerson(M, opts = {}) {
  const { scarf = '#d8433f', hat = null, apron = false, beard = false, scale = 1, body = 0 } = opts;
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const torso = new THREE.Mesh(personGeo(), M.ginger[body]);
  torso.castShadow = true;
  inner.add(torso);
  const b = new Bucket();
  const fz = 0.19;
  // icing face, cuffs and buttons
  b.add('coal', new THREE.SphereGeometry(0.055, 8, 6), mat4(-0.14, 1.62, fz));
  b.add('coal', new THREE.SphereGeometry(0.055, 8, 6), mat4(0.14, 1.62, fz));
  b.add('icing', new THREE.SphereGeometry(0.02, 5, 4), mat4(-0.125, 1.64, fz + 0.05));
  b.add('icing', new THREE.SphereGeometry(0.02, 5, 4), mat4(0.155, 1.64, fz + 0.05));
  const smile = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * 1.2 + (i / 10) * Math.PI * 0.6; smile.push(V(Math.cos(a) * 0.17, 1.52 + Math.sin(a) * 0.12, fz + 0.01)); }
  icingLine(b, smile, 0.025);
  b.add('glaze.pink', new THREE.SphereGeometry(0.05, 8, 6), mat4(-0.25, 1.48, fz - 0.01, 0, 0, 0, 1, 0.7, 0.4));
  b.add('glaze.pink', new THREE.SphereGeometry(0.05, 8, 6), mat4(0.25, 1.48, fz - 0.01, 0, 0, 0, 1, 0.7, 0.4));
  ['glaze.red', 'glaze.mint', 'glaze.yellow'].forEach((k, i) => gumdrop(b, 0, 0.95 - i * 0.2, fz - 0.03, 0.065, k));
  for (const sx of [-1, 1]) {
    const pts = []; for (let i = 0; i <= 6; i++) pts.push(V(sx * (0.13 + i * 0.05), 0.2 + (i % 2) * 0.05, fz));
    icingLine(b, pts, 0.022, { smooth: false });
  }
  if (apron) {
    b.add('glaze.white', roundedBoxGeo(0.56, 0.6, 0.04, 0.02), mat4(0, 0.72, fz + 0.01));
    icingLine(b, [V(-0.2, 1.05, fz + 0.02), V(0, 1.18, fz + 0.02), V(0.2, 1.05, fz + 0.02)], 0.02, { smooth: false });
  }
  if (beard) {
    for (let i = 0; i < 7; i++) { const a = Math.PI * 1.1 + (i / 6) * Math.PI * 0.8; b.add('icing', new THREE.SphereGeometry(0.1, 8, 6), mat4(Math.cos(a) * 0.3, 1.5 + Math.sin(a) * 0.25, fz + 0.03)); }
  }
  const resolve = key => { const [a, c] = key.split('.'); return c ? M[a][c] : M[a]; };
  inner.add(b.build(resolve));
  // scarf
  const sm = scarfMat(scarf);
  const sc = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.085, 6, 14), sm); sc.rotation.x = Math.PI / 2; sc.scale.set(1, 0.55, 1); sc.position.y = 1.15; inner.add(sc);
  const tailPivot = new THREE.Group(); tailPivot.position.set(0.12, 1.12, 0.12); inner.add(tailPivot);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.05), sm); tail.position.y = -0.2; tailPivot.add(tail);
  // hats
  if (hat === 'cap') {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.2, 14), sm); c.position.y = 1.98; inner.add(c);
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.2), sm); br.position.set(0, 1.9, 0.28); inner.add(br);
  } else if (hat === 'bobble') {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.5, 14), sm); c.position.y = 2.1; inner.add(c);
    const bb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.icing); bb.position.y = 2.38; inner.add(bb);
  } else if (hat === 'chef') {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.3, 14), M.icing); c.position.y = 2.0; inner.add(c);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8), M.icing); top.position.y = 2.22; top.scale.y = 0.6; inner.add(top);
  }
  // arms
  const arms = [];
  const armGeo = new THREE.CapsuleGeometry(0.13, 0.42, 4, 8); armGeo.translate(0, -0.3, 0);
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.34, 1.0, 0);
    const arm = new THREE.Mesh(armGeo, M.ginger[body]); arm.castShadow = true; pivot.add(arm);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 4, 10), M.icing); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.48; pivot.add(cuff);
    pivot.rotation.z = sx * 0.9;
    inner.add(pivot);
    arms.push(pivot);
  }
  root.scale.setScalar(scale);
  root.userData = { inner, arms, tailPivot, wave: 0, phase: Math.random() * TAU };
  return root;
}
export function animatePerson(p, t, dt, { wave = 0, bounce = 0 } = {}) {
  const u = p.userData;
  u.wave += (wave - u.wave) * Math.min(1, dt * 5);
  const ph = u.phase + t;
  u.inner.position.y = Math.abs(Math.sin(ph * 2.2)) * 0.04 + bounce * Math.abs(Math.sin(ph * 6)) * 0.3;
  u.inner.rotation.z = Math.sin(ph * 1.1) * 0.05;
  u.arms[0].rotation.z = -0.9 + Math.sin(ph * 1.3) * 0.05;
  u.arms[1].rotation.z = 0.9 + Math.sin(ph * 1.3) * 0.05 + u.wave * (1.6 + Math.sin(t * 9) * 0.4);
  u.tailPivot.rotation.x = Math.sin(ph * 2.5) * 0.15;
}

// The player's sled: gingerbread body, candy runners, a lantern and a little rider.
export function buildSled(M) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const b = new Bucket();
  const prof = new THREE.Shape();
  prof.moveTo(-1.15, 0.32); prof.lineTo(0.95, 0.32);
  prof.quadraticCurveTo(1.35, 0.34, 1.32, 0.85);
  prof.lineTo(1.12, 0.86); prof.quadraticCurveTo(1.05, 0.62, 0.8, 0.62);
  prof.lineTo(-0.85, 0.62); prof.lineTo(-0.92, 0.86); prof.quadraticCurveTo(-1.05, 0.96, -1.18, 0.86); prof.closePath();
  const bg = new THREE.ExtrudeGeometry(prof, { depth: 1.1, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2, curveSegments: 8 });
  bg.translate(0, 0, -0.55); bg.rotateY(-Math.PI / 2);
  b.add('ginger1', bg);
  for (const sx of [-0.62, 0.62]) {
    icingLine(b, [V(sx, 0.62, -0.85), V(sx, 0.62, 0.8), V(sx, 0.75, 1.1)], 0.045);
    b.add('glaze.red', new THREE.SphereGeometry(0.06, 6, 5), mat4(sx, 0.47, -0.4));
    b.add('glaze.mint', new THREE.SphereGeometry(0.06, 6, 5), mat4(sx, 0.47, 0.1));
    b.add('glaze.red', new THREE.SphereGeometry(0.06, 6, 5), mat4(sx, 0.47, 0.6));
    const run = [V(sx * 0.95, 0.06, -1.3), V(sx * 0.95, 0.05, 0.9), V(sx * 0.95, 0.16, 1.35), V(sx * 0.95, 0.5, 1.55), V(sx * 0.95, 0.78, 1.38), V(sx * 0.95, 0.66, 1.18)];
    b.add('stripe', tube(run, 0.07, { smooth: true, perUnit: 10, radial: 8 }));
    for (const z of [-0.8, 0.5]) b.add('gold', new THREE.CylinderGeometry(0.04, 0.04, 0.3, 5), mat4(sx * 0.92, 0.2, z));
  }
  b.add('glaze.red', roundedBoxGeo(1.15, 0.12, 1.2, 0.05), mat4(0, 0.66, -0.2));
  b.add('gold', new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5), mat4(0.55, 1.15, 1.05));
  const resolve = key => { const [a, c] = key.split('.'); if (c) return M[a][c]; if (/^ginger\d$/.test(a)) return M.ginger[+a[6]]; return M[a]; };
  body.add(b.build(resolve));
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), M.warmGlass);
  lantern.position.set(0.55, 1.62, 1.05); body.add(lantern);
  const lcap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 4), M.dark); lcap.rotation.y = Math.PI / 4; lcap.position.set(0.55, 1.84, 1.05); body.add(lcap);
  const light = new THREE.PointLight('#ffb766', 9, 13, 1.6);
  light.position.set(0.55, 1.7, 1.2); body.add(light);
  // cookie emblem on the curl (texture assigned when the player has baked a cookie)
  const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.26, 24), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: 0.6 }));
  emblem.position.set(0, 0.62, 1.38); emblem.rotation.x = -0.35; body.add(emblem);
  // gift stack
  const gifts = new THREE.Group(); gifts.position.set(0, 0.7, -0.62); body.add(gifts);
  const giftMeshes = [];
  const cols = ['glaze.red', 'glaze.mint', 'glaze.yellow', 'glaze.purple', 'glaze.blue', 'glaze.pink', 'glaze.white', 'glaze.red'];
  for (let i = 0; i < 8; i++) {
    const s = 0.34 - (i % 3) * 0.03;
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), resolve(cols[i])); box.castShadow = true; g.add(box);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(s + 0.01, s + 0.01, s * 0.2), M.gold); g.add(r1);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.2, s + 0.01, s + 0.01), M.gold); g.add(r2);
    const layer = Math.floor(i / 3), k = i % 3;
    g.position.set((k - 1) * 0.36 + (layer % 2) * 0.12, s / 2 + layer * 0.34, (layer % 2 ? 0.05 : -0.05));
    g.rotation.y = (i * 0.7) % 0.5;
    g.visible = false;
    gifts.add(g); giftMeshes.push(g);
  }
  // rider
  const rider = buildPerson(M, { scarf: '#d8433f', hat: 'bobble', scale: 0.62, body: 1 });
  rider.position.set(0, 0.42, -0.15);
  body.add(rider);
  root.userData = { body, lantern, light, emblem, gifts: giftMeshes, rider };
  return root;
}

export function buildCat(M) {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: '#c87436', roughness: 0.8 });
  const add = (geo, mat, x, y, z, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
  const s = new THREE.SphereGeometry(1, 14, 10);
  add(s, fur, 0, 0.32, 0, 0.26, 0.22, 0.42);
  const head = add(s, fur, 0, 0.55, 0.36, 0.2, 0.18, 0.18);
  const ear = new THREE.ConeGeometry(0.07, 0.14, 4);
  add(ear, fur, -0.1, 0.72, 0.36); add(ear, fur, 0.1, 0.72, 0.36);
  add(new THREE.SphereGeometry(0.03, 6, 4), M.coal, -0.07, 0.58, 0.52); add(new THREE.SphereGeometry(0.03, 6, 4), M.coal, 0.07, 0.58, 0.52);
  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0.36, -0.38); g.add(tailPivot);
  const tail = new THREE.Mesh(tube([V(0, 0, 0), V(0, 0.2, -0.15), V(0, 0.45, -0.1)], 0.05), fur); tailPivot.add(tail);
  for (const [x, z] of [[-0.12, 0.22], [0.12, 0.22], [-0.12, -0.22], [0.12, -0.22]]) add(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 6), fur, x, 0.09, z);
  g.userData = { tailPivot, head };
  return g;
}
