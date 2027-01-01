// 자연 코스(불의 고개와 코스 4~11)의 풍경: 구간마다 다른 비탈·절벽·바다, 나무와 바위, 난간, 끊긴 다리의 탑, 바위 문.
// 무엇을 어디에 둘지는 data/scenery.json. 지형은 300m마다 똑같이 되풀이되는 조각이고, 구간 범위에서만 보인다.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';
import { propMaterial, emitMaterial } from './materials.js';
import { mergeGeometries } from './mergeGeo.js';
import { chunk, pineGeometry, deadTreeGeometry, broadTree, bushGeometry, fernGeometry, cactusGeometry, hoodooGeometry, shardCluster, palmGeometry, archGeometry } from './props.js';
import { CHUNKS, drawnCount } from './buildings.js';
import { profileOf } from './shade.js';
import { lampBeamGeometry, lampBeamMaterial } from './beams.js';

const FAR = 1e9;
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
// zone: { sides: [왼쪽 단면, 오른쪽 단면], rough }
function terrainHeight(zone, side, u, d) {
  const h = lerpAt(zone.sides[side < 0 ? 0 : 1], u);
  const grow = Math.max(0, Math.min(1, (u - 2.6) / 9)); // 길가는 평평하게 두어 차와 난간에 닿지 않는다
  return h + bumps(d, u, side + 5) * grow * zone.rough * (1 + Math.min(5, u / 22));
}

// 실제로 그려지는 면의 높이: 격자 사이를 곧게 이은 값이라, 나무와 바위를 여기에 맞춰야 떠 보이지 않는다
const ROWS = 40;
function surfaceHeight(zone, side, u, d) {
  let c = 1;
  while (c < COLS.length - 1 && COLS[c] < u) c++;
  const a = Math.min(1, (u - COLS[c - 1]) / (COLS[c] - COLS[c - 1]));
  const step = 300 / ROWS;
  const r = Math.floor(d / step) * step;
  const b = (d - r) / step;
  const h = (cc, dd) => terrainHeight(zone, side, COLS[cc], dd);
  return (h(c - 1, r) * (1 - a) + h(c, r) * a) * (1 - b) + (h(c - 1, r + step) * (1 - a) + h(c, r + step) * a) * b;
}

function terrainGeometry(zone, side, roadHalf) {
  const rows = ROWS;
  const pos = [];
  const nor = [];
  const idx = [];
  const n = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const d = (r / rows) * 300;
    for (const u of COLS) {
      const e = 0.7;
      const du = (terrainHeight(zone, side, u + e, d) - terrainHeight(zone, side, Math.max(0, u - e), d)) / (u < e ? u + e : 2 * e);
      const dd = (terrainHeight(zone, side, u, d + e) - terrainHeight(zone, side, u, d - e)) / (2 * e);
      n.set(-du * side, 1, dd).normalize();
      pos.push(side * (roadHalf + u), terrainHeight(zone, side, u, d), -d);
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
function capGeometry(zone, d, roadHalf, bottom) {
  const pos = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < COLS.length - 1; i++) {
      const [a, b] = [COLS[i], COLS[i + 1]];
      const q = [[a, terrainHeight(zone, side, a, d)], [b, terrainHeight(zone, side, b, d)], [b, bottom], [a, bottom]].map(([u, y]) => [side * (roadHalf + u), y, 0]);
      const order = side > 0 ? [0, 3, 2, 0, 2, 1] : [0, 2, 3, 0, 1, 2];
      for (const k of order) pos.push(...q[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// 나무·바위 종류 → 부분별 모양 { wood, leaf, stone }
const SHAPES = {
  pine: (rnd) => {
    const g = pineGeometry(rnd);
    return { wood: g.trunk, leaf: g.crown };
  },
  dead: (rnd) => ({ wood: deadTreeGeometry(rnd) }),
  broad: broadTree,
  bush: bushGeometry,
  fern: fernGeometry,
  cactus: cactusGeometry,
  hoodoo: hoodooGeometry,
  shard: (rnd) => shardCluster(rnd, 6),
  spike: (rnd) => shardCluster(rnd, 4),
  palm: () => {
    const g = palmGeometry();
    return { wood: g.trunk, leaf: g.leaf };
  },
};
const GRAIN = { wood: { rim: true, rooted: 1.4 }, leaf: { grain: 3, grainAmount: 0.8, leaf: true, rim: true, rooted: 2.2 }, stone: { grain: 12, grainAmount: 0.7, rim: true, rooted: 1.6 } };

// cfg: data/scenery.json, look: 분위기 (looks.js)
export function createWilds({ scene, track, shared, course, look, cfg, beams }) {
  const theme = cfg.themes[course.cfg.id];
  if (!theme) throw new Error(`scenery.json에 ${course.cfg.id} 풍경이 없음`);
  const L = track.loopLengthM;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const sec = course.cfg.sections;
  const gap = [course.jump.lip, course.jump.gapEnd];
  const starts = [-FAR, sec[1].startM, sec[2].startM, sec[4].startM, sec[5].startM + 12];
  const zones = theme.zones.map((z, i) => ({ ...z, sides: [cfg.profiles[z.left], cfg.profiles[z.right]], range: [starts[i], starts[i + 1]] }));
  const rnd = mulberry32(course.cfg.seed + 3);
  const all = [];
  let lampBeams = null;
  let beamsOn = true;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const put = (mesh, [from, to]) => {
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    all.push({ m: mesh, from, to });
    return mesh;
  };
  // spots: { x, y, d, ry, k(크기), rx, rz, c(밝기), t(고를 색 번호) }[] → 네 구간에 복사. colors: 여러 색 가운데 고르게 할 때
  const instanced = (geo, mat, spots, range, colors) => {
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
        if (s.c) m.setColorAt(n, colors ? tint.set(colors[s.t % colors.length]).multiplyScalar(s.c) : tint.setScalar(s.c));
        n++;
      }
    }
    put(m, range);
  };

  // ── 지형
  zones.forEach((z, i) => {
    const mat = propMaterial(shared, z.color, z.gloss ?? 0, { show: z.range, ...(i === 2 ? { hide: gap } : {}), grain: 60, terrain: { flat: z.flat, snow: z.snow ?? 900 }, ...(z.lava ? { lava: 1 } : {}) });
    for (const side of [-1, 1]) instanced(terrainGeometry(z, side, roadHalf), mat, [{ x: 0, d: 0 }], z.range);
  });
  const fixed = [];
  const addFixed = (object, d) => {
    object.traverse((o) => (o.frustumCulled = false));
    scene.add(object);
    fixed.push({ object, d });
  };
  // 끊긴 다리 쪽은 땅 위로 솟은 부분만 막는다: 그 아래 절단면은 courseView.js가 그린다
  for (const [i, d, bottom = -80] of [[1, starts[1]], [2, starts[2]], [2, gap[0] - 0.6, -1.5], [2, gap[1] + 0.3, -1.5], [3, starts[3]]]) {
    addFixed(new THREE.Mesh(capGeometry(zones[i], d, roadHalf, bottom), propMaterial(shared, zones[i].cap ?? zones[i].color, 0, { grain: 60, side: THREE.DoubleSide })), d);
  }

  // ── 나무와 바위 기둥: 비탈 높이에 맞춰 심는다. 길에서 2.7m 안에는 두지 않는다
  const plant = (zone, side, count, [uMin, uMax], [kMin, kMax], pow = 1.6) => {
    const spots = [];
    for (let i = 0; i < count; i++) {
      const d = ((i + rnd() * 0.9) / count) * L;
      const u = uMin + Math.pow(rnd(), pow) * (uMax - uMin);
      spots.push({ x: side * (roadHalf + u), y: surfaceHeight(zone, side, u, d) - 0.5, d, ry: rnd() * 6.28, k: kMin + rnd() * (kMax - kMin), rz: (rnd() - 0.5) * 0.06, c: 0.65 + rnd() * 0.7, t: i * 3 + Math.floor(i / 4) + (side > 0 ? 2 : 0) });
    }
    return spots;
  };
  const casters = []; // 길에 그림자를 드리우는 것 (shade.js)
  for (const [name, style] of Object.entries(theme.shapes)) {
    const parts = SHAPES[name](rnd);
    const profile = profileOf(Object.values(parts));
    zones.forEach((zone, i) => {
      const spots = theme.plants.filter((p) => p[0] === name && p[1] === i).flatMap(([, , side, ...rest]) => plant(zone, side, ...rest));
      for (const s of spots) casters.push({ x: s.x, d: s.d, y: s.y, k: s.k, zone: i, profile });
      const range = { show: zone.range, ...(i === 2 ? { hide: [gap[0] - 6, gap[1] + 6] } : {}) };
      for (const [part, geo] of Object.entries(parts)) {
        const color = style[part];
        const many = Array.isArray(color);
        const extra = { ...GRAIN[part], ...(part === 'leaf' && (name === 'palm' || name === 'fern') ? { grain: undefined, side: THREE.DoubleSide } : {}), ...(style.cap && part === 'leaf' ? { cap: style.cap } : {}), ...(style.glow ? { glow: style.glow } : {}) };
        instanced(geo, propMaterial(shared, many ? 0xffffff : color, style.gloss ?? (part === 'leaf' ? 0.03 : 0), { ...range, ...extra }), spots, zone.range, many ? color : null);
      }
    });
  }

  // ── 길가 바위
  const stones = [chunk(rnd, 1.6, 1.0, 1.5), chunk(rnd, 2.6, 1.9, 2.2)];
  theme.stones.forEach(([count, color], z) => {
    stones.forEach((g, i) => {
      const spots = [];
      for (let n = 0; n < count; n++) {
        const side = z === 3 || rnd() < 0.6 ? -1 : 1;
        const steep = z === 3 || (z === 1 && side < 0); // 절벽 아래는 자락에만 놓는다
        const u = steep ? 2.0 + i * 0.25 + rnd() * 0.5 : 2.4 + i * 0.8 + rnd() * 5;
        const d = ((n + rnd()) / count) * L;
        spots.push({ x: side * (roadHalf + u), y: surfaceHeight(zones[z], side, u, d) + 0.05, d, ry: rnd() * 6, rx: rnd() * 0.6, k: 0.45 + rnd() * 0.75 });
      }
      instanced(g, propMaterial(shared, color, 0.08, { show: zones[z].range, hide: [gap[0] - 3, gap[1] + 3], grain: 6, grainAmount: 0.7, rim: true }), spots, zones[z].range);
    });
  });

  // ── 난간과 반사 말뚝 (차를 따라다니는 긴 띠 + 구간마다 되풀이되는 기둥)
  const rail = { beam: 0x8b9099, post: 0x4a4d52, mark: 0xb9bcc0, light: [2.6, 1.5, 0.45], ...theme.rail };
  const followers = new THREE.Group();
  scene.add(followers);
  const open = [-FAR, sec[5].startM - 2];
  const railHide = [gap[0] - 12, gap[1] + 2];
  const railX = roadHalf + 1.05;
  const follow = (geo, mat, x, y) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, 0);
    m.frustumCulled = false;
    m.renderOrder = 3;
    followers.add(m);
    return m;
  };
  const steel = propMaterial(shared, rail.beam, 0.45, { show: open, hide: railHide });
  for (const [y, h] of [[0.72, 0.15], [0.5, 0.13]]) follow(new THREE.BoxGeometry(0.09, h, 1500, 1, 1, 150), steel, railX, y);
  // 터널 안의 보도: 도로 끝에서 벽까지
  const inside = { show: [sec[5].startM - 1, FAR] };
  for (const s of [-1, 1]) follow(new THREE.BoxGeometry(track.sidewalkWidthM + 0.4, 0.2, 1500, 1, 1, 150), propMaterial(shared, 0x77736c, 0.2, { ...inside, grain: 6 }), s * (roadHalf + track.sidewalkWidthM / 2 + 0.2), 0.08);
  // 바다·강: 오른쪽 아래로 펼쳐진 수면
  let sea = null;
  if (theme.sea) {
    const range = [starts[theme.seaFrom ?? 0], sec[5].startM + 12];
    sea = { m: follow(new THREE.PlaneGeometry(1600, 1500, 40, 150).rotateX(-Math.PI / 2), propMaterial(shared, theme.sea, 0.9, { show: range, hide: gap, water: true }), roadHalf + 802, -5), from: range[0], to: range[1] };
  }
  const posts = [];
  for (let d = 2.5; d < L; d += 5) posts.push({ x: railX + 0.12, d });
  instanced(new THREE.BoxGeometry(0.12, 0.85, 0.14).translate(0, 0.42, 0), propMaterial(shared, rail.post, 0.2, { show: open, hide: railHide }), posts, open);
  const marks = [];
  for (let d = track.lampSpacingM / 2; d < L; d += track.lampSpacingM) for (const s of [-1, 1]) marks.push({ x: s * (roadHalf + 0.75), d });
  instanced(new THREE.BoxGeometry(0.13, 1.05, 0.07).translate(0, 0.52, 0), propMaterial(shared, rail.mark, 0.1, { show: open, hide: railHide }), marks, open);
  instanced(new THREE.BoxGeometry(0.11, 0.2, 0.09).translate(0, 0.9, 0), emitMaterial(shared, new THREE.Color(...rail.light), { show: open, hide: railHide }), marks, open);
  // 등: 노면에 비치는 불빛(road.js)과 같은 자리
  if (theme.lamps) {
    const H = track.lampHeightM;
    const spots = marks.map((m) => ({ ...m, x: Math.sign(m.x) * (roadHalf + 0.9) }));
    instanced(mergeGeometries([new THREE.CylinderGeometry(0.05, 0.08, H, 6, 1, true).translate(0, H / 2, 0), new THREE.BoxGeometry(0.5, 0.06, 0.5).translate(0, H + 0.02, 0)]), propMaterial(shared, 0x2a2422, 0.2, { show: open, hide: railHide }), spots, open);
    instanced(new THREE.CylinderGeometry(0.19, 0.15, 0.46, 8).translate(0, H - 0.26, 0), emitMaterial(shared, new THREE.Color(...look.globe), { show: open, hide: railHide }), spots, open);
    // 등 아래로 퍼지는 빛기둥 (화질 낮음에서는 끈다)
    if (beams.strength > 0) {
      instanced(lampBeamGeometry(H - 0.3, beams.cfg), lampBeamMaterial(shared, look.globe, beams.strength, beams.cfg, { show: open, hide: railHide }), spots, open);
      lampBeams = all[all.length - 1].m;
      lampBeams.renderOrder = 6;
    }
  }

  // ── 끊긴 다리: 양쪽 끝에 남은 탑과 늘어진 줄
  const concrete = propMaterial(shared, theme.bridge ?? 0, 0.05, { grain: 15, grainAmount: 0.5 });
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
  if (theme.bridge) {
    tower(gap[0] - 13, 1, 0.0);
    tower(gap[1] + 5, -1, -0.05);
  }

  // ── 길 위를 가로지르는 바위·얼음 문. 길과 보도 폭(반폭 12m) 안쪽은 비어 있다
  if (theme.arches) {
    const mat = propMaterial(shared, theme.arches.color, theme.arches.gloss ?? 0, { grain: 30, grainAmount: 0.8 });
    for (const d of theme.arches.at) addFixed(new THREE.Mesh(archGeometry(rnd, roadHalf + 5), mat), d);
  }
  if (theme.lighthouse) {
    const { at, u } = theme.lighthouse;
    const g = new THREE.Group();
    const white = propMaterial(shared, 0xc4c8d0, 0.1);
    const band = propMaterial(shared, 0x9a2c26, 0.1);
    for (let i = 0; i < 4; i++) g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.1 - i * 0.4, 3.5 - i * 0.4, 6.5, 16).translate(0, 3.2 + i * 6.5, 0), i % 2 ? band : white));
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 0.5, 16).translate(0, 26.4, 0), white), new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.4, 12).translate(0, 27.8, 0), emitMaterial(shared, new THREE.Color(7.0, 5.6, 3.2))), new THREE.Mesh(new THREE.ConeGeometry(2.0, 1.8, 12).translate(0, 29.9, 0), band));
    g.add(new THREE.Mesh(chunk(rnd, 26, 16, 24).translate(0, -7, 0), propMaterial(shared, look.view.rock, 0, { grain: 60 })));
    g.position.set(roadHalf + u, 0, 0);
    addFixed(g, at);
  }

  return {
    front: [],
    casters,
    shadeFrom: starts.slice(1, 4),
    updateLeans() {},
    // distance: 코스 거리, behind: 지난 구간도 그릴지
    setBeams(on) {
      beamsOn = on;
    },
    update(distance, behind, carZ) {
      for (const { m, from, to } of all) {
        m.visible = distance > from - 900 && distance < to + (behind ? 300 : 30) && (m !== lampBeams || beamsOn);
        m.count = drawnCount(m, behind);
      }
      if (sea) sea.m.visible = distance > sea.from - 900 && distance < sea.to + 30;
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
