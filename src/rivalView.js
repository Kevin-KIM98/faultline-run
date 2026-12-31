// 경쟁 차량 그리기: 고를 수 있는 차의 모양에 다른 칠을 입혀 쓴다. 자리와 순위는 rivals.js가 정한다.
// round: 몇 번째 코스인가. 경쟁 차마다 정해 둔 차종 목록(shapes)에서 코스마다 돌아가며 고른다
import { createCarModel } from './carModel.js';

export function createRivalView({ scene, rivals, carCfgs, cfg, round = 0 }) {
  const views = cfg.cars.map((c) => {
    const base = carCfgs.find((k) => k.id === c.shapes[round % c.shapes.length]) || carCfgs[0];
    const model = createCarModel({ ...base, look: { ...base.look, paint: c.paint } });
    model.root.visible = false;
    scene.add(model.root);
    // 차 모델이 읽는 값만 흉내 낸다
    return { model, fake: { x: 0, y: 0, yaw: 0, steer: 0, slip: 0, speed: 0, vTop: base.speed.topSpeedKmh / 3.6, vy: 0, airborne: false, braking: false, boosting: false, drifting: false } };
  });
  const wakes = []; // 이번 프레임에 물보라를 낼 차: { x, z, speed, amount }
  return {
    shadows: views.map((v) => v.model.shadow),
    wakes,
    // carDistance·carZ: 내 차의 코스 거리와 화면 z, bend: 길이 휘는 세기 (셰이더의 uBend.x). 차 모델은 휘는 재질이 아니라 통째로 옮기고 돌린다
    update(dt, time, carDistance, carZ, bend) {
      wakes.length = 0;
      views.forEach((v, i) => {
        const r = rivals.active && rivals.list[i];
        const rel = r ? r.d - carDistance : 0;
        const show = !!r && rel > -30 && rel < cfg.showWithinM;
        v.model.root.visible = show;
        if (!show) return;
        const ahead = Math.max(0, rel);
        Object.assign(v.fake, { x: r.x + bend * ahead * ahead, y: r.y, yaw: Math.atan(2 * bend * ahead), steer: r.lean * 0.6, speed: r.speed, airborne: r.y > 0.05 });
        v.model.root.position.z = carZ - rel;
        v.model.update(dt, v.fake, time);
        if (r.y > 0.05) v.model.shadow.visible = false; // 끊긴 도로 위
        else if (rel < cfg.spray.withinM && rel > cfg.spray.fromM) wakes.push({ x: v.fake.x, z: carZ - rel, speed: r.speed, amount: 1 - rel / cfg.spray.withinM });
      });
    },
  };
}
