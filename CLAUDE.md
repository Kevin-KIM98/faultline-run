# FAULTLINE RUN (가칭)

무너지는 도시를 슈퍼카로 따돌리고 터널로 탈출하는 3D 레이싱.
엔진: Three.js r188 (브라우저, 빌드 과정 없음) · 화면: 가로 · PC 먼저, 폰은 낮음 화질.

- 상세 기획: `docs/GAME_DESIGN.md` (승인됨. 수치·규칙의 기준)
- 진행 기록: `docs/progress.md` · 에셋 목록: `docs/ASSETS.md`
- 현재 단계: M1~M5와 코스 1~12는 승인·배포됨. 부스터 연출·경쟁 차량(5대 순위, 빠르기 3단계)·연속 주행·코스 전환 소리 수정도 승인·배포됨. 배경 음악(임시 12곡)·풍경 입체감·운전석 1인칭 시점(실내 실사화·흔들림 수정 포함)·폰 시작 화면 정리·운전석 지도 화면·부스터 빠른 충전·차 10대(다양한 차종)·그래픽 기법 점검(타이어 자국·카본 결·경쟁 차 물보라·바닥 불꽃)·오픈카 5대(차 15대)·그래픽 기법 열두 가지 점검(길 위 그림자·빛줄기·눈의 빛 번짐)도 승인·배포됨. **물보라가 차 앞에 뜨던 문제 수정은 작업 브랜치에 있고 배포·승인 대기.** 실제 기기의 fps 수치는 아직 받지 못했다.

## 실행·확인
```bash
python3 -m http.server 8080        # http://localhost:8080 (file:// 로는 안 열림). 게임만: /game.html
node --test tests/*.test.mjs       # 차 수치 + 코스 규칙 검증 (자동 운전 완주 포함, 약 2분)
node tools/capture.mjs <폴더>          # PC·폰으로 완주·실패·조작 확인 + 캡처 + 콘솔 오류 수 (전체 10분 이상)
node tools/capture.mjs <폴더> --hires  # 같은 확인을 2배 해상도 캡처로 (사용자에게 보여 줄 때)
node tools/capture.mjs <폴더> --only=pcRun,failures   # 장면 골라 돌리기
```

- 주소 뒤에 `?q=high|medium|low` 로 화질, `?scale=1` 로 해상도 고정(자동 조절 끔), `?touch` 로 PC에서도 터치 버튼 표시, `?bot` 으로 자동 운전, `?course=<courses.json의 id>` 로 코스, `?rivals=off|easy|normal|hard` 로 경쟁 차량 단계, `?tour=off`·`?music=off` 로 연속 주행·음악 끔, `?view=cockpit` 로 운전석 시점.
- 점검용으로 `game.html` 쪽에 `window.__game` (game, warp(거리), fastForward(초), setBot, setTimeScale)이 열려 있다. 게임 로직에서는 쓰지 않는다.

## 폴더

| 위치 | 내용 |
|---|---|
| `index.html` | 바깥 틀. `game.html`을 안에서 열고 소리 장치(`__faultlineHost`)·전체 화면을 쥔다 → 코스를 바꿔도 소리가 안 끊긴다 |
| `game.html`, `src/style.css` | 게임 화면(혼자서도 열린다), 주행 화면 표시, 터치 버튼, 시작 화면 |
| `src/main.js` | 부팅, 게임 루프(물리 1/120초 고정), 화질 전환, 300m 되감기, 결과 화면·최고 기록 |
| `src/game.js`, `src/course.js` | 한 판의 규칙(붕괴 추격·충돌·점프·승패·이어 하기)과 코스(구간·커브·장애물 배치), 자동 운전. three.js 없음 → node 테스트 |
| `src/courses.js`, `src/palettes.js`, `src/looks.js` | 코스 12개: 공통 규칙에 `courses.json`의 값을 덮어쓰기 / 코스별 색·하늘·날씨 값 / 그 값을 셰이더로 |
| `src/wilds.js`, `src/weather.js`, `src/coursePicker.js` | 자연 코스 풍경(지형·나무·바위·다리, 배치는 `data/scenery.json`) / 비·눈·꽃잎·먼지 / 코스 고르기 창 |
| `src/courseView.js`, `src/materials.js` | 장애물·점프대·해안·터널·붕괴 벽 그리기, 공용 재질 |
| `src/carPhysics.js` | 가속·조향·드리프트·부스터 계산. three.js 없음 |
| `src/cars.js`, `src/carShapes.js` | 고를 수 있는 차 15대(스포츠카·머슬·해치백·SUV·픽업·로드스터·경주차·오픈카 5): 수치 합치기(`car.json` + `cars.json`)와 모양 치수·차종별 부품 선택 |
| `src/carModel.js`, `src/carBody.js`, `src/trafficModel.js` | 주인공 차와 교통 차량 (단면을 이어 만든 곡면, 독자 디자인) |
| `src/audio.js`, `src/synth.js`, `src/engine.js` | 소리 재생, 파형 합성, 엔진 회전수. synth·engine은 브라우저 없음 |
| `src/musicScore.js`, `src/music.js` | 배경 음악(임시, 코드 합성): 악보 계산(브라우저 없음) / 연주. 곡 설정은 `audio.json`의 `music` |
| `src/props.js`, `src/minimap.js` | 잔해·나무·표지판 모양, 미니맵(운전석 안 지도 화면도 같은 그리기를 쓴다) |
| `src/autoScale.js`, `src/hazards.js` | 느릴 때 해상도를 낮추는 규칙(three.js 없음), 구덩이·균열·폭발 자국 셰이더 |
| `src/world.js`, `src/buildings.js`, `src/street.js` | 하늘·조명·보도 / 건물(창·상가·간판) / 가로등·신호등·가로수 (300m 구간 × 4) |
| `src/road.js`, `src/shade.js`, `src/beams.js` | 젖은 노면(높음 = 거울 카메라 실시간 반사, 낮음 = 계산식) / 길가 나무·가로등의 그림자(한 번 그려 둔 그림) / 가로등·전조등 빛줄기. 세기는 `palettes.js`의 `shade`·`beams`·`scatter` |
| `src/vfx.js`, `src/effects.js` | 불꽃·연기·먼지 입자와, 언제 무엇을 내보낼지. 게임 규칙은 읽기만 한다 |
| `src/ruins.js` | 길가 건물이 언제 얼마나 기울어지는지. three.js 없음 |
| `src/director.js`, `src/cineCamera.js` | 점프 슬로모션·앞모습 카메라, 도착 카메라. director는 three.js 없음 |
| `src/shards.js`, `src/boostFx.js` | 부스터로 부술 때 튀는 조각·불꽃과 차 바닥 불꽃 / 부스터 연출(보호막·충격파·빛줄기, 수치는 `vfx.json`의 `boost`) |
| `src/rivals.js`, `src/rivalView.js` | 경쟁 차 4대의 빠르기(내 차의 실수 없는 주행 시간 + 단계별 초)·피하기·출발 순번·순위(`data/rivals.json`, three.js 없음) / 그리기. 연속 주행은 `main.js` |
| `src/spray.js`, `src/sprayMotion.js`, `src/post.js`, `src/chaseCamera.js` | 물보라 그리기(내 차 + 앞선 경쟁 차, 상한을 나눠 쓴다) / 알갱이 움직임(three.js 없음. 내보내기는 차마다, 움직이기는 한 화면에 한 번) / 후처리 / 추격 카메라 |
| `src/cockpitCamera.js`, `src/cockpit.js` | 운전석 1인칭 시점: 카메라(눈을 차체에 고정, 흔들림 없음) / 실내(계기판·계기 화면·운전대)와 차체 자르기. 눈의 자리는 `carShapes.js`의 `seatOf`, 수치는 `vfx.json`의 `cockpit` |
| `src/dragSteer.js` | 화면을 누른 채 좌우로 끄는 조향 계산 (감도는 `data/controls.json`). three.js 없음 |
| `src/input.js`, `src/hud.js`, `src/shared.js` | 입력, 화면 표시, 공용 셰이더·텍스처 |
| `data/*.json` | 차·도로·화질·조작 감도·연출(`vfx`)·소리(`audio`)·코스(구간, 붕괴, 충돌, 점프, 장애물 간격)·고르는 차(`cars`) 수치 |
| `vendor/three/` | Three.js 사본 (MIT). 수정하지 않는다 |

## 작업 규칙
- 코드 수정 전에 계획(바꿀 파일·이유·위험)을 짧게 보여준다. 사용자가 "바로 진행"이라고 했으면 기다리지 않는다.
- 한 번에 기능 하나. 끝나면 실제로 실행해 확인하고 커밋한다.
- 차·속도·확률·화질 숫자는 코드에 박지 않고 `data/*.json`에 둔다.
- 기획이 바뀌면 `docs/GAME_DESIGN.md`를 먼저 고치고 코드를 고친다.
- 에셋이 없으면 코드로 자리표시를 만들고 `docs/ASSETS.md`에 상태를 적는다. 그래픽을 고칠 때는 `.claude/skills/game-graphics-upgrade`(기법 열두 가지를 표로 점검 → 빠진 것만)를 따른다.
- 같은 문제를 2번 고쳐도 안 되면 멈추고 보고한다. 마지막으로 잘 돌던 커밋으로 되돌리고 `docs/progress.md`에 재시작 메모를 남긴다.
- 단계(M1~M5)가 끝나면 멈추고 승인을 기다린다.
## 지킬 것
- 차는 실제 브랜드의 이름·로고·외형을 쓰지 않는다. 독자 디자인만.
- 공개 저장소다. 비밀키, 재배포가 금지된 에셋(모델·텍스처·음원·글꼴)을 올리지 않는다. 외부 파일을 넣을 때는 라이선스를 `docs/ASSETS.md`에 적는다.
- 외부 CDN에 기대지 않는다. 필요한 라이브러리는 `vendor/`에 둔다.

## 코드에서 알아둘 것
- 좌표: 앞 = -Z, 오른쪽 = +X, 노면 = y 0. 차는 늘 z -300~0 안에 있고 300m를 넘으면 좌표를 되감는다.
  → 풍경·노면 무늬는 300m마다 똑같이 되풀이돼야 한다 (노이즈 나눗값이 300의 약수인 이유).
- 색은 선형 HDR로 그린 뒤 `src/post.js` 마지막 단계에서 톤 매핑·색보정·sRGB 변환을 한 번에 한다.
- 하늘·안개·건물 유리·낮음 화질 반사가 `looks.js`의 `skyColor`·`applyFog`를 함께 쓴다. 분위기 값은 `palettes.js`에만 있다. `setLook()`은 재질을 만들기 전에 한 번 부른다(코스를 바꾸면 페이지를 다시 연다). 하늘은 맨 나중에 그린다.
- 커브는 실제로 길을 꺾지 않고 셰이더가 앞쪽을 옆으로 휜다(`BEND_GLSL`, `uBend`). 새 재질은 `materials.js`의 `propMaterial`/`emitMaterial`로 만들어야 함께 휜다(three.js 기본 재질은 휘지 않는다). 풍경의 굴곡·테두리 빛·잎 역광·밑동 그늘도 `propMaterial` 옵션이고 세기는 `palettes.js`의 `relief`.
- 코스의 특정 거리에만 보이는 것은 재질의 `show`/`hide` 거리 범위로 처리한다 (끊긴 도로, 해안, 터널).
- 장애물 배치는 씨앗 고정(`data/course.json`의 seed). 배치·간격·피해량을 바꾸면 `tests/difficulty.test.mjs`(사람처럼 늦고 서툰 가상 운전자의 완주율)와, 차 전부를 보는 `tests/cars.test.mjs`로 확인한다. 추가 코스는 `tests/courseChecks.mjs`가 본다(네 파일로 나눠 실행). 풍경을 바꾸면 `node tools/thumbs.mjs <id>`로 카드 사진을 다시 찍는다. 반응이 0초인 자동 운전 완주는 난이도의 근거가 못 된다.
- 연출은 게임 안의 시간(`vfx.clock`)으로 흐른다. 슬로모션은 화면 진행만 늦추므로 기록 시간에 영향이 없다. 연기는 길 가운데를 가리지 않게 옆이나 위로 보낸다.
- 물보라(`sprayMax`)와 연기(`smokeMax`)를 합쳐 기획서 입자 상한(높음 4,000 / 낮음 600)을 넘지 않는다.
- 차체의 바퀴집·검은 하부·이음새는 `carModel.js`의 `paintGlsl`이 위치를 보고 칠한다. 오픈카(모양 표의 `open`)는 차체를 파내고 실내·운전자를 `model.top`에 넣어 운전석 시점에서 숨긴다. 차를 더하면 `carShapes.js`에 모양, `cars.json`에 수치를 넣고 `tests/cars.test.mjs`와 `capture`의 `carTypes`로 본다.
- 터널 울림 파형은 기기의 `sampleRate`로 만들어야 한다. 다르면 소리 전체가 나지 않는다.
- 폰 셰이더 정밀도 문제를 피하려고 무작위 값은 `sin` 해시 대신 텍스처에서 읽는다 (후처리 제외).
- 캡처 환경은 GPU가 없어 fps가 낮게 나온다. 실제 성능은 실기기에서만 판단한다.
