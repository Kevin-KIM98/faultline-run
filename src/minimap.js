// 미니맵: 앞쪽 길의 휘어짐, 장애물이 있는 차선, 뒤쫓는 붕괴선. 게임 상태를 읽기만 한다.
const AHEAD = 380; // 보여 줄 앞쪽 거리(m)
const BEHIND = 90;

// rivals: 경쟁 차량 (없어도 된다)
export function createMinimap(canvas, { game, track, rivals }) {
  const g = canvas.getContext('2d');
  const roadW = track.lanes * track.laneWidthM;
  const pts = [];
  let timer = 0;

  function draw() {
    const pr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w) return;
    if (canvas.width !== Math.round(w * pr)) {
      canvas.width = Math.round(w * pr);
      canvas.height = Math.round(h * pr);
    }
    g.setTransform(pr, 0, 0, pr, 0, 0);
    g.clearRect(0, 0, w, h);
    const car = game.car;
    const course = game.course;
    const sy = h / (AHEAD + BEHIND);
    const half = w * 0.17; // 도로 반폭(px). 차선이 구분되게 실제보다 넓게 그린다
    const y0 = h - BEHIND * sy;

    // 차에서 앞으로 가며 길 모양을 그린다
    pts.length = 0;
    let head = 0;
    let x = 0;
    for (let s = 0; s <= AHEAD; s += 10) {
      pts.push(w / 2 + x * sy);
      head += course.curvatureAt(car.distance + s) * 10;
      x += head * 10;
    }
    const at = (s) => (s <= 0 ? w / 2 : pts[Math.min(pts.length - 1, Math.round(s / 10))]);
    const side = (from, to, off) => {
      for (let s = from; s <= to; s += 10) g.lineTo(at(s) + off, y0 - s * sy);
    };
    g.beginPath();
    g.moveTo(w / 2 - half, h);
    side(0, AHEAD, -half);
    for (let s = AHEAD; s >= 0; s -= 10) g.lineTo(at(s) + half, y0 - s * sy);
    g.lineTo(w / 2 + half, h);
    g.closePath();
    g.fillStyle = 'rgba(255,240,215,0.16)';
    g.fill();
    g.strokeStyle = 'rgba(255,205,90,0.75)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(w / 2, h);
    side(0, AHEAD, 0);
    g.stroke();

    const mark = (d, x0, len, color, wide) => {
      const s = d - car.distance;
      if (s < -BEHIND || s > AHEAD) return;
      g.fillStyle = color;
      const px = at(s) + (x0 / (roadW / 2)) * half;
      const lh = Math.max(3, len * sy);
      g.fillRect(px - wide / 2, y0 - s * sy - lh / 2, wide, lh);
    };
    const lane = (half * 2) / track.lanes;
    for (const o of course.obstacles) {
      if (o.gone || o.hit || o.d < car.distance - 5) continue;
      mark(o.d, o.x, o.halfL * 2, o.type === 'blast' ? '#ff3b26' : o.type === 'traffic' ? '#e9e4da' : '#ff9a3c', o.type === 'blast' || o.type === 'log' ? (o.halfW / (roadW / 2)) * half * 2 : lane * 0.72);
    }
    if (rivals && rivals.active) for (const r of rivals.list) mark(r.d, r.x, 6, r.color, lane * 0.5);
    // 끊긴 도로
    const gapS = course.jump.lip - car.distance;
    if (gapS < AHEAD && gapS > -BEHIND) {
      const len = course.jump.gapEnd - course.jump.lip;
      g.fillStyle = '#120c0a';
      g.fillRect(at(gapS) - half, y0 - (gapS + len) * sy, half * 2, len * sy);
    }
    // 붕괴선
    const c = game.collapseD - car.distance;
    if (c > -BEHIND) {
      g.fillStyle = 'rgba(255,70,35,0.75)';
      g.fillRect(0, y0 - c * sy, w, h);
    }
    // 내 차
    g.fillStyle = '#ffc21a';
    const cx = w / 2 + (car.x / (roadW / 2)) * half;
    g.beginPath();
    g.moveTo(cx, y0 - 7);
    g.lineTo(cx + 4.5, y0 + 5);
    g.lineTo(cx - 4.5, y0 + 5);
    g.fill();
  }
  return {
    update(dt) {
      timer -= dt;
      if (timer > 0) return;
      timer = 1 / 15;
      draw();
    },
  };
}
