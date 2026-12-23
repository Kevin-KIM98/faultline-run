// 젖은 도로. 높음: 장면을 거울처럼 한 번 더 그려 실시간 반사 / 낮음: 하늘 계산식으로 만든 반사
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL } from './shared.js';
import { rangeUniforms } from './materials.js';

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
  float t = (uFaceX - wp.x * side) / (abs(R.x) + 0.0001);
  vec3 hit = wp + R * t;
  float zl = mod(hit.z, uLoop);
  float roof = 18.0 + 46.0 * texture2D(uNoise, vec2(zl / 150.0, 0.31 + 0.2 * side)).a;
  float blocked = smoothstep(roof, roof - 3.0, hit.y) * exp(-t * 0.0045);
  vec2 cell = vec2(zl / 2.4, hit.y / 3.4);
  vec2 f = fract(cell);
  vec4 r = texture2D(uRand, (floor(cell) + vec2(side * 9.0, 0.0) + 0.5) / 64.0);
  float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.75) * step(4.6, hit.y);
  vec3 base = vec3(0.17, 0.135, 0.10);
  vec3 sharp = base * (1.0 - 0.7 * win) + vec3(1.0, 0.66, 0.30) * 1.7 * win * step(0.80, r.r);
  sharp += vec3(1.0, 0.55, 0.45) * 0.45 * step(hit.y, 3.7);
  vec3 soft = base + vec3(1.0, 0.66, 0.30) * 0.10 + vec3(1.0, 0.55, 0.45) * 0.35 * step(hit.y, 6.0);
  return mix(sky, mix(sharp, soft, rough), blocked);
}
vec3 lampStreak(vec3 wp, vec3 R, float side, float kOff) {
  float k = floor((wp.z - uLampPhase) / uLampSpacing) + kOff;
  vec3 L = vec3(side * uLampX, uLampH, k * uLampSpacing + uLampPhase);
  vec3 d = normalize(L - wp);
  return uLampColor * pow(max(dot(R, d), 0.0), 260.0) * 3.0;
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

  // 물웅덩이: 큰 얼룩 + 길가 배수로
  float puddle = smoothstep(0.47, 0.58, nBig.r * 0.62 + nMid.g * 0.38);
  puddle = max(puddle, smoothstep(uRoadHalf - 1.3, uRoadHalf - 0.3, ax) * 0.85);

  // 아스팔트
  vec3 albedo = vec3(0.050, 0.052, 0.058) * (0.65 + 0.7 * nFine.r) * (0.8 + 0.4 * nMid.b);
  albedo *= mix(1.0, 0.5, puddle);

  // 차선
  float aaX = fwidth(wp.x);
  float lx = abs(fract(wp.x / uLaneW + 0.5) - 0.5) * uLaneW;
  float divider = (1.0 - smoothstep(0.075 - aaX, 0.075 + aaX, lx)) * clamp(0.075 / aaX, 0.0, 1.0);
  divider *= step(ax, uRoadHalf - uLaneW * 0.5) * step(uLaneW * 0.5, ax);
  float zr = fract(-wp.z / 15.0);
  float aaZ = fwidth(wp.z) / 15.0;
  float dash = smoothstep(0.0, aaZ, zr) * (1.0 - smoothstep(0.4 - aaZ, 0.4 + aaZ, zr));
  dash = mix(dash, 0.4, clamp(aaZ * 2.5, 0.0, 1.0));
  float ex = abs(ax - (uRoadHalf - 0.3));
  float edge = (1.0 - smoothstep(0.075 - aaX, 0.075 + aaX, ex)) * clamp(0.075 / aaX, 0.0, 1.0);
  float paint = max(divider * dash, edge) * (0.55 + 0.45 * nDet.b);
  albedo = mix(albedo, vec3(0.50, 0.50, 0.46) * mix(1.0, 0.55, puddle), paint);
  // 가운데는 노란 두 줄
  float cl = abs(ax - 0.17);
  float yellow = (1.0 - smoothstep(0.06 - aaX, 0.06 + aaX, cl)) * clamp(0.06 / aaX, 0.0, 1.0) * (0.6 + 0.4 * nDet.b);
  albedo = mix(albedo, vec3(0.62, 0.36, 0.03) * mix(1.0, 0.6, puddle), yellow);
  // 갈라진 노면 (무늬만. 진짜 장애물인 균열은 붉게 빛난다)
  float along = uBend.z - wp.z;
  float broken = smoothstep(uCracked.x, uCracked.x + 60.0, along) * (1.0 - smoothstep(uCracked.y - 60.0, uCracked.y - 20.0, along));
  float crack = 0.0;
  if (broken > 0.0) {
    vec2 warp = (nDet.rg - 0.5) * 0.05;
    float r1 = abs(texture2D(uNoise, wp.xz / 25.0 + warp).g - 0.5);
    float r2 = abs(texture2D(uNoise, wp.xz / 15.0 + warp * 1.6 + 0.4).b - 0.5);
    float wide = 0.006 + 0.004 * nMid.r + dist * 0.00015;
    crack = broken * max(1.0 - smoothstep(wide * 0.5, wide * 1.4, r1), 0.8 * (1.0 - smoothstep(wide * 0.4, wide, r2))) * clamp(1.0 - dist / 90.0, 0.0, 1.0);
    albedo *= 1.0 - 0.8 * crack;
  }

  // 표면 기울기: 웅덩이는 거의 평평, 아스팔트는 거칠다
  vec2 slope = (nDet.rg - 0.5) * mix(0.085, 0.010, puddle) + (nFine.gb - 0.5) * mix(0.07, 0.0, puddle);
  vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
  float NdV = max(dot(N, -V), 0.0);
  float F0 = mix(0.05, 0.10, puddle);
  float F = F0 + (1.0 - F0) * pow(1.0 - NdV, 5.0);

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

  // 빛: 낮은 해 + 하늘빛 + 가로등 아래 빛 웅덩이 + 차 전조등·후미등
  vec3 light = mix(vec3(0.50, 0.44, 0.52) + uSunColor * max(dot(N, uSunDir), 0.0), vec3(0.62, 0.42, 0.24), inTunnel);
  float lk = floor((wp.z - uLampPhase) / uLampSpacing + 0.5);
  float dz = wp.z - (lk * uLampSpacing + uLampPhase);
  float dxl = ax - uLampX;
  light += uLampColor * exp(-(dz * dz + dxl * dxl) / 34.0) * 2.2 * (1.0 - inTunnel);
  float hx = wp.x - uCar.x;
  float hz = uCar.z - wp.z;
  light += vec3(1.0, 0.93, 0.80) * exp(-(hx * hx / 7.0 + (hz - 10.0) * (hz - 10.0) / 60.0)) * 2.6;
  light += vec3(1.0, 0.10, 0.06) * exp(-(hx * hx / 1.6 + (hz + 3.3) * (hz + 3.3) / 1.4)) * (1.0 + 2.5 * uCar.y);

  float reflW = clamp(F * mix(0.62, 1.0, puddle), 0.0, 1.0) * (1.0 - 0.85 * crack);
  vec3 col = albedo * light * (1.0 - reflW) + refl * reflW;
  col = applyFog(col, V, dist);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createRoad({ track, shared, noiseTex, randTex, halfFloat, ranges, crackedM }) {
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
      uCracked: { value: new THREE.Vector2(...crackedM) },
      uRoadHalf: { value: roadHalf },
      uLaneW: { value: track.laneWidthM },
      uLampSpacing: { value: track.lampSpacingM },
      uLampPhase: { value: -track.lampSpacingM / 2 },
      uLampX: { value: roadHalf - 1.2 },
      uLampH: { value: track.lampHeightM },
      uLampColor: { value: new THREE.Color(1.0, 0.62, 0.3) },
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

  const tmpPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  let realtime = false;

  return {
    mesh,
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
      mesh.visible = false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(reflRT);
      renderer.clear();
      renderer.render(scene, reflCam);
      renderer.setRenderTarget(prev);
      mesh.visible = true;
      hidden.forEach((o, i) => (o.visible = was[i]));
    },
  };
}
