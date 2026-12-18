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
      // 카드에서 영상을 보면 반대 피드에서 누른 것과 같이 '탐험'으로 센다(편향 지수·유니버스가 반응)
      onWatch(c) {
        if (typeof Explore !== 'undefined' && Explore.state() && c.id) Explore.add({ id: c.id, cat: c.cat, kind: c.kind, title: c.title });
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
  const promo = document.querySelector('.cp-promo');
  const nav = document.getElementById('navCardpack');
  if (!s) { if (promo) promo.hidden = true; if (nav) nav.hidden = true; return; }
  const { total, got } = counts(s);
  if (!total) { if (promo) promo.hidden = true; if (nav) nav.hidden = true; return; }
  if (nav) nav.hidden = false;
  const others = viewingOthers();
  if (nav) nav.querySelector('span').textContent = others ? '이 사람의 카드 도감' : '카드팩 열기';
  if (promo) {
    promo.hidden = false;
    promo.querySelector('[data-n]').textContent = total;
    promo.querySelector('[data-got]').textContent = got ? `도감 ${got}/${total}` : '';
    promo.querySelector('.cp-promo-txt > span').innerHTML = others
      ? (got ? `이 사람이 반대 영상 <span data-n>${total}</span>장 중 ${got}장을 카드팩으로 뽑아 두었어요` : `이 사람은 아직 카드팩을 까지 않았어요<span data-n hidden>${total}</span>`)
      : `반대 영상 <span data-n>${total}</span>장을 카드팩으로 까 보세요 · 내 알고리즘에서 멀수록 희귀해요`;
    promo.querySelector('.cp-promo-cta').textContent = others ? '도감 보기' : '카드팩 열기';
  }
}
function mountEntries() {
  const side = document.getElementById('sideResult');
  if (side && !document.getElementById('navCardpack')) {
    const b = document.createElement('button');
    b.className = 'nav cp-entry-nav';
    b.id = 'navCardpack';
    b.type = 'button';
    b.innerHTML = `${ICON}<span>카드팩 열기</span><span class="cp-entry-new">NEW</span>`;
    b.addEventListener('click', e => { document.body.classList.remove('open'); openCardpack(undefined, { opener: b, kbd: e.detail === 0 }); });   // 좁은 화면의 사이드바 서랍은 닫고(다른 메뉴와 같게)
    for (const ev of ['pointerenter', 'focus', 'touchstart']) b.addEventListener(ev, warm, { once: true, passive: true });
    const sub = document.getElementById('subExplore');   // 사이드 패널 '체험' 탭 안, 빙산 다음
    if (sub) sub.append(b); else side.prepend(b);
  }
  const chips = document.getElementById('chips');
  if (chips && !document.querySelector('.cp-promo')) {
    const p = document.createElement('div');
    p.className = 'cp-promo';
    p.innerHTML = `<button class="cp-promo-btn" type="button">
        <span class="cp-promo-art" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="cp-promo-txt"><b>알고리즘 밖 카드팩 <em data-got></em></b><span>반대 영상 <span data-n>0</span>장을 카드팩으로 까 보세요 · 내 알고리즘에서 멀수록 희귀해요</span></span>
        <span class="cp-promo-cta">카드팩 열기</span>
      </button>`;
    const pb = p.querySelector('button');
    pb.addEventListener('click', e => openCardpack(viewingOthers() ? 'dex' : undefined, { opener: pb, kbd: e.detail === 0 }));
    for (const ev of ['pointerenter', 'focus', 'touchstart']) pb.addEventListener(ev, warm, { once: true, passive: true });
    chips.after(p);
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
window.ebutuoyCardpack = { open: scene => openCardpack(scene), close: () => stage?.close() };
