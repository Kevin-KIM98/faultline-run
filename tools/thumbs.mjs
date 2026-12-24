// 코스 고르기 카드에 쓰는 작은 사진(assets/courses/<코스 id>.jpg)을 게임 화면에서 찍는다.
// 실행: node tools/thumbs.mjs [코스 id…]   풍경을 바꿨으면 다시 찍는다
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const list = JSON.parse(readFileSync(`${ROOT}data/courses.json`)).courses;
const ids = process.argv.slice(2);
// 코스마다 가장 그 코스다운 자리 (m)
const AT = { city: 640, mountain: 560, neon: 330, canyon: 1060, snow: 330, cherry: 380, jungle: 470, glacier: 1120, autumn: 250, moon: 330, planet: 360, storm: 640 };
mkdirSync(`${ROOT}assets/courses`, { recursive: true });
const port = 9000 + Math.floor(Math.random() * 900);
const server = spawn('python3', ['-m', 'http.server', String(port), '-d', ROOT], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const c of list.filter((x) => !ids.length || ids.includes(x.id))) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(90000);
  await page.goto(`http://localhost:${port}/game.html?scale=1&bot&q=high&course=${c.id}`);
  await page.waitForFunction(() => window.__game && !document.getElementById('btn-start').disabled);
  await page.click('#btn-start');
  await page.evaluate(async (d) => {
    const g = window.__game;
    g.setTimeScale(0);
    for (let i = 0; i < 9000 && g.game.car.distance < d && g.game.phase === 'running'; i++) g.fastForward(1 / 60);
    g.settleCamera();
    const until = g.frames + 3;
    while (g.frames < until) await new Promise(requestAnimationFrame);
    for (const el of document.body.children) if (el.id !== 'game' && el.tagName !== 'SCRIPT') el.style.display = 'none';
  }, AT[c.id] ?? 400);
  await page.screenshot({ path: `${ROOT}assets/courses/${c.id}.jpg`, type: 'jpeg', quality: 72 });
  console.log(c.id);
  await page.close();
}
await browser.close();
server.kill();
