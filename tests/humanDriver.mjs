// 사람을 흉내 낸 운전자: 늦게 보고(반응 시간), 눈앞의 위험만 피하고, 가끔 한눈을 판다.
// 반응 시간이 0인 자동 운전(createBot)으로는 "사람이 피할 수 있는가"를 알 수 없어서 따로 둔다.
import { laneX } from '../src/course.js';
import { mulberry32 } from '../src/rng.js';

export function createHumanDriver(game, track, seed, { reactMin = 0.35, reactMax = 0.6, sightM = 200, lapse = 0.08, aimErrM = 0, handLagSec = 0, wrongPick = 0, useBoost = false } = {}) {
  const rnd = mulberry32(seed);
  const car = game.car;
  const halfW = car.cfg.size.widthM / 2;
  const seenAt = new Map(); // 장애물마다 알아차리는 시각
  let target = 1 + Math.floor(rnd() * 2);
  let aim = 0; // 차선 가운데에서 벗어나 겨냥한 거리
  const hand = []; // 손이 늦게 따라오는 만큼 쌓아 두는 조향값
  return function read() {
    const now = game.time;
    const threats = [];
    for (const o of game.course.obstacles) {
      if (o.gone || o.hit) continue;
      if (o.type === 'blast' && o.state !== 'warn' && o.state !== 'blast') continue;
      if (o.type === 'falling' && o.state === 'idle') continue;
      const near = o.d - o.halfL - car.distance - car.cfg.size.lengthM / 2;
      if (o.d + o.halfL < car.distance - 3 || near > sightM) continue;
      if (!seenAt.has(o)) seenAt.set(o, now + reactMin + rnd() * (reactMax - reactMin) + (rnd() < lapse ? 0.5 : 0));
      if (now >= seenAt.get(o)) threats.push({ o, near });
    }
    threats.sort((a, b) => a.near - b.near);
    const blocks = (l, t) => Math.abs(laneX(track, l) - t.o.x) < halfW + t.o.halfW + 0.2;
    // 눈앞의 줄부터 처리한다: 그 줄을 지나기 전에는 다음 줄을 보고 옆으로 움직이지 않는다
    const nearest = threats.filter((t) => t.near - threats[0].near < 20);
    const first = nearest.find((t) => blocks(target, t));
    if (first) {
      // 막힌 것을 봤다: 그 줄에서 비어 있는 가장 가까운 차선으로 
      const free = [];
      for (let l = 0; l < track.lanes; l++) if (!nearest.some((t) => blocks(l, t))) free.push(l);
      const here = car.x / track.laneWidthM + (track.lanes - 1) / 2;
      free.sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
      // 서툴면 가끔 가까운 쪽 대신 다른 빈 차선을 고른다
      if (free.length) target = free[rnd() < wrongPick ? Math.floor(rnd() * free.length) : 0];
      aim = (rnd() * 2 - 1) * aimErrM;
    }
    const dx = laneX(track, target) + aim - car.x;
    const toLip = game.course.jump.lip - car.distance;
    const boost = useBoost && car.boostPct >= 30 && !car.boosting && toLip > 0 && toLip < 400;
    hand.push(Math.max(-1, Math.min(1, (dx - car.lateralVel * 0.1) / 1.4)));
    const steer = hand.length > handLagSec * 120 ? hand.shift() : 0;
    return { steer, brake: false, boost };
  };
}

// 솜씨별 설정. 조향 지연·조준 오차는 폰에서 손가락으로 끄는 조작을 어림한 값이다 (실제 사람을 잰 값이 아님).
export const DRIVERS = {
  능숙: {},
  보통: { reactMin: 0.45, reactMax: 0.75, lapse: 0.12, aimErrM: 0.7, handLagSec: 0.12, wrongPick: 0.15 },
  서툼: { reactMin: 0.55, reactMax: 0.95, lapse: 0.2, aimErrM: 1.0, handLagSec: 0.18, wrongPick: 0.3 },
};
