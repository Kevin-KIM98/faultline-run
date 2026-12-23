// FAULTLINE RUN — M1 시험판 시작점: 부팅, 게임 루프, 화질 전환
import * as THREE from 'three';
import { createCar } from './carPhysics.js';
import { createCarModel } from './carModel.js';
import { createWorld } from './world.js';
import { createRoad } from './road.js';
import { createSpray } from './spray.js';
import { createPost } from './post.js';
import { createChaseCamera } from './chaseCamera.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { makeNoiseTexture, makeRandomTexture } from './shared.js';

const STEP = 1 / 120; // 물리 계산 간격 (화면 주사율과 무관하게 같은 조작감)
const STORE_KEY = 'faultline.quality';
const statusEl = document.getElementById('start-status');
const startBtn = document.getElementById('btn-start');

async function loadJson(name) {
  const res = await fetch(`./data/${name}.json`);
  if (!res.ok) throw new Error(`data/${name}.json 을 불러오지 못했습니다 (${res.status})`);
  return res.json();
}

async function boot() {
  const [carCfg, track, quality] = await Promise.all(['car', 'track', 'quality'].map(loadJson));

  const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const params = new URLSearchParams(location.search);
  let stored = null;
  try {
    stored = localStorage.getItem(STORE_KEY);
  } catch (_) {
    /* 저장소를 못 쓰는 환경이면 기본값 사용 */
  }
  let qualityName = params.get('q') || stored || (isMobile ? quality.default.mobile : quality.default.desktop);
  if (!quality.levels[qualityName]) qualityName = quality.default.desktop;

  // ── 렌더러
  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.autoClear = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 2600);

  const sunDir = new THREE.Vector3().fromArray(track.sunDirection).normalize();
  const shared = { uSunDir: { value: sunDir }, uFogDensity: { value: track.fogDensity } };
  scene.fog = new THREE.FogExp2(new THREE.Color(1.3, 0.78, 0.36), track.fogDensity);

  const noiseTex = makeNoiseTexture(renderer);
  const randTex = makeRandomTexture();
  const post = createPost(renderer, scene, camera);
  const world = createWorld({ scene, renderer, track, shared, noiseTex, randTex });
  const road = createRoad({ track, shared, noiseTex, randTex, halfFloat: post.halfFloat });
  scene.add(road.mesh);

  const car = createCar(carCfg, track);
  const model = createCarModel(carCfg);
  scene.add(model.root);
  const maxSpray = Math.max(...Object.values(quality.levels).map((l) => l.sprayMax));
  const spray = createSpray(scene, maxSpray);
  const chase = createChaseCamera(camera);
  const hud = createHud();

  // ── 화질 적용 (실행 중에도 바꿀 수 있다)
  let q = quality.levels[qualityName];
  function layout() {
    const w = innerWidth;
    const h = innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatioMax);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post.setSize(w, h, pr);
    if (q.reflection === 'realtime') road.resize(w * pr * q.reflectionScale, h * pr * q.reflectionScale);
    spray.setViewportHeight(h * pr);
    world.setViewportHeight(h * pr);
    return { w, h, pr };
  }
  function applyQuality(name) {
    qualityName = name;
    q = quality.levels[name];
    try {
      localStorage.setItem(STORE_KEY, name);
    } catch (_) {
      /* 저장 실패는 무시 */
    }
    const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatioMax);
    post.build(q, innerWidth, innerHeight, pr);
    road.setRealtime(q.reflection === 'realtime');
    spray.setMax(q.sprayMax);
    layout();
    hud.setQualityLabel(q.label);
  }
  document.querySelectorAll('[data-quality]').forEach((b) => {
    b.dataset.label = quality.levels[b.dataset.quality].label;
    b.addEventListener('click', () => applyQuality(b.dataset.quality));
  });
  const toggleQuality = () => applyQuality(qualityName === 'high' ? 'low' : 'high');
  applyQuality(qualityName);
  addEventListener('resize', layout);
  addEventListener('orientationchange', () => setTimeout(layout, 250));

  // ── 진행 상태
  let running = false;
  let base = 0; // 지금 구간의 시작 거리 (300m마다 늘어남)
  function restart() {
    car.reset();
    base = 0;
    spray.clear();
    chase.snap(car);
  }
  const input = createInput({ onRestart: restart, onQuality: toggleQuality });
  document.getElementById('btn-quality').addEventListener('click', toggleQuality);
  document.getElementById('btn-restart').addEventListener('click', restart);
  const fullBtn = document.getElementById('btn-full');
  if (document.fullscreenEnabled && isMobile) {
    fullBtn.hidden = false;
    fullBtn.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else {
          await document.documentElement.requestFullscreen();
          if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
        }
      } catch (_) {
        /* 전체 화면을 지원하지 않는 브라우저 */
      }
    });
  }
  startBtn.addEventListener('click', () => {
    document.getElementById('start').hidden = true;
    hud.show(isMobile || params.has('touch'));
    restart();
    running = true;
  });

  // ── 게임 루프
  const wheels = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, amount: 1, push: 0 }));
  const offsets = [...model.rearWheelOffsets, ...model.frontWheelOffsets];
  const carPos = new THREE.Vector3();
  const aheadPos = new THREE.Vector3();
  const hiddenInReflection = [spray.points, model.shadow, world.followers];
  let last = performance.now();
  let acc = 0;
  let time = 0;
  let frameCount = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;

    if (running) {
      const cmd = input.read();
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 14) {
        car.update(STEP, cmd);
        acc -= STEP;
        steps++;
      }
      if (steps === 14) acc = 0;
    }

    // 300m를 지나면 좌표를 되감는다 (풍경이 같으므로 이음매가 보이지 않는다)
    let local = car.distance - base;
    while (local >= track.loopLengthM) {
      base += track.loopLengthM;
      local -= track.loopLengthM;
      spray.shiftZ(track.loopLengthM);
    }
    const carZ = -local;

    model.root.position.z = carZ;
    model.update(dt, car, time);
    chase.update(dt, car, carZ, time);
    world.follow(carZ);
    road.follow(car.x, carZ, car.braking ? 1 : 0);

    // 물보라: 뒷바퀴가 주로, 드리프트 때는 미끄러지는 반대쪽으로 더 튄다
    const th = -car.yaw;
    const cos = Math.cos(th);
    const sin = Math.sin(th);
    for (let i = 0; i < 4; i++) {
      const [ox, oz] = offsets[i];
      wheels[i].x = car.x + ox * cos + oz * sin;
      wheels[i].z = carZ - ox * sin + oz * cos;
      wheels[i].amount = (i < 2 ? 1 : 0.3) * (car.drifting ? 1.6 : 1);
      wheels[i].push = car.drifting ? -Math.sign(car.slip) * 3.5 : 0;
    }
    spray.update(dt, wheels, car.speed, car.lateralVel);

    road.renderReflection(renderer, scene, camera, hiddenInReflection);
    carPos.set(car.x, 0.6, carZ);
    aheadPos.set(car.x * 0.4, 1.2, carZ - 400);
    post.render({ speedRatio: car.speed / car.vTop, boost: chase.boostLevel, time, carPos, aheadPos });

    hud.update(dt, car, carCfg.boost.minActivatePct);
    frameCount++;
  }

  restart();
  requestAnimationFrame(frame);

  statusEl.textContent = '차는 스스로 달립니다. 좌우로 피하고, 드리프트로 부스터를 모으세요.';
  startBtn.disabled = false;

  // 점검·캡처용 (게임 진행에는 쓰지 않는다)
  window.__game = {
    car,
    renderer,
    applyQuality,
    get quality() {
      return qualityName;
    },
    get fps() {
      return hud.fps;
    },
    get frames() {
      return frameCount;
    },
  };
}

boot().catch((err) => {
  console.error(err);
  statusEl.textContent = `시작하지 못했습니다: ${err.message}`;
  statusEl.classList.add('error');
});
