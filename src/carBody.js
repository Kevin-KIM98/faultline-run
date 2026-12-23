// 차체 곡면 만들기: 길이 방향으로 단면을 이어 붙인다(로프트). 독자 디자인, 실제 차종을 본뜨지 않음.
// 앞 = -Z, 오른쪽 = +X. 바퀴집·검은 하부·패널 선은 재질이 위치를 보고 칠한다(carModel.js).
import * as THREE from 'three';

// 표에서 부드럽게 값을 뽑는다. keys: [[z, 값...], ...] (z 오름차순)
export function curve(keys) {
  const n = keys.length;
  return (z, k = 1) => {
    if (z <= keys[0][0]) return keys[0][k];
    if (z >= keys[n - 1][0]) return keys[n - 1][k];
    let i = 0;
    while (z > keys[i + 1][0]) i++;
    const a = keys[i];
    const b = keys[i + 1];
    const h = b[0] - a[0];
    const slope = (j) => {
      if (j <= 0 || j >= n - 1) return 0;
      const l = (keys[j][k] - keys[j - 1][k]) / (keys[j][0] - keys[j - 1][0]);
      const r = (keys[j + 1][k] - keys[j][k]) / (keys[j + 1][0] - keys[j][0]);
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r); // 불룩 튀어나오지 않는 곡선
    };
    const t = (z - a[0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * h * slope(i + 1);
  };
}

// 점들을 지나는 매끈한 선 (Catmull-Rom). 같은 u는 모든 단면에서 같은 부위를 가리킨다.
function through(points, u) {
  const n = points.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f);
  const t = f - i;
  const p = (j) => points[Math.max(0, Math.min(n, j))];
  const out = [0, 0];
  for (let c = 0; c < 2; c++) {
    const [a, b, d, e] = [p(i - 1)[c], p(i)[c], p(i + 1)[c], p(i + 2)[c]];
    out[c] = 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
  }
  return out;
}

// section(z) → 오른쪽 절반 단면의 점들 [[x, y], ...] (위 가운데 → 아래 가운데)
export function loft(section, zs, half = 30, { capFront = false, capBack = false } = {}) {
  const pos = [];
  const idx = [];
  const cols = half * 2 + 1;
  const ring = (z, zOff = () => 0) => {
    const pts = section(z);
    for (let i = 0; i < cols; i++) {
      const s = i <= half ? -1 : 1;
      const u = Math.abs(i - half) / half; // 0 = 위 가운데
      const [x, y] = through(pts, u);
      pos.push(s * Math.max(0, x), y, z + zOff(x, y));
    }
  };
  zs.forEach((z) => ring(z));
  for (let r = 0; r < zs.length - 1; r++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = r * cols + i;
      const b = a + cols;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const cap = (z, front) => {
    const start = pos.length / 3;
    ring(z);
    const pts = section(z);
    const cy = (pts[0][1] + pts[pts.length - 1][1]) / 2;
    pos.push(0, cy, z);
    const c = start + cols;
    for (let i = 0; i < cols - 1; i++) front ? idx.push(start + i, start + i + 1, c) : idx.push(start + i + 1, start + i, c);
  };
  if (capFront) cap(zs[0], true);
  if (capBack) cap(zs[zs.length - 1], false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export const steps = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

// 얇은 띠·날개: 선(points)을 따라 폭과 두께가 있는 판
export function ribbon(points, width, thick, axis = 'y') {
  const pos = [];
  const idx = [];
  points.forEach(([x, y, z], i) => {
    const k = Array.isArray(width) ? width[i] : width;
    const [wx, wy, wz] = axis === 'y' ? [0, k / 2, 0] : axis === 'x' ? [k / 2, 0, 0] : [0, 0, k / 2];
    const [tx, ty, tz] = axis === 'y' ? [0, 0, thick / 2] : [0, thick / 2, 0];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(x + wx * a + tx * b, y + wy * a + ty * b, z + wz * a + tz * b);
  });
  for (let i = 0; i < points.length - 1; i++) {
    for (let e = 0; e < 4; e++) {
      const a = i * 4 + e;
      const b = i * 4 + ((e + 1) % 4);
      idx.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
  const last = (points.length - 1) * 4;
  idx.push(0, 2, 1, 0, 3, 2, last, last + 1, last + 2, last, last + 2, last + 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
