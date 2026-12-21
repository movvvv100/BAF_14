# 도입부 체험 (intro/)

본편에 들어가기 전 1~2분짜리 체험. 토요일 아침 10:12 알람과 단톡방 알림에 깨서 폰으로 영상을 5번 고르면, 고를수록 추천이 한 주제로 좁아지는 것을 겪어 보고 결과 시트(스크린 타임·타임라인)를 본다.

- 실행: 저장소 루트에서 `python3 -m http.server` → `http://localhost:8000/intro/` (파일을 그냥 열면 `pool.json`·플레이어가 동작하지 않음)
- 본편 연결: `index.html`의 `<meta name="ebt-main">`이 있으면 마지막 버튼(또는 건너뛰기) 뒤 `localStorage`의 `ebutuoy.intro`에 결과를 저장하고 `../index.html#upload`로 이동. 본편은 `js/intro-entry.js`가 이 값을 읽어 업로드 화면에 한 줄로만 보여 준다(분석·API에는 쓰지 않음).
- `ebutuoy.intro` 형식: `{v:1, at, skipped, picks:[{id, t, ch, tp, tn, similar}], same, topics, minutes}` (건너뛰면 `{v:1, at, skipped:true}`)
- 3D는 Three.js r128(cdnjs, 이 페이지 전용). 본편의 r170과 섞이지 않는다.
- 영상 데이터 `pool.json`: 12개 분야 1,176편(공개 영상 정보, RSS + YouTube Data API로 수집). API 키 없음.
- 발표 세션 모드(`?s=코드`): `intro/classroom/`(14기 피드 실험, 별도 작업)이 있을 때만 동작. 없으면 이름 창 없이 보통 체험.
- 원본은 팀원 개인 폴더의 프로토타입이며, 이 폴더는 앱 이름·로고를 ebuTuoY로 바꾼 공개용 사본이다. 수업 과제용 데모이며 YouTube와 관련 없음.
