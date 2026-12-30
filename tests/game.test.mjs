// 실행: node --test tests/*.test.mjs
// 기획서 6~8장(붕괴 추격, 충돌, 점프, 승패)이 실제 규칙과 맞는지, 코스를 끝까지 달릴 수 있는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, createBot } from '../src/game.js';
import { KMH } from '../src/carPhysics.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const carCfg = load('car');
const track = load('track');
const courseCfg = load('course');
const DT = 1 / 120;
const idle = { steer: 0, brake: false, boost: false };
const newGame = (patch) => createGame({ carCfg, track, courseCfg: patch ? { ...courseCfg, ...patch } : courseCfg });
const noObstacles = { obstacles: {} };

function runBot(game, botOptions, maxSec = 200) {
  const bot = createBot(game, track, botOptions);
  game.start();
  let maxKmh = 0;
  for (let i = 0; i < maxSec / DT && game.phase === 'running'; i++) {
    game.update(DT, bot());
    maxKmh = Math.max(maxKmh, game.car.speedKmh);
  }
  return maxKmh;
}

test('코스: 총 4,200m, 6개 구간이 빈틈없이 이어진다', () => {
  assert.equal(courseCfg.lengthM, 4200);
  assert.equal(courseCfg.sections.length, 6);
  courseCfg.sections.forEach((s, i) => {
    assert.equal(s.startM, i === 0 ? 0 : courseCfg.sections[i - 1].endM);
  });
  assert.equal(courseCfg.sections[5].endM, 4200);
});

test('장애물 배치: 어느 줄도 모든 차선을 막지 않고, 점프 전후와 터널은 비어 있다', () => {
  const g = newGame();
  const j = g.course.jump;
  const rows = new Map();
  for (const o of g.course.obstacles) {
    assert.ok(!(o.d0 > j.lip - 100 && o.d0 < j.landingEnd), `점프 구간에 장애물: ${o.type} @${o.d0.toFixed(0)}`);
    assert.ok(o.d0 < courseCfg.sections[5].startM, '터널 안에 장애물');
    assert.ok(Math.abs(o.x) + o.halfW <= (track.lanes * track.laneWidthM) / 2 + 0.01, '도로 밖 장애물');
    const key = Math.round(o.d0 / 12);
    rows.set(key, (rows.get(key) || 0) + o.halfW * 2);
  }
  const roadW = track.lanes * track.laneWidthM;
  for (const [k, w] of rows) assert.ok(w <= roadW - track.laneWidthM + 0.01, `${k * 12}m 부근이 꽉 막힘`);
  const types = new Set(g.course.obstacles.map((o) => o.type));
  for (const t of ['traffic', 'debris_small', 'debris_big', 'falling', 'blast', 'hole']) assert.ok(types.has(t), `${t} 없음`);
});

test('붕괴선: 120m 뒤에서 출발, 간격에 따라 166 / 187 / 155km/h', () => {
  const g = newGame(noObstacles);
  g.start();
  assert.equal(g.gap, 120);
  g.update(DT, idle);
  assert.equal(g.collapseKmh, 166);
  g.car.distance = g.collapseD + 250;
  g.update(DT, idle);
  assert.equal(g.collapseKmh, 187);
  g.car.distance = g.collapseD + 30;
  g.update(DT, idle);
  assert.equal(g.collapseKmh, 155);
});

test('붕괴선에 닿으면 실패 (계속 브레이크만 밟는 경우)', () => {
  const g = newGame(noObstacles);
  g.start();
  for (let i = 0; i < 60 / DT && g.phase === 'running'; i++) g.update(DT, { steer: 0, brake: true, boost: false });
  assert.equal(g.phase, 'failed');
  assert.equal(g.failReason, 'caught');
});

test('충돌: 작은 잔해 -15%·-8, 큰 장애물 정면 -50%·-20, 스치면 작은 충돌', () => {
  for (const [type, dx, loss, damage] of [
    ['debris_small', 0, 0.15, 8],
    ['debris_big', 0, 0.5, 20],
    ['debris_big', 2.1, 0.15, 8], // 겹침 0.4m → 작은 충돌
    ['debris_big', 2.3, 0, 0], // 겹침 0.2m → 봐준다
  ]) {
    const g = newGame(noObstacles);
    g.start();
    g.car.speed = 200 * KMH;
    g.car.distance = 500;
    g.collapseD = 380;
    const shape = courseCfg.shapes[type];
    g.course.obstacles.push({ id: 999, type, cls: shape.cls, d: 502, d0: 502, x: dx, y: 0, halfW: shape.halfW, halfL: shape.halfL, state: 'idle', timer: 0, hit: false, passed: false, gone: false });
    const before = g.car.speed;
    g.update(DT, idle);
    g.update(DT, idle);
    assert.ok(Math.abs(g.car.speed / before - (1 - loss)) < 0.02, `${type} 속도 ${(g.car.speed / before).toFixed(2)}`);
    assert.equal(g.durability, 100 - damage);
  }
});

test('내구도가 0이 되면 실패', () => {
  const g = newGame(noObstacles);
  g.start();
  g.car.distance = 500;
  g.collapseD = 380;
  g.durability = 15;
  const shape = courseCfg.shapes.debris_big;
  g.course.obstacles.push({ id: 999, type: 'debris_big', cls: 'big', d: 503, d0: 503, x: 0, y: 0, halfW: shape.halfW, halfL: shape.halfL, state: 'idle', timer: 0, hit: false, passed: false, gone: false });
  g.update(DT, idle);
  assert.equal(g.phase, 'failed');
  assert.equal(g.failReason, 'wrecked');
});

test('아슬아슬하게 피하면 부스터가 정해진 만큼 더 찬다', () => {
  const g = newGame(noObstacles);
  g.start();
  g.car.speed = 250 * KMH;
  g.car.distance = 500;
  g.collapseD = 380;
  const shape = courseCfg.shapes.debris_big;
  // 차 반폭 1.0 + 장애물 반폭 1.5 + 틈 0.5m
  g.course.obstacles.push({ id: 999, type: 'debris_big', cls: 'big', d: 510, d0: 510, x: 3.0, y: 0, halfW: shape.halfW, halfL: shape.halfL, state: 'idle', timer: 0, hit: false, passed: false, gone: false });
  const before = g.car.boostPct;
  for (let i = 0; i < 60; i++) g.update(DT, idle);
  assert.equal(g.durability, 100);
  // 그동안(0.5초) 저절로 찬 양은 뺀다
  assert.ok(Math.abs(g.car.boostPct - before - carCfg.boost.nearMissChargePct - carCfg.boost.passiveChargePctPerSec * 60 * DT) < 0.01, `충전 ${g.car.boostPct - before}`);
});

test('폭발: 예고 1.2초 뒤 터지고, 그 차선에 그대로 있으면 큰 피해 / 비키면 무사', () => {
  for (const [dodge, expectDamage] of [[false, 20], [true, 0]]) {
    const g = newGame(noObstacles);
    g.start();
    g.car.speed = 260 * KMH;
    g.car.distance = 1900;
    g.collapseD = 1780;
    g.course.obstacles.push({ id: 999, type: 'blast', cls: 'big', d: 2100, d0: 2100, x: 0, y: 0, halfW: 3.35, halfL: 7, state: 'idle', timer: 0, hit: false, passed: false, gone: false });
    let warnAt = null;
    let blastAt = null;
    for (let i = 0; i < 6 / DT; i++) {
      g.update(DT, { steer: dodge && warnAt !== null ? 1 : 0, brake: false, boost: false });
      for (const e of g.drainEvents()) {
        if (e.type === 'blastWarn') warnAt = g.time;
        if (e.type === 'blast') blastAt = g.time;
      }
    }
    assert.ok(Math.abs(blastAt - warnAt - courseCfg.explosion.warnSec) < 0.02, `예고 → 폭발 ${(blastAt - warnAt).toFixed(2)}초`);
    assert.equal(100 - g.durability, expectDamage, dodge ? '비켰는데 맞음' : '그대로 갔는데 안 맞음');
  }
});

test('점프: 220km/h 이상이면 넘고, 속도가 모자라면 추락. 320km/h 착지 거리는 직선 구간 안', () => {
  const tryJump = (kmh) => {
    const g = newGame(noObstacles);
    g.start();
    g.car.distance = g.course.jump.rampStart - 5;
    g.collapseD = g.car.distance - 150;
    g.car.speed = kmh * KMH;
    g.car.boostPct = 0;
    // 속도를 그대로 유지한 채 넘어가는지 본다
    for (let i = 0; i < 8 / DT && g.phase === 'running' && g.car.distance < g.course.jump.landingEnd; i++) {
      g.car.speed = kmh * KMH;
      g.update(DT, idle);
    }
    return g;
  };
  const ok = tryJump(220);
  assert.equal(ok.phase, 'running');
  assert.ok(ok.stats.jumpDistance >= 60, `220km/h 점프 ${ok.stats.jumpDistance.toFixed(1)}m`);
  const slow = tryJump(170);
  assert.equal(slow.failReason, 'fall');
  const fast = tryJump(320);
  assert.equal(fast.phase, 'running');
  assert.ok(fast.stats.jumpDistance > 130 && fast.stats.jumpDistance < 60 + courseCfg.jump.landingStraightM, `320km/h 점프 ${fast.stats.jumpDistance.toFixed(1)}m`);
  // 실제로 넘을 수 있는 최저 속도는 안내 속도(220)보다 조금 낮아야 한다 (안내를 지키면 반드시 안전)
  let threshold = 0;
  for (let kmh = 170; kmh <= 220; kmh += 2) {
    if (tryJump(kmh).phase === 'running') {
      threshold = kmh;
      break;
    }
  }
  assert.ok(threshold >= 190 && threshold <= 220, `넘는 최저 속도 ${threshold}km/h`);
  console.log(`    점프 최저 성공 속도 ≈ ${threshold}km/h, 220km/h → ${ok.stats.jumpDistance.toFixed(0)}m, 320km/h → ${fast.stats.jumpDistance.toFixed(0)}m`);
});

test('커브: 조향하지 않으면 바깥으로 밀린다', () => {
  const g = newGame(noObstacles);
  g.start();
  const c = courseCfg.curves[0];
  g.car.distance = c.startM + 100;
  g.collapseD = g.car.distance - 150;
  g.car.speed = 280 * KMH;
  for (let i = 0; i < 1 / DT; i++) g.update(DT, idle);
  assert.ok(g.car.x * c.dir < -1.5, `1초 뒤 x = ${g.car.x.toFixed(2)}`);
});

test('자동 운전으로 처음부터 끝까지 완주할 수 있다', () => {
  const g = newGame();
  const maxKmh = runBot(g);
  assert.equal(g.phase, 'finished', `실패: ${g.failReason} @${g.car.distance.toFixed(0)}m`);
  assert.ok(g.stats.jumpDistance >= 60);
  assert.ok(g.stars >= 1);
  console.log(`    완주 ${g.time.toFixed(1)}초, 내구도 ${g.durability}, 별 ${g.stars}, 충돌 ${g.stats.hits}회, 아슬아슬 ${g.stats.nearMisses}회, 최고 ${maxKmh.toFixed(0)}km/h, 붕괴 간격 ${g.gap.toFixed(0)}m`);
});

test('반응이 늦고 부스터를 안 쓰는 자동 운전도 완주한다 (코스가 지나치게 어렵지 않은지)', () => {
  const g = newGame();
  runBot(g, { reactionM: 60, useBoost: false });
  console.log(`    ${g.phase === 'finished' ? '완주' : '실패(' + g.failReason + ' @' + g.car.distance.toFixed(0) + 'm)'} ${g.time.toFixed(1)}초, 내구도 ${g.durability}, 충돌 ${g.stats.hits}회`);
  assert.equal(g.phase, 'finished', `실패: ${g.failReason} @${g.car.distance.toFixed(0)}m`);
});

test('별점: 도착 ★ / 62초 이내 ★★ / 60초 이내 + 내구도 85 이상 ★★★', () => {
  const finish = (time, durability) => {
    const g = newGame(noObstacles);
    g.start();
    g.car.distance = 4199;
    g.car.speed = 250 * KMH;
    g.collapseD = 4000;
    g.time = time;
    g.durability = durability;
    for (let i = 0; i < 30 && g.phase === 'running'; i++) g.update(DT, idle);
    assert.equal(g.phase, 'finished');
    return g.stars;
  };
  assert.equal(finish(100, 100), 1);
  assert.equal(finish(61.5, 100), 2);
  assert.equal(finish(58, 60), 2);
  assert.equal(finish(59, 85), 3);
});

test('이어 하기: 4구간 이후 실패하면 4구간 직전부터, 기록 없음 표시', () => {
  const g = newGame(noObstacles);
  g.start();
  g.car.distance = courseCfg.checkpoint.atM - 1;
  g.car.speed = 250 * KMH;
  g.collapseD = g.car.distance - 150;
  for (let i = 0; i < 20; i++) g.update(DT, idle);
  assert.ok(g.checkpoint);
  // 4구간 전에 실패하면 이어 하기 불가
  g.fail('caught');
  assert.equal(g.canContinue, false);
  g.phase = 'running';
  g.car.distance = 2700;
  g.fail('fall');
  assert.equal(g.canContinue, true);
  assert.equal(g.continueFromCheckpoint(), true);
  assert.equal(g.phase, 'running');
  assert.equal(g.continued, true);
  assert.equal(g.car.distance, courseCfg.checkpoint.atM);
  assert.equal(g.gap, courseCfg.collapse.startGapM);
  // 이어 한 지점에서 출발해도 점프를 넘을 수 있어야 한다
  const bot = createBot(g, track);
  for (let i = 0; i < 120 / DT && g.phase === 'running'; i++) g.update(DT, bot());
  assert.equal(g.phase, 'finished', `이어 하기 후 실패: ${g.failReason} @${g.car.distance.toFixed(0)}m`);
});

function meet(type, { boosting, kmh = 280 }) {
  const g = newGame(noObstacles);
  g.start();
  g.car.speed = kmh * KMH;
  g.car.distance = 500;
  g.collapseD = 380;
  if (boosting) {
    g.car.boostPct = 100;
    g.car.boosting = true;
  }
  const shape = courseCfg.shapes[type];
  const state = type === 'blast' ? 'blast' : type === 'falling' ? 'landed' : 'idle';
  g.course.obstacles.push({ id: 999, type, cls: shape.cls, d: 512, d0: 512, x: 0, y: 0, halfW: shape.halfW || 3, halfL: shape.halfL, state, timer: 0, hit: false, passed: false, gone: false });
  const before = g.car.speed;
  for (let i = 0; i < 40; i++) g.update(DT, idle);
  return { g, o: g.course.obstacles.at(-1), before };
}

test('부스터 무적: 차량·잔해는 부수고, 균열·구덩이·폭발은 피해 없이 지나간다', () => {
  for (const type of Object.keys(courseCfg.shapes)) {
    const { g, o, before } = meet(type, { boosting: true });
    assert.equal(g.durability, 100, `${type} 내구도`);
    assert.ok(g.car.speed >= before, `${type} 속도가 줄었다`);
    assert.equal(g.stats.hits, 0, type);
    const breakable = ['traffic', 'debris_small', 'debris_big', 'falling', 'log'].includes(type);
    assert.equal(o.gone, breakable, `${type} 파괴 여부`);
    assert.equal(g.stats.smashed, breakable ? 1 : 0, type);
    // 부스터가 없으면 똑같은 상황에서 다친다
    assert.ok(meet(type, { boosting: false }).g.durability < 100, `${type} 부스터 없이도 무사`);
  }
});

test('부스터 무적은 꺼진 뒤 0.4초까지만 이어진다', () => {
  const g = newGame(noObstacles);
  g.start();
  g.car.distance = 500;
  g.collapseD = 300;
  g.car.speed = 280 * KMH;
  g.car.boostPct = 1;
  g.car.boosting = true;
  let after = 0;
  for (let i = 0; i < 240; i++) {
    g.update(DT, idle);
    if (!g.car.boosting && g.invincible) after += DT;
  }
  assert.equal(g.invincible, false);
  assert.ok(Math.abs(after - courseCfg.collision.boostGraceSec) < 0.03, `${after.toFixed(2)}초`);
});

test('부스터 중이라도 붕괴에 잡히거나 추락하면 실패', () => {
  const g = newGame(noObstacles);
  g.start();
  g.car.distance = 500;
  g.collapseD = 499;
  g.car.boostPct = 100;
  g.car.boosting = true;
  g.update(DT, idle);
  assert.equal(g.failReason, 'caught');
  const f = newGame(noObstacles);
  f.start();
  f.car.distance = f.course.jump.lip - 1;
  f.collapseD = f.car.distance - 150;
  f.car.speed = 120 * KMH;
  f.car.boostPct = 100;
  f.car.boosting = true;
  for (let i = 0; i < 6 / DT && f.phase === 'running'; i++) f.update(DT, idle);
  assert.equal(f.failReason, 'fall');
});
