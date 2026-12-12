import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const TiltShader = {
  uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uAmount: { value: 2.2 }, uFocus: { value: 0.5 }, uBand: { value: 0.18 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uDir; uniform float uAmount, uFocus, uBand;
    varying vec2 vUv;
    void main() {
      vec2 texel = 1.0 / vec2(textureSize(tDiffuse, 0));
      float d = abs(vUv.y - uFocus);
      float r = smoothstep(uBand, uBand + 0.38, d) * uAmount;
      if (r < 0.05) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec4 sum = vec4(0.0); float ws = 0.0;
      for (int i = -4; i <= 4; i++) { float w = exp(-float(i * i) / 9.0); sum += texture2D(tDiffuse, vUv + uDir * texel * float(i) * r) * w; ws += w; }
      gl_FragColor = sum / ws;
    }`,
};
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.9 }, uFade: { value: 0 }, uFadeColor: { value: new THREE.Color(0, 0, 0) }, uWarm: { value: 0 }, uGrain: { value: 0.035 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uFade, uWarm, uGrain; uniform vec3 uFadeColor;
    varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // cool shadows, warm highlights
      col = mix(col * vec3(0.92, 0.97, 1.12), col * vec3(1.08, 1.0, 0.9), smoothstep(0.05, 0.9, l));
      col *= 1.0 + uWarm * vec3(0.18, 0.06, -0.06);
      vec2 q = vUv - 0.5;
      float v = 1.0 - dot(q, q) * uVignette * 1.6;
      col *= clamp(v, 0.0, 1.0);
      col += (h(vUv * 1000.0) - 0.5) * uGrain * (0.4 + l);
      col = mix(col, uFadeColor, uFade);
      gl_FragColor = vec4(col, c.a);
    }`,
};

export function createPost(renderer, scene, camera, quality) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.msaa });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.75, 0.55, 0.82);
  composer.addPass(bloom);
  const tiltH = new ShaderPass(TiltShader); tiltH.uniforms.uDir.value.set(1, 0);
  const tiltV = new ShaderPass(TiltShader); tiltV.uniforms.uDir.value.set(0, 1);
  composer.addPass(tiltH); composer.addPass(tiltV);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const api = {
    composer, bloom, grade, tiltH, tiltV, renderPass,
    setQuality(q) {
      bloom.enabled = q.bloom;
      tiltH.enabled = tiltV.enabled = q.tilt;
    },
    setTilt(amount, focus = 0.52, band = 0.18) {
      for (const p of [tiltH, tiltV]) { p.uniforms.uAmount.value = amount; p.uniforms.uFocus.value = focus; p.uniforms.uBand.value = band; }
    },
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
    setCamera(cam) { renderPass.camera = cam; },
    render(dt) { grade.uniforms.uTime.value = (grade.uniforms.uTime.value + dt) % 100; composer.render(dt); },
  };
  api.setQuality(quality);
  return api;
}
