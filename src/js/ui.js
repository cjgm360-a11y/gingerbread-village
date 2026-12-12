import { $, el } from './util.js';
import { HOUSES, LAKE, SQUARE, POIS, WORLD, TOWER, POST, BAKERY, WINDMILL } from './layout.js';
import { track } from './terrain.js';

export const ICONS = {
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="15" r="2" fill="currentColor"/></svg>',
  photo: '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13.5" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M12 3.5c-3.3 0-5 2.6-5 5.6v3.6L5 16h14l-2-3.3V9.1c0-3-1.7-5.6-5-5.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.8 18.6a2.3 2.3 0 0 0 4.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M12 3.5c-3.3 0-5 2.6-5 5.6v3.6L5 16h14l-2-3.3V9.1c0-3-1.7-5.6-5-5.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 4l16 16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};

let toastBox, promptEl, bubbleEl, panelWrap, panelBody, floaters, lightsEl, countdownEl, objectiveEl, flashEl;
let panelClose = null, bubbleTimer = 0;

export const ui = {
  init() {
    toastBox = $('#toasts'); promptEl = $('#prompt'); bubbleEl = $('#bubble'); panelWrap = $('#panel');
    panelBody = $('.panel-body', panelWrap); floaters = $('#floaters'); lightsEl = $('#lights'); countdownEl = $('#countdown');
    objectiveEl = $('#objective'); flashEl = $('#flash');
    $('.panel-close', panelWrap).addEventListener('click', () => ui.closePanel());
    panelWrap.addEventListener('pointerdown', e => { if (e.target === panelWrap) ui.closePanel(); });
    $('#btn-cal').innerHTML = ICONS.cal; $('#btn-photo').innerHTML = ICONS.photo; $('#btn-menu').innerHTML = ICONS.menu;
    ui.setSoundIcon(true);
  },
  setSoundIcon(on) { const b = $('#btn-sound'); b.innerHTML = on ? ICONS.sound : ICONS.mute; b.classList.toggle('off', !on); b.setAttribute('aria-label', on ? '关闭声音' : '打开声音'); },
  toast(text, cls = '') {
    const t = el('div', { class: 'toast ' + cls, text });
    toastBox.append(t);
    while (toastBox.children.length > 3) toastBox.firstChild.remove();
    setTimeout(() => t.remove(), 3500);
  },
  prompt(html, onClick) {
    if (!html) { promptEl.classList.add('hidden'); promptEl.onclick = null; ui._prompt = ''; return; }
    if (ui._prompt !== html) { promptEl.innerHTML = html; ui._prompt = html; }
    promptEl.classList.remove('hidden');
    promptEl.onclick = onClick || null;
  },
  bubble(name, text, dur = 4.5) {
    if (!name) { bubbleEl.classList.add('hidden'); return; }
    bubbleEl.querySelector('b').textContent = name;
    bubbleEl.querySelector('span').textContent = text;
    bubbleEl.classList.remove('hidden');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.add('hidden'), dur * 1000);
  },
  objective(html) { if (objectiveEl.innerHTML !== html) objectiveEl.innerHTML = html || ''; },
  get panelOpen() { return !panelWrap.classList.contains('hidden'); },
  openPanel(content, { onClose, width } = {}) {
    if (panelClose) { const f = panelClose; panelClose = null; f(); }
    panelBody.innerHTML = '';
    if (typeof content === 'string') panelBody.innerHTML = content; else panelBody.append(content);
    panelWrap.querySelector('.panel').style.width = width || '';
    panelWrap.classList.remove('hidden');
    panelClose = onClose || null;
    return panelBody;
  },
  closePanel() {
    if (panelWrap.classList.contains('hidden')) return;
    panelWrap.classList.add('hidden');
    panelBody.innerHTML = '';
    if (panelClose) { const f = panelClose; panelClose = null; f(); }
  },
  setLights(lights, info) {
    const order = ['sledrun', 'ice'];
    const names = { sledrun: '速递之灯', ice: '冰湖之灯' };
    if (!lightsEl.children.length) for (const k of order) lightsEl.append(el('div', { class: 'light', 'data-k': k, title: info[k].blurb }, [el('i'), el('span', { text: names[k] })]));
    for (const k of order) {
      const d = lightsEl.querySelector(`[data-k=${k}]`);
      if (lights[k] && !d.classList.contains('on')) { d.classList.add('on'); d.classList.remove('pop'); void d.offsetWidth; d.classList.add('pop'); }
      if (!lights[k]) d.classList.remove('on');
    }
  },
  countdown(text) { if (countdownEl.textContent !== text) countdownEl.textContent = text; },
  floater(text, x, y, big = false) {
    const f = el('div', { class: 'floater' + (big ? ' big' : ''), text });
    f.style.left = x + 'px'; f.style.top = y + 'px';
    floaters.append(f);
    setTimeout(() => f.remove(), 1400);
  },
  flash(a = 0.8, ms = 120) { flashEl.style.opacity = a; setTimeout(() => { flashEl.style.opacity = 0; }, ms); },
};

// ---------- minimap ----------
const MAP_R = WORLD.PLAY_R + 6;
export class Minimap {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.base = document.createElement('canvas'); this.base.width = this.base.height = 200;
    this.drawBase();
    this.t = 0;
  }
  toMap(x, z) { return [100 + (x / MAP_R) * 96, 100 + (z / MAP_R) * 96]; }
  drawBase(litHouses = {}) {
    const g = this.base.getContext('2d');
    g.clearRect(0, 0, 200, 200);
    g.save(); g.beginPath(); g.arc(100, 100, 98, 0, Math.PI * 2); g.clip();
    const grd = g.createRadialGradient(100, 100, 10, 100, 100, 100); grd.addColorStop(0, '#eef3fd'); grd.addColorStop(1, '#b9c4e6');
    g.fillStyle = grd; g.fillRect(0, 0, 200, 200);
    // ridge shading
    g.fillStyle = 'rgba(120,130,190,.25)'; g.fillRect(0, 0, 200, 40);
    g.strokeStyle = '#c9b49a'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i < track.n; i += 3) { const [x, y] = this.toMap(track.px[i], track.pz[i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]);
    const [lx, ly] = this.toMap(LAKE.x, LAKE.z); g.fillStyle = '#8fc3e8'; g.beginPath(); g.arc(lx, ly, LAKE.r / MAP_R * 96, 0, Math.PI * 2); g.fill();
    const [sx, sy] = this.toMap(SQUARE.x, SQUARE.z); g.fillStyle = '#e2b98a'; g.beginPath(); g.arc(sx, sy, 19 / MAP_R * 96, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f8f5b'; g.beginPath(); g.arc(sx, sy, 4, 0, Math.PI * 2); g.fill();
    for (const h of HOUSES) {
      const [x, y] = this.toMap(h.x, h.z);
      g.fillStyle = litHouses[h.id] ? '#ffb43a' : (h.deliver ? '#8a5634' : '#b58a68');
      g.fillRect(x - 3, y - 3, 6, 6);
    }
    for (const b of [TOWER, POST, BAKERY, WINDMILL]) { const [x, y] = this.toMap(b.x, b.z); g.fillStyle = '#c8403a'; g.fillRect(x - 3.5, y - 3.5, 7, 7); }
    g.restore();
    g.strokeStyle = 'rgba(255,246,232,.9)'; g.lineWidth = 3; g.beginPath(); g.arc(100, 100, 97, 0, Math.PI * 2); g.stroke();
  }
  draw(px, pz, heading, pois, t) {
    const g = this.ctx;
    g.clearRect(0, 0, 200, 200);
    g.drawImage(this.base, 0, 0);
    for (const p of pois) {
      const [x, y] = this.toMap(p.x, p.z);
      const pulse = p.hot ? 1 + 0.25 * Math.sin(t * 5) : 1;
      g.fillStyle = p.hot ? '#ffc94d' : '#ffffff'; g.strokeStyle = '#5a2e17'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, 5 * pulse, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    const [x, y] = this.toMap(px, pz);
    g.save(); g.translate(x, y); g.rotate(-heading + Math.PI);
    g.fillStyle = '#d8433f'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
export { POIS };
