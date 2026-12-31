// 물보라: 바퀴 뒤에서 튀는 물방울과 물안개. 화질에 따라 최대 개수만 바뀐다.
import * as THREE from 'three';
import { BEND_GLSL } from './shared.js';

const VERT = /* glsl */ `
attribute float aAge;   // 0 → 1 (1이면 사라짐)
attribute float aSize;
uniform float uScale;
varying float vAge;
varying float vFade;
${BEND_GLSL}
void main() {
  vec4 mv = viewMatrix * vec4(bendPos(position), 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.1);
  gl_PointSize = aAge >= 1.0 ? 0.0 : min(aSize * (1.0 + aAge * 3.5) * uScale / d, 160.0);
  vAge = aAge;
  vFade = smoothstep(1.2, 4.5, d); // 카메라 바로 앞에서는 옅게
}
`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAge;
varying float vFade;
void main() {
  if (vAge >= 1.0) discard;
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  float a = pow(max(0.0, 1.0 - r), 1.6) * pow(1.0 - vAge, 1.4) * smoothstep(0.0, 0.06, vAge) * uOpacity * vFade;
  gl_FragColor = vec4(uColor, a);
}
`;

export function createSpray(scene, capacity, shared, color) {
  const pos = new Float32Array(capacity * 3);
  const age = new Float32Array(capacity).fill(1);
  const size = new Float32Array(capacity);
  const vel = new Float32Array(capacity * 3);
  const life = new Float32Array(capacity).fill(1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAge', new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uScale: { value: 600 },
      uBend: shared.uBend,
      uShow: { value: new THREE.Vector2(-1e9, 1e9) },
      uHide: { value: new THREE.Vector2(1e9, 1e9) },
      uColor: { value: new THREE.Color(...color) },
      uOpacity: { value: 0.3 },
    },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);

  let max = capacity;
  let cursor = 0;
  let carry = 0;

  function emit(x, y, z, vx, vy, vz, s, lifeSec) {
    const i = cursor;
    cursor = (cursor + 1) % max;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    vel[i * 3] = vx;
    vel[i * 3 + 1] = vy;
    vel[i * 3 + 2] = vz;
    size[i] = s;
    age[i] = 0;
    life[i] = lifeSec;
  }

  return {
    points,
    material: mat,
    get max() {
      return max;
    },
    setMax(n) {
      max = Math.min(capacity, n);
      cursor = 0;
      age.fill(1);
      geo.setDrawRange(0, max);
      mat.uniforms.uOpacity.value = max > 1500 ? 0.09 : 0.26; // 개수가 적으면 알갱이를 진하게
    },
    setViewportHeight(px) {
      mat.uniforms.uScale.value = px;
    },
    shiftZ(dz) {
      for (let i = 0; i < max; i++) pos[i * 3 + 2] += dz;
    },
    clear() {
      age.fill(1);
    },
    // wheels: [{x, z, amount}] (세계 좌표), carSpeed m/s, lateralVel m/s
    // share: 전체 입자 가운데 이 차가 쓰는 몫, grow: 알갱이 크기 배수 (몫이 적은 차는 알갱이를 키워야 보인다). 내 차는 다른 차들이 쓰고 남은 몫(1 - 합)을 넘겨받는다
    update(dt, wheels, carSpeed, lateralVel, share = 1, grow = 1) {
      const avgLife = 0.75;
      const speedRatio = Math.min(1, carSpeed / 80);
      // 속도가 붙을수록 많이. 최대 개수를 넘지 않게 초당 방출량을 정한다
      const rate = (max / avgLife) * share * Math.min(1, Math.max(0, speedRatio - 0.08) * 1.25);
      carry += rate * dt;
      let count = Math.floor(carry);
      carry -= count;
      const total = wheels.reduce((s, w) => s + w.amount, 0) || 1;
      while (count-- > 0) {
        let pick = Math.random() * total;
        let w = wheels[0];
        for (const c of wheels) {
          pick -= c.amount;
          if (pick <= 0) {
            w = c;
            break;
          }
        }
        const mist = Math.random() < 0.35;
        const keep = mist ? 0.8 + Math.random() * 0.12 : 0.62 + Math.random() * 0.26; // 차 속도를 얼마나 따라가나
        const spread = (Math.random() - 0.5) * (mist ? 5 : 2.6);
        // 이번 프레임 동안 바퀴가 지나온 자리에 고르게 뿌린다. 현재 자리에만 뿌리면 fps가 낮을 때 물보라가 차보다 앞에 생겨 길을 가린다.
        const u = Math.random();
        emit(
          w.x + (Math.random() - 0.5) * 0.3,
          0.05 + Math.random() * 0.1,
          w.z + Math.random() * 0.4 + carSpeed * dt * (u + keep * (1 - u)),
          spread + lateralVel * 0.6 + (w.push || 0),
          (mist ? 0.8 : 1.6) + Math.random() * (2.2 + speedRatio * 3.0),
          -carSpeed * keep,
          (mist ? 0.4 + Math.random() * 0.3 : 0.1 + Math.random() * 0.14) * grow,
          avgLife * (0.6 + Math.random() * 0.8),
        );
      }
      for (let i = 0; i < max; i++) {
        if (age[i] >= 1) continue;
        age[i] += dt / life[i];
        if (age[i] >= 1) {
          age[i] = 1;
          continue;
        }
        const j = i * 3;
        vel[j + 1] -= 6.5 * dt;
        const drag = 1 - Math.min(1, dt * 1.6);
        vel[j] *= drag;
        pos[j] += vel[j] * dt;
        pos[j + 1] += vel[j + 1] * dt;
        pos[j + 2] += vel[j + 2] * dt;
        if (pos[j + 1] < 0.02) {
          pos[j + 1] = 0.02;
          vel[j + 1] = 0;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aAge.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
    },
  };
}
