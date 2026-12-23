// 드래그 조향 계산: 누른 자리(기준점)에서 좌우로 움직인 거리를 -1..1 조향값으로 바꾼다. (화면과 무관, node에서 테스트)
export function createDragSteer({ rangePx, deadZonePx, curve }) {
  let anchor = 0;
  let steer = 0;
  let active = false;
  return {
    get active() {
      return active;
    },
    get steer() {
      return steer;
    },
    get anchor() {
      return anchor;
    },
    start(x) {
      active = true;
      anchor = x;
      steer = 0;
    },
    move(x) {
      if (!active) return;
      // 최대치를 넘겨 끌면 기준점이 손가락을 따라온다 → 반대로 움직이는 순간 바로 풀린다
      if (x > anchor + rangePx) anchor = x - rangePx;
      else if (x < anchor - rangePx) anchor = x + rangePx;
      const d = x - anchor;
      const t = Math.max(0, Math.abs(d) - deadZonePx) / (rangePx - deadZonePx);
      steer = Math.sign(d) * Math.pow(Math.min(1, t), curve);
    },
    end() {
      active = false;
      steer = 0;
    },
  };
}
