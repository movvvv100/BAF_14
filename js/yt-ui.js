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
      (P.otherPerspective || []).forEach(x => push(x.q, '반대 입장'));
      (P.sameDifferent || []).forEach(x => push(x.q, '같은 관심사 · 다른 결'));
      if (P.rookie?.q) push(P.rookie.q, '마이너 · 방금 올라옴');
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
        type: 'video', v: vOther, ava: '입', bg: '#3987e5',
        title: `평소와 정반대 입장의 영상이 도착했어요`,
        sub: `${vOther.title}`, meta: `${vOther.channel} · 반대 입장`
      });
      if (vRookie && vRookie.id !== vCat?.id && vRookie.id !== vOther?.id) rows.push({
        type: 'video', v: vRookie, ava: '마', bg: '#d95926',
        title: `추천 알고리즘이 아직 밀어주지 않은 마이너 영상`,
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

  /* ═══════════════════════════════════════════════════════════
     5. 로고 귀퉁이 접힘 · 클릭/드래그로 뜯으면 진짜 YouTube로 회귀 (#brandLogo)
     ═══════════════════════════════════════════════════════════ */
  function initLogoPeel(){
    const logo = $('brandLogo'); if (!logo) return;
    const SLANT = 28;
    const YT_URL = 'https://www.youtube.com';
    let dragging = false, startedOnFlap = false, startX = 0, startY = 0, baseP = 0, curP = 0, moved = false, suppressClick = false, torn = false;
    let unfurlTimer = null, unfurlRaf = null, navTimer = null;

    const cleanupUnfurl = () => {
      clearTimeout(unfurlTimer); unfurlTimer = null;
      clearTimeout(navTimer); navTimer = null;
      if (unfurlRaf){ cancelAnimationFrame(unfurlRaf); unfurlRaf = null; }
      $('ytUnfurl')?.remove();
      $('ytUnfurlEdge')?.remove();
    };

    const setP = p => {
      const r = logo.getBoundingClientRect();
      const w = r.width || 136, h = r.height || 30;
      const clamped = Math.max(0.11, Math.min(1, p));
      const tx = clamped * (w + SLANT);
      const bx = Math.max(0, tx - SLANT);
      const ly = Math.min(h, tx * 0.85);
      logo.style.setProperty('--tx', tx.toFixed(1) + 'px');
      logo.style.setProperty('--bx', bx.toFixed(1) + 'px');
      logo.style.setProperty('--ly', ly.toFixed(1) + 'px');
      curP = clamped;
    };
    const resetPeel = () => {
      cleanupUnfurl();
      dragging = false; torn = false; curP = 0; moved = false;
      logo.classList.remove('peel-drag', 'peel-armed', 'peel-ready', 'is-torn');
      logo.style.removeProperty('--tx'); logo.style.removeProperty('--bx'); logo.style.removeProperty('--ly');
    };

    const launchYoutubeUnfurl = startDelay => {
      cleanupUnfurl();
      const r = logo.getBoundingClientRect();
      const under = logo.querySelector('.logo-under');
      const ucs = under ? getComputedStyle(under) : null;
      const vw = innerWidth, vh = innerHeight;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const rx0 = Math.max(46, r.width * 0.54);
      const ry0 = Math.max(15, r.height * 0.62);
      const maxR = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) * 1.12;
      const sideOff = document.body.classList.contains('collapsed') || vw <= 1100;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

      const wrap = document.createElement('div');
      wrap.id = 'ytUnfurl';
      wrap.className = 'yt-unfurl';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.setProperty('--ux', cx.toFixed(1) + 'px');
      wrap.style.setProperty('--uy', cy.toFixed(1) + 'px');
      wrap.innerHTML = `
        <div class="yt-u-glow"></div>
        <div class="yt-u-prog" id="ytUProg"></div>
        <div class="yt-u-logo" id="ytULogo">
          <svg viewBox="0 0 29 20"><rect width="29" height="20" rx="5.5" fill="#ff0033"/><path d="M11 5.5v9l7.5-4.5z" fill="#fff"/></svg>
          <span>YouTube<sup>KR</sup></span>
        </div>
        <div class="yt-u-head">
          <div class="yt-u-hl">
            <span class="yt-u-ico"><svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg></span>
            <span style="width:${Math.ceil(r.width)}px;flex:none"></span>
          </div>
          <div class="yt-u-hc">
            <div class="yt-u-search"><span>검색</span><i><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></i></div>
            <span class="yt-u-mic"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></span>
          </div>
          <div class="yt-u-hr">
            <span class="yt-u-mk"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><span>만들기</span></span>
            <span class="yt-u-ico yt-u-bell"><svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></span>
            <span class="yt-u-ava">나</span>
          </div>
        </div>
        <div class="yt-u-body">
          <aside class="yt-u-side${sideOff ? ' is-off' : ''}">
            <div class="yt-u-nav on"><svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg>홈</div>
            <div class="yt-u-nav"><svg viewBox="0 0 24 24"><path d="M16.5 4.5c1.5.9 2 2.8 1.1 4.3l-1 1.7 1.3.8c1.5.9 2 2.8 1.1 4.3-.6 1-1.6 1.6-2.7 1.6-.6 0-1.1-.2-1.6-.5l-7.2-4.2c-1.5-.9-2-2.8-1.1-4.3l1-1.7-1.3-.8c-1.5-.9-2-2.8-1.1-4.3.9-1.5 2.8-2 4.3-1.1l7.2 4.2z"/><path d="M10.5 9.5v5l4.2-2.5z" fill="currentColor" stroke="none"/></svg>Shorts</div>
            <div class="yt-u-nav"><svg viewBox="0 0 24 24"><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M7 5h10M9 2h6"/><path d="M10 11.5v5l4.5-2.5z" fill="currentColor" stroke="none"/></svg>구독</div>
            <hr>
            <div class="yt-u-sh">내 페이지</div>
            ${Array.from({ length: 4 }, () => '<div class="yt-u-srow"><i></i><b></b></div>').join('')}
          </aside>
          <div class="yt-u-main">
            <div class="yt-u-chips">
              <span class="on">전체</span><span>음악</span><span>게임</span><span>실시간</span><span>믹스</span><span>뉴스</span><span>최근에 업로드된 동영상</span><span>감상한 동영상</span>
            </div>
            <div class="yt-u-grid">
              ${Array.from({ length: 9 }, () => '<div class="yt-u-card"><div class="yt-u-th"></div><div class="yt-u-meta"><i></i><div class="yt-u-lines"><b></b><s></s></div></div></div>').join('')}
            </div>
          </div>
        </div>`;

      // 뜯겨진 #brandLogo .logo-under 위치·크기에 1px 오차 없이 고정
      const uLogo = wrap.querySelector('#ytULogo');
      uLogo.style.left = r.left + 'px';
      uLogo.style.top = r.top + 'px';
      if (ucs){
        uLogo.style.padding = ucs.padding;
        uLogo.style.fontSize = ucs.fontSize;
        uLogo.style.letterSpacing = ucs.letterSpacing;
      }

      if (reduced){
        wrap.style.opacity = '0';
        wrap.style.transition = 'opacity .16s ease';
        document.body.appendChild(wrap);
        requestAnimationFrame(() => { wrap.style.opacity = '1'; });
        navTimer = setTimeout(() => { location.href = YT_URL; }, 190);
        return;
      }

      const setClip = v => { wrap.style.clipPath = v; wrap.style.webkitClipPath = v; };
      setClip(`ellipse(${rx0.toFixed(1)}px ${ry0.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`);

      // 펼쳐지는 경계선을 따라 흐르는 입체 빨강·광택 리플 SVG
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'ytUnfurlEdge';
      svg.setAttribute('class', 'yt-unfurl-edge');
      svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
      svg.setAttribute('aria-hidden', 'true');
      const mkE = (stroke, sw, op) => {
        const el = document.createElementNS(NS, 'ellipse');
        el.setAttribute('cx', cx.toFixed(1));
        el.setAttribute('cy', cy.toFixed(1));
        el.setAttribute('rx', rx0.toFixed(1));
        el.setAttribute('ry', ry0.toFixed(1));
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', stroke);
        el.setAttribute('stroke-width', String(sw));
        el.setAttribute('opacity', String(op));
        svg.appendChild(el);
        return el;
      };
      const eShadow = mkE('rgba(0,0,0,0.48)', 26, 0);
      const eWash   = mkE('rgba(255,0,51,0.22)', 44, 0);
      const eRim    = mkE('#ff0033', 4, 0);
      const eSpec   = mkE('rgba(255,255,255,0.82)', 2, 0);

      unfurlTimer = setTimeout(() => {
        document.body.appendChild(wrap);
        document.body.appendChild(svg);
        const prog = wrap.querySelector('#ytUProg');
        const body = wrap.querySelector('.yt-u-body');
        const DUR = 650;
        const t0 = performance.now();

        const step = now => {
          const t = Math.min(1, (now - t0) / DUR);
          // 뜯겨진 로고에서 또렷하게 피어나 화면 끝까지 쭉 펴지는 곡선
          const eIO = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          const eOut = 1 - Math.pow(1 - t, 2);
          const k = 0.86 * eIO + 0.14 * eOut;
          const kX = Math.pow(k, 0.9);
          const kY = Math.pow(k, 1.05);
          const rx = rx0 + (maxR - rx0) * kX;
          const ry = ry0 + (maxR - ry0) * kY;

          setClip(`ellipse(${rx.toFixed(1)}px ${ry.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`);
          if (prog) prog.style.transform = `scaleX(${(0.05 + 0.87 * k).toFixed(4)})`;
          if (body) body.style.transform = `scale(${(0.972 + 0.028 * k).toFixed(4)})`;

          const fadeIn = Math.min(1, t / 0.1);
          const fadeOut = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
          const edgeOp = fadeIn * fadeOut;

          eShadow.setAttribute('rx', (rx + 12).toFixed(1));
          eShadow.setAttribute('ry', (ry + 12).toFixed(1));
          eShadow.setAttribute('opacity', (edgeOp * 0.8).toFixed(3));

          eWash.setAttribute('rx', Math.max(2, rx - 18).toFixed(1));
          eWash.setAttribute('ry', Math.max(2, ry - 18).toFixed(1));
          eWash.setAttribute('opacity', (edgeOp * 0.92).toFixed(3));

          eRim.setAttribute('rx', rx.toFixed(1));
          eRim.setAttribute('ry', ry.toFixed(1));
          eRim.setAttribute('opacity', (edgeOp * 0.98).toFixed(3));

          eSpec.setAttribute('rx', Math.max(2, rx - 2.5).toFixed(1));
          eSpec.setAttribute('ry', Math.max(2, ry - 2.5).toFixed(1));
          eSpec.setAttribute('opacity', (edgeOp * 0.9).toFixed(3));

          if (t < 1){
            unfurlRaf = requestAnimationFrame(step);
          } else {
            unfurlRaf = null;
            setClip('none');
            if (body) body.style.transform = '';
            wrap.classList.add('settled');
            svg.remove();
            navTimer = setTimeout(() => { location.href = YT_URL; }, 30);
          }
        };
        unfurlRaf = requestAnimationFrame(step);
      }, startDelay);
    };

    const tearOff = () => {
      if (torn) return;
      const startDelay = curP >= 0.88 ? 40 : 110;
      torn = true; dragging = false; suppressClick = true;
      logo.classList.remove('peel-drag', 'peel-armed', 'peel-ready');
      logo.style.removeProperty('--tx'); logo.style.removeProperty('--bx'); logo.style.removeProperty('--ly');
      logo.classList.add('is-torn');
      launchYoutubeUnfurl(startDelay);
    };

    // 브라우저 기본 <a> 링크 드래그(URL 미리보기 뜨며 pointercancel 유발) 완전 차단
    logo.setAttribute('draggable', 'false');
    logo.addEventListener('dragstart', e => e.preventDefault());

    logo.addEventListener('pointerdown', e => {
      if (e.button !== 0 || torn) return;
      e.preventDefault();   // 네이티브 링크 드래그·텍스트 선택 차단
      const r = logo.getBoundingClientRect();
      startedOnFlap = !!e.target.closest?.('.logo-curl') || (e.clientX - r.left <= 48) || logo.classList.contains('peel-armed');
      dragging = true; moved = false; startX = e.clientX; startY = e.clientY;
      baseP = logo.classList.contains('peel-armed') ? 0.44 : 0.21;
      curP = baseP;
      try { logo.setPointerCapture(e.pointerId); } catch {}
    });

    const onMove = e => {
      if (!dragging || torn) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved){
        if (Math.hypot(dx, dy) < 6) return;
        // 글자 쪽에서 왼쪽으로 잘못 끌린 게 아니라면, 로고 어디서든 오른쪽으로 당기면 뜯기 시작
        if (!startedOnFlap && dx < 4) return;
        moved = true;
        logo.classList.add('peel-drag');
      }
      const r = logo.getBoundingClientRect();
      const delta = (dx + dy * 0.3) / Math.max(80, r.width * 0.78);
      setP(baseP + delta);
      logo.classList.toggle('peel-ready', curP >= 0.52);
    };

    const finishDrag = e => {
      if (!dragging) return;
      dragging = false;
      try { logo.releasePointerCapture(e.pointerId); } catch {}
      logo.classList.remove('peel-drag', 'peel-ready');
      if (moved){
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 160);
        if (curP >= 0.52){ tearOff(); return; }
        logo.style.removeProperty('--tx'); logo.style.removeProperty('--bx'); logo.style.removeProperty('--ly');
        logo.classList.remove('peel-armed');
        return;
      }
      // 드래그 없이 클릭만 했을 때: 오른쪽 글자는 기본 로고 동작, 접힌 모서리는 반쯤 뜯기/완전 뜯기
      if (!startedOnFlap) return;
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 160);
      if (logo.classList.contains('peel-armed')){ tearOff(); return; }
      logo.classList.add('peel-armed');
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);

    // 뜯기 동작 중에는 tabs.js의 기본 로고 클릭(피드 새로고침) 가로채기
    logo.addEventListener('click', e => {
      if (!suppressClick && !torn) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);

    document.addEventListener('click', e => {
      if (logo.classList.contains('peel-armed') && !logo.contains(e.target)) logo.classList.remove('peel-armed');
    });
    addEventListener('pageshow', resetPeel);
  }

  /* ═══════════════════════════════════════════════════════════
     6. 편향 지수 상세 통계 팝오버 (#biasPop — #sideGauge · #gauge · #navExplored)
     ═══════════════════════════════════════════════════════════ */
  let openBiasFrom = null;
  function initBiasPop(){
    const pop = $('biasPop'); if (!pop) return;
    let curAnchor = null;
    const close = () => {
      if (pop.classList.contains('hidden')) return;
      pop.classList.add('hidden');
      $('sideGauge')?.setAttribute('aria-expanded', 'false');
      $('gauge')?.setAttribute('aria-expanded', 'false');
      curAnchor = null;
    };
    closers.add(close);

    function syncExpCnt(){
      const n = getState()?.explored?.length || 0;
      if ($('navExpCnt')) $('navExpCnt').textContent = String(n);
    }

    function render(){
      const S = getState(); if (!S || typeof Explore === 'undefined') return false;
      const A = S.A, n = A.n || 1;
      const b = Explore.bias(), b0 = Explore.bias(false), delta = b0 - b;
      const verdict = b >= 60 ? '강한 쏠림' : b >= 35 ? '한쪽으로 기울어짐' : '비교적 고름';
      const ranked = CAT_IDS.map(id => ({ id, cnt: A.catCount[id] || 0, p: (A.catCount[id] || 0) / n })).sort((x, y) => y.cnt - x.cnt);
      const top3 = ranked.filter(x => x.cnt > 0).slice(0, 3);
      const missing = ranked.filter(x => !x.cnt);
      const exp = S.explored || [];
      const tasted = exp.filter(x => x.via === 'taste').length;
      const planted = exp.filter(x => x.via !== 'taste').length;
      const openedBlind = new Set(exp.filter(x => !A.catCount[+x.cat]).map(x => +x.cat)).size;

      const deltaHtml = delta > 0 ? `<span class="bp-delta">처음 ${b0}에서 −${delta}</span>`
        : delta < 0 ? `<span class="bp-delta up">처음 ${b0}에서 +${-delta}</span>`
        : exp.length ? `<span class="bp-delta eq">처음 ${b0} 유지</span>` : '';

      pop.innerHTML = `
        <div class="bp-top">
          <h3>${S.viewing ? `${esc(S.viewing.label)}의 편향 지수` : '내 편향 지수 통계'}</h3>
          <div class="bp-top-r">
            <button type="button" class="bp-src" data-bp="method">계산식·출처 ›</button>
            <button type="button" class="bp-x" aria-label="닫기"><svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </div>
        </div>
        <div class="bp-hero">
          <span class="bp-num">${b}</span>
          ${deltaHtml}
          <span class="bp-tag">${verdict}</span>
        </div>
        <div class="bp-meter"><i style="width:${Math.max(2, b)}%"></i>${delta !== 0 ? `<b style="left:${b0}%" title="처음 편향 지수 ${b0}"></b>` : ''}</div>
        <div class="bp-scale"><span>0 고루 봄</span><span>50</span><span>100 한 분야 쏠림</span></div>
        <p class="bp-note">15개 카테고리 분포를 정규화 엔트로피(100 − 100·H/ln15)로 계산했어요. 내 피드에 없던 새 카테고리를 볼 때 내려가고, 이미 많은 분야를 더 보면 올라갈 수도 있어요.</p>

        <div class="bp-sec">
          <h4><span>쏠림 원인 TOP 3</span><span>총 ${n}개 영상</span></h4>
          <div class="bp-bars">${top3.map(x => `
            <div class="bp-bar">
              <span>${esc(CATS[x.id])}</span>
              <div class="bp-tr"><i style="width:${Math.max(4, Math.round(x.p * 100))}%;background:${CAT_NEON[x.id] || 'var(--accent)'}"></i></div>
              <b>${Math.round(x.p * 100)}%</b>
            </div>`).join('')}
          </div>
        </div>

        <div class="bp-sec">
          <h4><span>한 번도 안 나온 사각지대</span><span>${missing.length} / ${CAT_IDS.length}개</span></h4>
          <div class="bp-chips">${missing.length
            ? missing.slice(0, 6).map(x => `<span>${esc(CATS[x.id])}</span>`).join('') + (missing.length > 6 ? `<span>+${missing.length - 6}개</span>` : '')
            : '<span>모든 카테고리가 한 번 이상 나왔어요</span>'}
          </div>
        </div>

        <div class="bp-sec">
          <h4><span>반대 영상 탐험 반영</span><span>총 ${exp.length}회</span></h4>
          <div class="bp-exp">
            <div><b>${tasted}</b><small>안전 시식</small></div>
            <div><b>${planted}</b><small>유튜브 심기</small></div>
            <div><b>${openedBlind}</b><small>개척한 사각지대</small></div>
          </div>
        </div>

        <div class="bp-acts">
          <button type="button" class="pri" data-bp="recap">리캡 편향 카드</button>
          <button type="button" data-bp="blind">사각지대 지도</button>
          <button type="button" data-bp="uni">유니버스 보기</button>
        </div>`;

      pop.querySelector('.bp-x').onclick = close;
      pop.querySelectorAll('[data-bp]').forEach(btn => {
        btn.onclick = () => {
          const act = btn.dataset.bp;
          close();
          document.body.classList.remove('open');
          if (act === 'recap' && typeof Tabs !== 'undefined'){
            Tabs.show('recap', { scroll: false });
            setTimeout(() => {
              const bar = document.querySelector('#recapDeck .rc-bars button[aria-label*="편향 지수"]');
              if (bar) bar.click();
              $('recapDeck')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
          } else if (act === 'blind' && typeof Tabs !== 'undefined'){
            Tabs.show('recap', { scroll: false });
            setTimeout(() => $('rBlind')?.closest('.panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
          } else if (act === 'uni' && typeof Tabs !== 'undefined'){
            Tabs.show('explore', { scroll: false });
            setTimeout(() => $('s-universe')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
          } else if (act === 'method'){
            openMethodModal?.('formula');
          }
        };
      });
      return true;
    }

    function place(anchor){
      const pw = Math.min(352, innerWidth - 24);
      const ph = pop.offsetHeight || 420;
      if (!anchor || innerWidth <= 640){
        pop.style.left = Math.max(12, Math.round((innerWidth - pw) / 2)) + 'px';
        pop.style.top = '64px';
        return;
      }
      const r = anchor.getBoundingClientRect();
      // 사이드바(#sideGauge/#navExplored)면 오른쪽에, 우하단(#gauge)이면 위쪽에 깔끔하게 배치
      if (r.left < 260){
        const left = Math.min(innerWidth - pw - 12, r.right + 12);
        const top = Math.max(64, Math.min(innerHeight - ph - 16, r.top - 40));
        pop.style.left = left + 'px';
        pop.style.top = top + 'px';
      } else {
        const left = Math.max(12, Math.min(innerWidth - pw - 12, r.right - pw));
        const top = (r.top > ph + 24) ? r.top - ph - 10 : Math.min(innerHeight - ph - 12, r.bottom + 10);
        pop.style.left = left + 'px';
        pop.style.top = Math.max(64, top) + 'px';
      }
    }

    openBiasFrom = anchor => {
      if (!pop.classList.contains('hidden') && curAnchor === anchor){ close(); return; }
      if (!render()) return;
      closeAllExcept(close);
      $('sideGauge')?.classList.remove('sg-open');
      curAnchor = anchor;
      pop.classList.remove('hidden');
      if (anchor === $('sideGauge')) anchor.setAttribute('aria-expanded', 'true');
      if (anchor === $('gauge')) anchor.setAttribute('aria-expanded', 'true');
      place(anchor);
    };

    const bindTrigger = el => {
      if (!el) return;
      el.addEventListener('click', e => {
        if (e.target.closest?.('.sg-i, .sg-pop')) return;   // 유빈님 i 설명 단추는 원래대로 유지
        e.stopPropagation();
        openBiasFrom(el);
      });
      el.addEventListener('keydown', e => {
        if (e.target.closest?.('.sg-i')) return;
        if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openBiasFrom(el); }
      });
    };
    bindTrigger($('sideGauge'));
    bindTrigger($('gauge'));
    bindTrigger($('navExplored'));

    addEventListener('resize', () => { if (curAnchor && !pop.classList.contains('hidden')) place(curAnchor); });
    addEventListener('ebutuoy:render', () => { syncExpCnt(); if (!pop.classList.contains('hidden')) render(); });
    addEventListener('ebutuoy:explore', () => { syncExpCnt(); if (!pop.classList.contains('hidden')) render(); });
    addEventListener('ebutuoy:reset', () => { close(); syncExpCnt(); });
    syncExpCnt();
  }

  /* ═══════════════════════════════════════════════════════════
     7. 내 프로필(나) 유튜브 계정 메뉴 (#meMenu — #avatar · #navMyPage)
     ═══════════════════════════════════════════════════════════ */
  function initProfileMenu(){
    const av = $('avatar'), menu = $('meMenu');
    if (!av || !menu) return;
    let curAnchor = null;

    const close = () => {
      if (menu.classList.contains('hidden')) return;
      menu.classList.add('hidden');
      curAnchor = null;
    };
    closers.add(close);

    function syncMenu(){
      const S = getState(), hasRes = !!S;
      const isLight = document.documentElement.dataset.theme === 'light';
      $('meSecResult')?.classList.toggle('hidden', !hasRes);
      $('meSecStart')?.classList.toggle('hidden', hasRes);
      $('meCopyBtn')?.classList.toggle('hidden', !hasRes || !!S?.viewing);
      $('mePngBtn')?.classList.toggle('hidden', !hasRes);
      $('btnNew')?.classList.toggle('hidden', !hasRes);
      if ($('meThemeLbl')) $('meThemeLbl').textContent = isLight ? '밝은 테마' : '어두운 테마';

      if (hasRes){
        const p = S.A?.profile || {};
        const who = [p.age, p.gender && p.gender !== '선택 안 함' ? p.gender : '', p.mbti].filter(Boolean).join(' · ');
        const handle = '@' + ([p.age?.replace(' 이상', '+'), p.gender && p.gender !== '선택 안 함' ? p.gender : '', p.mbti || '내_유튜브'].filter(Boolean).join('_') || '내_유튜브');
        if ($('meName')) $('meName').textContent = who || (S.A?.sample ? '예시 게이머 A' : '내 유튜브 채널');
        if ($('meHandle')) $('meHandle').textContent = `${handle} · 분석 영상 ${S.A?.n || 0}개`;
        if ($('meAva')) $('meAva').textContent = p.mbti ? p.mbti.slice(0, 2) : '나';
        const b = typeof Explore !== 'undefined' ? Explore.bias?.() : null;
        if ($('meBiasLink')){
          $('meBiasLink').textContent = b != null ? `내 편향 지수 ${b} · 상세 통계 보기 ›` : '편향 지수 통계 보기 ›';
          $('meBiasLink').classList.remove('hidden');
        }
        const cntTxt = document.querySelector('#navCardpack [data-cnt]')?.textContent || '';
        if ($('meCardCnt')) $('meCardCnt').textContent = cntTxt;
      } else {
        if ($('meName')) $('meName').textContent = '내 유튜브 채널';
        if ($('meHandle')) $('meHandle').textContent = '@게스트 · 캡처를 올려 분석해 보세요';
        if ($('meAva')) $('meAva').textContent = '나';
        $('meBiasLink')?.classList.add('hidden');
      }
    }

    function place(anchor){
      const mw = Math.min(308, innerWidth - 24);
      const r = anchor.getBoundingClientRect();
      if (anchor === $('navMyPage')){
        menu.style.left = Math.min(innerWidth - mw - 12, r.right + 12) + 'px';
        menu.style.top = Math.max(64, Math.min(innerHeight - (menu.offsetHeight || 360) - 16, r.top - 10)) + 'px';
      } else {
        menu.style.left = Math.max(12, Math.min(innerWidth - mw - 12, r.right - mw)) + 'px';
        menu.style.top = (r.bottom + 8) + 'px';
      }
    }

    function toggle(anchor){
      if (!menu.classList.contains('hidden') && curAnchor === anchor){ close(); return; }
      closeAllExcept(close);
      curAnchor = anchor;
      syncMenu();
      menu.classList.remove('hidden');
      place(anchor);
    }

    av.addEventListener('click', e => {
      if (document.body.classList.contains('viewing')) return;   // 다른 사람 볼 땐 viewer.js의 #vwMenu가 처리
      e.stopPropagation();
      toggle(av);
    });
    $('navMyPage')?.addEventListener('click', e => {
      e.stopPropagation();
      if (document.body.classList.contains('viewing')){ $('vwPickBtn')?.click(); return; }
      toggle($('navMyPage'));
    });

    $('meBiasLink')?.addEventListener('click', e => {
      e.stopPropagation();
      close();
      openBiasFrom?.($('sideGauge')?.offsetParent ? $('sideGauge') : ($('gauge')?.offsetParent ? $('gauge') : av));
    });

    menu.addEventListener('click', e => {
      const btn = e.target.closest?.('[data-me]');
      if (!btn){ if (e.target.closest?.('#btnNew')) close(); return; }
      const act = btn.dataset.me;
      close();
      document.body.classList.remove('open');
      if (act === 'browse' && typeof Viewer !== 'undefined') Viewer.open();
      else if (act === 'cards') (window.openCollectionHub ? window.openCollectionHub(av) : window.ebutuoyCardpack?.open());
      else if (act === 'recap' && typeof Tabs !== 'undefined') Tabs.show('recap');
      else if (act === 'replay' && typeof replay === 'function') replay();
      else if (act === 'sample' && typeof runSample === 'function') runSample();
      else if (act === 'theme'){
        const nextLight = document.documentElement.dataset.theme !== 'light';
        if (typeof setTheme === 'function') setTheme(nextLight ? 'light' : 'dark');
        else if (nextLight) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
        showSnack(nextLight ? '밝은 테마로 전환했어요' : '어두운 테마로 전환했어요');
      } else if (act === 'copy'){
        const copyBtn = $('btnCopyCode');
        if (copyBtn){ copyBtn.click(); showSnack('내 결과 코드를 클립보드에 복사했어요'); }
      } else if (act === 'png'){
        window.ebutuoyCollection?.exportPng?.();
      } else if (act === 'method'){
        openMethodModal?.('sources');
      }
    });

    addEventListener('resize', () => { if (curAnchor && !menu.classList.contains('hidden')) place(curAnchor); });
    addEventListener('ebutuoy:reset', close);
  }

  /* ═══════════════════════════════════════════════════════════
     8. 분석 방법 · 데이터 출처 및 한계 모달 (#methodModal)
     ═══════════════════════════════════════════════════════════ */
  let openMethodModal = null;
  function initMethodModal(){
    const modal = $('methodModal'); if (!modal) return;
    let curTab = 'formula', opener = null;

    const TABS = [
      { id: 'formula', label: '편향 지수 · 계산식' },
      { id: 'sources', label: '데이터 출처 · 처리' },
      { id: 'limits',  label: '해석 시 한계' }
    ];

    const PANELS = {
      formula: `
        <div class="mt-formula">
          <code>편향 지수 = 100 − 100 × H(p) ÷ ln(15)</code>
          <span>15개 유튜브 카테고리 비중 p의 정규화 섀넌 엔트로피 H(p) = −Σ pᵢ ln(pᵢ)를 0~100으로 환산합니다. 0은 15개 분야 완전 균등, 100은 한 분야 100% 편중입니다.</span>
        </div>
        <div class="mt-grid">
          <div class="mt-kpi"><b class="down">35 → 30</b><span>처음 보는 카테고리</span><small>안 보던 분야를 열면 내려감</small></div>
          <div class="mt-kpi"><b>35 → 35</b><span>조금 있던 카테고리</span><small>비중이 비슷하면 거의 유지</small></div>
          <div class="mt-kpi"><b class="up">35 → 40</b><span>이미 많은 카테고리</span><small>주력 분야를 더 보면 올라감</small></div>
        </div>
        <ul class="mt-list">
          <li><b>체험 영상 가중치: 피드 영상 3개만큼 반영 <em>민감도 검증</em></b>
            <span>샘플 피드(21개, 지수 35)에 새 카테고리 영상 1개를 넣으면 1배는 32(변화 미미), 10배는 33(역쏠림), 2~5배는 모두 30으로 동일해 중앙값인 3배를 적용했습니다.</span></li>
          <li><b>왜 12칸이 모두 다른 분야여도 지수가 0이 아닌가요? <em>카테고리 15개</em></b>
            <span>유튜브 공식 카테고리 15개 중 3개가 빠지기 때문에 12개 분야가 고르게 나와도 편향 지수는 8이 됩니다.</span></li>
        </ul>`,
      sources: `
        <ul class="mt-list">
          <li><b>1. 내 유튜브 홈 화면 캡처 <em>미저장 · 실시간 판독</em></b>
            <span>YouTube API로는 개인 추천 홈 피드를 받을 수 없어 화면 캡처를 Gemini Vision으로 판독합니다. 캡처 이미지는 분석 직후 폐기하며 서버에 저장하지 않습니다.</span></li>
          <li><b>2. 평균 시청자 <em>CJ메조미디어 설문 1,000명</em></b>
            <span>「2026 타겟 분석 리포트」의 '유튜브에서 주로 보는 콘텐츠'(15~59세, 나이·성별 10개 그룹)를 유튜브 카테고리로 바꿔 평균한 비중이에요. 체험·리캡의 모든 '몇 배' 비교와 사각지대 고르기에 같은 값을 써요. 보고서가 그룹마다 상위 5개만 공개해 여행처럼 순위 밖인 카테고리는 실제보다 낮을 수 있고, 자동차·코미디·과학기술·사회는 설문에 없어 배수를 말하지 않아요.</span></li>
          <li><b>3. 세계 콘텐츠 지도 3,716개 <em>bge-m3 3D 임베딩</em></b>
            <span>10개국 인기 영상 3,716개의 제목 임베딩을 3차원으로 투영해 내 피드 버블(반지름 7)이 전체 중 몇 %를 덮는지 계산합니다.</span></li>
          <li><b>4. 비상용 예비 풀 5,574개 <em>매일 자동 갱신</em></b>
            <span>YouTube 검색 일일 할당량(하루 약 6회 분석)이 소진돼도 멈추지 않도록 116,006개 → 26,918개 → 5,574개로 정제한 예비 풀로 자동 전환됩니다.</span></li>
          <li><b>5. 나이·성별 설문 & 익명 피드 <em>CJ메조미디어 · Firebase</em></b>
            <span>나이·성별 예상 피드는 CJ메조미디어 「2025~2026 타겟 분석 리포트」 설문(15~59세, 1~3순위)을, 실제 사람 비교는 동의한 사용자의 익명 분포를 사용합니다.</span></li>
        </ul>
        <p class="mt-note"><b>반대 피드 12칸 구성 (v2):</b> 같은 관심사 다른 것 4 · 사각지대 인기 4 · 반대 입장 2 · 해외 인기 1 · 마이너/방금 올라옴 1</p>`,
      limits: `
        <ul class="mt-list">
          <li><b>1. 캡처 시점 스냅샷 한계 <em>시간 변동성</em></b>
            <span>업로드한 순간의 홈 화면만 읽으므로 시간대·최근 검색·로그인 기기에 따라 수치가 달라질 수 있습니다.</span></li>
          <li><b>2. 15개 공식 카테고리 경계 <em>단일 분류 근사</em></b>
            <span>한 영상이 여러 성격을 가져도 유튜브 15개 카테고리 중 하나로 묶어 계산하므로 세부 결 차이는 제목·키워드 분석으로 보완합니다.</span></li>
          <li><b>3. 반대 피드 12칸 중 4칸은 같은 관심사 내부 확장 <em>진입 장벽 완화</em></b>
            <span>완전히 낯선 영상만 배치하면 거부감이 커져, 4칸은 내 관심사와 맞닿은 다른 관점/형식으로 구성했습니다.</span></li>
          <li><b>4. 예상 피드 추정치 & 소표본 주의 <em>n &lt; 30 참고용</em></b>
            <span>MBTI 예상 피드는 직접 설계한 고정관념 가중치이며, 실제 공유 인원이 30명 미만인 연령·성별 집단은 참고용으로 표시합니다.</span></li>
          <li><b>5. 안전 시식 vs 실제 유튜브 알고리즘 반영 <em>분리 설계</em></b>
            <span>앱 안 안전 시식(youtube-nocookie.com)은 실제 유튜브 시청 기록에 남지 않습니다. 실제 추천 피드를 바꾸려면 「유튜브 알고리즘에 심기」로 YouTube에서 시청해야 합니다.</span></li>
        </ul>`
    };

    const close = () => {
      if (modal.classList.contains('hidden')) return;
      modal.classList.remove('on');
      document.documentElement.classList.remove('ts-lock');
      setTimeout(() => { if (!modal.classList.contains('on')) modal.classList.add('hidden'); }, 180);
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
    };
    closers.add(close);

    function render(){
      if (!modal.querySelector('.mt-box')){
        modal.innerHTML = `
          <div class="mt-box">
            <div class="mt-head">
              <div>
                <h2 id="mtTitle">분석 방법 · 데이터 출처 및 한계</h2>
                <p>ebuTuoY가 내 피드를 계산하는 수식, 데이터 출처 5종, 해석할 때 유의할 점이에요.</p>
              </div>
              <button type="button" class="mt-x" aria-label="닫기">×</button>
            </div>
            <div class="mt-tabs" role="tablist" aria-label="방법론 항목">
              ${TABS.map(t => `<button type="button" role="tab" data-mt="${t.id}" aria-selected="${t.id === curTab}">${t.label}</button>`).join('')}
            </div>
            <div class="mt-body" role="tabpanel"></div>
          </div>`;
        modal.querySelector('.mt-box').addEventListener('click', e => e.stopPropagation());
        modal.querySelector('.mt-x').onclick = e => { e.stopPropagation(); close(); };
        modal.querySelectorAll('[data-mt]').forEach(b => {
          b.onclick = e => { e.stopPropagation(); curTab = b.dataset.mt; render(); };
        });
      }
      modal.querySelectorAll('[data-mt]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mt === curTab)));
      const body = modal.querySelector('.mt-body');
      if (body){ body.innerHTML = PANELS[curTab]; body.scrollTop = 0; }
    }

    openMethodModal = (tab = 'formula') => {
      curTab = PANELS[tab] ? tab : 'formula';
      opener = document.activeElement;
      closeAllExcept(close);
      render();
      modal.classList.remove('hidden');
      document.documentElement.classList.add('ts-lock');
      requestAnimationFrame(() => modal.classList.add('on'));
      modal.querySelector('.mt-x')?.focus({ preventScroll: true });
    };

    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    $('btnMethodSide')?.addEventListener('click', () => { document.body.classList.remove('open'); openMethodModal('sources'); });
    $('btnMethodSideNav')?.addEventListener('click', () => { document.body.classList.remove('open'); openMethodModal('sources'); });
    $('btnMethodFoot')?.addEventListener('click', () => openMethodModal('limits'));

    // 시작 화면 사이드바 보조 버튼 (캡처 올리기 · 테마 전환)
    const syncSideTheme = () => {
      const el = $('sideThemeLbl');
      if (el) el.textContent = document.documentElement.dataset.theme === 'light' ? '밝은 테마' : '어두운 테마';
    };
    $('btnUploadSide')?.addEventListener('click', () => {
      document.body.classList.remove('open');
      $('file')?.click();
    });
    $('btnThemeSide')?.addEventListener('click', () => {
      const nextLight = document.documentElement.dataset.theme !== 'light';
      if (typeof setTheme === 'function') setTheme(nextLight ? 'light' : 'dark');
      else if (nextLight) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
      syncSideTheme();
      if ($('meThemeLbl')) $('meThemeLbl').textContent = nextLight ? '밝은 테마' : '어두운 테마';
      showSnack(nextLight ? '밝은 테마로 전환했어요' : '어두운 테마로 전환했어요');
    });
    new MutationObserver(syncSideTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    syncSideTheme();
  }

  /* ═══════════════════════════════════════════════════════════
     9. 통합 「내 컬렉션」 허브 (#colHub — 카드팩·사각지대 배지·CRT 리플레이·탐험 보관함)
     ═══════════════════════════════════════════════════════════ */
  function initCollectionHub(){
    const modal = $('colHub'); if (!modal) return;
    let opener = null;

    const close = () => {
      if (modal.classList.contains('hidden')) return;
      modal.classList.remove('on');
      document.documentElement.classList.remove('ts-lock');
      setTimeout(() => { if (!modal.classList.contains('on')) modal.classList.add('hidden'); }, 180);
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
    };
    closers.add(close);

    function rr(ctx, x, y, w, h, r){
      const rad = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function'){
        ctx.roundRect(x, y, w, h, rad);
      } else {
        ctx.moveTo(x + rad, y);
        ctx.arcTo(x + w, y, x + w, y + h, rad);
        ctx.arcTo(x + w, y + h, x, y + h, rad);
        ctx.arcTo(x, y + h, x, y, rad);
        ctx.arcTo(x, y, x + w, y, rad);
      }
      ctx.closePath();
    }

    function fitText(ctx, text, maxW){
      const s = String(text || '');
      if (ctx.measureText(s).width <= maxW) return s;
      let out = s;
      while (out.length > 1 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
      return out + '…';
    }

    async function exportCollectionPng(S){
      if (!S || typeof Explore === 'undefined') return false;
      try { await document.fonts?.ready; } catch {}

      const A = S.A, n = A.n || 1, viewing = !!S.viewing;
      const b = Explore.bias(), b0 = Explore.bias(false), delta = b0 - b;
      const verdict = b >= 60 ? '강한 쏠림' : b >= 35 ? '한쪽으로 기울어짐' : '비교적 고름';
      const cp = window.ebutuoyCardpack?.counts?.() || { got: 0, total: 60 };
      const cpPct = cp.total ? Math.round(cp.got / cp.total * 100) : 0;
      const ranked = CAT_IDS.map(id => ({ id, cnt: A.catCount[id] || 0, p: (A.catCount[id] || 0) / n })).sort((x, y) => y.cnt - x.cnt);
      const top3 = ranked.filter(x => x.cnt > 0).slice(0, 3);
      const missing = ranked.filter(x => !x.cnt);
      const exp = S.explored || [];
      const expCats = new Set(exp.map(x => +x.cat));
      const tasted = exp.filter(x => x.via === 'taste').length;
      const planted = exp.filter(x => x.via !== 'taste').length;
      const openedBlind = missing.filter(x => expCats.has(x.id)).length;
      const stamps = [
        { ok: exp.length > 0,  label: '안전 시식' },
        { ok: openedBlind > 0, label: '사각지대 개척' },
        { ok: cp.got > 0,      label: '카드팩 수집' },
        { ok: planted > 0,     label: '유튜브 심기' }
      ];
      const doneStamps = stamps.filter(s => s.ok).length;

      const W = 1080, H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      const FONT = '"Pretendard Variable","Pretendard","Wanted Sans Variable","Apple SD Gothic Neo",sans-serif';
      const MONO = '"SF Mono","JetBrains Mono","Menlo",monospace';
      const now = new Date();
      const yyyy = now.getFullYear(), mm = String(now.getMonth() + 1).padStart(2, '0'), dd = String(now.getDate()).padStart(2, '0');

      // 1. CRT 배경 + 스캔라인 + 외곽 보더
      const bg = ctx.createRadialGradient(W * 0.5, H * 0.28, 60, W * 0.5, H * 0.5, H * 0.78);
      bg.addColorStop(0, '#0f1b13');
      bg.addColorStop(0.55, '#09100b');
      bg.addColorStop(1, '#060907');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(255,255,255,0.018)';
      for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

      rr(ctx, 24, 24, W - 48, H - 48, 28);
      ctx.strokeStyle = 'rgba(110,231,135,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 2. 상단 헤더 (y: 64)
      const lx = 64, ly = 64;
      rr(ctx, lx, ly + 4, 46, 32, 9);
      ctx.fillStyle = '#2fb344';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(lx + 29, ly + 13);
      ctx.lineTo(lx + 29, ly + 27);
      ctx.lineTo(lx + 17, ly + 20);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f2fff5';
      ctx.font = `800 32px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText('ebuTuoY', lx + 58, ly + 21);
      const brandW = ctx.measureText('ebuTuoY').width;
      ctx.fillStyle = '#7ee08f';
      ctx.font = `700 14px ${MONO}`;
      ctx.fillText('RK', lx + 58 + brandW + 5, ly + 11);

      const tagTxt = viewing
        ? `${yyyy}.${mm}.${dd} · ${S.viewing.label}`
        : `${yyyy}.${mm}.${dd} · 내 알고리즘 진단`;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#97b89e';
      ctx.font = `600 19px ${FONT}`;
      ctx.fillText(fitText(ctx, tagTxt, 460), W - 64, ly + 21);
      ctx.textAlign = 'left';

      // 3. 히어로 편향 지수 카드 (y: 140..440)
      const hx = 64, hy = 140, hw = W - 128, hh = 300;
      rr(ctx, hx, hy, hw, hh, 24);
      ctx.fillStyle = 'rgba(14,24,18,0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,231,135,0.26)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#7ee08f';
      ctx.font = `700 16px ${MONO}`;
      ctx.fillText('ALGORITHM BIAS INDEX', hx + 36, hy + 42);

      // 우측 상태 태그 (verdict)
      ctx.font = `700 17px ${FONT}`;
      const vW = ctx.measureText(verdict).width + 32;
      rr(ctx, hx + hw - 36 - vW, hy + 24, vW, 34, 17);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.fillStyle = '#d8f2de';
      ctx.textAlign = 'center';
      ctx.fillText(verdict, hx + hw - 36 - vW / 2, hy + 42);
      ctx.textAlign = 'left';

      // 큰 숫자
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 108px ${FONT}`;
      ctx.fillText(String(b), hx + 34, hy + 136);
      const numW = ctx.measureText(String(b)).width;
      ctx.fillStyle = '#75967c';
      ctx.font = `600 26px ${MONO}`;
      ctx.fillText('/ 100', hx + 34 + numW + 10, hy + 158);

      // 델타 배지 (Slide 24 기준 일치: 내려가면 초록 −N, 올라가면 주황 +N, 변화 없으면 유지)
      const deltaText = delta > 0 ? `${b0} → ${b} (−${delta})`
        : delta < 0 ? `${b0} → ${b} (+${-delta})`
        : `처음 ${b0} 유지`;
      const deltaBg = delta > 0 ? 'rgba(47,179,68,0.2)' : delta < 0 ? 'rgba(235,104,52,0.22)' : 'rgba(255,255,255,0.08)';
      const deltaFg = delta > 0 ? '#6ef087' : delta < 0 ? '#ff996b' : '#a7c2ad';
      ctx.font = `700 20px ${FONT}`;
      const dW = ctx.measureText(deltaText).width + 34;
      rr(ctx, hx + hw - 36 - dW, hy + 108, dW, 42, 21);
      ctx.fillStyle = deltaBg;
      ctx.fill();
      ctx.fillStyle = deltaFg;
      ctx.textAlign = 'center';
      ctx.fillText(deltaText, hx + hw - 36 - dW / 2, hy + 130);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#9db8a3';
      ctx.font = `500 20px ${FONT}`;
      ctx.fillText(`피드 ${n}편 기준 · 사각지대 ${missing.length}개 카테고리`, hx + 36, hy + 206);

      // 가로 편향 미터 바
      const mx = hx + 36, my = hy + 236, mw = hw - 72, mh = 18;
      rr(ctx, mx, my, mw, mh, 9);
      const mGrad = ctx.createLinearGradient(mx, my, mx + mw, my);
      mGrad.addColorStop(0, '#2fb344');
      mGrad.addColorStop(0.55, '#f2c94c');
      mGrad.addColorStop(1, '#ff4d4f');
      ctx.fillStyle = mGrad;
      ctx.fill();

      const markX = mx + Math.max(8, Math.min(mw - 8, (b / 100) * mw));
      ctx.beginPath();
      ctx.arc(markX, my + mh / 2, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#09100b';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = '#6f8e76';
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText('0 고루 봄', mx, my + 36);
      ctx.textAlign = 'right';
      ctx.fillText('100 한 분야 쏠림', mx + mw, my + 36);
      ctx.textAlign = 'left';

      // 4. 상위 3개 카테고리 (y: 478..710)
      const sy = 482;
      ctx.fillStyle = '#f2fff5';
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText('내 피드를 채운 상위 카테고리', 64, sy);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7ea385';
      ctx.font = `600 18px ${MONO}`;
      ctx.fillText('TOP 3 SHARE', W - 64, sy);
      ctx.textAlign = 'left';

      const barBaseY = sy + 42;
      top3.forEach((item, idx) => {
        const ry = barBaseY + idx * 62;
        const pctVal = Math.round(item.p * 100);
        const col = CAT_NEON[item.id] || '#3fd068';
        ctx.fillStyle = '#d7f0dc';
        ctx.font = `600 21px ${FONT}`;
        ctx.fillText(fitText(ctx, CATS[item.id] || String(item.id), 190), 64, ry + 18);

        const tx = 270, tw = W - 270 - 156, th = 22;
        rr(ctx, tx, ry + 7, tw, th, 11);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fill();

        const fw = Math.max(18, Math.round(tw * Math.min(1, item.p)));
        rr(ctx, tx, ry + 7, fw, th, 11);
        ctx.fillStyle = col;
        ctx.fill();

        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 23px ${MONO}`;
        ctx.fillText(`${pctVal}%`, W - 64, ry + 19);
        ctx.textAlign = 'left';
      });

      // 5. 사각지대 개척 배지 (y: 745..950)
      const by = 746;
      ctx.fillStyle = '#f2fff5';
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText('사각지대 개척 배지', 64, by);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7ee08f';
      ctx.font = `700 19px ${FONT}`;
      ctx.fillText(missing.length ? `${openedBlind} / ${missing.length}개 개척` : '모든 카테고리 보유', W - 64, by);
      ctx.textAlign = 'left';

      if (!missing.length){
        rr(ctx, 64, by + 36, W - 128, 64, 16);
        ctx.fillStyle = 'rgba(47,179,68,0.12)';
        ctx.fill();
        ctx.fillStyle = '#9cf2ab';
        ctx.font = `600 20px ${FONT}`;
        ctx.fillText('15개 카테고리가 모두 피드에 등장했어요', 92, by + 69);
      } else {
        let px = 64, py = by + 36;
        const maxRight = W - 64;
        const pills = missing.slice(0, 10);
        ctx.font = `600 19px ${FONT}`;
        for (const item of pills){
          const ok = expCats.has(item.id);
          const label = `${ok ? '✦' : '🔒'} ${CATS[item.id] || item.id}`;
          const pw = Math.ceil(ctx.measureText(label).width) + 34;
          if (px + pw > maxRight){
            px = 64; py += 56;
            if (py > by + 150) break;
          }
          rr(ctx, px, py, pw, 44, 22);
          ctx.fillStyle = ok ? 'rgba(47,179,68,0.22)' : 'rgba(255,255,255,0.05)';
          ctx.fill();
          ctx.strokeStyle = ok ? (CAT_NEON[item.id] || '#3fd068') : 'rgba(255,255,255,0.16)';
          ctx.lineWidth = ok ? 2 : 1.2;
          ctx.stroke();
          ctx.fillStyle = ok ? '#f2fff5' : '#8ea593';
          ctx.fillText(label, px + 17, py + 23);
          px += pw + 12;
        }
      }

      // 6. 하단 2열 요약 카드 (y: 985..1215)
      const cy = 985, ch = 228, gap = 24, cw = (W - 128 - gap) / 2;

      // 좌측 카드: 4단계 알고리즘 탈출 스탬프
      rr(ctx, 64, cy, cw, ch, 20);
      ctx.fillStyle = 'rgba(14,24,18,0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,231,135,0.2)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f2fff5';
      ctx.font = `700 21px ${FONT}`;
      ctx.fillText('알고리즘 탈출 스탬프', 90, cy + 38);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7ee08f';
      ctx.font = `700 19px ${MONO}`;
      ctx.fillText(`${doneStamps} / ${stamps.length}`, 64 + cw - 26, cy + 38);
      ctx.textAlign = 'left';

      stamps.forEach((st, idx) => {
        const colI = idx % 2, rowI = Math.floor(idx / 2);
        const sx = 90 + colI * ((cw - 52) / 2);
        const sty = cy + 84 + rowI * 64;
        ctx.beginPath();
        ctx.arc(sx + 15, sty + 14, 15, 0, Math.PI * 2);
        ctx.fillStyle = st.ok ? '#2fb344' : 'rgba(255,255,255,0.08)';
        ctx.fill();
        ctx.fillStyle = st.ok ? '#06200f' : '#7b9480';
        ctx.font = `800 15px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(st.ok ? '✓' : String(idx + 1), sx + 15, sty + 15);
        ctx.textAlign = 'left';
        ctx.fillStyle = st.ok ? '#eefcf0' : '#7f9984';
        ctx.font = `600 19px ${FONT}`;
        ctx.fillText(st.label, sx + 40, sty + 15);
      });

      // 우측 카드: 카드팩 진행률 & 탐험 기록
      const rx = 64 + cw + gap;
      rr(ctx, rx, cy, cw, ch, 20);
      ctx.fillStyle = 'rgba(14,24,18,0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,231,135,0.2)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f2fff5';
      ctx.font = `700 21px ${FONT}`;
      ctx.fillText('알고리즘 밖 카드팩', rx + 26, cy + 38);

      ctx.fillStyle = '#5ce674';
      ctx.font = `800 46px ${MONO}`;
      ctx.fillText(`${cp.got}`, rx + 26, cy + 100);
      const gotW = ctx.measureText(`${cp.got}`).width;
      ctx.fillStyle = '#83a48a';
      ctx.font = `600 22px ${FONT}`;
      ctx.fillText(`/ ${cp.total}장 (${cpPct}%)`, rx + 26 + gotW + 10, cy + 106);

      rr(ctx, rx + 26, cy + 138, cw - 52, 14, 7);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fill();
      if (cp.got > 0){
        rr(ctx, rx + 26, cy + 138, Math.max(14, Math.round((cw - 52) * Math.min(1, cp.got / Math.max(1, cp.total)))), 14, 7);
        ctx.fillStyle = '#2fb344';
        ctx.fill();
      }

      ctx.fillStyle = '#a4c0aa';
      ctx.font = `500 18px ${FONT}`;
      ctx.fillText(`탐험 영상 ${exp.length}개 (안전 시식 ${tasted} · 심기 ${planted})`, rx + 26, cy + 186);

      // 7. 푸터 (y: 1270)
      ctx.strokeStyle = 'rgba(110,231,135,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(64, 1248);
      ctx.lineTo(W - 64, 1248);
      ctx.stroke();

      ctx.fillStyle = '#87a88e';
      ctx.font = `600 19px ${FONT}`;
      ctx.fillText('ebuTuoY · 내가 보지 못하는 유튜브', 64, 1286);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#62856a';
      ctx.font = `600 18px ${MONO}`;
      ctx.fillText('baf14.vercel.app', W - 64, 1286);
      ctx.textAlign = 'left';

      const fname = `ebutuoy-report-${yyyy}${mm}${dd}.png`;
      const triggerHref = href => {
        const a = document.createElement('a');
        a.href = href;
        a.download = fname;
        a.addEventListener('click', ev => ev.stopPropagation());
        document.body.appendChild(a);
        a.click();
        a.remove();
      };

      const ok = await new Promise(resolve => {
        try {
          if (typeof canvas.toBlob === 'function'){
            canvas.toBlob(blob => {
              if (blob){
                const url = URL.createObjectURL(blob);
                triggerHref(url);
                setTimeout(() => URL.revokeObjectURL(url), 4000);
                resolve(true);
              } else {
                try { triggerHref(canvas.toDataURL('image/png')); resolve(true); }
                catch { resolve(false); }
              }
            }, 'image/png');
          } else {
            triggerHref(canvas.toDataURL('image/png'));
            resolve(true);
          }
        } catch (err) {
          console.warn('PNG 저장 실패', err);
          resolve(false);
        }
      });

      if (ok) showSnack('알고리즘 진단 카드를 PNG로 저장했어요');
      else showSnack('이미지를 저장하지 못했어요');
      return ok;
    }

    function render(){
      const S = getState(); if (!S || typeof Explore === 'undefined') return false;
      const A = S.A, n = A.n || 1, viewing = !!S.viewing;
      const b = Explore.bias();
      const cp = window.ebutuoyCardpack?.counts?.() || { got: 0, total: 60 };
      const cpPct = cp.total ? Math.round(cp.got / cp.total * 100) : 0;
      const ranked = CAT_IDS.map(id => ({ id, cnt: A.catCount[id] || 0, p: (A.catCount[id] || 0) / n })).sort((x, y) => y.cnt - x.cnt);
      const topCat = ranked[0];
      const missing = ranked.filter(x => !x.cnt);
      const exp = S.explored || [];
      const expCats = new Set(exp.map(x => +x.cat));
      const tasted = exp.filter(x => x.via === 'taste').length;
      const planted = exp.filter(x => x.via !== 'taste').length;
      const openedBlind = missing.filter(x => expCats.has(x.id)).length;

      const stamps = [
        { ok: exp.length > 0,     label: '안전 시식' },
        { ok: openedBlind > 0,    label: '사각지대 개척' },
        { ok: cp.got > 0,         label: '카드팩 수집' },
        { ok: planted > 0,        label: '유튜브 심기' }
      ];
      const doneStamps = stamps.filter(s => s.ok).length;

      const histRows = exp.slice().reverse().slice(0, 12).map(x => {
        const isPlanted = x.via !== 'taste';
        const cCol = CAT_NEON[x.cat] || 'var(--accent)';
        return `<button type="button" class="col-hrow" data-col-vid="${esc(x.id)}">
          <i class="col-hdot" style="background:${cCol}"></i>
          <span class="col-htit">${esc(x.title || x.id)}</span>
          <em class="col-htag${isPlanted ? ' pl' : ''}">${isPlanted ? '✓ 심음' : '시식함'}</em>
        </button>`;
      }).join('');

      modal.innerHTML = `
        <div class="col-box">
          <div class="col-head">
            <div>
              <h2 id="colTitle">${viewing ? `${esc(S.viewing.label)}의 컬렉션` : '내 컬렉션'}</h2>
              <p>카드 ${cp.got}/${cp.total} · 사각지대 배지 ${openedBlind}/${missing.length} · 탐험 영상 ${exp.length}개</p>
            </div>
            <button type="button" class="col-x" aria-label="닫기">×</button>
          </div>

          <div class="col-body">
            <section class="col-sec">
              <div class="col-sh"><b>알고리즘 탈출 스탬프</b><span>${doneStamps} / ${stamps.length} 달성</span></div>
              <div class="col-stamps">
                ${stamps.map((s, i) => `<div class="col-st${s.ok ? ' ok' : ''}"><i>${s.ok ? '✓' : (i + 1)}</i><span>${s.label}</span></div>`).join('')}
              </div>
            </section>

            <section class="col-feats">
              <div class="col-fcard col-fcard--pack">
                <div class="col-fan" aria-hidden="true"><i class="f1"></i><i class="f2"></i><i class="f3"></i></div>
                <div class="col-ftxt">
                  <span class="col-fk">CARD COLLECTION</span>
                  <h3>알고리즘 밖 카드팩</h3>
                  <p>반대 영상 ${cp.total}장을 희귀 카드로 수집하고 도감에 모아요.</p>
                </div>
                <div class="col-pbar"><div><i style="width:${Math.max(cp.got ? 4 : 0, cpPct)}%"></i></div><span>${cp.got}/${cp.total}장</span></div>
                <div class="col-facts">
                  ${viewing ? '' : '<button type="button" class="pri" data-col="pack">카드팩 열기</button>'}
                  <button type="button" data-col="dex">도감 보기</button>
                </div>
              </div>

              <div class="col-fcard col-fcard--crt">
                <div class="col-crt" aria-hidden="true">
                  <div class="col-crt-top"><i></i><i></i><i></i><span>CRT // REPLAY</span></div>
                  <div class="col-crt-scr">
                    <b>BIAS ${b}</b>
                    <span>TOP · ${esc(CATS[topCat?.id] || '분석 완료')} ${Math.round((topCat?.p || 0) * 100)}% · ${n}편</span>
                  </div>
                </div>
                <div class="col-ftxt">
                  <span class="col-fk">ANALYSIS ARCHIVE</span>
                  <h3>분석과 반전 다시 보기</h3>
                  <p>CRT 스캐너 분석 로그와 3D 거울 뒤집기 연출을 다시 재생해요.</p>
                </div>
                <div class="col-facts">
                  <button type="button" class="pri" data-col="replay">다시 재생 ▶</button>
                  <button type="button" data-col="png">이미지 저장</button>
                  <button type="button" data-col="recap">리캡 카드</button>
                  ${viewing ? '' : '<button type="button" data-col="copy">코드 복사</button>'}
                </div>
              </div>
            </section>

            <section class="col-sec">
              <div class="col-sh"><b>사각지대 개척 배지</b><span>${missing.length ? `${openedBlind} / ${missing.length}개 개척` : '모든 카테고리 보유'}</span></div>
              <div class="col-badges">
                ${missing.length ? missing.map(x => {
                  const ok = expCats.has(x.id);
                  return `<button type="button" class="col-bdg${ok ? ' ok' : ''}" data-col-cat="${x.id}" style="--c:${CAT_NEON[x.id] || 'var(--accent)'}">
                    <i>${ok ? '✦' : '🔒'}</i><span>${esc(CATS[x.id])}</span>
                  </button>`;
                }).join('') : '<span class="col-empty-inline">15개 카테고리가 이미 모두 피드에 나왔어요.</span>'}
              </div>
            </section>

            <section class="col-sec">
              <div class="col-sh"><b>탐험 영상 보관함</b><span>시식 ${tasted} · 심기 ${planted}</span></div>
              ${histRows
                ? `<div class="col-hist">${histRows}</div>`
                : `<div class="col-empty">
                    <span>반대 피드 영상을 8초 이상 안전 시식하거나 유튜브에 심으면 여기에 쌓여요.</span>
                    <button type="button" data-col="feed">반대 피드 보기</button>
                  </div>`}
            </section>
          </div>
        </div>`;

      modal.querySelector('.col-box')?.addEventListener('click', e => e.stopPropagation());
      modal.querySelector('.col-x')?.addEventListener('click', e => { e.stopPropagation(); close(); });

      modal.querySelectorAll('[data-col]').forEach(btn => {
        btn.onclick = async e => {
          e.stopPropagation();
          const act = btn.dataset.col;
          if (act === 'png'){
            if (btn.disabled) return;
            const orig = btn.textContent;
            btn.disabled = true; btn.textContent = '저장 중…';
            try { await exportCollectionPng(S); }
            finally { btn.disabled = false; btn.textContent = orig; }
            return;
          }
          close();
          if (act === 'pack') window.ebutuoyCardpack?.open();
          else if (act === 'dex') window.ebutuoyCardpack?.open('dex');
          else if (act === 'replay' && typeof replay === 'function') replay();
          else if (act === 'recap' && typeof Tabs !== 'undefined') Tabs.show('recap');
          else if (act === 'feed' && typeof Tabs !== 'undefined') Tabs.show('feed');
          else if (act === 'copy'){
            const copyBtn = $('btnCopyCode');
            if (copyBtn){ copyBtn.click(); showSnack('내 결과 코드를 클립보드에 복사했어요'); }
          }
        };
      });

      modal.querySelectorAll('[data-col-cat]').forEach(btn => {
        btn.onclick = e => {
          e.stopPropagation();
          const cid = +btn.dataset.colCat;
          const ok = btn.classList.contains('ok');
          close();
          if (typeof Tabs !== 'undefined') Tabs.show('feed');
          setTimeout(() => {
            const catChip = document.querySelector('#chips button[data-kind="cat"]');
            if (catChip && catChip.getAttribute('aria-pressed') !== 'true') catChip.click();
            if (!ok) showSnack(`'사각지대 인기' 피드에서 ${CATS[cid] || '새 카테고리'} 배지를 열어 보세요`);
          }, 40);
        };
      });

      modal.querySelectorAll('[data-col-vid]').forEach(btn => {
        btn.onclick = e => {
          e.stopPropagation();
          const id = btn.dataset.colVid;
          const v = window.Taste?.findVideo?.(id) || (S.explored || []).find(x => x.id === id);
          close();
          if (v && window.Taste?.open) window.Taste.open(v);
        };
      });
      return true;
    }

    const open = fromEl => {
      if (!render()) return;
      opener = fromEl || document.activeElement;
      closeAllExcept(close);
      modal.classList.remove('hidden');
      document.documentElement.classList.add('ts-lock');
      requestAnimationFrame(() => modal.classList.add('on'));
      modal.querySelector('.col-x')?.focus({ preventScroll: true });
    };

    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    addEventListener('ebutuoy:explore', () => { if (!modal.classList.contains('hidden')) render(); });
    addEventListener('ebutuoy:reset', close);
    window.openCollectionHub = open;
    window.ebutuoyCollection = {
      open,
      exportPng: () => { const S = getState(); return S ? exportCollectionPng(S) : Promise.resolve(false); }
    };
  }

  /* ───────── 전역 바깥 클릭 / ESC 닫기 ───────── */
  document.addEventListener('click', e => {
    if (e.target.closest?.('#vwPickBtn')) closeAllExcept(null);
    if (e.target.closest?.('#avatar') && document.body.classList.contains('viewing')) closeAllExcept(null);
  }, true);
  document.addEventListener('click', e => {
    if (!e.target.closest?.('#searchForm,#ytNotif,.icon-btn.bell,#ytCardMenu,#grid .more,#meMenu,#avatar,#navMyPage,#biasPop,#sideGauge,#gauge,#navExplored,#methodModal,#btnMethodSide,#btnMethodSideNav,#btnMethodFoot,#colHub,#navCardpack')) closeAllExcept(null);
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAllExcept(null);
  });

  function boot(){
    initSearch();
    initBell();
    initCardMenu();
    initAskPreview();
    initLogoPeel();
    initBiasPop();
    initProfileMenu();
    initMethodModal();
    initCollectionHub();
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
  else boot();
})();
