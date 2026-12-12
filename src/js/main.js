import * as THREE from 'three';
import '../css/style.css';
import { World } from './world.js';
import { createPost } from './post.js';
import { buildSled } from './builders/characters.js';
import { Sled } from './player.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { ui, Minimap } from './ui.js';
import { loadSave, writeSave, resetSave } from './save.js';
import { christmasInfo, dateKey } from './calendar.js';
import { openCalendar } from './calui.js';
import { Effects } from './effects.js';
import { SledRun } from './games/sledrun.js';
import { IcePuzzle } from './games/ice.js';
import { Finale } from './finale.js';
import { trailUniforms } from './materials.js';
import { groundHeight, track } from './terrain.js';
import { POIS, NPCS, SPAWN, TREE, GAME_INFO, HOUSES, LAKE, BAKERY } from './layout.js';
import { $, el, clamp, isTouchDevice, damp, wrapAngle } from './util.js';

const params = new URLSearchParams(location.search);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const progress = p => { const b = $('#loading .load-bar i'); if (b) b.style.width = Math.round(p * 100) + '%'; };
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// Testing aid: ?date=2026-12-24T21:00 pretends the clock says that time.
const dateOffset = params.has('date') ? (Date.parse(params.get('date')) - Date.now()) || 0 : 0;
const now = () => new Date(Date.now() + dateOffset);

const TIERS = {
  high: { name: 'high', pr: 2, shadows: 2048, snow: 6000, msaa: 4, bloom: true, tilt: true },
  medium: { name: 'medium', pr: 1.5, shadows: 1024, snow: 4000, msaa: 0, bloom: true, tilt: true },
  mobile: { name: 'medium', pr: 1.25, shadows: 1024, snow: 2500, msaa: 0, bloom: true, tilt: false },
  low: { name: 'low', pr: 1, shadows: 0, snow: 2000, msaa: 0, bloom: true, tilt: false },
};
function pickTier(renderer, setting) {
  if (TIERS[setting]) return TIERS[setting];
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  const mobile = isTouchDevice() || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (/SwiftShader|llvmpipe|Software/i.test(name)) return TIERS.low;
  if (mobile) return TIERS.mobile;
  if (/NVIDIA|GeForce|RTX|Radeon RX|Apple M\d/i.test(name)) return TIERS.high;
  return TIERS.medium;
}

async function boot() {
  const save = loadSave();
  if (params.has('reset')) Object.assign(save, resetSave());
  progress(0.1); await nextFrame();
  const canvas = $('#gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const forced = params.get('q');
  const tier = pickTier(renderer, forced || save.settings.quality);
  renderer.shadowMap.enabled = tier.shadows > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const basePR = Math.min(devicePixelRatio || 1, tier.pr);
  renderer.setPixelRatio(basePR);
  renderer.setSize(innerWidth, innerHeight, false);
  progress(0.25); await nextFrame();
  const world = new World({ renderer, quality: tier });
  progress(0.7); await nextFrame();
  const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 1000);
  const post = createPost(renderer, world.scene, camera, tier);
  const sledObj = buildSled(world.M);
  sledObj.traverse(o => { if (o.isMesh) o.castShadow = true; });
  world.scene.add(sledObj);
  const sled = new Sled(sledObj, world.colliders);
  const rig = new CameraRig(camera);
rig.liftsFn = () => world.cameraLifts || [];
  const input = new Input(canvas, rig);
  const audio = new Audio();
  audio.enabled = save.settings.sound;
  ui.init();
  ui.setSoundIcon(save.settings.sound);
  const minimap = new Minimap($('#minimap'));

  const G = {
    save, world, sled, sledObj, rig, input, audio, ui, camera, renderer, post, now, mode: 'title',
    persist(force = false) {
      save.player = sled.serialize();
      if (force || !G._trailT || performance.now() - G._trailT > 20000) { save.trail = world.trail.serialize(); G._trailT = performance.now(); }
      writeSave(save, { now: force });
    },
    project(v) {
      const p = v.clone().project(camera);
      if (p.z > 1 || p.z < -1) return null;
      return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight };
    },
    floatAt(pos, text, big = false) { const s = G.project(pos); if (s && text) ui.floater(text, s.x, s.y, big); },
    setMode(m) {
      G.mode = m;
      if (m !== 'explore') ui.bubble(null);
      const playing = m === 'explore' || m === 'run';
      $('#hud').classList.toggle('hidden', m === 'title' || m === 'finale');
      $('#touch').classList.toggle('hidden', !(isTouchDevice() && playing));
      input.enabled = playing;
      if (m !== 'explore') { ui.prompt(null); }
      $('.hud-tl').style.visibility = m === 'run' || m === 'ice' ? 'hidden' : '';
      $('.hud-tc').style.visibility = m === 'ice' ? 'hidden' : '';
      $('#objective').style.visibility = m === 'explore' ? '' : 'hidden';
    },
  };
  window.__gv = G;
  const fx = G.fx = new Effects(G);
  const run = G.run = new SledRun(G);
  const ice = G.ice = new IcePuzzle(G);
  const finale = G.finale = new Finale(G);

  // ---------- restore the village from the save ----------
  for (const h of HOUSES) if (save.houses[h.id]) world.setHouseLit(h.id, 1, { instant: true, burst: false });
  for (const l of world.lamps) if (l.s >= 0 && l.s <= save.lampS) { l.target = 1; l.lit = 1; }
  for (const i of save.gates) { world.setGateLit(i, true); world.gates[i].lit = 1; }
  const opened = save.advent[christmasInfo(now()).seasonYear] || [];
  for (const d of opened) if (d >= 1 && d <= 24) world.cabinet.doors[d - 1].target = world.cabinet.doors[d - 1].open = 1;
  const lightCount = () => (save.lights.sledrun ? 1 : 0) + (save.lights.ice ? 1 : 0);
  const applyTree = (instant = false) => {
    const lv = save.finale.seen ? 1.2 : [0.12, 0.42, 0.72][lightCount()];
    world.setTree(lv); if (instant) world.treeLevel = lv;
  };
  applyTree(true);
  if (save.finale.seen) { world.festival = 0.6; world.auroraTarget = 0.6; trailUniforms.uTrailGlow.value = 0.5; trailUniforms.uReveal.value.set(TREE.x, TREE.z, 400); for (const h of HOUSES) world.setHouseLit(h.id, 1, { instant: true, burst: false }); for (const l of world.lamps) { l.target = l.lit = 1; } }
  if (save.trail) world.trail.restore(save.trail);
  if (save.unlocks.ribbon) setRibbon(true);
  audio.layers.bells = Math.min(1, Object.keys(save.houses).length / 8);
  const sp = save.player && Number.isFinite(save.player.x) ? save.player : SPAWN;
  sled.place(sp.x, sp.z, sp.heading);
  minimap.drawBase(save.houses);

  function setRibbon(on) {
    const L = sledObj.userData;
    L.light.color.set(on ? '#8fffd8' : '#ffb766');
    L.lantern.material = L.lantern.material.clone();
    L.lantern.material.emissive.set(on ? '#5af0c0' : '#ffb45a');
  }

  // ---------- small helpers used by the games ----------
  G.award = (key) => {
    ui.setLights(save.lights, GAME_INFO);
    applyTree();
    audio.play('unlock');
    ui.toast(`点亮了「${{ sledrun: '速递之灯', ice: '冰湖之灯' }[key]}」`, 'gold');
    world.burst(sled.pos.clone().add(V(0, 2, 0)), 80, 8);
    if (lightCount() === 2) setTimeout(() => ui.toast('两盏愿望之灯都亮了 · 回到广场的大树下', 'gold'), 1600);
  };
  G.onHouseLit = () => minimap.drawBase(save.houses);
  G.showResults = (o) => {
    const stars = o.stars !== undefined ? `<div class="stars">${'★'.repeat(o.stars)}${'☆'.repeat(3 - o.stars)}</div>` : '';
    const body = el('div', { class: 'results' });
    body.innerHTML = `<h2>${o.title}</h2>${stars}<div class="res-grid">${o.stats.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div><p>${o.note || ''}</p>`;
    const row = el('div', { class: 'row', style: 'justify-content:center' });
    let chosen = false;
    row.append(el('button', { class: 'btn primary', text: o.againLabel || '再跑一次', onclick: () => { chosen = true; ui.closePanel(); o.again && o.again(); } }));
    row.append(el('button', { class: 'btn', text: o.backLabel || '回到村子', onclick: () => { ui.closePanel(); } }));
    body.append(row);
    ui.openPanel(body, { onClose: () => { if (!chosen) { if (o.back) o.back(); else if (!o.keepMode) G.setMode('explore'); } } });
    if (o.earned) G.award(o.earned);
  };
  G.startRun = () => {
    ui.closePanel();
    G.setMode('run');
    run.start();
  };
  G.exitIce = () => {
    ui.closePanel();
    ice.exit();
    G.setMode('explore');
    rig.mode = 'follow';
    rig.snapBehind(sled);
  };
  G.onPanelClosed = () => {};
  G.surprise = (name, fromCalendar) => {
    const label = { snowburst: '一阵大雪飘过村子', cocoa: '面包房飘出热可可的香味', cat: '面包房的橘猫决定跟着你', ribbon: '雪橇灯换成了薄荷色', stars: '抬头看 · 流星', lanterns: '广场上升起了天灯', aurora: '北边的天空出现了极光', bells: '钟楼响起了钟声', trail: '你的雪橇印发光了', fireworks: '烟花！' }[name];
    if (label) ui.toast(label, 'gold');
    switch (name) {
      case 'snowburst': world.snow.uniforms.uFall.value = 3.2; world.snow.uniforms.uSize.value = 34; setTimeout(() => { world.snow.uniforms.uFall.value = 1.6; world.snow.uniforms.uSize.value = 26; }, 40000); break;
      case 'cocoa': G.cocoaT = 60; break;
      case 'cat': world.cat.follow = true; audio.play('meow'); break;
      case 'ribbon': save.unlocks.ribbon = !save.unlocks.ribbon || fromCalendar ? true : false; setRibbon(save.unlocks.ribbon); G.persist(); break;
      case 'stars': fx.shootingStars(45); fx.shootingStar(); break;
      case 'lanterns': fx.skyLanterns(26, TREE, 34); break;
      case 'aurora': world.auroraTarget = 1; setTimeout(() => { world.auroraTarget = save.finale.seen ? 0.6 : 0; }, 90000); break;
      case 'bells': fx.carillon('jingle'); break;
      case 'trail': trailUniforms.uReveal.value.set(TREE.x, TREE.z, 400); trailUniforms.uTrailGlow.value = 1; setTimeout(() => { trailUniforms.uTrailGlow.value = save.finale.seen ? 0.5 : 0; }, 60000); break;
      case 'fireworks': fx.show(10, TREE, 0.8); break;
      default: break;
    }
  };

  // ---------- photo / postcard ----------
  let photoPending = false;
  G.takePhoto = () => { photoPending = true; };
  function composePostcard(shot) {
    const W = 1600, H = 1060;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#fff6e8'; x.fillRect(0, 0, W, H);
    const img = new Image();
    return new Promise(res => {
      img.onload = () => {
        const pw = W - 80, ph = H - 200;
        const s = Math.max(pw / img.width, ph / img.height);
        const sw = pw / s, sh = ph / s;
        x.save(); x.beginPath(); x.roundRect(40, 40, pw, ph, 26); x.clip();
        x.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 40, 40, pw, ph);
        x.restore();
        x.strokeStyle = '#fff'; x.lineWidth = 10; x.beginPath(); x.roundRect(40, 40, pw, ph, 26); x.stroke();
        x.setLineDash([18, 12]); x.strokeStyle = '#e3c79c'; x.lineWidth = 4; x.beginPath(); x.roundRect(16, 16, W - 32, H - 32, 30); x.stroke(); x.setLineDash([]);
        x.fillStyle = '#b8302d'; x.font = 'bold 64px KaiTi, STKaiti, serif'; x.textBaseline = 'middle';
        x.fillText('姜饼村 · 平安夜快乐', 60, H - 82);
        const d = now();
        x.fillStyle = '#8a5634'; x.font = '30px "Microsoft YaHei", "PingFang SC", sans-serif';
        const lit = Object.keys(save.houses).length;
        x.textAlign = 'right';
        x.fillText(`${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} · ${christmasInfo(d).headline}`, W - 60, H - 104);
        x.fillText(`点亮了 ${lit} 户人家的窗`, W - 60, H - 62);
        res(c.toDataURL('image/jpeg', 0.9));
      };
      img.src = shot;
    });
  }
  async function showPostcard(shot) {
    const url = await composePostcard(shot);
    const body = el('div', { class: 'postcard' });
    body.innerHTML = `<h2>明信片</h2><img alt="姜饼村明信片" src="${url}"><p class="muted">明信片只包含画面和村子的进度，不包含你的日历便笺。</p>`;
    const a = el('a', { class: 'btn primary', href: url, download: `姜饼村明信片-${dateKey(now())}.jpg`, text: '保存图片' });
    body.append(el('div', { class: 'row', style: 'justify-content:center;margin-top:8px' }, [a]));
    ui.openPanel(body);
    audio.play('open');
  }

  // ---------- menus ----------
  function openMenu() {
    audio.play('open');
    const body = el('div');
    body.innerHTML = `<h2>菜单</h2>
      <div class="keys"><kbd>W A S D / 方向键</kbd><span>驾驶雪橇（W 推行，S 刹车）</span><kbd>Shift</kbd><span>加速</span><kbd>空格</kbd><span>跳</span><kbd>E</kbd><span>互动 / 速递时投礼物</span><kbd>鼠标拖动 · 滚轮</kbd><span>看四周 · 远近</span><kbd>C · P · M</kbd><span>日历 · 明信片 · 声音</span><kbd>手机</kbd><span>左半屏摇杆驾驶，右半屏滑动看四周</span></div>
      <h3>画质</h3>`;
    const seg = el('div', { class: 'seg' });
    for (const [k, n] of [['auto', '自动'], ['high', '高'], ['medium', '中'], ['low', '低']]) {
      seg.append(el('button', { class: save.settings.quality === k ? 'on' : '', text: n, onclick: () => { save.settings.quality = k; G.persist(true); location.reload(); } }));
    }
    body.append(seg, el('p', { class: 'muted', text: `当前：${{ high: '高', medium: '中', low: '低' }[tier.name]}（切换后会重新载入）` }));
    const list = el('div', { class: 'menu-list' });
    list.append(
      el('button', { class: 'btn primary', text: '继续', onclick: () => ui.closePanel() }),
      el('button', { class: 'btn', text: save.settings.music ? '关闭背景音乐' : '打开背景音乐', onclick: () => { save.settings.music = !save.settings.music; audio.musicOn = save.settings.music; G.persist(); ui.closePanel(); } }),
    );
    if (G.mode === 'run') list.append(el('button', { class: 'btn', text: '退出这次速递', onclick: () => { run.abort(); ui.closePanel(); G.setMode('explore'); rig.snapBehind(sled); } }));
    list.append(
      el('a', { class: 'btn ghost', style: 'color:var(--ink);border-color:#d9bf98', href: './classic/index.html', text: '玩旧版姜饼村' }),
      el('button', { class: 'btn ghost', style: 'color:var(--red2);border-color:#e7b0a8', text: '重置游戏进度（便笺保留）', onclick: () => { if (confirm('确定要重置姜饼村的进度吗？日历便笺不会被删除。')) { resetSave(); location.href = location.pathname + (dateOffset ? location.search.replace(/[?&]reset=1/, '') : ''); } } }),
    );
    body.append(list);
    ui.openPanel(body, { width: 'min(520px, 96vw)' });
  }
  const toggleSound = () => {
    save.settings.sound = !save.settings.sound; audio.setEnabled(save.settings.sound); ui.setSoundIcon(save.settings.sound); G.persist();
    if (save.settings.sound) { audio.init(); audio.play('click'); }
  };
  $('#btn-menu').onclick = openMenu;
  $('#btn-sound').onclick = toggleSound;
  $('#btn-cal').onclick = () => { if (G.mode === 'explore') { audio.play('open'); openCalendar(G); } };
  $('#btn-photo').onclick = () => G.takePhoto();
  input.onKey = (code) => {
    if (G.mode === 'ice' && !ui.panelOpen) { ice.onKey(code); if (code === 'Escape') G.exitIce(); return; }
    if (code === 'Escape') { if (ui.panelOpen) ui.closePanel(); else if (G.mode === 'explore' || G.mode === 'run') openMenu(); }
    if (ui.panelOpen || G.mode !== 'explore') return;
    if (code === 'KeyC') { audio.play('open'); openCalendar(G); }
    if (code === 'KeyP') G.takePhoto();
    if (code === 'KeyM') toggleSound();
  };
  input.onTap = (x, y) => { if (G.mode === 'ice' && !ui.panelOpen) ice.pick(x, y); };
  input.onSwipe = (dx, dy) => { if (G.mode === 'ice' && !ui.panelOpen) { const t = input.look; if (ice.pick(t.sx, t.sy) || true) ice.onSwipe(dx, dy); } };
  // touch buttons
  const tb = (id, fn) => { const b = $(id); b.addEventListener('touchstart', e => { e.preventDefault(); b.classList.add('down'); fn(true); }, { passive: false }); b.addEventListener('touchend', e => { e.preventDefault(); b.classList.remove('down'); fn(false); }, { passive: false }); };
  tb('#t-jump', d => d && input.press('jump'));
  tb('#t-act', d => d && input.press('act'));
  tb('#t-boost', d => input.hold('boost', d));
  input.onJoy = j => { const e = $('#joy'); e.classList.toggle('hidden', !j.active); if (j.active) { e.style.left = j.x0 + 'px'; e.style.top = j.y0 + 'px'; e.firstChild.style.transform = `translate(${j.x * 32}px, ${j.y * 32}px)`; } };
  $('#joy').append(el('i'));

  // ---------- interactions ----------
  const npcLine = (id) => {
    const L = lightCount(), done = save.finale.seen > 0;
    switch (id) {
      case 'mayor': return done ? '今年的平安夜，是你点亮的。想再看一次庆典，就去大树下。' : L === 2 ? '两盏灯都齐了！快到大树下来，大家都在等你。' : L === 1 ? '还差一盏愿望之灯。山顶的阿饼和冰湖的小栗都在等你帮忙。' : '平安夜的大树还没亮呢。去山顶邮局找阿饼送礼物，再去冰湖帮小栗解灯谜，集齐两盏愿望之灯就回来找我！';
      case 'baker': return ['收到礼物的人家，窗子会一直亮着哦。', '我的烤炉从早烤到晚，整个村子都是姜饼味。', '小心别撞到雪人，它们堆得可辛苦了。'][Math.floor(performance.now() / 9000) % 3];
      case 'post': return save.lights.sledrun ? `速递最高分 ${save.run.best}。还有人家没收到礼物吗？再跑一趟！` : '礼物都装好了！从这儿冲下山坡，接住路上的礼物，经过人家时按 E 把礼物投进烟囱。';
      case 'keeper': return '钟楼的五口钟，平安夜会一起唱。想先听一段吗？';
      case 'kid': return save.lights.ice ? `你解开了 ${save.ice.solved.length} 道灯谜！每解一道，雪橇道上就多一道亮着的彩门。` : '冰面上的灯笼一推就滑到底。你能把它们送进发光的冰洞吗？';
      default: return '';
    }
  };
  const pois = POIS.filter(p => p.id !== 'cookie');
  const activate = (p) => {
    audio.play('click');
    if (p.id === 'tree') {
      if (lightCount() === 2) { finale.play(); }
      else ui.bubble('姜伯伯', `大树还在等愿望之灯（已集齐 ${lightCount()}/2）。${!save.lights.sledrun ? '山顶邮局的雪橇速递，' : ''}${!save.lights.ice ? '冰湖的灯谜，' : ''}都能点亮一盏。`, 6);
    } else if (p.id === 'cabinet') { audio.play('open'); openCalendar(G); }
    else if (p.id === 'sledrun') {
      const body = el('div', { class: 'results' });
      body.innerHTML = `<h2>雪橇速递</h2><p>${GAME_INFO.sledrun.blurb}</p><div class="keys" style="text-align:left;max-width:420px;margin:10px auto"><kbd>A D / 方向键</kbd><span>转向</span><kbd>空格</kbd><span>跳（跳台上更高）· 空中按方向键转体</span><kbd>E / 互动键</kbd><span>当烟囱光圈收紧变金色时投出礼物</span><kbd>S</kbd><span>减速</span></div><p class="muted">送达 3 户点亮速递之灯 · 最高分 ${save.run.best} · 已亮灯 ${Object.keys(save.houses).length}/15 户</p>`;
      body.append(el('div', { class: 'row', style: 'justify-content:center' }, [el('button', { class: 'btn primary big', text: '出发！', onclick: () => G.startRun() })]));
      ui.openPanel(body, { width: 'min(560px, 96vw)' });
    } else if (p.id === 'ice') { G.setMode('ice'); ice.enter(); }
    else if (p.id === 'bells') { fx.carillon('jingle'); ui.bubble('丁爷爷', '听，这是《铃儿响叮当》的开头。平安夜那天，五口钟会一起唱完整首。', 6); }
  };

  // ---------- title & intro ----------
  ui.setLights(save.lights, GAME_INFO);
  const updateCountdown = () => {
    const c = christmasInfo(now());
    ui.countdown(c.phase === 'eve' ? `今晚就是平安夜 · 还有 ${c.hours} 时 ${c.minutes} 分` : c.headline);
    $('#title-countdown').textContent = c.headline;
  };
  updateCountdown(); setInterval(updateCountdown, 1000);
  const objective = () => {
    if (G.mode !== 'explore') return;
    const L = lightCount();
    let html;
    if (save.finale.seen) html = '<b>平安夜快乐</b> · 随便逛逛吧：再跑一趟速递、解每日灯谜，或在日历里写点什么。';
    else if (L === 2) html = '<b>两盏愿望之灯都亮了</b><br>回到广场中央的大树下，按 E。';
    else html = `<b>点亮两盏愿望之灯（${L}/2）</b><br>${save.lights.sledrun ? '✓ 速递之灯' : '· 山顶邮局：雪橇速递'}<br>${save.lights.ice ? '✓ 冰湖之灯' : '· 冰湖：灯笼灯谜'}`;
    ui.objective(html);
  };
  rig.orbit(V(0, 0, 0), 120, 64, 0.045);
  rig.update(0, null);
  $('#loading').classList.add('hidden');
  $('#title').classList.remove('hidden');
  $('#btn-start').textContent = save.started ? '回到姜饼村' : '走进橱窗';
  const start = async () => {
    audio.init(); audio.musicOn = save.settings.music;
    audio.play('whoosh');
    $('#title').classList.add('leaving');
    setTimeout(() => $('#title').classList.add('hidden'), 900);
    G.mode = 'intro';
    const f = sled.forward();
    const behind = sled.pos.clone().addScaledVector(f, -9).add(V(0, 3.6, 0));
    await rig.moveTo(V(behind.x * 0.5, 40, behind.z * 0.5 + 40), V(sled.pos.x, 0, sled.pos.z), 1.8, { fov: 50 });
    await rig.moveTo(behind, sled.pos.clone().add(V(0, 1.5, 0)).addScaledVector(f, 2), 1.8, { fov: 52 });
    rig.mode = 'follow'; rig.snapBehind(sled);
    G.setMode('explore');
    if (!save.started) {
      save.started = true; G.persist(true);
      setTimeout(() => { if (G.mode === 'explore') ui.bubble('姜伯伯', npcLine('mayor'), 8); }, 400);
      setTimeout(() => G.mode === 'explore' && ui.toast(isTouchDevice() ? '左半屏拖动驾驶 · 右半屏滑动看四周' : 'W 推雪橇 · A D 转向 · 拖动鼠标看四周'), 1200);
    } else ui.toast(christmasInfo(now()).headline);
    objective();
  };
  $('#btn-start').onclick = start;
  if (params.has('autostart')) start();

  // ---------- main loop ----------
  let last = performance.now(), t = 0;
  let npcCool = {};
  let sprayAcc = 0, saveT = 0, mapT = 0;
  let perf = { acc: 0, n: 0, scale: 1, t: 0 };
  const dynamic = !forced;
  const onResize = () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setPixelRatio(basePR * perf.scale);
    renderer.setSize(innerWidth, innerHeight, false);
    post.setSize(innerWidth, innerHeight, renderer.getPixelRatio());
  };
  addEventListener('resize', onResize); onResize();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { G.persist(true); if (audio.ctx) audio.ctx.suspend(); } else if (audio.ctx && save.settings.sound) audio.ctx.resume(); });
  addEventListener('pagehide', () => G.persist(true));

  function frame(nowMs) {
    requestAnimationFrame(frame);
    const rawDt = (nowMs - last) / 1000; last = nowMs;
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));
    t += dt;
    const st = input.state();
    if (G.autopilot && G.mode === 'run' && run.active) {
      const fr = track.frame(sled.trackS + 6);
      const want = Math.atan2(fr.tx, fr.tz);
      st.steer = clamp(-0.3 * sled.trackU + 2.2 * wrapAngle(sled.heading - want), -1, 1);
      st.toss = !!(run.target && Math.abs(run.target.s - sled.trackS) < 2.5);
    }
    const paused = ui.panelOpen && G.mode !== 'finale';
    if (!paused) {
      if (G.mode === 'explore') updateExplore(dt, st);
      else if (G.mode === 'run') { if (run.active) run.update(dt, st); else G.setMode('explore'); emitSpray(dt); }
      else if (G.mode === 'ice') ice.update(dt, t);
    }
    if (G.mode === 'run' && st.esc) openMenu();
    finale.update(dt); fx.update(dt);
    updateCat(dt);
    if (G.cocoaT > 0) { G.cocoaT -= dt; if (Math.random() < 0.3) { const p = world.bakery.door; world.fx.sparks.emit(p.x + (Math.random() - 0.5) * 4, p.y + 7.5, p.z + (Math.random() - 0.5) * 3, 0, 1.2, 0, { color: [2, 1.4, 0.7], size: 0.35, life: 2.5, drag: 0.3, gravity: 0.2 }); } }
    rig.update(dt, sled);
    const focus = G.mode === 'title' || G.mode === 'finale' ? rig.look : sled.pos;
    world.update(dt, t, camera, focus);
    world.extraFlash = Math.max(0, (world.extraFlash || 0) - dt * 2);
    post.grade.uniforms.uWarm.value = damp(post.grade.uniforms.uWarm.value, world.festival * 0.6 + (world.extraFlash || 0), 2, dt);
    // the tree's bulbs are dense emissive; up close full bloom turns the whole frame white
    const treeNear = clamp((Math.hypot(camera.position.x - TREE.x, camera.position.z - TREE.z) - 9) / 14, 0, 1);
    post.bloom.strength = 0.75 * (0.4 + 0.6 * treeNear) + (world.extraFlash || 0) * 0.5;
    post.setTilt(G.mode === 'title' || G.mode === 'finale' ? 2.6 : G.mode === 'ice' ? 1.6 : 1.4, 0.52, G.mode === 'run' ? 0.26 : 0.2);
    post.render(dt);
    if (photoPending) { photoPending = false; const shot = renderer.domElement.toDataURL('image/jpeg', 0.92); ui.flash(0.9, 140); audio.play('door'); showPostcard(shot); }
    if (G.mode === 'run') run.drawReticle(G.project);
    // minimap & periodic save
    mapT -= dt;
    if (mapT <= 0 && G.mode === 'explore') { mapT = 0.1; minimap.draw(sled.pos.x, sled.pos.z, sled.heading, pois.map(p => ({ x: p.x, z: p.z, hot: (p.id === 'tree' && lightCount() === 2 && !save.finale.seen) || (p.id === 'sledrun' && !save.lights.sledrun) || (p.id === 'ice' && !save.lights.ice) })), t); }
    saveT += dt;
    if (saveT > 4 && (G.mode === 'explore')) { saveT = 0; G.persist(); }
    // adaptive resolution
    if (dynamic) {
      perf.acc += rawDt; perf.n++;
      if (perf.acc > 2.5) {
        const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
        let s = perf.scale;
        if (avg > 1 / 42 && s > 0.55) s = Math.max(0.55, s * 0.85);
        else if (avg < 1 / 58 && s < 1) s = Math.min(1, s * 1.08);
        if (s !== perf.scale) { perf.scale = s; onResize(); }
      }
    }
    G.fps = 1 / Math.max(rawDt, 1e-3);
    input.endFrame();
  }

  function emitSpray(dt) {
    const s = sled.speed;
    if (!sled.grounded || s < 2) return;
    sprayAcc += dt * s * 3.2;
    const f = sled.forward();
    while (sprayAcc > 1) {
      sprayAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const px = sled.pos.x - f.x * 1.2 + f.z * side * 0.9, pz = sled.pos.z - f.z * 1.2 - f.x * side * 0.9;
      const k = Math.min(1, s / 25);
      world.fx.spray.emit(px, sled.pos.y + 0.15, pz, -f.x * s * 0.2 + f.z * side * (1 + Math.abs(sled.lean) * 8) + (Math.random() - 0.5) * 2, 1.2 + Math.random() * 2.2 * k, -f.z * s * 0.2 - f.x * side * (1 + Math.abs(sled.lean) * 8) + (Math.random() - 0.5) * 2, { color: [0.92, 0.95, 1], size: 0.35 + Math.random() * 0.5 * k + 0.2, life: 0.5 + Math.random() * 0.6, drag: 2.8, gravity: -6, alpha: 0.75, grow: 0.8 });
    }
    world.trail.stamp(sled.pos.x, sled.pos.z, sled.heading);
  }

  function updateExplore(dt, st) {
    const ev = sled.update(dt, st);
    for (const e of ev) {
      if (e.type === 'jump' || e.type === 'launch') audio.play('jump');
      if (e.type === 'land') { audio.play('land'); world.snowPuff(sled.pos.clone(), 26, 3.5, 1); if (e.spins) { G.floatAt(sled.pos.clone().add(V(0, 2, 0)), `转体 ${e.spins * 360}°`, true); audio.play('perfect'); } }
      if (e.type === 'hit') {
        if (e.tag === 'snowman') { if (world.breakSnowman(e.ref)) { audio.play('poof'); rig.shake = 0.4; } }
        else if (e.speed > 2.5) { audio.play('bump'); rig.shake = Math.min(0.5, e.speed / 20); if (e.tag === 'lamp') world.bumpLamp(e.ref); }
      }
    }
    if (!sled.grounded || sled.speed > 0.5) emitSpray(dt); else world.trail.lift();
    audio.setSledSpeed(sled.speed);
    // nearest point of interest
    let best = null, bd = Infinity;
    for (const p of pois) { const d = Math.hypot(p.x - sled.pos.x, p.z - sled.pos.z); if (d < p.r && d < bd) { bd = d; best = p; } }
    if (best) {
      const label = best.id === 'tree' ? (save.finale.seen ? '再看一次平安夜庆典' : lightCount() === 2 ? '交出愿望之灯' : '圣诞大树') : best.label + ' · ' + best.verb;
      ui.prompt(`<kbd>${isTouchDevice() ? '互动' : 'E'}</kbd>${label}`, () => activate(best));
      if (st.act) activate(best);
    } else ui.prompt(null);
    $('#t-act').textContent = '互动'; $('#t-act').style.opacity = best ? 1 : 0.55;
    // villagers greet you
    for (const n of world.npcs.values()) {
      const d = Math.hypot(n.x - sled.pos.x, n.z - sled.pos.z);
      n.wave = d < 9 ? 1 : 0;
      if (d < 6.5 && (!npcCool[n.id] || t - npcCool[n.id] > 25)) { npcCool[n.id] = t; ui.bubble(n.name + ' · ' + n.role, npcLine(n.id), 6); }
    }
    objective();
  }

  function updateCat(dt) {
    const c = world.cat;
    let target = c.home;
    if (c.follow && (G.mode === 'explore')) {
      const f = sled.forward();
      target = sled.pos.clone().addScaledVector(f, -3.2).add(V(-f.z * 1.5, 0, f.x * 1.5));
    }
    const d = V(target.x - c.pos.x, 0, target.z - c.pos.z);
    const dist = d.length();
    if (dist > 0.4) {
      if (dist > 60) c.pos.copy(target);
      const spd = Math.min(dist * 2.2, 20);
      c.pos.addScaledVector(d.normalize(), spd * dt);
      c.heading = Math.atan2(d.x, d.z);
    }
    c.pos.y = groundHeight(c.pos.x, c.pos.z);
    c.obj.position.copy(c.pos);
    c.obj.rotation.y = c.heading;
    c.obj.userData.tailPivot.rotation.x = Math.sin(t * 3) * 0.3;
  }

  requestAnimationFrame(frame);
}

boot().catch(err => {
  console.error(err);
  const l = $('#loading .load-card p');
  if (l) l.textContent = '姜饼村没能烤好：' + (err && err.message ? err.message : err) + '。请换一个支持 WebGL 的浏览器再试。';
});
