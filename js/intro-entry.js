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
    const n = rec.picks.length;
    const m = Math.round(+rec.minutes || 0), t = m >= 60 ? `${Math.floor(m/60)}시간 ${m%60}분` : `${m}분`;
    const card = $('linkIntro'), thumb = card?.querySelector('.thumb'), sub = $('introCardSub');
    if (card && thumb) {
      card.classList.add('is-done');
      if (!thumb.querySelector('.w-pill')) {
        const pill = document.createElement('span');
        pill.className = 'w-pill';
        pill.textContent = '✓ 체험 완료';
        thumb.appendChild(pill);
      }
      if (!thumb.querySelector('.w-bar')) {
        const bar = document.createElement('span');
        bar.className = 'w-bar';
        bar.innerHTML = '<i></i>';
        thumb.appendChild(bar);
      }
      if (sub) sub.textContent = `${n - 1}번 중 ${+rec.same || 0}번 같은 주제 · 주제 ${+rec.topics || 0}개${m ? ' · ' + t : ''} · 다시 하기`;
    }
    box.classList.add('hidden');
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
