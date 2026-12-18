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
  let list = [], at = 0, filter = 'all', busy = false;
  const label = r => [r.age, r.gender, r.mbti].filter(Boolean).join(' · ');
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

  function bar(){
    const b = $('vwBar');
    $('vwPos').textContent = list.length ? `${at + 1} / ${list.length}` : '0 / 0';
    $('vwPrev').disabled = $('vwNext').disabled = busy || list.length < 2;
    $('vwFilter').value = filter;
    b.classList.remove('hidden');
  }
  // 전환 카드: 사람 정보를 잠깐 보여 주고 보고서로
  async function go(i){
    if (busy || !list.length) return;
    busy = true; at = (i + list.length) % list.length; const r = list[at];
    const top = r.d.map((x, k) => [x, k]).sort((p, q) => q[0] - p[0])[0];
    $('vwWho').textContent = label(r);
    $('vwSub').textContent = `피드의 ${Math.round(top[0] * 100)}%가 ${CATS[CAT_IDS[top[1]]]}`;
    $('vwIdx').textContent = `익명 ${at + 1} / ${list.length}${r.src === 'karrot' ? ' · 모집 참여자' : ''}`;
    const ov = $('vwCard'); ov.classList.remove('hidden'); void ov.offsetWidth; ov.classList.add('on');
    bar();
    try {
      const [st, book] = await Promise.all([People.report(r.id), People.cards(r.id), sleep(1300)]);
      window.__viewBook = book || {};   // 그 사람이 뽑아 둔 카드 (js/cardpack/deck.js가 읽기 전용으로 씀)
      if (!st?.A) throw new Error('보고서를 찾지 못했어요.');
      st.viewing = {id: r.id, label: label(r), src: r.src};
      st.A.profile = {age: r.age, gender: r.gender || '선택 안 함', mbti: r.mbti};
      document.documentElement.dataset.viewing = '1';
      show(st);
      document.body.classList.add('viewing');
    } catch(e){
      $('vwSub').textContent = '불러오지 못했어요: ' + (e.message || e);
      await sleep(1600);
    }
    ov.classList.remove('on'); await sleep(350); ov.classList.add('hidden');
    busy = false; bar();
  }
  async function open(){
    $('vwHint') && ($('vwHint').textContent = '모두의 보고서를 불러오는 중…');
    await new Promise(res => { const off = People.watch((rows, st) => { if (st === 'ok' || st === 'err'){ setTimeout(() => off(), 0); res(); } }); });
    list = build();
    if (!list.length){
      const msg = People.status === 'err' ? People.error : filter === 'all' ? '아직 볼 수 있는 다른 사람 보고서가 없어요. 첫 번째로 올려 주세요.' : '이 조건에 맞는 보고서가 아직 없어요.';
      if ($('vwHint')) $('vwHint').textContent = msg;
      if (document.body.classList.contains('viewing')) { bar(); $('vwPos').textContent = msg; }
      return;
    }
    if ($('vwHint')) $('vwHint').textContent = `지금 ${list.length}명의 보고서를 볼 수 있어요.`;
    go(0);
  }
  function home(){
    const me = mine(); window.__viewBook = null;
    document.body.classList.remove('viewing'); delete document.documentElement.dataset.viewing;
    $('vwBar').classList.add('hidden');
    if (me) show(me);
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
      <div class="score"><span class="big">${ov}<small>%</small></span><span class="verdict">카테고리 비중이 이만큼 겹칩니다. ${ov >= 60 ? '꽤 비슷한 알고리즘이에요.' : ov >= 35 ? '절반쯤 다른 세계를 보고 있어요.' : '거의 다른 유튜브를 보고 있어요.'}</span></div>
      <div class="tiles cmp-tiles">
        <div class="tile"><div class="v">${bias(S.A)}<small> vs ${bias(me.A)}</small></div><div class="l">편향 지수</div><div class="d">${esc(who)} vs 나</div></div>
        <div class="tile"><div class="v">${more.length ? esc(more[0][0]) : '–'}</div><div class="l">이 사람이 더 보는 것</div><div class="d">${more.map(x => `${esc(x[0])} +${Math.round(x[1] * 100)}%p`).join(' · ') || '거의 없음'}</div></div>
        <div class="tile"><div class="v">${less.length ? esc(less[0][0]) : '–'}</div><div class="l">내가 더 보는 것</div><div class="d">${less.map(x => `${esc(x[0])} +${Math.round(-x[1] * 100)}%p`).join(' · ') || '거의 없음'}</div></div>
        <div class="tile"><div class="v">${shared}<small>개</small></div><div class="l">겹친 반대 영상</div><div class="d">서로의 반대 피드 60개 중</div></div>
      </div>
      <div class="legend"><span><i style="background:var(--series-2)"></i>${esc(who)}</span><span><i style="background:var(--series-1)"></i>나</span></div>
      <div class="bars">${order.map(i => `<div class="row"><span class="name">${esc(CATS[CAT_IDS[i]])}</span><div class="pair"><div class="bar" style="width:${a[i] / m * 100}%;background:var(--series-2)" data-tip="${esc(who)} · ${esc(CATS[CAT_IDS[i]])}: ${Math.round(a[i] * 100)}%"></div><div class="bar" style="width:${b[i] / m * 100}%;background:var(--series-1)" data-tip="나 · ${esc(CATS[CAT_IDS[i]])}: ${Math.round(b[i] * 100)}%"></div></div></div>`).join('')}</div>`;
  }

  // 이벤트
  addEventListener('DOMContentLoaded', () => {
    $('vwNext').onclick = () => go(at + 1);
    $('vwPrev').onclick = () => go(at - 1);
    $('vwHome').onclick = home;
    $('vwFilter').onchange = e => { filter = e.target.value; list = []; open(); };
    $('btnBrowse') && ($('btnBrowse').onclick = () => { filter = 'all'; open(); });
    $('cmpNext') && ($('cmpNext').onclick = () => go(at + 1));
    $('cmpHome') && ($('cmpHome').onclick = home);
  });
  addEventListener('keydown', e => {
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

  return {pack, open, home, compare,
    rememberShared(id, at){
      const a = myIds(); a.push(id); store.set('sharedIds', JSON.stringify(a));
      if (at){ store.set('sharedAt.' + at, id);
        // 공유하기 전에 이미 뽑아 둔 카드가 있으면 같이 올림
        try { const b = JSON.parse(localStorage.getItem('ebutuoy.cardpack') || 'null'); if (b?.got && Object.keys(b.got).length) pushCards(b); } catch {}
      }
    }};
})();
