// 노을 하늘, 조명, 땅과 보도. 건물은 buildings.js, 길가 시설은 street.js가 맡는다.
import * as THREE from 'three';
import { SKY_GLSL, mulberry32 } from './shared.js';
import { propMaterial } from './materials.js';
import { createBuildings, drawnCount } from './buildings.js';
import { createStreet } from './street.js';
import { createWilds } from './wilds.js';

const SKY_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uHills;
uniform sampler2D uRand;
varying vec3 vDir;
${SKY_GLSL}
#ifdef SKY_VOLCANO
// 재구름 낀 새벽하늘, 멀리서 분출하는 화산과 산줄기 (방향은 해를 기준으로 잡아 커브에서 함께 돈다)
vec3 mountainSky(vec3 c, vec3 d, float n) {
  float az = atan(d.x * uSunDir.z - d.z * uSunDir.x, dot(d.xz, uSunDir.xz)) + 0.30; // 0 = 화산
  float ash = smoothstep(0.44, 0.70, n) * smoothstep(0.02, 0.22, d.y) * 0.85;
  float under = exp(-az * az / 0.35) * smoothstep(0.75, 0.15, d.y); // 화산 쪽 구름은 밑이 붉다
  c = mix(c, mix(vec3(0.105, 0.115, 0.15), vec3(0.62, 0.20, 0.10), under * 0.75), ash);
  if (d.y > 0.62) return c;
  float wob = texture2D(uNoise, vec2(az * 0.8, d.y * 0.9)).r - 0.5;
  float peak = 0.275;
  // 연기 기둥: 위로 갈수록 넓어지고 옆으로 흐른다
  float up = max(d.y - peak, 0.0);
  float col_ = (az - up * 0.55 + wob * (0.10 + up * 0.9)) / (0.035 + up * 0.55);
  float plume = exp(-col_ * col_) * step(peak - 0.02, d.y) * smoothstep(0.62, 0.40, d.y);
  float puff = texture2D(uNoise, vec2(az * 2.1 - up, d.y * 1.7)).g;
  c = mix(c, vec3(0.055, 0.05, 0.06) + vec3(1.5, 0.34, 0.06) * exp(-up * 11.0) * (0.3 + 1.1 * puff) + 0.07 * puff, plume * 0.95);
  c += vec3(1.3, 0.34, 0.08) * exp(-(az * az * 60.0 + pow((d.y - peak) * 9.0, 2.0))); // 분화구의 빛
  if (d.y > 0.32) return c;
  vec3 haze = fogColor(normalize(vec3(d.x, 0.035, d.z)));
  // 화산: 오목하게 솟은 원뿔, 비탈을 타고 내리는 용암 줄기
  float cone = 0.03 + 0.25 * exp(-max(abs(az) - 0.028, 0.0) * 5.2) + 0.02 * wob * smoothstep(0.03, 0.2, abs(az));
  float on = smoothstep(cone + 0.003, cone - 0.003, d.y);
  float streak = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i) - 1.0;
    float drop = peak - d.y;
    float bend = texture2D(uNoise, vec2(d.y * 1.6 + k * 0.31, 0.6)).r - 0.5;
    float x = az - k * (0.010 + drop * 0.34) - bend * drop * 0.55;
    streak += exp(-pow(x / (0.0022 + drop * 0.010), 2.0)) * exp(-drop * (13.0 + 7.0 * abs(k))) * (0.45 + 1.1 * texture2D(uNoise, vec2(az * 6.0, d.y * 9.0)).g);
  }
  vec3 body = mix(haze, vec3(0.06, 0.055, 0.07), 0.62 * smoothstep(0.02, 0.20, d.y)) * (0.82 + 0.4 * texture2D(uNoise, vec2(az * 3.0, d.y * 0.8)).r) + vec3(2.6, 0.55, 0.08) * streak;
  c = mix(c, body, on);
  // 앞쪽 산줄기 두 겹
  float far = 0.045 + 0.075 * texture2D(uNoise, vec2(az * 0.40 + 0.1, 0.2)).r + 0.05 * smoothstep(0.4, 1.4, abs(az));
  float near = 0.012 + 0.085 * texture2D(uNoise, vec2(az * 0.75 + 0.4, 0.7)).g + 0.05 * smoothstep(0.5, 1.6, abs(az));
  c = mix(c, mix(haze, vec3(0.17, 0.21, 0.29), 0.55 * smoothstep(0.0, 0.08, d.y)), smoothstep(far + 0.003, far - 0.003, d.y));
  c = mix(c, mix(haze, vec3(0.12, 0.15, 0.21), 0.55 * smoothstep(0.0, 0.07, d.y)), smoothstep(near + 0.003, near - 0.003, d.y));
  return c;
}
#endif
#ifdef SKY_STARS
vec3 stars(vec3 d) {
  vec2 uv = d.xz / (abs(d.y) + 0.40) * 20.0;
  vec4 r = texture2D(uRand, (floor(uv) + 0.5) / 64.0);
  float s = smoothstep(0.11, 0.02, length(fract(uv) - 0.5 - (r.gb - 0.5) * 0.7));
  return mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.72), r.b) * s * step(0.62, r.r) * (0.25 + 1.3 * r.a * r.a) * smoothstep(0.02, 0.22, d.y);
}
#endif
#ifdef SKY_AURORA
// 휘어 늘어진 빛의 장막 세 겹: 아래는 초록, 위로 갈수록 보라
vec3 aurora(float az, float y) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float foot = 0.13 + 0.11 * k + 0.34 * (texture2D(uNoise, vec2(az * 0.30 + k * 0.37, 0.15 + k * 0.2)).r - 0.5);
    float up = y - foot;
    float ray = 0.25 + 1.2 * smoothstep(0.30, 0.75, texture2D(uNoise, vec2(az * 1.9 + k * 0.4 + up * 0.25, 0.5)).g);
    float fade = 0.35 + 0.9 * texture2D(uNoise, vec2(az * 0.45 - k * 0.23, 0.8)).b;
    sum += mix(vec3(0.10, 1.15, 0.52), vec3(0.62, 0.20, 0.95), smoothstep(0.02, 0.26, up)) * smoothstep(-0.02, 0.025, up) * exp(-max(up, 0.0) * 7.0) * ray * fade;
  }
  return sum * 0.85;
}
#endif
#ifdef SKY_PLANET
// 고리 달린 큰 행성
vec3 planet(vec3 c, float az, float y) {
  vec2 p = vec2(az + 0.42, asin(clamp(y, -1.0, 1.0)) - 0.27) / 0.135;
  float r2 = dot(p, p);
  vec2 q = vec2(p.x * 0.94 + p.y * 0.34, -p.x * 0.34 + p.y * 0.94);
  float ring = length(vec2(q.x, q.y * 4.6));
  float band = smoothstep(1.32, 1.36, ring) * smoothstep(2.12, 2.06, ring) * (0.45 + 0.55 * texture2D(uNoise, vec2(ring * 0.55, 0.4)).r) * (1.0 - 0.8 * smoothstep(0.03, 0.0, abs(ring - 1.78)));
  vec3 ringCol = vec3(0.86, 0.66, 0.52);
  c = mix(c, ringCol, band * 0.75 * step(0.0, q.y));
  float on = smoothstep(1.01, 0.985, r2);
  if (on > 0.0) {
    vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r2)));
    float day = smoothstep(-0.15, 0.85, dot(n, normalize(vec3(0.72, 0.18, 0.55))));
    float stripe = texture2D(uNoise, vec2(q.x * 0.05, q.y * 0.42 + 0.03 * n.z)).r;
    c = mix(c, mix(vec3(0.62, 0.34, 0.22), vec3(1.0, 0.76, 0.54), smoothstep(0.35, 0.65, stripe)) * (0.10 + 0.95 * day) + vec3(0.10, 0.035, 0.05), on);
  }
  return mix(c, ringCol, band * 0.75 * step(q.y, 0.0));
}
#endif
// 자연 코스의 하늘: 별·오로라·행성, 구름, 산줄기 두 겹
vec3 wildSky(vec3 c, vec3 d, float n) {
  float az = atan(d.x * uSunDir.z - d.z * uSunDir.x, dot(d.xz, uSunDir.xz)); // 해를 기준으로 잡아 커브에서 함께 돈다
  #ifdef SKY_STARS
    c += stars(d);
  #endif
  #ifdef SKY_AURORA
    c += aurora(az, d.y);
  #endif
  #ifdef SKY_PLANET
    c = planet(c, az, d.y);
  #endif
  float sd = max(dot(d, uSunDir), 0.0);
  c = mix(c, mix(CLOUD_BACK, CLOUD_SUN, pow(sd, 3.0)), smoothstep(CLOUD.y, CLOUD.y + 0.22, n) * smoothstep(0.0, 0.10, d.y) * CLOUD.x);
  if (d.y > 0.30) return c;
  vec3 haze = fogColor(normalize(vec3(d.x, 0.035, d.z)));
  float n1 = texture2D(uNoise, vec2(az * 0.40 + 0.1, 0.2)).r;
  float n2 = texture2D(uNoise, vec2(az * 0.75 + 0.4, 0.7)).g;
  #if defined(HILLS_MESA)
    // 꼭대기가 평평한 바위산
    float w1 = texture2D(uNoise, vec2(az * 1.3, 0.4)).b * 0.10;
    n1 = 0.10 + 0.42 * smoothstep(0.44, 0.47, n1 + w1) + 0.40 * smoothstep(0.55, 0.58, n1 + w1);
    n2 = 0.08 + 0.45 * smoothstep(0.50, 0.54, n2 + w1) + 0.35 * smoothstep(0.60, 0.63, n2 + w1);
  #elif defined(HILLS_JAG)
    // 뾰족하게 솟은 봉우리
    float w1 = texture2D(uNoise, vec2(az * 1.7, 0.4)).b;
    n1 = clamp(1.25 - 3.4 * abs(n1 - 0.52), 0.05, 1.0) * (0.62 + 0.55 * w1);
    n2 = clamp(1.15 - 3.6 * abs(n2 - 0.50), 0.05, 1.0) * (0.60 + 0.55 * w1);
  #endif
  float open_ = smoothstep(0.0, 0.45, abs(az)); // 해 쪽은 낮게 비워 둔다
  float far = 0.018 + 0.085 * HILL_HIGH * n1 * (0.55 + 0.45 * open_);
  float near = 0.006 + 0.062 * HILL_HIGH * n2 * (0.25 + 0.75 * open_);
  c = mix(c, mix(haze, HILL_FAR, 0.62 * smoothstep(0.0, 0.09, d.y)), smoothstep(far + 0.003, far - 0.003, d.y));
  c = mix(c, mix(haze, HILL_NEAR, 0.66 * smoothstep(0.0, 0.07, d.y)), smoothstep(near + 0.003, near - 0.003, d.y));
  return c;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColor(vec3(d.x, max(d.y, 0.0), d.z)); // 커브에서 땅이 비켜난 자리에도 안개색이 보이게
  // 길게 늘어진 구름: 해 쪽은 금빛, 반대쪽은 보랏빛
  vec2 uv = d.xz / (abs(d.y) + 0.22);
  float n = texture2D(uNoise, uv * vec2(0.22, 0.07) + vec2(0.1, 0.3)).r * 0.65
          + texture2D(uNoise, uv * vec2(0.6, 0.2)).g * 0.35;
  #if defined(SKY_VOLCANO)
  c = mountainSky(c, d, n);
  #elif defined(LOOK_WILD)
  c = wildSky(c, d, n);
  #else
  #ifdef SKY_STARS
  c += stars(d);
  #endif
  float cloud = smoothstep(CLOUD.y, CLOUD.y + 0.22, n) * smoothstep(0.0, 0.10, d.y) * CLOUD.x;
  float sd = max(dot(d, uSunDir), 0.0);
  vec3 cloudCol = mix(CLOUD_BACK, CLOUD_SUN, pow(sd, 3.0));
  c = mix(c, cloudCol, cloud);
  // 해안도로에서 보이는 먼 산줄기 두 겹 (방향은 해를 기준으로 잡아 커브에서 함께 돈다)
  if (uHills > 0.0 && d.y < 0.3) {
    float az = atan(d.x * uSunDir.z - d.z * uSunDir.x, dot(d.xz, uSunDir.xz));
    float far = 0.035 + 0.13 * exp(-pow((az + 0.34) / 0.30, 2.0)) + 0.06 * exp(-pow((az - 0.55) / 0.35, 2.0)) + 0.045 * texture2D(uNoise, vec2(az * 0.35, 0.2)).r;
    float near = 0.012 + 0.05 * exp(-pow((az - 0.95) / 0.4, 2.0)) + 0.055 * texture2D(uNoise, vec2(az * 0.6 + 0.4, 0.7)).g * smoothstep(0.1, 0.7, abs(az));
    vec3 haze = skyColor(normalize(vec3(d.x, 0.03, d.z)));
    c = mix(c, mix(haze, COAST_FAR, 0.42), uHills * smoothstep(far + 0.003, far - 0.003, d.y));
    c = mix(c, mix(haze, COAST_NEAR, 0.62), uHills * smoothstep(near + 0.003, near - 0.003, d.y));
  }
  #endif
  #ifdef ENV_BAKE
    c = min(c, vec3(1.8)); // 차에 비치는 환경에는 눈부신 해를 빼 둔다
  #endif
  gl_FragColor = vec4(c, 1.0);
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999; // 가장 먼 곳
}
`;

// ranges: { gap: [끊긴 도로 시작, 끝], cityEnd: 건물이 끝나는 거리, tunnelStart }
export function createWorld({ scene, renderer, track, shared, noiseTex, randTex, ranges, crackedM, course, look, wildsCfg, beams }) {
  const roadHalf = (track.lanes * track.laneWidthM) / 2;

  // ── 하늘
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: { uSunDir: shared.uSunDir, uNoise: { value: noiseTex }, uHills: { value: 0 }, uRand: { value: randTex } },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat);
  sky.renderOrder = 10; // 맨 나중에: 건물과 도로가 덮은 곳은 칠하지 않는다
  sky.frustumCulled = false;
  scene.add(sky);

  // 차·유리 반사에 쓰는 환경 반사: 하늘을 한 번만 구워 둔다
  const envScene = new THREE.Scene();
  const rndEnv = mulberry32(5);
  const envMat = skyMat.clone();
  envMat.uniforms.uSunDir = shared.uSunDir;
  envMat.uniforms.uNoise = { value: noiseTex };
  envMat.uniforms.uRand = { value: randTex };
  envMat.defines = { ENV_BAKE: 1 };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), envMat));
  // 양옆 건물과 젖은 노면: 차 옆면에 거리가 비친다 (밝은 띠 = 창문 줄)
  const envParts = [];
  const envBox = (w, h, d, x, y, z, r, g, b) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }));
    m.position.set(x, y, z);
    envScene.add(m);
    envParts.push(m);
  };
  envBox(180, 0.5, 180, 0, -2, 0, 0.05, 0.045, 0.045);
  if (look.wild) {
    // 산길: 양옆의 비탈과 숲
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) envBox(6, 7 + rndEnv() * (s < 0 ? 18 : 8), 10, s * (17 + rndEnv() * 5), 1, -48 + i * 12, ...look.slope.map((v) => v * 0.8));
  } else for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const h = 9 + rndEnv() * 16;
      const z = -48 + i * 16;
      envBox(6, h, 14.5, s * 21, h / 2 - 2, z, ...look.envCity.wall);
      for (let k = 0; k < 3; k++) envBox(0.2, 0.7, 12, s * 17.9, 3 + k * 3.4, z, ...look.envCity.window);
      envBox(0.2, 1.6, 12, s * 17.8, -0.4, z, ...look.envCity.shop);
    }
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(envScene, 0, 1, 500).texture;
  pmrem.dispose();
  envMat.dispose();
  for (const m of envParts) (m.geometry.dispose(), m.material.dispose());
  scene.environment = envTex;
  scene.environmentIntensity = 1.05;

  // ── 조명 (기본 재질을 쓰는 차에만 영향)
  const sun = new THREE.DirectionalLight(new THREE.Color(...look.carSun), 1.6);
  sun.position.set(-40, 80, -45); // 차 전용 조명: 해 방향 그대로면 지붕이 눈부시게 번쩍여서 위쪽에서 비춘다
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(...look.carSky));

  if (look.wild) {
    const scenery = createWilds({ scene, track, shared, course, look, cfg: wildsCfg, beams });
    return {
      sky,
      followers: new THREE.Group(), // 반사에서 숨길 땅이 따로 없다
      front: scenery.front,
      casters: scenery.casters,
      shadeFrom: scenery.shadeFrom,
      setBeams: scenery.setBeams,
      updateLeans: scenery.updateLeans,
      follow(carZ, distance, lookBack) {
        scenery.update(distance, lookBack || carZ > -45, carZ);
        sky.position.set(0, 0, carZ);
      },
    };
  }

  // ── 땅과 보도 (차를 따라다니는 긴 판)
  const followers = new THREE.Group();
  scene.add(followers);
  // 길이 방향으로 잘게 나눠야 커브에서 부드럽게 휜다
  // 땅은 둘로 나눈다: 오른쪽 절반은 해안도로에서 바다가 보이도록 치운다
  const edge = roadHalf + track.sidewalkWidthM;
  const SIDE = 420; // 더 넓히면 지평선에 얇은 선이 샌다
  const groundL = new THREE.Mesh(new THREE.PlaneGeometry(SIDE + edge, 1500, 6, 150), propMaterial(shared, 0x1a1815, 0.0, { hide: ranges.gap }));
  groundL.rotation.x = -Math.PI / 2;
  groundL.position.set(edge - (SIDE + edge) / 2, -0.06, 0);
  followers.add(groundL);
  const groundR = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, 1500, 6, 150), propMaterial(shared, 0x0b0b0d, 0.0, { show: [-1e9, ranges.cityEnd], hide: ranges.gap }));
  groundR.rotation.x = -Math.PI / 2;
  groundR.position.set(edge + SIDE / 2, -0.06, 0);
  followers.add(groundR);
  const walkMat = propMaterial(shared, 0x837a6a, 0.35, { hide: ranges.gap, grain: 6, crossings: track.crossingsM, cityEnd: ranges.cityEnd });
  const curbMat = propMaterial(shared, 0x9a907e, 0.25, { hide: ranges.gap, crossings: track.crossingsM, cityEnd: ranges.cityEnd });
  for (const s of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(track.sidewalkWidthM, 0.16, 1500, 1, 1, 150), walkMat);
    walk.position.set(s * (roadHalf + track.sidewalkWidthM / 2), 0.08, 0);
    followers.add(walk);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, 1500, 1, 1, 150), curbMat);
    curb.position.set(s * (roadHalf + 0.125), 0.1, 0);
    followers.add(curb);
  }
  followers.traverse((o) => ((o.frustumCulled = false), (o.renderOrder = 5))); // 땅은 도로·건물 다음에

  const buildings = createBuildings({ scene, track, shared, noiseTex, randTex, ranges });
  const street = createStreet({ scene, track, shared, ranges, crackedM, globe: look.globe, beams });

  return {
    sky,
    followers,
    front: buildings.front,
    casters: street.casters,
    shadeFrom: [ranges.cityEnd - 20, 1e9, 1e9], // 도심을 벗어나면 가로수가 없다 (빈 그림)
    setBeams: street.setBeams,
    updateLeans: buildings.updateLeans,
    // 차를 따라다니는 것들 위치 갱신 (distance: 코스 거리)
    // lookBack: 카메라가 뒤를 볼 수 있는 장면(연출, 차 고르기)인지
    follow(carZ, distance, lookBack) {
      const behind = lookBack || carZ > -45; // 구간 첫머리에서는 옆에 지난 구간의 건물이 걸린다
      street.update(distance, behind);
      buildings.mesh.count = drawnCount(buildings.mesh, behind);
      sky.position.set(0, 0, carZ);
      // 도심이 등 뒤로 사라진 뒤에는 건물을 아예 그리지 않는다
      buildings.mesh.visible = distance < ranges.cityEnd + 60;
      skyMat.uniforms.uHills.value = Math.max(0, Math.min(1, (distance - ranges.cityEnd + 60) / 160));
      followers.position.z = carZ - 550;
    },
  };
}
