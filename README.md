# FAULTLINE RUN (가칭)

무너지는 도시를 슈퍼카로 따돌리고 터널로 탈출하는 3D 레이싱 (Three.js, 브라우저).
지금은 **M1 시험판** — 차 1대로 젖은 도로를 달리며 조작감과 화질을 확인하는 단계입니다.

## 조작

| 동작 | PC | 폰 (가로) |
|---|---|---|
| 좌우 조향 | ← → / A D | 왼쪽 아래 ◀ ▶ |
| 가속 | 자동 | 자동 |
| 브레이크 · 드리프트 | ↓ / S / Space (조향과 함께 누르면 드리프트) | 오른쪽 아래 버튼 |
| 부스터 | Shift | 오른쪽 위 버튼 |
| 다시 시작 / 화질 전환 | R / Q | 오른쪽 위 작은 버튼 |

## 내 컴퓨터에서 실행

```bash
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080
```

설치할 것은 없습니다. `index.html`을 더블클릭해서 열면 동작하지 않으니 위처럼 서버로 여세요.

## 문서

- 기획서: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md)
- 진행 기록: [docs/progress.md](docs/progress.md)
- 에셋·라이선스: [docs/ASSETS.md](docs/ASSETS.md)

Three.js(MIT)는 `vendor/three/`에 사본으로 들어 있습니다.
