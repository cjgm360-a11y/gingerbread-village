import * as THREE from 'three';
import { ICE_GRID, LAKE, GATES } from '../layout.js';
import { slide, solved, hint, DIRS, campaignLevel, dailyLevel, lanternsLit } from './icelogic.js';
import { el, clamp, easeOut } from '../util.js';
import { dateKey } from '../calendar.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { cx, cz, n: N, cell: CELL } = ICE_GRID;
const cellPos = (c, y = LAKE.y) => V(cx + ((c % N) - (N - 1) / 2) * CELL, y, cz + (Math.floor(c / N) - (N - 1) / 2) * CELL);
const ARROWS = { up: '↑', down: '↓', left: '←', right: '→' };

// Ice-lake lantern puzzle played on the frozen lake itself.
export class IcePuzzle {
  constructor(G) {
    this.G = G;
    this.active = false;
    this.group = new THREE.Group();
    this.group.visible = false;
    G.world.scene.add(this.group);
    const M = G.world.M;
    this.mats = {
      block: new THREE.MeshStandardMaterial({ color: '#bfe3ff', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.82, emissive: '#3a6fb0', emissiveIntensity: 0.35, envMapIntensity: 2 }),
      paper: new THREE.MeshStandardMaterial({ color: '#e0473f', roughness: 0.55, emissive: '#ff6a3a', emissiveIntensity: 0.6 }),
      hole: new THREE.MeshBasicMaterial({ color: '#7fe9ff', transparent: true, opacity: 0.85 }),
      grid: new THREE.LineBasicMaterial({ color: '#d8f0ff', transparent: true, opacity: 0.22 }),
      gold: M.gold, snow: M.snow,
    };
    this.geo = {
      block: new THREE.BoxGeometry(CELL * 0.86, 1.3, CELL * 0.86),
      cap: new THREE.SphereGeometry(CELL * 0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      lantern: new THREE.SphereGeometry(0.78, 18, 12),
      lcap: new THREE.CylinderGeometry(0.45, 0.55, 0.14, 12),
      hole: new THREE.RingGeometry(0.55, 0.95, 32),
      disc: new THREE.CircleGeometry(0.55, 32),
    };
    // grid lines on the ice
    const pts = [];
    const h = (N / 2) * CELL;
    for (let i = 0; i <= N; i++) { const o = -h + i * CELL; pts.push(cx + o, LAKE.y + 0.02, cz - h, cx + o, LAKE.y + 0.02, cz + h, cx - h, LAKE.y + 0.02, cz + o, cx + h, LAKE.y + 0.02, cz + o); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.gridLines = new THREE.LineSegments(lg, this.mats.grid);
    this.root = new THREE.Group();
    this.group.add(this.gridLines, this.root);
    this.glows = Array.from({ length: 8 }, () => G.world.fx.glow.add(V(0, -100, 0), '#ff9a4a', 3, 0));
    this.holeGlows = Array.from({ length: 4 }, () => G.world.fx.glow.add(V(0, -100, 0), '#7fe9ff', 3.2, 0));
  }

  enter(levelIndex) {
    const G = this.G;
    this.active = true;
    this.group.visible = true;
    const solvedList = G.save.ice.solved;
    if (levelIndex === undefined) { levelIndex = 0; while (solvedList.includes(levelIndex) && levelIndex < 7) levelIndex++; }
    this.buildUi();
    this.load(levelIndex);
    G.rig.moveTo(V(cx, 24, cz + 15.5), V(cx, LAKE.y, cz + 0.8), 1.6, { fov: 50 });
    G.input.lookEnabled = false;
    G.input.joyEnabled = false;
    G.audio.play('open');
    G.sledObj.visible = false;
  }
  load(idx) {
    const daily = idx === 'daily';
    const lv = daily ? dailyLevel(dateKey(this.G.now())) : campaignLevel(idx);
    this.lv = lv; this.idx = idx;
    this.state = lv.start.slice();
    this.history = [];
    this.moves = 0;
    this.sel = 0;
    this.anim = null;
    this.done = false;
    // rebuild meshes
    this.root.clear();
    for (const c of lv.blocks) {
      const p = cellPos(c);
      const b = new THREE.Mesh(this.geo.block, this.mats.block); b.position.copy(p).add(V(0, 0.6, 0)); b.rotation.y = (c * 0.37) % 0.3 - 0.15; b.castShadow = true;
      const cap = new THREE.Mesh(this.geo.cap, this.mats.snow); cap.position.copy(p).add(V(0, 1.25, 0)); cap.scale.y = 0.45;
      this.root.add(b, cap);
    }
    this.holes = lv.targets.map((c, i) => {
      const p = cellPos(c, LAKE.y + 0.03);
      const ring = new THREE.Mesh(this.geo.hole, this.mats.hole.clone()); ring.rotation.x = -Math.PI / 2; ring.position.copy(p);
      const disc = new THREE.Mesh(this.geo.disc, new THREE.MeshBasicMaterial({ color: '#0d2a55' })); disc.rotation.x = -Math.PI / 2; disc.position.copy(p).add(V(0, -0.005, 0));
      this.root.add(ring, disc);
      return { c, ring, p };
    });
    this.lanterns = this.state.map((c, i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.geo.lantern, this.mats.paper.clone()); body.position.y = 0.8; body.scale.set(1, 0.82, 1); body.castShadow = true;
      const t = new THREE.Mesh(this.geo.lcap, this.mats.gold); t.position.y = 1.45;
      const b = new THREE.Mesh(this.geo.lcap, this.mats.gold); b.position.y = 0.15;
      g.add(body, t, b);
      g.position.copy(cellPos(c));
      this.root.add(g);
      return { g, body, lit: 0 };
    });
    this.refreshUi();
  }
  buildUi() {
    const box = document.getElementById('ice-ui');
    box.innerHTML = '';
    box.classList.remove('hidden');
    this.uiLevels = el('div', { class: 'ice-levels' });
    this.uiInfo = el('div', { class: 'ice-card' });
    const top = el('div', { class: 'ice-top' }, [el('div', { class: 'ice-card' }, [el('b', { text: '冰湖灯谜' }), el('div', { class: 'ice-levels-wrap' }, [this.uiLevels])]), this.uiInfo]);
    const btn = (label, fn, cls = '') => el('button', { class: 'btn small ' + cls, text: label, onclick: fn });
    const bottom = el('div', { class: 'ice-bottom' }, [
      btn('撤销', () => this.undo()), btn('重来', () => this.reset()), btn('提示', () => this.showHint(), 'mint'), btn('离开冰面', () => this.G.exitIce(), 'primary'),
    ]);
    this.uiHelp = el('div', { class: 'ice-help', text: '点选灯笼，再点箭头（或用方向键 / 滑动）推它。灯笼会一直滑到撞上东西，滑过发光的冰洞就会落进去点亮。' });
    this.uiArrows = el('div', { class: 'ice-arrows' });
    for (const d of Object.keys(DIRS)) this.uiArrows.append(el('button', { class: 'ice-arrow', 'data-d': d, text: ARROWS[d], onclick: () => this.push(d) }));
    box.append(top, this.uiHelp, bottom, this.uiArrows);
    this.refreshUi();
  }
  refreshUi() {
    if (!this.uiLevels || !this.lv) return;
    const s = this.G.save.ice;
    this.uiLevels.innerHTML = '';
    for (let i = 0; i < 8; i++) {
      const unlocked = i === 0 || s.solved.includes(i - 1) || s.solved.includes(i);
      this.uiLevels.append(el('button', { class: 'ice-lv' + (s.solved.includes(i) ? ' done' : '') + (this.idx === i ? ' cur' : ''), text: String(i + 1), disabled: unlocked ? null : true, title: `第 ${i + 1} 题`, onclick: () => this.load(i) }));
    }
    const today = dateKey(this.G.now());
    this.uiLevels.append(el('button', { class: 'ice-lv daily' + (this.idx === 'daily' ? ' cur' : '') + (s.daily === today ? ' done' : ''), text: '每日', title: '每天一道新题', onclick: () => this.load('daily') }));
    const lit = lanternsLit(this.lv, this.state).filter(Boolean).length;
    this.uiInfo.innerHTML = `<small>${this.idx === 'daily' ? '今日灯谜' : `第 ${this.idx + 1} 题 · 点亮第 ${this.idx + 1} 道彩门`}</small><br><b>步数 ${this.moves}</b> <small>（最少 ${this.lv.par} 步）</small> · 灯笼 ${lit}/${this.lv.targets.length}`;
  }
  pick(x, y) {
    // choose the lantern closest to the tap on screen
    let best = -1, bd = 60;
    const lit = lanternsLit(this.lv, this.state);
    this.lanterns.forEach((L, i) => {
      if (lit[i]) return;
      const s = this.G.project(L.g.position.clone().add(V(0, 0.6, 0)));
      if (!s) return;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { this.sel = best; this.G.audio.play('click'); return true; }
    return false;
  }
  cycle() {
    const lit = lanternsLit(this.lv, this.state);
    for (let k = 1; k <= this.state.length; k++) { const i = (this.sel + k) % this.state.length; if (!lit[i]) { this.sel = i; break; } }
  }
  push(dir) {
    if (this.anim || this.done) return;
    const r = slide(this.lv, this.state, this.sel, DIRS[dir]);
    if (!r) { this.G.audio.play('thunk'); this.nudge = { i: this.sel, d: DIRS[dir], t: 0 }; return; }
    this.history.push(this.state.slice());
    const from = this.state[this.sel];
    this.state[this.sel] = r.to;
    this.moves++;
    this.anim = { i: this.sel, from: cellPos(from), to: cellPos(r.to), t: 0, dur: 0.12 + r.path.length * 0.085, hole: this.lv.targets.includes(r.to) };
    this.G.audio.play('slide');
    this.refreshUi();
  }
  undo() { if (this.anim || !this.history.length || this.done) return; this.state = this.history.pop(); this.moves++; this.snap(); this.G.audio.play('click'); }
  reset() { if (this.anim) return; this.state = this.lv.start.slice(); this.history = []; this.moves = 0; this.done = false; this.snap(); this.G.audio.play('click'); }
  snap() { this.lanterns.forEach((L, i) => L.g.position.copy(cellPos(this.state[i]))); const lit = lanternsLit(this.lv, this.state); this.lanterns.forEach((L, i) => { if (!lit[i]) L.lit = 0; }); if (lit[this.sel]) this.cycle(); this.refreshUi(); }
  showHint() {
    const h = hint(this.lv, this.state);
    if (!h) return;
    const i = this.state.indexOf(h.from);
    this.sel = i;
    this.hintDir = { d: h.dir, t: 2.2 };
    this.G.ui.toast(`试试把这只灯笼往${{ up: '上', down: '下', left: '左', right: '右' }[h.dir]}推`);
  }
  onKey(code) {
    const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
    if (map[code]) this.push(map[code]);
    else if (code === 'Tab' || code === 'Space') this.cycle();
    else if (code === 'KeyZ' || code === 'Backspace') this.undo();
    else if (code === 'KeyR') this.reset();
  }
  onSwipe(dx, dy) { this.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); }

  update(dt, t) {
    if (!this.active) return;
    const G = this.G, glow = G.world.fx.glow;
    if (this.anim) {
      const a = this.anim;
      a.t += dt;
      const k = clamp(a.t / a.dur, 0, 1);
      const L = this.lanterns[a.i];
      L.g.position.lerpVectors(a.from, a.to, easeOut(k));
      L.g.rotation.z = Math.sin(k * Math.PI) * 0.12;
      if (Math.random() < 0.6) G.world.fx.spray.emit(L.g.position.x, LAKE.y + 0.1, L.g.position.z, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), { color: [0.85, 0.95, 1], size: 0.35, life: 0.5, alpha: 0.6, drag: 3, gravity: -1 });
      if (k >= 1) {
        this.anim = null;
        if (a.hole) { G.audio.play('lantern'); G.world.burst(a.to.clone().add(V(0, 1, 0)), 40, 5); }
        else G.audio.play('thunk');
        if (lanternsLit(this.lv, this.state)[this.sel]) this.cycle();
        this.refreshUi();
        if (solved(this.lv, this.state)) this.win();
      }
    }
    if (this.nudge) { this.nudge.t += dt; const L = this.lanterns[this.nudge.i]; const off = Math.sin(Math.min(1, this.nudge.t / 0.2) * Math.PI) * 0.18; L.g.position.copy(cellPos(this.state[this.nudge.i])).add(V(this.nudge.d[0] * off, 0, this.nudge.d[1] * off)); if (this.nudge.t > 0.2) this.nudge = null; }
    const lit = lanternsLit(this.lv, this.state);
    this.lanterns.forEach((L, i) => {
      const on = lit[i] && !(this.anim && this.anim.i === i);
      L.lit += ((on ? 1 : 0) - L.lit) * Math.min(1, dt * 3);
      L.body.material.emissiveIntensity = 0.6 + L.lit * 2.6 + (i === this.sel && !on ? 0.35 + 0.25 * Math.sin(t * 6) : 0);
      L.g.position.y = LAKE.y + (on ? -0.35 * L.lit : 0) + (i === this.sel && !on && !this.anim ? 0.08 + Math.sin(t * 5) * 0.06 : 0);
      glow.setPos(this.glows[i], L.g.position.clone().add(V(0, 0.9, 0)));
      glow.set(this.glows[i], 0.25 + L.lit * 0.9, 2.4 + L.lit * 2.5);
    });
    for (let i = this.lanterns.length; i < 8; i++) glow.set(this.glows[i], 0);
    this.holes.forEach((h, i) => {
      const filled = this.state.includes(h.c);
      h.ring.material.opacity = filled ? 0.15 : 0.6 + 0.3 * Math.sin(t * 3 + i);
      glow.setPos(this.holeGlows[i], h.p.clone().add(V(0, 0.3, 0)));
      glow.set(this.holeGlows[i], filled ? 0 : 0.45 + 0.2 * Math.sin(t * 3 + i));
    });
    for (let i = this.holes.length; i < 4; i++) glow.set(this.holeGlows[i], 0);
    // arrows around the selected lantern
    const L = this.lanterns[this.sel];
    const showArrows = !this.anim && !this.done && L && !lit[this.sel];
    this.uiArrows.style.display = showArrows ? '' : 'none';
    if (showArrows) {
      const c = this.state[this.sel];
      for (const b of this.uiArrows.children) {
        const d = DIRS[b.dataset.d];
        const ok = !!slide(this.lv, this.state, this.sel, d);
        const s = G.project(cellPos(c).add(V(d[0] * CELL * 0.85, 0.5, d[1] * CELL * 0.85)));
        if (!s) continue;
        b.style.left = s.x + 'px'; b.style.top = s.y + 'px';
        b.style.opacity = ok ? 1 : 0.3;
        b.style.transform = this.hintDir && this.hintDir.d === b.dataset.d ? `scale(${1.2 + 0.15 * Math.sin(t * 10)})` : '';
      }
    }
    if (this.hintDir) { this.hintDir.t -= dt; if (this.hintDir.t <= 0) this.hintDir = null; }
  }
  win() {
    this.done = true;
    const G = this.G, s = G.save.ice;
    const stars = this.moves <= this.lv.par ? 3 : this.moves <= this.lv.par + 3 ? 2 : 1;
    G.audio.play('solve');
    let note = '', earned = null;
    if (this.idx === 'daily') {
      s.daily = dateKey(G.now());
      note = '今天的灯谜解开了！明天还有新的一道。';
    } else {
      const first = !s.solved.includes(this.idx);
      if (first) s.solved.push(this.idx);
      s.stars[this.idx] = Math.max(s.stars[this.idx] || 0, stars);
      G.world.setGateLit(this.idx, true);
      if (!G.save.gates.includes(this.idx)) G.save.gates.push(this.idx);
      note = `雪橇道上的第 ${this.idx + 1} 道彩门亮了 · 速递时穿过它能加速。`;
      if (!G.save.lights.ice && s.solved.length >= 3) { G.save.lights.ice = true; earned = 'ice'; note = '你点亮了 <b>冰湖之灯</b>！' + note; }
      else if (!G.save.lights.ice) note += `<br>再解开 ${3 - s.solved.length} 题就能点亮冰湖之灯。`;
    }
    G.persist(true);
    this.refreshUi();
    const nextIdx = this.idx === 'daily' ? null : (this.idx < 7 ? this.idx + 1 : null);
    setTimeout(() => G.showResults({
      title: this.idx === 'daily' ? '今日灯谜 · 解开' : `冰湖灯谜 · 第 ${this.idx + 1} 题`, stars,
      stats: [['步数', this.moves], ['最少步数', this.lv.par], ['已解开', `${s.solved.length}/8`]],
      note, earned,
      againLabel: nextIdx !== null ? '下一题' : '再玩一次',
      again: () => { this.load(nextIdx !== null ? nextIdx : this.idx); },
      backLabel: '离开冰面', back: () => G.exitIce(),
      keepMode: true,
    }), 900);
  }
  exit() {
    this.active = false;
    this.group.visible = false;
    const G = this.G;
    for (const g of [...this.glows, ...this.holeGlows]) G.world.fx.glow.set(g, 0);
    document.getElementById('ice-ui').classList.add('hidden');
    G.input.lookEnabled = true; G.input.joyEnabled = true;
    G.sledObj.visible = true;
  }
}
