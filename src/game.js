// 한 판의 규칙: 붕괴 추격, 충돌·내구도, 점프, 성공·실패, 이어 하기. (화면과 무관, node에서 테스트)
import { createCar, KMH } from './carPhysics.js';
import { buildCourse, isSolid, laneX } from './course.js';

// 별점: 도착 1, 시간 안에 2, 더 빠르고 차도 멀쩡하면 3
export function starsFor(st, time, durability) {
  if (time <= st.threeStarSec && durability >= st.threeStarDurability) return 3;
  return time <= st.twoStarSec ? 2 : 1;
}

export function createGame({ carCfg, track, courseCfg }) {
  const course = buildCourse(courseCfg, track);
  const car = createCar(carCfg, track);
  const cc = courseCfg.collapse;
  const jumpCfg = courseCfg.jump;
  const carHalfW = carCfg.size.widthM / 2;
  const carHalfL = carCfg.size.lengthM / 2;
  const cityEnd = courseCfg.sections[0].endM;
  const continueFromM = courseCfg.sections[3].startM; // 4구간 이후 실패하면 이어 하기 가능

  const game = {
    car,
    course,
    phase: 'ready', // ready → running → finished | failed
    time: 0,
    durability: courseCfg.durability,
    collapseD: -cc.startGapM,
    collapseKmh: cc.baseKmh,
    failReason: null, // caught | wrecked | fall
    continued: false,
    sectionIndex: 0,
    stars: 0,
    falling: false,
    takeoffD: 0,
    invulnerable: 0,
    boostGrace: 0, // 부스터가 꺼진 뒤에도 잠깐 남는 무적 시간
    checkpoint: null,
    stats: { jumpDistance: 0, hits: 0, nearMisses: 0, smashed: 0 },
    events: [],

    get gap() {
      return car.distance - game.collapseD;
    },
    get remaining() {
      return Math.max(0, course.length - car.distance);
    },
    get canContinue() {
      return game.phase === 'failed' && car.distance >= continueFromM && !!game.checkpoint;
    },
    // 부스터 무적: 켜진 동안 + 꺼진 직후 잠깐
    get invincible() {
      return car.boosting || game.boostGrace > 0;
    },
    // 붕괴가 얼마나 가까운가 (0 = 여유, 1 = 바로 뒤)
    get danger() {
      return Math.max(0, Math.min(1, 1 - game.gap / cc.dangerGapM));
    },

    // 차 고르는 화면으로: 출발선에 세워 둔다
    ready() {
      game.start();
      game.phase = 'ready';
      game.events = [];
    },
    start() {
      car.reset();
      course.reset();
      Object.assign(game, { phase: 'running', time: 0, durability: courseCfg.durability, collapseD: -cc.startGapM, collapseKmh: cc.baseKmh, failReason: null, continued: false, sectionIndex: 0, stars: 0, falling: false, invulnerable: 0, boostGrace: 0, checkpoint: null });
      game.stats = { jumpDistance: 0, hits: 0, nearMisses: 0, smashed: 0 };
      game.events = [{ type: 'section', index: 0 }];
    },

    // 4구간 직전에서 다시 시작 (기록은 남기지 않는다)
    continueFromCheckpoint() {
      const cp = game.checkpoint;
      if (!cp) return false;
      const ck = courseCfg.checkpoint;
      car.reset();
      course.reset();
      car.distance = ck.atM;
      car.speed = ck.speedKmh * KMH;
      car.boostPct = cp.boostPct;
      for (const o of course.obstacles) if (o.d0 < ck.atM) o.gone = true;
      Object.assign(game, { phase: 'running', time: cp.time, durability: Math.max(cp.durability, ck.minDurability), collapseD: ck.atM - cc.startGapM, collapseKmh: cc.baseKmh, failReason: null, continued: true, sectionIndex: course.sectionIndexAt(ck.atM), stars: 0, falling: false, invulnerable: 0, boostGrace: 0 });
      game.stats = { ...cp.stats };
      game.events = [{ type: 'section', index: game.sectionIndex }];
      return true;
    },

    fail(reason) {
      if (game.phase !== 'running') return;
      game.phase = 'failed';
      game.failReason = reason;
      game.events.push({ type: 'fail', reason });
    },

    hit(o, overlapW) {
      let cls = o.cls;
      // 살짝 스친 큰 장애물은 작은 충돌로 친다 (기획서의 "정면 충돌"만 큰 피해)
      if (cls === 'big' && overlapW < courseCfg.collision.headOnOverlapM) cls = 'small';
      const c = courseCfg.collision[cls];
      car.speed *= 1 - c.speedLossPct / 100;
      const damage = Math.round(c.damage * car.cfg.body.damageMult); // 차마다 튼튼함이 다르다
      game.durability = Math.max(0, game.durability - damage);
      o.hit = true;
      car.impact = 1;
      game.invulnerable = courseCfg.collision.invulnerableSec;
      game.stats.hits++;
      game.events.push({ type: 'hit', cls, damage, obstacle: o });
      if (game.durability <= 0) game.fail('wrecked');
    },

    // 무적 상태로 부딪힘: 부술 수 있는 것은 부수고, 균열·구덩이·폭발은 피해 없이 지나간다
    smash(o) {
      o.hit = true;
      if (!courseCfg.shapes[o.type].breakable) return;
      o.gone = true;
      car.impact = Math.max(car.impact, o.cls === 'big' ? 0.5 : 0.25);
      game.stats.smashed++;
      game.events.push({ type: 'smash', obstacle: o, d: o.d, x: o.x, carX: car.x, speed: car.speed });
    },

    update(dt, input) {
      if (game.phase === 'ready') return;
      if (game.phase !== 'running') {
        // 끝난 뒤: 성공이면 서서히 멈추고, 실패면 그 자리에서 추락·정지
        if (game.phase === 'finished') {
          // 도착 후에는 완전히 멈출 때까지 줄인다 (브레이크 최저 속도 무시)
          car.braking = true;
          car.boosting = false;
          car.speed = Math.max(0, car.speed - 32 * dt);
          car.distance += car.speed * dt;
          car.lateralVel = 0;
        }
        else if (game.falling) {
          car.vy -= jumpCfg.gravityMs2 * dt;
          car.y += car.vy * dt;
          car.distance += car.speed * dt * 0.5;
        } else car.speed = Math.max(0, car.speed - 60 * dt);
        return;
      }

      const prevD = car.distance;
      const v = car.speed;
      // 커브: 속도가 빠를수록 바깥으로 더 밀린다
      const push = -course.curvatureAt(car.distance) * v * v * courseCfg.curvePushSec;
      car.update(dt, { steer: input.steer, brake: input.brake, boost: input.boost, push });
      game.time += dt;
      if (game.invulnerable > 0) game.invulnerable -= dt;
      if (car.boosting) game.boostGrace = courseCfg.collision.boostGraceSec;
      else if (game.boostGrace > 0) game.boostGrace -= dt;

      // ── 점프대와 끊긴 도로
      const jump = course.jump;
      if (!car.airborne) {
        if (prevD < jump.lip && car.distance >= jump.lip) {
          car.airborne = true;
          car.y = jump.lipHeight;
          car.vy = car.speed * jump.sin;
          game.takeoffD = jump.lip;
          game.events.push({ type: 'takeoff', speedKmh: car.speedKmh });
        } else car.y = course.groundAt(car.distance) || 0;
      } else {
        car.vy -= jumpCfg.gravityMs2 * dt;
        car.y += car.vy * dt;
        const ground = course.groundAt(car.distance);
        if (ground === null) {
          if (car.y < 0) game.falling = true; // 건너편에 닿기 전에 노면 아래로 내려갔다
        } else if (!game.falling && car.y <= ground) {
          car.y = ground;
          car.vy = 0;
          car.airborne = false;
          game.stats.jumpDistance = car.distance - game.takeoffD;
          car.impact = Math.max(car.impact, 0.6);
          game.events.push({ type: 'land', distance: game.stats.jumpDistance });
        }
        if (game.falling && car.y < -jumpCfg.fallFailDepthM) {
          game.fail('fall');
          return;
        }
      }

      // ── 붕괴선: 멀어지면 빨라지고, 바짝 붙으면 느려진다
      const gap = car.distance - game.collapseD;
      game.collapseKmh = gap > cc.farGapM ? cc.farKmh : gap < cc.nearGapM ? cc.nearKmh : cc.baseKmh;
      game.collapseD += game.collapseKmh * KMH * dt;
      if (game.collapseD >= car.distance - carHalfL) {
        game.fail('caught');
        return;
      }

      // ── 장애물
      const tr = courseCfg.traffic;
      const fa = courseCfg.falling;
      const ex = courseCfg.explosion;
      const nm = courseCfg.nearMiss;
      for (const o of course.obstacles) {
        if (o.gone) continue;
        if (o.d + o.halfL < game.collapseD) {
          o.gone = true;
          continue;
        }
        let rel = o.d - car.distance; // 앞에 있으면 +
        if (o.type === 'traffic') {
          if (!o.active && rel < tr.activateM) o.active = true;
          if (o.active && !o.hit) {
            // 앞줄에 가까워지면 앞줄도 출발시킨다. 천천히 달려도 두 줄이 겹쳐 길을 막지 않는다.
            for (const n of course.obstacles) if (n.type === 'traffic' && !n.active && n.row === o.row + 1 && n.d - o.d < tr.minRowGapM) n.active = true;
            o.d += tr.speedKmh * KMH * dt;
            rel = o.d - car.distance;
            if (o.d > cityEnd) {
              o.gone = true; // 도심을 벗어나면 빠진다 (다음 구간 잔해와 겹쳐 길이 막히지 않게)
              continue;
            }
          }
        } else if (o.type === 'falling') {
          if (o.state === 'idle' && rel < fa.triggerM) {
            o.state = 'falling';
            o.timer = 0;
            game.events.push({ type: 'fallingStart', obstacle: o });
          }
          if (o.state === 'falling') {
            o.timer += dt;
            const t = Math.min(1, o.timer / fa.fallSec);
            o.y = fa.heightM * (1 - t * t);
            if (t >= 1) {
              o.state = 'landed';
              o.y = 0;
              game.events.push({ type: 'fallingLand', obstacle: o });
            }
          }
        } else if (o.type === 'blast') {
          // 예고는 차가 닿기 조금 전에 터지도록 잡는다 (폭발이 눈앞에서 보이게)
          if (o.state === 'idle' && rel <= car.speed * (ex.warnSec + ex.leadSec) && rel > -o.halfL) {
            o.state = 'warn';
            o.timer = 0;
            game.events.push({ type: 'blastWarn', obstacle: o });
          } else if (o.state === 'warn') {
            o.timer += dt;
            if (o.timer >= ex.warnSec) {
              o.state = 'blast';
              o.timer = 0;
              game.events.push({ type: 'blast', obstacle: o });
            }
          } else if (o.state === 'blast') {
            o.timer += dt;
            if (o.timer >= ex.blastSec) o.state = 'done';
          }
        }

        const reachL = carHalfL + o.halfL;
        const overlapW = carHalfW + o.halfW - Math.abs(car.x - o.x);
        // 살짝 스친 정도(hitMarginM)는 봐준다. 무적일 때는 스치기만 해도 부순다.
        const margin = game.invincible ? 0 : courseCfg.collision.hitMarginM;
        if (!car.airborne && isSolid(o, courseCfg) && Math.abs(rel) < reachL && overlapW > margin) {
          if (game.invincible) {
            game.smash(o);
            if (o.gone) continue;
          } else if (game.invulnerable <= 0) {
            game.hit(o, overlapW);
            if (game.phase !== 'running') return;
          }
        }
        // 지나친 순간: 부딪히지 않고 바짝 붙어 지나갔으면 부스터 충전
        if (!o.passed && rel < -reachL) {
          o.passed = true;
          const eligible = !o.hit && o.type !== 'blast' && o.type !== 'crack' && !(o.type === 'falling' && o.state === 'idle');
          if (eligible && !car.airborne && overlapW <= courseCfg.collision.hitMarginM && -overlapW <= nm.maxGapM && car.speedKmh >= nm.minSpeedKmh) {
            car.boostPct = Math.min(100, car.boostPct + car.cfg.boost.nearMissChargePct);
            game.stats.nearMisses++;
            game.events.push({ type: 'nearMiss', obstacle: o });
          }
        }
      }

      // ── 구간·이어 하기 지점·도착
      const idx = course.sectionIndexAt(car.distance);
      if (idx !== game.sectionIndex) {
        game.sectionIndex = idx;
        game.events.push({ type: 'section', index: idx });
      }
      const ck = courseCfg.checkpoint;
      if (!game.checkpoint && prevD < ck.atM && car.distance >= ck.atM) {
        game.checkpoint = { time: game.time, durability: game.durability, boostPct: car.boostPct, stats: { ...game.stats } };
      }
      if (car.distance >= course.length) {
        game.phase = 'finished';
        game.stars = starsFor(courseCfg.stars, game.time, game.durability);
        game.events.push({ type: 'finish', time: game.time, stars: game.stars });
      }
    },

    drainEvents() {
      const e = game.events;
      game.events = [];
      return e;
    },
  };
  return game;
}

// 자동 운전: 앞의 장애물 줄을 몇 개 내다보고, 가장 멀리까지 이어지는 차선을 고른다.
// 테스트("끝까지 갈 수 있는가")와 시연(?bot)에 쓴다.
export function createBot(game, track, { reactionM = 0, useBoost = true } = {}) {
  const cfg = game.course.cfg;
  const car = game.car;
  const carHalfW = car.cfg.size.widthM / 2;
  const carHalfL = car.cfg.size.lengthM / 2;
  const lanes = track.lanes;
  let target = Math.round((lanes - 1) / 2);
  let boostHeld = false;

  return function read() {
    const st = car.cfg.steering;
    const v = Math.max(car.speed, 20);
    const horizon = Math.max(90, v * 2.6) - reactionM;

    // 보이는 장애물을 줄로 묶는다 (거리는 다가오는 속도 기준으로 환산)
    const seen = [];
    for (const o of game.course.obstacles) {
      if (o.gone || o.hit) continue;
      if (o.type === 'blast' && o.state !== 'warn' && o.state !== 'blast') continue; // 예고가 떠야 보인다
      const rel = o.d - car.distance;
      const reach = carHalfL + o.halfL;
      if (rel < -reach || rel - reach > horizon) continue;
      // 같은 방향으로 달리는 차량은 그만큼 천천히 다가온다
      const moving = o.type === 'traffic' && rel < cfg.traffic.activateM ? (cfg.traffic.speedKmh * KMH) / v : 0;
      const closing = Math.max(0.2, 1 - moving);
      seen.push({ near: (rel - reach) / closing, far: (rel + reach) / closing, o });
    }
    seen.sort((a, b) => a.near - b.near);
    const rows = [];
    for (const s of seen) {
      let row = rows[rows.length - 1];
      if (!row || s.near > row.near + 16) {
        row = { near: s.near, far: s.far, blocked: new Set() };
        rows.push(row);
      }
      row.far = Math.max(row.far, s.far);
      for (let l = 0; l < lanes; l++) if (Math.abs(laneX(track, l) - s.o.x) < carHalfW + s.o.halfW + 0.3) row.blocked.add(l);
    }

    // 줄 사이 시간 동안 옆으로 갈 수 있는 거리 안에서, 가장 여러 줄을 통과하는 길을 찾는다
    const latSpeed = (st.maxLateralSpeedLowMs + (st.maxLateralSpeedHighMs - st.maxLateralSpeedLowMs) * Math.min(1, v / car.vTop)) * 0.72;
    const depth = (i, x, from) => {
      if (i >= rows.length || i >= 4) return { score: 1, lane: -1 };
      const room = Math.max(0, ((rows[i].near - from) / v - 0.08) * latSpeed) + 0.5;
      let best = { score: 0, lane: -1 };
      for (let l = 0; l < lanes; l++) {
        if (rows[i].blocked.has(l)) continue;
        const move = Math.abs(laneX(track, l) - x);
        if (move > room) continue;
        const score = 1 + depth(i + 1, laneX(track, l), rows[i].far).score - move * 0.01 + (l === target ? 0.02 : 0);
        if (score > best.score) best = { score, lane: l };
      }
      return best;
    };
    const plan = depth(0, car.x, 0);
    if (plan.lane >= 0) target = plan.lane;
    else if (rows.length) {
      // 통과할 길이 없으면 가장 가까운 빈 차선으로라도 붙는다
      let bestMove = Infinity;
      for (let l = 0; l < lanes; l++) {
        const move = Math.abs(laneX(track, l) - car.x);
        if (!rows[0].blocked.has(l) && move < bestMove) {
          bestMove = move;
          target = l;
        }
      }
    }
    const tx = laneX(track, target);
    const steer = Math.max(-1, Math.min(1, (tx - car.x - car.lateralVel * 0.08) / 0.9));

    // 부스터: 점프 전에는 속도를 채우는 데 쓰고, 그 밖에는 앞이 트였을 때 쓴다
    const toLip = game.course.jump.lip - car.distance;
    const clear = rows.length === 0 || rows[0].near > 140;
    let wantBoost = false;
    if (useBoost && !car.boosting && car.boostPct >= car.cfg.boost.minActivatePct) {
      if (toLip > 0 && toLip < 320 && car.speedKmh < cfg.jump.safeSpeedKmh + 15) wantBoost = true;
      else if (clear && car.boostPct >= 90 && !(toLip > 0 && toLip < 900)) wantBoost = true;
    }
    const boost = wantBoost && !boostHeld;
    boostHeld = wantBoost;
    return { steer, brake: false, boost };
  };
}
