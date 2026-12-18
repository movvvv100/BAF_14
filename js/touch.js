// 터치 화면 보완 (모바일 점검 12/18): 마우스를 올려야만 보이던 것을 손가락으로도 볼 수 있게
(() => {
  if (!matchMedia('(hover: none)').matches) return;
  document.documentElement.classList.add('touch');   // CSS에서 키보드 안내(Enter·Esc 글쇠)를 숨기는 데 쓴다

  // 반대 영상 카드: 첫 번째 누름 = '왜 내 알고리즘과 반대일까' 설명, 같은 카드를 한 번 더 누르면 YouTube로
  let shown = null;
  const close = () => { shown?.classList.remove('why-on'); shown = null; };
  document.addEventListener('click', e => {
    const c = e.target.closest?.('a.card');
    if (!c || !c.querySelector('.why')) return close();
    if (shown === c) return close();               // 두 번째 누름: 원래대로 링크가 열린다
    e.preventDefault(); e.stopPropagation();       // 첫 누름은 '탐험'으로 세지 않는다
    close(); c.classList.add('why-on'); shown = c;
  }, true);
  addEventListener('ebutuoy:tab', close);
})();
