// 추가 코스가 공통 규칙을 지키고, 어떤 차로도 사람이 완주할 수 있는지 (코스 1은 game·difficulty·cars 테스트가 본다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, createBot } from '../src/game.js';
import { buildCarConfig } from '../src/cars.js';
import { buildCourseConfig } from '../src/courses.js';
import { everyLaneHasEscape, laneX } from '../src/course.js';
import { createHumanDriver, DRIVERS } from './humanDriver.mjs';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const [baseCar, carList, track, baseCourse, list] = ['car', 'cars', 'track', 'course', 'courses'].map(load);
const cars = carList.cars.map((e) => [e.name, buildCarConfig(baseCar, e)]);
const DT = 1 / 120;

test('코스 목록: id·이름이 겹치지 않고, 코스 1은 공통 규칙 그대로다', () => {
  assert.equal(new Set(list.courses.map((c) => c.id)).size, list.courses.length);
  assert.equal(new Set(list.courses.map((c) => c.name)).size, list.courses.length);
  const first = list.courses.find((c) => c.id === list.default);
  assert.deepEqual(buildCourseConfig(baseCourse, first), { ...baseCourse, id: first.id });
  assert.throws(() => buildCourseConfig(baseCourse, { id: 'x', rules: { lenghtM: 1 } }));
});

for (const entry of list.courses.filter((c) => c.id !== list.default)) {
  const cfg = buildCourseConfig(baseCourse, entry);
  const newGame = (carCfg = cars[0][1]) => createGame({ carCfg, track, courseCfg: cfg });

  test(`${entry.name}: 구간 6개가 빈틈없이 이어지고, 이어 하기 지점은 점프 앞이다`, () => {
    assert.equal(cfg.sections.length, 6);
    cfg.sections.forEach((s, i) => assert.equal(s.startM, i ? cfg.sections[i - 1].endM : 0));
    assert.equal(cfg.sections[5].endM, cfg.lengthM);
    assert.ok(cfg.jump.lipM > cfg.sections[3].startM && cfg.checkpoint.atM < cfg.jump.lipM - cfg.jump.noticeFromM);
    for (const c of cfg.curves) assert.ok(c.endM < cfg.jump.lipM - 100 || c.startM > cfg.jump.lipM + cfg.jump.gapM + cfg.jump.landingStraightM - 1, `점프 직선에 커브 ${c.startM}m`);
  });

  test(`${entry.name}: 피할 곳이 늘 있고, 점프 앞뒤와 터널은 비어 있다`, () => {
    const g = newGame();
    const j = g.course.jump;
    const rows = new Map();
    for (const o of g.course.obstacles) {
      assert.ok(!(o.d0 > j.lip - 100 && o.d0 < j.landingEnd), `점프 구간에 ${o.type}`);
      assert.ok(o.d0 < cfg.sections[5].startM, '터널 안에 장애물');
      assert.ok(Math.abs(o.x) + o.halfW <= (track.lanes * track.laneWidthM) / 2 + 0.01, `도로 밖 ${o.type}`);
      rows.set(o.row, [...(rows.get(o.row) || []), o]);
    }
    const top = Math.max(...cars.map(([, c]) => c.speed.topSpeedKmh)) / 3.6;
    let prev = null;
    for (const row of rows.values()) {
      const blocked = new Set();
      for (let l = 0; l < track.lanes; l++) if (row.some((o) => Math.abs(laneX(track, l) - o.x) < baseCar.size.widthM / 2 + o.halfW)) blocked.add(l);
      assert.ok(everyLaneHasEscape(blocked, track.lanes), `${row[0].d0.toFixed(0)}m 줄에서 한 칸으로 못 피한다`);
      const from = Math.min(...row.map((o) => o.d0));
      if (prev !== null) assert.ok((from - prev) / top >= 1.1, `${from.toFixed(0)}m 줄이 앞줄과 너무 가깝다`);
      prev = Math.max(...row.map((o) => o.d0));
    }
    const types = new Set(g.course.obstacles.map((o) => o.type));
    for (const s of Object.values(cfg.obstacles)) for (const t of Object.keys(s.types)) assert.ok(types.has(t), `${t} 없음`);
  });

  for (const [name, carCfg] of cars) {
    test(`${entry.name}·${name}: 자동 운전 완주, 이어 하기 완주, 가상 운전자 완주율`, () => {
      const g = newGame(carCfg);
      const run = (drive) => {
        for (let k = 0; k < 200 / DT && g.phase === 'running'; k++) g.update(DT, drive());
        return g.phase === 'finished';
      };
      g.start();
      assert.ok(run(createBot(g, track)), g.failReason);
      g.start();
      for (let k = 0; k < 60 / DT && !g.checkpoint; k++) {
        g.durability = 100;
        g.update(DT, { steer: 0, brake: false, boost: false });
      }
      g.fail('wrecked');
      g.continueFromCheckpoint();
      assert.ok(run(createBot(g, track)), `이어 하기 ${g.failReason}`);
      const rates = [];
      for (const [who, minRate] of [['능숙', 1], ['보통', 0.95], ['서툼', 0.8]]) {
        let done = 0;
        for (let seed = 1; seed <= 60; seed++) {
          const drive = createHumanDriver(g, track, seed, DRIVERS[who]);
          g.start();
          if (run(drive)) done++;
        }
        rates.push(`${who} ${((done / 60) * 100).toFixed(0)}%`);
        assert.ok(done / 60 >= minRate, rates.at(-1));
      }
      console.log(`    ${entry.name}·${name}: ${rates.join(', ')}`);
    });
  }
}
