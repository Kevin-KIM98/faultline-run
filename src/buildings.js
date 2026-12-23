// 거리의 건물: 상자 여러 개(몸통, 처마, 돌출창, 차양, 간판)를 한 번에 그린다.
// 창과 상가는 시선 방향을 계산해 벽 안으로 실제 깊이만큼 파인 것처럼 보이게 한다 (텍스처·모델 파일 없음).
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, BEND_GLSL, mulberry32 } from './shared.js';
import { rangeUniforms } from './materials.js';

// 구간 번호 → z 오프셋 = 번호 × 300m (차는 늘 0번 구간 안). 차 뒤쪽(1번)을 맨 끝에 두어, 앞만 볼 때는 개수를 줄여 그리지 않는다
export const CHUNKS = [0, -1, -2, 1];
export const drawnCount = (mesh, behind) => (mesh.instanceMatrix.count / CHUNKS.length) * (behind ? CHUNKS.length : CHUNKS.length - 1);
const FLOOR = 3.6; // 한 층 높이
const BASE = 5.1; // 1층 상가 높이
const KIND = { body: 0, trim: 1, bay: 2, awning: 3, blade: 4, fascia: 5, back: 6 };
const STYLE = { stone: 0, brick: 1, tower: 2, flat: 3 };

const VERT = /* glsl */ `
attribute vec4 aInfo; // 씨앗, 종류, 양식, 간판 번호
attribute vec3 aTint;
attribute float aLean; // 길 쪽으로 기울어진 각도 (무너지는 건물)
uniform float uFaceX;  // 길가 건물 앞면의 x
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vTint;
flat varying vec3 vN;
flat varying vec4 vInfo;
${BEND_GLSL}
void main() {
  vec3 p = position;
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float s = sign(c.x);
  // 차양은 길 쪽 끝이 아래로 처진다
  if (aInfo.y > 2.5 && aInfo.y < 3.5) p.y -= max(0.0, -p.x * s + 0.5) * 3.2;
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  // 무늬(vWorld)는 그대로 두고 모양만 앞면 아래 모서리를 축으로 넘어뜨린다
  vec3 q = wp.xyz;
  if (aLean > 0.0) {
    float ca = cos(aLean);
    float sa = sin(aLean) * s;
    vec2 r = q.xy - vec2(s * uFaceX, 0.0);
    q.xy = vec2(s * uFaceX + r.x * ca - r.y * sa, r.x * sa + r.y * ca - aLean * 3.0);
  }
  vPos = bendPos(q);
  vN = normal;
  vInfo = aInfo;
  vLocal = position;
  vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  // 도심이 끝난 뒤(해안도로·터널)와 끊긴 도로 옆에는 건물을 세우지 않는다
  if (courseHidden(c.z)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uRand;
uniform sampler2D uNoise;
uniform sampler2D uSigns;
uniform float uLoop;
uniform float uFaceX;
varying vec3 vWorld;
varying vec3 vPos;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vTint;
flat varying vec3 vN;
flat varying vec4 vInfo;
${SKY_GLSL}
${FOG_GLSL}

// 네모(아래 두 모서리)와 둥근 윗변을 가진 구멍. 안쪽이면 1
float hole(vec2 p, vec2 half_, float top, float arch, float aa) {
  float x = abs(p.x);
  float roof = top;
  if (arch > 0.0) {
    float k = min(1.0, x / half_.x);
    roof = top - arch * (1.0 - sqrt(max(0.0, 1.0 - k * k)));
  }
  return smoothstep(half_.x + aa, half_.x - aa, x) * smoothstep(-aa, aa, p.y) * smoothstep(roof + aa, roof - aa, p.y);
}

void main() {
  vec3 N = vN;
  float kind = vInfo.y;
  float style = vInfo.z;
  vec3 toP = vPos - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  float wallFace = 1.0 - step(0.5, abs(N.y));
  bool front = abs(N.x) > 0.5;
  float y = vWorld.y;
  // u = 벽을 따라 가는 거리. 창 칸(2.4m)에 맞춰져 있다
  float u = front ? mod(-vWorld.z, uLoop) : abs(vWorld.x) - uFaceX;
  vec2 dir = vec2(front ? -V.z : V.x * sign(vWorld.x), V.y);
  float into = max(0.08, -dot(V, N));

  // ── 빛: 한쪽은 햇빛, 맞은편은 그늘. 앞 건물 그림자가 벽 아래쪽을 가린다
  vec4 slow = texture2D(uNoise, vec2(vWorld.z / 150.0, 0.37));
  float shade = 4.0 + 20.0 * smoothstep(0.35, 0.65, slow.r);
  float key = max(dot(N, vec3(-0.80, 0.52, 0.30)), 0.0) * smoothstep(shade - 0.5, shade + 0.5, y);
  float skyUp = smoothstep(-3.0, 40.0, y);
  vec3 light = mix(CITY_LOW, CITY_HIGH, skyUp) * (N.y < -0.5 ? 0.42 : 1.0) + CITY_KEY * key;
  // 노면에 반사된 빛
  light += CITY_BOUNCE * exp(-y / 5.0);

  vec4 st = texture2D(uNoise, vec2(u / 25.0 + vInfo.x, y / 37.0));
  vec4 st2 = texture2D(uNoise, vec2(u / 3.0, y / 24.0 + vInfo.x)); // 빗물 자국 (세로로 길다)
  vec3 wall = vTint * (0.74 + 0.42 * st.r) * (0.84 + 0.28 * st2.g);
  vec3 col;

  if (kind > 3.5 && kind < 5.5) {
    // 간판: 0~7 세로, 8~23 가로
    vec2 uv = vec2(front ? 0.5 - N.x * vLocal.z : 0.5 + N.z * vLocal.x, vLocal.y);
    float n = vInfo.w;
    vec2 at = kind < 4.5 ? vec2((n + uv.x) / 8.0, 0.5 + uv.y * 0.5) : vec2((floor(n / 8.0) + uv.x) * 0.5, (7.0 - mod(n, 8.0) + uv.y) / 16.0);
    vec3 face = texture2D(uSigns, at).rgb;
    bool shows = kind < 4.5 ? !front : front;
    col = shows && wallFace > 0.5 ? face * (light * SIGN_LIGHT.x + SIGN_LIGHT.y) : vec3(0.05) * light;
  } else if (kind > 2.5 && kind < 3.5) {
    // 차양: 줄무늬 천
    float stripe = step(0.5, fract(u / 0.8));
    col = mix(vTint, mix(vTint, vec3(0.80, 0.74, 0.62), 0.85), stripe * step(0.5, fract(vInfo.x * 5.0)));
    col *= (N.y < -0.5 ? 0.20 : 1.0) * (light + vec3(0.12));
  } else if (kind > 0.5 && kind < 1.5) {
    // 처마·돌림띠: 층층이 접힌 돌
    float h = vLocal.y;
    float yy = h * vSize.y;
    float fold = smoothstep(0.42, 0.46, h) - 0.65 * smoothstep(0.70, 0.74, h) + 0.75 * smoothstep(0.82, 0.86, h);
    float far = clamp(dist / 120.0, 0.0, 1.0);
    col = wall * mix(0.55 + 0.6 * fold, 0.9, max(1.0 - wallFace, far));
    // 처마 밑 작은 받침돌
    if (vSize.y > 0.8 && wallFace > 0.5) col *= 1.0 - (1.0 - far) * 0.55 * step(h, 0.40) * step(0.5, fract(u / 0.6));
    col *= light;
    #ifdef LOOK_NEON
      // 네온: 건물마다 다른 색의 줄이 처마를 두른다
      float hue = fract(vInfo.x * 7.31);
      vec3 tube = hue < 0.36 ? vec3(3.0, 0.22, 1.5) : hue < 0.70 ? vec3(0.18, 1.7, 3.0) : vec3(1.5, 0.35, 3.2);
      float glow = step(vSize.y, 1.35) * step(0.42, fract(vInfo.x * 3.7)) * wallFace;
      col += tube * glow * (0.10 + 0.90 * smoothstep(0.10, 0.03, abs(h - 0.5)));
    #endif
  } else {
    float back = step(5.5, kind);
    float bay = step(1.5, kind) * (1.0 - back);
    float isBrick = step(0.5, style) * step(style, 1.5);
    float isTower = step(1.5, style) * step(style, 2.5);
    float isStone = 1.0 - step(0.5, style);

    // ── 벽 무늬: 돌 쌓기 / 벽돌
    float rowH = mix(isStone > 0.5 ? 0.9 : 1.8, 0.24, isBrick);
    float rows = y / rowH;
    float rw = fwidth(rows);
    float near = clamp(1.0 - rw * 1.6, 0.0, 1.0);
    float mortar = 1.0 - smoothstep(0.06, 0.06 + rw + 0.02, fract(rows));
    float brickX = u / (rowH * 2.4) + 0.5 * mod(floor(rows), 2.0);
    float bw = fwidth(brickX);
    mortar = max(mortar, (1.0 - smoothstep(0.04, 0.04 + bw + 0.01, fract(brickX))) * clamp(1.0 - bw * 1.6, 0.0, 1.0));
    wall *= 1.0 - mortar * near * mix(0.30, 0.22, isBrick);
    float one = texture2D(uRand, (vec2(floor(brickX), floor(rows)) + 0.5) / 64.0).r;
    wall *= 1.0 + (one - 0.5) * near * mix(0.12, 0.38, isBrick);
    vec3 stone = mix(vTint, vec3(0.62, 0.56, 0.45), isBrick * 0.85); // 창틀·띠에 쓰는 밝은 돌

    // ── 구멍(창·아치) 고르기: 아래쪽은 상가, 위는 창
    float ground = (1.0 - bay) * (1.0 - back) * step(y, ${BASE.toFixed(1)});
    vec2 p;       // 구멍 아래 가운데를 (0,0)으로 한 위치 (m)
    vec2 half_;   // 반폭
    float top;
    float arch = 0.0;
    float depth;
    vec2 id;
    if (ground > 0.5) {
      float c = u / 4.8;
      id = vec2(floor(c), 0.0);
      p = vec2((fract(c) - 0.5) * 4.8, y - 0.45);
      bool arcade = isBrick < 0.5 && style < 2.5;
      half_ = vec2(arcade ? 1.75 : 2.1, 0.0);
      top = arcade ? 3.95 : 2.75;
      arch = arcade ? 1.75 : 0.0;
      depth = arcade ? 1.1 : 0.45;
    } else {
      vec2 c = vec2(u / 2.4, (y - ${BASE.toFixed(1)}) / ${FLOOR.toFixed(1)});
      id = floor(c);
      p = vec2((fract(c.x) - 0.5) * 2.4, fract(c.y) * ${FLOOR.toFixed(1)} - 0.75);
      half_ = vec2(0.66, 0.0);
      top = 2.15;
      depth = 0.38;
      if (isTower > 0.5) { half_.x = 0.80; p.y += 0.75; top = ${FLOOR.toFixed(1)} + 0.1; depth = 0.55; }
      if (isStone > 0.5 && mod(id.y, 4.0) > 2.5) { arch = 0.66; top = 2.5; }
      if (bay > 0.5) { half_.x = 0.88; top = 2.3; depth = 0.16; }
    }
    float aa = max(length(vec2(fwidth(u), fwidth(y))) * 0.6, 0.004);
    float detail = clamp(1.25 - aa * 3.2, 0.0, 1.0);
    float open = hole(p, half_, top, arch, aa) * wallFace;
    if (y < 0.0 || vLocal.y * vSize.y > vSize.y - 0.7 || (bay > 0.5 && !front)) open = 0.0;

    // ── 안으로 파인 깊이: 시선이 구멍 안쪽 벽에 닿는지, 유리에 닿는지
    vec2 q = p + dir / into * depth;
    float glassIn = hole(q, half_, top, arch, aa * 1.4);
    vec4 r = texture2D(uRand, (id + vec2(floor(vInfo.x * 64.0), 0.0) + 0.5) / 64.0);

    // 창틀 돌: 구멍 둘레의 밝은 테두리, 아래 턱
    float rim = hole(p + vec2(0.0, 0.22), half_ + vec2(0.20, 0.0), top + 0.42, arch, aa) * wallFace * (1.0 - open);
    if (isTower > 0.5 && ground < 0.5) rim = 0.0;
    if (bay > 0.5 && !front) rim = 0.0;
    wall = mix(wall, stone * (0.92 + 0.2 * st2.r), rim * mix(0.55, 0.95, isBrick) * detail);
    // 창턱이 벽에 드리우는 그림자
    float under = smoothstep(half_.x + 0.3, half_.x + 0.2, abs(p.x)) * smoothstep(-0.62, -0.24, p.y) * step(p.y, -0.22);
    wall *= 1.0 - 0.42 * under * (1.0 - ground) * (1.0 - isTower) * detail * wallFace;
    // 탑 양식: 세로 기둥이 튀어나온 명암
    if (isTower > 0.5) wall *= 1.0 - detail * 0.22 * smoothstep(1.02, 1.2, abs(p.x)) + detail * 0.12 * smoothstep(0.98, 0.9, abs(p.x));
    // 처마 바로 아래와 땅에 닿는 곳의 어둠
    float drop = (1.0 - vLocal.y) * vSize.y;
    wall *= mix(1.0, mix(0.42, 1.0, smoothstep(0.0, 2.6, drop)), (1.0 - back) * wallFace);
    wall *= mix(0.62, 1.0, smoothstep(0.0, 1.6, y));
    col = wall * light;

    // ── 구멍 옆면
    vec3 jambLight = light * (abs(q.x) > half_.x ? 0.55 : q.y < 0.0 ? 1.15 : 0.22);
    vec3 jamb = stone * 0.85 * jambLight;

    // ── 유리: 어두운 실내 + 하늘·건너편 건물 반사
    vec3 R = reflect(V, N);
    float F = 0.06 + 0.60 * pow(1.0 - into, 3.0);
    vec3 mirror = min(skyColor(normalize(vec3(R.x, abs(R.y) + 0.03, R.z))), vec3(1.6));
    float opposite = smoothstep(0.50, 0.18, abs(R.y) + 0.10 * r.g); // 건너편 건물이 비치는 부분
    mirror = mix(mirror, vec3(0.20, 0.17, 0.13), opposite * 0.8);
    vec3 inside = vec3(0.020, 0.021, 0.022) * (0.6 + r.g);
    float lit = step(LIT_FROM, r.r);
    if (ground > 0.5) {
      // 상가 실내: 천장 쪽이 밝은 따뜻한 불빛과 진열대 그림자
      float h = clamp(q.y / top, 0.0, 1.0);
      vec3 warm = mix(vec3(1.0, 0.66, 0.34), vec3(0.75, 0.85, 0.95), step(0.75, r.b));
      float shelf = texture2D(uNoise, vec2(q.x / 3.0 + r.g, q.y / 5.0)).b;
      inside = warm * (0.03 + 0.34 * step(0.45, r.r) * h * h * smoothstep(0.35, 0.6, shelf + h * 0.4));
    } else {
      // 블라인드가 반쯤 내려온 창, 가끔 불 켜진 창
      float blind = step(top * (0.35 + 0.65 * r.b), q.y) * step(0.45, r.g);
      inside = mix(inside, vec3(0.30, 0.27, 0.21) * light, blind * 0.75);
      inside = mix(inside, vec3(1.0, 0.70, 0.36) * 0.9, lit);
    }
    vec3 glass = inside * (1.0 - F) + mirror * F;
    // 창살
    float bar;
    if (ground > 0.5) bar = max(smoothstep(0.06 + aa, 0.06 - aa, abs(abs(q.x) - half_.x * 0.45)), smoothstep(0.06 + aa, 0.06 - aa, abs(q.y - 2.15)));
    else bar = max(smoothstep(0.035 + aa, 0.035 - aa, abs(q.x)), smoothstep(0.045 + aa, 0.045 - aa, abs(q.y - top * 0.5)));
    bar = max(bar, smoothstep(half_.x - 0.10 - aa, half_.x - 0.06, abs(q.x)));
    vec3 frame = mix(stone * 0.9, vec3(0.05, 0.05, 0.045), max(ground, isTower)) * light;
    glass = mix(glass, frame, bar * detail * 0.9);
    // 탑 양식: 층 사이 검은 금속판
    if (isTower > 0.5 && ground < 0.5) glass = mix(glass, vTint * 0.42 * light, smoothstep(0.95 + aa, 0.95 - aa, fract((y - ${BASE.toFixed(1)}) / ${FLOOR.toFixed(1)}) * ${FLOOR.toFixed(1)}));
    glass *= mix(0.45, 1.0, smoothstep(top, top - 0.55, q.y)); // 위 테두리 그늘

    vec3 hollow = mix(jamb, glass, max(glassIn, 1.0 - detail));
    col = mix(col, hollow, open);
    // 옥상
    col = mix(col, vec3(0.16, 0.15, 0.13) * light, 1.0 - wallFace);
  }

  col = applyFog(col, V, dist);
  gl_FragColor = vec4(col, 1.0);
}
`;

// 간판 글자: 흔한 업종 이름만 쓴다 (실제 상호 아님). 위 절반 = 세로 8개, 아래 절반 = 가로 16개
const BLADES = [['약국', '#1d6b4a'], ['HOTEL', '#8c2420'], ['카페', '#5a3a22'], ['극장', '#9a2a1c'], ['서점', '#22405c'], ['DINER', '#1f5a5c'], ['식당', '#a34a18'], ['BOOKS', '#3c4a2a']];
const FASCIAS = [['꽃집 FLOWERS', '#2f5a3c'], ['빵집 BAKERY', '#7a4a20'], ['약국 PHARMACY', '#1d6b4a'], ['커피 COFFEE', '#3a2a20'], ['서점 BOOKS', '#22405c'], ['세탁소 LAUNDRY', '#2c5c74'], ['식당 DINER', '#8c2a1c'], ['이발소 BARBER', '#5c2030'], ['은행 BANK', '#2a2c30'], ['시장 MARKET', '#4a5a24'], ['전자 RADIO', '#1c3a4c'], ['구두 SHOES', '#4c2c1c'], ['시계 CLOCKS', '#3a3424'], ['악기 MUSIC', '#4c2444'], ['사진 PHOTO', '#24343c'], ['양복 TAILOR', '#26262c']];
function signAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  const font = 'Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  BLADES.forEach(([word, color], i) => {
    const x = i * 128;
    g.fillStyle = color;
    g.fillRect(x, 0, 128, 512);
    g.strokeStyle = '#efe6cf';
    g.lineWidth = 6;
    g.strokeRect(x + 10, 10, 108, 492);
    g.fillStyle = '#fbf3dd';
    const letters = [...word];
    const size = Math.min(92, 440 / letters.length);
    g.font = `800 ${size}px ${font}`;
    letters.forEach((l, k) => g.fillText(l, x + 64, 256 + (k - (letters.length - 1) / 2) * (460 / Math.max(3, letters.length))));
  });
  FASCIAS.forEach(([word, color], i) => {
    const x = Math.floor(i / 8) * 512;
    const y = 512 + (i % 8) * 64;
    g.fillStyle = color;
    g.fillRect(x, y, 512, 64);
    g.fillStyle = '#f6ead0';
    g.font = `800 38px ${font}`;
    g.fillText(word, x + 256, y + 34);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const PALETTE = {
  stone: [0xc2b498, 0xb2a78f, 0xcabfa8, 0xa29883],
  brick: [0x80483a, 0x6e4438, 0x8c5a46, 0x5f423a],
  tower: [0xb8ac94, 0xa09786, 0xc0b49c],
  flat: [0xcdbd98, 0x9fa58c, 0xb8a078, 0xc2a08a],
};

// 300m 구간 하나의 건물 배치. 창 칸(2.4m)에 맞추고 사거리는 비워 둔다.
export function planBlocks(track, roadHalf) {
  const rnd = mulberry32(track.seed);
  const L = track.loopLengthM;
  const C = track.cellM;
  const face = roadHalf + track.sidewalkWidthM;
  const lots = [];
  const cross = track.crossingsM;
  for (const s of [-1, 1]) {
    let last = '';
    cross.forEach(([, from], k) => {
      const to = k + 1 < cross.length ? cross[k + 1][0] : cross[0][0] + L;
      let cell = Math.round(from / C);
      const end = Math.round(to / C);
      const first = cell;
      while (cell < end) {
        let n = 2 * (4 + Math.floor(rnd() * 4)); // 8~14칸 (아치 하나가 두 칸)
        if (end - cell - n < 8) n = end - cell;
        const names = ['stone', 'brick', 'tower', 'flat'].filter((x) => x !== last);
        const style = names[Math.floor(rnd() * names.length)];
        last = style;
        const floors = style === 'tower' ? 14 + Math.floor(rnd() * 14) : style === 'stone' ? 5 + Math.floor(rnd() * 6) : 4 + Math.floor(rnd() * 4);
        const corner = cell === first || cell + n >= end;
        const h = BASE + floors * FLOOR + 0.9;
        const w = corner ? 48 : 18 + rnd() * 10; // 사거리 모퉁이는 옆길을 따라 길다
        const tints = PALETTE[style];
        // 300m를 넘어간 블록은 앞으로 당겨 제 구간에 넣는다. 그래야 뒤쪽 구간을 안 그려도 차 옆 건물이 사라지지 않는다
        const at = cell + n / 2 >= L / C ? cell - Math.round(L / C) : cell;
        lots.push({ side: s, d: (at + n / 2) * C, depth: n * C, w, h, x: s * (face + w / 2), style, seed: rnd(), tint: tints[Math.floor(rnd() * tints.length)], cell: at, cells: n, floors, corner });
        cell += n;
      }
    });
    // 뒷줄 고층 건물 (윤곽선용)
    for (let i = 0; i < 6; i++) {
      const w = 26 + rnd() * 18;
      lots.push({ side: 0, d: i * 50 + 6 + rnd() * 20, depth: 24 + rnd() * 16, w, h: 70 + rnd() * 120, x: s * (66 + rnd() * 50 + w / 2), style: rnd() < 0.7 ? 'tower' : 'stone', seed: rnd(), tint: 0x9c927c });
    }
  }
  return lots;
}

// 건물 하나를 상자 여러 개로 나눈다. 앞면(길 쪽)은 x = side × faceX
function partsOf(b, faceX, rnd, C) {
  const out = [];
  const st = STYLE[b.style];
  const push = (kind, x, y, d, w, h, depth, tint = b.tint, sign = 0) => out.push({ kind, x, y, z: -d, w, h, depth, tint, style: st, seed: b.seed, sign });
  if (!b.side) {
    push(KIND.back, b.x, 0, b.d, b.w, b.h, b.depth);
    push(KIND.trim, b.x, b.h, b.d, b.w + 1.2, 2.2, b.depth + 1.2);
    push(KIND.back, b.x, b.h, b.d, b.w * 0.55, 10 + 14 * b.seed, b.depth * 0.55);
    return out;
  }
  const s = b.side;
  const trimTint = b.style === 'brick' ? 0xd8ccb0 : b.tint;
  // 앞으로 튀어나온 상자: out만큼 나오고 뒤는 벽 속에 묻힌다
  const ledge = (kind, y, h, over, d = b.d, depth = b.depth + over * 0.6, tint = trimTint, sign = 0) => push(kind, s * (faceX - over / 2 + 0.2), y, d, over + 0.4, h, depth, tint, sign);
  push(KIND.body, b.x, 0, b.d, b.w, b.h, b.depth);
  // 처마는 옆면까지 두른다
  push(KIND.trim, b.x, b.h - 0.9, b.d, b.w + 1.8, 1.3, b.depth + 0.9, trimTint);
  push(KIND.trim, b.x, b.h - 2.0, b.d, b.w + 0.7, 0.4, b.depth + 0.35, trimTint);
  push(KIND.trim, b.x, BASE - 0.55, b.d, b.w + 0.9, 0.55, b.depth + 0.3, trimTint);
  const start = b.cell * C;
  if (b.style === 'tower') {
    // 위로 갈수록 좁아지는 계단형 꼭대기 + 앞면 세로 기둥
    push(KIND.back, b.x + s * 2, b.h, b.d, b.w - 8, 5 * FLOOR, b.depth * 0.66);
    push(KIND.trim, b.x + s * 2, b.h + 5 * FLOOR, b.d, b.w - 7, 1.2, b.depth * 0.66 + 1);
    for (let i = 0; i <= b.cells; i += 2) ledge(KIND.trim, BASE, b.h - BASE - 1, 0.35, start + i * C, 0.7, b.tint);
  } else {
    // 옥상 난간과 물탱크
    push(KIND.trim, b.x, b.h + 0.4, b.d, b.w + 0.2, 0.8, b.depth - 0.1, trimTint);
    if (b.seed > 0.45) push(KIND.trim, s * (faceX + 7), b.h, b.d + (b.seed - 0.7) * 8, 3.4, 4.2, 3.4, 0x5c4634);
  }
  if (b.style === 'stone') {
    const mid = BASE + Math.floor(b.floors / 2) * FLOOR;
    push(KIND.trim, b.x, mid - 0.25, b.d, b.w + 0.7, 0.45, b.depth + 0.35, trimTint);
    if (b.cells >= 10) for (const e of [0.6, b.cells - 0.6]) ledge(KIND.trim, BASE, b.h - BASE - 1.8, 0.3, start + e * C, 1.0, b.tint); // 모서리 기둥
  }
  if (b.style === 'flat' || (b.style === 'brick' && b.seed > 0.4)) {
    // 돌출창: 두 칸씩 튀어나온다
    for (let i = 2; i + 2 <= b.cells - 1; i += 4) {
      const d = start + (i + 1) * C;
      const hb = b.h - BASE - 3.2;
      ledge(KIND.bay, BASE + 0.2, hb, 1.0, d, 2 * C - 0.3, b.style === 'brick' ? 0xb8a888 : b.tint);
      ledge(KIND.trim, BASE + 0.2 + hb, 0.5, 1.25, d, 2 * C + 0.1);
      ledge(KIND.trim, BASE - 0.05, 0.45, 1.2, d, 2 * C + 0.05);
    }
  }
  // 상가: 가로 간판과 차양 (아치 상가인 석조·탑 양식은 간판만 드물게)
  const shops = b.style === 'brick' || b.style === 'flat';
  for (let i = 0; i < b.cells; i += 2) {
    const d = start + (i + 1) * C;
    const r = rnd();
    if (shops && r < 0.75) ledge(KIND.fascia, 3.55, 0.6, 0.16, d, 4.2, 0xffffff, Math.floor(rnd() * 16));
    if (shops && r < 0.5) ledge(KIND.awning, 3.3, 0.16, 1.5, d, 4.1, [0x7a2a20, 0x2c5040, 0x274058, 0x8a5a24][Math.floor(rnd() * 4)]);
  }
  // 세로 간판
  if (rnd() < 0.65) {
    const h = 4.4;
    push(KIND.blade, s * (faceX - 0.95), BASE + 1.2 + rnd() * 3, start + (1 + Math.floor(rnd() * (b.cells - 2))) * C, 1.1, h, 0.28, 0xffffff, Math.floor(rnd() * BLADES.length));
  }
  return out;
}

export function createBuildings({ scene, track, shared, noiseTex, randTex, ranges }) {
  const L = track.loopLengthM;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const faceX = roadHalf + track.sidewalkWidthM;
  const lots = planBlocks(track, roadHalf);
  const rnd = mulberry32(track.seed + 5);
  const parts = [];
  for (const b of lots) {
    b.from = parts.length;
    parts.push(...partsOf(b, faceX, rnd, track.cellM));
    b.to = parts.length;
  }
  const count = parts.length * CHUNKS.length;
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const info = new Float32Array(count * 4);
  const tints = new Float32Array(count * 3);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uSunDir: shared.uSunDir,
      uFogDensity: shared.uFogDensity,
      ...rangeUniforms(shared, { show: [-1e9, ranges.cityEnd - 25], hide: [ranges.gap[0] - 25, ranges.gap[1] + 25] }),
      uRand: { value: randTex },
      uNoise: { value: noiseTex },
      uSigns: { value: signAtlas() },
      uLoop: { value: L },
      uFaceX: { value: faceX },
    },
  });
  const mesh = new THREE.InstancedMesh(geo, material, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let n = 0;
  for (const c of CHUNKS) {
    for (const p of parts) {
      dummy.position.set(p.x, p.y, p.z + c * L);
      dummy.scale.set(p.w, p.h, p.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      info.set([p.seed, p.kind, p.style, p.sign], n * 4);
      color.set(p.tint);
      tints.set([color.r, color.g, color.b], n * 3);
      n++;
    }
  }
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
  const leans = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aLean', leans);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1; // 차·장애물 다음, 도로보다 먼저
  scene.add(mesh);

  return {
    mesh,
    // 길가 건물 목록 (기울이는 연출용)
    front: lots.map((b, i) => ({ i, side: b.side, d: b.d, depth: b.depth, w: b.w, h: b.h })).filter((b, i) => b.side && !lots[i].corner), // 모퉁이 건물은 옆면 밑이 들려 보이므로 기울이지 않는다
    // leanOf(코스 구간 번호, 건물 번호) → 각도. 건물에 딸린 처마·간판도 함께 기운다.
    updateLeans(base, leanOf) {
      let changed = false;
      CHUNKS.forEach((c, ci) => {
        const k = Math.round(base / L) - c;
        for (let i = 0; i < lots.length; i++) {
          if (!lots[i].side) continue;
          const v = Math.fround(leanOf(k, i));
          const from = ci * parts.length + lots[i].from;
          if (leans.array[from] === v) continue;
          leans.array.fill(v, from, ci * parts.length + lots[i].to);
          changed = true;
        }
      });
      if (changed) leans.needsUpdate = true;
    },
  };
}
