// 주인공 차: 코드로 만든 독자 디자인 (실제 차종을 본뜨지 않음, 로고·글자 없음). 차마다 다른 치수는 carShapes.js
// 앞 = -Z, 오른쪽 = +X, 바퀴 바닥이 y = 0
import * as THREE from 'three';
import { makeSoftDotTexture } from './shared.js';
import { curve, loft, ribbon, steps } from './carBody.js';
import { mergeGeometries } from './mergeGeo.js';
import { CAR_SHAPES, rowAt } from './carShapes.js';

const FRONT_Z = -1.42;
const REAR_Z = 1.4;
// 바퀴 반지름·바퀴집 반지름·타이어 폭·림 크기(바퀴 반지름에 대한 비). 차종마다 다를 수 있다
const wheelOf = (sh) => ({ r: 0.36, arch: 0.425, w: 0.29, rim: 0.7, ...sh.wheel });
const f3 = (v) => Number(v).toFixed(3);

// bedFrom: 이 z부터 뒤는 짐칸 (바닥이 평평하고 옆벽이 선다)
// 윗면에서 옆으로 r(반폭에 대한 비)만큼 나간 곳의 높이 (열린 실내의 테두리 높이를 정할 때 쓴다)
function deckAt(yc, yf, r) {
  const mid = yc + (yf - yc) * 0.42;
  if (r <= 0.3) return yc + 0.004;
  return r <= 0.56 ? yc + 0.004 + ((mid - yc - 0.004) * (r - 0.3)) / 0.26 : mid + ((yf - mid) * Math.min(1, (r - 0.56) / 0.24));
}
const ease = (a, b, v) => ((t) => t * t * (3 - 2 * t))(Math.min(1, Math.max(0, (v - a) / (b - a))));
// tub(오픈카): { from, to, floor, w } 그 구간의 윗면을 바닥 높이까지 파낸다. w = 실내 바닥 반폭(차체 반폭에 대한 비)
function bodySection(table, bedFrom = Infinity, tub = null) {
  const f = [1, 2, 3, 4, 5, 6].map((k) => ((c) => (z) => c(z, k))(curve(table)));
  return (z) => {
    const [hw, yc, yf, ys, yb, tuck] = f.map((g) => g(z));
    const bed = z > bedFrom;
    if (tub) {
      const k = ease(tub.from, tub.from + 0.1, z) * (1 - ease(tub.to - 0.1, tub.to, z));
      const mix = (a, b) => a + (b - a) * k;
      const rim = deckAt(yc, yf, tub.w + 0.09);
      return [
        [0, mix(yc, tub.floor)],
        [hw * mix(0.3, tub.w), mix(yc + 0.004, tub.floor)],
        [hw * mix(0.56, tub.w + 0.05), mix(yc + (yf - yc) * 0.42, tub.floor + (rim - tub.floor) * 0.6)],
        [hw * mix(0.68, tub.w + 0.09), mix(yc + (yf - yc) * 0.75, rim)],
        [hw * 0.8, yf],
        [hw * 0.965, (yf + ys) / 2 + 0.03],
        [hw, ys],
        [hw - tuck, (ys + yb) / 2],
        [hw - tuck * 0.35, yb + 0.03],
        [hw * 0.6, yb - 0.02],
        [0, yb - 0.02],
      ];
    }
    return [
      [0, yc],
      bed ? [hw * 0.66, yc] : [hw * 0.3, yc + 0.004],
      bed ? [hw * 0.73, yc + (yf - yc) * 0.55] : [hw * 0.56, yc + (yf - yc) * 0.42],
      [hw * 0.8, yf],
      [hw * 0.965, (yf + ys) / 2 + 0.03],
      [hw, ys],
      [hw - tuck, (ys + yb) / 2],
      [hw - tuck * 0.35, yb + 0.03],
      [hw * 0.6, yb - 0.02],
      [0, yb - 0.02],
    ];
  };
}
function cabinSection(table) {
  const c = curve(table);
  return (z) => {
    const [bw, yt, tw, yb] = [1, 2, 3, 4].map((k) => c(z, k));
    return [
      [0, yt],
      [tw * 0.55, yt - 0.008],
      [tw, yt - 0.05],
      [tw + (bw - tw) * 0.55, yt - (yt - yb) * 0.5],
      [bw, yb],
      [bw * 0.9, yb - 0.1],
      [0, yb - 0.1],
    ];
  };
}

// 재질에 "차 안에서의 위치"를 넘겨, 바퀴집을 뚫고 색을 나눠 칠한다
function paintByPosition(material, glsl) {
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vCar;
float seam(float d, float w) { float a = max(fwidth(d), 0.0005); return 1.0 - smoothstep(w - a, w + a, abs(d)); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nfloat carMatte = 0.0;\n${glsl}`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - carMatte;\n#endif'); // 실내 가죽에는 광택 칠을 올리지 않는다
  };
  return material;
}
const CARBON_GLSL = /* glsl */ `{
  vec2 cw = vec2(vCar.x + vCar.y, vCar.z + vCar.y * 0.5) * 26.0;
  float warp = step(2.0, mod(floor(cw.x) + floor(cw.y), 4.0));
  float thread = mix(fract(cw.y), fract(cw.x), warp);
  float near = clamp(1.0 - max(fwidth(cw.x), fwidth(cw.y)) * 1.4, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, (0.55 + 1.1 * thread) * mix(0.8, 1.25, warp), near);
  roughnessFactor = mix(roughnessFactor, mix(0.3, 0.55, warp), near);
}`;
// 몸체에 칠하는 규칙. 흡입구 모양·보닛 구멍·줄무늬는 차마다 다르다
function paintGlsl(sh, stripe, interior) {
  const { r: R, arch: ARCH } = wheelOf(sh);
  // 오픈카: 파낸 실내는 가죽 색(바닥은 검은 깔개), 앞 유리 밑은 검은 계기판 윗면. 테두리 선은 차체 곡선을 잘게 나눠 옮긴다
  let open = '';
  if (sh.open) {
    const t = tubOf(sh);
    const b = curve(sh.body);
    const c = curve(sh.cabin);
    const pw = (f, a, z, n = 10) => {
      const dz = (z - a) / n;
      let s = f3(f(a));
      for (let i = 0; i < n; i++) s += ` + ${(f(a + dz * (i + 1)) - f(a + dz * i)).toFixed(4)} * clamp((p.z - ${f3(a + dz * i)}) / ${dz.toFixed(4)}, 0.0, 1.0)`;
      return s;
    };
    const dashFrom = sh.cabin[0][0] + 0.12;
    open = /* glsl */ `
  float rimY = ${pw((z) => deckAt(b(z, 2), b(z, 3), t.w + 0.09), t.from, t.to)};
  float rimX = ${pw((z) => b(z, 1) * (t.w + 0.09), t.from, t.to)};
  float tub = step(${f3(t.from)}, p.z) * step(p.z, ${f3(t.to)}) * step(p.x, rimX - 0.004) * (1.0 - smoothstep(rimY - 0.02, rimY - 0.012, p.y)) * step(${f3(t.floor - 0.06)}, p.y);
  float dashX = ${pw((z) => c(z, 1) - 0.03, dashFrom, t.from + 0.02, 6)};
  float dash = step(${f3(dashFrom)}, p.z) * step(p.z, ${f3(t.from + 0.02)}) * step(p.x, dashX) * step(${f3(t.floor)}, p.y);
  vec3 trim = mix(vec3(${interior.toArray().map((v) => v.toFixed(4)).join(', ')}), vec3(0.016), step(p.y, ${f3(t.floor + 0.03)}));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.02), trim, tub), max(tub, dash));
  roughnessFactor = mix(roughnessFactor, 0.72, max(tub, dash));
  carMatte = max(tub, dash);`;
  }
  const under = { base: 0.27, rake: sh.skirt ? 0 : 0.3, rear: 0.16, flare: 0.022, ...sh.under };
  const seams = { hood: -0.98, doors: [-0.8, 0.52], lean: [0.45, 0.9], extra: [], ...sh.seams };
  return /* glsl */ `
  vec3 p = vec3(abs(vCar.x), vCar.yz);
  float dF = length(p.yz - vec2(${R.toFixed(3)}, ${FRONT_Z.toFixed(3)}));
  float dR = length(p.yz - vec2(${R.toFixed(3)}, ${REAR_Z.toFixed(3)}));
  float skirt = ${sh.skirt ? '1.0' : '0.0'}; // 뒷바퀴 덮개: 아래쪽만 열린다
  if (skirt > 0.5 && p.y > 0.27) dR = 9.0;
  if (p.x > 0.7 && min(dF, dR) < ${ARCH.toFixed(3)}) discard;
  // 검은 하부: 앞에서 낮고 옆구리에서 비스듬히 올라가는 선 (바퀴 사이가 깊게 파여 보인다)
  float line = ${f3(under.base)} + 0.05 * smoothstep(-2.0, -2.3, p.z) + ${f3(under.rake)} * smoothstep(-0.55, 0.95, p.z) * (1.0 - smoothstep(0.98, 1.05, p.z)) + ${f3(under.rear)} * smoothstep(1.75, 2.2, p.z);
  float dark = 1.0 - smoothstep(line - 0.004, line + 0.004, p.y);
  dark = max(dark, step(0.7, p.x) * (1.0 - smoothstep(${(ARCH + under.flare).toFixed(3)}, ${(ARCH + under.flare + 0.005).toFixed(3)}, min(dF, dR)))); // 바퀴집 테두리
  // 앞 흡입구
  float mouth;
  ${[
    // 0: 가운데 넓은 입 + 양옆 세로 구멍
    'mouth = step(p.z, -2.2) * smoothstep(0.345, 0.335, p.y + 0.10 * p.x) * step(p.x, 0.52); mouth = max(mouth, step(p.z, -2.1) * step(0.57, p.x) * smoothstep(0.375, 0.365, p.y));',
    // 1: 세로 살이 있는 큰 그릴
    'mouth = step(p.z, -2.18) * step(p.x, 0.56 - 0.35 * abs(p.y - 0.40)) * step(0.27, p.y) * step(p.y, 0.53) * (0.55 + 0.45 * step(0.35, fract(p.x * 14.0))); mouth = max(mouth, step(p.z, -2.05) * step(0.62, p.x) * smoothstep(0.38, 0.37, p.y));',
    // 2: 코 양옆으로 갈라진 두 입
    'mouth = step(p.z, -2.02) * step(0.14 + (p.y - 0.17) * 0.9, p.x) * step(p.y, 0.33 + 0.06 * p.x) * step(p.x, 0.82);',
    // 3: 얇은 틈 하나
    'mouth = step(p.z, -2.08) * smoothstep(0.285, 0.275, p.y - 0.05 * p.x) * step(0.215, p.y) * step(p.x, 0.70);',
    // 4: 코 전체를 가로지르는 네모 그릴(가로 살) + 아래 긴 틈
    'mouth = step(p.z, -2.2) * step(p.x, 0.8) * step(0.37, p.y) * step(p.y, 0.57) * (0.6 + 0.4 * step(0.4, fract(p.y * 24.0))); mouth = max(mouth, step(p.z, -2.14) * step(p.x, 0.62) * step(0.21, p.y) * step(p.y, 0.3));',
    // 5: 아래로 넓어지는 큰 입 + 위 가는 틈
    'mouth = step(p.z, -2.1) * step(p.x, 0.66 - (p.y - 0.2) * 1.1) * step(0.2, p.y) * step(p.y, 0.36) * (0.6 + 0.4 * step(0.3, fract(p.x * 9.0))); mouth = max(mouth, step(p.z, -2.2) * step(p.x, 0.42) * step(abs(p.y - 0.455), 0.022));',
    // 6: 곧게 선 높은 그릴(굵은 가로 살)
    'mouth = step(p.z, -2.2) * step(p.x, 0.5) * step(0.56, p.y) * step(p.y, 0.86) * (0.45 + 0.55 * step(0.42, fract(p.y * 11.0)));',
    // 7: 코끝의 둥근 타원 그릴(격자)
    'mouth = step(p.z, -2.16) * step(length(vec2(p.x / 0.36, (p.y - 0.36) / 0.11)), 1.0) * (0.5 + 0.5 * step(0.3, fract(p.x * 22.0)) * step(0.3, fract(p.y * 30.0)));',
    // 8: 없음 (파이프 뼈대 차)
    'mouth = 0.0;',
  ][sh.mouth]}
  dark = max(dark, mouth);
  // 보닛 공기 구멍과 엔진 덮개 살
  float vent = 0.0;
  ${['', 'vent = step(0.30, p.x) * step(p.x, 0.52) * step(-1.32, p.z) * step(p.z, -1.02) * step(0.6, p.y) * step(0.45, fract((p.z + p.x * 0.6) * 15.0));', 'vent = step(abs(p.x - 0.36 + 0.05 * p.z), 0.05) * step(-1.55, p.z) * step(p.z, -0.75) * step(0.6, p.y); vent = max(vent, step(0.8, p.x) * step(-0.82, p.z) * step(p.z, -0.62) * step(0.45, p.y) * step(p.y, 0.72));', 'vent = step(abs(p.x - 0.46), 0.07) * step(-1.45, p.z) * step(p.z, -1.12) * step(0.6, p.y) * step(0.4, fract(p.z * 16.0));'][sh.vents]}
  float louvre = ${sh.louvre ? 'step(0.34 - (p.z - 1.2) * 0.1, p.x) * step(p.x, 0.60) * step(1.5, p.z) * step(p.z, 2.02) * step(0.7, p.y) * step(0.5, fract(p.z * 13.0))' : '0.0'};
  dark = max(dark, max(vent, louvre));
  ${sh.stripe ? `// 가운데 두 줄과 옆구리 사선 (2: 굵은 두 줄만)
  float band = step(0.6, step(abs(p.x - ${sh.stripe === 2 ? '0.3' : '0.15'}), ${sh.stripe === 2 ? '0.1' : '0.07'}) * step(0.25, p.y));
  ${sh.stripe === 2 ? '' : 'band = max(band, step(0.7, p.x) * step(abs(p.z - 0.05 + (p.y - 0.4) * 0.8), 0.09) * step(p.y, 0.72));'}
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${stripe.toArray().map((v) => v.toFixed(4)).join(', ')}), band);` : ''}
  // 패널 이음새: 보닛, 문, 뒤 덮개
  float gap = seam(p.x - (0.60 + 0.10 * (p.z + 1.6)), 0.0035) * step(-2.0, p.z) * step(p.z, ${f3(seams.hood)}) * step(0.5, p.y);
  gap = max(gap, seam(p.z - ${f3(seams.doors[0])} + (p.y - 0.5) * ${f3(seams.lean[0])}, 0.004) * step(0.55, p.x) * step(line, p.y));
  gap = max(gap, seam(p.z - ${f3(seams.doors[1])} - (p.y - 0.5) * ${f3(seams.lean[1])}, 0.004) * step(0.55, p.x) * step(line, p.y));
  gap = max(gap, seam(p.z - 2.08, 0.0035) * step(0.6, p.y));
  ${seams.extra.map((z) => `gap = max(gap, seam(p.z - ${f3(z)}, 0.005) * step(0.55, p.x) * step(line, p.y));`).join('\n  ')}
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.012, 0.014), max(dark, gap * 0.9));
  roughnessFactor = mix(roughnessFactor, 0.5, dark);
${open}
`;
}
// 오픈카 실내의 자리: 머리(운전석 시점의 눈, carShapes.js의 seatOf와 같은 곳)와 파낸 구간
function tubOf(sh) {
  const peak = sh.cabin.reduce((a, c) => (c[2] > a[2] ? c : a));
  const headZ = peak[0] - 0.1;
  const [from, to, floor] = sh.open.tub;
  return { from, to, floor, w: sh.open.w ?? 0.6, headZ, headY: rowAt(sh.cabin, headZ, 2) - 0.1 };
}
const GLASS_GLSL = /* glsl */ `
  vec3 p = vec3(abs(vCar.x), vCar.yz);
  // 앞 유리와 옆 창을 나누는 기둥, 뒤쪽 엔진 덮개 살
  float pillar = seam(p.x - (0.60 + 0.22 * (p.z + 0.35)), 0.020) * step(p.z, 0.10);
  pillar = max(pillar, seam(p.z - 0.62 - (p.y - 0.9) * 0.8, 0.028) * step(0.25, p.x));
  float slat = step(0.95, p.z) * step(0.08, p.x) * step(0.5, fract(p.z * 9.0));
  float black = max(pillar, max(slat, smoothstep(1.075, 1.085, p.y) * step(0.02, p.z)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), black);
  roughnessFactor = mix(roughnessFactor, 0.38, black);
`;

// 창 기둥이 다른 차종: a = 앞 유리 옆 기둥 [시작 반폭, 벌어짐, 끝 z], posts = 옆 창 기둥 [z, 기울기, 굵기], slat = 뒤 유리 살이 시작하는 z, roof = 검은 지붕 [높이, 시작 z]
function glassGlsl(sh) {
  const g = sh.glass;
  if (!g) return GLASS_GLSL;
  const c = curve(sh.cabin);
  return /* glsl */ `
  vec3 p = vec3(abs(vCar.x), vCar.yz);
  float pillar = seam(p.x - (${f3(g.a[0])} + ${f3(g.a[1])} * (p.z - ${f3(sh.cabin[0][0])})), 0.022) * step(p.z, ${f3(g.a[2])});
  ${g.posts.map(([z, lean, w]) => `pillar = max(pillar, seam(p.z - ${f3(z)} - (p.y - ${f3((c(z, 2) + c(z, 4)) / 2)}) * ${f3(lean)}, ${f3(w)}) * step(0.25, p.x));`).join('\n  ')}
  float slat = ${g.slat !== undefined ? `step(${f3(g.slat)}, p.z) * step(0.08, p.x) * step(0.5, fract(p.z * 9.0))` : '0.0'};
  float top = ${g.roof ? `smoothstep(${f3(g.roof[0])}, ${f3(g.roof[0] + 0.01)}, p.y) * step(${f3(g.roof[1])}, p.z)` : '0.0'};
  float black = max(pillar, max(slat, top));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), black);
  roughnessFactor = mix(roughnessFactor, 0.38, black);
`;
}

export function createCarModel(cfg) {
  const root = new THREE.Group(); // 위치·방향
  const body = new THREE.Group(); // 기울어짐
  root.add(body);
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  const look = cfg.look;
  const sh = CAR_SHAPES[cfg.id] || CAR_SHAPES.fault;
  const { r: R, arch: ARCH, w: W, rim: RIM } = wheelOf(sh);
  const [z0, z1] = [sh.body[0][0], sh.body[sh.body.length - 1][0]];
  const paint = paintByPosition(
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color(look.paint), metalness: 0.25, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.0 }),
    paintGlsl(sh, new THREE.Color(look.stripe || '#ffffff'), new THREE.Color(look.interior || '#1a1a1d')),
  );
  const tub = sh.open ? tubOf(sh) : null;
  const glass = paintByPosition(new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.85, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 }), glassGlsl(sh));
  glass.customProgramCacheKey = () => (sh.glass ? `car-glass-${cfg.id}` : 'car-glass');
  paint.customProgramCacheKey = () => `car-paint-${cfg.id}`;
  // 카본: 비스듬한 직조 무늬. 올마다 밝기와 거칠기가 달라 빛을 받으면 결이 보인다 (멀면 고르게)
  const carbon = paintByPosition(new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.35, roughness: 0.42 }), CARBON_GLSL);
  carbon.customProgramCacheKey = () => 'car-carbon';
  const well = new THREE.MeshStandardMaterial({ color: 0x030303, metalness: 0, roughness: 1, side: THREE.DoubleSide });
  const tire = new THREE.MeshStandardMaterial({ color: 0x08080a, metalness: 0, roughness: 0.82 });
  const rim = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.rim), metalness: 0.9, roughness: 0.28 });
  const disc = new THREE.MeshStandardMaterial({ color: 0x4a4c50, metalness: 0.9, roughness: 0.35 });
  const caliper = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.caliper), metalness: 0.2, roughness: 0.4 });

  // ── 차체와 유리 지붕
  add(loft(bodySection(sh.body, sh.bedFrom, tub), steps(z0, z1, 92), 34, { capFront: true, capBack: true }), paint);
  if (!sh.open) add(loft(cabinSection(sh.cabin), steps(sh.cabin[0][0], sh.cabin[sh.cabin.length - 1][0], 48), 20, { capBack: !!sh.cabinCap }), glass);
  const mirrorPaint = new THREE.MeshPhysicalMaterial({ color: paint.color, metalness: 0.25, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07 });
  const roofLine = curve(sh.cabin);
  const top = new THREE.Group(); // 지붕 위에 얹는 것들: 운전석 시점에서는 눈앞을 가리므로 숨긴다
  body.add(top);
  // 차체 색 지붕: 유리 지붕 위에 얇은 판을 얹는다 (옆 창과 기둥은 유리 쪽에 남는다)
  if (sh.roof) {
    const e = 0.012;
    const skin = (z) => {
      const [bw, yt, tw, yb] = [1, 2, 3, 4].map((k) => roofLine(z, k));
      return [[0, yt + e], [tw * 0.55, yt - 0.008 + e], [tw * 1.01, yt - 0.05 + e], [tw + (bw - tw) * 0.16 + e, yt - (yt - yb) * 0.15], [tw * 0.9, yt - 0.09], [0, yt - 0.06]];
    };
    add(loft(skin, steps(sh.roof.from, sh.roof.to, 28), 14, { capFront: true, capBack: true }), mirrorPaint, 0, 0, 0, top);
  }
  // 지붕 짐받이: 세로 봉 둘과 가로 봉
  if (sh.rack) {
    const { from, to } = sh.rack;
    const zs = steps(from, to, 6);
    for (const s of [-1, 1]) add(ribbon(zs.map((z) => [s * (roofLine(z, 3) - 0.06), roofLine(z, 2) + 0.06, z]), 0.035, 0.035, 'x'), carbon, 0, 0, 0, top);
    for (const z of steps(from + 0.15, to - 0.15, 3)) add(ribbon([[-(roofLine(z, 3) - 0.04), roofLine(z, 2) + 0.075, z], [roofLine(z, 3) - 0.04, roofLine(z, 2) + 0.075, z]], 0.05, 0.025, 'z'), carbon, 0, 0, 0, top);
  }
  // 보닛 혹
  if (sh.bulge) {
    const { from, to, w, h } = sh.bulge;
    const deck = curve(sh.body);
    const hump = (z) => {
      const k = Math.sin((Math.PI * (z - from)) / (to - from)) ** 0.6;
      const y = deck(z, 2);
      return [[0, y + h * k], [w * 0.7, y + h * k - 0.006], [w, y + h * k * 0.45], [w * 1.2, y - 0.012], [0, y - 0.012]];
    };
    add(loft(hump, steps(from + 0.01, to - 0.01, 18), 8, { capFront: true, capBack: true }), mirrorPaint);
  }
  // 지붕 공기 흡입구: 지붕 곡선을 따라 얹힌다
  if (sh.scoop) {
    const roof = curve(sh.cabin);
    const from = sh.cabin[3][0] - 0.18;
    const w = curve([[from, 0.1], [from + 0.18, 0.13], [from + 0.5, 0.11], [from + 1.03, 0.04]]);
    const up = curve([[from, 0.03], [from + 0.18, 0.055], [from + 0.5, 0.055], [from + 1.03, 0.02]]);
    add(loft((z) => ((k, y) => [[0, y], [k * 0.7, y - 0.01], [k, y - 0.07], [k, y - 0.12], [0, y - 0.12]])(w(z), roof(z, 2) + up(z)), steps(from, from + 1.03, 16), 8, { capFront: true }), carbon);
  }

  // ── 앞: 스플리터, 검은 흡입구, 램프
  if (sh.lip !== false) {
    const lip = new THREE.Shape();
    lip.moveTo(-0.95, -1.9);
    lip.quadraticCurveTo(-0.95, -2.26, -0.72, -2.36);
    lip.quadraticCurveTo(0, -2.47, 0.72, -2.36);
    lip.quadraticCurveTo(0.95, -2.26, 0.95, -1.9);
    const lipGeo = new THREE.ExtrudeGeometry(lip, { depth: 0.025, bevelEnabled: false, curveSegments: 10 });
    lipGeo.rotateX(Math.PI / 2); // 바닥과 나란히
    add(lipGeo, carbon, 0, 0.165, 0);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.16, 0.3), carbon, s * 0.55, 0.26, -2.2); // 흡입구 칸막이
  }
  // 앞뒤 범퍼 (트럭·SUV)
  if (sh.bumper) {
    for (const [z, w] of [[z0 - 0.02, sh.body[0][1] * 2 + 0.12], [z1 + 0.02, sh.body[sh.body.length - 1][1] * 2 + 0.04]]) add(new THREE.BoxGeometry(w, sh.bumper.h, 0.16), carbon, 0, sh.bumper.y, z);
  }
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 4.0, 3.6), fog: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.12, 0.08), fog: false });
  const section = bodySection(sh.body, sh.bedFrom, tub);
  const chrome = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.95, roughness: 0.25, side: THREE.DoubleSide });
  // 앞 펜더 위 곡면에 붙는 위치 계산
  const onBody = (z, u, lift = 0.006) => {
    const pts = section(z);
    const f = u * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    const t = f - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t + lift, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t + lift, z - lift];
  };
  for (const s of [-1, 1]) {
    const flip = ([x, y, z]) => [s * x, y, z];
    // 전조등: 검은 바탕 위에 빛나는 선
    const bed = sh.bed.map(([z, u]) => flip(onBody(z, u, 0.004)));
    if (bed.length) add(ribbon(bed, sh.bed.map((_, i) => (i === sh.bed.length - 1 ? 0.03 : 0.11)), 0.02, 'y'), carbon);
    // 둥근 등: 은색 테 안의 빛나는 원판 / 네모 등: 검은 바탕 위의 빛나는 판
    for (const [x, y, z, r] of sh.lamps || []) {
      add(new THREE.CylinderGeometry(r + 0.014, r + 0.014, 0.14, 20).rotateX(Math.PI / 2), chrome, s * x, y, z + 0.068);
      add(new THREE.CircleGeometry(r, 20).rotateY(Math.PI), headMat, s * x, y, z - 0.004);
    }
    for (const [x, y, w, h] of sh.bars || []) {
      add(new THREE.BoxGeometry(w + 0.03, h + 0.03, 0.03), carbon, s * x, y, z0 - 0.012);
      add(new THREE.BoxGeometry(w, h, 0.03), headMat, s * x, y, z0 - 0.02);
    }
    for (const line of sh.beams) {
      const beam = line.map(([z, u]) => flip(onBody(z, u, 0.022)));
      add(ribbon(beam, line.map((_, i) => (i === line.length - 1 ? 0.012 : 0.022)), 0.03, 'y'), headMat);
    }
    if (sh.canards) for (const [y, z] of [[0.3, -2.02], [0.42, -1.98]]) add(ribbon([flip([0.84, y, z - 0.12]), flip([0.95, y + 0.02, z]), flip([0.99, y + 0.07, z + 0.16])], [0.1, 0.12, 0.08], 0.012, 'x'), carbon);
    // 옆구리 흡입구 날과 사이드 스커트
    if (sh.sideBlade !== false) add(ribbon([flip([0.88, 0.15, -0.95]), flip([0.89, 0.15, -0.2]), flip([0.91, 0.16, 0.93])], [0.1, 0.16, 0.12], 0.03, 'x'), carbon);
    if (sh.step) add(ribbon([flip([0.93, sh.step, -0.92]), flip([0.93, sh.step, 0.9])], 0.2, 0.04, 'x'), carbon); // 발판
    if (sh.sidePipes) add(new THREE.CylinderGeometry(0.045, 0.045, sh.sidePipes.to - sh.sidePipes.from, 14).rotateX(Math.PI / 2), chrome, s * 0.93, sh.sidePipes.y, (sh.sidePipes.from + sh.sidePipes.to) / 2); // 옆 배기관
    if (!sh.skirt && sh.sideScoop !== false) add(ribbon([flip([0.84, 0.34, -0.55]), flip([0.87, 0.42, 0.2]), flip([0.95, 0.58, 0.9])], [0.02, 0.05, 0.09], 0.03, 'y'), carbon);
    // 사이드미러
    const [mx, my, mz] = sh.mirror;
    add(ribbon([flip([mx - 0.3, my - 0.125, mz - 0.01]), flip([mx - 0.03, my - 0.015, mz + 0.01])], [0.09, 0.05], 0.02, 'z'), carbon);
    const mg = new THREE.SphereGeometry(1, 14, 10);
    mg.scale(0.11, 0.055, 0.075);
    const mirror = add(mg, mirrorPaint, s * mx, my, mz);
    mirror.rotation.y = s * 0.15;
  }

  // ── 뒤: 검은 판, 후미등, 날개
  const [pa, pb, pc] = sh.panel || [[sh.body[sh.body.length - 1][1] - 0.04, 0], [0, 0], [0.5, 0.3]];
  if (sh.panel) {
    const panel = new THREE.Shape([[-pa[0], pa[1]], [-pb[0], pb[1]], pb, pa, pc, [-pc[0], pc[1]]].map(([x, y]) => new THREE.Vector2(x, y)));
    add(new THREE.ExtrudeGeometry(panel, { depth: 0.02, bevelEnabled: false }), carbon, 0, 0, z1 - 0.005);
  }
  for (const s of [-1, 1]) {
    for (const { w, line } of sh.tail) {
      const pts = line.map(([x, y]) => [s * x, y, z1 + 0.035 - x * x * 0.03]);
      add(ribbon(s < 0 ? pts : pts.reverse(), w, 0.02, 'y'), tailMat);
    }
  }
  if (sh.spoiler) {
    const { y, z, lift, chord } = sh.spoiler;
    const w = pa[0] - 0.02;
    add(ribbon([[-w, y, z], [-w / 2, y + lift * 0.9, z + 0.07], [0, y + lift, z + 0.09], [w / 2, y + lift * 0.9, z + 0.07], [w, y, z]], [0.55, 0.94, 1, 0.94, 0.55].map((k) => k * chord), 0.022, 'z'), carbon);
  }
  if (sh.wing) {
    // 높은 뒷날개: 판 두 장, 끝판, 백조 목 모양 받침
    const { y, z, half, chord } = sh.wing;
    add(ribbon([[-half, y - 0.03, z], [-half * 0.5, y, z], [half * 0.5, y, z], [half, y - 0.03, z]], chord, 0.03, 'z'), carbon);
    add(ribbon([[-half, y + 0.06, z + chord * 0.62], [half, y + 0.06, z + chord * 0.62]], 0.12, 0.02, 'z'), mirrorPaint);
    for (const s of [-1, 1]) {
      const plate = new THREE.Shape([[z - chord * 0.6, y - 0.16], [z + chord * 0.85, y - 0.1], [z + chord * 0.85, y + 0.12], [z - chord * 0.4, y + 0.07]].map(([a, b]) => new THREE.Vector2(-a, b)));
      add(new THREE.ExtrudeGeometry(plate, { depth: 0.018, bevelEnabled: false }).rotateY(Math.PI / 2), carbon, s * half - 0.009, 0, 0);
      const arm = new THREE.Shape([[z - 0.34, 0.74], [z - 0.12, 0.74], [z - 0.05, y + 0.02], [z + 0.03, y + 0.05], [z - 0.02, y + 0.09], [z - 0.13, y + 0.06], [z - 0.2, y - 0.08]].map(([a, b]) => new THREE.Vector2(-a, b)));
      add(new THREE.ExtrudeGeometry(arm, { depth: 0.022, bevelEnabled: false }).rotateY(Math.PI / 2), carbon, s * 0.4 - 0.011, 0, 0);
    }
  }
  if (sh.roofSpoiler) {
    // 지붕 끝 날개 (해치백)
    const { y, z, half, chord } = sh.roofSpoiler;
    add(ribbon([[-half, y - 0.02, z], [-half * 0.5, y, z], [half * 0.5, y, z], [half, y - 0.02, z]], chord, 0.028, 'z'), carbon);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.09, chord), carbon, s * half, y - 0.04, z);
  }
  if (sh.lightbar) {
    // 지붕 위 보조등 줄
    const { z, n, half } = sh.lightbar;
    const y = roofLine(z, 2) + 0.085;
    add(new THREE.BoxGeometry(half * 2 + 0.16, 0.035, 0.05), carbon, 0, y - 0.05, z + 0.02, top);
    for (let i = 0; i < n; i++) {
      const x = -half + (2 * half * i) / (n - 1);
      add(new THREE.CylinderGeometry(0.062, 0.062, 0.09, 16).rotateX(Math.PI / 2), carbon, x, y, z + 0.03, top);
      add(new THREE.CircleGeometry(0.05, 16).rotateY(Math.PI), headMat, x, y, z - 0.016, top);
    }
  }
  if (sh.sportBar) {
    // 짐칸 보호대: 운전실 뒤의 굵은 틀
    const { z, y } = sh.sportBar;
    const base = rowAt(sh.body, z, 3);
    add(ribbon([[-0.8, base - 0.05, z + 0.12], [-0.76, y - 0.08, z], [-0.62, y, z - 0.02], [0.62, y, z - 0.02], [0.76, y - 0.08, z], [0.8, base - 0.05, z + 0.12]], 0.09, 0.07, 'z'), carbon);
  }
  if (sh.liner) add(new THREE.BoxGeometry(sh.liner.half * 2, 0.02, sh.liner.to - sh.liner.from), well, 0, sh.liner.y, (sh.liner.from + sh.liner.to) / 2); // 짐칸 바닥 깔개
  if (sh.fin) {
    const roof = curve(sh.cabin);
    const f = new THREE.Shape([[0.55, roof(0.55, 2)], [1.0, roof(1.0, 2) + 0.12], [1.95, 1.0], [2.0, 0.74], [0.6, 0.74]].map(([a, b]) => new THREE.Vector2(-a, b)));
    add(new THREE.ExtrudeGeometry(f, { depth: 0.016, bevelEnabled: false }).rotateY(Math.PI / 2), carbon, -0.008, 0, 0);
  }
  if (sh.fins) {
    // 꼬리 양쪽의 낮은 세로 날개
    for (const s of [-1, 1]) {
      const f = new THREE.Shape([[1.35, 0.8], [1.9, 0.97], [2.32, 1.0], [2.26, 0.66], [1.6, 0.7]].map(([a, b]) => new THREE.Vector2(-a, b)));
      const g = new THREE.ExtrudeGeometry(f, { depth: 0.022, bevelEnabled: false }).rotateY(Math.PI / 2);
      add(g, mirrorPaint, s * 0.7 - 0.011, 0, 0);
    }
    add(ribbon([[-0.7, 0.9, 2.24], [0, 0.88, 2.26], [0.7, 0.9, 2.24]], 0.1, 0.016, 'z'), carbon);
  }
  const soot = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 });
  if (sh.panel) add(new THREE.PlaneGeometry(pc[0] * 1.8, 0.13), soot, 0, pc[1] + 0.09, z1 + 0.022);
  if (sh.diffuser !== false) {
    const floor = add(new THREE.BoxGeometry(1.5, 0.02, 0.62), carbon, 0, 0.27, 2.08);
    floor.rotation.x = -0.32;
    for (const x of [-0.66, -0.4, -0.14, 0.14, 0.4, 0.66]) {
      const fin = new THREE.Shape([[1.8, 0.17], [2.3, 0.215], [2.34, 0.4], [2.1, 0.36]].map(([z, y]) => new THREE.Vector2(-z, y)));
      const g = new THREE.ExtrudeGeometry(fin, { depth: 0.018, bevelEnabled: false });
      g.rotateY(Math.PI / 2);
      add(g, carbon, x - 0.009, 0, 0);
    }
  }

  // ── 배기구와 부스터 불꽃
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 4.0), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const flames = [];
  for (const [px, py] of sh.pipes) {
    for (const s of px ? [-1, 1] : [1]) {
      const r = px ? 0.062 : 0.085;
      add(new THREE.CylinderGeometry(r, r, 0.1, 18, 1, true).rotateX(Math.PI / 2), chrome, s * px, py, z1 + 0.03);
      const fGeo = new THREE.ConeGeometry(0.06, 1.0, 10, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2); // 꼭짓점이 뒤(+Z)를 향하게
      flames.push(add(fGeo, flameMat, s * px, py, z1 + 0.07));
    }
  }

  // ── 바퀴: 타이어, 림, 쌍스포크, 브레이크
  const wheels = [];
  const RR = R * RIM; // 림 반지름
  const tireGeo = new THREE.LatheGeometry([[RR, -W / 2], [R * 0.93, -W / 2], [R, -W / 2 + 0.035], [R, W / 2 - 0.035], [R * 0.93, W / 2], [RR, W / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 36);
  tireGeo.rotateZ(Math.PI / 2);
  const barrelGeo = new THREE.LatheGeometry([[RR * 1.057, W / 2 - 0.002], [RR, W / 2 - 0.012], [RR * 0.943, W / 2 - 0.05], [RR * 0.914, -W / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 36);
  barrelGeo.rotateZ(-Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(RR * 0.71, RR * 0.71, 0.02, 28);
  discGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.035, 0.05, 0.05, 12);
  hubGeo.rotateZ(-Math.PI / 2);
  const spokePos = [];
  const [arms, split] = sh.spokes;
  for (let k = 0; k < arms; k++) {
    for (const off of split ? [-split, split] : [0]) {
      const thin = arms > 10 ? 0.5 : 1; // 살이 많으면 가늘게
      const g = ribbon([[W / 2 - 0.045, 0.02, 0], [W / 2 - 0.03, RR * 0.57, 0], [W / 2 - 0.012, RR * 1.014, 0]], [0.034 * thin, 0.028 * thin, 0.03 * thin], 0.022, 'z');
      // 판의 두께 방향을 바깥(X)으로 세우고 축 둘레로 돌린다
      g.rotateX((k / arms) * Math.PI * 2 + off);
      spokePos.push(...g.attributes.position.array);
    }
  }
  const spokeGeo = new THREE.BufferGeometry();
  spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokePos, 3));
  spokeGeo.computeVertexNormals();
  const wellGeo = new THREE.CylinderGeometry(ARCH + 0.004, ARCH + 0.004, 0.2, 28, 1, true, -0.15 * Math.PI, 1.3 * Math.PI); // 아래쪽은 열어 둔다
  wellGeo.rotateZ(Math.PI / 2);
  const wellBack = new THREE.CircleGeometry(ARCH + 0.004, 28, -0.15 * Math.PI, 1.3 * Math.PI);
  wellBack.rotateY(Math.PI / 2);
  // 뒤에 단 예비 바퀴 (SUV)
  if (sh.spare && sh.spare.flat) {
    // 꼬리 위에 눕힌 예비 바퀴 (버기)
    add(tireGeo.clone().rotateZ(Math.PI / 2), tire, 0, sh.spare.y, sh.spare.z);
    add(new THREE.CylinderGeometry(RR * 0.98, RR * 0.98, W * 0.7, 24), carbon, 0, sh.spare.y, sh.spare.z);
    add(new THREE.CircleGeometry(RR * 0.5, 20).rotateX(-Math.PI / 2), rim, 0, sh.spare.y + W * 0.36, sh.spare.z);
  } else if (sh.spare) {
    add(tireGeo.clone().rotateY(Math.PI / 2), tire, 0, sh.spare.y, sh.spare.z);
    add(new THREE.CylinderGeometry(RR * 0.98, RR * 0.98, W * 0.7, 24).rotateX(Math.PI / 2), carbon, 0, sh.spare.y, sh.spare.z);
    add(new THREE.CircleGeometry(RR * 0.5, 20), rim, 0, sh.spare.y, sh.spare.z + W * 0.36);
  }
  for (const z of [FRONT_Z, REAR_Z]) {
    for (const s of [-1, 1]) {
      const track = z < 0 ? 0.82 : sh.skirt ? 0.8 : 0.835;
      add(wellGeo, well, s * 0.815, R, z);
      add(wellBack, well, s * 0.72, R, z);
      const pivot = new THREE.Group(); // 조향
      pivot.position.set(s * track, R, z);
      const spin = new THREE.Group(); // 회전
      spin.add(new THREE.Mesh(tireGeo, tire), new THREE.Mesh(barrelGeo, carbon), new THREE.Mesh(spokeGeo, rim), new THREE.Mesh(hubGeo, rim), new THREE.Mesh(discGeo, disc));
      spin.children[3].position.x = W / 2 - 0.035;
      const flip = new THREE.Group(); // 바깥 면이 늘 바깥을 보게
      if (s < 0) flip.rotation.y = Math.PI;
      flip.add(spin);
      const cal = add(new THREE.BoxGeometry(0.05, 0.15, 0.07), caliper, 0.02, 0.05, s * (z < 0 ? 0.13 : -0.13), flip);
      cal.rotation.x = 0.3;
      pivot.add(flip);
      root.add(pivot);
      wheels.push({ pivot, spin, front: z < 0, side: s });
    }
  }
  // ── 오픈카: 앞 유리와 틀, 좌석, 운전자, 머리 뒤 덮개·보호 고리, 파이프 뼈대
  // 전부 top에 넣는다 (운전석 시점에서는 눈앞을 가리므로 숨긴다). 자리는 머리(운전석 시점의 눈)를 기준으로 잡는다
  if (sh.open) {
    const o = sh.open;
    const { headZ, headY, floor: F } = tub;
    const deck = curve(sh.body);
    const leather = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.interior || '#1a1a1d'), roughness: 0.6, metalness: 0 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.75, metalness: 0.1 });
    const visor = new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 0.12, metalness: 0.7 });
    const frameMat = o.frame === 'chrome' ? chrome : o.frame === 'body' ? mirrorPaint : trim;
    const v3 = (p) => new THREE.Vector3(...p);
    const tube = (pts, r, seg = 24) => new THREE.TubeGeometry(pts.length > 2 ? new THREE.CatmullRomCurve3(pts.map(v3)) : new THREE.LineCurve3(v3(pts[0]), v3(pts[1])), pts.length > 2 ? seg : 1, r, 8);
    const blob = (rx, ry, rz) => new THREE.SphereGeometry(1, 16, 12).scale(rx, ry, rz);
    const put = (geo, mat, x, y, z) => add(geo, mat, x, y, z, top);
    // 앞 유리: 유리 지붕의 앞쪽만 남기고, 잘린 가장자리를 따라 틀을 두른다 (반투명이라 뒤에서도 앞이 보인다)
    if (o.glassTo !== undefined) {
      const smoke = new THREE.MeshPhysicalMaterial({ color: 0x0a0f14, metalness: 0.6, roughness: 0.08, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
      put(loft(cabinSection(sh.cabin), steps(sh.cabin[0][0], o.glassTo, 14), 20), smoke, 0, 0, 0);
      const arch = cabinSection(sh.cabin)(o.glassTo).slice(0, 5);
      put(tube([...arch.slice(1).reverse().map(([x, y]) => [-x, y, o.glassTo]), ...arch.map(([x, y]) => [x, y, o.glassTo])], 0.02, 40), frameMat, 0, 0, 0);
    }
    // 좌석: 옆모습을 폭만큼 밀어낸다. bucket = 머리 받침까지 한 몸, low = 낮은 등받이 + 머리 받침, bench = 뒷줄 긴 의자
    const seatGeo = (w, topY) => {
      const side = [[-0.42, F + 0.02], [-0.42, F + 0.11], [-0.36, F + 0.14], [0.0, F + 0.1], [0.1, topY], [0.19, topY], [0.23, topY - 0.05], [0.2, F + 0.02]];
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(side.map(([a, b]) => new THREE.Vector2(-a, b))), { depth: w - 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2 });
      return g.rotateY(Math.PI / 2).translate(-(w - 0.05) / 2, 0, 0);
    };
    for (const [x, dz, kind] of o.seats) {
      const z = headZ + dz;
      if (kind === 'bench') put(seatGeo(o.benchW || 0.95, deckAt(deck(z, 2), deck(z, 3), 0.7) + 0.05), leather, x, 0, z);
      else if (kind === 'low') {
        put(seatGeo(0.46, headY - 0.2), leather, x, 0, z);
        put(blob(0.12, 0.085, 0.05), leather, x, headY - 0.05, z + 0.17);
        for (const s of [-1, 1]) put(tube([[x + s * 0.06, headY - 0.22, z + 0.15], [x + s * 0.06, headY - 0.1, z + 0.17]], 0.008), chrome, 0, 0, 0);
      } else put(seatGeo(0.44, headY + 0.1), leather, x, 0, z);
    }
    const fronts = o.seats.filter(([, dz, kind]) => dz === 0 && kind !== 'bench');
    if (fronts.length > 1) put(new THREE.BoxGeometry(0.16, 0.2, 0.72), trim, 0, F + 0.1, headZ - 0.12); // 좌석 사이 가운데 턱
    // 운전자: 헬멧(차 색)과 어두운 눈가리개, 몸통, 운전대를 잡은 두 팔
    const x0 = o.seats[0][0];
    const [wheelY, wheelZ] = [headY - 0.27, headZ - 0.44];
    const [hip, shoulder] = [F + 0.12, headY - 0.17];
    put(blob(0.19, (shoulder - hip) / 2 + 0.04, 0.125), trim, x0, (shoulder + hip) / 2, headZ + 0.03);
    put(new THREE.SphereGeometry(0.122, 20, 14), mirrorPaint, x0, headY, headZ);
    put(new THREE.SphereGeometry(0.1255, 20, 6, Math.PI * 1.5 - 1.0, 2.0, Math.PI * 0.36, Math.PI * 0.2), visor, x0, headY, headZ);
    for (const s of [-1, 1]) put(tube([[x0 + s * 0.18, shoulder - 0.03, headZ + 0.02], [x0 + s * 0.21, wheelY - 0.02, headZ - 0.2], [x0 + s * 0.13, wheelY + 0.02, wheelZ + 0.03]], 0.042, 10), trim, 0, 0, 0);
    put(new THREE.TorusGeometry(0.15, 0.017, 8, 24), trim, x0, wheelY, wheelZ).rotation.x = -0.4;
    put(tube([[x0, wheelY, wheelZ], [x0, wheelY - 0.1, wheelZ - 0.26]], 0.03), trim, 0, 0, 0);
    put(blob(0.17, 0.05, 0.12), trim, x0, deck(headZ - 0.62, 2) + 0.01, headZ - 0.62); // 계기 덮개
    // 낮은 바람막이 (앞 유리가 없는 차)
    if (o.deflector) {
      const { h, r } = o.deflector;
      const smoke = new THREE.MeshPhysicalMaterial({ color: 0x0a0f14, metalness: 0.6, roughness: 0.08, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      const z = tub.from - 0.04;
      put(new THREE.CylinderGeometry(r * 0.86, r * 1.06, h, 18, 1, true, Math.PI - 0.95, 1.9), smoke, x0, deck(z, 2) + h / 2 - 0.025, z + r * 1.06); // 위가 좁아 뒤로 누운 모양
      put(tube([-0.95, -0.475, 0, 0.475, 0.95].map((a) => [x0 + Math.sin(a) * r * 0.86, deck(z, 2) + h - 0.025, z + r * 1.06 - Math.cos(a) * r * 0.86]), 0.009, 16), chrome, 0, 0, 0);
    }
    // 머리 뒤 보호 고리와, 그 뒤로 꼬리까지 흐르는 유선형 덮개
    for (const [x] of fronts) {
      const z = headZ + 0.28;
      const base = Math.min(deck(z, 2), deck(z, 3)) - 0.03;
      if (o.hoops) put(tube([[x - 0.17, base, z], [x - 0.15, headY - 0.02, z], [x, headY + 0.11, z], [x + 0.15, headY - 0.02, z], [x + 0.17, base, z]], 0.022, 28), o.hoops === 'chrome' ? chrome : trim, 0, 0, 0);
      if (o.humps) {
        const { to, w } = o.humps;
        const from = z + 0.03;
        const hump = (zz) => {
          const t = (zz - from) / (to - from);
          const y0 = Math.min(deck(zz, 2), deck(zz, 3));
          const y = y0 + (headY + 0.08 - Math.min(deck(from, 2), deck(from, 3))) * Math.cos((t * Math.PI) / 2) ** 1.3;
          const k = w * (1 - 0.5 * t);
          return [[0, y], [k * 0.6, y - (y - y0) * 0.08], [k, y - (y - y0) * 0.6], [k * 1.15, y0 - 0.03], [0, y0 - 0.03]];
        };
        put(loft(hump, steps(from, to - 0.02, 20), 8, { capFront: true }), mirrorPaint, x, 0, 0);
      }
    }
    // 접어 넣은 지붕 덮개: 실내 뒤의 낮고 넓은 천 두둑
    if (o.tonneau) {
      const [from, to] = [tub.to - 0.02, tub.to + o.tonneau];
      const cover = (z) => {
        const k = Math.sin((Math.PI * (z - from)) / (to - from)) ** 0.5;
        const [hw, y] = [deck(z, 1) * 0.78, Math.max(deck(z, 2), deck(z, 3))];
        return [[0, y + 0.05 * k], [hw * 0.8, y + 0.045 * k], [hw, y + 0.015 * k], [hw + 0.01, y - 0.04], [0, y - 0.04]];
      };
      put(loft(cover, steps(from + 0.01, to - 0.01, 10), 10, { capFront: true, capBack: true }), trim, 0, 0, 0);
    }
    // 파이프 뼈대 (버기): 지붕 선을 따라가는 양옆 봉, 가로 봉, 좌석 뒤 기둥과 버팀대
    if (o.cage) {
      const rail = (z, s) => [s * (roofLine(z, 3) + 0.04), roofLine(z, 2) - 0.02, z];
      const [zA, zB] = [sh.cabin[0][0], sh.cabin[sh.cabin.length - 1][0]];
      for (const s of [-1, 1]) {
        put(tube([[s * (roofLine(zA, 3) + 0.06), deck(zA, 3) - 0.08, zA - 0.06], ...sh.cabin.map(([z]) => rail(z, s)), [s * (roofLine(zB, 3) + 0.06), deck(zB, 3) - 0.1, zB + 0.08]], 0.032, 56), trim, 0, 0, 0);
        for (const z of o.cage.posts) put(tube([[s * deck(z, 1) * 0.82, deck(z, 3) - 0.04, z + 0.06], rail(z, s)], 0.03), trim, 0, 0, 0);
        const [a, b] = o.cage.brace;
        put(tube([[s * deck(b, 1) * 0.8, deck(b, 3) - 0.04, b], rail(a, s)], 0.024), trim, 0, 0, 0);
      }
      for (const z of o.cage.bars) put(tube([rail(z, -1), rail(z, 1)], 0.03), trim, 0, 0, 0);
    }
  }
  // 움직이지 않는 부품은 재질별로 하나로 합친다 (그리는 횟수를 줄인다)
  const merge = (group, keep = []) => {
    const byMat = new Map();
    for (const m of [...group.children]) {
      if (!m.isMesh || keep.includes(m)) continue;
      m.updateMatrix();
      if (!byMat.has(m.material)) byMat.set(m.material, []);
      byMat.get(m.material).push((m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix));
      group.remove(m);
    }
    for (const [mat, list] of byMat) group.add(new THREE.Mesh(mergeGeometries(list), mat));
  };
  merge(body, flames);
  merge(top);
  for (const w of wheels) merge(w.spin);
  const bodyW = cfg.size.widthM;

  // 차 아래 그림자 (해가 앞에 있어 뒤로 조금 길다)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyW * 1.7, 4.6 * 1.55),
    new THREE.MeshBasicMaterial({ map: makeSoftDotTexture(0.25, 1.6), color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false, fog: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.03, 0.5);
  shadow.renderOrder = 1;
  root.add(shadow);
  const shadowOpacity = shadow.material.opacity;

  let wheelAngle = 0;
  let roll = 0;
  let pitch = 0;
  let flameLevel = 0;
  const flameSize = { length: 1.2, width: 0.4 }; // main.js가 vfx.json의 값으로 바꾼다

  return {
    root,
    body,
    paint,
    shadow,
    top,
    camLift: sh.camLift || 0, // 키 큰 차는 뒤 시점 카메라를 올린다
    flameSize,
    rearWheelOffsets: [
      [-(bodyW / 2 - 0.17), 1.6],
      [bodyW / 2 - 0.17, 1.6],
    ],
    frontWheelOffsets: [
      [-(bodyW / 2 - 0.17), -1.25],
      [bodyW / 2 - 0.17, -1.25],
    ],
    update(dt, car, time) {
      root.position.x = car.x;
      root.position.y = car.y;
      root.rotation.y = -car.yaw;
      // 그림자는 노면에 남고, 높이 뜨면 흐려진다 (끊긴 도로 위·추락 중에는 숨긴다)
      shadow.position.y = 0.03 - car.y;
      shadow.visible = car.y > -0.01;
      shadow.material.opacity = shadowOpacity * Math.max(0.25, 1 - car.y / 8);
      // 차체 기울어짐: 옆으로 쏠림, 가속·제동 시 앞뒤 끄덕임
      const rollTarget = car.steer * cfg.steering.bodyRollDeg * (Math.PI / 180) * Math.min(1, car.speed / 30) + car.slip * 0.12;
      roll += (rollTarget - roll) * Math.min(1, dt * 7);
      const pitchTarget = car.airborne ? Math.max(-0.22, Math.min(0.14, car.vy * 0.012)) : car.braking ? 0.022 : car.boosting ? -0.03 : -0.008 * (1 - Math.min(1, car.speed / car.vTop));
      pitch += (pitchTarget - pitch) * Math.min(1, dt * 6);
      body.rotation.z = roll;
      body.rotation.x = pitch;
      body.position.y = Math.sin(time * 31) * 0.004 * Math.min(1, car.speed / 40);

      wheelAngle -= (car.speed / R) * dt;
      for (const w of wheels) {
        w.spin.rotation.x = wheelAngle * w.side;
        if (w.front) w.pivot.rotation.y = -car.steer * 0.32 + car.slip * 0.9;
      }

      tailMat.color.setRGB(2.2, 0.12, 0.08).multiplyScalar(car.braking ? 2.6 : 1.0);
      flameLevel += ((car.boosting ? 1 : 0) - flameLevel) * Math.min(1, dt * 10);
      flameMat.opacity = flameLevel;
      const len = flameLevel * flameSize.length * (1 + Math.sin(time * 70) * 0.2 + Math.sin(time * 113) * 0.12);
      for (const f of flames) {
        f.visible = flameLevel > 0.02;
        f.scale.set(1 + flameLevel * flameSize.width, 1 + flameLevel * flameSize.width, Math.max(0.01, len));
      }
    },
  };
}
