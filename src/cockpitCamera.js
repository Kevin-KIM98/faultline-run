// 운전석 카메라: 차 안 가운데 자리의 눈. 눈을 차체에 고정해서 실내(계기판·운전대)가 화면에서 떨리지 않는다.
// 계속 떨리는 흔들림은 없다. 부딪히면 고개가 한 번 짧게 끄덕인다. 수치는 vfx.json의 cockpit
// 추격 카메라가 자리를 잡은 뒤에 덮어쓴다.
import * as THREE from 'three';

export function createCockpitCamera(camera, cfg) {
  const rad = Math.PI / 180;
  const head = new THREE.Euler(0, 0, 0, 'YXZ');
  const turn = new THREE.Quaternion();
  let nod = 0; // 충격으로 숙여진 고개 (rad)
  let jolt = 0;
  let fov = cfg.fov;
  let boost = 0;
  return {
    kick(amount) {
      jolt = Math.min(1, Math.max(jolt, amount));
    },
    snap() {
      nod = 0;
      jolt = 0;
    },
    // body: 차체 묶음(carModel의 body), seat: 눈의 자리 { y, z } (차체 기준), kick: 부스터 발동 순간 1 → 0
    update(dt, car, body, seat, kick = 0) {
      const ratio = Math.min(1.1, car.speed / car.vTop);
      boost += ((car.boosting ? 1 : 0) - boost) * Math.min(1, dt * 4);
      const fovTarget = cfg.fov + cfg.fovSpeed * ratio * ratio + cfg.fovBoost * boost;
      fov += (fovTarget - fov) * Math.min(1, dt * 4);

      // 눈과 방향을 차체에서 그대로 가져온다 → 차체가 기울어도 실내는 화면에서 제자리
      body.updateWorldMatrix(true, false);
      camera.position.set(0, seat.y, seat.z).applyMatrix4(body.matrixWorld);
      body.getWorldQuaternion(camera.quaternion);

      // 고개: 미끄러질 때 길 쪽을 조금 보고, 차체 기울기의 일부만 따라가고, 부딪히면 한 번 끄덕인다
      const hit = Math.min(1, Math.max(car.impact, car.wallHit * cfg.wallJolt, jolt));
      jolt = Math.max(0, jolt - dt * 3);
      nod += (hit * cfg.joltDeg * rad - nod) * Math.min(1, dt * (hit * cfg.joltDeg * rad > nod ? 16 : 5));
      head.set(cfg.pitchDeg * rad - nod - body.rotation.x * (1 - cfg.pitchFollow), car.yaw * (1 - cfg.headYaw), -body.rotation.z * (1 - cfg.rollFollow));
      camera.quaternion.multiply(turn.setFromEuler(head));

      const shown = fov + kick * kick * cfg.kickFov;
      if (Math.abs(camera.fov - shown) > 0.01) {
        camera.fov = shown;
        camera.updateProjectionMatrix();
      }
    },
  };
}
