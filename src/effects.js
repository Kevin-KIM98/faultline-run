// 언제 어떤 연출을 내보낼지: 폭발, 잔해 먼지, 충돌, 착지 물보라, 해안 붕괴, 추격 먼지, 터널 먼지.
// 게임 규칙은 읽기만 한다. 수치는 data/vfx.json.
import { leanAt } from './ruins.js';
const rand = (a, b) => a + Math.random() * (b - a);

export function createEffects({ cfg, vfx, shards, game, track, kick, ruins, audio, look }) {
  const DUST = look.dust;
  const DARK = look.smoke;
  const WATER = look.splash;
  const fire = look.powder ? { color: look.powder } : { fire: true }; // 눈·얼음 코스는 불꽃 대신 흰 가루
  const car = game.car;
  const roadHalf = (track.lanes * track.laneWidthM) / 2;
  const edge = roadHalf + track.sidewalkWidthM;
  let scale = 1;
  let flash = 0;
  let prevD = 0;
  const carry = {};
  const crumbled = new Set();
  const toppled = new Map(); // 기울어지는 중인 건물 → 어디까지 연출했나 (1: 밑동 먼지, 2: 조각)
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1; // 움직임 줄이기 설정을 켠 기기

  const times = (n, fn) => {
    for (let i = 0, k = Math.max(1, Math.round(n * scale)); i < k; i++) fn(i / k);
  };
  // 초당 개수를 지켜 가며 이어서 내보낸다
  const stream = (key, perSec, dt, fn) => {
    carry[key] = Math.min(20, (carry[key] || 0) + perSec * scale * dt);
    while (carry[key] >= 1) {
      carry[key]--;
      fn();
    }
  };
  const shakeAt = (d, amount, reachM) => kick(amount * calm * Math.max(0, 1 - Math.abs(d - car.distance) / reachM));
  const addFlash = (v) => (flash = Math.min(1, Math.max(flash, v * calm)));

  function dust(d, x, n, { spreadX = 1.5, spreadD = 2, up = 3, size = 4, color = DUST, opacity = 0.5, vd = 0, life = 1.4, y = 0.4 } = {}) {
    times(n, () =>
      vfx.spawn({ x: x + rand(-1, 1) * spreadX, y: y + rand(0, 0.8), d: d + rand(-1, 1) * spreadD, vx: rand(-4, 4), vy: rand(0.4, 1) * up, vd: vd * rand(0.6, 1), life: life * rand(0.6, 1.2), from: size * 0.3, to: size * rand(0.8, 1.4), opacity, drag: 1.8, rise: 0.3, color }),
    );
  }
  function explosion(d, x, halfW, halfL, c, size = 1, delay = 0) {
    times(c.fire, () => {
      const a = rand(0, 6.28);
      const v = rand(2, 13) * size;
      vfx.spawn({ x: x + rand(-1, 1) * halfW * 0.7, y: rand(0.4, 1.6), d: d + rand(-1, 1) * halfL * 0.7, vx: Math.cos(a) * v * 0.7, vy: rand(4, 17) * size, vd: Math.sin(a) * v, life: rand(0.55, 1.15), from: 1.4 * size, to: rand(4.5, 8.5) * size, ...fire, opacity: look.powder ? 0.7 : 0.95, drag: 2.4, rise: 3, delay });
    });
    // 연기는 위로 올려 보내서 노면을 가리지 않는다
    times(c.smoke, () =>
      vfx.spawn({ x: x + rand(-1, 1) * halfW, y: rand(2, 5) * size, d: d + rand(-1, 1) * halfL, vx: rand(-2, 2), vy: rand(6, 15) * size, vd: rand(-2, 2), life: rand(1.6, 3.2), from: 2.5 * size, to: rand(8, 14) * size, opacity: 0.6, drag: 1.1, rise: 0.8, color: DARK, delay: delay + rand(0.05, 0.3) }),
    );
  }
  const burst = (d, x, o) => shards.burst({ d, x, halfW: 1.5, halfL: 2, color: look.view.shard, carX: x, speed: 0, big: true, ...o });
  // 지나온 거리 사이에 "간격마다 하나씩" 있는 자리를 넘었으면 부른다
  const crossed = (c, ahead, fn) => {
    const from = Math.max(prevD + ahead, c.fromM);
    const to = Math.min(car.distance + ahead, c.toM);
    for (let i = Math.ceil(from / c.everyM); i * c.everyM < to; i++) fn(i * c.everyM, i);
  };

  return {
    get flash() {
      return flash;
    },
    explosion,
    dust,
    burst,
    shakeAt,
    addFlash,
    setQuality(q) {
      scale = q.fxScale;
    },
    reset() {
      vfx.clear();
      crumbled.clear();
      toppled.clear();
      flash = 0;
      prevD = car.distance;
    },
    onEvent(e) {
      const o = e.obstacle;
      if (e.type === 'blast') {
        explosion(o.d, o.x, o.halfW, o.halfL, cfg.blast);
        burst(o.d, o.x, { halfW: o.halfW, amount: cfg.blast.shards });
        addFlash(cfg.blast.flash * Math.max(0.3, 1 - Math.abs(o.d - car.distance) / cfg.blast.reachM));
        shakeAt(o.d, cfg.blast.shake, cfg.blast.reachM);
      } else if (e.type === 'fallingLand') {
        dust(o.d, o.x, cfg.debrisLand.dust, { spreadX: 2.4, size: 4.5, up: 4 });
        burst(o.d, o.x, { amount: 0.4, color: look.view.shard });
        shakeAt(o.d, cfg.debrisLand.shake, cfg.debrisLand.reachM);
      } else if (e.type === 'smash') dust(e.d, e.x, cfg.smash.dust, { vd: e.speed * 0.85, size: 3.2, life: 0.8, opacity: 0.4 });
      else if (e.type === 'hit') dust(o.d, o.x, cfg.hit.dust, { vd: car.speed * 0.8, size: 2.4, life: 0.6, opacity: 0.35 });
      else if (e.type === 'takeoff') {
        // 점프대 뒤에서 잇따라 터지는 폭발 (앞모습 카메라의 배경)
        for (const b of cfg.jumpBlasts) explosion(game.course.jump.lip - b.backM, b.x, 2.5, 3, cfg.roadsideBlast, 1.25, b.delay);
        audio.roadsideBlast(game.course.jump.lip - 14, 0, 0.05);
        addFlash(cfg.roadsideBlast.flash);
      } else if (e.type === 'land') {
        // 착지: 차 양옆으로 갈라지는 물보라
        times(cfg.landing.splash, () => {
          const s = Math.random() < 0.5 ? -1 : 1;
          vfx.spawn({ x: car.x + s * rand(0.8, 1.3), y: 0.3, d: car.distance + rand(-2, 1.5), vx: s * rand(3, 10), vy: rand(2, 7), vd: car.speed * rand(0.75, 1), life: rand(0.4, 0.8), from: 0.6, to: rand(1.8, 3.4), opacity: 0.4, drag: 1.4, rise: -9, color: WATER });
        });
        shards.scrape({ x: car.x, d: car.distance, speed: car.speed, n: cfg.sparks.landing }); // 바닥이 닿아 튀는 불꽃
        kick(cfg.landing.shake * calm);
      }
    },
    // dt: 게임 안의 시간
    update(dt) {
      flash = Math.max(0, flash - dt * 3.2);
      const d = car.distance;
      if (d < prevD - 1 || d > prevD + 60) prevD = d; // 다시 시작했거나 건너뛰었다
      if (dt > 0) {
        // 폭발 대로: 길가의 불길과 멀리서 터지는 폭발 (보도 위라 부딪히지 않는다)
        const rf = cfg.roadsideFire;
        for (let i = Math.ceil(Math.max(d, rf.fromM) / rf.everyM); i * rf.everyM < Math.min(d + rf.seeM, rf.toM); i++) {
          const s = i % 2 ? 1 : -1;
          stream(`fire${i % 8}`, rf.perSec, dt, () => {
            const hot = Math.random() < 0.7;
            vfx.spawn({ x: s * rand(9.4, 11.4), y: hot ? 0.5 : 2.5, d: i * rf.everyM + rand(-1.2, 1.2), vx: rand(-0.4, 0.4), vy: rand(2, 4), life: hot ? rand(0.6, 1.0) : rand(1.4, 2.2), from: 1.2, to: hot ? rand(2, 3) : rand(4, 6), ...(hot ? fire : { color: DARK }), opacity: hot ? 0.85 : 0.4, drag: 0.6, rise: 1 });
          });
        }
        const rb = cfg.roadsideBlast;
        crossed(rb, rb.aheadM, (at, i) => {
          const x = (i % 2 ? 1 : -1) * rb.sideM;
          explosion(at, x, 1.5, 2, rb, 0.75);
          burst(at, x, { amount: 0.5 });
          addFlash(rb.flash);
          audio.roadsideBlast(at, x);
          kick(rb.shake * calm);
        });
        // 기울어지는 건물: 밑동에서 먼지가 터지고, 넘어오면서 조각이 떨어진다 (길 가운데로는 오지 않는다)
        for (const r of ruins.values()) {
          const rel = r.d - d;
          if (rel < 10 || rel > r.startM) continue;
          const p = leanAt(r, d);
          const step = toppled.get(r) || 0;
          const x = r.side * edge;
          if (step < 1 && p > 0.02) {
            toppled.set(r, 1);
            dust(r.d, x, cfg.ruins.dust, { spreadX: 1.2, spreadD: r.depth / 2, size: 6, up: 4, life: 2.2 });
            shakeAt(r.d, 0.35, 300);
            audio.toppled(r.d, x);
          } else if (step === 1 && p > 0.45) {
            toppled.set(r, 2);
            const y = Math.min(r.h, 24);
            dust(r.d, r.side * (edge - 1), cfg.ruins.dust * 0.7, { spreadX: 2, spreadD: r.depth / 2, size: 6, up: 1, life: 1.8, y: y * 0.5 });
            burst(r.d, r.side * (edge - 2), { halfW: 1.6, halfL: r.depth / 2, y: [y * 0.4, y], amount: 0.8, carX: 0 });
          }
        }
        // 떨어지는 잔해의 먼지 꼬리, 해안도로 붕괴
        const cc = cfg.coastCrumble;
        for (const o of game.course.obstacles) {
          if (o.type === 'falling' && o.state === 'falling') {
            stream('trail', cfg.debrisTrail.perSec, dt, () => vfx.spawn({ x: o.x + rand(-1, 1), y: o.y + 2, d: o.d + rand(-1, 1), vy: -4, life: 0.8, from: 1.4, to: 3.2, opacity: 0.4, drag: 1.5, color: DUST }));
          } else if (o.type === 'hole' && !crumbled.has(o) && o.d - d < cc.aheadM && o.d > d) {
            crumbled.add(o);
            dust(o.d, o.x, cc.dust, { spreadX: 1.4, spreadD: o.halfL, size: 3.4, up: 2.5 });
            burst(o.d, o.x, { halfL: o.halfL, amount: 0.7, color: 0x4a4a50 });
            // 바다로 떨어진 도로 조각이 물기둥을 일으킨다 (벼랑에서는 골짜기로 흙먼지가 쏟아진다)
            if (look.wild && look.view.gap !== 'sea') times(cc.splash, () => vfx.spawn({ x: roadHalf + rand(1.5, 6), y: rand(-3, 0), d: o.d + rand(-6, 6), vx: rand(0.5, 4), vy: rand(-9, -2), life: rand(0.9, 1.6), from: 1.5, to: rand(4, 7), opacity: 0.5, drag: 0.7, rise: -3, color: DUST, delay: rand(0, 0.25) }));
            else times(cc.splash, () => vfx.spawn({ x: edge + rand(2, 9), y: -4, d: o.d + rand(-8, 8), vx: rand(-1, 2), vy: rand(9, 19), life: rand(0.9, 1.6), from: 1.5, to: rand(4, 7), opacity: 0.65, drag: 0.7, rise: -9, color: WATER, delay: rand(0, 0.25) }));
            shakeAt(o.d, cc.shake, 160);
            audio.crumble(o.d, o.x);
          }
        }
        // 붕괴가 바짝 쫓아오면 양옆으로 먼지가 앞질러 간다
        if (game.phase === 'running' && game.danger > 0) {
          stream('danger', cfg.danger.perSec * game.danger, dt, () => {
            const s = Math.random() < 0.5 ? -1 : 1;
            vfx.spawn({ x: s * rand(roadHalf + 1.5, edge + 3), y: rand(0.5, 5), d: d + rand(-2, 22), vx: -s * rand(0, 2), vy: rand(0, 2), vd: car.speed * rand(0.7, 1.15), life: rand(0.5, 1), from: 3, to: rand(6, 10), opacity: 0.45, drag: 0.4, color: DUST });
          });
        }
        // 많이 부서진 차에서 나는 연기 (앞을 가리지 않게 뒤로 낮게)
        if (game.durability > 0 && game.durability <= cfg.damagedCar.belowDurability && game.phase === 'running') {
          stream('damage', cfg.damagedCar.perSec, dt, () => vfx.spawn({ x: car.x + rand(-0.6, 0.6), y: car.y + 0.8, d: d - 1.6, vy: rand(0.5, 1.5), vd: car.speed * 0.9, life: rand(0.35, 0.6), from: 0.5, to: 1.8, opacity: 0.5, drag: 0.8, color: DARK }));
        }
        // 도착: 무너진 입구에서 먼지가 터널 안으로 밀려든다
        if (game.phase === 'finished') {
          stream('tunnel', cfg.tunnelDust.perSec, dt, () => vfx.spawn({ x: rand(-10, 10), y: rand(0.5, 6), d: d - rand(28, 60), vx: rand(-1, 1), vy: rand(-0.5, 1), vd: rand(6, 22), life: rand(1.2, 2.4), from: 4, to: rand(8, 13), opacity: 0.55, drag: 0.8, color: DUST }));
        }
      }
      prevD = d;
    },
  };
}
