# 도입부·우리 반 실험 작업 기록

커밋마다 한 항목. 최신이 위. 브랜치 `intro-experience` → PR #15.
도입부 원본은 유빈 로컬(`prototypes/intro`)에서 고치고, 공개용 사본(이름·로고 교체)을 `intro/`에 복사하는 방식([intro-integration.md](intro-integration.md) 참고).

| 날짜 | 커밋 | 내용 | 바뀐 파일 |
|---|---|---|---|
| 12/10 | cef76ab | 잠금화면 단톡 알림이 약 1초 간격으로 하나씩 쌓임. 알림마다 짧은 알림음(브라우저에서 직접 합성, 음원 파일 없음). 첫 터치 전엔 브라우저가 소리를 막아 "소리 켜기" 버튼 표시. 단톡방을 열어 둔 동안엔 소리 없음 | `intro/chat.js`, `intro/chat.css` |
| 12/10 | 42006f1 | 우리 반 피드 실험 추가: 발표 화면 QR·코드 → 도입부(`intro/?s=코드`), 고를 때마다 발표 화면 실시간 집계, 결과 내보내기(JSON·CSV). Firebase 설정 전엔 로컬 모드 | `intro/classroom/*`, `docs/classroom.md`, `README.md`, `docs/intro.md` |
| 12/10 | 9b6d9dc | 단톡방 대사 최신화: 친구 관심사 표시 제거, 영상 제목 대신 "유튜버 이름 + 짧은 내용"(사람 이름 채널만), 아이돌 친구는 "투바투 ○○ 뮤비 / 카리나 직캠" + 멤버 반응 한 줄 | `intro/chat.js` |
| 12/10 | f8ce2ad | 도입부 체험 `intro/` 추가, 업로드 화면 맨 위 입구 블록([도입부 체험하기]/[바로 분석하기]), 체험 결과 `ebutuoy.intro` → 업로드 화면 한 줄 요약 | `intro/*`, `index.html` +9, `style.css` +12, `README.md` +1, `js/intro-entry.js`(새), `docs/intro.md`, `docs/intro-integration.md` |
