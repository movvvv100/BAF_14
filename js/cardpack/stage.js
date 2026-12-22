/* ═════════════════════════════════════════════════════════════
   카드팩 무대: 팩 고르기 → 뜯기 → 카드 뒤집기 → (전설·신화) 심해 다이브 → 도감
   화면 전체를 덮는 창 하나. 소리(sfx.js)·빛(fx.js)은 처음 열 때 만든다.
   ═════════════════════════════════════════════════════════════ */
import { createSfx } from './sfx.js';
import { createFx, shake as rawShake } from './fx.js';
import * as D from './deck.js';
import { cardEl, packEl, attachTilt, flagHTML, LOGO } from './card.js';

const TOUCH = matchMedia('(hover: none)').matches;   // 폰: Space·Esc 글쇠 안내는 빼고 누르기 안내만 (모바일 점검 12/18)
// 소리·빛 엔진이 어떤 까닭으로 던져도 카드 연출은 이어지게: 메서드를 감싸 오류를 삼키고, 손잡이는 빈 것으로 돌려준다
const NOOP = Object.freeze({ set() {}, stop() {} });
const HANDLES = new Set(['loop', 'rays', 'pillar', 'stream', 'dust']);
const METHODS = new Set(['play', 'unlock', 'suspend', 'resize', 'burst', 'ring', 'glow', 'flash', 'confetti', 'slowmo', 'clear', 'park', 'destroy']);
function safe(make, label) {
  let obj = null, warned = false;
  const warn = e => { if (!warned) { warned = true; console.warn(`[카드팩] ${label} 오류 — 연출은 계속합니다`, e); } };
  try { obj = make(); } catch (e) { warn(e); }
  if (!obj) obj = {};
  return new Proxy(obj, {
    get(t, k) {
      const v = t[k];
      if (typeof v !== 'function') {
        if (v !== undefined || k in t) return v;
        return HANDLES.has(k) ? () => NOOP : METHODS.has(k) ? () => {} : undefined;   // 엔진을 못 만들었을 때
      }
      return (...args) => {
        try {
          const r = v.apply(t, args);
          if (r && typeof r.then === 'function') r.then(null, warn);
          return r ?? (HANDLES.has(k) ? NOOP : r);
        } catch (e) { warn(e); return HANDLES.has(k) ? NOOP : undefined; }
      };
    },
    set(t, k, v) { try { t[k] = v; } catch (e) { warn(e); } return true; }
  });
}
const shake = (el, o) => { try { return Promise.resolve(rawShake(el, o)).catch(() => {}); } catch { return Promise.resolve(); } };

const RM = matchMedia('(prefers-reduced-motion: reduce)');
const reduce = () => RM.matches;
const EASE = { out: 'cubic-bezier(.2,.8,.2,1)', back: 'cubic-bezier(.3,1.45,.5,1)', inOut: 'cubic-bezier(.65,0,.35,1)', in: 'cubic-bezier(.55,0,.9,.45)' };
const pad = n => String(n || 0).padStart(3, '0');
const center = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
// CSS 변수 하나를 부드럽게(배경 수심 --dv 등)
function tweenVar(el, name, from, to, ms) {
  return new Promise(res => {
    if (reduce() || ms <= 0) { el.style.setProperty(name, String(to)); res(); return; }
    const t0 = performance.now();
    const f = now => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      el.style.setProperty(name, (from + (to - from) * e).toFixed(3));
      if (t < 1) requestAnimationFrame(f); else res();
    };
    requestAnimationFrame(f);
  });
}

// 한 흐름(팩 하나 열기 등)의 시계: 건너뛰기(skip)·중단(kill)을 한곳에서
function makeClock() {
  const waits = new Set(), anims = new Set(), owned = new Set(), onKill = new Set();
  const C = {
    skipping: false, killed: false,
    wait(ms) {
      if (C.skipping || C.killed) return Promise.resolve();
      return new Promise(res => { const w = { res, t: setTimeout(() => { waits.delete(w); res(); }, ms) }; waits.add(w); });
    },
    // WAAPI 한 번. 끝나면 마지막 모습을 인라인으로 남기고 애니메이션은 지운다.
    anim(el, kf, opt = {}) {
      if (!el?.animate) return Promise.resolve();
      const a = el.animate(kf, { fill: 'forwards', ...opt, duration: (C.skipping || C.killed || reduce()) ? 1 : (opt.duration ?? 400) });
      anims.add(a);
      return a.finished.then(() => { anims.delete(a); try { a.commitStyles(); } catch { /* 숨은 요소 */ } a.cancel(); }, () => anims.delete(a));
    },
    own(h) { if (h) owned.add(h); return h; },
    drop(h, fade = 0.3) { if (h) { owned.delete(h); try { h.stop(fade); } catch { /* 이미 끝 */ } } },
    onKill(f) { onKill.add(f); },
    skip() {
      if (C.skipping) return;
      C.skipping = true;
      for (const w of waits) { clearTimeout(w.t); w.res(); }
      waits.clear();
      for (const a of anims) { try { a.finish(); } catch { /* 무시 */ } }
    },
    kill() {
      if (C.killed) return;
      C.skip(); C.killed = true;
      for (const h of owned) { try { h.stop(0.25); } catch { /* 무시 */ } }
      owned.clear();
      for (const f of onKill) { try { f(); } catch { /* 무시 */ } }
    }
  };
  return C;
}

const SKELETON = `
  <div class="cp-bg" aria-hidden="true"><i class="cp-bg-deep"></i><i class="cp-bg-vig"></i></div>
  <canvas class="cp-fx cp-fx-back" aria-hidden="true"></canvas>
  <div class="cp-top">
    <button type="button" class="cp-brand" data-act="home" aria-label="반대 피드 홈으로">${LOGO}<span>ebuTuoY</span><b>카드팩</b></button>
    <button class="cp-chip" type="button" data-act="dex" title="도감 보기">도감 <b data-cp="got">0</b>/<span data-cp="total">0</span></button>
    <span class="cp-deepest" data-cp="deepest"></span>
    <span class="cp-sp"></span>
    <button class="cp-icon" type="button" data-act="mute" aria-pressed="false" aria-label="소리 끄기" title="소리"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="cp-ic-spk" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="cp-ic-on" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="cp-ic-off" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button>
    <button class="cp-icon" type="button" data-act="close" aria-label="카드팩 닫기" title="닫기 (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  </div>
  <div class="cp-scene"></div>
  <canvas class="cp-fx cp-fx-front" aria-hidden="true"></canvas>
  <div class="cp-sr" aria-live="polite"></div>`;

export function createStage({ onWatch, onClose } = {}) {
  const root = document.createElement('div');
  root.className = 'cp';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '알고리즘 밖 카드팩');
  root.innerHTML = SKELETON;
  document.body.append(root);
  const $ = s => root.querySelector(s);
  const sceneEl = $('.cp-scene');

  let sfx = null, fxB = null, fxF = null;
  let A = {}, cards = [], packs = [], book = null, total = 0, stats = null;
  let isOpen = false, lastFocus = null, inerted = [], flow = null, diveC = null, sleepT = 0;
  let ambient = { hum: null, dust: null, rays: null }, ambientV = 1;
  let player = null, playerInert = [], overlay = null, leaving = null;

  /* ───────── 기본 ───────── */
  function engines() {
    if (!sfx) { sfx = safe(() => createSfx(), '소리'); sfx.muted = D.getMuted(); syncMute(); }
    if (!fxB) {
      fxB = safe(() => createFx($('.cp-fx-back'), { maxDpr: 1 }), '빛');   // 뒤 빛(바다·기둥)은 흐릿해서 해상도 1배면 충분
      fxF = safe(() => createFx($('.cp-fx-front')), '빛');
    }
    fxB.resize(); fxF.resize();
  }
  function load(state) {
    A = state?.A || {};
    cards = D.makeCards(state);
    total = cards.length;
    const sig = D.signature(state, cards);
    packs = D.makePacks(cards, D.hash(sig));
    book = D.loadBook(sig);
    book.opened = book.opened.filter(i => packs.some(p => p.i === i));
    stats = D.feedStats(A);
  }
  const say = t => { const s = $('.cp-sr'); s.textContent = ''; setTimeout(() => { s.textContent = t; }, 30); };
  const gotCount = () => cards.reduce((n, c) => n + (book.got[c.key] ? 1 : 0), 0);
  const packsLeft = () => packs.filter(p => !book.opened.includes(p.i)).length;
  function meter() {
    $('[data-cp=got]').textContent = gotCount();
    $('[data-cp=total]').textContent = total;
    const deep = cards.reduce((m, c) => (book.got[c.key] ? Math.max(m, c.r) : m), -1);
    $('[data-cp=deepest]').innerHTML = deep >= 0
      ? `최고 수심 <b style="color:${deep === 4 ? '#ff7be6' : D.RARITY[deep].color}">${D.fmtDepth(D.RARITY[deep].depth)}</b>`
      : '아직 수면 0m';
  }
  function syncMute() {
    const b = $('[data-act=mute]');
    const m = !!sfx?.muted;
    b.setAttribute('aria-pressed', String(m));
    b.setAttribute('aria-label', m ? '소리 켜기' : '소리 끄기');
    root.classList.toggle('cp-muted', m);
  }
  function setScene(name) { root.dataset.scene = name; sceneEl.scrollTop = 0; }
  // 흐름을 끊는다. 뜯다 만 팩은 '연 팩'으로 치지 않는다(다 뒤집어야 연 것) — 다음에 같은 팩이 다시 나온다.
  function killFlow() {
    flow?.kill(); flow = null;
    diveC?.kill(); diveC = null;
    closeOverlay(true);
    leaving?.();   // 닫히며 날아가던 크게 보기도 바로 치운다(Esc를 빨리 두 번 눌러도 다음 장면이 초점을 받게)
    root.style.setProperty('--dv', '0');
  }
  function newFlow() { killFlow(); flow = makeClock(); return flow; }

  // 바다 분위기: 위에서 내려오는 빛줄기 + 떠다니는 먼지(마린 스노)
  function ambientOn() {
    const w = innerWidth, h = innerHeight;
    if (!ambient.hum) ambient.hum = sfx.loop('hum', { level: 0.35 * ambientV });
    if (!ambient.dust) ambient.dust = fxB.dust({ colors: ['#9fdcff', '#d8f1ff', '#7fb8ff'], count: reduce() ? 14 : 46, speed: 12, lazy: true });
    if (!ambient.rays && !reduce()) ambient.rays = fxB.rays(w * 0.5, -h * 0.25, { colors: ['#6fc9ff', '#b9e6ff'], count: 9, length: h * 1.5, width: 0.07, spin: 0.015, intensity: 0.22 * ambientV, fadeIn: 1.2, lazy: true });
  }
  function ambientOff(keepHum = false) {
    for (const k of Object.keys(ambient)) {
      if (keepHum && k === 'hum') continue;
      try { ambient[k]?.stop(0.4); } catch { /* 무시 */ }
      ambient[k] = null;
    }
  }
  function ambientLevel(v) { ambientV = v; ambient.rays?.set({ intensity: 0.22 * v }); ambient.hum?.set({ level: 0.35 * v }); }
  // 카드팩이 화면을 다 덮는 동안 뒤 페이지의 3D(항해·지도)는 그리기를 쉬게 한다. 닫으면 원래대로.
  // 팀 코드는 고치지 않고, 그 코드가 스스로 쓰는 visible·loop()만 빌린다(없거나 바뀌었으면 아무것도 안 함).
  const behind = new Map();
  const inView = el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  function pauseBehind(on) {
    for (const [k, id] of [['Voyage', 'vgStage'], ['Atlas', 'atlasBox']]) {
      const v = window[k];
      if (!v || typeof v !== 'object' || typeof v.loop !== 'function' || !('visible' in v)) continue;
      try {
        if (on) { if (!behind.has(k)) behind.set(k, v.visible); v.visible = false; }
        else if (behind.has(k)) {
          const was = behind.get(k);
          behind.delete(k);
          const el = document.getElementById(id);
          // 열려 있는 동안 창 크기가 바뀌어 화면 밖으로 나갔으면 되살리지 않는다(그쪽 관찰자가 다시 들어올 때 켠다)
          if (was && !v.visible && (!el || inView(el))) { v.visible = true; v.loop(); }
        }
      } catch { /* 무시 */ }
    }
  }
  // 다른 화면이 쓰고 싶으면: addEventListener('ebutuoy:cardpack', e => e.detail.open)
  const announce = open => { try { dispatchEvent(new CustomEvent('ebutuoy:cardpack', { detail: { open } })); } catch { /* 무시 */ } };
  // 탭을 가리면 소리를 쉬게 한다(창을 연 채 다른 탭으로 가도 웅웅거리지 않게)
  function onVis() {
    if (!isOpen) return;
    if (document.hidden) sfx.suspend(); else sfx.unlock();
  }
  // 크게 보기·다이브 층은 장면 밖(창 바로 아래)에 붙인다: 도감을 스크롤해도 화면 안에 뜨고, 뒤 장면은 손이 닿지 않게(inert)
  function mountLayer(layer) {
    root.insertBefore(layer, $('.cp-fx-front'));
    sceneEl.inert = true;
  }
  // 위 층이 다 사라졌을 때 뒤 장면을 푼다. 영상이 떠 있으면 영상을 닫을 때 같이 풀리게 맡긴다(영상 뒤로 초점이 새지 않게).
  function unlockScene() {
    if (overlay) return false;
    if (player) { if (!playerInert.includes(sceneEl)) playerInert.push(sceneEl); return false; }
    sceneEl.inert = false;
    return true;
  }

  /* ───────── 열고 닫기 ───────── */
  // opts.opener: 연 단추(닫으면 초점을 돌려줄 곳) · opts.kbd: 키보드로 눌렀는지(click의 detail === 0)
  function open(state, scene = 'select', opts = {}) {
    if (!state?.sets?.length) return false;
    if (D.viewingOthers()) scene = 'dex';   // 다른 사람 보고서: 그 사람이 뽑아 둔 도감만 본다
    load(state);
    if (!total) return false;
    const first = !isOpen;
    if (first) {
      isOpen = true;
      clearTimeout(sleepT);
      lastFocus = opts.opener || document.activeElement;
      let kbd = opts.kbd;
      if (typeof kbd !== 'boolean') { try { kbd = !!document.activeElement?.matches?.(':focus-visible'); } catch { kbd = false; } }
      root.classList.toggle('cp-kbd', kbd);   // 키보드로 열었으면 처음부터 초점 테두리를 보인다
      root.hidden = false;
      document.documentElement.classList.add('cp-lock');
      inerted = [...document.body.children].filter(n => n !== root && !n.inert && !/^(SCRIPT|STYLE|LINK)$/.test(n.tagName));
      inerted.forEach(n => { n.inert = true; });
      addEventListener('keydown', onKey, true);
      addEventListener('resize', onResize);
      document.addEventListener('visibilitychange', onVis);
      pauseBehind(true);
      announce(true);
    }
    engines();   // 보인 다음에 캔버스 크기를 잰다
    if (first) {
      sfx.unlock();
      requestAnimationFrame(() => root.classList.add('cp-in'));
      ambientV = 1;
      ambientOn();
    }
    meter();
    if (scene === 'dex') renderDex(); else renderSelect();
    return true;
  }
  function close() {
    if (!isOpen) return;
    killFlow();
    closePlayer(false);
    ambientOff();
    fxB.clear(); fxF.clear();
    isOpen = false;
    root.classList.remove('cp-in');
    root.hidden = true;
    sceneEl.innerHTML = '';
    sceneEl.inert = false;
    document.documentElement.classList.remove('cp-lock');
    inerted.forEach(n => { n.inert = false; });
    inerted = [];
    removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVis);
    pauseBehind(false);
    announce(false);
    // 소리가 다 사라진 뒤 오디오 장치를 쉬게 하고 그림판 메모리도 놓아 준다(다시 열면 되살아남)
    clearTimeout(sleepT);
    sleepT = setTimeout(() => { if (!isOpen) { sfx.suspend(); fxB.park(); fxF.park(); } }, 700);
    if (location.hash === '#cardpack') history.replaceState(null, '', location.pathname + location.search);
    try { lastFocus?.focus?.({ preventScroll: true }); } catch { /* 무시 */ }
    // 좁은 화면의 서랍 메뉴에서 열었다면 그 단추는 이제 숨어 있다 → 메뉴 단추로
    if (lastFocus && lastFocus !== document.body && document.activeElement !== lastFocus) {
      try { document.getElementById('burger')?.focus({ preventScroll: true }); } catch { /* 무시 */ }
    }
    try { onClose?.(); } catch { /* 무시 */ }
  }
  let rz = 0;
  function onResize() {
    clearTimeout(rz);
    rz = setTimeout(() => {
      fxB.resize(); fxF.resize();
      if (isOpen) pauseBehind(true);   // 창 크기가 바뀌면 뒤 3D(항해·지도)가 스스로 다시 켰을 수 있다 → 다시 쉬게(원래 상태는 그대로 기억)
    }, 120);
  }

  function onKey(e) {
    if (!isOpen) return;
    if (!root.contains(e.target)) e.stopPropagation();   // 창 밖(body 등)에 떨어진 키는 뒤 페이지로 보내지 않는다
    if (!e.metaKey && !e.ctrlKey && !e.altKey) root.classList.add('cp-kbd');   // 키보드로 다니면 초점 테두리를 보인다
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (player) return closePlayer();
      if (diveC && !diveC.skipping) return diveC.skip();
      if (overlay) return closeOverlay();
      if (root.dataset.scene !== 'select') return renderSelect();
      return close();
    }
    if (e.key === 'Tab') {   // 창 안에서만 돌기
      const f = [...root.querySelectorAll('button,a[href],[tabindex="0"],iframe')].filter(x => !x.closest('[hidden]') && x.offsetParent !== null && !x.closest('[inert]'));
      const ends = f.filter(x => x.tagName !== 'IFRAME');   // 돌아오는 자리로는 iframe을 고르지 않는다
      if (!ends.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); ends[ends.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); ends[0].focus(); }
      return;
    }
    if ((e.key === ' ' || e.key === 'Enter') && root.dataset.scene === 'open' && !overlay && !player) {
      const t = e.target;
      if (t.closest?.('button,a')) return;           // 단추는 제 일을 한다
      if (t.classList?.contains('cp-card') || t.classList?.contains('cp-pack')) return;  // 카드·팩은 각자 처리
      if (leaving) { e.preventDefault(); return; }   // 크게 보기가 닫히는 중에는 기다린다
      const next = sceneEl.querySelector('.cp-row .cp-card[data-state=down]');
      if (next) { e.preventDefault(); next.click(); }
    }
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || !root.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'close') return close();
    if (act === 'home') { close(); if (typeof Tabs !== 'undefined') Tabs.show('feed'); return; }   // 로고 → 반대 피드 홈
    if (act === 'mute') { sfx.muted = !sfx.muted; D.setMuted(sfx.muted); syncMute(); if (!sfx.muted) sfx.play('ui'); return; }
    if (act === 'dex') { sfx.play('ui'); return renderDex(); }
    if (D.viewingOthers() && ['select', 'next', 'ebu', 'algo', 'reset'].includes(act)) return renderDex();
    if (act === 'select') { sfx.play('ui'); return renderSelect(); }
    if (act === 'next' || act === 'ebu') { sfx.play('ui'); return openFlow('ebu', null); }
    if (act === 'algo') { sfx.play('ui'); return openFlow('algo', null); }
    if (act === 'reset') return confirmReset(b);
  });
  root.addEventListener('pointerdown', () => { root.classList.remove('cp-kbd'); sfx?.unlock(); }, { passive: true });
  // 창 안의 키는 창 안에서 끝난다(뒤 페이지의 전역 단축키 — 항해 화면의 Enter 등 — 가 가로채지 않게)
  root.addEventListener('keydown', e => e.stopPropagation());

  function confirmReset(b) {
    const armed = +b.dataset.armed || 0;
    if (armed) {
      if (performance.now() - armed < 600) return;   // 두 번 빨리 누른 것(더블클릭)은 확인으로 치지 않는다
      book.opened = []; book.got = {}; book.watched = {}; book.algo = 0;
      D.saveBook(book); sfx.play('whoosh', { duration: 0.6 }); meter(); say('도감과 팩을 처음 상태로 돌렸어요.');
      return renderSelect();
    }
    b.dataset.armed = String(Math.max(1, performance.now()));
    const t = b.textContent;
    b.textContent = '정말 비울까요? 한 번 더 누르기';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = t; } }, 3500);
  }

  /* ───────── 1. 팩 고르기 ───────── */
  function renderSelect() {
    killFlow();
    setScene('select');
    ambientLevel(1);
    const left = packsLeft();
    const first = !book.algo;
    sceneEl.innerHTML = `
      <div class="cp-sel">
        <div class="cp-head">
          <p class="cp-kicker">내가 보지 못하는 유튜브 · 카드팩</p>
          <h2 class="cp-title">어느 팩을 까 볼까요?</h2>
          <p class="cp-lead">내 반대 영상 <b>${total}장</b>을 5장씩 <b>${packs.length}팩</b>에 나눠 담았어요.<br>내 알고리즘에서 <b>멀수록 · 깊을수록</b> 희귀해요.</p>
        </div>
        <div class="cp-packs">
          <div class="cp-slot" data-type="algo">
            ${first ? '<span class="cp-step">① 먼저</span>' : ''}
            <div class="cp-slot-pack"></div>
            <div class="cp-cap"><b>내 알고리즘 팩</b><span>무제한 · ${D.esc(stats.topNames.slice(0, 2).join('·') || '늘 보던 것')}</span></div>
          </div>
          <div class="cp-vs" aria-hidden="true">VS</div>
          <div class="cp-slot" data-type="ebu">
            ${first ? '<span class="cp-step cp-step--hot">② 그다음</span>' : ''}
            <div class="cp-slot-pack"></div>
            <div class="cp-cap"><b>ebuTuoY 팩</b><span>${left ? `남은 팩 <b>${left}</b>/${packs.length}` : '모두 열었어요'}</span></div>
          </div>
        </div>
        <ol class="cp-legend" aria-label="희귀도는 내 알고리즘에서 떨어진 거리(빙산 수심)">${D.RARITY.map(R => `<li data-r="${R.r}" style="--rc:${R.color}"><i></i><b>${R.name}</b><span>${D.fmtDepth(R.depth)} · ${R.layer}</span></li>`).join('')}</ol>
      </div>`;
    const slotA = sceneEl.querySelector('[data-type=algo] .cp-slot-pack');
    const slotE = sceneEl.querySelector('[data-type=ebu] .cp-slot-pack');
    const pa = packEl('algo', { topCat: stats.topCats[0], topNames: stats.topNames, label: '내 알고리즘 팩 열기' });
    slotA.append(pa);
    wirePack(pa, 'algo');
    if (left) {
      const pe = packEl('ebu', { label: `ebuTuoY 팩 열기, 남은 팩 ${left}개` });
      slotE.append(pe);
      wirePack(pe, 'ebu');
    } else {
      slotE.innerHTML = `<div class="cp-empty"><b>${gotCount()}/${total}</b><span>모든 팩을 열었어요</span>
        <button class="cp-btn cp-btn--pri" type="button" data-act="dex">도감 보기</button>
        <button class="cp-btn cp-btn--ghost" type="button" data-act="reset">처음부터 다시 까기</button></div>`;
    }
    // 등장: 아래에서 떠오르기
    if (!reduce()) {
      sceneEl.querySelectorAll('.cp-head, .cp-slot, .cp-vs, .cp-legend').forEach((el, i) => {
        el.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: 60 + i * 90, easing: EASE.out, fill: 'backwards' });
      });
    }
    (left && !first ? sceneEl.querySelector('.cp-pack--ebu') : pa).focus({ preventScroll: true });
  }
  function wirePack(pk, type) {
    attachTilt(pk, { max: 18, onEnter: () => sfx.play('hover') });
    const go = () => openFlow(type, pk);
    pk.addEventListener('click', go);
    pk.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  }

  /* ───────── 2. 팩 열기 ───────── */
  async function openFlow(type, fromPack) {
    const algo = type === 'algo';
    let pack = null, list;
    if (algo) list = D.makeAlgoPack(A);
    else {
      pack = packs.find(p => !book.opened.includes(p.i));
      if (!pack) return renderSelect();
      list = pack.cards;
      for (const c of list) { if (c.thumb) new Image().src = c.thumb; if (c.avatar) new Image().src = c.avatar; }
    }
    const fromRect = fromPack?.getBoundingClientRect();
    const C = newFlow();
    sfx.unlock();
    setScene('open');
    ambientLevel(algo ? 0.6 : 0.45);
    const best = algo ? -1 : pack.best;
    const R = D.RARITY[Math.max(0, best)];
    sceneEl.innerHTML = `
      <div class="cp-open cp-open--${type}">
        <p class="cp-hint">윗부분을 옆으로 쭉 밀어서 뜯기 <span>또는 한 번 누르기${TOUCH ? '' : ' · <kbd>Space</kbd>'}</span></p>
        <div class="cp-stagepack"></div>
        <div class="cp-row" role="group" aria-label="이번 팩 카드"></div>
        <div class="cp-tools"></div>
        <div class="cp-after"></div>
      </div>`;
    const holder = sceneEl.querySelector('.cp-stagepack');
    const pk = packEl(type, { topCat: stats.topCats[0], topNames: stats.topNames, label: '팩 뜯기' });
    pk.classList.add('cp-pack--stage');
    if (!algo) { pk.style.setProperty('--rc', R.color); pk.dataset.best = String(best); }
    holder.append(pk);
    // 고른 자리에서 가운데로 날아오기(FLIP)
    sfx.play('whoosh', { duration: 0.55 });
    const to = pk.getBoundingClientRect();
    if (fromRect && fromRect.width) {
      await C.anim(pk, [{ transform: `translate(${fromRect.left - to.left}px,${fromRect.top - to.top}px) scale(${fromRect.width / to.width})` }, { transform: 'none' }], { duration: 640, easing: EASE.out });
    } else {
      await C.anim(pk, [{ transform: 'translateY(60vh) rotate(-8deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: EASE.out });
    }
    if (C.killed) return;
    const torn = await tear(pk, best, algo, C);
    if (C.killed || !torn) return;
    const row = sceneEl.querySelector('.cp-row');
    const nodes = list.map((c, i) => {
      const n = cardEl(c, { total });
      n.style.setProperty('--i', i);
      n.setAttribute('aria-label', `${i + 1}번째 카드, 아직 안 뒤집음`);
      row.append(n);
      return n;
    });
    await emerge(pk, nodes, best, algo, C, torn.rays);
    if (C.killed) return;
    holder.remove();
    if (algo) return algoFlow(list, nodes, C);
    return ebuFlow(pack, nodes, C);
  }

  // 뜯기: 옆으로 밀면 그만큼, 누르면 저절로. 진행도(--tear)에 따라 빛이 새고 흔들린다.
  function tear(pk, best, dull, C) {
    return new Promise(resolve => {
      const tilt = pk.querySelector('.cp-pack-tilt');
      const R = D.RARITY[Math.max(0, best)];
      const hint = sceneEl.querySelector('.cp-hint');
      let p = 0, drag = null, auto = 0, done = false, last = performance.now();
      const seam = () => { const r = pk.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.11, w: r.width }; };
      const s0 = seam();
      const rum = C.own(sfx.loop('rumble', { intensity: dull ? 0.04 : 0.1 }));
      const rays = dull || reduce() ? null : C.own(fxB.rays(s0.x, s0.y, { colors: best === 4 ? D.RAINBOW : R.colors, count: 10 + best * 2, length: Math.max(innerWidth, innerHeight) * 0.85, width: 0.13, spin: 0.2, intensity: 0.02, fadeIn: 0.2, lazy: true }));
      let lastP = -1;   // 뜯는 정도가 바뀔 때만 빛·소리 값을 바꾼다(가만히 기다리는 동안은 빛이 30fps로 쉰다)
      const frame = now => {
        if (done || C.killed) return;
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (auto) p = Math.min(1, p + auto * dt);
        else if (!drag) p = Math.max(0, p - dt * 0.5);
        if (p !== lastP) {
          lastP = p;
          pk.style.setProperty('--tear', p.toFixed(3));
          rum?.set({ intensity: (dull ? 0.04 : 0.1) + p * (dull ? 0.25 : 0.85) });
          rays?.set({ intensity: 0.05 + p * (0.45 + best * 0.16) });
        }
        if (!reduce() && p > 0.02) {
          const j = (dull ? 1.2 : 1.8 + best * 0.9) * p;
          tilt.style.translate = `${((Math.random() - 0.5) * j).toFixed(2)}px ${((Math.random() - 0.5) * j).toFixed(2)}px`;
          tilt.style.rotate = `${((Math.random() - 0.5) * j * 0.4).toFixed(2)}deg`;
        }
        if (p >= 0.9) return finish();
        requestAnimationFrame(frame);
      };
      const go = () => {
        if (auto || done) return;
        auto = dull ? 1.5 : 1.0;   // 0.6~0.9초에 다 뜯김
        hint?.classList.add('cp-gone');
      };
      const down = e => { if (done) return; drag = { x: e.clientX, y: e.clientY, moved: 0 }; try { pk.setPointerCapture(e.pointerId); } catch { /* 무시 */ } };
      const move = e => {
        if (!drag || done) return;
        const dx = e.clientX - drag.x;
        drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(e.clientY - drag.y));
        if (drag.moved > 8) hint?.classList.add('cp-gone');
        p = Math.max(p, Math.min(1, Math.abs(dx) / (seam().w * 0.8)));
      };
      const up = () => { if (!drag) return; const click = drag.moved < 8; drag = null; if (click) go(); };
      const key = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); go(); } };
      const cleanup = () => {
        pk.removeEventListener('pointerdown', down); pk.removeEventListener('pointermove', move);
        pk.removeEventListener('pointerup', up); pk.removeEventListener('pointercancel', up);
        pk.removeEventListener('keydown', key);
        tilt.style.translate = ''; tilt.style.rotate = '';
      };
      function finish() {
        done = true; cleanup();
        C.drop(rum, 0.08);
        pk.style.setProperty('--tear', '1');
        const s = seam();
        const top = pk.querySelector('.cp-pack-top');
        C.anim(top, [{ transform: `translate(${s.w * 0.45}px,${-s.w * 1.1}px) rotate(${dull ? 18 : 42}deg)`, opacity: 0 }], { duration: dull ? 900 : 650, easing: EASE.out });
        if (dull) {
          sfx.play('tear', { dull: true });
          fxF.burst(s.x, s.y, { colors: ['#8d929b', '#b9bdc4', '#6c7078'], count: 18, shape: 'dot', speed: [30, 150], gravity: 260, drag: 2.6, size: [1.5, 3.2], life: [0.5, 1.0] });
        } else {
          const cs = best === 4 ? D.RAINBOW : R.colors;
          sfx.play('tear');
          sfx.play('boom', { size: 0.3 + best * 0.14 });
          fxF.flash({ color: best >= 3 ? '#fff6d8' : '#e8f4ff', alpha: 0.28 + best * 0.1, life: 0.35 });
          fxF.burst(s.x, s.y, { colors: cs, count: 60 + best * 30, shape: 'spark', speed: [220, 760], angle: -Math.PI / 2, spread: Math.PI * 1.15, gravity: 520, life: [0.5, 1.1] });
          fxF.burst(s.x, s.y, { colors: ['#ffffff', ...cs], count: 20 + best * 8, shape: 'star', speed: [80, 320], life: [0.6, 1.3] });
          fxF.ring(s.x, s.y, { color: best === 4 ? '#ffffff' : R.color, maxR: 200 + best * 70, width: 5, life: 0.6 });
          rays?.set({ intensity: 1.1 + best * 0.1 });
          shake(pk, { intensity: 5 + best * 2, duration: 0.35 });   // 기울기 판(tilt)은 transition이 흔들림을 삼킨다
        }
        resolve({ rays });
      }
      pk.addEventListener('pointerdown', down); pk.addEventListener('pointermove', move);
      pk.addEventListener('pointerup', up); pk.addEventListener('pointercancel', up);
      pk.addEventListener('keydown', key);
      C.onKill(() => { if (!done) { done = true; cleanup(); resolve(null); } });
      pk.focus({ preventScroll: true });
      requestAnimationFrame(frame);
    });
  }

  // 카드가 팩 위로 솟았다가 줄 자리로 날아간다. 팩은 아래로 떨어진다.
  async function emerge(pk, nodes, best, dull, C, rays) {
    const pr = pk.getBoundingClientRect();
    const px = pr.left + pr.width / 2, py = pr.top + pr.height * 0.5;
    const step = reduce() ? 0 : 110, dur = reduce() ? 250 : 760;
    sfx.play('whoosh', { duration: 0.7 });
    nodes.forEach((n, i) => sfx.play('thud', { when: (i * step + dur * 0.92) / 1000 }));
    const flights = nodes.map((n, i) => {
      const c = center(n);
      const dx = px - c.x, dy = py - c.y, s = Math.min(0.9, (pr.width * 0.78) / c.r.width);
      const rot = (i - (nodes.length - 1) / 2) * 3;
      return C.anim(n, [
        { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: 0 },
        { transform: `translate(${dx}px,${dy - pr.height * 0.62}px) scale(${s}) rotate(${rot}deg)`, opacity: 1, offset: 0.38 },
        { transform: 'none', opacity: 1 }
      ], { duration: dur, delay: i * step, easing: EASE.out, fill: 'both' });
    });
    C.anim(pk, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(55vh) rotate(9deg) scale(.9)', opacity: 0 }], { duration: 760, delay: 220, easing: EASE.in });
    if (rays) setTimeout(() => C.drop(rays, 0.9), 380);
    await Promise.all(flights);
  }

  /* ───────── 3a. ebuTuoY 팩: 뒤집기 ───────── */
  function ebuFlow(pack, nodes, C) {
    const hint = sceneEl.querySelector('.cp-hint');
    hint.classList.remove('cp-gone');
    hint.innerHTML = `카드를 눌러 뒤집으세요 <span>${matchMedia('(max-width: 720px)').matches ? '마지막 카드가' : '맨 오른쪽이'} 가장 깊어요${TOUCH ? '' : ' · <kbd>Space</kbd> 다음 장'}</span>`;   // 좁은 화면은 카드가 두 줄로 쌓여 마지막 카드가 맨 아래
    const tools = sceneEl.querySelector('.cp-tools');
    tools.innerHTML = '<button class="cp-btn cp-btn--ghost" type="button" data-flipall>모두 뒤집기</button>';
    tools.querySelector('[data-flipall]').addEventListener('click', () => flipAll(pack, nodes, C));
    nodes.forEach((n, i) => {
      const c = pack.cards[i];
      setTimeout(() => n.classList.add('cp-hinted'), reduce() ? 0 : 150 + i * 130);  // 뒷면에 등급 빛
      attachTilt(n, { max: 14, onEnter: () => sfx.play('hover') });
      const act = () => { if (n.dataset.busy) return; if (n.dataset.state === 'up') inspect(c, n); else flipCard(n, c, pack, nodes, C); };
      n.addEventListener('click', act);
      n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
    });
    say(`카드 ${nodes.length}장이 나왔어요. 가장 깊은 카드는 ${D.RARITY[pack.best].name}이에요.`);
    nodes[0].focus({ preventScroll: true });
  }
  const nap = ms => new Promise(r => setTimeout(r, ms));
  async function flipAll(pack, nodes, C) {
    for (let i = 0; i < nodes.length; i++) {
      if (C.killed) return;
      // 그사이 크게 보기·영상을 열었으면 닫힐 때까지 기다렸다가 이어서 뒤집는다
      while ((overlay || diveC || player) && !C.killed) await nap(200);
      if (C.killed) return;
      if (nodes[i].dataset.state !== 'down') continue;
      await flipCard(nodes[i], pack.cards[i], pack, nodes, C);
      await C.wait(160);
    }
  }
  async function flipCard(n, c, pack, nodes, C) {
    if (!C || C.killed || n.dataset.state !== 'down' || n.dataset.busy || diveC || overlay || player) return;
    if (c.r >= 3) return dive(n, c, pack, nodes, C);   // '계속'을 누를 때까지 기다린다
    n.dataset.busy = '1';   // 다 뒤집혀 도감에 들어갈 때까지는 크게 보기·두 번째 뒤집기를 받지 않는다
    n.dataset.state = 'flipping';
    const { x, y } = center(n);
    if (c.r === 2 && !reduce()) {      // 영웅: 들썩이다 뒤집힘
      n.classList.add('cp-charge');
      sfx.play('riser', { duration: 0.55 });
      await shake(n, { intensity: 5, duration: 0.5 });
      n.classList.remove('cp-charge');
      if (C.killed) return;
    }
    sfx.play('flip', { index: Math.min(4, c.r + 1) });
    const dur = reduce() ? 200 : [430, 520, 620][c.r];
    n.dataset.state = 'up';
    const a = n.querySelector('.cp-flip').animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(205deg)', offset: 0.72 }, { transform: 'rotateY(180deg)' }], { duration: dur, easing: 'cubic-bezier(.3,.6,.3,1)' });
    setTimeout(() => revealFx(c, x, y, C), dur * 0.42);
    await a.finished.catch(() => {});
    if (C.killed) return;   // 그사이 닫거나 다른 화면으로 갔으면 여기서 끝(다음 화면에 결과가 새지 않게)
    delete n.dataset.busy;
    collect(n, c, pack, nodes, C);
  }
  function revealFx(c, x, y, C) {
    if (!isOpen || C?.killed) return;   // 뒤집는 도중에 닫았으면 조용히
    const R = D.RARITY[c.r];
    sfx.play('reveal', { rarity: c.r });
    if (c.r === 0) {
      fxF.burst(x, y, { colors: R.colors, count: 16, shape: 'dot', speed: [40, 170], gravity: 140, life: [0.4, 0.8], size: [1, 2.4] });
    } else if (c.r === 1) {
      fxF.ring(x, y, { color: R.color, maxR: 150, width: 4, life: 0.55 });
      fxF.burst(x, y, { colors: R.colors, count: 36, shape: 'spark', speed: [150, 460], life: [0.4, 0.9] });
    } else {
      fxF.glow(x, y, { color: R.color, radius: 260, intensity: 0.9, life: 0.9 });
      fxF.ring(x, y, { color: R.color, maxR: 230, width: 5, life: 0.7 });
      fxF.burst(x, y, { colors: R.colors, count: 60, shape: 'star', speed: [90, 380], life: [0.6, 1.2] });
      fxF.burst(x, y, { colors: R.colors, count: 50, shape: 'spark', speed: [200, 620], life: [0.4, 0.9] });
      if (!reduce()) { const p = C.own(fxB.pillar(x, { colors: R.colors, width: 150, intensity: 0.95 })); setTimeout(() => C.drop(p, 0.7), 700); }
      sfx.play('sparkle');
    }
  }
  // 다섯 장이 다 앞면이면 '연 팩' — 요약을 보기 전에 떠나도(마지막 다이브 설명에서 도감·닫기·새로 고침) 남는다
  function markOpened(pack, nodes) {
    if (!pack || book.opened.includes(pack.i) || !nodes.every(x => x.dataset.state === 'up' && !x.dataset.busy)) return;
    book.opened.push(pack.i); D.saveBook(book);
  }
  function collect(n, c, pack, nodes, C) {
    const isNew = !book.got[c.key];
    if (isNew) { book.got[c.key] = Date.now(); D.saveBook(book); n.classList.add('cp-is-new'); }
    markOpened(pack, nodes);
    const R = D.RARITY[c.r];
    n.setAttribute('aria-label', `${R.name} 카드, 수심 ${D.fmtDepth(R.depth)}, ${c.kindLabel}: ${c.title}. 눌러서 크게 보기`);
    say(`${R.name}! ${c.kindLabel}. ${c.title}`);
    meter();
    focusNext(n, nodes);
    if (nodes.every(x => x.dataset.state === 'up' && !x.dataset.busy)) afterEbu(pack, nodes, C);
  }
  // 키보드로 뒤집었다면 다음 안 뒤집은 카드로 초점을 옮긴다(Space·Enter를 계속 누르면 차례로)
  function focusNext(n, nodes) {
    if (overlay || player) return;   // 위에 크게 보기·영상이 떠 있으면 초점을 건드리지 않는다
    const a = document.activeElement;
    if (a && a !== n && a !== document.body && root.contains(a) && !a.classList.contains('cp-skip')) return;
    const nx = nodes.find(x => x.dataset.state === 'down');
    (nx || n).focus({ preventScroll: true });
  }
  function afterEbu(pack, nodes, C) {
    if (!C || C.killed || C.summed) return;   // 팩 하나에 한 번만
    C.summed = true;
    markOpened(pack, nodes);   // 대개 이미 적혀 있다(collect·collectQuiet)
    const R = D.RARITY[pack.best];
    const left = packsLeft();
    const fresh = nodes.filter(n => n.classList.contains('cp-is-new')).length;
    sceneEl.querySelector('.cp-tools').innerHTML = '';
    const hint = sceneEl.querySelector('.cp-hint');
    hint.innerHTML = '카드를 누르면 크게 보고 영상도 볼 수 있어요';
    const after = sceneEl.querySelector('.cp-after');
    after.innerHTML = `
      <div class="cp-sum" style="--rc:${R.color}">
        <div class="cp-stats">
          <span>이번 팩 최고<b class="cp-c-r${pack.best}">${R.name} · ${D.fmtDepth(R.depth)}</b></span>
          <span>새 카드<b>${fresh}장</b></span>
          <span>도감<b>${gotCount()}/${total}</b></span>
        </div>
        <div class="cp-btns">
          ${left ? `<button class="cp-btn cp-btn--pri" type="button" data-act="next">다음 팩 열기 <small>남은 ${left}</small></button>` : `<button class="cp-btn cp-btn--pri" type="button" data-act="dex">도감 완성 보기</button>`}
          <button class="cp-btn" type="button" data-act="dex">도감</button>
          <button class="cp-btn cp-btn--ghost" type="button" data-act="select">팩 고르기</button>
        </div>
      </div>`;
    if (!reduce()) after.firstElementChild.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: EASE.out });
    setTimeout(() => {
      if (!isOpen || overlay || player || !after.isConnected) return;
      after.querySelector('.cp-btn--pri')?.focus({ preventScroll: true });
      const r = after.getBoundingClientRect(), s = sceneEl.getBoundingClientRect();   // .cp-after 자체는 움직이지 않으니 자리 그대로
      if (r.bottom > s.bottom - 4) sceneEl.scrollTo({ top: sceneEl.scrollTop + (r.bottom - s.bottom) + 16, behavior: reduce() ? 'auto' : 'smooth' });
    }, 60);
  }

  /* ───────── 3b. 전설·신화: 심해 다이브 ───────── */
  async function dive(n, c, pack, nodes, F) {
    if (diveC) return;
    const C = diveC = makeClock();
    F?.onKill(() => C.kill());   // 팩 흐름이 끊기면 다이브도 같이 멈춘다
    const R = D.RARITY[c.r], mythic = c.r === 4, target = R.depth;
    const cs = mythic ? D.RAINBOW : R.colors;
    n.dataset.state = 'diving';
    n.classList.add('cp-away');
    const row = n.parentElement;
    row.classList.add('cp-dim');
    sceneEl.querySelector('.cp-tools').classList.add('cp-gone');
    sceneEl.querySelector('.cp-hint').classList.add('cp-gone');
    const layer = document.createElement('div');
    layer.className = `cp-dive cp-dive--r${c.r}`;
    layer.style.setProperty('--rc', R.color);
    layer.innerHTML = `
      <div class="cp-gauge" aria-hidden="true"><span class="cp-gauge-k">수심</span><b class="cp-gauge-n">0</b><span class="cp-gauge-u">m</span></div>
      <div class="cp-zone" aria-hidden="true"></div>
      <div class="cp-lines" aria-hidden="true"></div>
      <div class="cp-chips" aria-hidden="true"></div>
      <div class="cp-bigwrap"><div class="cp-big"></div><div class="cp-detail" hidden></div></div>
      <button class="cp-btn cp-btn--ghost cp-skip" type="button">건너뛰기 <kbd>Esc</kbd></button>`;
    mountLayer(layer);
    overlay = { layer, card: c, from: n, dive: true };
    const big = cardEl(c, { total, size: 'big' });
    layer.querySelector('.cp-big').append(big);
    const skipBtn = layer.querySelector('.cp-skip');
    skipBtn.addEventListener('click', () => C.skip());
    layer.dataset.phase = 'lift';
    layer.addEventListener('pointerdown', e => { if (!e.target.closest('.cp-detail,.cp-skip') && /^(lift|descent)$/.test(layer.dataset.phase)) C.skip(); });
    skipBtn.focus({ preventScroll: true });
    ambientLevel(0.2);
    say(`${R.name} 카드! 수심 ${D.fmtDepth(target)}까지 내려가요.`);

    // 1) 줄에서 가운데로 들어 올리기
    const from = n.getBoundingClientRect(), to = big.getBoundingClientRect();
    sfx.play('whoosh', { duration: 0.6 });
    big.classList.add('cp-charge');
    await C.anim(big, [{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width})` }, { transform: 'none' }], { duration: 620, easing: EASE.out });
    if (C.killed) return;

    // 2) 내려가기: 수심 숫자·물방울·소나·층 이름
    const bx = center(big).x;
    const secs = reduce() ? 0.01 : (mythic ? 3.6 : 2.8);
    layer.dataset.phase = 'descent';
    const pil = C.own(fxB.pillar(bx, { colors: cs, width: 130, intensity: 0.2, fadeIn: 0.4 }));
    if (!C.skipping && !reduce()) {   // 움직임 줄이기: 내려가는 장면 없이 바로 도착
      sfx.play('riser', { duration: secs + 0.25 });
      const dv = sfx.loop('dive', { depth: 0 });
      let stream = fxB.stream({ colors: ['#d6f3ff', '#9ad9ff', '#ffffff'], kind: 'bubble', count: 80, speed: 240 });
      let streak = false;
      const gn = layer.querySelector('.cp-gauge-n'), zone = layer.querySelector('.cp-zone'), lines = layer.querySelector('.cp-lines');
      const layers = D.RARITY.filter(L => L.depth <= target);
      let li = 0, nextK = 1000, lastTick = 0;
      await new Promise(res => {
        const t0 = performance.now();
        const step = now => {
          if (C.skipping || C.killed) return res();
          const t = Math.min(1, (now - t0) / (secs * 1000));
          const e = Math.pow(t, 1.65);                  // 점점 빨리
          const d = Math.round((e * target) / 10) * 10;
          gn.textContent = D.fmtNum(d);
          root.style.setProperty('--dv', e.toFixed(3));
          big.style.setProperty('--jit', t.toFixed(3));
          stream.set({ speed: 240 + e * 1700 });
          pil.set({ intensity: 0.2 + t * 0.75 });
          dv.set({ depth: e });
          if (!streak && t > 0.58) { stream.stop(0.25); stream = fxB.stream({ colors: cs, kind: 'streak', count: 110, speed: 1500 }); streak = true; }
          if (now - lastTick > 70 + (1 - t) * 90) { sfx.play('tick', { pitch: e }); lastTick = now; }
          while (li < layers.length && d >= layers[li].depth) {
            const L = layers[li++];
            zone.innerHTML = `<b style="color:${L.r === 4 ? '#ff9cf0' : L.color}">${D.fmtDepth(L.depth)}</b><span>${L.zone}</span>`;
            zone.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0.0, transform: 'translateY(-8px)' }], { duration: 900, easing: 'linear', fill: 'forwards' });
          }
          while (d >= nextK && nextK <= target) {
            sfx.play('sonar', { depth: e });
            const ln = document.createElement('div');
            ln.className = 'cp-dline';
            ln.innerHTML = `<span>${D.fmtDepth(nextK)}</span>`;
            lines.append(ln);
            ln.animate([{ transform: 'translateY(105vh)' }, { transform: 'translateY(-12vh)' }], { duration: 950, easing: 'linear' }).finished.then(() => ln.remove(), () => ln.remove());
            nextK += 1000;
          }
          if (t >= 1) return res();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      stream.stop(0.15);
      dv.stop(0.2);
    }
    if (C.killed) return;
    // 도착
    layer.dataset.phase = 'arrive';
    layer.querySelector('.cp-gauge-n').textContent = D.fmtNum(target);
    layer.querySelector('.cp-zone').innerHTML = `<b style="color:${mythic ? '#ff9cf0' : R.color}">${R.name}</b><span>${R.zone}</span>`;
    layer.querySelector('.cp-zone').getAnimations().forEach(a => a.cancel());
    layer.classList.add('cp-arrived');
    root.style.setProperty('--dv', '1');
    big.style.setProperty('--jit', '0');
    pil.set({ intensity: 0.35 });
    await C.wait(420);
    if (C.killed) return;

    // 3) 단서 세 개: 나라/본 사람 → 카테고리 → 채널
    const chips = layer.querySelector('.cp-chips');
    const chip = async (html, color) => {
      if (C.killed) return;
      const el = document.createElement('div');
      el.className = 'cp-clue';
      el.style.setProperty('--cc', color);
      el.innerHTML = html;
      chips.append(el);
      sfx.play('thud');
      const r = el.getBoundingClientRect();
      fxF.ring(r.left + r.width / 2, r.top + r.height / 2, { color, maxR: 120, width: 3, life: 0.45 });
      await C.anim(el, [{ opacity: 0, transform: 'translateY(-26px) scale(1.5)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE.back });
    };
    if (c.r === 3) {
      await chip(`${flagHTML(c.country, 'cp-clue-flag')}<span><small>나라</small><b>${D.esc(c.country?.name || c.tag)}</b></span>`, R.color);
      await C.wait(520);
    } else {
      await chip(`<span><small>이 영상을 본 사람</small><b><i data-count>0</i>명</b></span>`, '#ff7be6');
      const el = chips.querySelector('[data-count]');
      const goal = c.views || 0;
      const t0 = performance.now(), ms = C.skipping ? 1 : 900;
      await new Promise(res => {
        let lt = 0;
        const f = now => {
          const t = Math.min(1, (now - t0) / ms);
          el.textContent = D.fmtNum(Math.round(goal * (1 - Math.pow(1 - t, 3))));
          if (now - lt > 55 && t < 1) { sfx.play('tick', { pitch: t }); lt = now; }
          if (t >= 1 || C.skipping) { el.textContent = D.fmtNum(goal); return res(); }
          requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
      await C.wait(380);
    }
    const pl = D.planet(c.cat);
    await chip(`${pl ? `<img class="cp-clue-pl" src="${pl}" alt="">` : ''}<span><small>카테고리</small><b>${D.esc(D.catName(c.cat) || '영상')}</b></span>`, D.catColor(c.cat));
    await C.wait(460);
    await chip(`${c.avatar ? `<img class="cp-clue-ava" src="${D.esc(c.avatar)}" alt="">` : ''}<span><small>채널</small><b>${D.esc(c.channel || '?')}</b></span>`, '#cfe3ff');
    await C.wait(520);
    if (C.killed) return;

    // 4) 쾅 — 썸네일 공개
    layer.dataset.phase = 'slam';
    C.drop(pil, 0.4);
    const { x, y } = center(big);
    big.classList.remove('cp-charge');
    big.dataset.state = 'up';
    const fl = big.querySelector('.cp-flip').animate([{ transform: 'rotateY(0deg) scale(1)' }, { transform: 'rotateY(120deg) scale(1.25)', offset: 0.45 }, { transform: 'rotateY(200deg) scale(1.08)', offset: 0.8 }, { transform: 'rotateY(180deg) scale(1)' }], { duration: reduce() ? 200 : 700, easing: 'cubic-bezier(.25,.7,.3,1)' });
    setTimeout(() => {
      if (C.killed || !isOpen) return;   // 그 사이에 닫았으면 소리·빛을 내지 않는다
      sfx.play('boom', { size: 1 });
      sfx.play('reveal', { rarity: c.r });
      sfx.play('sparkle', { when: 0.26 });
      if (mythic) sfx.play('fanfare', { when: 0.65 });
      fxF.flash({ color: mythic ? '#fff4fe' : '#fff6dc', alpha: reduce() ? 0.25 : (mythic ? 0.72 : 0.6), life: 0.4 });   // 화면을 다 덮되 카드 글자가 금방 보이게
      fxF.ring(x, y, { color: mythic ? '#ffffff' : R.color, maxR: Math.max(innerWidth, innerHeight) * 0.6, width: 9, life: 0.8 });
      fxF.ring(x, y, { color: mythic ? '#ff7be6' : '#fff2c4', maxR: Math.max(innerWidth, innerHeight) * 0.35, width: 4, life: 0.6 });
      fxF.burst(x, y, { colors: cs, count: 150, shape: 'spark', speed: [300, 1100], gravity: 380, life: [0.6, 1.4] });
      fxF.burst(x, y, { colors: ['#ffffff', ...cs], count: 60, shape: 'star', speed: [120, 520], life: [0.8, 1.8] });
      fxF.burst(x, y, { colors: cs, count: 30, shape: 'shard', speed: [200, 700], gravity: 700, life: [0.8, 1.5] });
      fxF.confetti({ colors: mythic ? D.RAINBOW : ['#ffbf1f', '#fff0b3', '#ffffff', '#ff9500'], count: mythic ? 220 : 160, duration: 3.2 });
      fxF.slowmo(0.3, 1.3);
      if (overlay) overlay.rays = fxB.rays(x, y, { colors: cs, count: 16, length: Math.max(innerWidth, innerHeight), width: 0.14, spin: 0.12, intensity: 1.15, fadeIn: 0.15, lazy: true });
      shake(layer, { intensity: 14, duration: 0.6 });
    }, reduce() ? 0 : 280);
    await fl.finished.catch(() => {});
    if (C.killed) return;
    collectQuiet(n, c, pack, nodes);
    // 5) 설명 + 영상 보기. '계속'을 누르면 줄로 돌아가고, 그때 이 함수도 끝난다(모두 뒤집기가 기다림).
    layer.dataset.phase = 'detail';
    diveC = null;
    await C.wait(reduce() ? 0 : 450);
    if (C.killed || overlay?.layer !== layer) return;
    return new Promise(res => {
      const done = async () => { await backFromDive(layer, big, n, pack, nodes, F); res(); };
      overlay.onDone = done;
      showDetail(layer, big, c, done, { shift: true });
    });
  }
  function collectQuiet(n, c, pack, nodes) {
    const isNew = !book.got[c.key];
    if (isNew) { book.got[c.key] = Date.now(); D.saveBook(book); n.classList.add('cp-is-new'); }
    n.dataset.state = 'up';
    markOpened(pack, nodes);
    const R = D.RARITY[c.r];
    n.setAttribute('aria-label', `${R.name} 카드, 수심 ${D.fmtDepth(R.depth)}, ${c.kindLabel}: ${c.title}. 눌러서 크게 보기`);
    say(`${R.name}! 수심 ${D.fmtDepth(R.depth)}. ${c.kindLabel}. ${c.title}`);
    meter();
  }
  async function backFromDive(layer, big, n, pack, nodes, F) {
    if (layer.dataset.phase === 'leave' || !F || F.killed) return;
    const C = F;
    layer.dataset.phase = 'leave';
    layer.inert = true;   // 떠나는 층의 단추(영상 보기 등)에는 더 이상 키가 닿지 않는다
    overlay?.rays?.stop(0.5);
    const to = n.getBoundingClientRect(), fr = big.getBoundingClientRect();
    layer.classList.add('cp-leaving');
    sfx.play('whoosh', { duration: 0.5 });
    tweenVar(root, '--dv', 1, 0, 700);   // 수면으로 올라오기
    await C.anim(big, [{ transform: 'none' }, { transform: `translate(${to.left - fr.left}px,${to.top - fr.top}px) scale(${to.width / fr.width})` }], { duration: 520, easing: EASE.inOut });
    if (C.killed) return;   // 그사이 닫았으면 closeOverlay가 이미 치웠다
    layer.remove();
    if (overlay?.layer === layer) overlay = null;
    unlockScene();
    n.classList.remove('cp-away');
    n.parentElement?.classList.remove('cp-dim');
    sceneEl.querySelector('.cp-tools')?.classList.remove('cp-gone');
    sceneEl.querySelector('.cp-hint')?.classList.remove('cp-gone');
    ambientLevel(0.45);
    focusNext(n, nodes);
    if (nodes.every(x => x.dataset.state === 'up' && !x.dataset.busy)) afterEbu(pack, nodes, C);
  }

  /* ───────── 크게 보기(줄·도감에서) ───────── */
  function inspect(c, fromEl) {
    if (overlay || diveC || player) return;
    leaving?.();   // 닫히던 크게 보기가 남아 있으면 바로 치운다
    sfx.play('ui');
    const R = D.RARITY[c.r];
    const layer = document.createElement('div');
    layer.className = `cp-dive cp-inspect cp-dive--r${c.r}`;
    layer.style.setProperty('--rc', R.color);
    layer.dataset.phase = 'detail';
    layer.innerHTML = `<div class="cp-bigwrap"><div class="cp-big"></div><div class="cp-detail" hidden></div></div>`;
    mountLayer(layer);
    const big = cardEl(c, { total, size: 'big' });
    big.dataset.state = 'up';
    layer.querySelector('.cp-big').append(big);
    overlay = { layer, card: c, from: fromEl };
    fromEl.classList.add('cp-away');
    showDetail(layer, big, c, () => closeOverlay());   // 자리를 먼저 잡고
    const from = fromEl.getBoundingClientRect(), to = big.getBoundingClientRect();   // 그 자리로 날아오기
    big.animate([{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width})` }, { transform: 'none' }], { duration: reduce() ? 1 : 480, easing: EASE.out });
    layer.addEventListener('click', e => { if (e.target === layer || e.target.classList.contains('cp-bigwrap')) closeOverlay(); });
  }
  function closeOverlay(instant = false) {
    if (!overlay) return;
    if (overlay.dive && !instant) { overlay.onDone?.(); return; }   // 다이브는 '계속'과 같다
    const o = overlay; overlay = null;
    o.rays?.stop(0.4);
    o.layer.inert = true;   // 닫히는 층에는 더 이상 키·초점이 닿지 않는다(남은 초점으로 '영상 보기'가 눌리지 않게)
    let gone = false;
    const back = (refocus = false) => {
      if (gone) return;
      gone = true;
      if (leaving === back) leaving = null;
      o.layer.remove();
      if (overlay?.from !== o.from) o.from?.classList.remove('cp-away');
      if (!unlockScene()) return;   // 뒤 장면을 다시 만질 수 있게(초점을 돌려주기 전에)
      // 그사이 사용자가 위 막대 등으로 옮긴 초점은 그대로 둔다
      const a = document.activeElement;
      if (refocus && o.from?.isConnected && (!a || a === document.body || !root.contains(a))) try { o.from.focus({ preventScroll: true }); } catch { /* 무시 */ }
    };
    if (o.dive) { back(); o.from?.parentElement?.classList.remove('cp-dim'); return; }
    const big = o.layer.querySelector('.cp-big .cp-card');
    if (instant || !o.from?.isConnected || reduce()) { back(!instant); return; }
    const to = o.from.getBoundingClientRect(), fr = big.getBoundingClientRect();
    o.layer.classList.add('cp-leaving');
    leaving = back;
    big.animate([{ transform: 'none' }, { transform: `translate(${to.left - fr.left}px,${to.top - fr.top}px) scale(${to.width / fr.width})` }], { duration: 380, easing: EASE.inOut, fill: 'forwards' })
      .finished.then(() => back(true), () => back(true));
  }
  function showDetail(layer, big, c, onDone, { shift = false } = {}) {
    const R = D.RARITY[c.r];
    attachTilt(big, { max: 18 });
    big.classList.add('cp-live');
    const before = shift ? center(big) : null;
    const d = layer.querySelector('.cp-detail');
    const meta = [c.channel, c.views ? `조회수 ${D.fmtViews(c.views)}` : '', c.dur].filter(Boolean).map(D.esc).join(' · ');
    d.innerHTML = `
      <p class="cp-d-r"><b class="cp-c-r${c.r}">${R.name} · ${D.fmtDepth(R.depth)}</b><span>${R.zone} · ${D.esc(c.kindLabel)}</span></p>
      <h3 class="cp-d-t">${D.esc(c.title)}</h3>
      <p class="cp-d-m">${meta}</p>
      ${c.reason ? `<blockquote class="cp-d-q"><small>왜 내 알고리즘과 반대일까</small>${D.esc(c.reason)}</blockquote>` : ''}
      <div class="cp-btns">
        <button class="cp-btn cp-btn--pri" type="button" data-watch>${c.ph ? '유튜브에서 찾아보기' : '▶ 영상 보기'}</button>
        ${c.ph ? '' : `<a class="cp-btn cp-btn--ghost" href="${D.esc(c.href)}" target="_blank" rel="noopener">유튜브에서 열기</a>`}
        <button class="cp-btn" type="button" data-done>${overlay?.dive ? '계속' : '닫기'}</button>
      </div>
      ${book.watched[c.key] ? '<p class="cp-d-w">이미 본 영상이에요 · 편향 지수에 반영됨</p>' : ''}`;
    d.hidden = false;
    layer.classList.add('cp-show-detail');
    // 설명이 붙으며 카드가 옆(좁은 화면은 위)으로 비켜난다: 그 이동을 부드럽게, 빛줄기도 따라간다
    if (before && !reduce()) {
      const after = center(big), dx = before.x - after.x, dy = before.y - after.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) {
        big.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 560, easing: EASE.out });
        const rays = overlay?.rays, t0 = performance.now();
        if (rays) {
          const f = now => {
            const t = Math.min(1, (now - t0) / 560), e = 1 - Math.pow(1 - t, 3);
            rays.set({ x: before.x - dx * e, y: before.y - dy * e });
            if (t < 1 && overlay?.rays === rays) requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        }
      }
    }
    d.querySelector('[data-watch]').addEventListener('click', () => watch(c));
    d.querySelector('[data-done]').addEventListener('click', () => { sfx.play('ui'); onDone(); });
    if (!reduce()) d.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: EASE.out });
    setTimeout(() => d.querySelector('[data-watch]')?.focus({ preventScroll: true }), 50);
    // 좁은 화면: 설명·단추가 화면 밖이면 거기까지 내려 준다
    setTimeout(() => {
      if (!layer.isConnected || layer.scrollHeight <= layer.clientHeight + 4) return;
      const y = d.offsetTop + d.offsetHeight - layer.clientHeight + 16;
      if (y > layer.scrollTop) layer.scrollTo({ top: y, behavior: reduce() ? 'auto' : 'smooth' });
    }, reduce() ? 0 : 620);
  }

  /* ───────── 영상 보기 ───────── */
  function watch(c) {
    if (c.ph || !c.id) { window.open(c.href, '_blank', 'noopener'); return; }
    sfx.play('ui');
    closePlayer(false);
    const p = document.createElement('div');
    p.className = 'cp-player';
    p.innerHTML = `<div class="cp-player-box"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(c.id)}?autoplay=1&rel=0&playsinline=1" title="${D.esc(c.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
      <div class="cp-player-bar"><span>${D.esc(c.title)}</span><a class="cp-btn cp-btn--ghost" href="${D.esc(c.href)}" target="_blank" rel="noopener">유튜브에서 보기</a><button class="cp-btn" type="button" data-close>닫기</button></div>`;
    root.append(p);
    player = p;
    playerInert = [...root.children].filter(ch => ch !== p && !ch.inert && !ch.classList.contains('cp-sr'));
    playerInert.forEach(ch => { ch.inert = true; });   // 영상 뒤로는 Tab이 새지 않게
    ambientOff(true); ambient.hum?.set({ level: 0 });   // 보는 동안 바다 빛·소리는 쉰다
    p.querySelector('[data-close]').addEventListener('click', () => closePlayer());
    p.querySelector('a.cp-btn')?.addEventListener('click', () => {
      window.Taste?.startTrip?.({ id: c.id, cat: c.cat, kind: c.kind, title: c.title });
    });
    p.addEventListener('click', e => { if (e.target === p) closePlayer(); });
    p.querySelector('[data-close]').focus({ preventScroll: true });
    if (!book.watched[c.key]) { book.watched[c.key] = 1; D.saveBook(book); }
    try { onWatch?.(c); } catch (e) { console.warn('카드팩: 탐험 기록 실패', e); }
  }
  function closePlayer(restore = true) {
    if (!player) return;
    player.remove(); player = null;
    playerInert.forEach(ch => { ch.inert = false; });
    playerInert = [];
    if (!restore) return;
    ambientOn(); ambientLevel(ambientV);
    const w = root.querySelector('.cp-detail [data-watch]');
    w?.focus({ preventScroll: true });
  }

  /* ───────── 4. 내 알고리즘 팩: 중복 도장 ───────── */
  async function algoFlow(list, nodes, C) {
    const words = D.stampWords(list);
    const hint = sceneEl.querySelector('.cp-hint');
    hint.classList.remove('cp-gone');
    hint.innerHTML = '오늘의 맞춤 추천을 확인하는 중…';
    await C.wait(320);
    for (let i = 0; i < nodes.length; i++) {
      if (C.killed) return;
      const n = nodes[i];
      sfx.play('flip', { index: i });
      n.dataset.state = 'up';
      await C.anim(n.querySelector('.cp-flip'), [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { duration: reduce() ? 150 : 380, easing: EASE.out });
      await C.wait(150);
      stampOn(n, words[i], i + 1, i === nodes.length - 1, C);
      await C.wait(i === nodes.length - 1 ? 760 : 430);
    }
    if (C.killed) return;
    // 다섯 장이 가운데로 겹쳐 모임
    const row = sceneEl.querySelector('.cp-row');
    const rc = center(row);
    sfx.play('whoosh', { duration: 0.5 });
    await Promise.all(nodes.map((n, i) => {
      const c = center(n);
      return C.anim(n, [{ transform: 'none' }, { transform: `translate(${rc.x - c.x + (i - 2) * 10}px,${rc.y - c.y}px) rotate(${(i - 2) * 5}deg) scale(.88)` }], { duration: 560, delay: i * 45, easing: EASE.inOut });
    }));
    if (C.killed) return;
    sfx.play('thud');
    book.algo++; D.saveBook(book);
    const st = stats;
    const pct = Math.round(st.share * 100);
    hint.innerHTML = '';
    sceneEl.querySelector('.cp-after').innerHTML = `
      <div class="cp-verdict">
        <p class="cp-kicker">내 알고리즘 팩 결과 · 새 카드 0장</p>
        <h3>알고리즘은 <em>중복 카드</em>만 줘요</h3>
        <p>${st.n ? `내 피드 ${st.n}개 중 <b>${st.topSum}개(${pct}%)</b>가 ${D.esc(st.topNames.join('·'))}였어요.` : '내 피드는 늘 보던 것으로 채워져 있었어요.'} 몇 번을 까도 같은 카드예요.</p>
        <div class="cp-btns">
          <button class="cp-btn cp-btn--pri cp-btn--glow" type="button" data-act="ebu">ebuTuoY 팩 까기</button>
          <button class="cp-btn cp-btn--ghost" type="button" data-act="algo">알고리즘 팩 또 까기 <small>(또 중복)</small></button>
        </div>
      </div>`;
    const v = sceneEl.querySelector('.cp-verdict');
    if (!reduce()) v.animate([{ opacity: 0, transform: 'translateY(20px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: EASE.out });
    say('알고리즘은 중복 카드만 줘요. 새 카드 0장.');
    setTimeout(() => v.querySelector('.cp-btn--pri')?.focus({ preventScroll: true }), 60);
  }
  function stampOn(n, word, k, last, C) {
    const s = n.querySelector('.cp-stamp');
    s.querySelector('span').textContent = word;
    s.style.setProperty('--k', k);
    s.classList.add('cp-on');
    sfx.play('stamp', { n: k });
    setTimeout(() => {
      if (C?.killed) return;
      const { x, y } = center(n);
      fxF.burst(x, y, { colors: ['#ff5a5a', '#ffb0b0', '#ffffff'], count: 8 + k * 5, shape: 'dot', speed: [60, 180 + k * 40], gravity: 200, life: [0.3, 0.7] });
      shake(n, { intensity: 3 + k * 1.6, duration: 0.25 });
      if (last) shake(sceneEl, { intensity: 10, duration: 0.45 });
    }, 110);
  }

  /* ───────── 5. 도감 ───────── */
  function renderDex() {
    killFlow();
    setScene('dex');
    ambientLevel(0.6);
    const got = gotCount();
    const pct = total ? Math.round((got / total) * 100) : 0;
    const row = r => {
      const R = D.RARITY[r];
      const list = cards.filter(c => c.r === r);
      const g = list.filter(c => book.got[c.key]).length;
      return `<section class="cp-drow" data-r="${r}" style="--rc:${R.color}">
          <div class="cp-dlab"><b class="cp-c-r${r}">${R.name}</b><span>${D.fmtDepth(R.depth)}</span><small>${R.zone} · ${R.layer}</small><em>${g}/${list.length}</em></div>
          <div class="cp-dgrid">${list.map(c => book.got[c.key]
            ? `<button class="cp-mini" type="button" data-key="${D.esc(c.key)}" aria-label="${D.esc(`${R.name} No.${pad(c.no)} ${c.title}`)}">${c.thumb ? `<img src="${D.esc(c.thumb)}" alt="" loading="lazy" draggable="false">` : `<b>${D.esc(c.tag)}</b>`}${book.watched[c.key] ? '<i class="cp-mini-w">봤음</i>' : ''}<span>No.${pad(c.no)}</span></button>`
            : `<span class="cp-mini cp-mini--x" role="img" aria-label="아직 못 모은 카드 No.${pad(c.no)}"><b>?</b><span>No.${pad(c.no)}</span></span>`).join('')}</div>
        </section>`;
    };
    sceneEl.innerHTML = `
      <div class="cp-dex">
        <div class="cp-head">
          <p class="cp-kicker">${book.others ? '이 사람이 뽑아 둔 카드' : '알고리즘 밖 도감'}</p>
          <h2 class="cp-title">${got} <small>/ ${total}장</small></h2>
          <div class="cp-prog" role="progressbar" aria-label="도감 수집률" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
          <p class="cp-lead">${book.others ? (got ? `이 사람이 카드팩을 까서 모은 카드예요. 위로 갈수록 이 사람의 알고리즘에서 먼 카드예요.` : '이 사람은 아직 카드팩을 까지 않았어요.') : `위로 갈수록 내 알고리즘에서 먼 카드예요. 알고리즘 팩에서 나온 새 카드: <b>0장</b>${book.algo ? ` (${book.algo}번 깜)` : ''}`}</p>
        </div>
        ${[4, 3, 2, 1, 0].map(row).join('')}
        <footer class="cp-btns cp-dex-foot">${book.others
          ? `<button class="cp-btn cp-btn--pri" type="button" data-act="close">닫기</button>`
          : `<button class="cp-btn cp-btn--pri" type="button" data-act="select">팩 까러 가기</button>
          <button class="cp-btn cp-btn--ghost" type="button" data-act="reset">처음부터 다시</button>`}
        </footer>
      </div>`;
    sceneEl.querySelectorAll('.cp-mini[data-key]').forEach(b => b.addEventListener('click', () => {
      const c = cards.find(x => x.key === b.dataset.key);
      if (c) inspect(c, b);
    }));
    if (!reduce()) sceneEl.querySelectorAll('.cp-drow').forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: i * 70, easing: EASE.out, fill: 'backwards' }));
    sceneEl.querySelector('.cp-dex-foot .cp-btn--pri').focus({ preventScroll: true });
  }

  return {
    open, close,
    get isOpen() { return isOpen; },
    refresh(state) { if (isOpen && state) { killFlow(); load(state); meter(); D.viewingOthers() ? renderDex() : renderSelect(); } }
  };
}
