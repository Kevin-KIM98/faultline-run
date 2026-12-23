// 실행: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDragSteer } from '../src/dragSteer.js';
import { createCar } from '../src/carPhysics.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const cfg = load('controls').drag;

test('드래그 조향: 많이 끌수록 크게 꺾이고, 손을 떼면 0', () => {
  const d = createDragSteer(cfg);
  d.move(500);
  assert.equal(d.steer, 0, '누르지 않고 움직이면 무시');
  d.start(300);
  d.move(300 + cfg.deadZonePx - 1);
  assert.equal(d.steer, 0, '미세한 떨림은 무시');
  d.move(300 + cfg.rangePx / 2);
  const half = d.steer;
  assert.ok(half > 0.3 && half < 0.6, `절반 ${half}`);
  d.move(300 + cfg.rangePx);
  assert.equal(d.steer, 1);
  d.move(300 - cfg.rangePx);
  assert.equal(d.steer, -1);
  d.end();
  assert.equal(d.steer, 0);
});

test('드래그 조향: 최대치 너머까지 끌어도 되돌리는 순간 바로 풀린다', () => {
  const d = createDragSteer(cfg);
  d.start(100);
  d.move(100 + cfg.rangePx * 4);
  assert.equal(d.steer, 1);
  d.move(100 + cfg.rangePx * 3);
  assert.ok(Math.abs(d.steer) < 0.01, `되돌린 뒤 ${d.steer}`);
  d.move(100 + cfg.rangePx * 2);
  assert.equal(d.steer, -1, '계속 되돌리면 반대로 꺾인다');
});

test('드래그 조향: 살짝 끌면 최대로 끌 때보다 천천히 옆으로 간다', () => {
  const run = (px) => {
    const car = createCar(load('car'), load('track'));
    car.speed = 60;
    const d = createDragSteer(cfg);
    d.start(0);
    d.move(px);
    for (let i = 0; i < 48; i++) car.update(1 / 120, { steer: d.steer, brake: false, boost: false });
    return car.x;
  };
  const soft = run(cfg.rangePx * 0.4);
  const full = run(cfg.rangePx);
  assert.ok(soft > 0.2 && soft < full * 0.6, `살짝 ${soft.toFixed(2)}m, 최대 ${full.toFixed(2)}m`);
});
