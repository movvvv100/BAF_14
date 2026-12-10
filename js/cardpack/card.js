/* 카드·팩 모양 만들기와 마우스를 따라 기우는 홀로그램 */
import { RARITY, esc, fmtDepth, fmtViews, catName, catColor, planet, flagEmoji, flagSupported } from './deck.js';

// 사이트 로고(뒤집힌 재생 단추)
export const LOGO = '<svg viewBox="0 0 29 20" aria-hidden="true"><rect width="29" height="20" rx="5.5" fill="#2fb344"/><path d="M18 5.5v9l-7.5-4.5z" fill="#fff"/></svg>';
const pad = n => String(n || 0).padStart(3, '0');

export function flagHTML(country, cls = 'cp-flag') {
  if (!country) return '';
  const emo = flagSupported() ? flagEmoji(country.code) : '';
  return emo
    ? `<span class="${cls}" aria-hidden="true">${emo}</span>`
    : `<span class="${cls} ${cls}--txt" aria-hidden="true">${esc(country.code || country.name.slice(0, 2))}</span>`;
}

function backHTML() {
  return `<div class="cp-back-in">
      <i class="cp-back-rings"></i>
      <div class="cp-back-logo">${LOGO}<b>ebuTuoY</b><small>알고리즘 밖 카드</small></div>
      <i class="cp-back-sheen"></i>
    </div>`;
}

function frontHTML(c, total) {
  const R = RARITY[c.r];
  const art = c.thumb
    ? `<img src="${esc(c.thumb)}" alt="" decoding="async" draggable="false">`
    : `<div class="cp-ph"><b>${esc(c.tag || c.title)}</b><small>유튜브에서 찾아보기</small></div>`;
  const ava = c.avatar
    ? `<img src="${esc(c.avatar)}" alt="" decoding="async" draggable="false">`
    : `<i style="background:${catColor(c.cat)}">${esc((c.channel || '?').trim().charAt(0))}</i>`;
  const meta = [catName(c.cat), c.views ? fmtViews(c.views) : '', c.dur].filter(Boolean);
  return `<div class="cp-frame">
      <div class="cp-chead"><b class="cp-rn">${R.name}</b><span class="cp-en">${R.en}</span><span class="cp-dp">${fmtDepth(R.depth)}</span></div>
      <div class="cp-art">${art}<span class="cp-kind">${esc(c.kindLabel)}</span>${c.country ? flagHTML(c.country) : ''}</div>
      <div class="cp-name">${esc(c.title)}</div>
      <div class="cp-type"><i style="background:${catColor(c.cat)}"></i>${meta.map(m => `<span>${esc(m)}</span>`).join('')}</div>
      <p class="cp-flavor">${esc(c.reason)}</p>
      <div class="cp-foot"><span class="cp-ch">${ava}<span>${esc(c.channel)}</span></span><span class="cp-no">No.${pad(c.no)}/${pad(total)}</span></div>
    </div>
    <i class="cp-holo"></i><i class="cp-glare"></i>
    <b class="cp-new">NEW</b>`;
}

// 내 알고리즘 팩 카드: 썸네일 대신 늘 보던 카테고리 행성, 수심 0m(수면)
function algoFrontHTML(c) {
  const img = planet(c.cat);
  return `<div class="cp-frame">
      <div class="cp-chead"><b class="cp-rn">내 알고리즘</b><span class="cp-dp">0m</span></div>
      <div class="cp-art cp-art--planet" style="--cc:${catColor(c.cat)}">${img ? `<img src="${img}" alt="" draggable="false">` : ''}<span class="cp-kind">늘 보던 ${esc(catName(c.cat) || '영상')}</span></div>
      <div class="cp-name">${esc(c.title)}</div>
      <div class="cp-type"><i style="background:${catColor(c.cat)}"></i><span>${esc(catName(c.cat) || '내 피드')}</span><span>내 피드</span></div>
      <p class="cp-flavor">어제 본 것과 같은 주제예요. 알고리즘이 오늘도 골라 줬어요.</p>
      <div class="cp-foot"><span class="cp-ch"><span>${esc(c.channel)}</span></span><span class="cp-no">No.???</span></div>
    </div>
    <i class="cp-glare"></i>
    <div class="cp-stamp" aria-hidden="true"><span></span></div>`;
}

export function cardEl(c, { total = 60, size = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'cp-card' + (size ? ` cp-card--${size}` : '') + (c.algo ? ' cp-card--algo' : '');
  el.dataset.r = c.algo ? 'a' : String(c.r);
  el.dataset.state = 'down';
  if (size === 'big') el.setAttribute('aria-hidden', 'true');   // 크게 보기의 카드는 그림: 내용은 옆 설명이 읽어 준다
  else { el.setAttribute('role', 'button'); el.tabIndex = 0; }
  if (!c.algo) el.style.setProperty('--rc', RARITY[c.r].color);
  el.innerHTML = `<div class="cp-tilt"><div class="cp-flip">
      <div class="cp-face cp-back">${backHTML()}</div>
      <div class="cp-face cp-front">${c.algo ? algoFrontHTML(c) : frontHTML(c, total)}</div>
    </div></div>`;
  return el;
}

/* ───────── 팩 ───────── */
function crimps() {
  return `<div class="cp-pack-crimp cp-pack-crimp--bot" aria-hidden="true"></div>
    <div class="cp-pack-top" aria-hidden="true"><div class="cp-pack-crimp"></div></div>
    <i class="cp-pack-seam" aria-hidden="true"></i><i class="cp-pack-leak" aria-hidden="true"></i>`;
}
export function packEl(type, info = {}) {
  const el = document.createElement('div');
  el.className = `cp-pack cp-pack--${type}`;
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  if (type === 'ebu') {
    el.setAttribute('aria-label', info.label || 'ebuTuoY 팩 열기');
    el.innerHTML = `<div class="cp-pack-tilt"><div class="cp-pack-body">
        <i class="cp-pack-foil"></i>
        <img class="cp-pack-berg" src="assets/iceberg.webp" alt="" draggable="false">
        <div class="cp-pack-brand">${LOGO}<b>ebuTuoY</b></div>
        <div class="cp-pack-title"><small>알고리즘 밖</small><b>카드팩</b></div>
        <ol class="cp-pack-ruler" aria-hidden="true">${RARITY.map(R => `<li style="--rc:${R.color}"><i></i>${fmtDepth(R.depth)}</li>`).join('')}</ol>
        <div class="cp-pack-meta">5장 · 수심 50 ~ 8,000m</div>
        <i class="cp-pack-shine"></i>
      </div>${crimps()}</div>`;
  } else {
    const img = planet(info.topCat);
    el.setAttribute('aria-label', info.label || '내 알고리즘 팩 열기');
    el.innerHTML = `<div class="cp-pack-tilt"><div class="cp-pack-body">
        ${img ? `<img class="cp-pack-planet" src="${img}" alt="" draggable="false">` : ''}
        <div class="cp-pack-brand"><b>내 알고리즘</b></div>
        <div class="cp-pack-title"><small>오늘의 맞춤 추천</small><b>추천 팩</b></div>
        <div class="cp-pack-sticker" aria-hidden="true"><b>취향 저격</b><span>100%</span></div>
        <div class="cp-pack-meta">5장 · ${esc((info.topNames || []).slice(0, 2).join('·') || '늘 보던 것')}</div>
        <i class="cp-pack-shine"></i>
      </div>${crimps()}</div>`;
  }
  return el;
}

/* ───────── 기울기 + 홀로그램 ─────────
   포인터 위치를 CSS 변수(--mx --my --rx --ry --ho)로 넘긴다. 손을 떼면 제자리로. */
export function attachTilt(el, { max = 16, onEnter } = {}) {
  const set = (k, v) => el.style.setProperty(k, v);
  const move = e => {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    set('--mx', (x * 100).toFixed(1) + '%');
    set('--my', (y * 100).toFixed(1) + '%');
    set('--rx', ((0.5 - y) * max).toFixed(2) + 'deg');
    set('--ry', ((x - 0.5) * max * 1.25).toFixed(2) + 'deg');
    set('--ho', '1');
    set('--hd', Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2).toFixed(3));
  };
  const enter = e => { move(e); onEnter?.(e); };
  const leave = () => { set('--rx', '0deg'); set('--ry', '0deg'); set('--ho', '0'); set('--mx', '50%'); set('--my', '50%'); };
  el.addEventListener('pointerenter', enter);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('pointercancel', leave);
  return () => {
    el.removeEventListener('pointerenter', enter);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerleave', leave);
    el.removeEventListener('pointercancel', leave);
  };
}
