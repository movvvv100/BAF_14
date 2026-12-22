/* ═════════════════════════════════════════════════════════════
   카드팩 데이터
   - 분석 결과(STATE.sets)의 반대 영상 → 카드 → 5장짜리 팩
   - 희귀도 = 내 알고리즘에서 떨어진 거리 = 알고리즘 빙산의 수심
   - 내 알고리즘 팩은 내 피드(A.feed)에서 늘 보던 것만 뽑는다
   API는 부르지 않는다(이미 받은 결과만 씀).
   ═════════════════════════════════════════════════════════════ */
/* global CATS, CAT_COLOR, COUNTRY, KIND */

// 사이트 설정(data.js)의 전역 상수를 빌려 쓴다. 없으면 기본값.
const G = {
  cats: typeof CATS !== 'undefined' ? CATS : {},
  catColor: typeof CAT_COLOR !== 'undefined' ? CAT_COLOR : {},
  country: typeof COUNTRY !== 'undefined' ? COUNTRY : {},
  kind: typeof KIND !== 'undefined' ? KIND
    : { same: '같은 관심사, 다른 것', cat: '사각지대 인기', foreign: '해외 인기', other: '반대 입장', rookie: '마이너 · 방금 올라옴' }
};

export const RAINBOW = ['#ff4fd8', '#8a5cff', '#2ad4ff', '#3dffb0', '#ffe45c'];
// 빙산 층(explore.js LAYERS)과 같은 깊이·이름
export const RARITY = [
  { r: 0, kind: 'same',    name: '일반', en: 'COMMON',    depth: 50,   zone: '얕은 바다',     layer: '같은 관심사', color: '#9aa4b2', colors: ['#9aa4b2', '#e4ebf3'] },
  { r: 1, kind: 'other',   name: '희귀', en: 'RARE',      depth: 300,  zone: '박광층',        layer: '반대 입장',   color: '#3d9bff', colors: ['#3d9bff', '#a8d4ff', '#ffffff'] },
  { r: 2, kind: 'cat',     name: '영웅', en: 'EPIC',      depth: 1500, zone: '빛이 끊기는 곳', layer: '사각지대 인기', color: '#b45cff', colors: ['#b45cff', '#e3bdff', '#7a5cff'] },
  { r: 3, kind: 'foreign', name: '전설', en: 'LEGENDARY', depth: 4000, zone: '심해',          layer: '해외',        color: '#ffbf1f', colors: ['#ffbf1f', '#fff0b3', '#ff9500'] },
  { r: 4, kind: 'rookie',  name: '신화', en: 'MYTHIC',    depth: 8000, zone: '초심해대',      layer: '마이너 · 방금 올라옴', color: '#ff4fd8', colors: RAINBOW }
];
export const KIND_R = { same: 0, other: 1, cat: 2, foreign: 3, rookie: 4 };
export const PACK_SIZE = 5;

/* ───────── 작은 도구 ───────── */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtDepth = m => `${Number(m || 0).toLocaleString('ko-KR')}m`;
export const fmtNum = n => Number(n || 0).toLocaleString('ko-KR');
// app.js의 views()와 같은 모양(28만회, 2590만회)
export function fmtViews(n) {
  n = +n || 0;
  if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '억회';
  if (n >= 1e4) return (n / 1e4).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + '만회';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + '천회';
  return n + '회';
}
export const catName = id => G.cats[id] || '';
export const catColor = id => G.catColor[id] || '#8a93a6';
export const planet = id => (G.cats[id] ? `assets/planets/p${id}.webp` : '');

export function hash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// 시드 고정 난수(같은 분석이면 같은 팩 구성)
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ───────── 나라 ───────── */
export function countryCode(name) {
  return Object.keys(G.country).find(k => G.country[k] === name) || '';
}
export const flagEmoji = code => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65)) : '');
let flagOK = null;
// 국기 이모지가 색으로 그려지는지(윈도우 크롬은 글자 두 개로 나옴)
export function flagSupported() {
  if (flagOK !== null) return flagOK;
  flagOK = false;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.font = '26px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textBaseline = 'top';
    x.fillText('🇰🇷', 0, 2);
    const d = x.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 0 && (Math.abs(d[i] - d[i + 1]) > 40 || Math.abs(d[i + 1] - d[i + 2]) > 40)) { flagOK = true; break; }
    }
  } catch { /* 못 재면 글자 배지로 */ }
  return flagOK;
}

/* ───────── 카드 ───────── */
function catIdByName(name) {
  const k = Object.keys(G.cats).find(id => G.cats[id] === name);
  return k ? +k : 0;
}
function toCard(v, key, order) {
  const r = Number.isInteger(v.r) && v.r >= 0 && v.r <= 4 ? v.r : KIND_R[v.kind];   // v2: 점수로 매긴 등급 (js/anti.js grade)
  const ph = !!v.ph;
  const cat = +v.cat || (v.kind === 'cat' ? catIdByName(v.tag) : 0);
  const code = v.kind === 'foreign' ? countryCode(v.tag) : '';
  return {
    key, order, r, kind: v.kind, ph,
    id: ph ? '' : String(v.id),
    title: String(v.title || v.tag || '').trim(),
    channel: String(v.channel || '').trim(),
    avatar: v.avatar || '',
    thumb: ph ? '' : (v.thumb || `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg`),
    views: +v.views || 0, dur: v.dur || '', at: v.at || '',
    cat, tag: v.tag || '', reason: v.reason || '', q: v.q || '',
    country: code ? { code, name: v.tag } : (v.kind === 'foreign' && v.tag ? { code: '', name: v.tag } : null),
    kindLabel: (G.kind[v.kind] || '') + ((v.kind === 'foreign' || v.kind === 'cat') && v.tag ? ` · ${v.tag}` : ''),
    href: ph
      ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(v.q || v.tag || '')
      : 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id)
  };
}
// 반대 영상 묶음 → 카드 목록(같은 영상은 한 장). 번호는 흔한 것부터 001.
export function makeCards(state) {
  const sets = Array.isArray(state?.sets) ? state.sets : [];
  const seen = new Set(), out = [];
  let order = 0;
  sets.forEach(set => (Array.isArray(set) ? set : []).forEach(v => {
    if (!v || !(v.kind in KIND_R)) return;
    if (!v.ph && !v.id) return;
    const key = v.ph ? `ph:${v.kind}:${v.q || v.tag || ''}` : `v:${v.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(toCard(v, key, order++));
  }));
  out.sort((a, b) => a.r - b.r || a.order - b.order);
  out.forEach((c, i) => { c.no = i + 1; });
  return out;
}

/* ───────── 팩 ───────── */
// 5장씩. 첫 팩은 신화 확정(없으면 전설), 둘째 팩은 전설 — 발표 데모에서 처음 두 번이 가장 화려하게.
// 팩마다 영웅 이상 한 장, 나머지는 섞어서. 팩 안에서는 흔한 것 → 귀한 것 순(마지막 장이 최고).
export function makePacks(cards, seed) {
  const rnd = rng(seed);
  const by = [0, 1, 2, 3, 4].map(r => shuffle(cards.filter(c => c.r === r), rnd));
  const n = Math.max(1, Math.ceil(cards.length / PACK_SIZE));
  const packs = Array.from({ length: n }, () => []);
  const hits = [];
  if (by[4].length) hits.push(by[4].shift()); else if (by[3].length) hits.push(by[3].shift());
  if (by[3].length) hits.push(by[3].shift());
  hits.push(...shuffle([...by[4], ...by[3]], rnd));
  const rest = [...by[0], ...by[1]];
  // 대박을 받을 팩 순서: 0, 1 다음은 섞어서(대박 없는 팩이 뒤에 몰리지 않게)
  const order = [0, 1, ...shuffle(Array.from({ length: Math.max(0, n - 2) }, (_, i) => i + 2), rnd)].filter(i => i < n);
  hits.forEach((c, i) => { if (i < n) packs[order[i]].push(c); else rest.push(c); });
  // 영웅(보라)은 팩마다 하나씩 먼저
  for (const p of packs) if (by[2].length && p.length < PACK_SIZE) p.push(by[2].shift());
  const pool = shuffle([...rest, ...by[2]], rnd);
  for (const p of packs) while (p.length < PACK_SIZE && pool.length) p.push(pool.shift());
  for (const c of pool) { const p = packs.find(x => x.length < PACK_SIZE) || packs[packs.length - 1]; p.push(c); }
  return packs
    .filter(p => p.length)
    .map((p, i) => {
      const list = p.sort((a, b) => a.r - b.r || a.no - b.no);
      return { i, cards: list, best: list.reduce((m, c) => Math.max(m, c.r), 0) };
    });
}

/* ───────── 내 알고리즘 팩 ───────── */
export function feedStats(A) {
  const counts = Object.entries(A?.catCount || {}).map(([c, k]) => [+c, +k || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const n = +A?.n || counts.reduce((s, x) => s + x[1], 0) || 0;
  const top = counts.slice(0, 3);
  const topSum = top.reduce((s, x) => s + x[1], 0);
  return {
    n, topSum, share: n ? topSum / n : 0,
    topCats: top.map(x => x[0]), topNames: top.map(x => catName(x[0])).filter(Boolean),
    topChannel: String(A?.topChannels?.[0]?.name || '').replace(/^\(샘플\)\s*/, ''),
    catKinds: counts.length
  };
}
// 늘 보던 카테고리에서 5장(열 때마다 다르게 섞음)
export function makeAlgoPack(A) {
  const st = feedStats(A);
  const feed = (Array.isArray(A?.feed) ? A.feed : []).filter(f => f && (f.t || f.title));
  const main = st.topCats[0];
  let pool = shuffle(feed.filter(f => +f.cat === main));
  if (pool.length < PACK_SIZE) pool = pool.concat(shuffle(feed.filter(f => +f.cat !== main && st.topCats.includes(+f.cat))));
  if (pool.length < PACK_SIZE) pool = pool.concat(shuffle(feed.filter(f => !st.topCats.includes(+f.cat))));
  let list = pool.slice(0, PACK_SIZE).map((f, i) => ({
    key: `algo:${i}`, algo: true, r: -1,
    title: String(f.t || f.title || '').trim(), channel: String(f.ch || f.channel || '').trim(), cat: +f.cat || main || 0
  }));
  // 피드 목록이 없던 옛 결과: 자주 나온 채널 이름으로
  if (!list.length) {
    const chs = (A?.topChannels || []).map(c => String(c.name || '').replace(/^\(샘플\)\s*/, '')).filter(Boolean);
    list = Array.from({ length: PACK_SIZE }, (_, i) => ({
      key: `algo:${i}`, algo: true, r: -1,
      title: `${chs[i % Math.max(1, chs.length)] || '늘 보던 채널'}의 새 영상`, channel: chs[i % Math.max(1, chs.length)] || '', cat: main || 0
    }));
  }
  return list;
}
// 도장 문구: 점점 과장되게
export function stampWords(list) {
  const seenCh = new Set();
  return list.map((c, i) => {
    const again = c.channel && seenCh.has(c.channel);
    if (c.channel) seenCh.add(c.channel);
    if (i === 0) return '이미 봄';
    if (i === list.length - 1) return `중복 ×${list.length}`;
    if (again) return `또 ${c.channel.length > 8 ? c.channel.slice(0, 7) + '…' : c.channel}!`;
    if (i === 2 && catName(c.cat)) return `또 ${catName(c.cat).split('/')[0]}!`;
    return i === 1 ? '중복!' : '또 중복!';
  });
}

/* ───────── 도감 저장(브라우저 localStorage) ───────── */
const KEY = 'ebutuoy.cardpack';
// 다른 사람 보고서를 보는 중(js/viewer.js)에는 내 도감을 덮어쓰지 않게 따로 저장
const bookKey = () => (typeof document !== 'undefined' && document.documentElement.dataset.viewing) ? KEY + '.others' : KEY;
export function signature(state, cards) {
  return hash(`${state?.at || ''}|${cards.map(c => c.key).join(',')}`).toString(36);
}
export const viewingOthers = () => typeof document !== 'undefined' && !!document.documentElement.dataset.viewing;
export function loadBook(sig) {
  let s = null;
  // 다른 사람 보고서: 그 사람이 뽑아 둔 도감(js/viewer.js가 window.__viewBook에 넣어 둠)을 읽기 전용으로
  if (viewingOthers()){
    const v = (typeof window !== 'undefined' && window.__viewBook) || {};
    return { sig, opened: Array.isArray(v.opened) ? v.opened : [], got: v.got && typeof v.got === 'object' ? v.got : {}, watched: v.watched || {}, algo: +v.algo || 0, v: 1, others: true };
  }
  try { s = JSON.parse(localStorage.getItem(bookKey()) || 'null'); } catch { s = null; }
  if (!s || s.sig !== sig || typeof s.got !== 'object' || !Array.isArray(s.opened)) s = { sig, opened: [], got: {}, watched: {}, algo: 0, v: 1 };
  s.watched = s.watched || {};
  s.algo = +s.algo || 0;
  return s;
}
export function saveBook(s) {
  if (s?.others || viewingOthers()) return;   // 남의 도감은 저장하지 않음
  try { localStorage.setItem(bookKey(), JSON.stringify(s)); } catch { /* 사생활 보호 모드 등 */ }
  // 익명으로 공유한 보고서라면 뽑은 카드도 같이 올라가게(js/viewer.js가 받음)
  try { dispatchEvent(new CustomEvent('ebutuoy:cardbook', { detail: { got: s.got, opened: s.opened, watched: s.watched, algo: s.algo } })); } catch { /* 무시 */ }
}
export function getMuted() { try { return localStorage.getItem(KEY + '.mute') === '1'; } catch { return false; } }
export function setMuted(m) { try { localStorage.setItem(KEY + '.mute', m ? '1' : '0'); } catch { /* 무시 */ } }
