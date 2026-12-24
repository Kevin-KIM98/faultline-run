// 배경 음악의 악보: 코스마다 곡이 있고, 음이 조에 맞고, 장면에 따라 악기가 달라진다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createScore, SCALES, STEPS } from '../src/musicScore.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const music = load('audio').music;
const courses = load('courses').courses;

test('코스 12개 모두 제 곡이 있고, 곡마다 빠르기나 조가 다르다', () => {
  for (const c of courses) assert.ok(music.songs[c.id], `${c.name}의 곡이 없다`);
  const kinds = new Set(Object.values(music.songs).map((s) => `${s.bpm}/${s.root}/${s.scale}/${s.prog}`));
  assert.equal(kinds.size, Object.keys(music.songs).length);
});

for (const [id, song] of Object.entries(music.songs)) {
  test(`${id}: 모든 음이 그 곡의 음계 안에 있고, 너무 낮거나 높지 않다`, () => {
    const score = createScore(song, music.form);
    assert.equal(score.total, music.form.length * song.prog.length * STEPS);
    const scale = SCALES[song.scale];
    const insts = new Set();
    for (let i = 0; i < score.total; i++) {
      for (const e of score.stepEvents(i, 'race')) {
        insts.add(e.inst);
        assert.ok(e.vel > 0 && e.vel <= 1.5);
        if (e.midi === undefined) continue;
        assert.ok(scale.includes((((e.midi - song.root) % 12) + 12) % 12), `${i}번째 칸 ${e.inst} ${e.midi}`);
        assert.ok(e.midi >= 28 && e.midi <= 88, `${e.inst} ${e.midi}`);
        assert.ok(e.dur > 0);
      }
    }
    assert.deepEqual([...insts].sort(), ['arp', 'bass', 'hat', 'kick', 'lead', 'pad', 'snare']);
  });
}

test('같은 칸은 늘 같은 음을 낸다 (한 바퀴 돌면 처음과 같다)', () => {
  const score = createScore(music.songs.city, music.form);
  for (const i of [0, 5, 77, 300]) {
    assert.deepEqual(score.stepEvents(i), score.stepEvents(i));
    assert.deepEqual(score.stepEvents(i), score.stepEvents(i + score.total));
  }
});

test('주행: 킥은 네 박마다, 스네어는 둘째·넷째 박 / 쉬는 대목(C)에는 킥이 없다', () => {
  const score = createScore(music.songs.city, music.form);
  const has = (i, inst) => score.stepEvents(i, 'race').some((e) => e.inst === inst);
  for (let s = 0; s < STEPS; s++) {
    assert.equal(has(s, 'kick'), s % 4 === 0);
    if (s === 4 || s === 12) assert.ok(has(s, 'snare'));
  }
  const phrase = music.songs.city.prog.length * STEPS;
  const c = music.form.indexOf('C') * phrase;
  for (let i = c; i < c + phrase; i++) assert.ok(!has(i, 'kick'));
  // 가락은 B 대목에만
  const a = music.form.indexOf('A') * phrase;
  for (let i = a; i < a + phrase; i++) assert.ok(!has(i, 'lead'));
});

test('시작·결과 화면은 북과 가락 없이, 실패하면 화음만', () => {
  const score = createScore(music.songs.neon, music.form);
  const calm = new Set();
  const fail = new Set();
  for (let i = 0; i < score.total; i++) {
    for (const e of score.stepEvents(i, 'calm')) calm.add(e.inst);
    for (const e of score.stepEvents(i, 'fail')) fail.add(e.inst);
  }
  assert.deepEqual([...calm].sort(), ['arp', 'bass', 'pad']);
  assert.deepEqual([...fail], ['pad']);
});
