// 부스터로 장애물을 부술 때 튀는 조각과 불꽃. 미리 만들어 둔 묶음을 돌려 쓴다 (새로 만들지 않아 폰에서도 가볍다).
import * as THREE from 'three';
import { propMaterial, emitMaterial } from './materials.js';

const GRAVITY = 16;

function createPool(scene, geometry, material, capacity) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // 조각마다 색을 다르게 쓰도록 준비
  scene.add(mesh);
  const items = Array.from({ length: capacity }, () => ({ life: 0, max: 1, size: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3() }));
  const dummy = new THREE.Object3D();
  let next = 0;
  return {
    items,
    spawn(limit) {
      next = (next + 1) % Math.max(1, Math.min(limit, capacity));
      return [items[next], next];
    },
    color(i, c) {
      mesh.setColorAt(i, c);
      mesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      let alive = 0;
      for (let i = 0; i < capacity; i++) {
        const s = items[i];
        if (s.life > 0) {
          s.life -= dt;
          s.v.y -= GRAVITY * dt;
          s.p.addScaledVector(s.v, dt);
          s.r.addScaledVector(s.w, dt);
          if (s.p.y < s.size * 0.4 && s.v.y < 0) {
            s.p.y = s.size * 0.4;
            s.v.y *= -0.35;
            s.v.x *= 0.7;
            s.v.z *= 0.85;
          }
        }
        const k = s.life > 0 ? s.size * Math.min(1, (s.life / s.max) * 3) : 0;
        if (k > 0) alive++;
        dummy.position.copy(s.p);
        dummy.rotation.set(s.r.x, s.r.y, s.r.z);
        dummy.scale.setScalar(k);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.visible = alive > 0;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createShards({ scene, shared, capacity }) {
  const chunks = createPool(scene, new THREE.BoxGeometry(1, 0.7, 0.85), propMaterial(shared, 0xffffff, 0.05), capacity);
  const sparks = createPool(scene, new THREE.BoxGeometry(0.5, 0.5, 1.6), emitMaterial(shared, new THREE.Color(6, 2.6, 0.7)), capacity);
  const white = new THREE.Color(1, 1, 1);
  const color = new THREE.Color();
  const rand = (a, b) => a + Math.random() * (b - a);
  let limit = capacity;
  let perSmash = 24;

  const each = (fn) => [chunks, sparks].forEach((p) => p.items.forEach(fn));
  return {
    setQuality({ shardMax, shardsPerSmash }) {
      limit = shardMax;
      perSmash = shardsPerSmash;
    },
    // o: { x, z, halfW, halfL, color, carX, speed(m/s), big, amount(양 배수), y(높이 범위) }
    burst(o) {
      const n = Math.ceil((o.big ? perSmash : perSmash * 0.5) * (o.amount || 1));
      for (const [pool, count, spark] of [[chunks, n, false], [sparks, Math.ceil(n * 0.6), true]]) {
        for (let i = 0; i < count; i++) {
          const [s, idx] = pool.spawn(limit);
          s.max = s.life = spark ? rand(0.35, 0.7) : rand(0.8, 1.5);
          s.size = spark ? rand(0.06, 0.16) : rand(0.18, o.big ? 0.85 : 0.4);
          s.p.set(o.x + rand(-o.halfW, o.halfW), o.y ? rand(o.y[0], o.y[1]) : rand(0.3, o.big ? 2.2 : 0.8), o.z + rand(-1, 1) * Math.min(o.halfL, 2));
          // 차와 비슷한 속도로 앞으로 튀어야 눈앞에서 흩어지는 것이 보인다. 옆으로는 차에서 멀어지는 쪽으로.
          const side = Math.sign(s.p.x - o.carX) || (Math.random() < 0.5 ? -1 : 1);
          s.v.set(side * rand(2, 13), o.y ? rand(-4, 3) : rand(2, 10), -o.speed * rand(0.8, 1.35) + rand(-3, 3));
          s.r.set(rand(0, 6), rand(0, 6), rand(0, 6));
          s.w.set(rand(-12, 12), rand(-12, 12), rand(-12, 12));
          if (spark) pool.color(idx, white);
          else pool.color(idx, color.set(o.color).multiplyScalar(rand(0.65, 1.15)));
        }
      }
    },
    // 차 바닥이 긁혀 뒤로 튀는 불꽃. o: { x, z(차 가운데), speed(m/s), n }
    scrape(o) {
      for (let i = 0; i < o.n; i++) {
        const [s, idx] = sparks.spawn(limit);
        s.max = s.life = rand(0.22, 0.5);
        s.size = rand(0.05, 0.12);
        s.p.set(o.x + rand(-0.65, 0.65), 0.06, o.z + rand(0.4, 2.1));
        s.v.set(rand(-3, 3), rand(0.6, 4), -o.speed * rand(0.55, 0.9)); // 차보다 느려 뒤로 처진다
        s.r.set(0, rand(-0.25, 0.25), 0); // 달리는 방향으로 길게
        s.w.set(0, 0, 0);
        sparks.color(idx, white);
      }
    },
    shiftZ(dz) {
      each((s) => (s.p.z += dz));
    },
    clear() {
      each((s) => (s.life = 0));
    },
    update(dt) {
      chunks.update(dt);
      sparks.update(dt);
    },
  };
}
