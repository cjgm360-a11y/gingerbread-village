import * as THREE from 'three';
import { TAU } from './util.js';

// Busy silhouettes seen through frosted glass. Four little scenes live side by
// side in one canvas; each window picks one, mirrors it, and adds its own frost.
const CELL = 256, SCENES = 4;
const atlasCanvas = document.createElement('canvas');
atlasCanvas.width = CELL * SCENES; atlasCanvas.height = CELL;
const ax = atlasCanvas.getContext('2d');
export const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
atlasTexture.colorSpace = THREE.NoColorSpace;

function person(x, y, s, armA = 0, armB = 0, lean = 0) {
  ax.save(); ax.translate(x, y); ax.rotate(lean); ax.scale(s, s);
  ax.beginPath(); ax.arc(0, -62, 15, 0, TAU); ax.fill();
  ax.beginPath(); ax.ellipse(0, -22, 18, 30, 0, 0, TAU); ax.fill();
  ax.lineCap = 'round'; ax.lineWidth = 11;
  ax.beginPath(); ax.moveTo(-12, -36); ax.lineTo(-12 - Math.cos(armA) * 26, -36 - Math.sin(armA) * 26); ax.stroke();
  ax.beginPath(); ax.moveTo(12, -36); ax.lineTo(12 + Math.cos(armB) * 26, -36 - Math.sin(armB) * 26); ax.stroke();
  ax.beginPath(); ax.moveTo(-8, 0); ax.lineTo(-11, 26); ax.moveTo(8, 0); ax.lineTo(11, 26); ax.stroke();
  ax.restore();
}
export function drawAtlas(t) {
  ax.clearRect(0, 0, atlasCanvas.width, CELL);
  ax.fillStyle = '#fff'; ax.strokeStyle = '#fff';
  ax.filter = 'blur(2.5px)';
  // 0: baker rolling dough
  ax.save(); ax.translate(0, 0);
  const roll = Math.sin(t * 2.4) * 18;
  person(110 + roll * 0.3, 200, 1.05, -0.25 + Math.sin(t * 2.4) * 0.15, -0.25 - Math.sin(t * 2.4) * 0.15, 0.25);
  ax.fillRect(40, 196, 190, 10); ax.fillRect(60, 206, 10, 50); ax.fillRect(200, 206, 10, 50);
  ax.lineWidth = 9; ax.beginPath(); ax.moveTo(120 + roll - 30, 186); ax.lineTo(120 + roll + 40, 186); ax.stroke();
  for (let i = 0; i < 3; i++) { const ph = (t * 0.6 + i / 3) % 1; ax.globalAlpha = (1 - ph) * 0.6; ax.beginPath(); ax.arc(200 + Math.sin(ph * 6 + i) * 6, 150 - ph * 90, 8 + ph * 10, 0, TAU); ax.fill(); }
  ax.globalAlpha = 1; ax.restore();
  // 1: decorating a little tree
  ax.save(); ax.translate(CELL, 0);
  ax.beginPath(); ax.moveTo(170, 60); ax.lineTo(225, 230); ax.lineTo(115, 230); ax.closePath(); ax.fill();
  const reach = 0.5 + Math.sin(t * 1.3) * 0.5;
  person(78, 232, 1.0, -0.3, 0.6 + reach * 0.9, -0.05);
  person(46, 236, 0.62, 0.2 + Math.sin(t * 5) * 0.4, 0.2 + Math.cos(t * 5) * 0.4, 0);
  ax.beginPath(); ax.arc(170, 52 - reach * 4, 9, 0, TAU); ax.fill();
  ax.restore();
  // 2: rocking chair and a cat with a busy tail
  ax.save(); ax.translate(CELL * 2, 0);
  const rock = Math.sin(t * 1.1) * 0.12;
  ax.save(); ax.translate(110, 236); ax.rotate(rock);
  ax.fillRect(-46, -95, 12, 95); ax.fillRect(-46, -40, 80, 12);
  ax.lineWidth = 8; ax.beginPath(); ax.arc(0, -10, 60, 0.25 * Math.PI, 0.75 * Math.PI); ax.stroke();
  person(-2, -24, 0.85, 0.1 + Math.sin(t * 6) * 0.2, 0.1 - Math.sin(t * 6) * 0.2, -0.2);
  ax.restore();
  ax.beginPath(); ax.ellipse(205, 228, 20, 12, 0, 0, TAU); ax.fill();
  ax.beginPath(); ax.arc(222, 214, 9, 0, TAU); ax.fill();
  ax.lineWidth = 6; ax.beginPath(); ax.moveTo(188, 226); ax.quadraticCurveTo(170 + Math.sin(t * 3) * 10, 200, 176 + Math.sin(t * 3 + 1) * 12, 190); ax.stroke();
  ax.restore();
  // 3: two kids dancing around
  ax.save(); ax.translate(CELL * 3, 0);
  const j1 = Math.abs(Math.sin(t * 3.2)) * 24, j2 = Math.abs(Math.sin(t * 3.2 + 1.6)) * 24;
  person(80, 232 - j1, 0.8, 1.2 + Math.sin(t * 6.4) * 0.3, 1.2 - Math.sin(t * 6.4) * 0.3, Math.sin(t * 3.2) * 0.15);
  person(170, 232 - j2, 0.72, 1.0, 1.4, -Math.sin(t * 3.2) * 0.15);
  ax.restore();
  ax.filter = 'none';
  atlasTexture.needsUpdate = true;
}

export function createWindowSystem(frostTex, maxHouses = 48) {
  const uniforms = {
    uAtlas: { value: atlasTexture },
    uFrost: { value: frostTex },
    uTime: { value: 0 },
    uLit: { value: new Float32Array(maxHouses) },
    uAll: { value: 0 },
    ...THREE.UniformsLib.fog,
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 aParams;
      attribute vec2 aSize;
      uniform float uLit[${maxHouses}];
      uniform float uAll;
      varying vec2 vUv; varying vec4 vP; varying vec2 vSize; varying float vLit;
      void main() {
        vUv = uv; vP = aParams; vSize = aSize;
        int idx = int(aParams.x + 0.5);
        vLit = max(uLit[idx], uAll);
        vec4 mvPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uAtlas; uniform sampler2D uFrost; uniform float uTime;
      varying vec2 vUv; varying vec4 vP; varying vec2 vSize; varying float vLit;
      void main() {
        vec2 uv = vUv;
        float seed = vP.w;
        vec2 fuv = uv * vSize * 0.22 + vec2(seed * 3.7, seed * 1.3);
        vec3 fr = texture2D(uFrost, fuv).rgb;
        float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        float frost = clamp(fr.r * 0.9 + fr.g * 0.8 + (0.32 - edge) * 2.2 - 0.25, 0.0, 1.0);
        vec2 suv = uv; if (vP.z > 0.5) suv.x = 1.0 - suv.x;
        vec2 wob = (fr.gb - 0.5) * 0.06;
        vec2 cuv = vec2((vP.y + clamp(suv.x * 0.86 + 0.07 + wob.x, 0.0, 1.0)) / 4.0, clamp(suv.y * 0.9 + 0.02 + wob.y, 0.0, 1.0));
        float sil = texture2D(uAtlas, cuv).a;
        float flick = 0.92 + 0.08 * sin(uTime * 7.0 + seed * 40.0) * sin(uTime * 3.1 + seed * 11.0);
        vec3 warm = mix(vec3(1.0, 0.74, 0.42), vec3(1.0, 0.5, 0.2), uv.y) * 2.4 * flick;
        vec3 inside = warm * (1.0 - sil * 0.82);
        vec3 dark = mix(vec3(0.03, 0.05, 0.12), vec3(0.1, 0.13, 0.26), 1.0 - uv.y);
        vec3 col = mix(dark, inside, vLit);
        vec3 frostCol = mix(vec3(0.42, 0.5, 0.72), vec3(1.0, 0.84, 0.62) * 2.2 * flick, vLit);
        col = mix(col, frostCol, frost * mix(0.7, 0.6, vLit));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const list = [];
  const geo = new THREE.PlaneGeometry(1, 1);
  let mesh = null;
  return {
    material, uniforms,
    add(matrix, houseIndex, w, h, seed) {
      list.push({ matrix: matrix.clone(), houseIndex, w, h, seed, scene: Math.floor(seed * 997) % SCENES, flip: seed * 13 % 1 > 0.5 ? 1 : 0 });
    },
    build() {
      mesh = new THREE.InstancedMesh(geo, material, list.length);
      const params = new Float32Array(list.length * 4), sizes = new Float32Array(list.length * 2);
      list.forEach((w, i) => {
        const m = w.matrix.clone().multiply(new THREE.Matrix4().makeScale(w.w, w.h, 1));
        mesh.setMatrixAt(i, m);
        params.set([w.houseIndex, w.scene, w.flip, w.seed], i * 4);
        sizes.set([w.w, w.h], i * 2);
      });
      geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
      geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 2));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      return mesh;
    },
    setLit(houseIndex, v) { uniforms.uLit.value[houseIndex] = v; },
    getLit(houseIndex) { return uniforms.uLit.value[houseIndex]; },
  };
}
