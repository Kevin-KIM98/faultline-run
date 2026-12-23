// 실행: node --test tests/
// 기획서 5장의 차 수치가 실제 계산과 맞는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCar, KMH } from '../src/carPhysics.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const cfg = load('car');
const track = load('track');
const DT = 1 / 120;
const idle = { steer: 0, brake: false, boost: false };

function run(car, seconds, input, each) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    car.update(DT, typeof input === 'function' ? input(i * DT) : input);
    if (each) each(i * DT);
  }
}

test('0→100km/h가 기획 수치(3.0초)와 맞는다', () => {
  const car = createCar(cfg, track);
  let t = 0;
  while (car.speedKmh < 100 && t < 20) {
    car.update(DT, idle);
    t += DT;
  }
  assert.ok(Math.abs(t - cfg.speed.zeroToHundredSec) < 0.05, `0→100 = ${t.toFixed(2)}초`);
});

test('일반 최고 속도는 290km/h를 넘지 않고, 20초 안에 280km/h 이상에 닿는다', () => {
  const car = createCar(cfg, track);
  car.boostPct = 0;
  let over = false;
  run(car, 20, idle, () => {
    if (car.speedKmh > cfg.speed.topSpeedKmh + 0.01) over = true;
  });
  assert.equal(over, false);
  assert.ok(car.speedKmh >= 280, `20초 뒤 ${car.speedKmh.toFixed(1)}km/h`);
});

test('부스터: 320km/h까지, 가득 찬 게이지로 3초 지속', () => {
  const car = createCar(cfg, track);
  run(car, 25, idle);
  car.boostPct = 100;
  let boostTime = 0;
  let peak = 0;
  let pressed = false;
  run(
    car,
    6,
    () => {
      const input = { steer: 0, brake: false, boost: !pressed };
      pressed = true;
      return input;
    },
    () => {
      if (car.boosting) boostTime += DT;
      peak = Math.max(peak, car.speedKmh);
    },
  );
  assert.ok(Math.abs(boostTime - cfg.boost.durationSec) < 0.05, `지속 ${boostTime.toFixed(2)}초`);
  assert.ok(peak <= cfg.boost.topSpeedKmh + 0.01 && peak >= 315, `부스터 최고 ${peak.toFixed(1)}km/h`);
  assert.ok(car.speedKmh <= cfg.speed.topSpeedKmh + 0.01, '부스터가 끝나면 일반 최고 속도로 돌아온다');
});

test('게이지가 최소 발동량보다 적으면 부스터가 켜지지 않는다', () => {
  const car = createCar(cfg, track);
  car.boostPct = cfg.boost.minActivatePct - 5;
  car.update(DT, { steer: 0, brake: false, boost: true });
  assert.equal(car.boosting, false);
});

test('드리프트: 1초에 게이지가 기획 수치만큼 찬다', () => {
  const car = createCar(cfg, track);
  run(car, 12, idle);
  car.boostPct = 0;
  car.x = 0;
  let driftTime = 0;
  const before = car.boostPct;
  run(car, 1, (t) => ({ steer: t < 0.5 ? 1 : -1, brake: true, boost: false }), () => {
    if (car.drifting) driftTime += DT;
  });
  const gained = car.boostPct - before;
  const expected = cfg.boost.driftChargePctPerSec * driftTime + cfg.boost.m1PassiveChargePctPerSec * 1;
  assert.ok(driftTime > 0.9, `드리프트 시간 ${driftTime.toFixed(2)}초`);
  assert.ok(Math.abs(gained - expected) < 0.3, `충전 ${gained.toFixed(2)}% / 기대 ${expected.toFixed(2)}%`);
});

test('브레이크: 직진 제동은 최저 속도 아래로 내려가지 않는다', () => {
  const car = createCar(cfg, track);
  run(car, 10, idle);
  run(car, 10, { steer: 0, brake: true, boost: false });
  assert.equal(car.drifting, false);
  assert.ok(car.speedKmh >= cfg.brake.minSpeedKmh - 0.5 && car.speedKmh <= cfg.brake.minSpeedKmh + 2);
});

test('차는 도로 밖으로 나가지 않는다', () => {
  const car = createCar(cfg, track);
  let out = false;
  run(car, 15, (t) => ({ steer: Math.sin(t * 0.7) > 0 ? 1 : -1, brake: false, boost: false }), () => {
    if (Math.abs(car.x) > car.xMax + 1e-6) out = true;
  });
  assert.equal(out, false);
});

test('차선 하나(3.5m)를 옮기는 데 0.6초를 넘지 않는다 (최고 속도 기준)', () => {
  const car = createCar(cfg, track);
  run(car, 20, idle);
  const x0 = car.x;
  let t = 0;
  while (car.x - x0 < track.laneWidthM && t < 3) {
    car.update(DT, { steer: 1, brake: false, boost: false });
    t += DT;
  }
  assert.ok(t <= 0.6, `차선 변경 ${t.toFixed(2)}초`);
  assert.ok(KMH > 0);
});
