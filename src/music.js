// 배경 음악 연주: musicScore.js가 정한 음을 소리 장치의 시계에 맞춰 조금 앞서 예약한다.
// 악기는 모두 그 자리에서 합성한다 (음원 파일 없음). 크기·섞는 비율은 data/audio.json의 music.
import { createScore, midiHz } from './musicScore.js';

// dest: 꽂을 곳 (효과음과 같은 제한기)
export function createMusic({ ctx, cfg, song, dest }) {
  const score = createScore(song, cfg.form);
  const stepSec = 60 / song.bpm / 4;
  const mix = cfg.mix;

  const tone = ctx.createBiquadFilter(); // 장면에 따라 밝기를 바꾼다
  tone.type = 'lowpass';
  tone.frequency.value = cfg.scenes.calm.hz;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const meter = ctx.createAnalyser(); // 점검용 음량계
  tone.connect(gain).connect(dest);
  gain.connect(meter);
  // 메아리 (분산화음과 가락에만)
  const delay = ctx.createDelay(1);
  delay.delayTime.value = stepSec * 3;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.35;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  const wet = ctx.createGain();
  wet.gain.value = mix.delay;
  delay.connect(damp).connect(feedback).connect(delay);
  damp.connect(wet).connect(tone);
  // 북에 쓰는 잡음
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  {
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  const SILENT = 0.0001;
  const filter = (type, hz, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  };
  // 금방 커졌다가 잦아드는 소리
  const pluck = (t, peak, attack, decay) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(SILENT, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, SILENT * 2), t + attack);
    g.gain.exponentialRampToValueAtTime(SILENT, t + attack + decay);
    return g;
  };
  // 길게 누르는 소리
  const held = (t, peak, attack, sec, release) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(SILENT, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + Math.max(attack, sec - release));
    g.gain.linearRampToValueAtTime(SILENT, t + sec);
    return g;
  };
  const osc = (type, hz, t, sec, detune = 0) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.detune.value = detune;
    o.start(t);
    o.stop(t + sec + 0.05);
    return o;
  };
  const hiss = (t, sec) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.start(t, Math.random() * 0.5, sec + 0.05);
    return s;
  };
  let side = 1; // 분산화음을 좌우로 번갈아
  const play = {
    kick(e, t) {
      const o = osc('sine', 150, t, 0.3);
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
      o.connect(pluck(t, mix.kick * e.vel, 0.002, 0.24)).connect(tone);
    },
    snare(e, t) {
      hiss(t, 0.2).connect(filter('bandpass', 1900, 0.7)).connect(pluck(t, mix.snare * e.vel, 0.001, 0.15)).connect(tone);
      const o = osc('triangle', 200, t, 0.1);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      o.connect(pluck(t, mix.snare * e.vel * 0.5, 0.001, 0.08)).connect(tone);
    },
    hat(e, t) {
      hiss(t, 0.1).connect(filter('highpass', 7500)).connect(pluck(t, mix.hat * e.vel, 0.001, e.vel > 0.8 ? 0.07 : 0.035)).connect(tone);
    },
    bass(e, t) {
      const sec = e.dur * stepSec;
      const f = filter('lowpass', 900, 3);
      f.frequency.setValueAtTime(900, t);
      f.frequency.exponentialRampToValueAtTime(320, t + Math.min(sec, 0.3));
      osc('sawtooth', midiHz(e.midi), t, sec).connect(f).connect(held(t, mix.bass * e.vel, 0.006, sec, Math.min(0.06, sec / 2))).connect(tone);
    },
    arp(e, t) {
      const g = pluck(t, mix.arp * e.vel, 0.003, 0.05 + e.dur * stepSec);
      osc('square', midiHz(e.midi), t, 0.3 + e.dur * stepSec).connect(filter('lowpass', 3200)).connect(g);
      side = -side;
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = side * 0.45;
        g.connect(pan).connect(tone);
      } else g.connect(tone);
      g.connect(delay);
    },
    pad(e, t) {
      const sec = e.dur * stepSec;
      const g = held(t, mix.pad * e.vel, 0.25, sec + 0.2, 0.35);
      const f = filter('lowpass', 1100);
      for (const cents of [-7, 7]) osc('sawtooth', midiHz(e.midi), t, sec + 0.2, cents).connect(f);
      f.connect(g).connect(tone);
    },
    lead(e, t) {
      const sec = e.dur * stepSec;
      const g = held(t, mix.lead * e.vel, 0.012, sec, Math.min(0.08, sec / 2));
      osc('sawtooth', midiHz(e.midi), t, sec).connect(filter('lowpass', 2600, 2)).connect(g);
      g.connect(tone);
      g.connect(delay);
    },
  };

  let on = true;
  let scene = '';
  let step = 0;
  let next = 0; // 다음 칸을 낼 시각 (소리 장치의 시계)
  return {
    meter,
    get on() {
      return on;
    },
    setOn(v) {
      on = v;
      if (!v) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      else next = 0;
    },
    // 화면을 그릴 때마다 부른다. now: 장면, slow: 슬로모션 중
    update(now, slow = false) {
      if (!on) return;
      const t = ctx.currentTime;
      if (now !== scene) {
        // 주행은 늘 곡의 처음부터
        if (now === 'race' || !next) {
          step = 0;
          next = t + 0.06;
        }
        scene = now;
      }
      const sc = cfg.scenes[scene];
      gain.gain.setTargetAtTime(cfg.volume * sc.gain, t, 0.25);
      tone.frequency.setTargetAtTime(slow ? cfg.scenes.slowmo.hz : sc.hz, t, slow ? 0.05 : 0.2);
      // 화면이 멈췄다 돌아왔으면 지나간 음은 건너뛴다
      if (next < t) {
        const skip = Math.ceil((t - next) / stepSec);
        step += skip;
        next += skip * stepSec;
      }
      while (next < t + cfg.lookaheadSec) {
        for (const e of score.stepEvents(step, scene)) play[e.inst](e, next);
        step++;
        next += stepSec;
      }
    },
  };
}
