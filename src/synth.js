// 소리 파형을 숫자로 만든다 (음원 파일 없음, 브라우저 기능 없음 → node 테스트).
import { mulberry32 } from './rng.js';

const TAU = Math.PI * 2;
function buffer(sec, rate, fn, seed = 1) {
  const n = Math.floor(sec * rate);
  const out = new Float32Array(n);
  const rnd = mulberry32(seed);
  const noise = () => rnd() * 2 - 1;
  for (let i = 0; i < n; i++) out[i] = fn(i / rate, noise);
  return out;
}
// 저역·대역 통과 (한 표본씩)
const onePole = (hz, rate) => {
  let y = 0;
  let k = 1 - Math.exp((-TAU * hz) / rate);
  const f = (x) => (y += (x - y) * k);
  f.hz = (h) => (k = 1 - Math.exp((-TAU * h) / rate));
  return f;
};
const resonator = (hz, q, rate) => {
  const w = (TAU * hz) / rate;
  const r = Math.exp(-w / (2 * q));
  const a = 2 * r * Math.cos(w);
  const b = -r * r;
  const g = (1 - r * r) * 0.5;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = g * x + a * y1 + b * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
};
function finish(data, rate, { peak = 0.9, drive = 1, fade = 0.02, loop = false } = {}) {
  let mean = 0;
  for (const v of data) mean += v;
  mean /= data.length;
  let max = 1e-6;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs((data[i] -= mean)));
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh((data[i] / max) * drive) / Math.tanh(drive) * peak;
  if (!loop) {
    const f = Math.floor(fade * rate);
    for (let i = 0; i < f; i++) data[data.length - 1 - i] *= i / f;
    for (let i = 0; i < 24; i++) data[i] *= i / 24;
  }
  return data;
}
// 끝과 처음을 겹쳐 이음매 없는 반복음을 만든다
function seamless(data, overlap) {
  const n = data.length - overlap;
  const out = data.slice(0, n);
  for (let i = 0; i < overlap; i++) {
    const t = i / overlap;
    out[i] = data[i] * Math.sqrt(t) + data[n + i] * Math.sqrt(1 - t);
  }
  return out;
}

// 8기통: 한 바퀴 반복(2회전)에 8번 터진다. 기통마다 세기와 때가 조금씩 달라 으르렁거린다.
function engineLoop(rate, rpm, bright) {
  const cycles = 14;
  const cycle = Math.round((120 / rpm) * rate);
  const n = cycle * cycles;
  const out = new Float32Array(n);
  const rnd = mulberry32(bright ? 21 : 11);
  const cyl = Array.from({ length: 8 }, (_, i) => ({ g: 0.78 + rnd() * 0.44 + (i % 2 ? 0.12 : 0), t: (rnd() - 0.5) * 0.05 }));
  const tail = Math.floor(cycle * 0.5);
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 8; k++) {
      const at = Math.floor((c + (k + cyl[k].t) / 8) * cycle + n) % n;
      const g = cyl[k].g * (0.92 + rnd() * 0.16);
      for (let i = 0; i < tail; i++) {
        const t = i / cycle;
        const body = Math.sin(TAU * t * 8 * 1.02) * Math.exp(-t * 17) + 0.55 * Math.sin(TAU * t * 21) * Math.exp(-t * 30);
        const snap = (rnd() * 2 - 1) * Math.exp(-t * 60) * 0.5 + Math.sin(TAU * t * 47) * Math.exp(-t * 38) * 0.5;
        out[(at + i) % n] += g * (bright ? body * 0.25 + snap : body + snap * 0.12);
      }
    }
  }
  return finish(out, rate, { peak: 0.85, drive: bright ? 1.4 : 2.0, loop: true });
}

// 이름 → 파형. rate는 만드는 표본 수(초당)
export function makeSounds(rate, loopRpm) {
  const s = {};
  // ── 이어지는 소리
  s.engineLow = engineLoop(rate, loopRpm, false);
  s.engineHigh = engineLoop(rate, loopRpm, true);
  s.noise = finish(seamless(buffer(2.2, rate, (t, n) => n(), 31), Math.floor(rate * 0.2)), rate, { loop: true });
  {
    const a = onePole(120, rate);
    const b = onePole(480, rate);
    let grain = 0;
    s.rumble = finish(
      seamless(
        buffer(3.4, rate, (t, n) => {
          if (n() > 0.9993) grain = 0.6 + Math.abs(n()) * 0.8; // 돌이 부딪히는 소리
          grain *= 0.9994;
          return a(n()) * 5 * (0.75 + 0.25 * Math.sin(TAU * t * 0.9)) + b(n()) * grain * 2.4;
        }, 41),
        Math.floor(rate * 0.4),
      ),
      rate,
      { loop: true, drive: 1.5 },
    );
  }
  // ── 한 번 나는 소리
  {
    const lp = onePole(2000, rate);
    s.shift = finish(buffer(0.16, rate, (t, n) => lp(n()) * Math.exp(-t * 55) + Math.sin(TAU * 95 * t) * Math.exp(-t * 34) * 1.2, 51), rate);
  }
  {
    const lp = onePole(300, rate);
    s.boost = finish(
      buffer(1.1, rate, (t, n) => {
        lp.hz(300 + 5200 * Math.min(1, t * 5) * Math.exp(-t * 1.6));
        return lp(n()) * Math.min(1, t * 24) * Math.exp(-t * 2.4) * 2 + Math.sin(TAU * (58 * t + 14 * t * t)) * Math.exp(-t * 4) * 0.9;
      }, 61),
      rate,
      { drive: 1.6 },
    );
  }
  {
    const bp = onePole(900, rate);
    const lo = onePole(260, rate);
    s.nearMiss = finish(
      buffer(0.55, rate, (t, n) => {
        const e = Math.exp(-(((t - 0.2) / 0.1) ** 2));
        bp.hz(2600 - 3200 * t); // 지나가며 낮아진다
        const x = bp(n());
        return (x - lo(x)) * e;
      }, 71),
      rate,
    );
  }
  const crash = (sec, seed, modes, glass) => {
    const lp = onePole(4200, rate);
    const ring = modes.map(([hz, q, g]) => [resonator(hz, q, rate), g]);
    return finish(
      buffer(sec, rate, (t, n) => {
        const x = n();
        const hit = x * Math.exp(-t * 24);
        let y = lp(x) * Math.exp(-t * 9) * 0.8 + Math.sin(TAU * (78 - 60 * Math.min(t, 0.4)) * t) * Math.exp(-t * 13) * 1.5;
        for (const [r, g] of ring) y += r(hit) * g;
        if (glass && t > 0.05 && n() > 0.997) y += n() * 1.4 * Math.exp(-t * 4);
        return y;
      }, seed),
      rate,
      { drive: 2 },
    );
  };
  s.smash = crash(0.9, 81, [[420, 26, 16], [960, 34, 14], [1730, 40, 11]], true);
  s.hit = crash(0.7, 91, [[210, 16, 20], [560, 22, 13]], false);
  {
    const lp = onePole(3000, rate);
    const deep = onePole(120, rate);
    s.explosion = finish(
      buffer(2.4, rate, (t, n) => {
        lp.hz(180 + 5200 * Math.exp(-t * 5));
        const crackle = n() > 0.9985 ? n() * 3 * Math.exp(-t * 2.2) : 0;
        return lp(n() + crackle) * Math.exp(-t * 2.3) * 1.5 + deep(n()) * 4 * Math.exp(-t * 1.6) + Math.sin(TAU * (34 * t + 9 * (1 - Math.exp(-t * 8)))) * Math.exp(-t * 3.2) * 1.4;
      }, 101),
      rate,
      { drive: 2.4, fade: 0.3 },
    );
  }
  const rocks = (sec, seed, density) => {
    const lp = onePole(900, rate);
    let v = 0;
    return finish(
      buffer(sec, rate, (t, n) => {
        if (Math.abs(n()) < density * Math.exp(-t * 2.4)) v += 0.4 + Math.abs(n());
        v *= 0.9965;
        return lp(n()) * (v + Math.exp(-t * 11) * 1.6) + Math.sin(TAU * 52 * t) * Math.exp(-t * 9) * 1.1;
      }, seed),
      rate,
      { drive: 1.7, fade: 0.2 },
    );
  };
  s.debris = rocks(1.2, 111, 0.0035);
  s.crumble = rocks(2.0, 121, 0.006);
  s.warn = finish(buffer(0.34, rate, (t) => (t % 0.17 < 0.1 ? Math.sin(TAU * 880 * t) + 0.35 * Math.sin(TAU * 1760 * t) : 0) * Math.min(1, (t % 0.17) * 200) * Math.min(1, Math.max(0, 0.1 - (t % 0.17)) * 200)), rate, { peak: 0.7 });
  {
    const lp = onePole(500, rate);
    s.takeoff = finish(
      buffer(1.3, rate, (t, n) => {
        lp.hz(300 + 1400 * Math.sin(Math.min(1, t / 1.3) * Math.PI));
        return lp(n()) * Math.sin(Math.min(1, t / 1.3) * Math.PI);
      }, 131),
      rate,
    );
  }
  {
    const lp = onePole(5200, rate);
    s.land = finish(buffer(1.0, rate, (t, n) => lp(n()) * (Math.exp(-t * 5) - Math.exp(-t * 60)) * 0.8 + Math.sin(TAU * (64 - 40 * Math.min(t, 0.5)) * t) * Math.exp(-t * 11) * 1.8, 141), rate, { drive: 1.8 });
  }
  const chord = (sec, notes, gap) => buffer(sec, rate, (t) => notes.reduce((a, hz, i) => (t < i * gap ? a : a + (Math.sin(TAU * hz * t) + 0.3 * Math.sin(TAU * hz * 2 * t)) * Math.exp(-(t - i * gap) * 2.2) * Math.min(1, (t - i * gap) * 90)), 0));
  s.finish = finish(chord(2.2, [261.6, 392, 523.3, 659.3], 0.11), rate, { fade: 0.3 });
  s.fail = finish(chord(1.6, [174.6, 138.6, 87.3], 0.14), rate, { fade: 0.3, drive: 1.4 });
  s.click = finish(buffer(0.06, rate, (t) => Math.sin(TAU * 1250 * t) * Math.exp(-t * 90)), rate, { fade: 0.005 });
  return s;
}

// 터널 울림: 점점 잦아드는 잡음 (왼쪽·오른쪽이 달라 넓게 들린다)
export function makeImpulse(rate, sec, seed) {
  const lp = onePole(3200, rate);
  return buffer(sec, rate, (t, n) => {
    lp.hz(3600 * Math.exp(-t * 1.6) + 300);
    return lp(n()) * Math.exp((-t * 5.5) / sec) * (t < 0.012 ? 0.2 : 1);
  }, seed);
}
