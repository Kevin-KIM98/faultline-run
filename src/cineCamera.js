// 연출 카메라: 점프 앞모습, 도착 후 차를 돌아 앞에서 보는 장면. 추격 카메라가 자리를 잡은 뒤에 덮어쓴다.
import * as THREE from 'three';

export function createCineCamera(camera, cfg) {
  const look = new THREE.Vector3();
  const setFov = (fov) => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };
  return {
    apply(shot, car, carZ) {
      if (shot.name === 'jump') {
        const c = cfg.jump;
        const side = c.sideFromM + (c.sideToM - c.sideFromM) * shot.t;
        camera.position.set(car.x + side, car.y + c.heightM, carZ - c.distanceM);
        look.set(car.x, car.y + 0.75, carZ);
        camera.up.set(0.05, 1, 0);
        camera.lookAt(look);
        setFov(c.fov);
      } else {
        // 도착: 뒤 → 옆 → 앞으로 부드럽게 돈다. 벽에 닿지 않게 빈 쪽으로 돈다.
        const c = cfg.finish;
        const e = shot.t * shot.t * (3 - 2 * shot.t);
        const a = e * c.turnDeg * (Math.PI / 180) * (car.x > 0 ? -1 : 1);
        const dist = 6.6 + (c.distanceM - 6.6) * e;
        camera.position.set(car.x + Math.sin(a) * dist, 2.15 + (c.heightM - 2.15) * e, carZ + Math.cos(a) * dist);
        look.set(car.x, 0.8 + (1 - e) * 0.1, carZ - 14 * (1 - e));
        camera.up.set(0, 1, 0);
        camera.lookAt(look);
        setFov(camera.fov + (c.fov - camera.fov) * e);
      }
    },
  };
}
