// 고를 수 있는 차 전부가 공정한지: 어떤 차로도 완주할 수 있고, 피할 틈과 착지 구간이 충분한지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, createBot } from '../src/game.js';
import { buildCarConfig, carStats } from '../src/cars.js';
import { createHumanDriver, DRIVERS } from './humanDriver.mjs';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const [base, list, track, courseCfg] = ['car', 'cars', 'track', 'course'].map(load);
const cars = list.cars.map((e) => buildCarConfig(base, e));
const DT = 1 / 120;
const newGame = (carCfg) => createGame({ carCfg, track, courseCfg });

test('차 목록: 이름과 id가 겹치지 않고, 충돌 크기는 모두 같다', () => {
  assert.equal(cars.length, 15);
  assert.equal(new Set(list.cars.map((c) => c.id)).size, cars.length);
  assert.equal(new Set(list.cars.map((c) => c.name)).size, cars.length);
  assert.ok(list.cars.some((c) => c.id === list.default));
  for (const c of cars) assert.deepEqual(c.size, base.size);
  assert.throws(() => buildCarConfig(base, { id: 'x', tune: { size: { widthM: 1 } } }));
  // 기본 수치 원본은 바뀌지 않는다
  assert.deepEqual(base, load('car'));
});

test('성능 막대: 차마다 다르고, 모든 면에서 앞서는 차는 없다', () => {
  const stats = carStats(cars).map((s) => s.map(([, v]) => v));
  for (const s of stats) for (const v of s) assert.ok(v >= 0.4 && v <= 1);
  for (let a = 0; a < stats.length; a++) {
    for (let b = 0; b < stats.length; b++) {
      if (a !== b) assert.ok(stats[a].some((v, i) => v > stats[b][i]), `${list.cars[a].name}이(가) ${list.cars[b].name}보다 나은 점이 없다`);
    }
  }
});

for (const [i, cfg] of cars.entries()) {
  const name = list.cars[i].name;
  test(`${name}: 최고 속도에서도 다음 줄까지 1.1초 이상, 점프 안전 속도에 닿는다`, () => {
    const g = newGame(cfg);
    const rows = new Map();
    for (const o of g.course.obstacles) if (o.row !== undefined) rows.set(o.row, [Math.min(o.d0, rows.get(o.row)?.[0] ?? 1e9), Math.max(o.d0, rows.get(o.row)?.[1] ?? -1e9)]);
    const list_ = [...rows.values()].sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < list_.length; k++) assert.ok((list_[k][0] - list_[k - 1][0]) / (cfg.speed.topSpeedKmh / 3.6) >= 1.1, `${list_[k][0].toFixed(0)}m`);
    assert.ok(cfg.speed.topSpeedKmh > courseCfg.jump.safeSpeedKmh + 30);
  });

  test(`${name}: 자동 운전으로 완주한다`, () => {
    const g = newGame(cfg);
    const bot = createBot(g, track);
    g.start();
    for (let k = 0; k < 200 / DT && g.phase === 'running'; k++) g.update(DT, bot());
    assert.equal(g.phase, 'finished', g.failReason);
    console.log(`    ${name}: ${g.time.toFixed(1)}초, 내구도 ${g.durability}, 점프 ${g.stats.jumpDistance.toFixed(0)}m`);
  });

  test(`${name}: 부스터를 켠 채 뛰어도 직선 구간 안에 착지한다`, () => {
    const g = newGame(cfg);
    g.start();
    g.car.distance = g.course.jump.lip - 30;
    g.car.speed = cfg.boost.topSpeedKmh / 3.6;
    g.collapseD = g.car.distance - 150;
    for (const o of g.course.obstacles) o.gone = true;
    g.car.boostPct = 100;
    for (let k = 0; k < 8 / DT && !g.stats.jumpDistance && g.phase === 'running'; k++) g.update(DT, { steer: 0, brake: false, boost: k === 0 });
    assert.ok(g.stats.jumpDistance > 60 && g.stats.jumpDistance < 165, `${g.stats.jumpDistance.toFixed(0)}m`);
  });

  test(`${name}: 가상 운전자가 부스터 없이 완주하는 비율`, () => {
    const g = newGame(cfg);
    for (const [who, minRate] of [['능숙', 1], ['보통', 0.95], ['서툼', 0.8]]) {
      let done = 0;
      let hits = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const drive = createHumanDriver(g, track, seed, DRIVERS[who]);
        g.start();
        for (let k = 0; k < 200 / DT && g.phase === 'running'; k++) g.update(DT, drive());
        if (g.phase === 'finished') done++;
        hits += g.stats.hits;
      }
      console.log(`    ${name}·${who}: 완주 ${((done / 60) * 100).toFixed(0)}%, 판당 충돌 ${(hits / 60).toFixed(1)}회`);
      assert.ok(done / 60 >= minRate, `${who} 완주율 ${((done / 60) * 100).toFixed(0)}%`);
    }
  });
}

test('차를 바꾸면 물리와 규칙이 새 차를 따른다', () => {
  const g = newGame(cars[0]);
  const top = g.car.vTop;
  const tough = cars.reduce((a, b) => (a.body.damageMult < b.body.damageMult ? a : b));
  g.car.setConfig(tough);
  assert.notEqual(g.car.vTop, top);
  g.ready();
  assert.equal(g.phase, 'ready');
  g.start();
  g.hit({ cls: 'big' }, 2);
  assert.equal(g.durability, 100 - Math.round(courseCfg.collision.big.damage * tough.body.damageMult));
});
