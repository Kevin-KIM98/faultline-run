// 주행 화면 표시: 속도·기어·부스터·내구도·진행 막대·안내·결과 화면. 값이 바뀔 때만 화면을 건드린다.
const $ = (id) => document.getElementById(id);

const RPM_BARS = 24;

export function createHud({ course } = {}) {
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
    gap: $('gap'),
    gapNum: $('gap-num'),
    section: $('section'),
    remain: $('remain'),
    progCollapse: $('prog-collapse'),
    progCar: $('prog-car'),
    progTicks: $('prog-ticks'),
    progBar: document.querySelector('.prog-bar'),
    durNum: $('dur-num'),
    durFill: $('dur-fill'),
    notice: $('notice'),
    toast: $('toast'),
    flash: $('hit-flash'),
    result: $('result'),
    rpm: $('rpm'),
    air: $('air'),
    airNum: $('air-num'),
  };
  const last = { speed: -1, gear: -1, boost: -1, state: '', drift: null, fps: -1, gap: -1, gapClass: '', remain: -1, dur: -1, car: -1, col: -1, notice: '', rpm: -1, air: -1 };
  for (let i = 0; i < RPM_BARS; i++) el.rpm.appendChild(document.createElement('i')).className = i >= RPM_BARS - 4 ? 'red' : '';
  let frames = 0;
  let fpsTime = 0;
  let toastTimer = 0;
  let flashTimer = 0;
  let barWidth = 0; // 진행 막대 너비 (화면 크기가 바뀌면 다시 잰다)
  addEventListener('resize', () => {
    barWidth = 0;
    last.car = -1;
  });
  const length = course ? course.length : 1;
  if (course) {
    for (const s of course.sections.slice(1)) {
      const t = document.createElement('span');
      t.style.left = `${(s.startM / length) * 100}%`;
      el.progTicks.appendChild(t);
    }
  }

  const hud = {
    hide() {
      document.getElementById('hud').hidden = true;
      document.getElementById('touch').hidden = true;
    },
    show(showTouch) {
      el.hud.hidden = false;
      el.touch.hidden = !showTouch;
    },
    setQualityLabel(text) {
      el.quality.textContent = text;
      document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('on', b.dataset.label === text));
    },
    toast(text, kind = '', sec = 1.4) {
      el.toast.textContent = text;
      el.toast.className = `toast on ${kind}`;
      toastTimer = sec;
    },
    // 연출 카메라가 켜져 있는 동안: 위아래 검은 띠 (cine: '' | 'jump' | 'finish')
    setCine(name) {
      if (last.cine === name) return;
      last.cine = name;
      document.body.dataset.cine = name;
    },
    flash() {
      el.flash.classList.add('on');
      flashTimer = 0.08;
    },
    setSection(name) {
      el.section.textContent = name;
    },
    // ratio: 엔진 회전수 0~1
    setRpm(ratio) {
      const n = Math.round(ratio * RPM_BARS);
      if (n === last.rpm) return;
      for (let i = 0; i < RPM_BARS; i++) el.rpm.children[i].classList.toggle('on', i < n);
      last.rpm = n;
    },
    // 뜬 뒤 날아간 거리 (땅에 있으면 null)
    setAir(m) {
      const v = m === null ? -1 : Math.max(0, Math.round(m));
      if (v === last.air) return;
      el.air.hidden = v < 0;
      if (v >= 0) el.airNum.textContent = v;
      last.air = v;
    },
    setSound(on) {
      document.querySelectorAll('[data-sound]').forEach((b) => {
        b.querySelector('b').textContent = on ? '켬' : '끔';
        b.classList.toggle('on', on);
      });
    },
    // rawDt: 실제 프레임 간격 (fps 표시용)
    update(dt, car, minActivatePct, game, rawDt = dt) {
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
        el.boostLabel.textContent = state === 'active' ? '부스터 · 무적!' : state === 'ready' ? '부스터 준비' : '충전 중';
        last.state = state;
      }
      if (car.drifting !== last.drift) {
        el.drift.classList.toggle('on', car.drifting);
        last.drift = car.drifting;
      }

      if (game) {
        const cfg = game.course.cfg;
        const gap = Math.max(0, Math.round(game.gap));
        if (gap !== last.gap) {
          el.gapNum.textContent = gap;
          last.gap = gap;
        }
        const gapClass = game.gap < cfg.collapse.nearGapM ? 'danger' : game.gap < cfg.collapse.dangerGapM ? 'warn' : '';
        if (gapClass !== last.gapClass) {
          el.gap.className = `gap ${gapClass}`;
          last.gapClass = gapClass;
        }
        const remain = Math.round(game.remaining / 10) * 10;
        if (remain !== last.remain) {
          el.remain.textContent = remain;
          last.remain = remain;
        }
        if (!barWidth) barWidth = el.progBar.clientWidth; // 화면 표시가 숨겨져 있으면 0 → 보일 때 다시 잰다
        const w = barWidth || 1;
        const carPx = Math.round(Math.min(1, car.distance / length) * w);
        if (carPx !== last.car) {
          el.progCar.style.transform = `translateX(${carPx}px)`;
          last.car = carPx;
        }
        const col = Math.round(Math.max(0, Math.min(1, game.collapseD / length)) * 500) / 500;
        if (col !== last.col) {
          el.progCollapse.style.transform = `scaleX(${col})`;
          last.col = col;
        }
        if (game.durability !== last.dur) {
          el.durNum.textContent = game.durability;
          el.durFill.style.transform = `scaleX(${game.durability / cfg.durability})`;
          el.durFill.className = `dur-fill ${game.durability <= 35 ? 'low' : game.durability <= 65 ? 'mid' : ''}`;
          last.dur = game.durability;
        }
        // 점프 안내: 400m 전부터 남은 거리와 필요 속도를 보여 준다
        const toLip = game.course.jump.lip - car.distance;
        let notice = '';
        if (game.phase === 'running' && toLip > 0 && toLip <= cfg.jump.noticeFromM) {
          const ok = car.speedKmh >= cfg.jump.safeSpeedKmh;
          notice = `${ok ? 'ok' : 'bad'}|끊긴 도로까지 ${Math.ceil(toLip / 10) * 10}m<small>${cfg.jump.safeSpeedKmh}km/h 이상으로 점프 ${ok ? '· 속도 충분' : '· 속도 부족! 부스터'}</small>`;
        }
        if (notice !== last.notice) {
          el.notice.hidden = !notice;
          if (notice) {
            const [cls, html] = notice.split('|');
            el.notice.className = `notice ${cls}`;
            el.notice.innerHTML = html;
          }
          last.notice = notice;
        }
      }

      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) el.toast.classList.remove('on');
      }
      if (flashTimer > 0) {
        flashTimer -= dt;
        if (flashTimer <= 0) el.flash.classList.remove('on');
      }
      frames++;
      fpsTime += rawDt;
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
    // info: { success, title, kicker, lead, stars(0~3), stats: [[이름, 값]], canContinue, hint }
    showResult(info) {
      el.result.hidden = false;
      el.result.className = `overlay result ${info.success ? 'success' : 'fail'}`;
      $('result-kicker').textContent = info.kicker;
      $('result-title').textContent = info.title;
      $('result-lead').textContent = info.lead;
      const stars = $('result-stars');
      stars.hidden = !info.success;
      stars.innerHTML = '★'.repeat(info.stars) + `<i>${'★'.repeat(3 - info.stars)}</i>`;
      $('result-stats').innerHTML = info.stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
      $('btn-continue').hidden = !info.canContinue;
      $('btn-retry').textContent = info.success ? '다시 하기' : '처음부터';
      $('result-hint').textContent = info.hint || '';
      $('result-perf').textContent = info.perf || '';
    },
    hideResult() {
      el.result.hidden = true;
      el.toast.classList.remove('on');
      el.notice.hidden = true;
      last.notice = '';
    },
    get resultVisible() {
      return !el.result.hidden;
    },
    get fps() {
      return last.fps;
    },
  };
  return hud;
}
