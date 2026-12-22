/* ═════════════════════════════════════════════════════════════
   알고리즘 밖 카드팩 — 입구
   분석 결과가 뜨면(ebutuoy:render) 사이드바와 반대 피드 위에 입구를 붙인다.
   주소 끝에 #cardpack 을 붙여도 열린다. 다른 파일은 건드리지 않는다.
   ═════════════════════════════════════════════════════════════ */
/* global Explore */
import { makeCards, signature, loadBook, viewingOthers } from './deck.js';

// 연출·소리·빛(stage·sfx·fx)은 처음 열 때만 불러온다 — 사이트 첫 화면을 무겁게 하지 않게
let stage = null, loading = null;

function currentState() {
  try {
    const s = typeof Explore !== 'undefined' ? Explore.state() : null;
    if (s?.A && Array.isArray(s.sets) && s.sets.length) return s;
  } catch { /* 결과 화면이 아직 없음 */ }
  return null;
}
function loadStage() {
  if (stage) return Promise.resolve(stage);
  loading ??= import('./stage.js').then(({ createStage }) => (stage = createStage({
      // 카드에서 영상을 보면 반대 피드에서 시식한 것과 같이 '탐험'으로 센다(편향 지수·유니버스가 반응)
      onWatch(c) {
        if (typeof Explore !== 'undefined' && Explore.state() && c.id) Explore.add({ id: c.id, cat: c.cat, kind: c.kind, title: c.title, via: 'taste' });
      },
      onClose: () => refreshEntries()   // 입구의 '도감 n/60'을 새로
    }))).catch(err => { loading = null; console.warn('[카드팩] 불러오지 못했어요', err); throw err; });
  return loading;
}
const warm = () => { loadStage().catch(() => {}); };   // 입구에 손이 가면 미리 받아 둔다
function openNow(s, scene, opts) {
  const ok = stage.open(s, scene, opts);
  if (ok) refreshEntries();
  return ok;
}
// opts: { opener: 연 단추, kbd: 키보드로 눌렀는지 } — 닫을 때 초점을 돌려주고, 키보드면 처음부터 초점 테두리를 보인다
export function openCardpack(scene, opts) {
  const s = currentState();
  if (!s) return false;
  if (stage) return openNow(s, scene, opts);   // 이미 받아 두었으면 바로(누른 그 순간에 소리 잠금도 풀린다)
  loadStage().then(() => { const now = currentState(); if (now) openNow(now, scene, opts); }, () => {});
  return true;
}

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.6" y="5.2" width="10.5" height="14.5" rx="2" transform="rotate(-9 8.8 12.4)"/><rect x="9.8" y="4.2" width="10.5" height="14.5" rx="2" transform="rotate(9 15 11.5)"/><path d="M15 9.2l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z"/></svg>';

function counts(s) {
  const cards = makeCards(s);
  const book = loadBook(signature(s, cards));
  return { total: cards.length, got: cards.filter(c => book.got[c.key]).length };
}
function refreshEntries() {
  const s = currentState();
  const nav = document.getElementById('navCardpack');
  if (!nav) return;
  if (!s) { nav.hidden = true; return; }
  const { total, got } = counts(s);
  nav.hidden = !total;
  if (!total) return;
  const others = viewingOthers();
  nav.querySelector('span').textContent = others ? '이 사람의 컬렉션' : '내 컬렉션';
  nav.querySelector('[data-cnt]').textContent = `${got}/${total}`;
}
function mountEntries() {
  const side = document.getElementById('sideResult');
  if (side && !document.getElementById('navCardpack')) {
    const b = document.createElement('button');
    b.className = 'nav cp-entry-nav';
    b.id = 'navCardpack';
    b.type = 'button';
    b.innerHTML = `${ICON}<span>내 컬렉션</span><span class="cp-entry-cnt" data-cnt></span>`;
    b.addEventListener('click', e => {
      document.body.classList.remove('open');
      if (typeof window.openCollectionHub === 'function') return window.openCollectionHub(b);
      openCardpack(viewingOthers() ? 'dex' : undefined, { opener: b, kbd: e.detail === 0 });
    });   // 좁은 화면의 사이드바 서랍은 닫고(다른 메뉴와 같게)
    for (const ev of ['pointerenter', 'focus', 'touchstart']) b.addEventListener(ev, warm, { once: true, passive: true });
    const slot = side.querySelector('#sideYouSlot') || side.querySelector('.tabs');   // 내 페이지 섹션에 배치
    if (slot) slot.append(b); else side.prepend(b);
  }
  refreshEntries();
}

addEventListener('ebutuoy:render', () => {
  mountEntries();
  if (stage?.isOpen) stage.refresh(currentState());
  else if (location.hash === '#cardpack') openCardpack();
});
addEventListener('ebutuoy:explore', refreshEntries);
addEventListener('hashchange', () => { if (location.hash === '#cardpack' && !stage?.isOpen) openCardpack(); });

// 모듈이 결과 화면보다 늦게 붙었을 때
if (currentState()) { mountEntries(); if (location.hash === '#cardpack') openCardpack(); }

// 디버그·발표용: 콘솔에서 ebutuoyCardpack.open() / .open('dex')
window.ebutuoyCardpack = {
  open: scene => openCardpack(scene === undefined && viewingOthers() ? 'dex' : scene),
  close: () => stage?.close(),
  counts: () => { const s = currentState(); return s ? counts(s) : { total: 0, got: 0 }; }
};
