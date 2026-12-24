// 경쟁 차량: 정해진 빠르기로 코스를 달리는 상대들과 순위. 내 차의 규칙은 읽기만 하고 바꾸지 않는다. three.js 없음 → node 테스트.
// 수치는 data/rivals.json.
import { laneX } from './course.js';
import { createCar } from './carPhysics.js';
import { mulberry32 } from './rng.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 이 차로 부딪히지 않고 부스터 없이 달리면 걸리는 시간. 경쟁 차의 빠르기는 여기에 단계별 초를 더해 정한다
export function cleanRunSec(carCfg, track, lengthM) {
  const car = createCar(carCfg, track);
  const dt = 1 / 120;
  let t = 0;
  while (car.distance < lengthM && t < 600) {
    car.update(dt, { steer: 0, brake: false, boost: false });
    t += dt;
  }
  return t - (car.distance - lengthM) / Math.max(car.speed, 1);
}

export function createRivals({ game, track, cfg }) {
  const course = game.course;
  const car = game.car;
  const L = course.length;
  const jump = course.jump;
  const lanes = track.lanes;
  const half = (lanes * track.laneWidthM) / 2;
  const tau = cfg.launchSec;
  const base = (t) => t - tau * (1 - Math.exp(-t / tau)); // 속도 1로 달릴 때의 거리 (출발 가속 포함)
  const landD = jump.gapEnd + 12;
  const valid = (order) => Array.isArray(order) && order.length === cfg.cars.length + 1 && ['me', ...cfg.cars.map((c) => c.id)].every((id) => order.includes(id));
  let list = [];
  let active = false;
  let grid = cfg.defaultGrid;
  let elapsed = 0;
  let myPlace = 0; // 내가 도착한 순간의 순위
  let level = cfg.levels.find((l) => l.id === cfg.defaultLevel);
  const cleanOf = new Map(); // 차마다 한 번만 계산

  const distanceAt = (r, t) => r.d0 + r.cruise * base(t) + (t < r.T ? r.wob * L * Math.sin((TAU * r.k * t) / r.T) * Math.min(1, t / 6) : 0);
  const api = {
    events: [],
    get active() {
      return active;
    },
    get list() {
      return list;
    },
    // 출발 순번 (앞에서부터, 내 차는 'me')
    get grid() {
      return grid;
    },
    // 단계 (쉬움·보통·어려움)
    get level() {
      return level;
    },
    get total() {
      return cfg.cars.length + 1;
    },
    // 지금 내 순위 (1 = 맨 앞)
    get place() {
      if (myPlace) return myPlace;
      return 1 + list.filter((r) => r.finished || r.d > car.distance).length;
    },
    // order: 출발 순번, seed: 판마다 다른 컨디션, levelId: 단계
    start(order, seed = 1, levelId = cfg.defaultLevel) {
      level = cfg.levels.find((l) => l.id === levelId) || cfg.levels.find((l) => l.id === cfg.defaultLevel);
      if (!cleanOf.has(car.cfg)) cleanOf.set(car.cfg, cleanRunSec(car.cfg, track, L));
      const clean = cleanOf.get(car.cfg);
      grid = valid(order) ? order.slice() : cfg.defaultGrid.slice();
      const rnd = mulberry32(seed);
      const mySlot = grid.indexOf('me');
      const mid = (lanes - 1) / 2;
      list = cfg.cars.map((c, i) => {
        const slot = grid.indexOf(c.id);
        const T = clean + level.addSec[c.id] + (rnd() * 2 - 1) * cfg.formSec;
        const lane = slot % 2 ? Math.ceil(mid) : Math.floor(mid);
        const d0 = (mySlot - slot) * cfg.gridSpacingM;
        return { ...c, index: i, slot, T, cruise: L / base(T), d0, k: 2 + (i % 3), wob: cfg.wobble * (i % 2 ? -1 : 1), clock: 0, stun: 0, again: 0, hold: 0, lane, x: laneX(track, lane), d: d0, y: 0, speed: 0, lean: 0, finished: false, time: null };
      });
      elapsed = 0;
      myPlace = 0;
      active = true;
      api.events.length = 0;
    },
    // 이어 하기처럼 순위를 매길 수 없는 판
    stop() {
      active = false;
      list = [];
    },
    update(dt) {
      if (!active) return;
      const racing = game.phase === 'running';
      if (game.phase === 'finished' && !myPlace) myPlace = 1 + list.filter((r) => r.finished).length;
      if (game.phase === 'ready') return; // 출발 전
      elapsed += dt;
      for (const r of list) {
        // 받힌 뒤에는 시계가 잠깐 느리게 간다 (잃는 시간 = stun)
        const slow = Math.min(r.stun, dt * 0.6);
        r.stun -= slow;
        r.again -= dt;
        r.clock += dt - slow;
        const before = r.d;
        r.d = Math.max(before, distanceAt(r, r.clock));
        r.speed = (r.d - before) / dt;
        if (!r.finished && r.d >= L) {
          r.finished = true;
          r.time = elapsed - (r.d - L) / Math.max(r.speed, 1);
        }
        r.y = r.d < jump.rampStart ? 0 : r.d < jump.lip ? (r.d - jump.rampStart) * jump.slope : r.d < landD ? jumpArc((r.d - jump.lip) / (landD - jump.lip)) : 0;

        // 차선 고르기: 앞에 보이는 장애물, 곁에 있는 내 차, 앞선 경쟁 차를 피한다
        r.hold -= dt;
        if (r.hold <= 0) {
          const blocked = new Set();
          const block = (x, w) => {
            for (let l = 0; l < lanes; l++) if (Math.abs(laneX(track, l) - x) < w) blocked.add(l);
          };
          for (const o of course.obstacles) {
            if (o.gone) continue;
            const rel = o.d - r.d;
            if (rel > -(o.halfL + 4) && rel < cfg.dodge.lookM) block(o.x, o.halfW + cfg.dodge.marginM);
          }
          if (racing && car.distance - r.d > -7 && car.distance - r.d < 12) block(car.x, cfg.bump.widthM);
          for (const q of list) if (q !== r && q.d - r.d > 0 && q.d - r.d < 12) block(q.x, cfg.bump.widthM);
          let best = r.lane;
          let cost = blocked.has(r.lane) ? 99 : -1;
          for (let l = 0; l < lanes && cost >= 0; l++) {
            const c = Math.abs(laneX(track, l) - r.x);
            if (!blocked.has(l) && c < cost) [best, cost] = [l, c];
          }
          if (best !== r.lane) {
            r.lane = best;
            r.hold = cfg.dodge.holdSec;
          }
        }
        const step = cfg.dodge.lateralMs * dt * Math.min(1, r.speed / 30);
        const move = clamp(laneX(track, r.lane) - r.x, -step, step);
        r.x += move;
        r.lean += (clamp(move / Math.max(step, 1e-6), -1, 1) - r.lean) * Math.min(1, dt * 6);

        // 내 차와 겹치면 옆으로 비켜난다. 부스터로 받히면 뒤처진다. 내 차는 아무 영향도 받지 않는다
        if (racing && Math.abs(r.d - car.distance) < cfg.bump.lengthM && Math.abs(r.x - car.x) < cfg.bump.widthM && Math.abs(r.y - car.y) < 1.5) {
          r.x = clamp(r.x + (r.x >= car.x ? 1 : -1) * cfg.bump.pushMs * dt, -half + 1.1, half - 1.1);
          r.hold = 0;
          if (game.invincible && r.again <= 0) {
            r.stun += cfg.bump.lostSec;
            r.again = cfg.bump.againSec;
            api.events.push({ type: 'bump', rival: r });
          }
        }
      }
    },
    // 다섯 대의 순위표. 아직 달리는 차는 남은 거리로 도착 시간을 어림한다. 내가 도착하지 못했으면 맨 아래(time = null)
    results() {
      const rows = list.map((r) => ({ id: r.id, name: r.name, color: r.color, me: false, time: r.finished ? r.time : elapsed + (L - r.d) / r.cruise + r.stun }));
      const mine = { id: 'me', name: '나', me: true, time: game.phase === 'finished' ? game.time : null };
      rows.sort((a, b) => a.time - b.time);
      if (mine.time === null) rows.push(mine);
      else rows.splice(myPlace ? myPlace - 1 : rows.filter((r) => r.time < mine.time).length, 0, mine);
      return rows;
    },
  };
  function jumpArc(s) {
    return jump.lipHeight * (1 - s) + 4 * cfg.jumpHeightM * s * (1 - s);
  }
  return api;
}
