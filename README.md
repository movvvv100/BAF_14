# ebuTuoY — 내가 보지 못하는 유튜브

내 유튜브 홈 화면 캡처를 올리면 알고리즘 편향을 분석하고, 정반대의 영상으로 채운 화면과 시각화 리포트를 보여주는 데이터 시각화 과제용 데모입니다.

## 실행 방법

- **바로 보기**: https://baf14.vercel.app 에서 홈 화면 캡처를 올리거나 '샘플 보기'를 누릅니다.
- **내 컴퓨터에서 전체 실행** (화면 + `/api` 백엔드):
  1. 저장소 폴더에 `.env`를 만들고 `GEMINI_API_KEY=...`, `YOUTUBE_API_KEY=...`를 적습니다.
  2. `npm i -g vercel` 후 `vercel dev` → 안내되는 주소(보통 http://localhost:3000)를 엽니다.
- **백엔드만 시험**: 아래 'API 키 보호'의 uvicorn 명령을 씁니다.
- **콘텐츠 지도 데이터 다시 만들기**: `tools/build_atlas.py` (문장 임베딩 bge-m3 → 3차원 축소).

## 화면 흐름

1. **분석 텍스트**: 분석하는 동안 실제 분석 내용(캡처 밝기, 읽어낸 영상 제목과 카테고리, 분포 막대, 키워드, 채널 성향, 반대 검색어, 수집 결과)이 터미널처럼 쏟아집니다.
2. **넘기기와 반전**: 분석이 끝나면 올린 캡처를 점점 빠르게 넘기다 마지막 장에서 멈추고, 색반전이 천천히 깜빡이다 갑자기 빨라지며 반전된 사이트로 넘어갑니다.
   캡처가 흰 화면(라이트 모드)이면 사이트는 검은색, 다크 모드면 사이트는 흰색이 됩니다.
3. **반대 피드**: 내 알고리즘과 반대되는 실제 유튜브 영상 12칸 (숫자 칩으로 5묶음 전환, 마우스를 올리면 반대인 이유).
4. **알고리즘 유니버스**: 가운데 밝은 행성은 내가 자주 보는 카테고리(크고 가까울수록 비중이 큼), 바깥 점선 행성은 한 번도 안 나온 카테고리, 심우주의 별은 반대 영상입니다. 별을 누르면 영상이 열리고 나에게서 그 별까지 빛의 길이 이어집니다.
   - **알고리즘 빙산**: 수면 위는 내 피드, 스크롤로 잠수하면 깊이별로 더 먼 영상이 나타납니다 (50m 같은 관심사 → 300m 다른 관점 → 1,500m 사각지대 → 4,000m 해외 → 8,000m 신인).
   - **리포트 상세**: 워드클라우드, 사각지대 지도, 인기 영상 비교, 채널 성향, 모르는 세계.
   - **관점의 스펙트럼**: 카테고리별 색으로 본 내 피드의 색과 그 변화, 그리고 A에서 Z까지 징검다리 영상 5개로 길을 놓는 "다리 놓기".
   - **편향 지수 게이지** (오른쪽 아래): 100 − 다양성 점수. 반대 영상을 볼 때마다(카드·별·빙산·다리 어디서든) 내려가고, 유니버스의 빛의 길과 사이트 배경 색도 같이 바뀝니다.
5. **다른 사람들**: MBTI·나이·성별 고정관념 기준표로 예측한 피드와 실제 피드의 일치율, 그리고 16개 MBTI 고정관념·친구들·나를 한 지도에 놓은 피드 지도.
6. **복원**: 추구미를 고르면 목표 피드 분포, 7일 루틴(슬라이더로 하루씩 변화), 검색어·채널·해시태그·실제 영상을 추천합니다.

왼쪽 목차의 "1·2. 분석과 반전 다시 보기"를 누르면 전환 장면을 다시 볼 수 있습니다.

## 파일 구조

| 파일 | 내용 |
|---|---|
| `index.html` | 화면 뼈대 |
| `style.css` | 디자인 |
| `js/data.js` | **API 키, 화면 구성, 고정관념 기준표, 추구미 예시, 샘플 데이터** (대부분의 수정은 여기서) |
| `js/app.js` | 업로드, 분석, 분석 텍스트·캡처 넘기기·반전 전환, 반대 피드 |
| `js/viz.js` | 리포트, 고정관념 비교·피드 지도, 복원 |
| `js/people.js` | 모두의 피드: 익명으로 공유된 피드(카테고리 비중·나이대·성별·MBTI)를 Firebase `people/`에 저장하고 읽음. 07장 지도·'실제 사람들의 피드'에 사용 |
| `js/mobile.js`, `mobile.css` | 폭 640px 이하 모바일 화면: 유튜브 앱 같은 업로드 화면, 칩으로 고르는 분석 전 질문, 아래 떠 있는 메뉴, 챕터 진행 막대 |
| `js/viewer.js` | 다른 사람 보고서 보기: 공유된 보고서(`reports/`)를 불러와 반대 피드·카드팩·우주·빙산·지도까지 그대로 그림. 전환 카드, 아래 넘기기 바, 마지막 '나와 비교' 장. 보는 동안 내 결과·도감은 덮어쓰지 않음 |
| `admin.html` | 모은 피드 등록(링크 없음): 당근 등으로 받은 캡처 → Gemini로 카테고리만 읽어 `people/`에 저장. 캡처·제목·채널은 저장 안 함 |
| `js/explore.js` | 탐험 기록, 편향 지수 게이지, 배경 물들임, 유니버스, 빙산, 스펙트럼, 다리 놓기 |
| `js/vendor/d3.min.js` | 시각화 라이브러리 D3 (인터넷이 없어도 발표 가능하도록 저장소에 포함) |
| `data/friends.json` | 친구들의 결과 코드 모음 (피드 지도에 표시) |
| `assets/planets/p{카테고리 번호}.webp` | 유니버스 행성 그림 15장. 카테고리마다 고정이고, 분석 결과에 따라 크기와 불빛(켜짐·꺼짐)만 바뀜 |
| `assets/me.webp`, `assets/iceberg.webp` | 유니버스 가운데 '나', 빙산 음파 단면도 그림 |
| `tools/make_assets.py` | Gemini로 만든 원본 그림 → 위 에셋 (검은 배경을 투명하게, 워터마크 제거, 행성 시트 자르기) |
| `js/atlas.js` | 콘텐츠 지도(Three.js): 영상 수천 개를 3D 의미 공간에 찍고 내 피드·반대 피드·필터 버블을 얹음 |
| `js/vendor/three.module.min.js`, `js/vendor/OrbitControls.js` | Three.js r170 (MIT, `three.LICENSE`) |
| `js/immersive.js` | CHAPTER 02 나의 시점(Three.js): '나' 행성 위에서 공전하는 알고리즘 행성 보기 → Enter로 행성 안 빙산 → Enter로 입수. 행성 표면·고리·대기는 셰이더로 그리고, 소리는 Web Audio로 합성 |
| `assets/iceberg.glb` | 3D 빙산 모델 (꼭짓점 색에 눈·물빛·틈새 그늘을 구워 둠) |
| `tools/make_iceberg.py` | 부호 거리장 → 평면 깎기·보로노이 조각·노이즈 → 마칭 큐브로 `assets/iceberg.glb` 생성 |
| `js/vendor/objects`, `postprocessing`, `loaders` … | Three.js r170 예제 모듈(Sky, Water, Lensflare, 블룸, GLTF 로더) |
| `data/atlas.json` | 콘텐츠 지도 데이터: 영상 id·제목·채널·카테고리·나라·3D 좌표, 주제 덩어리 이름 |
| `tools/collect.html` | 지도용 영상 수집: 나라별·카테고리별 YouTube 인기 영상 목록 → `ebutuoy-atlas-raw.json` |
| `tools/build_atlas.py` | 수집 파일 → bge-m3 문장 임베딩 → UMAP 3D → HDBSCAN 주제 덩어리 → `data/atlas.json` |
| `intro/`, `js/intro-entry.js` | 도입부 체험(별도 페이지)과 업로드 화면 입구. 설명: [docs/intro.md](docs/intro.md), [docs/intro-integration.md](docs/intro-integration.md), 작업 기록: [docs/intro-changelog.md](docs/intro-changelog.md) |
| `intro/classroom/`, `intro/mockups/` | 발표용 "14기 피드 실험"(QR → 도입부, 발표 화면 `intro/mockups/stairs-a.html?host` 계단 실시간 집계). 설명: [docs/classroom.md](docs/classroom.md) |
| `js/cardpack/`, `cardpack.css` | 알고리즘 밖 카드팩: 반대 영상 60장을 5장짜리 팩 12개로 열기. 희귀도 = 내 알고리즘에서 먼 정도 = 빙산 수심(일반 50m ~ 신화 8,000m). 내 알고리즘 팩(중복 도장), 전설·신화 심해 다이브, 도감, 영상 보기. 소리는 Web Audio 합성, 빛은 캔버스. API 호출 없음, 처음 열 때 불러옴 |

## GitHub Pages

Settings → Pages → Branch를 `main` / `(root)`로 두고 Save. 1~2분 뒤 `https://movvvv100.github.io/BAF_14/` 에서 열립니다.

## 고정관념 기준표 고치기

`js/data.js`의 `STEREO`를 고칩니다. 각 줄의 15개 숫자는 아래 카테고리 순서이고, 0~3 사이 값입니다.

영화/애니, 자동차, 음악, 동물, 스포츠, 여행, 게임, 일상/브이로그, 코미디, 엔터테인먼트, 뉴스/정치, 노하우/스타일, 교육, 과학기술, 사회/비영리

예측 피드 = `base` + MBTI 네 글자 줄 + 나이대 줄 + 성별 줄을 더한 뒤 비율로 바꾼 것입니다.
일치율 = 실제 피드와 예측 피드에서 카테고리별로 겹치는 비율의 합입니다.

## 친구들 피드 모으기

1. 친구가 사이트에서 분석한 뒤 5단계의 **내 결과 코드 복사**를 누릅니다. (카테고리 비중과 직접 고른 MBTI·나이·성별만 들어갑니다)
2. 받은 코드들을 `data/friends.json`에 이렇게 넣습니다.

```json
[
  "EBT1.eyJtIjoiRU5GUCIs...",
  "EBT1.eyJtIjoiSVNUSiIs..."
]
```

3. 저장소에 올리면 모든 방문자의 피드 지도에 파란 점으로 나옵니다. 사이트에서 **지도에 추가**로 넣은 코드는 그 브라우저에만 저장됩니다.

## API 사용량

- 분석 1건: YouTube 검색 약 15회, Gemini 2회
- 복원 1건: YouTube 검색 약 6회, Gemini 1회
- 다리 놓기 1건: YouTube 검색 5회, Gemini 1회 (같은 출발·도착은 저장해 두고 다시 쓰지 않음)
- 샘플 결과 보기: YouTube 검색 약 9회
- YouTube 검색은 하루 100회까지입니다. 결과는 브라우저에 저장되어 새로고침해도 다시 호출하지 않습니다.

## API 키 보호 (꼭 하기)

수업(3회차 백엔드·4회차 협업과 배포)에서 배운 방식대로, 키는 코드에 넣지 않고 **환경변수**에만 둡니다.
브라우저는 우리 백엔드 `/api/gemini`, `/api/youtube`(FastAPI, `api/index.py`)를 부르고, 백엔드가 환경변수의 키로 Gemini·YouTube를 대신 호출합니다.

| 파일 | 역할 |
|---|---|
| `api/index.py` | FastAPI 백엔드. 키는 `os.getenv("GEMINI_API_KEY")`, `os.getenv("YOUTUBE_API_KEY")`로만 읽음 |
| `requirements.txt` | 백엔드가 쓰는 패키지(fastapi, httpx) |
| `vercel.json` | `/api/...` 요청을 `api/index.py`로 보냄 |
| `.gitignore` | `.env`(키를 적는 파일)를 GitHub에 올리지 않음 |

**Vercel 배포**
1. Vercel에 GitHub 계정으로 로그인 → Add New → Project → Import에서 이 저장소 선택
2. Framework Preset은 **Other**로 두고 Deploy
3. 프로젝트 → **Settings → Environment Variables**에 두 개 추가
   - `GEMINI_API_KEY`: Gemini API 키
   - `YOUTUBE_API_KEY`: YouTube Data API v3 키
4. Deployments 탭에서 **Redeploy** (환경변수는 재배포해야 반영됨)

**로컬에서 백엔드 시험**: 저장소 폴더에 `.env`를 만들어 `GEMINI_API_KEY=...`, `YOUTUBE_API_KEY=...`를 적고
`pip install fastapi httpx uvicorn python-dotenv` 후 `uvicorn api.index:app --reload --port 8000`.

키가 없으면 `/api`가 500과 "키가 설정되지 않았어요"를 돌려줍니다. GitHub Pages는 백엔드를 돌리지 못하므로 분석은 Vercel 주소에서만 됩니다.

## 모두의 피드 (익명 공유) 설정

익명 공유, 07장 '실제 사람들의 피드', 다른 사람 보고서 보기, `admin.html`은 Firebase 프로젝트 **ebutuoy-people**(동훈 계정)을 씁니다. 14기 피드 실험은 따로 ebutuoy-class를 그대로 씁니다.

- 설정값: `js/people-config.js` (공개돼도 되는 웹 설정값)
- 규칙: `firebase/people.rules.json` → Firebase 콘솔 → Realtime Database → 규칙에 붙여 넣고 게시
- 익명 로그인 사용, 승인된 도메인에 `baf14.vercel.app`
- `people/`: 카테고리 15개 비중, 나이대, 성별, MBTI(선택), 출처(site/karrot), 종류(home/history), 시각
- `reports/`: 사이트에서 공유할 때 보고서 전체(피드 영상 제목·자주 나온 채널 이름·키워드·요약·반대 피드 포함, 이름·구독 목록·캡처·채널 소개·정치 성향·탐험 기록 제외)
- 한 번 저장한 항목은 고치거나 지울 수 없고, 지우려면 콘솔에서 지웁니다. 모집 참여자 캡처를 사이트에서 대신 분석해 올릴 때는 주소 끝에 `?karrot`
