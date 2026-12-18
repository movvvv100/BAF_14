// 스크롤 안내: 스크롤로 움직이는 장면에서 잠시 멈춰 있으면 화면 아래에 "스크롤해 보세요"를 띄운다.
// data-hint="문구"가 붙은 요소가 화면을 채우고 있을 때만, 스크롤하면 바로 사라진다.
(() => {
  const tip = document.createElement('div');
  tip.className = 'scroll-hint'; tip.setAttribute('role', 'status');
  tip.innerHTML = '<span class="sh-t"></span><span class="sh-m" aria-hidden="true"></span>';
  document.body.appendChild(tip);
  const IDLE = 2200, shown = new Map();   // 요소별로 보여 준 횟수 (같은 안내는 최대 2번)
  let timer = 0;

  const current = () => {
    const vh = innerHeight;
    for (const el of document.querySelectorAll('[data-hint]')){
      if (!el.offsetParent) continue;                       // 숨겨진 장면
      if (el.closest('.tab-off')) continue;                // 다른 탭에 접혀 있는 장면
      const r = el.getBoundingClientRect();
      if (r.top < vh * .45 && r.bottom > vh * 1.15 && (shown.get(el) || 0) < 2) return el;  // 아래로 더 내릴 거리가 남아 있을 때만
    }
    return null;
  };
  const hide = () => tip.classList.remove('on');
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (document.body.classList.contains('intro-open')) return;
      const el = current(); if (!el) return;
      tip.querySelector('.sh-t').textContent = el.dataset.hint;
      shown.set(el, (shown.get(el) || 0) + 1);
      tip.classList.add('on');
    }, IDLE);
  };
  addEventListener('scroll', () => { hide(); arm(); }, {passive: true});
  addEventListener('wheel', hide, {passive: true});
  addEventListener('ebutuoy:tab', () => { hide(); arm(); });   // 탭을 바꾸면 이전 탭 안내는 닫는다
  addEventListener('touchstart', hide, {passive: true});
  tip.addEventListener('click', () => { hide(); scrollBy({top: innerHeight * .7, behavior: 'smooth'}); });
  arm();
})();
