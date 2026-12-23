// 노면의 구덩이·균열·폭발 자국: 판 하나 위에서 시선을 따라 내려가며 실제로 파인 것처럼 그린다 (모델·텍스처 파일 없음).
// 구멍의 가장자리는 충돌 크기에서 0.35m 넘게 벗어나지 않는다 → 보이는 대로 피하면 된다.
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL } from './shared.js';
import { rangeUniforms } from './materials.js';

const VERT = /* glsl */ `
varying vec2 vP;
varying vec3 vPos;
varying float vZ;
${BEND_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = position.xz;
  vZ = wp.z;
  vPos = bendPos(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform vec2 uHalf;
uniform float uDepth;
uniform float uSeed;
uniform float uGlow;
uniform vec3 uFloor;
varying vec2 vP;
varying vec3 vPos;
varying float vZ;
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}
// 구멍 안쪽이면 음수. 톱니처럼 깨진 가장자리
float edge(vec2 p) {
  vec2 q = abs(p) - uHalf;
  float box = max(q.x, q.y) + 0.25 * smoothstep(-0.9, 0.0, min(q.x, q.y)); // 모서리는 둥글게
  float n = texture2D(uNoise, p / 5.0 + uSeed).r * 0.65 + texture2D(uNoise, p / 1.7 + uSeed).g * 0.35;
  return box + (n - 0.5) * 0.9;
}
void main() {
  if (courseHidden(vZ)) discard;
  float d = edge(vP);
  if (d > 0.35) discard;
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  vec4 n = texture2D(uNoise, vP / 1.3 + uSeed);
  vec3 col;
  if (d > 0.0) {
    // 깨진 아스팔트 테두리
    col = vec3(0.16, 0.145, 0.12) * (0.5 + n.r);
  } else {
    // 시선을 따라 내려가며 벽에 닿는 곳을 찾는다. 닿지 않으면 바닥
    vec2 slide = V.xz / max(-V.y, 0.04);
    float hit = 1.0;
    float t0 = 0.0;
    float e0 = d;
    for (int i = 1; i <= 8; i++) {
      float t = float(i) / 8.0;
      t *= t;
      float e = edge(vP + slide * t * uDepth);
      if (e > 0.0) { hit = mix(t0, t, e0 / (e0 - e)); break; }
      t0 = t;
      e0 = e;
    }
    vec2 at = vP + slide * hit * uDepth;
    float deep = hit * uDepth;
    if (hit < 1.0) {
      float grain = texture2D(uNoise, vec2((at.x + at.y) / 4.0, deep / 1.5) + uSeed).r;
      vec3 rock = deep < 0.28 ? vec3(0.075, 0.068, 0.058) : deep < 0.5 ? vec3(0.17, 0.15, 0.12) : vec3(0.13, 0.085, 0.05);
      col = rock * (0.45 + 1.1 * grain) * mix(1.0, 0.08, smoothstep(0.15, 1.6, deep));
    } else col = uFloor * (0.5 + texture2D(uNoise, at / 3.0).r);
  }
  // 위험 표시: 가장자리를 따라 붉게 달아오른 선 (멀리서도 가늘어지지 않게 거리만큼 넓힌다)
  float w = 0.09 + dist * 0.004;
  col += vec3(2.8, 0.62, 0.12) * uGlow * exp(-d * d / (w * w)) * (0.55 + 0.9 * n.g);
  col = mix(col, applyFog(col, V, dist), 0.35); // 멀리서도 검게 보여 미리 피할 수 있게 안개를 덜 먹인다
  gl_FragColor = vec4(col, 1.0);
}
`;

const KIND = {
  hole: { depth: 6, glow: 1, floor: [0.012, 0.022, 0.028] },
  crack: { depth: 1.6, glow: 1.25, floor: [0.16, 0.035, 0.01] },
  scorch: { depth: 0.45, glow: 0.35, floor: [0.02, 0.017, 0.014] },
};

// halfW, halfL: 충돌 크기의 절반(m)
export function hazardMesh(shared, kind, halfW, halfL, seed) {
  const k = KIND[kind];
  const geo = new THREE.PlaneGeometry(halfW * 2 + 1.2, halfL * 2 + 1.2).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      ...rangeUniforms(shared),
      uNoise: shared.uNoise,
      uHalf: { value: new THREE.Vector2(halfW, halfL) },
      uDepth: { value: k.depth },
      uGlow: { value: k.glow },
      uFloor: { value: new THREE.Vector3(...k.floor) },
      uSeed: { value: seed },
    },
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.02;
  return m;
}
