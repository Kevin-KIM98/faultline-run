// 코스를 화면에 그린다: 장애물, 폭발 예고, 점프대와 끊긴 도로, 해안(바다·절벽), 터널, 도착선, 붕괴 벽.
// 전부 코드로 만든 모양이다.
import * as THREE from 'three';
import { propMaterial, emitMaterial } from './materials.js';
import { hazardMesh } from './hazards.js';
import { mulberry32 } from './rng.js';
import { mergeGeometries } from './mergeGeo.js';
import { chunk, palmGeometry, rubble, smallRubble, signTexture, fallenPine, boulder } from './props.js';
import { createTrafficGeometry } from './trafficModel.js';

const FAR = 1e9;

// 옆모습(x, y 점들)을 길이 방향(z)으로 길게 뽑는다. 잘게 나눠야 커브에서 부드럽게 휜다.
function extrudeProfile(points, length, segments, flip = false) {
  const pos = [];
  const nor = [];
  const idx = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    let nx = y1 - y0;
    let ny = -(x1 - x0);
    const len = Math.hypot(nx, ny) || 1;
    nx = (nx / len) * (flip ? -1 : 1);
    ny = (ny / len) * (flip ? -1 : 1);
    const start = pos.length / 3;
    for (let s = 0; s <= segments; s++) {
      const z = -length / 2 + (length * s) / segments;
      pos.push(x0, y0, z, x1, y1, z);
      nor.push(nx, ny, 0, nx, ny, 0);
    }
    for (let s = 0; s < segments; s++) {
      const a = start + s * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

function flat(geo) {
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// scenery: 코스의 표지판·풍경 종류 (courses.json의 look), look: 분위기 값 (looks.js)
export function createCourseView({ scene, shared, track, game, billowCount, scenery, look }) {
  const wild = look.wild;
  const tone = look.view;
  const cfg = game.course.cfg;
  const jump = game.course.jump;
  const L = track.loopLengthM;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const edge = roadHalf + track.sidewalkWidthM;
  const gap = [jump.lip, jump.gapEnd];
  const cityEnd = cfg.sections[4].startM;
  const tunnelStart = cfg.sections[5].startM;
  const rnd = mulberry32(cfg.seed + 7);
  const orange = new THREE.Color(3.2, 1.1, 0.18);

  // ── 차를 따라다니는 긴 것들 (정해진 거리 범위에서만 보인다)
  const followers = new THREE.Group();
  scene.add(followers);
  const ranged = []; // 정해진 거리 범위에서만 보이는 것: 범위가 화면 밖이면 아예 그리지 않는다
  const addFollower = (geo, mat, x = 0, y = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, 0);
    m.frustumCulled = false;
    followers.add(m);
    ranged.push({ object: m, range: mat.uniforms.uShow.value });
    return m;
  };
  const coast = [cityEnd, tunnelStart + 12];
  if (!wild) {
    // 바다 (오른쪽) · 난간 · 절벽 (왼쪽)
    addFollower(flat(new THREE.PlaneGeometry(1600, 1500, 1, 150)), propMaterial(shared, tone.sea, 0.85, { show: coast }), edge + 800, -5);
    addFollower(new THREE.BoxGeometry(0.16, 0.5, 1500, 1, 1, 150), propMaterial(shared, 0x8f8a82, 0.3, { show: coast }), edge - 0.25, 0.85);
    addFollower(new THREE.BoxGeometry(0.3, 0.6, 1500, 1, 1, 150), propMaterial(shared, 0x3a3836, 0.1, { show: coast }), edge - 0.25, 0.3);
    const cliff = [
      [-edge, 0],
      [-edge - 5, 13],
      [-edge - 20, 36],
      [-edge - 55, 66],
      [-1500, 96],
    ];
    addFollower(extrudeProfile(cliff, 1500, 150), propMaterial(shared, 0x7a6248, 0.0, { show: coast, side: THREE.DoubleSide, grain: 60 }));
  }
  // 끊긴 도로 아래: 깊은 바닥, 흐르는 용암, 또는 물
  addFollower(flat(new THREE.PlaneGeometry(3000, 1500, 1, 150)), propMaterial(shared, tone.gap === 'sea' ? tone.sea : 0x040405, tone.gap === 'sea' ? 0.85 : 0.0, { show: [gap[0] - 4, gap[1] + 4], ...{ lava: { grain: 60, lava: 2 }, sea: { water: true } }[tone.gap] }), 0, { lava: -15, sea: -7, dark: -34 }[tone.gap]);
  // 터널: 벽·천장
  const W = edge;
  const tunnel = [[W, 0], [W, 3.4]];
  for (let i = 1; i < 12; i++) tunnel.push([W * Math.cos((i / 12) * Math.PI), 3.4 + 5.0 * Math.sin((i / 12) * Math.PI)]); // 둥근 천장
  tunnel.push([-W, 3.4], [-W, 0]);
  addFollower(extrudeProfile(tunnel, 1500, 150, true), propMaterial(shared, tone.tunnel, 0.0, { show: [tunnelStart, FAR], side: THREE.DoubleSide, grain: 15, grainAmount: 0.3 }));

  // ── 터널 조명·기둥: 20m마다 (300m 되감기에 맞춰 반복)
  const repeats = [];
  for (let c = -3; c <= 1; c++) for (let i = 0; i < L / 20; i++) repeats.push(c * L - i * 20 - 10);
  const dummy = new THREE.Object3D();
  const instanced = (geo, mat, place, list = repeats) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length * 2);
    let n = 0;
    for (const z of list) {
      for (const s of [-1, 1]) {
        place(dummy, s, z);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
      }
    }
    mesh.frustumCulled = false;
    scene.add(mesh);
    ranged.push({ object: mesh, range: mat.uniforms.uShow.value });
    return mesh;
  };
  const inTunnel = { show: [tunnelStart + 6, FAR] };
  instanced(new THREE.BoxGeometry(1.4, 0.1, 7), emitMaterial(shared, new THREE.Color(4.6, 2.7, 1.1), inTunnel), (d, s, z) => d.position.set(s * 6.2, 7.5, z));
  instanced(new THREE.BoxGeometry(0.5, 3.6, 0.9), propMaterial(shared, 0x2a2420, 0.0, inTunnel), (d, s, z) => d.position.set(s * (W - 0.25), 1.8, z + 10));
  // 벽을 따라 이어지는 안내 불빛
  instanced(new THREE.BoxGeometry(0.08, 0.1, 3.2), emitMaterial(shared, new THREE.Color(0.5, 2.6, 2.0), inTunnel), (d, s, z) => d.position.set(s * (W - 0.3), 1.25, z));

  if (!wild) {
    // 해안도로 야자수: 30m마다 길 양쪽 (가로등 사이)
    const palmZ = [];
    for (let c = -3; c <= 1; c++) for (let i = 0; i < L / 30; i++) palmZ.push(c * L - i * 30);
    const onCoast = { show: [cityEnd + 20, tunnelStart - 20] };
    const palm = palmGeometry();
    const placePalm = (d, s, z) => {
      d.position.set(s * (edge - 1.6), 0, z);
      d.rotation.set(0, z * 0.7 + s, 0);
      d.scale.setScalar(0.92 + ((Math.abs(z) / 30) % 3) * 0.08);
    };
    instanced(palm.trunk, propMaterial(shared, 0x5a4632, 0.0, { ...onCoast, grain: 3 }), placePalm, palmZ);
    instanced(palm.leaf, propMaterial(shared, 0x3a5424, 0.1, { ...onCoast, side: THREE.DoubleSide, leaf: true }), placePalm, palmZ);
  }
  dummy.scale.set(1, 1, 1);
  dummy.rotation.set(0, 0, 0);

  // ── 코스의 정해진 자리에 서 있는 것들 (매 프레임 되감기 기준으로 z를 옮긴다)
  const fixed = [];
  const addFixed = (object, d, x = 0, y = 0) => {
    object.position.set(x, y, 0);
    object.traverse((o) => (o.frustumCulled = false));
    scene.add(object);
    fixed.push({ object, d });
    return object;
  };
  const rock = propMaterial(shared, tone.rock, 0.0, { grain: 60, ...(tone.flat !== null ? { terrain: { flat: tone.flat, snow: tone.snow } } : {}) });
  // 터널 입구가 뚫린 산
  // 능선: 왼쪽은 절벽과 이어지고, 오른쪽은 바다 쪽으로 낮아지며 끝난다
  const ridge = new THREE.Shape();
  ridge.moveTo(W, 0);
  ridge.lineTo(W, 8.4);
  ridge.lineTo(-W, 8.4);
  ridge.lineTo(-W, 0);
  ridge.lineTo(-900, 0);
  const skyline = wild
    ? [[-900, 210], [-520, 240], [-300, 172], [-190, 150], [-110, 104], [-60, 92], [-20, 70], [15, 63], [48, 47], [80, 28], [118, 4], [150, -20], [185, -45], [215, -74]]
    : [[-900, 120], [-520, 150], [-300, 118], [-190, 126], [-110, 92], [-60, 84], [-20, 62], [15, 58], [48, 44], [80, 39], [118, 24], [150, 17], [185, 6], [215, -6]];
  for (const [x, y] of skyline) ridge.lineTo(x, y);
  ridge.lineTo(W, skyline.at(-1)[1]);
  ridge.closePath();
  addFixed(new THREE.Mesh(new THREE.ExtrudeGeometry(ridge, { depth: 8, bevelEnabled: false }), rock), tunnelStart + 8.5);
  // 입구: 둥근 돌테와 그 안쪽 불빛, 위에 표지판
  const portal = (rx, ry, inner, depth, mat, d) => {
    const shape = new THREE.Shape();
    shape.moveTo(rx, 0);
    shape.lineTo(rx, 3.4);
    shape.absellipse(0, 3.4, rx, ry, 0, Math.PI, false);
    shape.lineTo(-rx, 0);
    shape.lineTo(-rx + inner, 0);
    shape.lineTo(-rx + inner, 3.4);
    shape.absellipse(0, 3.4, rx - inner, ry - inner, Math.PI, 0, true);
    shape.lineTo(rx - inner, 0);
    shape.closePath();
    return addFixed(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 }), mat), d);
  };
  // 둥근 천장 위 모서리에 남는 틈을 산과 같은 색으로 막는다
  const lintel = new THREE.Shape();
  lintel.moveTo(W + 1, 0);
  lintel.lineTo(W + 1, 10);
  lintel.lineTo(-W - 1, 10);
  lintel.lineTo(-W - 1, 0);
  lintel.lineTo(-W, 0);
  lintel.lineTo(-W, 3.4);
  lintel.absellipse(0, 3.4, W, 5, Math.PI, 0, true);
  lintel.lineTo(W, 0);
  lintel.closePath();
  addFixed(new THREE.Mesh(new THREE.ExtrudeGeometry(lintel, { depth: 1, bevelEnabled: false, curveSegments: 24 }), rock), tunnelStart);
  portal(W + 1.6, 6.6, 1.6, 1.2, propMaterial(shared, 0xa89a84, 0.0, { grain: 6 }), tunnelStart - 0.4);
  portal(W + 0.1, 5.1, 0.28, 0.3, emitMaterial(shared, new THREE.Color(3.4, 2.0, 0.8)), tunnelStart - 1.2);
  // 길 위 표지판: 남은 거리를 알려 주고, 터널 입구에는 이름을 단다
  const steelMat = propMaterial(shared, 0x3a3a3c, 0.2);
  const board = (d, title, sub, y, wide, posts) => {
    const g = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide / 4), emitMaterial(shared, new THREE.Color(1.5, 1.5, 1.5), { map: signTexture(title, sub) }));
    face.position.set(0, y, 0.2);
    g.add(face, new THREE.Mesh(new THREE.BoxGeometry(wide + 0.2, wide / 4 + 0.2, 0.2).translate(0, y, 0), steelMat));
    if (posts) {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(roadHalf * 2 + 3, 0.25, 0.25).translate(0, y + wide / 8 + 0.2, -0.2), steelMat));
      for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, y + wide / 8 + 0.3, 0.28).translate(s * (roadHalf + 1.4), (y + wide / 8 + 0.3) / 2, -0.2), steelMat));
    }
    addFixed(g, d);
  };
  board(tunnelStart - 1.8, ...scenery.tunnelSign, 11.4, 13, false);
  for (const [d, title, sub] of scenery.signs) board(d, title, sub, 7.6, 8.4, true);
  // 도착선
  const goal = emitMaterial(shared, new THREE.Color(1.0, 3.6, 4.2));
  for (const s of [-1, 1]) addFixed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 7.2, 0.6), goal), cfg.lengthM, s * (roadHalf + 1.2), 3.6);
  addFixed(new THREE.Mesh(new THREE.BoxGeometry(roadHalf * 2 + 3, 0.6, 0.6), goal), cfg.lengthM, 0, 6.9);
  addFixed(new THREE.Mesh(flat(new THREE.PlaneGeometry(roadHalf * 2, 2.4)), emitMaterial(shared, new THREE.Color(0.9, 3.0, 3.6), { additive: true, opacity: 0.55, offset: true })), cfg.lengthM, 0, 0.03);

  // 네온 문: 길 위를 가로지르는 빛나는 틀 (기둥은 보도 위라 부딪히지 않는다)
  if (look.gates) {
    const { fromM, toM, everyM, colors } = look.gates;
    const x = roadHalf + 2.3;
    const tube = (y, r) => [new THREE.BoxGeometry(x * 2 + r, r, r).translate(0, y, 0), ...[-1, 1].map((s) => new THREE.BoxGeometry(r, y, r).translate(s * x, y / 2, 0))];
    const frame = mergeGeometries([...tube(9.2, 0.16), ...tube(8.5, 0.1).map((g) => g.translate(0, 0, 0.3))]);
    const mats = colors.map((c) => emitMaterial(shared, new THREE.Color(...c)));
    for (let d = fromM, i = 0; d < toM; d += everyM, i++) addFixed(new THREE.Mesh(frame, mats[i % mats.length]), d);
  }

  // 점프대: 경사면 + 줄무늬 + 끝선, 건너편 절단면, 길가 화살표 표지
  const rampLen = cfg.jump.rampLengthM;
  const rampGeo = new THREE.PlaneGeometry(roadHalf * 2, Math.hypot(rampLen, jump.lipHeight));
  const ramp = new THREE.Group();
  const slope = new THREE.Mesh(rampGeo, propMaterial(shared, 0x33333a, 0.35, { side: THREE.DoubleSide }));
  slope.rotation.x = -Math.PI / 2 + Math.atan2(jump.lipHeight, rampLen);
  slope.position.set(0, jump.lipHeight / 2 + 0.02, -rampLen / 2);
  ramp.add(slope);
  for (let i = 0; i < 3; i++) {
    const t = (i + 0.5) / 3;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(roadHalf * 2 - 1, 0.05, 0.7), emitMaterial(shared, orange));
    stripe.position.set(0, jump.lipHeight * t + 0.06, -rampLen * t);
    ramp.add(stripe);
  }
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.3, jump.lipHeight + 1.6, 0.3), emitMaterial(shared, orange));
    side.position.set(s * (roadHalf + 0.4), (jump.lipHeight + 1.6) / 2, -rampLen);
    ramp.add(side);
  }
  addFixed(ramp, jump.rampStart);
  addFixed(new THREE.Mesh(new THREE.PlaneGeometry(3000, 34), propMaterial(shared, tone.far, 0.0, { side: THREE.DoubleSide, ...(wild ? { grain: 60 } : {}) })), jump.gapEnd, 0, -17);
  addFixed(new THREE.Mesh(new THREE.BoxGeometry(roadHalf * 2 + 10, 1.2, 0.4), propMaterial(shared, 0x6a655e, 0.1)), jump.gapEnd - 0.2, 0, -0.6);
  addFixed(new THREE.Mesh(flat(new THREE.PlaneGeometry(roadHalf * 2, 1.2)), emitMaterial(shared, orange, { offset: true })), jump.gapEnd + 1, 0, 0.03);
  // 뛰어오른 쪽 절단면: 앞모습 카메라에서 끊긴 깊이가 보이게. 도로 두께, 어두운 흙, 깊은 곳의 불빛.
  const cut = new THREE.Group();
  const strata = [
    [0.9, -0.45, propMaterial(shared, 0x9a9184, 0.1, { grain: 6 })],
    [6, -3.9, propMaterial(shared, tone.mid, 0.0, { grain: 12 })],
    [27, -20.4, propMaterial(shared, tone.deep, 0.0, { grain: 30 })],
  ];
  for (const [h, y, m] of strata) {
    const face = new THREE.Mesh(new THREE.BoxGeometry(3000, h, 0.4), m);
    face.position.y = y;
    cut.add(face);
  }
  // 절단면에서 삐져나온 바위와 깨진 도로판, 철근
  const jut = [];
  const slabs = [];
  for (let i = 0; i < 34; i++) {
    const s = 1.2 + rnd() * 2.6;
    jut.push(chunk(rnd, s * 1.3, s, s).translate((rnd() - 0.5) * 46, -1.6 - rnd() * 8, -0.2 - rnd() * 0.5));
  }
  for (let i = 0; i < 11; i++) slabs.push(chunk(rnd, 2.2 + rnd() * 1.6, 0.5, 1.4 + rnd()).rotateX(rnd() * 0.5).translate((i - 5) * 2.3 + rnd(), -0.4 - rnd() * 0.3, -0.4 - rnd() * 0.5));
  const rods = [];
  for (let i = 0; i < 26; i++) rods.push(new THREE.CylinderGeometry(0.035, 0.035, 1.4 + rnd(), 5).rotateX(Math.PI / 2 + (rnd() - 0.3) * 0.9).translate((rnd() - 0.5) * 26, -0.7 - rnd() * 0.6, -0.9));
  cut.add(new THREE.Mesh(mergeGeometries(jut), propMaterial(shared, tone.jut, 0.0, { grain: 6 })));
  cut.add(new THREE.Mesh(mergeGeometries(slabs), propMaterial(shared, 0x8d857a, 0.05, { grain: 3 })));
  cut.add(new THREE.Mesh(mergeGeometries(rods), propMaterial(shared, 0x4a2a1a, 0.1)));
  for (let i = 0; i < 9; i++) {
    const vein = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3 + rnd() * 5, 0.1), emitMaterial(shared, new THREE.Color(3.0, 0.8, 0.12)));
    vein.position.set((i - 4) * 5 + rnd() * 3, -6 - rnd() * 5, -0.3);
    vein.rotation.z = (rnd() - 0.5) * 1.4;
    cut.add(vein);
  }
  addFixed(cut, jump.lip - 0.3);
  const arrowGeo = new THREE.BoxGeometry(1.5, 1.5, 0.2);
  const arrowMat = emitMaterial(shared, orange);
  for (let d = jump.lip - cfg.jump.noticeFromM; d < jump.lip - 20; d += 50) {
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(arrowGeo, arrowMat);
      sign.rotation.z = Math.PI / 4;
      addFixed(sign, d, s * (roadHalf + 1.6), 3.2);
    }
  }

  // ── 붕괴 벽: 차 뒤를 쫓아오는 먼지 덩어리 (따라잡히면 화면을 덮는다)
  const wall = new THREE.Group();
  const dust = new THREE.Mesh(new THREE.BoxGeometry(3000, 170, 60), emitMaterial(shared, new THREE.Color(...look.wall.back)));
  dust.position.set(0, 85, 30);
  wall.add(dust);
  const fissure = new THREE.Mesh(new THREE.BoxGeometry(edge * 2 + 20, 1.4, 0.6), emitMaterial(shared, new THREE.Color(...look.fissure)));
  fissure.position.set(0, 0.7, -0.4);
  wall.add(fissure);
  // 뭉게뭉게 굴러오는 먼지 구름: 공 여러 개를 겹쳐 앞면을 만든다
  const billows = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), propMaterial(shared, 0xffffff, 0.0), billowCount);
  const puffs = Array.from({ length: billowCount }, (_, i) => {
    const row = Math.floor((i / billowCount) * 4); // 아래쪽일수록 앞으로 나온다
    return { x: (rnd() * 2 - 1) * 75, y: row * 15 + rnd() * 10, z: row * 7 + rnd() * 6, r: 9 + row * 4 + rnd() * 6, p: rnd() * 6.28, s: 0.6 + rnd() * 0.9 };
  });
  const puffTint = new THREE.Color();
  puffs.forEach((p, i) => billows.setColorAt(i, puffTint.setRGB(...look.wall.tint).multiplyScalar(0.6 + rnd() * 0.7)));
  wall.add(billows);
  const rollBillows = (time) => {
    puffs.forEach((p, i) => {
      const a = time * p.s + p.p;
      dummy.position.set(p.x + Math.cos(a * 0.7) * 2, p.y + Math.sin(a) * 3, p.z + Math.cos(a) * 3);
      dummy.rotation.set(a * 0.5, a * 0.3, p.p);
      dummy.scale.setScalar(p.r * (1 + 0.1 * Math.sin(a * 1.7)));
      dummy.updateMatrix();
      billows.setMatrixAt(i, dummy.matrix);
    });
    billows.instanceMatrix.needsUpdate = true;
  };
  rollBillows(0);
  wall.traverse((o) => (o.frustumCulled = false));
  scene.add(wall);

  // ── 장애물
  const concrete = tone.concrete.map((c) => propMaterial(shared, c, 0.05, { grain: 3 }));
  const steelRod = propMaterial(shared, 0x5a2e1c, 0.1);
  const paintColors = [0x6a7078, 0x7a2a26, 0x2a3c5c, 0xb0aa9e, 0x3a3a3e];
  const carPaint = paintColors.map((c) => propMaterial(shared, c, 0.55));
  const glassMat = propMaterial(shared, 0x0c0e12, 0.9);
  const trimMat = propMaterial(shared, 0x0b0b0c, 0.15);
  const trafficGeo = createTrafficGeometry();
  const tailMat = emitMaterial(shared, new THREE.Color(3.0, 0.22, 0.1));
  const pillarMat = emitMaterial(shared, new THREE.Color(7.0, 0.3, 0.2));
  const geo = {
    small: [0, 1, 2].map(() => smallRubble(rnd)),
    big: [0, 1, 2].map(() => (wild ? { stone: boulder(rnd) } : rubble(rnd))),
    unit: flat(new THREE.PlaneGeometry(1, 1)),
    ring: flat(new THREE.RingGeometry(1.2, 1.9, 24)),
    pillar: new THREE.BoxGeometry(0.4, 9, 0.4),
    reflector: new THREE.BoxGeometry(0.16, 1.1, 0.08),
  };
  // 쓰러진 나무: 막는 차선 수마다 길이가 다르다
  const pines = new Map();
  const logWood = propMaterial(shared, tone.wood, 0.08, { grain: 3, grainAmount: 0.7 });
  const logGreen = propMaterial(shared, tone.green, 0.03, { grain: 3, grainAmount: 0.8 });
  const logEnd = emitMaterial(shared, new THREE.Color(3.0, 0.85, 0.16));
  const mesh = (g, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    return o;
  };
  const builders = {
    traffic(o) {
      const g = new THREE.Group();
      const t = trafficGeo[o.id % 3 === 2 ? 1 : 0]; // 셋 중 하나는 승합차
      g.add(mesh(t.paint, carPaint[o.id % carPaint.length]), mesh(t.glass, glassMat), mesh(t.dark, trimMat), mesh(t.tail, tailMat));
      return { root: g };
    },
    debris_small(o) {
      const g = new THREE.Group();
      const m = mesh(geo.small[o.id % 3], concrete[o.id % 3]);
      m.rotation.y = rnd() * 6;
      g.add(m);
      return { root: g };
    },
    debris_big(o) {
      const g = new THREE.Group();
      const r = geo.big[o.id % 3];
      g.add(mesh(r.stone, concrete[o.id % 3]));
      if (r.steel) g.add(mesh(r.steel, steelRod));
      g.rotation.y = (rnd() - 0.5) * 0.25;
      return { root: g };
    },
    falling(o) {
      const v = builders.debris_big(o);
      // 떨어질 자리를 바닥에 미리 보여 준다
      const mat = emitMaterial(shared, new THREE.Color(3.2, 0.3, 0.1), { additive: true, opacity: 1, offset: true });
      v.mark = mesh(geo.ring, mat, 0, 0.04, 0);
      v.markMat = mat;
      return v;
    },
    log(o) {
      const key = o.halfW.toFixed(2);
      if (!pines.has(key)) pines.set(key, fallenPine(rnd, o.halfW * 2));
      const p = pines.get(key);
      const g = new THREE.Group();
      g.add(mesh(p.wood, logWood), mesh(p.green, logGreen));
      // 양 끝의 반사판: 어디까지 막혔는지 멀리서도 보이게
      for (const s of [-1, 1]) g.add(mesh(geo.reflector, logEnd, s * (o.halfW - 0.1), 0.95, 0.55));
      return { root: g };
    },
    crack: (o) => ({ root: hazardMesh(shared, 'crack', o.halfW, o.halfL, o.id * 0.37) }),
    hole: (o) => ({ root: hazardMesh(shared, 'hole', o.halfW, o.halfL, o.id * 0.37) }),
    blast(o) {
      const g = new THREE.Group();
      // 예고: 붉은 바닥 + 네 귀퉁이 빛기둥 (멀리서도 보이게)
      const warnMat = emitMaterial(shared, new THREE.Color(5.0, 0.22, 0.14), { opacity: 0, offset: true });
      const warn = new THREE.Group();
      const floor = mesh(geo.unit, warnMat, 0, 0.03, 0);
      floor.scale.set(o.halfW * 2, 1, o.halfL * 2);
      warn.add(floor);
      // 폭발할 차선을 차 쪽으로 길게 칠한다. 앞이 가려져도 지금 달리는 차선이 위험한지 바로 보이게.
      const stripMat = emitMaterial(shared, new THREE.Color(3.2, 0.16, 0.1), { opacity: 0, offset: true });
      const strip = mesh(geo.unit, stripMat, 0, 0.03, o.halfL + cfg.explosion.warnStripM / 2);
      strip.scale.set(o.halfW * 2, 1, cfg.explosion.warnStripM);
      warn.add(strip);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) warn.add(mesh(geo.pillar, pillarMat, sx * o.halfW, 4.5, sz * o.halfL));
      // 충격파: 바닥을 따라 퍼지는 빛 고리 (불꽃과 연기는 effects.js)
      const fireMat = emitMaterial(shared, new THREE.Color(1.5, 0.55, 0.12), { additive: true, opacity: 0, offset: true });
      const fire = mesh(geo.ring, fireMat, 0, 0.06, 0);
      const scorch = hazardMesh(shared, 'scorch', o.halfW, o.halfL, o.id * 0.37);
      g.add(warn, fire, scorch);
      return { root: g, warn, warnMat, stripMat, fire, fireMat, scorch };
    },
  };
  const views = game.course.obstacles.map((o) => {
    const v = builders[o.type](o);
    v.o = o;
    v.root.traverse((n) => (n.frustumCulled = false));
    v.root.visible = false;
    scene.add(v.root);
    if (v.mark) {
      v.mark.frustumCulled = false;
      v.mark.visible = false;
      scene.add(v.mark);
    }
    return v;
  });

  return {
    followers,
    wall,
    // 부서질 때 튀는 조각의 색
    shardColor: (o) => (o.type === 'traffic' ? paintColors[o.id % paintColors.length] : o.type === 'log' ? (o.id % 2 ? tone.wood : tone.green) : tone.shard),
    // base: 되감기 기준 거리 (차의 화면 z = -(거리 - base))
    // wallAdvance: 따라잡힌 뒤 먼지 벽이 화면을 덮도록 더 밀어 넣는 거리
    // lookBack: 카메라가 뒤를 보고 있는가 (평소에는 벽이 보이지 않으니 그리지 않는다)
    update(base, time, viewDistance, wallAdvance = 0, lookBack = false) {
      const car = game.car;
      const carZ = -(car.distance - base);
      followers.position.z = carZ - 550;
      for (const r of ranged) r.object.visible = r.range.y > car.distance - 320 && r.range.x < car.distance + 1400;
      for (const f of fixed) {
        const rel = f.d - car.distance;
        f.object.visible = rel > -260 && rel < 1500;
        f.object.position.z = -(f.d - base);
      }
      wall.position.z = -(game.collapseD + wallAdvance - base);
      wall.visible = game.phase !== 'ready' && (lookBack || car.distance - game.collapseD - wallAdvance < 40);
      if (wall.visible) rollBillows(time);

      const ex = cfg.explosion;
      for (const v of views) {
        const o = v.o;
        const rel = o.d - car.distance;
        const show = !o.gone && rel > -60 && rel < viewDistance + 120 && !(o.hit && o.type === 'debris_small');
        v.root.visible = show;
        if (v.mark) v.mark.visible = false;
        if (!show) continue;
        const z = -(o.d - base);
        v.root.position.set(o.x, o.y, z);
        if (o.type === 'falling') {
          v.root.visible = o.state !== 'idle';
          if (o.state === 'falling') {
            v.mark.visible = true;
            v.mark.position.set(o.x, 0.04, z);
            v.markMat.uniforms.uOpacity.value = 0.55 + 0.45 * Math.sin(time * 26);
            v.root.rotation.x = o.y * 0.05;
          } else v.root.rotation.x = 0;
        } else if (o.type === 'blast') {
          v.warn.visible = o.state === 'warn';
          v.fire.visible = o.state === 'blast';
          v.scorch.visible = o.state === 'blast' || o.state === 'done';
          if (o.state === 'warn') {
            // 예고: 터질 때가 가까울수록 빨리 깜빡인다
            const t = o.timer / ex.warnSec;
            const blink = Math.abs(Math.sin(o.timer * (9 + 16 * t)));
            v.warnMat.uniforms.uOpacity.value = 0.45 + 0.5 * blink;
            v.stripMat.uniforms.uOpacity.value = 0.3 + 0.25 * blink;
          } else if (o.state === 'blast') {
            const t = Math.min(1, o.timer / ex.blastSec);
            const r = (o.halfW + 4) * (0.2 + 0.8 * Math.sqrt(t));
            v.fire.scale.set(r, 1, r);
            v.fireMat.uniforms.uOpacity.value = 1 - t * t;
          }
        } else if (o.type === 'traffic' && o.hit) {
          v.root.rotation.y = 0.5; // 들이받힌 차는 옆으로 틀어진다
        } else if (o.type === 'traffic') v.root.rotation.y = 0;
      }
    },
  };
}
