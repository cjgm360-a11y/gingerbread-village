(() => {
'use strict';

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
const hintEl = document.getElementById('hint');
const dotsEl = document.getElementById('dots');
const dotEls = Array.from(dotsEl.children);
const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// World is authored in a 1600x900 space, anchored to the bottom and centred horizontally.
const WW = 1600, WH = 900, M = 40;
let W = 0, H = 0, dpr = 1, s = 1, ox = 0, oy = 0, vx0 = 0, vx1 = WW, vy0 = 0;
const moon = { x: 300, y: 150 };

const ICE = '#fff8ee';
const ICE_SH = 'rgba(92,48,24,0.32)';
const WARM = ['#ffd27a', '#ff6b5e', '#8fe3c8', '#ffa3bd', '#fff1c9'];

// ---------- helpers ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function shade(c, f) {
  const [r, g, b] = hex(c), t = f < 0 ? 0 : 255, p = Math.abs(f);
  return `rgb(${Math.round(r + (t - r) * p)},${Math.round(g + (t - g) * p)},${Math.round(b + (t - b) * p)})`;
}
function rgba(c, a) { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; }
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

function pipe(c, build, lw, color = ICE) {
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.translate(0, lw * 0.35);
  c.strokeStyle = ICE_SH; c.lineWidth = lw;
  c.beginPath(); build(c); c.stroke();
  c.restore();
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = color; c.lineWidth = lw;
  c.beginPath(); build(c); c.stroke();
  c.restore();
}

function drips(c, x1, y1, x2, y2, R, k, color = ICE, density = 0.62) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(1, Math.floor(len / (8 * k)));
  c.fillStyle = color;
  for (let i = 1; i < n; i++) {
    if (R() > density) continue;
    const t = i / n, x = lerp(x1, x2, t), y = lerp(y1, y2, t);
    const L = (3 + R() * 9) * k, wd = (1.8 + R() * 1.3) * k;
    c.beginPath();
    c.moveTo(x - wd, y - 1);
    c.lineTo(x - wd, y + L - wd);
    c.arc(x, y + L - wd, wd, Math.PI, 0, true);
    c.lineTo(x + wd, y - 1);
    c.closePath();
    c.fill();
  }
}

function speckle(c, x, y, w, h, R, k, dens) {
  const n = Math.floor(w * h * dens / (k * k * 60));
  for (let i = 0; i < n; i++) {
    const px = x + R() * w, py = y + R() * h, r = (0.5 + R() * 1.0) * k;
    c.fillStyle = R() < 0.65 ? 'rgba(88,42,16,0.26)' : 'rgba(255,224,176,0.15)';
    c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  }
}

function scallopLine(c, x1, x2, y, size) {
  const n = Math.max(2, Math.round((x2 - x1) / size)), st = (x2 - x1) / n;
  c.moveTo(x1, y);
  for (let i = 0; i < n; i++) { const a = x1 + st * i; c.quadraticCurveTo(a + st / 2, y + st * 0.75, a + st, y); }
}

function smoothPoly(c, pts) {
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
    c.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const l = pts[pts.length - 1];
  c.lineTo(l.x, l.y);
}

function makeSprite(size, stops) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  c.fillStyle = g; c.fillRect(0, 0, size, size);
  return cv;
}
const SPR = {
  flake: makeSprite(32, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']]),
  smoke: makeSprite(64, [[0, 'rgba(225,230,250,0.55)'], [0.6, 'rgba(210,218,245,0.18)'], [1, 'rgba(200,210,240,0)']]),
  warm: makeSprite(128, [[0, 'rgba(255,196,110,0.9)'], [0.25, 'rgba(255,160,70,0.42)'], [1, 'rgba(255,130,40,0)']]),
};
const bulbSprites = WARM.map(col => {
  const [r, g, b] = hex(col);
  return makeSprite(64, [[0, `rgba(${r},${g},${b},0.95)`], [0.22, `rgba(${r},${g},${b},0.45)`], [1, `rgba(${r},${g},${b},0)`]]);
});

// ---------- scene data ----------
const houses = [
  { x: 528, by: 640, w: 116, h: 170, rh: 92, d: 50, layer: 0, body: '#bd743e', roof: 'pink', door: '#79cdb4', gable: 'none', seed: 23,
    doorX: 0, doorW: 32, doorH: 58,
    wins: [{ x: -28, y: -118, w: 24, h: 36, arch: true }, { x: 28, y: -118, w: 24, h: 36, arch: true },
      { side: true, x: 25, y: -116, w: 18, h: 34, arch: true }, { side: true, x: 25, y: -44, w: 18, h: 28 },
      { round: true, x: 0, y: -206, r: 11 }] },
  { x: 1075, by: 636, w: 142, h: 124, rh: 102, d: 56, layer: 0, body: '#c98449', roof: 'mint', door: '#d8433f', gable: 'heart', seed: 37,
    doorX: -36, doorW: 32, doorH: 60,
    wins: [{ x: 26, y: -66, w: 48, h: 46 }, { side: true, x: 28, y: -70, w: 22, h: 36, arch: true }] },
  { x: 300, by: 742, w: 206, h: 140, rh: 126, d: 84, layer: 1, body: '#c57c44', roof: 'snow', door: '#d8433f', gable: 'none', seed: 11,
    doorX: 0, doorW: 42, doorH: 74,
    wins: [{ x: -62, y: -84, w: 34, h: 46, arch: true }, { x: 62, y: -84, w: 34, h: 46, arch: true },
      { side: true, x: 42, y: -86, w: 26, h: 42, arch: true }, { round: true, x: 0, y: -190, r: 17 }] },
  { x: 1292, by: 748, w: 184, h: 172, rh: 112, d: 72, layer: 1, body: '#c07740', roof: 'choc', door: '#79cdb4', gable: 'wreath', seed: 51,
    doorX: 0, doorW: 38, doorH: 66,
    wins: [{ x: -56, y: -50, w: 34, h: 42, arch: true }, { x: 56, y: -50, w: 34, h: 42, arch: true },
      { x: -52, y: -126, w: 30, h: 38 }, { x: 0, y: -126, w: 30, h: 38 }, { x: 52, y: -126, w: 30, h: 38 },
      { side: true, x: 36, y: -56, w: 24, h: 38, arch: true }, { side: true, x: 36, y: -128, w: 24, h: 36 }] },
];
const LAYER_DEPTH = [0.38, 0.62];
const TREE_DEPTH = 0.48, LAND_DEPTH = 0.16, FG_DEPTH = 1;
const ROOF_COL = { pink: '#e78ea6', mint: '#86cfb7', choc: '#6f3c23' };

houses.forEach((hs, i) => {
  hs.i = i;
  hs.dir = hs.x < WW / 2 ? 1 : -1;
  hs.k = Math.sqrt(hs.w / 180);
  hs.lit = false; hs.T = 0; hs.hover = 0; hs.smokeAcc = 0; hs.flash = 0;
  hs.wins.forEach((wn, j) => { wn.ph = Math.random() * 100; wn.order = j; });
});

const tree = {
  x: 800, by: 662,
  tiers: [[648, 132, 512], [586, 110, 452], [526, 88, 398], [468, 66, 352], [414, 44, 318]],
  starY: 306, bulbs: [], T: 0, star: 0, wiggle: 0,
};
const lamps = [{ x: 612, by: 776, hd: -1 }, { x: 988, by: 778, hd: 1 }];

let farVillage = [];
let stars = [];
let flakes = [];
const sparks = [];
const smoke = [];
const state = { done: false, doneAt: 0, aurora: 0, hovered: -1, overTree: false, burst: 0 };
const par = { x: 0, y: 0, tx: 0, ty: 0 };

// ---------- terrain ----------
const farY = x => 528 - 20 * Math.sin(x * 0.0042 + 1.1) - 11 * Math.sin(x * 0.0113 + 2.3) - 5 * Math.sin(x * 0.031);
const midY = x => 580 - 12 * Math.sin(x * 0.0061 + 0.4) - 7 * Math.sin(x * 0.0172 + 1.7);
const fieldY = x => 606 - 4 * Math.sin(x * 0.009 + 0.8);
const fgY = x => 846 + 13 * Math.sin(x * 0.0083 + 0.6) + 7 * Math.sin(x * 0.021 + 1.3) + 34 * Math.exp(-Math.pow((x - 800) / 300, 2));

// ---------- geometry ----------
function houseGeom(hs) {
  const { w, h, rh, d } = hs, dy = d * 0.42, e = 0.12;
  const apex = { x: 0, y: -h - rh };
  const E0 = { x: (1 + e) * w / 2, y: -h + e * rh }, L0 = { x: -(1 + e) * w / 2, y: -h + e * rh };
  const bd = d * 1.1, bdy = dy * 1.1;
  const R1 = { x: apex.x + bd, y: apex.y - bdy }, E1 = { x: E0.x + bd, y: E0.y - bdy };
  const P = (u, v) => ({
    x: lerp(lerp(E0.x, E1.x, u), lerp(apex.x, R1.x, u), v),
    y: lerp(lerp(E0.y, E1.y, u), lerp(apex.y, R1.y, u), v),
  });
  return { dy, apex, E0, L0, R1, E1, bd, bdy, P };
}
const toWorld = (hs, p) => ({ x: hs.x + hs.dir * p.x, y: hs.by + p.y });

function winPath(c, wn) {
  if (wn.round) { c.moveTo(wn.x + wn.r, wn.y); c.arc(wn.x, wn.y, wn.r, 0, TAU); return; }
  const x = wn.x - wn.w / 2, y = wn.y - wn.h / 2;
  if (wn.arch) {
    const r = wn.w / 2;
    c.moveTo(x, y + wn.h); c.lineTo(x, y + r);
    c.arc(wn.x, y + r, r, Math.PI, 0);
    c.lineTo(x + wn.w, y + wn.h); c.closePath();
  } else c.rect(x, y, wn.w, wn.h);
}
function winSpace(c, hs, wn) { if (wn.side) c.transform(1, -0.42, 0, 1, hs.w / 2, 0); }

// ---------- house art (cached) ----------
function drawHouse(c, hs) {
  const R = rng(hs.seed);
  const { w, h, rh, d, k } = hs;
  const g = houseGeom(hs);
  const { dy, apex, E0, L0, R1, E1, bd, bdy, P } = g;
  c.save();
  c.translate(hs.x, hs.by);
  c.scale(hs.dir, 1);

  // contact shadow
  c.save();
  c.translate(d * 0.4, -dy * 0.25); c.scale(1, 0.17);
  const sr = w * 0.78 + d * 0.6;
  let gr = c.createRadialGradient(0, 0, 0, 0, 0, sr);
  gr.addColorStop(0, 'rgba(28,36,92,0.5)'); gr.addColorStop(1, 'rgba(28,36,92,0)');
  c.fillStyle = gr; c.beginPath(); c.arc(0, 0, sr, 0, TAU); c.fill();
  c.restore();

  // side wall
  c.beginPath();
  c.moveTo(w / 2, 0); c.lineTo(w / 2 + d, -dy); c.lineTo(w / 2 + d, -h - dy); c.lineTo(w / 2, -h); c.closePath();
  let lg = c.createLinearGradient(w / 2, 0, w / 2 + d, 0);
  lg.addColorStop(0, shade(hs.body, -0.3)); lg.addColorStop(1, shade(hs.body, -0.44));
  c.fillStyle = lg; c.fill();
  c.save(); c.clip(); speckle(c, w / 2, -h - dy, d, h + dy, R, k, 0.1);
  // soft roof shadow on side wall
  lg = c.createLinearGradient(0, -h - dy, 0, -h - dy + 26 * k);
  lg.addColorStop(0, 'rgba(30,14,10,0.35)'); lg.addColorStop(1, 'rgba(30,14,10,0)');
  c.fillStyle = lg; c.fillRect(w / 2, -h - dy - 4, d + 2, 40 * k);
  c.restore();
  pipe(c, cc => { cc.moveTo(w / 2 + d, -dy - 4 * k); cc.lineTo(w / 2 + d, -h - dy + 4 * k); }, 3 * k);
  c.save(); c.transform(1, -0.42, 0, 1, w / 2, 0);
  pipe(c, cc => scallopLine(cc, 4 * k, d - 4 * k, -h + 6 * k, 9 * k), 2.4 * k);
  c.restore();

  // front wall + gable
  c.beginPath();
  c.moveTo(-w / 2, 0); c.lineTo(-w / 2, -h); c.lineTo(0, -h - rh); c.lineTo(w / 2, -h); c.lineTo(w / 2, 0); c.closePath();
  lg = c.createLinearGradient(0, -h - rh, 0, 0);
  lg.addColorStop(0, shade(hs.body, 0.07)); lg.addColorStop(1, shade(hs.body, -0.1));
  c.fillStyle = lg; c.fill();
  c.save(); c.clip();
  speckle(c, -w / 2, -h - rh, w, h + rh, R, k, 0.12);
  lg = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  lg.addColorStop(0, 'rgba(255,230,200,0.08)'); lg.addColorStop(0.5, 'rgba(255,230,200,0)'); lg.addColorStop(1, 'rgba(40,16,8,0.12)');
  c.fillStyle = lg; c.fillRect(-w / 2, -h - rh, w, h + rh);
  c.restore();

  // front icing: gable divider, corners, base dots
  pipe(c, cc => scallopLine(cc, -w / 2 + 3 * k, w / 2 - 3 * k, -h + 2 * k, 11 * k), 2.6 * k);
  pipe(c, cc => { cc.moveTo(-w / 2 + 2 * k, -6 * k); cc.lineTo(-w / 2 + 2 * k, -h + 4 * k); cc.moveTo(w / 2 - 2 * k, -6 * k); cc.lineTo(w / 2 - 2 * k, -h + 4 * k); }, 3 * k);
  for (let x = -w / 2 + 10 * k; x < w / 2 - 6 * k; x += 11 * k) {
    if (Math.abs(x - hs.doorX) < hs.doorW / 2 + 6 * k) continue;
    c.fillStyle = ICE_SH; c.beginPath(); c.arc(x, -15 * k + 1, 2 * k, 0, TAU); c.fill();
    c.fillStyle = ICE; c.beginPath(); c.arc(x, -15 * k, 2 * k, 0, TAU); c.fill();
  }

  // door
  {
    const dx = hs.doorX, dw = hs.doorW, dh = hs.doorH, r = dw / 2;
    const path = cc => { cc.moveTo(dx - r, 0); cc.lineTo(dx - r, -dh + r); cc.arc(dx, -dh + r, r, Math.PI, 0); cc.lineTo(dx + r, 0); };
    // warm door step glow is dynamic; here the door itself
    c.beginPath(); path(c); c.closePath();
    lg = c.createLinearGradient(dx - r, 0, dx + r, 0);
    lg.addColorStop(0, shade(hs.door, 0.08)); lg.addColorStop(1, shade(hs.door, -0.22));
    c.fillStyle = lg; c.fill();
    c.save(); c.clip();
    c.strokeStyle = rgba('#000000', 0.12); c.lineWidth = 1.2 * k;
    for (let i = 1; i < 4; i++) { const x = dx - r + (dw / 4) * i; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, -dh); c.stroke(); }
    c.restore();
    pipe(c, cc => path(cc), 3 * k);
    c.fillStyle = '#ffd36e'; c.beginPath(); c.arc(dx + r * 0.55, -dh * 0.42, 2.4 * k, 0, TAU); c.fill();
    // tiny wreath on door
    c.save();
    c.strokeStyle = '#2f7a58'; c.lineWidth = 4 * k; c.beginPath(); c.arc(dx, -dh + r + 2 * k, 6.5 * k, 0, TAU); c.stroke();
    c.fillStyle = '#e8473f';
    for (let a = 0; a < 6; a++) { c.beginPath(); c.arc(dx + Math.cos(a) * 6.5 * k, -dh + r + 2 * k + Math.sin(a) * 6.5 * k, 1.3 * k, 0, TAU); c.fill(); }
    c.restore();
    // candy cane beside the door
    const cx = dx + hs.dir * 0 + (dx <= 0 ? -r - 9 * k : r + 9 * k), ch = dh * 0.62;
    c.save();
    const cane = cc => { cc.moveTo(cx, -2 * k); cc.lineTo(cx, -ch); cc.arc(cx + 5 * k, -ch, 5 * k, Math.PI, 0); };
    c.lineCap = 'round'; c.lineWidth = 4.2 * k; c.strokeStyle = ICE; c.beginPath(); cane(c); c.stroke();
    c.setLineDash([3.2 * k, 3.2 * k]); c.lineCap = 'butt'; c.strokeStyle = '#e0403c'; c.beginPath(); cane(c); c.stroke();
    c.restore();
  }

  // gable decoration
  if (hs.gable === 'heart') {
    const gy = -h - rh * 0.42, sz = 10 * k;
    pipe(c, cc => {
      cc.moveTo(0, gy + sz * 0.9);
      cc.bezierCurveTo(-sz * 1.4, gy, -sz * 0.9, gy - sz * 1.0, 0, gy - sz * 0.35);
      cc.bezierCurveTo(sz * 0.9, gy - sz * 1.0, sz * 1.4, gy, 0, gy + sz * 0.9);
    }, 2.6 * k);
    c.fillStyle = '#e8473f'; c.beginPath(); c.arc(0, gy - sz * 0.05, 2.2 * k, 0, TAU); c.fill();
  } else if (hs.gable === 'wreath') {
    const gy = -h - rh * 0.42, rr = 13 * k;
    c.save();
    for (let a = 0; a < 18; a++) {
      const an = a / 18 * TAU;
      c.fillStyle = a % 2 ? '#2d7a57' : '#3c9068';
      c.beginPath(); c.ellipse(Math.cos(an) * rr, gy + Math.sin(an) * rr, 5 * k, 3.2 * k, an + 1.2, 0, TAU); c.fill();
    }
    c.fillStyle = '#e8473f';
    for (let a = 0; a < 5; a++) { const an = a / 5 * TAU + 0.4; c.beginPath(); c.arc(Math.cos(an) * rr, gy + Math.sin(an) * rr, 1.8 * k, 0, TAU); c.fill(); }
    c.beginPath(); c.moveTo(0, gy + rr); c.lineTo(-7 * k, gy + rr - 5 * k); c.lineTo(-7 * k, gy + rr + 5 * k); c.closePath();
    c.moveTo(0, gy + rr); c.lineTo(7 * k, gy + rr - 5 * k); c.lineTo(7 * k, gy + rr + 5 * k); c.closePath(); c.fill();
    c.restore();
  }

  // roof plane
  const roofPath = cc => { cc.beginPath(); cc.moveTo(apex.x, apex.y); cc.lineTo(R1.x, R1.y); cc.lineTo(E1.x, E1.y); cc.lineTo(E0.x, E0.y); cc.closePath(); };
  roofPath(c);
  if (hs.roof === 'snow') {
    lg = c.createLinearGradient(E0.x, E0.y, R1.x, R1.y);
    lg.addColorStop(0, '#dfe6fb'); lg.addColorStop(1, '#f7f9ff');
    c.fillStyle = lg; c.fill();
    c.save(); roofPath(c); c.clip();
    c.strokeStyle = 'rgba(130,150,205,0.35)'; c.lineWidth = 1.2 * k;
    const rows = 7;
    for (let i = 1; i < rows; i++) {
      const v = i / rows, a = P(0, v), b = P(1, v);
      const n = 6, st = 1 / n;
      c.beginPath(); c.moveTo(a.x, a.y);
      for (let j = 0; j < n; j++) {
        const p1 = P((j + 1) * st, v), pm = P((j + 0.5) * st, v - 0.06);
        c.quadraticCurveTo(pm.x, pm.y, p1.x, p1.y);
      }
      c.stroke();
    }
    c.restore();
  } else {
    const col = ROOF_COL[hs.roof];
    c.fillStyle = shade(col, -0.3); c.fill();
    c.save(); roofPath(c); c.clip();
    const vlen = Math.hypot(apex.x - E0.x, apex.y - E0.y), ulen = Math.hypot(bd, bdy);
    const r = 6.6 * k, rows = Math.ceil(vlen / (r * 1.15)), cols = Math.ceil(ulen / (r * 1.7)) + 2;
    for (let i = 0; i <= rows; i++) {
      const v = i / rows;
      for (let j = -1; j <= cols; j++) {
        const u = (j + (i % 2) * 0.5) * (r * 1.7) / ulen;
        const p = P(u, v);
        c.beginPath(); c.arc(p.x, p.y, r, 0, TAU);
        c.fillStyle = shade(col, (R() - 0.5) * 0.12 - v * 0.05);
        c.fill();
        c.strokeStyle = shade(col, -0.32); c.lineWidth = 1.1 * k; c.stroke();
      }
    }
    // snow cap
    c.beginPath();
    const capPts = [];
    const nn = 7;
    for (let j = 0; j <= nn; j++) {
      const u = j / nn, v = 0.62 + (R() - 0.5) * 0.12 + (j % 2 ? 0.05 : 0);
      capPts.push(P(u, v));
    }
    c.moveTo(apex.x, apex.y);
    c.lineTo(capPts[0].x, capPts[0].y);
    for (let j = 1; j < capPts.length; j++) {
      const pm = { x: (capPts[j - 1].x + capPts[j].x) / 2, y: (capPts[j - 1].y + capPts[j].y) / 2 + 3 * k };
      c.quadraticCurveTo(pm.x, pm.y, capPts[j].x, capPts[j].y);
    }
    c.lineTo(R1.x, R1.y); c.closePath();
    lg = c.createLinearGradient(E0.x, E0.y, R1.x, R1.y);
    lg.addColorStop(0, '#dde5fb'); lg.addColorStop(1, '#f8faff');
    c.fillStyle = lg; c.fill();
    c.restore();
  }

  // chimney
  {
    const cb = P(0.6, 0.5), cw = 15 * k, ch = rh * 0.44, cd = 8 * k, slope = rh / (w / 2);
    const col = shade(hs.body, -0.18);
    c.beginPath();
    c.moveTo(cb.x, cb.y + 2); c.lineTo(cb.x, cb.y - ch); c.lineTo(cb.x + cw, cb.y - ch); c.lineTo(cb.x + cw, cb.y + cw * slope + 2); c.closePath();
    c.fillStyle = col; c.fill();
    c.beginPath();
    c.moveTo(cb.x + cw, cb.y - ch); c.lineTo(cb.x + cw + cd, cb.y - ch - cd * 0.42);
    c.lineTo(cb.x + cw + cd, cb.y + cw * slope - cd * 0.42 + 2); c.lineTo(cb.x + cw, cb.y + cw * slope + 2); c.closePath();
    c.fillStyle = shade(hs.body, -0.45); c.fill();
    c.strokeStyle = 'rgba(255,248,238,0.55)'; c.lineWidth = 1 * k;
    for (let yy = cb.y - ch + 6 * k; yy < cb.y + cw * slope; yy += 6 * k) {
      c.beginPath(); c.moveTo(cb.x + 1, yy); c.lineTo(cb.x + cw - 1, yy); c.stroke();
    }
    // snow cap
    c.fillStyle = ICE_SH;
    c.beginPath(); c.ellipse(cb.x + cw / 2 + cd / 2, cb.y - ch - cd * 0.2 + 2, cw * 0.78, 4.6 * k, -0.2, 0, TAU); c.fill();
    c.fillStyle = '#f6f8ff';
    c.beginPath(); c.ellipse(cb.x + cw / 2 + cd / 2, cb.y - ch - cd * 0.2, cw * 0.78, 4.6 * k, -0.2, 0, TAU); c.fill();
    c.fillStyle = '#f6f8ff';
    c.beginPath(); c.ellipse(cb.x + cw / 2, cb.y + cw * slope * 0.5 + 1, cw * 0.8, 3.5 * k, Math.atan(slope) * 0.5, 0, TAU); c.fill();
    hs.chim = { x: cb.x + cw / 2 + cd / 2, y: cb.y - ch - cd * 0.2 - 3 * k };
  }

  // ridge snow + gumdrops
  pipe(c, cc => { cc.moveTo(apex.x, apex.y); cc.lineTo(R1.x, R1.y); }, 7 * k, '#f7f9ff');
  {
    const n = 3, cols = ['#e8473f', '#7fd8be', '#ffcf6b'];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.6) / (n + 0.4);
      const px = lerp(apex.x, R1.x, t), py = lerp(apex.y, R1.y, t) - 3 * k, rr = 4.6 * k;
      const col = cols[(i + hs.seed) % 3];
      c.beginPath(); c.moveTo(px - rr, py + rr * 0.6); c.lineTo(px - rr, py); c.arc(px, py, rr, Math.PI, 0); c.lineTo(px + rr, py + rr * 0.6); c.closePath();
      const gg = c.createLinearGradient(px - rr, py - rr, px + rr, py + rr);
      gg.addColorStop(0, shade(col, 0.35)); gg.addColorStop(1, shade(col, -0.15));
      c.fillStyle = gg; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.75)';
      for (let q = 0; q < 4; q++) { c.beginPath(); c.arc(px + (R() - 0.5) * rr * 1.4, py + (R() - 0.6) * rr, 0.6 * k, 0, TAU); c.fill(); }
    }
  }

  // back gable edge + eave
  pipe(c, cc => { cc.moveTo(R1.x, R1.y); cc.lineTo(E1.x, E1.y); }, 4.5 * k, '#eef2ff');
  pipe(c, cc => { cc.moveTo(E0.x, E0.y); cc.lineTo(E1.x, E1.y); }, 6.5 * k);
  drips(c, E0.x, E0.y + 2 * k, E1.x, E1.y + 2 * k, R, k);

  // front gable icing band
  const bw = 10 * k;
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(70,40,30,0.35)'; c.lineWidth = bw + 2 * k;
  c.beginPath(); c.moveTo(L0.x, L0.y + 2 * k); c.lineTo(apex.x, apex.y + 2 * k); c.lineTo(E0.x, E0.y + 2 * k); c.stroke();
  c.strokeStyle = '#f9fbff'; c.lineWidth = bw;
  c.beginPath(); c.moveTo(L0.x, L0.y); c.lineTo(apex.x, apex.y); c.lineTo(E0.x, E0.y); c.stroke();
  c.strokeStyle = 'rgba(160,180,225,0.55)'; c.lineWidth = 2 * k;
  c.beginPath(); c.moveTo(L0.x + 2 * k, L0.y + bw * 0.32); c.lineTo(apex.x, apex.y + bw * 0.45); c.lineTo(E0.x - 2 * k, E0.y + bw * 0.32); c.stroke();
  c.restore();
  drips(c, L0.x + 6 * k, L0.y + bw * 0.4, apex.x - 4 * k, apex.y + bw * 0.5, R, k);
  drips(c, apex.x + 4 * k, apex.y + bw * 0.5, E0.x - 6 * k, E0.y + bw * 0.4, R, k);

  // bulbs along the gable band (drawn live)
  hs.bulbs = [];
  {
    const segs = [[L0, apex], [apex, E0]];
    let idx = 0;
    segs.forEach(([a, b], si) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.round(len / (17 * k));
      for (let i = si ? 1 : 0; i <= n; i++) {
        const t = i / n;
        hs.bulbs.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) + bw * 0.62, c: idx++ % WARM.length });
      }
    });
  }

  // base snow drift
  {
    const pts = [];
    const nf = Math.round(w / (16 * k));
    for (let i = 0; i <= nf; i++) {
      const x = lerp(-w / 2 - 12 * k, w / 2, i / nf);
      const nearDoor = Math.abs(x - hs.doorX) < hs.doorW / 2 + 4 * k;
      pts.push({ x, y: nearDoor ? -2 * k : -(5 + R() * 7) * k });
    }
    const ns = Math.max(2, Math.round(d / (16 * k)));
    for (let i = 1; i <= ns; i++) {
      const t = i / ns;
      pts.push({ x: w / 2 + (d + 9 * k) * t, y: -dy * t - (4 + R() * 6) * k });
    }
    pts[0].y = 2;
    pts[pts.length - 1].y = -dy + 3;
    c.beginPath();
    smoothPoly(c, pts);
    c.lineTo(w / 2 + d + 9 * k, -dy + 8 * k); c.lineTo(w / 2, 7 * k); c.lineTo(-w / 2 - 12 * k, 7 * k); c.closePath();
    lg = c.createLinearGradient(0, -14 * k, 0, 6 * k);
    lg.addColorStop(0, '#f8faff'); lg.addColorStop(1, '#c3cff0');
    c.fillStyle = lg; c.fill();
  }

  // cut window holes, then pipe frames on top
  c.save();
  c.globalCompositeOperation = 'destination-out';
  hs.wins.forEach(wn => { c.save(); winSpace(c, hs, wn); c.beginPath(); winPath(c, wn); c.fill(); c.restore(); });
  c.restore();
  hs.wins.forEach(wn => {
    c.save(); winSpace(c, hs, wn);
    const lw = (wn.side ? 2.6 : 3.2) * k;
    pipe(c, cc => winPath(cc, wn), lw);
    if (wn.round) {
      pipe(c, cc => { cc.moveTo(wn.x - wn.r, wn.y); cc.lineTo(wn.x + wn.r, wn.y); cc.moveTo(wn.x, wn.y - wn.r); cc.lineTo(wn.x, wn.y + wn.r); }, 2 * k);
    } else {
      const top = wn.y - wn.h / 2 + (wn.arch ? wn.w * 0.3 : 0);
      pipe(c, cc => { cc.moveTo(wn.x, top); cc.lineTo(wn.x, wn.y + wn.h / 2); cc.moveTo(wn.x - wn.w / 2, wn.y + wn.h * 0.08); cc.lineTo(wn.x + wn.w / 2, wn.y + wn.h * 0.08); }, 2 * k);
      // snowy sill
      c.fillStyle = ICE_SH; c.beginPath(); c.ellipse(wn.x, wn.y + wn.h / 2 + 3.4 * k, wn.w / 2 + 4 * k, 3 * k, 0, 0, TAU); c.fill();
      c.fillStyle = '#f8faff'; c.beginPath(); c.ellipse(wn.x, wn.y + wn.h / 2 + 2.4 * k, wn.w / 2 + 4 * k, 3 * k, 0, 0, TAU); c.fill();
    }
    c.restore();
  });

  c.restore();
  hs.geom = g;
  const { w: ww } = hs;
  hs.poly = [
    { x: -ww / 2 - 8, y: 4 }, { x: -ww / 2 - 14, y: -h + 10 }, { x: 0, y: -h - rh - 12 }, { x: d + 10, y: -h - rh - dy - 14 },
    { x: ww / 2 + d + 12, y: -h - dy + 10 }, { x: ww / 2 + d + 8, y: -dy }, { x: ww / 2, y: 6 },
  ];
}

// ---------- tree ----------
function tierPath(c, cx, by, hw, top) {
  c.moveTo(cx, top);
  c.quadraticCurveTo(cx + hw * 0.4, top + (by - top) * 0.52, cx + hw, by);
  const n = Math.max(4, Math.round(hw / 15));
  for (let i = 0; i < n; i++) {
    const x1 = cx + hw - (2 * hw) * (i + 1) / n, xm = cx + hw - (2 * hw) * (i + 0.5) / n;
    c.quadraticCurveTo(xm, by + 10, x1, by);
  }
  c.quadraticCurveTo(cx - hw * 0.4, top + (by - top) * 0.52, cx, top);
}
function garland(cx, by, hw, top, f) {
  // a sagging quadratic across the tier
  const y0 = lerp(top, by, 0.55), y1 = lerp(top, by, 0.78);
  const hw0 = hw * (y0 - top) / (by - top) * 0.92, hw1 = hw * (y1 - top) / (by - top) * 0.95;
  const a = { x: cx - hw0, y: y0 }, b = { x: cx + hw1, y: y1 }, m = { x: cx - hw * 0.05, y: lerp(y0, y1, 0.5) + (by - top) * 0.2 };
  const t = f, it = 1 - t;
  return { x: it * it * a.x + 2 * it * t * m.x + t * t * b.x, y: it * it * a.y + 2 * it * t * m.y + t * t * b.y };
}

function drawTree(c) {
  const R = rng(77);
  const { x: cx, by } = tree;
  // base snow mound + soft shadow
  c.save(); c.translate(cx + 20, by + 6); c.scale(1, 0.16);
  let gr = c.createRadialGradient(0, 0, 0, 0, 0, 200);
  gr.addColorStop(0, 'rgba(28,36,92,0.45)'); gr.addColorStop(1, 'rgba(28,36,92,0)');
  c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 200, 0, TAU); c.fill(); c.restore();
  // trunk
  let lg = c.createLinearGradient(cx - 13, 0, cx + 13, 0);
  lg.addColorStop(0, '#a8683a'); lg.addColorStop(1, '#6e3d1f');
  c.fillStyle = lg; c.fillRect(cx - 12, by - 30, 24, 34);

  tree.bulbs = [];
  const tiers = tree.tiers;
  tiers.forEach(([tb, hw, top], ti) => {
    c.beginPath(); tierPath(c, cx, tb, hw, top); c.closePath();
    lg = c.createLinearGradient(cx - hw, 0, cx + hw, 0);
    lg.addColorStop(0, '#3f8f6c'); lg.addColorStop(0.45, '#2c7458'); lg.addColorStop(1, '#1a4a3c');
    c.fillStyle = lg; c.fill();
    c.save(); c.clip();
    // shading under next tier
    lg = c.createLinearGradient(0, top, 0, top + (tb - top) * 0.45);
    lg.addColorStop(0, 'rgba(10,30,30,0.45)'); lg.addColorStop(1, 'rgba(10,30,30,0)');
    c.fillStyle = lg; c.fillRect(cx - hw, top, hw * 2, (tb - top));
    // needle texture
    c.strokeStyle = 'rgba(120,200,160,0.16)'; c.lineWidth = 1.2;
    for (let i = 0; i < hw * 0.9; i++) {
      const px = cx + (R() - 0.5) * hw * 2, py = lerp(top, tb, 0.3 + R() * 0.7);
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + (px < cx ? -4 : 4), py + 4); c.stroke();
    }
    // snow along the scalloped hem
    c.strokeStyle = '#f2f6ff'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath();
    const n = Math.max(4, Math.round(hw / 15));
    c.moveTo(cx + hw, tb - 3);
    for (let i = 0; i < n; i++) {
      const x1 = cx + hw - (2 * hw) * (i + 1) / n, xm = cx + hw - (2 * hw) * (i + 0.5) / n;
      c.quadraticCurveTo(xm, tb + 7, x1, tb - 3);
    }
    c.stroke();
    c.restore();
    // moonlit rim on the left slope
    c.strokeStyle = 'rgba(214,232,255,0.5)'; c.lineWidth = 2.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - 2, top + 4); c.quadraticCurveTo(cx - hw * 0.4, top + (tb - top) * 0.52, cx - hw + 3, tb - 4); c.stroke();
    // icing bead garland + bulbs
    if (ti < tiers.length - 1) {
      const steps = Math.round(hw / 4.2);
      for (let i = 0; i <= steps; i++) {
        const p = garland(cx, tb, hw, top, i / steps);
        if (i % 3 === 0) tree.bulbs.push({ x: p.x, y: p.y + 2.5, c: tree.bulbs.length % WARM.length, ti });
        else {
          c.fillStyle = 'rgba(60,30,20,0.3)'; c.beginPath(); c.arc(p.x, p.y + 0.8, 1.9, 0, TAU); c.fill();
          c.fillStyle = ICE; c.beginPath(); c.arc(p.x, p.y, 1.9, 0, TAU); c.fill();
        }
      }
    }
    // ornaments hanging at the hem
    const orn = ['#e8473f', '#ffcf6b', '#e8473f', '#7fd8be'];
    const no = Math.max(2, Math.round(hw / 40));
    for (let i = 0; i < no; i++) {
      const ox2 = cx + lerp(-hw * 0.72, hw * 0.72, (i + 0.5) / no) + (R() - 0.5) * 10;
      const oy2 = tb + 4;
      const col = orn[(i + ti) % orn.length], rr = 4.2 + R() * 1.2;
      c.strokeStyle = 'rgba(255,240,210,0.6)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(ox2, oy2 - 6); c.lineTo(ox2, oy2); c.stroke();
      const og = c.createRadialGradient(ox2 - rr * 0.4, oy2 + rr * 0.6, 0.5, ox2, oy2 + rr, rr * 1.2);
      og.addColorStop(0, shade(col, 0.55)); og.addColorStop(0.5, col); og.addColorStop(1, shade(col, -0.35));
      c.fillStyle = og; c.beginPath(); c.arc(ox2, oy2 + rr, rr, 0, TAU); c.fill();
    }
  });
  tree.bulbs.sort((a, b) => b.y - a.y);

  // snow mound at the foot
  c.beginPath();
  const mp = [];
  for (let i = 0; i <= 12; i++) mp.push({ x: cx - 150 + i * 25, y: by + 4 - Math.sin(i / 12 * Math.PI) * 14 - R() * 4 });
  mp[0].y = by + 10; mp[12].y = by + 10;
  smoothPoly(c, mp); c.lineTo(cx + 150, by + 18); c.lineTo(cx - 150, by + 18); c.closePath();
  lg = c.createLinearGradient(0, by - 14, 0, by + 18);
  lg.addColorStop(0, '#f8faff'); lg.addColorStop(0.55, 'rgba(226,233,252,0.85)'); lg.addColorStop(1, 'rgba(200,212,242,0)');
  c.fillStyle = lg; c.fill();

  // presents
  const gifts = [
    { x: cx - 74, y: by + 8, w: 34, h: 26, col: '#d8433f', rib: ICE },
    { x: cx - 42, y: by + 12, w: 24, h: 18, col: '#7fd0b8', rib: '#e8473f' },
    { x: cx + 54, y: by + 10, w: 30, h: 24, col: '#f3e3c3', rib: '#d8433f' },
  ];
  gifts.forEach(gf => {
    const { x, y, w, h, col, rib } = gf, dd = w * 0.32;
    c.fillStyle = col; c.fillRect(x - w / 2, y - h, w, h);
    c.fillStyle = shade(col, -0.25);
    c.beginPath(); c.moveTo(x + w / 2, y); c.lineTo(x + w / 2 + dd, y - dd * 0.42); c.lineTo(x + w / 2 + dd, y - h - dd * 0.42); c.lineTo(x + w / 2, y - h); c.closePath(); c.fill();
    c.fillStyle = shade(col, 0.2);
    c.beginPath(); c.moveTo(x - w / 2, y - h); c.lineTo(x - w / 2 + dd, y - h - dd * 0.42); c.lineTo(x + w / 2 + dd, y - h - dd * 0.42); c.lineTo(x + w / 2, y - h); c.closePath(); c.fill();
    c.fillStyle = rib;
    c.fillRect(x - 2.5, y - h, 5, h);
    c.beginPath(); c.moveTo(x - 2.5 + dd * 0.5 - 0, y - h - dd * 0.21); c.lineTo(x - 2.5, y - h); c.lineTo(x + 2.5, y - h); c.lineTo(x + 2.5 + dd * 0.5, y - h - dd * 0.21); c.closePath(); c.fill();
    c.beginPath(); c.ellipse(x - 5 + dd * 0.25, y - h - 4 - dd * 0.1, 5, 3, -0.5, 0, TAU); c.ellipse(x + 5 + dd * 0.25, y - h - 4 - dd * 0.1, 5, 3, 0.5, 0, TAU); c.fill();
    c.fillStyle = '#f8faff';
    c.beginPath(); c.ellipse(x, y + 1, w * 0.7, 4, 0, 0, TAU); c.fill();
  });
}

function starPath(c, x, y, r1, r2, rot) {
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1, a = rot + i / 10 * TAU - Math.PI / 2;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
}

// ---------- lamps ----------
function drawLamp(c, L) {
  const { x, by, hd } = L, top = by - 150;
  c.save(); c.translate(x, by + 2); c.scale(1, 0.25);
  let gr = c.createRadialGradient(0, 0, 0, 0, 0, 30);
  gr.addColorStop(0, 'rgba(28,36,92,0.4)'); gr.addColorStop(1, 'rgba(28,36,92,0)');
  c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 30, 0, TAU); c.fill(); c.restore();
  const pole = cc => {
    cc.moveTo(x, by);
    cc.lineTo(x, top + 16);
    if (hd > 0) cc.arc(x + 16, top + 16, 16, Math.PI, TAU, false);
    else cc.arc(x - 16, top + 16, 16, 0, Math.PI, true);
  };
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(50,20,30,0.35)'; c.lineWidth = 10; c.beginPath(); pole(c); c.stroke();
  c.strokeStyle = ICE; c.lineWidth = 7; c.beginPath(); pole(c); c.stroke();
  c.lineCap = 'butt'; c.setLineDash([6, 6]); c.strokeStyle = '#df3f3b'; c.beginPath(); pole(c); c.stroke();
  c.restore();
  const lx = x + hd * 32, ly = top + 16;
  c.strokeStyle = '#4a2a1a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx, ly + 9); c.stroke();
  // lantern
  const gy = ly + 9;
  c.fillStyle = '#5a311c';
  c.beginPath(); c.moveTo(lx - 4, gy); c.lineTo(lx + 4, gy); c.lineTo(lx + 11, gy + 7); c.lineTo(lx - 11, gy + 7); c.closePath(); c.fill();
  const lg = c.createLinearGradient(0, gy + 7, 0, gy + 29);
  lg.addColorStop(0, '#fff3c2'); lg.addColorStop(1, '#ffb44e');
  c.fillStyle = lg; c.fillRect(lx - 8, gy + 7, 16, 22);
  c.strokeStyle = '#5a311c'; c.lineWidth = 2; c.strokeRect(lx - 8, gy + 7, 16, 22);
  c.beginPath(); c.moveTo(lx, gy + 7); c.lineTo(lx, gy + 29); c.lineWidth = 1.2; c.stroke();
  c.fillStyle = '#5a311c'; c.fillRect(lx - 10, gy + 29, 20, 4);
  c.fillStyle = '#f6f8ff';
  c.beginPath(); c.ellipse(lx, gy + 1, 8, 3, 0, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(x + hd * 16, top - 1, 12, 3.4, 0, 0, TAU); c.fill();
  L.glow = { x: lx, y: gy + 18 };
  // snow at base
  c.beginPath(); c.ellipse(x, by, 16, 5, 0, 0, TAU); c.fillStyle = '#f2f6ff'; c.fill();
}

// ---------- pines ----------
function pine(c, x, by, hgt, col, snow, R, tiers = 3) {
  const wdt = hgt * 0.42;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers;
    const tb = by - hgt * t0 * 0.78, tt = tb - hgt * (0.5 - t0 * 0.12), hw = wdt * (1 - t0 * 0.55);
    c.beginPath();
    c.moveTo(x, tt);
    c.quadraticCurveTo(x + hw * 0.4, lerp(tt, tb, 0.6), x + hw, tb);
    c.quadraticCurveTo(x, tb + hgt * 0.04, x - hw, tb);
    c.quadraticCurveTo(x - hw * 0.4, lerp(tt, tb, 0.6), x, tt);
    c.fillStyle = col; c.fill();
    if (snow) {
      c.beginPath();
      c.moveTo(x, tt);
      c.quadraticCurveTo(x - hw * 0.35, lerp(tt, tb, 0.55), x - hw * 0.95, tb - 1);
      c.quadraticCurveTo(x - hw * 0.5, tb - hgt * 0.05, x - hw * 0.1, tb - hgt * 0.02 - R() * hgt * 0.03);
      c.quadraticCurveTo(x - hw * 0.1, lerp(tt, tb, 0.5), x, tt);
      c.fillStyle = snow; c.fill();
    }
  }
}

// ---------- caches ----------
let caches = {};
function makeCache() {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((W + 2 * M) * dpr); cv.height = Math.ceil((H + 2 * M) * dpr);
  const c = cv.getContext('2d');
  c.setTransform(dpr * s, 0, 0, dpr * s, dpr * (ox + M), dpr * (oy + M));
  return { cv, c };
}

function buildSky() {
  const { cv, c } = makeCache();
  const top = Math.min(vy0, -50);
  const g = c.createLinearGradient(0, top, 0, 640);
  g.addColorStop(0, '#050a22');
  g.addColorStop(0.45, '#0f1a44');
  g.addColorStop(0.78, '#25306a');
  g.addColorStop(0.92, '#40407a');
  g.addColorStop(1, '#5a4c82');
  c.fillStyle = g; c.fillRect(vx0 - 10, top - 10, vx1 - vx0 + 20, 660 - top);
  // moon
  const mx = moon.x, my = moon.y;
  let rg = c.createRadialGradient(mx, my, 20, mx, my, 260);
  rg.addColorStop(0, 'rgba(255,240,210,0.32)'); rg.addColorStop(0.3, 'rgba(200,190,230,0.1)'); rg.addColorStop(1, 'rgba(160,160,230,0)');
  c.fillStyle = rg; c.fillRect(mx - 270, my - 270, 540, 540);
  rg = c.createRadialGradient(mx - 10, my - 12, 4, mx, my, 44);
  rg.addColorStop(0, '#fffbea'); rg.addColorStop(0.8, '#fbecc4'); rg.addColorStop(1, '#efd9a8');
  c.fillStyle = rg; c.beginPath(); c.arc(mx, my, 42, 0, TAU); c.fill();
  c.fillStyle = 'rgba(205,180,140,0.25)';
  [[12, -10, 9], [-14, 8, 6], [6, 16, 5], [-6, -18, 4]].forEach(([dx, dy, r]) => { c.beginPath(); c.arc(mx + dx, my + dy, r, 0, TAU); c.fill(); });
  return { cv };
}

function buildLand() {
  const { cv, c } = makeCache();
  const R = rng(5);
  const xa = vx0 - 30, xb = vx1 + 30;
  // horizon haze
  let g = c.createLinearGradient(0, 470, 0, 600);
  g.addColorStop(0, 'rgba(120,110,170,0)'); g.addColorStop(1, 'rgba(150,130,180,0.25)');
  c.fillStyle = g; c.fillRect(xa, 470, xb - xa, 140);
  // far hills
  c.beginPath(); c.moveTo(xa, WH);
  for (let x = xa; x <= xb; x += 8) c.lineTo(x, farY(x));
  c.lineTo(xb, WH); c.closePath();
  g = c.createLinearGradient(0, 480, 0, 600);
  g.addColorStop(0, '#5b6aa5'); g.addColorStop(1, '#3f4c84');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(205,215,255,0.35)'; c.lineWidth = 1.4;
  c.beginPath(); for (let x = xa; x <= xb; x += 8) x === xa ? c.moveTo(x, farY(x) + 0.5) : c.lineTo(x, farY(x) + 0.5); c.stroke();
  // far pines
  for (let x = xa; x < xb; x += 10 + R() * 26) {
    if (R() < 0.45) continue;
    pine(c, x, farY(x) + 6 + R() * 10, 16 + R() * 14, '#2f3c74', null, R, 2);
  }
  // mid hills
  c.beginPath(); c.moveTo(xa, WH);
  for (let x = xa; x <= xb; x += 8) c.lineTo(x, midY(x));
  c.lineTo(xb, WH); c.closePath();
  g = c.createLinearGradient(0, 560, 0, 620);
  g.addColorStop(0, '#8392c9'); g.addColorStop(1, '#6574ad');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(230,236,255,0.45)'; c.lineWidth = 1.2;
  c.beginPath(); for (let x = xa; x <= xb; x += 8) x === xa ? c.moveTo(x, midY(x) + 0.5) : c.lineTo(x, midY(x) + 0.5); c.stroke();
  // distant village on the mid hill
  farVillage = [];
  const spots = [90, 170, 250, 395, 660, 935, 1205, 1360, 1450, 1530];
  for (let x = xa; x < xb; x += 18 + R() * 40) {
    if (R() < 0.5) continue;
    pine(c, x, midY(x) + 10 + R() * 6, 22 + R() * 20, '#24305e', 'rgba(190,205,245,0.55)', R, 3);
  }
  const extra = [];
  for (let x = -40; x > xa; x -= 120) extra.push(x);
  for (let x = 1640; x < xb; x += 120) extra.push(x);
  spots.concat(extra).forEach((x, i) => {
    const hw = 9 + R() * 6, hh = 9 + R() * 6, rh = 7 + R() * 5, y = midY(x) + 8 + R() * 6, dd = 5 + R() * 3;
    c.fillStyle = '#3a3561';
    c.beginPath(); c.moveTo(x + hw, y); c.lineTo(x + hw + dd, y - dd * 0.42); c.lineTo(x + hw + dd, y - hh - dd * 0.42); c.lineTo(x + hw, y - hh); c.fill();
    c.fillStyle = '#4b4372'; c.fillRect(x - hw, y - hh, hw * 2, hh);
    c.beginPath(); c.moveTo(x - hw - 2, y - hh + 1); c.lineTo(x, y - hh - rh); c.lineTo(x + hw + 2, y - hh + 1); c.closePath();
    c.fillStyle = '#4b4372'; c.fill();
    c.beginPath(); c.moveTo(x, y - hh - rh); c.lineTo(x + dd, y - hh - rh - dd * 0.42); c.lineTo(x + hw + dd + 2, y - hh - dd * 0.42 + 1); c.lineTo(x + hw + 2, y - hh + 1); c.closePath();
    c.fillStyle = '#dfe6ff'; c.fill();
    c.strokeStyle = '#eef2ff'; c.lineWidth = 2; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x - hw - 2, y - hh + 1); c.lineTo(x, y - hh - rh); c.lineTo(x + hw + 2, y - hh + 1); c.stroke();
    const nw = hw > 12 ? 2 : 1;
    for (let j = 0; j < nw; j++) {
      farVillage.push({ x: nw === 2 ? x + (j ? hw * 0.45 : -hw * 0.45) : x, y: y - hh * 0.5, ph: R() * TAU, sp: 0.3 + R() * 0.6, on: R() < 0.55 });
    }
  });
  // snowfield
  c.beginPath(); c.moveTo(xa, WH + 10);
  for (let x = xa; x <= xb; x += 10) c.lineTo(x, fieldY(x));
  c.lineTo(xb, WH + 10); c.closePath();
  g = c.createLinearGradient(0, 600, 0, 900);
  g.addColorStop(0, '#8797cc'); g.addColorStop(0.35, '#a9b7e4'); g.addColorStop(0.7, '#bccaf0'); g.addColorStop(1, '#9dacdc');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(240,244,255,0.6)'; c.lineWidth = 1.2;
  c.beginPath(); for (let x = xa; x <= xb; x += 10) x === xa ? c.moveTo(x, fieldY(x)) : c.lineTo(x, fieldY(x)); c.stroke();
  // plaza light
  c.save(); c.translate(800, 700); c.scale(1, 0.22);
  let rg = c.createRadialGradient(0, 0, 0, 0, 0, 520);
  rg.addColorStop(0, 'rgba(240,244,255,0.8)'); rg.addColorStop(0.5, 'rgba(228,234,255,0.35)'); rg.addColorStop(1, 'rgba(228,234,255,0)');
  c.fillStyle = rg; c.beginPath(); c.arc(0, 0, 520, 0, TAU); c.fill(); c.restore();
  // candy stepping stones
  const stones = [];
  for (let i = 0; i < 7; i++) {
    const t = i / 6, y = lerp(700, 860, t * t * 0.4 + t * 0.6);
    stones.push([800 + Math.sin(i * 1.9) * (6 + t * 16) , y, lerp(6.5, 17, t)]);
  }
  stones.forEach(([x, y, r], i) => {
    const col = ['#f3a6b8', '#9adcc6', '#ffd98a'][i % 3];
    c.fillStyle = 'rgba(60,70,130,0.18)'; c.beginPath(); c.ellipse(x, y + 2, r, r * 0.38, 0, 0, TAU); c.fill();
    c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, r * 0.38, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(x - r * 0.25, y - r * 0.1, r * 0.4, r * 0.12, 0, 0, TAU); c.fill();
  });
  // snow sparkle
  for (let i = 0; i < 260; i++) {
    const x = xa + R() * (xb - xa), y = 610 + R() * 290;
    c.fillStyle = `rgba(255,255,255,${0.25 + R() * 0.5})`;
    c.fillRect(x, y, 1.1, 1.1);
  }
  return { cv };
}

function buildLayer(list) {
  const { cv, c } = makeCache();
  list.forEach(fn => fn(c));
  return { cv };
}

function buildFg() {
  const { cv, c } = makeCache();
  const R = rng(99);
  const xa = vx0 - 30, xb = vx1 + 30;
  // framing pines only when there is room for them
  if (vx1 - vx0 > 1480) {
    const L = vx0 + 70, Rr = vx1 - 70;
    [[L - 40, 1.0], [L + 70, 0.72], [Rr + 40, 1.05], [Rr - 66, 0.7]].forEach(([x, sc]) => {
      pine(c, x, 905, 430 * sc, '#16244a', 'rgba(150,172,226,0.42)', R, 5);
    });
  }
  // drift
  c.beginPath(); c.moveTo(xa, WH + 20);
  for (let x = xa; x <= xb; x += 8) c.lineTo(x, fgY(x));
  c.lineTo(xb, WH + 20); c.closePath();
  const g = c.createLinearGradient(0, 830, 0, 900);
  g.addColorStop(0, '#c5d1f3'); g.addColorStop(0.35, '#9eaedd'); g.addColorStop(1, '#7c8cc4');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(250,252,255,0.9)'; c.lineWidth = 2.2;
  c.beginPath(); for (let x = xa; x <= xb; x += 8) x === xa ? c.moveTo(x, fgY(x)) : c.lineTo(x, fgY(x)); c.stroke();
  // candy canes + gumdrops on the drift
  const cane = (x, hgt, tilt, hook) => {
    const y = fgY(x) + 10;
    c.save(); c.translate(x, y); c.rotate(tilt);
    const p = cc => { cc.moveTo(0, 0); cc.lineTo(0, -hgt); cc.arc(hook * 9, -hgt, 9, hook > 0 ? Math.PI : 0, hook > 0 ? TAU : Math.PI, hook < 0); };
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(40,20,40,0.35)'; c.lineWidth = 10; c.beginPath(); p(c); c.stroke();
    c.strokeStyle = ICE; c.lineWidth = 8; c.beginPath(); p(c); c.stroke();
    c.lineCap = 'butt'; c.setLineDash([6, 6]); c.strokeStyle = '#df3f3b'; c.beginPath(); p(c); c.stroke();
    c.restore();
    c.fillStyle = '#e6ecff'; c.beginPath(); c.ellipse(x, y - 2, 12, 4, 0, 0, TAU); c.fill();
  };
  cane(170, 74, -0.12, 1);
  cane(206, 54, 0.1, -1);
  cane(1428, 70, 0.12, -1);
  const gum = (x, r, col) => {
    const y = fgY(x) + 6;
    const gg = c.createLinearGradient(x - r, y - r, x + r, y + r * 0.4);
    gg.addColorStop(0, shade(col, 0.35)); gg.addColorStop(1, shade(col, -0.2));
    c.fillStyle = 'rgba(40,30,70,0.25)'; c.beginPath(); c.ellipse(x + 4, y + 2, r * 1.1, r * 0.3, 0, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(x - r, y); c.bezierCurveTo(x - r, y - r * 1.25, x + r, y - r * 1.25, x + r, y); c.closePath();
    c.fillStyle = gg; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(x + (R() - 0.5) * r * 1.5, y - R() * r * 0.8, 0.9, 0, TAU); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.ellipse(x - r * 0.35, y - r * 0.6, r * 0.25, r * 0.12, -0.6, 0, TAU); c.fill();
  };
  gum(250, 13, '#e8473f');
  gum(1384, 12, '#7fd8be');
  gum(1470, 9, '#ffcf6b');
  return { cv };
}

function buildAll() {
  caches.sky = buildSky();
  caches.land = buildLand();
  caches.back = buildLayer(houses.filter(h => h.layer === 0).map(h => c => drawHouse(c, h)));
  caches.tree = buildLayer([drawTree]);
  caches.front = buildLayer([...houses.filter(h => h.layer === 1).map(h => c => drawHouse(c, h)), c => lamps.forEach(L => drawLamp(c, L))]);
  caches.fg = buildFg();
}

function buildStars() {
  const R = rng(3);
  stars = [];
  const horizon = oy + 540 * s;
  const n = Math.round(W * Math.max(0, horizon) / 5200);
  for (let i = 0; i < n; i++) {
    const y = Math.pow(R(), 1.4) * horizon;
    const x = R() * W;
    const mxs = ox + moon.x * s, mys = oy + moon.y * s;
    if (Math.hypot(x - mxs, y - mys) < 70 * s) continue;
    stars.push({ x, y, r: R() < 0.06 ? 1.6 + R() : 0.5 + R() * 0.9, ph: R() * TAU, sp: 0.6 + R() * 1.8, a: 0.35 + R() * 0.65 * (1 - y / horizon * 0.6) });
  }
}

function buildFlakes() {
  const R = Math.random;
  flakes = [];
  const area = W * H;
  const k = RM ? 0.35 : 1;
  const layers = [
    { n: area / 7000 * k, r: [0.6, 1.4], v: [14, 26], a: 0.55, l: 0 },
    { n: area / 20000 * k, r: [1.4, 2.6], v: [28, 46], a: 0.8, l: 1 },
    { n: area / 110000 * k, r: [3.5, 6.5], v: [55, 85], a: 0.55, l: 2 },
  ];
  layers.forEach(L => {
    for (let i = 0; i < L.n; i++) {
      flakes.push({ x: R() * W, y: R() * H, r: lerp(L.r[0], L.r[1], R()) * Math.max(0.7, s), v: lerp(L.v[0], L.v[1], R()) * Math.max(0.7, s), a: L.a * (0.6 + R() * 0.4), ph: R() * TAU, sw: 0.4 + R() * 0.8, l: L.l });
    }
  });
}

// ---------- resize ----------
function resize() {
  // A hidden or not-yet-laid-out window can report 0; never let the scale collapse.
  W = Math.max(320, window.innerWidth || document.documentElement.clientWidth || 1280);
  H = Math.max(240, window.innerHeight || document.documentElement.clientHeight || 720);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  s = Math.min(H / WH, Math.max(W / WW, W / 1250));
  ox = (W - WW * s) / 2; oy = H - WH * s;
  vx0 = (-ox - M) / s; vx1 = (W - ox + M) / s; vy0 = (-oy - M) / s;
  // On tall screens the sky grows upward; lift the moon into it instead of leaving it near the roofs.
  moon.x = Math.max(300, vx0 + 170);
  moon.y = oy > 0 ? 150 - (oy / s) * 0.55 : 150;
  const t0 = performance.now();
  buildAll(); buildStars(); buildFlakes();
  perf.build = performance.now() - t0;
}
const perf = { build: 0, frames: 0, frameMs: 0, maxMs: 0 };

// ---------- drawing (per frame) ----------
function parOf(depth) { return RM ? { x: 0, y: 0 } : { x: -par.x * depth * 16, y: -par.y * depth * 6 }; }
function blit(cache, depth) {
  const p = parOf(depth);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(cache.cv, -M + p.x, -M + p.y, W + 2 * M, H + 2 * M);
}
function setWorld(depth) {
  const p = parOf(depth);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (ox + p.x), dpr * (oy + p.y));
}

function flick(ph, t) {
  if (RM) return 0.95;
  return 0.86 + 0.07 * Math.sin(t * 2.3 + ph) + 0.05 * Math.sin(t * 5.7 + ph * 1.7) + 0.02 * Math.sin(t * 13 + ph * 3);
}

function winAlpha(hs, wn) {
  const n = hs.wins.length;
  const a = ease((hs.T - wn.order / n * 0.5) / 0.45);
  return Math.max(a, hs.hover * 0.22);
}

function drawInteriors(hs, t) {
  ctx.save();
  ctx.translate(hs.x, hs.by); ctx.scale(hs.dir, 1);
  hs.wins.forEach(wn => {
    ctx.save(); winSpace(ctx, hs, wn);
    ctx.beginPath(); winPath(ctx, wn);
    const yt = wn.round ? wn.y - wn.r : wn.y - wn.h / 2, yb = wn.round ? wn.y + wn.r : wn.y + wn.h / 2;
    let g = ctx.createLinearGradient(0, yt, 0, yb);
    g.addColorStop(0, '#24182f'); g.addColorStop(1, '#3a2436');
    ctx.fillStyle = g; ctx.fill();
    const a = winAlpha(hs, wn) * flick(wn.ph, t);
    if (a > 0.01) {
      g = ctx.createLinearGradient(0, yt, 0, yb);
      g.addColorStop(0, '#fff0b5'); g.addColorStop(0.55, '#ffbe5c'); g.addColorStop(1, '#f08a3a');
      ctx.globalAlpha = clamp(a, 0, 1); ctx.fillStyle = g; ctx.fill();
      // a warm silhouette of a tiny tree inside the larger windows
      if (!wn.round && !wn.side && wn.w >= 30 && a > 0.3) {
        ctx.fillStyle = 'rgba(160,70,30,0.35)';
        const bx = wn.x - wn.w * 0.22, bb = wn.y + wn.h / 2;
        ctx.beginPath(); ctx.moveTo(bx, bb - wn.h * 0.42); ctx.lineTo(bx + wn.w * 0.13, bb); ctx.lineTo(bx - wn.w * 0.13, bb); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  });
  ctx.restore();
}

function drawHouseLights(hs, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // window halos
  hs.wins.forEach(wn => {
    const a = winAlpha(hs, wn) * flick(wn.ph, t);
    if (a < 0.02) return;
    let lx = wn.x, ly = wn.y;
    if (wn.side) { lx = hs.w / 2 + wn.x; ly = wn.y - wn.x * 0.42; }
    const p = toWorld(hs, { x: lx, y: ly });
    const R = (wn.round ? wn.r * 2 : Math.max(wn.w, wn.h)) * 1.9 * hs.k;
    ctx.globalAlpha = clamp(a * 0.7, 0, 1);
    ctx.drawImage(SPR.warm, p.x - R, p.y - R, R * 2, R * 2);
  });
  // light pool on the snow
  const lit = ease(hs.T);
  if (lit > 0.01) {
    ctx.globalAlpha = lit * 0.32 * flick(hs.i * 7, t);
    const cx = hs.x + hs.dir * hs.w * 0.1, rx = hs.w * 1.05, ry = 26 * hs.k;
    ctx.drawImage(SPR.warm, cx - rx, hs.by + 4 - ry, rx * 2, ry * 2);
  }
  // gable bulbs
  const n = hs.bulbs.length;
  hs.bulbs.forEach((b, i) => {
    const on = ease((hs.T - 0.25 - 0.6 * i / n) / 0.12);
    const p = toWorld(hs, b);
    if (on > 0.01) {
      const tw = RM ? 1 : 0.65 + 0.35 * Math.sin(t * 2.2 - i * 0.8 + hs.i);
      const fl = 1 + hs.flash * 0.8;
      ctx.globalAlpha = clamp(on * tw * 0.85 * fl, 0, 1);
      const R = 10 * hs.k;
      ctx.drawImage(bulbSprites[b.c], p.x - R, p.y - R, R * 2, R * 2);
    }
  });
  ctx.restore();
  // bulb cores
  hs.bulbs.forEach((b, i) => {
    const on = ease((hs.T - 0.25 - 0.6 * i / n) / 0.12);
    const p = toWorld(hs, b);
    const r = 2.5 * hs.k;
    ctx.fillStyle = 'rgba(70,40,40,0.35)';
    ctx.beginPath(); ctx.arc(p.x, p.y + 0.8, r, 0, TAU); ctx.fill();
    ctx.fillStyle = on > 0.5 ? WARM[b.c] : shade(WARM[b.c], -0.45);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    if (on > 0.5) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.4, 0, TAU); ctx.fill(); }
  });
}

function drawTreeLights(t) {
  const n = tree.bulbs.length;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (tree.T > 0) {
    ctx.globalAlpha = ease(tree.T) * 0.35 * (RM ? 1 : 0.9 + 0.1 * Math.sin(t * 1.3));
    ctx.drawImage(SPR.warm, tree.x - 300, 470 - 260, 600, 520);
  }
  tree.bulbs.forEach((b, i) => {
    const on = ease((tree.T - i / n * 0.85) / 0.12);
    if (on < 0.01) return;
    const tw = RM ? 1 : 0.55 + 0.45 * Math.sin(t * 3 + i * 1.3);
    ctx.globalAlpha = clamp(on * tw, 0, 1);
    ctx.drawImage(bulbSprites[b.c], b.x - 11, b.y - 11, 22, 22);
  });
  ctx.restore();
  tree.bulbs.forEach((b, i) => {
    const on = ease((tree.T - i / n * 0.85) / 0.12);
    ctx.fillStyle = on > 0.5 ? WARM[b.c] : shade(WARM[b.c], -0.5);
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.4, 0, TAU); ctx.fill();
  });
  // star
  const st = tree.star, sx = tree.x, sy = tree.starY;
  if (st > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = RM ? 1 : 0.85 + 0.15 * Math.sin(t * 2);
    ctx.globalAlpha = st * pulse;
    ctx.drawImage(SPR.warm, sx - 110, sy - 110, 220, 220);
    // soft rays
    ctx.translate(sx, sy); ctx.rotate(RM ? 0 : t * 0.15);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      const L = (i % 2 ? 50 : 80) * st;
      const g = ctx.createLinearGradient(0, 0, 0, -L);
      g.addColorStop(0, 'rgba(255,220,140,0.5)'); g.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-2.2, 0); ctx.lineTo(0, -L); ctx.lineTo(2.2, 0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath(); starPath(ctx, sx, sy + 1.5, 19, 8.5, 0); ctx.fillStyle = 'rgba(60,30,20,0.35)'; ctx.fill();
  ctx.beginPath(); starPath(ctx, sx, sy, 19, 8.5, 0);
  const g = ctx.createLinearGradient(sx - 15, sy - 15, sx + 15, sy + 15);
  if (st > 0.5) { g.addColorStop(0, '#fff6c8'); g.addColorStop(1, '#ffc24a'); }
  else { g.addColorStop(0, '#e8d8b0'); g.addColorStop(1, '#b89a64'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = ICE; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}

function drawLampLights(t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  lamps.forEach((L, i) => {
    if (!L.glow) return;
    const f = flick(i * 3.1, t);
    ctx.globalAlpha = 0.75 * f;
    ctx.drawImage(SPR.warm, L.glow.x - 60, L.glow.y - 60, 120, 120);
    ctx.globalAlpha = 0.28 * f;
    ctx.drawImage(SPR.warm, L.x + L.hd * 20 - 90, L.by - 18, 180, 36);
  });
  ctx.restore();
}

function drawFarWindows(t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  farVillage.forEach(fw => {
    const on = fw.on || state.done;
    if (!on) return;
    const a = RM ? 0.9 : 0.6 + 0.4 * Math.sin(t * fw.sp + fw.ph);
    ctx.globalAlpha = a * 0.5;
    ctx.drawImage(SPR.warm, fw.x - 7, fw.y - 7, 14, 14);
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffd88a';
    ctx.fillRect(fw.x - 1.5, fw.y - 2, 3, 3.6);
  });
  ctx.restore();
}

function drawStars(t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff';
  stars.forEach(st => {
    const a = RM ? st.a : st.a * (0.55 + 0.45 * Math.sin(t * st.sp + st.ph));
    ctx.globalAlpha = a;
    if (st.r > 1.5) {
      ctx.drawImage(SPR.flake, st.x - st.r * 3, st.y - st.r * 3, st.r * 6, st.r * 6);
      ctx.globalAlpha = a * 0.5;
      ctx.fillRect(st.x - st.r * 4, st.y - 0.4, st.r * 8, 0.8);
      ctx.fillRect(st.x - 0.4, st.y - st.r * 4, 0.8, st.r * 8);
    } else {
      ctx.fillRect(st.x - st.r / 2, st.y - st.r / 2, st.r, st.r);
    }
  });
  ctx.globalAlpha = 1;
}

const auroraBuf = document.createElement('canvas');
const auroraCtx = auroraBuf.getContext('2d');
function drawAurora(t, a) {
  if (a < 0.01) return;
  const q = 5;
  const bw = Math.ceil(W / q), bh = Math.ceil((oy + 520 * s) / q);
  if (bh <= 0) return;
  if (auroraBuf.width !== bw || auroraBuf.height !== bh) { auroraBuf.width = bw; auroraBuf.height = bh; }
  const c = auroraCtx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, bw, bh);
  c.globalCompositeOperation = 'lighter';
  const p = parOf(0.03);
  const bands = [
    { y: 205, amp: 34, h: 150, col: [110, 240, 190], k: 0.0042, sp: 0.18, al: 0.26 },
    { y: 165, amp: 26, h: 110, col: [170, 130, 255], k: 0.0061, sp: -0.13, al: 0.16 },
  ];
  const tt = RM ? 0 : t;
  bands.forEach(B => {
    const [r, gg, bb] = B.col;
    for (let i = 0; i < bw; i++) {
      const x = ((i + 0.5) * q - ox - p.x) / s;
      const y = B.y + B.amp * Math.sin(x * B.k + tt * B.sp) + B.amp * 0.5 * Math.sin(x * B.k * 2.7 - tt * B.sp * 1.6 + 1);
      const ray = 0.7 + 0.3 * Math.sin(x * 0.011 + tt * 0.5) * Math.sin(x * 0.027 - tt * 0.2);
      const fade = Math.sin(clamp(i / bw, 0, 1) * Math.PI);
      const al = B.al * a * ray * (0.35 + 0.65 * fade);
      const y0 = (oy + p.y + (y - B.h * 0.25) * s) / q, y1 = (oy + p.y + (y + B.h) * s) / q;
      const g = c.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, `rgba(${r},${gg},${bb},0)`);
      g.addColorStop(0.22, `rgba(${r},${gg},${bb},${al})`);
      g.addColorStop(1, `rgba(${r},${gg},${bb},0)`);
      c.fillStyle = g;
      c.fillRect(i, y0, 1, y1 - y0);
    }
  });
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(auroraBuf, 0, 0, bw * q, bh * q);
  ctx.restore();
}

function drawFlakes(layer, dt, t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const wind = RM ? 4 : 10 + 8 * Math.sin(t * 0.15);
  for (let i = 0; i < flakes.length; i++) {
    const f = flakes[i];
    if (f.l !== layer) continue;
    f.y += f.v * dt * (RM ? 0.5 : 1);
    f.x += (wind * (0.5 + f.l * 0.4) + Math.sin(t * f.sw + f.ph) * 12 * f.sw) * dt;
    if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
    if (f.x > W + 10) f.x -= W + 20; else if (f.x < -10) f.x += W + 20;
    ctx.globalAlpha = f.a;
    const r = f.r * (layer === 2 ? 2.4 : 2);
    ctx.drawImage(SPR.flake, f.x - r, f.y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
}

function emitSmoke(hs, dt) {
  if (!hs.chim || hs.T < 0.4) return;
  hs.smokeAcc += dt;
  const every = RM ? 1.2 : 0.32;
  while (hs.smokeAcc > every) {
    hs.smokeAcc -= every;
    const p = toWorld(hs, hs.chim);
    smoke.push({ x: p.x, y: p.y, vx: 4 + Math.random() * 4, vy: -(14 + Math.random() * 8), r: 4 * hs.k, life: 0, max: 4.5 + Math.random() * 1.5, depth: LAYER_DEPTH[hs.layer] });
  }
}
function drawSmoke(depth, dt) {
  setWorld(depth);
  for (let i = smoke.length - 1; i >= 0; i--) {
    const p = smoke[i];
    if (p.depth !== depth) continue;
    p.life += dt;
    if (p.life > p.max) { smoke.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx += 2.5 * dt; p.r += 4.5 * dt;
    const k = p.life / p.max;
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.55;
    ctx.drawImage(SPR.smoke, p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4);
  }
  ctx.globalAlpha = 1;
}

function burst(x, y, n, spread, palette) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = spread * (0.3 + Math.random() * 0.7);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spread * 0.4, life: 0, max: 0.9 + Math.random() * 0.9, r: 1.2 + Math.random() * 2, c: palette[(Math.random() * palette.length) | 0] });
  }
}
function drawSparks(dt) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.life += dt;
    if (p.life > p.max) { sparks.splice(i, 1); continue; }
    p.vy += 90 * dt; p.vx *= 0.985; p.vy *= 0.985;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const k = 1 - p.life / p.max;
    ctx.globalAlpha = k;
    const r = p.r * 4 * Math.max(0.7, s);
    ctx.drawImage(bulbSprites[p.c], p.x - r, p.y - r, r * 2, r * 2);
  }
  ctx.restore();
}

function drawVignette() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.hypot(W, H) * 0.62);
  g.addColorStop(0, 'rgba(5,8,30,0)'); g.addColorStop(1, 'rgba(5,8,30,0.5)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

// ---------- interaction ----------
function screenToWorld(sx, sy, depth) {
  const p = parOf(depth);
  return { x: (sx - ox - p.x) / s, y: (sy - oy - p.y) / s };
}
function inPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (((a.y > pt.y) !== (b.y > pt.y)) && (pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x)) inside = !inside;
  }
  return inside;
}
function pick(sx, sy) {
  // front row first, then tree, then back row
  const order = [...houses.filter(h => h.layer === 1), 'tree', ...houses.filter(h => h.layer === 0)];
  for (const it of order) {
    if (it === 'tree') {
      const w = screenToWorld(sx, sy, TREE_DEPTH);
      if (w.y > tree.starY - 26 && w.y < tree.by + 10) {
        const tb = 648, top = tree.starY - 20;
        const half = 30 + 110 * clamp((w.y - top) / (tb - top), 0, 1);
        if (Math.abs(w.x - tree.x) < half) return 'tree';
      }
      continue;
    }
    const w = screenToWorld(sx, sy, LAYER_DEPTH[it.layer]);
    const local = { x: (w.x - it.x) * it.dir, y: w.y - it.by };
    if (it.poly && inPoly(local, it.poly)) return it;
  }
  return null;
}
function worldToScreen(p, depth) {
  const q = parOf(depth);
  return { x: p.x * s + ox + q.x, y: p.y * s + oy + q.y };
}

function updateUI() {
  const n = houses.filter(h => h.lit).length;
  dotEls.forEach((d, i) => d.classList.toggle('on', i < n));
}

function lightHouse(hs) {
  const depth = LAYER_DEPTH[hs.layer];
  const door = worldToScreen(toWorld(hs, { x: hs.doorX, y: -hs.doorH * 0.6 }), depth);
  if (!hs.lit) {
    hs.lit = true;
    burst(door.x, door.y, 26, 120 * Math.max(0.6, s), [0, 4, 0, 1, 2]);
    updateUI();
    if (houses.every(h => h.lit)) { state.done = true; state.doneAt = performance.now() / 1000 + 1.1; }
  } else {
    hs.flash = 1;
    burst(door.x, door.y, 12, 90 * Math.max(0.6, s), [0, 4, 3]);
    hs.smokeAcc = 1;
  }
}

function onTreeClick() {
  const p = worldToScreen({ x: tree.x, y: tree.starY }, TREE_DEPTH);
  if (state.done && tree.star > 0.5) {
    burst(p.x, p.y, 60, 220 * Math.max(0.6, s), [0, 1, 2, 3, 4]);
    state.burst = 1;
  } else {
    tree.wiggle = 1;
    dotsEl.classList.remove('nudge'); void dotsEl.offsetWidth; dotsEl.classList.add('nudge');
  }
}

// ---------- game: catch the presents ----------
const SLED_DEPTH = 0.78;
const LANE = 812;
const SLED_K = 1.22, ITEM_K = 1.3;
// On narrow portrait screens the whole town is drawn small; enlarge the game pieces so they stay touchable.
const gk = () => clamp(0.62 / s, 1, 1.8);
const THRESH = [12, 28, 48, 72];
const LIGHT_ORDER = [2, 0, 1, 3];
const scoreEl = document.getElementById('score');
const heartEls = Array.from(document.querySelectorAll('#hearts i'));
const hudEl = document.getElementById('hud');
const againEl = document.getElementById('again');
const HINT_IDLE = '点击开始 · 驾雪橇接住糖果与礼物';
const game = { mode: 'idle', score: 0, hearts: 3, t: 0, spawnAcc: 0, lit: 0, items: [], floats: [], puffs: [] };
const sled = { x: 800, tx: 800, vx: 0, face: 1, shake: 0, hop: 0, hopV: 0 };
const keys = { left: false, right: false };
let visX0 = 0, visX1 = WW;

function laneBounds() {
  visX0 = -ox / s; visX1 = (W - ox) / s;
  const m = 70 * gk();
  return [Math.max(150, visX0 + m), Math.min(1450, visX1 - m)];
}
function setSledTarget(clientX) {
  const [a, b] = laneBounds();
  sled.tx = clamp((clientX - ox - parOf(SLED_DEPTH).x) / s, a, b);
}

function updateHUD() {
  scoreEl.textContent = '得分 ' + game.score;
  heartEls.forEach((h, i) => h.classList.toggle('lost', i >= game.hearts));
}

function resetScene() {
  houses.forEach(h => { h.lit = false; h.T = 0; });
  tree.T = 0; tree.star = 0;
  state.done = false;
  updateUI();
}

function startGame() {
  resetScene();
  Object.assign(game, { mode: 'play', score: 0, hearts: 3, t: 0, spawnAcc: 0.5, lit: 0, items: [], floats: [] });
  par.tx = par.ty = 0;
  hintEl.textContent = '接住糖果与礼物，避开煤块';
  hintEl.classList.remove('done');
  hudEl.classList.add('show');
  againEl.classList.remove('show');
  canvas.classList.remove('pointer');
  canvas.classList.add('playing');
  updateHUD();
}

function endGame(won) {
  game.mode = won ? 'won' : 'over';
  canvas.classList.remove('playing');
  if (won) {
    hintEl.textContent = '圣诞快乐 · 整座小镇都亮了';
    hintEl.classList.add('done');
  } else {
    hintEl.textContent = game.lit ? `点亮了 ${game.lit} 座小屋 · 再试一次吧` : '煤块太多啦 · 再试一次吧';
  }
  setTimeout(() => { if (game.mode === (won ? 'won' : 'over')) againEl.classList.add('show'); }, won ? 3200 : 900);
}

const GOOD = {
  candy: { pts: 1, cols: ['#e8473f', '#5fc7a8', '#f08aa6'] },
  gum: { pts: 1, cols: ['#e8473f', '#7fd8be', '#ffcf6b', '#f59bb4'] },
  present: { pts: 3, cols: ['#d8433f', '#79cdb4', '#f3e3c3'] },
};

function spawnItem() {
  const [a, b] = laneBounds();
  const k = clamp(game.t / 70, 0, 1);
  let type;
  if (Math.random() < lerp(0.1, 0.22, k)) type = 'coal';
  else { const q = Math.random(); type = q < 0.2 ? 'present' : q < 0.6 ? 'candy' : 'gum'; }
  // avoid two items stacking in the same column
  let x = lerp(a + 20, b - 20, Math.random());
  const recent = game.items.filter(it => it.y < LANE - 300);
  for (let tries = 0; tries < 6 && recent.some(it => Math.abs(it.x - x) < 70); tries++) x = lerp(a + 20, b - 20, Math.random());
  const topY = (-40 - oy) / s;
  const fall = lerp(3.7, 2.35, k) * (type === 'present' ? 1.1 : 1) * (0.92 + Math.random() * 0.16);
  const cols = type === 'coal' ? ['#2a2630'] : GOOD[type].cols;
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push(0.75 + Math.random() * 0.35);
  game.items.push({
    type, x, y: topY, vy: (LANE - topY) / fall, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 2.2,
    sw: Math.random() * TAU, col: cols[(Math.random() * cols.length) | 0], live: true, pts,
  });
}

function itemX(it, t) { return it.x + Math.sin(t * 1.6 + it.sw) * 5; }

function catchItem(it, x) {
  const sp = worldToScreen({ x, y: it.y }, SLED_DEPTH);
  if (it.type === 'coal') {
    game.hearts--;
    sled.shake = 1;
    for (let i = 0; i < 6; i++) game.puffs.push({ x: x + (Math.random() - 0.5) * 20, y: it.y, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 20, r: 6, life: 0, max: 0.9, dark: true });
    game.floats.push({ x, y: it.y - 20, text: '−♥', col: '#c9b8c8', life: 0 });
    updateHUD();
    heartEls[game.hearts] && heartEls[game.hearts].classList.add('pop');
    if (game.hearts <= 0) endGame(false);
    return;
  }
  const pts = GOOD[it.type].pts;
  game.score += pts;
  sled.hopV = it.type === 'present' ? 120 : 80;
  burst(sp.x, sp.y, it.type === 'present' ? 22 : 12, 110 * Math.max(0.6, s), it.type === 'present' ? [0, 4, 3, 2] : [0, 4]);
  game.floats.push({ x, y: it.y - 24, text: '+' + pts, col: it.type === 'present' ? '#ffd27a' : '#fff4e2', life: 0 });
  scoreEl.classList.remove('bump'); void scoreEl.offsetWidth; scoreEl.classList.add('bump');
  while (game.lit < 4 && game.score >= THRESH[game.lit]) {
    lightHouse(houses[LIGHT_ORDER[game.lit]]);
    game.lit++;
  }
  updateHUD();
  if (game.lit >= 4) endGame(true);
}

function updateGame(dt, t) {
  const [a, b] = laneBounds();
  if (game.mode === 'play') {
    game.t += dt;
    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir) sled.tx = clamp(sled.tx + dir * 980 * dt, a, b);
    game.spawnAcc -= dt;
    if (game.spawnAcc <= 0) {
      spawnItem();
      game.spawnAcc = lerp(1.05, 0.5, clamp(game.t / 70, 0, 1)) * (0.8 + Math.random() * 0.4);
    }
  } else if (game.mode === 'idle' || game.mode === 'won') {
    sled.tx = clamp(800, a, b);
  }
  sled.tx = clamp(sled.tx, a, b);
  const prev = sled.x;
  sled.x += (sled.tx - sled.x) * Math.min(1, dt * 11);
  sled.vx = dt > 0 ? (sled.x - prev) / dt : 0;
  if (Math.abs(sled.vx) > 40) sled.face = sled.vx > 0 ? 1 : -1;
  sled.shake = Math.max(0, sled.shake - dt * 2.2);
  sled.hop += sled.hopV * dt; sled.hopV -= 900 * dt;
  if (sled.hop <= 0) { sled.hop = 0; sled.hopV = 0; }

  for (let i = game.items.length - 1; i >= 0; i--) {
    const it = game.items[i];
    const py = it.y;
    it.y += it.vy * dt; it.rot += it.vr * dt;
    const x = itemX(it, t);
    if (it.live && game.mode === 'play' && py < LANE - 16 && it.y >= LANE - 58 * gk() && Math.abs(x - sled.x) < 76 * gk()) {
      game.items.splice(i, 1);
      catchItem(it, x);
      continue;
    }
    if (it.y > LANE + 26) {
      game.items.splice(i, 1);
      game.puffs.push({ x, y: LANE + 26, vx: 0, vy: -8, r: 8, life: 0, max: 0.8, dark: it.type === 'coal' });
    }
  }
  for (let i = game.floats.length - 1; i >= 0; i--) { const fl = game.floats[i]; fl.life += dt; fl.y -= 34 * dt; if (fl.life > 1.1) game.floats.splice(i, 1); }
  for (let i = game.puffs.length - 1; i >= 0; i--) {
    const p = game.puffs[i]; p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += 18 * dt;
    if (p.life > p.max) game.puffs.splice(i, 1);
  }
}

function drawItem(it, t) {
  const x = itemX(it, t), y = it.y;
  const c = ctx;
  if (it.type !== 'coal') {
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.28;
    const gr = 38 * gk(); c.drawImage(SPR.warm, x - gr, y - gr, gr * 2, gr * 2); c.restore();
  }
  c.save();
  c.translate(x, y);
  c.scale(ITEM_K * gk(), ITEM_K * gk());
  if (it.type === 'present') c.rotate(Math.sin(t * 2.2 + it.sw) * 0.22);
  else c.rotate(it.rot);
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (it.type === 'candy') {
    const col = it.col;
    c.fillStyle = shade(col, -0.1);
    [[-1], [1]].forEach(([sg]) => {
      c.beginPath(); c.moveTo(sg * 9, 0); c.lineTo(sg * 19, -7); c.quadraticCurveTo(sg * 16, 0, sg * 19, 7); c.closePath(); c.fill();
    });
    c.beginPath(); c.ellipse(0, 0, 11, 8.5, 0, 0, TAU);
    c.fillStyle = col; c.fill();
    c.save(); c.clip();
    c.strokeStyle = ICE; c.lineWidth = 3;
    for (let k = -18; k <= 18; k += 7) { c.beginPath(); c.moveTo(k - 6, -10); c.lineTo(k + 6, 10); c.stroke(); }
    c.restore();
    c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.ellipse(-3, -4, 4, 2, -0.4, 0, TAU); c.fill();
  } else if (it.type === 'gum') {
    const col = it.col, r = 11;
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, shade(col, 0.4)); g.addColorStop(1, shade(col, -0.2));
    c.beginPath(); c.moveTo(-r, 5); c.bezierCurveTo(-r, -r * 1.3, r, -r * 1.3, r, 5); c.closePath();
    c.fillStyle = g; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(Math.cos(i * 2.4) * 6, -3 + Math.sin(i * 1.7) * 4, 0.9, 0, TAU); c.fill(); }
  } else if (it.type === 'present') {
    const col = it.col, rib = col === '#f3e3c3' ? '#d8433f' : ICE;
    c.fillStyle = 'rgba(60,30,30,0.3)'; c.fillRect(-12, -9, 26, 22);
    const g = c.createLinearGradient(-13, -10, 13, 12);
    g.addColorStop(0, shade(col, 0.15)); g.addColorStop(1, shade(col, -0.18));
    c.fillStyle = g; c.fillRect(-13, -10, 26, 21);
    c.fillStyle = rib; c.fillRect(-2.5, -10, 5, 21); c.fillRect(-13, -2, 26, 4.5);
    c.beginPath(); c.ellipse(-5, -13, 5.5, 3.4, -0.5, 0, TAU); c.ellipse(5, -13, 5.5, 3.4, 0.5, 0, TAU); c.fill();
    c.beginPath(); c.arc(0, -11, 2.4, 0, TAU); c.fill();
  } else {
    // lump of coal: dull and irregular so it reads as "not a treat"
    c.beginPath();
    it.pts.forEach((p, i) => { const an = i / it.pts.length * TAU, r = 12 * p; i ? c.lineTo(Math.cos(an) * r, Math.sin(an) * r) : c.moveTo(Math.cos(an) * r, Math.sin(an) * r); });
    c.closePath();
    const g = c.createLinearGradient(-10, -10, 10, 10);
    g.addColorStop(0, '#4a4452'); g.addColorStop(1, '#16131b');
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(160,150,175,0.35)'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = 'rgba(200,190,215,0.35)';
    c.beginPath(); c.arc(-4, -4, 2, 0, TAU); c.arc(3, -1, 1.2, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,120,60,0.55)';
    c.beginPath(); c.arc(4, 5, 1.2, 0, TAU); c.fill();
  }
  c.restore();
}

function drawSled(t) {
  const c = ctx;
  const shake = sled.shake > 0 ? Math.sin(sled.shake * 42) * sled.shake * 6 : 0;
  const bob = game.mode === 'idle' && !RM ? Math.sin(t * 2) * 1.5 : 0;
  const x = sled.x + shake, y = LANE;
  // shadow stays on the snow while the sled hops
  c.save(); c.translate(x, y + 3); c.scale(SLED_K * gk(), 0.16 * SLED_K * gk());
  const sg = c.createRadialGradient(0, 0, 0, 0, 0, 74);
  sg.addColorStop(0, 'rgba(28,36,92,0.45)'); sg.addColorStop(1, 'rgba(28,36,92,0)');
  c.fillStyle = sg; c.beginPath(); c.arc(0, 0, 74, 0, TAU); c.fill(); c.restore();

  c.save();
  c.translate(x, y - sled.hop + bob);
  c.scale(sled.face * SLED_K * gk(), SLED_K * gk());
  c.rotate(clamp(Math.abs(sled.vx) / 9000, 0, 0.05) * -1 + (sled.hop > 0 ? -0.03 : 0));
  // runners
  const runner = cc => { cc.moveTo(-56, 2); cc.lineTo(40, 2); cc.quadraticCurveTo(64, 2, 62, -16); cc.quadraticCurveTo(60, -28, 49, -23); };
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(50,20,30,0.35)'; c.lineWidth = 8; c.beginPath(); runner(c); c.stroke();
  c.strokeStyle = ICE; c.lineWidth = 5.5; c.beginPath(); runner(c); c.stroke();
  c.save(); c.setLineDash([5, 5]); c.lineCap = 'butt'; c.strokeStyle = '#df3f3b'; c.beginPath(); runner(c); c.stroke(); c.restore();
  // struts
  c.strokeStyle = '#6e3d1f'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-38, 0); c.lineTo(-38, -12); c.moveTo(22, 0); c.lineTo(22, -12); c.stroke();
  // backrest
  const back = cc => { cc.moveTo(-56, -14); cc.lineTo(-56, -48); cc.quadraticCurveTo(-56, -56, -48, -56); cc.lineTo(-42, -56); cc.quadraticCurveTo(-36, -56, -36, -48); cc.lineTo(-36, -14); cc.closePath(); };
  // cargo: one present per lit house (one waiting present when idle)
  const n = game.mode === 'idle' ? 1 : game.lit;
  const cargo = [[-14, '#d8433f', 22, 18], [8, '#79cdb4', 18, 15], [-4, '#f3e3c3', 16, 13], [22, '#d8433f', 14, 12]];
  for (let i = 0; i < Math.min(n, 4); i++) {
    const [cx, col, w, h] = cargo[i];
    const by = -34 - (i === 2 ? 15 : 0);
    c.fillStyle = col; c.fillRect(cx - w / 2, by - h, w, h);
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(cx + w / 2 - 4, by - h, 4, h);
    const rib = col === '#f3e3c3' ? '#d8433f' : ICE;
    c.fillStyle = rib; c.fillRect(cx - 1.8, by - h, 3.6, h); c.fillRect(cx - w / 2, by - h / 2 - 1.5, w, 3);
    c.beginPath(); c.ellipse(cx - 3.5, by - h - 2.5, 4, 2.4, -0.5, 0, TAU); c.ellipse(cx + 3.5, by - h - 2.5, 4, 2.4, 0.5, 0, TAU); c.fill();
  }
  c.beginPath(); back(c);
  let g = c.createLinearGradient(-56, 0, -36, 0);
  g.addColorStop(0, '#c98449'); g.addColorStop(1, '#9c5a2c');
  c.fillStyle = g; c.fill();
  pipe(c, back, 2.6);
  // body
  const body = cc => { cc.moveTo(-58, -12); cc.lineTo(36, -12); cc.quadraticCurveTo(48, -12, 50, -24); cc.lineTo(51, -34); cc.lineTo(-58, -34); cc.closePath(); };
  c.beginPath(); body(c);
  g = c.createLinearGradient(0, -34, 0, -12);
  g.addColorStop(0, '#d08a4e'); g.addColorStop(1, '#a8632f');
  c.fillStyle = g; c.fill();
  pipe(c, body, 2.8);
  pipe(c, cc => scallopLine(cc, -54, 46, -30, 9), 2.2);
  c.fillStyle = '#e8473f';
  [-40, -6, 28].forEach(dx => { c.beginPath(); c.arc(dx, -20, 2.6, 0, TAU); c.fill(); });
  c.fillStyle = '#7fd8be';
  [-23, 11].forEach(dx => { c.beginPath(); c.arc(dx, -20, 2.2, 0, TAU); c.fill(); });
  c.restore();
  // little lantern on the front curl
  const lx = x + sled.face * 49 * SLED_K * gk(), ly = y - sled.hop + bob - 23 * SLED_K * gk();
  c.save(); c.globalCompositeOperation = 'lighter';
  c.globalAlpha = 0.65 * flick(9.3, t);
  c.drawImage(SPR.warm, lx - 22, ly - 22, 44, 44);
  c.restore();
  c.fillStyle = '#ffe3a0'; c.beginPath(); c.arc(lx, ly, 3, 0, TAU); c.fill();
}

function drawGame(t) {
  setWorld(SLED_DEPTH);
  game.items.forEach(it => drawItem(it, t));
  if (game.mode === 'idle' && !RM) {
    // a soft beckoning glow under the parked sled
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.18 + 0.1 * Math.sin(t * 2.4);
    ctx.drawImage(SPR.warm, sled.x - 110, LANE - 50, 220, 70);
    ctx.restore();
  }
  drawSled(t);
  game.puffs.forEach(p => {
    const k = p.life / p.max;
    ctx.globalAlpha = (1 - k) * (p.dark ? 0.5 : 0.6);
    if (p.dark) { ctx.fillStyle = '#3a3442'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.6, 0, TAU); ctx.fill(); }
    else ctx.drawImage(SPR.smoke, p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4);
  });
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '26px "KaiTi", "STKaiti", "Kaiti SC", serif';
  game.floats.forEach(fl => {
    const k = fl.life / 1.1;
    ctx.globalAlpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
    ctx.fillStyle = 'rgba(60,30,20,0.5)'; ctx.fillText(fl.text, fl.x + 1, fl.y + 1.5);
    ctx.fillStyle = fl.col; ctx.fillText(fl.text, fl.x, fl.y);
  });
  ctx.globalAlpha = 1;
}

// ---------- input ----------
canvas.addEventListener('pointermove', e => {
  if (game.mode === 'play') { setSledTarget(e.clientX); return; }
  if (e.pointerType === 'mouse') {
    par.tx = (e.clientX / W - 0.5) * 2;
    par.ty = (e.clientY / H - 0.5) * 2;
    const overTree = game.mode === 'won' && pick(e.clientX, e.clientY) === 'tree';
    canvas.classList.toggle('pointer', game.mode === 'idle' || overTree);
  }
});
canvas.addEventListener('pointerleave', () => { if (game.mode !== 'play') { par.tx = par.ty = 0; } });
canvas.addEventListener('pointerdown', e => {
  if (game.mode === 'idle') { startGame(); setSledTarget(e.clientX); return; }
  if (game.mode === 'play') { setSledTarget(e.clientX); return; }
  if (pick(e.clientX, e.clientY) === 'tree') onTreeClick();
});
againEl.addEventListener('click', e => { e.stopPropagation(); startGame(); });
window.addEventListener('keydown', e => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; e.preventDefault(); }
  else if (k === ' ' || k === 'Enter') {
    if (document.activeElement === againEl) return;
    if (game.mode === 'idle' || (game.mode !== 'play' && againEl.classList.contains('show'))) { startGame(); e.preventDefault(); }
  }
});
window.addEventListener('keyup', e => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
});
window.addEventListener('blur', () => { keys.left = keys.right = false; });

// ---------- loop ----------
let last = performance.now() / 1000;
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, Math.max(0, now - last));
  last = now;
  const t = now;

  par.x += (par.tx - par.x) * Math.min(1, dt * 2.5);
  par.y += (par.ty - par.y) * Math.min(1, dt * 2.5);

  houses.forEach(hs => {
    hs.T = hs.lit ? Math.min(1, hs.T + dt / 1.6) : 0;
    hs.hover += ((state.hovered === hs.i && !hs.lit ? 1 : 0) - hs.hover) * Math.min(1, dt * 8);
    hs.flash = Math.max(0, hs.flash - dt * 1.5);
    if (hs.lit) emitSmoke(hs, dt);
  });
  if (state.done && now > state.doneAt) {
    tree.T = Math.min(1, tree.T + dt / 2.6);
    if (tree.T > 0.85 && tree.star === 0) {
      const p = worldToScreen({ x: tree.x, y: tree.starY }, TREE_DEPTH);
      burst(p.x, p.y, 70, 230 * Math.max(0.6, s), [0, 1, 2, 3, 4]);
    }
    if (tree.T > 0.85) tree.star = Math.min(1, tree.star + dt / 0.8);
    state.aurora = Math.min(1, state.aurora + dt / 5);
  } else if (!state.done) state.aurora = Math.max(0, state.aurora - dt / 1.5);
  updateGame(dt, t);
  state.burst = Math.max(0, state.burst - dt * 0.8);
  tree.wiggle = Math.max(0, tree.wiggle - dt * 1.6);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  blit(caches.sky, 0);
  drawAurora(t, Math.min(1, state.aurora * (1 + state.burst * 0.6)));
  drawStars(t);
  blit(caches.land, LAND_DEPTH);
  setWorld(LAND_DEPTH); drawFarWindows(t);
  drawFlakes(0, dt, t);

  // back row
  setWorld(LAYER_DEPTH[0]);
  houses.filter(h => h.layer === 0).forEach(h => drawInteriors(h, t));
  blit(caches.back, LAYER_DEPTH[0]);
  setWorld(LAYER_DEPTH[0]);
  houses.filter(h => h.layer === 0).forEach(h => drawHouseLights(h, t));
  drawSmoke(LAYER_DEPTH[0], dt);

  // tree
  if (tree.wiggle > 0 && !RM) {
    const p = parOf(TREE_DEPTH);
    const a = Math.sin(tree.wiggle * 18) * tree.wiggle * 0.012;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bx = tree.x * s + ox + p.x, byy = tree.by * s + oy + p.y;
    ctx.translate(bx, byy); ctx.rotate(a); ctx.translate(-bx, -byy);
    ctx.drawImage(caches.tree.cv, -M + p.x, -M + p.y, W + 2 * M, H + 2 * M);
  } else blit(caches.tree, TREE_DEPTH);
  setWorld(TREE_DEPTH); drawTreeLights(t);

  // front row
  setWorld(LAYER_DEPTH[1]);
  houses.filter(h => h.layer === 1).forEach(h => drawInteriors(h, t));
  blit(caches.front, LAYER_DEPTH[1]);
  setWorld(LAYER_DEPTH[1]);
  houses.filter(h => h.layer === 1).forEach(h => drawHouseLights(h, t));
  drawLampLights(t);
  drawSmoke(LAYER_DEPTH[1], dt);

  drawFlakes(1, dt, t);
  drawGame(t);
  blit(caches.fg, FG_DEPTH);
  drawFlakes(2, dt, t);
  drawSparks(dt);
  drawVignette();

  const fm = performance.now() - nowMs;
  perf.frames++; perf.frameMs += (fm - perf.frameMs) * 0.05; perf.maxMs = Math.max(perf.maxMs, fm);
  requestAnimationFrame(frame);
}

let rz = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(resize); });
resize();
updateUI();
hintEl.textContent = HINT_IDLE;
requestAnimationFrame(t => { last = t / 1000; frame(t); canvas.classList.add('ready'); });

// tiny hook for automated checks
window.__village = { houses, tree, state, perf, game, sled, light: i => lightHouse(houses[i]) };
})();
