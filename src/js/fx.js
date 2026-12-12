import * as THREE from 'three';
import { glowTexture, flakeTexture } from './textures.js';
import { WORLD } from './layout.js';
import { trailUniforms } from './materials.js';
import { clamp } from './util.js';

const GLOW = glowTexture();
const FLAKE = flakeTexture();

// Camera-facing additive glows (lamp haloes, bulbs, lanterns). One draw call.
export class GlowField {
  constructor(capacity = 1024) {
    this.cap = capacity; this.count = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(capacity * 3); this.col = new Float32Array(capacity * 4); this.size = new Float32Array(capacity);
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(this.pos, 3));
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(this.col, 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(this.size, 1));
    g.instanceCount = 0;
    this.geo = g;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: GLOW }, uGain: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec3 aPos; attribute vec4 aCol; attribute float aSize;
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          vUv = uv; vCol = aCol;
          vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
          // haloes right in front of the lens would wash out the whole frame
          vCol.a *= smoothstep(2.0, 10.0, -mv.z);
          float s = aSize * (aCol.a > 0.001 ? 1.0 : 0.0);
          mv.xy += position.xy * s;
          mv.z += min(s * 0.5, -mv.z * 0.5);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform float uGain;
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          float a = texture2D(uMap, vUv).a;
          gl_FragColor = vec4(vCol.rgb * a * vCol.a * uGain, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  add(p, color, size, alpha = 1) {
    const i = this.count++;
    this.pos.set([p.x, p.y, p.z], i * 3);
    const c = new THREE.Color(color);
    this.col.set([c.r, c.g, c.b, alpha], i * 4);
    this.size[i] = size;
    this.geo.instanceCount = this.count;
    this.dirty();
    return i;
  }
  set(i, alpha, size) { this.col[i * 4 + 3] = alpha; if (size !== undefined) this.size[i] = size; this._d = true; }
  setColor(i, color) { const c = color.isColor ? color : new THREE.Color(color); this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this._d = true; }
  setPos(i, p) { this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z; this._dp = true; }
  dirty() { this._d = true; this._dp = true; }
  flush() {
    if (this._d) { this.geo.attributes.aCol.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true; this._d = false; }
    if (this._dp) { this.geo.attributes.aPos.needsUpdate = true; this._dp = false; }
  }
}

// Pooled CPU particles drawn as soft points. Used for snow spray, smoke, sparks and fireworks.
export class Particles {
  constructor(capacity, { additive = false, texture = FLAKE, sizeScale = 1 } = {}) {
    this.cap = capacity;
    this.p = new Float32Array(capacity * 3); this.v = new Float32Array(capacity * 3);
    this.c = new Float32Array(capacity * 3); this.a = new Float32Array(capacity); this.s = new Float32Array(capacity);
    this.life = new Float32Array(capacity); this.max = new Float32Array(capacity); this.drag = new Float32Array(capacity);
    this.grav = new Float32Array(capacity); this.grow = new Float32Array(capacity); this.a0 = new Float32Array(capacity);
    this.alive = 0; this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: texture }, uScale: { value: 300 * sizeScale } },
      vertexShader: /* glsl */`
        attribute vec3 aCol; attribute float aAlpha; attribute float aSize;
        uniform float uScale; varying vec3 vCol; varying float vA;
        void main() {
          vCol = aCol; vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.0 ? clamp(aSize * uScale / -mv.z, 0.0, 180.0) : 0.0;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; varying vec3 vCol; varying float vA;
        void main() {
          float m = texture2D(uMap, gl_PointCoord).a;
          if (m * vA < 0.003) discard;
          gl_FragColor = vec4(vCol, m * vA);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 4;
  }
  emit(x, y, z, vx, vy, vz, { color = [1, 1, 1], size = 0.5, life = 1, alpha = 1, drag = 1.5, gravity = -2, grow = 0 } = {}) {
    const i = this.next; this.next = (this.next + 1) % this.cap;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.c[i * 3] = color[0]; this.c[i * 3 + 1] = color[1]; this.c[i * 3 + 2] = color[2];
    this.s[i] = size; this.life[i] = 0; this.max[i] = life; this.a0[i] = alpha; this.a[i] = alpha;
    this.drag[i] = drag; this.grav[i] = gravity; this.grow[i] = grow;
  }
  update(dt) {
    const { p, v, a, life, max } = this;
    for (let i = 0; i < this.cap; i++) {
      if (a[i] <= 0) continue;
      life[i] += dt;
      const k = life[i] / max[i];
      if (k >= 1) { a[i] = 0; continue; }
      const dr = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= dr; v[i * 3 + 1] = v[i * 3 + 1] * dr + this.grav[i] * dt; v[i * 3 + 2] *= dr;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      this.s[i] += this.grow[i] * dt;
      a[i] = this.a0[i] * (k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9);
    }
    const at = this.geo.attributes;
    at.position.needsUpdate = true; at.aAlpha.needsUpdate = true; at.aSize.needsUpdate = true; at.aCol.needsUpdate = true;
  }
  clear() { this.a.fill(0); }
}

// Falling snow that wraps around the camera, computed entirely on the GPU.
export class Snowfall {
  constructor(count = 6000, box = new THREE.Vector3(70, 40, 70)) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3), r = new Float32Array(count);
    for (let i = 0; i < count; i++) { p[i * 3] = Math.random() * box.x; p[i * 3 + 1] = Math.random() * box.y; p[i * 3 + 2] = Math.random() * box.z; r[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(r, 1));
    g.setDrawRange(0, count);
    this.count = count; this.geo = g;
    this.uniforms = {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: box },
      uMap: { value: FLAKE }, uWind: { value: new THREE.Vector2(1.2, 0.4) }, uFall: { value: 1.6 }, uSize: { value: 26 }, uOpacity: { value: 0.9 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */`
        attribute float aRand;
        uniform float uTime, uFall, uSize; uniform vec3 uCam, uBox; uniform vec2 uWind;
        varying float vA;
        void main() {
          vec3 p = position;
          float sp = 0.6 + aRand * 0.8;
          p.y -= uTime * uFall * sp;
          p.x += uTime * uWind.x * sp + sin(uTime * (0.6 + aRand) + aRand * 40.0) * 0.8;
          p.z += uTime * uWind.y * sp + cos(uTime * (0.5 + aRand) + aRand * 30.0) * 0.6;
          vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
          vec3 w = uCam + rel;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          vec3 e = abs(rel) / (uBox * 0.5);
          float edge = 1.0 - smoothstep(0.75, 1.0, max(e.x, max(e.y, e.z)));
          vA = edge * smoothstep(2.0, 7.0, d);
          gl_PointSize = clamp(uSize * (0.4 + aRand * 0.9) / d, 0.0, 14.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform float uOpacity; varying float vA;
        void main() {
          float m = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(vec3(1.0), m * vA * uOpacity);
        }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
  }
  setDensity(f) { this.geo.setDrawRange(0, Math.floor(this.count * clamp(f, 0, 1))); }
  update(t, camPos) { this.uniforms.uTime.value = t; this.uniforms.uCam.value.copy(camPos); }
}

// Sled grooves painted into a world-space canvas that the snow shader samples.
// Red = groove depth, green = the warm glow left by the sled during the celebration.
export class Trail {
  constructor(res = 1024) {
    this.res = res;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = res;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.fillStyle = '#000'; this.ctx.fillRect(0, 0, res, res);
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace;
    trailUniforms.uTrail.value = this.tex;
    this.last = null;
    this.dirtyT = 0;
    this.changed = false;
  }
  toPx(x, z) { return [((x + WORLD.R) / (WORLD.R * 2)) * this.res, ((z + WORLD.R) / (WORLD.R * 2)) * this.res]; }
  stamp(x, z, heading, glow = 0) {
    const [px, pz] = this.toPx(x, z);
    if (this.last) {
      const dx = px - this.last[0], dz = pz - this.last[1];
      if (dx * dx + dz * dz < 0.8) return;
      if (dx * dx + dz * dz > 60) { this.last = [px, pz]; return; }
    }
    const c = this.ctx;
    const nx = Math.cos(heading), nz = -Math.sin(heading);
    const off = 0.95 / (WORLD.R * 2) * this.res;
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (const s of [-1, 1]) {
      const ox = nx * off * s, oz = nz * off * s;
      c.strokeStyle = glow ? 'rgba(90,90,0,1)' : 'rgba(70,0,0,1)';
      c.lineWidth = 1.3;
      c.beginPath();
      if (this.last) c.moveTo(this.last[0] + ox, this.last[1] + oz); else c.moveTo(px + ox, pz + oz);
      c.lineTo(px + ox, pz + oz);
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    this.last = [px, pz];
    this.changed = true;
  }
  lift() { this.last = null; }
  update(dt) {
    this.dirtyT += dt;
    if (this.changed && this.dirtyT > 0.12) { this.tex.needsUpdate = true; this.changed = false; this.dirtyT = 0; }
  }
  // Slowly fill grooves back in so the snow never turns grey.
  settle(amount = 0.02) {
    const c = this.ctx;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = `rgba(0,0,0,${amount})`;
    c.fillRect(0, 0, this.res, this.res);
    this.tex.needsUpdate = true;
  }
  serialize() {
    const s = document.createElement('canvas'); s.width = s.height = 512;
    s.getContext('2d').drawImage(this.canvas, 0, 0, 512, 512);
    return s.toDataURL('image/png');
  }
  restore(dataUrl) {
    return new Promise(res => {
      const img = new Image();
      img.onload = () => { this.ctx.drawImage(img, 0, 0, this.res, this.res); this.tex.needsUpdate = true; res(true); };
      img.onerror = () => res(false);
      img.src = dataUrl;
    });
  }
}
