// 연출이 게임을 방해하지 않는가. 실행: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../src/game.js';
import { createDirector } from '../src/director.js';
import { planRuins, leanAt } from '../src/ruins.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const [carCfg, track, courseCfg, vfx, quality] = ['car', 'track', 'course', 'vfx', 'quality'].map(load);
const STEP = 1 / 120;

// 점프대 바로 앞에서 출발해, 화면 한 프레임(1/fps초)씩 진행한다
function jumpRun(kmh, fps) {
  const g = createGame({ carCfg, track, courseCfg: { ...courseCfg, obstacles: {} } });
  const dir = createDirector(vfx.cine, g.course.jump, courseCfg.jump.gravityMs2);
  g.start();
  g.car.speed = kmh / 3.6;
  g.car.distance = g.course.jump.lip - 5;
  g.collapseD = g.car.distance - 300;
  let cineSec = 0;
  let cineEndD = null;
  let landed = false;
  let acc = 0;
  for (let i = 0; i < fps * 8 && !landed && g.phase === 'running'; i++) {
    dir.update(1 / fps);
    if (dir.shot) cineSec += 1 / fps;
    else if (cineSec > 0 && cineEndD === null) cineEndD = g.car.distance;
    acc += dir.timeScale / fps;
    while (acc >= STEP) {
      g.car.speed = kmh / 3.6;
      g.update(STEP, { steer: 0, brake: false, boost: false });
      acc -= STEP;
    }
    for (const e of g.drainEvents()) {
      dir.onEvent(e, g.car.speed);
      if (e.type === 'land') landed = true;
    }
  }
  return { cineSec, landed, spareSec: cineEndD === null ? 0 : (g.car.distance - cineEndD) / (kmh / 3.6), phase: g.phase };
}

test('점프 연출: 0.8초 동안만, 착지 0.4초 이상 전에 추격 카메라로 돌아온다', () => {
  for (const fps of [60, 25]) {
    for (const kmh of [200, 220, 290, 320]) {
      const r = jumpRun(kmh, fps);
      assert.ok(r.landed, `${kmh}km/h 착지 실패`);
      assert.ok(Math.abs(r.cineSec - 0.8) <= 1.5 / fps, `${kmh}km/h ${fps}fps 연출 ${r.cineSec.toFixed(2)}초`);
      assert.ok(r.spareSec >= 0.4, `${kmh}km/h ${fps}fps 착지까지 ${r.spareSec.toFixed(2)}초`);
    }
  }
});

test('추락할 점프에는 연출이 나오지 않는다', () => {
  const r = jumpRun(150, 60);
  assert.equal(r.landed, false);
  assert.equal(r.cineSec, 0);
});

test('기울어지는 건물: 차 높이와 맞은편 건물을 침범하지 않고, 세 구간 모두에 있다', () => {
  const face = (track.lanes * track.laneWidthM) / 2 + track.sidewalkWidthM;
  const front = [];
  for (const side of [-1, 1]) for (let i = 0; i < 12; i++) front.push({ i: front.length, side, d: 12 + i * 25, depth: 20, w: 22, h: [18, 30, 52, 140][i % 4] });
  const ruins = [...planRuins(vfx.ruins, front, track.loopLengthM, 2900).values()];
  for (const z of vfx.ruins.zones) assert.ok(ruins.some((r) => r.d >= z.fromM && r.d < z.toM), `${z.fromM}m 구간에 없음`);
  for (const r of ruins) {
    assert.ok(r.h * Math.sin(r.angle) < face, '양쪽 건물이 길 가운데서 부딪힘');
    // 높이 4m(차와 카메라가 지나는 높이)에서 도로 안쪽으로 들어오지 않는다
    assert.ok(face - 4 * Math.tan(r.angle) > (track.lanes * track.laneWidthM) / 2, '차가 지나는 공간을 침범');
    assert.equal(leanAt(r, r.d - 600), 0);
    assert.ok(leanAt(r, r.d - 30) > 0.9);
  }
});

test('입자 상한: 물보라 + 연기가 높음 4,000개, 낮음 600개를 넘지 않는다', () => {
  assert.ok(quality.levels.high.sprayMax + quality.levels.high.smokeMax <= 4000);
  assert.ok(quality.levels.low.sprayMax + quality.levels.low.smokeMax <= 600);
});
