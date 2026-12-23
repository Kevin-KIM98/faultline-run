// 코스 2의 풍경: 구간마다 다른 산비탈, 소나무 숲, 용암 벌판, 난간, 끊긴 다리의 탑. 전부 코드로 만든다.
// 지형은 300m마다 똑같이 되풀이되는 조각이고, 구간 범위에서만 보인다.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';
import { propMaterial, emitMaterial } from './materials.js';
import { mergeGeometries } from './mergeGeo.js';
import { chunk, pineGeometry, deadTreeGeometry } from './props.js';
import { CHUNKS, drawnCount } from './buildings.js';

const FAR = 1e9;
// 길 가장자리에서 바깥으로 u(m) 떨어진 곳의 높이. [왼쪽, 오른쪽]
const PROFILES = {
  forest: [
    [[0, 0], [3, 0], [8, 1.6], [20, 9], [45, 24], [100, 52], [205, 84], [330, 0]],
    [[0, 0], [3, 0], [10, 0.9], [30, 6], [70, 18], [205, 44], [330, 0]],
  ],
  slide: [
    [[0, 0], [3.4, 0], [6, 4.5], [11, 16], [20, 28], [45, 50], [100, 82], [205, 108], [330, 0]],
    [[0, 0], [3.4, 0], [7, -3], [16, -11], [40, -28], [100, -52], [330, -70]],
  ],
  lava: [
    [[0, 0], [4, -0.2], [10, -0.8], [40, -0.6], [100, 5], [205, 26], [330, 0]],
    [[0, 0], [4, -0.2], [10, -0.8], [48, -1.0], [205, 10], [330, 0]],
  ],
  ledge: [
    [[0, 0], [2.6, 0], [4.2, 6], [8, 19], [18, 36], [45, 60], [100, 90], [205, 118], [330, 0]],
    [[0, 0], [1.9, 0], [2.7, -3], [5, -16], [12, -42], [40, -64], [100, -72], [330, -72]],
  ],
};
const ROUGH = { forest: 0.8, slide: 1.5, lava: 0.7, ledge: 1.7 };
const COLS = [0, 1.9, 2.6, 3.4, 4.3, 5.6, 7.5, 10, 13.5, 18, 25, 35, 48, 68, 100, 145, 205, 260, 330];

const lerpAt = (pts, u) => {
  for (let i = 1; i < pts.length; i++) {
    if (u <= pts[i][0]) {
      const [u0, h0] = pts[i - 1];
      const [u1, h1] = pts[i];
      return h0 + ((h1 - h0) * (u - u0)) / (u1 - u0);
    }
  }
  return pts[pts.length - 1][1];
};
// 300m마다 되풀이되는 울퉁불퉁함 (-1~1 근처)
const bumps = (d, u, s) => {
  const w = (d * Math.PI * 2) / 300;
  return 0.42 * Math.sin(w * 3 + u * 0.05 + s * 2.1) + 0.3 * Math.sin(w * 8 - u * 0.11 + s) + 0.24 * Math.sin(w * 17 + u * 0.31 + s * 3.7) + 0.2 * Math.sin(w * 29 - u * 0.63 + s * 1.3);
};
export function terrainHeight(kind, side, u, d) {
  const h = lerpAt(PROFILES[kind][side < 0 ? 0 : 1], u);
  const grow = Math.max(0, Math.min(1, (u - 2.6) / 9)); // 길가는 평평하게 두어 차와 난간에 닿지 않는다
  return h + bumps(d, u, side + 5) * grow * ROUGH[kind] * (1 + Math.min(5, u / 22));
}

// 실제로 그려지는 면의 높이: 격자 사이를 곧게 이은 값이라, 나무와 바위를 여기에 맞춰야 떠 보이지 않는다
const ROWS = 40;
function surfaceHeight(kind, side, u, d) {
  let c = 1;
  while (c < COLS.length - 1 && COLS[c] < u) c++;
  const a = Math.min(1, (u - COLS[c - 1]) / (COLS[c] - COLS[c - 1]));
  const step = 300 / ROWS;
  const r = Math.floor(d / step) * step;
  const b = (d - r) / step;
  const h = (cc, dd) => terrainHeight(kind, side, COLS[cc], dd);
  return (h(c - 1, r) * (1 - a) + h(c, r) * a) * (1 - b) + (h(c - 1, r + step) * (1 - a) + h(c, r + step) * a) * b;
}

function terrainGeometry(kind, side, roadHalf) {
  const rows = ROWS;
  const pos = [];
  const nor = [];
  const idx = [];
  const n = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const d = (r / rows) * 300;
    for (const u of COLS) {
      const e = 0.7;
      const du = (terrainHeight(kind, side, u + e, d) - terrainHeight(kind, side, Math.max(0, u - e), d)) / (u < e ? u + e : 2 * e);
      const dd = (terrainHeight(kind, side, u, d + e) - terrainHeight(kind, side, u, d - e)) / (2 * e);
      n.set(-du * side, 1, dd).normalize();
      pos.push(side * (roadHalf + u), terrainHeight(kind, side, u, d), -d);
      nor.push(n.x, n.y, n.z);
    }
  }
  const W = COLS.length;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < W - 1; c++) {
      const a = r * W + c;
      if (side > 0) idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W);
      else idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
// 지형이 시작되는 단면: 앞 구간보다 높은 산이 속이 빈 채로 보이지 않게 막는다
function capGeometry(kind, d, roadHalf, bottom) {
  const pos = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < COLS.length - 1; i++) {
      const [a, b] = [COLS[i], COLS[i + 1]];
      const q = [[a, terrainHeight(kind, side, a, d)], [b, terrainHeight(kind, side, b, d)], [b, bottom], [a, bottom]].map(([u, y]) => [side * (roadHalf + u), y, 0]);
      const order = side > 0 ? [0, 3, 2, 0, 2, 1] : [0, 2, 3, 0, 1, 2];
      for (const k of order) pos.push(...q[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function createMountain({ scene, track, shared, course }) {
  const L = track.loopLengthM;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const sec = course.cfg.sections;
  const gap = [course.jump.lip, course.jump.gapEnd];
  const zones = { forest: [-FAR, sec[1].startM], slide: [sec[1].startM, sec[2].startM], lava: [sec[2].startM, sec[4].startM], ledge: [sec[4].startM, sec[5].startM + 12] };
  const rnd = mulberry32(course.cfg.seed + 3);
  const all = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const put = (mesh, [from, to]) => {
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    all.push({ m: mesh, from, to });
    return mesh;
  };
  // spots: { x, y, d, ry, k(크기), rx, rz, c(밝기) }[] → 네 구간에 복사
  const instanced = (geo, mat, spots, range) => {
    if (!spots.length) return;
    const m = new THREE.InstancedMesh(geo, mat, spots.length * CHUNKS.length);
    let n = 0;
    for (const c of CHUNKS) {
      for (const s of spots) {
        dummy.position.set(s.x, s.y ?? 0, -s.d + c * L);
        dummy.rotation.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0);
        dummy.scale.setScalar(s.k ?? 1);
        dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix);
        if (s.c) m.setColorAt(n, tint.setScalar(s.c));
        n++;
      }
    }
    put(m, range);
  };

  // ── 지형
  const rockOf = {
    forest: propMaterial(shared, 0x5d5a55, 0.0, { show: zones.forest, grain: 60, terrain: { flat: 0x454f39, snow: 46 } }),
    slide: propMaterial(shared, 0x6b6660, 0.0, { show: zones.slide, grain: 60, terrain: { flat: 0x4a4640, snow: 40 } }),
    lava: propMaterial(shared, 0x232326, 0.12, { show: zones.lava, hide: gap, grain: 60, terrain: { flat: 0x1a1a1d, snow: 500 }, lava: 1 }),
    ledge: propMaterial(shared, 0x74706b, 0.0, { show: zones.ledge, grain: 60, terrain: { flat: 0x4d4f4a, snow: 44 } }),
  };
  for (const kind of Object.keys(zones)) {
    for (const side of [-1, 1]) instanced(terrainGeometry(kind, side, roadHalf), rockOf[kind], [{ x: 0, d: 0 }], zones[kind]);
  }
  const fixed = [];
  const addFixed = (object, d) => {
    object.traverse((o) => (o.frustumCulled = false));
    scene.add(object);
    fixed.push({ object, d });
  };
  // 끊긴 다리 쪽은 땅 위로 솟은 부분만 막는다: 그 아래 절단면은 courseView.js가 그린다
  for (const [kind, d, bottom = -80] of [['slide', zones.slide[0]], ['lava', zones.lava[0]], ['lava', gap[0] - 0.6, -1.5], ['lava', gap[1] + 0.3, -1.5], ['ledge', zones.ledge[0]]]) {
    addFixed(new THREE.Mesh(capGeometry(kind, d, roadHalf, bottom), propMaterial(shared, kind === 'lava' ? 0x232326 : 0x5f5a54, 0, { grain: 60, side: THREE.DoubleSide })), d);
  }

  // ── 나무: 비탈 높이에 맞춰 심는다. 길가 4m 안에는 두지 않는다
  const plant = (kind, side, count, [uMin, uMax], [kMin, kMax], pow = 1.6) => {
    const spots = [];
    for (let i = 0; i < count; i++) {
      const d = ((i + rnd() * 0.9) / count) * L;
      const u = uMin + Math.pow(rnd(), pow) * (uMax - uMin);
      spots.push({ x: side * (roadHalf + u), y: surfaceHeight(kind, side, u, d) - 0.5, d, ry: rnd() * 6.28, k: kMin + rnd() * (kMax - kMin), rz: (rnd() - 0.5) * 0.06, c: 0.65 + rnd() * 0.7 });
    }
    return spots;
  };
  const pine = pineGeometry(rnd);
  const woods = {
    forest: [...plant('forest', -1, 64, [4.6, 80], [0.8, 1.45]), ...plant('forest', 1, 58, [4.6, 80], [0.8, 1.4])],
    slide: [...plant('slide', -1, 14, [17, 60], [0.7, 1.1]), ...plant('slide', 1, 34, [6.5, 60], [0.9, 1.5])],
    ledge: [...plant('ledge', -1, 16, [16, 60], [0.6, 1.0])],
  };
  for (const [kind, spots] of Object.entries(woods)) {
    instanced(pine.trunk, propMaterial(shared, 0x3b2f27, 0, { show: zones[kind] }), spots, zones[kind]);
    instanced(pine.crown, propMaterial(shared, 0x35503f, 0.03, { show: zones[kind], grain: 3, grainAmount: 0.8 }), spots, zones[kind]);
  }
  const dead = plant('lava', -1, 11, [5, 45], [0.7, 1.2]).concat(plant('lava', 1, 11, [5, 45], [0.7, 1.2]));
  instanced(deadTreeGeometry(rnd), propMaterial(shared, 0x17130f, 0, { show: zones.lava, hide: [gap[0] - 6, gap[1] + 6] }), dead, zones.lava);

  // ── 길가 바위
  const stones = [chunk(rnd, 1.6, 1.0, 1.5), chunk(rnd, 2.6, 1.9, 2.2)];
  for (const [kind, count, color] of [['forest', 9, 0x56534e], ['slide', 26, 0x6b655d], ['lava', 22, 0x1d1c1f], ['ledge', 16, 0x6a665f]]) {
    stones.forEach((g, i) => {
      const spots = [];
      for (let n = 0; n < count; n++) {
        const side = kind === 'ledge' || rnd() < 0.6 ? -1 : 1;
        const steep = kind === 'ledge' || (kind === 'slide' && side < 0); // 절벽 아래는 자락에만 놓는다
        const u = steep ? 2.0 + i * 0.25 + rnd() * 0.5 : 2.4 + i * 0.8 + rnd() * 5;
        const d = ((n + rnd()) / count) * L;
        spots.push({ x: side * (roadHalf + u), y: surfaceHeight(kind, side, u, d) + 0.05, d, ry: rnd() * 6, rx: rnd() * 0.6, k: 0.45 + rnd() * 0.75 });
      }
      instanced(g, propMaterial(shared, color, 0.08, { show: zones[kind], hide: [gap[0] - 3, gap[1] + 3], grain: 6, grainAmount: 0.7 }), spots, zones[kind]);
    });
  }

  // ── 난간과 반사 말뚝 (차를 따라다니는 긴 띠 + 구간마다 되풀이되는 기둥)
  const followers = new THREE.Group();
  scene.add(followers);
  const open = [-FAR, sec[5].startM - 2];
  const railHide = [gap[0] - 12, gap[1] + 2];
  const railX = roadHalf + 1.05;
  const steel = propMaterial(shared, 0x8b9099, 0.45, { show: open, hide: railHide });
  for (const [y, h] of [[0.72, 0.15], [0.5, 0.13]]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, h, 1500, 1, 1, 150), steel);
    rail.position.set(railX, y, 0);
    rail.frustumCulled = false;
    rail.renderOrder = 3;
    followers.add(rail);
  }
  // 터널 안의 보도: 도로 끝에서 벽까지
  const inside = { show: [sec[5].startM - 1, FAR] };
  for (const s of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(track.sidewalkWidthM + 0.4, 0.2, 1500, 1, 1, 150), propMaterial(shared, 0x77736c, 0.2, { ...inside, grain: 6 }));
    walk.position.set(s * (roadHalf + track.sidewalkWidthM / 2 + 0.2), 0.08, 0);
    walk.frustumCulled = false;
    walk.renderOrder = 3;
    followers.add(walk);
  }
  const posts = [];
  for (let d = 2.5; d < L; d += 5) posts.push({ x: railX + 0.12, d });
  instanced(new THREE.BoxGeometry(0.12, 0.85, 0.14).translate(0, 0.42, 0), propMaterial(shared, 0x4a4d52, 0.2, { show: open, hide: railHide }), posts, open);
  const marks = [];
  for (let d = track.lampSpacingM / 2; d < L; d += track.lampSpacingM) for (const s of [-1, 1]) marks.push({ x: s * (roadHalf + 0.75), d });
  instanced(new THREE.BoxGeometry(0.13, 1.05, 0.07).translate(0, 0.52, 0), propMaterial(shared, 0xb9bcc0, 0.1, { show: open, hide: railHide }), marks, open);
  instanced(new THREE.BoxGeometry(0.11, 0.2, 0.09).translate(0, 0.9, 0), emitMaterial(shared, new THREE.Color(2.6, 1.5, 0.45), { show: open, hide: railHide }), marks, open);

  // ── 끊긴 다리: 양쪽 끝에 남은 탑과 늘어진 줄
  const concrete = propMaterial(shared, 0x7b7f86, 0.05, { grain: 15, grainAmount: 0.5 });
  const cable = propMaterial(shared, 0x22252a, 0.1);
  const tower = (d, dir, lean) => {
    const g = new THREE.Group();
    const parts = [];
    for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(1.5, 27, 2.0).translate(s * (roadHalf + 2.4), 9.5, 0));
    parts.push(new THREE.BoxGeometry(roadHalf * 2 + 6, 1.7, 1.5).translate(0, 15, 0), new THREE.BoxGeometry(roadHalf * 2 + 6, 1.2, 1.3).translate(0, 21.6, 0));
    g.add(new THREE.Mesh(mergeGeometries(parts), concrete));
    const lines = [];
    const line = (s, z, y0, y1) => {
      const len = Math.hypot(z, y0 - y1);
      lines.push(new THREE.CylinderGeometry(0.07, 0.07, len, 5).rotateX(Math.atan2(z, y1 - y0)).translate(s * (roadHalf + 2.4), (y0 + y1) / 2, z / 2));
    };
    for (const s of [-1, 1]) {
      for (let i = 1; i <= 5; i++) line(s, dir * i * 11, 22, 0.4); // 땅 쪽에 아직 매달린 줄
      for (let i = 0; i < 3; i++) line(s, -dir * (1.5 + i * 1.6), 21 - i, 6 - i * 5); // 골짜기 쪽으로 끊어져 늘어진 줄
    }
    g.add(new THREE.Mesh(mergeGeometries(lines), cable));
    g.rotation.x = lean;
    addFixed(g, d);
  };
  tower(gap[0] - 13, 1, 0.0);
  tower(gap[1] + 5, -1, -0.05);

  return {
    front: [],
    updateLeans() {},
    // distance: 코스 거리, behind: 지난 구간도 그릴지
    update(distance, behind, carZ) {
      for (const { m, from, to } of all) {
        m.visible = distance > from - 900 && distance < to + (behind ? 300 : 30);
        m.count = drawnCount(m, behind);
      }
      followers.position.z = carZ - 550;
      const base = distance + carZ;
      for (const f of fixed) {
        const rel = f.d - distance;
        f.object.visible = rel > -200 && rel < 1200;
        f.object.position.z = -(f.d - base);
      }
    },
  };
}
