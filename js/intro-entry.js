'use strict';
/* ═════════════════════════════════════════════════════════════
   도입부 체험(intro/) 입구 — 업로드 화면 맨 위 블록만 다룹니다.
   - 처음 온 사람: [도입부 체험하기] → intro/, [바로 분석하기] → 블록을 접고 업로드 칸에 포커스
   - 체험을 마친 사람(localStorage 'ebutuoy.intro'): 결과 한 줄 + 다시 하기
   - #upload로 도착(체험 끝·건너뛰기): 업로드 칸에 바로 포커스 (부드러운 스크롤 없이)
   - ?nointro: 블록 숨김, ?intro=1: 저장된 결과와 관계없이 입구를 보여 줌(발표 녹화용)
   분석 흐름·API에는 관여하지 않습니다. app.js의 $·store를 그대로 씁니다.
   ═════════════════════════════════════════════════════════════ */
(() => {
  const box = $('introEntry'); if (!box) return;
  const qs = new URLSearchParams(location.search);
  const arrived = location.hash === '#upload';
  if (qs.has('nointro')) {
    box.remove();
    $('linkIntro')?.remove();
    $('navIntroSide')?.remove();
    return;
  }

  let rec = null;
  try { rec = JSON.parse(store.get('intro') || 'null'); } catch {}
  const done = rec && !rec.skipped && Array.isArray(rec.picks) && rec.picks.length;

  const focusDrop = () => $('drop').focus({preventScroll: true});
  function collapse(){ box.classList.add('hidden'); window.scrollTo({top: 0, behavior: 'instant'}); focusDrop(); }

  if (done && !qs.has('intro')) {
    const n = rec.picks.length, sum = $('introSum');
    const m = Math.round(+rec.minutes || 0), t = m >= 60 ? `${Math.floor(m/60)}시간 ${m%60}분` : `${m}분`;
    sum.innerHTML = `도입부 체험에서 다음 영상 ${n-1}번 중 <b>${+rec.same || 0}번</b> 같은 주제를 골랐어요 · 주제 ${+rec.topics || 0}개${m ? ' · ' + t : ''}`
      + ` <a href="intro/">다시 하기</a>`;
    sum.classList.remove('hidden'); box.querySelector('.ie-ask').classList.add('hidden'); box.classList.add('slim');
    box.classList.remove('hidden');
  } else if (qs.has('intro')) {
    box.classList.remove('hidden');
  }
  $('introSkip').onclick = collapse;

  if (arrived) {
    $('viewUpload').classList.add('ie-arrive');
    addEventListener('load', focusDrop, {once: true});
    focusDrop();
  }
})();
