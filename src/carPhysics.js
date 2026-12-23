// 차 물리 (three.js에 의존하지 않음 → node 테스트에서 그대로 사용)
// 좌표: x = 도로 가로(오른쪽 +), distance = 달린 거리(m). 속도 단위는 m/s.

export const KMH = 1 / 3.6;

function accelShape(v, vmax, p) {
  return Math.max(0, 1 - Math.pow(Math.max(v, 0) / vmax, p));
}

// 0→100km/h 시간이 목표와 같아지도록 기본 가속도를 역산한다.
export function solveBaseAccel(cfg) {
  const vmax = cfg.speed.topSpeedKmh * KMH;
  const p = cfg.speed.accelCurveExponent;
  const target = 100 * KMH;
  const dt = 1 / 2000;
  let v = 0;
  let t = 0;
  while (v < target && t < 60) {
    v += accelShape(v, vmax, p) * dt; // 가속도 1일 때 걸리는 시간
    t += dt;
  }
  return t / cfg.speed.zeroToHundredSec;
}

export function createCar(firstCfg, track) {
  let cfg = firstCfg;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const xMax = roadHalf - cfg.size.widthM / 2 - track.wallMarginM;

  const car = {
    xMax,
    vTop: 0,
    vBoost: 0,
    a0: 0,
    get cfg() {
      return cfg;
    },
    // 차를 바꾼다 (달리는 중에는 부르지 않는다). 차체 크기는 모든 차가 같다
    setConfig(next) {
      cfg = next;
      car.vTop = cfg.speed.topSpeedKmh * KMH;
      car.vBoost = cfg.boost.topSpeedKmh * KMH;
      car.a0 = solveBaseAccel(cfg);
      car.reset();
    },
    // 상태
    speed: 0,
    x: 0,
    lateralVel: 0,
    steer: 0,
    slip: 0, // 드리프트 미끄러짐 각 (rad, 오른쪽 +)
    yaw: 0, // 화면에 보이는 차 방향 (rad, 오른쪽 +)
    drifting: false,
    braking: false,
    boosting: false,
    boostPct: cfg.boost.startPct,
    distance: 0,
    y: 0, // 노면에서 뜬 높이 (점프)
    vy: 0,
    airborne: false,
    impact: 0, // 충돌 직후 1 → 서서히 0 (카메라 흔들림용)
    maxSpeed: 0,
    wallHit: 0, // 벽에 닿은 직후 1 → 서서히 0
    _boostHeld: false,

    reset() {
      car.speed = 0;
      car.x = 0;
      car.lateralVel = 0;
      car.steer = 0;
      car.slip = 0;
      car.yaw = 0;
      car.drifting = false;
      car.braking = false;
      car.boosting = false;
      car.boostPct = cfg.boost.startPct;
      car.distance = 0;
      car.y = 0;
      car.vy = 0;
      car.airborne = false;
      car.impact = 0;
      car.maxSpeed = 0;
      car.wallHit = 0;
      car._boostHeld = false;
    },

    get speedKmh() {
      return car.speed * 3.6;
    },

    get gear() {
      const kmh = car.speed * 3.6;
      const ups = cfg.gearUpperKmh;
      for (let i = 0; i < ups.length; i++) if (kmh < ups[i]) return i + 1;
      return ups.length + 1;
    },

    // input: { steer: -1..1, brake: bool, boost: bool, push: 커브가 차를 바깥으로 미는 속도(m/s) }
    update(dt, input) {
      const st = cfg.steering;
      const dr = cfg.drift;
      const bo = cfg.boost;

      // 조향 입력을 부드럽게
      const target = Math.max(-1, Math.min(1, input.steer || 0));
      const rate = Math.abs(target) > Math.abs(car.steer) ? st.inputRiseRate : st.inputFallRate;
      car.steer += (target - car.steer) * Math.min(1, rate * dt);

      // 부스터: 누르는 순간 발동, 게이지가 다 떨어지면 종료
      const pressed = !!input.boost && !car._boostHeld;
      car._boostHeld = !!input.boost;
      if (pressed && !car.boosting && car.boostPct >= bo.minActivatePct) car.boosting = true;
      if (car.boosting) {
        car.boostPct -= (100 / bo.durationSec) * dt;
        if (car.boostPct <= 0) {
          car.boostPct = 0;
          car.boosting = false;
        }
      }

      // 브레이크·드리프트
      car.braking = !!input.brake && !car.airborne;
      const wantDrift =
        car.braking && Math.abs(target) >= dr.minSteerInput && car.speed >= dr.minSpeedKmh * KMH;
      // 드리프트는 한번 걸리면 브레이크를 떼거나 속도가 떨어질 때까지 유지
      car.drifting = wantDrift || (car.drifting && car.braking && car.speed >= dr.minSpeedKmh * KMH * 0.8);

      const vmax = car.boosting ? car.vBoost : car.vTop;
      if (car.airborne) {
        // 공중에서는 속도가 그대로 유지된다
      } else if (car.braking) {
        const decel = car.drifting ? dr.decelMs2 : cfg.brake.decelMs2;
        const floor = cfg.brake.minSpeedKmh * KMH;
        if (car.speed > floor) car.speed = Math.max(floor, car.speed - decel * dt);
        else car.speed += car.a0 * accelShape(car.speed, vmax, cfg.speed.accelCurveExponent) * dt * 0.5;
      } else if (car.boosting) {
        car.speed = Math.min(vmax, car.speed + bo.accelMs2 * dt);
      } else if (car.speed > vmax) {
        car.speed = Math.max(vmax, car.speed - cfg.speed.overspeedDecelMs2 * dt);
      } else {
        car.speed += car.a0 * accelShape(car.speed, vmax, cfg.speed.accelCurveExponent) * dt;
        if (car.speed > vmax) car.speed = vmax;
      }

      // 좌우 이동
      const ratio = Math.min(1, car.speed / car.vTop);
      let maxLat = st.maxLateralSpeedLowMs + (st.maxLateralSpeedHighMs - st.maxLateralSpeedLowMs) * ratio;
      maxLat *= Math.min(1, car.speed / (30 * KMH)); // 거의 멈춰 있으면 옆으로 못 간다
      if (car.airborne) maxLat *= st.airControl;
      let latTarget = car.steer * maxLat + (car.airborne ? 0 : input.push || 0);
      let grip = st.grip;
      if (car.drifting) {
        latTarget *= dr.lateralSpeedMult;
        grip = dr.grip;
      }
      car.lateralVel += (latTarget - car.lateralVel) * Math.min(1, grip * dt);
      car.x += car.lateralVel * dt;
      if (car.x > car.xMax || car.x < -car.xMax) {
        car.x = Math.max(-car.xMax, Math.min(car.xMax, car.x));
        if (Math.abs(car.lateralVel) > 2) car.wallHit = 1;
        car.lateralVel = 0;
      }
      car.wallHit = Math.max(0, car.wallHit - dt * 3);
      car.impact = Math.max(0, car.impact - dt * 2.2);

      // 드리프트 각과 보이는 방향
      const slipTarget = car.drifting ? Math.sign(target || car.slip || 1) * dr.slipAngleDeg * (Math.PI / 180) : 0;
      const slipRate = car.drifting ? dr.slipInRate : dr.slipOutRate;
      car.slip += (slipTarget - car.slip) * Math.min(1, slipRate * dt);
      car.yaw = Math.atan2(car.lateralVel, Math.max(car.speed, 12)) * st.visualYawGain + car.slip;

      // 부스터 충전
      if (!car.boosting) {
        let charge = bo.passiveChargePctPerSec;
        if (car.drifting) charge += bo.driftChargePctPerSec;
        car.boostPct = Math.min(100, car.boostPct + charge * dt);
      }

      car.distance += car.speed * dt;
      if (car.speed > car.maxSpeed) car.maxSpeed = car.speed;
    },
  };
  car.setConfig(cfg);
  return car;
}
