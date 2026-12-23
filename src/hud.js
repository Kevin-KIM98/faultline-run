// 주행 화면 표시: 속도·기어·부스터·화질·fps. 값이 바뀔 때만 화면을 건드린다.
const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = {
    hud: $('hud'),
    touch: $('touch'),
    speed: $('speed'),
    gear: $('gear'),
    boost: $('boost'),
    boostFill: $('boost-fill'),
    boostLabel: $('boost-label'),
    drift: $('drift-tag'),
    fps: $('fps'),
    quality: $('quality-label'),
  };
  const last = { speed: -1, gear: -1, boost: -1, state: '', drift: null, fps: -1 };
  let frames = 0;
  let fpsTime = 0;

  return {
    show(showTouch) {
      el.hud.hidden = false;
      el.touch.hidden = !showTouch;
    },
    setQualityLabel(text) {
      el.quality.textContent = text;
      document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('on', b.dataset.label === text));
    },
    update(dt, car, minActivatePct) {
      const speed = Math.round(car.speedKmh);
      if (speed !== last.speed) {
        el.speed.textContent = speed;
        last.speed = speed;
      }
      const gear = car.gear;
      if (gear !== last.gear) {
        el.gear.textContent = gear;
        last.gear = gear;
      }
      const boost = Math.round(car.boostPct * 2) / 2;
      if (boost !== last.boost) {
        el.boostFill.style.transform = `scaleX(${boost / 100})`;
        last.boost = boost;
      }
      const state = car.boosting ? 'active' : car.boostPct >= minActivatePct ? 'ready' : '';
      if (state !== last.state) {
        el.boost.classList.toggle('active', state === 'active');
        el.boost.classList.toggle('ready', state === 'ready');
        el.boostLabel.textContent = state === 'active' ? '부스터!' : state === 'ready' ? '부스터 준비' : '충전 중';
        last.state = state;
      }
      if (car.drifting !== last.drift) {
        el.drift.classList.toggle('on', car.drifting);
        last.drift = car.drifting;
      }
      frames++;
      fpsTime += dt;
      if (fpsTime >= 0.5) {
        const fps = Math.round(frames / fpsTime);
        if (fps !== last.fps) {
          el.fps.textContent = `${fps} fps`;
          last.fps = fps;
        }
        frames = 0;
        fpsTime = 0;
      }
    },
    get fps() {
      return last.fps;
    },
  };
}
