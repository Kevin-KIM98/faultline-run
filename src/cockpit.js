// 운전석 실내: 투톤 가죽 계기판(박음질·은색 선), 살아 있는 계기 화면, 운전대, 옆 화면, 둥근 바람구멍, 문턱. 차체(carModel의 body)에 붙어 함께 기운다.
// 실제 차의 실내를 본뜨지 않은 독자 모양이고 로고가 없다. 무늬는 모두 코드로 그린다(외부 파일 없음). 운전석 시점일 때만 보인다.
// 앞 유리에는 틀·기둥을 그리지 않는다 (사용자 요청).
import * as THREE from 'three';
import { rowAt } from './carShapes.js';

const UP = new THREE.Vector3(0, 1, 0);
function bar(a, b, r, mat, sides = 10) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), sides), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, B.sub(A).normalize());
  return m;
}

// ── 코드로 그리는 무늬 (한 번 만들어 모든 차가 함께 쓴다) ──
let TEX = null;
function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
function textures() {
  if (TEX) return TEX;
  // 씨앗이 고정된 무작위 (볼 때마다 같은 무늬)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // 가죽 결: 작은 조약돌 무늬의 높이 → 법선 무늬
  const N = 128;
  const pts = Array.from({ length: 150 }, () => [rnd() * N, rnd() * N]);
  const height = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        const dx = Math.abs(x - px);
        const dy = Math.abs(y - py);
        const d = Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy)); // 이어 붙여도 끊기지 않게
        if (d < d1) [d1, d2] = [d, d1];
        else if (d < d2) d2 = d;
      }
      height[y * N + x] = Math.min(1, (d2 - d1) / 5); // 조약돌 사이 골이 0
    }
  }
  const [leatherC, lctx] = canvasOf(N, N);
  const img = lctx.createImageData(N, N);
  const at = (x, y) => height[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 1.6;
      const ny = (at(x, y - 1) - at(x, y + 1)) * 1.6;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * N + x) * 4;
      img.data[i] = (nx / l) * 127 + 128;
      img.data[i + 1] = (ny / l) * 127 + 128;
      img.data[i + 2] = (1 / l) * 127 + 128;
      img.data[i + 3] = 255;
    }
  }
  lctx.putImageData(img, 0, 0);
  const leather = new THREE.CanvasTexture(leatherC);
  leather.wrapS = leather.wrapT = THREE.RepeatWrapping;

  // 탄소섬유: 2×2 능직
  const [carbonC, cctx] = canvasOf(32, 32);
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const across = (i + j) % 4 < 2;
      const g = across ? cctx.createLinearGradient(i * 8, 0, i * 8 + 8, 0) : cctx.createLinearGradient(0, j * 8, 0, j * 8 + 8);
      g.addColorStop(0, '#0b0b0d');
      g.addColorStop(0.5, across ? '#3a3a40' : '#26262b');
      g.addColorStop(1, '#0b0b0d');
      cctx.fillStyle = g;
      cctx.fillRect(i * 8, j * 8, 8, 8);
    }
  }
  const carbon = new THREE.CanvasTexture(carbonC);
  carbon.wrapS = carbon.wrapT = THREE.RepeatWrapping;
  carbon.colorSpace = THREE.SRGBColorSpace;

  // 박음질: 실 한 땀씩 (사이는 투명)
  const [stitchC, sctx] = canvasOf(32, 8);
  sctx.fillStyle = '#fff';
  sctx.beginPath();
  sctx.roundRect(4, 2, 22, 4, 2);
  sctx.fill();
  const stitch = new THREE.CanvasTexture(stitchC);
  stitch.wrapS = THREE.RepeatWrapping;

  // 바람구멍 살, 스피커 구멍
  const [slatC, vctx] = canvasOf(64, 16);
  vctx.fillStyle = '#060607';
  vctx.fillRect(0, 0, 64, 16);
  vctx.fillStyle = '#2c2c31';
  for (let x = 2; x < 64; x += 8) vctx.fillRect(x, 3, 5, 10);
  const slats = new THREE.CanvasTexture(slatC);
  slats.wrapS = THREE.RepeatWrapping;
  slats.colorSpace = THREE.SRGBColorSpace;

  // 타공 가죽 (손잡이 자리)
  const [perfC, pctx] = canvasOf(32, 32);
  pctx.fillStyle = '#fff';
  pctx.fillRect(0, 0, 32, 32);
  pctx.fillStyle = '#3a3a3a';
  for (const [x, y] of [[8, 8], [24, 8], [16, 24], [0, 24], [32, 24]]) {
    pctx.beginPath();
    pctx.arc(x, y, 3.2, 0, 7);
    pctx.fill();
  }
  const perf = new THREE.CanvasTexture(perfC);
  perf.wrapS = perf.wrapT = THREE.RepeatWrapping;
  perf.colorSpace = THREE.SRGBColorSpace;

  // 운전대 살의 단추판: 검은 유광 판에 작은 단추들 (뜻 없는 기호)
  const [btnC, bctx] = canvasOf(128, 64);
  bctx.fillStyle = '#070709';
  bctx.fillRect(0, 0, 128, 64);
  bctx.lineWidth = 1.5;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 3; i++) {
      const x = 6 + i * 40;
      const y = 5 + j * 29;
      bctx.fillStyle = '#16171b';
      bctx.strokeStyle = '#3a3d45';
      bctx.beginPath();
      bctx.roundRect(x, y, 36, 25, 6);
      bctx.fill();
      bctx.stroke();
      bctx.strokeStyle = '#c9ccd4';
      bctx.fillStyle = '#c9ccd4';
      bctx.beginPath();
      const k = j * 3 + i;
      if (k % 3 === 0) {
        bctx.moveTo(x + 12, y + 12.5);
        bctx.lineTo(x + 24, y + 12.5);
        bctx.stroke();
      } else if (k % 3 === 1) {
        bctx.arc(x + 18, y + 12.5, 3, 0, 7);
        bctx.fill();
      } else {
        bctx.moveTo(x + 13, y + 16);
        bctx.lineTo(x + 18, y + 9);
        bctx.lineTo(x + 23, y + 16);
        bctx.stroke();
      }
    }
  }
  const buttons = new THREE.CanvasTexture(btnC);
  buttons.colorSpace = THREE.SRGBColorSpace;

  TEX = { leather, carbon, stitch, slats, perf, buttons };
  return TEX;
}

// 단면(profile: [[앞쪽 거리, 높이], ...])을 좌우로 이어 붙인 곡면. place(u, 점) → [x, y, z]. shade(u, t) = 밝기 (구석을 어둡게)
function sweep(profile, cols, place, shade, uvScale = [1, 1]) {
  const n = profile.length;
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const len = [0];
  for (let j = 1; j < n; j++) len.push(len[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  for (let i = 0; i <= cols; i++) {
    const u = (i / cols) * 2 - 1;
    for (let j = 0; j < n; j++) {
      pos.push(...place(u, profile[j]));
      uv.push(u * uvScale[0], len[j] * uvScale[1]);
      const c = shade ? shade(u, j / (n - 1)) : 1;
      col.push(c, c, c);
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      const b = a + n;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const smooth = (points, n) => new THREE.SplineCurve(points.map((p) => new THREE.Vector2(...p))).getPoints(n).map((p) => [p.x, p.y]);

// 계기 화면 그리기. s: { kmh, gear, rev 0~1, boost 0~1, boosting }
const CW = 512;
const CH = 144;
function drawCluster(ctx, s, accent) {
  ctx.fillStyle = '#030406';
  ctx.fillRect(0, 0, CW, CH);
  // 변속 표시등
  const lit = Math.round(s.rev * 11);
  for (let i = 0; i < 11; i++) {
    ctx.fillStyle = i >= lit ? '#15171b' : i < 5 ? '#3df08a' : i < 8 ? '#ffc53a' : '#ff3b2e';
    ctx.beginPath();
    ctx.roundRect(151 + i * 19.5, 8, 15, 7, 3);
    ctx.fill();
  }
  // 회전수 (왼쪽 원)
  const arc = (cx, cy, r, from, to, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, r, from, to);
    ctx.stroke();
  };
  const A0 = Math.PI * 0.75;
  const A1 = Math.PI * 2.25;
  ctx.lineCap = 'butt';
  arc(78, 80, 52, A0, A1, '#20242b', 9);
  arc(78, 80, 52, A0 + (A1 - A0) * 0.82, A1, '#5a1712', 9);
  arc(78, 80, 52, A0, A0 + (A1 - A0) * s.rev, s.rev > 0.82 ? '#ff4a3a' : '#f2f4f8', 9);
  ctx.strokeStyle = '#8a909c';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const a = A0 + ((A1 - A0) * i) / 8;
    ctx.beginPath();
    ctx.moveTo(78 + Math.cos(a) * 40, 80 + Math.sin(a) * 40);
    ctx.lineTo(78 + Math.cos(a) * 45, 80 + Math.sin(a) * 45);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = 'italic 800 50px system-ui, sans-serif';
  ctx.fillText(String(s.gear), 78, 82);
  ctx.fillStyle = '#7d8492';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('RPM', 78, 122);
  // 속도 (가운데)
  ctx.fillStyle = '#f6f7fa';
  ctx.font = 'italic 800 76px system-ui, sans-serif';
  ctx.fillText(String(s.kmh), 256, 76);
  ctx.fillStyle = '#7d8492';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('km/h', 256, 124);
  // 부스터 (오른쪽 원)
  const blue = s.boosting ? '#7fe3ff' : '#3aa8e8';
  arc(434, 80, 52, A0, A1, '#20242b', 9);
  arc(434, 80, 52, A0, A0 + (A1 - A0) * s.boost, blue, 9);
  ctx.fillStyle = blue;
  ctx.font = 'italic 800 34px system-ui, sans-serif';
  ctx.fillText(String(Math.round(s.boost * 100)), 434, 80);
  ctx.fillStyle = '#7d8492';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('BOOST', 434, 122);
}
// 옆 화면(달리는 동안 바뀌지 않는다): 길 안내 모양 / 타이어·온도 모양
function drawSide(ctx, kind, accent) {
  ctx.fillStyle = '#04060a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'map') {
    ctx.strokeStyle = '#1c2530';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32, 128);
      ctx.moveTo(0, i * 16);
      ctx.lineTo(256, i * 16);
      ctx.stroke();
    }
    ctx.strokeStyle = '#3c4654';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(24, 110);
    ctx.bezierCurveTo(70, 100, 60, 50, 110, 56);
    ctx.bezierCurveTo(160, 62, 150, 22, 232, 18);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(110, 56, 6, 0, 7);
    ctx.fill();
  } else {
    ctx.fillStyle = '#7d8492';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const [x, y, v, c] of [[60, 34, '86', '#3df08a'], [196, 34, '88', '#3df08a'], [60, 94, '93', '#ffc53a'], [196, 94, '92', '#ffc53a']]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x - 16, y - 22, 32, 44, 8);
      ctx.stroke();
      ctx.fillStyle = '#e8ebf0';
      ctx.fillText(v, x, y + 4);
    }
    ctx.strokeStyle = '#3c4654';
    ctx.lineWidth = 2;
    ctx.strokeRect(108, 24, 40, 80);
  }
}

// shape: carShapes의 모양, seat: 눈의 자리 { y, z }, cfg: vfx.json의 cockpit
// drawMap(ctx, w, h, 강조색): 왼쪽 화면에 실제 앞길 지도를 그리는 함수 (없으면 고정된 그림)
// paint: 차체 재질, body: 차체 묶음 → 운전석 시점일 때 계기판 뒤쪽 차체를 잘라 내고 그 자리에 실내를 보인다
// leather: 실내 가죽 색을 정해 둔 차(오픈카)는 그 색을 어둡게 눌러 쓴다 (밖에서 보이는 좌석과 같은 색)
export function createCockpit({ shape, seat, cfg, paint, body, drawMap, leather }) {
  const T = textures();
  const group = new THREE.Group();
  group.visible = false;
  const accent = paint.color.clone().lerp(new THREE.Color(1, 1, 1), 0.15); // 박음질·표시 색 = 차 색
  const accentCss = `#${accent.clone().convertLinearToSRGB().getHexString()}`;
  const tex = (t, rx, ry) => {
    const c = t.clone();
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  };
  const leatherOf = (color, rx, ry, rough = 0.62) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, normalMap: tex(T.leather, rx, ry), normalScale: new THREE.Vector2(0.9, 0.9), vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  // 색 가죽(계기판 앞면·문턱): 차 색을 어둡고 차분하게. 색이 옅은 차(흰색)는 갈색 가죽
  const hsl = (leather ? new THREE.Color(leather) : paint.color).getHSL({});
  const hide = leather ? new THREE.Color().setHSL(hsl.h, Math.min(0.62, hsl.s), Math.min(0.3, hsl.l)) : hsl.s < 0.25 ? new THREE.Color().setHSL(0.065, 0.6, 0.2) : new THREE.Color().setHSL(hsl.h, Math.min(0.62, hsl.s), 0.2);
  const hideMat = leatherOf(hide, 9, 9, 0.5);
  const sillMat = new THREE.MeshStandardMaterial({ color: hide, roughness: 0.55, normalMap: tex(T.leather, 2, 14), normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.8 });
  const dashMat = leatherOf(0x3b3b43, 9, 9, 0.56);
  const cowlMat = leatherOf(0x33333a, 6, 6, 0.52);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x2c2c33, roughness: 0.5, normalMap: tex(T.leather, 26, 2), normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.9 });
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0xb8b8c0, map: tex(T.carbon, 10, 10), roughness: 0.38, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9bcc4, roughness: 0.3, metalness: 1, envMapIntensity: 0.9 });
  const satin = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.5, metalness: 0.35, envMapIntensity: 0.45 });
  const pad = new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.7, metalness: 0, envMapIntensity: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a4d55, roughness: 0.34, metalness: 0.9, envMapIntensity: 0.6 }); // 어두운 금속 (패들·손잡이)
  const tub = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0, roughness: 0.95, envMapIntensity: 0.3 });
  const gloss = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.18, metalness: 0.3, envMapIntensity: 0.7 });
  const stitchMat = new THREE.MeshBasicMaterial({ color: accent.clone().multiplyScalar(0.9), map: T.stitch, alphaTest: 0.5, side: THREE.DoubleSide, fog: false });
  const glow = new THREE.MeshBasicMaterial({ color: accent.clone().multiplyScalar(0.8), fog: false });
  const add = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

  // ── 자리 잡기: 계기판 윗면은 차체 윗면보다 조금 높게, 눈에서 팔 길이만큼 앞 ──
  const dashZ = seat.z - 0.68;
  const dashTop = Math.max(seat.y - 0.27, rowAt(shape.body, dashZ, 2) + 0.03);
  const half = rowAt(shape.cabin, seat.z, 1); // 실내 반폭
  const W = half + 0.14;
  const cutZ = dashZ + 0.19; // 이보다 뒤의 차체는 운전석 시점에서 그리지 않는다
  const deck = (z) => rowAt(shape.body, z, 2);

  // ── 계기판: 앞 유리 밑에서 올라와 둥근 이마를 넘어 무릎 쪽으로 떨어지는 단면을 좌우로 잇는다. 양 끝은 운전자 쪽으로 감싼다 ──
  // [눈에서 앞으로 m, 계기판 윗면 기준 높이 m]
  const profile = smooth([[0.97, -0.05], [0.84, -0.026], [0.68, -0.008], [0.56, 0], [0.5, -0.004], [0.474, -0.022], [0.468, -0.06], [0.485, -0.12], [0.5, -0.2]], 30);
  const place = (u, [f, h]) => {
    const wrap = u * u;
    const z = seat.z - f + 0.1 * wrap;
    let y = dashTop + h + 0.03 * wrap;
    if (f > 0.56) y = Math.max(y, deck(z) + 0.012); // 차체 윗면 아래로 파고들지 않게
    return [u * W, y, z];
  };
  // 윗면은 검은 가죽(앞 유리 밑은 어둡게, 이마는 밝게), 운전자 쪽 앞면은 색 가죽
  const split = profile.findIndex(([f]) => f < 0.497);
  add(sweep(profile.slice(0, split + 1), 28, place, (u, t) => (0.42 + 0.5 * t * t) * (1 - 0.2 * u * u), [W * 9, 9]), dashMat);
  add(sweep(profile.slice(split), 28, place, (u, t) => Math.max(0.1, 1 - 0.9 * t), [W * 9, 9]), hideMat);
  // 두 가죽 사이의 은색 장식 선
  add(sweep([profile[split - 1], profile[split], profile[split + 1]], 40, (u, p) => {
    const q = place(u * 0.995, p);
    return [q[0], q[1] + 0.0012, q[2] + 0.0016];
  }), metal);
  // 이마를 따라가는 박음질 두 줄
  const ribbon = (f, h, lift = 0.0015, width = 0.006) => {
    const pts = [[f + width / 2, 0], [f - width / 2, 0]];
    const g = sweep(pts, 40, (u, [ff]) => {
      const p = place(u * 0.985, [ff, h]);
      return [p[0], p[1] + lift, p[2]];
    });
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.floor(i / 2) / 40) * 150, i % 2);
    return add(g, stitchMat);
  };
  ribbon(0.535, 0);
  ribbon(0.6, -0.001);
  // 탄소섬유 띠 (계기 뒤쪽을 가로지른다)와 앞 유리 밑 바람구멍
  const band = smooth([[0.8, -0.019], [0.72, -0.01], [0.64, -0.0035]], 6);
  add(sweep(band, 28, (u, p) => {
    const q = place(u * 0.9, p);
    return [q[0], q[1] + 0.0012, q[2]];
  }, null, [1, 1]), carbon);
  const vent = add(new THREE.PlaneGeometry(0.62, 0.022), new THREE.MeshBasicMaterial({ map: tex(T.slats, 9, 1), fog: false, color: 0x9a9a9a }), 0, place(0, [0.9, -0.037])[1] + 0.002, seat.z - 0.9);
  vent.rotation.x = -Math.PI / 2 + 0.16;

  // ── 계기 덮개와 계기 화면 ──
  const cowlHalf = 0.2;
  const cowlHigh = 0.082;
  const arch = (u) => Math.cbrt(Math.max(0, 1 - Math.abs(u) ** 3)); // 모서리가 둥근 네모에 가까운 아치
  const cowlProfile = smooth([[0.488, 0.96], [0.496, 1.02], [0.53, 1], [0.6, 0.8], [0.7, 0.36], [0.78, 0]], 14);
  add(sweep(cowlProfile, 24, (u, [f, k]) => [u * cowlHalf, place(0, [Math.max(f, 0.5), 0])[1] + cowlHigh * k * arch(u) - 0.002, seat.z - f - 0.012 * (1 - arch(u))], (u, t) => 0.55 + 0.45 * Math.sin(Math.min(1, t * 2.2 + 0.15) * Math.PI * 0.5), [3, 6]), cowlMat);
  // 덮개 가장자리의 박음질
  const lip = sweep([[0.008, 0], [0, 0]], 40, (u, [o]) => [u * cowlHalf * 0.99, dashTop + cowlHigh * 1.02 * arch(u * 0.99) + 0.0012 - o * 0.1, seat.z - 0.5 - o]);
  for (let i = 0; i < lip.attributes.uv.count; i++) lip.attributes.uv.setXY(i, (Math.floor(i / 2) / 40) * 70, i % 2);
  add(lip, stitchMat);
  // 덮개 안쪽의 어두운 벽과 화면
  const recess = new THREE.Shape();
  recess.moveTo(-cowlHalf, 0);
  for (let i = 0; i <= 24; i++) {
    const u = (i / 24) * 2 - 1;
    recess.lineTo(u * cowlHalf, cowlHigh * arch(u));
  }
  recess.closePath();
  add(new THREE.ShapeGeometry(recess), gloss, 0, dashTop - 0.002, seat.z - 0.515);
  const [screenC, screenCtx] = canvasOf(CW, CH);
  const screenTex = new THREE.CanvasTexture(screenC);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;
  const screenW = 0.225;
  const screen = add(new THREE.PlaneGeometry(screenW, (screenW * CH) / CW), new THREE.MeshBasicMaterial({ map: screenTex, fog: false }), 0, dashTop + 0.004 + (screenW * CH) / CW / 2, seat.z - 0.512);
  screen.rotation.x = -0.1; // 눈 쪽으로 조금 눕힌다

  // ── 옆 화면 두 장: 계기판 위에 서 있고 운전자 쪽으로 돌아 있다 ──
  const mapScreen = {};
  for (const [s, kind] of [[-1, 'map'], [1, 'tyres']]) {
    const [c, ctx] = canvasOf(256, 128);
    drawSide(ctx, kind, accentCss);
    const t = new THREE.CanvasTexture(c);
    if (kind === 'map') Object.assign(mapScreen, { ctx, tex: t, canvas: c });
    t.colorSpace = THREE.SRGBColorSpace;
    const pod = new THREE.Group();
    const u = 0.345 / W;
    const base = place(s * u, [0.55, 0]);
    pod.position.set(s * 0.345, base[1] + 0.036, base[2] + 0.01);
    pod.rotation.set(-0.12, -s * 0.34, 0, 'YXZ');
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.084, 0.012), gloss);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.146, 0.073), new THREE.MeshBasicMaterial({ map: t, fog: false, color: 0xbfbfbf }));
    face.position.z = 0.0065;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.02), satin);
    foot.position.set(0, -0.045, -0.012);
    pod.add(bezel, face, foot);
    group.add(pod);
  }

  // ── 둥근 바람구멍 두 개: 계기판 양 끝에 서서 운전자를 본다 (은색 테, 가운데 손잡이) ──
  for (const s of [-1, 1]) {
    const v = new THREE.Group();
    const base = place((s * 0.56) / W, [0.56, 0]);
    v.position.set(s * 0.56, base[1] + 0.03, base[2]);
    v.rotation.set(-0.18, -s * 0.5, 0, 'YXZ');
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.05, 0.05, 24).rotateX(Math.PI / 2), pad);
    housing.position.z = -0.026;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.0055, 10, 32), metal);
    const fins = new THREE.Mesh(new THREE.CircleGeometry(0.036, 28), new THREE.MeshBasicMaterial({ map: tex(T.slats, 2.2, 3), color: 0x8a8a8a, fog: false }));
    fins.position.z = -0.004;
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 14).rotateX(Math.PI / 2), metal);
    v.add(housing, ring, fins, nub);
    group.add(v);
  }

  // ── 실내 통: 바닥, 옆벽, 계기판 아래 벽, 등받이 벽, 가죽 문턱과 은은한 조명 줄 ──
  const floorY = 0.3;
  const sillY = rowAt(shape.cabin, seat.z, 4) + 0.02;
  const backZ = seat.z + 0.75;
  const len = backZ - cutZ;
  const midZ = (backZ + cutZ) / 2;
  box(half * 2 + 0.06, 0.02, len, tub, 0, floorY, midZ);
  for (const s of [-1, 1]) {
    box(0.03, sillY - floorY, len, tub, s * (half + 0.015), (sillY + floorY) / 2, midZ);
    group.add(bar([s * (half + 0.005), sillY, cutZ - 0.02], [s * (half + 0.005), sillY, backZ], 0.034, sillMat, 12));
    group.add(bar([s * (half - 0.024), sillY - 0.03, cutZ], [s * (half - 0.024), sillY - 0.03, backZ - 0.2], 0.0035, glow, 6));
  }
  box(half * 2 + 0.06, dashTop - floorY, 0.03, tub, 0, (dashTop + floorY) / 2 - 0.1, cutZ);
  box(half * 2 + 0.06, sillY - floorY + 0.25, 0.03, tub, 0, (sillY + floorY) / 2 + 0.125, backZ);

  // ── 운전대: 아래가 평평한 가죽 테, 살 세 개, 가운데 덮개, 뒤쪽 변속 패들. 조향에 맞춰 돈다 ──
  const wheel = new THREE.Group();
  const R = 0.158;
  const flat = -0.118; // 아래쪽을 이 높이에서 평평하게
  const rimPts = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const y = Math.sin(a) * R;
    rimPts.push(new THREE.Vector3(Math.cos(a) * R * (y < flat ? 0.96 : 1), Math.max(flat, y), 0));
  }
  const rimCurve = new THREE.CatmullRomCurve3(rimPts, true, 'catmullrom', 0.5);
  wheel.add(new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 120, 0.0185, 14, true), rimMat));
  // 꼭대기 표시 띠 (돌아간 정도가 보인다)와 그 옆 박음질 느낌의 금속 고리
  const topBand = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0192, 12, 10, 0.2), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6, envMapIntensity: 0.5 }));
  topBand.rotation.z = Math.PI / 2 - 0.1;
  wheel.add(topBand);
  // 손잡이 자리(3시·9시)의 타공 가죽
  const perfMat = new THREE.MeshStandardMaterial({ color: 0x34343b, map: tex(T.perf, 18, 12), roughness: 0.7, envMapIntensity: 0.6 });
  for (const side of [0, Math.PI]) {
    const gripArc = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0191, 14, 40, 1.15), perfMat);
    gripArc.rotation.z = side - 0.575;
    wheel.add(gripArc);
  }
  // 좌우 살: 가운데에서 테로 갈수록 좁아지는 판 + 은색 테두리 + 단추판
  const spokeShape = (inner, outer, wIn, wOut) => {
    const s = new THREE.Shape();
    s.moveTo(inner, -wIn / 2);
    s.lineTo(outer, -wOut / 2);
    s.lineTo(outer, wOut / 2);
    s.lineTo(inner, wIn / 2);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
  };
  const panelMat = new THREE.MeshStandardMaterial({ map: T.buttons, roughness: 0.25, metalness: 0.1, envMapIntensity: 0.5 });
  for (const s of [-1, 1]) {
    const angle = s > 0 ? 0 : Math.PI;
    const m = new THREE.Mesh(spokeShape(0.04, R - 0.012, 0.066, 0.046), satin);
    m.rotation.z = angle;
    m.position.set(0, -0.01, -0.008);
    const edge = new THREE.Mesh(m.geometry, metal);
    edge.rotation.z = angle;
    edge.position.set(0, -0.012, -0.0105);
    edge.scale.set(1, 1.1, 1);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.074, 0.037), panelMat);
    panel.position.set(s * 0.097, -0.01, 0.0085);
    wheel.add(m, edge, panel);
    // 아래 살: 은색 두 가닥이 가운데에서 아래로 벌어진다
    wheel.add(bar([s * 0.014, -0.045, 0.002], [s * 0.034, flat + 0.014, 0.002], 0.0048, metal, 8));
    // 돌림 손잡이: 빛나는 고리 (왼쪽 빨강, 오른쪽 파랑)
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0135, 0.012, 18).rotateX(Math.PI / 2), dark);
    knob.position.set(s * 0.078, -0.056, 0.012);
    const ringColor = s < 0 ? 0xd2382c : 0x2f8fe0;
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0018, 6, 20), new THREE.MeshBasicMaterial({ color: ringColor, fog: false }));
    glowRing.position.set(s * 0.078, -0.056, 0.013);
    // 변속 패들: 살 뒤에서 위로 조금 올라와 보인다
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.066, 0.004), metal);
    paddle.position.set(s * 0.134, 0.014, -0.028);
    paddle.rotation.z = -s * 0.22;
    wheel.add(knob, glowRing, paddle);
  }
  wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.008, 0.008), metal).translateY(flat + 0.016));
  // 가운데 덮개: 둥근 판과 은색 테 (로고 없음, 안쪽에 가는 고리만)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.052, 0.024, 36).rotateX(Math.PI / 2), pad);
  hub.position.set(0, -0.01, 0.004);
  const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.0485, 0.0028, 8, 44), metal);
  hubRing.position.set(0, -0.01, 0.0155);
  const hubInner = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0012, 6, 32), dark);
  hubInner.position.set(0, -0.01, 0.0162);
  wheel.add(hub, hubRing, hubInner);
  const column = new THREE.Group();
  const wheelY = dashTop - 0.012;
  column.position.set(0, wheelY, seat.z - 0.43);
  column.rotation.x = -0.3; // 위쪽이 앞으로 누운 각도
  column.add(wheel);
  // 운전대 기둥 덮개
  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.12, 16).rotateX(Math.PI / 2), pad);
  shroud.position.set(0, 0, -0.07);
  column.add(shroud);
  group.add(column);

  // 차체 자르기: 평소에는 아무것도 자르지 않는 자리에 두고, 운전석 시점일 때만 계기판 뒤를 자른다
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
  const localCut = new THREE.Plane(new THREE.Vector3(0, 0, -1), cutZ);
  paint.clippingPlanes = [cut];

  const turn = (cfg.wheelTurnDeg * Math.PI) / 180;
  const shown = { kmh: -1, gear: -1, rev: -1, boost: -1, boosting: null };
  let wait = 0;
  let mapWait = 0;
  let mapDraws = 0;
  return {
    group,
    // 점검용: 계기 화면에 지금 그려져 있는 값
    get shown() {
      return shown;
    },
    // 점검용: 지도 화면을 몇 번 그렸나, 지금 그림의 요약값(그림이 바뀌면 달라진다)
    get mapInfo() {
      const d = mapScreen.ctx.getImageData(0, 0, mapScreen.canvas.width, mapScreen.canvas.height).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 52) sum = (sum * 31 + d[i]) % 1000003;
      return { draws: mapDraws, sum };
    },
    // 운전석 시점에서 흐려지지 않을 범위의 위쪽 끝 (보닛 앞머리, 차 기준 자리)
    hoodTip: [0, rowAt(shape.body, shape.body[0][0] + 0.35, 2), shape.body[0][0] + 0.35],
    // on: 지금 운전석 시점인가, rev: 엔진 회전수 0~1
    update(dt, car, on, rev = 0) {
      group.visible = on;
      if (!on) {
        cut.set(cut.normal.set(0, 1, 0), 1e6);
        return;
      }
      body.updateWorldMatrix(true, false);
      cut.copy(localCut).applyMatrix4(body.matrixWorld);
      wheel.rotation.z = -car.steer * turn;
      // 지도 화면: 달리는 동안 정해진 횟수로 다시 그린다
      mapWait -= dt;
      if (drawMap && mapWait <= 0) {
        drawMap(mapScreen.ctx, mapScreen.canvas.width, mapScreen.canvas.height, accentCss);
        mapScreen.tex.needsUpdate = true;
        mapWait = 1 / cfg.screenHz;
        mapDraws++;
      }
      // 계기 화면: 값이 바뀌었을 때만, 정해진 횟수로 다시 그린다
      wait -= dt;
      if (wait > 0) return;
      const now = { kmh: Math.round(car.speedKmh), gear: car.gear, rev: Math.round(rev * 40) / 40, boost: Math.round(car.boostPct) / 100, boosting: !!car.boosting };
      if (now.kmh === shown.kmh && now.gear === shown.gear && now.rev === shown.rev && now.boost === shown.boost && now.boosting === shown.boosting) return;
      Object.assign(shown, now);
      drawCluster(screenCtx, now, accentCss);
      screenTex.needsUpdate = true;
      wait = 1 / cfg.screenHz;
    },
  };
}
