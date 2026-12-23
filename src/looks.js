// 코스마다 다른 분위기: 하늘·안개·빛·색보정 값을 셰이더 조각(ShaderChunk)으로 만든다.
// 재질을 하나라도 만들기 전에 setLook()을 한 번 부른다. 색은 선형 값이다.
import * as THREE from 'three';

export const LOOKS = {
  city: {
    horizon: [0.98, 0.76, 0.43],
    mid: [0.64, 0.55, 0.40],
    zenith: [0.27, 0.32, 0.36],
    below: [0.10, 0.07, 0.06],
    glowWide: [0.30, 0.186, 0.078], // 해 둘레의 넓은 빛무리
    glowNear: [0.70, 0.532, 0.294],
    disc: [12.0, 10.32, 7.44],
    fogCap: [1.02, 0.76, 0.43],
    ambLow: [0.38, 0.35, 0.30], // 아래를 보는 면과 위를 보는 면이 받는 하늘빛
    ambHigh: [0.74, 0.68, 0.57],
    roadAmb: [0.52, 0.48, 0.42],
    sun: [2.6, 1.55, 0.7],
    gradeLow: [0.97, 0.99, 1.05], // 색보정: 어두운 곳, 밝은 곳, 그림자에 더하는 색
    gradeHigh: [1.05, 1.0, 0.88],
    gradeShadow: [0.020, 0.012, 0.0],
    carSun: [1.0, 0.78, 0.52],
    carSky: [0xa8a494, 0x3a3226, 0.9],
    spray: [1.05, 0.82, 0.6], // 역광을 받아 빛나는 물보라
    dust: [0.42, 0.33, 0.25],
    wall: { tint: [0.2, 0.15, 0.115], back: [0.11, 0.075, 0.05] },
  },
  mountain: {
    mountain: true,
    lamps: [0, 0, 0], // 가로등이 없다
    horizon: [0.60, 0.50, 0.52],
    mid: [0.27, 0.34, 0.46],
    zenith: [0.075, 0.12, 0.21],
    below: [0.03, 0.04, 0.06],
    glowWide: [0.17, 0.085, 0.065],
    glowNear: [0.22, 0.12, 0.085],
    disc: [3.0, 2.1, 1.6],
    fog: [0.235, 0.245, 0.31], // 안개색을 따로 정한다: 먼 산이 하늘보다 어두운 푸른 실루엣으로 남게
    fogCap: [0.55, 0.40, 0.38],
    ambLow: [0.30, 0.34, 0.42],
    ambHigh: [0.60, 0.69, 0.84],
    roadAmb: [0.40, 0.45, 0.54],
    sun: [1.55, 0.95, 0.78],
    gradeLow: [0.95, 0.99, 1.07],
    gradeHigh: [1.04, 1.0, 0.95],
    gradeShadow: [0.004, 0.008, 0.016],
    carSun: [1.0, 0.86, 0.78],
    carSky: [0x9fb2cc, 0x2a2e36, 1.0],
    spray: [0.62, 0.64, 0.72],
    dust: [0.27, 0.25, 0.25],
    wall: { tint: [0.115, 0.10, 0.105], back: [0.06, 0.05, 0.055] },
  },
};

const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function setLook(name) {
  const k = LOOKS[name];
  // 안개색 = 지평선 바로 위(높이 0.035)의 하늘색. 높이가 고정이라 미리 셈해 둔다
  const m = ss(0, 0.42, Math.sqrt(0.035));
  const fog = k.fog || k.horizon.map((h, i) => h + (k.mid[i] - h) * m);
  THREE.ShaderChunk.faultline_sky = /* glsl */ `
#define LOOK_${name.toUpperCase()}
const vec3 AMB_LOW = ${v3(k.ambLow)};
const vec3 AMB_HIGH = ${v3(k.ambHigh)};
const vec3 ROAD_AMB = ${v3(k.roadAmb)};
uniform vec3 uSunDir;
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  float t = pow(h, 0.5);
  vec3 c = mix(${v3(k.horizon)}, ${v3(k.mid)}, smoothstep(0.0, 0.42, t));
  c = mix(c, ${v3(k.zenith)}, smoothstep(0.32, 1.0, t));
  float sd = max(dot(d, uSunDir), 0.0);
  c += ${v3(k.glowWide)} * pow(sd, 5.0);
  c += ${v3(k.glowNear)} * pow(sd, 48.0);
  c += ${v3(k.disc)} * smoothstep(0.99925, 0.99975, sd);
  c = mix(c, ${v3(k.below)}, smoothstep(0.0, -0.12, d.y));
  return c;
}
// d 방향의 안개색 (수평에 가까운 방향)
vec3 fogColor(vec3 d) {
  float sd = max(dot(d, uSunDir), 0.0);
  float sd2 = sd * sd;
  float sd4 = sd2 * sd2;
  return min(${v3(fog)} + ${v3(k.glowWide)} * sd4 * sd + ${v3(k.glowNear)} * pow(sd, 48.0), ${v3(k.fogCap)});
}
`;
  // 거리 안개. 해 쪽을 볼수록 밝아진다
  THREE.ShaderChunk.faultline_fog = /* glsl */ `
uniform float uFogDensity;
vec3 applyFog(vec3 col, vec3 viewDir, float dist) {
  float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  return mix(col, fogColor(normalize(vec3(viewDir.x, 0.035, viewDir.z))), f);
}
`;
  THREE.ShaderChunk.faultline_grade = /* glsl */ `
const vec3 GRADE_LOW = ${v3(k.gradeLow)};
const vec3 GRADE_HIGH = ${v3(k.gradeHigh)};
const vec3 GRADE_SHADOW = ${v3(k.gradeShadow)};
`;
  return k;
}
setLook('city');
