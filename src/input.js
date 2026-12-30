// 입력: 키보드(PC), 화면을 누른 채 좌우로 끄는 조향(폰·마우스), 화면 버튼(브레이크·부스터).
// 모두 같은 { steer, brake, boost } 값으로 합쳐진다.
import { createDragSteer } from './dragSteer.js';

const KEY = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  brake: ['ArrowDown', 'KeyS', 'Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
};
const BLOCK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

export function createInput({ onRestart, onQuality, onMute, onPause, onView, controls }) {
  const keys = new Set();
  const touch = { brake: false, boost: false };

  window.addEventListener('keydown', (e) => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyR' && onRestart) onRestart();
    if (e.code === 'KeyQ' && onQuality) onQuality();
    if (e.code === 'KeyM' && onMute) onMute();
    if (e.code === 'KeyC' && onView) onView();
    if ((e.code === 'KeyP' || e.code === 'Escape') && onPause) onPause();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    for (const k in touch) touch[k] = false;
    endDrag();
  });

  // 드래그 조향: 버튼·메뉴가 아닌 곳을 누르면 그 자리가 기준점이 된다. 먼저 댄 손가락 하나만 조향을 맡는다.
  const drag = createDragSteer(controls.drag);
  const ring = document.getElementById('drag-ring');
  const knob = document.getElementById('drag-knob');
  const hint = document.getElementById('drag-hint');
  let dragId = null;
  let dragY = 0;
  ring.style.width = `${controls.drag.rangePx * 2}px`;
  function drawDrag() {
    ring.style.transform = `translate(${drag.anchor}px, ${dragY}px) translate(-50%, -50%)`;
    knob.style.transform = `translate(-50%, -50%) translateX(${drag.steer * controls.drag.rangePx}px)`;
  }
  function endDrag() {
    dragId = null;
    drag.end();
    ring.classList.remove('on');
  }
  window.addEventListener('pointerdown', (e) => {
    if (dragId !== null || e.button !== 0 || e.target.closest('button, .overlay')) return;
    dragId = e.pointerId;
    dragY = e.clientY;
    drag.start(e.clientX);
    try {
      e.target.setPointerCapture(e.pointerId); // 창 밖으로 끌어도 이어지게
    } catch (_) {
      /* 캡처를 못 해도 동작에는 지장 없음 */
    }
    ring.classList.add('on');
    drawDrag();
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragId) return;
    drag.move(e.clientX);
    if (drag.steer !== 0) hint.hidden = true; // 한 번 해 봤으면 안내를 지운다
    drawDrag();
  });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => e.pointerId === dragId && endDrag());

  // 화면 버튼: data-action="brake|boost"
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
      const keySteer = (any(KEY.right) ? 1 : 0) - (any(KEY.left) ? 1 : 0);
      return {
        steer: keySteer || drag.steer,
        brake: any(KEY.brake) || touch.brake,
        boost: any(KEY.boost) || touch.boost,
      };
    },
  };
}
