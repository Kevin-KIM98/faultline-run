// 코스: 구간, 커브, 점프대, 장애물 배치. three.js를 쓰지 않아 node에서 그대로 테스트한다.
import { mulberry32 } from './rng.js';

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function laneX(track, lane) {
  return (lane - (track.lanes - 1) / 2) * track.laneWidthM;
}

function pickType(types, r) {
  let acc = 0;
  for (const [name, w] of Object.entries(types)) {
    acc += w;
    if (r <= acc) return name;
  }
  return Object.keys(types)[0];
}

// 줄 단위로 장애물을 놓는다. 한 줄에서 막는 차선 수를 제한하고,
// 줄마다 한 칸씩만 옮겨도 끝까지 이어지는 길이 반드시 하나는 남게 해서 "피할 수 없는 줄"이 생기지 않게 한다.
function generateObstacles(cfg, track, rnd) {
  const list = [];
  const lanes = track.lanes;
  let id = 0;
  const add = (type, d, x, extra = {}) => {
    const shape = cfg.shapes[type];
    list.push({ id: id++, type, cls: shape.cls, d, d0: d, x, y: 0, halfW: shape.halfW, halfL: shape.halfL, state: 'idle', timer: 0, hit: false, passed: false, gone: false, active: false, ...extra });
  };

  for (const [sectionId, g] of Object.entries(cfg.obstacles)) {
    let prevFree = null;
    let d = g.fromM;
    while (d <= g.toM) {
      let blocked;
      let rowType;
      for (let attempt = 0; attempt < 30; attempt++) {
        blocked = new Set();
        rowType = pickType(g.types, rnd());
        if (rowType === 'blast') {
          const width = rnd() < 0.3 ? 3 : 2; // 차선 2~3개를 한꺼번에 덮는다
          const start = Math.floor(rnd() * (lanes - width + 1));
          for (let i = 0; i < width; i++) blocked.add(start + i);
        } else if (rowType === 'hole') {
          const sea = [lanes - 1, lanes - 2]; // 바다 쪽(오른쪽) 차선이 무너진다
          blocked.add(sea[0]);
          if (rnd() < 0.5) blocked.add(sea[1]);
        } else {
          const count = 1 + (rnd() < 0.45 && g.maxBlocked > 1 ? 1 : 0);
          while (blocked.size < count) blocked.add(Math.floor(rnd() * lanes));
        }
        const free = [];
        for (let l = 0; l < lanes; l++) if (!blocked.has(l)) free.push(l);
        // 앞줄을 통과한 차가 한 칸 이내로 옮겨 갈 수 있는 빈 차선만 "닿는 차선"으로 이어 간다
        const reach = prevFree ? free.filter((a) => prevFree.some((b) => Math.abs(a - b) <= 1)) : free;
        if (reach.length > 0 && blocked.size <= g.maxBlocked) {
          prevFree = reach;
          break;
        }
        blocked = null;
      }
      if (blocked) {
        const ls = [...blocked].sort((a, b) => a - b);
        if (rowType === 'blast') {
          const x = (laneX(track, ls[0]) + laneX(track, ls[ls.length - 1])) / 2;
          add('blast', d, x, { halfW: (ls.length * track.laneWidthM) / 2 - 0.15, section: sectionId });
        } else {
          for (const l of ls) {
            // 같은 줄이라도 종류를 섞는다 (구덩이·차량 줄은 그대로)
            let type = rowType;
            if (rowType !== 'hole' && rowType !== 'traffic') {
              do type = pickType(g.types, rnd());
              while (type === 'hole'); // 구덩이는 바다 쪽 줄에서만
            }
            const jitter = type === 'debris_small' ? (rnd() - 0.5) * 1.2 : 0;
            add(type, d + (type === 'traffic' ? 0 : (rnd() - 0.5) * 4), laneX(track, l) + jitter, { section: sectionId });
          }
        }
      }
      d += g.rowGapM[0] + rnd() * (g.rowGapM[1] - g.rowGapM[0]);
    }
  }
  return list;
}

export function buildCourse(cfg, track) {
  const rnd = mulberry32(cfg.seed);
  const obstacles = generateObstacles(cfg, track, rnd);
  const j = cfg.jump;
  const slope = Math.tan((j.angleDeg * Math.PI) / 180);
  const jump = {
    rampStart: j.lipM - j.rampLengthM,
    lip: j.lipM,
    lipHeight: j.rampLengthM * slope,
    gapEnd: j.lipM + j.gapM,
    landingEnd: j.lipM + j.gapM + j.landingStraightM,
    slope,
    sin: Math.sin((j.angleDeg * Math.PI) / 180),
  };

  return {
    cfg,
    obstacles,
    jump,
    length: cfg.lengthM,
    sections: cfg.sections,
    sectionIndexAt(d) {
      for (let i = cfg.sections.length - 1; i >= 0; i--) if (d >= cfg.sections[i].startM) return i;
      return 0;
    },
    // 커브: 오른쪽으로 휘면 +, 값은 1/반지름 (부드럽게 들어가고 나온다)
    curvatureAt(d) {
      let k = 0;
      for (const c of cfg.curves) {
        if (d <= c.startM || d >= c.endM) continue;
        k += (c.dir / c.radiusM) * smooth(c.startM, c.startM + cfg.curveEaseM, d) * (1 - smooth(c.endM - cfg.curveEaseM, c.endM, d));
      }
      return k;
    },
    // 그 거리의 노면 높이. 끊긴 곳은 null
    groundAt(d) {
      if (d > jump.lip && d < jump.gapEnd) return null;
      if (d >= jump.rampStart && d <= jump.lip) return (d - jump.rampStart) * slope;
      return 0;
    },
    reset() {
      for (const o of obstacles) {
        o.d = o.d0;
        o.y = 0;
        o.state = 'idle';
        o.timer = 0;
        o.hit = false;
        o.passed = false;
        o.gone = false;
        o.active = false;
      }
    },
  };
}

// 장애물이 지금 차에 부딪힐 수 있는 상태인가
export function isSolid(o, cfg) {
  if (o.gone || o.hit) return false;
  if (o.type === 'blast') return o.state === 'blast';
  if (o.type === 'falling') return o.state === 'landed' || (o.state === 'falling' && o.timer >= cfg.falling.fallSec * cfg.falling.solidAfter);
  return true;
}
