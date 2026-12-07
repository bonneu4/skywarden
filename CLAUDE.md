# 하늘지기 — 작업 안내

설계 문서는 저장소 밖에 보관한다. 이 파일은 작업 규칙만 담는다.

## 실행
- `npm start` 실행 · `npm run dist:win` 설치 파일 · `npm run rebuild` 네이티브 모듈 재빌드
- better-sqlite3는 Electron용으로 빌드되어 일반 node로는 열리지 않는다.
  스크립트는 `ELECTRON_RUN_AS_NODE=1 electron <파일>`로 돌린다.

## 구조
- 화면 → `renderer/js/api.js` → `main/ipc.js` → `main/services` → `main/data`. 역방향 호출 없음.
- `preload.js`가 여는 창구는 `call`, `onMenu` 둘뿐이다.
- `services`는 `routes` 객체로 기능을 내놓고, `ipc.js` 표에 이름을 등록한다. 화면이 부를 이름은 `renderer/js/api.js` 에도 적는다.
- 새 화면은 `renderer/js/views/<이름>.js` 와 `styles/<이름>.css` 로 더하고 `index.html` 과 `app.js` 의 `NAV` 에 올린다.
- 출석·영수증·대시보드 설정 카드는 `views/settings<이름>.js` 가 `R.settingsCards.<이름>` 으로 내놓고 `settings.js` 가 그린다.

## 지켜야 할 약속
- 데이터는 `.sky` 파일 하나. WAL 금지(`journal_mode = DELETE`). 곁 파일을 만들지 않는다.
- 두 파일을 합쳐 보여주지 않는다. 읽는 경로는 언제나 하나다.
- 스키마는 `MIGRATIONS` 끝에 추가만 한다. 기존 단계는 고치지 않는다. 테이블은 기능별 접두사(`attendance_` · `receipts_` · `dashboard_`)를 쓴다.
- 성도를 가리키는 기록은 `ON DELETE RESTRICT` 로 둔다. 코어가 "다른 기록이 딸린 성도는 지울 수 없습니다"로 알린다.
- 연도로 쌓이는 기록은 `exportService.js` 의 `ARCHIVE_TABLES` 에 적는다. 오래된 기록 내보내기가 연도로 가르고 사본을 검증한다.
- 금액은 원 단위 정수. 날짜는 지역 시간 문자열(`util.js`)이며 UTC를 쓰지 않는다.
- 기록은 이름이 아니라 id로 가리킨다. 과거 기록이 딸린 항목은 지우지 않고 사용 중지한다.
- 변경은 `activity_log`에 남기되 누가 했는지는 남기지 않는다.
- 네트워크 없음(CSP `connect-src 'none'`). 외부 요청을 더하지 않는다.
- 색·간격은 `tokens.css` 변수만 쓴다. 퍼플은 강조에만. 프레임워크·차트 라이브러리를 쓰지 않는다.
- 화면: 못 쓰는 버튼은 감추지 않고 회색 + 이유(`availability`). 저장은 확인 표시, 삭제는 확인 절차.
- 화면 문구와 주석은 한국어 평서문으로 짧게.

## 검증
- 자동 테스트 없음. 데이터·업무 로직은 임시 `.sky`에 가짜 데이터로 확인한다. 실제 교회 데이터는 쓰지 않는다.
- 메인 쪽은 `electron`을 흉내 낸 작은 모듈과 일반 node용 better-sqlite3를 쓰면 Electron 없이도 돌려 볼 수 있다.
- 날짜와 금액이 걸린 규칙(생일, 연도 경계, 영수증 합계)은 경계값(12/31·1/1·2/29)으로 확인한다.
- 화면은 `npm start`로 사용자가 확인한다.
- 커밋 메시지는 한국어 한 줄.
