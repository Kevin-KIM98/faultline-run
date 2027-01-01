// 빛줄기(volumetric light): 가로등 아래로 퍼지는 빛기둥과 내 차 전조등의 빛줄기.
// 안개 낀 공기가 빛을 받아 보이는 것을 흉내 낸다: 더하기 혼합의 원뿔 껍질이고, 가장자리와 끝으로 갈수록 옅어진다
// (materials.js emitMaterial의 beam 옵션). 모양은 vfx.json의 beams, 코스별 밝기는 palettes.js의 beams.
import * as THREE from 'three';
import { emitMaterial } from './materials.js';

// 가로등 하나의 빛기둥: 등(높이 H)에서 바닥까지 퍼진다
export function lampBeamGeometry(H, cfg) {
  return new THREE.CylinderGeometry(cfg.topR, cfg.bottomR, H, 16, 1, true).translate(0, H / 2, 0);
}
export function lampBeamMaterial(shared, color, strength, cfg, range) {
  return emitMaterial(shared, new THREE.Color(...color).multiplyScalar(strength), { ...range, additive: true, opacity: 1, side: THREE.DoubleSide, beam: cfg.edge });
}

// 전조등 두 줄기: 차 앞에서 길 위로 살짝 숙여 뻗는다. box = 차체가 차지하는 상자 (차 기준 좌표)
export function createHeadBeams({ shared, cfg, strength, box }) {
  const group = new THREE.Group();
  if (strength <= 0) return group;
  const L = cfg.lengthM;
  const geo = new THREE.CylinderGeometry(cfg.r[0], cfg.r[1], L, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, -L / 2); // 좁은 쪽이 등, 넓은 쪽이 앞(-Z)
  const mat = emitMaterial(shared, new THREE.Color(...cfg.color).multiplyScalar(strength), { additive: true, opacity: 1, side: THREE.DoubleSide, beam: cfg.edge });
  const y = box.min.y + (box.max.y - box.min.y) * cfg.atHeight;
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s * box.max.x * cfg.atWidth, y, box.min.z + 0.15);
    m.rotation.set(-Math.atan2(cfg.dropM, L), -s * Math.atan2(cfg.spreadM, L), 0);
    m.frustumCulled = false;
    m.renderOrder = 6;
    group.add(m);
  }
  return group;
}
