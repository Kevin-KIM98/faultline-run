// 해상도 자동 조절: 느리면 그리는 해상도를 한 칸 낮추고, 넉넉하면 되돌린다. (화면과 무관, node에서 테스트)
// 낮춰도 빨라지지 않으면(기기가 30fps로 묶였거나 다른 곳이 막힌 경우) 흐려지기만 하므로 원래대로 돌리고 한동안 쉰다.
export function createAutoScale(cfg) {
  let limits; // { min, downFps, upFps }
  let scale = 1;
  let ceiling = 1; // 올렸다가 다시 느려진 단계는 이 판에서 다시 시도하지 않는다
  let time = 0;
  let frames = 0;
  let goodSec = 0;
  let rest = 0;
  let before = null; // 방금 낮추기 전의 { fps, scale }
  let raised = false;

  const clearWindow = () => {
    time = 0;
    frames = 0;
  };
  const settle = () => {
    clearWindow();
    goodSec = 0;
    rest = cfg.settleSec; // 크기를 바꾼 직후의 덜컥거림은 재지 않는다
  };
  const auto = {
    get scale() {
      return scale;
    },
    reset(next) {
      limits = next;
      scale = ceiling = 1;
      before = null;
      raised = false;
      settle();
    },
    // 바뀐 배율을 돌려준다. 그대로면 null
    update(rawDt) {
      if (rawDt > cfg.ignoreGapSec) {
        clearWindow(); // 화면을 껐다 켠 틈은 성능이 아니다
        return null;
      }
      if (rest > 0) {
        rest -= rawDt;
        return null;
      }
      time += rawDt;
      frames++;
      if (time < cfg.windowSec) return null;
      const fps = frames / time;
      clearWindow();

      if (before) {
        const gain = fps / before.fps;
        const back = before.scale;
        before = null;
        if (gain < cfg.minGain) {
          scale = back;
          settle();
          rest = cfg.giveUpSec;
          return scale;
        }
      }
      if (fps < limits.downFps) {
        goodSec = 0;
        if (raised) ceiling = Math.max(limits.min, scale * cfg.step);
        raised = false;
        if (scale <= limits.min + 1e-6) return null;
        before = { fps, scale };
        scale = Math.max(limits.min, scale * cfg.step);
        settle();
        return scale;
      }
      goodSec = fps >= limits.upFps ? goodSec + cfg.windowSec : 0;
      if (goodSec >= cfg.upAfterSec && scale < ceiling - 1e-6) {
        scale = Math.min(ceiling, scale / cfg.step);
        raised = true;
        settle();
        return scale;
      }
      return null;
    },
  };
  return auto;
}
