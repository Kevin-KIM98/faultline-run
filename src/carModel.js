// 주인공 차: 코드로 만든 독자 디자인 (실제 차종을 본뜨지 않음, 로고·글자 없음). 차마다 다른 치수는 carShapes.js
// 앞 = -Z, 오른쪽 = +X, 바퀴 바닥이 y = 0
import * as THREE from 'three';
import { makeSoftDotTexture } from './shared.js';
import { curve, loft, ribbon, steps } from './carBody.js';
import { mergeGeometries } from './mergeGeo.js';
import { CAR_SHAPES } from './carShapes.js';

const FRONT_Z = -1.42;
const REAR_Z = 1.4;
const R = 0.36; // 바퀴 반지름
const ARCH = 0.425; // 바퀴집 반지름

function bodySection(table) {
  const f = [1, 2, 3, 4, 5, 6].map((k) => ((c) => (z) => c(z, k))(curve(table)));
  return (z) => {
    const [hw, yc, yf, ys, yb, tuck] = f.map((g) => g(z));
    return [
      [0, yc],
      [hw * 0.3, yc + 0.004],
      [hw * 0.56, yc + (yf - yc) * 0.42],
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
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${glsl}`);
  };
  return material;
}
// 몸체에 칠하는 규칙. 흡입구 모양·보닛 구멍·줄무늬는 차마다 다르다
const paintGlsl = (sh, stripe) => /* glsl */ `
  vec3 p = vec3(abs(vCar.x), vCar.yz);
  float dF = length(p.yz - vec2(${R.toFixed(3)}, ${FRONT_Z.toFixed(3)}));
  float dR = length(p.yz - vec2(${R.toFixed(3)}, ${REAR_Z.toFixed(3)}));
  float skirt = ${sh.skirt ? '1.0' : '0.0'}; // 뒷바퀴 덮개: 아래쪽만 열린다
  if (skirt > 0.5 && p.y > 0.27) dR = 9.0;
  if (p.x > 0.7 && min(dF, dR) < ${ARCH.toFixed(3)}) discard;
  // 검은 하부: 앞에서 낮고 옆구리에서 비스듬히 올라가는 선 (바퀴 사이가 깊게 파여 보인다)
  float line = 0.27 + 0.05 * smoothstep(-2.0, -2.3, p.z) + ${sh.skirt ? '0.0' : '0.30'} * smoothstep(-0.55, 0.95, p.z) * (1.0 - smoothstep(0.98, 1.05, p.z)) + 0.16 * smoothstep(1.75, 2.2, p.z);
  float dark = 1.0 - smoothstep(line - 0.004, line + 0.004, p.y);
  dark = max(dark, step(0.7, p.x) * (1.0 - smoothstep(${(ARCH + 0.022).toFixed(3)}, ${(ARCH + 0.027).toFixed(3)}, min(dF, dR)))); // 바퀴집 테두리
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
  ][sh.mouth]}
  dark = max(dark, mouth);
  // 보닛 공기 구멍과 엔진 덮개 살
  float vent = 0.0;
  ${['', 'vent = step(0.30, p.x) * step(p.x, 0.52) * step(-1.32, p.z) * step(p.z, -1.02) * step(0.6, p.y) * step(0.45, fract((p.z + p.x * 0.6) * 15.0));', 'vent = step(abs(p.x - 0.36 + 0.05 * p.z), 0.05) * step(-1.55, p.z) * step(p.z, -0.75) * step(0.6, p.y); vent = max(vent, step(0.8, p.x) * step(-0.82, p.z) * step(p.z, -0.62) * step(0.45, p.y) * step(p.y, 0.72));'][sh.vents]}
  float louvre = ${sh.louvre ? 'step(0.34 - (p.z - 1.2) * 0.1, p.x) * step(p.x, 0.60) * step(1.5, p.z) * step(p.z, 2.02) * step(0.7, p.y) * step(0.5, fract(p.z * 13.0))' : '0.0'};
  dark = max(dark, max(vent, louvre));
  ${sh.stripe ? `// 가운데 두 줄과 옆구리 사선
  float band = step(0.6, step(abs(p.x - 0.15), 0.07) * step(0.25, p.y));
  band = max(band, step(0.7, p.x) * step(abs(p.z - 0.05 + (p.y - 0.4) * 0.8), 0.09) * step(p.y, 0.72));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${stripe.toArray().map((v) => v.toFixed(4)).join(', ')}), band);` : ''}
  // 패널 이음새: 보닛, 문, 뒤 덮개
  float gap = seam(p.x - (0.60 + 0.10 * (p.z + 1.6)), 0.0035) * step(-2.0, p.z) * step(p.z, -0.98) * step(0.5, p.y);
  gap = max(gap, seam(p.z + 0.80 + (p.y - 0.5) * 0.45, 0.004) * step(0.55, p.x) * step(line, p.y));
  gap = max(gap, seam(p.z - 0.52 - (p.y - 0.5) * 0.9, 0.004) * step(0.55, p.x) * step(line, p.y));
  gap = max(gap, seam(p.z - 2.08, 0.0035) * step(0.6, p.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.012, 0.014), max(dark, gap * 0.9));
  roughnessFactor = mix(roughnessFactor, 0.5, dark);
`;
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
  const [z0, z1] = [sh.body[0][0], sh.body[sh.body.length - 1][0]];
  const paint = paintByPosition(
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color(look.paint), metalness: 0.25, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.0 }),
    paintGlsl(sh, new THREE.Color(look.stripe || '#ffffff')),
  );
  const glass = paintByPosition(new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.85, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 }), GLASS_GLSL);
  glass.customProgramCacheKey = () => 'car-glass';
  paint.customProgramCacheKey = () => `car-paint-${cfg.id}`;
  const carbon = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.35, roughness: 0.42 });
  const well = new THREE.MeshStandardMaterial({ color: 0x030303, metalness: 0, roughness: 1, side: THREE.DoubleSide });
  const tire = new THREE.MeshStandardMaterial({ color: 0x08080a, metalness: 0, roughness: 0.82 });
  const rim = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.rim), metalness: 0.9, roughness: 0.28 });
  const disc = new THREE.MeshStandardMaterial({ color: 0x4a4c50, metalness: 0.9, roughness: 0.35 });
  const caliper = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.caliper), metalness: 0.2, roughness: 0.4 });

  // ── 차체와 유리 지붕
  add(loft(bodySection(sh.body), steps(z0, z1, 92), 34, { capFront: true, capBack: true }), paint);
  add(loft(cabinSection(sh.cabin), steps(sh.cabin[0][0], sh.cabin[sh.cabin.length - 1][0], 48), 20), glass);
  // 지붕 공기 흡입구: 지붕 곡선을 따라 얹힌다
  if (sh.scoop) {
    const roof = curve(sh.cabin);
    const from = sh.cabin[3][0] - 0.18;
    const w = curve([[from, 0.1], [from + 0.18, 0.13], [from + 0.5, 0.11], [from + 1.03, 0.04]]);
    const up = curve([[from, 0.03], [from + 0.18, 0.055], [from + 0.5, 0.055], [from + 1.03, 0.02]]);
    add(loft((z) => ((k, y) => [[0, y], [k * 0.7, y - 0.01], [k, y - 0.07], [k, y - 0.12], [0, y - 0.12]])(w(z), roof(z, 2) + up(z)), steps(from, from + 1.03, 16), 8, { capFront: true }), carbon);
  }

  // ── 앞: 스플리터, 검은 흡입구, 램프
  const lip = new THREE.Shape();
  lip.moveTo(-0.95, -1.9);
  lip.quadraticCurveTo(-0.95, -2.26, -0.72, -2.36);
  lip.quadraticCurveTo(0, -2.47, 0.72, -2.36);
  lip.quadraticCurveTo(0.95, -2.26, 0.95, -1.9);
  const lipGeo = new THREE.ExtrudeGeometry(lip, { depth: 0.025, bevelEnabled: false, curveSegments: 10 });
  lipGeo.rotateX(Math.PI / 2); // 바닥과 나란히
  add(lipGeo, carbon, 0, 0.165, 0);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.16, 0.3), carbon, s * 0.55, 0.26, -2.2); // 흡입구 칸막이
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 4.0, 3.6), fog: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.12, 0.08), fog: false });
  const section = bodySection(sh.body);
  // 앞 펜더 위 곡면에 붙는 위치 계산
  const onBody = (z, u, lift = 0.006) => {
    const pts = section(z);
    const f = u * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    const t = f - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t + lift, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t + lift, z - lift];
  };
  const mirrorPaint = new THREE.MeshPhysicalMaterial({ color: paint.color, metalness: 0.25, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07 });
  for (const s of [-1, 1]) {
    const flip = ([x, y, z]) => [s * x, y, z];
    // 전조등: 검은 바탕 위에 빛나는 선
    const bed = sh.bed.map(([z, u]) => flip(onBody(z, u, 0.004)));
    add(ribbon(bed, sh.bed.map((_, i) => (i === sh.bed.length - 1 ? 0.03 : 0.11)), 0.02, 'y'), carbon);
    for (const line of sh.beams) {
      const beam = line.map(([z, u]) => flip(onBody(z, u, 0.022)));
      add(ribbon(beam, line.map((_, i) => (i === line.length - 1 ? 0.012 : 0.022)), 0.03, 'y'), headMat);
    }
    if (sh.canards) for (const [y, z] of [[0.3, -2.02], [0.42, -1.98]]) add(ribbon([flip([0.84, y, z - 0.12]), flip([0.95, y + 0.02, z]), flip([0.99, y + 0.07, z + 0.16])], [0.1, 0.12, 0.08], 0.012, 'x'), carbon);
    // 옆구리 흡입구 날과 사이드 스커트
    add(ribbon([flip([0.88, 0.15, -0.95]), flip([0.89, 0.15, -0.2]), flip([0.91, 0.16, 0.93])], [0.1, 0.16, 0.12], 0.03, 'x'), carbon);
    if (!sh.skirt) add(ribbon([flip([0.84, 0.34, -0.55]), flip([0.87, 0.42, 0.2]), flip([0.95, 0.58, 0.9])], [0.02, 0.05, 0.09], 0.03, 'y'), carbon);
    // 사이드미러
    const [mx, my, mz] = sh.mirror;
    add(ribbon([flip([mx - 0.3, my - 0.125, mz - 0.01]), flip([mx - 0.03, my - 0.015, mz + 0.01])], [0.09, 0.05], 0.02, 'z'), carbon);
    const mg = new THREE.SphereGeometry(1, 14, 10);
    mg.scale(0.11, 0.055, 0.075);
    const mirror = add(mg, mirrorPaint, s * mx, my, mz);
    mirror.rotation.y = s * 0.15;
  }

  // ── 뒤: 검은 판, 후미등, 날개
  const [pa, pb, pc] = sh.panel;
  const panel = new THREE.Shape([[-pa[0], pa[1]], [-pb[0], pb[1]], pb, pa, pc, [-pc[0], pc[1]]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(new THREE.ExtrudeGeometry(panel, { depth: 0.02, bevelEnabled: false }), carbon, 0, 0, z1 - 0.005);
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
  add(new THREE.PlaneGeometry(pc[0] * 1.8, 0.13), soot, 0, pc[1] + 0.09, z1 + 0.022);
  const floor = add(new THREE.BoxGeometry(1.5, 0.02, 0.62), carbon, 0, 0.27, 2.08);
  floor.rotation.x = -0.32;
  for (const x of [-0.66, -0.4, -0.14, 0.14, 0.4, 0.66]) {
    const fin = new THREE.Shape([[1.8, 0.17], [2.3, 0.215], [2.34, 0.4], [2.1, 0.36]].map(([z, y]) => new THREE.Vector2(-z, y)));
    const g = new THREE.ExtrudeGeometry(fin, { depth: 0.018, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    add(g, carbon, x - 0.009, 0, 0);
  }

  // ── 배기구와 부스터 불꽃
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 4.0), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const flames = [];
  const chrome = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.95, roughness: 0.25, side: THREE.DoubleSide });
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
  const W = 0.29;
  const tireGeo = new THREE.LatheGeometry([[R * 0.7, -W / 2], [R * 0.93, -W / 2], [R, -W / 2 + 0.035], [R, W / 2 - 0.035], [R * 0.93, W / 2], [R * 0.7, W / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 36);
  tireGeo.rotateZ(Math.PI / 2);
  const barrelGeo = new THREE.LatheGeometry([[R * 0.74, W / 2 - 0.002], [R * 0.7, W / 2 - 0.012], [R * 0.66, W / 2 - 0.05], [R * 0.64, -W / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 36);
  barrelGeo.rotateZ(-Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.02, 28);
  discGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.035, 0.05, 0.05, 12);
  hubGeo.rotateZ(-Math.PI / 2);
  const spokePos = [];
  const [arms, split] = sh.spokes;
  for (let k = 0; k < arms; k++) {
    for (const off of split ? [-split, split] : [0]) {
      const g = ribbon([[W / 2 - 0.045, 0.02, 0], [W / 2 - 0.03, R * 0.4, 0], [W / 2 - 0.012, R * 0.71, 0]], [0.034, 0.028, 0.03], 0.022, 'z');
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
