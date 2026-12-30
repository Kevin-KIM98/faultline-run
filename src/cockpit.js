// 운전석 실내: 계기판과 운전대. 앞 유리에는 틀을 그리지 않는다. 차체(carModel의 body)에 붙어 함께 기운다.
// 실제 차의 실내를 본뜨지 않은 독자 모양이고 로고가 없다. 운전석 시점일 때만 보인다.
import * as THREE from 'three';
import { rowAt } from './carShapes.js';

const UP = new THREE.Vector3(0, 1, 0);
function bar(a, b, r, mat) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 6), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, B.sub(A).normalize());
  return m;
}

// shape: carShapes의 모양, seat: 눈의 자리 { y, z }, cfg: vfx.json의 cockpit
// paint: 차체 재질, body: 차체 묶음 → 운전석 시점일 때 계기판 뒤쪽 차체를 잘라 내고 그 자리에 실내를 보인다
export function createCockpit({ shape, seat, cfg, paint, body }) {
  const group = new THREE.Group();
  group.visible = false;
  const trim = new THREE.MeshStandardMaterial({ color: 0x26262c, metalness: 0.1, roughness: 0.8 });
  const tub = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0, roughness: 0.95 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0.4, roughness: 0.5 });
  const spoke = new THREE.MeshStandardMaterial({ color: 0x34343a, metalness: 0.5, roughness: 0.45, emissive: 0x0a0a0c });
  const grip = new THREE.MeshStandardMaterial({ color: 0x505058, metalness: 0.1, roughness: 0.5, emissive: 0x121214 }); // 밤 코스에서도 보이게 조금 스스로 빛난다
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.3, 0.08), fog: false });
  const boostLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.16, 0.24), fog: false });
  const mark = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.7, 0.16), fog: false });
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  // 계기판: 차체 윗면보다 조금 높게, 눈에서 팔 길이만큼 앞
  const dashZ = seat.z - 0.68;
  const dashTop = Math.max(seat.y - 0.27, rowAt(shape.body, dashZ, 2) + 0.03);
  const half = rowAt(shape.cabin, seat.z, 1); // 실내 반폭
  const cutZ = dashZ + 0.19; // 이보다 뒤의 차체는 운전석 시점에서 그리지 않는다
  box(half * 2 + 0.16, 0.14, 0.4, trim, 0, dashTop - 0.07, dashZ);
  // 계기 덮개, 빛나는 계기, 부스터 표시등
  box(0.36, 0.055, 0.2, trim, 0, dashTop + 0.027, dashZ + 0.08);
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.02), light);
  dial.position.set(0, dashTop + 0.03, dashZ + 0.181);
  const boost = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.009), boostLight);
  boost.position.set(0, dashTop + 0.009, dashZ + 0.181);
  group.add(dial, boost);

  // 실내: 바닥, 옆벽, 계기판 아래 벽, 등받이 벽
  const floorY = 0.3;
  const sillY = rowAt(shape.cabin, seat.z, 4) + 0.02;
  const backZ = seat.z + 0.75;
  const len = backZ - cutZ;
  const midZ = (backZ + cutZ) / 2;
  box(half * 2 + 0.06, 0.02, len, tub, 0, floorY, midZ);
  for (const s of [-1, 1]) box(0.03, sillY - floorY, len, tub, s * (half + 0.015), (sillY + floorY) / 2, midZ);
  box(half * 2 + 0.06, dashTop - floorY, 0.03, tub, 0, (dashTop + floorY) / 2, cutZ);
  box(half * 2 + 0.06, sillY - floorY + 0.25, 0.03, tub, 0, (sillY + floorY) / 2 + 0.125, backZ);

  // 운전대: 조향에 맞춰 돈다. 꼭대기의 표시로 돌아간 정도가 보인다
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 8, 28), grip));
  wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.032, 0.016), spoke));
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.145, 0.016), spoke);
  stem.position.y = -0.08;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16).rotateX(Math.PI / 2), spoke);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.03, 0.03), mark);
  top.position.y = 0.16;
  wheel.add(stem, hub, top);
  const column = new THREE.Group();
  const wheelY = dashTop - 0.03;
  column.position.set(0, wheelY, seat.z - 0.43);
  column.rotation.x = -0.3; // 위쪽이 앞으로 누운 각도
  column.add(wheel);
  group.add(column, bar([0, wheelY, seat.z - 0.44], [0, dashTop - 0.09, dashZ + 0.12], 0.028, frame));

  // 앞 유리: 틀·기둥을 그리지 않는다. 유리 너머가 화면 끝까지 막힘 없이 보인다 (사용자 요청)

  // 차체 자르기: 평소에는 아무것도 자르지 않는 자리에 두고, 운전석 시점일 때만 계기판 뒤를 자른다
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
  const localCut = new THREE.Plane(new THREE.Vector3(0, 0, -1), cutZ);
  paint.clippingPlanes = [cut];

  const turn = (cfg.wheelTurnDeg * Math.PI) / 180;
  let level = 0;
  return {
    group,
    // 운전석 시점에서 흐려지지 않을 범위의 위쪽 끝 (보닛 앞머리, 차 기준 자리)
    hoodTip: [0, rowAt(shape.body, shape.body[0][0] + 0.35, 2), shape.body[0][0] + 0.35],
    // on: 지금 운전석 시점인가
    update(dt, car, on) {
      group.visible = on;
      if (on) {
        body.updateWorldMatrix(true, false);
        cut.copy(localCut).applyMatrix4(body.matrixWorld);
      } else cut.set(cut.normal.set(0, 1, 0), 1e6);
      wheel.rotation.z = -car.steer * turn;
      level += ((car.boosting ? 1 : 0) - level) * Math.min(1, dt * 8);
      boostLight.color.setRGB(0.1 + level * 0.4, 0.16 + level * 1.1, 0.24 + level * 1.9);
    },
  };
}
