// 주인공 차: 코드로 만든 독자 디자인 (실제 차종을 본뜨지 않음, 로고·글자 없음)
// 램프는 이 게임만의 표시인 "단층선" 모양: 가운데가 갈라져 어긋난 한 줄 빛.
// 앞 = -Z, 오른쪽 = +X, 바퀴 바닥이 y = 0
import * as THREE from 'three';
import { makeSoftDotTexture } from './shared.js';
import { curve, loft, ribbon, steps } from './carBody.js';
import { mergeGeometries } from './mergeGeo.js';

const FRONT_Z = -1.42;
const REAR_Z = 1.4;
const R = 0.36; // 바퀴 반지름
const ARCH = 0.425; // 바퀴집 반지름

// 차체 단면 치수: [z, 옆 폭, 가운데 높이, 펜더 높이, 옆면 가장 넓은 높이, 아래 끝 높이, 허리 들어감]
const BODY = [
  [-2.3, 0.7, 0.42, 0.4, 0.33, 0.2, 0.0],
  [-2.18, 0.86, 0.5, 0.5, 0.38, 0.17, 0.0],
  [-1.85, 0.955, 0.575, 0.68, 0.48, 0.16, 0.01],
  [-1.42, 0.985, 0.655, 0.835, 0.56, 0.16, 0.02],
  [-0.95, 0.95, 0.72, 0.775, 0.57, 0.16, 0.07],
  [-0.2, 0.905, 0.76, 0.735, 0.58, 0.16, 0.13],
  [0.55, 0.935, 0.8, 0.8, 0.62, 0.16, 0.12],
  [1.4, 1.0, 0.83, 0.92, 0.64, 0.18, 0.03],
  [1.95, 0.97, 0.84, 0.895, 0.66, 0.24, 0.02],
  [2.24, 0.92, 0.85, 0.87, 0.68, 0.36, 0.02],
];
// 유리 지붕: [z, 아래 반폭, 꼭대기 높이, 꼭대기 반폭, 아래 높이]
const CABIN = [
  [-0.98, 0.5, 0.7, 0.3, 0.66],
  [-0.6, 0.68, 0.9, 0.44, 0.66],
  [-0.1, 0.735, 1.1, 0.46, 0.66],
  [0.3, 0.72, 1.16, 0.43, 0.68],
  [0.8, 0.62, 1.13, 0.34, 0.7],
  [1.4, 0.42, 1.01, 0.2, 0.74],
  [2.05, 0.16, 0.88, 0.06, 0.78],
];

function bodySection() {
  const f = [1, 2, 3, 4, 5, 6].map((k) => ((c) => (z) => c(z, k))(curve(BODY)));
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
function cabinSection() {
  const c = curve(CABIN);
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
const PAINT_GLSL = /* glsl */ `
  vec3 p = vec3(abs(vCar.x), vCar.yz);
  float dF = length(p.yz - vec2(${R.toFixed(3)}, ${FRONT_Z.toFixed(3)}));
  float dR = length(p.yz - vec2(${R.toFixed(3)}, ${REAR_Z.toFixed(3)}));
  if (p.x > 0.7 && min(dF, dR) < ${ARCH.toFixed(3)}) discard;
  // 검은 하부: 앞에서 낮고 옆구리에서 비스듬히 올라가는 선 (바퀴 사이가 깊게 파여 보인다)
  float line = 0.27 + 0.05 * smoothstep(-2.0, -2.3, p.z) + 0.30 * smoothstep(-0.55, 0.95, p.z) * (1.0 - smoothstep(0.98, 1.05, p.z)) + 0.16 * smoothstep(1.75, 2.2, p.z);
  float dark = 1.0 - smoothstep(line - 0.004, line + 0.004, p.y);
  dark = max(dark, step(0.7, p.x) * (1.0 - smoothstep(${(ARCH + 0.022).toFixed(3)}, ${(ARCH + 0.027).toFixed(3)}, min(dF, dR)))); // 바퀴집 테두리
  // 앞 흡입구: 가운데 넓은 입 + 양옆 세로 구멍
  float mouth = step(p.z, -2.2) * smoothstep(0.345, 0.335, p.y + 0.10 * p.x) * step(p.x, 0.52);
  mouth = max(mouth, step(p.z, -2.1) * step(0.57, p.x) * smoothstep(0.375, 0.365, p.y));
  dark = max(dark, mouth);
  // 보닛 공기 구멍과 엔진 덮개 살
  float vent = step(0.30, p.x) * step(p.x, 0.52) * step(-1.32, p.z) * step(p.z, -1.02) * step(0.6, p.y) * step(0.45, fract((p.z + p.x * 0.6) * 15.0));
  float louvre = step(0.34 - (p.z - 1.2) * 0.1, p.x) * step(p.x, 0.60) * step(1.5, p.z) * step(p.z, 2.02) * step(0.7, p.y) * step(0.5, fract(p.z * 13.0));
  dark = max(dark, max(vent, louvre));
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

// 단층선 램프: 바깥에서 안으로 오다가 꺾여 어긋나는 한 줄
const FAULT = [[0.9, 0.0], [0.62, 0.028], [0.44, 0.012], [0.36, -0.04], [0.27, 0.004], [0.0, -0.012]];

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
  const paint = paintByPosition(
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color(look.paint), metalness: 0.25, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.0 }),
    PAINT_GLSL,
  );
  const glass = paintByPosition(new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.85, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 }), GLASS_GLSL);
  glass.customProgramCacheKey = () => 'car-glass';
  paint.customProgramCacheKey = () => 'car-paint';
  const carbon = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.35, roughness: 0.42 });
  const well = new THREE.MeshStandardMaterial({ color: 0x030303, metalness: 0, roughness: 1, side: THREE.DoubleSide });
  const tire = new THREE.MeshStandardMaterial({ color: 0x08080a, metalness: 0, roughness: 0.82 });
  const rim = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.rim), metalness: 0.9, roughness: 0.28 });
  const disc = new THREE.MeshStandardMaterial({ color: 0x4a4c50, metalness: 0.9, roughness: 0.35 });
  const caliper = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.caliper), metalness: 0.2, roughness: 0.4 });

  // ── 차체와 유리 지붕
  add(loft(bodySection(), steps(-2.3, 2.24, 92), 34, { capFront: true, capBack: true }), paint);
  add(loft(cabinSection(), steps(-0.98, 2.05, 48), 20), glass);
  // 지붕 공기 흡입구
  const scoop = curve([[0.12, 0.1, 1.165], [0.3, 0.13, 1.215], [0.62, 0.11, 1.2], [1.15, 0.04, 1.08]]);
  add(loft((z) => ((w, y) => [[0, y], [w * 0.7, y - 0.01], [w, y - 0.07], [w, y - 0.12], [0, y - 0.12]])(scoop(z, 1), scoop(z, 2)), steps(0.12, 1.15, 16), 8, { capFront: true }), carbon);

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
  const section = bodySection();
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
    // 전조등: 검은 바탕 + 단층선 두 줄
    const bed = [[-2.17, 0.4], [-2.06, 0.385], [-1.95, 0.375], [-1.82, 0.365]].map(([z, u]) => flip(onBody(z, u, 0.004)));
    add(ribbon(bed, [0.1, 0.12, 0.1, 0.03], 0.02, 'y'), carbon);
    const beam = [[-2.18, 0.392], [-2.09, 0.37], [-2.05, 0.395], [-1.86, 0.358]].map(([z, u]) => flip(onBody(z, u, 0.022)));
    add(ribbon(beam, [0.02, 0.022, 0.022, 0.012], 0.03, 'y'), headMat);
    // 옆구리 흡입구 날과 사이드 스커트
    add(ribbon([flip([0.88, 0.15, -0.95]), flip([0.89, 0.15, -0.2]), flip([0.91, 0.16, 0.93])], [0.1, 0.16, 0.12], 0.03, 'x'), carbon);
    add(ribbon([flip([0.84, 0.34, -0.55]), flip([0.87, 0.42, 0.2]), flip([0.95, 0.58, 0.9])], [0.02, 0.05, 0.09], 0.03, 'y'), carbon);
    // 사이드미러
    add(ribbon([flip([0.66, 0.76, -0.5]), flip([0.93, 0.87, -0.48])], [0.09, 0.05], 0.02, 'z'), carbon);
    const mg = new THREE.SphereGeometry(1, 14, 10);
    mg.scale(0.11, 0.055, 0.075);
    const mirror = add(mg, mirrorPaint, s * 0.96, 0.885, -0.49);
    mirror.rotation.y = s * 0.15;
  }

  // ── 뒤: 검은 판, 단층선 후미등, 디퓨저, 날개
  const panel = new THREE.Shape([[-0.9, 0.71], [-0.8, 0.8], [0.8, 0.8], [0.9, 0.71], [0.84, 0.42], [-0.84, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(new THREE.ExtrudeGeometry(panel, { depth: 0.02, bevelEnabled: false }), carbon, 0, 0, 2.235);
  for (const s of [-1, 1]) {
    const pts = FAULT.map(([x, y]) => [s * x, 0.725 + y - x * 0.015, 2.275 - x * x * 0.03]);
    add(ribbon(s < 0 ? pts : pts.slice().reverse(), 0.024, 0.02, 'y'), tailMat);
    // 바깥쪽 아랫줄 (짧고 얇게)
    const low = [[0.88, -0.035], [0.64, -0.012], [0.5, -0.03]].map(([x, y]) => [s * x, 0.7 + y, 2.272 - x * x * 0.03]);
    add(ribbon(s < 0 ? low : low.reverse(), 0.012, 0.02, 'y'), tailMat);
  }
  add(ribbon([[-0.88, 0.875, 2.2], [-0.45, 0.91, 2.27], [0, 0.915, 2.29], [0.45, 0.91, 2.27], [0.88, 0.875, 2.2]], [0.1, 0.17, 0.18, 0.17, 0.1], 0.022, 'z'), carbon);
  const mesh = add(new THREE.PlaneGeometry(1.5, 0.17), well, 0, 0.55, 2.262);
  mesh.material = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 });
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
  for (const s of [-1, 1]) {
    const pipe = add(new THREE.CylinderGeometry(0.062, 0.062, 0.1, 18, 1, true), rim, s * 0.13, 0.55, 2.27);
    pipe.material = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.95, roughness: 0.25, side: THREE.DoubleSide });
    pipe.rotation.x = Math.PI / 2;
    const fGeo = new THREE.ConeGeometry(0.06, 1.0, 10, 1, true);
    fGeo.translate(0, 0.5, 0);
    fGeo.rotateX(Math.PI / 2); // 꼭짓점이 뒤(+Z)를 향하게
    flames.push(add(fGeo, flameMat, s * 0.13, 0.55, 2.31));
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
  for (let k = 0; k < 5; k++) {
    for (const off of [-0.17, 0.17]) {
      const g = ribbon([[W / 2 - 0.045, 0.02, 0], [W / 2 - 0.03, R * 0.4, 0], [W / 2 - 0.012, R * 0.71, 0]], [0.034, 0.028, 0.03], 0.022, 'z');
      // 판의 두께 방향을 바깥(X)으로 세우고 축 둘레로 돌린다
      g.rotateX((k / 5) * Math.PI * 2 + off);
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
      const track = z < 0 ? 0.82 : 0.835;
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

  return {
    root,
    shadow,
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
      const len = flameLevel * (1.2 + Math.sin(time * 70) * 0.25 + Math.sin(time * 113) * 0.15);
      for (const f of flames) {
        f.visible = flameLevel > 0.02;
        f.scale.set(1 + flameLevel * 0.4, 1 + flameLevel * 0.4, Math.max(0.01, len));
      }
    },
  };
}
