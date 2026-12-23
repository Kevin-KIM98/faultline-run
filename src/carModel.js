// 임시 차: 코드로 만든 독자 형태의 쐐기형 차 (실제 차종을 본뜨지 않음, 로고·글자 없음)
// 앞 = -Z, 오른쪽 = +X, 바퀴 바닥이 y = 0
import * as THREE from 'three';
import { makeSoftDotTexture } from './shared.js';

function extrudeProfile(points, width, bevel) {
  const shape = new THREE.Shape();
  points.forEach((p, i) => {
    if (i === 0) shape.moveTo(p[0], p[1]);
    else if (p.length === 4) shape.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else shape.lineTo(p[0], p[1]);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(-Math.PI / 2); // 옆모습의 가로축 → 차 길이 방향
  geo.computeVertexNormals();
  return geo;
}

export function createCarModel(cfg) {
  const W = cfg.size.widthM;
  const root = new THREE.Group(); // 위치·방향
  const body = new THREE.Group(); // 기울어짐
  root.add(body);

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0x0f8fa8,
    metalness: 0.55,
    roughness: 0.32,
    clearcoat: 0.6,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.75,
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.9, roughness: 0.24, envMapIntensity: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0.3, roughness: 0.6 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x050506, metalness: 0.0, roughness: 0.85 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.3 });

  // 차체 (옆모습: 앞이 -2.3, 뒤가 +2.3)
  const shell = new THREE.Mesh(
    extrudeProfile(
      [
        [-2.3, 0.27],
        [-2.27, 0.46],
        [-1.6, 0.63, -0.85, 0.71],
        [-0.7, 0.75],
        [1.4, 0.8],
        [2.18, 0.86],
        [2.3, 0.8],
        [2.27, 0.44],
        [1.85, 0.24],
        [-2.0, 0.2],
      ],
      W - 0.1,
      0.07,
    ),
    paint,
  );
  body.add(shell);

  // 유리 지붕 (차체보다 좁게)
  const canopy = new THREE.Mesh(
    extrudeProfile(
      [
        [-0.82, 0.72],
        [-0.08, 1.1],
        [0.4, 1.17, 0.9, 1.08],
        [1.8, 0.82],
      ],
      W - 0.5,
      0.1,
    ),
    glass,
  );
  body.add(canopy);

  // 지붕 색 띠
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 1.0, 0.03, 0.75), paint);
  roof.position.set(0, 1.135, 0.42);
  body.add(roof);

  // 앞 날개·옆 치마·뒤 디퓨저 (검은 부품)
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(W - 0.05, 0.05, 0.4), dark);
  splitter.position.set(0, 0.2, -2.2);
  body.add(splitter);
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 2.3), dark);
    skirt.position.set(s * (W / 2 - 0.03), 0.22, 0);
    body.add(skirt);
    // 바퀴집 (검은 원판으로 흉내)
    for (const z of [-1.45, 1.42]) {
      const arch = new THREE.Mesh(new THREE.CircleGeometry(0.47, 24), dark);
      arch.position.set(s * (W / 2 - 0.045 + 0.002), 0.36, z);
      arch.rotation.y = (s * Math.PI) / 2;
      body.add(arch);
    }
  }
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.2, 0.3), dark);
  diffuser.position.set(0, 0.33, 2.25);
  body.add(diffuser);

  // 뒷날개
  const wing = new THREE.Mesh(new THREE.BoxGeometry(W - 0.25, 0.04, 0.36), dark);
  wing.position.set(0, 1.04, 2.05);
  wing.rotation.x = -0.12;
  body.add(wing);
  for (const s of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.16), dark);
    strut.position.set(s * 0.55, 0.93, 2.05);
    body.add(strut);
  }

  // 후미등 (가로 한 줄) · 전조등
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.12, 0.08), fog: false });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.26, 0.03), dark);
  panel.position.set(0, 0.64, 2.365);
  body.add(panel);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(W - 0.42, 0.055, 0.04), tailMat);
  tail.position.set(0, 0.71, 2.385);
  body.add(tail);
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.6, 3.0), fog: false });
  for (const s of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.05), headMat);
    head.position.set(s * 0.62, 0.5, -2.36);
    body.add(head);
  }

  // 배기구와 부스터 불꽃
  const flameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.5, 1.6, 4.0),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const flames = [];
  for (const s of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 12), rim);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(s * 0.22, 0.42, 2.37);
    body.add(pipe);
    const fGeo = new THREE.ConeGeometry(0.08, 1.0, 10, 1, true);
    fGeo.translate(0, 0.5, 0);
    fGeo.rotateX(Math.PI / 2); // 꼭짓점이 뒤(+Z)를 향하게
    const flame = new THREE.Mesh(fGeo, flameMat);
    flame.position.set(s * 0.22, 0.42, 2.43);
    body.add(flame);
    flames.push(flame);
  }

  // 바퀴
  const wheels = [];
  const R = 0.35;
  const tireGeo = new THREE.CylinderGeometry(R, R, 0.3, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(R * 0.62, R * 0.62, 0.31, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.32, R * 1.2, 0.07);
  for (const z of [-1.45, 1.42]) {
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); // 조향
      pivot.position.set(s * (W / 2 - 0.17), R, z);
      const spin = new THREE.Group(); // 회전
      spin.add(new THREE.Mesh(tireGeo, tire));
      spin.add(new THREE.Mesh(rimGeo, rim));
      spin.add(new THREE.Mesh(spokeGeo, dark));
      pivot.add(spin);
      root.add(pivot);
      wheels.push({ pivot, spin, front: z < 0, side: s });
    }
  }

  // 차 아래 그림자 (해가 앞에 있어 뒤로 조금 길다)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.7, 4.6 * 1.55),
    new THREE.MeshBasicMaterial({ map: makeSoftDotTexture(0.25, 1.6), color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false, fog: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.03, 0.5);
  shadow.renderOrder = 1;
  root.add(shadow);
  const shadowOpacity = shadow.material.opacity;

  let wheelAngle = 0;
  let roll = 0;
  let pitch = 0;
  let flameLevel = 0;

  return {
    root,
    shadow,
    rearWheelOffsets: [
      [-(W / 2 - 0.17), 1.6],
      [W / 2 - 0.17, 1.6],
    ],
    frontWheelOffsets: [
      [-(W / 2 - 0.17), -1.25],
      [W / 2 - 0.17, -1.25],
    ],
    update(dt, car, time) {
      root.position.x = car.x;
      root.position.y = car.y;
      root.rotation.y = -car.yaw;
      // 그림자는 노면에 남고, 높이 뜨면 흐려진다 (끊긴 도로 위·추락 중에는 숨긴다)
      shadow.position.y = 0.03 - car.y;
      shadow.visible = car.y > -0.01;
      shadow.material.opacity = shadowOpacity * Math.max(0.25, 1 - car.y / 8);
      // 차체 기울어짐: 옆으로 쏠림, 가속·제동 시 앞뒤 끄덕임
      const rollTarget = car.steer * cfg.steering.bodyRollDeg * (Math.PI / 180) * Math.min(1, car.speed / 30) + car.slip * 0.12;
      roll += (rollTarget - roll) * Math.min(1, dt * 7);
      const pitchTarget = car.airborne ? Math.max(-0.22, Math.min(0.14, car.vy * 0.012)) : car.braking ? 0.022 : car.boosting ? -0.03 : -0.008 * (1 - Math.min(1, car.speed / car.vTop));
      pitch += (pitchTarget - pitch) * Math.min(1, dt * 6);
      body.rotation.z = roll;
      body.rotation.x = pitch;
      body.position.y = Math.sin(time * 31) * 0.004 * Math.min(1, car.speed / 40);

      wheelAngle -= (car.speed / R) * dt;
      for (const w of wheels) {
        w.spin.rotation.x = wheelAngle;
        if (w.front) w.pivot.rotation.y = -car.steer * 0.32 + car.slip * 0.9;
      }

      tailMat.color.setRGB(2.2, 0.12, 0.08).multiplyScalar(car.braking ? 2.6 : 1.0);
      flameLevel += ((car.boosting ? 1 : 0) - flameLevel) * Math.min(1, dt * 10);
      flameMat.opacity = flameLevel;
      const len = flameLevel * (1.2 + Math.sin(time * 70) * 0.25 + Math.sin(time * 113) * 0.15);
      for (const f of flames) {
        f.visible = flameLevel > 0.02;
        f.scale.set(1 + flameLevel * 0.4, 1 + flameLevel * 0.4, Math.max(0.01, len));
      }
    },
  };
}
