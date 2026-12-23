# 에셋 목록

상태: **자리표시**(코드로 만든 임시) · **필요**(아직 없음) · **완료**

| id | 종류 | 지금 방법 | 상태 | 교체 예정 |
|---|---|---|---|---|
| car_hero | 3D 모델 | 단면을 이어 붙인 곡면 차체, 단층선 모양 램프 (`src/carModel.js`, 독자 디자인, 로고·글자 없음) | 완료 (코드) | - |
| building | 3D + 무늬 | 석조·벽돌 외벽, 창틀, 아치형 상가를 셰이더로 그림 (`src/world.js`) | 완료 (코드) | - |
| street_lamp, street_tree | 3D | 기둥 + 등, 가로수 (`src/world.js`, `src/props.js`) | 완료 (코드) | - |
| sign_vertical | 3D | 빛나는 상자 (글자 없음) | 완료 (코드) | - |
| road_wet | 무늬 | 셰이더 + 코드 생성 노이즈, 노란 중앙선, 갈라진 무늬 (`src/road.js`) | 완료 (코드) | - |
| sky_sunset | 배경 | 셰이더 계산식 (`src/shared.js`) | 완료 (코드) | - |
| spray | 입자 | 점 입자 (`src/spray.js`) | 완료 (코드) | - |
| traffic_car | 3D | 세단·승합차 (`src/trafficModel.js`, 특정 차종을 닮지 않은 일반 형태) | 완료 (코드) | - |
| debris_small, debris_big | 3D | 깨진 콘크리트 덩어리 + 철근 (`src/props.js`) | 완료 (코드) | - |
| shards | 입자 | 상자 조각 + 빛나는 불꽃 (`src/shards.js`) | 완료 (코드) | - |
| road_crack, road_hole | 무늬 | 검은 판 + 빛나는 선 | 자리표시 | M5 |
| blast_warning, blast_fire | 효과 | 붉은 바닥·빛기둥, 불꽃·연기 입자 (`src/vfx.js`) | 완료 (코드) | - |
| collapse_wall | 효과 | 굴러오는 먼지 구름, 길 위로 기울어지는 건물 (`src/ruins.js`) | 완료 (코드) | - |
| jump_ramp, chasm | 3D | 경사판·줄무늬, 바위와 철근이 드러난 절단면 | 완료 (코드) | - |
| coast_sea, coast_cliff, guardrail, palm, hills | 3D | 바다 판, 바위 결 절벽, 휘어진 야자수, 먼 산줄기 | 완료 (코드) | - |
| tunnel, finish_gate, road_sign | 3D | 둥근 천장, 돌테 입구, 표지판(글자는 기기 글꼴로 그림), 빛나는 문 | 완료 (코드) | - |
| ui_hud | 화면 | HTML·CSS (진행 막대, 내구도, 결과 화면) | 자리표시 | M5 |
| sfx_engine, sfx_wind, sfx_tire, sfx_* (충돌·폭발·붕괴 등 14종) | 소리 | 코드로 합성 (`src/synth.js`), 음원 파일 없음 | 완료 (코드) | - |
| bgm | 음악 | 없음 | 필요 | 직접 만든 곡 사용 가능 |

## 외부에서 가져온 것

| 이름 | 위치 | 라이선스 | 비고 |
|---|---|---|---|
| Three.js r188 | `vendor/three/` | MIT (`vendor/three/LICENSE`) | npm `three@0.188.0`의 build 2개 + 후처리 예제 8개 파일. 수정 없음 |

이미지·모델·음원·글꼴 파일은 하나도 없다 (전부 코드 생성). 글꼴은 기기 기본 글꼴을 쓴다.
