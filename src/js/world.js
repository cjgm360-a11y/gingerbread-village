import * as THREE from 'three';
import { HOUSES, FAR_HOUSES, TREE, TOWER, POST, BAKERY, WINDMILL, CABINET, LAKE, SQUARE, GATES, SNOWMEN, NPCS, WORLD, TRACK_HALF } from './layout.js';
import { track, ramps, terrainHeight, buildTerrainGeometry } from './terrain.js';
import { createMaterials, poolUniforms, POOL_COUNT } from './materials.js';
import { frostTexture, envTexture, plazaTexture } from './textures.js';
import { createWindowSystem, drawAtlas } from './windows.js';
import { Bucket, mat4, icingLine } from './builders/kit.js';
import { buildHouse } from './builders/house.js';
import { buildTree, starMesh, buildTower, buildWindmill, buildCabinet, signMesh, buildPostOffice, buildBakery, startGate } from './builders/landmarks.js';
import { pineGeometry, lampParts, buildSnowman, rampGeometry, buildGate } from './builders/props.js';
import { buildPerson, animatePerson, buildCat } from './builders/characters.js';
import { GlowField, Particles, Snowfall, Trail } from './fx.js';
import { createSky, MOON_DIR } from './sky.js';
import { rng, TAU, clamp, lerp, smoothstep } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WARM = new THREE.Color(1.0, 0.68, 0.32);
const BULB_COLORS = ['#ff5a4a', '#ffd25a', '#6ff0c0', '#ff9ad0', '#8fb6ff', '#fff1c8'].map(c => new THREE.Color(c));

export const IDX = { BAKERY: 20, POST: 21, TOWER: 22, MILL: 23, FAR: 24 };

export class World {
  constructor({ renderer, quality }) {
    this.renderer = renderer;
    this.quality = quality;
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#232a55', 0.0058);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(envTexture()).texture;
    scene.environmentIntensity = 0.55;
    const M = this.M = createMaterials();
    this.resolve = key => {
      const k = key.replace(/^noshadow\./, '');
      const [a, b] = k.split('.');
      if (b) return M[a][b];
      if (/^ginger\d$/.test(a)) return M.ginger[+a[6]];
      return M[a];
    };
    this.colliders = [];
    this.houses = new Map();
    this.lamps = [];
    this.snowmen = [];
    this.npcs = new Map();
    this.gates = [];
    this.tAcc = 0;
    this.festival = 0;
    this.treeLevel = 0; this.treeTarget = 0;
    this.auroraTarget = 0;
    this.buildSkyAndLights();
    this.buildGround();
    this.windows = createWindowSystem(frostTexture());
    this.static = new Bucket();
    this.buildHouses();
    this.buildLandmarks();
    this.buildProps();
    this.buildPeople();
    scene.add(this.static.build(this.resolve));
    scene.add(this.windows.build());
    this.fx = {
      glow: new GlowField(1400),
      spray: new Particles(1800, { sizeScale: 1 }),
      smoke: new Particles(700, { sizeScale: 1 }),
      sparks: new Particles(2400, { additive: true, sizeScale: 0.8 }),
    };
    scene.add(this.fx.glow.mesh, this.fx.spray.points, this.fx.smoke.points, this.fx.sparks.points);
    this.snow = new Snowfall(quality.snow);
    scene.add(this.snow.points);
    this.trail = new Trail(1024);
    this.registerGlows();
    this.initLitStates();
  }

  // ---------- construction ----------
  buildSkyAndLights() {
    const s = this.scene;
    this.sky = createSky();
    s.add(this.sky.group);
    this.hemi = new THREE.HemisphereLight('#6f84d0', '#3b2b3e', 1.25);
    s.add(this.hemi);
    const moon = this.moonLight = new THREE.DirectionalLight('#c9d4ff', 1.5);
    moon.position.copy(MOON_DIR).multiplyScalar(160);
    moon.castShadow = this.quality.shadows > 0;
    if (moon.castShadow) {
      moon.shadow.mapSize.set(this.quality.shadows, this.quality.shadows);
      const c = moon.shadow.camera; c.left = -60; c.right = 60; c.top = 60; c.bottom = -60; c.near = 10; c.far = 420;
      moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.05;
    }
    s.add(moon, moon.target);
    this.treeLight = new THREE.PointLight('#ffb36b', 0, 46, 1.4);
    this.treeLight.position.set(TREE.x, 9, TREE.z);
    s.add(this.treeLight);
    this.bakeryLight = new THREE.PointLight('#ffb36b', 16, 22, 1.5);
    s.add(this.bakeryLight);
  }

  buildGround() {
    const M = this.M;
    const terrain = new THREE.Mesh(buildTerrainGeometry(), M.terrain);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    this.terrain = terrain;
    const pt = plazaTexture();
    M.terrain.onBeforeCompile = ((prev) => (shader, r) => {
      prev(shader, r);
      shader.uniforms.uPlaza = { value: pt };
      shader.uniforms.uPlazaC = { value: new THREE.Vector2(SQUARE.x, SQUARE.z) };
      shader.uniforms.uPlazaR = { value: 19.5 };
      shader.fragmentShader = shader.fragmentShader
        .replace('uniform sampler2D uTrail;', 'uniform sampler2D uTrail; uniform sampler2D uPlaza; uniform vec2 uPlazaC; uniform float uPlazaR;')
        .replace('vec2 tuv =', `if (length(vWPos.xz) > ${(WORLD.R + 0.2).toFixed(1)}) discard;
          { vec2 pq = (vWPos.xz - uPlazaC) / (2.0 * uPlazaR) + 0.5; if (pq.x > 0.0 && pq.x < 1.0 && pq.y > 0.0 && pq.y < 1.0) { vec4 pc = texture2D(uPlaza, pq); diffuseColor.rgb = mix(diffuseColor.rgb, pc.rgb * 1.05, pc.a * 0.92); } }
          vec2 tuv =`);
    })(M.terrain.onBeforeCompile);
    M.terrain.customProgramCacheKey = () => 'terrain-plaza';
    const ice = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 0.4, 72), M.ice);
    ice.rotation.x = -Math.PI / 2; ice.position.set(LAKE.x, LAKE.y, LAKE.z);
    ice.receiveShadow = true;
    this.scene.add(ice);
    this.ice = ice;
    // the diorama's wooden frame
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(WORLD.R + 0.3, WORLD.R + 0.3, 26, 160, 1, true), M.wood);
    rim.position.y = 1; this.scene.add(rim);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(WORLD.R + 0.5, 0.7, 8, 180), M.gold);
    trim.rotation.x = Math.PI / 2; trim.position.y = 14; this.scene.add(trim);
  }

  placeBuilding(info, x, z, rot, index, extraSink = 0.05) {
    const c = Math.cos(rot), s = Math.sin(rot);
    let y = Infinity;
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
      const px = x + (lx * info.half.x) * c + (lz * info.half.z) * s, pz = z - (lx * info.half.x) * s + (lz * info.half.z) * c;
      y = Math.min(y, terrainHeight(px, pz));
    }
    y -= extraSink;
    const m = mat4(x, y, z, 0, rot);
    this.static.merge(info.bucket, m);
    (info.windows || []).forEach((w, k) => this.windows.add(m.clone().multiply(w.m), index, w.w, w.h, ((index * 7 + k * 13) % 97) / 97));
    this.colliders.push({ type: 'box', x, z, hx: info.half.x, hz: info.half.z, rot, tag: 'building' });
    return { m, y };
  }

  buildHouses() {
    HOUSES.forEach((spec, i) => {
      const info = buildHouse(spec, i * 17 + 3);
      const { m, y } = this.placeBuilding(info, spec.x, spec.z, spec.rot, i);
      this.houses.set(spec.id, {
        spec, index: i, y,
        chimney: info.chimney.clone().applyMatrix4(m),
        door: info.door.clone().applyMatrix4(m),
        lit: 0, target: 0, smokeT: Math.random(),
      });
    });
    const R = rng(91);
    FAR_HOUSES.forEach((f, i) => {
      const spec = { w: 6.5, d: 5.5, h: 4, rh: 3, roof: f.roof, body: i % 3, door: i % 2 ? 'red' : 'mint' };
      const info = buildHouse(spec, 500 + i, { far: true });
      const sc = f.s * 1.25;
      const y = terrainHeight(f.x, f.z) - 0.3;
      const m = mat4(f.x, y, f.z, 0, f.rot, 0, sc, sc, sc);
      this.static.merge(info.bucket, m);
      info.windows.forEach((w, k) => this.windows.add(m.clone().multiply(w.m), IDX.FAR + (i % 16), w.w, w.h, R()));
    });
  }

  buildLandmarks() {
    const M = this.M, s = this.scene;
    // great tree
    const tree = buildTree();
    const ty = terrainHeight(TREE.x, TREE.z);
    this.static.merge(tree.bucket, mat4(TREE.x, ty, TREE.z));
    this.tree = { ...tree, y: ty, bulbsWorld: tree.bulbs.map(b => b.clone().add(V(TREE.x, ty, TREE.z))) };
    const bulbGeo = new THREE.SphereGeometry(0.2, 8, 6);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, tree.bulbs.length);
    this.tree.bulbsWorld.forEach((p, i) => { bulbs.setMatrixAt(i, mat4(p.x, p.y, p.z)); bulbs.setColorAt(i, new THREE.Color(0.1, 0.08, 0.06)); });
    s.add(bulbs);
    this.tree.bulbMesh = bulbs;
    const star = starMesh(M.gold.clone());
    star.material.emissive = new THREE.Color('#ffb84a'); star.material.emissiveIntensity = 0.05;
    star.position.set(TREE.x, ty + tree.starY, TREE.z);
    star.castShadow = true;
    s.add(star);
    this.tree.star = star;
    this.tree.cookieGroup = new THREE.Group();
    this.tree.cookieGroup.position.set(TREE.x, ty, TREE.z);
    s.add(this.tree.cookieGroup);
    this.colliders.push({ type: 'circle', x: TREE.x, z: TREE.z, r: 7.6, tag: 'tree' });

    // bell tower
    const tower = buildTower();
    const tw = this.placeBuilding(tower, TOWER.x, TOWER.z, TOWER.rot, IDX.TOWER, 0.1);
    const tg = new THREE.Group(); tg.position.set(TOWER.x, tw.y, TOWER.z); tg.rotation.y = TOWER.rot; s.add(tg);
    tg.add(tower.face, tower.hourHand, tower.minHand);
    tower.bells.forEach(b => { b.bell.material = M.brass; tg.add(b.pivot); });
    this.tower = { ...tower, group: tg, y: tw.y };
    const keeperSign = signMesh('钟楼', 2.2, { w: 256, h: 120, size: 70 });
    keeperSign.position.set(0, 3.9, 3.62); tg.add(keeperSign);

    // windmill
    const mill = buildWindmill();
    const mw = this.placeBuilding(mill, WINDMILL.x, WINDMILL.z, WINDMILL.rot, IDX.MILL, 0.2);
    const blades = mill.blades.build(this.resolve);
    const hub = new THREE.Group(); hub.position.copy(mill.hub); hub.add(blades);
    const mg = new THREE.Group(); mg.position.set(WINDMILL.x, mw.y, WINDMILL.z); mg.rotation.y = WINDMILL.rot; mg.add(hub); s.add(mg);
    this.mill = { hub };

    // post office + start gate
    const postSpec = { w: 8, d: 6.6, h: 4.4, rh: 3.4, roof: 'mint', body: 2, door: 'red' };
    const post = buildPostOffice(postSpec);
    const pw = this.placeBuilding(post, POST.x, POST.z, POST.rot, IDX.POST);
    const ps = signMesh('邮局', 2.4, { w: 256, h: 120, size: 72 });
    ps.position.set(0, 3.0, postSpec.d / 2 + 0.22).applyMatrix4(mat4(0, 0, 0, 0, POST.rot)).add(V(POST.x, pw.y, POST.z));
    ps.rotation.y = POST.rot; s.add(ps);
    this.post = { door: V(-0.0, 0, postSpec.d / 2 + 0.6).applyMatrix4(pw.m) };
    const f = track.frame(13);
    const gate = startGate();
    this.static.merge(gate, mat4(f.x, f.y, f.z, 0, Math.atan2(f.tx, f.tz)));
    const gs = signMesh('雪橇速递 · 起点', 8.6, { w: 1024, h: 120, size: 78, bg: '#c8403a', fg: '#fffaf2', border: '#fffaf2', glow: 0.5 });
    this.cameraLifts = [{ x: f.x, z: f.z, y: f.y + 5.6, r: 7 }];
    gs.position.set(f.x, f.y + 3.6, f.z); gs.rotation.y = Math.atan2(f.tx, f.tz) + Math.PI; gs.translateZ(0.16); s.add(gs);
    this.colliders.push({ type: 'circle', x: f.x + f.nx * 5.2, z: f.z + f.nz * 5.2, r: 0.5, tag: 'post' }, { type: 'circle', x: f.x - f.nx * 5.2, z: f.z - f.nz * 5.2, r: 0.5, tag: 'post' });

    // bakery
    const bakSpec = { w: 9.6, d: 7.4, h: 5.0, rh: 3.6, roof: 'pink', body: 1, door: 'mint', tall: true };
    const bak = buildBakery(bakSpec);
    const bw = this.placeBuilding(bak, BAKERY.x, BAKERY.z, BAKERY.rot, IDX.BAKERY);
    const bsn = signMesh('糖霜婆婆面包房', 6.2, { w: 1024, h: 150, size: 92, glow: 0.45 });
    bsn.position.set(0, bakSpec.h + 0.75, bakSpec.d / 2 + 0.3).applyMatrix4(bw.m); bsn.rotation.y = BAKERY.rot; s.add(bsn);
    this.bakery = { door: V(-bakSpec.w * 0.18, 0, bakSpec.d / 2 + 1).applyMatrix4(bw.m) };
    this.bakeryLight.position.copy(this.bakery.door).add(V(0, 2.5, 0));

    // advent calendar cabinet
    const cab = buildCabinet();
    const cy = terrainHeight(CABINET.x, CABINET.z);
    const cg = new THREE.Group(); cg.position.set(CABINET.x, cy, CABINET.z); cg.rotation.y = CABINET.rot;
    cg.add(cab.bucket.build(this.resolve));
    cab.doors.forEach(d => cg.add(d.pivot));
    s.add(cg);
    this.cabinet = { ...cab, group: cg };
    const csn = signMesh('降临日历', 2.6, { w: 512, h: 130, size: 76, glow: 0.35 });
    csn.position.set(0, 5.35, 0.62); cg.add(csn);
    this.colliders.push({ type: 'box', x: CABINET.x, z: CABINET.z, hx: cab.half.x, hz: cab.half.z, rot: CABINET.rot, tag: 'cabinet' });
  }

  buildProps() {
    const M = this.M, s = this.scene;
    const R = rng(1234);
    // ramps
    ramps.forEach(r => {
      const { geo, lip } = rampGeometry(r);
      const m = new THREE.Mesh(geo, M.snow); m.receiveShadow = true; m.castShadow = true; s.add(m);
      icingLine(this.static, lip, 0.16, { key: 'stripe', smooth: false });
    });
    // lantern gates (lit by solving ice lantern puzzles)
    GATES.forEach((g, i) => {
      const sAt = track.sAt(g.at[0], g.at[1]);
      const f = track.frame(sAt);
      const { bucket, lanternPos } = buildGate(f);
      this.static.merge(bucket);
      const mat = new THREE.MeshStandardMaterial({ color: '#d8433f', emissive: '#ff7a3a', emissiveIntensity: 0.12, roughness: 0.55 });
      const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.8, 14), mat);
      lan.position.copy(lanternPos); s.add(lan);
      this.gates.push({ s: sAt, pos: lanternPos, mat, lit: 0, target: 0 });
      for (const side of [-1, 1]) this.colliders.push({ type: 'circle', x: f.x + f.nx * 3.7 * side, z: f.z + f.nz * 3.7 * side, r: 0.35, tag: 'gate' });
    });
    // lamps along the course and around the square
    const lp = lampParts();
    const cand = [];
    for (let s0 = 14; s0 < track.length - 6; s0 += 24) {
      const f = track.frame(s0);
      const side = (Math.round(s0 / 24) % 2) ? 1 : -1;
      cand.push({ x: f.x + f.nx * side * (TRACK_HALF + 2.3), z: f.z + f.nz * side * (TRACK_HALF + 2.3), dir: Math.atan2(f.nz * side, -f.nx * side), s: s0, course: true });
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.31;
      const x = SQUARE.x + Math.cos(a) * 19.8, z = SQUARE.z + Math.sin(a) * 19.8;
      cand.push({ x, z, dir: Math.atan2(Math.sin(a), -Math.cos(a)) + Math.PI, s: -1, course: false, square: true });
    }
    const ok = cand.filter(c => {
      for (const h of HOUSES) if (Math.hypot(h.x - c.x, h.z - c.z) < 6.2) return false;
      if (Math.hypot(c.x - LAKE.x, c.z - LAKE.z) < LAKE.r + 1.5) return false;
      if (Math.hypot(c.x - BAKERY.x, c.z - BAKERY.z) < 8) return false;
      if (Math.hypot(c.x - CABINET.x, c.z - CABINET.z) < 4) return false;
      if (c.course && Math.hypot(c.x - SQUARE.x, c.z - SQUARE.z) < 24) return false;
      return true;
    });
    const n = ok.length;
    const pole = new THREE.InstancedMesh(lp.pole, M.stripe, n);
    const frame = new THREE.InstancedMesh(lp.frame, M.dark, n);
    const cap = new THREE.InstancedMesh(lp.snowCap, M.snow, n);
    const glass = new THREE.InstancedMesh(lp.glass, new THREE.MeshBasicMaterial({ color: '#ffffff' }), n);
    ok.forEach((c, i) => {
      const y = terrainHeight(c.x, c.z) - 0.05;
      const m = mat4(c.x, y, c.z, 0, c.dir);
      pole.setMatrixAt(i, m);
      const hm = m.clone().multiply(mat4(lp.headOffset.x, lp.headOffset.y, lp.headOffset.z));
      frame.setMatrixAt(i, hm); cap.setMatrixAt(i, hm); glass.setMatrixAt(i, hm);
      glass.setColorAt(i, new THREE.Color(0.06, 0.06, 0.1));
      const head = V(lp.headOffset.x, lp.headOffset.y, 0).applyMatrix4(m);
      this.lamps.push({ i, x: c.x, z: c.z, head, s: c.s, square: !!c.square, lit: 0, target: 0, flicker: 0 });
      this.colliders.push({ type: 'circle', x: c.x, z: c.z, r: 0.4, tag: 'lamp', ref: i });
    });
    for (const im of [pole, frame, cap]) { im.castShadow = true; im.receiveShadow = true; s.add(im); }
    s.add(glass);
    this.lampGlass = glass;
    // snowmen
    const smSpots = SNOWMEN.map(sm => { const sAt = track.sAt(sm.at[0], sm.at[1]); const f = track.frame(sAt); return { x: f.x + f.nx * sm.u, z: f.z + f.nz * sm.u, s: sAt, u: sm.u, course: true, rot: Math.atan2(-f.tx, -f.tz) }; });
    smSpots.push({ x: -38, z: 52, rot: 0.6 }, { x: 8, z: 47, rot: Math.PI }, { x: 54, z: 20, rot: -1.4 }, { x: -30, z: -20, rot: 0.3 }, { x: 36, z: -84, rot: 2.6 });
    const scarves = ['#d8433f', '#3e7fc1', '#2f9e74', '#f08aa6', '#ffb43a', '#7a5bd0'];
    smSpots.forEach((sp, i) => {
      const g = buildSnowman(M, scarves[i % scarves.length]);
      g.position.set(sp.x, terrainHeight(sp.x, sp.z) - 0.1, sp.z); g.rotation.y = sp.rot;
      s.add(g);
      const sm = { ...sp, group: g, broken: 0, timer: 0, idx: i };
      this.snowmen.push(sm);
      this.colliders.push({ type: 'circle', x: sp.x, z: sp.z, r: 0.95, tag: 'snowman', ref: sm });
    });
    // pine forest
    const geo = pineGeometry();
    const pts = [];
    const avoid = (x, z) => {
      const r = Math.hypot(x, z);
      if (r > WORLD.R - 3) return true;
      const nt = track.nearest(x, z, 12); if (nt && nt.d < TRACK_HALF + 4.5) return true;
      for (const h of HOUSES) if (Math.hypot(h.x - x, h.z - z) < 9) return true;
      for (const b of [TOWER, POST, BAKERY, WINDMILL, CABINET]) if (Math.hypot(b.x - x, b.z - z) < 12) return true;
      if (Math.hypot(x - SQUARE.x, z - SQUARE.z) < 30) return true;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6) return true;
      for (const p of pts) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 9) return true;
      return false;
    };
    for (let k = 0; k < 9000 && pts.length < 300; k++) {
      const a = R() * TAU, r = Math.sqrt(R()) * WORLD.R;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const pAccept = 0.08 + 0.7 * smoothstep(70, 130, r) + 0.5 * smoothstep(-40, -90, z) + (z > 60 && r < 110 ? 0.15 : 0);
      if (R() > pAccept) continue;
      if (avoid(x, z)) continue;
      pts.push({ x, z, s: 0.75 + R() * 1.1, ry: R() * TAU });
    }
    const pines = new THREE.InstancedMesh(geo, M.pine, pts.length);
    pts.forEach((p, i) => {
      pines.setMatrixAt(i, mat4(p.x, terrainHeight(p.x, p.z) - 0.15, p.z, 0, p.ry, 0, p.s, p.s * (0.9 + (i % 5) * 0.06), p.s));
      if (Math.hypot(p.x, p.z) < WORLD.PLAY_R + 2) this.colliders.push({ type: 'circle', x: p.x, z: p.z, r: 0.55 * p.s + 0.3, tag: 'pine' });
    });
    pines.castShadow = true; pines.receiveShadow = true;
    s.add(pines);
    this.pines = pts;
  }

  buildPeople() {
    const M = this.M;
    NPCS.forEach((n, i) => {
      const hat = n.id === 'baker' ? 'chef' : n.hat;
      const p = buildPerson(M, { scarf: n.scarf, hat, apron: n.apron, beard: n.beard, body: i % 3, scale: n.id === 'kid' ? 0.78 : 1.05 });
      p.position.set(n.x, terrainHeight(n.x, n.z), n.z); p.rotation.y = n.rot;
      this.scene.add(p);
      this.npcs.set(n.id, { ...n, obj: p, wave: 0, talk: 0 });
      this.colliders.push({ type: 'circle', x: n.x, z: n.z, r: 0.7, tag: 'npc', ref: n.id });
    });
    const cat = buildCat(M);
    cat.position.set(BAKERY.x - 6.2, terrainHeight(BAKERY.x - 6.2, BAKERY.z - 3.6), BAKERY.z - 3.6);
    cat.rotation.y = -1.2;
    this.scene.add(cat);
    this.cat = { obj: cat, home: cat.position.clone(), follow: false, pos: cat.position.clone(), heading: -1.2 };
  }

  registerGlows() {
    const G = this.fx.glow;
    this.lamps.forEach(l => { l.glow = G.add(l.head, '#ffb35c', 2.6, 0); l.glow2 = G.add(l.head.clone().setY(l.head.y - 0.1), '#ffd8a0', 0.9, 0); });
    this.tree.bulbsWorld.forEach((p, i) => { this.tree.bulbsWorld[i].glow = G.add(p, BULB_COLORS[i % BULB_COLORS.length], 1.1, 0); });
    this.tree.starGlow = G.add(this.tree.star.position, '#ffc46a', 9, 0);
    this.gates.forEach(g => { g.glow = G.add(g.pos, '#ff9a4a', 3.2, 0); });
    this.bakeryGlow = G.add(this.bakery.door.clone().add(V(0, 2.2, 0)), '#ffb35c', 6, 0.55);
  }

  initLitStates() {
    for (const h of this.houses.values()) { h.target = h.spec.deliver ? 0.12 : 0.55; h.lit = h.target; this.windows.setLit(h.index, h.lit); }
    this.windows.setLit(IDX.BAKERY, 1); this.windows.setLit(IDX.POST, 0.9); this.windows.setLit(IDX.TOWER, 0.4); this.windows.setLit(IDX.MILL, 0.35);
    const R = rng(55);
    for (let i = 0; i < 16; i++) this.windows.setLit(IDX.FAR + i, R() < 0.55 ? 0.9 : 0.15);
    this.lamps.forEach(l => { if (l.square) this.setLamp(l, 1, true); });
  }

  // ---------- state changes ----------
  setLamp(l, on, instant = false) { l.target = on; if (instant) l.lit = on; }
  lightLampsUpTo(s) { let n = 0; for (const l of this.lamps) if (l.s >= 0 && l.s <= s && l.target < 1) { l.target = 1; n++; l.flash = 1; } return n; }
  setHouseLit(id, v, { instant = false, burst = true } = {}) {
    const h = this.houses.get(id); if (!h) return;
    const was = h.target;
    h.target = v; if (instant) { h.lit = v; this.windows.setLit(h.index, v); }
    if (burst && v > was + 0.3) this.burst(h.door.clone().add(V(0, 2, 0)), 40, 7);
  }
  setGateLit(i, on) { if (this.gates[i]) this.gates[i].target = on ? 1 : 0; }
  setTree(level) { this.treeTarget = level; }

  burst(p, n = 30, speed = 6, palette = [[1, 0.8, 0.4], [1, 0.4, 0.3], [0.5, 1, 0.8], [1, 0.7, 0.9], [1, 1, 0.8]]) {
    const S = this.fx.sparks;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = Math.random() * 2 - 0.4, v = speed * (0.4 + Math.random() * 0.6);
      const c = palette[(Math.random() * palette.length) | 0];
      S.emit(p.x, p.y, p.z, Math.cos(a) * v * Math.cos(e), Math.sin(e) * v + speed * 0.4, Math.sin(a) * v * Math.cos(e), { color: c.map(x => x * 2.2), size: 0.28 + Math.random() * 0.3, life: 0.8 + Math.random() * 0.9, drag: 1.6, gravity: -5 });
    }
  }
  snowPuff(p, n = 26, speed = 3.5, size = 0.9) {
    const S = this.fx.spray;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7);
      S.emit(p.x + (Math.random() - 0.5) * 0.6, p.y + Math.random() * 0.6, p.z + (Math.random() - 0.5) * 0.6, Math.cos(a) * v, Math.random() * speed * 0.9, Math.sin(a) * v, { color: [0.92, 0.95, 1.0], size: size * (0.6 + Math.random() * 0.8), life: 0.7 + Math.random() * 0.8, drag: 2.4, gravity: -4, grow: 0.6, alpha: 0.85 });
    }
  }
  breakSnowman(sm) {
    if (sm.broken > 0) return false;
    sm.broken = 1; sm.timer = 7 + Math.random() * 3;
    const p = sm.group.position;
    this.snowPuff(V(p.x, p.y + 1.2, p.z), 70, 6, 1.3);
    sm.group.visible = false;
    return true;
  }
  bumpLamp(i) {
    const l = this.lamps[i]; if (!l || l.bump > 0) return;
    l.bump = 1.2; l.flicker = 1;
    this.snowPuff(l.head.clone().add(V(0, 0.5, 0)), 18, 1.4, 0.6);
  }
  ringBell(i, strength = 1) { const b = this.tower.bells[i]; if (b) b.vel += 2.6 * strength; }

  // ---------- per-frame ----------
  update(dt, t, camera, focus) {
    this.tAcc += dt;
    poolUniforms.uTime.value = t;
    this.windows.uniforms.uTime.value = t;
    this.sky.uniforms.uTime.value = t;
    if ((this.atlasT = (this.atlasT || 0) + dt) > 1 / 14) { drawAtlas(t); this.atlasT = 0; }
    // moon shadow follows the area of interest
    if (focus) {
      this.moonLight.target.position.copy(focus);
      this.moonLight.position.copy(focus).addScaledVector(MOON_DIR, 160);
    }
    // windows
    for (const h of this.houses.values()) {
      if (Math.abs(h.lit - h.target) > 0.001) { h.lit += clamp(h.target - h.lit, -dt * 0.8, dt * 0.8); this.windows.setLit(h.index, h.lit); }
      if (h.lit > 0.6 && focus && h.chimney.distanceToSquared(focus) < 90 * 90) {
        h.smokeT -= dt;
        if (h.smokeT <= 0) {
          h.smokeT = 0.35 + Math.random() * 0.2;
          const c = h.chimney;
          this.fx.smoke.emit(c.x, c.y, c.z, 0.3 + Math.random() * 0.3, 1.0 + Math.random() * 0.4, 0.1, { color: [0.78, 0.8, 0.9], size: 0.9, life: 5.5, alpha: 0.32, drag: 0.15, gravity: 0.05, grow: 0.9 });
        }
      }
    }
    // lamps
    const G = this.fx.glow;
    let lampsDirty = false;
    for (const l of this.lamps) {
      if (l.bump > 0) l.bump -= dt;
      if (l.flicker > 0) l.flicker = Math.max(0, l.flicker - dt * 1.4);
      if (Math.abs(l.lit - l.target) > 0.001) { l.lit += clamp(l.target - l.lit, -dt * 1.5, dt * 2.2); lampsDirty = true; }
      const fl = l.flicker > 0 ? (Math.sin(t * 60 + l.i) > 0 ? 1 : 0.3) * l.flicker + (1 - l.flicker) : 1;
      const a = l.lit * fl * (0.95 + 0.05 * Math.sin(t * 3 + l.i));
      if (l.flash > 0) l.flash = Math.max(0, l.flash - dt * 1.5);
      G.set(l.glow, a, 2.6 + (l.flash || 0) * 3); G.set(l.glow2, a);
      if (lampsDirty || l.flicker > 0) this.lampGlass.setColorAt(l.i, new THREE.Color(0.06 + 3.2 * a, 0.06 + 2.0 * a, 0.1 + 0.8 * a));
    }
    if (lampsDirty || this.lamps.some(l => l.flicker > 0)) this.lampGlass.instanceColor.needsUpdate = true;
    // tree
    this.treeLevel += clamp(this.treeTarget - this.treeLevel, -dt * 0.5, dt * 0.35);
    const tb = this.tree.bulbsWorld, bm = this.tree.bulbMesh;
    const col = new THREE.Color();
    for (let i = 0; i < tb.length; i++) {
      const order = i / tb.length;
      const on = smoothstep(order - 0.05, order + 0.05, this.treeLevel * 1.1);
      const tw = 0.7 + 0.3 * Math.sin(t * (2 + (i % 5) * 0.4) + i * 1.7);
      const fest = this.festival > 0 ? 0.6 + 0.4 * Math.sin(t * 6 - i * 0.35) : 1;
      const c = BULB_COLORS[(i + (this.festival > 0 ? Math.floor(t * 2) : 0)) % BULB_COLORS.length];
      const k = on * tw * fest;
      col.setRGB(0.08 + c.r * 3.4 * k, 0.06 + c.g * 3.4 * k, 0.05 + c.b * 3.4 * k);
      bm.setColorAt(i, col);
      G.setColor(tb[i].glow, c); G.set(tb[i].glow, k * 0.9);
    }
    bm.instanceColor.needsUpdate = true;
    const starOn = smoothstep(0.85, 1, this.treeLevel);
    this.tree.star.rotation.y = t * 0.5;
    this.tree.star.material.emissiveIntensity = 0.05 + starOn * 3.5;
    G.set(this.tree.starGlow, starOn * (0.6 + 0.15 * Math.sin(t * 2)), 5 + this.festival * 2);
    this.treeLight.intensity = Math.min(1, this.treeLevel) * 55;
    // gates
    for (const g of this.gates) {
      g.lit += clamp(g.target - g.lit, -dt, dt);
      g.mat.emissiveIntensity = 0.12 + g.lit * 2.6;
      G.set(g.glow, g.lit * (0.85 + 0.15 * Math.sin(t * 4 + g.s)));
    }
    // sky
    this.sky.uniforms.uAurora.value += (this.auroraTarget - this.sky.uniforms.uAurora.value) * Math.min(1, dt * 0.4);
    // clock: real local time
    const now = new Date();
    const hrs = now.getHours() % 12 + now.getMinutes() / 60, mins = now.getMinutes() + now.getSeconds() / 60;
    this.tower.hourHand.rotation.z = -(hrs / 12) * TAU;
    this.tower.minHand.rotation.z = -(mins / 60) * TAU;
    for (const b of this.tower.bells) { b.vel += (-14 * b.swing - 1.1 * b.vel) * dt; b.swing += b.vel * dt; b.pivot.rotation.x = b.swing; }
    this.mill.hub.rotation.z += dt * (0.35 + this.festival * 0.8);
    // cabinet doors
    for (const d of this.cabinet.doors) { d.open += (d.target - d.open) * Math.min(1, dt * 4); d.pivot.rotation.y = -d.open * 1.9; }
    // snowmen rebuild
    for (const sm of this.snowmen) {
      if (sm.broken > 0) {
        sm.timer -= dt;
        if (sm.timer < 1.2) { sm.group.visible = true; const k = clamp(1 - sm.timer / 1.2, 0, 1); sm.group.scale.setScalar(Math.max(0.01, k)); }
        if (sm.timer <= 0) { sm.broken = 0; sm.group.scale.setScalar(1); }
      }
    }
    // people
    for (const n of this.npcs.values()) animatePerson(n.obj, t, dt, { wave: n.wave, bounce: this.festival * 0.6 });
    // effects
    this.fx.spray.update(dt); this.fx.smoke.update(dt); this.fx.sparks.update(dt);
    G.flush();
    this.snow.update(t, camera.position);
    this.trail.update(dt);
    // light pools near the focus
    this.poolT = (this.poolT || 0) - dt;
    if (this.poolT <= 0 && focus) { this.poolT = 0.2; this.updatePools(focus); }
  }

  updatePools(focus) {
    const cands = [];
    for (const l of this.lamps) if (l.lit > 0.05) cands.push([l.head.x, l.head.y - 0.5, l.head.z, 8.5 * Math.sqrt(l.lit)]);
    for (const h of this.houses.values()) if (h.lit > 0.4) cands.push([h.door.x, h.door.y + 1.6, h.door.z, 6.5 * h.lit]);
    cands.push([this.bakery.door.x, this.bakery.door.y + 2, this.bakery.door.z, 11]);
    if (this.treeLevel > 0.05) cands.push([TREE.x, 5, TREE.z, 18 * this.treeLevel], [TREE.x, 1.5, TREE.z + 8, 9 * this.treeLevel], [TREE.x, 1.5, TREE.z - 8, 9 * this.treeLevel]);
    for (const g of this.gates) if (g.lit > 0.05) cands.push([g.pos.x, g.pos.y - 1.5, g.pos.z, 7 * g.lit]);
    if (this.extraPools) cands.push(...this.extraPools);
    cands.sort((a, b) => ((a[0] - focus.x) ** 2 + (a[2] - focus.z) ** 2) - ((b[0] - focus.x) ** 2 + (b[2] - focus.z) ** 2));
    const u = poolUniforms.uPools.value;
    for (let i = 0; i < POOL_COUNT; i++) {
      const c = cands[i];
      if (c) u[i].set(c[0], c[1], c[2], Math.max(0.01, c[3])); else u[i].set(0, -999, 0, 0.001);
    }
  }
}
