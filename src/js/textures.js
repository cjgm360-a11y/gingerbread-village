import * as THREE from 'three';
import { rng, fbm, noise2, TAU } from './util.js';

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { srgb = true, repeat = 1, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 4;
  return t;
}

// Baked gingerbread crumb: light neutral base with toasted speckles, tinted by material colour.
export function gingerbreadTexture() {
  const S = 256;
  const [c, x] = canvas(S);
  const img = x.createImageData(S, S);
  const d = img.data;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    // tileable noise by sampling a torus-ish wrap
    const n = fbm(i * 0.035, j * 0.035, 4) * 0.55 + noise2(i * 0.22, j * 0.22) * 0.14;
    const g = 205 + n * 70;
    const k = (j * S + i) * 4;
    d[k] = g; d[k + 1] = g * 0.93; d[k + 2] = g * 0.86; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const R = rng(11);
  for (let i = 0; i < 1400; i++) {
    const px = R() * S, py = R() * S, r = 0.4 + R() * 1.4;
    x.fillStyle = R() < 0.72 ? `rgba(70,32,12,${0.18 + R() * 0.3})` : `rgba(255,236,200,${0.15 + R() * 0.25})`;
    x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
  }
  return tex(c, { repeat: 1 });
}

export function shingleTexture() {
  const S = 256;
  const [c, x] = canvas(S);
  x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, S, S);
  const rows = 8, cols = 6, rw = S / cols, rh = S / rows;
  for (let r = -1; r <= rows; r++) {
    for (let k = -1; k <= cols; k++) {
      const cx = k * rw + (r % 2 ? rw / 2 : 0) + rw / 2, cy = r * rh;
      const g = x.createRadialGradient(cx - rw * 0.15, cy + rh * 0.2, 2, cx, cy + rh * 0.4, rw * 0.7);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#e6e6e6'); g.addColorStop(1, '#a8a8a8');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(cx - rw / 2, cy); x.lineTo(cx - rw / 2, cy + rh * 0.5);
      x.arc(cx, cy + rh * 0.5, rw / 2, Math.PI, 0, true); x.lineTo(cx + rw / 2, cy); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(60,40,40,0.45)'; x.lineWidth = 2; x.stroke();
    }
  }
  return tex(c);
}

export function stripeTexture(a = '#ffffff', b = '#d8363a', n = 6) {
  const S = 128;
  const [c, x] = canvas(S);
  x.fillStyle = a; x.fillRect(0, 0, S, S);
  x.fillStyle = b;
  for (let i = -n; i < n * 2; i++) {
    const o = (i / n) * S;
    x.beginPath(); x.moveTo(o, 0); x.lineTo(o + S / n / 2, 0); x.lineTo(o + S / n / 2 + S * 0.5, S); x.lineTo(o + S * 0.5, S); x.closePath(); x.fill();
  }
  return tex(c);
}

// Ice-crystal frost: branching feathers grown from the edges, grey-scale in R, soft blur in G.
export function frostTexture() {
  const S = 512;
  const [c, x] = canvas(S);
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  const R = rng(7);
  x.lineCap = 'round';
  function branch(px, py, ang, len, w, depth) {
    if (depth > 5 || len < 2) return;
    const ex = px + Math.cos(ang) * len, ey = py + Math.sin(ang) * len;
    x.strokeStyle = `rgba(255,255,255,${0.22 + 0.1 * (5 - depth) / 5})`;
    x.lineWidth = w;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(ex + ox, ey + oy); x.stroke();
    }
    const n = 2 + ((R() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const t = 0.3 + R() * 0.7;
      const bx = px + (ex - px) * t, by = py + (ey - py) * t;
      const side = R() < 0.5 ? -1 : 1;
      branch(bx, by, ang + side * (0.6 + R() * 0.5), len * (0.35 + R() * 0.3), w * 0.7, depth + 1);
    }
  }
  for (let i = 0; i < 70; i++) branch(R() * S, R() * S, R() * TAU, 30 + R() * 70, 2.2, 0);
  // blur copy in green channel for soft scatter
  const [c2, x2] = canvas(S);
  x2.filter = 'blur(6px)';
  x2.drawImage(c, 0, 0);
  const a = x.getImageData(0, 0, S, S), b = x2.getImageData(0, 0, S, S);
  for (let k = 0; k < a.data.length; k += 4) { a.data[k + 1] = b.data[k]; a.data[k + 2] = (noise2((k / 4) % S * 0.05, Math.floor(k / 4 / S) * 0.05) * 0.5 + 0.5) * 255; }
  x.putImageData(a, 0, 0);
  return tex(c, { srgb: false });
}

export function glowTexture() {
  const S = 128;
  const [c, x] = canvas(S);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  return t;
}
export function flakeTexture() {
  const S = 64;
  const [c, x] = canvas(S);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

// The village square is one enormous decorated cookie dusted with snow.
export function plazaTexture() {
  const S = 1024;
  const [c, x] = canvas(S);
  const cx = S / 2;
  x.fillStyle = '#b8743f'; x.beginPath(); x.arc(cx, cx, cx - 4, 0, TAU); x.fill();
  const R = rng(5);
  for (let i = 0; i < 5000; i++) {
    const a = R() * TAU, r = Math.sqrt(R()) * (cx - 8);
    x.fillStyle = R() < 0.7 ? `rgba(80,36,14,${0.12 + R() * 0.2})` : `rgba(255,230,190,${0.1 + R() * 0.2})`;
    x.beginPath(); x.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, 1 + R() * 3, 0, TAU); x.fill();
  }
  const pipe = (fn, w, col = '#fffaf2') => {
    x.save(); x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle = 'rgba(70,35,20,0.35)'; x.lineWidth = w + 3; x.translate(2, 3); x.beginPath(); fn(); x.stroke(); x.restore();
    x.save(); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = col; x.lineWidth = w; x.beginPath(); fn(); x.stroke(); x.restore();
  };
  const ring = (r, w) => pipe(() => x.arc(cx, cx, r, 0, TAU), w);
  ring(cx - 30, 14);
  // scallops
  pipe(() => { const n = 36; for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU; const r = cx - 62; const mx = cx + Math.cos((a0 + a1) / 2) * (r - 30), my = cx + Math.sin((a0 + a1) / 2) * (r - 30); x.moveTo(cx + Math.cos(a0) * r, cx + Math.sin(a0) * r); x.quadraticCurveTo(mx, my, cx + Math.cos(a1) * r, cx + Math.sin(a1) * r); } }, 9);
  ring(cx - 150, 10);
  // eight-point star lace
  pipe(() => { for (let i = 0; i <= 16; i++) { const a = (i / 16) * TAU - Math.PI / 2, r = i % 2 ? 190 : 330; const px = cx + Math.cos(a) * r, py = cx + Math.sin(a) * r; i ? x.lineTo(px, py) : x.moveTo(px, py); } }, 11);
  ring(160, 9);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU, r = cx - 105;
    const col = ['#e8473f', '#7fd8be', '#ffcf6b'][i % 3];
    x.fillStyle = 'rgba(60,30,20,0.35)'; x.beginPath(); x.arc(cx + Math.cos(a) * r + 2, cx + Math.sin(a) * r + 3, 13, 0, TAU); x.fill();
    x.fillStyle = col; x.beginPath(); x.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, 13, 0, TAU); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.55)'; x.beginPath(); x.arc(cx + Math.cos(a) * r - 4, cx + Math.sin(a) * r - 4, 4, 0, TAU); x.fill();
  }
  // snow dust
  for (let i = 0; i < 7000; i++) {
    const a = R() * TAU, r = Math.sqrt(R()) * (cx - 6);
    x.fillStyle = `rgba(240,246,255,${0.12 + R() * 0.4})`;
    x.beginPath(); x.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, 0.8 + R() * 1.8, 0, TAU); x.fill();
  }
  const t = tex(c, { wrap: false });
  return t;
}

export function iceTexture() {
  const S = 1024;
  const [c, x] = canvas(S);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#2c5a86'); g.addColorStop(0.7, '#3d74a3'); g.addColorStop(0.92, '#9cc4e4'); g.addColorStop(1, '#dbeafa');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const R = rng(3);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(220,240,255,${0.03 + R() * 0.05})`;
    x.beginPath(); x.ellipse(R() * S, R() * S, 20 + R() * 90, 8 + R() * 40, R() * TAU, 0, TAU); x.fill();
  }
  x.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    let px = R() * S, py = R() * S, a = R() * TAU;
    x.strokeStyle = `rgba(230,245,255,${0.2 + R() * 0.3})`; x.lineWidth = 0.6 + R() * 1.4;
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 6; k++) { a += (R() - 0.5) * 1.2; px += Math.cos(a) * (10 + R() * 40); py += Math.sin(a) * (10 + R() * 40); x.lineTo(px, py); }
    x.stroke();
  }
  return tex(c, { wrap: false });
}

export function moonTexture(wink = false) {
  const S = 256;
  const [c, x] = canvas(S);
  const g = x.createRadialGradient(S * 0.42, S * 0.4, 4, S / 2, S / 2, S * 0.47);
  g.addColorStop(0, '#fffbe9'); g.addColorStop(0.75, '#f3e6c3'); g.addColorStop(1, '#e4cf9e');
  x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S * 0.46, 0, TAU); x.fill();
  const R = rng(9);
  for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(190,165,120,${0.15 + R() * 0.2})`; x.beginPath(); x.arc(S * 0.2 + R() * S * 0.6, S * 0.2 + R() * S * 0.6, 4 + R() * 16, 0, TAU); x.fill(); }
  // a sleepy little face, the kind painted on shop-window moons
  x.strokeStyle = 'rgba(120,90,60,0.7)'; x.lineWidth = 5; x.lineCap = 'round';
  x.beginPath(); x.arc(S * 0.38, S * 0.47, 12, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
  if (wink) { x.beginPath(); x.moveTo(S * 0.56, S * 0.47); x.lineTo(S * 0.68, S * 0.44); x.stroke(); }
  else { x.beginPath(); x.arc(S * 0.62, S * 0.47, 12, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke(); }
  x.beginPath(); x.arc(S * 0.5, S * 0.6, 14, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke();
  x.fillStyle = 'rgba(240,140,120,0.35)';
  x.beginPath(); x.arc(S * 0.3, S * 0.58, 12, 0, TAU); x.arc(S * 0.7, S * 0.58, 12, 0, TAU); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Text painted on a cookie or wooden sign.
export function signTexture(text, { w = 512, h = 160, bg = '#f6e7cf', fg = '#7a3a1c', border = '#d8433f', font = 'KaiTi, STKaiti, "Kaiti SC", serif', size = 86 } = {}) {
  const [c, x] = canvas(w, h);
  x.fillStyle = bg;
  const r = h * 0.28;
  x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, r); x.fill();
  x.lineWidth = 10; x.strokeStyle = border; x.stroke();
  x.lineWidth = 4; x.strokeStyle = '#fffaf2'; x.beginPath(); x.roundRect(18, 18, w - 36, h - 36, r * 0.7); x.stroke();
  x.fillStyle = fg; x.font = `bold ${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function envTexture() {
  const W = 256, H = 128;
  const [c, x] = canvas(W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1438'); g.addColorStop(0.45, '#223a78'); g.addColorStop(0.52, '#3a3550'); g.addColorStop(1, '#1a1622');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // warm windows and a moon give glazes something to reflect
  x.fillStyle = '#ffd59a';
  for (let i = 0; i < 18; i++) x.fillRect((i * 37) % W, 58 + (i % 3) * 4, 5, 4);
  x.fillStyle = '#fff6dc'; x.beginPath(); x.arc(60, 24, 8, 0, TAU); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
