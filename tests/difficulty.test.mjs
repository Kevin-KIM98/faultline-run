// 난이도: 사람이 피할 수 있는 코스인가. 실행: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../src/game.js';
import { everyLaneHasEscape, laneX } from '../src/course.js';
import { createHumanDriver, DRIVERS } from './humanDriver.mjs';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const carCfg = load('car');
const track = load('track');
const courseCfg = load('course');
const DT = 1 / 120;
const newGame = () => createGame({ carCfg, track, courseCfg });

function blockedLanes(obstacles) {
  const blocked = new Set();
  for (let l = 0; l < track.lanes; l++) if (obstacles.some((o) => Math.abs(laneX(track, l) - o.x) < carCfg.size.widthM / 2 + o.halfW)) blocked.add(l);
  return blocked;
}

test('피할 곳 보장: 어느 차선에 있든 한 칸만 옮기면 피할 수 있고, 다음 줄까지 1.1초 이상 남는다', () => {
  const rows = new Map();
  for (const o of newGame().course.obstacles) rows.set(o.row, [...(rows.get(o.row) || []), o]);
  let prev = null;
  for (const row of rows.values()) {
    assert.ok(everyLaneHasEscape(blockedLanes(row), track.lanes), `${row[0].d0.toFixed(0)}m 줄에서 한 칸으로 못 피하는 차선이 있음`);
    const from = Math.min(...row.map((o) => o.d0));
    if (prev !== null) assert.ok((from - prev) / (carCfg.speed.topSpeedKmh / 3.6) >= 1.1, `${from.toFixed(0)}m 줄이 앞줄과 너무 가까움`);
    prev = Math.max(...row.map((o) => o.d0));
  }
});

test('도심 차량: 천천히 달려도 앞뒤 줄이 겹쳐 길을 막지 않는다', () => {
  const g = newGame();
  g.start();
  for (let i = 0; i < 40 / DT && g.car.distance < 900; i++) {
    g.car.speed = Math.min(g.car.speed, 30);
    g.collapseD = g.car.distance - 150;
    g.durability = 100;
    g.update(DT, { steer: 0, brake: false, boost: false });
    const cars = g.course.obstacles.filter((o) => o.type === 'traffic' && !o.gone && !o.hit);
    for (const a of cars) for (const b of cars) if (a.row !== b.row) assert.ok(Math.abs(a.d - b.d) > 60, `${a.d.toFixed(0)}m에서 두 줄이 ${Math.abs(a.d - b.d).toFixed(0)}m까지 붙음`);
  }
});

test('난이도: 가상 운전자가 부스터 없이 완주하는 비율', () => {
  const runs = 60;
  for (const [name, minRate] of [['능숙', 1], ['보통', 0.95], ['서툼', 0.8]]) {
    let done = 0;
    let hits = 0;
    const g = newGame();
    for (let seed = 1; seed <= runs; seed++) {
      const drive = createHumanDriver(g, track, seed, DRIVERS[name]);
      g.start();
      for (let i = 0; i < 200 / DT && g.phase === 'running'; i++) g.update(DT, drive());
      if (g.phase === 'finished') done++;
      hits += g.stats.hits;
    }
    console.log(`    ${name}: 완주 ${((done / runs) * 100).toFixed(0)}%, 판당 충돌 ${(hits / runs).toFixed(1)}회`);
    assert.ok(done / runs >= minRate, `${name} 완주율 ${((done / runs) * 100).toFixed(0)}%`);
  }
});
