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

// 소나무: 층층이 처진 가지
export function pineGeometry(rnd) {
  const trunk = new THREE.CylinderGeometry(0.1, 0.24, 3.4, 5, 1, true).translate(0, 1.5, 0);
  const crown = [];
  for (const [y, r, h] of [[3.1, 2.15, 3.6], [5.6, 1.6, 3.4], [7.9, 1.0, 3.4]]) {
    const cone = new THREE.ConeGeometry(r, h, 8, 1);
    const p = cone.attributes.position;
    // 아래 테두리를 들쭉날쭉하게: 하나 걸러 처지고 들어간다
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0 || Math.hypot(p.getX(i), p.getZ(i)) < 0.1) continue;
      const k = Math.round((Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2)) * 8 + 8) % 8;
      const f = k % 2 ? 0.72 : 1.08;
      p.setXYZ(i, p.getX(i) * f, p.getY(i) - (k % 2 ? -0.25 : 0.3), p.getZ(i) * f);
    }
    const flat = cone.toNonIndexed().rotateY(rnd() * 3).translate((rnd() - 0.5) * 0.2, y, (rnd() - 0.5) * 0.2);
    flat.computeVertexNormals();
    crown.push(flat);
  }
  return { trunk, crown: mergeGeometries(crown) };
}

// 타 버린 나무: 줄기와 가지 몇 개
export function deadTreeGeometry(rnd) {
  const parts = [new THREE.CylinderGeometry(0.06, 0.24, 6.2, 5).translate(0, 3.0, 0)];
  for (let i = 0; i < 7; i++) {
    const len = 1.9 - i * 0.18;
    parts.push(new THREE.CylinderGeometry(0.02, 0.06, len, 4).translate(0, len / 2, 0).rotateZ(0.9 + rnd() * 0.4).rotateY(i * 2.4 + rnd()).translate(0, 2.0 + i * 0.55, 0));
  }
  return mergeGeometries(parts);
}

// 길을 막고 누운 소나무. 길이 len, 굵기는 충돌 크기 안에 든다
export function fallenPine(rnd, len) {
  const wood = [new THREE.CylinderGeometry(0.3, 0.48, len, 9).rotateZ(Math.PI / 2).translate(0, 0.52, 0)];
  // 뿌리 쪽 밑동
  for (let i = 0; i < 6; i++) wood.push(new THREE.CylinderGeometry(0.03, 0.13, 0.8, 4).translate(0, 0.55, 0).rotateX((i / 6) * 6.28 + rnd() * 0.4).translate(len / 2 - 0.12, 0.62, 0));
  const green = [];
  const rows = Math.round(len * 1.5);
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows; // 0 = 우듬지, 1 = 밑동
    const x = -len / 2 + 0.3 + t * (len - 1.3);
    for (let k = 0; k < 4; k++) {
      const h = (0.75 + 0.55 * t) * (0.8 + rnd() * 0.4);
      const a = -1.45 + k * 0.97 + (rnd() - 0.5) * 0.5; // 위쪽 반원으로 뻗은 가지
      const cone = new THREE.ConeGeometry(0.26 + 0.1 * rnd(), h, 5).toNonIndexed();
      cone.translate(0, h / 2 + 0.15, 0).rotateZ(0.55).rotateX(a);
      cone.computeVertexNormals();
      green.push(cone.translate(x + (rnd() - 0.5) * 0.3, 0.55, 0));
    }
  }
  return { wood: mergeGeometries(wood), green: mergeGeometries(green) };
}

// 바위: 철근 없는 자연석 덩어리
export function boulder(rnd) {
  return mergeGeometries([chunk(rnd, 3.0, 2.7, 2.9, 2).translate(0, 1.25, 0), chunk(rnd, 1.3, 0.9, 1.2).translate(1.0, 0.4, 0.9), chunk(rnd, 1.0, 0.7, 1.0).translate(-1.1, 0.3, 0.7)]);
}

// ── 자연 코스의 나무와 바위 (wilds.js). 폰에서도 많이 심을 수 있게 가볍게 만든다
// 잎이 둥근 나무: 벚나무·단풍나무·밀림의 큰 나무
export function broadTree(rnd) {
  const limb = (len, r, tilt, turn, y) => new THREE.CylinderGeometry(r * 0.5, r, len, 5, 1, true).translate(0, len / 2, 0).rotateZ(tilt).rotateY(turn).translate(0, y, 0);
  const wood = mergeGeometries([limb(3.0, 0.24, 0.05, 0, 0), limb(2.4, 0.13, 0.75, 0.6, 2.2), limb(2.3, 0.13, 0.8, 2.8, 2.0), limb(2.2, 0.12, 0.7, 4.7, 2.5)]);
  const leaf = [];
  for (const [x, y, z, r] of [[0.1, 5.7, 0, 1.75], [1.6, 4.3, 0.7, 1.5], [-1.5, 4.1, 0.9, 1.55], [0.1, 4.0, -1.6, 1.5]]) leaf.push(chunk(rnd, r * 2.1, r * 1.9, r * 2.1).translate(x, y, z));
  return { wood, leaf: mergeGeometries(leaf) };
}
export const bushGeometry = (rnd) => ({ leaf: chunk(rnd, 3.4, 2.6, 3.4).translate(0, 1.0, 0) });

// 땅에서 뻗은 큰 잎
export function fernGeometry(rnd) {
  const pos = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * 6.283 + rnd() * 0.4;
    const len = 1.5 + rnd() * 0.9;
    const at = (t, side) => {
      const w = 0.26 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) * side;
      return [Math.cos(a) * t * len - Math.sin(a) * w, 0.2 + 1.5 * Math.sin(t * 2.3) * (len / 2.2), Math.sin(a) * t * len + Math.cos(a) * w];
    };
    for (let i = 0; i < 3; i++) pos.push(...at(i / 3, -1), ...at((i + 1) / 3, 1), ...at(i / 3, 1), ...at(i / 3, -1), ...at((i + 1) / 3, -1), ...at((i + 1) / 3, 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return { leaf: g };
}

// 기둥 선인장
export function cactusGeometry(rnd) {
  const arm = (r, len) => new THREE.CapsuleGeometry(r, len, 2, 7);
  const parts = [arm(0.34, 4.2).translate(0, 2.2, 0)];
  for (const [s, y, up] of [[1, 2.0, 1.7], [-1, 2.6 + rnd() * 0.4, 1.2]]) {
    parts.push(arm(0.2, 0.7).rotateZ(Math.PI / 2).translate(s * 0.62, y, 0), arm(0.2, up).translate(s * 1.05, y + up / 2, 0));
  }
  return { leaf: mergeGeometries(parts.map((g) => g.toNonIndexed())) };
}

// 깎여 남은 바위 기둥: 층마다 굵기가 다르다. 높이 약 14m
export function hoodooGeometry(rnd) {
  const parts = [];
  let y = -1;
  for (const [w, h] of [[5.6, 5], [4.2, 4.6], [3.3, 4], [4.6, 2.8]]) {
    parts.push(chunk(rnd, w, h * 1.35, w * (0.8 + rnd() * 0.3)).rotateY(rnd() * 3).translate((rnd() - 0.5) * 0.7, y + h / 2, (rnd() - 0.5) * 0.7));
    y += h;
  }
  return { stone: mergeGeometries(parts) };
}

// 여러 개가 비스듬히 솟은 뾰족한 결정·얼음 기둥
export function shardCluster(rnd, sides = 6) {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const h = (i ? 2.6 : 7) + rnd() * 3.2;
    const r = (i ? 0.45 : 0.95) + rnd() * 0.4;
    const col = new THREE.CylinderGeometry(r * 0.72, r, h, sides, 1, true).translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(r * 0.72, r * 2.1, sides, 1, true).translate(0, h + r * 1.05, 0);
    const tilt = i ? 0.25 + rnd() * 0.5 : (rnd() - 0.5) * 0.2;
    const turn = i * 1.15 + rnd() * 0.5;
    for (const g of [col, tip]) {
      const f = g.toNonIndexed().rotateZ(tilt).rotateY(turn).translate(0, -0.6, 0);
      f.computeVertexNormals();
      parts.push(f);
    }
  }
  return { stone: mergeGeometries(parts) };
}

// 길 위를 가로지르는 바위(얼음) 문. 안쪽 반지름 inner 안에는 아무것도 없다
export function archGeometry(rnd, inner) {
  const parts = [];
  const N = 13;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI;
    const thick = 4.6 + 3.6 * Math.abs(Math.cos(a)) + rnd() * 1.2; // 다리 쪽이 굵다
    const r = inner + thick / 2 + 0.4;
    parts.push(chunk(rnd, thick, thick * 1.25, thick * 1.1).rotateY(rnd() * 3).translate(Math.cos(a) * r, Math.sin(a) * r * 0.86 - 1, (rnd() - 0.5) * 1.4));
  }
  return mergeGeometries(parts);
}
