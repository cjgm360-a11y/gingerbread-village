import * as THREE from 'three';
import { gingerbreadTexture, shingleTexture, stripeTexture, iceTexture, plazaTexture } from './textures.js';
import { WORLD } from './layout.js';

export const POOL_COUNT = 24;
// Shared warm "light pools": lamp posts, lit doorways and the tree splash warm light
// on nearby snow and walls without the cost of real point lights.
export const poolUniforms = {
  uPools: { value: Array.from({ length: POOL_COUNT }, () => new THREE.Vector4(0, -999, 0, 0.001)) },
  uPoolColor: { value: new THREE.Color(1.0, 0.6, 0.28) },
  uPoolGain: { value: 1.0 },
  uTime: { value: 0 },
};
const POOL_GLSL = /* glsl */`
uniform vec4 uPools[${POOL_COUNT}];
uniform vec3 uPoolColor;
uniform float uPoolGain;
uniform float uTime;
varying vec3 vWPos;
varying vec3 vWNormal;
vec3 poolLight(vec3 p, vec3 n) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${POOL_COUNT}; i++) {
    vec4 L = uPools[i];
    vec3 d = L.xyz - p;
    float r = L.w;
    float f = max(0.0, 1.0 - dot(d, d) / (r * r));
    float lam = 0.35 + 0.65 * max(0.0, dot(n, normalize(d + vec3(0.0, 0.001, 0.0))));
    acc += f * f * lam;
  }
  return acc * uPoolColor * uPoolGain;
}
`;
function injectPools(mat, extra = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, poolUniforms, extra.uniforms || {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;\n${extra.vertexPars || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${extra.vertexMain || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 wp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp = instanceMatrix * wp;\n#endif\n vWPos = (modelMatrix * wp).xyz; vWNormal = normalize(mat3(modelMatrix) * objectNormal); }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${POOL_GLSL}\n${extra.fragmentPars || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${extra.colorMain || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra.emissiveMain || ''}`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * poolLight(vWPos, normalize(vWNormal));\n#include <opaque_fragment>`);
    if (prev) prev(shader, renderer);
  };
  mat.customProgramCacheKey = () => 'pools-' + (extra.key || 'base');
  return mat;
}

export const trailUniforms = {
  uTrail: { value: null },
  uTrailMin: { value: new THREE.Vector2(-WORLD.R, -WORLD.R) },
  uTrailSize: { value: WORLD.R * 2 },
  uTrailGlow: { value: 0 },
  uReveal: { value: new THREE.Vector3(0, 20, 0) },
};

export function createMaterials(env) {
  const gTex = gingerbreadTexture();
  gTex.wrapS = gTex.wrapT = THREE.MirroredRepeatWrapping;
  gTex.repeat.set(0.35, 0.35);
  const shTex = shingleTexture();
  const stripe = stripeTexture();
  const M = {};
  const ginger = (color) => injectPools(new THREE.MeshStandardMaterial({ color, map: gTex, bumpMap: gTex, bumpScale: 2.2, roughness: 0.82 }), { key: 'ginger' });
  M.ginger = [ginger('#c98a52'), ginger('#d69a5e'), ginger('#b4733f')];
  M.gingerDark = ginger('#8f5129');
  M.icing = injectPools(new THREE.MeshStandardMaterial({ color: '#fff9f1', roughness: 0.42, emissive: '#3a3240', emissiveIntensity: 0.35 }), { key: 'icing' });
  M.snow = injectPools(new THREE.MeshStandardMaterial({ color: '#eef3fd', roughness: 0.9, emissive: '#1b2240', emissiveIntensity: 0.5 }), { key: 'snow' });
  const shingle = (color) => {
    const t = shTex.clone(); t.needsUpdate = true; t.repeat.set(0.45, 0.6);
    return injectPools(new THREE.MeshStandardMaterial({ color, map: t, roughness: 0.4, bumpMap: t, bumpScale: 1.5 }), { key: 'shingle' });
  };
  M.roof = { pink: shingle('#f39ab3'), mint: shingle('#8fdcc3'), choc: shingle('#7a4126') };
  const glaze = (color, rough = 0.22) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.0, envMapIntensity: 1.6 });
  M.glaze = { red: glaze('#e0383a'), mint: glaze('#55cfae'), yellow: glaze('#ffc94d'), pink: glaze('#f78fb0'), blue: glaze('#5f9cf5'), purple: glaze('#a77ae6'), white: glaze('#fffaf4', 0.35), green: glaze('#2f8f5b', 0.3), darkgreen: glaze('#1f6b46', 0.35) };
  M.door = { red: injectPools(new THREE.MeshStandardMaterial({ color: '#c8403a', roughness: 0.35 }), { key: 'door' }), mint: injectPools(new THREE.MeshStandardMaterial({ color: '#58bfa2', roughness: 0.35 }), { key: 'door' }) };
  M.stripe = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.3 });
  M.dark = new THREE.MeshStandardMaterial({ color: '#2a1810', roughness: 0.9 });
  M.gold = new THREE.MeshStandardMaterial({ color: '#f1bf55', roughness: 0.28, metalness: 0.75, envMapIntensity: 1.8 });
  M.brass = new THREE.MeshStandardMaterial({ color: '#c99a45', roughness: 0.35, metalness: 0.8, envMapIntensity: 1.5 });
  M.wood = injectPools(new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.8, map: gTex }), { key: 'wood' });
  M.coal = new THREE.MeshStandardMaterial({ color: '#1d1a22', roughness: 0.6 });
  M.carrot = new THREE.MeshStandardMaterial({ color: '#f07a2a', roughness: 0.5 });
  M.pine = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  M.warmGlass = new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb45a', emissiveIntensity: 2.6, roughness: 0.4 });
  M.offGlass = new THREE.MeshStandardMaterial({ color: '#3a3f5c', emissive: '#151a33', emissiveIntensity: 0.6, roughness: 0.3 });
  M.ice = new THREE.MeshStandardMaterial({ map: iceTexture(), roughness: 0.07, metalness: 0.05, envMapIntensity: 1.6 });
  M.plaza = injectPools(new THREE.MeshStandardMaterial({ map: plazaTexture(), roughness: 0.75, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }), { key: 'plaza' });

  // Snow terrain: sparkle, packed road, sled grooves and warm pools.
  M.terrain = injectPools(new THREE.MeshStandardMaterial({ color: '#edf2fc', roughness: 0.93, emissive: '#151d3c', emissiveIntensity: 0.55 }), {
    key: 'terrain',
    uniforms: trailUniforms,
    vertexPars: 'attribute float aRoad; varying float vRoad;',
    vertexMain: 'vRoad = aRoad;',
    fragmentPars: `uniform sampler2D uTrail; uniform vec2 uTrailMin; uniform float uTrailSize; uniform float uTrailGlow; uniform vec3 uReveal; varying float vRoad;
      float h12(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
    colorMain: `
      vec2 tuv = (vWPos.xz - uTrailMin) / uTrailSize;
      vec2 tr = texture2D(uTrail, tuv).rg;
      { float rv = uTrailGlow * smoothstep(uReveal.z, uReveal.z - 12.0, distance(vWPos.xz, uReveal.xy)); tr.g = max(tr.g, clamp(tr.r * 2.6, 0.0, 1.0) * rv); }
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.88, 0.97), vRoad * 0.55);
      diffuseColor.rgb *= 1.0 - tr.r * 0.38;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.62), tr.g * 0.55);`,
    emissiveMain: `
      {
        vec2 cell = floor(vWPos.xz * 5.0);
        float g = h12(cell);
        vec2 f = fract(vWPos.xz * 5.0) - 0.5;
        float dotm = smoothstep(0.28, 0.0, length(f));
        vec3 vd = normalize(cameraPosition - vWPos);
        float tw = step(0.972, g) * pow(max(0.0, sin(uTime * 1.7 + g * 90.0 + (vd.x * 9.0 + vd.z * 7.0))), 14.0);
        float dist = length(cameraPosition - vWPos);
        totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * tw * dotm * (1.0 - tr.r) * smoothstep(45.0, 4.0, dist) * 3.0;
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * tr.g * 0.9;
      }`,
  });
  M.textures = { gTex, stripe };
  return M;
}
