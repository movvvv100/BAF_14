'use strict';
/* ═════════════════════════════════════════════════════════════
   안전 시식 모달 · 진짜 유튜브 리턴 루프 · 초록 시청 바
   1) 피드 카드 클릭 → 인앱 안전 시식 모달(youtube-nocookie.com, 실제 유튜브 기록 X)
   2) '내 진짜 유튜브 알고리즘에 심기 ↗' 클릭 → 실제 YouTube 이동
   3) YouTube에서 돌아오는 순간(visibilitychange/focus) 머문 시간에 맞춰 실시간 반응:
      - 10초 미만 복귀: "N초 만에 돌아오셨네요" → 카드팩 제안 (+ 기록 버튼)
      - 10초 이상 복귀: 편향 지수 실시간 하락 + 유니버스 바로가기
   4) 시식/심기 완료된 카드에 유튜브 빨간 진행바를 비튼 초록 시청 바 표시
   ═════════════════════════════════════════════════════════════ */
const Taste = (() => {
  const YT_ID = /^[A-Za-z0-9_-]{11}$/;
  const TASTE_SEC = 8;       // 인앱 시식 인정 시간(초)
  const PLANT_SEC = 10;      // 진짜 유튜브 탐험 인정 시간(초)
  let modal = null, toast = null, toastT = null;
  let cur = null, opener = null, tickT = null, openedAt = 0, tasteDone = false;
  let nopeCount = 0, freshSkips = 0, nudgedFresh = false;
  let trip = null;           // { v, leftAt, prevBias, wasBlind, left }

  const state = () => (typeof STATE !== 'undefined' ? STATE : null);
  const allOpp = () => {
    const S = state(); if (!S?.sets) return [];
    const seen = new Set(), out = [];
    for (const set of S.sets) for (const v of (set || [])){
      if (!v || v.ph || !v.id || seen.has(v.id)) continue;
      seen.add(v.id); out.push(v);
    }
    return out;
  };
  const findVideo = id => allOpp().find(v => v.id === id) || null;
  const exploredEntry = id => (state()?.explored || []).find(x => x.id === id) || null;
  const exploredCats = () => new Set((state()?.explored || []).map(x => +x.cat));
  const fmtSec = s => s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60 ? (s % 60) + '초' : ''}`.trim() : `${s}초`;
  const fmtClock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  /* ───────── 1. 초록 시청 바 · 배지 동기화 ───────── */
  function markCards(){
    const S = state(); if (!S) return;
    const map = new Map((S.explored || []).map(x => [x.id, x.via || 'plant']));
    document.querySelectorAll('#grid a.card[data-id], #bridgeOut a.card[data-id], #restoreOut a.card[data-id]').forEach(card => {
      const via = map.get(card.dataset.id);
      card.classList.toggle('is-watched', !!via);
      card.classList.toggle('is-planted', via === 'plant');
      card.classList.toggle('is-tasted', via === 'taste');
      const th = card.querySelector('.thumb'); if (!th) return;
      let pill = th.querySelector('.w-pill'), bar = th.querySelector('.w-bar');
      if (!via){ pill?.remove(); bar?.remove(); return; }
      if (!pill){ pill = document.createElement('span'); pill.className = 'w-pill'; th.appendChild(pill); }
      pill.textContent = via === 'plant' ? '✓ 알고리즘에 심음' : '시식함';
      if (!bar){ bar = document.createElement('span'); bar.className = 'w-bar'; bar.innerHTML = '<i></i>'; th.appendChild(bar); }
    });
  }

  /* ───────── 2. 리턴 / 피드백 토스트 ───────── */
  function ensureToast(){
    if (toast) return toast;
    toast = document.createElement('div');
    toast.className = 'ts-toast hidden';
    toast.id = 'tasteToast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
    return toast;
  }
  function hideToast(){
    clearTimeout(toastT); toastT = null;
    if (!toast) return;
    toast.classList.remove('on');
    setTimeout(() => { if (!toast.classList.contains('on')) toast.classList.add('hidden'); }, 240);
  }
  function showToast({ tone = 'ok', title, body, actions = [], ms = 8500 }){
    const el = ensureToast();
    clearTimeout(toastT);
    el.dataset.tone = tone;
    el.innerHTML = `
      <div class="ts-tmain">
        <b>${esc(title)}</b>
        ${body ? `<p>${esc(body)}</p>` : ''}
        ${actions.length ? `<div class="ts-tacts">${actions.map((a, i) => `<button type="button" class="${a.pri ? 'pri' : ''}" data-act="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
      </div>
      <button type="button" class="ts-tx" aria-label="알림 닫기">×</button>`;
    el.querySelector('.ts-tx').onclick = hideToast;
    el.querySelectorAll('[data-act]').forEach(b => {
      b.onclick = () => { const fn = actions[+b.dataset.act]?.onClick; hideToast(); fn?.(); };
    });
    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('on'));
    if (ms > 0) toastT = setTimeout(hideToast, ms);
  }

  /* ───────── 3. 인앱 안전 시식 모달 ───────── */
  function ensureModal(){
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'ts-modal hidden';
    modal.id = 'tasteModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'tsTitle');
    modal.innerHTML = `
      <div class="ts-box">
        <div class="ts-top">
          <div class="ts-safe">
            <span class="ts-badge"><i></i>안전 시식 중</span>
            <span class="ts-safe-sub">여기선 내 실제 유튜브 알고리즘에 기록이 남지 않아요</span>
          </div>
          <div class="ts-top-r">
            <span class="ts-timer" id="tsTimer">00:00</span>
            <button type="button" class="ts-x" id="tsClose" aria-label="닫기">×</button>
          </div>
        </div>
        <div class="ts-stage" id="tsStage"></div>
        <div class="ts-body">
          <div class="ts-meta">
            <div class="ts-tags" id="tsTags"></div>
            <h2 id="tsTitle"></h2>
            <p class="ts-sub" id="tsSub"></p>
          </div>
          <div class="ts-why" id="tsWhy"></div>
          <div class="ts-nudge hidden" id="tsNudge"></div>
        </div>
        <div class="ts-foot">
          <div class="ts-foot-l">
            <button type="button" class="ts-btn" id="tsNope">도저히 못 보겠음</button>
            <button type="button" class="ts-btn" id="tsNext">다른 반대 영상 →</button>
          </div>
          <div class="ts-foot-r">
            <button type="button" class="ts-btn ts-plant" id="tsPlant">
              <span>내 진짜 유튜브 알고리즘에 심기</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>
            </button>
            <small class="ts-hint">YouTube에서 열면 실제 기록에 남아요 · 돌아오면 편향 지수에 반영돼요</small>
          </div>
        </div>
      </div>`;
    modal.addEventListener('click', e => { if (e.target === modal) close(true); });
    modal.querySelector('#tsClose').onclick = () => close(true);
    modal.querySelector('#tsNext').onclick = () => switchVideo(false);
    modal.querySelector('#tsNope').onclick = () => switchVideo(true);
    modal.querySelector('#tsPlant').onclick = () => plantCurrent();
    document.body.appendChild(modal);
    return modal;
  }

  function renderStage(v){
    const st = modal.querySelector('#tsStage');
    if (YT_ID.test(v.id)){
      const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}?autoplay=1&rel=0&modestbranding=1`;
      st.innerHTML = `<iframe src="${src}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    } else {
      st.innerHTML = `<div class="ts-mock">
        ${v.thumb ? `<img src="${esc(v.thumb)}" alt="">` : ''}
        <div class="ts-mock-ov"><b>미리보기 목업 영상</b><span>실제 유튜브 영상 ID에선 이 자리에서 바로 안전 시식이 재생돼요</span></div>
      </div>`;
    }
  }

  function renderNudge(){
    const el = modal.querySelector('#tsNudge');
    if (nopeCount < 2){ el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = `
      <span>${nopeCount}개 연속 입맛에 안 맞으시네요 😅 그냥 보면 손 안 가는 반대 영상, 카드팩으로 뽑거나 징검다리로 건너가 볼까요?</span>
      <div class="ts-nudge-btns">
        <button type="button" class="pri" data-nudge="cards">카드팩 열어보기</button>
        <button type="button" data-nudge="bridge">다리 놓기</button>
      </div>`;
    el.querySelector('[data-nudge="cards"]').onclick = () => { close(false); window.ebutuoyCardpack?.open(); };
    el.querySelector('[data-nudge="bridge"]').onclick = () => {
      close(false);
      if (typeof Tabs !== 'undefined') Tabs.show('recap', {scroll: false});
      requestAnimationFrame(() => $('s-spectrum')?.scrollIntoView({behavior: 'smooth'}));
    };
    requestAnimationFrame(() => el.scrollIntoView({block: 'nearest', behavior: 'smooth'}));
  }

  function stopTimer(){ clearInterval(tickT); tickT = null; }
  function startTimer(v){
    stopTimer();
    openedAt = Date.now();
    const existing = exploredEntry(v.id);
    tasteDone = !!existing;
    const tEl = modal.querySelector('#tsTimer');
    const paint = () => {
      const sec = Math.floor((Date.now() - openedAt) / 1000);
      if (existing?.via === 'plant'){
        tEl.textContent = '✓ 알고리즘에 심음'; tEl.classList.add('ok'); return;
      }
      if (!tasteDone && sec >= TASTE_SEC){
        tasteDone = true;
        Explore.add({id: v.id, cat: v.cat, kind: v.kind, title: v.title, via: 'taste'});
      }
      if (tasteDone){ tEl.textContent = `✓ 시식 완료 · ${fmtClock(sec)}`; tEl.classList.add('ok'); }
      else { tEl.textContent = fmtClock(sec); tEl.classList.remove('ok'); }
    };
    paint();
    tickT = setInterval(paint, 1000);
  }

  function fillModal(v){
    cur = v;
    renderStage(v);
    const kindText = (KIND[v.kind] || '') + ((v.kind === 'foreign' || v.kind === 'cat') && v.tag ? ` · ${v.tag}` : '');
    const catLabel = CATS[v.cat] ? `<span class="ts-cat" style="--c:${CAT_COLOR[v.cat]||'#888'}"><i></i>${esc(CATS[v.cat])}</span>` : '';
    modal.querySelector('#tsTags').innerHTML = `${kindText ? `<span class="ts-kind">${esc(kindText)}</span>` : ''}${catLabel}`;
    modal.querySelector('#tsTitle').textContent = v.title || '';
    const bits = [v.channel, v.views ? `조회수 ${views(v.views)}` : '', v.at ? ago(v.at) : ''].filter(Boolean);
    modal.querySelector('#tsSub').textContent = bits.join(' · ');
    const why = modal.querySelector('#tsWhy');
    if (v.reason){
      why.innerHTML = `<b>왜 내 알고리즘과 반대일까</b><p>${esc(v.reason)}</p>`;
      why.classList.remove('hidden');
    } else why.classList.add('hidden');
    const alreadyPlanted = exploredEntry(v.id)?.via === 'plant';
    modal.querySelector('#tsPlant span').textContent = alreadyPlanted ? 'YouTube에서 다시 보기' : '내 진짜 유튜브 알고리즘에 심기';
    renderNudge();
    startTimer(v);
  }

  function open(v, fromEl){
    if (!v || !state()) return;
    ensureModal();
    opener = fromEl || document.activeElement;
    hideToast();
    fillModal(v);
    modal.classList.remove('hidden');
    document.documentElement.classList.add('ts-lock');
    requestAnimationFrame(() => modal.classList.add('on'));
    modal.querySelector('#tsClose').focus({preventScroll: true});
  }

  function close(announceTaste){
    if (!modal || modal.classList.contains('hidden')) return;
    const prev = cur, tastedNow = announceTaste && prev && tasteDone && exploredEntry(prev.id)?.via === 'taste' && (Date.now() - openedAt >= TASTE_SEC * 1000);
    stopTimer();
    modal.querySelector('#tsStage').innerHTML = '';   // iframe 재생 즉시 정지
    modal.classList.remove('on');
    document.documentElement.classList.remove('ts-lock');
    setTimeout(() => { if (!modal.classList.contains('on')) modal.classList.add('hidden'); }, 200);
    cur = null;
    if (opener && opener.isConnected) opener.focus({preventScroll: true});
    opener = null;
    if (tastedNow){
      const b = Explore.bias();
      showToast({
        tone: 'ok',
        title: `안전 시식 완료 · 편향 지수 ${b}`,
        body: '마음에 들었다면 다음엔 진짜 유튜브에서 열어 내 추천 피드도 바꿔 보세요.',
        ms: 5000
      });
    }
  }

  function switchVideo(isNope){
    if (isNope) nopeCount++;
    const list = allOpp();
    if (list.length <= 1) return renderNudge();
    const idx = list.findIndex(x => x.id === cur?.id);
    // 아직 안 본 영상 우선
    const unwatched = list.filter(x => x.id !== cur?.id && !exploredEntry(x.id));
    const next = unwatched.length
      ? unwatched[Math.floor(Math.random() * unwatched.length)]
      : list[(idx + 1) % list.length];
    fillModal(next);
  }

  /* ───────── 4. 진짜 유튜브 이동 & 리턴 루프 ───────── */
  function startTrip(v){
    const S = state(); if (!S || !v?.id) return;
    const wasBlind = !S.A.catCount[v.cat] && !exploredCats().has(+v.cat);
    trip = { v, leftAt: Date.now(), prevBias: Explore.bias(), wasBlind, left: false };
  }

  function plantCurrent(){
    if (!cur) return;
    const v = cur;
    startTrip(v);
    close(false);
    const href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id);
    window.open(href, '_blank', 'noopener');
  }

  function commitPlant(t, sec){
    const v = t.v;
    Explore.add({id: v.id, cat: v.cat, kind: v.kind, title: v.title, via: 'plant', sec});
    const newBias = Explore.bias(), delta = t.prevBias - newBias;
    const blindMsg = t.wasBlind && CATS[v.cat] ? ` · 사각지대 '${CATS[v.cat]}' 첫 개척!` : '';
    const biasMsg = delta > 0 ? `편향 지수 ${t.prevBias} → ${newBias} (−${delta})`
      : delta < 0 ? `편향 지수 ${t.prevBias} → ${newBias} (+${-delta} · 이미 자주 보던 카테고리예요)`
      : `편향 지수 ${newBias} 유지 (새 카테고리를 열면 내려가요)`;
    showToast({
      tone: 'plant',
      title: `유튜브에서 ${fmtSec(sec)} 탐험 완료 · 알고리즘에 심었어요`,
      body: `${biasMsg}${blindMsg}`,
      actions: [{
        label: '유니버스에서 빛의 길 보기',
        pri: true,
        onClick: () => {
          if (typeof Tabs !== 'undefined') Tabs.show('explore', {scroll: false});
          requestAnimationFrame(() => $('s-universe')?.scrollIntoView({behavior: 'smooth'}));
        }
      }],
      ms: 9000
    });
  }

  function onLeave(){ if (trip) trip.left = true; }
  function onReturn(){
    if (!trip || document.hidden) return;
    const elapsed = Date.now() - trip.leftAt;
    if (!trip.left && elapsed < 2500) return;   // 팝업 차단 등으로 탭을 안 떠난 즉시 이벤트 방지
    if (elapsed < 1200) return;
    const t = trip; trip = null;
    const sec = Math.max(1, Math.round(elapsed / 1000));
    if (sec < PLANT_SEC){
      showToast({
        tone: 'bounce',
        title: `${sec}초 만에 돌아오셨네요 😅`,
        body: '역시 내 취향과 반대라 손이 안 가죠? 카드팩으로 뽑아보면 의외로 끝까지 보게 돼요.',
        actions: [
          { label: '팩 하나 까보기', pri: true, onClick: () => window.ebutuoyCardpack?.open() },
          { label: '그래도 심은 걸로 기록', onClick: () => commitPlant(t, sec) }
        ],
        ms: 10000
      });
    } else {
      commitPlant(t, sec);
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) onLeave(); else onReturn(); });
  addEventListener('blur', onLeave);
  addEventListener('focus', onReturn);
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')){ e.preventDefault(); close(true); }
  });

  /* ───────── 외부 연동 ───────── */
  function videoFromCard(card){
    const hit = findVideo(card.dataset.id);
    if (hit) return hit;
    return {
      id: card.dataset.id,
      cat: +card.dataset.cat || 22,
      kind: card.dataset.kind || 'same',
      title: card.dataset.title || card.querySelector('.title, p')?.textContent?.trim() || '',
      channel: (card.querySelector('.sub')?.textContent || '').split(' · ')[0] || '',
      thumb: card.querySelector('img')?.src || '',
      reason: card.querySelector('.why span')?.textContent?.trim() || ''
    };
  }
  function intercept(e, card){
    // 반대 피드(#grid), 다리 놓기(#bridgeOut), 7일 루틴(#restoreOut) 카드를 안전 시식 모달로 가로챈다
    if (!card.closest('#grid, #bridgeOut, #restoreOut')) return false;
    const v = videoFromCard(card);
    if (!v || !v.id) return false;
    // Ctrl/Cmd/Shift/중클릭으로 새 탭을 직접 연 경우 → 바로 리턴 루프만 걸고 기본 동작 허용
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1){
      startTrip(v);
      return true;
    }
    e.preventDefault();
    open(v, card);
    return true;
  }

  function onFreshSkip(){
    freshSkips++;
    if (nudgedFresh || freshSkips < 3) return;
    if ((state()?.explored || []).length > 0) return;
    nudgedFresh = true;
    showToast({
      tone: 'bounce',
      title: '마음에 드는 반대 영상이 없나요?',
      body: '그냥 리스트로 보면 손이 안 가요. 카드팩으로 랜덤 뽑기해 보면 의외로 눌러보게 돼요.',
      actions: [{ label: '카드팩 하나 까보기', pri: true, onClick: () => window.ebutuoyCardpack?.open() }],
      ms: 8500
    });
  }

  addEventListener('ebutuoy:render', () => { nopeCount = 0; freshSkips = 0; nudgedFresh = false; trip = null; hideToast(); markCards(); });
  addEventListener('ebutuoy:reset', () => { trip = null; close(false); hideToast(); });
  addEventListener('ebutuoy:explore', markCards);

  function plant(v){
    if (!v?.id) return;
    startTrip(v);
    close(false);
    window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(v.id), '_blank', 'noopener');
  }

  const api = { intercept, open, close, plant, startTrip, findVideo, markCards, onFreshSkip };
  window.Taste = api;
  return api;
})();
