// 소리와 엔진 회전수 검증. 실행: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCar } from '../src/carPhysics.js';
import { createEngine } from '../src/engine.js';
import { makeSounds, makeImpulse } from '../src/synth.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const [carCfg, track, audio] = ['car', 'track', 'audio'].map(load);
const RATE = 32000;
const sounds = makeSounds(RATE, audio.engine.loopRpm);

test('파형: 비어 있거나 깨진 소리가 없고, 크기가 1을 넘지 않는다', () => {
  for (const [name, d] of Object.entries(sounds)) {
    let peak = 0;
    let sum = 0;
    for (const v of d) {
      assert.ok(Number.isFinite(v), `${name}에 잘못된 값`);
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    assert.ok(peak > 0.4 && peak <= 1, `${name} 최대 크기 ${peak.toFixed(2)}`);
    assert.ok(Math.sqrt(sum / d.length) > 0.02, `${name} 너무 작음`);
  }
  assert.ok(makeImpulse(RATE, 1.6, 1).every(Number.isFinite));
});

test('data/audio.json에 적힌 소리가 모두 만들어진다', () => {
  for (const name of Object.keys(audio.shots)) assert.ok(sounds[name], `${name} 없음`);
});

test('이어지는 소리: 끝과 처음이 튀지 않는다', () => {
  for (const name of ['engineLow', 'engineHigh', 'rumble']) {
    const d = sounds[name];
    let step = 0;
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, `${name} 이음매`);
  }
});

test('엔진: 가속하면 6번 변속하고, 변속마다 회전수가 떨어지며, 한계를 넘지 않는다', () => {
  const car = createCar(carCfg, track);
  const eng = createEngine(car, audio.engine);
  eng.reset();
  assert.ok(Math.abs(eng.rpm - audio.engine.idleRpm) < 1);
  let ups = 0;
  let watch = 0; // 변속 뒤 지켜볼 프레임 수
  let before = 0;
  let after = Infinity;
  for (let i = 0; i < 60 * 25; i++) {
    car.update(1 / 60, { steer: 0, brake: false, boost: false });
    const r = eng.rpm;
    const s = eng.update(1 / 60);
    if (s === 1) {
      ups++;
      before = r;
      after = Infinity;
      watch = 20;
    }
    if (watch > 0 && --watch >= 0) {
      after = Math.min(after, eng.rpm);
      if (watch === 0) assert.ok(after < before * 0.93, `변속 후 ${before.toFixed(0)} → ${after.toFixed(0)}`);
    }
    assert.ok(eng.rpm <= audio.engine.redlineRpm && eng.rpm > 900);
  }
  assert.equal(ups, 6);
});

test('엔진: 브레이크를 밟으면 힘이 빠지고 기어가 내려간다', () => {
  const car = createCar(carCfg, track);
  const eng = createEngine(car, audio.engine);
  car.speed = 280 / 3.6;
  eng.reset();
  let downs = 0;
  for (let i = 0; i < 60 * 3; i++) {
    car.update(1 / 60, { steer: 0, brake: true, boost: false });
    if (eng.update(1 / 60) === -1) downs++;
  }
  assert.ok(downs >= 4, `${downs}번`);
  assert.ok(eng.load < 0.05);
});
