// 길 위에 드리우는 그림자(soft shadows). 길가의 나무·가로등을 해 반대쪽으로 눕혀 2D 캔버스에 한 번만 그려 두고,
// 도로 셰이더(road.js)가 그 그림을 읽는다. 풍경과 해가 움직이지 않으니 매 프레임 그릴 필요가 없다.
// 그림은 구간 넷을 옆으로 이어 붙인 한 장이다: 가로 = 길의 너비, 세로 = 300m (되풀이).
// three.js 없이 셈하는 부분(profileOf, shadowOutline)은 node 테스트가 본다.
export const SHADE_ZONES = 4;

// 모양(기하 여러 개)에서 높이별 반지름을 뽑는다 → { h: 키, r: [아래 → 위] }
export function profileOf(geos, bins = 8) {
  let h = 0;
  for (const g of geos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) h = Math.max(h, p.getY(i));
  }
  const r = new Array(bins).fill(0);
  if (h <= 0) return { h: 0, r };
  for (const g of geos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const b = Math.min(bins - 1, Math.max(0, Math.floor((p.getY(i) / h) * bins)));
      r[b] = Math.max(r[b], Math.hypot(p.getX(i), p.getZ(i)));
    }
  }
  for (let i = 1; i < bins; i++) if (r[i] === 0) r[i] = r[i - 1] * 0.8; // 꼭짓점이 없는 높이
  return { h, r };
}

// 그림자가 눕는 방향: 높이 1m인 점이 바닥에서 [옆으로, 앞뒤로] 몇 m 떨어진 곳에 떨어지는지.
// 해가 앞(-Z)에 낮게 떠 있어서 그대로 셈하면 그림자가 수십 m씩 늘어나 서로 붙어 버린다.
// 그래서 길이는 lengthPerM으로 묶고, 길 안쪽으로 들어오도록 옆으로 눕는 몫을 minSide 이상으로 잡는다 (방향은 해 반대쪽 그대로).
export function shadowDir(sun, cfg) {
  const flat = Math.hypot(sun[0], sun[2]) || 1;
  const len = Math.min(cfg.lengthPerM, flat / Math.max(sun[1], 1e-3));
  const side = Math.max(Math.abs(sun[0]) / flat, cfg.minSide) * (sun[0] > 0 ? -1 : 1);
  return [side * len, (sun[2] > 0 ? 1 : -1) * Math.sqrt(1 - side * side) * len];
}

// 그림자의 윤곽: 높이 y인 점은 바닥의 (x + kx·y, d + kd·y)에 떨어진다. 해가 앞에 있으니 그림자는 뒤(d가 작은 쪽)로 눕는다.
// caster: { x, d, y(밑동 높이), k(크기), profile } → [[왼쪽 x, 오른쪽 x, d], ...] (아래 → 위)
export function shadowOutline(caster, [kx, kd], soften = 0) {
  const { h, r } = caster.profile;
  const k = caster.k ?? 1;
  const rows = [];
  for (let j = 0; j <= r.length; j++) {
    const up = (j / r.length) * h * k;
    const y = (caster.y ?? 0) + up;
    const rad = (j === 0 ? r[0] : j === r.length ? r[j - 1] * 0.5 : Math.max(r[j - 1], r[j])) * k + soften * up;
    const x = caster.x + kx * y;
    rows.push([x - rad, x + rad, caster.d + kd * y]);
  }
  return rows;
}

// ctx: 2D 캔버스(가로 cell·SHADE_ZONES, 세로 px). cfg: vfx.json의 shade
export function drawShade(ctx, { casters, sun, halfW, loop, cell, cfg }) {
  const H = ctx.canvas.height;
  const OFF = ctx.canvas.width + 64; // 도형은 화면 밖에 그리고, 흐린 그림자만 안으로 떨어뜨린다
  const dir = shadowDir(sun, cfg);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, ctx.canvas.width, H);
  ctx.fillStyle = '#000';
  ctx.shadowOffsetX = OFF;
  ctx.shadowBlur = cfg.blurPx;
  ctx.shadowColor = `rgba(0,0,0,${cfg.alpha})`;
  for (let zone = 0; zone < SHADE_ZONES; zone++) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(zone * cell, 0, cell, H);
    ctx.clip();
    const px = (x) => (x / (2 * halfW) + 0.5) * cell + zone * cell - OFF;
    const py = (d) => (d / loop) * H;
    for (const c of casters) {
      if (c.zone !== zone || (c.y ?? 0) > cfg.maxBaseM) continue;
      const rows = shadowOutline(c, dir, cfg.spread);
      if (rows.every(([a, b]) => b < -halfW - 1 || a > halfW + 1)) continue; // 길에 닿지 않는다
      const ds = rows.map((p) => p[2]);
      // 300m마다 되풀이: 구간 경계를 넘어간 그림자는 반대쪽 끝에 다시 그린다
      for (const wrap of [-loop, 0, loop]) {
        if (Math.max(...ds) + wrap < -3 || Math.min(...ds) + wrap > loop + 3) continue;
        ctx.beginPath();
        rows.forEach(([a, , d], i) => ctx[i ? 'lineTo' : 'moveTo'](px(a), py(d + wrap)));
        for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(px(rows[i][1]), py(rows[i][2] + wrap));
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
