// 여러 재질이 함께 쓰는 것: 하늘 색 계산식, 안개, 코드로 만든 노이즈 텍스처
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

// 방향 → 노을 하늘 색. 하늘 돔, 건물 유리, 낮음 화질 노면 반사가 같은 식을 쓴다.
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  float t = pow(h, 0.5);
  vec3 horizon = vec3(0.98, 0.76, 0.43);
  vec3 mid = vec3(0.64, 0.55, 0.40);
  vec3 zenith = vec3(0.27, 0.32, 0.36);
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.42, t));
  c = mix(c, zenith, smoothstep(0.32, 1.0, t));
  float sd = max(dot(d, uSunDir), 0.0);
  c += vec3(1.0, 0.62, 0.26) * pow(sd, 5.0) * 0.30;
  c += vec3(1.0, 0.76, 0.42) * pow(sd, 48.0) * 0.7;
  c += vec3(1.0, 0.86, 0.62) * smoothstep(0.99925, 0.99975, sd) * 12.0;
  c = mix(c, vec3(0.10, 0.07, 0.06), smoothstep(0.0, -0.12, d.y));
  return c;
}
`;

// 커브: 차보다 앞쪽에 있는 것을 거리의 제곱만큼 옆으로 민다 (도로가 휘어 보인다).
// uBend = (휨 세기 1/2R, 휨 기준 z = 차 위치, 되감기 기준 거리, 안 씀)
// 코스 거리 = uBend.z - (휘기 전 z). 재질마다 uShow(보이는 거리 범위)·uHide(잘라낼 거리 범위)를 가진다.
export const BEND_GLSL = /* glsl */ `
uniform vec4 uBend;
uniform vec2 uShow;
uniform vec2 uHide;
bool courseHidden(float z) {
  float along = uBend.z - z;
  return along < uShow.x || along > uShow.y || (along > uHide.x && along < uHide.y);
}
vec3 bendPos(vec3 p) {
  float d = max(0.0, uBend.y - p.z);
  p.x += uBend.x * d * d;
  return p;
}
`;

// 거리 안개. 해 쪽을 볼수록 안개가 금빛으로 밝아진다.
export const FOG_GLSL = /* glsl */ `
uniform float uFogDensity;
vec3 applyFog(vec3 col, vec3 viewDir, float dist) {
  float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  // skyColor(지평선 바로 위)를 풀어 쓴 것. 높이가 고정이라 해 쪽 밝기만 계산하면 된다 (하늘 색을 바꾸면 함께 바꾼다)
  float sd = max(dot(normalize(vec3(viewDir.x, 0.035, viewDir.z)), uSunDir), 0.0);
  float sd2 = sd * sd;
  float sd4 = sd2 * sd2;
  vec3 fog = vec3(0.8377, 0.6721, 0.4174) + vec3(0.300, 0.186, 0.078) * sd4 * sd + vec3(0.70, 0.532, 0.294) * pow(sd, 48.0);
  return mix(col, min(fog, vec3(1.02, 0.76, 0.43)), f);
}
`;

export { mulberry32 };

// 이어 붙여도 경계가 보이지 않는 노이즈 (256×256, 채널마다 다른 무늬)
export function makeNoiseTexture(renderer, seed = 7) {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const octaves = [
    { cells: 4, amp: 0.5 },
    { cells: 8, amp: 0.25 },
    { cells: 16, amp: 0.15 },
    { cells: 32, amp: 0.1 },
  ];
  for (let ch = 0; ch < 4; ch++) {
    const rnd = mulberry32(seed * 131 + ch * 977);
    const lattices = octaves.map((o) => {
      const g = new Float32Array(o.cells * o.cells);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      return g;
    });
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let v = 0;
        for (let o = 0; o < octaves.length; o++) {
          const c = octaves[o].cells;
          const fx = (x / N) * c;
          const fy = (y / N) * c;
          const x0 = Math.floor(fx);
          const y0 = Math.floor(fy);
          let tx = fx - x0;
          let ty = fy - y0;
          tx = tx * tx * (3 - 2 * tx);
          ty = ty * ty * (3 - 2 * ty);
          const x1 = (x0 + 1) % c;
          const y1 = (y0 + 1) % c;
          const g = lattices[o];
          const a = g[y0 * c + x0] + (g[y0 * c + x1] - g[y0 * c + x0]) * tx;
          const b = g[y1 * c + x0] + (g[y1 * c + x1] - g[y1 * c + x0]) * tx;
          v += (a + (b - a) * ty) * octaves[o].amp;
        }
        data[(y * N + x) * 4 + ch] = Math.max(0, Math.min(255, Math.round(v * 255)));
      }
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

// 조각난 도로판 무늬 (이어 붙여도 경계가 없다): R = 가장 가까운 금까지의 거리, G = 판마다 다른 밝기, B·A = 판의 기울기
export function makeSlabTexture(renderer, seed = 11) {
  const N = 256;
  const G = 7; // 한 변의 판 수
  const rnd = mulberry32(seed);
  const cells = Array.from({ length: G * G }, () => [rnd(), rnd(), rnd(), rnd(), rnd()]);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // 금이 자로 그은 듯 곧지 않게 좌표를 살짝 비튼다
      const wob = (k) => Math.sin(((x * k + y) / N) * Math.PI * 2 * 3) * 0.035 + Math.sin(((y * k - x) / N) * Math.PI * 2 * 8) * 0.018;
      const px = (x / N) * G + wob(1);
      const py = (y / N) * G + wob(2);
      let near = [9, null, 0, 0];
      const found = [];
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(px) + i;
          const cy = Math.floor(py) + j;
          const c = cells[(((cy % G) + G) % G) * G + (((cx % G) + G) % G)];
          const dx = cx + c[0] - px;
          const dy = cy + c[1] - py;
          const d = dx * dx + dy * dy;
          found.push([d, c, dx, dy]);
          if (d < near[0]) near = [d, c, dx, dy];
        }
      }
      let edge = 9;
      for (const f of found) {
        if (f[1] === near[1]) continue;
        const ex = f[2] - near[2];
        const ey = f[3] - near[3];
        edge = Math.min(edge, ((f[2] + near[2]) * ex + (f[3] + near[3]) * ey) / 2 / Math.hypot(ex, ey));
      }
      data.set([Math.min(255, Math.max(0, edge) * 640), near[1][2] * 255, near[1][3] * 255, near[1][4] * 255], (y * N + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

// 칸마다 고정된 난수를 뽑는 용도 (창문 불빛 등)
export function makeRandomTexture(seed = 3) {
  const N = 64;
  const rnd = mulberry32(seed);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rnd() * 256);
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

// 부드러운 원형 점 (가로등 빛무리, 차 아래 그림자)
export function makeSoftDotTexture(inner = 0.0, power = 2.0) {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N - 0.5;
      const dy = (y + 0.5) / N - 0.5;
      const r = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const a = Math.pow(Math.max(0, 1 - Math.max(0, r - inner) / (1 - inner)), power);
      const i = (y * N + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}
