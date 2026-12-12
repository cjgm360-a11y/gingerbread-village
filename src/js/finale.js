import * as THREE from 'three';
import { TREE, TOWER, HOUSES, SQUARE } from './layout.js';
import { trailUniforms } from './materials.js';
import { clamp } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// The Christmas Eve celebration. Everything it lights comes from what the player did:
// the houses they delivered to glow first, and every sled groove they carved lights up.
export class Finale {
  constructor(G) { this.G = G; this.active = false; this.t = 0; this.waits = []; }
  wait(s) { return new Promise(res => this.waits.push({ t: this.t + s, res })); }
  line(text) {
    const l = document.querySelector('#finale-ui .finale-line');
    l.classList.remove('on');
    setTimeout(() => { l.textContent = text; if (text) l.classList.add('on'); }, text ? 350 : 0);
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    for (let i = this.waits.length - 1; i >= 0; i--) if (this.waits[i].t <= this.t) { const w = this.waits[i]; this.waits.splice(i, 1); w.res(); }
    if (this.reveal) {
      this.reveal.r += dt * this.reveal.speed;
      trailUniforms.uReveal.value.set(TREE.x, TREE.z, this.reveal.r);
      for (const w of this.wave) if (!w.done && this.reveal.r > w.d) { w.done = true; w.fn(); }
    }
    if (this.orbs) {
      for (const o of this.orbs) {
        o.t += dt; const k = clamp(o.t / o.dur, 0, 1);
        const p = V().lerpVectors(o.from, o.to, k); p.y += Math.sin(k * Math.PI) * 8;
        this.G.world.fx.glow.setPos(o.g, p); this.G.world.fx.glow.set(o.g, k < 1 ? 1 : 0, 3.5);
        if (k >= 1 && !o.done) { o.done = true; this.G.world.burst(o.to, 60, 7); this.G.audio.play('lantern'); }
      }
    }
  }
  async play() {
    const G = this.G, { world, rig, audio, ui, fx, save } = G;
    if (this.active) return;
    this.active = true; this.t = 0;
    G.setMode('finale');
    document.body.classList.add('letterbox');
    document.getElementById('finale-ui').classList.remove('hidden');
    document.querySelector('#finale-ui .finale-card').classList.add('hidden');
    const replay = save.finale.seen > 0;
    // reset the village to its pre-celebration state so the wave is visible again
    world.festival = 0;
    world.setTree(0.66);
    trailUniforms.uTrailGlow.value = 1; trailUniforms.uReveal.value.set(TREE.x, TREE.z, 0);
    audio.setSong('silent');
    const ty = world.tree.y;
    // 1. the wish lights fly to the tree
    await rig.moveTo(V(TREE.x + 22, 5, TREE.z + 30), V(TREE.x, 8, TREE.z), 2.6, { fov: 48 });
    this.line('两盏愿望之灯，飞向平安夜的大树');
    const from = G.sled.pos.clone().add(V(0, 2, 0));
    this.orbs = [0, 1].map(i => ({ g: world.fx.glow.add(from, i ? '#7fe9ff' : '#ffc46a', 3.5, 1), from: from.clone().add(V(i * 2 - 1, 0, 0)), to: V(TREE.x, ty + world.tree.starY, TREE.z), t: -i * 0.4, dur: 2.4 }));
    rig.path([{ p: V(TREE.x + 22, 5, TREE.z + 30), l: V(TREE.x, 8, TREE.z), t: 0 }, { p: V(TREE.x - 14, 8, TREE.z + 34), l: V(TREE.x, 12, TREE.z), t: 7 }], { fov: 46 });
    await this.wait(2.8);
    world.setTree(1.2);
    audio.play('unlock');
    await this.wait(3.2);
    ui.flash(0.85, 180); audio.play('perfect'); rig.shake = 0.3;
    world.festival = 0.5;
    this.line('星星亮了');
    for (const o of this.orbs) world.fx.glow.set(o.g, 0);
    this.orbs = null;
    await this.wait(1.6);
    // 2. the bell tower answers
    this.line('钟楼的五口钟，一起唱起来');
    const tf = V(Math.sin(TOWER.rot), 0, Math.cos(TOWER.rot));
    await rig.moveTo(V(TOWER.x, world.tower.y + 22, TOWER.z).addScaledVector(tf, 26), V(TOWER.x, world.tower.y + 20, TOWER.z), 2.2, { fov: 42 });
    fx.carillon('midnight', 1.3);
    audio.setSong('wish');
    await this.wait(5.6);
    // 3. a wave of light runs out from the tree along every path the sled carved
    this.line(Object.keys(save.houses).length ? '你送过礼物的人家先亮了，然后是整个村子' : '整个村子的窗，一扇接一扇亮起来');
    rig.path([
      { p: V(30, 46, 70), l: V(0, 0, 10), t: 0 },
      { p: V(-40, 52, 40), l: V(-10, 0, -20), t: 7 },
      { p: V(-70, 60, -40), l: V(0, 6, -70), t: 13 },
    ], { fov: 52 });
    this.wave = [];
    const delivered = save.houses;
    for (const h of HOUSES) {
      const d = Math.hypot(h.x - TREE.x, h.z - TREE.z) * (delivered[h.id] ? 0.55 : 1);
      this.wave.push({ d, fn: () => { world.setHouseLit(h.id, 1); audio.play('lamp', { step: (d | 0) % 8 }); } });
    }
    for (const l of world.lamps) { const d = Math.hypot(l.x - TREE.x, l.z - TREE.z); this.wave.push({ d, fn: () => { l.target = 1; l.flash = 1; } }); }
    world.gates.forEach((gt, i) => { const d = Math.hypot(gt.pos.x - TREE.x, gt.pos.z - TREE.z); this.wave.push({ d, fn: () => world.setGateLit(i, true) }); });
    this.reveal = { r: 0, speed: 13 };
    await this.wait(7);
    this.line('你走过的每一道雪橇印，都在发光');
    await this.wait(6);
    // 4. aurora, fireworks and sky lanterns over the square
    world.auroraTarget = 1;
    this.line('');
    await rig.moveTo(V(SQUARE.x + 34, 16, SQUARE.z + 40), V(SQUARE.x, 16, SQUARE.z - 6), 3, { fov: 55 });
    fx.show(14, SQUARE, 0.7);
    fx.skyLanterns(40, SQUARE, 40);
    world.festival = 1;
    rig.path([{ p: V(SQUARE.x + 34, 16, SQUARE.z + 40), l: V(SQUARE.x, 16, SQUARE.z - 6), t: 0 }, { p: V(SQUARE.x - 30, 10, SQUARE.z + 38), l: V(SQUARE.x, 20, SQUARE.z - 10), t: 11 }], { fov: 58 });
    await this.wait(4);
    this.line('平安夜快乐');
    await this.wait(7);
    // 5. pull back through the shop window
    this.line('');
    await rig.moveTo(V(0, 150, 240), V(0, -4, -6), 5.5, { fov: 45 });
    this.reveal = null;
    const lit = HOUSES.filter(h => delivered[h.id]).length;
    save.finale.seen++;
    G.persist(true);
    const card = document.querySelector('#finale-ui .finale-card');
    card.innerHTML = `<h1>平安夜快乐</h1><p>糖霜橱窗里的姜饼村，今晚每一扇窗都亮着。</p>
      <div class="stats"><div><b>${lit}</b>户收到你的礼物</div><div><b>${save.ice.solved.length}</b>道冰湖灯谜</div><div><b>${save.run.best}</b>速递最高分</div><div><b>${save.finale.seen}</b>次平安夜庆典</div></div>
      <div class="row" style="justify-content:center"><button class="btn primary" data-a="back">回到村子里</button><button class="btn" data-a="photo">拍一张明信片</button><button class="btn ghost" data-a="again">再看一遍</button></div>`;
    card.classList.remove('hidden');
    audio.play('solve');
    card.onclick = e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === 'photo') { G.takePhoto(); return; }
      card.classList.add('hidden');
      this.end(a === 'again');
    };
    if (!replay) ui.toast('庆典结束后，大树下可以随时再看一遍', 'gold');
  }
  end(again) {
    const G = this.G;
    this.active = false;
    document.body.classList.remove('letterbox');
    document.getElementById('finale-ui').classList.add('hidden');
    this.line('');
    trailUniforms.uReveal.value.set(TREE.x, TREE.z, 400);
    trailUniforms.uTrailGlow.value = 0.5;
    G.world.auroraTarget = 0.6;
    G.world.festival = 0.6;
    G.setMode('explore');
    G.rig.mode = 'follow';
    G.audio.setSong('jingle');
    if (again) setTimeout(() => this.play(), 300);
  }
}
