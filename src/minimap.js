// 미니맵: 앞쪽 길의 휘어짐, 장애물이 있는 차선, 뒤쫓는 붕괴선. 게임 상태를 읽기만 한다.
const AHEAD = 380; // 보여 줄 앞쪽 거리(m)
const BEHIND = 90;

// 길·장애물·경쟁 차·끊긴 도로·붕괴선·내 차를 그린다. 화면 미니맵과 운전석 안 지도가 함께 쓴다.
// o: { ahead, behind = 앞뒤로 보여 줄 거리(m), cx = 길 가운데(px), half = 도로 반폭(px), car = 내 차 표시 크기 배율 }
function paint(g, w, h, { game, track, rivals }, o) {
  const roadW = track.lanes * track.laneWidthM;
  const car = game.car;
  const course = game.course;
  const sy = h / (o.ahead + o.behind);
  const half = o.half;
  const y0 = h - o.behind * sy;

  // 차에서 앞으로 가며 길 모양을 그린다
  const pts = [];
  let head = 0;
  let x = 0;
  for (let s = 0; s <= o.ahead; s += 10) {
    pts.push(o.cx + x * sy);
    head += course.curvatureAt(car.distance + s) * 10;
    x += head * 10;
  }
  const at = (s) => (s <= 0 ? o.cx : pts[Math.min(pts.length - 1, Math.round(s / 10))]);
  const side = (from, to, off) => {
    for (let s = from; s <= to; s += 10) g.lineTo(at(s) + off, y0 - s * sy);
  };
  g.beginPath();
  g.moveTo(o.cx - half, h);
  side(0, o.ahead, -half);
  for (let s = o.ahead; s >= 0; s -= 10) g.lineTo(at(s) + half, y0 - s * sy);
  g.lineTo(o.cx + half, h);
  g.closePath();
  g.fillStyle = o.road || 'rgba(255,240,215,0.16)';
  g.fill();
  g.strokeStyle = 'rgba(255,205,90,0.75)';
  g.lineWidth = 1;
  if (o.dashM) g.setLineDash([o.dashM * sy * 0.5, o.dashM * sy * 0.5]), (g.lineDashOffset = -(car.distance % o.dashM) * sy); // 가운데 선이 달리는 만큼 흘러내린다
  g.beginPath();
  g.moveTo(o.cx, h);
  side(0, o.ahead, 0);
  g.stroke();
  g.setLineDash([]);

  const mark = (d, x0, len, color, wide) => {
    const s = d - car.distance;
    if (s < -o.behind || s > o.ahead) return;
    g.fillStyle = color;
    const px = at(s) + (x0 / (roadW / 2)) * half;
    const lh = Math.max(3, len * sy);
    g.fillRect(px - wide / 2, y0 - s * sy - lh / 2, wide, lh);
  };
  const lane = (half * 2) / track.lanes;
  for (const ob of course.obstacles) {
    if (ob.gone || ob.hit || ob.d < car.distance - 5) continue;
    mark(ob.d, ob.x, ob.halfL * 2, ob.type === 'blast' ? '#ff3b26' : ob.type === 'traffic' ? '#e9e4da' : '#ff9a3c', ob.type === 'blast' || ob.type === 'log' ? (ob.halfW / (roadW / 2)) * half * 2 : lane * 0.72);
  }
  if (rivals && rivals.active) for (const r of rivals.list) mark(r.d, r.x, 6, r.color, lane * 0.5);
  // 끊긴 도로
  const gapS = course.jump.lip - car.distance;
  if (gapS < o.ahead && gapS > -o.behind) {
    const len = course.jump.gapEnd - course.jump.lip;
    g.fillStyle = '#120c0a';
    g.fillRect(at(gapS) - half, y0 - (gapS + len) * sy, half * 2, len * sy);
  }
  // 붕괴선
  const c = game.collapseD - car.distance;
  if (c > -o.behind) {
    g.fillStyle = 'rgba(255,70,35,0.75)';
    g.fillRect(0, y0 - c * sy, o.right || w, h);
  }
  // 내 차
  g.fillStyle = '#ffc21a';
  const k = o.car || 1;
  const cx = o.cx + (car.x / (roadW / 2)) * half;
  g.beginPath();
  g.moveTo(cx, y0 - 7 * k);
  g.lineTo(cx + 4.5 * k, y0 + 5 * k);
  g.lineTo(cx - 4.5 * k, y0 + 5 * k);
  g.fill();
}

// 운전석 안 지도 화면(가로로 긴 화면): 앞길이 달리는 만큼 흘러내리고, 오른쪽에 코스 전체 진행 막대와 터널까지 남은 거리
export function drawNavMap(g, w, h, state, accent = '#ffc56e') {
  const { game } = state;
  const car = game.car;
  const mapW = w * 0.74;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#04060a';
  g.fillRect(0, 0, w, h);
  // 바닥 격자: 가로줄이 달리는 만큼 내려온다
  const ahead = 260;
  const behind = 50;
  const sy = h / (ahead + behind);
  g.strokeStyle = '#243344';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 16; x < mapW; x += 32) {
    g.moveTo(x, 0);
    g.lineTo(x, h);
  }
  for (let s = -behind - (car.distance % 40); s < ahead; s += 40) {
    const y = h - (s + behind + 40) * sy;
    g.moveTo(0, y);
    g.lineTo(mapW, y);
  }
  g.stroke();
  g.save();
  g.beginPath();
  g.rect(0, 0, mapW, h);
  g.clip();
  paint(g, w, h, state, { ahead, behind, cx: mapW / 2, half: mapW * 0.13, road: 'rgba(125,145,170,0.5)', dashM: 20, right: mapW, car: 1.25 });
  g.restore();
  // 오른쪽: 코스 전체 진행 (아래 = 출발, 위 = 터널)
  const total = game.course.length;
  const bx = mapW + (w - mapW) * 0.5;
  const top = 26;
  const bottom = h - 12;
  const yOf = (d) => bottom - Math.max(0, Math.min(1, d / total)) * (bottom - top);
  g.fillStyle = '#0b0f15';
  g.fillRect(mapW, 0, w - mapW, h);
  g.strokeStyle = '#3a4656';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(bx, top);
  g.lineTo(bx, bottom);
  g.stroke();
  g.strokeStyle = 'rgba(255,70,35,0.9)'; // 무너진 구간
  g.beginPath();
  g.moveTo(bx, bottom);
  g.lineTo(bx, yOf(game.collapseD));
  g.stroke();
  g.strokeStyle = accent; // 지나온 구간 (붕괴선 앞까지)
  g.beginPath();
  g.moveTo(bx, yOf(Math.max(0, game.collapseD)));
  g.lineTo(bx, yOf(car.distance));
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(bx, yOf(car.distance), 5, 0, 7);
  g.fill();
  g.fillStyle = '#e8ebf0';
  g.font = '700 15px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`${(Math.max(0, game.remaining) / 1000).toFixed(1)}km`, bx, 12);
}

// rivals: 경쟁 차량 (없어도 된다)
export function createMinimap(canvas, state) {
  const g = canvas.getContext('2d');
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
    paint(g, w, h, state, { ahead: AHEAD, behind: BEHIND, cx: w / 2, half: w * 0.17 }); // 차선이 구분되게 도로를 실제보다 넓게 그린다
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
