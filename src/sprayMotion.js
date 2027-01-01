// 물보라 알갱이의 움직임: 어디서 얼마나 튀고, 어떻게 뒤로 처지는지. three.js 없음 → node 테스트.
// 내보내기(emitFrom)는 차 한 대마다 부르고, 움직이기(step)는 한 화면에 한 번만 부른다.
// (움직이기를 차마다 부르면 알갱이가 몇 배 빨리 날아가 차보다 앞에 뜬다.)

const AVG_LIFE = 0.75; // 초
const KEEP_MIST = [0.8, 0.92]; // 물안개가 차 속도를 따라가는 비율
const KEEP_DROP = [0.62, 0.88]; // 물방울
export const MAX_KEEP = KEEP_MIST[1];

export function createSprayMotion(capacity, random = Math.random) {
  const pos = new Float32Array(capacity * 3);
  const age = new Float32Array(capacity).fill(1); // 0 → 1 (1이면 사라짐)
  const size = new Float32Array(capacity);
  const vel = new Float32Array(capacity * 3);
  const life = new Float32Array(capacity).fill(1);
  let max = capacity;
  let cursor = 0;
  let carry = 0;

  function emit(x, y, z, vx, vy, vz, s, lifeSec) {
    const i = cursor;
    cursor = (cursor + 1) % max;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    vel[i * 3] = vx;
    vel[i * 3 + 1] = vy;
    vel[i * 3 + 2] = vz;
    size[i] = s;
    age[i] = 0;
    life[i] = lifeSec;
  }

  return {
    pos,
    age,
    size,
    get max() {
      return max;
    },
    setMax(n) {
      max = Math.min(capacity, n);
      cursor = 0;
      age.fill(1);
    },
    shiftZ(dz) {
      for (let i = 0; i < max; i++) pos[i * 3 + 2] += dz;
    },
    clear() {
      age.fill(1);
    },
    // 차 한 대의 바퀴에서 새 알갱이를 낸다.
    // wheels: [{x, z, amount, push}] (세계 좌표), carSpeed m/s, lateralVel m/s
    // share: 전체 입자 가운데 이 차가 쓰는 몫, grow: 알갱이 크기 배수 (몫이 적은 차는 알갱이를 키워야 보인다)
    emitFrom(dt, wheels, carSpeed, lateralVel, share = 1, grow = 1) {
      const speedRatio = Math.min(1, carSpeed / 80);
      // 속도가 붙을수록 많이. 최대 개수를 넘지 않게 초당 방출량을 정한다
      const rate = (max / AVG_LIFE) * share * Math.min(1, Math.max(0, speedRatio - 0.08) * 1.25);
      carry += rate * dt;
      let count = Math.floor(carry);
      carry -= count;
      const total = wheels.reduce((s, w) => s + w.amount, 0) || 1;
      while (count-- > 0) {
        let pick = random() * total;
        let w = wheels[0];
        for (const c of wheels) {
          pick -= c.amount;
          if (pick <= 0) {
            w = c;
            break;
          }
        }
        const mist = random() < 0.35;
        const range = mist ? KEEP_MIST : KEEP_DROP;
        const keep = range[0] + random() * (range[1] - range[0]); // 차 속도를 얼마나 따라가나
        const spread = (random() - 0.5) * (mist ? 5 : 2.6);
        // 이번 프레임 동안 바퀴가 지나온 자리에 고르게 뿌린다. 현재 자리에만 뿌리면 fps가 낮을 때 물보라가 차보다 앞에 생겨 길을 가린다.
        const u = random();
        emit(
          w.x + (random() - 0.5) * 0.3,
          0.05 + random() * 0.1,
          w.z + random() * 0.4 + carSpeed * dt * (u + keep * (1 - u)),
          spread + lateralVel * 0.6 + (w.push || 0),
          (mist ? 0.8 : 1.6) + random() * (2.2 + speedRatio * 3.0),
          -carSpeed * keep,
          (mist ? 0.4 + random() * 0.3 : 0.1 + random() * 0.14) * grow,
          AVG_LIFE * (0.6 + random() * 0.8),
        );
      }
    },
    // 살아 있는 알갱이를 모두 한 번 움직인다. 한 화면에 한 번만 부른다.
    // carSpeed = 내 차의 지금 속도(m/s): 차가 부딪히거나 브레이크로 갑자기 느려지면, 먼저 튄 알갱이가 옛 속도로 날아가
    // 차를 앞지르지 않도록 앞으로 가는 속도를 그 아래로 묶는다 (공기에 밀려 처지는 것으로 보인다).
    step(dt, carSpeed = Infinity) {
      const fastest = -carSpeed * MAX_KEEP; // 앞(-Z)으로 가는 속도의 한계
      for (let i = 0; i < max; i++) {
        if (age[i] >= 1) continue;
        age[i] += dt / life[i];
        if (age[i] >= 1) {
          age[i] = 1;
          continue;
        }
        const j = i * 3;
        vel[j + 1] -= 6.5 * dt;
        const drag = 1 - Math.min(1, dt * 1.6);
        vel[j] *= drag;
        if (vel[j + 2] < fastest) vel[j + 2] = fastest;
        pos[j] += vel[j] * dt;
        pos[j + 1] += vel[j + 1] * dt;
        pos[j + 2] += vel[j + 2] * dt;
        if (pos[j + 1] < 0.02) {
          pos[j + 1] = 0.02;
          vel[j + 1] = 0;
        }
      }
    },
  };
}
