# 도입부·우리 반 실험 작업 기록

커밋마다 한 항목. 최신이 위. 브랜치 `intro-experience` → PR #15, `intro-update` → 12/12 PR.
도입부 원본은 유빈 로컬(`prototypes/intro`)에서 고치고, 공개용 사본(이름·로고 교체)을 `intro/`에 복사하는 방식([intro-integration.md](intro-integration.md) 참고).

| 날짜 | 커밋 | 내용 | 바뀐 파일 |
|---|---|---|---|
| 12/14 | (이 PR) | 12/14 회의 결정 반영. **영상 5개 고르면 자동 종료**('그만 보기'·5번 연속 종료·20개 서퍼 카드는 안 씀). 결과 화면 새 디자인(오늘 피드의 수심·시간별 스크린 타임·편향 지수·본 영상 목록), 버튼 순서 '14기 결과 바로보기 → 그럼 진짜 내 피드는 어떨까? → 다시 해보기', 대시보드를 화면 위에 띄우고 거기서 바로 본편으로. **발표 대시보드 = 시안 A(계단)**: `intro/mockups/stairs-a.html?host`에 QR·입장 코드·마감. 유빈 개인 레포(yihnbs/classroom-preview)에서 고친 것을 옮김(본편 연결 `ebt-main`은 유지) | `intro/index.html`, `intro/*.js`, `intro/classroom/*`, `intro/mockups/*`(새로), `docs/*` |
| 12/12 | (이 PR) | 14기 결과 대시보드(`screen.html`) 휴대폰 화면 대응: 폭 760px 이하에서 한 줄로 쌓고 세로 스크롤(위 = 제목·참가 수·다시 보기, 아래 = 계단 → 편향 지수). 보기 전용(`?view`)에선 QR·주소 숨김. 계단 칸 이름을 이름표 위로, 칸 높이는 사람 수만큼. 다시 보기를 누르면 계단으로 스크롤. 컴퓨터(발표 화면) 배치는 그대로 | `intro/classroom/screen.html` |
| 12/12 | (이 PR) | 이름 변경: "우리 반 피드 실험" → "14기 피드 실험"(발표 화면·참가자 화면 제목, 결과 대시보드 안내, 코드 주석, 문서) | `intro/classroom/*.html`, `intro/classroom/*.js`, `intro/index.html`, `intro/collect.js`, `intro/README.md`, `intro/classroom/README.md`, `docs/classroom.md`, `docs/intro.md`, `README.md` |
| 12/12 | (이 PR) | 유빈 개인 레포(yihnbs/classroom-preview)에서 폰 테스트하며 고친 것을 옮김. **잠금·알람**: 확인하기 전엔 알람(아이폰 '레이더', `assets/alarm.mp3`)이 먹먹하게, 눈을 뜨면 선명하게. 폰을 집으면 알람 화면에서 '중단' 직접 누르기 → 잠금화면(배경 = 홈 화면) → 위로 쓸어 올리면 **홈 화면에서 멈추고 채팅 앱을 직접 눌러** 단톡방 입장. 친구들 "오 읽었다 ㅋㅋ". **방**: 마우스·드래그로 둘러보기, 가구·소품, 이불 한 장 천(일어나면 정리), 창밖 하루 흐름(해 이동·노을·별·집 창문 불빛), 폰 든 동안엔 방을 바뀔 때만 다시 그림(컴퓨터 깜빡임 완화). **영상 고르기(A안)**: 2~4번째는 깜빡임 없이 폰 안에서 시간이 흐름(+시간 칩·시계·배터리), 아래로 내리기 안내, 마지막만 눈 깜빡임. **결과**: "오늘 본 영상 5개 중 N개" + 유형 카드(지배받는 중 / 단골손님 / 반쯤 넘어간 사람 / 줏대 있는 서핑러 / 탐색가), "14기 결과 바로보기". 앱 이름·로고 YouTube(빨간 로고), 썸네일 없는 영상 5개 제외. **발표 화면**: 연속 계단, 다시 보기, 보기 전용, Firebase 연결(ebutuoy-class) | `intro/index.html`, `intro/chat.js`, `intro/collect.js`, `intro/day.js`, `intro/gestures.js`, `intro/pool.json`, `intro/assets/alarm.mp3`(새), `intro/classroom/screen.html`, `intro/classroom/charts.js`, `intro/classroom/firebase-config.js`, `intro/classroom/database.rules.json`, `docs/classroom.md` |
| 12/10 | cef76ab | 잠금화면 단톡 알림이 약 1초 간격으로 하나씩 쌓임. 알림마다 짧은 알림음(브라우저에서 직접 합성, 음원 파일 없음). 첫 터치 전엔 브라우저가 소리를 막아 "소리 켜기" 버튼 표시. 단톡방을 열어 둔 동안엔 소리 없음 | `intro/chat.js`, `intro/chat.css` |
| 12/10 | 42006f1 | 우리 반 피드 실험 추가: 발표 화면 QR·코드 → 도입부(`intro/?s=코드`), 고를 때마다 발표 화면 실시간 집계, 결과 내보내기(JSON·CSV). Firebase 설정 전엔 로컬 모드 | `intro/classroom/*`, `docs/classroom.md`, `README.md`, `docs/intro.md` |
| 12/10 | 9b6d9dc | 단톡방 대사 최신화: 친구 관심사 표시 제거, 영상 제목 대신 "유튜버 이름 + 짧은 내용"(사람 이름 채널만), 아이돌 친구는 "투바투 ○○ 뮤비 / 카리나 직캠" + 멤버 반응 한 줄 | `intro/chat.js` |
| 12/10 | f8ce2ad | 도입부 체험 `intro/` 추가, 업로드 화면 맨 위 입구 블록([도입부 체험하기]/[바로 분석하기]), 체험 결과 `ebutuoy.intro` → 업로드 화면 한 줄 요약 | `intro/*`, `index.html` +9, `style.css` +12, `README.md` +1, `js/intro-entry.js`(새), `docs/intro.md`, `docs/intro-integration.md` |
