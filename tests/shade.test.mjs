// 길 위 그림자(shade.js)의 셈: 높이별 반지름, 그림자가 눕는 방향과 길이
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { profileOf, shadowDir, shadowOutline } from '../src/shade.js';
import { DEFAULTS, LOOKS } from '../src/palettes.js';

const cfg = JSON.parse(readFileSync(new URL('../data/vfx.json', import.meta.url))).shade;
const track = JSON.parse(readFileSync(new URL('../data/track.json', import.meta.url)));
const geo = (pts) => ({ attributes: { position: { count: pts.length, getX: (i) => pts[i][0], getY: (i) => pts[i][1], getZ: (i) => pts[i][2] } } });

test('높이별 반지름: 줄기는 가늘고 잎은 넓다', () => {
  const p = profileOf([geo([[0.2, 0, 0], [0.2, 3, 0], [0, 6, 2], [1.5, 8, 0]])], 4);
  assert.equal(p.h, 8);
  assert.deepEqual(p.r.map((x) => +x.toFixed(2)), [0.2, 0.2, 0.16, 2]);
});

test('그림자는 해 반대쪽(뒤)으로 눕고, 길이와 옆으로 눕는 몫이 묶여 있다', () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    const s = look.sunDir || track.sunDirection;
    const n = Math.hypot(...s);
    const [kx, kd] = shadowDir(s.map((v) => v / n), cfg);
    assert.ok(kd < 0, `${name}: 해가 앞에 있으면 그림자는 뒤로`);
    assert.ok(kx * s[0] <= 0, `${name}: 해의 반대쪽 옆으로`);
    assert.ok(Math.hypot(kx, kd) <= cfg.lengthPerM + 1e-6, `${name}: 길이 상한`);
    assert.ok(Math.abs(kx) / Math.hypot(kx, kd) >= cfg.minSide - 1e-6, `${name}: 길 안쪽으로 들어온다`);
  }
});

test('윤곽: 위로 갈수록 밑동에서 멀어지고, 비탈에 선 것은 밑동부터 떨어져 있다', () => {
  const profile = { h: 6, r: [0.2, 0.2, 2, 1.5] };
  const flat = shadowOutline({ x: 9, d: 100, profile }, [-1, -2.8]);
  assert.deepEqual(flat[0], [8.8, 9.2, 100]);
  assert.ok(flat.every((row, i) => i === 0 || row[2] < flat[i - 1][2]));
  assert.equal(flat.at(-1)[2], 100 - 2.8 * 6);
  const high = shadowOutline({ x: 9, d: 100, y: 2, k: 0.5, profile }, [-1, -2.8]);
  assert.equal(high[0][2], 100 - 2.8 * 2);
  assert.equal(high.at(-1)[2], 100 - 2.8 * (2 + 3));
});

test('코스마다 그림자 세기가 0~1이고, 밤 코스는 끈다', () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    const shade = look.shade || DEFAULTS.shade;
    assert.equal(shade.length, 2);
    assert.ok(shade.every((v) => v >= 0 && v <= 1), name);
  }
  for (const night of ['neon', 'glacier', 'storm']) assert.deepEqual(LOOKS[night].shade, [0, 0]);
});
