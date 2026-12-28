// 코스 분위기 값: 풍경 입체감(relief)의 세기가 코스 12개 모두에서 알맞은 범위에 있다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, LOOKS } from '../src/palettes.js';

const courses = JSON.parse(readFileSync(new URL('../data/courses.json', import.meta.url))).courses;

test('코스 12개 모두 분위기 값이 있고, 입체감 세기가 범위 안이다', () => {
  for (const c of courses) {
    assert.ok(LOOKS[c.id], `${c.name}의 분위기 값이 없다`);
    const r = { ...DEFAULTS.relief, ...LOOKS[c.id].relief };
    assert.ok(r.bump >= 0 && r.bump <= 1.2, `${c.id} 굴곡 ${r.bump}`); // 이보다 세면 모래·눈밭이 거칠어 보인다
    assert.ok(r.rim >= 0 && r.rim <= 0.5, `${c.id} 테두리 빛 ${r.rim}`);
    assert.ok(r.leaf >= 0 && r.leaf <= 0.5, `${c.id} 잎 ${r.leaf}`); // 이보다 세면 잎이 형광색이 된다
    assert.ok(r.contact > 0.3 && r.contact <= 1, `${c.id} 밑동 ${r.contact}`); // 너무 어두우면 밑동이 검게 뭉친다
  }
});
