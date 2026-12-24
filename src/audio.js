// 소리: 엔진·바람·빗길·붕괴는 계속 흐르고, 충돌·폭발 같은 소리는 일이 생길 때 한 번 난다.
// 브라우저는 사용자가 누른 뒤에만 소리를 허락하므로 시작 버튼에서 켠다.
import { makeSounds, makeImpulse } from './synth.js';
import { createMusic } from './music.js';

const RATE = 32000;

// 게임이 바깥 틀(index.html) 안에서 돌면 소리 장치를 틀에 맡긴다.
// 코스를 바꾸면 게임 화면은 다시 열리지만 틀은 남으므로, 다시 누르지 않아도 소리가 이어진다.
function findHost() {
  try {
    return window.parent !== window && window.parent.__faultlineHost ? window.parent.__faultlineHost : null;
  } catch (_) {
    return null; // 다른 사이트에 끼워 넣어진 경우
  }
}

// course: 코스 id (곡을 고른다), music: 배경 음악을 켤지
export function createAudio({ cfg, game, engine, tunnelStart, muted = false, course = '', music = true }) {
  const car = game.car;
  let ctx = null;
  let nodes = null;
  let voices = 0;
  let mute = muted;
  let failed = false;
  let sounds = null; // 만들어 둔 파형
  let musicOn = music;
  let band = null; // 배경 음악
  const host = findHost();
  if (host) addEventListener('pagehide', () => host.release()); // 이 화면이 닫히면 틀에 꽂아 둔 소리를 뺀다

  const smooth = (param, v, sec = 0.05) => param.setTargetAtTime(v, ctx.currentTime, sec);
  const clamp = (v) => Math.max(0, Math.min(1, v));

  function build() {
    if (!sounds) sounds = makeSounds(RATE, cfg.engine.loopRpm);
    const buffers = {};
    const toBuffer = (rate, ...channels) => {
      const b = ctx.createBuffer(channels.length, channels[0].length, rate);
      channels.forEach((c, i) => b.copyToChannel(c, i));
      return b;
    };
    for (const [k, v] of Object.entries(sounds)) buffers[k] = toBuffer(RATE, v);
    sounds = null;

    const out = ctx.createGain();
    out.gain.value = mute ? 0 : cfg.master;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.18;
    limiter.connect(out).connect(ctx.destination);
    if (host) {
      host.release(); // 앞 코스의 소리가 남아 있으면 끊는다
      host.nodes.push(out, limiter);
    }
    band = createMusic({ ctx, cfg: cfg.music, song: cfg.music.songs[course] || cfg.music.songs[cfg.music.default], dest: limiter });
    band.setOn(musicOn);
    const meter = ctx.createAnalyser(); // 점검용 음량계
    out.connect(meter);
    const bus = ctx.createBiquadFilter(); // 슬로모션 때 먹먹해지는 문
    bus.type = 'lowpass';
    bus.frequency.value = 18000;
    bus.connect(limiter);
    const send = ctx.createGain();
    send.gain.value = cfg.tunnel.city;
    const hall = ctx.createConvolver();
    // 울림은 기기의 표본 수와 정확히 같아야 한다 (다르면 오류)
    const hz = ctx.sampleRate;
    hall.buffer = toBuffer(hz, makeImpulse(hz, cfg.tunnel.sec, 5), makeImpulse(hz, cfg.tunnel.sec, 6));
    bus.connect(send).connect(hall).connect(limiter);

    const loop = (buffer, filterType, hz, q = 0.7) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = hz;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(bus);
      src.start(0, Math.random() * buffer.duration);
      if (host) host.sources.push(src);
      return { src, filter, gain };
    };
    // 배기관 울림: 회전수가 바뀌어도 그대로인 울림이 있어야 차 소리처럼 들린다
    const low = loop(buffers.engineLow, 'lowpass', 900);
    const high = loop(buffers.engineHigh, 'lowpass', 2500);
    const pipe = ctx.createBiquadFilter();
    pipe.type = 'peaking';
    pipe.frequency.value = 210;
    pipe.Q.value = 1.1;
    pipe.gain.value = 5;
    low.gain.disconnect();
    low.gain.connect(pipe).connect(bus);
    nodes = {
      out,
      meter,
      bus,
      send,
      buffers,
      low,
      high,
      wind: loop(buffers.noise, 'bandpass', cfg.wind.fromHz, 0.6),
      wet: loop(buffers.noise, 'highpass', cfg.wetRoad.hz),
      drift: loop(buffers.noise, 'bandpass', cfg.drift.hz, 5),
      jet: loop(buffers.noise, 'bandpass', cfg.jet.hz, 0.9),
      rumble: loop(buffers.rumble, 'lowpass', 400),
    };
  }

  // x: 도로 위 좌우 위치, distM: 차와의 앞뒤 거리 (멀수록 작고 먹먹하다)
  function shot(name, { gain = 1, x = car.x, distM = 0, rate = 1, delay = 0 } = {}) {
    if (!nodes || mute || voices >= cfg.maxVoices) return;
    const near = 1 / (1 + (Math.abs(distM) / 45) ** 2 * 0.6);
    const g = cfg.shots[name] * gain * near;
    if (g < 0.01) return;
    const src = ctx.createBufferSource();
    src.buffer = nodes.buffers[name];
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const v = ctx.createGain();
    v.gain.value = g;
    let head = src;
    if (Math.abs(distM) > 15) {
      const far = ctx.createBiquadFilter();
      far.type = 'lowpass';
      far.frequency.value = 9000 * near + 500;
      head = src.connect(far);
    }
    head.connect(v);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-0.8, Math.min(0.8, (x - car.x) / 8));
      v.connect(pan).connect(nodes.bus);
    } else v.connect(nodes.bus);
    voices++;
    src.onended = () => voices--;
    src.start(ctx.currentTime + delay);
  }

  let paused = false;
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (!paused) ctx.resume(); // 멈춤 화면이면 '계속하기'를 누를 때까지 조용히
  });

  return {
    get running() {
      return !!ctx && ctx.state === 'running';
    },
    // 바깥 틀이 소리 장치를 이미 켜 두었다 (누르지 않아도 바로 시작할 수 있다)
    get hosted() {
      return !!(host && host.ctx);
    },
    get musicOn() {
      return musicOn;
    },
    setMusic(on) {
      musicOn = on;
      if (band) band.setOn(on);
    },
    // 점검용: 음악만의 크기
    musicLevel() {
      if (!band) return 0;
      const d = new Float32Array(band.meter.fftSize);
      band.meter.getFloatTimeDomainData(d);
      return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
    },
    get muted() {
      return mute;
    },
    get voices() {
      return voices;
    },
    get context() {
      return ctx;
    },
    get output() {
      return nodes && nodes.out;
    },
    // 지금 나가는 소리의 크기 (점검용)
    level() {
      if (!nodes) return 0;
      const d = new Float32Array(nodes.meter.fftSize);
      nodes.meter.getFloatTimeDomainData(d);
      return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
    },
    // 화면이 뜬 뒤 한가할 때 파형을 미리 만들어 둔다 (시작 버튼이 멈칫하지 않게)
    prepare() {
      if (!sounds && !nodes) sounds = makeSounds(RATE, cfg.engine.loopRpm);
    },
    // 사용자가 누른 순간에 부른다
    start() {
      if (failed) return;
      try {
        if (!ctx) {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (!host && !Ctx) throw new Error('소리를 지원하지 않는 브라우저');
          ctx = host ? host.context() : new Ctx();
          build();
        }
        if (ctx.state !== 'running') ctx.resume();
      } catch (e) {
        failed = true; // 소리가 안 나도 게임은 계속된다
        nodes = null;
        console.warn(e.message);
      }
    },
    // 멈춤 화면: 소리 장치째 쉬게 한다
    setPaused(on) {
      paused = on;
      if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {});
    },
    setMuted(on) {
      mute = on;
      if (nodes) smooth(nodes.out.gain, on ? 0 : cfg.master, 0.03);
    },
    click: () => shot('click'),
    shift: () => shot('shift'),
    toppled: (d, x) => shot('crumble', { gain: 0.8, x, distM: d - car.distance, rate: 0.8 }),
    crumble: (d, x) => shot('crumble', { x, distM: (d - car.distance) * 0.5 }),
    roadsideBlast: (d, x, delay = 0) => shot('explosion', { gain: 0.6, x, distM: (d - car.distance) * 0.6, rate: 1.1, delay }),
    onEvent(e) {
      const o = e.obstacle;
      const rel = o ? o.d - car.distance : 0;
      if (e.type === 'hit') shot('hit', { gain: e.cls === 'big' ? 1 : 0.65, x: o.x });
      else if (e.type === 'smash') shot('smash', { x: e.x, rate: o.type === 'traffic' ? 1 : 0.8 });
      else if (e.type === 'nearMiss') shot('nearMiss', { x: o.x });
      else if (e.type === 'blastWarn') shot('warn', { x: o.x });
      else if (e.type === 'blast') shot('explosion', { x: o.x, distM: rel });
      else if (e.type === 'fallingLand') shot('debris', { x: o.x, distM: rel * 0.6 });
      else if (e.type === 'takeoff') shot('takeoff');
      else if (e.type === 'land') shot('land');
      else if (e.type === 'finish') shot('finish', { delay: 0.5 });
      else if (e.type === 'fail') {
        shot(e.reason === 'wrecked' ? 'smash' : 'crumble', { gain: 1.2 });
        shot('fail', { delay: 0.35 });
      }
    },
    boost: () => shot('boost'),
    // timeScale: 연출 배속 (1보다 작으면 슬로모션)
    update(timeScale = 1) {
      if (!nodes) return;
      const speed = clamp(car.speed / car.vTop);
      const alive = game.phase === 'running' || game.phase === 'finished' ? 1 : 0;
      const slow = timeScale < 1;
      const ground = car.airborne ? 0 : 1;
      const e = cfg.engine;
      const rate = Math.max(0.2, (engine.rpm / e.loopRpm) * e.pitch * game.car.cfg.sound.pitch * (slow ? cfg.slowmo.engineRate : 1));
      const quiet = game.phase === 'finished' ? 0.4 : 1;
      const v = e.volume * alive * quiet * (0.4 + 0.6 * engine.load);
      smooth(nodes.low.src.playbackRate, rate, 0.02);
      smooth(nodes.high.src.playbackRate, rate, 0.02);
      smooth(nodes.low.gain.gain, v, 0.025);
      smooth(nodes.high.gain.gain, v * 0.75 * engine.ratio * (0.35 + 0.65 * engine.load), 0.025);
      smooth(nodes.low.filter.frequency, 420 + 1500 * engine.load + 500 * engine.ratio, 0.03);
      smooth(nodes.high.filter.frequency, 1500 + 3500 * engine.load, 0.03);

      smooth(nodes.wind.gain.gain, cfg.wind.volume * speed * speed * alive, 0.1);
      smooth(nodes.wind.filter.frequency, cfg.wind.fromHz + (cfg.wind.toHz - cfg.wind.fromHz) * speed, 0.1);
      smooth(nodes.wet.gain.gain, cfg.wetRoad.volume * speed * ground * alive, 0.05);
      smooth(nodes.drift.gain.gain, car.drifting ? cfg.drift.volume * ground * alive : 0, 0.06);
      smooth(nodes.jet.gain.gain, car.boosting ? cfg.jet.volume * alive : 0, 0.08);
      // 붕괴: 가까울수록 크고 또렷하다. 따라잡히면 화면을 덮듯 커진다
      const c = cfg.collapse;
      const near = game.phase === 'ready' || game.phase === 'finished' ? 0 : clamp((c.farM - game.gap) / (c.farM - c.nearM));
      smooth(nodes.rumble.gain.gain, c.volume * (0.12 + 0.88 * near * near) * (game.phase === 'ready' ? 0 : 1) * (game.phase === 'finished' ? 0.3 : 1), 0.12);
      smooth(nodes.rumble.filter.frequency, 180 + 1700 * near * near, 0.12);

      const inside = clamp((car.distance - tunnelStart + 10) / 40);
      smooth(nodes.send.gain, cfg.tunnel.city + (cfg.tunnel.reverb - cfg.tunnel.city) * inside, 0.15);
      smooth(nodes.bus.frequency, slow ? cfg.slowmo.lowpassHz : 18000, slow ? 0.04 : 0.1);
      // 배경 음악: 주행은 전체 연주, 시작·결과 화면은 잔잔하게, 실패하면 화음만
      band.update(game.phase === 'running' ? 'race' : game.phase === 'failed' ? 'fail' : 'calm', slow);
    },
  };
}
