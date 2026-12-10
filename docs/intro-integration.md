# 도입부 ↔ 본편 연결

## 방식: 별도 페이지

- `intro/`를 독립 페이지로 두고 본편 `index.html`과 합치지 않음.
- 이유
  - 도입부는 Three.js r128(UMD, cdnjs), 본편은 r170(ES 모듈). 한 페이지에 두 버전 불가.
  - `header`, `#tip`, `#chips`, `#q`, `.steps`, `.logo` 등 ID·클래스 이름 충돌.
  - 체험을 안 하는 사람은 3D를 받지 않아 첫 화면이 그대로 가벼움.
  - 본편 파일(`app.js` 등)을 거의 안 건드려 분업 충돌 최소.

## 입구와 건너뛰기

| 상황 | 업로드 화면 맨 위 |
|---|---|
| 처음 방문 | 입구 블록: "토요일 아침 10:12, 단톡방 알림에 깼습니다. 분석 전에 1분만 하루를 보내 보세요." + [도입부 체험하기] → `intro/`, [바로 분석하기] → 블록 접고 업로드 칸 포커스 |
| 체험 완료 후 | 한 줄 요약: "도입부 체험에서 다음 영상 4번 중 n번 같은 주제 · 주제 k개 · 시간" + 다시 하기 |
| 도입부에서 건너뛰기로 도착 | 블록 숨김, 업로드 칸 포커스 |
| `#upload`로 도착 | 업로드 칸 포커스(스크롤 이동 없음), 0.3초 페이드인 |
| `?nointro` | 블록 제거 |
| `?intro=1` | 저장 값과 관계없이 입구 블록(발표 녹화용) |
| 저장된 분석 결과 있음 | 기존대로 결과 화면(`show()`가 `#viewUpload` 전체를 숨김) |

- 자동으로 `intro/`로 보내지 않음(모바일·학교 PC 이탈 방지).
- 도입부 쪽: 결과 시트 마지막 버튼과 오른쪽 위 "건너뛰기" 모두 폰이 다가오는 연출(0.7초) 뒤 저장 → `../index.html#upload`.

## `localStorage` 넘기기

키 `ebutuoy.intro` (본편 `store` 도우미와 같은 `ebutuoy.` 접두어). 서버 전송 없음, 1KB 안팎.

```js
{
  v: 1, at: "2026-12-19T01:12:00.000Z", skipped: false,
  picks: [ { id: "VIDEO_ID", t: "제목", ch: "채널", tp: "science", tn: "과학", similar: false }, ... ],  // 고른 순서 5개
  same: 3,      // 2~5번째 중 같은 주제를 고른 횟수 (0~4)
  topics: 2,    // 5편의 주제 수 (1~5)
  minutes: 565  // 이야기 속 스크린 타임(분)
}
// 건너뛰기: { v: 1, at: "...", skipped: true }
```

- 본편은 이 값을 업로드 화면 한 줄에만 씀. 분석 입력·편향 지수·탐험 기록에는 섞지 않음(가짜 추천 규칙의 결과라 실제 데이터와 구분).
- 추후 리포트의 "체험 vs 실제 피드" 비교 카드에 쓸 수 있도록 `tp`·`id`까지 저장.

## 바뀐 본편 파일

| 파일 | 줄 | 내용 |
|---|---|---|
| `index.html` | 65–72 (+8) | `#viewUpload` 맨 위 입구 블록 마크업 |
| `index.html` | 276 (+1) | `<script src="js/intro-entry.js">` (app.js 뒤) |
| `style.css` | 638–649 (+12, 파일 끝) | 입구 블록 스타일. 사이트 변수(`--surface`, `--line`, `--text-2`, `--accent`)만 써서 다크·라이트 테마 모두 대응 |
| `README.md` | 45 (+1) | 파일 표에 `intro/`·`js/intro-entry.js` 한 줄 |
| `js/intro-entry.js` | 새 파일, 40줄 | 입구 표시 규칙, 건너뛰기, `#upload` 도착 처리. `app.js`의 `$`·`store`를 그대로 씀 |
| `intro/` | 새 폴더 | 도입부 공개본 |

`js/app.js`, `js/data.js`, `js/viz.js`, `js/explore.js`, `js/atlas.js`, `js/immersive.js`는 **수정 없음**.

## 건드리지 않은 것

- 업로드·분석 흐름, Gemini·YouTube API 호출, API 키 관련 코드.
- 저장된 결과(`ebutuoy.result`) 처리, 테마 전환, 리포트·탐험 시각화.

## 도입부를 나중에 고칠 때

1. 원본 프로토타입 수정(유빈 개인 작업 폴더 `ebutuoy/prototypes/intro`, 로컬 전용).
2. 개인 작업 폴더의 `python3 tools/make_deploy.py`로 공개본(`deploy/intro`) 생성(이름·로고 바꾸기, 바꿀 문구가 정확히 1번씩 있는지 확인).
3. 공개본을 BAF_14 `intro/`에 복사. `index.html`의 `<meta name="ebt-main" content="../index.html#upload">` 한 줄은 유지(없으면 본편으로 안 넘어가고 시안 화면이 뜸).
4. 브랜치 → PR → 리뷰 후 병합.

## 확인한 것 (로컬, 헤드리스 Chrome)

- 처음 방문 입구 표시, "바로 분석하기" → 블록 접힘 + 업로드 칸 포커스, `?nointro` 숨김.
- 도입부 전체 진행 → 결과 시트 → 버튼 → `index.html#upload` 도착, `ebutuoy.intro` 저장, 한 줄 요약 표시.
- 도입부 건너뛰기 → `skipped: true` 저장, 업로드 칸 포커스.
- 본편 분석·샘플 버튼은 누르지 않음, API 요청 0건.
