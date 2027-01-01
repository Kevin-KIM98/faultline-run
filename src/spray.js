// 물보라: 바퀴 뒤에서 튀는 물방울과 물안개. 화질에 따라 최대 개수만 바뀐다.
// 알갱이의 움직임은 sprayMotion.js (three.js 없음), 여기는 그리기.
import * as THREE from 'three';
import { BEND_GLSL } from './shared.js';
import { createSprayMotion } from './sprayMotion.js';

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
  const motion = createSprayMotion(capacity);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(motion.pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAge', new THREE.BufferAttribute(motion.age, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(motion.size, 1).setUsage(THREE.DynamicDrawUsage));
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

  return {
    points,
    material: mat,
    get max() {
      return motion.max;
    },
    setMax(n) {
      motion.setMax(n);
      geo.setDrawRange(0, motion.max);
      mat.uniforms.uOpacity.value = motion.max > 1500 ? 0.09 : 0.26; // 개수가 적으면 알갱이를 진하게
    },
    setViewportHeight(px) {
      mat.uniforms.uScale.value = px;
    },
    shiftZ: motion.shiftZ,
    clear: motion.clear,
    // 차 한 대의 바퀴에서 물보라를 낸다 (내 차, 가까운 경쟁 차마다 한 번씩)
    emitFrom: motion.emitFrom,
    // 알갱이를 움직인다. 한 화면에 한 번만. carSpeed = 내 차 속도
    step(dt, carSpeed) {
      motion.step(dt, carSpeed);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aAge.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
    },
  };
}
