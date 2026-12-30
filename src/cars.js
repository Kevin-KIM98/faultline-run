// 고를 수 있는 차: 기본 수치(car.json)에 차마다 다른 값(cars.json)을 얹는다. three.js 없음 → node 테스트.
export function buildCarConfig(base, entry) {
  const cfg = structuredClone(base);
  for (const [group, values] of Object.entries(entry.tune)) {
    if (group === 'size') throw new Error('차체 크기는 모든 차가 같아야 한다 (장애물 간격의 기준)');
    cfg[group] = { ...cfg[group], ...values };
  }
  // 변속 지점은 최고 속도에 맞춰 함께 늘거나 준다
  const k = cfg.speed.topSpeedKmh / base.speed.topSpeedKmh;
  cfg.gearUpperKmh = base.gearUpperKmh.map((v) => v * k);
  cfg.id = entry.id;
  return cfg;
}

// 시작 화면의 성능 막대 (0~1). 모든 차 가운데 가장 좋은 값이 가득 찬 막대, 가장 낮은 값이 40%
export function carStats(configs) {
  const pick = {
    '최고 속도': (c) => c.speed.topSpeedKmh,
    가속: (c) => -c.speed.zeroToHundredSec,
    조향: (c) => c.steering.maxLateralSpeedHighMs + c.steering.grip * 0.3,
    튼튼함: (c) => -c.body.damageMult,
    부스터: (c) => c.boost.durationSec * c.boost.topSpeedKmh,
  };
  return configs.map((c) =>
    Object.entries(pick).map(([label, f]) => {
      const all = configs.map(f);
      const lo = Math.min(...all);
      const hi = Math.max(...all);
      return [label, hi === lo ? 0.7 : 0.4 + (0.6 * (f(c) - lo)) / (hi - lo)];
    }),
  );
}
