// 공용 재질: 단색 소품(prop)과 스스로 빛나는 것(emit). 둘 다 커브 휨·안개·끊긴 도로 잘라내기를 지원한다.
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL } from './shared.js';

const PROP_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vTint;
varying float vRoot;
${BEND_GLSL}
void main() {
  vTint = vec3(1.0);
  vRoot = position.y; // 밑동에서의 높이
  #ifdef USE_INSTANCING
    vRoot *= length(instanceMatrix[1].xyz);
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
  #else
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = mat3(modelMatrix) * normal;
  #endif
  vWorld = wp.xyz;
  vPos = bendPos(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}
`;
const PROP_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uSunColor;
uniform float uGloss;
uniform vec4 uCross;
uniform float uCityEnd;
uniform sampler2D uNoise;
uniform vec3 uFlat;
uniform float uSnow;
uniform vec3 uCap;
uniform vec3 uGlow;
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vTint;
varying float vRoot;
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}
void main() {
  if (courseHidden(vWorld.z)) discard;
  #ifdef CROSSINGS
    float zl = mod(-vWorld.z, 300.0);
    if (uBend.z - vWorld.z < uCityEnd && ((zl > uCross.x && zl < uCross.y) || (zl > uCross.z && zl < uCross.w))) discard;
  #endif
  vec3 N = normalize(vN);
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  #ifdef WATER
    // 잔물결: 멀어질수록 잔잔해 보인다
    vec4 w0 = texture2D(uNoise, vWorld.xz / 30.0);
    vec4 w1 = texture2D(uNoise, vWorld.zx / 7.5);
    N = normalize(vec3((w0.r + w1.g - 1.0) * 0.32, 1.0, (w0.b + w1.r - 1.0) * 0.32));
  #endif
  vec3 Ng = N; // 굴곡을 넣기 전의 면 방향 (눈·풀이 쌓이는 곳은 이것으로 정한다)
  vec3 base = uColor * vTint;
  #ifdef GRAIN
    // 바위·콘크리트: 옆면은 가로로 쌓인 결, 윗면은 얼룩
    vec2 guv = abs(N.y) > 0.75 ? vWorld.xz : vec2(vWorld.z + vWorld.x, vWorld.y * 2.6);
    vec4 g0 = texture2D(uNoise, guv / GRAIN);
    float g1 = g0.r;
    float g2 = texture2D(uNoise, guv / (GRAIN * 0.2)).g;
    float gh = smoothstep(0.25, 0.75, g1 * 0.6 + g2 * 0.4);
    base *= mix(1.0, 0.35 + 1.3 * gh, GRAIN_AMOUNT);
    #ifndef WATER
      // 굴곡: 무늬의 밝은 곳은 솟고 어두운 곳은 파인 것처럼 빛이 닿는다 (텍스처를 더 읽지 않고 화면 기울기로 셈한다)
      vec3 dpx = dFdx(vWorld);
      vec3 dpy = dFdy(vWorld);
      vec3 r1 = cross(dpy, N);
      vec3 r2 = cross(N, dpx);
      float det = dot(dpx, r1);
      vec2 dh = clamp(vec2(dFdx(gh), dFdy(gh)), -0.35, 0.35);
      float deep = RELIEF.x * GRAIN * 0.02 * GRAIN_AMOUNT * (1.0 - smoothstep(140.0, 420.0, dist));
      N = normalize(abs(det) * N - deep * sign(det) * (dh.x * r1 + dh.y * r2));
    #endif
  #endif
  vec3 light = mix(AMB_LOW, AMB_HIGH, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) + uSunColor * max(dot(N, uSunDir), 0.0);
  #ifdef TERRAIN
    // 산비탈: 가파른 곳은 바위, 완만한 곳은 풀·흙, 높은 곳은 눈
    float rough_ = g0.b - 0.5; // 위에서 읽은 값을 다시 써서 폰의 부담을 줄인다
    float lie = smoothstep(0.62, 0.86, Ng.y + rough_ * 0.5);
    base = mix(base, uFlat * (0.55 + 0.9 * g1), lie);
    base = mix(base, vec3(0.62, 0.68, 0.78), smoothstep(uSnow, uSnow + 22.0, vWorld.y + rough_ * 40.0) * smoothstep(0.35, 0.7, Ng.y));
  #endif
  #ifdef CAPPED
    float lay = Ng.y;
    #ifdef GRAIN
      lay += (g1 * 0.6 + g2 * 0.4 - 0.5) * 1.1; // 얼룩덜룩하게 쌓인다
    #endif
    base = mix(base, uCap, smoothstep(0.32, 0.58, lay)); // 위를 보는 면에 쌓인 눈
  #endif
  vec3 col = base * light;
  #if defined(TERRAIN) && defined(LOOK_SCATTER)
    // 표면 아래 산란: 눈·얼음은 빛이 속으로 스며들었다가 나온다. 해를 등진 비탈도 어둡게 죽지 않고 은은하게 밝고,
    // 해 쪽을 바라보면 속이 비쳐 보인다
    float sun_ = dot(N, uSunDir);
    float wrap = clamp((sun_ + SCATTER.a) / (1.0 + SCATTER.a), 0.0, 1.0) - max(sun_, 0.0);
    float through = pow(max(dot(V, uSunDir), 0.0), 3.0) * (1.0 - max(sun_, 0.0));
    col += base * uSunColor * SCATTER.rgb * (wrap + SCATTER_THROUGH * through);
  #endif
  #ifdef ROOTED
    col *= mix(RELIEF.w, 1.0, smoothstep(0.0, ROOTED, vRoot)); // 땅에 닿는 밑동은 어둡다
  #endif
  #ifdef LEAFY
    // 잎: 해 쪽을 바라보면 빛이 비쳐 든다
    col += base * uSunColor * RELIEF.z * pow(max(dot(V, uSunDir), 0.0), 2.0) * (1.0 - 0.7 * max(dot(N, uSunDir), 0.0));
  #endif
  #ifdef RIM
    // 해를 등진 가장자리가 빛난다
    col += (base + 0.06) * uSunColor * RELIEF.y * pow(1.0 - max(dot(N, -V), 0.0), 3.0) * (0.25 + 0.75 * pow(max(dot(V, uSunDir), 0.0), 2.0));
  #endif
  #ifdef GLOWS
    col += uGlow * (0.35 + 0.65 * pow(1.0 - abs(dot(N, V)), 2.0)); // 속에서 비치는 빛
  #endif
  #ifdef LAVA
    // 식어 굳은 바위 사이로 갈라져 보이는 용암. 길에서 4m 안에는 없다 (장애물과 헷갈리지 않게)
    float vein = 1.0 - smoothstep(0.0, 0.045, abs(g1 * 0.75 + g2 * 0.25 - 0.5));
    float pool = smoothstep(0.60, 0.66, g1 * 0.8 + g2 * 0.2);
    float heat = max(vein * 0.8, pool) * smoothstep(0.55, 0.85, Ng.y);
    #if LAVA == 1
      heat *= smoothstep(3.0, 6.5, abs(vWorld.x) - 7.0);
    #else
      heat = 0.35 + 0.65 * max(heat, smoothstep(0.35, 0.6, g1)); // 용암 강
    #endif
    col += vec3(3.4, 0.62, 0.07) * heat * (0.45 + 0.9 * g2);
  #endif
  // 젖은 표면 느낌: 비스듬히 볼수록 하늘이 비친다
  float F = uGloss * pow(1.0 - max(dot(N, -V), 0.0), 4.0);
  vec3 R = reflect(V, N);
  R.y = abs(R.y);
  col = mix(col, min(skyColor(R), vec3(1.3)), F); // 해 원반이 그대로 비치지 않게 밝기를 누른다
  #ifdef WATER
    col += min(uSunColor, vec3(1.6)) * pow(max(dot(R, uSunDir), 0.0), 90.0) * 1.8; // 부서지는 햇빛·달빛
  #endif
  col = applyFog(col, V, dist);
  gl_FragColor = vec4(col, 1.0);
}
`;

const EMIT_VERT = /* glsl */ `
uniform vec3 uColor;
varying vec3 vPos;
varying vec3 vCol;
varying float vZ;
varying vec2 vUv2;
#ifdef BEAM
varying vec3 vN;
#endif
${BEND_GLSL}
void main() {
  vUv2 = uv;
  vCol = uColor;
  #ifdef BEAM
    #ifdef USE_INSTANCING
      vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
    #else
      vN = mat3(modelMatrix) * normal;
    #endif
  #endif
  #ifdef USE_INSTANCING
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    #ifdef USE_INSTANCING_COLOR
      vCol *= instanceColor;
    #endif
  #else
    vec4 wp = modelMatrix * vec4(position, 1.0);
  #endif
  vZ = wp.z;
  vPos = bendPos(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}
`;
const EMIT_FRAG = /* glsl */ `
uniform float uOpacity;
varying vec3 vPos;
varying vec3 vCol;
varying float vZ;
varying vec2 vUv2;
#ifdef BEAM
varying vec3 vN;
#endif
uniform sampler2D uMap;
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}
void main() {
  if (courseHidden(vZ)) discard;
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 tint = vCol;
  #ifdef HAS_MAP
    tint *= texture2D(uMap, vUv2).rgb;
  #endif
  #ifdef BEAM
    // 빛줄기: 스치듯 보이는 가장자리와, 빛에서 먼 끝으로 갈수록 옅다 (uv.y 1 = 빛이 나오는 곳)
    tint *= pow(abs(dot(normalize(vN), toP / dist)), BEAM) * vUv2.y * vUv2.y;
  #endif
  #ifdef ADDITIVE
    float f = exp(-pow(dist * uFogDensity, 2.0));
    gl_FragColor = vec4(tint * f * uOpacity, 1.0);
  #else
    gl_FragColor = vec4(applyFog(tint, toP / dist, dist), uOpacity);
  #endif
}
`;

const FAR = 1e9;
// 거리 범위: show = [from, to] 안에서만 보인다, hide = [from, to] 구간은 잘라낸다 (끊긴 도로 등)
export function rangeUniforms(shared, options = {}) {
  return {
    uBend: shared.uBend,
    uShow: { value: new THREE.Vector2(...(options.show || [-FAR, FAR])) },
    uHide: { value: new THREE.Vector2(...(options.hide || [FAR, FAR])) },
  };
}

// options: { show, hide, side, offset(노면에 붙는 판의 깜빡임 방지), rim(테두리 빛), leaf(잎을 비치는 빛), rooted(밑동 그늘이 걷히는 높이 m), grain, terrain: { flat(완만한 곳의 색), snow(눈이 시작되는 높이) }, lava(1 = 길가 벌판, 2 = 강), water(잔물결), cap(위에 쌓인 눈의 색), glow([r, g, b] 속에서 비치는 빛) }
export function propMaterial(shared, color, gloss = 0, options = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: PROP_VERT,
    fragmentShader: PROP_FRAG,
    defines: { ...(options.crossings ? { CROSSINGS: 1 } : {}), ...(options.grain ? { GRAIN: options.grain.toFixed(1), GRAIN_AMOUNT: (options.grainAmount ?? 1).toFixed(2) } : {}), ...(options.terrain ? { TERRAIN: 1 } : {}), ...(options.lava ? { LAVA: options.lava } : {}), ...(options.water ? { WATER: 1 } : {}), ...(options.cap !== undefined ? { CAPPED: 1 } : {}), ...(options.glow ? { GLOWS: 1 } : {}), ...(options.rim ? { RIM: 1 } : {}), ...(options.leaf ? { LEAFY: 1 } : {}), ...(options.rooted ? { ROOTED: options.rooted.toFixed(2) } : {}) }, // 무늬 한 번이 되풀이되는 길이(m), 300의 약수
    side: options.side ?? THREE.FrontSide,
    polygonOffset: !!options.offset,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      ...rangeUniforms(shared, options),
      uSunColor: shared.uSunColor,
      uNoise: shared.uNoise,
      uColor: { value: new THREE.Color(color) },
      uGloss: { value: gloss },
      uCross: { value: new THREE.Vector4(...(options.crossings || []).flat()) },
      uCityEnd: { value: options.cityEnd ?? FAR },
      uFlat: { value: new THREE.Color(options.terrain?.flat ?? 0) },
      uSnow: { value: options.terrain?.snow ?? FAR },
      uCap: { value: new THREE.Color(options.cap ?? 0) },
      uGlow: { value: new THREE.Color(...(options.glow ?? [0, 0, 0])) },
    },
  });
}

// color: THREE.Color (1보다 큰 값 = 빛 번짐 대상). options: { additive, opacity, side, show, hide, offset, beam(빛줄기: 가장자리가 옅어지는 정도) }
export function emitMaterial(shared, color, options = {}) {
  const additive = !!options.additive;
  return new THREE.ShaderMaterial({
    vertexShader: EMIT_VERT,
    fragmentShader: EMIT_FRAG,
    defines: { ...(additive ? { ADDITIVE: 1 } : {}), ...(options.map ? { HAS_MAP: 1 } : {}), ...(options.beam ? { BEAM: options.beam.toFixed(2) } : {}) },
    side: options.side ?? THREE.FrontSide,
    transparent: additive || options.opacity !== undefined,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !additive && options.opacity === undefined,
    polygonOffset: !!options.offset,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      ...rangeUniforms(shared, options),
      uColor: { value: color.clone() },
      uOpacity: { value: options.opacity ?? 1 },
      uMap: { value: options.map ?? null },
    },
  });
}
