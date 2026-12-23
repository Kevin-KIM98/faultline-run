# 에셋 목록

상태: **자리표시**(코드로 만든 임시) · **필요**(아직 없음) · **완료**

| id | 종류 | 지금 방법 | 상태 | 교체 예정 |
|---|---|---|---|---|
| car_hero | 3D 모델 | `src/carModel.js` — 옆모습을 밀어내 만든 쐐기형 차 (독자 형태, 로고·글자 없음) | 자리표시 | M4 |
| building | 3D + 무늬 | 상자 + 셰이더로 그린 창문·상가 (`src/world.js`) | 자리표시 | M3 |
| street_lamp | 3D | 원기둥 + 상자 | 자리표시 | M3 |
| sign_vertical | 3D | 빛나는 상자 (글자 없음) | 자리표시 | M3 |
| road_wet | 무늬 | 셰이더 + 코드 생성 노이즈 (`src/road.js`) | 자리표시 (M1 승인 시 유지 가능) | - |
| sky_sunset | 배경 | 셰이더 계산식 (`src/shared.js`) | 자리표시 (유지 가능) | - |
| spray | 입자 | 점 입자 (`src/spray.js`) | 자리표시 | M3 |
| traffic_car | 3D | 상자 2개 + 후미등 (`src/courseView.js`, 특정 차종을 닮지 않은 상자형) | 자리표시 | M4 |
| debris_small, debris_big | 3D | 12면체·상자 | 자리표시 | M3 (조각난 잔해) |
| shards | 입자 | 상자 조각 + 빛나는 불꽃 (`src/shards.js`) | 완료 (코드) | - |
| road_crack, road_hole | 무늬 | 검은 판 + 빛나는 선 | 자리표시 | M3 |
| blast_warning, blast_fire | 효과 | 붉은 바닥·빛기둥, 불꽃·연기 입자 (`src/vfx.js`) | 완료 (코드) | - |
| collapse_wall | 효과 | 굴러오는 먼지 구름, 길 위로 기울어지는 건물 (`src/ruins.js`) | 완료 (코드) | - |
| jump_ramp, chasm | 3D | 경사판·줄무늬, 절단면 판 | 자리표시 | M3 |
| coast_sea, coast_cliff, guardrail, palm | 3D | 평면·밀어낸 옆모습·상자 | 자리표시 | M3~M4 (하늘·바다 그림은 Higgsfield 후보) |
| tunnel, finish_gate | 3D | 밀어낸 옆모습 + 조명 상자, 빛나는 문 | 자리표시 | M3 |
| ui_hud | 화면 | HTML·CSS (진행 막대, 내구도, 결과 화면) | 자리표시 | M5 |
| sfx_engine, sfx_wind, sfx_tire | 소리 | 없음 | 필요 | M4 (코드 합성) |
| bgm | 음악 | 없음 | 필요 | 직접 만든 곡 사용 가능 |

## 외부에서 가져온 것

| 이름 | 위치 | 라이선스 | 비고 |
|---|---|---|---|
| Three.js r188 | `vendor/three/` | MIT (`vendor/three/LICENSE`) | npm `three@0.188.0`의 build 2개 + 후처리 예제 8개 파일. 수정 없음 |

이미지·모델·음원·글꼴 파일은 아직 하나도 없다 (전부 코드 생성). 글꼴은 기기 기본 글꼴을 쓴다.
