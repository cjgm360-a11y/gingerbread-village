import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm } from './util.js';
import { WORLD, SQUARE, LAKE, WINDMILL, TRACK_POINTS, TRACK_HALF, RAMPS, HOUSES, TOWER, POST, BAKERY } from './layout.js';

const GRID_N = 241;
const GRID_MIN = -WORLD.R, GRID_SIZE = WORLD.R * 2, CELL = GRID_SIZE / (GRID_N - 1);

function ridge(x, z) {
  return 26 * Math.exp(-((z + 106) ** 2) / (2 * 36 * 36)) * (0.62 + 0.38 * Math.exp(-(x * x) / (2 * 80 * 80)));
}
function baseHeight(x, z) {
  let h = ridge(x, z);
  h += 7 * Math.exp(-((x - WINDMILL.x) ** 2 + (z - WINDMILL.z) ** 2) / (2 * 15 * 15));
  const dist = Math.hypot(x, z);
  const village = smoothstep(-30, 10, z) * (1 - smoothstep(70, 100, dist));
  h += fbm(x * 0.021 + 3.1, z * 0.021 - 1.7, 4) * lerp(2.2, 0.5, village);
  // flatten the square
  const ds = Math.hypot(x - SQUARE.x, z - SQUARE.z);
  h = lerp(h, 0.1, 1 - smoothstep(18, 30, ds));
  // the lake basin with a soft shore
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  h = lerp(h, 0.15, 1 - smoothstep(LAKE.r + 2, LAKE.r + 12, dl));
  h = lerp(h, -1.1, 1 - smoothstep(LAKE.r - 1.5, LAKE.r + 1.2, dl));
  // flat pads under buildings
  for (const b of [TOWER, POST, BAKERY]) {
    const db = Math.hypot(x - b.x, z - b.z);
    const pad = ridgePad(b);
    h = lerp(h, pad, 1 - smoothstep(7, 13, db));
  }
  // snow banks at the rim of the diorama
  const rim = smoothstep(WORLD.PLAY_R - 4, WORLD.R - 2, dist);
  h += rim * rim * 13 + fbm(x * 0.06, z * 0.06, 2) * rim * 2;
  return h;
}
const padCache = new Map();
function ridgePad(b) {
  if (!padCache.has(b)) {
    let s = 0;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s += ridge(b.x + Math.cos(a) * 4, b.z + Math.sin(a) * 4); }
    padCache.set(b, s / 8 + (b === BAKERY ? 0.1 : 0));
  }
  return padCache.get(b);
}

// ---------- track ----------
export const track = (() => {
  const pts = TRACK_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  const length = curve.getLength();
  const N = Math.ceil(length / 1.0);
  const sp = curve.getSpacedPoints(N);
  const n = sp.length;
  const px = new Float32Array(n), pz = new Float32Array(n), ph = new Float32Array(n);
  const tx = new Float32Array(n), tz = new Float32Array(n), bank = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = sp[i].x; pz[i] = sp[i].z; }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = px[b] - px[a], dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz) || 1; tx[i] = dx / l; tz[i] = dz / l;
  }
  // heights: smoothed terrain, never climbing more than a whisker, never into the lake
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = baseHeight(px[i], pz[i]);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = -12; k <= 12; k++) { const j = clamp(i + k, 0, n - 1); s += raw[j]; c++; }
    ph[i] = s / c;
  }
  for (let i = 1; i < n; i++) ph[i] = Math.min(ph[i], ph[i - 1] + 0.012);
  for (let i = 0; i < n; i++) {
    const dl = Math.hypot(px[i] - LAKE.x, pz[i] - LAKE.z);
    if (dl < LAKE.r + 8) ph[i] = Math.max(ph[i], 0.18);
  }
  for (let pass = 0; pass < 2; pass++) {
    const tmp = ph.slice();
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -4; k <= 4; k++) { const j = clamp(i + k, 0, n - 1); s += tmp[j]; c++; } ph[i] = s / c; }
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
    const a1 = Math.atan2(tx[a], tz[a]), a2 = Math.atan2(tx[b], tz[b]);
    let d = a2 - a1; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    bank[i] = clamp(d / ((b - a) || 1) * 9, -0.4, 0.4);
  }
  // spatial hash for nearest-sample queries
  const HC = 8, hash = new Map();
  const key = (cx, cz) => cx * 10007 + cz;
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(px[i] / HC), Math.floor(pz[i] / HC));
    if (!hash.has(k)) hash.set(k, []);
    hash.get(k).push(i);
  }
  function nearest(x, z, maxR = 14) {
    const cx = Math.floor(x / HC), cz = Math.floor(z / HC);
    let best = -1, bd = maxR * maxR;
    const r = Math.ceil(maxR / HC);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const list = hash.get(key(cx + i, cz + j));
      if (!list) continue;
      for (const idx of list) { const dx = x - px[idx], dz = z - pz[idx], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = idx; } }
    }
    if (best < 0) return null;
    // signed lateral offset: right vector of tangent (tx,tz) is (-tz, tx) mapped so +u is to the right when facing along the track
    const nx = -tz[best], nz = tx[best];
    const u = (x - px[best]) * nx + (z - pz[best]) * nz;
    return { i: best, s: best * (length / (n - 1)), d: Math.sqrt(bd), u };
  }
  const ds = length / (n - 1);
  function frame(s, out = {}) {
    const f = clamp(s / ds, 0, n - 1.001), i = Math.floor(f), t = f - i;
    out.x = lerp(px[i], px[i + 1], t); out.z = lerp(pz[i], pz[i + 1], t); out.y = lerp(ph[i], ph[i + 1], t);
    let ttx = lerp(tx[i], tx[i + 1], t), ttz = lerp(tz[i], tz[i + 1], t); const l = Math.hypot(ttx, ttz) || 1;
    out.tx = ttx / l; out.tz = ttz / l; out.nx = -out.tz; out.nz = out.tx;
    out.bank = lerp(bank[i], bank[i + 1], t);
    out.slope = (ph[Math.min(n - 1, i + 2)] - ph[Math.max(0, i - 2)]) / (4 * ds);
    return out;
  }
  function sAt(x, z) { const r = nearest(x, z, 40); return r ? r.s : 0; }
  return { curve, length, n, px, pz, ph, tx, tz, bank, nearest, frame, sAt, ds };
})();

// ---------- ramps ----------
export const ramps = RAMPS.map((r, i) => {
  const s = track.sAt(r.at[0], r.at[1]);
  const f = track.frame(s);
  const ox = f.x + f.nx * r.u, oz = f.z + f.nz * r.u;
  return { id: i, s, u: r.u, ox, oz, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz, L: 5.2, W: 4.6, H: 1.45 };
});
export function rampHeight(x, z) {
  let h = 0;
  for (const r of ramps) {
    const dx = x - r.ox, dz = z - r.oz;
    const a = dx * r.tx + dz * r.tz;
    if (a < 0 || a > r.L) continue;
    const b = dx * r.nx + dz * r.nz;
    const e = 1 - smoothstep(r.W / 2 - 0.3, r.W / 2 + 0.25, Math.abs(b));
    if (e <= 0) continue;
    h = Math.max(h, r.H * Math.pow(a / r.L, 1.6) * e);
  }
  return h;
}

// ---------- heightfield ----------
const heights = new Float32Array(GRID_N * GRID_N);
const roadMask = new Float32Array(GRID_N * GRID_N);
(function buildGrid() {
  for (let j = 0; j < GRID_N; j++) {
    const z = GRID_MIN + j * CELL;
    for (let i = 0; i < GRID_N; i++) {
      const x = GRID_MIN + i * CELL;
      let h = baseHeight(x, z);
      const nr = track.nearest(x, z, 14);
      let road = 0;
      if (nr) {
        const th = track.ph[nr.i];
        const d = nr.d;
        const w = 1 - smoothstep(TRACK_HALF + 0.6, TRACK_HALF + 8, d);
        const berm = 0.38 * smoothstep(TRACK_HALF - 0.6, TRACK_HALF + 1.2, d) * (1 - smoothstep(TRACK_HALF + 1.4, TRACK_HALF + 5, d));
        h = lerp(h, th + berm, w);
        road = 1 - smoothstep(TRACK_HALF - 1.2, TRACK_HALF + 0.4, d);
      }
      heights[j * GRID_N + i] = h;
      roadMask[j * GRID_N + i] = road;
    }
  }
})();

function gridHeight(x, z) {
  const fx = clamp((x - GRID_MIN) / CELL, 0, GRID_N - 1.001), fz = clamp((z - GRID_MIN) / CELL, 0, GRID_N - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = heights[j * GRID_N + i], b = heights[j * GRID_N + i + 1], c = heights[(j + 1) * GRID_N + i], d = heights[(j + 1) * GRID_N + i + 1];
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function groundHeight(x, z) {
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  let h = gridHeight(x, z);
  if (dl < LAKE.r) h = Math.max(h, LAKE.y);
  return h + rampHeight(x, z);
}
export function terrainHeight(x, z) { return gridHeight(x, z); }
export function groundNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.6;
  const hl = groundHeight(x - e, z), hr = groundHeight(x + e, z), hd = groundHeight(x, z - e), hu = groundHeight(x, z + e);
  return out.set(hl - hr, 2 * e, hd - hu).normalize();
}
export function onIce(x, z) { return Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - 0.6; }

export function buildTerrainGeometry() {
  const geo = new THREE.PlaneGeometry(GRID_SIZE, GRID_SIZE, GRID_N - 1, GRID_N - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const road = new Float32Array(pos.count);
  // PlaneGeometry rotated: vertex order runs x fastest, then z from -half to +half after rotation
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    const i = Math.round((x - GRID_MIN) / CELL), j = Math.round((z - GRID_MIN) / CELL);
    const idx = j * GRID_N + i;
    pos.setY(k, heights[idx]);
    road[k] = roadMask[idx];
  }
  geo.setAttribute('aRoad', new THREE.BufferAttribute(road, 1));
  geo.computeVertexNormals();
  return geo;
}

export function nearestHouse(x, z, maxD = 9) {
  let best = null, bd = maxD;
  for (const h of HOUSES) { const d = Math.hypot(x - h.x, z - h.z); if (d < bd) { bd = d; best = h; } }
  return best;
}
