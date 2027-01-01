// FAULTLINE RUN — 시작점: 부팅, 게임 루프, 화질 전환, 결과 화면
import * as THREE from 'three';
import { createGame, createBot, starsFor } from './game.js';
import { createCarModel } from './carModel.js';
import { buildCarConfig, carStats } from './cars.js';
import { buildCourseConfig, buildCourseVfx } from './courses.js';
import { setupCoursePicker } from './coursePicker.js';
import { createRivals } from './rivals.js';
import { createRivalView } from './rivalView.js';
import { createBoostFx } from './boostFx.js';
import { createWeather } from './weather.js';
import { createWorld } from './world.js';
import { createRoad } from './road.js';
import { drawShade, SHADE_ZONES } from './shade.js';
import { createHeadBeams } from './beams.js';
import { createCourseView } from './courseView.js';
import { createSpray } from './spray.js';
import { createShards } from './shards.js';
import { createVfx } from './vfx.js';
import { createEffects } from './effects.js';
import { planRuins, leanAt } from './ruins.js';
import { createPost } from './post.js';
import { createChaseCamera } from './chaseCamera.js';
import { createCockpitCamera } from './cockpitCamera.js';
import { createCockpit } from './cockpit.js';
import { CAR_SHAPES, seatOf } from './carShapes.js';
import { createCineCamera } from './cineCamera.js';
import { createDirector } from './director.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createMinimap, drawNavMap } from './minimap.js';
import { createEngine } from './engine.js';
import { createAudio } from './audio.js';
import { createAutoScale } from './autoScale.js';
import { setLook } from './looks.js';
import { makeNoiseTexture, makeRandomTexture, makeSlabTexture } from './shared.js';

const STEP = 1 / 120; // 물리 계산 간격 (화면 주사율과 무관하게 같은 조작감)
const STORE_KEY = 'faultline.quality';
const BEST_KEY = 'faultline.best'; // 코스 1. 다른 코스는 뒤에 .코스id 를 붙인다
const COURSE_KEY = 'faultline.course';
const SOUND_KEY = 'faultline.sound';
const MUSIC_KEY = 'faultline.music'; // 'off'면 배경 음악 없이
const VIEW_KEY = 'faultline.view'; // 'cockpit'이면 운전석 시점
const CAR_KEY = 'faultline.car';
const RIVALS_KEY = 'faultline.rivals'; // 'off' 또는 단계(easy·normal·hard)
const TOUR_KEY = 'faultline.tour'; // 'off'면 연속 주행 없이
const TOUR_RUN = 'faultline.tourRun'; // 연속 주행 중 다음 코스로 넘기는 값 (창을 닫으면 사라진다)
const statusEl = document.getElementById('start-status');
const startBtn = document.getElementById('btn-start');
// 연속 주행으로 넘어왔으면 차 고르는 화면을 건너뛴다: { count: 지나온 코스 수, order: 통과 순위, total: 합계 시간 }
let tourRun = null;
try {
  tourRun = JSON.parse(sessionStorage.getItem(TOUR_RUN) || 'null');
  sessionStorage.removeItem(TOUR_RUN);
} catch {}
document.body.classList.toggle('touring', !!tourRun);

async function loadJson(name) {
  const res = await fetch(`./data/${name}.json`);
  if (!res.ok) throw new Error(`data/${name}.json 을 불러오지 못했습니다 (${res.status})`);
  return res.json();
}
const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null; // 저장소를 못 쓰는 환경이면 기본값 사용
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {
      /* 저장 실패는 무시 */
    }
  },
};
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(2).padStart(5, '0')}`;

async function boot() {
  const [baseCar, carList, track, quality, baseCourse, courseList, controls, baseVfx, audioCfg, scenery, rivalsCfg] = await Promise.all(['car', 'cars', 'track', 'quality', 'course', 'courses', 'controls', 'vfx', 'audio', 'scenery', 'rivals'].map(loadJson));
  const carCfgs = carList.cars.map((entry) => buildCarConfig(baseCar, entry));

  const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const params = new URLSearchParams(location.search);
  // ── 코스: 풍경을 통째로 새로 만들어야 하므로, 바꾸면 화면을 다시 연다
  const wanted = params.get('course') || store.get(COURSE_KEY);
  const courseEntry = courseList.courses.find((c) => c.id === wanted) || courseList.courses.find((c) => c.id === courseList.default);
  const courseCfg = buildCourseConfig(baseCourse, courseEntry);
  if (tourRun) statusEl.textContent = `연속 주행 ${tourRun.count + 1}번째 코스 · ${courseEntry.name} 불러오는 중…`;
  const look = setLook(courseEntry.look.scene); // 재질을 만들기 전에
  const vfxCfg = buildCourseVfx(baseVfx, courseEntry, courseCfg, courseEntry.id === courseList.default);
  const bestKeyOf = (id) => (id === courseList.default ? BEST_KEY : `${BEST_KEY}.${id}`);
  const bestKey = bestKeyOf(courseEntry.id);
  setupCoursePicker({ courses: courseList.courses, current: courseEntry, bestKeyOf, store, baseLengthM: baseCourse.lengthM, onPick(c) {
    store.set(COURSE_KEY, c.id);
    const url = new URL(location.href);
    if (store.get(COURSE_KEY) === c.id) url.searchParams.delete('course');
    else url.searchParams.set('course', c.id); // 저장이 막힌 브라우저
    startBtn.disabled = true;
    statusEl.textContent = '코스를 바꾸는 중…';
    history.replaceState(null, '', url);
    location.reload();
  } });
  let qualityName = params.get('q') || store.get(STORE_KEY) || (isMobile ? quality.default.mobile : quality.default.desktop);
  if (!quality.levels[qualityName]) qualityName = quality.default.desktop;

  // ── 규칙 (화면과 무관)
  let carIndex = Math.max(0, carList.cars.findIndex((c) => c.id === (params.get('car') || store.get(CAR_KEY) || carList.default)));
  const game = createGame({ carCfg: carCfgs[carIndex], track, courseCfg });
  const car = game.car;
  const course = game.course;
  const rivals = createRivals({ game, track, cfg: rivalsCfg });
  // 경쟁 차량: 'off' 또는 단계 이름. 예전에 저장된 'on'은 기본 단계로 본다
  const rivalChoices = ['off', ...rivalsCfg.levels.map((l) => l.id)];
  let rivalLevel = params.get('rivals') || store.get(RIVALS_KEY);
  if (!rivalChoices.includes(rivalLevel)) rivalLevel = rivalsCfg.defaultLevel;
  let tourOn = (params.get('tour') || store.get(TOUR_KEY)) !== 'off';
  let lastOrder = null; // 방금 판의 통과 순위
  let gridOrder = tourRun ? tourRun.order : null; // 출발 순번 (연속 주행에서는 앞 코스의 통과 순위)
  let tourCount = tourRun ? tourRun.count : 0; // 이 코스 전에 연속으로 통과한 코스 수
  let tourTotal = tourRun ? tourRun.total : 0;
  let raceCount = 0;
  const bot = createBot(game, track);
  let botOn = params.has('bot');

  // ── 렌더러
  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.autoClear = true;
  renderer.localClippingEnabled = true; // 운전석 시점에서 차체 뒤쪽을 잘라 낸다 (cockpit.js)
  const scene = new THREE.Scene();
  const NEAR_M = 0.3;
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, NEAR_M, 2600);

  const sunBase = new THREE.Vector3().fromArray(look.sunDir || track.sunDirection).normalize();
  const shared = {
    uSunDir: { value: sunBase.clone() },
    uFogDensity: { value: track.fogDensity * look.fogScale },
    uSunColor: { value: new THREE.Color(...look.sun) },
    uBend: { value: new THREE.Vector4(0, 0, 0, 0) }, // (휨 세기, 차 z, 되감기 기준 거리, -)
  };
  scene.fog = new THREE.FogExp2(new THREE.Color(...look.fogCap), track.fogDensity * look.fogScale);
  const ranges = { gap: [course.jump.lip, course.jump.gapEnd], cityEnd: look.wild ? -1e9 : courseCfg.sections[4].startM, // 자연 코스에는 건물과 사거리가 없다
    tunnelStart: courseCfg.sections[5].startM };

  const noiseTex = makeNoiseTexture(renderer);
  const randTex = makeRandomTexture();
  shared.uNoise = { value: noiseTex };
  const post = createPost(renderer, scene, camera);
  const crackedM = [courseCfg.sections[look.wild ? 2 : 1].startM, course.jump.lip];
  const world = createWorld({ scene, renderer, track, shared, noiseTex, randTex, ranges, crackedM, course, look, wildsCfg: scenery, beams: { cfg: vfxCfg.beams.lamp, strength: look.beams[0] } });
  const road = createRoad({ track, shared, noiseTex, randTex, halfFloat: post.halfFloat, ranges, crackedM, slabTex: makeSlabTexture(renderer), lampColor: look.lamps });
  scene.add(road.mesh, road.sideMesh);
  const shadeCanvas = document.createElement('canvas');
  {
    // 길가 나무·가로등의 그림자를 한 번 그려 도로에 넘긴다
    const cv = shadeCanvas;
    cv.width = vfxCfg.shade.cellPx[0] * SHADE_ZONES;
    cv.height = vfxCfg.shade.cellPx[1];
    drawShade(cv.getContext('2d'), { casters: world.casters, sun: sunBase.toArray(), halfW: (track.lanes * track.laneWidthM) / 2 + 1, loop: track.loopLengthM, cell: vfxCfg.shade.cellPx[0], cfg: vfxCfg.shade });
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = false;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    road.setShade(tex, world.shadeFrom);
  }
  const view = createCourseView({ scene, shared, track, game, billowCount: vfxCfg.wall.billows, scenery: courseEntry.look, look });
  const ruins = planRuins(vfxCfg.ruins, world.front, track.loopLengthM, ranges.cityEnd);
  const leanOf = (k, i) => {
    const r = ruins.get(`${k}:${i}`);
    return r ? r.angle * leanAt(r, car.distance) : 0;
  };

  // 차 모델은 처음 고를 때 만들고, 다시 고르면 만들어 둔 것을 쓴다
  const models = new Map();
  let model;
  function showModel(i) {
    if (model) model.root.visible = false;
    if (!models.has(i)) {
      models.set(i, createCarModel(carCfgs[i]));
      // 운전석 실내 (운전석 시점일 때만 보인다)
      const shape = CAR_SHAPES[carCfgs[i].id] || CAR_SHAPES.fault;
      const seat = seatOf(shape, vfxCfg.cockpit);
      const cockpit = createCockpit({ shape, seat, cfg: vfxCfg.cockpit, paint: models.get(i).paint, body: models.get(i).body, leather: carCfgs[i].look.interior, drawMap: (ctx, w, h, accent) => drawNavMap(ctx, w, h, { game, track, rivals }, accent) });
      models.get(i).body.add(cockpit.group);
      Object.assign(models.get(i), { seat, cockpit });
      Object.assign(models.get(i).flameSize, vfxCfg.boost.flame);
      // 전조등 빛줄기 (내 차만)
      const headBeams = createHeadBeams({ shared, cfg: vfxCfg.beams.head, strength: look.beams[1], box: new THREE.Box3().setFromObject(models.get(i).body) });
      models.get(i).root.add(headBeams);
      models.get(i).headBeams = headBeams;
      scene.add(models.get(i).root);
    }
    model = models.get(i);
    model.root.visible = true;
  }
  showModel(carIndex);
  const maxSpray = Math.max(...Object.values(quality.levels).map((l) => l.sprayMax));
  const spray = createSpray(scene, maxSpray, shared, look.spray);
  const shards = createShards({ scene, shared, capacity: Math.max(...Object.values(quality.levels).map((l) => l.shardMax)) });
  const weather = createWeather({ scene, cfg: look.weather, capacity: Math.max(...Object.values(quality.levels).map((l) => l.weatherMax)), tunnelStart: ranges.tunnelStart });
  const chase = createChaseCamera(camera);
  chase.setLift(model.camLift);
  Object.assign(chase.settings, { fovBoost: vfxCfg.boost.fov, boostPullBack: vfxCfg.boost.pullBackM, boostShake: vfxCfg.boost.shake, kickFov: vfxCfg.boost.kickFov });
  const seatCam = createCockpitCamera(camera, vfxCfg.cockpit);
  let viewMode = (params.get('view') || store.get(VIEW_KEY)) === 'cockpit' ? 'cockpit' : 'chase';
  let inCar = false; // 지금 화면이 운전석 시점인가 (연출·시작 화면에서는 아니다)
  const cine = createCineCamera(camera, vfxCfg.cine);
  const director = createDirector(vfxCfg.cine, course.jump, courseCfg.jump.gravityMs2);
  const vfx = createVfx({ scene, shared, noiseTex, capacity: Math.max(...Object.values(quality.levels).map((l) => l.smokeMax)) });
  const engine = createEngine(car, audioCfg.engine);
  const audio = createAudio({ cfg: audioCfg, game, engine, tunnelStart: ranges.tunnelStart, muted: store.get(SOUND_KEY) === 'off', course: courseEntry.id, music: (params.get('music') || store.get(MUSIC_KEY)) !== 'off' });
  const rivalView = createRivalView({ scene, rivals, carCfgs, cfg: { ...rivalsCfg, spray: vfxCfg.rivalSpray }, round: Math.max(0, courseList.courses.findIndex((c) => c.id === courseEntry.id)) });
  const placeEl = document.getElementById('place');
  let shownPlace = 0;
  const boostFx = createBoostFx({ scene, cfg: vfxCfg.boost, vfx, widthM: baseCar.size.widthM });
  const fx = createEffects({
    cfg: vfxCfg,
    vfx,
    shards: { burst: (o) => shards.burst({ ...o, z: -(o.d - base) }), scrape: (o) => shards.scrape({ ...o, z: -(o.d - base) }) },
    game,
    track,
    kick: (amount) => (chase.kick(amount), seatCam.kick(amount)),
    ruins,
    audio,
    look,
  });
  const hud = createHud({ course });
  const minimap = createMinimap(document.getElementById('minimap'), { game, track, rivals });

  // ── 화질 적용 (실행 중에도 바꿀 수 있다)
  let q = quality.levels[qualityName];
  let redraw = true; // 멈춰 있는 동안에는 크기가 바뀔 때만 다시 그린다
  const auto = createAutoScale(quality.autoScale); // 느리면 그리는 해상도를 낮춘다
  const fixedScale = params.has('scale') && params.get('scale') !== 'auto' ? Math.min(1, Math.max(0.3, Number(params.get('scale')) || 1)) : 0; // ?scale=1 로 고정 (캡처·비교용)
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, q.pixelRatioMax) * (fixedScale || auto.scale);
  function layout() {
    const w = innerWidth;
    const h = innerHeight;
    const pr = pixelRatio();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post.setSize(w, h, pr);
    redraw = true;
    if (q.reflection === 'realtime') road.resize(w * pr * q.reflectionScale, h * pr * q.reflectionScale);
    spray.setViewportHeight(h * pr);
    weather.setViewportHeight(h * pr);
  }
  function applyQuality(name) {
    qualityName = name;
    q = quality.levels[name];
    store.set(STORE_KEY, name);
    auto.reset(q.auto);
    post.build(q, innerWidth, innerHeight, pixelRatio());
    road.setRealtime(q.reflection === 'realtime');
    world.setBeams(!!q.beams);
    spray.setMax(q.sprayMax);
    shards.setQuality(q);
    vfx.setMax(q.smokeMax);
    weather.setMax(q.weatherMax);
    fx.setQuality(q);
    layout();
    hud.setQualityLabel(q.label);
  }
  document.querySelectorAll('[data-quality]').forEach((b) => {
    b.dataset.label = quality.levels[b.dataset.quality].label;
    b.addEventListener('click', () => applyQuality(b.dataset.quality));
  });
  const names = Object.keys(quality.levels); // 높음 → 보통 → 낮음 → 높음
  const toggleQuality = () => applyQuality(names[(names.indexOf(qualityName) + 1) % names.length]);
  applyQuality(qualityName);
  function toggleSound() {
    audio.setMuted(!audio.muted);
    store.set(SOUND_KEY, audio.muted ? 'off' : 'on');
    hud.setSound(!audio.muted);
    audio.click();
  }
  hud.setSound(!audio.muted);
  document.querySelectorAll('[data-sound]').forEach((b) => b.addEventListener('click', toggleSound));
  addEventListener('resize', layout);
  addEventListener('orientationchange', () => setTimeout(layout, 250));

  // ── 최고 기록 (이어 하기로 도착한 판은 남기지 않는다)
  let best = null;
  try {
    best = JSON.parse(store.get(bestKey) || 'null');
  } catch (_) {
    best = null;
  }
  // 별 기준이 바뀌기 전 기록: 새 기준으로 다시 센다 (내구도를 안 적어 둔 기록은 예전 별 3개를 멀쩡한 차로 본다)
  if (best) best.stars = starsFor(courseCfg.stars, best.time, best.durability ?? (best.stars === 3 ? 100 : 0));
  const bestEl = document.getElementById('best-record');
  function showBest() {
    bestEl.hidden = !best;
    const name = best && carList.cars.find((c) => c.id === best.car)?.name;
    if (best) bestEl.textContent = `최고 기록 ${fmtTime(best.time)} · ${'★'.repeat(best.stars)}${name ? ` · ${name}` : ''}`;
  }
  showBest();

  // ── 진행 상태
  const L = track.loopLengthM;
  let started = false;
  let base = 0; // 되감기 기준 거리 (300m마다 늘어남)
  let heading = 0; // 커브를 돌며 쌓인 방향 (해의 위치에 쓴다)
  let endTimer = 0; // 끝난 뒤 결과 화면까지 남은 시간
  let wallAdvance = 0;
  let topKmh = 0;
  let timeScale = 1;
  let paused = false;
  let perfTime = 0; // 이번 판의 실제 시간과 그린 장수 (결과 화면의 평균 fps)
  let perfFrames = 0;
  let combo = 0; // 한 번의 부스터로 연달아 부순 수

  function resetView() {
    base = Math.floor(car.distance / L) * L;
    heading = 0;
    for (let d = 0; d < car.distance; d += 5) heading += course.curvatureAt(d) * 5;
    endTimer = 0;
    wallAdvance = 0;
    spray.clear();
    shards.clear();
    chase.snap(car);
    seatCam.snap(car);
    fx.reset();
    director.reset();
    engine.reset();
    hud.hideResult();
  }
  function setPaused(on) {
    if (on === paused || (on && (!started || game.phase !== 'running'))) return;
    paused = on;
    document.getElementById('pause').hidden = !on;
    audio.setPaused(on);
    acc = 0;
  }
  const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)');
  portrait.addEventListener('change', () => portrait.matches && setPaused(true));
  document.addEventListener('visibilitychange', () => document.hidden && setPaused(true));
  document.getElementById('btn-pause').addEventListener('click', () => setPaused(true));
  document.getElementById('btn-resume').addEventListener('click', () => (contextLost ? location.reload() : setPaused(false)));
  // 폰이 그래픽 메모리를 거둬 가면 되살릴 수 없으므로 다시 열도록 안내한다
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    document.getElementById('pause-title').textContent = '화면이 끊겼습니다';
    document.getElementById('pause-lead').textContent = '기기가 그래픽 장치를 거둬 갔습니다. 다시 열면 처음부터 달릴 수 있습니다. 최고 기록은 남아 있습니다.';
    document.getElementById('btn-resume').textContent = '다시 열기';
    document.getElementById('btn-restart').hidden = document.getElementById('btn-pause-garage').hidden = true;
    document.getElementById('pause').hidden = false;
    audio.setPaused(true);
    paused = true;
  });
  function restart() {
    if (!started || contextLost) return;
    setPaused(false);
    stopTour();
    boostFx.reset();
    game.start();
    if (rivalLevel !== 'off') rivals.start(gridOrder, courseCfg.seed + ++raceCount * 101, rivalLevel);
    else rivals.stop();
    topKmh = 0;
    perfTime = perfFrames = 0;
    resetView();
  }
  // ── 차 고르기
  const $ = (id) => document.getElementById(id);
  const statTable = carStats(carCfgs);
  $('car-stats').innerHTML = statTable[0].map(([label]) => `<dt>${label}</dt><dd><i></i></dd>`).join('');
  function pickCar(i) {
    carIndex = (i + carCfgs.length) % carCfgs.length;
    const entry = carList.cars[carIndex];
    store.set(CAR_KEY, entry.id);
    car.setConfig(carCfgs[carIndex]);
    engine.reset();
    showModel(carIndex);
    chase.setLift(model.camLift);
    $('car-count').textContent = `차 ${carIndex + 1} / ${carCfgs.length}`;
    $('car-name').textContent = entry.name;
    $('car-english').textContent = entry.english;
    $('car-desc').textContent = entry.desc;
    [...$('car-stats').querySelectorAll('i')].forEach((el, k) => (el.style.transform = `scaleX(${statTable[carIndex][k][1]})`));
  }
  const garagePanel = document.querySelector('.garage-panel');
  const stepCar = (n) => {
    pickCar(carIndex + n);
    audio.click();
  };
  $('car-prev').addEventListener('click', () => stepCar(-1));
  $('car-next').addEventListener('click', () => stepCar(1));
  function openGarage() {
    setPaused(false);
    started = false;
    game.ready();
    rivals.stop();
    stopTour();
    document.body.classList.remove('touring');
    gridOrder = null; // 차고로 나오면 연속 주행은 끝난다
    tourCount = tourTotal = 0;
    resetView();
    hud.hide();
    hud.setCine('');
    $('start').hidden = false;
  }
  // 옵션: 경쟁 차량 (끔 → 쉬움 → 보통 → 어려움, 기기에 저장)
  {
    const btn = $('opt-rivals');
    const show = () => {
      const lv = rivalsCfg.levels.find((l) => l.id === rivalLevel);
      btn.querySelector('b').textContent = lv ? lv.name : '끔';
      btn.classList.toggle('on', !!lv);
    };
    btn.addEventListener('click', () => {
      rivalLevel = rivalChoices[(rivalChoices.indexOf(rivalLevel) + 1) % rivalChoices.length];
      store.set(RIVALS_KEY, rivalLevel);
      audio.click();
      show();
    });
    show();
  }
  // 옵션: 연속 주행 (기기에 저장)
  const option = (id, key, get, set) => {
    const btn = $(id);
    const show = () => {
      btn.querySelector('b').textContent = get() ? '켬' : '끔';
      btn.classList.toggle('on', get());
      btn.setAttribute('aria-pressed', get());
    };
    btn.addEventListener('click', () => {
      set(!get());
      store.set(key, get() ? 'on' : 'off');
      audio.click();
      show();
    });
    show();
  };
  option('opt-tour', TOUR_KEY, () => tourOn, (v) => (tourOn = v));
  option('opt-music', MUSIC_KEY, () => audio.musicOn, (v) => audio.setMusic(v));
  $('btn-garage').addEventListener('click', openGarage);
  $('btn-pause-garage').addEventListener('click', openGarage);
  function continueRun() {
    if (!game.canContinue) return;
    game.continueFromCheckpoint();
    rivals.stop(); // 이어 하기는 순위를 매기지 않는다
    resetView();
  }

  const failText = {
    caught: ['붕괴에 따라잡혔습니다', '충돌로 속도를 잃으면 붕괴가 금세 따라옵니다. 드리프트로 부스터를 모아 거리를 벌리세요.'],
    wrecked: ['차가 부서졌습니다', '큰 장애물은 정면으로 받지 말고 차선을 바꿔 피하세요.'],
    fall: ['끊긴 도로를 넘지 못했습니다', `점프대에는 ${courseCfg.jump.safeSpeedKmh}km/h 이상으로 들어가야 합니다. 그 전에 부스터를 아껴 두세요.`],
  };
  // 다음 별까지 무엇이 모자랐는지
  function nextStar(st) {
    if (game.stars === 3) return '별 세 개를 모두 받았습니다.';
    const lack = [];
    const sec = game.stars === 1 ? st.twoStarSec : st.threeStarSec;
    if (game.time > sec) lack.push(`${(Math.ceil((game.time - sec) * 10) / 10).toFixed(1)}초 더 빠르게`);
    if (game.stars === 2 && game.durability < st.threeStarDurability) lack.push(`내구도 ${st.threeStarDurability} 이상으로`);
    return `별 ${game.stars + 1}개까지: ${lack.join(', ')}`;
  }
  // ── 연속 주행: 코스를 통과하면 잠깐 센 뒤 다음 코스로 (풍경을 새로 만들어야 해서 화면을 다시 연다)
  const tourCfg = baseCourse.tour;
  const nextCourse = courseList.courses[(courseList.courses.indexOf(courseEntry) + 1) % courseList.courses.length];
  let tourTimer = 0;
  let tourLeft = 0;
  let tourHold = false; // 점검용: 캡처하는 동안 세지 않는다
  const tourButtons = (on) => {
    $('btn-next').hidden = $('btn-stay').hidden = !on;
    $('btn-retry').hidden = $('btn-garage').hidden = on;
  };
  function stopTour() {
    clearInterval(tourTimer);
    tourTimer = 0;
    tourButtons(false);
  }
  function goNext() {
    if (!tourTimer) return;
    clearInterval(tourTimer);
    $('btn-next').disabled = $('btn-stay').disabled = true;
    $('btn-next').textContent = '불러오는 중…';
    try {
      sessionStorage.setItem(TOUR_RUN, JSON.stringify({ count: tourCount + 1, order: lastOrder, total: tourTotal + game.time }));
    } catch {}
    store.set(COURSE_KEY, nextCourse.id);
    const url = new URL(location.href);
    if (store.get(COURSE_KEY) === nextCourse.id) url.searchParams.delete('course');
    else url.searchParams.set('course', nextCourse.id);
    history.replaceState(null, '', url);
    location.reload();
  }
  function startTour() {
    tourLeft = tourCfg.countdownSec;
    tourButtons(true);
    const show = () => ($('btn-next').textContent = `다음 코스 · ${tourLeft}초`);
    show();
    tourTimer = setInterval(() => {
      if (document.hidden || tourHold) return;
      tourLeft--;
      show();
      if (tourLeft <= 0) goNext();
    }, 1000);
  }
  $('btn-next').addEventListener('click', goNext);
  $('btn-stay').addEventListener('click', () => {
    stopTour();
    audio.click();
  });
  // 다섯 대의 순위표
  function showRank(rows) {
    const box = document.getElementById('result-rank');
    box.hidden = !rows;
    box.replaceChildren();
    if (!rows) return;
    rows.forEach((r, i) => {
      const li = document.createElement('li');
      li.classList.toggle('me', r.me);
      const [pos, who, t] = ['i', 'b', 'span'].map((tag) => li.appendChild(document.createElement(tag)));
      pos.textContent = r.time === null ? '-' : i + 1;
      if (r.color) pos.style.color = r.color;
      who.textContent = r.me ? `나 · ${carList.cars[carIndex].name}` : r.name;
      t.textContent = r.time === null ? '탈락' : fmtTime(r.time);
      box.appendChild(li);
    });
  }
  function showResult() {
    const rank = rivals.active ? rivals.results() : null;
    const stats = [
      ['시간', fmtTime(game.time)],
      ['최고 속도', `${Math.round(topKmh)} km/h`],
      ['점프 거리', game.stats.jumpDistance ? `${Math.round(game.stats.jumpDistance)} m` : '-'],
      ['남은 내구도', `${game.durability}`],
    ];
    const perf = perfTime > 0 ? `이번 판 평균 ${Math.round(perfFrames / perfTime)}fps · 화질 ${q.label} · 해상도 ${Math.round((fixedScale || auto.scale) * 100)}%` : '';
    if (game.phase === 'finished') {
      let record = '';
      if (game.continued) record = '이어 하기로 도착해 기록은 남지 않습니다.';
      else if (!best || game.time < best.time) {
        const faster = best ? ` (${(best.time - game.time).toFixed(2)}초 단축)` : '';
        best = { time: game.time, stars: game.stars, car: car.cfg.id, durability: game.durability };
        store.set(bestKey, JSON.stringify(best));
        record = `새 최고 기록!${faster}`;
        showBest();
      } else record = `최고 기록 ${fmtTime(best.time)} · ${(game.time - best.time).toFixed(2)}초 느림`;
      const st = courseCfg.stars;
      const chain = tourOn && (!tourCfg.base || (!game.continued && game.time <= st[tourCfg.base] + tourCfg.extraSec));
      const run = tourCount ? ` · 연속 ${tourCount + 1}코스 (합계 ${fmtTime(tourTotal + game.time)})` : '';
      hud.showResult({
        success: true,
        kicker: `터널 진입 · ${carList.cars[carIndex].name}${run}`,
        title: '탈출 성공',
        lead: rank ? `${rivals.total}대 중 ${rivals.place}위(${rivals.level.name}) · ${record}` : record,
        stars: game.stars,
        stats,
        hint: chain ? `다음 코스 「${nextCourse.name}」${rank ? ` · ${rivals.place}번 자리에서 출발` : ''}` : nextStar(st),
        perf,
      });
      if (chain) startTour();
    } else {
      const [title, lead] = failText[game.failReason];
      stats[3] = ['진행', `${Math.round((Math.min(car.distance, course.length) / course.length) * 100)} %`];
      hud.showResult({
        success: false,
        kicker: `${courseCfg.sections[game.sectionIndex].name} · ${Math.round(car.distance)}m`,
        title,
        lead,
        stars: 0,
        stats,
        canContinue: game.canContinue,
        perf,
        hint: game.canContinue ? '이어 하기: 끊긴 도로 직전부터 다시 달립니다 (기록은 남지 않음).' : '',
      });
    }
    showRank(rank);
    lastOrder = rank && game.phase === 'finished' ? rank.map((r) => r.id) : null;
  }

  const input = createInput({ onRestart: restart, onQuality: toggleQuality, onMute: toggleSound, onView: () => started && !paused && toggleView(), onPause: () => !contextLost && setPaused(!paused), controls });
  document.getElementById('btn-quality').addEventListener('click', toggleQuality);
  // 시점: 뒤 ↔ 운전석
  const viewBtn = document.getElementById('btn-view');
  function setView(mode) {
    viewMode = mode === 'cockpit' ? 'cockpit' : 'chase';
    store.set(VIEW_KEY, viewMode);
    viewBtn.querySelector('b').textContent = viewMode === 'cockpit' ? '운전석' : '뒤';
    seatCam.snap(car);
  }
  const toggleView = () => setView(viewMode === 'cockpit' ? 'chase' : 'cockpit');
  viewBtn.addEventListener('click', toggleView);
  viewBtn.querySelector('b').textContent = viewMode === 'cockpit' ? '운전석' : '뒤';
  document.getElementById('btn-restart').addEventListener('click', restart);
  document.getElementById('btn-retry').addEventListener('click', restart);
  document.getElementById('btn-continue').addEventListener('click', continueRun);
  addEventListener('keydown', (e) => {
    if (!$('courses').hidden) return; // 코스 고르기 창이 열려 있다
    if (!$('start').hidden) {
      if (e.code === 'ArrowLeft') stepCar(-1);
      else if (e.code === 'ArrowRight') stepCar(1);
      else if (e.code === 'Enter' && !startBtn.disabled && !e.repeat) {
        e.preventDefault(); // 화살표 버튼에 초점이 있어도 시작한다
        startBtn.click();
      }
      return;
    }
    if (paused && e.code === 'Enter' && !e.repeat && !e.target.closest('button')) return $('btn-resume').click();
    if (e.code !== 'Enter' || !hud.resultVisible) return;
    if (tourTimer) goNext();
    else if (game.canContinue) continueRun();
    else restart();
  });
  const fullBtn = document.getElementById('btn-full');
  // 바깥 틀 안에서는 틀을 전체 화면으로 만든다 → 코스를 바꿔도 풀리지 않는다
  let fsDoc = document;
  try {
    if (parent !== window && parent.__faultlineHost) fsDoc = parent.document;
  } catch (_) {}
  if (fsDoc.fullscreenEnabled && isMobile) {
    fullBtn.hidden = false;
    fullBtn.addEventListener('click', async () => {
      try {
        if (fsDoc.fullscreenElement) await fsDoc.exitFullscreen();
        else {
          await fsDoc.documentElement.requestFullscreen();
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
    started = true;
    audio.start(); // 바깥 틀 안에서는 소리 장치가 켜진 채 남아 있어 누르지 않아도 바로 난다
    if (autoStart) {
      // 틀 없이 game.html만 연 경우: 브라우저가 막으면 처음 누르는 순간에 켠다
      const wake = () => {
        for (const type of ['pointerup', 'touchend', 'mousedown', 'keydown']) removeEventListener(type, wake, true);
        audio.start();
      };
      for (const type of ['pointerup', 'touchend', 'mousedown', 'keydown']) addEventListener(type, wake, true);
    } else audio.click();
    autoStart = false;
    restart();
  });
  let autoStart = false;

  // 폭발 구역의 차선에 있으면 가장 가까운 빈 차선 쪽을 알려 준다
  function blastAdvice(o) {
    const half = car.cfg.size.widthM / 2;
    if (Math.abs(car.x - o.x) > o.halfW + half) return '그대로 직진';
    const step = o.halfW + track.laneWidthM / 2;
    const edge = (track.lanes * track.laneWidthM) / 2 - half;
    const target = [o.x - step, o.x + step].filter((x) => Math.abs(x) <= edge).sort((a, b) => Math.abs(a - car.x) - Math.abs(b - car.x))[0];
    return target < car.x ? '◀ 왼쪽으로' : '오른쪽으로 ▶';
  }
  function handleEvents() {
    for (const e of rivals.events.splice(0)) {
      if (e.type !== 'bump') continue;
      hud.toast(`${e.rival.name} 밀어내기!`, 'good');
      chase.kick(0.4);
      seatCam.kick(0.4);
    }
    for (const e of game.drainEvents()) {
      fx.onEvent(e);
      audio.onEvent(e);
      director.onEvent(e, car.speed);
      if (e.type === 'section') {
        const s = courseCfg.sections[e.index];
        hud.setSection(s.name);
        if (started) hud.toast(s.name, '', 1.8);
      } else if (e.type === 'hit') {
        hud.flash();
        hud.toast(`충돌! 내구도 -${e.damage}`, 'bad');
      } else if (e.type === 'smash') {
        const o = e.obstacle;
        shards.burst({ x: e.x, z: -(e.d - base), halfW: o.halfW, halfL: o.halfL, color: view.shardColor(o), carX: e.carX, speed: e.speed, big: o.cls === 'big' });
        combo++;
        hud.toast(combo > 1 ? `파괴! ×${combo}` : '파괴!', 'good');
      } else if (e.type === 'nearMiss') hud.toast(`아슬아슬! 부스터 +${car.cfg.boost.nearMissChargePct}%`, 'good');
      else if (e.type === 'blastWarn' && !game.invincible) hud.toast(`${courseEntry.look.blastWord} 예고! ${blastAdvice(e.obstacle)}`, 'bad', 1.1);
      else if (e.type === 'takeoff' && !director.clears(car.speed)) hud.toast('속도 부족!', 'bad', 1.0);
      else if (e.type === 'land') hud.toast(`착지 · ${Math.round(e.distance)}m`, 'good');
      else if (e.type === 'finish' || e.type === 'fail') endTimer = e.type === 'finish' ? vfxCfg.cine.finish.resultDelaySec : 1.1;
    }
  }
  let forcedInput = null; // 점검용: 정해 준 입력으로 달린다
  function stepGame(dt) {
    vfx.advance(dt);
    const cmd = forcedInput || (botOn ? bot() : input.read());
    const before = car.distance;
    const wasBoosting = car.boosting;
    game.update(dt, cmd);
    rivals.update(dt);
    if (engine.update(dt) === 1) audio.shift();
    if (car.boosting && !wasBoosting) audio.boost();
    heading += course.curvatureAt(before) * (car.distance - before);
    if (car.speedKmh > topKmh && game.phase === 'running') topKmh = car.speedKmh;
  }

  // ── 게임 루프
  const wheels = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, amount: 1, push: 0 }));
  const wakeWheels = [0, 1].map(() => ({ x: 0, z: 0, amount: 1, push: 0 })); // 경쟁 차 한 대의 뒷바퀴
  const sparkCfg = vfxCfg.sparks;
  let sparkWait = sparkCfg.everySec[1]; // 다음 바닥 불꽃까지
  let sparkLeft = 0; // 지금 튀는 불꽃의 남은 시간
  let sparkCarry = 0;
  const carPos = new THREE.Vector3();
  const aheadPos = new THREE.Vector3();
  let last = performance.now();
  let acc = 0;
  let time = 0;
  let frameCount = 0;
  let lastClock = 0;
  let renderScene = () => {}; // 마지막 화면을 그대로 다시 그린다 (멈춘 채 창 크기가 바뀔 때)

  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.1, rawDt);
    last = now;
    if (paused && !redraw) return;
    redraw = false;
    if (paused) return renderScene();
    time += dt;
    if (started && game.phase === 'running' && rawDt < 1) {
      perfTime += rawDt;
      perfFrames++;
    }
    if (started && !fixedScale && auto.update(rawDt) !== null) layout();

    if (started) {
      if (timeScale > 0) director.update(dt);
      acc += dt * timeScale * director.timeScale;
      const maxSteps = Math.ceil(14 * Math.max(timeScale, 0));
      let steps = 0;
      while (acc >= STEP && steps < maxSteps) {
        stepGame(STEP);
        acc -= STEP;
        steps++;
      }
      if (steps === maxSteps) acc = 0;
      handleEvents();
      if (endTimer > 0) {
        endTimer -= Math.min(rawDt, 1); // 실제 시간 기준 (느린 기기에서도 결과가 늦게 뜨지 않게)
        if (game.failReason === 'caught') wallAdvance += 70 * dt;
        if (endTimer <= 0) showResult();
      }
    }

    // 300m를 지나면 좌표를 되감는다 (풍경이 같으므로 이음매가 보이지 않는다)
    let local = car.distance - base;
    while (local >= L) {
      base += L;
      local -= L;
      spray.shiftZ(L);
      shards.shiftZ(L);
    }
    const carZ = -local;

    // 커브: 앞쪽 도로를 옆으로 휘고, 해를 반대로 돌린다
    const d = car.distance;
    const kVis = (course.curvatureAt(d + 40) + course.curvatureAt(d + 140)) / 2;
    shared.uBend.value.set(kVis / 2, carZ, base, 0);
    const ch = Math.cos(heading);
    const sh = Math.sin(heading);
    shared.uSunDir.value.set(sunBase.x * ch + sunBase.z * sh, sunBase.y, -sunBase.x * sh + sunBase.z * ch);

    if (!game.invincible) combo = 0;
    // 연출은 게임 안의 시간으로 흐른다 (멈춤·슬로모션에 맞춰)
    const simDt = Math.min(0.1, vfx.clock - lastClock);
    lastClock = vfx.clock;
    fx.update(simDt);
    shards.update(simDt);
    const danger = game.phase === 'running' ? game.danger : 0;
    model.root.position.z = carZ;
    model.update(dt, car, time);
    const onRoad = course.groundAt(d) !== null;
    if (!onRoad) model.shadow.visible = false;
    rivalView.update(dt, time, d, carZ, shared.uBend.value.x);
    const place = started && rivals.active ? rivals.place : 0;
    if (place !== shownPlace) {
      shownPlace = place;
      placeEl.hidden = !place;
      placeEl.textContent = place ? `${place}위 / ${rivals.total}대` : '';
    }
    boostFx.update(simDt, car, carZ, time);
    // 차 바닥 불꽃: 최고 속도에 가까울 때 가끔 짧게
    if (started && !car.airborne && car.speed >= car.vTop * sparkCfg.fromSpeedRatio) {
      sparkWait -= simDt;
      if (sparkWait <= 0) {
        sparkWait = sparkCfg.everySec[0] + Math.random() * (sparkCfg.everySec[1] - sparkCfg.everySec[0]);
        sparkLeft = sparkCfg.burstSec;
      }
    }
    if (sparkLeft > 0) {
      sparkLeft -= simDt;
      sparkCarry += sparkCfg.perSec * simDt;
      const n = Math.floor(sparkCarry);
      sparkCarry -= n;
      if (n && !car.airborne) shards.scrape({ x: car.x, z: carZ, speed: car.speed, n });
    }
    document.body.classList.toggle('boosting', car.boosting && started);
    chase.update(dt, car, carZ, time, danger, boostFx.kick);
    const shot = director.shot;
    // 운전석 시점은 달리는 동안에만. 점프·도착 연출과 시작 화면은 바깥 카메라
    inCar = viewMode === 'cockpit' && started && !shot;
    if (shot) cine.apply(shot, car, carZ);
    else if (!started) cine.garage(0.62 + Math.sin(time * 0.22) * 0.95, car, carZ, (garagePanel.offsetWidth + 18) / innerWidth);
    else if (inCar) seatCam.update(dt, car, model.body, model.seat, boostFx.kick);
    model.cockpit.update(dt, car, inCar, engine.ratio);
    model.headBeams.visible = !!q.beams && started && !inCar; // 차 안에서 보면 길 가운데를 뿌옇게 가린다
    model.top.visible = !inCar; // 지붕 위 부품(지붕 판·짐받이·보조등)은 차 안에서 눈앞을 가린다
    if (inCar !== document.body.classList.contains('in-car')) document.body.classList.toggle('in-car', inCar); // 속도·회전수는 차 안 계기 화면이 보여 준다
    const near = inCar ? vfxCfg.cockpit.nearM : NEAR_M;
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    hud.setCine(shot ? shot.name : '');
    world.follow(carZ, d, !!shot || !started);
    world.updateLeans(base, leanOf);
    road.follow(car.x, carZ, car.braking ? 1 : 0);
    view.update(base, time, track.viewDistanceM, wallAdvance, !!shot || !started);

    // 물보라: 뒷바퀴가 주로, 드리프트 때는 미끄러지는 반대쪽으로 더 튄다 (공중에서는 없음)
    const th = -car.yaw;
    const cos = Math.cos(th);
    const sin = Math.sin(th);
    const wet = car.airborne || car.y < -0.01 ? 0 : 1;
    for (let i = 0; i < 4; i++) {
      const [ox, oz] = i < 2 ? model.rearWheelOffsets[i] : model.frontWheelOffsets[i - 2];
      wheels[i].x = car.x + ox * cos + oz * sin;
      wheels[i].z = carZ - ox * sin + oz * cos;
      wheels[i].amount = wet * (i < 2 ? 1 : 0.3) * (car.drifting ? 1.6 : 1);
      wheels[i].push = car.drifting ? -Math.sign(car.slip) * 3.5 : 0;
    }
    // 가까운 경쟁 차도 물보라를 낸다. 입자 상한은 그대로라 그만큼 내 차 몫이 준다
    const wakes = spray.max >= vfxCfg.rivalSpray.minPool ? rivalView.wakes : [];
    const wakeFit = Math.min(1, vfxCfg.rivalSpray.maxShare / (wakes.reduce((s, w) => s + w.amount, 0) * vfxCfg.rivalSpray.share || 1));
    let wakeShare = 0;
    for (const w of wakes) {
      const share = vfxCfg.rivalSpray.share * w.amount * wakeFit;
      wakeWheels[0].x = w.x - 0.8;
      wakeWheels[1].x = w.x + 0.8;
      wakeWheels[0].z = wakeWheels[1].z = w.z + 1.4;
      spray.emitFrom(dt, wakeWheels, w.speed, 0, share, vfxCfg.rivalSpray.grow);
      wakeShare += share;
    }
    spray.emitFrom(dt, wheels, car.speed, car.lateralVel, 1 - wakeShare);
    spray.step(dt, car.speed); // 움직이기는 한 화면에 한 번만 (차마다 부르면 알갱이가 몇 배 빨리 날아가 차 앞에 뜬다)
    weather.update(started ? vfx.clock : time, car.speed, d);

    road.renderReflection(renderer, scene, camera, [spray.points, weather.object, model.shadow, world.followers, boostFx.group, ...rivalView.shadows]);
    carPos.set(car.x, 0.6 + Math.max(car.y, -6), carZ);
    // 화면이 빨려 들어가는 점: 평소엔 길 앞, 연출 카메라일 때는 차
    if (shot || !started) aheadPos.copy(carPos);
    else aheadPos.set(car.x * 0.4, 1.2, carZ - 400);
    if (inCar) {
      // 운전석: 보닛 앞머리보다 아래(차 안)는 흐리지 않는다
      const [, hy, hz] = model.cockpit.hoodTip;
      carPos.set(car.x - hz * Math.sin(car.yaw), Math.max(car.y, -6) + hy, carZ + hz * Math.cos(car.yaw));
    }
    renderScene = () => post.render({ speedRatio: (car.speed / car.vTop) * (shot ? 0.45 : 1), boost: chase.boostLevel, kick: boostFx.kick, boostLook: vfxCfg.boost.screen, danger, flash: fx.flash, time, carPos, aheadPos, cockpit: inCar });
    renderScene();

    audio.update(director.timeScale);
    hud.setRpm(engine.ratio);
    hud.setAir(car.airborne && car.y > 0 ? d - course.jump.lip : null);
    minimap.update(dt);
    hud.update(dt, car, car.cfg.boost.minActivatePct, game, rawDt);
    frameCount++;
  }

  pickCar(carIndex);
  chase.snap(car);
  seatCam.snap(car);
  requestAnimationFrame(frame);

  statusEl.textContent = courseEntry.goal;
  startBtn.disabled = false;
  if (tourRun) {
    autoStart = true;
    startBtn.click();
  }
  setTimeout(() => {
    audio.prepare();
    if (audio.hosted) audio.start(); // 코스를 바꿔 다시 열린 화면: 시작 화면에서도 음악이 바로 이어진다
  }, 300);

  // 점검·캡처용 (게임 진행에는 쓰지 않는다)
  window.__game = {
    game,
    shadeCanvas,
    casters: world.casters,
    spray,
    car,
    renderer,
    applyQuality,
    get quality() {
      return qualityName;
    },
    get scale() {
      return fixedScale || auto.scale;
    },
    get fps() {
      return hud.fps;
    },
    get frames() {
      return frameCount;
    },
    get paused() {
      return paused;
    },
    get resultVisible() {
      return hud.resultVisible;
    },
    setBot(on) {
      botOn = on;
    },
    setInput(cmd) {
      forcedInput = cmd;
    },
    courseId: courseEntry.id,
    holdTour: (on) => (tourHold = on),
    get tour() {
      return { counting: !!tourTimer, left: tourLeft, next: nextCourse.id, count: tourCount, grid: rivals.grid };
    },
    pickCar,
    get carId() {
      return car.cfg.id;
    },
    setTimeScale(x) {
      timeScale = x;
    },
    // 코스의 원하는 지점으로 옮긴다 (붕괴선은 150m 뒤)
    warp(distance, kmh = 250) {
      car.distance = distance;
      car.speed = kmh / 3.6;
      car.x = 0;
      car.lateralVel = 0;
      game.collapseD = distance - 150;
      for (const o of course.obstacles) if (o.d0 < distance + 20) o.gone = true;
      game.sectionIndex = -1;
      base = Math.floor(distance / L) * L;
      heading = 0;
      for (let s = 0; s < distance; s += 5) heading += course.curvatureAt(s) * 5;
      spray.clear();
      shards.clear();
      chase.snap(car);
      seatCam.snap(car);
      fx.reset();
      director.reset();
      engine.reset();
    },
    get view() {
      return { mode: viewMode, inCar, eye: camera.position.toArray(), near: camera.near, fov: camera.fov, cluster: { ...model.cockpit.shown }, map: model.cockpit.mapInfo };
    },
    // 점검용: 차 안의 한 점(차체 기준 자리)이 화면 어디에 그려지는지 (px). 운전석 시점의 떨림을 잴 때 쓴다
    seatProbe(local = [0, model.seat.y - 0.3, model.seat.z - 0.5]) {
      const p = model.body.localToWorld(new THREE.Vector3(...local)).project(camera);
      const far = new THREE.Vector3(camera.position.x, 30, camera.position.z - 600).project(camera);
      return [(p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight, (far.x * 0.5 + 0.5) * innerWidth, (0.5 - far.y * 0.5) * innerHeight];
    },
    setView,
    get wakes() {
      return rivalView.wakes.length; // 지금 물보라를 내는 경쟁 차 수
    },
    // 카메라가 차 뒤에 자리를 잡게 한다 (빨리 돌린 직후 캡처용)
    settleCamera() {
      const carZ = -(car.distance - base);
      for (let i = 0; i < 30; i++) chase.update(0.05, car, carZ, time, 0);
    },
    scene,
    vfx,
    director,
    audio,
    engine,
    // 지금 기울어져 있는 길가 건물 수
    get leaning() {
      return [...ruins.values()].filter((r) => Math.abs(r.d - car.distance) < 300 && leanAt(r, car.distance) > 0.05).length;
    },
    // 화면을 그리지 않고 규칙만 빠르게 돌린다 (끝나면 멈춘다)
    fastForward(seconds) {
      for (let i = 0; i < seconds / STEP && game.phase === 'running'; i++) stepGame(STEP);
      handleEvents();
    },
  };
}

boot().catch((err) => {
  console.error(err);
  statusEl.textContent = `시작하지 못했습니다: ${err.message}`;
  statusEl.classList.add('error');
});
