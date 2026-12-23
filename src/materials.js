// 공용 재질: 단색 소품(prop)과 스스로 빛나는 것(emit). 둘 다 커브 휨·안개·끊긴 도로 잘라내기를 지원한다.
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL } from './shared.js';

const PROP_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vTint;
${BEND_GLSL}
void main() {
  vTint = vec3(1.0);
  #ifdef USE_INSTANCING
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
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vTint;
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}
void main() {
  if (courseHidden(vWorld.z)) discard;
  vec3 N = normalize(vN);
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  vec3 light = vec3(0.42, 0.37, 0.46) + uSunColor * max(dot(N, uSunDir), 0.0);
  vec3 col = uColor * vTint * light;
  // 젖은 표면 느낌: 비스듬히 볼수록 하늘이 비친다
  float F = uGloss * pow(1.0 - max(dot(N, -V), 0.0), 4.0);
  vec3 R = reflect(V, N);
  R.y = abs(R.y);
  col = mix(col, min(skyColor(R), vec3(1.3)), F); // 해 원반이 그대로 비치지 않게 밝기를 누른다
  col = applyFog(col, V, dist);
  gl_FragColor = vec4(col, 1.0);
}
`;

const EMIT_VERT = /* glsl */ `
uniform vec3 uColor;
varying vec3 vPos;
varying vec3 vCol;
varying float vZ;
${BEND_GLSL}
void main() {
  vCol = uColor;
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
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}
void main() {
  if (courseHidden(vZ)) discard;
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  #ifdef ADDITIVE
    float f = exp(-pow(dist * uFogDensity, 2.0));
    gl_FragColor = vec4(vCol * f * uOpacity, 1.0);
  #else
    gl_FragColor = vec4(applyFog(vCol, toP / dist, dist), uOpacity);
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

// options: { show, hide, side, offset(노면에 붙는 판의 깜빡임 방지) }
export function propMaterial(shared, color, gloss = 0, options = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: PROP_VERT,
    fragmentShader: PROP_FRAG,
    side: options.side ?? THREE.FrontSide,
    polygonOffset: !!options.offset,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      ...rangeUniforms(shared, options),
      uSunColor: shared.uSunColor,
      uColor: { value: new THREE.Color(color) },
      uGloss: { value: gloss },
    },
  });
}

// color: THREE.Color (1보다 큰 값 = 빛 번짐 대상). options: { additive, opacity, side, show, hide, offset }
export function emitMaterial(shared, color, options = {}) {
  const additive = !!options.additive;
  return new THREE.ShaderMaterial({
    vertexShader: EMIT_VERT,
    fragmentShader: EMIT_FRAG,
    defines: additive ? { ADDITIVE: 1 } : {},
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
    },
  });
}
