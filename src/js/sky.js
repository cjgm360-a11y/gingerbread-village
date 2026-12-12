import * as THREE from 'three';
import { moonTexture, glowTexture } from './textures.js';

export const MOON_DIR = new THREE.Vector3(-0.42, 0.4, -0.81).normalize();

export function createSky() {
  const uniforms = { uTime: { value: 0 }, uAurora: { value: 0 }, uStarGain: { value: 1 }, uMoonDir: { value: MOON_DIR.clone() }, uWarm: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      varying vec3 vPos;
      void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAurora, uStarGain, uWarm; uniform vec3 uMoonDir;
      varying vec3 vPos;
      float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float aa(float v) { float w = fwidth(v) * 1.2; return smoothstep(-w, w, v); }
      void main() {
        vec3 d = normalize(vPos);
        float y = d.y;
        vec3 top = vec3(0.006, 0.012, 0.05), mid = vec3(0.03, 0.05, 0.16), hor = vec3(0.13, 0.12, 0.27);
        vec3 col = mix(hor, mid, smoothstep(-0.02, 0.28, y));
        col = mix(col, top, smoothstep(0.28, 0.9, y));
        col += vec3(0.25, 0.12, 0.05) * uWarm * (1.0 - smoothstep(0.0, 0.35, y));
        float md = max(dot(d, uMoonDir), 0.0);
        col += vec3(0.45, 0.5, 0.75) * pow(md, 90.0) * 0.8 + vec3(0.2, 0.24, 0.42) * pow(md, 10.0) * 0.3;
        // stars
        vec3 sp = d * 260.0; vec3 cell = floor(sp); float h = h31(cell); vec3 f = fract(sp) - 0.5;
        float star = step(0.982, h) * smoothstep(0.22, 0.0, length(f)) * smoothstep(0.06, 0.3, y);
        float tw = 0.55 + 0.45 * sin(uTime * (0.8 + h * 3.0) + h * 70.0);
        col += vec3(1.0, 0.93, 0.8) * star * tw * 2.2 * uStarGain * (1.0 - pow(md, 6.0));
        vec3 sp2 = d * 90.0; float h2 = h31(floor(sp2) + 7.0); float st2 = step(0.996, h2) * smoothstep(0.3, 0.0, length(fract(sp2) - 0.5));
        col += vec3(0.9, 0.95, 1.0) * st2 * 3.0 * smoothstep(0.1, 0.4, y) * uStarGain;
        // aurora curtains to the north
        if (uAurora > 0.001) {
          float az = atan(d.x, -d.z);
          float wave = sin(az * 2.6 + uTime * 0.08) * 0.05 + sin(az * 6.3 - uTime * 0.05) * 0.025;
          float h0 = 0.16 + wave;
          float curtain = smoothstep(h0, h0 + 0.025, y) * (1.0 - smoothstep(h0 + 0.03, h0 + 0.34, y));
          float rays = 0.55 + 0.45 * sin(az * 70.0 + uTime * 0.6) * sin(az * 23.0 - uTime * 0.25);
          float mask = smoothstep(-0.3, 0.7, cos(az));
          vec3 ac = mix(vec3(0.15, 1.0, 0.6), vec3(0.6, 0.35, 1.0), smoothstep(h0 + 0.05, h0 + 0.3, y));
          col += ac * curtain * rays * mask * uAurora * 0.9;
        }
        // painted cookie-cutter hills with an icing outline
        float a = atan(d.z, d.x);
        float m1 = 0.085 + 0.04 * sin(a * 3.0 + 1.0) + 0.022 * sin(a * 7.0 + 2.0) + 0.012 * sin(a * 15.0 + 0.5);
        float m2 = 0.04 + 0.022 * sin(a * 5.0 + 3.0) + 0.012 * sin(a * 11.0 + 1.0) + 0.006 * sin(a * 29.0);
        float in1 = 1.0 - aa(y - m1);
        vec3 c1 = mix(vec3(0.09, 0.1, 0.22), vec3(0.16, 0.17, 0.33), smoothstep(m1 - 0.08, m1, y));
        float cap1 = smoothstep(m1 - 0.03, m1 - 0.01, y);
        c1 = mix(c1, vec3(0.42, 0.46, 0.66), cap1 * 0.55);
        col = mix(col, c1, in1);
        float line1 = in1 * (1.0 - aa(m1 - 0.0035 - y));
        col = mix(col, vec3(0.75, 0.78, 0.92), line1 * 0.85);
        float in2 = 1.0 - aa(y - m2);
        vec3 c2 = vec3(0.05, 0.055, 0.14);
        col = mix(col, c2, in2);
        float line2 = in2 * (1.0 - aa(m2 - 0.003 - y));
        col = mix(col, vec3(0.6, 0.62, 0.8), line2 * 0.7);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(460, 64, 32), mat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  const tex = moonTexture(false), wink = moonTexture(true);
  const moonMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false, color: new THREE.Color(1.6, 1.55, 1.35) });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), moonMat);
  moon.position.copy(MOON_DIR).multiplyScalar(430);
  moon.lookAt(0, 0, 0);
  moon.renderOrder = -9;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.35, 0.4, 0.6), opacity: 0.55 }));
  halo.position.copy(MOON_DIR).multiplyScalar(440); halo.lookAt(0, 0, 0); halo.renderOrder = -9;
  const group = new THREE.Group();
  group.add(dome, halo, moon);
  return {
    group, uniforms, moon,
    setWink(on) { moonMat.map = on ? wink : tex; moonMat.needsUpdate = true; },
  };
}
