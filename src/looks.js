// 코스마다 다른 분위기: 하늘·안개·빛·색보정 값(palettes.js)을 셰이더 조각(ShaderChunk)으로 만든다.
// 재질을 하나라도 만들기 전에 setLook()을 한 번 부른다.
import * as THREE from 'three';
import { DEFAULTS, LOOKS } from './palettes.js';

const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function setLook(name) {
  if (!LOOKS[name]) throw new Error(`분위기 ${name} 없음`);
  const k = { ...DEFAULTS, ...LOOKS[name] };
  k.view = { ...DEFAULTS.view, ...k.view };
  k.relief = { ...DEFAULTS.relief, ...k.relief };
  // 안개색 = 지평선 바로 위(높이 0.035)의 하늘색. 높이가 고정이라 미리 셈해 둔다
  const m = ss(0, 0.42, Math.sqrt(0.035));
  const fog = k.fog || k.horizon.map((h, i) => h + (k.mid[i] - h) * m);
  THREE.ShaderChunk.faultline_sky = /* glsl */ `
${[k.wild && 'LOOK_WILD', k.neon && 'LOOK_NEON', k.drift && 'LOOK_DRIFT', k.scatter && 'LOOK_SCATTER', `HILLS_${k.hills.shape}`, ...k.sky.map((x) => `SKY_${x}`)].filter(Boolean).map((x) => `#define ${x}`).join('\n')}
const vec3 SLOPE_COLOR = ${v3(k.slope)};
const vec3 CITY_LOW = ${v3(k.city.low)};
const vec3 CITY_HIGH = ${v3(k.city.high)};
const vec3 CITY_KEY = ${v3(k.city.key)};
const vec3 CITY_BOUNCE = ${v3(k.city.bounce)};
const vec3 WALL_SUN = ${v3(k.city.wallSun)};
const vec3 WALL_SHADE = ${v3(k.city.wallShade)};
const float LIT_FROM = ${k.city.lit.toFixed(3)};
const vec2 SIGN_LIGHT = vec2(${k.city.sign.map((x) => x.toFixed(3)).join(', ')});
const float WET = ${k.wet.toFixed(3)};
const float TIRE = ${k.tireMarks.toFixed(3)};
const vec4 SCATTER = vec4(${[...(k.scatter?.tint || [0, 0, 0]), k.scatter?.wrap || 0].map((x) => x.toFixed(3)).join(', ')});
const float SCATTER_THROUGH = ${(k.scatter?.through || 0).toFixed(3)};
const vec2 SHADE = vec2(${k.shade.map((x) => x.toFixed(3)).join(', ')});
const vec4 RELIEF = vec4(${[k.relief.bump, k.relief.rim, k.relief.leaf, k.relief.contact].map((x) => x.toFixed(3)).join(', ')});
const vec4 DRIFT = vec4(${[...(k.drift?.color || [0, 0, 0]), k.drift?.amount || 0].map((x) => x.toFixed(4)).join(', ')});
const vec3 CLOUD_BACK = ${v3(k.cloud.back)};
const vec3 CLOUD_SUN = ${v3(k.cloud.sun)};
const vec2 CLOUD = vec2(${k.cloud.amount.toFixed(3)}, ${k.cloud.from.toFixed(3)});
const vec3 COAST_FAR = ${v3(k.coast.far)};
const vec3 COAST_NEAR = ${v3(k.coast.near)};
const vec3 HILL_FAR = ${v3(k.hills.far)};
const vec3 HILL_NEAR = ${v3(k.hills.near)};
const float HILL_HIGH = ${k.hills.high.toFixed(3)};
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
  c += ${v3(k.disc)} * smoothstep(${k.discAt.map((x) => x.toFixed(5)).join(', ')}, sd);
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
