// 해상도 자동 조절: 가상 기기(해상도에 따라 빨라지는 기기, 30fps로 묶인 기기 등)로 확인한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAutoScale } from '../src/autoScale.js';

const quality = JSON.parse(readFileSync(new URL('../data/quality.json', import.meta.url)));
const low = quality.levels.low.auto;
// frameMs(배율, 시각) → 한 장 그리는 시간
function run(frameMs, sec, limits = low) {
  const a = createAutoScale(quality.autoScale);
  a.reset(limits);
  let changes = 0;
  for (let t = 0; t < sec; ) {
    const dt = Math.max(1000 / 60, frameMs(a.scale, t)) / 1000;
    if (a.update(dt) !== null) changes++;
    t += dt;
  }
  return { scale: a.scale, changes, fps: 1000 / Math.max(1000 / 60, frameMs(a.scale, sec)) };
}
const fill = (ms, fixed = 3) => (s) => fixed + ms * s * s; // 그리는 넓이에 비례하는 기기

test('빠른 기기는 해상도를 건드리지 않는다', () => {
  assert.deepEqual(run(fill(8), 60).changes, 0);
});
test('느린 기기는 해상도를 낮춰 30fps를 넘긴다', () => {
  const r = run(fill(42), 20);
  assert.ok(r.scale < 1 && r.fps >= 30, `${r.scale.toFixed(2)} → ${r.fps.toFixed(0)}fps`);
});
test('아주 느려도 하한보다 낮추지 않는다', () => {
  assert.ok(Math.abs(run(fill(200), 60).scale - low.min) < 1e-6);
});
test('30fps로 묶인 기기(저전력 모드)는 흐려지지 않는다', () => {
  const r = run(() => 1000 / 30, 60);
  assert.equal(r.scale, 1);
  assert.ok(r.changes <= 6, `${r.changes}번 바뀜`);
});
test('무거운 구간이 지나면 되돌리고, 오르내리기를 되풀이하지 않는다', () => {
  assert.ok(run((s, t) => (t < 15 ? 3 + 34 * s * s : 8), 90).scale > 0.99);
  const edge = run(fill(27), 180); // 한 칸 차이로 느려졌다 빨라졌다 하는 기기
  assert.ok(edge.changes <= 6, `${edge.changes}번 바뀜`);
});
test('화면을 껐다 켠 긴 틈은 느린 것으로 치지 않는다', () => {
  const a = createAutoScale(quality.autoScale);
  a.reset(low);
  for (let i = 0; i < 50; i++) assert.equal(a.update(3), null);
  assert.equal(a.scale, 1);
});
test('화질 단계는 높음·보통·낮음이고 모두 자동 조절 값을 가진다', () => {
  assert.deepEqual(Object.values(quality.levels).map((l) => l.label), ['높음', '보통', '낮음']);
  for (const l of Object.values(quality.levels)) assert.ok(l.auto.min >= 0.5 && l.auto.downFps >= 30 && l.auto.upFps > l.auto.downFps);
});
