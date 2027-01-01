// 길가 시설: 두 갈래 가로등, 사거리 신호등과 길 이름판, 가로수, 붕괴 구간의 깨진 보도판. 300m 구간마다 되풀이한다.
import * as THREE from 'three';
import { mulberry32 } from './shared.js';
import { propMaterial, emitMaterial } from './materials.js';
import { mergeGeometries } from './mergeGeo.js';
import { chunk, signTexture, treeGeometry } from './props.js';
import { CHUNKS, drawnCount } from './buildings.js';
import { profileOf } from './shade.js';
import { lampBeamGeometry, lampBeamMaterial } from './beams.js';

export function createStreet({ scene, track, shared, ranges, crackedM, globe: globeColor, beams }) {
  const L = track.loopLengthM;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const dummy = new THREE.Object3D();
  const inCross = (d, pad = 0) => track.crossingsM.some(([a, b]) => ((d % L) + L) % L > a - pad && ((d % L) + L) % L < b + pad);
  // spots: [x, 구간 안 거리, y, 회전, 크기][] → 네 구간에 복사
  const all = [];
  const instanced = (geo, mat, spots, [from, to] = [-1e9, ranges.cityEnd]) => {
    const m = new THREE.InstancedMesh(geo, mat, spots.length * CHUNKS.length);
    let n = 0;
    for (const c of CHUNKS) {
      for (const [x, d, y = 0, ry = 0, k = 1, rx = 0, rz = 0] of spots) {
        dummy.position.set(x, y, -d + c * L);
        dummy.rotation.set(rx, ry, rz);
        dummy.scale.setScalar(k);
        dummy.updateMatrix();
        m.setMatrixAt(n++, dummy.matrix);
      }
    }
    m.frustumCulled = false;
    scene.add(m);
    all.push({ m, from, to });
    return m;
  };
  const city = { show: [-1e9, ranges.cityEnd - 20], hide: [ranges.gap[0] - 6, ranges.gap[1] + 6] };

  // ── 가로등: 주철 기둥 위에 둥근 등 두 개
  const H = track.lampHeightM;
  const lampX = roadHalf + 0.9;
  const lampRange = { show: [-1e9, ranges.tunnelStart - 10], hide: [ranges.gap[0] - 4, ranges.gap[1] + 4] };
  const lampSpots = [];
  for (let i = 0; i < L / track.lampSpacingM; i++) {
    const d = (i + 0.5) * track.lampSpacingM;
    if (inCross(d, 1)) continue;
    for (const s of [-1, 1]) lampSpots.push([s * lampX, d]);
  }
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.06, 0.09, H - 0.5, 6, 1, true).translate(0, (H - 0.5) / 2 + 0.3, 0),
    new THREE.CylinderGeometry(0.13, 0.2, 0.9, 6).translate(0, 0.45, 0),
    new THREE.CylinderGeometry(0.1, 0.1, 0.12, 6).translate(0, H - 0.9, 0),
    new THREE.BoxGeometry(1.05, 0.06, 0.06).translate(0, H - 0.42, 0),
    new THREE.CylinderGeometry(0.09, 0.05, 0.16, 6, 1, true).translate(0.5, H - 0.36, 0),
    new THREE.CylinderGeometry(0.09, 0.05, 0.16, 6, 1, true).translate(-0.5, H - 0.36, 0),
  ]);
  instanced(pole, propMaterial(shared, 0x23241f, 0.3, lampRange), lampSpots, [-1e9, ranges.tunnelStart]);
  const globe = mergeGeometries([-0.5, 0.5].map((x) => new THREE.SphereGeometry(0.21, 8, 5).translate(x, H - 0.1, 0)));
  instanced(globe, emitMaterial(shared, new THREE.Color(...globeColor), lampRange), lampSpots, [-1e9, ranges.tunnelStart]);
  // 등 아래로 퍼지는 빛기둥 (화질 낮음에서는 끈다)
  let beamsOn = true;
  const lampBeams = beams.strength > 0 ? instanced(lampBeamGeometry(H - 0.1, beams.cfg), lampBeamMaterial(shared, globeColor, beams.strength, beams.cfg, lampRange), lampSpots, [-1e9, ranges.tunnelStart]) : null;
  if (lampBeams) lampBeams.renderOrder = 6;

  // ── 사거리: 신호등 기둥과 길 이름판
  const signalGeo = [];
  const mast = (s) =>
    mergeGeometries([
      new THREE.CylinderGeometry(0.1, 0.14, 6.6, 8).translate(0, 3.3, 0),
      new THREE.BoxGeometry(5.6, 0.12, 0.12).translate(-s * 2.7, 6.3, 0),
      new THREE.BoxGeometry(0.42, 1.15, 0.3).translate(-s * 2.6, 5.85, 0),
      new THREE.BoxGeometry(0.42, 1.15, 0.3).translate(-s * 5.3, 5.85, 0),
      new THREE.BoxGeometry(0.42, 1.0, 0.3).translate(-s * 0.35, 3.2, 0),
    ]);
  const dark = propMaterial(shared, 0x23261f, 0.2, city);
  for (const s of [-1, 1]) {
    const spots = track.crossingsM.map(([, to]) => [s * (roadHalf + 1.1), to + 0.8]);
    instanced(mast(s), dark, spots);
    signalGeo.push([s, spots]);
  }
  for (const [s, spots] of signalGeo) {
    const lamp = mergeGeometries([[-s * 2.6, 5.5], [-s * 5.3, 5.5], [-s * 0.35, 2.88]].map(([x, y]) => new THREE.CircleGeometry(0.15, 12).translate(x, y, 0.16)));
    instanced(lamp, emitMaterial(shared, new THREE.Color(0.25, 2.6, 1.1), city), spots);
  }
  const names = [['단층로', 'FAULT ST'], ['시장로', 'MARKET ST']];
  track.crossingsM.forEach(([, to], i) => {
    const map = signTexture(...names[i % names.length]);
    instanced(new THREE.PlaneGeometry(2.0, 0.5), emitMaterial(shared, new THREE.Color(0.85, 0.85, 0.85), { ...city, map }), [[roadHalf + 1.1 - 4.0, to + 0.8, 6.62], [-(roadHalf + 1.1 - 4.0), to + 0.8, 6.62]]);
  });

  // ── 가로수 (가로등 사이)
  const tree = treeGeometry(mulberry32(track.seed + 9));
  const treeSpots = [];
  for (let i = 0; i < L / track.lampSpacingM; i++) {
    const d = i * track.lampSpacingM;
    if (inCross(d, 5)) continue;
    for (const s of [-1, 1]) if ((i * 7 + (s > 0 ? 3 : 0)) % 5 < 3) treeSpots.push([s * (roadHalf + 1.7), d, 0, (i + (s > 0 ? 40 : 0)) * 1.7, 0.85 + ((i * 37 + (s > 0 ? 20 : 0)) % 10) * 0.035]);
  }
  instanced(tree.trunk, propMaterial(shared, 0x3a2f24, 0, city), treeSpots);
  instanced(tree.crown, propMaterial(shared, 0x5a6a30, 0.05, { ...city, grain: 3, grainAmount: 1, leaf: true, rim: true }), treeSpots);

  // ── 소화전·쓰레기통
  const hydrant = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.16, 0.62, 10).translate(0, 0.47, 0), new THREE.SphereGeometry(0.14, 10, 6).translate(0, 0.8, 0), new THREE.CylinderGeometry(0.06, 0.06, 0.44, 8).rotateZ(Math.PI / 2).translate(0, 0.6, 0)]);
  const bin = new THREE.CylinderGeometry(0.3, 0.26, 0.95, 10).translate(0, 0.63, 0);
  instanced(hydrant, propMaterial(shared, 0x9a2a1c, 0.3, city), [[roadHalf + 0.7, 52], [-(roadHalf + 0.7), 141], [roadHalf + 0.7, 206], [-(roadHalf + 0.7), 288]]);
  instanced(bin, propMaterial(shared, 0x2a3a30, 0.2, city), [[-(roadHalf + 0.9), 36], [roadHalf + 0.9, 128], [-(roadHalf + 0.9), 202], [roadHalf + 0.9, 250]]);

  // ── 붕괴 구간: 들려 올라간 보도판 (보도 위에만 둔다 → 도로 위 장애물과 헷갈리지 않는다)
  const rnd = mulberry32(track.seed + 21);
  const broken = { show: crackedM, hide: ranges.gap };
  const shapes = [0, 1, 2].map(() => chunk(rnd, 3.4, 0.5, 3.0, 0));
  shapes.forEach((g, k) => {
    const spots = [];
    for (let d = 4 + k * 5; d < L; d += 13 + rnd() * 6) {
      if (inCross(d, 3)) continue;
      for (const s of [-1, 1]) if (rnd() < 0.8) spots.push([s * (roadHalf + 2.6 + rnd() * 1.6), d + rnd() * 5, 0.25 + rnd() * 0.35, rnd() * 6, 0.7 + rnd() * 0.6, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9]);
    }
    instanced(g, propMaterial(shared, [0x4a463e, 0x6e675a, 0x3a3833][k], 0.45, { ...broken, grain: 3, grainAmount: 0.6 }), spots, crackedM);
  });

  // 길에 그림자를 드리우는 것 (shade.js): 가로수와 가로등
  const treeShape = profileOf([tree.trunk, tree.crown]);
  const poleShape = profileOf([pole, globe]);
  const casters = [...treeSpots.map(([x, d, y, , k]) => ({ x, d, y, k, zone: 0, profile: treeShape })), ...lampSpots.map(([x, d]) => ({ x, d, zone: 0, profile: poleShape }))];

  return {
    lampX,
    casters,
    // 보일 수 있는 거리 범위 밖이면 통째로 끈다 (앞으로 900m, 뒤로 300m까지 보인다)
    setBeams(on) {
      beamsOn = on;
    },
    update(distance, behind) {
      for (const { m, from, to } of all) {
        m.visible = distance > from - 900 && distance < to + (behind ? 300 : 30) && (m !== lampBeams || beamsOn);
        m.count = drawnCount(m, behind);
      }
    },
  };
}
