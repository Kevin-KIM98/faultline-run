// 도형 여러 개를 하나로 합친다 (그리는 횟수를 줄이려고). 위치와 법선만 쓴다.
import * as THREE from 'three';

export function mergeGeometries(list) {
  const pos = [];
  const nor = [];
  for (const g of list) {
    const flat = g.index ? g.toNonIndexed() : g;
    pos.push(...flat.attributes.position.array);
    nor.push(...flat.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
