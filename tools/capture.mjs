// 직접 실행해 확인하는 스크립트: PC·폰 가로 화면을 띄워 조작을 눌러 보고, 캡처와 콘솔 오류 수를 남긴다.
// 사용: node tools/capture.mjs [출력 폴더]   (Playwright + Chromium 필요)
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = resolve(process.argv[2] || join(ROOT, 'docs', 'captures'));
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
const base = `http://127.0.0.1:${server.address().port}/`;
await mkdir(OUT, { recursive: true });

const QUICK = process.argv.includes('--quick');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { errors: [], checks: [] };
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '통과' : '실패'}  ${name}${detail ? '  — ' + detail : ''}`);
};

async function open(label, contextOptions, url = base) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(`[${label}] console: ${m.text()}`);
    if (m.type() === 'warning') console.log(`  (경고 ${label}) ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => report.errors.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => report.errors.push(`[${label}] requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) report.errors.push(`[${label}] http ${r.status()}: ${r.url()}`);
  });
  await page.goto(url);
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
    const c = window.__game.car;
    return { kmh: c.speedKmh, x: c.x, drifting: c.drifting, boosting: c.boosting, boostPct: c.boostPct, quality: window.__game.quality, distance: c.distance };
  });
const setSpeed = (page, kmh) => page.evaluate((v) => (window.__game.car.speed = v / 3.6), kmh);
const shot = async (page, name) => {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  캡처 ${name}.png`);
};

// ───────── 빠른 확인: 주행 장면만
if (QUICK) {
  for (const [label, opts] of [
    ['quick-pc-high', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }],
    ['quick-phone-low', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ]) {
    const { context, page } = await open(label, opts);
    await page.click('#btn-start');
    await setSpeed(page, 265);
    await frames(page, 22);
    await shot(page, label);
    await context.close();
  }
  await browser.close();
  server.close();
  console.log(`콘솔·네트워크 오류 ${report.errors.length}건`);
  report.errors.forEach((e) => console.log('  ' + e));
  process.exit(report.errors.length ? 1 : 0);
}

// ───────── PC (키보드, 높음 화질이 기본)
{
  const { context, page } = await open('pc', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  let s = await state(page);
  check('PC 기본 화질은 높음', s.quality === 'high', s.quality);
  await shot(page, 'pc-0-start');
  await page.click('#btn-start');
  await frames(page, 6);
  s = await state(page);
  check('PC: 시작하면 스스로 가속', s.kmh > 1, `${s.kmh.toFixed(0)}km/h`);

  await setSpeed(page, 265);
  await frames(page, 25);
  await shot(page, 'pc-1-high-cruise');

  const x0 = (await state(page)).x;
  await page.keyboard.down('ArrowRight');
  await frames(page, 6);
  await page.keyboard.up('ArrowRight');
  s = await state(page);
  check('PC: → 키로 오른쪽 이동', s.x > x0 + 0.3, `x ${x0.toFixed(2)} → ${s.x.toFixed(2)}`);

  await setSpeed(page, 230);
  const pctBefore = (await page.evaluate(() => (window.__game.car.boostPct = 20), null), 20);
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.down('Space');
  await frames(page, 9);
  s = await state(page);
  check('PC: 브레이크+조향 → 드리프트, 부스터 충전', s.drifting && s.boostPct > pctBefore, `drifting=${s.drifting}, ${s.boostPct.toFixed(1)}%`);
  await shot(page, 'pc-2-high-drift');
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowLeft');

  await page.evaluate(() => {
    window.__game.car.boostPct = 100;
    window.__game.car.x = 1.75;
  });
  await setSpeed(page, 288);
  await page.keyboard.down('ShiftLeft');
  await frames(page, 12);
  s = await state(page);
  check('PC: Shift → 부스터 발동, 290km/h 초과', s.boosting && s.kmh > 290, `${s.kmh.toFixed(0)}km/h`);
  await shot(page, 'pc-3-high-boost');
  await page.keyboard.up('ShiftLeft');

  await page.keyboard.press('KeyQ');
  await frames(page, 4);
  s = await state(page);
  check('PC: Q 키로 화질 전환(낮음)', s.quality === 'low', s.quality);
  await setSpeed(page, 265);
  await frames(page, 20);
  await shot(page, 'pc-4-low-cruise');
  await page.click('#btn-quality');
  await frames(page, 4);
  check('PC: 화질 버튼으로 다시 높음', (await state(page)).quality === 'high');

  // 300m 되감기를 여러 번 지나도 문제없는지
  const d0 = (await state(page)).distance;
  await setSpeed(page, 290);
  await frames(page, 80);
  s = await state(page);
  check('PC: 300m 구간을 여러 번 넘겨도 계속 주행', s.distance - d0 > 320, `${(s.distance - d0).toFixed(0)}m 진행`);

  await page.keyboard.press('KeyR');
  await frames(page, 2);
  s = await state(page);
  check('PC: R 키로 다시 시작', s.distance < 30 && s.kmh < 60, `${s.kmh.toFixed(0)}km/h`);
  await context.close();
}

// ───────── 폰 가로 (터치, 낮음 화질이 기본)
{
  const { context, page } = await open('phone', {
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  });
  let s = await state(page);
  check('폰 기본 화질은 낮음', s.quality === 'low', s.quality);
  await shot(page, 'phone-0-start');
  await page.tap('#btn-start');
  await frames(page, 6);
  check('폰: 조작 버튼 표시', await page.isVisible('[data-action="brake"]'));

  await setSpeed(page, 265);
  await frames(page, 25);
  await shot(page, 'phone-1-low-cruise');

  const x0 = (await state(page)).x;
  await page.dispatchEvent('[data-action="left"]', 'pointerdown', { pointerId: 1, pointerType: 'touch' });
  await frames(page, 6);
  s = await state(page);
  check('폰: ◀ 버튼으로 왼쪽 이동', s.x < x0 - 0.3, `x ${x0.toFixed(2)} → ${s.x.toFixed(2)}`);
  await page.dispatchEvent('[data-action="brake"]', 'pointerdown', { pointerId: 2, pointerType: 'touch' });
  await frames(page, 8);
  s = await state(page);
  check('폰: ◀ + 브레이크 동시 터치 → 드리프트', s.drifting);
  await shot(page, 'phone-2-low-drift');
  await page.dispatchEvent('[data-action="brake"]', 'pointerup', { pointerId: 2, pointerType: 'touch' });
  await page.dispatchEvent('[data-action="left"]', 'pointerup', { pointerId: 1, pointerType: 'touch' });

  await page.evaluate(() => {
    window.__game.car.boostPct = 100;
    window.__game.car.x = -1.75;
  });
  await setSpeed(page, 288);
  await page.dispatchEvent('[data-action="boost"]', 'pointerdown', { pointerId: 3, pointerType: 'touch' });
  await frames(page, 12);
  s = await state(page);
  check('폰: 부스터 버튼 발동', s.boosting && s.kmh > 290, `${s.kmh.toFixed(0)}km/h`);
  await shot(page, 'phone-3-low-boost');
  await page.dispatchEvent('[data-action="boost"]', 'pointerup', { pointerId: 3, pointerType: 'touch' });

  await page.tap('#btn-quality');
  await frames(page, 4);
  s = await state(page);
  check('폰: 화질 버튼으로 높음 전환', s.quality === 'high', s.quality);
  await setSpeed(page, 265);
  await frames(page, 20);
  await shot(page, 'phone-4-high-cruise');
  await context.close();
}

// ───────── 폰 세로: 가로로 돌리라는 안내
{
  const { context, page } = await open('portrait', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  check('폰 세로: 가로 전환 안내 표시', await page.isVisible('#rotate'));
  await context.close();
}

await browser.close();
server.close();

const failed = report.checks.filter((c) => !c.ok);
console.log(`\n콘솔·네트워크 오류 ${report.errors.length}건, 확인 항목 ${report.checks.length}개 중 실패 ${failed.length}개`);
report.errors.forEach((e) => console.log('  ' + e));
process.exit(report.errors.length || failed.length ? 1 : 0);
