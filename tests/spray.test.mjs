// 물보라 알갱이는 차 뒤로 처져야 한다. 차 앞에 뜨면 길을 가리고, 물보라가 거꾸로 나는 것처럼 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSprayMotion, MAX_KEEP } from '../src/sprayMotion.js';

const DT = 1 / 60;
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const wheelsAt = (z) => [{ x: -0.8, z: z + 1.4, amount: 1, push: 0 }, { x: 0.8, z: z + 1.4, amount: 1, push: 0 }];
// 차 가운데(z)보다 aheadM 넘게 앞(-Z)에 있는 살아 있는 알갱이 수 (x가 lane 안인 것만)
function ahead(m, z, aheadM, lane = 3) {
  let n = 0;
  for (let i = 0; i < m.max; i++) if (m.age[i] < 1 && Math.abs(m.pos[i * 3]) < lane && m.pos[i * 3 + 2] < z - aheadM) n++;
  return n;
}
const live = (m) => m.age.reduce((n, a) => n + (a < 1 ? 1 : 0), 0);

test('물보라: 일정 속도에서는 알갱이가 차 앞으로 나가지 않는다', () => {
  const m = createSprayMotion(2000, rng(1));
  let z = 0;
  for (let f = 0; f < 240; f++) {
    z -= 70 * DT;
    m.emitFrom(DT, wheelsAt(z), 70, 0);
    m.step(DT, 70);
    assert.equal(ahead(m, z, 0), 0);
  }
  assert.ok(live(m) > 1000, `살아 있는 알갱이 ${live(m)}`);
});

test('물보라: 경쟁 차가 함께 내도 알갱이의 빠르기와 수명은 그대로다 (움직이기는 한 화면에 한 번)', () => {
  const m = createSprayMotion(2000, rng(2));
  let z = 0;
  for (let f = 0; f < 240; f++) {
    z -= 70 * DT;
    // 40m, 70m 앞의 경쟁 차 두 대 + 내 차
    m.emitFrom(DT, wheelsAt(z - 40), 72, 0, 0.15, 2.2);
    m.emitFrom(DT, wheelsAt(z - 70), 72, 0, 0.15, 2.2);
    m.emitFrom(DT, wheelsAt(z), 70, 0, 0.7);
    m.step(DT, 70);
    // 내 차 앞 0~30m에는 알갱이가 없다 (경쟁 차의 것은 40m 앞에서 뒤로 처져 오지만 수명 안에 30m를 못 온다)
    let mine = 0;
    for (let i = 0; i < m.max; i++) if (m.age[i] < 1 && m.pos[i * 3 + 2] < z && m.pos[i * 3 + 2] > z - 12) mine++;
    assert.equal(mine, 0, `${f}번째 화면: 내 차 바로 앞에 ${mine}개`);
  }
  assert.ok(live(m) > 1000, `살아 있는 알갱이 ${live(m)} (수명이 줄면 적어진다)`);
});

test('물보라: 크게 부딪혀 속도가 반으로 줄어도 알갱이가 차를 앞지르지 않는다', () => {
  const m = createSprayMotion(2000, rng(3));
  let z = 0;
  let v = 70;
  for (let f = 0; f < 240; f++) {
    if (f === 120) v *= 0.5;
    z -= v * DT;
    m.emitFrom(DT, wheelsAt(z), v, 0);
    m.step(DT, v);
    assert.equal(ahead(m, z, 0), 0, `${f}번째 화면`);
  }
});

test('물보라: 브레이크로 줄일 때도 앞지르지 않고, 알갱이는 차 속도의 정해진 비율보다 빠르지 않다', () => {
  const m = createSprayMotion(2000, rng(4));
  let z = 0;
  let v = 75;
  const prev = new Float32Array(m.pos);
  for (let f = 0; f < 180; f++) {
    v = Math.max(20, v - 30 * DT);
    z -= v * DT;
    m.emitFrom(DT, wheelsAt(z), v, 0);
    prev.set(m.pos);
    m.step(DT, v);
    for (let i = 0; i < m.max; i++) {
      if (m.age[i] >= 1) continue;
      const moved = (prev[i * 3 + 2] - m.pos[i * 3 + 2]) / DT; // 앞으로 간 빠르기
      assert.ok(moved <= v * MAX_KEEP + 1e-3, `알갱이 ${moved.toFixed(1)} m/s > 차 ${v.toFixed(1)} × ${MAX_KEEP}`);
    }
    assert.equal(ahead(m, z, 0), 0);
  }
});
