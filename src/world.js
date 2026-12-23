// 노을 하늘, 건물, 가로등, 간판, 보도. 300m 구간 하나를 만들어 앞뒤로 4번 늘어놓는다.
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL, mulberry32 } from './shared.js';
import { propMaterial, emitMaterial, rangeUniforms } from './materials.js';
import { treeGeometry } from './props.js';

const CHUNKS = [1, 0, -1, -2]; // 구간 번호 → z 오프셋 = 번호 × 300m (차는 늘 0번 구간 안)

const SKY_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uHills;
varying vec3 vDir;
${SKY_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColor(d);
  // 길게 늘어진 구름: 해 쪽은 금빛, 반대쪽은 보랏빛
  vec2 uv = d.xz / (abs(d.y) + 0.22);
  float n = texture2D(uNoise, uv * vec2(0.22, 0.07) + vec2(0.1, 0.3)).r * 0.65
          + texture2D(uNoise, uv * vec2(0.6, 0.2)).g * 0.35;
  float cloud = smoothstep(0.50, 0.72, n) * smoothstep(0.0, 0.10, d.y) * 0.75;
  float sd = max(dot(d, uSunDir), 0.0);
  vec3 cloudCol = mix(vec3(0.40, 0.35, 0.35), vec3(1.4, 0.92, 0.50), pow(sd, 3.0));
  c = mix(c, cloudCol, cloud);
  // 해안도로에서 보이는 먼 산줄기 두 겹 (방향은 해를 기준으로 잡아 커브에서 함께 돈다)
  if (uHills > 0.0 && d.y < 0.3) {
    float az = atan(d.x * uSunDir.z - d.z * uSunDir.x, dot(d.xz, uSunDir.xz));
    float far = 0.035 + 0.13 * exp(-pow((az + 0.34) / 0.30, 2.0)) + 0.06 * exp(-pow((az - 0.55) / 0.35, 2.0)) + 0.045 * texture2D(uNoise, vec2(az * 0.35, 0.2)).r;
    float near = 0.012 + 0.05 * exp(-pow((az - 0.95) / 0.4, 2.0)) + 0.055 * texture2D(uNoise, vec2(az * 0.6 + 0.4, 0.7)).g * smoothstep(0.1, 0.7, abs(az));
    vec3 haze = skyColor(normalize(vec3(d.x, 0.03, d.z)));
    c = mix(c, mix(haze, vec3(0.30, 0.22, 0.14), 0.42), uHills * smoothstep(far + 0.003, far - 0.003, d.y));
    c = mix(c, mix(haze, vec3(0.16, 0.13, 0.09), 0.62), uHills * smoothstep(near + 0.003, near - 0.003, d.y));
  }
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
}
`;

// 건물: 창문·상가 불빛을 위치로 계산해서 그린다 (텍스처 파일 없음)
const BUILDING_VERT = /* glsl */ `
attribute float aSeed;
attribute vec3 aTint;
attribute float aLean; // 길 쪽으로 기울어진 각도 (무너지는 건물)
uniform float uFaceX;  // 길가 건물 앞면의 x
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vN;
varying float vSeed;
varying vec3 vTint;
${BEND_GLSL}
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  // 창문 무늬(vWorld)는 그대로 두고 모양만 앞면 아래 모서리를 축으로 넘어뜨린다
  vec3 q = wp.xyz;
  if (aLean > 0.0) {
    float s = sign(c.x);
    float ca = cos(aLean);
    float sa = sin(aLean) * s;
    vec2 r = q.xy - vec2(s * uFaceX, 0.0);
    q.xy = vec2(s * uFaceX + r.x * ca - r.y * sa, r.x * sa + r.y * ca - aLean * 3.0);
  }
  vPos = bendPos(q);
  vN = normal;
  vSeed = aSeed;
  vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  // 도심이 끝난 뒤(해안도로·터널)와 끊긴 도로 옆에는 건물을 세우지 않는다
  if (courseHidden(c.z)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const BUILDING_FRAG = /* glsl */ `
uniform sampler2D uRand;
uniform sampler2D uNoise;
uniform vec3 uSunColor;
uniform float uLoop;
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vN;
varying float vSeed;
varying vec3 vTint;
${SKY_GLSL}
${FOG_GLSL}
void main() {
  vec3 N = normalize(vN);
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  float side = 1.0 - step(0.5, abs(N.y));
  float zl = mod(vWorld.z, uLoop);
  float u = abs(N.x) > 0.5 ? zl : vWorld.x + 400.0;
  float seedCell = floor(vSeed * 64.0);

  // 하늘빛은 위에서 내려오므로 길바닥에 가까울수록 어둡다
  float sky = smoothstep(-6.0, 34.0, vWorld.y);
  vec3 light = mix(vec3(0.40, 0.34, 0.30), vec3(0.95, 0.82, 0.66), sky) + uSunColor * max(dot(N, uSunDir), 0.0) * 0.55;
  vec3 wall = vTint;
  vec4 stain = texture2D(uNoise, vec2(u / 25.0, vWorld.y / 37.0) + vSeed);
  wall *= 0.68 + 0.62 * stain.r;
  float brick = step(0.55, fract(vSeed * 7.3)); // 벽돌 건물과 석조 건물
  float course = fract(vWorld.y / mix(1.7, 0.42, brick));
  float cw = fwidth(vWorld.y / mix(1.7, 0.42, brick));
  wall *= 1.0 - (1.0 - smoothstep(0.05, 0.05 + cw, course)) * mix(0.35, 0.22, brick) * clamp(1.0 - cw * 2.0, 0.0, 1.0);

  // 창문
  vec2 cell = vec2(u / 2.4, (vWorld.y - 4.6) / 3.4);
  vec2 id = floor(cell);
  vec2 f = fract(cell);
  vec2 fw = fwidth(cell);
  float wx = smoothstep(0.22 - fw.x, 0.22 + fw.x, f.x) * (1.0 - smoothstep(0.78 - fw.x, 0.78 + fw.x, f.x));
  float wy = smoothstep(0.26 - fw.y, 0.26 + fw.y, f.y) * (1.0 - smoothstep(0.74 - fw.y, 0.74 + fw.y, f.y));
  float win = mix(wx * wy, 0.27, clamp(max(fw.x, fw.y) * 1.6 - 0.3, 0.0, 1.0));
  win *= step(4.6, vWorld.y) * side;
  vec4 r = texture2D(uRand, (id + vec2(seedCell, 0.0) + 0.5) / 64.0);
  float lit = step(0.80, r.r);
  float NdV = max(dot(N, -V), 0.0);
  vec3 glass = min(skyColor(reflect(V, N)), vec3(3.0)) * (0.07 + 0.55 * pow(1.0 - NdV, 3.0)) + vec3(0.022, 0.024, 0.028);
  vec3 lamp = mix(vec3(1.0, 0.66, 0.30), vec3(0.85, 0.90, 1.0), step(0.86, r.g)) * (1.3 + 1.6 * r.b);
  // 창틀 돌림띠, 층 사이 턱, 창 사이 기둥: 평평한 벽이 파이고 튀어나와 보이게 음영만 준다
  float detail = clamp(1.0 - max(fw.x, fw.y) * 2.2, 0.0, 1.0) * side * step(4.6, vWorld.y);
  float frame = step(0.16, f.x) * step(f.x, 0.84) * step(0.18, f.y) * step(f.y, 0.80);
  wall *= 1.0 + detail * (0.28 * frame * (1.0 - wx * wy) - 0.45 * smoothstep(0.90, 0.99, f.y) + 0.35 * smoothstep(0.86, 0.90, f.y) * (1.0 - smoothstep(0.90, 0.94, f.y)));
  wall *= 1.0 - detail * 0.30 * (1.0 - smoothstep(0.0, 0.10, abs(f.x - 0.0))) * (1.0 - brick);
  vec3 col = wall * light;
  // 창 위쪽은 안으로 들어간 그늘, 가운데 창살
  float inset = smoothstep(0.80, 0.60, f.y) * mix(1.0, 0.35 + 0.65 * smoothstep(0.012, 0.03, abs(f.x - 0.5)), detail);
  col = mix(col, mix(glass * inset, lamp * inset, lit), win);

  // 1층 상가: 넓은 진열창과 색 조명
  vec2 scell = vec2(u / 6.0, 0.0);
  float sf = fract(scell.x);
  float sfw = fwidth(scell.x);
  float shop = smoothstep(0.07 - sfw, 0.07 + sfw, sf) * (1.0 - smoothstep(0.93 - sfw, 0.93 + sfw, sf));
  // 석조 건물은 아치형, 벽돌 건물은 네모난 진열창
  float arch = 3.7 - (1.0 - brick) * 1.5 * pow(abs(sf - 0.5) * 2.0 / 0.86, 2.4);
  shop *= step(0.5, vWorld.y) * step(vWorld.y, arch) * side;
  vec4 sr = texture2D(uRand, (vec2(floor(scell.x) + seedCell, 7.0) + 0.5) / 64.0);
  vec3 neon = sr.g < 0.3 ? vec3(1.0, 0.62, 0.25) : sr.g < 0.55 ? vec3(0.25, 0.95, 0.85) : sr.g < 0.8 ? vec3(1.0, 0.28, 0.58) : vec3(0.9, 0.9, 1.0);
  float shopY = clamp((vWorld.y - 0.5) / 3.2, 0.0, 1.0);
  vec3 inside = mix(neon, vec3(1.0, 0.78, 0.55), 0.5) * (0.10 + 0.30 * sr.b) * mix(0.35, 1.5, shopY * shopY);
  float mull = fract(u / 1.5);
  float mfw = fwidth(u / 1.5);
  inside *= 0.25 + 0.75 * smoothstep(0.05 - mfw, 0.05 + mfw, mull) * (1.0 - smoothstep(0.95 - mfw, 0.95 + mfw, mull));
  vec3 shopCol = mix(glass, inside + glass * 0.5, step(0.35, sr.r));
  col = mix(col, shopCol, shop);
  // 상가 위 띠 간판
  float band = step(3.9, vWorld.y) * step(vWorld.y, 4.4) * side * step(0.5, sr.a);
  col = mix(col, neon * 1.5, band * 0.9 * brick);
  // 1층 위 두꺼운 돌턱
  float ledge = step(4.4, vWorld.y) * step(vWorld.y, 4.9) * side;
  col = mix(col, vTint * light * mix(1.35, 0.5, smoothstep(4.65, 4.45, vWorld.y)), ledge);

  // 옥상은 어둡게
  col = mix(col, vTint * 0.25 * light, 1.0 - side);

  col = applyFog(col, V, dist);
  gl_FragColor = vec4(col, 1.0);
}
`;

const GLOW_VERT = /* glsl */ `
uniform float uScale;
uniform float uSize;
uniform float uFogDensity;
varying float vFade;
${BEND_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * vec4(bendPos(wp.xyz), 1.0);
  gl_Position = courseHidden(wp.z) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  gl_PointSize = min(uSize * uScale / max(-mv.z, 1.0), 220.0);
  vFade = exp(-pow(-mv.z * uFogDensity, 2.0));
}
`;
const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vFade;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  float a = pow(max(0.0, 1.0 - r), 2.4) * vFade;
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;

// ranges: { gap: [끊긴 도로 시작, 끝], cityEnd: 건물이 끝나는 거리, tunnelStart }
export function createWorld({ scene, renderer, track, shared, noiseTex, randTex, ranges }) {
  const L = track.loopLengthM;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const rnd = mulberry32(track.seed);
  const dummy = new THREE.Object3D();

  // ── 하늘
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: { uSunDir: shared.uSunDir, uNoise: { value: noiseTex }, uHills: { value: 0 } },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // 차·유리 반사에 쓰는 환경 반사: 하늘을 한 번만 구워 둔다
  const envScene = new THREE.Scene();
  const rndEnv = mulberry32(5);
  const envMat = skyMat.clone();
  envMat.uniforms.uSunDir = shared.uSunDir;
  envMat.uniforms.uNoise = { value: noiseTex };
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
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const h = 9 + rndEnv() * 16;
      const z = -48 + i * 16;
      envBox(6, h, 14.5, s * 21, h / 2 - 2, z, 0.17, 0.12, 0.09);
      for (let k = 0; k < 3; k++) envBox(0.2, 0.7, 12, s * 17.9, 3 + k * 3.4, z, 0.75, 0.5, 0.26);
      envBox(0.2, 1.6, 12, s * 17.8, -0.4, z, 0.95, 0.62, 0.36);
    }
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(envScene, 0, 1, 500).texture;
  pmrem.dispose();
  envMat.dispose();
  for (const m of envParts) (m.geometry.dispose(), m.material.dispose());
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;

  // ── 조명 (기본 재질을 쓰는 차에만 영향)
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.66, 0.36), 1.3);
  sun.position.set(-40, 80, -45); // 차 전용 조명: 해 방향 그대로면 지붕이 눈부시게 번쩍여서 위쪽에서 비춘다
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x8a7fb5, 0x3a2a22, 0.9));

  // ── 땅과 보도 (차를 따라다니는 긴 판)
  const followers = new THREE.Group();
  scene.add(followers);
  // 길이 방향으로 잘게 나눠야 커브에서 부드럽게 휜다
  // 땅은 둘로 나눈다: 오른쪽 절반은 해안도로에서 바다가 보이도록 치운다
  const edge = roadHalf + track.sidewalkWidthM;
  const groundL = new THREE.Mesh(new THREE.PlaneGeometry(1500 + edge, 1500, 1, 150), propMaterial(shared, 0x1a1815, 0.0, { hide: ranges.gap }));
  groundL.rotation.x = -Math.PI / 2;
  groundL.position.set(edge - (1500 + edge) / 2, -0.06, 0);
  followers.add(groundL);
  const groundR = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500, 1, 150), propMaterial(shared, 0x0b0b0d, 0.0, { show: [-1e9, ranges.cityEnd], hide: ranges.gap }));
  groundR.rotation.x = -Math.PI / 2;
  groundR.position.set(edge + 750, -0.06, 0);
  followers.add(groundR);
  const walkMat = propMaterial(shared, 0x5c564e, 0.22, { hide: ranges.gap, grain: 6 });
  const curbMat = propMaterial(shared, 0x7d766b, 0.18, { hide: ranges.gap });
  for (const s of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(track.sidewalkWidthM, 0.16, 1500, 1, 1, 150), walkMat);
    walk.position.set(s * (roadHalf + track.sidewalkWidthM / 2), 0.08, 0);
    followers.add(walk);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, 1500, 1, 1, 150), curbMat);
    curb.position.set(s * (roadHalf + 0.125), 0.1, 0);
    followers.add(curb);
  }
  followers.traverse((o) => (o.frustumCulled = false));

  // ── 구간 하나의 배치를 정한다
  const palette = [0xb09a78, 0x8c5a44, 0xa8987f, 0x7d7a74, 0xc0a684, 0x74483a];
  const layout = { buildings: [], signs: [] };
  for (const s of [-1, 1]) {
    // 길가 건물: 300m를 빈틈없이 채운다
    let z = 0;
    while (z < L - 1) {
      let d = 16 + rnd() * 20;
      const gap = rnd() < 0.3 ? 3 + rnd() * 3 : 0.4;
      if (L - (z + d + gap) < 18) d = L - z - gap;
      const w = 18 + rnd() * 10;
      const tall = rnd() < 0.22;
      const h = tall ? 70 + rnd() * 70 : 18 + rnd() * 34;
      const face = roadHalf + track.sidewalkWidthM;
      layout.buildings.push({ x: s * (face + w / 2), z: -(z + d / 2), w, h, d, front: s, seed: rnd(), tint: palette[Math.floor(rnd() * palette.length)] });
      // 세로 간판
      if (rnd() < 0.55) {
        layout.signs.push({ x: s * (face - 0.5), y: 6 + rnd() * 8, z: -(z + 2 + rnd() * (d - 4)), h: 3 + rnd() * 4, hue: rnd() });
      }
      z += d + gap;
    }
    // 뒷줄 고층 건물 (윤곽선용)
    for (let i = 0; i < 5; i++) {
      const d = 36 + rnd() * 20;
      const w = 30 + rnd() * 20;
      const h = 90 + rnd() * 130;
      layout.buildings.push({ x: s * (62 + rnd() * 50 + w / 2), z: -(i * 60 + 5 + d / 2), w, h, d: Math.min(d, 50), seed: rnd(), tint: 0x8a8378 });
    }
  }

  // ── 건물
  const bCount = layout.buildings.length * CHUNKS.length;
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  bGeo.translate(0, 0.5, 0);
  const seeds = new Float32Array(bCount);
  const tints = new Float32Array(bCount * 3);
  const bMat = new THREE.ShaderMaterial({
    vertexShader: BUILDING_VERT,
    fragmentShader: BUILDING_FRAG,
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      ...rangeUniforms(shared, { show: [-1e9, ranges.cityEnd - 25], hide: [ranges.gap[0] - 25, ranges.gap[1] + 25] }),
      uRand: { value: randTex },
      uNoise: { value: noiseTex },
      uSunColor: shared.uSunColor,
      uLoop: { value: L },
      uFaceX: { value: roadHalf + track.sidewalkWidthM },
    },
  });
  const buildings = new THREE.InstancedMesh(bGeo, bMat, bCount);
  const tc = new THREE.Color();
  let n = 0;
  for (const c of CHUNKS) {
    for (const b of layout.buildings) {
      dummy.position.set(b.x, 0, b.z + c * L);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      buildings.setMatrixAt(n, dummy.matrix);
      seeds[n] = b.seed;
      tc.set(b.tint);
      tints.set([tc.r, tc.g, tc.b], n * 3);
      n++;
    }
  }
  bGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  bGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
  const leans = new THREE.InstancedBufferAttribute(new Float32Array(bCount), 1).setUsage(THREE.DynamicDrawUsage);
  bGeo.setAttribute('aLean', leans);
  buildings.frustumCulled = false;
  scene.add(buildings);

  // ── 세로 간판 (빛나는 판)
  const signColors = [new THREE.Color(2.4, 0.5, 1.1), new THREE.Color(0.4, 2.0, 1.8), new THREE.Color(2.4, 1.3, 0.4), new THREE.Color(1.8, 1.8, 2.2)];
  const signs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1, 0.25), emitMaterial(shared, new THREE.Color(1, 1, 1), { show: [-1e9, ranges.cityEnd - 25], hide: [ranges.gap[0] - 25, ranges.gap[1] + 25] }), layout.signs.length * CHUNKS.length);
  n = 0;
  for (const c of CHUNKS) {
    for (const s of layout.signs) {
      dummy.position.set(s.x, s.y, s.z + c * L);
      dummy.scale.set(1, s.h, 1);
      dummy.updateMatrix();
      signs.setMatrixAt(n, dummy.matrix);
      signs.setColorAt(n, signColors[Math.floor(s.hue * signColors.length)]);
      n++;
    }
  }
  signs.frustumCulled = false;
  scene.add(signs);

  // ── 가로수 (도심 구간, 가로등 사이)
  const tree = treeGeometry(mulberry32(track.seed + 9));
  const treeRange = { show: [-1e9, ranges.cityEnd - 20], hide: [ranges.gap[0] - 6, ranges.gap[1] + 6] };
  const treeSpots = [];
  for (const c of CHUNKS) for (let i = 0; i < L / track.lampSpacingM; i++) for (const s of [-1, 1]) if ((i * 7 + (s > 0 ? 3 : 0)) % 5 < 3) treeSpots.push([s * (roadHalf + 1.7), -i * track.lampSpacingM + c * L, i + (s > 0 ? 40 : 0)]);
  const trees = [
    new THREE.InstancedMesh(tree.trunk, propMaterial(shared, 0x3a2c20, 0, treeRange), treeSpots.length),
    new THREE.InstancedMesh(tree.crown, propMaterial(shared, 0x3f5a26, 0.05, { ...treeRange, grain: 6 }), treeSpots.length),
  ];
  treeSpots.forEach(([x, z, k], i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, k * 1.7, 0);
    dummy.scale.setScalar(0.85 + ((k * 37) % 10) * 0.035);
    dummy.updateMatrix();
    for (const t of trees) t.setMatrixAt(i, dummy.matrix);
  });
  dummy.rotation.set(0, 0, 0);
  for (const t of trees) {
    t.frustumCulled = false;
    scene.add(t);
  }

  // ── 가로등
  const perChunk = Math.round(L / track.lampSpacingM);
  const lampCount = perChunk * 2 * CHUNKS.length;
  const poleX = roadHalf + 0.9;
  const headX = roadHalf - 1.2;
  const H = track.lampHeightM;
  const lampRange = { show: [-1e9, ranges.tunnelStart - 10], hide: [ranges.gap[0] - 4, ranges.gap[1] + 4] };
  const poleMat = propMaterial(shared, 0x1c1c20, 0.3, lampRange);
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, H, 6);
  poleGeo.translate(0, H / 2, 0);
  const armGeo = new THREE.BoxGeometry(poleX - headX + 0.5, 0.1, 0.14);
  const headGeo = new THREE.BoxGeometry(1.0, 0.12, 0.34);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const heads = new THREE.InstancedMesh(headGeo, emitMaterial(shared, new THREE.Color(5.0, 3.2, 1.6), lampRange), lampCount);
  const glowPos = new Float32Array(lampCount * 3);
  n = 0;
  dummy.scale.set(1, 1, 1);
  for (const c of CHUNKS) {
    for (let i = 0; i < perChunk; i++) {
      const z = -(i + 0.5) * track.lampSpacingM + c * L;
      for (const s of [-1, 1]) {
        dummy.position.set(s * poleX, 0, z);
        dummy.updateMatrix();
        poles.setMatrixAt(n, dummy.matrix);
        dummy.position.set(s * (poleX + headX - 0.5) * 0.5, H, z);
        dummy.updateMatrix();
        arms.setMatrixAt(n, dummy.matrix);
        dummy.position.set(s * headX, H - 0.08, z);
        dummy.updateMatrix();
        heads.setMatrixAt(n, dummy.matrix);
        glowPos.set([s * headX, H - 0.2, z], n * 3);
        n++;
      }
    }
  }
  for (const m of [poles, arms, heads]) {
    m.frustumCulled = false;
    scene.add(m);
  }
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const glowMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    uniforms: { uFogDensity: shared.uFogDensity, ...rangeUniforms(shared, { show: [-1e9, ranges.tunnelStart - 10] }), uScale: { value: 500 }, uSize: { value: 2.6 }, uColor: { value: new THREE.Color(1.0, 0.6, 0.26) } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glows = new THREE.Points(glowGeo, glowMat);
  glows.frustumCulled = false;
  scene.add(glows);

  return {
    sky,
    glows,
    followers,
    glowMat,
    // 길가 건물 목록 (기울이는 연출용)
    front: layout.buildings.map((b, i) => ({ i, side: b.front, d: -b.z, depth: b.d, w: b.w, h: b.h })).filter((b) => b.side),
    // leanOf(코스 구간 번호, 건물 번호) → 각도. 화면에 나와 있는 건물에만 적용한다.
    updateLeans(base, leanOf) {
      let changed = false;
      const count = layout.buildings.length;
      CHUNKS.forEach((c, ci) => {
        const k = Math.round(base / L) - c;
        for (let i = 0; i < count; i++) {
          if (!layout.buildings[i].front) continue;
          const n = ci * count + i;
          const v = Math.fround(leanOf(k, i));
          if (leans.array[n] !== v) {
            leans.array[n] = v;
            changed = true;
          }
        }
      });
      if (changed) leans.needsUpdate = true;
    },
    // 차를 따라다니는 것들 위치 갱신 (distance: 코스 거리)
    follow(carZ, distance) {
      sky.position.set(0, 0, carZ);
      // 도심이 등 뒤로 사라진 뒤에는 건물·간판·가로수를 아예 그리지 않는다
      const inCity = distance < ranges.cityEnd + 60;
      for (const m of [buildings, signs, ...trees]) m.visible = inCity;
      skyMat.uniforms.uHills.value = Math.max(0, Math.min(1, (distance - ranges.cityEnd + 60) / 160));
      followers.position.z = carZ - 550;
    },
    setViewportHeight(px) {
      glowMat.uniforms.uScale.value = px;
    },
  };
}
