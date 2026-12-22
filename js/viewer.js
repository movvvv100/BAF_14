'use strict';
/* ═════════════════════════════════════════════════════════════
   다른 사람 보고서 보기
   - 익명으로 공유된 보고서(reports/)를 불러와 내 보고서와 똑같이 그린다
     (반대 피드·카드팩·우주·나의 시점·빙산·지도·리포트·스펙트럼·다른 사람들·복원)
   - 넘어갈 때 "20대 · 남 · INFP" 전환 카드, 화면 아래 넘기기 바
   - 맨 끝 '나와 비교' 장에서 내 보고서와 비교
   - 다른 사람 보고서를 보는 동안에는 내 결과(localStorage)를 덮어쓰지 않는다
   ═════════════════════════════════════════════════════════════ */
const Viewer = (() => {
  let list = [], at = 0, filter = 'all', busy = false, curRow = null, menuAnchor = null;
  const label = r => [r.age, r.gender, r.mbti].filter(Boolean).join(' · ');
  const handleOf = r => '@' + [r.age?.replace(' 이상', '+'), r.gender && r.gender !== '선택 안 함' ? r.gender : '', r.mbti || '채널'].filter(Boolean).join('_');
  const rankCats = r => (r?.d || []).map((p, i) => ({cat: CAT_IDS[i], p})).sort((a, b) => b.p - a.p);
  const mine = () => { try { const s = JSON.parse(store.get('result') || 'null'); return s?.A ? s : null; } catch { return null; } };
  const sharesOf = A => CAT_IDS.map(id => (A.catCount[id] || 0) / (A.n || 1));
  const overlap = (p, q) => p.reduce((s, x, i) => s + Math.min(x, q[i]), 0);
  const myIds = () => { try { return JSON.parse(store.get('sharedIds') || '[]'); } catch { return []; } };

  // 공유용 보고서: 이름·구독 목록·채널 소개·정치 성향·내 탐험 기록은 빼고, 화면을 다시 그리는 데 필요한 것만
  function pack(S, prof){
    const A = S.A;
    const a = {
      n: A.n, catCount: A.catCount, mainCountry: A.mainCountry, mainCountryShare: A.mainCountryShare,
      diversity: A.diversity, top3Share: A.top3Share, keywords: (A.keywords || []).slice(0, 40),
      summary: A.summary || '', traits: A.traits || [], politics: {detected: false},
      feed: (A.feed || []).map(f => ({t: f.t, ch: '', cat: f.cat})),
      topChannels: (A.topChannels || []).map(c => ({name: c.name, count: c.count, tendency: c.tendency || ''})),
      trend: A.trend || null, plan: A.plan || null, profile: prof,
      shotTheme: A.shotTheme || 'light', siteTheme: A.siteTheme || 'dark'
    };
    const sets = (S.sets || []).map(set => set.map(v => ({...v, avatar: v.avatar || ''})));
    return JSON.stringify({A: a, sets, live: !!S.live, at: S.at || Date.now()});
  }

  function build(){
    const me = mine(), my = me ? sharesOf(me.A) : null, own = new Set(myIds());
    const p = me?.A?.profile || {};
    let rows = (People.rows || []).filter(r => r.report && !own.has(r.id));
    if (filter === 'same') rows = rows.filter(r => r.age === (p.age || $('sAge')?.value) && (!p.gender || p.gender === '선택 안 함' || r.gender === p.gender));
    if (filter === 'mbti') rows = rows.filter(r => r.mbti && r.mbti === (p.mbti || $('sMbti')?.value));
    if (filter === 'far' && my) rows = rows.slice().sort((x, y) => overlap(x.d, my) - overlap(y.d, my));
    else rows = rows.slice().sort((x, y) => (y.ts || 0) - (x.ts || 0));
    return rows;
  }

  function closeMenu(){
    const m = $('vwMenu'); if (!m || m.classList.contains('hidden')) return;
    m.classList.add('hidden');
    $('vwPickBtn')?.setAttribute('aria-expanded', 'false');
    menuAnchor = null;
  }
  function renderMenu(){
    const hasMe = !!mine();
    if (!hasMe && filter !== 'all'){ filter = 'all'; list = build(); }
    const fbox = $('vwFilters');
    if (fbox){
      fbox.classList.toggle('hidden', !hasMe);
      fbox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === filter)));
    }
    const rows = build();
    if ($('vwMenuCnt')) $('vwMenuCnt').textContent = rows.length ? `${rows.length}개 채널` : '';
    if ($('vwMenuHomeLbl')) $('vwMenuHomeLbl').textContent = hasMe ? '내 피드로 돌아가기' : '홈으로 · 내 유튜브 분석하기';
    const box = $('vwList'); if (!box) return;
    if (!rows.length){
      box.innerHTML = `<div class="vw-mempty">이 조건에 맞는 공유 채널이 아직 없어요.<br><button type="button" data-reset-f="1">전체 채널 보기</button></div>`;
      return;
    }
    box.innerHTML = rows.map(r => {
      const rk = rankCats(r), t1 = rk[0] || {cat: 22, p: 0}, t2 = rk[1];
      const who = label(r) || '익명 참여자';
      const sum = `${handleOf(r)} · ${CATS[t1.cat]} ${Math.round(t1.p * 100)}%` + (t2 && t2.p >= 0.07 ? ` · ${CATS[t2.cat]} ${Math.round(t2.p * 100)}%` : '');
      const isCur = curRow && curRow.id === r.id;
      const bg = CAT_COLOR[t1.cat] || '#2fb344', ch = (CATS[t1.cat] || '익')[0];
      return `<button class="vw-mrow${isCur ? ' on' : ''}" type="button" role="option" aria-selected="${isCur}" data-rid="${esc(r.id)}">
        <span class="vw-mava" style="background:${bg}">${esc(ch)}</span>
        <span class="vw-mtxt"><b>${esc(who)}</b><span>${esc(sum)}</span></span>
        ${isCur ? `<span class="vw-mchk" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>` : ''}
      </button>`;
    }).join('');
  }
  function placeMenu(anchor){
    const m = $('vwMenu'); if (!m || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const mw = Math.min(336, innerWidth - 24);
    const left = Math.max(12, Math.min(innerWidth - mw - 12, r.right - mw));
    const spaceBelow = innerHeight - r.bottom - 16;
    const mh = m.offsetHeight || 340;
    const top = spaceBelow >= Math.min(mh, 260) ? r.bottom + 8 : Math.max(12, r.top - mh - 8);
    m.style.left = left + 'px';
    m.style.top = top + 'px';
  }
  function toggleMenu(anchor){
    const m = $('vwMenu'); if (!m) return;
    if (!m.classList.contains('hidden') && menuAnchor === anchor){ closeMenu(); return; }
    menuAnchor = anchor;
    renderMenu();
    m.classList.remove('hidden');
    if (anchor === $('vwPickBtn')) anchor.setAttribute('aria-expanded', 'true');
    placeMenu(anchor);
  }

  function bar(S){
    const h = $('vwHead'); if (!h) return;
    const hasMe = !!mine();
    const r = curRow || list[at];
    const posTxt = list.length ? `${at + 1} / ${list.length}` : '0 / 0';
    if ($('vwPos')) $('vwPos').textContent = list.length ? `익명 채널 ${posTxt}` : '';
    if ($('vwPickLbl')) $('vwPickLbl').textContent = list.length ? `채널 ${posTxt}` : '채널 선택';
    if ($('vwPrev')) $('vwPrev').disabled = busy || list.length < 2;
    if ($('vwNext')) $('vwNext').disabled = busy || list.length < 2;
    const homeLbl = hasMe ? '내 피드로' : '내 유튜브 분석하기';
    if ($('vwHome')) $('vwHome').textContent = homeLbl;
    if ($('cmpHome')) $('cmpHome').textContent = hasMe ? '내 피드로 돌아가기' : '내 유튜브도 분석하기';
    if (r){
      const rk = rankCats(r), t1 = rk[0] || {cat: 22, p: 0}, t2 = rk[1], t3 = rk[2];
      const who = label(r) || '익명 참여자';
      const bg = CAT_COLOR[t1.cat] || '#2fb344', ch = (CATS[t1.cat] || '익')[0];
      const nVid = S?.A?.n ? ` · 원본 영상 ${S.A.n}개 분석` : '';
      const cats = `${CATS[t1.cat]} ${Math.round(t1.p * 100)}%` + (t2 && t2.p >= 0.07 ? ` · ${CATS[t2.cat]} ${Math.round(t2.p * 100)}%` : '');
      if ($('vwAva')){ $('vwAva').style.background = bg; $('vwAva').textContent = ch; }
      if ($('vwName')) $('vwName').textContent = who;
      if ($('vwMeta')) $('vwMeta').textContent = `${handleOf(r)}${nVid} · ${cats}` + (r.src === 'karrot' ? ' · 모집 참여자' : '');
      if ($('vwSpec')){
        const segs = [t1, t2, t3].filter(x => x && x.p > 0.02), sum = segs.reduce((s, x) => s + x.p, 0) || 1;
        $('vwSpec').innerHTML = segs.map(x => `<i style="width:${(x.p / sum * 100).toFixed(1)}%;background:${CAT_NEON[x.cat] || '#7ee08f'}"></i>`).join('');
      }
      const av = $('avatar');
      if (av && document.body.classList.contains('viewing')){
        av.classList.add('is-viewing');
        av.style.setProperty('--vw-c', bg);
        av.innerHTML = `<span class="av-dot">${esc(ch)}</span><span class="av-lbl">${esc(who)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
        av.title = `${who} · 클릭해 다른 익명 채널로 전환`;
      }
    }
    if (document.body.classList.contains('viewing')) h.classList.remove('hidden');
  }
  // 전환 카드: 사람 정보를 잠깐 보여 주고 보고서로
  async function go(i){
    if (busy || !list.length) return;
    closeMenu();
    busy = true; at = (i + list.length) % list.length; const r = list[at]; curRow = r;
    const top = r.d.map((x, k) => [x, k]).sort((p, q) => q[0] - p[0])[0];
    $('vwWho').textContent = label(r);
    $('vwSub').textContent = `피드의 ${Math.round(top[0] * 100)}%가 ${CATS[CAT_IDS[top[1]]]}`;
    $('vwIdx').textContent = `익명 ${at + 1} / ${list.length}${r.src === 'karrot' ? ' · 모집 참여자' : ''}`;
    const ov = $('vwCard'); ov.classList.remove('hidden'); void ov.offsetWidth; ov.classList.add('on');
    let loaded = null;
    try {
      const [st, book] = await Promise.all([People.report(r.id), People.cards(r.id), sleep(1300)]);
      window.__viewBook = book || {};   // 그 사람이 뽑아 둔 카드 (js/cardpack/deck.js가 읽기 전용으로 씀)
      if (!st?.A) throw new Error('보고서를 찾지 못했어요.');
      st.viewing = {id: r.id, label: label(r), src: r.src};
      st.A.profile = {age: r.age, gender: r.gender || '선택 안 함', mbti: r.mbti};
      document.documentElement.dataset.viewing = '1';
      document.body.classList.add('viewing');
      loaded = st;
      show(st);
    } catch(e){
      $('vwSub').textContent = '불러오지 못했어요: ' + (e.message || e);
      await sleep(1600);
    }
    ov.classList.remove('on'); await sleep(350); ov.classList.add('hidden');
    busy = false; bar(loaded || (typeof STATE !== 'undefined' ? STATE : null));
  }
  async function open(targetId){
    const wantId = typeof targetId === 'string' && targetId ? targetId : null;
    const onUpload = !$('viewUpload')?.classList.contains('hidden');
    if ($('vwHint')) $('vwHint').textContent = '모두의 보고서를 불러오는 중…';
    if (onUpload && $('browseStartSub')) $('browseStartSub').textContent = '익명 채널을 불러오는 중…';
    if (onUpload) $('error')?.classList.add('hidden');
    await new Promise(res => { const off = People.watch((rows, st) => { if (st === 'ok' || st === 'err'){ setTimeout(() => off(), 0); res(); } }); });
    list = build();
    if (!list.length){
      const msg = People.status === 'err' ? People.error : filter === 'all' ? '아직 볼 수 있는 다른 사람 보고서가 없어요. 첫 번째로 올려 주세요.' : '이 조건에 맞는 보고서가 아직 없어요.';
      if ($('vwHint')) $('vwHint').textContent = msg;
      if (onUpload && $('browseStartSub')) $('browseStartSub').textContent = '익명으로 공유된 실제 피드';
      if (onUpload && $('error')){ $('error').textContent = msg; $('error').classList.remove('hidden'); }
      if (document.body.classList.contains('viewing')) bar();
      return;
    }
    if ($('vwHint')) $('vwHint').textContent = `지금 ${list.length}명의 보고서를 볼 수 있어요.`;
    if ($('browseStartSub')) $('browseStartSub').textContent = `실제 공유된 익명 채널 ${list.length}개`;
    const idx = wantId ? list.findIndex(r => r.id === wantId) : -1;
    go(idx >= 0 ? idx : 0);
  }
  function home(){
    closeMenu();
    const me = mine(); window.__viewBook = null; curRow = null;
    document.body.classList.remove('viewing'); delete document.documentElement.dataset.viewing;
    $('vwHead')?.classList.add('hidden');
    if (me) show(me);
    else if ($('btnNew')) $('btnNew').click();
    else { location.hash = ''; location.reload(); }
  }

  // 마지막 장: 이 사람과 나
  function compare(S){
    const box = $('s-compare'); if (!box) return;
    if (!S?.viewing){ box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const me = mine(), who = S.viewing.label;
    $('cmpTitle').textContent = `${who}의 알고리즘과 내 알고리즘`;
    if (!me){ $('cmpBody').innerHTML = `<p class="lead">내 캡처로 분석하면 이 사람과 내 피드를 비교할 수 있어요.</p>`; return; }
    const a = sharesOf(S.A), b = sharesOf(me.A), ov = Math.round(overlap(a, b) * 100);
    const bias = A => { let H = 0; CAT_IDS.forEach(id => { const p = (A.catCount[id] || 0) / (A.n || 1); if (p) H -= p * Math.log(p); }); return 100 - Math.round(H / Math.log(CAT_IDS.length) * 100); };
    const diff = CAT_IDS.map((id, i) => [CATS[id], a[i] - b[i]]).sort((x, y) => y[1] - x[1]);
    const more = diff.filter(x => x[1] > .02).slice(0, 3), less = diff.filter(x => x[1] < -.02).slice(-3).reverse();
    const ids = new Set((me.sets || []).flat().map(v => v.id)), shared = (S.sets || []).flat().filter(v => v.id && ids.has(v.id)).length;
    const order = CAT_IDS.map((_, i) => i).sort((i, j) => Math.max(a[j], b[j]) - Math.max(a[i], b[i])), m = Math.max(...a, ...b, .01);
    $('cmpBody').innerHTML = `
      <div class="score"><span class="big">${ov}<small>%</small></span><span class="verdict">카테고리 비중이 이만큼 겹쳐요. ${ov >= 60 ? '꽤 비슷한 알고리즘이에요.' : ov >= 35 ? '절반쯤 다른 세계를 보고 있어요.' : '거의 다른 유튜브를 보고 있어요.'}</span></div>
      <div class="tiles cmp-tiles">
        <div class="tile"><div class="v">${bias(S.A)}<small> vs ${bias(me.A)}</small></div><div class="l">편향 지수</div><div class="d">${esc(who)} vs 나</div></div>
        <div class="tile"><div class="v">${more.length ? esc(more[0][0]) : '–'}</div><div class="l">이 사람이 더 보는 것</div><div class="d">${more.map(x => `${esc(x[0])} +${Math.round(x[1] * 100)}%p`).join(' · ') || '거의 없음'}</div></div>
        <div class="tile"><div class="v">${less.length ? esc(less[0][0]) : '–'}</div><div class="l">내가 더 보는 것</div><div class="d">${less.map(x => `${esc(x[0])} +${Math.round(-x[1] * 100)}%p`).join(' · ') || '거의 없음'}</div></div>
        <div class="tile"><div class="v">${shared}<small>개</small></div><div class="l">겹친 반대 영상</div><div class="d">서로의 반대 피드 60개 중</div></div>
      </div>
      <div class="legend"><span><i style="background:var(--series-2)"></i>${esc(who)}</span><span><i style="background:var(--series-1)"></i>나</span></div>
      <div class="bars">${order.map(i => `<div class="row"><span class="name">${esc(CATS[CAT_IDS[i]])}</span><div class="pair"><div class="bar" style="width:${a[i] / m * 100}%;background:var(--series-2)" data-tip="${esc(who)} · ${esc(CATS[CAT_IDS[i]])}: ${Math.round(a[i] * 100)}%"></div><div class="bar" style="width:${b[i] / m * 100}%;background:var(--series-1)" data-tip="나 · ${esc(CATS[CAT_IDS[i]])}: ${Math.round(b[i] * 100)}%"></div></div></div>`).join('')}</div>`;
  }

  // 시작 화면 '다른 사람들의 유튜브 채널' 선반: 실제 익명 공유 채널 3개를 고루 골라 유튜브 채널 카드로 표시
  let shelfWatching = false;
  function pickShelfRows(rows){
    const out = [], seenCat = new Set();
    for (const r of rows){
      const topIdx = r.d.reduce((best, x, i) => x > r.d[best] ? i : best, 0);
      if (!seenCat.has(topIdx)){ seenCat.add(topIdx); out.push(r); if (out.length === 3) return out; }
    }
    for (const r of rows){
      if (!out.includes(r)){ out.push(r); if (out.length === 3) break; }
    }
    return out;
  }
  function renderStartShelf(rows, st){
    const box = $('upChList'); if (!box) return;
    const own = new Set(myIds());
    const valid = (rows || []).filter(r => r.report && !own.has(r.id)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    if (st === 'ok' && $('browseStartSub')){
      $('browseStartSub').textContent = valid.length ? `실제 공유된 익명 채널 ${valid.length}개` : '익명으로 공유된 실제 피드';
    }
    if (!valid.length){
      if (st === 'ok' || st === 'err'){
        const fb = ['게임 46% · 스포츠 24%', '음악 38% · 일상/브이로그 28%', '뉴스/정치 42% · 교육 26%'];
        box.querySelectorAll('.yt-chcard').forEach((el, i) => {
          el.classList.remove('is-skel');
          const sp = el.querySelector('.yt-chmeta span'); if (sp) sp.textContent = fb[i] || '익명 피드';
        });
      }
      return;
    }
    const picked = pickShelfRows(valid);
    box.innerHTML = picked.map(r => {
      const ranked = r.d.map((p, i) => ({cat: CAT_IDS[i], p})).sort((a, b) => b.p - a.p);
      const t1 = ranked[0], t2 = ranked[1], t3 = ranked[2];
      const who = label(r) || '익명 참여자';
      const handle = '@' + [r.age?.replace(' 이상', '+'), r.gender && r.gender !== '선택 안 함' ? r.gender : '', r.mbti || '채널'].filter(Boolean).join('_');
      const avaBg = CAT_COLOR[t1.cat] || '#2fb344';
      const avaCh = (CATS[t1.cat] || '익')[0];
      const sum = `${CATS[t1.cat]} ${Math.round(t1.p * 100)}%` + (t2 && t2.p >= 0.07 ? ` · ${CATS[t2.cat]} ${Math.round(t2.p * 100)}%` : '');
      const bars = [t1, t2, t3].filter(x => x && x.p > 0.02);
      const barSum = bars.reduce((s, x) => s + x.p, 0) || 1;
      const barHtml = bars.map(x => `<i style="width:${(x.p / barSum * 100).toFixed(1)}%;background:${CAT_NEON[x.cat] || '#7ee08f'}"></i>`).join('');
      return `<button class="yt-chcard" type="button" data-rid="${esc(r.id)}">
        <div class="yt-chtop">
          <span class="yt-chava" style="background:${avaBg}">${esc(avaCh)}</span>
          <div class="yt-chwho"><b>${esc(who)}</b><span>${esc(handle)}</span></div>
        </div>
        <div class="yt-chmeta">
          <div class="yt-chbar">${barHtml}</div>
          <span>${esc(sum)}</span>
        </div>
        <span class="yt-sub-pill">피드 보기</span>
      </button>`;
    }).join('');
  }
  function watchStartShelf(){
    if (shelfWatching || !$('upChList')) return;
    shelfWatching = true;
    People.watch((rows, st) => renderStartShelf(rows, st));
  }

  // 이벤트
  addEventListener('DOMContentLoaded', () => {
    $('vwNext').onclick = () => go(at + 1);
    $('vwPrev').onclick = () => go(at - 1);
    $('vwHome').onclick = home;
    $('vwPickBtn')?.addEventListener('click', e => { e.stopPropagation(); toggleMenu($('vwPickBtn')); });
    $('avatar')?.addEventListener('click', e => {
      if (!document.body.classList.contains('viewing')) return;
      e.stopPropagation(); toggleMenu($('avatar'));
    });
    $('vwMenuX')?.addEventListener('click', closeMenu);
    $('vwMenuHome')?.addEventListener('click', home);
    $('vwFilters')?.addEventListener('click', e => {
      const b = e.target.closest?.('button[data-f]'); if (!b) return;
      filter = b.dataset.f; list = build();
      if (curRow){ const idx = list.findIndex(r => r.id === curRow.id); if (idx >= 0) at = idx; }
      renderMenu();
    });
    $('vwList')?.addEventListener('click', e => {
      if (e.target.closest?.('[data-reset-f]')){ filter = 'all'; list = build(); renderMenu(); return; }
      const row = e.target.closest?.('.vw-mrow[data-rid]'); if (!row) return;
      list = build();
      const idx = list.findIndex(r => r.id === row.dataset.rid);
      if (idx >= 0){
        if (curRow && list[idx].id === curRow.id) closeMenu();
        else go(idx);
      }
    });
    document.addEventListener('click', e => {
      const m = $('vwMenu'); if (!m || m.classList.contains('hidden')) return;
      if (m.contains(e.target) || e.target.closest?.('#vwPickBtn,#avatar')) return;
      closeMenu();
    });
    addEventListener('resize', () => { if (menuAnchor && !$('vwMenu')?.classList.contains('hidden')) placeMenu(menuAnchor); });
    addEventListener('ebutuoy:tab', closeMenu);
    $('btnBrowse') && ($('btnBrowse').onclick = () => { filter = 'all'; open(); });
    $('btnBrowseStart') && ($('btnBrowseStart').onclick = () => { filter = 'all'; open(); });
    $('btnBrowseSide') && ($('btnBrowseSide').onclick = () => { document.body.classList.remove('open'); filter = 'all'; open(); });
    $('upChList') && $('upChList').addEventListener('click', e => {
      const card = e.target.closest?.('.yt-chcard'); if (!card) return;
      filter = 'all'; open(card.dataset.rid || null);
    });
    if (!store.get('result')) watchStartShelf();
    $('cmpNext') && ($('cmpNext').onclick = () => go(at + 1));
    $('cmpHome') && ($('cmpHome').onclick = home);
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('vwMenu')?.classList.contains('hidden')){ closeMenu(); return; }
    if (!document.body.classList.contains('viewing') || e.target.closest?.('input,select,textarea') || document.body.classList.contains('vg-on')) return;
    if (e.key === 'ArrowRight' && e.altKey) go(at + 1);
    if (e.key === 'ArrowLeft' && e.altKey) go(at - 1);
  });
  addEventListener('ebutuoy:render', () => compare(typeof STATE !== 'undefined' ? STATE : null));
  // 내가 공유한 보고서라면, 카드팩에서 뽑은 카드도 올린다 (조금 모아서 2초 뒤에 한 번)
  let cardT = 0, cardBook = null;
  const sharedIdFor = S => S?.at ? store.get('sharedAt.' + S.at) : null;
  function pushCards(book){
    const S = typeof STATE !== 'undefined' ? STATE : null, id = sharedIdFor(S);
    if (!id || S?.viewing || !book) return;
    cardBook = book; clearTimeout(cardT);
    cardT = setTimeout(() => People.saveCards(id, cardBook).catch(e => console.warn('카드 올리기 실패', e)), 2000);
  }
  addEventListener('ebutuoy:cardbook', e => pushCards(e.detail));

  return {pack, open, home, compare, watchStartShelf,
    rememberShared(id, at){
      const a = myIds(); a.push(id); store.set('sharedIds', JSON.stringify(a));
      if (at){ store.set('sharedAt.' + at, id);
        // 공유하기 전에 이미 뽑아 둔 카드가 있으면 같이 올림
        try { const b = JSON.parse(localStorage.getItem('ebutuoy.cardpack') || 'null'); if (b?.got && Object.keys(b.got).length) pushCards(b); } catch {}
      }
    }};
})();
