'use strict';
/* ═════════════════════════════════════════════════════════════
   탭: 피드 / 체험 / 리캡  (왼쪽 사이드 패널 맨 위 세 칸)
   - 장을 지우지 않고 '접어' 둔다(.tab-off: 높이 0). 폭은 그대로라 차트가 0px로 그려지지 않는다.
   - 주소 끝 #feed · #explore · #recap 으로 바로 열 수 있다.
   - 다른 탭에 있는 장으로 가는 링크(#s-…)를 누르면 탭을 바꾼 뒤 그 장으로 간다.
   ═════════════════════════════════════════════════════════════ */
const Tabs = (() => {
  const GROUPS = {
    feed: ['s-feed'],
    explore: ['artCover', 's-universe', 's-voyage', 's-iceberg'],
    recap: ['recapDeck', 's-atlas', 's-report', 's-spectrum', 's-others', 's-restore', 's-compare', 'artEnd']
  };
  const NAMES = Object.keys(GROUPS);
  const tabOf = id => NAMES.find(t => GROUPS[t].includes(id));
  let cur = null;

  function parts(){
    const art = $('article');
    return {
      art, turn: document.querySelector('.art-turn'),
      foot: art?.querySelector('.footnote'),
      deep: art?.querySelector('.deep-zone')
    };
  }

  function show(tab, {scroll = true} = {}){
    if (!NAMES.includes(tab)) tab = 'feed';
    const changed = tab !== cur; cur = tab;
    document.body.dataset.tab = tab;
    for (const t of NAMES) for (const id of GROUPS[t]){ const el = $(id); if (el) el.classList.toggle('tab-off', t !== tab); }
    const p = parts();
    p.turn?.classList.add('tab-off');
    p.art?.classList.toggle('tab-off', tab === 'feed');
    p.foot?.classList.toggle('tab-off', tab !== 'recap');
    // 깊은 바다 구간(유니버스~콘텐츠 지도)은 리캡에선 콘텐츠 지도만 남으니 배경 띠를 줄인다
    p.deep?.classList.toggle('deep-thin', tab === 'recap');
    document.querySelectorAll('#side .tab').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    document.querySelectorAll('#side .tab-sub').forEach(s => s.hidden = s.dataset.for !== tab);
    if (location.hash !== '#' + tab && !/^#cardpack/.test(location.hash)) history.replaceState(null, '', '#' + tab);
    if (scroll) window.scrollTo({top: 0, behavior: 'instant'});
    if (changed){
      // 접혀 있던 장들이 다시 자리를 잡도록 (유니버스·빙산·3D)
      requestAnimationFrame(() => dispatchEvent(new Event('resize')));
      dispatchEvent(new CustomEvent('ebutuoy:tab', {detail: tab}));
    }
  }

  // 사이드 패널 탭 단추
  $('side').addEventListener('click', e => {
    const b = e.target.closest('.tab'); if (!b) return;
    document.body.classList.remove('open');
    if (b.dataset.tab === 'feed' && cur === 'feed' && typeof refreshFeed === 'function') refreshFeed(true);
    else show(b.dataset.tab);
  });
  // 다른 탭의 장으로 가는 링크
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="#"]'); if (!a || !cur) return;
    const id = a.getAttribute('href').slice(1);
    if (NAMES.includes(id)){ e.preventDefault(); return show(id); }
    if (id === 'article'){ e.preventDefault(); return show('explore'); }
    const t = tabOf(id); if (!t) return;
    e.preventDefault(); document.body.classList.remove('open');
    if (t !== cur) show(t, {scroll: false});
    requestAnimationFrame(() => $(id)?.scrollIntoView({behavior: 'smooth'}));
  }, true);

  // 로고: 피드 탭에서 누르면 다음 12개로 갱신, 다른 탭에서는 피드 탭으로, '새로 분석' 화면이면 저장된 피드로 복귀
  document.querySelector('.logo')?.addEventListener('click', e => {
    e.preventDefault(); document.body.classList.remove('open');
    if (!cur){ if (typeof showSaved === 'function' && showSaved()) return; return window.scrollTo({top: 0, behavior: 'smooth'}); }
    if (cur === 'feed' && typeof refreshFeed === 'function') refreshFeed(true);
    else show('feed');
  });

  // 결과가 그려지면 탭 모드 시작 (주소의 #탭 이름을 따른다)
  addEventListener('ebutuoy:render', () => {
    const h = location.hash.slice(1);
    show(NAMES.includes(h) ? h : (tabOf(h) || 'feed'));
    // 주소가 장 이름(#s-spectrum 등)이면 그 탭을 연 뒤 그 장까지 내려간다 (발표 슬라이드의 '사이트에서 보기' 링크)
    if (!NAMES.includes(h) && tabOf(h)) setTimeout(() => $(h)?.scrollIntoView({block: 'start'}), 400);
    gauge();
  });
  addEventListener('ebutuoy:explore', gauge);
  // i 단추: 터치 화면에선 눌러서 열고, 다른 곳을 누르면 닫는다
  document.addEventListener('click', e => { const g = $('sideGauge'); if (!g) return; g.classList.toggle('sg-open', !!e.target.closest('.sg-i') && !g.classList.contains('sg-open')); });
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (cur && NAMES.includes(h)) show(h); });
  // 새로 분석: 탭 모드 끝
  $('btnNew').addEventListener('click', () => { cur = null; delete document.body.dataset.tab; document.querySelectorAll('.tab-off').forEach(el => el.classList.remove('tab-off')); history.replaceState(null, '', location.pathname + location.search); });

  // 사이드 패널 아래 편향 지수
  function gauge(){
    const b = Explore.bias?.(), b0 = Explore.bias?.(false); if (b == null) return;
    $('sgNum').textContent = b;
    $('sgDelta').textContent = b < b0 ? `−${b0 - b}` : b > b0 ? `+${b - b0}` : '';
    $('sgDelta').classList.toggle('up', b > b0);
    $('sgBar').style.width = Math.max(2, b) + '%';
    const n = Explore.state?.()?.explored?.length || 0;
    const diff = !n ? ' · 아직 체험한 영상 없음'
      : b < b0 ? ` · 처음 ${b0}에서 ${n}개 체험으로 ${b0 - b} 낮아짐`
      : b > b0 ? ` · 처음 ${b0}에서 ${n}개 체험으로 ${b - b0} 높아짐`
      : ` · 처음 ${b0}에서 ${n}개 체험 (변동 없음)`;
    $('sgNow').innerHTML = `현재 <b>${b}</b>${diff}`;
  }

  return {show, current: () => cur};
})();
