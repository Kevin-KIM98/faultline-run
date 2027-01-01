# 에셋 목록

상태: **자리표시**(코드로 만든 임시) · **필요**(아직 없음) · **완료**

| id | 종류 | 지금 방법 | 상태 | 교체 예정 |
|---|---|---|---|---|
| car_hero ×15 (단층·암반·여진·해일 + 진동 머슬 쿠페·낙석 랠리 해치백·화강 SUV·협곡 픽업·운모 로드스터·진앙 경주차 + 오픈카 다섯: 용암 스파이더·흑요 스피드스터·분화구 머슬 컨버터블·사구 버기·현무 투어러) | 3D 모델 | 단면을 이어 붙인 곡면 차체, 차마다 다른 램프·흡입구·날개 (`src/carModel.js`, 치수는 `src/carShapes.js`, 독자 디자인, 로고·글자 없음) | 완료 (코드) | - |
| building | 3D + 무늬 | 상자를 겹친 처마·돌출창·차양 + 안으로 파여 보이는 창과 아치 상가 (`src/buildings.js`) | 완료 (코드) | - |
| street_lamp, street_tree, signal, hydrant, broken_slab | 3D | 두 갈래 가로등, 가로수, 신호등, 길 이름판, 소화전, 깨진 보도판 (`src/street.js`, `src/props.js`) | 완료 (코드) | - |
| sign_vertical, sign_shop | 3D | 흔한 업종 이름만 쓴 간판 (실제 상호 아님, 글자는 기기 글꼴로 그림) | 완료 (코드) | - |
| road_wet | 무늬 | 셰이더 + 코드 생성 노이즈, 횡단보도·맨홀·보수 자국, 조각난 판 무늬 (`src/road.js`) | 완료 (코드) | - |
| sky_sunset | 배경 | 셰이더 계산식 (`src/shared.js`) | 완료 (코드) | - |
| road_shade | 무늬 | 길가 나무·가로등의 그림자를 2D 캔버스에 한 번 그린 그림 (`src/shade.js`) | 완료 (코드) | - |
| light_beams | 모양 | 가로등 아래 빛기둥, 전조등 빛줄기: 더하기 혼합의 원뿔 (`src/beams.js`) | 완료 (코드) | - |
| spray | 입자 | 점 입자, 내 차와 앞선 경쟁 차 (`src/spray.js`, 움직임은 `src/sprayMotion.js`) | 완료 (코드) | - |
| traffic_car | 3D | 세단·승합차 (`src/trafficModel.js`, 특정 차종을 닮지 않은 일반 형태) | 완료 (코드) | - |
| debris_small, debris_big | 3D | 깨진 콘크리트 덩어리 + 철근 (`src/props.js`) | 완료 (코드) | - |
| shards | 입자 | 상자 조각 + 빛나는 불꽃, 차 바닥 불꽃 (`src/shards.js`) | 완료 (코드) | - |
| road_crack, road_hole | 무늬 | 깨진 가장자리와 안쪽 벽이 보이는 셰이더 (`src/hazards.js`) | 완료 (코드) | - |
| blast_warning, blast_fire | 효과 | 붉은 바닥·빛기둥, 불꽃·연기 입자 (`src/vfx.js`) | 완료 (코드) | - |
| collapse_wall | 효과 | 굴러오는 먼지 구름, 길 위로 기울어지는 건물 (`src/ruins.js`) | 완료 (코드) | - |
| jump_ramp, chasm | 3D | 경사판·줄무늬, 바위와 철근이 드러난 절단면 | 완료 (코드) | - |
| coast_sea, coast_cliff, guardrail, palm, hills | 3D | 바다 판, 바위 결 절벽, 휘어진 야자수, 먼 산줄기 | 완료 (코드) | - |
| mountain_terrain, pine, dead_tree, log, boulder, lava, volcano, bridge_tower | 3D·셰이더 | 코스 2: 산비탈 지형, 소나무, 탄 나무, 쓰러진 나무, 바위, 용암, 먼 화산, 끊긴 다리의 탑 (`src/mountain.js`, `src/props.js`, `src/world.js`) | 완료 (코드) | - |
| wilds: broad_tree, bush, fern, cactus, rock_pillar, ice_shard, crystal, rock_arch, lighthouse, lantern, neon_gate | 3D | 코스 3~12의 나무·바위·얼음·등대·네온 문 (`src/props.js`, `src/wilds.js`, `src/courseView.js`) | 완료 (코드) | - |
| weather | 입자 | 비·눈·꽃잎·낙엽·모래먼지 (`src/weather.js`) | 완료 (코드) | - |
| course_thumb ×12 | 사진 | 게임 화면을 직접 찍은 작은 사진 (`assets/courses/*.jpg`, `tools/thumbs.mjs`) | 완료 (자체 제작) | - |
| tunnel, finish_gate, road_sign | 3D | 둥근 천장, 돌테 입구, 표지판(글자는 기기 글꼴로 그림), 빛나는 문 | 완료 (코드) | - |
| cockpit_interior ×10 | 3D | 운전석 시점의 실내: 투톤 곡면 계기판(가죽 결·박음질·탄소섬유·타공·단추판 무늬는 캔버스로 그림), 계기 화면, 운전대, 옆 화면, 둥근 바람구멍, 바닥·옆벽. 사용자 참고 사진(실제 차 실내)은 저장소에 넣지 않았고 모양·로고를 따오지 않았다 (`src/cockpit.js`, 차 모양에 맞춰 코드로 생성, 독자 모양·로고 없음) | 완료 (코드) | - |
| ui_hud | 화면 | HTML·CSS (진행 막대, 내구도, 결과·멈춤 화면) | 완료 (코드) | - |
| sfx_engine, sfx_wind, sfx_tire, sfx_* (충돌·폭발·붕괴 등 14종) | 소리 | 코드로 합성 (`src/synth.js`), 음원 파일 없음 | 완료 (코드) | - |
| bgm ×12 | 음악 | 코스마다 한 곡. 코드로 합성한 임시 곡 (`src/musicScore.js`가 악보, `src/music.js`가 연주, 음원 파일 없음) | 임시 (코드) | 사용자가 만든 곡(Suno 등)을 받으면 교체. 그때 라이선스·요금제를 여기에 적는다 |

## 외부에서 가져온 것

| 이름 | 위치 | 라이선스 | 비고 |
|---|---|---|---|
| Three.js r188 | `vendor/three/` | MIT (`vendor/three/LICENSE`) | npm `three@0.188.0`의 build 2개 + 후처리 예제 8개 파일. 수정 없음 |

외부에서 가져온 이미지·모델·음원·글꼴은 하나도 없다. 이미지는 게임 화면을 직접 찍은 코스 사진 12장뿐이고 나머지는 전부 코드로 만든다. 글꼴은 기기 기본 글꼴을 쓴다.
