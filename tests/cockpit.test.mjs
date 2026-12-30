// 운전석 시점: 눈의 자리가 고를 수 있는 차 모두에서 유리 지붕 안·차체 위에 있고, 보닛 너머로 도로가 가까이서부터 보인다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAR_SHAPES, seatOf, roadVisibleFromM, rowAt } from '../src/carShapes.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const cfg = load('vfx').cockpit;
const cars = load('cars').cars;

test('고를 수 있는 차 모두 모양이 있다', () => {
  for (const c of cars) assert.ok(CAR_SHAPES[c.id], `${c.name}의 모양이 없다`);
});

for (const c of cars) {
  const shape = CAR_SHAPES[c.id];
  const seat = seatOf(shape, cfg);
  test(`${c.name}: 눈이 유리 지붕 안, 차체 윗면 위에 있다`, () => {
    const roof = rowAt(shape.cabin, seat.z, 2);
    const deck = rowAt(shape.body, seat.z, 2);
    assert.ok(seat.y <= roof - 0.08, `지붕 ${roof.toFixed(2)} 눈 ${seat.y.toFixed(2)}`);
    assert.ok(seat.y >= deck + 0.12, `차체 ${deck.toFixed(2)} 눈 ${seat.y.toFixed(2)}`);
    assert.ok(seat.z > shape.cabin[0][0] + 0.5 && seat.z < shape.cabin[shape.cabin.length - 1][0] - 0.5, `눈의 앞뒤 자리 ${seat.z}`);
    assert.ok(seat.y > cfg.nearM + 0.3);
  });
  test(`${c.name}: 보닛 너머 도로가 눈에서 8m 안쪽부터 보인다`, () => {
    const from = roadVisibleFromM(shape, seat);
    assert.ok(from > 2 && from <= 8, `${from.toFixed(1)}m`);
  });
}

test('눈을 낮추면 도로가 더 멀리서부터 보인다 (계산이 맞는지)', () => {
  const shape = CAR_SHAPES[cars[0].id];
  const seat = seatOf(shape, cfg);
  assert.ok(roadVisibleFromM(shape, { ...seat, y: seat.y - 0.1 }) > roadVisibleFromM(shape, seat));
});
