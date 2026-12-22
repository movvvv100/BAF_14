'use strict';
/* ═════════════════════════════════════════════════════════════
   YouTube 정답지 네이티브 UI 확장 (js/yt-ui.js)
   1) 검색창(#q): 유튜브 자동완성 드롭다운 → '내 알고리즘이 숨긴 반대 검색어' 추천
   2) 알림 벨(.icon-btn.bell): 유튜브 알림 센터 팝오버 → 사각지대·신인 영상·카드팩 알림
   3) 피드 카드 3점 케밥(.more ⋮): 유튜브 컨텍스트 메뉴 + '관심 없음(도저히 못 보겠음)' 인플레이스 교체 & 실행 취소
   4) 분석 전 모달(#ask): OS <select> 대신 유튜브 칩·MBTI 토글 + 실시간 익명 채널 핸들 미리보기
   ═════════════════════════════════════════════════════════════ */
(() => {
  const getState = () => (typeof STATE !== 'undefined' ? STATE : null);

  /* ───────── 공통: 유튜브 하단 스낵바 ───────── */
  let snack = null, snackT = 0;
  function showSnack(msg){
    if (!snack){
      snack = document.createElement('div');
      snack.className = 'yt-snack hidden';
      snack.setAttribute('role', 'status');
      snack.setAttribute('aria-live', 'polite');
      document.body.appendChild(snack);
    }
    clearTimeout(snackT);
    snack.textContent = msg;
    snack.classList.remove('hidden');
    requestAnimationFrame(() => snack.classList.add('on'));
    snackT = setTimeout(() => {
      snack.classList.remove('on');
      setTimeout(() => { if (!snack.classList.contains('on')) snack.classList.add('hidden'); }, 200);
    }, 2800);
  }

  /* ───────── 팝오버 상호 배타 닫기 ───────── */
  const closers = new Set();
  function closeAllExcept(keep){
    closers.forEach(fn => { if (fn !== keep) fn(); });
    if (keep){ $('vwMenu')?.classList.add('hidden'); $('vwPickBtn')?.setAttribute('aria-expanded', 'false'); }
  }

  /* ═══════════════════════════════════════════════════════════
     1. 유튜브 검색창 자동완성 (반대 알고리즘 검색어 추천)
     ═══════════════════════════════════════════════════════════ */
  function initSearch(){
    const form = $('searchForm'), input = $('q'), mic = $('btnMic');
    if (!form || !input) return;
    form.style.position = 'relative';

    // 입력 지우기(×) 버튼
    const clr = document.createElement('button');
    clr.type = 'button';
    clr.className = 'yt-qclear hidden';
    clr.setAttribute('aria-label', '검색어 지우기');
    clr.innerHTML = '<svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    input.after(clr);

    const box = document.createElement('div');
    box.className = 'yt-sugg hidden';
    box.id = 'ytSugg';
    box.setAttribute('role', 'listbox');
    box.setAttribute('aria-label', '반대 알고리즘 추천 검색어');
    form.appendChild(box);

    let items = [], active = -1;
    const close = () => { box.classList.add('hidden'); active = -1; };
    closers.add(close);

    function suggestions(q){
      const S = getState();
      const A = S?.A || (typeof SAMPLE !== 'undefined' ? SAMPLE : null);
      const P = A?.plan || {};
      const out = [], seen = new Set();
      const push = (text, tag) => {
        const t = String(text || '').trim();
        if (!t || seen.has(t.toLowerCase())) return;
        seen.add(t.toLowerCase());
        out.push({ text: t, tag });
      };
      (P.otherPerspective || []).forEach(x => push(x.q, '다른 관점'));
      (P.sameDifferent || []).forEach(x => push(x.q, '같은 관심사 · 다른 결'));
      if (P.rookie?.q) push(P.rookie.q, '신인 영상');
      if (A?.catCount){
        CAT_IDS.filter(id => !(A.catCount[id] > 0)).slice(0, 4).forEach(id => {
          const kw = (typeof CAT_Q !== 'undefined' && CAT_Q[id]) || (typeof STEREO !== 'undefined' && STEREO.search?.[CAT_IDS.indexOf(id)]) || `${CATS[id]} 다큐`;
          push(kw, `사각지대 · ${CATS[id]}`);
        });
      }
      (A?.unknownWorlds || []).forEach(w => push(w.topic || w.q, '모르는 세계'));
      const needle = String(q || '').trim().toLowerCase();
      const filtered = needle ? out.filter(x => x.text.toLowerCase().includes(needle) || (x.tag || '').toLowerCase().includes(needle)) : out;
      const list = (filtered.length ? filtered : out).slice(0, 8);
      if (needle && !list.some(x => x.text.toLowerCase() === needle)){
        list.unshift({ text: q.trim(), tag: 'YouTube에서 검색' });
      }
      return list.slice(0, 8);
    }

    function render(){
      clr.classList.toggle('hidden', !input.value.length);
      items = suggestions(input.value);
      if (!items.length){ close(); return; }
      const head = getState() ? '내 알고리즘 밖 추천 검색어' : '예시 반대 알고리즘 검색어';
      box.innerHTML = `<div class="yt-sugg-h"><span>↺ ${esc(head)}</span><small>YouTube에서 열림</small></div>` +
        items.map((it, i) => `<button type="button" class="yt-sugg-row${i === active ? ' on' : ''}" role="option" aria-selected="${i === active}" data-i="${i}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>
          <span class="yt-sugg-q">${esc(it.text)}</span>
          ${it.tag ? `<em class="yt-sugg-tag">${esc(it.tag)}</em>` : ''}
        </button>`).join('');
    }
    function open(){
      closeAllExcept(close);
      active = -1;
      render();
      if (items.length) box.classList.remove('hidden');
    }
    function pick(idx){
      const it = items[idx]; if (!it) return;
      input.value = it.text;
      clr.classList.toggle('hidden', !input.value.length);
      close();
      window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(it.text), '_blank', 'noopener');
    }

    input.addEventListener('focus', open);
    input.addEventListener('click', open);
    input.addEventListener('input', () => { active = -1; render(); box.classList.remove('hidden'); });
    input.addEventListener('keydown', e => {
      if (box.classList.contains('hidden')) return;
      if (e.key === 'ArrowDown'){ e.preventDefault(); active = (active + 1) % items.length; render(); }
      else if (e.key === 'ArrowUp'){ e.preventDefault(); active = (active - 1 + items.length) % items.length; render(); }
      else if (e.key === 'Escape'){ e.preventDefault(); close(); }
      else if (e.key === 'Enter' && active >= 0){ e.preventDefault(); pick(active); }
    });
    clr.addEventListener('click', () => { input.value = ''; clr.classList.add('hidden'); input.focus(); open(); });
    box.addEventListener('mousedown', e => e.preventDefault()); // blur 전에 클릭 처리
    box.addEventListener('click', e => {
      const row = e.target.closest?.('.yt-sugg-row'); if (!row) return;
      pick(+row.dataset.i);
    });
    if (mic){
      // 기존 핸들러 이후 드롭다운도 함께 열어 어떤 반대 검색어인지 맥락을 보여줌
      mic.addEventListener('click', () => {
        setTimeout(() => {
          clr.classList.toggle('hidden', !input.value.length);
          open();
          showSnack(`반대 검색어 추천: '${input.value}'`);
        }, 0);
      });
    }
  }

  /* ═══════════════════════════════════════════════════════════
     2. 유튜브 알림 벨 센터 (.icon-btn.bell)
     ═══════════════════════════════════════════════════════════ */
  function initBell(){
    const bell = document.querySelector('.icon-btn.bell');
    if (!bell) return;
    bell.removeAttribute('title');
    bell.setAttribute('aria-haspopup', 'dialog');
    bell.setAttribute('aria-expanded', 'false');

    const dot = document.createElement('span');
    dot.className = 'yt-bell-dot hidden';
    dot.id = 'ytBellDot';
    bell.appendChild(dot);

    const pop = document.createElement('div');
    pop.className = 'yt-notif hidden';
    pop.id = 'ytNotif';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', '알림');
    document.body.appendChild(pop);

    let seenKey = '';
    const stateKey = S => S ? (S.viewing ? 'v:' + S.viewing.id : String(S.at || 'sample')) : '';

    const close = () => {
      if (pop.classList.contains('hidden')) return;
      pop.classList.add('hidden');
      bell.setAttribute('aria-expanded', 'false');
    };
    closers.add(close);

    function syncDot(){
      const S = getState(), k = stateKey(S);
      dot.classList.toggle('hidden', !S || seenKey === k);
    }

    function pickByKind(S, kind){
      for (const set of (S?.sets || [])){
        const hit = (set || []).find(v => v && !v.ph && v.kind === kind);
        if (hit) return hit;
      }
      return (S?.sets || []).flat().find(v => v && !v.ph) || null;
    }

    function render(){
      const S = getState();
      if (!S){
        pop.innerHTML = `
          <div class="yt-nh"><b>알림</b><span>뒤집힌 유튜브</span></div>
          <div class="yt-nempty">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>
            <b>아직 도착한 반대 알림이 없어요</b>
            <p>내 유튜브 홈을 분석하면 알고리즘이 그동안 감춰 둔 사각지대 영상 알림이 여기에 도착해요.</p>
          </div>`;
        return;
      }
      const vCat = pickByKind(S, 'cat'), vOther = pickByKind(S, 'other'), vRookie = pickByKind(S, 'rookie');
      const rows = [];
      if (vCat) rows.push({
        type: 'video', v: vCat, ava: (CATS[vCat.cat] || '사')[0], bg: CAT_COLOR[vCat.cat] || '#2fb344',
        title: `내 피드에 없던 '${CATS[vCat.cat] || '사각지대'}' 인기 영상이 도착했어요`,
        sub: `${vCat.title}`, meta: `${vCat.channel} · 안전 시식 가능`
      });
      if (vOther && vOther.id !== vCat?.id) rows.push({
        type: 'video', v: vOther, ava: '관', bg: '#3987e5',
        title: `다른 시청층이 보는 정반대 시선의 영상이에요`,
        sub: `${vOther.title}`, meta: `${vOther.channel} · 다른 관점`
      });
      if (vRookie && vRookie.id !== vCat?.id && vRookie.id !== vOther?.id) rows.push({
        type: 'video', v: vRookie, ava: '신', bg: '#d95926',
        title: `추천 알고리즘이 아직 밀어주지 않은 신인 영상`,
        sub: `${vRookie.title}`, meta: `조회수 ${views(vRookie.views)} · ${vRookie.channel}`
      });
      rows.push({
        type: 'cards', ava: '팩', bg: '#7a4aba',
        title: S.viewing ? `${S.viewing.label}의 반대 카드 도감 구경하기` : '알고리즘 밖 카드팩으로 가볍게 뽑아보세요',
        sub: '그냥 보면 손 안 가는 반대 영상을 희귀도 카드로 모아볼 수 있어요',
        meta: '내 컬렉션 · 60장 도감'
      });

      pop.innerHTML = `
        <div class="yt-nh"><b>알림</b><span>알고리즘이 숨긴 소식</span></div>
        <div class="yt-nlist">
          ${rows.map((r, i) => `<button type="button" class="yt-nrow" data-idx="${i}">
            <span class="yt-nava" style="background:${r.bg}">${esc(r.ava)}</span>
            <span class="yt-ntxt">
              <b>${esc(r.title)}</b>
              <span>${esc(r.sub)}</span>
              <small>${esc(r.meta)}</small>
            </span>
            ${r.v?.thumb ? `<img class="yt-nthumb" src="${esc(r.v.thumb)}" alt="">` : `<span class="yt-nchip">열기</span>`}
          </button>`).join('')}
        </div>`;

      pop.querySelectorAll('.yt-nrow').forEach(btn => {
        btn.onclick = () => {
          const r = rows[+btn.dataset.idx];
          close();
          if (r?.type === 'video' && r.v && typeof Taste !== 'undefined') Taste.open(r.v, bell);
          else if (r?.type === 'cards') window.ebutuoyCardpack?.open();
        };
      });
    }

    function place(){
      const r = bell.getBoundingClientRect();
      const pw = Math.min(380, innerWidth - 24);
      pop.style.left = Math.max(12, Math.min(innerWidth - pw - 12, r.right - pw)) + 'px';
      pop.style.top = (r.bottom + 8) + 'px';
    }

    bell.addEventListener('click', e => {
      e.stopPropagation();
      if (!pop.classList.contains('hidden')){ close(); return; }
      closeAllExcept(close);
      const S = getState();
      if (S){ seenKey = stateKey(S); syncDot(); }
      render();
      pop.classList.remove('hidden');
      bell.setAttribute('aria-expanded', 'true');
      place();
    });
    addEventListener('resize', () => { if (!pop.classList.contains('hidden')) place(); });
    addEventListener('ebutuoy:render', syncDot);
    addEventListener('ebutuoy:reset', () => { close(); syncDot(); });
    syncDot();
  }

  /* ═══════════════════════════════════════════════════════════
     3. 피드 카드 3점 케밥(⋮) 컨텍스트 메뉴 & 유튜브 '관심 없음' 인플레이스 교체
     ═══════════════════════════════════════════════════════════ */
  function initCardMenu(){
    const menu = document.createElement('div');
    menu.className = 'yt-cmenu hidden';
    menu.id = 'ytCardMenu';
    menu.setAttribute('role', 'menu');
    document.body.appendChild(menu);

    let targetCard = null, targetVideo = null;
    const close = () => {
      if (menu.classList.contains('hidden')) return;
      menu.classList.add('hidden');
      targetCard?.classList.remove('menu-open');
      targetCard = null; targetVideo = null;
    };
    closers.add(close);

    function findReplacement(excludeIds){
      const S = getState(); if (!S?.sets) return null;
      for (const set of S.sets){
        for (const v of (set || [])){
          if (!v || v.ph || !v.id || excludeIds.has(v.id)) continue;
          if (typeof feedKind !== 'undefined' && feedKind !== 'all' && v.kind !== feedKind) continue;
          return v;
        }
      }
      for (const set of S.sets){
        for (const v of (set || [])){
          if (v && !v.ph && v.id && !excludeIds.has(v.id)) return v;
        }
      }
      return null;
    }

    function dismissCard(card, v){
      if (!card || !v) return;
      const savedHTML = card.outerHTML;
      const box = document.createElement('div');
      box.className = 'card yt-dismissed';
      box.innerHTML = `
        <div class="yt-dis-in">
          <b>동영상을 치웠어요</b>
          <p>내 알고리즘과 정반대라 손이 잘 안 갈 수 있어요.</p>
          <div class="yt-dis-btns">
            <button type="button" data-act="undo">실행 취소</button>
            <button type="button" class="pri" data-act="swap">다른 반대 영상 채우기</button>
            <button type="button" data-act="pack">카드팩 뽑기</button>
          </div>
        </div>`;
      card.replaceWith(box);

      box.addEventListener('click', e => {
        const act = e.target.closest?.('button[data-act]')?.dataset.act;
        if (!act) return;
        if (act === 'undo'){
          const wrap = document.createElement('div');
          wrap.innerHTML = savedHTML;
          const restored = wrap.firstElementChild;
          box.replaceWith(restored);
          if (typeof Taste !== 'undefined') Taste.markCards();
        } else if (act === 'swap'){
          const onGrid = new Set([...document.querySelectorAll('#grid a.card[data-id]')].map(el => el.dataset.id));
          onGrid.add(v.id);
          const next = findReplacement(onGrid);
          if (!next || typeof cardHTML !== 'function'){ showSnack('교체할 다른 반대 영상이 더 없어요'); return; }
          const wrap = document.createElement('div');
          wrap.innerHTML = cardHTML(next);
          const freshCard = wrap.firstElementChild;
          freshCard.classList.add('enter');
          box.replaceWith(freshCard);
          if (typeof Taste !== 'undefined') Taste.markCards();
          showSnack('새로운 반대 영상으로 채웠어요');
        } else if (act === 'pack'){
          window.ebutuoyCardpack?.open();
        }
      });
    }

    function openFor(moreEl, card, v){
      closeAllExcept(close);
      targetCard = card; targetVideo = v;
      card.classList.add('menu-open');
      menu.innerHTML = `
        <button type="button" role="menuitem" data-m="taste">
          <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          <span>안전 시식하기 <small>기록 안 남음</small></span>
        </button>
        <button type="button" role="menuitem" data-m="plant">
          <svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>
          <span>내 진짜 유튜브에 심기</span>
        </button>
        <hr>
        <button type="button" role="menuitem" data-m="dismiss">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/></svg>
          <span>도저히 못 보겠음 <small>피드에서 치우기</small></span>
        </button>
        <button type="button" role="menuitem" data-m="copy">
          <svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.8"/><path d="M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 0 0 7.1 7.1L13 19.2"/></svg>
          <span>동영상 링크 복사</span>
        </button>`;
      menu.classList.remove('hidden');
      const r = moreEl.getBoundingClientRect();
      const mw = 238, mh = menu.offsetHeight || 184;
      const left = Math.max(12, Math.min(innerWidth - mw - 12, r.right - mw));
      const top = (innerHeight - r.bottom >= mh + 12) ? r.bottom + 6 : Math.max(12, r.top - mh - 6);
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
    }

    menu.addEventListener('click', async e => {
      const act = e.target.closest?.('button[data-m]')?.dataset.m;
      if (!act) return;
      const c = targetCard, v = targetVideo;
      close();
      if (!v) return;
      if (act === 'taste') Taste?.open(v, c);
      else if (act === 'plant') Taste?.plant(v);
      else if (act === 'dismiss') dismissCard(c, v);
      else if (act === 'copy'){
        const url = `https://youtu.be/${v.id}`;
        try { await navigator.clipboard.writeText(url); showSnack('클립보드에 동영상 링크가 복사되었어요'); }
        catch { showSnack(url); }
      }
    });

    // 캡처 단계에서 가로채 카드 전체 클릭(Taste 모달)보다 먼저 처리
    document.addEventListener('click', e => {
      const more = e.target.closest?.('#grid a.card[data-id] .more');
      if (!more) return;
      const card = more.closest('a.card[data-id]');
      const v = typeof Taste !== 'undefined' ? Taste.findVideo?.(card?.dataset.id) : null;
      if (!card || !v) return;
      e.preventDefault();
      e.stopPropagation();
      if (targetCard === card && !menu.classList.contains('hidden')){ close(); return; }
      openFor(more, card, v);
    }, true);

    addEventListener('scroll', close, { passive: true });
    addEventListener('resize', close);
  }

  /* ═══════════════════════════════════════════════════════════
     4. 분석 전 모달 (#ask): 데스크톱에서도 유튜브 칩·MBTI 토글 + 익명 채널 핸들 미리보기
     ═══════════════════════════════════════════════════════════ */
  function initAskPreview(){
    const ask = $('ask'); if (!ask) return;
    const shareBox = ask.querySelector('.ask-share');
    if (shareBox && !$('askChPrev')){
      const pv = document.createElement('div');
      pv.className = 'ask-chprev';
      pv.id = 'askChPrev';
      pv.innerHTML = `
        <span class="ask-chava" id="askChAva">익</span>
        <div class="ask-chtxt">
          <b id="askChName">익명 채널 미리보기</b>
          <span id="askChHandle">@익명_채널 · 나이대·성별·MBTI를 골라 보세요</span>
        </div>
        <button type="button" class="ask-mbti-clr hidden" id="askMbtiClr">MBTI 초기화</button>`;
      shareBox.before(pv);
    }

    function syncPreview(){
      const age = $('askAge')?.value || '';
      const gen = $('askGender')?.value || '선택 안 함';
      const mbti = $('askMbti')?.value || '';
      const parts = [age, gen !== '선택 안 함' ? gen : '', mbti].filter(Boolean);
      const name = parts.length ? parts.join(' · ') : '익명 참여자';
      const handle = '@' + ([age.replace(' 이상', '+'), gen !== '선택 안 함' ? gen : '', mbti || '채널'].filter(Boolean).join('_') || '익명_채널');
      if ($('askChName')) $('askChName').textContent = name;
      if ($('askChHandle')) $('askChHandle').textContent = `${handle} · 모두의 채널 선반에 이 이름으로 표시돼요`;
      if ($('askChAva')) $('askChAva').textContent = mbti ? mbti.slice(0, 2) : (age ? age.replace(/대.*/, '') : '익');
      $('askMbtiClr')?.classList.toggle('hidden', !mbti && !document.querySelector('.m-mbti')?.dataset.partial?.replace(/_/g, ''));
    }

    $('askMbtiClr')?.addEventListener('click', () => {
      const mbti = $('askMbti'), m = document.querySelector('.m-mbti');
      if (mbti){ mbti.value = ''; mbti.dispatchEvent(new Event('change')); }
      if (m){ m.dataset.partial = '____'; m.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false')); }
      syncPreview();
    });

    ['askAge', 'askGender', 'askMbti'].forEach(id => $(id)?.addEventListener('change', syncPreview));
    new MutationObserver(() => {
      if (!ask.classList.contains('hidden')) setTimeout(() => {
        syncPreview();
        ask.querySelector('.m-chips button')?.focus({ preventScroll: true });
      }, 0);
    }).observe(ask, { attributes: true, attributeFilter: ['class'] });
  }

  /* ───────── 전역 바깥 클릭 / ESC 닫기 ───────── */
  document.addEventListener('click', e => {
    if (e.target.closest?.('#vwPickBtn,#avatar')) closeAllExcept(null);
  }, true);
  document.addEventListener('click', e => {
    if (!e.target.closest?.('#searchForm,#ytNotif,.icon-btn.bell,#ytCardMenu,#grid .more')) closeAllExcept(null);
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAllExcept(null);
  });

  function boot(){
    initSearch();
    initBell();
    initCardMenu();
    initAskPreview();
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
  else boot();
})();
