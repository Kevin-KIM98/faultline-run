// 거리 소품의 모양: 부서진 콘크리트 덩어리, 가로수, 야자수, 글자가 있는 표지판. 전부 코드로 만든다.
import * as THREE from 'three';
import { mergeGeometries } from './mergeGeo.js';

// 모서리가 깨진 덩어리. 크기는 sx × sy × sz 안에 들어온다.
export function chunk(rnd, sx, sy, sz, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const seen = new Map(); // 같은 꼭짓점은 같은 만큼 움직여야 틈이 벌어지지 않는다
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) {
      // 공을 상자 쪽으로 부풀린 뒤 울퉁불퉁하게
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      const m = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
      v.multiplyScalar((0.55 + 0.45 / m) * (0.78 + rnd() * 0.22));
      seen.set(key, v.clampScalar(-1, 1));
    }
    const v = seen.get(key);
    p.setXYZ(i, (v.x * sx) / 2, (v.y * sy) / 2, (v.z * sz) / 2);
  }
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  return flat;
}

// 큰 잔해: 덩어리 여러 개 + 삐져나온 철근
export function rubble(rnd) {
  const parts = [chunk(rnd, 2.9, 1.9, 2.8).translate(0, 0.85, 0)];
  parts.push(chunk(rnd, 1.7, 1.3, 1.6).rotateZ(0.4).translate(-0.4 + rnd() * 0.5, 2.1, 0.2));
  parts.push(chunk(rnd, 1.2, 0.8, 1.2).translate(0.85, 1.75, -0.6));
  const steel = [];
  for (let i = 0; i < 6; i++) {
    const rod = new THREE.CylinderGeometry(0.03, 0.03, 1.1 + rnd() * 0.8, 5);
    rod.rotateZ((rnd() - 0.5) * 1.6);
    rod.rotateX((rnd() - 0.5) * 1.2);
    steel.push(rod.translate((rnd() - 0.5) * 1.8, 2.3 + rnd() * 0.5, (rnd() - 0.5) * 1.4));
  }
  return { stone: mergeGeometries(parts), steel: mergeGeometries(steel) };
}

export function smallRubble(rnd) {
  return mergeGeometries([chunk(rnd, 1.3, 0.75, 1.2).translate(0, 0.33, 0), chunk(rnd, 0.6, 0.45, 0.6, 0).translate(0.5, 0.2, 0.5), chunk(rnd, 0.5, 0.35, 0.5, 0).translate(-0.55, 0.15, 0.35)]);
}

export function treeGeometry(rnd) {
  const trunk = new THREE.CylinderGeometry(0.09, 0.15, 3.2, 6).translate(0, 1.6, 0);
  const crown = [];
  for (const [x, y, z, r] of [[0, 4.5, 0, 1.75], [0.9, 3.9, 0.5, 1.2], [-0.9, 4.0, -0.3, 1.25], [0.1, 3.8, -1.0, 1.15], [-0.2, 5.4, 0.3, 1.1]]) crown.push(chunk(rnd, r * 2, r * 1.7, r * 2).translate(x, y, z));
  return { trunk: mergeGeometries([trunk]), crown: mergeGeometries(crown) };
}

// 야자수: 휘어 늘어진 잎 9장
export function palmGeometry() {
  const H = 8.2;
  const trunk = new THREE.CylinderGeometry(0.13, 0.24, H, 7, 6);
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + H / 2) / H;
    p.setX(i, p.getX(i) + t * t * 0.7);
    p.setY(i, t * H);
  }
  trunk.computeVertexNormals();
  const pos = [];
  const N = 4;
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + (k % 2) * 0.2;
    const len = 2.7 + (k % 3) * 0.35;
    const lift = 0.9 - (k % 3) * 0.35;
    const at = (t, side) => {
      const r = t * len;
      const w = 0.42 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)) * side;
      return [0.7 + Math.cos(a) * r - Math.sin(a) * w, H + lift * Math.sin(t * 2.2) - t * t * 2.1 - Math.abs(side) * 0.16, Math.sin(a) * r + Math.cos(a) * w];
    };
    for (let i = 0; i < N; i++) {
      const [t0, t1] = [i / N, (i + 1) / N];
      for (const s of [-1, 1]) {
        const [m0, m1, e0, e1] = [at(t0, 0), at(t1, 0), at(t0, s), at(t1, s)];
        if (s > 0) pos.push(...m0, ...m1, ...e0, ...m1, ...e1, ...e0);
        else pos.push(...m0, ...e0, ...m1, ...m1, ...e0, ...e1);
      }
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaf.computeVertexNormals();
  return { trunk: mergeGeometries([trunk]), leaf };
}

// 도로 표지판 그림: 초록 바탕에 흰 글자
export function signTexture(title, sub) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0d6b45';
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = '#eef5ef';
  g.lineWidth = 10;
  g.strokeRect(14, 14, 996, 228);
  g.fillStyle = '#f4faf5';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 116px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
  g.fillText(title, 512, sub ? 104 : 132);
  if (sub) {
    g.font = '700 54px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
    g.fillText(sub, 512, 198);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
