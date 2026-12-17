# 14기 피드 실험 (`intro/classroom/`)

발표 중 청중(약 30명)이 휴대폰으로 도입부 체험을 하면, 앞 화면에 "고를수록 한 주제로 좁아지는 모습"이 실시간으로 쌓이는 실험. 도입부(`intro/`)에 의존.

## 구성

| 파일 | 내용 |
|---|---|
| `../mockups/stairs-a.html` | **발표 화면(12/14 시안 A로 확정)**. `?host` = 세션 코드 만들기 + 왼쪽 위 QR·입장 코드·'마감 · 모두 결과 보기'·'새 코드로 시작', 참가자가 고를 때마다 블록 캐릭터가 계단(같은 주제 연속 횟수)을 올라감. `?s=코드&view` = 보기 전용(도입부 결과의 '14기 결과 바로보기'), 주소에 아무것도 없으면 가짜 참가자 시연(`?fast` 빠르게) |
| `../mockups/sim.js`, `live.js` | 시안 A·B의 가짜 참가자 / 실제 기록(Firebase)을 시안에 붙이는 연결부 |
| `screen.html` | (예전 발표 화면, 시안 A로 대체. 결과 내보내기가 필요할 때만 씀) 세션 코드·QR, 참가 수, 연속 계단(같은 주제를 몇 번 연속 보고 있나, 이름 칩), ▶ 다시 보기(1→5번째 선택 재생), 편향 지수 분포, 결과 내보내기, 초기화. `?view`면 보기 전용(초기화·가짜 참가자·내보내기 숨김) |
| `index.html` | 코드 입력 화면 / 예전 간단 참가자 화면(`?s=코드`) |
| `charts.js` | 연속 계단(`drawStairs`, `streakOf`), 예전 선택 흐름 차트, SVG → PNG |
| `shared.js` | 주제·색, 추천 규칙(도입부와 같음), 편향 지수, 이름·닉네임, 내보내기, 저장소(Firebase / 로컬) |
| `firebase-config.js` | Firebase 웹 앱 설정 자리(프로젝트 ebutuoy-class 연결됨) |
| `database.rules.json` | Realtime Database 보안 규칙 |
| `pool.json` | 영상 1,176편(도입부와 같은 풀). `intro/pool.json`과 같은 파일, 도입부 풀을 바꾸면 여기도 같이 복사 |

## 흐름

1. 발표 화면(`intro/mockups/stairs-a.html?host`)을 열면 4글자 세션 코드 생성, 주소에 `?s=코드`. 같은 브라우저에서 다시 열면 그 코드를 이어 씀.
2. QR = `intro/?s=코드`. 휴대폰으로 찍으면 도입부가 열리고 이름(선택, 12자)을 먼저 물음. 비우면 "졸린 햄스터" 같은 익명 닉네임.
3. 코드 입력 경로: `intro/classroom/` → 코드 입력 → 도입부로 이동.
4. 도입부에서 고를 때마다 기록 저장(`intro/collect.js`가 `classroom/shared.js`를 불러 씀) → 발표 화면 즉시 반영.
5. 결과 시트에 "이 결과는 발표 화면에 표시됩니다" 한 줄. 마지막 버튼은 본편 업로드 화면으로 이동(기록은 이미 저장된 뒤).
6. 발표 후 **결과 내보내기**: `results-{코드}-{시각}.json`(사람별 이름·닉네임·고른 영상 5개·편향 지수·좁혀짐 여부), `.csv`(한 줄에 한 사람, 엑셀용 BOM).

- 편향 지수: `100 × (1 − H / ln 5)`. 본편(`ln 15`)과 식이 다름([intro.md](intro.md) 참고).
- "좁혀짐": 3·4·5번째 선택이 모두 같은 주제.

## 저장 데이터

```
sessions/{코드}/meta = { active, owner, created }
sessions/{코드}/participants/{익명ID} = { name?, nick, anon, n, picks: [{tp, id}], bias?, done?, ts }
```

## 개인정보

- 로그인은 Firebase 익명 인증만. 구글 계정·이메일 받지 않음.
- 이름은 선택, 참가자가 직접 쓴 글자만. 비우면 익명(`anon: true`).
- 읽기: `participants` 전체는 **로그인(익명)한 누구나**. 참가자가 도입부 결과 화면의 "14기 결과 바로보기"로 대시보드(`screen.html?s=코드&view`)를 볼 수 있게 하려고 12/12에 바꿈. 어차피 발표 화면에 띄우는 내용과 같음.
- 쓰기: 참가자는 자기 기록만, 세션 열기·닫기는 세션 주인(발표 화면을 연 브라우저)만.
- 쓰기: 열린 세션에, 자기 익명 ID 자리에만. 삭제는 콘솔에서만.
- 따라서 발표 화면은 세션을 만든 그 컴퓨터·브라우저에서 열어야 함(시크릿 창·다른 브라우저는 다른 사람 취급).

## Firebase 설정 (완료: 프로젝트 ebutuoy-class)

| # | 할 일 |
|---|---|
| 1 | Firebase 프로젝트 생성 |
| 2 | Authentication → 로그인 방법 → **익명** 사용 설정 |
| 3 | Realtime Database 생성(`asia-southeast1`, 잠금 모드) |
| 4 | 규칙 탭에 `database.rules.json` 붙여 넣고 게시 |
| 5 | 프로젝트 설정 → 웹 앱 등록 → `firebaseConfig` 값을 `firebase-config.js`에 붙여 넣기 |
| 6 | Authentication → 설정 → 승인된 도메인에 `movvvv100.github.io` 추가 |
| 7 | `screen.html` 왼쪽 아래 "Firebase 연결됨" 확인 |

- `firebase-config.js` 값은 공개돼도 되는 웹 앱 식별자. 보호는 규칙이 담당.
- 발표 후 세션 닫기 또는 규칙을 `".write": false`로.

## 로컬 모드 (리허설)

- `firebase-config.js`가 `PASTE_...`이거나 주소에 `?local`이 있으면 로컬 모드. 같은 브라우저의 탭끼리만 데이터 공유.
- 실행: 저장소 루트에서 `python3 -m http.server 8000`
  - 발표 화면: `http://localhost:8000/intro/classroom/screen.html?local`
  - 참가: QR 아래 주소(`/intro/?s=코드&local`)를 다른 탭에서 열기
- **가짜 참가자 30명 추가** 버튼(로컬 모드 또는 `?demo=1`): 같은 추천 규칙으로 흉내. 실제 발표 전 **초기화**.
- `localhost` QR은 휴대폰에서 열리지 않음. 실제 발표는 배포 주소 + Firebase 필요.

## 외부 라이브러리

D3 v7(jsdelivr), qrcodejs 1.0.0(cdnjs), Firebase JS SDK 10.12.2(Firebase 모드일 때만). 썸네일은 `i.ytimg.com`, 영상 재생 없음.

## 원본

유빈 개인 작업 폴더 `ebutuoy/prototypes/classroom`의 복사본(`_unused`·백업 파일 제외). 수정은 원본에서 하고 이 폴더로 다시 복사해 PR.
