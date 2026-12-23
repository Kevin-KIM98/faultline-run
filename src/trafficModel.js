// 교통 차량: 세단과 승합차 (특정 차종을 본뜨지 않은 일반적인 형태, 로고·글자 없음). 충돌 크기는 course.json의 shapes 그대로.
import * as THREE from 'three';
import { mergeGeometries } from './mergeGeo.js';
import { curve, loft, steps } from './carBody.js';

// [z, 반폭, 가운데 높이, 어깨 높이, 아래 높이] / 유리: [z, 아래 반폭, 위 반폭, 꼭대기 높이]
const SHAPES = [
  {
    body: [[-2.18, 0.72, 0.6, 0.56, 0.3], [-1.9, 0.88, 0.76, 0.7, 0.24], [-0.9, 0.94, 0.9, 0.86, 0.22], [0.9, 0.94, 0.95, 0.9, 0.22], [1.9, 0.9, 0.96, 0.9, 0.26], [2.17, 0.8, 0.9, 0.82, 0.34]],
    glass: [[-1.05, 0.7, 0.55, 0.92], [-0.35, 0.82, 0.62, 1.38], [0.6, 0.82, 0.62, 1.42], [1.7, 0.72, 0.55, 0.98]],
    roof: [-0.3, 0.75],
    tail: [0.74, 0.3, 0.1],
  },
  {
    body: [[-2.18, 0.8, 0.8, 0.74, 0.3], [-1.75, 0.92, 1.0, 0.95, 0.24], [-0.6, 0.95, 1.12, 1.08, 0.22], [1.6, 0.95, 1.15, 1.1, 0.22], [2.17, 0.92, 1.12, 1.08, 0.3]],
    glass: [[-1.5, 0.76, 0.6, 1.06], [-0.7, 0.88, 0.76, 1.82], [1.6, 0.88, 0.78, 1.86], [2.12, 0.84, 0.72, 1.6]],
    roof: [-0.65, 1.95],
    tail: [0.8, 0.14, 0.34],
  },
];

export function createTrafficGeometry() {
  const wheel = (x, z) => {
    const g = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 18);
    g.rotateZ(Math.PI / 2);
    g.translate(x, 0.33, z);
    return g;
  };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  return SHAPES.map((s) => {
    const b = curve(s.body);
    const g = curve(s.glass);
    const body = loft(
      (z) => {
        const [w, yc, ys, yb] = [1, 2, 3, 4].map((k) => b(z, k));
        return [[0, yc], [w * 0.5, yc - 0.005], [w * 0.88, ys], [w, (ys + yb) / 2 + 0.08], [w * 0.97, yb + 0.05], [0, yb]];
      },
      steps(-2.18, 2.17, 26),
      12,
      { capFront: true, capBack: true },
    );
    const house = (lift, from, to, grow = 0) =>
      loft(
        (z) => {
          const [bw, tw, yt] = [1, 2, 3].map((k) => g(z, k));
          const base = Math.min(yt - 0.02, 0.86);
          return lift ? [[0, yt + lift], [tw * 0.6, yt + lift - 0.005], [tw + grow, yt - 0.03], [tw + grow, yt - 0.06], [0, yt - 0.06]] : [[0, yt], [tw * 0.6, yt - 0.005], [tw, yt - 0.05], [(tw + bw) / 2, (yt + base) / 2], [bw, base], [0, base]];
        },
        steps(from, to, 14),
        8,
        { capFront: !!lift, capBack: true },
      );
    const z0 = s.glass[0][0];
    const z1 = s.glass[s.glass.length - 1][0];
    const [tx, tw, th] = s.tail;
    return {
      paint: mergeGeometries([body, house(0.025, s.roof[0], s.roof[1], 0.02), box(0.12, 0.09, 0.1, 0.99, 1.0, -0.75), box(0.12, 0.09, 0.1, -0.99, 1.0, -0.75)]),
      glass: house(0, z0, z1),
      dark: mergeGeometries([wheel(0.83, -1.35), wheel(-0.83, -1.35), wheel(0.83, 1.35), wheel(-0.83, 1.35), box(1.62, 0.2, 0.08, 0, 0.36, 2.19), box(0.44, 0.13, 0.03, 0, 0.62, 2.19), box(1.5, 0.16, 0.06, 0, 0.42, -2.2)]),
      tail: mergeGeometries([box(tw, th, 0.05, tx - tw / 2, 0.8, 2.17), box(tw, th, 0.05, -(tx - tw / 2), 0.8, 2.17), box(0.5, 0.025, 0.03, 0, s.glass[3][3] - 0.08, z1 + 0.03)]),
    };
  });
}
