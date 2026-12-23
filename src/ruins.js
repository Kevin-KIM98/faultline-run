// 길가 건물이 언제 얼마나 기울어지는지. three.js 없음 → node 테스트.
// 기울기는 차와의 거리만으로 정해진다 (다시 시작하거나 건너뛰어도 늘 맞는 상태가 된다).
import { mulberry32 } from './rng.js';

// front: 300m 구간 하나의 길가 건물 [{ i, side, d(구간 안 거리), depth, w, h }]
export function planRuins(cfg, front, loopM, lengthM) {
  const rnd = mulberry32(cfg.seed);
  const map = new Map(); // "구간 번호:건물 번호" → 계획
  const last = { '-1': -1e9, 1: -1e9 };
  for (let k = 0; k * loopM < lengthM; k++) {
    for (const b of [...front].sort((a, z) => a.d - z.d)) {
      const d = k * loopM + b.d;
      const zone = cfg.zones.find((z) => d >= z.fromM && d < z.toM);
      const r = rnd();
      const speed = rnd();
      if (!zone || r > zone.chance || d - last[b.side] < cfg.minGapM) continue;
      last[b.side] = d;
      // 꼭대기가 길 위로 reachM까지만 넘어온다 → 맞은편 건물이나 차에 닿지 않는다
      const angle = Math.min(cfg.maxAngle, Math.asin(Math.min(1, cfg.reachM / b.h)));
      map.set(`${k}:${b.i}`, { ...b, d, angle, startM: cfg.startM - speed * cfg.startSpreadM, endM: cfg.endM });
    }
  }
  return map;
}

// 0(멀쩡) → 1(다 기울어짐). 처음엔 천천히, 갈수록 빠르게, 끝에서 살짝 튕긴다.
export function leanAt(ruin, carD) {
  const rel = ruin.d - carD;
  const t = Math.max(0, Math.min(1, (ruin.startM - rel) / (ruin.startM - ruin.endM)));
  if (t < 0.85) return Math.pow(t / 0.85, 2.2);
  return 1 - 0.06 * Math.sin(((t - 0.85) / 0.15) * Math.PI);
}
