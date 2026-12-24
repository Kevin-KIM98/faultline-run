// 경쟁 차량: 정해진 시간에 도착하고, 길 밖으로 나가지 않으며, 내 차의 규칙을 바꾸지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, createBot } from '../src/game.js';
import { buildCarConfig } from '../src/cars.js';
import { buildCourseConfig } from '../src/courses.js';
import { createRivals } from '../src/rivals.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const [baseCar, carList, track, baseCourse, list, cfg] = ['car', 'cars', 'track', 'course', 'courses', 'rivals'].map(load);
const DT = 1 / 120;
const half = (track.lanes * track.laneWidthM) / 2;
const setup = (entry = list.courses[0]) => {
  const courseCfg = buildCourseConfig(baseCourse, entry);
  const game = createGame({ carCfg: buildCarConfig(baseCar, carList.cars[0]), track, courseCfg });
  return { game, courseCfg, rivals: createRivals({ game, track, cfg, stars: courseCfg.stars }) };
};
// 자동 운전으로 끝까지. each(): 걸음마다 부른다
function run({ game, rivals }, order, { withRivals = true, each } = {}) {
  game.start();
  if (withRivals) rivals.start(order, 7);
  const bot = createBot(game, track);
  for (let k = 0; k < 200 / DT && game.phase === 'running'; k++) {
    game.update(DT, bot());
    if (withRivals) rivals.update(DT);
    each?.();
  }
  return game;
}

test('출발 순번대로 9m 간격으로 서고, 처음에는 내가 맨 뒤다', () => {
  const s = setup();
  s.game.start();
  s.rivals.start(null, 1);
  assert.equal(s.rivals.total, 5);
  assert.deepEqual(s.rivals.grid.at(-1), 'me');
  assert.deepEqual(s.rivals.list.map((r) => r.d0).sort((a, b) => a - b), [9, 18, 27, 36]);
  assert.equal(s.rivals.place, 5);
  s.rivals.start(['me', 'red', 'blue', 'green', 'violet'], 1);
  assert.deepEqual(s.rivals.list.map((r) => r.d0), [-9, -18, -27, -36]);
  assert.equal(s.rivals.place, 1);
  s.rivals.start(['me', 'red'], 1); // 잘못된 순번은 기본값으로
  assert.equal(s.rivals.grid.at(-1), 'me');
});

for (const entry of [list.courses[0], list.courses[1], list.courses[7]]) {
  test(`${entry.name}: 경쟁 차는 목표 시간에 도착하고, 뒤로 가거나 길 밖으로 나가지 않는다`, () => {
    const s = setup(entry);
    let bad = '';
    const prev = new Map();
    run(s, ['me', 'red', 'blue', 'green', 'violet'], {
      each() {
        for (const r of s.rivals.list) {
          if (r.d < (prev.get(r.id) ?? -1e9)) bad = `${r.name} 뒤로 감`;
          if (Math.abs(r.x) > half - 0.9) bad = `${r.name} 길 밖 ${r.x.toFixed(1)}`;
          prev.set(r.id, r.d);
        }
      },
    });
    assert.equal(bad, '');
    // 내가 도착한 뒤에도 끝까지 달리게 둔다
    for (let k = 0; k < 30 / DT; k++) s.rivals.update(DT);
    for (const r of s.rivals.list) {
      assert.ok(r.finished, `${r.name} 미도착`);
      const want = r.T - r.d0 / r.cruise; // 뒤에서 출발한 만큼 늦는다
      assert.ok(Math.abs(r.time - want) < 0.25, `${r.name} ${r.time.toFixed(2)}초, 목표 ${want.toFixed(2)}초`);
      assert.ok(Math.abs(r.T - (s.courseCfg.stars[r.base] + r.addSec)) <= cfg.formSec + 1e-9);
    }
  });

  test(`${entry.name}: 장애물을 지나는 순간 그 차선에 있지 않다`, () => {
    const s = setup(entry);
    let through = 0;
    let passes = 0;
    const seen = new Set();
    run(s, null, {
      each() {
        for (const r of s.rivals.list) {
          for (const o of s.game.course.obstacles) {
            if (o.gone || o.type === 'blast' || Math.abs(o.d - r.d) > o.halfL + 2.3) continue;
            const key = `${r.id}:${o.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            passes++;
            if (Math.abs(o.x - r.x) < o.halfW + 0.7) through++;
          }
        }
      },
    });
    assert.ok(passes > 20, `지나친 장애물 ${passes}`);
    assert.ok(through / passes <= 0.03, `장애물을 뚫고 지나감 ${through}/${passes}`);
  });
}

test('경쟁 차가 있어도 내 차의 기록은 똑같다', () => {
  const a = run(setup(), null, { withRivals: false });
  const b = run(setup(), null);
  assert.equal(a.phase, 'finished');
  assert.equal(a.time, b.time);
  assert.equal(a.durability, b.durability);
});

test('순위표: 도착 시간 순서이고, 내 순위와 맞는다', () => {
  const s = setup();
  run(s, null);
  s.rivals.update(DT);
  const rows = s.rivals.results();
  assert.equal(rows.length, 5);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].time >= rows[i - 1].time);
  assert.equal(rows.findIndex((r) => r.me) + 1, s.rivals.place);
  // 실패하면 순위표의 맨 아래
  s.game.start();
  s.rivals.start(null, 3);
  s.game.fail('wrecked');
  assert.equal(s.rivals.results().at(-1).me, true);
  assert.equal(s.rivals.results().at(-1).time, null);
});

test('부스터로 들이받으면 0.6초 뒤처지고, 그냥 부딪히면 비켜나기만 한다', () => {
  const s = setup();
  const lost = (boost) => {
    s.game.start();
    s.rivals.start(['red', 'me', 'blue', 'green', 'violet'], 5);
    const r = s.rivals.list[0];
    const x0 = r.x;
    // 내 차를 경쟁 차 바로 뒤에 붙여 둔다 (규칙은 건드리지 않고 자리만)
    for (let k = 0; k < 3 / DT; k++) {
      s.game.car.distance = r.d - 2;
      s.game.car.x = x0;
      s.game.car.boosting = boost;
      s.rivals.update(DT);
      assert.equal(s.game.car.x, x0); // 내 차는 밀리지 않는다
    }
    return { stun: s.rivals.events.filter((e) => e.type === 'bump').length, moved: Math.abs(r.x - s.game.car.x) };
  };
  const plain = lost(false);
  assert.equal(plain.stun, 0);
  assert.ok(plain.moved > 0.5);
  const hit = lost(true);
  assert.ok(hit.stun >= 1 && hit.stun <= 3, `받힌 횟수 ${hit.stun}`);
});
