// 날씨: 비·눈·꽃잎·모래먼지. 카메라 둘레의 상자 안을 맴도는 알갱이를 한 번에 그린다 (자리는 셰이더가 셈한다).
// 보기만 하는 연출이다. 게임 규칙은 건드리지 않는다. 개수는 quality.json의 weatherMax.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

const BOX = [46, 18, 60]; // 길이 방향은 300의 약수여야 되감을 때 튀지 않는다

const VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uClock;
uniform vec3 uFlow;  // 초당 움직임 (옆, 위아래, 앞뒤)
uniform float uSpeed; // 차 속도: 빗줄기가 기울어 보인다
uniform float uScale;
uniform float uSize;
varying float vFade;
varying float vTurn;
void main() {
  vec3 box = vec3(${BOX.map((x) => x.toFixed(1)).join(', ')});
  vec3 center = cameraPosition + vec3(0.0, 1.0, -box.z * 0.42);
  vec3 p = aSeed.xyz * box + uFlow * uClock * (0.7 + 0.6 * aSeed.w);
  #ifdef FLUTTER
    p.x += sin(uClock * (1.5 + aSeed.w * 2.0) + aSeed.x * 40.0) * 0.6;
  #endif
  p = mod(p - center + box * 0.5, box) + center - box * 0.5;
  #ifdef STREAK
    p += position.y * (uFlow + vec3(0.0, 0.0, uSpeed)) * 0.016; // 떨어지는 방향으로 늘인 줄
  #endif
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.1);
  vFade = smoothstep(1.5, 5.0, d) * smoothstep(box.z * 0.9, box.z * 0.45, d) * step(0.02, p.y);
  vTurn = uClock * (2.0 + aSeed.w * 4.0) + aSeed.y * 6.28;
  gl_PointSize = clamp(uSize * uScale / d, 1.6, 26.0);
}
`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
varying float vTurn;
void main() {
  float a = uOpacity * vFade;
  #ifndef STREAK
    vec2 p = gl_PointCoord - 0.5;
    #ifdef FLUTTER
      p = mat2(cos(vTurn), -sin(vTurn), sin(vTurn), cos(vTurn)) * p;
      p.y *= 1.5 + 1.2 * abs(sin(vTurn * 0.7)); // 뒤집히며 떨어지는 잎
    #endif
    a *= smoothstep(0.5, 0.32, length(p));
  #endif
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

// cfg: 분위기의 weather { kind: rain|snow|petal|dust, color, opacity, fall, wind, size(m), density }. 없으면 아무것도 그리지 않는다
export function createWeather({ scene, cfg, capacity, tunnelStart }) {
  if (!cfg) return { object: new THREE.Group(), setMax() {}, setViewportHeight() {}, update() {} };
  const rnd = mulberry32(31);
  const rain = cfg.kind === 'rain';
  const n = Math.ceil(capacity * cfg.density);
  const per = rain ? 2 : 1;
  const seed = new Float32Array(n * per * 4);
  const pos = new Float32Array(n * per * 3);
  for (let i = 0; i < n; i++) {
    const s = [rnd(), rnd(), rnd(), rnd()];
    for (let k = 0; k < per; k++) {
      seed.set(s, (i * per + k) * 4);
      pos[(i * per + k) * 3 + 1] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { ...(rain ? { STREAK: 1 } : {}), ...(cfg.kind === 'petal' ? { FLUTTER: 1 } : {}) },
    uniforms: {
      uClock: { value: 0 },
      uFlow: { value: new THREE.Vector3(cfg.wind, -cfg.fall, 0) },
      uSpeed: { value: 0 },
      uScale: { value: 600 },
      uSize: { value: cfg.size },
      uColor: { value: new THREE.Color(...cfg.color) },
      uOpacity: { value: cfg.opacity },
    },
    transparent: true,
    depthWrite: false,
  });
  const object = rain ? new THREE.LineSegments(geo, mat) : new THREE.Points(geo, mat);
  object.frustumCulled = false;
  object.renderOrder = 7;
  scene.add(object);
  return {
    object,
    setMax: (max) => geo.setDrawRange(0, Math.ceil(max * cfg.density) * per),
    setViewportHeight: (px) => (mat.uniforms.uScale.value = px),
    // clock: 게임 안의 시간 (슬로모션이면 느리게 내린다)
    update(clock, speed, distance) {
      mat.uniforms.uClock.value = clock;
      mat.uniforms.uSpeed.value = speed;
      const k = Math.max(0, Math.min(1, (tunnelStart - 4 - distance) / 30)); // 터널에 들어서면 그친다
      mat.uniforms.uOpacity.value = cfg.opacity * k;
      object.visible = k > 0;
    },
  };
}
