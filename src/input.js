// 입력: 키보드(PC)와 화면 버튼(폰). 둘 다 같은 { steer, brake, boost } 값으로 합쳐진다.
const KEY = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  brake: ['ArrowDown', 'KeyS', 'Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
};
const BLOCK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

export function createInput({ onRestart, onQuality } = {}) {
  const keys = new Set();
  const touch = { left: false, right: false, brake: false, boost: false };

  window.addEventListener('keydown', (e) => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyR' && onRestart) onRestart();
    if (e.code === 'KeyQ' && onQuality) onQuality();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    for (const k in touch) touch[k] = false;
  });

  // 화면 버튼: data-action="left|right|brake|boost"
  document.querySelectorAll('[data-action]').forEach((el) => {
    const name = el.dataset.action;
    const set = (on) => (e) => {
      e.preventDefault();
      touch[name] = on;
      el.classList.toggle('pressed', on);
      if (on && el.setPointerCapture && e.pointerId !== undefined) {
        try {
          el.setPointerCapture(e.pointerId);
        } catch (_) {
          /* 캡처를 못 해도 동작에는 지장 없음 */
        }
      }
    };
    el.addEventListener('pointerdown', set(true));
    el.addEventListener('pointerup', set(false));
    el.addEventListener('pointercancel', set(false));
    el.addEventListener('lostpointercapture', set(false));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  const any = (list) => list.some((c) => keys.has(c));

  return {
    read() {
      const left = any(KEY.left) || touch.left;
      const right = any(KEY.right) || touch.right;
      return {
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        brake: any(KEY.brake) || touch.brake,
        boost: any(KEY.boost) || touch.boost,
      };
    },
  };
}
