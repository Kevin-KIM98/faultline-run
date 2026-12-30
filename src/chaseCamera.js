// 추격 카메라: 차 뒤에서 따라가며, 속도가 붙을수록 멀어지고 시야가 넓어진다.
import * as THREE from 'three';

const SET = {
  distance: 5.7,
  height: 2.15,
  lookAhead: 14,
  lookHeight: 0.9,
  fovBase: 56,
  fovSpeed: 12,
  fovBoost: 9, // 아래 넷은 main.js가 vfx.json의 boost 값으로 바꾼다
  boostPullBack: 1.3,
  boostShake: 0.03,
  kickFov: 0,
  followX: 0.82, // 차의 좌우 이동을 얼마나 따라가나 (1이면 차가 늘 화면 가운데)
  lagX: 5.5,
  yawFollow: 0.28,
  rollDeg: 1.6,
};

export function createChaseCamera(camera) {
  const look = new THREE.Vector3();
  let camX = 0;
  let yaw = 0;
  let roll = 0;
  let dist = SET.distance;
  let fov = SET.fovBase;
  let boost = 0;
  let camY = 0;
  let jolt = 0; // 폭발·잔해 충격으로 생긴 흔들림 (금세 가라앉는다)
  let lift = 0; // 키 큰 차는 앞길이 가려지지 않게 카메라를 올린다 (m)

  return {
    settings: SET,
    get boostLevel() {
      return boost;
    },
    kick(amount) {
      jolt = Math.min(1.2, Math.max(jolt, amount));
    },
    setLift(m) {
      lift = m;
    },
    snap(car) {
      jolt = 0;
      camX = car.x * SET.followX;
      yaw = 0;
      roll = 0;
      camY = 0;
    },
    // danger: 붕괴가 가까운 정도 0~1
    // kick: 부스터 발동 순간 1 → 0
    update(dt, car, carZ, time, danger = 0, kick = 0) {
      const ratio = Math.min(1.1, car.speed / car.vTop);
      boost += ((car.boosting ? 1 : 0) - boost) * Math.min(1, dt * 4);

      camX += (car.x * SET.followX - camX) * Math.min(1, dt * SET.lagX);
      yaw += (car.yaw * SET.yawFollow - yaw) * Math.min(1, dt * 3.5);
      roll += (car.steer * SET.rollDeg * (Math.PI / 180) * Math.min(1, ratio * 2) - roll) * Math.min(1, dt * 4);
      const distTarget = SET.distance + ratio * 0.9 + boost * SET.boostPullBack - (car.braking ? 0.5 : 0);
      dist += (distTarget - dist) * Math.min(1, dt * 3);
      const fovTarget = SET.fovBase + SET.fovSpeed * ratio * ratio + SET.fovBoost * boost;
      fov += (fovTarget - fov) * Math.min(1, dt * 4);

      // 고속·부스터 때의 잔떨림
      const shake = (ratio * ratio * 0.012 + boost * SET.boostShake) * Math.min(1, car.speed / 20) + car.wallHit * 0.08 + car.impact * 0.22 + danger * danger * 0.05 + jolt * 0.16;
      jolt = Math.max(0, jolt - dt * 2.6);
      const sx = (Math.sin(time * 47.0) + Math.sin(time * 71.3)) * shake;
      const sy = (Math.sin(time * 53.7) + Math.sin(time * 83.1)) * shake;

      // 드리프트하면 차 뒤쪽으로 살짝 돌아 들어간다
      camY += (Math.max(-6, car.y) * 0.75 - camY) * Math.min(1, dt * 5);
      camera.position.set(camX - Math.sin(yaw) * dist + sx, SET.height + lift + camY + sy, carZ + Math.cos(yaw) * dist);
      look.set(camX * 0.35 + car.x * 0.65 + Math.sin(yaw) * SET.lookAhead, SET.lookHeight + lift * 0.5 + camY * 0.8, carZ - SET.lookAhead);
      camera.up.set(Math.sin(roll), Math.cos(roll), 0);
      camera.lookAt(look);
      const shown = fov + kick * kick * SET.kickFov;
      if (Math.abs(camera.fov - shown) > 0.01) {
        camera.fov = shown;
        camera.updateProjectionMatrix();
      }
    },
  };
}
