import * as THREE from 'three';
import { track, ramps, groundHeight } from '../terrain.js';
import { HOUSES, TRACK_HALF } from '../layout.js';
import { clamp, lerp, rng, TAU, easeOut } from '../util.js';
import { mat4 } from '../builders/kit.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const GIFT_COLORS = ['#e0383a', '#55cfae', '#ffc94d', '#a77ae6', '#5f9cf5', '#f78fb0'];
const START_S = 7;
const MAX_STACK = 8;

// The sled delivery run: catch gifts along the course and toss them into chimneys.
export class SledRun {
  constructor(g) {
    this.g = g; // game context
    const { world } = g;
    this.length = track.length;
    // gifts as two instanced meshes (box + ribbon) and halo glows
    const N = this.N = 64;
    const boxGeo = new THREE.BoxGeometry(0.72, 0.72, 0.72);
    const ribGeo = new THREE.BoxGeometry(0.76, 0.76, 0.18);
    const ribGeo2 = new THREE.BoxGeometry(0.18, 0.76, 0.76);
    const merged = mergeGeos([ribGeo, ribGeo2]);
    this.boxes = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ roughness: 0.3, envMapIntensity: 1.5, emissive: '#ffffff', emissiveIntensity: 0.12 }), N);
    this.ribbons = new THREE.InstancedMesh(merged, world.M.gold, N);
    this.boxes.castShadow = true;
    for (let i = 0; i < N; i++) this.boxes.setColorAt(i, new THREE.Color(GIFT_COLORS[i % GIFT_COLORS.length]));
    this.boxes.visible = this.ribbons.visible = false;
    world.scene.add(this.boxes, this.ribbons);
    this.glows = [];
    for (let i = 0; i < N; i++) this.glows.push(world.fx.glow.add(V(0, -100, 0), '#ffd58a', 2.2, 0));
    // tossed gifts in flight
    this.flying = [];
    this.flyPool = [];
    for (let i = 0; i < 6; i++) {
      const gm = new THREE.Group();
      const b = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: GIFT_COLORS[i % 6], roughness: 0.3, emissive: GIFT_COLORS[i % 6], emissiveIntensity: 0.3 }));
      const r = new THREE.Mesh(merged, world.M.gold);
      gm.add(b, r); gm.scale.setScalar(0.7); gm.visible = false;
      world.scene.add(gm);
      this.flyPool.push(gm);
    }
    this.active = false;
  }

  layout(seed) {
    const R = rng(seed);
    const gifts = [];
    let s = 26;
    while (s < this.length - 30) {
      const pattern = R();
      const u0 = (R() * 2 - 1) * (TRACK_HALF - 1.4);
      if (pattern < 0.45) { // a short line
        for (let k = 0; k < 3; k++) gifts.push({ s: s + k * 3.2, u: u0, h: 0.9 });
        s += 22 + R() * 10;
      } else if (pattern < 0.75) { // a slalom pair
        gifts.push({ s, u: -2.4, h: 0.9 }, { s: s + 7, u: 2.4, h: 0.9 });
        s += 24 + R() * 8;
      } else {
        gifts.push({ s, u: u0, h: 0.9 });
        s += 16 + R() * 8;
      }
    }
    // high gifts after each ramp reward a jump
    for (const r of ramps) for (let k = 0; k < 3; k++) gifts.push({ s: r.s + 7 + k * 3.4, u: r.u, h: 3.0 + Math.sin((k + 1) / 4 * Math.PI) * 1.4, high: true });
    gifts.sort((a, b) => a.s - b.s);
    // drop gifts sitting on a snowman
    const out = [];
    for (const gft of gifts) {
      const f = track.frame(gft.s);
      const p = V(f.x + f.nx * gft.u, f.y + gft.h, f.z + f.nz * gft.u);
      if (this.g.world.snowmen.some(sm => sm.course && Math.hypot(sm.x - p.x, sm.z - p.z) < 2.2)) continue;
      out.push({ ...gft, p, base: p.clone(), taken: false, spin: R() * TAU });
      if (out.length >= this.N) break;
    }
    return out;
  }

  start() {
    const { world, sled, rig, audio, ui, save } = this.g;
    this.active = true;
    this.phase = 'count';
    this.countT = 3.2;
    this.lastCount = 4;
    this.t = 0;
    this.score = 0; this.combo = 0; this.bestCombo = 0;
    this.stack = 0; this.caught = 0; this.delivered = 0; this.perfects = 0; this.newHouses = 0;
    this.airBonus = 0;
    this.gifts = this.layout(1000 + save.run.runs * 31);
    this.houses = [];
    for (const h of HOUSES) {
      if (!h.deliver) continue;
      const wh = world.houses.get(h.id);
      const nr = track.nearest(h.x, h.z, 30);
      if (!nr) continue;
      this.houses.push({ id: h.id, name: h.name, s: nr.s, chimney: wh.chimney, done: false, state: 'ahead' });
    }
    this.houses.sort((a, b) => a.s - b.s);
    this.gatesPassed = new Set();
    this.gateHint = false;
    sled.mode = 'run';
    sled.trackS = START_S;
    const f = track.frame(START_S);
    sled.place(f.x, f.z, Math.atan2(f.tx, f.tz));
    sled.vyPrev = 0;
    rig.mode = 'follow';
    rig.snapBehind(sled);
    this.boxes.visible = this.ribbons.visible = true;
    this.syncGifts(0);
    this.setStack(0);
    document.getElementById('runhud').classList.remove('hidden');
    document.getElementById('t-act').textContent = '投递'; document.getElementById('t-act').style.opacity = 1;
    this.updateHud();
    audio.setSong('jingle');
    ui.objective('');
  }

  setStack(n) {
    this.stack = clamp(n, 0, MAX_STACK);
    const gs = this.g.sled.obj.userData.gifts;
    gs.forEach((m, i) => { m.visible = i < this.stack; });
  }

  syncGifts(t) {
    const m = new THREE.Matrix4();
    this.gifts.forEach((gft, i) => {
      if (gft.taken) {
        gft.pop = (gft.pop || 0) + 0.016;
        const k = clamp(gft.pop * 5, 0, 1);
        m.compose(gft.p, new THREE.Quaternion(), V(1, 1, 1).multiplyScalar(Math.max(0.001, 1 - k)));
        this.g.world.fx.glow.set(this.glows[i], 0);
      } else {
        const y = gft.base.y + Math.sin(t * 2.2 + gft.spin) * 0.18;
        gft.p.y = y;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, t * 1.4 + gft.spin, 0.1));
        m.compose(gft.p, q, V(1, 1, 1));
        this.g.world.fx.glow.setPos(this.glows[i], gft.p);
        this.g.world.fx.glow.set(this.glows[i], gft.high ? 0.95 : 0.6, gft.high ? 3 : 2.2);
      }
      this.boxes.setMatrixAt(i, m); this.ribbons.setMatrixAt(i, m);
    });
    for (let i = this.gifts.length; i < this.N; i++) { m.makeScale(0, 0, 0); this.boxes.setMatrixAt(i, m); this.ribbons.setMatrixAt(i, m); this.g.world.fx.glow.set(this.glows[i], 0); }
    this.boxes.instanceMatrix.needsUpdate = true; this.ribbons.instanceMatrix.needsUpdate = true;
    this.boxes.count = this.ribbons.count = Math.max(1, this.gifts.length);
  }

  addScore(n, label, pos, big = false) {
    const mult = 1 + Math.min(this.combo, 20) * 0.1;
    const pts = Math.round(n * mult);
    this.score += pts;
    if (label && pos) this.g.floatAt(pos, `${label} +${pts}`, big);
  }

  update(dt, input) {
    const g = this.g, { world, sled, audio, ui, rig } = g;
    this.t += dt;
    this.syncGifts(this.t);
    if (this.phase === 'count') {
      this.countT -= dt;
      const n = Math.ceil(this.countT - 0.2);
      if (n !== this.lastCount) {
        this.lastCount = n;
        const el = document.getElementById('run-count');
        el.textContent = n > 0 ? String(n) : '出发！';
        el.style.animation = 'none'; void el.offsetWidth; el.style.animation = 'pop .5s ease';
        audio.play('towerbell', { note: n > 0 ? 72 : 84, v: 0.2 });
      }
      if (this.countT <= 0) { this.phase = 'go'; setTimeout(() => { document.getElementById('run-count').textContent = ''; }, 600); }
      sled.update(dt, { steer: 0, throttle: 0, boost: false, jump: false });
      sled.vel.set(0, 0, 0);
      return;
    }
    if (this.phase === 'end') {
      sled.update(dt, { steer: 0, throttle: -0.6, boost: false, jump: false });
      return;
    }
    const ev = sled.update(dt, input);
    for (const e of ev) this.onSledEvent(e);
    const S = sled.trackS;
    // catch gifts
    const sp = sled.pos;
    for (const gft of this.gifts) {
      if (gft.taken || Math.abs(gft.s - S) > 12) continue;
      const d = Math.hypot(gft.p.x - sp.x, (gft.p.y - (sp.y + 0.9)) * 0.8, gft.p.z - sp.z);
      if (d < 1.9) {
        gft.taken = true; gft.pop = 0;
        this.caught++; this.combo++;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        if (this.stack < MAX_STACK) this.setStack(this.stack + 1);
        audio.play('catch', { step: Math.min(this.combo, 12) });
        world.burst(gft.p, 18, 4, [[1, 0.85, 0.5], [1, 1, 0.8]]);
        this.addScore(gft.high ? 120 : 50, gft.high ? '空中接礼' : '', gft.p);
        this.pulseCombo();
      }
    }
    // chimneys
    let target = null;
    for (const h of this.houses) {
      if (h.done) continue;
      const ds = h.s - S;
      if (ds < -6) { if (h.state !== 'passed') { h.state = 'passed'; } continue; }
      if (ds < 36 && !target) target = h;
    }
    this.target = target;
    if (input.toss) this.toss();
    // lamps light up behind the sled
    const lit = world.lightLampsUpTo(S + 4);
    if (lit) { audio.play('lamp', { step: (this.lampStep = ((this.lampStep || 0) + 1) % 8) }); }
    if (S + 4 > g.save.lampS) g.save.lampS = S + 4;
    // gates
    world.gates.forEach((gate, i) => {
      if (this.gatesPassed.has(i)) return;
      if (Math.abs(gate.s - S) < 1.6) {
        this.gatesPassed.add(i);
        if (gate.target > 0.5) {
          sled.boostT = 1.1; audio.play('boost'); world.burst(gate.pos, 50, 7);
          g.floatAt(gate.pos, '彩门加速！', true);
          this.addScore(80);
        } else if (!this.gateHint) {
          this.gateHint = true; ui.toast('这道彩门的灯笼还暗着 · 去冰湖灯谜点亮它能加速');
        }
      }
    });
    // flying gifts
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt;
      const k = clamp(f.t / f.dur, 0, 1);
      const p = V().lerpVectors(f.from, f.to, k); p.y += Math.sin(k * Math.PI) * f.arc;
      f.obj.position.copy(p); f.obj.rotation.set(f.t * 7, f.t * 5, 0);
      if (k >= 1) {
        f.obj.visible = false; this.flyPool.push(f.obj); this.flying.splice(i, 1);
        if (f.hit) this.deliver(f.house, f.quality);
        else { world.snowPuff(f.to, 20, 3); audio.play('poof'); }
      }
    }
    // runner hiss + sleigh bells
    audio.setSledSpeed(sled.speed);
    if (S > this.length - 8 || sled.pos.distanceTo(V(track.px[track.n - 1], sled.pos.y, track.pz[track.n - 1])) < 5) this.finish();
    this.updateHud();
  }

  toss() {
    const g = this.g, { world, sled, audio, ui } = g;
    const h = this.target;
    if (!this.stack) { if (h) { ui.toast('雪橇上没有礼物了 · 先接住路上的礼物'); audio.play('miss'); } return; }
    if (!h) return;
    const ds = h.s - sled.trackS;
    const quality = Math.abs(ds) < 3.6 ? 'perfect' : (ds > -6 && ds < 11) ? 'good' : 'miss';
    this.setStack(this.stack - 1);
    audio.play('toss');
    const obj = this.flyPool.pop();
    if (!obj) return;
    obj.visible = true;
    const from = sled.pos.clone().add(V(0, 1.6, 0));
    let to = h.chimney.clone().add(V(0, 0.3, 0));
    const hit = quality !== 'miss';
    if (!hit) { const f = sled.forward(); to = sled.pos.clone().addScaledVector(f, 10).add(V((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4)); to.y = groundHeight(to.x, to.z); }
    const dur = clamp(from.distanceTo(to) / 26, 0.4, 0.95);
    this.flying.push({ obj, from, to, t: 0, dur, arc: 3 + from.distanceTo(to) * 0.12, hit, house: h, quality });
    if (hit) h.done = true; // reserve the chimney
    else { this.combo = 0; g.floatAt(from, '太早了', false); }
  }

  deliver(h, quality) {
    const g = this.g, { world, audio, save } = g;
    this.delivered++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const first = !save.houses[h.id];
    save.houses[h.id] = 1;
    if (first) this.newHouses++;
    world.setHouseLit(h.id, 1);
    const wh = world.houses.get(h.id);
    world.burst(h.chimney.clone().add(V(0, 0.6, 0)), quality === 'perfect' ? 90 : 50, quality === 'perfect' ? 9 : 6);
    world.fx.smoke.emit(h.chimney.x, h.chimney.y + 0.4, h.chimney.z, 0, 3, 0, { color: [1, 0.85, 0.6], size: 2.4, life: 1.6, alpha: 0.6, drag: 1, gravity: 0, grow: 2 });
    if (quality === 'perfect') { this.perfects++; audio.play('perfect'); this.addScore(600, '完美投递', wh.chimney, true); g.rig.shake = 0.4; }
    else { audio.play('deliver', { step: this.delivered % 5 }); this.addScore(300, '送达', wh.chimney); }
    audio.layers.bells = Math.min(1, Object.keys(save.houses).length / 8);
    g.onHouseLit && g.onHouseLit(h.id);
    this.pulseCombo();
  }

  onSledEvent(e) {
    const g = this.g, { world, audio } = g;
    if (e.type === 'jump' || e.type === 'launch') audio.play('jump');
    if (e.type === 'land') {
      audio.play('land');
      world.snowPuff(g.sled.pos.clone(), 30, 4, 1.1);
      if (e.crash) { this.combo = 0; g.floatAt(g.sled.pos, '摔了一跤', false); return; }
      if (e.air > 0.7) this.addScore(Math.round(e.air * 120), e.spins ? `转体 ${e.spins * 360}°` : `飞跃 ${e.air.toFixed(1)}s`, g.sled.pos.clone().add(V(0, 2, 0)), e.spins > 0);
      if (e.spins) { this.addScore(250 * e.spins); audio.play('perfect'); }
    }
    if (e.type === 'hit') {
      if (e.tag === 'snowman' && world.breakSnowman(e.ref)) {
        audio.play('poof'); this.combo = 0;
        if (this.stack > 0) { this.setStack(this.stack - 1); g.floatAt(g.sled.pos.clone().add(V(0, 2, 0)), '撞到雪人 · 掉了一个礼物'); }
        g.rig.shake = 0.5;
      } else if (e.speed > 3) {
        audio.play('bump'); g.rig.shake = Math.min(0.6, e.speed / 20);
        if (e.tag === 'lamp') world.bumpLamp(e.ref);
      }
    }
  }

  pulseCombo() {
    const el = document.getElementById('run-combo');
    el.textContent = this.combo >= 2 ? `连击 ×${this.combo}` : '';
    el.style.transform = 'scale(1.25)';
    setTimeout(() => { el.style.transform = ''; }, 120);
  }
  updateHud() {
    document.getElementById('run-gifts').textContent = this.stack;
    document.getElementById('run-del').textContent = `${this.delivered}/${this.houses.length}`;
    document.getElementById('run-score').textContent = this.score;
    document.getElementById('run-prog').style.width = (clamp(this.g.sled.trackS / this.length, 0, 1) * 100).toFixed(1) + '%';
  }
  // Screen-space chimney ring; called by the main loop after the camera moved.
  drawReticle(project) {
    const r = document.getElementById('reticle');
    const h = this.active && this.phase === 'go' ? this.target : null;
    if (!h) { r.classList.add('hidden'); return; }
    const sp = project(h.chimney.clone().add(V(0, 0.6, 0)));
    if (!sp) { r.classList.add('hidden'); return; }
    const ds = h.s - this.g.sled.trackS;
    const q = Math.abs(ds) < 3.6 ? 'perfect' : (ds > -6 && ds < 11) ? 'good' : 'far';
    r.classList.remove('hidden', 'good', 'perfect'); if (q !== 'far') r.classList.add(q);
    r.style.left = sp.x + 'px'; r.style.top = sp.y + 'px';
    const rad = 22 + Math.max(0, ds) * 3.2;
    const b = r.querySelector('b');
    b.style.width = b.style.height = rad * 2 + 'px'; b.style.left = b.style.top = -rad + 'px';
    r.querySelector('span').textContent = this.stack ? (q === 'perfect' ? '就是现在！' : q === 'good' ? `${h.name} · 投！` : h.name) : '没有礼物了';
  }

  finish() {
    if (this.phase === 'end') return;
    this.phase = 'end';
    const g = this.g, { save, audio } = g;
    save.run.runs++;
    const newBest = this.score > save.run.best;
    save.run.best = Math.max(save.run.best, this.score);
    save.run.bestDelivered = Math.max(save.run.bestDelivered, this.delivered);
    save.run.bestCombo = Math.max(save.run.bestCombo, this.bestCombo);
    const earned = !save.lights.sledrun && this.delivered >= 3;
    if (earned) save.lights.sledrun = true;
    g.persist(true);
    audio.play('solve');
    const lit = Object.keys(save.houses).length;
    const stars = this.delivered >= 12 ? 3 : this.delivered >= 7 ? 2 : this.delivered >= 3 ? 1 : 0;
    setTimeout(() => {
      this.cleanup();
      g.showResults({
        title: '雪橇速递 · 完成', stars,
        stats: [['得分', this.score], ['最高分', save.run.best], ['送达', `${this.delivered} 户`], ['完美', this.perfects], ['接到礼物', this.caught], ['最高连击', this.bestCombo], ['村里亮灯', `${lit}/15`]],
        note: (newBest && save.run.runs > 1 ? '<b>新纪录！</b> ' : '') + (earned ? '你点亮了 <b>速递之灯</b>！' : this.delivered < 3 && !save.lights.sledrun ? '送达 3 户就能点亮速递之灯，再试一次吧。' : this.newHouses ? `新点亮了 ${this.newHouses} 户人家的窗。` : '每一户收到礼物的人家，窗子都会一直亮着。'),
        earned: earned ? 'sledrun' : null,
        again: () => g.startRun(),
      });
    }, 1200);
  }
  cleanup() {
    this.active = false;
    this.boxes.visible = this.ribbons.visible = false;
    for (let i = 0; i < this.N; i++) this.g.world.fx.glow.set(this.glows[i], 0);
    for (const f of this.flying) { f.obj.visible = false; this.flyPool.push(f.obj); }
    this.flying.length = 0;
    document.getElementById('runhud').classList.add('hidden');
    document.getElementById('reticle').classList.add('hidden');
    document.getElementById('run-combo').textContent = '';
    this.g.sled.mode = 'free';
    this.g.audio.setSledSpeed(0);
  }
  abort() { if (!this.active) return; this.phase = 'end'; this.cleanup(); }
}

function mergeGeos(list) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of list) {
    const gi = g.index ? g : g;
    const p = gi.attributes.position, n = gi.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    const ix = gi.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
