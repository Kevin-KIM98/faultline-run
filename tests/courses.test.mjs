// 코스 목록 자체의 규칙. 코스마다의 완주 검사는 courses1~4.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCourseConfig } from '../src/courses.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const [baseCourse, list] = ['course', 'courses'].map(load);

test('코스 목록: id·이름이 겹치지 않고, 코스 1은 공통 규칙 그대로다', () => {
  assert.equal(new Set(list.courses.map((c) => c.id)).size, list.courses.length);
  assert.equal(new Set(list.courses.map((c) => c.name)).size, list.courses.length);
  const first = list.courses.find((c) => c.id === list.default);
  assert.deepEqual(buildCourseConfig(baseCourse, first), { ...baseCourse, id: first.id });
  assert.throws(() => buildCourseConfig(baseCourse, { id: 'x', rules: { lenghtM: 1 } }));
});
