// 엔진 회전수: 속도와 기어에서 계산한다. 소리와 계기판이 같이 쓴다. three.js·브라우저 없음 → node 테스트.
export function createEngine(car, cfg) {
  let tops; // 단마다 최고 속도
  const readCar = () => (tops = [...car.cfg.gearUpperKmh, car.cfg.boost.topSpeedKmh * 1.04]);
  readCar();
  const { idleRpm, redlineRpm } = cfg;
  let gear = 1;
  let rpm = idleRpm;
  let shiftT = 0;
  let load = 0;
  let prevSpeed = 0;
  let clock = 0;

  const target = () => Math.max(idleRpm, (redlineRpm * car.speedKmh) / tops[gear - 1]);
  return {
    get rpm() {
      return rpm;
    },
    get load() {
      return load; // 0 = 발을 뗌, 1 = 힘껏 가속
    },
    get ratio() {
      return Math.max(0, Math.min(1, (rpm - idleRpm) / (redlineRpm - idleRpm)));
    },
    get shifting() {
      return shiftT > 0;
    },
    reset() {
      readCar(); // 차를 바꿨을 수 있다
      gear = car.gear;
      rpm = target();
      shiftT = 0;
      prevSpeed = car.speed;
    },
    // 돌려주는 값: 이번에 기어를 올렸으면 1, 내렸으면 -1, 아니면 0
    update(dt) {
      if (dt <= 0) return 0;
      clock += dt;
      let shifted = 0;
      const now = car.gear;
      // 기어 경계에서 왔다 갔다 하지 않게 내릴 때는 4% 여유를 둔다
      if (now > gear || (now < gear && car.speedKmh < tops[now - 1] * 0.96)) {
        shifted = now > gear ? 1 : -1;
        gear = now;
        shiftT = cfg.shiftSec;
      }
      shiftT = Math.max(0, shiftT - dt);
      const accel = (car.speed - prevSpeed) / dt;
      prevSpeed = car.speed;
      // 최고 속도로 계속 달릴 때도 한 음으로 굳지 않게, 방향을 틀거나 시간이 흐르면 힘이 오르내린다
      const wander = cfg.cruiseWander * Math.max(Math.abs(car.steer), 0.5 + 0.5 * Math.sin(clock * 0.9) * Math.sin(clock * 0.37 + 1));
      const cruise = cfg.cruiseLoad + wander;
      const want = shiftT > 0 || car.braking ? 0 : car.boosting ? 1 : cruise + (1 - cruise) * Math.max(0, Math.min(1, accel / 4));
      load += (want - load) * Math.min(1, dt * 16);
      const flutter = Math.sin(clock * 7.3) * Math.sin(clock * 2.9) * cfg.flutterRpm;
      const goal = Math.min(redlineRpm, target() + (car.airborne ? cfg.airRevRpm : 0) + flutter);
      rpm += (goal - rpm) * Math.min(1, dt * cfg.revInRate);
      return shifted;
    },
  };
}
