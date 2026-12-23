// 연출 진행: 점프 때 슬로모션 + 앞모습 카메라, 도착 때 차를 돌아보는 카메라. three.js 없음 → node 테스트.
// 화면만 바꾸고 게임 규칙과 기록 시간(게임 안의 시간)에는 손대지 않는다.
export function createDirector(cfg, jump, gravity) {
  let mode = null; // null | 'jump' | 'finish'
  let t = 0; // 시작한 뒤 실제 시간(초)

  // 이 속도로 뛰면 건너편에 닿는가 (추락할 점프에는 연출을 넣지 않는다)
  const flightSec = (speed) => {
    const vy = speed * jump.sin;
    return (vy + Math.sqrt(vy * vy + 2 * gravity * jump.lipHeight)) / gravity;
  };
  const clears = (speed) => speed * flightSec(speed) >= jump.gapEnd - jump.lip + cfg.jump.spareM;

  const active = () => mode === 'jump' && t >= cfg.jump.delaySec && t < cfg.jump.delaySec + cfg.jump.durationSec;
  return {
    flightSec,
    clears,
    onEvent(e, speed) {
      if (e.type === 'takeoff' && clears(speed)) {
        mode = 'jump';
        t = 0;
      } else if (e.type === 'finish') {
        mode = 'finish';
        t = 0;
      } else if (e.type === 'fail' || (e.type === 'land' && mode === 'jump')) mode = null;
    },
    reset() {
      mode = null;
      t = 0;
    },
    // realDt: 실제로 흐른 시간
    update(realDt) {
      if (!mode) return;
      t += realDt;
      if (mode === 'jump' && t >= cfg.jump.delaySec + cfg.jump.durationSec) mode = null;
    },
    get timeScale() {
      return active() ? cfg.jump.timeScale : 1;
    },
    // 지금 보여 줄 연출 카메라: null 이면 추격 카메라
    get shot() {
      if (active()) return { name: 'jump', t: (t - cfg.jump.delaySec) / cfg.jump.durationSec };
      if (mode === 'finish') return { name: 'finish', t: Math.min(1, t / cfg.finish.turnSec), sec: t };
      return null;
    },
  };
}
