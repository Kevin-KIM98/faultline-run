// 불꽃·연기·먼지·물기둥 입자. 카메라를 보는 네모판을 한 번에 그린다.
// 움직임은 셰이더가 "태어난 시각"으로 계산하므로 생길 때만 값을 올린다 (폰에서도 가볍다).
// 위치는 코스 거리(d)로 저장해서 300m 되감기 때 옮길 필요가 없다.
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL } from './shared.js';

const VERT = /* glsl */ `
attribute vec3 aPos;    // x, y, 코스 거리
attribute vec3 aVel;    // 옆, 위, 앞(코스 방향) m/s
attribute vec4 aLife;   // 태어난 시각, 수명, 처음 크기, 끝 크기
attribute vec4 aLook;   // 종류(0 연기·먼지, 1 불), 진하기, 공기 저항, 위로 뜨는 힘(m/s², -면 떨어짐)
attribute vec4 aColor;  // 색, 난수
uniform float uClock;
varying vec2 vUv;
varying float vAge;
varying vec4 vLook;
varying vec4 vColor;
varying vec4 vFog;
varying float vY;
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}
void main() {
  float t = uClock - aLife.x;
  float age = t / aLife.y;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vUv = position.xy;
  vAge = age;
  vLook = aLook;
  vColor = aColor;
  vFog = vec4(0.0);
  vY = 0.0;
  if (age < 0.0 || age >= 1.0) return;
  float k = aLook.z;
  float s = (1.0 - exp(-k * t)) / k;
  vec3 p = vec3(aPos.x + aVel.x * s, max(aPos.y + aVel.y * s + 0.5 * aLook.w * t * t, 0.05), uBend.z - aPos.z - aVel.z * s);
  float size = mix(aLife.z, aLife.w, sqrt(age));
  float rot = aColor.a * 6.283 + (aColor.a - 0.5) * t * 0.9;
  vec2 c = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * position.xy * size;
  p = bendPos(p);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = max(-mv.z, 0.1);
  mv.xy += c;
  vY = p.y + c.y;
  gl_Position = projectionMatrix * mv;
  // 카메라 바로 앞에서는 옅게 해서 길을 가리지 않는다
  vLook.y *= smoothstep(1.5, 9.0, d);
  vec3 V = normalize(p - cameraPosition);
  vFog = vec4(applyFog(vec3(0.0), V, d), exp(-pow(d * uFogDensity, 2.0)));
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uNoise;
varying vec2 vUv;
varying float vAge;
varying vec4 vLook;
varying vec4 vColor;
varying vec4 vFog;
varying float vY;
void main() {
  float r = length(vUv) * 2.0;
  if (r > 1.0) discard;
  vec2 q = vUv * 0.42 + vec2(vColor.a * 7.3, vColor.a * 3.1);
  float n = texture2D(uNoise, q).r * 0.6 + texture2D(uNoise, q * 2.3 + vAge * 0.12).g * 0.4;
  float body = smoothstep(0.0, 0.5, 1.0 - r + (n - 0.5) * 1.5) * smoothstep(1.0, 0.7, r);
  vec3 col = vColor.rgb * (0.55 + 0.9 * n);
  float glow = 0.0;
  if (vLook.x > 0.5) {
    // 불: 흰 노랑 → 주황 → 검붉은 연기로 식는다
    float heat = clamp((1.0 - vAge * 1.55) * (0.55 + n) + (1.0 - r) * 0.25, 0.0, 1.0);
    vec3 fire = mix(vec3(0.9, 0.10, 0.015), vec3(4.2, 1.35, 0.22), smoothstep(0.1, 0.55, heat));
    fire = mix(fire, vec3(8.0, 5.4, 2.4), smoothstep(0.6, 1.0, heat));
    glow = smoothstep(0.02, 0.3, heat);
    col = mix(vec3(0.075, 0.06, 0.055) * (0.5 + n), fire, glow);
  }
  float a = body * vLook.y * smoothstep(0.0, 0.05, vAge) * pow(1.0 - vAge, 1.2);
  if (vLook.w > -5.0) a *= smoothstep(-0.2, 1.6, vY); // 땅에 닿는 곳이 칼로 자른 듯 보이지 않게
  col = col * vFog.a + vFog.rgb;
  gl_FragColor = vec4(col * a, a * (1.0 - glow * 0.6)); // 불은 더해지고 연기는 가린다
}
`;

export function createVfx({ scene, shared, noiseTex, capacity }) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (n) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(THREE.DynamicDrawUsage);
  const A = { aPos: attr(3), aVel: attr(3), aLife: attr(4), aLook: attr(4), aColor: attr(4) };
  for (const [name, a] of Object.entries(A)) geo.setAttribute(name, a);
  for (let i = 0; i < capacity; i++) A.aLife.setXYZW(i, -1e6, 1, 0, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uClock: { value: 0 },
      uNoise: { value: noiseTex },
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      uBend: shared.uBend,
      uShow: { value: new THREE.Vector2(-1e9, 1e9) },
      uHide: { value: new THREE.Vector2(1e9, 1e9) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);

  let max = capacity;
  let cursor = 0;
  let clock = 0;
  let lastDeath = -1;
  return {
    get clock() {
      return clock;
    },
    // 지금 살아 있는 입자 수 (점검용)
    get alive() {
      let n = 0;
      for (let i = 0; i < max; i++) {
        const t = clock - A.aLife.getX(i);
        if (t >= 0 && t < A.aLife.getY(i)) n++;
      }
      return n;
    },
    setMax(n) {
      max = Math.min(capacity, n);
      cursor = 0;
      geo.instanceCount = max;
      this.clear();
    },
    // p: { x, y, d, vx, vy, vd, life, from, to, fire, opacity, drag, rise, color:[r,g,b], delay }
    spawn(p) {
      const i = cursor;
      cursor = (cursor + 1) % max;
      const birth = clock + (p.delay || 0);
      A.aPos.setXYZ(i, p.x, p.y, p.d);
      A.aVel.setXYZ(i, p.vx || 0, p.vy || 0, p.vd || 0);
      A.aLife.setXYZW(i, birth, p.life, p.from, p.to);
      A.aLook.setXYZW(i, p.fire ? 1 : 0, p.opacity ?? 0.5, p.drag ?? 1.5, p.rise || 0);
      const c = p.color || [0.3, 0.25, 0.2];
      A.aColor.setXYZW(i, c[0], c[1], c[2], Math.random());
      lastDeath = Math.max(lastDeath, birth + p.life);
      for (const a of Object.values(A)) a.needsUpdate = true;
    },
    clear() {
      for (let i = 0; i < capacity; i++) A.aLife.setX(i, -1e6);
      A.aLife.needsUpdate = true;
      lastDeath = -1;
    },
    // dt: 게임 안의 시간 (슬로모션이면 느리게 흐른다)
    advance(dt) {
      clock += dt;
      mat.uniforms.uClock.value = clock;
      mesh.visible = clock < lastDeath;
    },
  };
}
