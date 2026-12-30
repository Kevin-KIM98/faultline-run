// 운전석 카메라: 차 안 가운데 자리의 눈. 차와 함께 움직이고, 드리프트하면 고개가 가는 쪽으로 조금 남는다.
// 추격 카메라가 자리를 잡은 뒤에 덮어쓴다. 수치는 vfx.json의 cockpit
import * as THREE from 'three';

export function createCockpitCamera(camera, cfg) {
  const look = new THREE.Vector3();
  const rad = Math.PI / 180;
  let yaw = 0;
  let roll = 0;
  let pitch = 0;
  let fov = cfg.fov;
  let boost = 0;
  let jolt = 0;
  return {
    kick(amount) {
      jolt = Math.min(1.2, Math.max(jolt, amount));
    },
    snap(car) {
      yaw = car.yaw * cfg.headYaw;
      roll = 0;
      pitch = 0;
      jolt = 0;
    },
    // seat: 눈의 자리 { y, z } (차 기준), kick: 부스터 발동 순간 1 → 0
    update(dt, car, carZ, time, seat, danger = 0, kick = 0) {
      const ratio = Math.min(1.1, car.speed / car.vTop);
      boost += ((car.boosting ? 1 : 0) - boost) * Math.min(1, dt * 4);
      yaw += (car.yaw * cfg.headYaw - yaw) * Math.min(1, dt * 9);
      roll += (car.steer * cfg.rollDeg * rad * Math.min(1, ratio * 2) - roll) * Math.min(1, dt * 5);
      // 뜨면 차를 따라 고개가 들리고, 떨어질 때 숙여진다
      const pitchTarget = car.airborne ? Math.max(-0.16, Math.min(0.1, car.vy * 0.008)) : 0;
      pitch += (pitchTarget - pitch) * Math.min(1, dt * 5);
      const fovTarget = cfg.fov + cfg.fovSpeed * ratio * ratio + cfg.fovBoost * boost;
      fov += (fovTarget - fov) * Math.min(1, dt * 4);

      const shake = cfg.shake * ((ratio * ratio * 0.012 + boost * 0.02) * Math.min(1, car.speed / 20) + car.wallHit * 0.08 + car.impact * 0.22 + danger * danger * 0.05 + jolt * 0.16);
      jolt = Math.max(0, jolt - dt * 2.6);
      const sx = (Math.sin(time * 47.0) + Math.sin(time * 71.3)) * shake;
      const sy = (Math.sin(time * 53.7) + Math.sin(time * 83.1)) * shake;

      // 눈은 차와 함께 돈다 (차의 앞 = (sin yaw, 0, -cos yaw))
      const x = car.x - seat.z * Math.sin(car.yaw) + sx;
      const y = Math.max(car.y, -6) + seat.y + sy;
      const z = carZ + seat.z * Math.cos(car.yaw);
      camera.position.set(x, y, z);
      const L = cfg.lookAheadM;
      look.set(x + Math.sin(yaw) * L, y + Math.tan(cfg.pitchDeg * rad + pitch) * L, z - Math.cos(yaw) * L);
      camera.up.set(Math.sin(roll), Math.cos(roll), 0);
      camera.lookAt(look);
      const shown = fov + kick * kick * cfg.kickFov;
      if (Math.abs(camera.fov - shown) > 0.01) {
        camera.fov = shown;
        camera.updateProjectionMatrix();
      }
    },
  };
}
