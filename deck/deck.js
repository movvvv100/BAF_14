// ebuTuoY 발표 슬라이드: 넘기기, 화면 맞춤, 발표자 창, 점검.
// 주소 옵션: #3 (3번째 장) · ?notes (발표자 창) · ?clean (노란 표시 숨김) · ?code=ABCD (14기 실험 세션 코드)
const SITE = 'https://baf14.vercel.app/';   // 배포 주소(Vercel). 분석·14기 실험·QR 모두 여기로
const STAGES = ['체험', '문제 정의', '시연', '데이터 처리와 분석', '설계와 구현', '결과와 한계', '부록'];   // 12/22: 시뮬 → 실험 → 문제 → 라이브 시연 → 방법 설명   // 부록은 시간 합계에서 뺌
const Q = new URLSearchParams(location.search);
const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
// 세션 코드: 주소의 ?code= 가 먼저, 없으면 2장의 'QR 띄우기'로 만들어 저장해 둔 코드
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };   // 저장소가 막힌 곳(공유 링크 등)에서도 동작
let CODE = cleanCode(Q.has('code') ? Q.get('code') : store.get('ebt-deck-code'));
if (Q.has('code')) store.set('ebt-deck-code', CODE);
// 사이트와 같은 주소에서 열었으면(baf14.vercel.app/deck/) 그 사이트의 파일을, 다른 곳이면 배포 사이트를 쓴다. ?local = Firebase 없이 이 컴퓨터에서만 시험
const LOCAL = Q.has('local'), HERE = LOCAL || location.origin === new URL(SITE).origin ? new URL('../', location.href).href : SITE;
const shared = () => import(HERE + 'intro/classroom/shared.js');
const stage = document.getElementById('stage');
const slides = [...document.querySelectorAll('.slide')];
const chan = 'BroadcastChannel' in window ? new BroadcastChannel('ebt-deck') : null;
let cur = 0;

if (Q.has('clean')) document.body.classList.add('clean');
if (CODE) document.body.classList.add('has-code');

/* ── 화면 맞춤: 1920×1080을 창 안에 레터박스로 ── */
function fit() {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `scale(${k}) translate(-50%,-50%)`;
}
addEventListener('resize', fit);

/* ── 아래쪽 단계 표시 ── */
const rail = document.getElementById('rail');
STAGES.forEach(name => {
  const n = slides.filter(s => s.dataset.stage === name).length;
  const seg = document.createElement('div');
  seg.className = 'seg'; seg.dataset.stage = name; seg.style.setProperty('--w', n);
  seg.innerHTML = `<span>${name}</span>`;
  rail.append(seg);
});
const pg = document.createElement('div'); pg.className = 'pg'; rail.append(pg);
stage.append(rail);

/* ── 넘기기 ── */
function show(n, { animate = false, silent = false } = {}) {
  n = Math.max(0, Math.min(slides.length - 1, n));
  const from = slides[cur], to = slides[n];
  const flip = animate && n === cur + 1 && from.dataset.theme !== 'dark' && to.dataset.theme === 'dark';
  const swap = () => {
    to.querySelectorAll('[data-step]').forEach(x => x.classList.toggle('shown', n < cur));   // 앞으로 오면 처음부터, 뒤로 돌아오면 다 나온 상태
    slides.forEach((s, i) => s.classList.toggle('on', i === n));
    cur = n;
    rail.querySelectorAll('.seg').forEach(g => g.classList.toggle('on', g.dataset.stage === to.dataset.stage));
    pg.textContent = `${n + 1} / ${slides.length}`;
    history.replaceState(null, '', '#' + (n + 1));
    enter(to);
    if (!silent && chan) chan.postMessage({ go: n });
    renderPresenter();
  };
  if (flip && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    from.classList.add('flip-out');
    setTimeout(() => {
      from.classList.remove('flip-out'); swap(); to.classList.add('flip-in');
      setTimeout(() => to.classList.remove('flip-in'), 780);
    }, 550);
  } else swap();
}
// 한 장 안의 단계: [data-step]이 남아 있으면 다음 장 대신 그것부터 하나씩 나타낸다
const next = () => {
  const step = slides[cur].querySelector('[data-step]:not(.shown)');
  if (step) { step.classList.add('shown'); return; }
  show(cur + 1, { animate: true });
};
const prev = () => show(cur - 1);

addEventListener('keydown', e => {
  if (e.target.closest('input,textarea')) return;
  if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') show(0);
  else if (e.key === 'End') show(slides.length - 1);
  else if (e.key === 'f') document.documentElement.requestFullscreen?.();
  else if (e.key === 'n') window.open(location.pathname + '?notes' + (CODE ? '&code=' + CODE : ''), 'ebt-notes', 'width=1000,height=760');
});
stage.addEventListener('click', e => {
  if (e.target.closest('a,button,video,iframe,input')) return;
  (e.clientX < innerWidth * 0.2 ? prev : next)();
});
if (chan) chan.onmessage = e => { if (typeof e.data.go === 'number' && e.data.go !== cur) show(e.data.go, { silent: true }); };

/* ── 장에 들어갈 때 한 번만 하는 일 ── */
function enter(s) {
  if (s.dataset.ready) return;
  s.dataset.ready = 1;
  s.querySelectorAll('iframe[data-stairs]').forEach(loadStairs);
  s.querySelectorAll('[data-media]').forEach(loadMedia);
}

// 14기 실험 화면. 코드가 있으면 그 세션의 보기 전용, 없으면 가짜 참가자 시연.
function loadStairs(f) {
  const empty = f.parentElement.querySelector('.empty');
  if (document.body.classList.contains('presenter')) return;
  f.src = HERE + 'intro/mockups/stairs-a.html' + (CODE ? `?s=${CODE}&view${LOCAL ? '&local' : ''}` : '?fast');
  f.parentElement.querySelector('.fake-tag')?.remove();
  if (!CODE) {  // 가짜 참가자 화면을 실제 결과로 착각하지 않게 표시
    const tag = document.createElement('div'); tag.className = 'fake-tag'; tag.textContent = '예시 화면 (가짜 참가자). 2쪽에서 QR을 띄우면 실제 결과로 전환';
    f.parentElement.append(tag);
  }
  let ok = false;
  f.addEventListener('load', () => { ok = true; f.hidden = false; if (empty) empty.hidden = true; });
  f.hidden = true;
  setTimeout(() => { if (!ok && empty) empty.querySelector('b').textContent = '화면 불러오기 실패'; }, 7000);
}

// 시연 자리. 일부러 비워 둔 틀이다. assets/이름.mp4 를 넣으면 그때만 영상으로 채운다 (스크린샷으로는 채우지 않음).
function loadMedia(box) {
  const empty = box.querySelector('.empty');
  const v = document.createElement('video');
  v.controls = true; v.preload = 'metadata'; v.playsInline = true;
  v.onloadedmetadata = () => { box.append(v); box.classList.remove('demo'); if (empty) empty.hidden = true; };
  // 옆 단계 목록과 맞추기: li의 data-t(시작 초)를 지난 마지막 줄을 켠다
  const list = document.querySelector(`.see.sync[data-for="${box.dataset.media}"]`);
  if (list) {
    const items = [...list.children].filter(li => li.dataset.t !== '');
    const sync = () => {
      const t = v.currentTime; let cur = null;
      items.forEach(li => { if (t >= +li.dataset.t) cur = li; });
      [...list.children].forEach(li => li.classList.toggle('on', li === cur));
      list.classList.toggle('playing', items.length > 0 && (t > 0 || !v.paused));
    };
    ['timeupdate', 'seeked', 'play', 'pause'].forEach(e => v.addEventListener(e, sync));
  }
  const exts = ['mp4', 'webm'];   // mp4가 없으면 webm. 둘 다 없으면(녹화 전) 빈 틀 그대로
  v.onerror = () => { if (exts.length) v.src = 'assets/' + box.dataset.media + '.' + exts.shift(); };
  v.src = 'assets/' + box.dataset.media + '.' + exts.shift();
}

/* ── QR과 링크 ── */
function qr(el, url) {
  el.title = url; el.innerHTML = '';
  if (window.QRCode) new QRCode(el, { text: url, width: 380, height: 380, correctLevel: QRCode.CorrectLevel.M });
  else el.textContent = url.replace('https://', '');
}
document.querySelectorAll('[data-qr="site"]').forEach(el => qr(el, SITE));

/* ── 14기 실험 세션: 2장의 단추 하나로 만들고, QR·계단 화면·3장 숫자가 모두 같은 코드를 쓴다 ──
   계단 발표 화면(stairs-a.html?host)과 같은 저장 칸(ebt:screen-code)을 써서 어느 쪽에서 새 코드를 만들어도 서로 맞춰진다. */
const HOST_KEY = 'ebt:screen-code', join = document.getElementById('join'), jq = k => join.querySelector(`[data-j="${k}"]`);
let sessStore = null;
function renderJoin(msg) {
  const on = !!CODE; document.body.classList.toggle('has-code', on);
  jq('off').hidden = on; jq('on').hidden = !on;
  if (on) { qr(join.querySelector('.qr'), (LOCAL ? HERE : SITE) + 'intro/?s=' + CODE + (LOCAL ? '&local' : '')); join.querySelector('.code').textContent = CODE; }
  jq('msg').textContent = msg || '';
}
function setCode(c) {
  if (c === CODE) return;
  CODE = c; store.set('ebt-deck-code', c); renderJoin();
  const st = document.getElementById('stairs'); delete st.dataset.ready; if (st.classList.contains('on')) enter(st);   // 3장 계단도 새 코드로
  document.querySelectorAll('[data-live]').forEach(el => { el.textContent = '–'; el.classList.remove('filled'); });
  if (!Q.has('notes')) live();
}
async function newSession(btn) {
  btn.disabled = true; jq('msg').textContent = '만드는 중';
  try {
    const S = await shared(); sessStore ||= await S.openStore();
    const c = S.newCode(); await sessStore.createSession(c); store.set(HOST_KEY, c); setCode(c);
  } catch (e) { console.warn(e); jq('msg').textContent = '만들지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.'; }
  btn.disabled = false;
}
jq('make').onclick = e => newSession(e.currentTarget);
jq('new').onclick = e => { if (confirm(`지금 코드(${CODE}) 대신 새 코드를 만들까요? 숫자가 0명부터 다시 시작해요.`)) newSession(e.currentTarget); };
// 계단 화면: 새 탭 대신 슬라이드 위에 전체 화면으로. 거기서 '마감'을 누르고 '슬라이드로 돌아가기'
jq('stairs').onclick = () => {
  const ov = document.createElement('div'); ov.className = 'stairs-ov';
  ov.innerHTML = `<iframe title="14기 피드 실험 계단" src="${HERE}intro/mockups/stairs-a.html?host&s=${CODE}${LOCAL ? '&local' : ''}"></iframe><button type="button">슬라이드로 돌아가기</button>`;
  const close = () => { ov.remove(); removeEventListener('keydown', esc, true); }, esc = e => { e.stopPropagation(); if (e.key === 'Escape') close(); };
  ov.querySelector('button').onclick = () => { close(); show(slides.indexOf(document.getElementById('stairs'))); };   // 바로 결과 장으로
  addEventListener('keydown', esc, true); document.body.append(ov); ov.querySelector('iframe').focus();
};
addEventListener('storage', e => { if (e.key === HOST_KEY && e.newValue && CODE) setCode(cleanCode(e.newValue)); });   // 계단 화면에서 '새 코드로 시작'을 눌렀을 때
renderJoin();
// 예전 리허설 코드가 남아 있으면(닫혔거나 6시간 지남) 지우고 'QR 띄우기'부터
if (CODE && !Q.has('code') && !Q.has('notes')) (async () => {
  try {
    const S = await shared(); sessStore ||= await S.openStore(); const c = CODE, m = await sessStore.getMeta(c);
    if (c === CODE && (!m || !m.active || Date.now() - m.created > 6 * 36e5)) setCode('');
  } catch (e) { console.warn(e); }
})();

/* ── 카테고리 색: 사이트 js/data.js 그대로 (CAT_COLOR = 카드 위, CAT_NEON = 어두운 지도) ── */
const CAT_IDS = [1, 2, 10, 15, 17, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29];
const CATS = {1:'영화/애니',2:'자동차',10:'음악',15:'동물',17:'스포츠',19:'여행',20:'게임',22:'일상/브이로그',23:'코미디',24:'엔터테인먼트',25:'뉴스/정치',26:'노하우/스타일',27:'교육',28:'과학기술',29:'사회/비영리'};
const CAT_COLOR = {1:'#d95448',2:'#77818c',10:'#30add6',15:'#a06f30',17:'#2e9e52',19:'#2baea1',20:'#7a4aba',22:'#d7b022',23:'#e48233',24:'#c74fb3',25:'#2171cc',26:'#c9a973',27:'#8fb43f',28:'#8489da',29:'#714a39'};
const CAT_NEON = {1:'#ff7c6c',2:'#a1acb8',10:'#5adcff',15:'#d09855',17:'#57cd78',19:'#56ddce',20:'#a572f0',22:'#f7cd36',23:'#ffab58',24:'#f87ce0',25:'#479cff',26:'#efcb90',27:'#b9e363',28:'#adb4ff',29:'#b37051'};
// 반대 피드 12칸 (사이트 CONFIG.LAYOUT 순서 그대로)과 칸 종류 색
const LAYOUT = ['same','cat','foreign','same','other','cat','same','rookie','cat','other','same','cat'];
// 칸 종류 = 카테고리가 아니라서 카테고리 색·내 피드 초록·반대 피드 하늘색과 겹치지 않게 회청색 다섯 단계 (칸 안에 이름이 적혀 있음)
const KIND = {same:['같은 관심사','#6f8cff'], cat:['사각지대 인기','#ffd166'], other:['반대 입장','#d28bff'], foreign:['해외 인기','#56d0e8'], rookie:['마이너·방금','#f1f3fa']};   // 칸 종류 다섯 색: 옅은 색이라 카테고리 15색(진한 색)과 구분. 초록은 '나'라서 안 씀
// "24:9,26:3" → [[24,9],[26,3]] (개수 큰 순)
const parseFeed = t => !t ? [] : t.split(',').map(x => x.split(':').map(Number)).sort((a, b) => b[1] - a[1]);
// 카테고리 이름은 줄이지 않는다. 좁은 자리에서는 '/' 뒤에서만 줄을 바꾼다
const wrapName = id => CATS[id].replace('/', '/<wbr>');
// 색 칸 위 글자색: 칸이 어두우면 흰색, 밝으면 검정 (WCAG 대비가 큰 쪽)
const inkOn = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); const L = .2126 * r + .7152 * g + .0722 * b; return (L + .05) / .0567 > 1.05 / (L + .05) ? '#111118' : '#ffffff'; };

function biasIndex(p) {   // 사이트 js/explore.js와 같은 식: 100 − 정규화 엔트로피(15개 카테고리)
  const sum = p.reduce((a, b) => a + b, 0);
  const H = p.filter(x => x > 0).reduce((a, x) => a - (x / sum) * Math.log(x / sum), 0);
  return Math.round(100 - (H / Math.log(p.length)) * 100);
}
// 편향 지수 예시: data-tiles = CAT_IDS 순번. 화면의 칸과 숫자를 같은 식으로 계산
document.querySelectorAll('[data-tiles]').forEach(el => {
  const t = el.dataset.tiles.split(',').map(Number), p = CAT_IDS.map((_, i) => t.filter(x => x === i).length), v = biasIndex(p);
  el.innerHTML = t.map(i => `<i style="background:${CAT_COLOR[CAT_IDS[i]]}"></i>`).join('');
  const tr = el.nextElementSibling; tr.querySelector('i').style.left = v + '%'; tr.querySelector('b').textContent = v;
});
// 피드 칸: 영상 하나 = 칸 하나, 색 = 카테고리
document.querySelectorAll('[data-feed]').forEach(el => {
  el.innerHTML = parseFeed(el.dataset.feed).flatMap(([id, n]) => Array(n).fill(`<i style="--c:${CAT_COLOR[id]}" title="${CATS[id]}"></i>`)).join('');
});
// 15칸 카테고리 판: 나온 카테고리는 색과 개수, 안 나온 카테고리는 빈 칸
document.querySelectorAll('[data-board]').forEach(el => {
  const have = parseFeed(el.dataset.board), ids = new Set(have.map(x => x[0]));
  el.innerHTML = have.map(([id, n]) => `<div style="--c:${CAT_COLOR[id]};color:${inkOn(CAT_COLOR[id])}"><b>${n}</b>${CATS[id]}</div>`).join('')
    + CAT_IDS.filter(id => !ids.has(id)).map(id => `<div class="off"><b>${have.length ? 0 : '&nbsp;'}</b>${CATS[id]}</div>`).join('');   // 예시 피드가 비어 있으면 0 대신 빈칸
});
// 캡처 미니 그림
document.querySelectorAll('[data-mini]').forEach(el => {
  el.innerHTML = el.dataset.mini.split(',').map((id, i) => `<div class="row"><i style="--c:${CAT_COLOR[id]}"></i><span style="--w:${[80, 60, 70][i]}%"></span></div>`).join('');
});
// 반대 피드 12칸
document.querySelectorAll('[data-layout]').forEach(el => { el.innerHTML = LAYOUT.map(k => `<i style="--kc:${KIND[k][1]}"></i>`).join(''); });
document.querySelectorAll('[data-slots]').forEach(el => { el.innerHTML = LAYOUT.map((k, i) => `<div style="--kc:${KIND[k][1]}"><em>${i + 1}</em>${KIND[k][0]}</div>`).join(''); });
// 범례(지도: NEON), 색 견본, 0부터 막대
document.querySelectorAll('[data-legend]').forEach(el => {
  const pal = el.hasAttribute('data-neon') ? CAT_NEON : CAT_COLOR;
  const ids = el.dataset.legend === 'all' ? CAT_IDS : el.dataset.legend.split(',');   // 그림에 나온 색은 범례에 모두 적는다
  el.innerHTML = ids.map(id => `<span><i style="--c:${pal[id]}"></i>${CATS[id]}</span>`).join('');
});
// 피드 칸 범례: 색 점 + 카테고리 이름 + 개수 (사이트 리캡 1번 카드와 같은 모양)
document.querySelectorAll('[data-legend-feed]').forEach(el => {
  el.innerHTML = parseFeed(el.dataset.legendFeed).map(([id, n]) => `<span><i style="--c:${CAT_COLOR[id]}"></i>${CATS[id]} <b>${n}</b></span>`).join('');
});
// 15칸 띠: 피드에 나온 카테고리만 색, 나머지는 빈 칸 ('all'이면 15색 모두)
document.querySelectorAll('[data-strip]').forEach(el => {
  const v = el.dataset.strip, have = v === 'all' ? new Set(CAT_IDS.map(String)) : new Set(parseFeed(v).map(x => String(x[0])));
  el.innerHTML = CAT_IDS.map(id => have.has(String(id)) ? `<i style="--c:${CAT_COLOR[id]}" title="${CATS[id]}"></i>` : '<i class="off"></i>').join('');
});
document.querySelectorAll('[data-swatches]').forEach(el => {
  el.innerHTML = CAT_IDS.map(id => `<div><i style="--c:${CAT_COLOR[id]}"></i>${wrapName(id)}</div>`).join('');
});
document.querySelectorAll('[data-bars]').forEach(el => {
  const f = parseFeed(el.dataset.bars), tot = +el.dataset.total || 56,   // 예시 피드 영상 수 (12/22 밤부터 56개)
    mx = f.length ? f[0][1] : 1;   // 비어 있으면 아무것도 안 그림
  el.innerHTML = f.map(([id, n]) => `<div><span>${CATS[id]}</span><span><em style="--c:${CAT_COLOR[id]};--w:${n / mx * 78}%"></em><b>${Math.round(n / tot * 100)}%</b></span></div>`).join('');
});
// 차트 줄 이름: 카테고리 색 점 + 이름 (사이트 리포트의 점 두 개 차트와 같은 모양)
document.querySelectorAll('[data-cat]').forEach(el => { const id = el.dataset.cat; el.innerHTML = `<i style="--c:${CAT_COLOR[id]}"></i>${CATS[id]}`; });
// 와플: 100칸 중 n칸
document.querySelectorAll('[data-waffle]').forEach(el => { const n = +el.dataset.waffle; el.innerHTML = Array.from({length: 100}, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''); });
// 차례로 떠오르기: [data-in]의 자식마다 순번
document.querySelectorAll('[data-in]').forEach(el => [...el.children].forEach((c, i) => c.style.setProperty('--i', i)));

/* ── 14기 실험 결과를 실시간으로 채우기 ──
   사이트의 shared.js(저장소·집계 규칙)를 그대로 불러 쓴다. 읽기만 하고 쓰지 않는다.
   data-live="started|done|narrow|five" 자리에 숫자가 들어가고 노란 표시가 사라진다. */
let liveOff = null, liveNo = 0;
async function live() {
  const no = ++liveNo; if (liveOff) { liveOff(); liveOff = null; }   // 코드가 바뀌면 앞의 연결은 끊는다
  const status = t => document.querySelectorAll('[data-live-status]').forEach(el => el.textContent = t);
  if (!CODE) return status('2쪽에서 QR을 띄우면 자동 집계');
  const code = CODE;
  status(`코드 ${CODE} 연결 중`);
  try {
    const S = await shared(), db = sessStore ||= await S.openStore();
    if (no !== liveNo) return;
    liveOff = db.watch(code, raw => {
      if (no !== liveNo) return;
      const P = S.normalizePeople(raw).filter(p => p.picks.length), D = P.filter(p => p.done);
      const v = { started: P.length, done: D.length, narrow: D.filter(p => S.isNarrowed(p.picks)).length, five: D.filter(p => S.longestRun(p.picks) >= 5).length };
      document.querySelectorAll('[data-live]').forEach(el => { el.textContent = v[el.dataset.live]; el.classList.toggle('filled', !!P.length); });
      status(P.length ? `코드 ${code} 실시간 집계` : `코드 ${code} 연결됨, 참가자 대기 중`);
      if (chan) chan.postMessage({ live: v });
    }, e => status(`코드 ${code} 읽기 실패: ${e.code || e.message}`));
  } catch (e) { status('연결 안 됨 (인터넷 확인)'); console.warn(e); }
}
window.deckLive = live;

/* ── 발표자 창 ── */
let t0 = null;
function renderPresenter() {
  if (!document.body.classList.contains('presenter')) return;
  const s = slides[cur], nx = slides[cur + 1];
  const goal = slides.slice(0, cur + 1).reduce((a, x) => a + (+x.dataset.sec || 0), 0);
  const el = t0 ? Math.floor((Date.now() - t0) / 1000) : 0;
  const mm = x => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
  document.getElementById('pv').innerHTML = `
    <div class="t"><span class="clock ${el > goal ? 'late' : ''}">${mm(el)}</span>
      <span>이 장을 끝낼 목표 ${mm(goal)} (이 장 ${s.dataset.sec}초)</span></div>
    <p><button id="pStart">${t0 ? '시계 다시 시작' : '시계 시작'}</button><button id="pPrev">이전</button><button id="pNext">다음</button></p>
    <h1>${cur + 1}. ${s.dataset.title}</h1>
    <div class="n">${s.querySelector('.notes')?.textContent.trim() || '(노트 없음)'}</div>
    <p class="nx">다음: ${nx ? nx.dataset.title : '끝'}</p>`;
  document.getElementById('pStart').onclick = () => { t0 = Date.now(); renderPresenter(); };
  document.getElementById('pPrev').onclick = prev;
  document.getElementById('pNext').onclick = next;
}
if (Q.has('notes')) {
  document.body.classList.add('presenter');
  const pv = document.createElement('div'); pv.id = 'pv'; document.body.append(pv);
  setInterval(renderPresenter, 1000);
}

/* ── 점검: 콘솔에서 deck.check() ── */
function check() {
  const out = slides.map(s => {
    const was = s.classList.contains('on');
    s.classList.add('on');
    const box = s.getBoundingClientRect(), k = box.width / 1920;
    let overflow = s.scrollHeight > 1081 || s.scrollWidth > 1921, fontMin = 99;
    s.querySelectorAll('*').forEach(el => {
      if (el.closest('.notes,[hidden]') || !el.getClientRects().length) return;
      const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (!hasText) return;
      const r = el.getBoundingClientRect();
      // 글자가 화면 밖이나 아래쪽 단계 표시(바닥에서 80px) 위로 넘어가면 넘침
      if (r.right > box.right - 40 * k || r.bottom > box.bottom - 80 * k) overflow = true;
      fontMin = Math.min(fontMin, Math.round(parseFloat(getComputedStyle(el).fontSize)));
    });
    if (!was) s.classList.remove('on');
    return { id: s.id, sec: +s.dataset.sec, overflow, fontMin };
  });
  console.table(out);
  console.log('합계(초):', out.reduce((a, x) => a + x.sec, 0));
  return out;
}
window.deck = { go: n => show(n - 1), next, prev, check, biasIndex };

fit();
if (!Q.has('notes')) live();
show(Math.max(0, (parseInt(location.hash.slice(1), 10) || 1) - 1), { silent: true });
