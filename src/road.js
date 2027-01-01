// 젖은 도로. 높음: 장면을 거울처럼 한 번 더 그려 실시간 반사 / 낮음: 하늘 계산식으로 만든 반사
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL } from './shared.js';
import { rangeUniforms } from './materials.js';
import { mergeGeometries } from './mergeGeo.js';

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vPos;
${BEND_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;       // 무늬용 (휘기 전 좌표)
  vPos = bendPos(wp.xyz); // 화면에 보이는 위치
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uRefl;
uniform mat4 uReflVP;
uniform vec3 uSunColor;
uniform float uRoadHalf;
uniform float uLaneW;
uniform float uLampSpacing;
uniform float uLampPhase;
uniform float uLampX;
uniform float uLampH;
uniform vec3 uLampColor;
uniform vec3 uCar;      // 차 위치 (x, 브레이크 세기, z)
uniform sampler2D uRand;
uniform float uFaceX;   // 길가 건물 벽까지의 거리
uniform float uLoop;
uniform float uTunnelStart;
uniform vec2 uCracked; // 노면이 갈라진 거리 범위
uniform vec4 uCross;   // 사거리 두 곳 (구간 안 거리)
uniform float uCityEnd;
uniform sampler2D uSlab;
uniform sampler2D uShade; // 길가 나무·가로등의 그림자 (shade.js가 한 번 그려 둔 그림)
uniform vec4 uShadeAt; // 그림이 바뀌는 거리 셋, 그림 한 칸이 덮는 너비의 절반
varying vec3 vWorld;
varying vec3 vPos;
${SKY_GLSL}
${FOG_GLSL}
${BEND_GLSL}

#ifndef REALTIME_REFL
// 낮음 화질: 실제로 다시 그리지 않고, 반사 방향이 길가 건물 벽에 닿는지 계산해서 흉내 낸다
vec3 canyonReflection(vec3 wp, vec3 R, float rough) {
  vec3 sky = min(skyColor(R), vec3(8.0));
  float side = R.x < 0.0 ? -1.0 : 1.0;
  #ifdef LOOK_WILD
    // 산길: 건물 벽 대신 나무와 비탈의 어두운 윤곽
    float up = R.y / (length(R.xz) + 0.0001);
    float ridge = 0.10 + 0.45 * abs(R.x) + 0.30 * texture2D(uNoise, vec2(mod(wp.z, uLoop) / 30.0 + R.x * 0.4, 0.3 + 0.2 * side)).a;
    return mix(sky, SLOPE_COLOR, smoothstep(ridge, ridge - mix(0.05, 0.25, rough), up) * smoothstep(0.03, 0.22, abs(R.x)));
  #endif
  float t = (uFaceX - wp.x * side) / (abs(R.x) + 0.0001);
  vec3 hit = wp + R * t;
  float zl = mod(hit.z, uLoop);
  float roof = 18.0 + 46.0 * texture2D(uNoise, vec2(zl / 150.0, 0.31 + 0.2 * side)).a;
  float blocked = smoothstep(roof, roof - 3.0, hit.y) * exp(-t * 0.0045);
  vec2 cell = vec2(zl / 2.4, hit.y / 3.4);
  vec2 f = fract(cell);
  vec4 r = texture2D(uRand, (floor(cell) + vec2(side * 9.0, 0.0) + 0.5) / 64.0);
  float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.75) * step(4.6, hit.y);
  vec3 base = side > 0.0 ? WALL_SUN : WALL_SHADE; // 햇빛 드는 쪽과 그늘진 쪽
  vec3 sharp = base * (1.0 - 0.8 * win) + vec3(1.0, 0.70, 0.36) * 0.9 * win * step(LIT_FROM, r.r);
  sharp *= hit.y < 4.0 ? 0.55 : 1.0;
  vec3 soft = base * 0.75;
  return mix(sky, mix(sharp, soft, rough), blocked);
}
vec3 lampStreak(vec3 wp, vec3 R, float side, float kOff) {
  float k = floor((wp.z - uLampPhase) / uLampSpacing) + kOff;
  vec3 L = vec3(side * uLampX, uLampH, k * uLampSpacing + uLampPhase);
  vec3 d = normalize(L - wp);
  return uLampColor * pow(max(dot(R, d), 0.0), 420.0) * 1.6;
}
#endif

void main() {
  vec3 wp = vWorld;
  if (courseHidden(wp.z)) discard; // 끊긴 도로
  float inTunnel = smoothstep(uTunnelStart - 6.0, uTunnelStart + 30.0, uBend.z - wp.z);
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  float ax = abs(wp.x);

  // 모든 무늬는 300m마다 정확히 되풀이되도록 나눗값을 맞췄다
  vec4 nBig = texture2D(uNoise, wp.xz / 75.0);
  vec4 nMid = texture2D(uNoise, wp.xz / 30.0 + vec2(0.37, 0.0));
  vec4 nDet = texture2D(uNoise, wp.xz / 3.0);
  vec4 nFine = texture2D(uNoise, wp.xz / 0.75);

  float along = uBend.z - wp.z;
  float zl = mod(-wp.z, uLoop);
  float inCity = step(along, uCityEnd);
  // 사거리: 옆길은 도심에서만 보인다
  float cross_ = inCity * max(step(uCross.x, zl) * step(zl, uCross.y), step(uCross.z, zl) * step(zl, uCross.w));
  if (ax > uRoadHalf + 0.01 && cross_ < 0.5) discard;

  // 물웅덩이: 큰 얼룩 + 길가 배수로 + 바퀴가 지나간 자리
  float puddle = smoothstep(0.45, 0.57, nBig.r * 0.62 + nMid.g * 0.38);
  puddle = max(puddle, smoothstep(uRoadHalf - 1.3, uRoadHalf - 0.3, ax) * 0.85 * (1.0 - cross_));
  float lanePos = abs(abs(fract(wp.x / uLaneW) - 0.5) * uLaneW - 0.8);
  float rut = smoothstep(0.55, 0.15, lanePos) * (0.35 + 0.4 * nMid.r);
  float film = max(puddle, rut * 0.7) * WET;
  puddle *= WET;

  // 아스팔트: 굵은 자갈결, 네모난 보수 자국, 맨홀
  vec3 albedo = vec3(0.044, 0.043, 0.041) * (0.55 + 0.9 * nFine.r) * (0.75 + 0.5 * nMid.b);
  vec2 pc = vec2(wp.x / uLaneW, zl / 12.0);
  vec4 pr = texture2D(uRand, (floor(pc) + vec2(3.0, 0.0) + 0.5) / 64.0);
  vec2 pf = abs(fract(pc) - 0.5) * vec2(uLaneW, 12.0);
  vec2 ps = vec2(0.7 + 0.9 * pr.g, 1.5 + 4.0 * pr.b);
  float pd = max(pf.x - ps.x, pf.y - ps.y);
  float patchOn = step(0.72, pr.r) * step(ax, uRoadHalf);
  albedo *= mix(1.0, 0.62, patchOn * smoothstep(0.03, -0.03, pd));
  albedo *= 1.0 - 0.6 * patchOn * smoothstep(0.09, 0.03, abs(pd));
  vec2 mc = vec2(fract(pc.x) - 0.5, fract(zl / 30.0) - 0.5) * vec2(uLaneW, 30.0);
  float mr = length(mc);
  float lid = step(0.70, texture2D(uRand, (vec2(floor(pc.x) + 20.0, floor(zl / 30.0)) + 0.5) / 64.0).g) * step(ax, uRoadHalf) * smoothstep(0.42, 0.40, mr);
  albedo = mix(albedo, vec3(0.060, 0.056, 0.050) * (0.6 + 0.6 * step(0.5, fract(mr * 9.0))), lid);
  // 타이어 자국: 차선 안에 두 줄, 20m 칸마다 있거나 없고 살짝 휜다 (300m에 15칸이라 되풀이가 맞는다)
  vec2 tc = vec2(wp.x / uLaneW, zl / 20.0);
  vec4 tr = texture2D(uRand, (floor(tc) + vec2(11.0, 7.0) + 0.5) / 64.0);
  float tt = fract(tc.y);
  float tx = (fract(tc.x) - 0.5) * uLaneW - (tr.g - 0.5) * 0.6 - (tr.b - 0.5) * tt * tt;
  float tlen = 0.45 + 0.5 * fract(tr.g * 5.3);
  float tire = 1.0 - smoothstep(0.11, 0.16 + fwidth(wp.x), abs(abs(tx) - 0.78));
  tire *= smoothstep(0.0, 0.1, tt) * (1.0 - smoothstep(tlen - 0.3, tlen, tt));
  tire *= step(0.5, tr.r) * step(ax, uRoadHalf) * (1.0 - cross_) * (0.55 + 0.45 * nDet.g) * TIRE;
  albedo *= 1.0 - 0.8 * tire;
  albedo *= mix(1.0, 0.5, puddle);

  // 차선
  float aaX = fwidth(wp.x);
  float lx = abs(fract(wp.x / uLaneW + 0.5) - 0.5) * uLaneW;
  float divider = (1.0 - smoothstep(0.075 - aaX, 0.075 + aaX, lx)) * clamp(0.075 / aaX, 0.0, 1.0);
  divider *= step(ax, uRoadHalf - uLaneW * 0.5) * step(uLaneW * 0.5, ax) * (1.0 - cross_);
  float zr = fract(-wp.z / 15.0);
  float aaZ = fwidth(wp.z) / 15.0;
  float dash = smoothstep(0.0, aaZ, zr) * (1.0 - smoothstep(0.4 - aaZ, 0.4 + aaZ, zr));
  dash = mix(dash, 0.4, clamp(aaZ * 2.5, 0.0, 1.0));
  float ex = abs(ax - (uRoadHalf - 0.3));
  float edge = (1.0 - smoothstep(0.075 - aaX, 0.075 + aaX, ex)) * clamp(0.075 / aaX, 0.0, 1.0) * (1.0 - cross_);
  // 횡단보도와 정지선
  float az = fwidth(wp.z);
  float zebra = smoothstep(0.30 - aaX, 0.30 + aaX, abs(fract(wp.x / 1.2) - 0.5) * 1.2);
  vec2 cd = abs(vec2(zl) - vec2(uCross.x, uCross.z) + 2.6);
  vec2 ce = abs(vec2(zl) - vec2(uCross.y, uCross.w) - 2.6);
  float band = min(min(cd.x, cd.y), min(ce.x, ce.y));
  float walkway = smoothstep(1.5 + az, 1.5 - az, band) * inCity * step(ax, uRoadHalf - 0.35);
  float stopLine = smoothstep(0.2 + az, 0.2 - az, min(abs(zl - uCross.x + 5.2), abs(zl - uCross.z + 5.2))) * inCity * step(ax, uRoadHalf - 0.35);
  float worn = smoothstep(0.30, 0.52, nDet.b * 0.6 + nMid.r * 0.4);
  float paint = max(max(divider * dash, edge) * (1.0 - walkway), max(walkway * zebra, stopLine)) * (0.35 + 0.65 * worn);
  albedo = mix(albedo, vec3(0.50, 0.50, 0.46) * mix(1.0, 0.55, puddle), paint);
  // 가운데는 노란 두 줄
  float cl = abs(ax - 0.17);
  float yellow = (1.0 - smoothstep(0.06 - aaX, 0.06 + aaX, cl)) * clamp(0.06 / aaX, 0.0, 1.0) * (0.45 + 0.55 * worn) * (1.0 - walkway) * (1.0 - cross_);
  albedo = mix(albedo, vec3(0.62, 0.36, 0.03) * mix(1.0, 0.6, puddle), yellow);
  // 조각나 어긋난 도로판 (무늬만. 진짜 장애물인 균열은 붉게 빛난다)
  float broken = smoothstep(uCracked.x, uCracked.x + 60.0, along) * (1.0 - smoothstep(uCracked.y - 60.0, uCracked.y - 20.0, along));
  vec4 slab = texture2D(uSlab, wp.xz / 25.0);
  // 붕괴 구간 밖에서는 군데군데 잔금만
  float hair = smoothstep(0.55, 0.70, nBig.b) * inCity * 0.55;
  float reach = clamp(1.25 - dist / 85.0, 0.0, 1.0);
  float width_ = mix(0.05, 0.05 + 0.13 * nMid.r, broken) + dist * 0.0012;
  float crack = smoothstep(width_, width_ * 0.35, slab.r) * max(broken, hair) * reach;
  float tone = broken * reach;
  albedo *= 1.0 + tone * (slab.g - 0.5) * 0.9;
  albedo *= 1.0 - 0.88 * crack;
  albedo += vec3(0.05, 0.045, 0.036) * tone * smoothstep(width_ + 0.09, width_, slab.r) * (1.0 - crack); // 깨진 모서리
  #ifdef LOOK_DRIFT
    // 길 가장자리에 쌓인 눈·모래·꽃잎. 달리는 자리는 비워 둔다 (장애물이 가려지지 않게)
    float pile = smoothstep(uRoadHalf - 1.9, uRoadHalf - 0.2, ax + (nMid.r - 0.5) * 2.6 + (nDet.g - 0.5) * 0.9);
    pile = max(pile, 0.16 * smoothstep(0.52, 0.70, nBig.g * 0.5 + nDet.r * 0.5)) * DRIFT.a * (1.0 - inTunnel);
    albedo = mix(albedo, DRIFT.rgb * (0.6 + 0.8 * nFine.g), pile);
    film *= 1.0 - pile;
    puddle *= 1.0 - pile;
  #endif

  // 표면 기울기: 웅덩이는 거의 평평, 아스팔트는 거칠다
  vec2 slope = (nDet.rg - 0.5) * mix(0.085, 0.010, puddle) + (nFine.gb - 0.5) * mix(0.07, 0.0, puddle);
  slope += (slab.ba - 0.5) * 0.075 * tone; // 판마다 기울기가 달라 비치는 것이 어긋난다
  vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
  float NdV = max(dot(N, -V), 0.0);
  float F0 = mix(0.05, 0.13, film);
  float F = F0 + (1.0 - F0) * pow(1.0 - NdV, mix(4.6, 3.3, film));

  vec3 refl;
  #ifdef REALTIME_REFL
    vec4 rc = uReflVP * vec4(vPos, 1.0);
    vec2 ruv = rc.xy / rc.w * 0.5 + 0.5;
    ruv += slope * vec2(0.32, 0.7);
    float b = mix(0.022, 0.003, puddle);
    refl = texture2D(uRefl, ruv).rgb * 0.30;
    refl += texture2D(uRefl, ruv + vec2(0.0, b)).rgb * 0.22;
    refl += texture2D(uRefl, ruv - vec2(0.0, b)).rgb * 0.22;
    refl += texture2D(uRefl, ruv + vec2(0.0, b * 2.2)).rgb * 0.13;
    refl += texture2D(uRefl, ruv - vec2(0.0, b * 2.2)).rgb * 0.13;
    refl = min(refl, vec3(8.0));
  #else
    vec3 R = reflect(V, N);
    R.y = abs(R.y);
    refl = canyonReflection(wp, R, 1.0 - puddle);
    refl += lampStreak(wp, R, 1.0, 0.0) + lampStreak(wp, R, -1.0, 0.0);
    refl += lampStreak(wp, R, 1.0, -1.0) + lampStreak(wp, R, -1.0, -1.0);
    // 터널 안에서는 하늘 대신 천장 조명 줄이 비친다
    float strip = exp(-pow((abs(wp.x) - 9.0) / 2.2, 2.0));
    refl = mix(refl, vec3(1.6, 0.95, 0.42) * (0.10 + strip * 1.1), inTunnel);
  #endif

  // 길가 나무·가로등의 그림자: 구간마다 다른 그림을 읽는다. 햇빛과 하늘빛을 줄이고, 그 자리에 비치는 하늘도 가린다
  float zone = step(uShadeAt.x, along) + step(uShadeAt.y, along) + step(uShadeAt.z, along);
  float shade = 1.0 - texture2D(uShade, vec2((clamp(wp.x / (2.0 * uShadeAt.w) + 0.5, 0.01, 0.99) + zone) * 0.25, zl / uLoop)).r;
  shade *= step(ax, uRoadHalf) * (1.0 - inTunnel);

  // 빛: 낮은 해 + 하늘빛 + 가로등 아래 빛 웅덩이 + 차 전조등·후미등
  vec3 light = mix((ROAD_AMB + uSunColor * max(dot(N, uSunDir), 0.0)) * (1.0 - SHADE.x * shade), vec3(0.62, 0.42, 0.24), inTunnel);
  float lk = floor((wp.z - uLampPhase) / uLampSpacing + 0.5);
  float dz = wp.z - (lk * uLampSpacing + uLampPhase);
  float dxl = ax - uLampX;
  light += uLampColor * exp(-(dz * dz + dxl * dxl) / 20.0) * 0.5 * (1.0 - inTunnel);
  float hx = wp.x - uCar.x;
  float hz = uCar.z - wp.z;
  light += vec3(1.0, 0.93, 0.80) * exp(-(hx * hx / 7.0 + (hz - 10.0) * (hz - 10.0) / 60.0)) * 2.6;
  light += vec3(1.0, 0.10, 0.06) * exp(-(hx * hx / 1.6 + (hz + 3.0) * (hz + 3.0) / 0.9)) * (0.5 + 2.0 * uCar.y);
  // 젖은 노면에 길게 비치는 후미등
  float tw = (abs(hx) - 0.60 + slope.x * 5.0) / 0.17;
  float tail = exp(-tw * tw) * smoothstep(-2.3, -3.0, hz) * exp(min(hz + 3.0, 0.0) / 1.3) * (0.55 + 0.9 * nDet.g);

  float reflW = clamp(F * mix(0.70, 1.0, film), 0.0, 0.92) * (1.0 - 0.85 * crack) * (1.0 - 0.45 * paint) * (1.0 - 0.85 * tire); // 고무 자국은 물기를 밀어내 덜 비친다
  vec3 col = albedo * light * (1.0 - reflW) + refl * reflW * (1.0 - SHADE.y * shade);
  col += vec3(0.90, 0.045, 0.02) * tail * (0.22 + 0.60 * uCar.y) * (0.5 + 0.5 * film);
  col = applyFog(col, V, dist);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createRoad({ track, shared, noiseTex, randTex, halfFloat, ranges, crackedM, slabTex, lampColor = [1.0, 0.86, 0.62] }) {
  const roadHalf = (track.lanes * track.laneWidthM) / 2;

  const reflRT = new THREE.WebGLRenderTarget(4, 4, {
    type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  const reflCam = new THREE.PerspectiveCamera();
  reflCam.matrixAutoUpdate = true;

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: {},
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      uNoise: { value: noiseTex },
      uRefl: { value: reflRT.texture },
      uReflVP: { value: new THREE.Matrix4() },
      uSunColor: shared.uSunColor,
      ...rangeUniforms(shared, { hide: ranges.gap }),
      uTunnelStart: { value: ranges.tunnelStart },
      uSlab: { value: slabTex },
      uShade: { value: null },
      uShadeAt: { value: new THREE.Vector4(1e9, 1e9, 1e9, roadHalf + 1) },
      uCross: { value: new THREE.Vector4(...track.crossingsM.flat()) },
      uCityEnd: { value: ranges.cityEnd },
      uCracked: { value: new THREE.Vector2(...crackedM) },
      uRoadHalf: { value: roadHalf },
      uLaneW: { value: track.laneWidthM },
      uLampSpacing: { value: track.lampSpacingM },
      uLampPhase: { value: -track.lampSpacingM / 2 },
      uLampX: { value: roadHalf + 0.9 },
      uLampH: { value: track.lampHeightM },
      uLampColor: { value: new THREE.Color(...lampColor) },
      uCar: { value: new THREE.Vector3() },
      uRand: { value: randTex },
      uFaceX: { value: roadHalf + track.sidewalkWidthM },
      uLoop: { value: track.loopLengthM },
    },
  });

  const geo = new THREE.PlaneGeometry(roadHalf * 2, 1500, 1, 150);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  const hasSide = ranges.cityEnd > 0;
  // 사거리 옆길: 같은 재질의 판을 구간마다 양옆에 깐다 (도로 본체와 달리 제자리에 있다)
  const side = [];
  for (const c of [1, 0, -1, -2]) {
    for (const [a, b] of track.crossingsM) {
      for (const s of [-1, 1]) side.push(new THREE.PlaneGeometry(70, b - a, 1, 2).rotateX(-Math.PI / 2).translate(s * (roadHalf + 35), 0, -(a + b) / 2 + c * track.loopLengthM));
    }
  }
  const sideMesh = new THREE.Mesh(mergeGeometries(side), material);
  sideMesh.frustumCulled = false;
  sideMesh.visible = hasSide;
  mesh.renderOrder = sideMesh.renderOrder = 2;

  const tmpPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  let realtime = false;

  return {
    mesh,
    sideMesh,
    material,
    reflRT,
    get realtime() {
      return realtime;
    },
    setRealtime(on) {
      realtime = on;
      if (on) material.defines.REALTIME_REFL = 1;
      else delete material.defines.REALTIME_REFL;
      material.needsUpdate = true;
    },
    // 길가 그림자 그림과, 그림이 바뀌는 거리 셋 (shade.js)
    setShade(texture, from) {
      material.uniforms.uShade.value = texture;
      material.uniforms.uShadeAt.value.set(from[0], from[1], from[2], roadHalf + 1);
    },
    resize(w, h) {
      reflRT.setSize(Math.max(4, Math.floor(w)), Math.max(4, Math.floor(h)));
    },
    follow(carX, carZ, brake) {
      mesh.position.z = carZ - 550;
      material.uniforms.uCar.value.set(carX, brake, carZ);
    },
    // 카메라를 노면(y=0) 아래로 뒤집어 장면을 한 번 더 그린다
    renderReflection(renderer, scene, camera, hidden) {
      if (!realtime) return;
      camera.updateMatrixWorld();
      tmpPos.setFromMatrixPosition(camera.matrixWorld);
      camera.getWorldDirection(tmpDir);
      tmpUp.set(0, 1, 0).transformDirection(camera.matrixWorld);
      reflCam.fov = camera.fov;
      reflCam.aspect = camera.aspect;
      reflCam.near = camera.near;
      reflCam.far = camera.far;
      reflCam.updateProjectionMatrix();
      reflCam.position.set(tmpPos.x, -tmpPos.y, tmpPos.z);
      reflCam.up.set(tmpUp.x, -tmpUp.y, tmpUp.z);
      reflCam.lookAt(tmpPos.x + tmpDir.x, -tmpPos.y - tmpDir.y, tmpPos.z + tmpDir.z);
      reflCam.updateMatrixWorld();
      material.uniforms.uReflVP.value.multiplyMatrices(reflCam.projectionMatrix, reflCam.matrixWorldInverse);

      const was = hidden.map((o) => o.visible);
      hidden.forEach((o) => (o.visible = false));
      mesh.visible = sideMesh.visible = false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(reflRT);
      renderer.clear();
      renderer.render(scene, reflCam);
      renderer.setRenderTarget(prev);
      mesh.visible = true;
      sideMesh.visible = hasSide;
      hidden.forEach((o, i) => (o.visible = was[i]));
    },
  };
}
