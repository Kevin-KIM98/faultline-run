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

// 막힌 차선마다 바로 옆에 빈 차선이 있는가. 이 규칙이 지켜지면 어느 차선에 있든 한 칸만 옮기면 산다.
export function everyLaneHasEscape(blocked, lanes) {
  for (const l of blocked) if (!((l > 0 && !blocked.has(l - 1)) || (l < lanes - 1 && !blocked.has(l + 1)))) return false;
  return true;
}

// 줄 단위로 장애물을 놓는다. 한 줄에서 막는 차선 수를 제한하고, 위 규칙을 어기는 줄은 다시 뽑는다.
function generateObstacles(cfg, track, rnd) {
  const list = [];
  const lanes = track.lanes;
  let id = 0;
  let row = 0; // 같은 줄에 놓인 장애물끼리 같은 번호
  const add = (type, d, x, extra = {}) => {
    const shape = cfg.shapes[type];
    list.push({ id: id++, type, cls: shape.cls, d, d0: d, x, y: 0, halfW: shape.halfW, halfL: shape.halfL, state: 'idle', timer: 0, hit: false, passed: false, gone: false, active: false, ...extra });
  };

  for (const [sectionId, g] of Object.entries(cfg.obstacles)) {
    let d = g.fromM;
    while (d <= g.toM) {
      let blocked;
      let rowType;
      for (let attempt = 0; attempt < 30; attempt++) {
        blocked = new Set();
        rowType = pickType(g.types, rnd());
        if (rowType === 'blast') {
          const width = rnd() < 0.65 ? 2 : 1; // 차선 1~2개를 덮는다
          const start = Math.floor(rnd() * (lanes - width + 1));
          for (let i = 0; i < width; i++) blocked.add(start + i);
        } else if (rowType === 'log') {
          // 쓰러진 나무: 가운데 두 차선, 또는 길가에서 바깥 한 차선
          if (rnd() < 0.6) for (let l = 1; l < lanes - 1; l++) blocked.add(l);
          else blocked.add(rnd() < 0.5 ? 0 : lanes - 1);
        } else if (rowType === 'hole') {
          blocked.add(rnd() < 0.6 ? lanes - 1 : lanes - 2); // 바다 쪽(오른쪽) 차선이 무너진다
        } else {
          const count = 1 + (rnd() < 0.45 && g.maxBlocked > 1 ? 1 : 0);
          while (blocked.size < count) blocked.add(Math.floor(rnd() * lanes));
        }
        if (blocked.size <= g.maxBlocked && everyLaneHasEscape(blocked, lanes)) break;
        blocked = null;
      }
      if (blocked) {
        row++;
        const ls = [...blocked].sort((a, b) => a - b);
        if (rowType === 'blast' || rowType === 'log') {
          const x = (laneX(track, ls[0]) + laneX(track, ls[ls.length - 1])) / 2;
          add(rowType, d, x, { halfW: (ls.length * track.laneWidthM) / 2 - 0.15, section: sectionId, row });
        } else {
          for (const l of ls) {
            // 같은 줄이라도 종류를 섞는다 (구덩이·차량 줄은 그대로)
            let type = rowType;
            if (rowType !== 'hole' && rowType !== 'traffic') {
              do type = pickType(g.types, rnd());
              while (type === 'hole' || type === 'log'); // 구덩이와 쓰러진 나무는 자기 줄에서만
            }
            const jitter = type === 'debris_small' ? (rnd() - 0.5) * 1.2 : 0;
            add(type, d + (type === 'traffic' ? 0 : (rnd() - 0.5) * 4), laneX(track, l) + jitter, { section: sectionId, row });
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
