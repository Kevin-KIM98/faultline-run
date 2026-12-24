// 부스터 연출: 발동 충격파 고리, 보호막 빛, 미등 빛줄기, 푸른 불티. 보기만 하는 연출이다 (규칙은 읽기만 한다).
// 수치는 data/vfx.json의 boost. 차 자리에 붙어 다니므로 휘는 셰이더가 필요 없다.
import * as THREE from 'three';

const glow = (frag, uniforms, side = THREE.FrontSide) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec2 vUv;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uLevel; uniform float uTime; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec2 vUv;\n${frag}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side,
  });

// cfg: vfx.json의 boost, widthM: 차 너비, lampX·lampY·rearZ: 미등 자리
export function createBoostFx({ scene, cfg, vfx, widthM, rearZ = 2.2 }) {
  const group = new THREE.Group();
  scene.add(group);
  const U = (color) => ({ uLevel: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(...color) } });

  // 보호막: 차를 감싼 길쭉한 껍질. 윤곽만 빛나고 줄무늬가 뒤로 흐른다
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 14),
    glow(/* glsl */ `void main() {
      float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
      float band = 0.55 + 0.45 * sin(vP.z * 11.0 + uTime * 30.0);
      gl_FragColor = vec4(uColor * rim * band * uLevel, 1.0);
    }`, U(cfg.shield.color)),
  );
  shield.scale.set(widthM * 0.74, 0.86, 3.0);
  shield.position.set(0, 0.55, 0.1);
  // 미등에서 뒤로 이어지는 빛줄기
  const trailMat = glow(/* glsl */ `void main() {
      float side = smoothstep(0.0, 0.45, vUv.x) * smoothstep(1.0, 0.55, vUv.x);
      float fade = pow(1.0 - vUv.y, 1.6) * (0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 50.0));
      gl_FragColor = vec4(uColor * side * fade * uLevel, 1.0);
    }`, U(cfg.trail.color), THREE.DoubleSide);
  const trailGeo = new THREE.PlaneGeometry(cfg.trail.widthM, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5); // 뒤(+Z)로 뻗는다. uv.y = 1이 차 쪽
  trailGeo.attributes.uv.array.forEach((v, i, a) => i % 2 && (a[i] = 1 - v));
  const trails = [-1, 1].map((s) => {
    const m = new THREE.Mesh(trailGeo, trailMat);
    m.position.set(s * widthM * 0.36, 0.66, rearZ);
    return m;
  });
  // 발동 순간 노면 위로 퍼지는 충격파 고리
  const ringMat = glow(/* glsl */ `void main() {
      float edge = smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
      gl_FragColor = vec4(uColor * edge * uLevel, 1.0);
    }`, U(cfg.ring.color), THREE.DoubleSide);
  const ringGeo = new THREE.RingGeometry(0.86, 1, 48, 1).rotateX(-Math.PI / 2);
  { // 안쪽 0 → 바깥 1
    const p = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setY(i, (Math.hypot(p.getX(i), p.getZ(i)) - 0.86) / 0.14);
  }
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.08;
  for (const m of [shield, ring, ...trails]) {
    m.frustumCulled = false;
    m.renderOrder = 6;
    m.visible = false;
    group.add(m);
  }

  let level = 0;
  let kick = 0; // 발동 순간 1 → 0
  let ringT = 9;
  let was = false;
  let carry = 0;
  const rand = (a, b) => a + Math.random() * (b - a);
  return {
    group,
    get level() {
      return level;
    },
    get kick() {
      return kick;
    },
    reset() {
      level = kick = 0;
      ringT = 9;
      was = false;
    },
    // dt: 게임 안의 시간. x·y·z: 차의 화면 자리
    update(dt, car, z, time) {
      if (car.boosting && !was) {
        kick = 1;
        ringT = 0;
      }
      was = car.boosting;
      level += ((car.boosting ? 1 : 0) - level) * Math.min(1, dt * 7);
      kick = Math.max(0, kick - dt * cfg.kickDecay);
      ringT += dt;
      group.position.set(car.x, Math.max(car.y, 0), z);
      group.rotation.y = -car.yaw;
      const on = level > 0.02;
      shield.visible = on;
      shield.material.uniforms.uLevel.value = level * cfg.shield.strength * (1 + kick * 1.5);
      shield.material.uniforms.uTime.value = time;
      for (const t of trails) {
        t.visible = on;
        t.scale.z = Math.max(0.01, level * cfg.trail.lengthM);
      }
      trailMat.uniforms.uLevel.value = level;
      trailMat.uniforms.uTime.value = time;
      const k = ringT / cfg.ring.sec;
      ring.visible = k < 1;
      if (ring.visible) {
        ring.scale.setScalar(1 + (cfg.ring.radiusM - 1) * (1 - (1 - k) * (1 - k)));
        ringMat.uniforms.uLevel.value = (1 - k) * (1 - k) * 1.6;
      }
      // 차 뒤로 흩어지는 푸른 불티 (길 가운데를 가리지 않게 작고 짧게)
      if (car.boosting && !car.airborne) {
        carry += dt * cfg.embers.perSec;
        for (; carry >= 1; carry--) {
          vfx.spawn({ x: car.x + rand(-0.6, 0.6), y: rand(0.25, 0.7), d: car.distance - rearZ - rand(0, 1.5), vx: rand(-1.6, 1.6), vy: rand(0.3, 2.2), vd: car.speed * rand(0.35, 0.6), life: rand(0.22, 0.42), from: 0.18, to: rand(0.5, 0.9), opacity: 0.8, drag: 1.2, rise: 0.4, color: cfg.embers.color });
        }
      }
    },
  };
}
