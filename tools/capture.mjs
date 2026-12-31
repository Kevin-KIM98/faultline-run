// 직접 실행해 확인하는 스크립트: PC·폰 가로 화면으로 코스를 처음부터 끝까지 달려 보고, 캡처와 콘솔 오류 수를 남긴다.
// 사용: node tools/capture.mjs [출력 폴더] [--only=이름,이름] [--hires]   (Playwright + Chromium 필요, 약 2분)
// 장면들은 서로 다른 창에서 동시에 돈다. 먼 구간까지는 화면을 그리지 않고 규칙만 빨리 돌려서(fastForward) 이동한다.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const OUT = resolve(args.find((a) => !a.startsWith('--')) || join(ROOT, 'docs', 'captures'));
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT)) throw new Error('forbidden');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const root = `http://127.0.0.1:${server.address().port}/`; // 바깥 틀 (index.html)
const base = `${root}game.html`; // 게임 화면만. 점검용 window.__game이 여기에 있다
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { errors: [], checks: [] };
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '통과' : '실패'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const DSF = args.includes('--hires') ? 2 : 1; // --hires: 사람에게 보여 줄 2배 해상도 캡처 (GPU 없는 환경에서는 6분 이상)
const PC = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: DSF };
const CAR_IDS = JSON.parse(await readFile(join(ROOT, 'data', 'cars.json'), 'utf8')).cars.map((c) => c.id); // 고를 수 있는 차 (순서대로)
const PHONE = { viewport: { width: 844, height: 390 }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

async function open(label, contextOptions, query = '') {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.setDefaultTimeout(180000); // GPU 없는 환경에서는 한 프레임이 몇 초씩 걸린다
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(`[${label}] console: ${m.text()}`);
    if (m.type() === 'warning') console.log(`  (경고 ${label}) ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => report.errors.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => report.errors.push(`[${label}] requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) report.errors.push(`[${label}] http ${r.status()}: ${r.url()}`);
  });
  // 느린 점검 환경에서 화면이 흐려지지 않게 해상도를 고정한다 (자동 조절은 따로 확인)
  // 연속 주행은 도착 5초 뒤 화면을 다시 열므로, 그것을 보는 장면(race)만 켠다
  if (!query.includes('tour=')) query += `${query ? '&' : '?'}tour=off`;
  await page.goto(base + query + (query.includes('scale=') ? '' : '&scale=1'));
  await page.waitForFunction(() => window.__game && !document.getElementById('btn-start').disabled, null, { timeout: 120000 });
  return { context, page };
}
const frames = (page, n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const target = window.__game.frames + n;
        const tick = () => (window.__game.frames >= target ? done() : requestAnimationFrame(tick));
        tick();
      }),
    n,
  );
const state = (page) =>
  page.evaluate(() => {
    const g = window.__game.game;
    const c = g.car;
    return { kmh: c.speedKmh, x: c.x, y: c.y, drifting: c.drifting, boosting: c.boosting, boostPct: c.boostPct, airborne: c.airborne, distance: c.distance, phase: g.phase, failReason: g.failReason, durability: g.durability, gap: g.gap, time: g.time, stars: g.stars, continued: g.continued, canContinue: g.canContinue, quality: window.__game.quality, section: g.sectionIndex, jump: g.stats.jumpDistance, hits: g.stats.hits };
  });
// 조건이 될 때까지 규칙만 빨리 돌린다 (조건은 브라우저 안에서 평가되는 식)
const runUntil = (page, condition, maxSec = 150) =>
  page.evaluate(
    ([condition, maxSec]) => {
      const G = window.__game;
      const g = G.game;
      const test = new Function('g', 'car', `return (${condition});`);
      for (let t = 0; t < maxSec && g.phase === 'running' && !test(g, g.car); t += 1 / 30) G.fastForward(1 / 30);
      return test(g, g.car);
    },
    [condition, maxSec],
  );
// 규칙을 조금씩 돌리며 화면도 그린다 (이어지는 입자가 나오게)
async function roll(page, sec) {
  for (let t = 0; t < sec; t += 0.05) {
    await page.evaluate(() => window.__game.fastForward(0.05));
    await frames(page, 1);
  }
}
async function cinema(label, opt, tag) {
  const { context, page } = await open(`${label} 연출`, opt, '?bot');
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.setTimeScale(0));
  const fx = () => page.evaluate(() => ({ alive: window.__game.vfx.alive, shot: window.__game.director.shot, scale: window.__game.director.timeScale }));
  await runUntil(page, 'car.distance > 1130');
  await roll(page, 0.5);
  await shot(page, `${tag}-20-ruins`);
  await page.evaluate(() => window.__game.setTimeScale(0)); // shot은 찍은 뒤 시간을 다시 흐르게 한다
  check(`${label}: 붕괴 거리에서 건물이 기울고 먼지가 난다`, (await page.evaluate(() => window.__game.leaning)) >= 3 && (await fx()).alive > 5, `기운 건물 ${await page.evaluate(() => window.__game.leaning)}채, 입자 ${(await fx()).alive}개`);
  await runUntil(page, 'car.distance > 2000 && g.course.obstacles.some(o => o.type === "blast" && o.state === "blast")');
  await roll(page, 0.15);
  await shot(page, `${tag}-21-blast`);
  await page.evaluate(() => window.__game.setTimeScale(0));
  check(`${label}: 폭발에서 불꽃과 연기가 난다`, (await fx()).alive > 20, `입자 ${(await fx()).alive}개`);
  // 점프와 도착은 실제로 흘려 보내며 카메라가 켜졌다 꺼지는지 본다
  const until = (test) => page.waitForFunction(new Function(`const s = window.__game.director.shot; const g = window.__game.game; return ${test};`), null, { polling: 'raf', timeout: 90000 });
  await runUntil(page, 'car.distance > g.course.jump.lip - 20');
  await page.evaluate(() => window.__game.setTimeScale(1));
  await until('s && s.name === "jump" && s.t > 0.35');
  const j = await fx();
  await page.evaluate(() => window.__game.setTimeScale(0));
  await frames(page, 2);
  await page.screenshot({ path: join(OUT, `${tag}-22-jump-camera.png`) });
  await page.evaluate(() => window.__game.setTimeScale(1));
  await until('!s && g.car.airborne || g.phase !== "running" || !g.car.airborne');
  check(`${label}: 점프 때 슬로모션 앞모습 카메라, 착지 전에 추격 카메라로 돌아온다`, j.scale < 0.5 && (await state(page)).airborne);
  await page.evaluate(() => window.__game.setTimeScale(0));
  await runUntil(page, 'car.distance > 4175');
  await page.evaluate(() => window.__game.setTimeScale(1));
  await until('s && s.name === "finish" && s.t > 0.7');
  await page.evaluate(() => window.__game.setTimeScale(0));
  // 느린 환경에서는 장면이 끝나기 전에 결과 화면이 뜨므로 찍는 동안만 가린다
  await page.evaluate(() => (document.getElementById('result').style.visibility = 'hidden'));
  await frames(page, 1);
  await page.screenshot({ path: join(OUT, `${tag}-23-finish-camera.png`) });
  await page.evaluate(() => (document.getElementById('result').style.visibility = ''));
  check(`${label}: 도착하면 카메라가 차 앞으로 돈다`, (await state(page)).phase === 'finished');
  await waitResult(page);
  await page.click('#btn-retry');
  await frames(page, 2);
  check(`${label}: 다시 시작하면 연출이 모두 초기화된다`, (await fx()).shot === null && (await page.evaluate(() => document.body.dataset.cine)) === '');
  await context.close();
}
// 코스 2: 시작 화면에서 고르고, 구간마다 보며 완주하고, 기록이 코스별로 남는지
// part: 1 = 용암 지대까지, 2 = 다리부터 끝까지 (PC 높음은 느려서 둘로 나눠 동시에 돌린다)
async function mountain(label, opt, tag, part) {
  const { context, page } = await open(`${label} 산악`, opt, '?bot');
  const id = () => page.evaluate(() => window.__game.courseId);
  const ready = () => page.waitForFunction(() => window.__game && !document.getElementById('btn-start').disabled, null, { timeout: 120000 });
  check(`${label} 코스: 처음에는 도시 코스`, (await id()) === 'city');
  const cityBest = JSON.stringify({ time: 60.5, stars: 2, car: 'fault', durability: 70 });
  await page.evaluate((b) => localStorage.setItem('faultline.best', b), cityBest);
  await Promise.all([page.waitForEvent('load'), pick(page, 'mountain')]);
  await ready();
  check(`${label} 코스: 고르면 바뀌고, 도시 기록은 보이지 않는다`, (await id()) === 'mountain' && (await page.isHidden('#best-record')) && (await page.textContent('#start-status')).includes('4.4km'), await page.textContent('#start-status'));
  await frames(page, 2);
  await page.screenshot({ path: join(OUT, `${tag}-40-mountain-start.png`) });
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.setTimeScale(0));
  const at = async (condition, name) => {
    const ok = await runUntil(page, condition);
    await shot(page, `${tag}-${name}`);
    await page.evaluate(() => window.__game.setTimeScale(0));
    return ok;
  };
  const near = (type, from, to) => `g.course.obstacles.some(o => o.type === "${type}" && !o.gone && o.d - car.distance > ${from} && o.d - car.distance < ${to})`;
  if (part !== 2) {
    await at(`car.distance > 480 && ${near('traffic', 20, 45)}`, '41-forest');
    check(`${label} 코스: 비탈에서 바위가 떨어진다`, await at('g.course.obstacles.some(o => o.type === "falling" && o.state === "falling" && o.timer > 0.35)', '42-slide'));
    check(`${label} 코스: 쓰러진 나무가 길을 막는다`, await at(near('log', 14, 26), '43-log'));
    check(`${label} 코스: 용암 분출 예고`, await at('g.course.obstacles.some(o => o.type === "blast" && o.state === "warn" && o.timer > 0.55)', '44-lava'), await page.textContent('#toast'));
    await runUntil(page, 'g.course.obstacles.some(o => o.type === "blast" && o.state === "blast")');
    await roll(page, 0.15);
    const alive = await page.evaluate(() => window.__game.vfx.alive);
    check(`${label} 코스: 분출에서 불꽃과 연기가 난다`, alive > 20, `입자 ${alive}개`);
  }
  if (part === 1) return void (await context.close());
  const until = (test) => page.waitForFunction(new Function(`const s = window.__game.director.shot; const g = window.__game.game; return ${test};`), null, { polling: 'raf', timeout: 90000 });
  await runUntil(page, 'car.distance > g.course.jump.lip - 20');
  await page.evaluate(() => window.__game.setTimeScale(1));
  await until('s && s.name === "jump" && s.t > 0.35');
  await page.evaluate(() => window.__game.setTimeScale(0));
  await frames(page, 2);
  await page.screenshot({ path: join(OUT, `${tag}-45-bridge-camera.png`) });
  await page.evaluate(() => window.__game.setTimeScale(0));
  await runUntil(page, 'car.airborne && car.distance > g.course.jump.lip + 32');
  await shot(page, `${tag}-46-canyon`);
  await page.evaluate(() => window.__game.setTimeScale(0));
  await at(`car.distance > 2900 && ${near('hole', 14, 30)}`, '47-ledge');
  await at('car.distance > 3930', '48-tunnel-entrance');
  await at('car.distance > 4180', '49-tunnel');
  await runUntil(page, 'g.phase !== "running"');
  await page.evaluate(() => window.__game.setTimeScale(1));
  await waitResult(page);
  await frames(page, 2);
  await page.screenshot({ path: join(OUT, `${tag}-50-mountain-result.png`) });
  const s = await state(page);
  check(`${label} 코스: 자동 운전 완주`, s.phase === 'finished' && s.jump >= 60, `${s.time.toFixed(1)}초, 별 ${s.stars}, 내구도 ${s.durability}`);
  const best = await page.evaluate(() => [localStorage.getItem('faultline.best'), JSON.parse(localStorage.getItem('faultline.best.mountain'))]);
  check(`${label} 코스: 기록이 코스별로 남는다`, best[0] === cityBest && Math.abs(best[1]?.time - s.time) < 0.01, `${best[1]?.time.toFixed(2)}초`);
  await page.click('#btn-garage');
  await Promise.all([page.waitForEvent('load'), pick(page, 'city')]);
  await ready();
  check(`${label} 코스: 도시로 돌아오면 도시 기록이 보인다`, (await id()) === 'city' && (await page.textContent('#best-record')).includes('1:00.5'), await page.textContent('#best-record'));
  await context.close();
}
// 진짜 터치로 위로 민다 (touch-action이 막고 있으면 밀리지 않는다)
async function swipeUp(page, x, y, dist) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
  await send('touchStart', y);
  for (let i = 1; i <= 10; i++) await send('touchMove', y - (dist * i) / 10);
  await send('touchEnd');
  await page.waitForTimeout(400);
}
// 시작 화면에서 코스 고르기 창을 열어 고른다
async function pick(page, id) {
  await page.click('#course-open');
  await page.click(`[data-course="${id}"]`);
}
// 코스 3~12: 코스마다 네 곳을 찍고 끝까지 달려 본다 (폰 낮음 / PC 높음은 두 곳)
async function newCourses(ids, label, opt, tag) {
  for (const id of ids) {
    const { context, page } = await open(`${label} ${id}`, opt, `?bot&course=${id}`);
    await page.click('#btn-start');
    await page.evaluate(() => window.__game.setTimeScale(0));
    const jump = await page.evaluate(() => window.__game.game.course.jump.lip);
    const stops = opt === PC ? [360, 1200] : [360, 1200, jump - 150, jump + 900];
    for (const [i, d] of stops.entries()) {
      await runUntil(page, `car.distance > ${d}`);
      await shot(page, `${tag}-60-${id}-${i + 1}`);
      await page.evaluate(() => window.__game.setTimeScale(0));
    }
    await runUntil(page, 'g.phase !== "running"');
    await page.evaluate(() => window.__game.setTimeScale(1));
    await waitResult(page);
    const s = await state(page);
    const best = await page.evaluate((id) => JSON.parse(localStorage.getItem(`faultline.best.${id}`)), id);
    check(`${label} ${id}: 자동 운전 완주, 기록이 남는다`, s.phase === 'finished' && s.jump >= 60 && Math.abs(best?.time - s.time) < 0.01, `${s.time.toFixed(1)}초, 별 ${s.stars}`);
    await context.close();
  }
}
// 멈춘 채로 몇 프레임 그린 뒤 찍는다 (카메라·잔상이 자리를 잡도록)
async function shot(page, name, { freeze = true, settle = 2 } = {}) {
  if (freeze) await page.evaluate(() => (window.__game.setTimeScale(0), window.__game.settleCamera()));
  await frames(page, settle);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  if (freeze) await page.evaluate(() => window.__game.setTimeScale(1));
  console.log(`  캡처 ${name}.png`);
}
const waitResult = (page) => page.waitForFunction(() => window.__game.resultVisible, null, { timeout: 90000 });

// ── 장면들
const scenarios = {
  // 자동 운전으로 완주하며 구간마다 캡처 (PC, 화질 높음)
  async pcRun() {
    const { context, page } = await open('PC 완주', PC, '?bot');
    await frames(page, 3);
    await page.screenshot({ path: join(OUT, 'pc-01-start.png') });
    await page.click('#btn-start');
    let s = await state(page);
    check('PC: 기본 화질은 높음', s.quality === 'high', s.quality);
    await runUntil(page, 'car.distance > 330 && g.course.obstacles.some(o => o.type === "traffic" && !o.gone && o.d - car.distance > 25 && o.d - car.distance < 70)');
    await shot(page, 'pc-02-city');
    await runUntil(page, 'car.distance > 1000 && g.course.obstacles.some(o => o.type === "falling" && o.state === "falling" && o.timer > 0.35)');
    await shot(page, 'pc-03-collapse');
    await runUntil(page, 'g.course.obstacles.some(o => o.type === "blast" && o.state === "warn" && o.timer > 0.55)');
    await shot(page, 'pc-04-blast-warning');
    await runUntil(page, 'g.course.obstacles.some(o => o.type === "blast" && o.state === "blast" && o.timer > 0.12)');
    await shot(page, 'pc-05-blast');
    await runUntil(page, 'car.distance > g.course.jump.lip - 170');
    await shot(page, 'pc-06-jump-notice');
    s = await state(page);
    check('점프 400m 전부터 안내가 보인다', await page.isVisible('#notice'), await page.textContent('#notice'));
    await runUntil(page, 'car.airborne && car.distance > g.course.jump.lip + 28');
    await shot(page, 'pc-07-jump');
    s = await state(page);
    check('점프대에서 차가 뜬다', s.airborne && s.y > 0.5, `높이 ${s.y.toFixed(1)}m, ${s.kmh.toFixed(0)}km/h`);
    await runUntil(page, 'car.distance > 3120');
    await shot(page, 'pc-08-coast');
    await runUntil(page, 'car.distance > 3690');
    await shot(page, 'pc-09-tunnel-entrance');
    await runUntil(page, 'car.distance > 4010');
    await shot(page, 'pc-10-tunnel');
    await runUntil(page, 'g.phase !== "running"');
    await waitResult(page);
    await shot(page, 'pc-11-result', { freeze: false, settle: 2 });
    s = await state(page);
    check('자동 운전이 처음부터 끝까지 완주한다', s.phase === 'finished' && s.jump >= 60, `${s.time.toFixed(1)}초, 별 ${s.stars}, 내구도 ${s.durability}, 점프 ${s.jump.toFixed(0)}m`);
    check('결과 화면: 탈출 성공 + 별점', (await page.textContent('#result-title')) === '탈출 성공' && (await page.isVisible('#result-stars')));
    const best = await page.evaluate(() => JSON.parse(localStorage.getItem('faultline.best')));
    check('최고 기록이 저장된다', best && Math.abs(best.time - s.time) < 0.01, best ? `${best.time.toFixed(2)}초` : '없음');
    await page.keyboard.press('Enter');
    await frames(page, 2);
    s = await state(page);
    check('결과 화면에서 Enter로 다시 시작', s.phase === 'running' && s.distance < 100 && !(await page.isVisible('#result')), `${s.distance.toFixed(0)}m`);
    await context.close();
  },

  // 폰 가로 화면 (화질 낮음 기본) 완주
  async phoneRun() {
    const { context, page } = await open('폰 완주', PHONE, '?bot');
    await frames(page, 3);
    await page.screenshot({ path: join(OUT, 'phone-01-start.png') });
    await page.tap('#btn-start');
    let s = await state(page);
    check('폰: 기본 화질은 낮음', s.quality === 'low', s.quality);
    check('폰: 터치 버튼이 보인다', await page.isVisible('#touch'));
    await runUntil(page, 'car.distance > 1000 && g.course.obstacles.some(o => (o.type === "debris_big" || o.type === "falling") && !o.gone && o.state !== "idle" || o.type === "debris_big" && !o.gone && o.d - car.distance > 25 && o.d - car.distance < 70)');
    await shot(page, 'phone-02-collapse');
    await runUntil(page, 'g.course.obstacles.some(o => o.type === "blast" && o.state === "warn" && o.timer > 0.55)');
    await shot(page, 'phone-03-blast-warning');
    await runUntil(page, 'car.airborne && car.distance > g.course.jump.lip + 28');
    await shot(page, 'phone-04-jump');
    await runUntil(page, 'car.distance > 3340');
    await shot(page, 'phone-05-coast');
    await runUntil(page, 'car.distance > 3950');
    await shot(page, 'phone-06-tunnel');
    await runUntil(page, 'g.phase !== "running"');
    await waitResult(page);
    await shot(page, 'phone-07-result', { freeze: false, settle: 2 });
    s = await state(page);
    check('폰: 자동 운전 완주 + 결과 화면', s.phase === 'finished' && (await page.isVisible('#result')), `${s.time.toFixed(1)}초, 별 ${s.stars}`);
    await page.tap('#btn-retry');
    await frames(page, 2);
    s = await state(page);
    check('폰: 다시 하기 버튼', s.phase === 'running' && s.distance < 100);
    await context.close();
  },

  // 사람이 누르는 조작 (PC 키보드)
  async pcControls() {
    const { context, page } = await open('PC 조작', PC, '?q=low');
    await page.click('#btn-start');
    await page.waitForFunction(() => window.__game.car.speedKmh > 60, null, { timeout: 60000 });
    check('PC: 시작하면 스스로 가속한다', true);
    const x0 = (await state(page)).x;
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction((x0) => window.__game.car.x > x0 + 1.5, x0, { timeout: 30000 }).catch(() => {});
    await page.keyboard.up('ArrowRight');
    let s = await state(page);
    check('PC: → 키로 오른쪽 이동', s.x > x0 + 1.5, `x ${x0.toFixed(1)} → ${s.x.toFixed(1)}`);
    const m0 = (await state(page)).x;
    await page.mouse.move(500, 400);
    await page.mouse.down();
    await page.mouse.move(420, 400);
    await page.evaluate(() => window.__game.fastForward(0.4));
    await page.mouse.up();
    s = await state(page);
    check('PC: 마우스로 누른 채 왼쪽으로 끌면 왼쪽 이동', s.x < m0 - 1, `x ${m0.toFixed(1)} → ${s.x.toFixed(1)}`);
    await page.evaluate(() => window.__game.warp(3810, 260)); // 장애물 없는 터널에서 드리프트·부스터 확인
    const b0 = (await state(page)).boostPct;
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowLeft');
    await page.evaluate(() => window.__game.fastForward(0.4));
    s = await state(page);
    const drifted = s.drifting;
    await page.evaluate(() => window.__game.fastForward(2.9));
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('ArrowLeft');
    s = await state(page);
    check('PC: 브레이크 + 조향 = 드리프트, 부스터 충전', drifted && s.boostPct >= b0 + 25, `${b0.toFixed(0)}% → ${s.boostPct.toFixed(0)}%`);
    await page.keyboard.down('ShiftLeft');
    await page.evaluate(() => window.__game.fastForward(0.3));
    s = await state(page);
    await page.keyboard.up('ShiftLeft');
    check('PC: Shift로 부스터 발동', s.boosting, `${s.kmh.toFixed(0)}km/h`);
    await page.keyboard.press('KeyQ');
    await frames(page, 2);
    const q1 = (await state(page)).quality;
    await page.keyboard.press('KeyQ');
    await frames(page, 2);
    const q2 = (await state(page)).quality;
    check('PC: Q로 화질이 낮음 → 높음 → 보통으로 돈다', q1 === 'high' && q2 === 'medium', `${q1}, ${q2}`);
    await page.keyboard.press('KeyR');
    await frames(page, 2);
    s = await state(page);
    check('PC: R로 다시 시작', s.distance < 60 && s.phase === 'running', `${s.distance.toFixed(0)}m`);
    // 멈춤: P로 멈추면 거리·시간이 그대로이고, 다시 P로 이어진다
    const still = async () => {
      const a = await state(page);
      await page.waitForTimeout(700);
      const b = await state(page);
      return a.distance === b.distance && a.time === b.time;
    };
    await page.keyboard.press('KeyP');
    check('PC: P로 멈춤', (await page.isVisible('#pause')) && (await still()) && !(await page.evaluate(() => window.__game.audio.running)));
    await page.screenshot({ path: join(OUT, 'pc-16-pause.png') });
    await page.keyboard.press('KeyP');
    const d1 = (await state(page)).distance;
    await page.waitForFunction((d) => window.__game.car.distance > d + 1, d1, { timeout: 30000 }).catch(() => {});
    check('PC: 다시 P로 이어서 달린다', (await page.isHidden('#pause')) && (await state(page)).distance > d1);
    // 다른 탭으로 넘어간 것처럼 만든다
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // 돌아왔을 때
    check('PC: 다른 화면으로 넘어가면 저절로 멈추고, 돌아와도 조용히 기다린다', (await page.isVisible('#pause')) && (await still()) && !(await page.evaluate(() => window.__game.audio.running)));
    await page.click('#btn-restart');
    await frames(page, 2);
    s = await state(page);
    check('PC: 멈춤 화면의 처음부터', (await page.isHidden('#pause')) && s.distance < 60 && s.phase === 'running');
    // 그래픽 장치를 잃으면 안내한다
    await page.evaluate(() => document.getElementById('game').dispatchEvent(new Event('webglcontextlost')));
    check('PC: 그래픽 장치를 잃으면 다시 열기 안내', (await page.isVisible('#pause')) && (await page.textContent('#btn-resume')) === '다시 열기' && (await page.isHidden('#btn-restart')));
    await context.close();
  },

  // 폰 터치 조작
  async phoneControls() {
    const { context, page } = await open('폰 조작', PHONE, '');
    await page.tap('#btn-start');
    await page.waitForFunction(() => window.__game.car.speedKmh > 60, null, { timeout: 60000 });
    // 실제 터치 입력을 보낸다 (손가락 여러 개 가능): fingers = { 번호: [x, y] }
    const cdp = await context.newCDPSession(page);
    const touch = (type, fingers) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: Object.entries(fingers).map(([id, [x, y]]) => ({ id: Number(id), x, y })) });
    const center = async (action) => {
      const r = await page.locator(`[data-action="${action}"]`).boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    check('폰: 좌우 버튼은 없고 드래그 안내가 보인다', (await page.locator('[data-action="left"], [data-action="right"]').count()) === 0 && (await page.isVisible('#drag-hint')));
    // 화면 진행은 멈추고, 입력이 처리된 뒤 정해진 시간만 돌린다 (느린 환경에서도 결과가 같게)
    await page.evaluate(() => window.__game.setTimeScale(0));
    const run = async (sec) => {
      await frames(page, 2);
      await page.evaluate((sec) => window.__game.fastForward(sec), sec);
    };
    const x0 = (await state(page)).x;
    await touch('touchStart', { 1: [250, 250] });
    await run(0.3);
    let s = await state(page);
    check('폰: 누르기만 하면 직진', Math.abs(s.x - x0) < 0.1);
    await touch('touchMove', { 1: [180, 250] });
    await run(0.5);
    s = await state(page);
    check('폰: 누른 채 왼쪽으로 끌면 왼쪽 이동', s.x < x0 - 1.5, `x ${x0.toFixed(1)} → ${s.x.toFixed(1)}`);
    await shot(page, 'phone-09-drag');
    await page.evaluate(() => window.__game.setTimeScale(0));
    await touch('touchMove', { 1: [300, 250] });
    await run(0.8); // 왼쪽으로 가던 속도를 줄이는 시간 포함
    const x1 = s.x;
    s = await state(page);
    check('폰: 떼지 않고 오른쪽으로 되돌리면 오른쪽 이동', s.x > x1 + 1, `x ${x1.toFixed(1)} → ${s.x.toFixed(1)}`);
    await touch('touchEnd', {});
    await run(0.6);
    const x2 = (await state(page)).x;
    await run(0.4);
    check('폰: 손을 떼면 직진, 안내는 사라진다', Math.abs((await state(page)).x - x2) < 0.1 && !(await page.isVisible('#drag-hint')));
    await page.evaluate(() => window.__game.warp(3810, 260));
    const brake = await center('brake');
    await touch('touchStart', { 1: [220, 250] });
    await touch('touchStart', { 1: [220, 250], 2: brake });
    await touch('touchMove', { 1: [290, 250], 2: brake });
    await run(1);
    await shot(page, 'phone-08-touch-controls');
    await page.evaluate(() => window.__game.setTimeScale(0));
    await run(2.3);
    await touch('touchEnd', {});
    s = await state(page);
    check('폰: 두 손가락(드래그 + 브레이크)으로 드리프트, 부스터 충전', s.boostPct >= 25, `${s.boostPct.toFixed(0)}%`);
    await touch('touchStart', { 1: await center('boost') });
    await run(0.3);
    s = await state(page);
    await touch('touchEnd', {});
    check('폰: 부스터 버튼', s.boosting, `${s.kmh.toFixed(0)}km/h`);
    await page.tap('#btn-quality');
    await frames(page, 2);
    check('폰: 화질 버튼으로 높음 전환', (await state(page)).quality === 'high');
    await page.tap('#btn-pause');
    check('폰: 멈춤 버튼', await page.isVisible('#pause'));
    await page.screenshot({ path: join(OUT, 'phone-11-pause.png') });
    await page.tap('#btn-pause-garage');
    check('폰: 멈춤 화면에서 차·코스 바꾸기', (await page.isVisible('#start')) && (await page.isHidden('#pause')));
    await context.close();
    // 해상도 자동 조절: 점검 환경은 아주 느리므로 저절로 낮아지되 하한을 지켜야 한다
    const slow = await open('폰 자동 해상도', PHONE, '?bot&scale=auto');
    await slow.page.click('#btn-start');
    const min = await slow.page.evaluate(async () => (await (await fetch('./data/quality.json')).json()).levels.low.auto.min);
    await slow.page.waitForFunction(() => window.__game.scale < 1, null, { timeout: 40000 }).catch(() => {});
    const a = await slow.page.evaluate(() => ({ scale: window.__game.scale, w: document.getElementById('game').width, css: innerWidth }));
    check('폰: 느리면 해상도가 저절로 낮아진다', a.scale < 1 && a.scale >= min && a.w < a.css * DSF, `${Math.round(a.scale * 100)}%, ${a.w}px`);
    await slow.context.close();
    // 세로로 들면 돌려 달라는 안내
    const portrait = await open('폰 세로', { ...PHONE, viewport: { width: 390, height: 844 } }, '');
    check('폰 세로: 가로로 돌리라는 안내', await portrait.page.isVisible('#rotate'));
    await portrait.context.close();
  },

  // 부스터 무적: 앞의 장애물을 실제로 들이받아 부순다 (PC 높음 + 폰 낮음)
  async smash() {
    for (const [label, opt, name] of [['PC', PC, 'pc-15-smash'], ['폰', PHONE, 'phone-10-smash']]) {
      const { context, page } = await open(`${label} 파괴`, opt);
      await page.click('#btn-start');
      await page.evaluate(() => {
        const G = window.__game;
        const g = G.game;
        G.setTimeScale(0);
        // 붕괴 거리의 큰 잔해 바로 앞, 같은 차선에서 부스터를 켠다
        const o = g.course.obstacles.find((o) => o.type === 'debris_big');
        G.warp(o.d - 60, 280);
        g.car.x = o.x;
        g.car.boostPct = 100;
      });
      await page.keyboard.down('ShiftLeft');
      const hit = await runUntil(page, 'g.stats.smashed > 0', 3);
      await page.keyboard.up('ShiftLeft');
      const s = await state(page);
      check(`${label}: 부스터 중 충돌하면 부수고 지나간다`, hit && s.durability === 100 && s.hits === 0 && s.kmh > 280, `${s.kmh.toFixed(0)}km/h, 내구도 ${s.durability}`);
      // 조각이 흩어진 순간까지 조금 진행시킨 뒤 찍는다
      await page.evaluate(() => window.__game.setTimeScale(0.6));
      await frames(page, 3);
      await shot(page, name);
      check(`${label}: "무적" 표시`, (await page.textContent('#boost-label')).includes('무적'));
      await context.close();
    }
  },

  // M3 연출: 건물 붕괴, 폭발 입자, 점프·도착 카메라 (PC 높음 + 폰 낮음)
  async pcCinema() {
    await cinema('PC', PC, 'pc');
  },
  async phoneCinema() {
    await cinema('폰', PHONE, 'phone');
  },

  // 코스 2 "불의 고개" (PC 높음 + 폰 낮음)
  async pcMountain() {
    await mountain('PC', PC, 'pc', 1);
  },
  async pcMountain2() {
    await mountain('PC', PC, 'pc', 2);
  },
  async phoneMountain() {
    await mountain('폰', PHONE, 'phone');
  },

  // 코스 고르기 창: 12장이 다 있고, 열고 닫히며, 폰 가로에서 넘치지 않는다
  async coursePicker() {
    for (const [label, opt, tag] of [['PC', PC, 'pc'], ['폰', PHONE, 'phone']]) {
      const { context, page } = await open(`${label} 코스 고르기`, opt);
      await page.click('#course-open');
      await page.waitForFunction(() => [...document.querySelectorAll('.course-card img')].every((i) => i.complete && i.naturalWidth > 0));
      const v = await page.evaluate(() => {
        const box = document.getElementById('courses');
        const cut = [...document.querySelectorAll('.course-card b')].filter((b) => b.scrollWidth > b.parentElement.clientWidth || b.offsetHeight > 26).length;
        return { cards: document.querySelectorAll('.course-card').length, wide: box.scrollWidth > box.clientWidth, tall: box.scrollHeight > box.clientHeight + 1, cut };
      });
      check(`${label} 코스 고르기: 12장이 한 화면에 들어온다`, v.cards === 12 && !v.wide && !v.tall && !v.cut, JSON.stringify(v));
      await page.screenshot({ path: join(OUT, `${tag}-39-courses.png`) });
      if (opt === PHONE) {
        // 실제 폰은 주소창 때문에 더 낮다. 아주 낮으면 손가락으로 밀어 아래 코스를 고른다
        const fits = () => page.evaluate(() => { const b = document.getElementById('courses'); return b.scrollHeight <= b.clientHeight + 1; });
        await page.setViewportSize({ width: 855, height: 348 });
        check('폰 코스 고르기: 주소창이 있는 높이(348)에서도 12장이 다 보인다', await fits());
        await page.screenshot({ path: join(OUT, 'phone-39-courses-348.png') });
        await page.setViewportSize({ width: 740, height: 250 });
        await swipeUp(page, 370, 200, 150);
        const top = await page.evaluate(() => document.getElementById('courses').scrollTop);
        check('폰 코스 고르기: 낮은 화면(250)에서 손가락으로 밀린다', !(await fits()) && top > 20 && !(await page.isHidden('#courses')), `${top.toFixed(0)}px`);
        await page.screenshot({ path: join(OUT, 'phone-39-courses-250.png') });
        await Promise.all([page.waitForEvent('load'), page.tap('[data-course="storm"]')]);
        await page.waitForFunction(() => window.__game && !document.getElementById('btn-start').disabled);
        check('폰 코스 고르기: 밀어서 마지막 코스를 고른다', (await page.evaluate(() => window.__game.courseId)) === 'storm');
        await page.setViewportSize({ width: 740, height: 230 });
        await swipeUp(page, 620, 190, 120);
        const p = await page.evaluate(() => { const e = document.querySelector('.garage-panel'); return [e.scrollTop, e.scrollHeight - e.clientHeight]; });
        check('폰 시작 화면: 낮은 화면에서 고르기 판이 밀린다', p[1] < 2 || p[0] > 10, p.join(' / '));
        await page.setViewportSize(PHONE.viewport);
        await page.click('#course-open');
      }
      await page.keyboard.press('Escape');
      check(`${label} 코스 고르기: Esc로 닫힌다`, await page.isHidden('#courses'));
      await context.close();
    }
  },
  async newCoursesA() {
    await newCourses(['neon', 'canyon', 'snow'], '폰', PHONE, 'phone');
  },
  async newCoursesB() {
    await newCourses(['cherry', 'jungle', 'glacier'], '폰', PHONE, 'phone');
  },
  async newCoursesC() {
    await newCourses(['autumn', 'moon', 'planet', 'storm'], '폰', PHONE, 'phone');
  },
  async newCoursesPcA() {
    await newCourses(['neon', 'canyon', 'snow', 'cherry', 'jungle'], 'PC', PC, 'pc');
  },
  async newCoursesPcB() {
    await newCourses(['glacier', 'autumn', 'moon', 'planet', 'storm'], 'PC', PC, 'pc');
  },

  // M4: 소리(켜짐·끄기·저장), RPM 막대, 미니맵, 점프 거리, 교통 차량 (PC 높음 + 폰 낮음)
  // 경쟁 차량·순위·연속 주행
  async race() {
    const rankRows = (page) => page.evaluate(() => [...document.querySelectorAll('#result-rank li')].map((li) => ({ me: li.classList.contains('me'), text: li.textContent })));
    {
      const { context, page } = await open('PC 경쟁', PC, '?bot&tour=on');
      check('경쟁: 시작 화면에 옵션 두 개가 켜져 있다 (경쟁 차량은 보통)', (await page.textContent('#opt-rivals')).includes('보통') && (await page.textContent('#opt-tour')).includes('켬'));
      await page.click('#btn-start');
      await page.evaluate(() => window.__game.setTimeScale(0));
      await frames(page, 2);
      let t = await page.evaluate(() => window.__game.tour);
      check('경쟁: 5대가 출발하고 처음에는 내가 맨 뒤', t.grid.length === 5 && t.grid[4] === 'me' && (await page.textContent('#place')) === '5위 / 5대', await page.textContent('#place'));
      await runUntil(page, 'g.time > 1.2');
      await page.evaluate(() => window.__game.settleCamera());
      await frames(page, 2);
      await shot(page, 'pc-18-grid');
      check('경쟁: 앞서가는 경쟁 차가 물보라를 낸다 (보통·높음 화질)', (await page.evaluate(() => window.__game.wakes)) >= 1, `${await page.evaluate(() => window.__game.wakes)}대`);
      await runUntil(page, 'g.phase !== "running"');
      await page.evaluate(() => window.__game.setTimeScale(1));
      await waitResult(page);
      const rows = await rankRows(page);
      const mine = rows.findIndex((r) => r.me) + 1;
      check('경쟁: 결과에 5대 순위표와 내 순위', rows.length === 5 && mine > 0 && (await page.textContent('#result-lead')).startsWith(`5대 중 ${mine}위(보통)`), await page.textContent('#result-lead'));
      t = await page.evaluate(() => (window.__game.holdTour(true), window.__game.tour));
      check('연속 주행: 도착하면 다음 코스를 센다', t.counting && t.next === 'mountain' && (await page.isVisible('#btn-next')) && !(await page.isVisible('#btn-retry')), await page.textContent('#btn-next'));
      await shot(page, 'pc-19-rank');
      await page.click('#btn-stay');
      await page.evaluate(() => window.__game.holdTour(false));
      await page.waitForTimeout(6000);
      t = await page.evaluate(() => ({ ...window.__game.tour, course: window.__game.courseId }));
      check('연속 주행: "여기서 멈추기"를 누르면 넘어가지 않는다', !t.counting && t.course === 'city' && (await page.isVisible('#btn-retry')) && !(await page.isVisible('#btn-next')));
      // 옵션을 끄면 경쟁 차도, 자동 넘김도 없다
      await page.click('#btn-garage');
      // 보통 → 어려움 → 끔 → 쉬움 → 보통 순서로 돈다
      const seen = [];
      for (let i = 0; i < 4; i++) {
        await page.click('#opt-rivals');
        seen.push((await page.textContent('#opt-rivals')).replace('경쟁 차량', '').trim());
      }
      check('옵션: 경쟁 차량 단계가 차례로 바뀐다', seen.join() === '어려움,끔,쉬움,보통', seen.join(' → '));
      await page.click('#opt-rivals');
      await page.click('#opt-rivals');
      await page.click('#opt-tour');
      await page.click('#btn-start');
      await page.evaluate(() => window.__game.setTimeScale(0));
      await frames(page, 2);
      const hidden = !(await page.isVisible('#place'));
      await runUntil(page, 'g.phase !== "running"');
      await page.evaluate(() => window.__game.setTimeScale(1));
      await waitResult(page);
      t = await page.evaluate(() => window.__game.tour);
      check('옵션: 끄면 순위·순위표·자동 넘김이 없다', hidden && (await rankRows(page)).length === 0 && !t.counting && (await page.isVisible('#btn-retry')), await page.textContent('#result-lead'));
      const saved = await page.evaluate(() => [localStorage.getItem('faultline.rivals'), localStorage.getItem('faultline.tour')].join());
      check('옵션: 고른 값이 기기에 남는다', saved === 'off,off', saved);
      await context.close();
    }
    {
      const { context, page } = await open('폰 연속', PHONE, '?bot&tour=on&course=moon');
      await page.click('#btn-start');
      await page.evaluate(() => window.__game.setTimeScale(0));
      await runUntil(page, 'g.phase !== "running"');
      await page.evaluate(() => window.__game.setTimeScale(1));
      await waitResult(page);
      const order = (await rankRows(page)).map((r) => r.me);
      const fits = await page.evaluate(() => [...document.querySelectorAll('#result .panel button:not([hidden]), #result-hint, #result-rank li')].every((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5; }));
      check('폰 연속: 순위표와 버튼이 한 화면에 들어온다', fits && order.length === 5);
      await page.evaluate(() => window.__game.holdTour(true));
      await shot(page, 'phone-12-rank');
      await page.evaluate(() => window.__game.holdTour(false));
      // 기다리면 다음 코스가 열리고 저절로 출발한다. 출발 순번 = 방금 통과한 순위
      await page.waitForFunction(() => window.__game && window.__game.courseId === 'planet' && window.__game.game.phase === 'running', null, { timeout: 120000 });
      const t = await page.evaluate(() => ({ ...window.__game.tour, start: document.getElementById('start').hidden, hud: !document.getElementById('hud').hidden }));
      check('폰 연속: 다음 코스(붉은 행성)가 저절로 출발한다', t.start && t.hud && t.count === 1, `연속 ${t.count}`);
      check('폰 연속: 통과 순위가 다음 코스의 출발 순번', t.grid.indexOf('me') === order.indexOf(true), t.grid.join(' '));
      await page.evaluate(() => window.__game.setTimeScale(0));
      await runUntil(page, 'g.time > 1.2');
      await page.evaluate(() => window.__game.settleCamera());
      await frames(page, 2);
      await shot(page, 'phone-13-next-course');
      await context.close();
    }
  },

  // 바깥 틀(index.html): 코스가 바뀌어도 소리 장치가 그대로 남아, 다시 누르지 않아도 소리가 난다
  async shell() {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    page.setDefaultTimeout(180000);
    page.on('console', (m) => m.type() === 'error' && report.errors.push(`[틀] console: ${m.text()}`));
    page.on('pageerror', (e) => report.errors.push(`[틀] pageerror: ${e.message}`));
    page.on('response', (r) => r.status() >= 400 && report.errors.push(`[틀] http ${r.status()}: ${r.url()}`));
    await page.goto(`${root}?bot&tour=on&scale=1&q=low&course=moon`);
    const inner = (fn, arg) => page.evaluate(([src, arg]) => new Function('w', 'arg', `return (${src})(w, arg)`)(document.getElementById('frame').contentWindow, arg), [fn.toString(), arg]);
    await page.waitForFunction(() => {
      const w = document.getElementById('frame').contentWindow;
      return w.__game && !w.document.getElementById('btn-start').disabled;
    });
    check('틀: 주소의 값이 게임으로 넘어간다', (await inner((w) => w.__game.courseId)) === 'moon');
    check('틀: 화면 가장자리 여백을 게임에 알려 준다', (await inner((w) => w.document.documentElement.style.getPropertyValue('--sa-left'))) === '0px');
    const frame = page.frames().find((f) => f.url().includes('game.html'));
    await frame.click('#btn-start');
    await page.waitForFunction(() => window.__faultlineHost.ctx && window.__faultlineHost.ctx.state === 'running');
    const first = await page.evaluate(() => {
      const h = window.__faultlineHost;
      h.ctx.__first = true; // 같은 소리 장치가 다음 코스에서도 쓰이는지 보려고 표시해 둔다
      return { nodes: h.nodes.length, sources: h.sources.length };
    });
    check('틀: 소리 장치를 틀이 쥔다', first.nodes === 2 && first.sources > 0, `돌고 있는 소리 ${first.sources}개`);
    await inner((w) => {
      const G = w.__game;
      G.setTimeScale(0);
      for (let i = 0; i < 20000 && G.game.phase === 'running'; i++) G.fastForward(1 / 60);
      G.setTimeScale(1);
    });
    // 아무것도 누르지 않고 기다린다 → 다음 코스가 열리고 소리가 바로 난다
    await page.waitForFunction(() => {
      const w = document.getElementById('frame').contentWindow;
      return w.__game && w.__game.courseId === 'planet' && w.__game.game.phase === 'running';
    });
    let level = 0;
    for (let i = 0; i < 20 && level < 0.002; i++) {
      await page.waitForTimeout(150);
      level = Math.max(level, await inner((w) => w.__game.audio.level()));
    }
    const next = await page.evaluate(() => {
      const h = window.__faultlineHost;
      return { same: h.ctx.__first === true, state: h.ctx.state, nodes: h.nodes.length, sources: h.sources.length };
    });
    check('틀: 다음 코스에서 누르지 않아도 소리가 난다', next.same && next.state === 'running' && level >= 0.002 && (await inner((w) => w.__game.audio.running)), `음량 ${level.toFixed(3)}`);
    check('틀: 앞 코스의 소리는 끊고 새 코스의 소리만 남는다', next.nodes === 2 && next.sources === first.sources, `돌고 있는 소리 ${next.sources}개`);
    await context.close();
  },

  // 배경 음악: 주행·시작 화면에서 흐르고, 버튼으로 꺼지며, 소리를 끄면 함께 꺼진다
  async music() {
    for (const [label, opt] of [['PC', PC], ['폰', PHONE]]) {
      const { context, page } = await open(`${label} 음악`, opt, '?course=neon');
      const level = async (fn = 'musicLevel') => {
        let max = 0;
        for (let i = 0; i < 12; i++) {
          await page.waitForTimeout(120);
          max = Math.max(max, await page.evaluate((fn) => window.__game.audio[fn](), fn));
        }
        return max;
      };
      check(`${label} 음악: 시작 화면에 "음악 켬" 버튼`, (await page.textContent('#opt-music')).includes('켬'));
      await page.click('#btn-start');
      const race = await level();
      check(`${label} 음악: 주행 중에 음악이 흐른다`, race > 0.01, `크기 ${race.toFixed(3)}`);
      await page.click('#btn-pause');
      await page.click('#btn-pause-garage');
      const calm = await level();
      check(`${label} 음악: 시작 화면으로 돌아와도 잔잔하게 이어진다`, calm > 0.005, `크기 ${calm.toFixed(3)}`);
      await page.click('#opt-music');
      await page.waitForTimeout(700);
      const off = await level();
      check(`${label} 음악: 버튼으로 끄면 멎고 설정이 남는다`, off < 0.001 && (await page.evaluate(() => localStorage.getItem('faultline.music'))) === 'off' && (await page.textContent('#opt-music')).includes('끔'), `크기 ${off.toFixed(4)}`);
      await page.click('#btn-start');
      const sfx = await level('level');
      check(`${label} 음악: 음악을 꺼도 효과음은 난다`, sfx > 0.01 && (await level()) < 0.001, `효과음 ${sfx.toFixed(3)}`);
      await context.close();
    }
  },

  // 운전석 1인칭 시점: 버튼·C 키로 바꾸고, 차 안에서 보이며, 연출은 바깥 카메라, 설정이 남는다
  async cockpit() {
    for (const [label, opt, name] of [['PC', PC, 'pc'], ['폰', PHONE, 'phone']]) {
      const { context, page } = await open(`${label} 운전석`, opt, `?bot&rivals=off${name === 'phone' ? '' : '&q=high'}`);
      const view = () => page.evaluate(() => ({ ...window.__game.view, car: [window.__game.car.x, window.__game.car.y], label: document.querySelector('#btn-view b').textContent, phase: window.__game.game.phase }));
      const settle = async () => {
        await page.evaluate(() => window.__game.fastForward(0.3));
        await frames(page, 3);
      };
      await page.click('#btn-start');
      await settle();
      let v = await view();
      check(`${label} 운전석: 처음은 뒤에서 보는 시점`, v.mode === 'chase' && !v.inCar && v.label === '뒤' && v.eye[1] > 1.6, `눈 높이 ${v.eye[1].toFixed(2)}m`);
      await page.click('#btn-view');
      await settle();
      v = await view();
      check(`${label} 운전석: "시점" 버튼을 누르면 차 안에서 본다`, v.mode === 'cockpit' && v.inCar && v.label === '운전석' && v.eye[1] < 1.3 && Math.abs(v.eye[0] - v.car[0]) < 0.4, `눈 높이 ${v.eye[1].toFixed(2)}m, 차와 좌우 차이 ${Math.abs(v.eye[0] - v.car[0]).toFixed(2)}m`);
      check(`${label} 운전석: 설정이 기기에 남는다`, (await page.evaluate(() => localStorage.getItem('faultline.view'))) === 'cockpit');
      await page.evaluate(() => (window.__game.warp(520, 230), window.__game.fastForward(0.5), window.__game.setTimeScale(0)));
      await frames(page, 3);
      await shot(page, `${name}-70-cockpit`);
      // 계기 화면이 실제 값을 보여 주고, 달리는 동안 실내(계기판·운전대)가 화면에서 떨리지 않는다
      const steady = await page.evaluate(async () => {
        const G = window.__game;
        G.setTimeScale(1);
        G.setInput({ steer: 0, brake: false, boost: true });
        let step = 0;
        let last = null;
        const mapBefore = G.view.map;
        // 부스터가 켜질 때 시야각이 넓어지는 것은 의도한 연출이다. 그 변화가 끝난 뒤, 부스터가 켜진 채로 잰다
        let fov = 0;
        for (let k = 0; k < 60 && Math.abs(G.view.fov - fov) > 0.03; k++) {
          fov = G.view.fov;
          G.car.boostPct = 100;
          await new Promise((r) => requestAnimationFrame(r));
        }
        const t0 = performance.now();
        while (performance.now() - t0 < 2500) {
          G.car.boostPct = 100;
          await new Promise((r) => requestAnimationFrame(r));
          const p = G.seatProbe();
          if (last && G.view.inCar) step = Math.max(step, Math.hypot(p[0] - last[0], p[1] - last[1]));
          last = p;
        }
        G.setInput(null);
        G.setTimeScale(0);
        return { step, kmh: Math.round(G.car.speedKmh), shown: G.view.cluster.kmh, boosting: G.car.boosting, mapBefore, mapAfter: G.view.map };
      });
      check(`${label} 운전석: 부스터로 달려도 실내가 화면에서 떨리지 않는다`, steady.boosting && steady.step < 3, `한 프레임에 최대 ${steady.step.toFixed(1)}px (고치기 전 17px)`);
      check(`${label} 운전석: 지도 화면이 달리는 동안 계속 바뀐다`, steady.mapAfter.draws >= steady.mapBefore.draws + 2 && steady.mapAfter.sum !== steady.mapBefore.sum, `2.5초 동안 ${steady.mapAfter.draws - steady.mapBefore.draws}번 다시 그림`);
      check(`${label} 운전석: 계기 화면이 실제 속도를 보여 준다`, Math.abs(steady.shown - steady.kmh) <= 12, `화면 ${steady.shown} / 실제 ${steady.kmh} km/h`);
      await page.evaluate(() => (window.__game.warp(520, 230), window.__game.fastForward(0.5)));
      await frames(page, 3);
      // 부스터: 차 안에서도 화면이 가려지지 않는다 (밝기가 날아가지 않는다)
      await page.evaluate(() => (window.__game.setTimeScale(1), window.__game.setInput({ steer: 0, brake: false, boost: true }), window.__game.fastForward(0.8), window.__game.setTimeScale(0)));
      await frames(page, 3);
      await shot(page, `${name}-71-cockpit-boost`);
      await page.evaluate(() => (window.__game.setInput(null), window.__game.setTimeScale(1)));
      // 점프: 슬로모션 장면은 바깥 카메라, 끝나면 다시 차 안
      // (다른 연출 점검과 같은 방식: 점프 직전까지 빨리 돌리고, 실제 시간으로 흘려 보낸다)
      const until = (test) => page.waitForFunction(new Function(`const G = window.__game; const s = G.director.shot; const v = G.view; return ${test};`), null, { polling: 'raf', timeout: 90000 });
      await page.evaluate(() => window.__game.setTimeScale(0));
      await runUntil(page, 'car.distance > g.course.jump.lip - 20');
      await page.evaluate(() => window.__game.setTimeScale(1));
      await until('s && s.name === "jump" && s.t > 0.35');
      const mid = await view();
      await until('!s');
      await frames(page, 2);
      const after = await view();
      const jump = { outside: !mid.inCar && mid.near > 0.25, back: after.inCar || after.phase !== 'running', phase: after.phase };
      check(`${label} 운전석: 점프 장면은 바깥에서, 끝나면 다시 차 안`, jump.outside && jump.back, JSON.stringify(jump));
      if (name === 'pc') {
        await page.keyboard.press('KeyC');
        await settle();
        v = await view();
        check('PC 운전석: C 키로 뒤 시점으로 돌아온다', v.mode === 'chase' && !v.inCar && v.near > 0.25);
      } else {
        const boxes = await page.evaluate(() => ['#btn-view', '#btn-sound', '#btn-quality', '#btn-pause', '#btn-full', '.hud-progress', '.minimap', '.tbtn-boost'].map((s) => {
          const e = document.querySelector(s);
          const r = e && !e.hidden && e.offsetParent !== null ? e.getBoundingClientRect() : null;
          return r && r.width ? { s, l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
        }).filter(Boolean));
        const hits = [];
        const me = boxes.find((b) => b.s === '#btn-view');
        for (const b of boxes) if (b !== me && me.l < b.r && b.l < me.r && me.t < b.b && b.t < me.b) hits.push(b.s);
        check('폰 운전석: "시점" 버튼이 다른 버튼·표시와 겹치지 않고 화면 안에 있다', hits.length === 0 && me.l >= 0 && me.r <= (await page.evaluate(() => innerWidth)), hits.join(', '));
      }
      await context.close();
    }
  },

  async soundAndGauges() {
    for (const [label, opt, tag] of [['PC', PC, 'pc'], ['폰', PHONE, 'phone']]) {
      const { context, page } = await open(`${label} 소리`, opt, '?bot');
      await page.click('#btn-start');
      const level = () => page.evaluate(async () => {
        let max = 0;
        for (let i = 0; i < 12; i++) {
          max = Math.max(max, window.__game.audio.level());
          await new Promise((r) => setTimeout(r, 60));
        }
        return max;
      });
      await page.waitForFunction(() => window.__game.audio.running, null, { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => window.__game.setTimeScale(0));
      await runUntil(page, "car.distance > 300 && g.course.obstacles.some(o => o.type === 'traffic' && !o.gone && o.d - car.distance > 9 && o.d - car.distance < 24)");
      await frames(page, 3);
      const on = await level();
      check(`${label}: 시작하면 소리가 난다`, on > 0.005 && on < 0.9, `크기 ${on.toFixed(3)}`);
      await shot(page, `${tag}-30-traffic`);
      await page.evaluate(() => window.__game.setTimeScale(0));
      const lit = await page.locator('#rpm i.on').count();
      check(`${label}: RPM 막대가 회전수를 보여 준다`, lit >= 8 && lit <= 24, `${lit}/24칸, ${await page.evaluate(() => Math.round(window.__game.engine.rpm))}rpm`);
      const drawn = await page.evaluate(() => {
        const c = document.getElementById('minimap');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
        return n / (d.length / 4);
      });
      check(`${label}: 미니맵이 그려진다`, drawn > 0.2, `${Math.round(drawn * 100)}%`);
      const overlap = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const list = ['.hud-progress', '#btn-sound', '.minimap', '.hud-speed', '.hud-durability'].map((s) => [s, box(s)]);
        return list.flatMap(([n, a], i) => list.slice(i + 1).filter(([, b]) => hit(a, b)).map(([m]) => `${n}×${m}`));
      });
      check(`${label}: 화면 표시가 서로 겹치지 않는다`, overlap.length === 0, overlap.join(', '));
      await runUntil(page, 'car.airborne && car.distance > g.course.jump.lip + 20');
      await frames(page, 2);
      check(`${label}: 뛰는 동안 점프 거리가 보인다`, (await page.isVisible('#air')) && Number(await page.textContent('#air-num')) >= 15, `${await page.textContent('#air-num')}m`);
      await page.click('#btn-sound');
      await page.waitForTimeout(500);
      const off = await level();
      check(`${label}: 소리 버튼으로 꺼지고 설정이 저장된다`, off < 0.001 && (await page.evaluate(() => localStorage.getItem('faultline.sound'))) === 'off', `크기 ${off.toFixed(4)}`);
      await context.close();
    }
  },

  // 차 고르기: 버튼·키로 고르고, 저장되고, 실제 주행과 기록에 반영된다 (PC)
  async pcCars() {
    const { context, page } = await open('PC 차', PC, '?q=low');
    const id = () => page.evaluate(() => window.__game.carId);
    check('차: 처음에는 기본 차', (await id()) === 'fault', await page.textContent('#car-name'));
    await page.click('#car-next');
    check('차: ▶ 버튼으로 다음 차', (await id()) === 'bedrock' && (await page.textContent('#car-name')) === '암반');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    check('차: ← 키로 넘기면 끝에서 돌아간다', (await id()) === CAR_IDS[CAR_IDS.length - 1] && (await page.textContent('#car-count')) === `차 ${CAR_IDS.length} / ${CAR_IDS.length}`, await page.textContent('#car-count'));
    for (let k = 0; k < CAR_IDS.length && (await id()) !== 'surge'; k++) await page.keyboard.press('ArrowLeft'); // 가장 빠른 차로
    await page.reload();
    await page.waitForFunction(() => window.__game && !document.getElementById('btn-start').disabled);
    check('차: 다시 열어도 고른 차가 남아 있다', (await id()) === 'surge');
    await frames(page, 2);
    await page.keyboard.press('Enter');
    await frames(page, 1);
    check('차: Enter로 출발한다', (await state(page)).phase === 'running' && !(await page.isVisible('#start')));
    await page.evaluate(() => (window.__game.setTimeScale(0), window.__game.setBot(true)));
    await runUntil(page, 'car.speedKmh > 298');
    check('차: 고른 차의 최고 속도로 달린다', (await state(page)).kmh > 298, `${(await state(page)).kmh.toFixed(0)}km/h`);
    await runUntil(page, 'g.phase !== "running"');
    await page.evaluate(() => window.__game.setTimeScale(1));
    await waitResult(page);
    const best = await page.evaluate(() => JSON.parse(localStorage.getItem('faultline.best')));
    check('차: 최고 기록에 어떤 차인지 남는다', best?.car === 'surge', JSON.stringify(best));
    await shot(page, 'pc-30-result-cars', { freeze: false });
    await page.click('#btn-garage');
    await frames(page, 2);
    check('차: 결과 화면에서 차·코스 바꾸기', (await page.isVisible('#start')) && !(await page.isVisible('#result')) && !(await page.isVisible('#hud')) && (await state(page)).phase === 'ready', await page.textContent('#best-record'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.click('#btn-start');
    await frames(page, 1);
    check('차: 바꾼 차로 다시 출발한다', (await id()) === CAR_IDS[(CAR_IDS.indexOf('surge') + 3) % CAR_IDS.length] && (await state(page)).phase === 'running' && (await state(page)).distance < 100);
    await context.close();
  },
  // 차 열 대: 한 대씩 골라 시작 화면·뒤 시점·운전석 시점이 오류 없이 그려지고 달린다 (PC 높음, 폰 낮음)
  async carTypes() {
    for (const [label, opt, name, q] of [['PC', PC, 'pc', '&q=high'], ['폰', PHONE, 'phone', '']]) {
      for (const car of CAR_IDS) {
        const before = report.errors.length;
        const { context, page } = await open(`${label} ${car}`, opt, `?car=${car}&bot&rivals=off${q}`);
        const picked = (await page.evaluate(() => window.__game.carId)) === car;
        await frames(page, 3);
        await page.screenshot({ path: join(OUT, `${name}-80-garage-${car}.png`) });
        await (name === 'phone' ? page.tap('#btn-start') : page.click('#btn-start'));
        await page.evaluate(() => (window.__game.warp(700, 210), window.__game.fastForward(0.6), window.__game.setTimeScale(0), window.__game.settleCamera()));
        await frames(page, 3);
        const chase = await page.evaluate(() => ({ eye: window.__game.view.eye[1], phase: window.__game.game.phase, kmh: window.__game.car.speedKmh }));
        await shot(page, `${name}-81-chase-${car}`);
        await page.evaluate(() => (window.__game.setView('cockpit'), window.__game.setTimeScale(1), window.__game.fastForward(0.3), window.__game.setTimeScale(0)));
        await frames(page, 3);
        const seat = await page.evaluate(() => ({ inCar: window.__game.view.inCar, eye: window.__game.view.eye[1], kmh: window.__game.view.cluster.kmh }));
        await shot(page, `${name}-82-cockpit-${car}`);
        check(`${label} ${car}: 고른 차로 달리고 두 시점이 그려진다`, picked && chase.phase === 'running' && chase.kmh > 150 && seat.inCar && seat.eye > 0.8 && seat.eye < chase.eye && seat.kmh > 100 && report.errors.length === before, `뒤 시점 눈 ${chase.eye.toFixed(2)}m · 운전석 눈 ${seat.eye.toFixed(2)}m · 오류 ${report.errors.length - before}건`);
        await context.close();
      }
    }
  },
  // 차 고르기: 폰 가로에서 버튼·글자가 겹치거나 잘리지 않는다
  async phoneCars() {
    const { context, page } = await open('폰 차', PHONE);
    for (const [w, h] of [[844, 390], [855, 348], [667, 375], [932, 430]]) {
      await page.setViewportSize({ width: w, height: h });
      if (h !== 348) await page.tap('#car-next'); // 세 번 넘기면 네 번째 차
      await frames(page, 2);
      const bad = await page.evaluate(() => {
        const ids = ['.garage-title h1', '#start-status', '#course-open', '#opt-rivals', '#opt-tour', '#opt-music', '#car-prev', '#car-next', '.garage-panel', '.garage-help'];
        const r = ids.map((q) => [q, document.querySelector(q).getBoundingClientRect()]);
        const out = r.filter(([, a]) => a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight).map(([q]) => `${q} 화면 밖`);
        for (let i = 0; i < r.length; i++) for (let k = i + 1; k < r.length; k++) {
          const [a, b] = [r[i][1], r[k][1]];
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${ids[i]} × ${ids[k]}`);
        }
        const p = document.querySelector('.garage-panel');
        if (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1) out.push('고르기 판 내용이 넘침');
        return out;
      });
      check(`폰 차: ${w}×${h}에서 겹치거나 잘리지 않는다`, bad.length === 0, bad.join(', '));
      await page.screenshot({ path: join(OUT, `phone-30-garage-${w}.png`) });
    }
    check('폰 차: 톡 눌러 넘긴다', (await page.evaluate(() => window.__game.carId)) === 'surge');
    await page.tap('#btn-start');
    await frames(page, 1);
    check('폰 차: 고른 차로 출발한다', (await state(page)).phase === 'running');
    // 버튼이 셋(이어 하기·다시 하기·차·코스 바꾸기)인 실패 화면이 가장 작은 폰에도 들어간다
    await page.setViewportSize({ width: 667, height: 375 });
    await page.evaluate(() => (window.__game.setTimeScale(0), window.__game.setBot(true)));
    await runUntil(page, 'car.distance > g.course.jump.lip + 200');
    await page.evaluate(() => (window.__game.game.fail('wrecked'), window.__game.setTimeScale(1)));
    await waitResult(page);
    await frames(page, 2);
    const cut = await page.evaluate(() => ['#btn-continue', '#btn-retry', '#btn-garage'].filter((q) => { const r = document.querySelector(q).getBoundingClientRect(); return !r.width || r.top < 0 || r.bottom > innerHeight; }));
    await page.screenshot({ path: join(OUT, 'phone-31-fail-buttons.png') });
    check('폰 차: 실패 화면의 버튼 세 개가 모두 보인다', cut.length === 0, cut.join(', '));
    await context.close();
  },

  // 실패 3가지와 이어 하기
  async failures() {
    const { context, page } = await open('실패', PC, '?q=low');
    await page.click('#btn-start');
    // 1) 붕괴에 따라잡힘: 브레이크만 밟고 있기
    await page.keyboard.down('ArrowDown');
    await runUntil(page, 'false', 60);
    await page.keyboard.up('ArrowDown');
    await waitResult(page);
    let s = await state(page);
    check('실패: 붕괴에 따라잡힘', s.phase === 'failed' && s.failReason === 'caught', await page.textContent('#result-title'));
    check('4구간 전 실패에는 이어 하기가 없다', !(await page.isVisible('#btn-continue')));
    await shot(page, 'pc-12-fail-caught', { freeze: false, settle: 2 });
    // 2) 내구도 0: 자동 운전 없이 직진
    await page.click('#btn-retry');
    await runUntil(page, 'false', 120);
    s = await state(page);
    check('실패: 피하지 않고 직진하면 부서지거나 따라잡힌다', s.phase === 'failed', `${s.failReason} @${s.distance.toFixed(0)}m, 충돌 ${s.hits}회`);
    await waitResult(page);
    // 3) 점프 실패 → 이어 하기
    await page.keyboard.press('KeyR');
    await page.evaluate(() => window.__game.setBot(true));
    await runUntil(page, 'car.distance > g.course.jump.lip - 95');
    await page.evaluate(() => window.__game.setBot(false));
    await page.keyboard.down('ArrowDown');
    await runUntil(page, 'car.y < -1.2', 20);
    await shot(page, 'pc-13-fall');
    await runUntil(page, 'false', 20);
    await page.keyboard.up('ArrowDown');
    await waitResult(page);
    s = await state(page);
    check('실패: 속도가 모자라면 끊긴 도로로 추락', s.failReason === 'fall', `${s.kmh.toFixed(0)}km/h`);
    check('4구간 이후 실패에는 이어 하기가 있다', await page.isVisible('#btn-continue'));
    await shot(page, 'pc-14-fail-continue', { freeze: false, settle: 2 });
    await page.click('#btn-continue');
    await frames(page, 2);
    s = await state(page);
    check('이어 하기: 4구간 직전(2,150m)에서 다시 출발', s.phase === 'running' && s.continued && Math.abs(s.distance - 2150) < 30, `${s.distance.toFixed(0)}m`);
    await page.evaluate(() => window.__game.setBot(true));
    await runUntil(page, 'g.phase !== "running"');
    await waitResult(page);
    s = await state(page);
    const best = await page.evaluate(() => localStorage.getItem('faultline.best'));
    check('이어 하기로 도착하면 기록이 남지 않는다', s.phase === 'finished' && best === null, await page.textContent('#result-lead'));
    await context.close();
  },
};

const started = Date.now();
const names = Object.keys(scenarios).filter((n) => !ONLY || ONLY.split(',').includes(n));
await Promise.all(
  names.map((n) =>
    scenarios[n]().catch((e) => {
      report.errors.push(`[${n}] 장면 실행 실패: ${e.message.split('\n')[0]}`);
    }),
  ),
);
await browser.close();
server.close();

const failed = report.checks.filter((c) => !c.ok);
console.log(`\n확인 ${report.checks.length}건 중 통과 ${report.checks.length - failed.length}건 · 콘솔/네트워크 오류 ${report.errors.length}건 · ${((Date.now() - started) / 1000).toFixed(0)}초`);
for (const e of report.errors) console.log('  오류: ' + e);
process.exit(failed.length || report.errors.length ? 1 : 0);
