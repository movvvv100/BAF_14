'use strict';
/* 모바일 화면 (폭 640px 이하) — 모양은 mobile.css, 여기서는 필요한 요소를 붙이고 상태만 맞춘다.
   1 업로드: 유튜브 앱 빈 홈처럼 · 2 분석 전 질문: 칩 고르기 · 아래 떠 있는 메뉴 · 탐사 기록 챕터 진행 막대 · 편향 지수를 머리말로 */
(() => {
  const mq = matchMedia('(max-width: 640px)');
  const mqG = matchMedia('(max-width: 1100px)');   // 편향 지수를 머리말에 넣는 폭
  const $ = id => document.getElementById(id);
  const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${extra}>${d}</svg>`;

  /* ── 1. 업로드 ── */
  function buildUpload() {
    const up = $('viewUpload');
    if (!up || up.querySelector('.m-up')) return;
    const box = document.createElement('div');
    box.className = 'm-up';
    box.innerHTML = `
      <nav class="m-tabs" aria-label="시작 메뉴">
        <button type="button" class="on" aria-current="page">분석</button>
        <button type="button" data-act="sample">샘플 결과</button>
        <a href="intro/">소개</a>
      </nav>
      <div class="m-logo"><svg viewBox="0 0 29 20" aria-hidden="true"><rect width="29" height="20" rx="5.5" fill="var(--accent)"/><path d="M18.5 5v10l-9-5z" fill="#fff"/></svg></div>
      <div class="m-pick">
        <button type="button" class="m-ico" data-act="pick" aria-label="사진 앱에서 캡처 고르기">${svg('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 4 4 3-3 4 4"/>')}</button>
        <button type="button" class="m-field" data-act="pick">유튜브 홈 캡처 올리기</button>
        <button type="button" class="m-ico" data-act="paste" aria-label="복사한 캡처 붙여넣기">${svg('<rect x="7" y="4" width="10" height="4" rx="1.2"/><path d="M7 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-1"/>')}</button>
      </div>
      <section class="m-card" aria-live="polite">
        <h2 id="mUpT">아직 분석한 홈 화면이 없어요</h2>
        <p id="mUpP">유튜브 앱 홈을 내리면서 여러 장 캡처해 올리면 정반대의 유튜브를 보여드려요. 10장 이상이면 더 정확해요. 캡처는 분석에만 쓰이고 저장되지 않아요. <button type="button" class="m-link" data-act="sample">샘플 먼저 보기</button></p>
        <button type="button" class="m-btn" id="mUpBtn" data-act="pick">캡처 고르기</button>
      </section>`;
    up.insertBefore(box, $('file'));
    box.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'pick') $('file').click();
      else if (act === 'sample') $('btnSample').click();
      else if (act === 'paste') paste();
    });
    new MutationObserver(syncUpload).observe($('thumbs'), { childList: true });
  }
  function syncUpload() {
    const n = $('thumbs').children.length;
    $('mUpT').textContent = n ? `캡처 ${n}장을 골랐어요` : '아직 분석한 홈 화면이 없어요';
    $('mUpP').firstChild.textContent = n
      ? (n < 10 ? '10장 이상이면 더 정확해요. 더 고르거나 아래 분석 시작을 눌러 주세요. ' : '충분해요. 아래 분석 시작을 눌러 주세요. ')
      : '유튜브 앱 홈을 내리면서 여러 장 캡처해 올리면 정반대의 유튜브를 보여드려요. 10장 이상이면 더 정확해요. 캡처는 분석에만 쓰이고 저장되지 않아요. ';
    $('mUpBtn').textContent = n ? '더 고르기' : '캡처 고르기';
  }
  async function paste() {
    try {
      const items = await navigator.clipboard.read(), dt = new DataTransfer();
      for (const it of items) for (const t of it.types) if (t.startsWith('image/')) {
        const b = await it.getType(t); dt.items.add(new File([b], `paste.${t.split('/')[1]}`, { type: t }));
      }
      if (!dt.files.length) return note('복사한 이미지가 없어요. 사진 앱에서 캡처를 골라 주세요.');
      $('file').files = dt.files; $('file').dispatchEvent(new Event('change'));
    } catch { note('붙여넣기를 쓸 수 없어요. 사진 앱에서 캡처를 골라 주세요.'); }
  }
  function note(msg) { const e = $('error'); e.textContent = msg; e.classList.remove('hidden'); setTimeout(() => e.classList.add('hidden'), 3500); }

  /* ── 2. 분석 전 질문: 셀렉트 대신 칩 ── */
  function buildAsk() {
    const age = $('askAge'), gen = $('askGender'), mbti = $('askMbti');
    if (!age || age.options.length < 2 || $('askAge').nextElementSibling?.classList.contains('m-chips')) return syncAsk();
    for (const sel of [age, gen]) {
      const box = document.createElement('div');
      box.className = 'm-chips';
      box.innerHTML = [...sel.options].filter(o => o.value).map(o => `<button type="button" data-v="${o.value}">${o.textContent}</button>`).join('');
      box.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        sel.value = sel.value === b.dataset.v && sel === age ? '' : b.dataset.v;
        sel.dispatchEvent(new Event('change')); syncAsk();
      });
      sel.after(box);
    }
    const m = document.createElement('div');
    m.className = 'm-mbti';
    m.innerHTML = [['E', 'I'], ['N', 'S'], ['F', 'T'], ['J', 'P']].map((p, i) => `<div>${p.map(l => `<button type="button" data-i="${i}" data-l="${l}">${l}</button>`).join('')}</div>`).join('');
    m.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const cur = (mbti.value || m.dataset.partial || '____').split(''), i = +b.dataset.i;
      cur[i] = cur[i] === b.dataset.l ? '_' : b.dataset.l;
      const v = cur.join('');
      mbti.value = /_/.test(v) ? '' : v;
      m.dataset.partial = v; mbti.dispatchEvent(new Event('change')); syncAsk();
    });
    mbti.after(m);
    syncAsk();
  }
  function syncAsk() {
    for (const sel of [$('askAge'), $('askGender')]) sel?.nextElementSibling?.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === sel.value));
    const m = document.querySelector('.m-mbti'); if (!m) return;
    const v = $('askMbti').value || m.dataset.partial || '____';
    m.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', v[+b.dataset.i] === b.dataset.l));
  }

  /* ── 아래 떠 있는 메뉴 ── */
  // 아래 메뉴 = 사이드 패널의 탭과 같은 것 (유튜브 앱처럼 아이콘 + 이름)
  const TABS = [
    ['feed', '피드', '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'],
    ['explore', '체험', '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-25 12 12)"/><circle cx="20" cy="6" r="1"/>'],
    ['recap', '리캡', '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6"/>'],
    ['cards', '카드팩', '<rect x="4" y="5" width="12" height="16" rx="2"/><path d="M8 3h10a2 2 0 0 1 2 2v13"/>']
  ];
  function buildNav() {
    if ($('mNav')) return;
    const nav = document.createElement('nav');
    nav.id = 'mNav'; nav.setAttribute('aria-label', '아래 메뉴');
    nav.innerHTML = TABS.map(([k, label, d]) => `<button type="button" data-k="${k}">${svg(d)}<span>${label}</span></button>`).join('');
    nav.addEventListener('click', e => {
      const k = e.target.closest('button')?.dataset.k; if (!k) return;
      if (k === 'cards') return window.ebutuoyCardpack?.open();
      const T = typeof Tabs !== 'undefined' ? Tabs : null;
      if (T && T.current() === k){ if (k === 'feed' && typeof refreshFeed === 'function') refreshFeed(true); else window.scrollTo({ top: 0, behavior: 'smooth' }); }   // 피드 탭을 또 누르면 다음 묶음으로, 다른 탭은 맨 위로
      else if (T) T.show(k);
      syncNav();
    });
    document.body.append(nav);
  }
  // 화면을 꽉 채우는 장면(행성 여행·빙산 잠수) 안에 있는지: 그동안은 아래 메뉴와 챕터 막대를 숨긴다
  function syncImm() {
    const mid = innerHeight * .5;
    const on = document.documentElement.classList.contains('vg-lock') || [$('vgStage'), document.querySelector('#s-iceberg .dive')].some(el => {
      if (!el || !el.offsetParent) return false; const r = el.getBoundingClientRect(); return r.top < mid && r.bottom > mid; });
    document.body.classList.toggle('m-imm', on);
  }
  function syncNav() {
    syncImm();
    const nav = $('mNav'); if (!nav) return;
    let k = (typeof Tabs !== 'undefined' && Tabs.current()) || 'feed';
    nav.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', b.dataset.k === k));
  }

  /* ── 탐사 기록 챕터 진행 막대 ── */
  let secs = [];
  function buildStory() {
    let bar = $('mStory');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'mStory';
      bar.innerHTML = '<div class="segs"></div><span class="lab"></span>';
      bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) secs[+b.dataset.i]?.scrollIntoView({ behavior: 'smooth' }); });
      document.body.append(bar);
    }
    secs = [...document.querySelectorAll('.article .sec.anchor')].filter(s => !s.classList.contains('hidden') && s.offsetParent);
    bar.querySelector('.segs').innerHTML = secs.map((s, i) => `<button type="button" data-i="${i}" aria-label="${(s.querySelector('h2')?.textContent || '').trim()}"><i></i></button>`).join('');
    syncStory();
  }
  function syncStory() {
    const bar = $('mStory'); if (!bar || !secs.length) return;
    const line = innerHeight * .45;
    let now = -1;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top < line) now = i; });
    bar.querySelectorAll('.segs button').forEach((b, i) => { b.classList.toggle('done', i < now); b.classList.toggle('now', i === now); });
    const ey = now >= 0 ? (secs[now].querySelector('.eyebrow')?.textContent || '').trim() : '';
    bar.querySelector('.lab').textContent = ey ? `${ey} · ${now + 1} / ${secs.length}` : '';
  }

  /* ── 편향 지수를 머리말로 ── */
  function placeGauge() {
    const g = $('gauge'), hr = document.querySelector('header .hr'); if (!g || !hr) return;
    // 폭 1100px 이하(사이드 패널의 편향 지수가 안 보이는 폭)에서는 머리말에 넣는다.
    // 오른쪽 아래에 떠 있으면 유니버스 설명 문장 끝 같은 본문을 가려서 (12/21)
    if (mqG.matches && g.parentElement !== hr) { hr.insertBefore(g, hr.firstChild); g.classList.add('in-head'); }
    else if (!mqG.matches && g.parentElement === hr) { document.body.append(g); g.classList.remove('in-head'); }
  }

  /* ── 상태 맞추기 ── */
  function syncState() {
    const result = !$('viewResult').classList.contains('hidden');
    const busy = !$('stage').classList.contains('hidden') || !$('ask').classList.contains('hidden') || !$('vwCard').classList.contains('hidden');
    document.body.classList.toggle('m-result', result);
    document.body.classList.toggle('m-busy', busy);
    if (!$('ask').classList.contains('hidden')) buildAsk();
  }
  let raf = 0;
  const onScroll = () => { if (raf || !mq.matches) return; raf = requestAnimationFrame(() => { raf = 0; syncNav(); syncStory(); }); };

  function init() {
    buildUpload(); buildNav(); buildStory(); placeGauge(); syncState(); syncNav();
    const watch = new MutationObserver(syncState);
    for (const id of ['viewResult', 'stage', 'ask', 'vwCard']) $(id) && watch.observe($(id), { attributes: true, attributeFilter: ['class'] });
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    addEventListener('ebutuoy:tab', () => syncNav());
    addEventListener('ebutuoy:render', () => setTimeout(() => { buildStory(); syncNav(); }, 300));
    $('viewResult') && new MutationObserver(() => setTimeout(buildStory, 300)).observe($('viewResult'), { attributes: true, attributeFilter: ['class'] });
    mq.addEventListener('change', () => { placeGauge(); onScroll(); });
    mqG.addEventListener('change', placeGauge);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
