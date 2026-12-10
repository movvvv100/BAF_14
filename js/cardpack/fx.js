// 알고리즘 밖 카드팩 — 빛·입자 엔진 (Canvas 2D)
//
// 화면 전체를 덮는 캔버스 한 장에 빛과 입자를 그린다(pointer-events:none은 쓰는 쪽 CSS).
// - 좌표는 캔버스 CSS px(왼쪽 위 0,0), 시간은 초, 속도는 px/초.
// - 궤적은 닫힌 식으로 적분해 프레임이 떨어져도 같은 곳을 지난다.
// - 빛은 'lighter'로 더하고, 미리 그린 스프라이트·그라데이션(색별 캐시)을 늘려 붙인다.
// - rAF 루프 하나. 그릴 게 없으면 멈추고(fx.active=false), 새 효과가 오면 다시 돈다.
// - import 할 때는 아무것도 만들지 않는다(캔버스·리스너·rAF는 createFx·shake 안에서만).

export const RARITY_COLORS = [
  ['#9aa4b2'],
  ['#3d9bff'],
  ['#b45cff'],
  ['#ffbf1f'],
  ['#ff4fd8', '#8a5cff', '#2ad4ff', '#3dffb0', '#ffe45c']
];

const MAX_PARTICLES = 1500;
const TAU = Math.PI * 2;
const MAX_DT = 0.05;          // 탭이 숨었다 돌아와도 한 프레임은 여기까지만
const STEPS = 4;              // 여러 색 팔레트에서 이웃 색 사이 보간 단계
const FLOW = 1.2;             // 무지개가 흐르는 빠르기(초당 팔레트 색 수)
const SPARK_HEAD = 0.8;       // 불꽃 스프라이트에서 머리 자리(0 꼬리 → 1 끝)
const STREAK_T = 0.08;        // 불꽃 꼬리 길이 = 속도 × 이 시간
const WHITE = [255, 255, 255];
const LIGHT = '#fff1c9';      // 색을 안 주면 쓰는 따뜻한 흰 빛
const CONFETTI = ['#2fb344', '#ffbf1f', '#3d9bff', '#ff4fd8', '#ffffff'];

// 입자 종류와 그리는 차례(0 뒤 빛 · 1 고체 source-over · 2 앞 빛)
const SPARK = 0, DOT = 1, STAR = 2, SHARD = 3, EMBER = 4, CONF = 5, BUBBLE = 6, STREAK = 7, MOTE = 8, RISE = 9;
const SHAPES = { spark: SPARK, dot: DOT, star: STAR, shard: SHARD, ember: EMBER };
const PASS = [2, 2, 2, 1, 2, 1, 0, 0, 0, 2];
// 스프라이트 종류
const T_DOT = 0, T_SPARK = 1, T_STAR = 2, T_BUBBLE = 3, T_RAY = 4;
// 한 색 팔레트의 변주(0 기본 · 1 밝게 · 2 짙게 · 3 옅게) — 갓레이는 이 차례로 돌려 쓴다
const RAY_SLOTS = [0, 1, 0, 2, 0, 1, 0, 2];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const easeOut2 = t => 1 - (1 - t) * (1 - t);
const easeOut3 = t => 1 - (1 - t) ** 3;
const easeOut4 = t => 1 - (1 - t) ** 4;
const smooth = t => t * t * (3 - 2 * t);

function range(v, d) {
  if (typeof v === 'number' && Number.isFinite(v)) return [v, v];
  if (Array.isArray(v) && v.length) {
    const a = num(v[0], d[0]), b = num(v.length > 1 ? v[1] : v[0], d[1]);
    return a <= b ? [a, b] : [b, a];
  }
  return d;
}

// ── 색 ──
function parseColor(s) {
  s = String(s == null ? '' : s).trim();
  if (s[0] === '#') {
    let hx = s.slice(1);
    if (hx.length === 3 || hx.length === 4) hx = hx[0] + hx[0] + hx[1] + hx[1] + hx[2] + hx[2];
    const n = parseInt(hx.slice(0, 6), 16);
    if (hx.length >= 6 && !Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (m) return [clamp(Math.round(+m[1]), 0, 255), clamp(Math.round(+m[2]), 0, 255), clamp(Math.round(+m[3]), 0, 255)];
  return null;
}
const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function css(c, a = 1) {
  const al = a >= 1 ? 1 : a <= 0 ? 0 : Math.round(a * 10000) / 10000;
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${al})`;
}
// HSL로 색상만 돌린다(같은 등급 안에서 입자 색을 조금씩 다르게)
function shiftHue(c, deg, satMul = 1, lightMul = 1) {
  const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return c.map(v => v * lightMul);
  const l0 = (mx + mn) / 2, d = mx - mn;
  const s = Math.min(1, (l0 > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)) * satMul), l = l0 * lightMul;
  let hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hh = ((hh / 6 + deg / 360) % 1 + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => {
    t = (t % 1 + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255];
}

// ── 오프스크린 ──
let offscreenOk = null;
function newCanvas(w, h) {
  if (offscreenOk === null) {
    offscreenOk = false;
    try { offscreenOk = typeof OffscreenCanvas === 'function' && !!new OffscreenCanvas(1, 1).getContext('2d'); } catch (e) { offscreenOk = false; }
  }
  if (offscreenOk) return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
// 다 그린 스프라이트는 ImageBitmap으로 굳혀 둔다(drawImage가 가장 빠르다)
function settle(c) {
  if (typeof c.transferToImageBitmap === 'function') {
    try { return c.transferToImageBitmap(); } catch (e) { /* 캔버스 그대로 */ }
  }
  return c;
}
// 흰 알파 마스크 — fn(u, v)는 0..1 좌표에서 불투명도
function paintMask(w, h, fn) {
  const c = newCanvas(w, h), g = c.getContext('2d');
  const img = g.createImageData(w, h), d = img.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, i += 4) {
      const a = fn((x + 0.5) / w, v);
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = a <= 0 ? 0 : a >= 1 ? 255 : (a * 255 + 0.5) | 0;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function sparkAlong(u, pw, hk) {
  if (u <= SPARK_HEAD) return (u / SPARK_HEAD) ** pw;
  const d = (u - SPARK_HEAD) / (1 - SPARK_HEAD);
  return Math.exp(-d * d * hk);
}

// 스프라이트 모양: halo(색) + core(흰빛 섞은 심). mix = 심에 섞는 흰빛, gain = 심 세기
const MASKS = [
  { // 둥근 빛
    w: 64, h: 64, mix: 0.45, gain: 0.8,
    halo(u, v) {
      const x = u * 2 - 1, y = v * 2 - 1, r2 = x * x + y * y;
      return r2 >= 1 ? 0 : (0.6 * Math.exp(-r2 * 9) + 0.4 * Math.exp(-r2 * 2.8)) * (1 - r2);
    },
    core(u, v) {
      const x = u * 2 - 1, y = v * 2 - 1;
      return Math.exp(-(x * x + y * y) * 38);
    }
  },
  { // 불꽃: 오른쪽이 머리, 왼쪽으로 가늘어지며 사라지는 꼬리
    w: 128, h: 32, mix: 0.36, gain: 0.85,
    halo(u, v) {
      const y = v * 2 - 1, k = Math.min(1, u / SPARK_HEAD);
      const q = y / (0.36 + 0.64 * k ** 0.6), q2 = q * q;
      return q2 >= 1 ? 0 : sparkAlong(u, 1.7, 3.5) * Math.exp(-q2 * 3.2) * (1 - q2);
    },
    core(u, v) {
      const y = v * 2 - 1, k = Math.min(1, u / SPARK_HEAD);
      const q = y / (0.36 + 0.64 * k ** 0.6);
      return sparkAlong(u, 3.2, 6) * Math.exp(-q * q * 22);
    }
  },
  { // 4각 반짝이(대각선에 짧은 가시)
    w: 80, h: 80, mix: 0.6, gain: 0.9,
    halo(u, v) {
      const x = u * 2 - 1, y = v * 2 - 1, r2 = x * x + y * y;
      if (r2 >= 1) return 0;
      const ax = Math.abs(x), ay = Math.abs(y);
      const wx = 0.014 + 0.06 * (1 - ax), wy = 0.014 + 0.06 * (1 - ay);
      const sx = Math.exp(-(y * y) / (wx * wx)) * (1 - ax) ** 1.8;
      const sy = Math.exp(-(x * x) / (wy * wy)) * (1 - ay) ** 1.8;
      const d1 = (x + y) * Math.SQRT1_2, d2 = (x - y) * Math.SQRT1_2;
      const l1 = Math.max(0, 1 - Math.abs(d1) * 1.8), l2 = Math.max(0, 1 - Math.abs(d2) * 1.8);
      const wd = 0.035 * 0.035;
      const dg = 0.3 * (Math.exp(-(d2 * d2) / wd) * l1 * l1 + Math.exp(-(d1 * d1) / wd) * l2 * l2);
      const glow = 0.5 * Math.exp(-r2 * 16) + 0.15 * Math.exp(-r2 * 5);
      return Math.min(1, glow + sx + sy + dg) * (1 - r2 * r2);
    },
    core(u, v) {
      const x = u * 2 - 1, y = v * 2 - 1, r2 = x * x + y * y;
      const ax = Math.abs(x), ay = Math.abs(y), w = 0.012 * 0.012;
      return Math.min(1, Math.exp(-r2 * 70) + 0.6 * (Math.exp(-(y * y) / w) * Math.max(0, 1 - ax) ** 3 + Math.exp(-(x * x) / w) * Math.max(0, 1 - ay) ** 3));
    }
  },
  { // 물방울: 속이 빈 테두리 + 왼쪽 위 하이라이트
    w: 96, h: 96, mix: 0.9, gain: 1,
    halo(u, v) {
      const x = u * 2 - 1, y = v * 2 - 1, r = Math.sqrt(x * x + y * y);
      if (r >= 1) return 0;
      const d = r - 0.78;
      const rim = Math.exp(-(d * d) / 0.0049);
      const soft = 0.22 * Math.exp(-(d * d) / 0.03);
      const inner = r < 0.78 ? 0.05 + 0.12 * (r / 0.78) ** 6 : 0;
      const lit = 0.72 + 0.28 * clamp((x + y) * 0.6 + 0.4, 0, 1);
      return Math.min(1, rim * lit + soft + inner) * (1 - r ** 8);
    },
    core(u, v) {
      const x = u * 2 - 1, y = v * 2 - 1, r = Math.sqrt(x * x + y * y);
      const hx = x + 0.34, hy = y + 0.36;
      const spot = Math.exp(-(hx * hx + hy * hy) / 0.012);
      const d = r - 0.7;
      const arc = Math.exp(-(d * d) / 0.0025) * clamp(-(x + y) * 0.75, 0, 1) ** 2 * 0.75;
      const sx = x - 0.32, sy = y - 0.34;
      return Math.min(1, spot + arc + 0.35 * Math.exp(-(sx * sx + sy * sy) / 0.004));
    }
  },
  { // 빛기둥 쐐기: 왼쪽 가운데가 꼭짓점, 바깥으로 갈수록 투명, 가장자리는 부드럽게
    w: 384, h: 96, mix: 0.4, gain: 0.28,
    halo(u, v) {
      if (u < 0.003) return 0;
      const a = (v * 2 - 1) / u, a2 = a * a;
      if (a2 >= 1) return 0;
      const rise = u < 0.16 ? smooth(u / 0.16) : 1;
      return Math.exp(-a2 * 2.2) * (1 - a2) * rise * (1 - u) ** 1.25;
    },
    core(u, v) {
      if (u < 0.003) return 0;
      const a = (v * 2 - 1) / u;
      const rise = u < 0.16 ? smooth(u / 0.16) : 1;
      return Math.exp(-a * a * 7) * rise * (1 - u) ** 2.2;
    }
  }
];

class Particle {
  constructor() {
    this.kind = 0; this.dead = false;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.ax = 0; this.ay = 0; this.k = 0;
    this.size = 1; this.life = 1; this.age = 0; this.alpha = 1;
    this.pal = null; this.ci = 0; this.owner = null;
    this.rot = 0; this.vrot = 0; this.flip = 0; this.vflip = 0;
    this.ph = 0; this.f1 = 0; this.f2 = 0; this.a1 = 0; this.depth = 1; this.flag = 0;
    this.dx = 1; this.dy = 0;
    this.s0 = 0; this.s1 = 0; this.s2 = 0; this.s3 = 0; this.s4 = 0; this.s5 = 0;
  }
}

// 선형 저항 + 일정 가속을 닫힌 식으로 — dt를 어떻게 쪼개도 같은 궤적
function integrate(p, dt) {
  const k = p.k;
  if (k > 1e-5) {
    const e = Math.exp(-k * dt), ie = (1 - e) / k;
    const axk = p.ax / k, ayk = p.ay / k;
    p.x += p.vx * ie + axk * (dt - ie);
    p.y += p.vy * ie + ayk * (dt - ie);
    p.vx = p.vx * e + axk * (1 - e);
    p.vy = p.vy * e + ayk * (1 - e);
  } else {
    p.x += (p.vx + 0.5 * p.ax * dt) * dt;
    p.y += (p.vy + 0.5 * p.ay * dt) * dt;
    p.vx += p.ax * dt;
    p.vy += p.ay * dt;
  }
}

function motionQuery() {
  try { return typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null; } catch (e) { return null; }
}

// ── 흔들기 ──
const shaking = new WeakMap();

export function shake(el, { intensity = 8, duration = 0.5, reducedMotion } = {}) {
  if (!el || !el.style) return Promise.resolve();
  const prev = shaking.get(el);
  const mq = reducedMotion === undefined ? motionQuery() : null;
  const rm = reducedMotion === undefined ? !!(mq && mq.matches) : !!reducedMotion;
  const amp = num(intensity, 8), dur = num(duration, 0.5);
  if (rm || !(amp > 0) || !(dur > 0)) {
    if (prev) prev.finish(true);
    return Promise.resolve();
  }
  // 이미 흔들리는 중이면 처음 값을 이어받는다(끝나면 그 값으로 되돌림)
  const base = prev ? prev.base : el.style.transform;
  if (prev) prev.finish(false);
  return new Promise(resolve => {
    const t0 = performance.now();
    const f = [rand(10, 13), rand(13, 17), rand(9, 12), rand(15, 21), rand(6, 9)];
    const ph = f.map(() => rand(0, TAU));
    const tail = base && base !== 'none' ? ' ' + base : '';
    const st = { base, raf: 0, timer: 0, done: false, finish };
    function finish(restore) {
      if (st.done) return;
      st.done = true;
      if (st.raf) cancelAnimationFrame(st.raf);
      clearTimeout(st.timer);
      if (shaking.get(el) === st) shaking.delete(el);
      if (restore) el.style.transform = base;
      resolve();
    }
    function tick(now) {
      st.raf = 0;
      const sec = Math.max(0, now - t0) / 1000, t = sec / dur;
      if (t >= 1) { finish(true); return; }
      const k = (1 - t) * (1 - t) * amp, s = sec * TAU;
      const dx = k * (0.65 * Math.sin(s * f[0] + ph[0]) + 0.35 * Math.sin(s * f[1] + ph[1]));
      const dy = k * (0.65 * Math.sin(s * f[2] + ph[2]) + 0.35 * Math.sin(s * f[3] + ph[3]));
      const r = k * 0.14 * Math.sin(s * f[4] + ph[4]);
      el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${r.toFixed(3)}deg)${tail}`;
      st.raf = requestAnimationFrame(tick);
    }
    shaking.set(el, st);
    st.raf = requestAnimationFrame(tick);
    // 탭이 숨어 rAF가 멈춰도 끝나고 되돌아오게
    st.timer = setTimeout(() => finish(true), dur * 1000 + 400);
  });
}

const NOOP_HANDLE = Object.freeze({ set() {}, stop() {} });

function inertFx() {
  return {
    resize() {}, burst() {}, ring() {}, glow() {}, flash() {}, confetti() {}, park() {},
    rays: () => NOOP_HANDLE, dust: () => NOOP_HANDLE, pillar: () => NOOP_HANDLE, stream: () => NOOP_HANDLE,
    timeScale: 1, slowmo() {}, clear() {}, destroy() {}, active: false,
    quality: 'low', reducedMotion: true, particleCount: 0,
    stats: { particles: 0, effects: 0, emitters: 0, frames: 0, lastMs: 0, avgMs: 0, maxMs: 0 },
    resetStats() {}, shake: (el, o) => shake(el, o)
  };
}

export function createFx(canvas, { quality = 'auto', reducedMotion, maxDpr = 2 } = {}) {
  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return inertFx();

  let dead = false;
  let w = 0, h = 0, dpr = 1, q = 'high';
  const mq = reducedMotion === undefined ? motionQuery() : null;
  let rm = reducedMotion === undefined ? !!(mq && mq.matches) : !!reducedMotion;
  const onMotion = ev => { rm = !!ev.matches; };
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', onMotion);
    else if (mq.addListener) mq.addListener(onMotion);
  }
  let parked = false;   // park() 뒤에는 창 크기가 바뀌어도 그림판을 다시 만들지 않는다(다음 resize()까지)
  const onResize = () => { if (!parked) resize(); };
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', onResize, { passive: true });

  let raf = 0, last = 0, simTime = 0;
  let tsBase = 1, slow = null;
  let baseXf = false, solids = 0;
  const parts = [], spare = [], fxList = [], emitters = [];
  const pals = new Map(), masks = [];
  const st = { frames: 0, sum: 0, max: 0, last: 0 };
  const canConic = typeof ctx.createConicGradient === 'function';

  const factor = () => (rm ? 0.25 : q === 'low' ? 0.5 : 1);
  let warmId = 0, warmNext = 0;
  const idleOn = typeof requestIdleCallback === 'function';
  const later = cb => (idleOn ? requestIdleCallback(cb, { timeout: 400 }) : setTimeout(cb, 60));
  const unlater = id => (idleOn ? cancelIdleCallback(id) : clearTimeout(id));
  function warm() {
    warmId = 0;
    if (dead || warmNext >= MASKS.length) return;
    mask(warmNext++);
    warmId = later(warm);
  }
  const W = () => w || (typeof innerWidth === 'number' ? innerWidth : 0);
  const H = () => h || (typeof innerHeight === 'number' ? innerHeight : 0);

  function resolveQuality() {
    if (quality === 'low' || quality === 'high') return quality;
    const vw = typeof innerWidth === 'number' ? innerWidth : 1024;
    const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8;
    return vw < 700 || cores <= 4 ? 'low' : 'high';
  }

  function resize() {
    if (dead) return;
    parked = false;
    const r = canvas.getBoundingClientRect();
    const raw = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    const nd = Math.min(Math.max(0.5, num(+maxDpr, 2)), 2, raw);
    const nw = Math.max(0, r.width), nh = Math.max(0, r.height);
    const bw = Math.round(nw * nd), bh = Math.round(nh * nd);
    const wiped = canvas.width !== bw || canvas.height !== bh;
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    w = nw; h = nh; dpr = nd;
    q = resolveQuality();
    if (wiped) lastDraw = -1e9;   // 크기를 바꾸면 캔버스가 지워진다: 다음 프레임은 30fps 제한 없이 바로 그린다(창을 끄는 동안 빈 프레임이 끼지 않게)
  }

  // ── 팔레트 ──
  function toRgb(c) {
    const s = typeof c === 'string' ? c.trim() : '';
    let v = s ? parseColor(s) : null;
    if (!v && s) {
      // 'gold' 같은 이름은 캔버스에게 풀어 달라고 한다
      try { ctx.fillStyle = '#000'; ctx.fillStyle = s; v = parseColor(ctx.fillStyle); } catch (e) { v = null; }
    }
    return v || [255, 255, 255];
  }
  function palette(colors, fallback) {
    const list = Array.isArray(colors) && colors.length ? colors : typeof colors === 'string' && colors ? [colors] : fallback;
    const key = list.join('|');
    let p = pals.get(key);
    if (p) return p;
    const base = list.map(toRgb);
    const flow = base.length > 1;
    let ramp, weights = null;
    if (flow) {
      // 무지개: 이웃 색 사이를 보간한 고리 — 입자는 이 고리를 따라 색이 흐른다
      ramp = [];
      for (let i = 0; i < base.length; i++) {
        for (let s = 0; s < STEPS; s++) ramp.push(mixRgb(base[i], base[(i + 1) % base.length], s / STEPS));
      }
    } else {
      // 한 색: 밝게·짙게 변주를 섞어 단조롭지 않게(옅은 색은 막 태어난 불꽃에만)
      const c = base[0];
      ramp = [c, mixRgb(c, WHITE, 0.2), shiftHue(c, -10, 1.15, 0.9), mixRgb(c, WHITE, 0.55)];
      weights = [0.5, 0.8, 1, 1];
    }
    p = { key, base, flow, ramp, K: ramp.length, n: base.length, slots: flow ? base : ramp, weights, spr: [[], [], [], [], []], res: {}, shade: [] };
    pals.set(key, p);
    return p;
  }
  function pickCi(pal) {
    if (pal.flow) return Math.random() * pal.K;
    const r = Math.random(), wt = pal.weights;
    for (let i = 0; i < wt.length; i++) if (r < wt[i]) return i;
    return 0;
  }
  function rampIdx(p) {
    const pal = p.pal;
    if (!pal.flow) return p.ci;
    return ((p.ci + p.age * FLOW * STEPS) % pal.K) | 0;
  }
  // 터지는 입자: 한 색이면 막 태어나 옅은 빛 → 제 색 → 식으며 짙은 색
  function heatIdx(p, t) {
    const pal = p.pal;
    if (pal.flow) return ((p.ci + p.age * FLOW * STEPS) % pal.K) | 0;
    return t < 0.1 ? 3 : t > 0.62 && p.ci === 0 ? 2 : p.ci;
  }
  function lightRgb(pal, phase) {
    if (!pal.flow) return pal.base[0];
    const n = pal.n;
    let f = phase % n;
    if (f < 0) f += n;
    const i = f | 0;
    return mixRgb(pal.base[i], pal.base[(i + 1) % n], f - i);
  }

  // ── 스프라이트·그라데이션 캐시 ──
  function mask(type) {
    let m = masks[type];
    if (m) return m;
    const d = MASKS[type];
    m = masks[type] = { w: d.w, h: d.h, mix: d.mix, gain: d.gain, halo: paintMask(d.w, d.h, d.halo), core: paintMask(d.w, d.h, d.core), tmp: newCanvas(d.w, d.h) };
    return m;
  }
  function buildSprite(type, rgb) {
    const m = mask(type);
    const c = newCanvas(m.w, m.h), g = c.getContext('2d');
    g.drawImage(m.halo, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = css(rgb);
    g.fillRect(0, 0, m.w, m.h);
    // 심은 흰빛을 섞은 색으로 따로 칠해 더한다
    const tg = m.tmp.getContext('2d');
    tg.globalCompositeOperation = 'copy';
    tg.drawImage(m.core, 0, 0);
    tg.globalCompositeOperation = 'source-in';
    tg.fillStyle = css(mixRgb(rgb, WHITE, m.mix));
    tg.fillRect(0, 0, m.w, m.h);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = m.gain;
    g.drawImage(m.tmp, 0, 0);
    return settle(c);
  }
  function spr(pal, type, i) {
    const a = pal.spr[type];
    return a[i] || (a[i] = buildSprite(type, pal.ramp[i]));
  }
  function radialUnit(rgb) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (let i = 0; i <= 14; i++) {
      const r = i / 14, r2 = r * r;
      const a = (0.38 * Math.exp(-r2 * 9) + 0.42 * Math.exp(-r2 * 2.8)) * (1 - r2);
      g.addColorStop(r, css(mixRgb(rgb, WHITE, 0.24 * Math.exp(-r2 * 30)), a));
    }
    return g;
  }
  function linearUnit(rgb) {
    const g = ctx.createLinearGradient(-1, 0, 1, 0);
    for (let i = 0; i <= 16; i++) {
      const d = i / 8 - 1, d2 = d * d;
      g.addColorStop(i / 16, css(rgb, Math.exp(-d2 * 3.4) * (1 - d2)));
    }
    return g;
  }
  // 큰 빛(번짐·기둥·갓레이)은 팔레트 칸(slot)마다 하나씩
  function res(pal, type, i) {
    let a = pal.res[type];
    if (!a) a = pal.res[type] = [];
    if (a[i]) return a[i];
    const rgb = pal.slots[i];
    let v;
    if (type === 'glow') v = radialUnit(rgb);
    else if (type === 'band') v = linearUnit(rgb);
    else if (type === 'bandCore') v = linearUnit(mixRgb(rgb, WHITE, 0.5));
    else v = buildSprite(T_RAY, rgb);
    return (a[i] = v);
  }
  // 종이·조각 명암표(어두움 0.3 → 밝음 1 → 흰빛 섞인 반짝)
  function shades(pal, i) {
    const a = pal.shade[i];
    if (a) return a;
    const c = pal.ramp[i], out = [];
    for (let k = 0; k < 16; k++) {
      const b = 0.3 + k / 15 * 1.05;
      out.push(css(b <= 1 ? [c[0] * b, c[1] * b, c[2] * b] : mixRgb(c, WHITE, (b - 1) / 0.35 * 0.6)));
    }
    return (pal.shade[i] = out);
  }
  const shadeK = b => clamp(Math.round((b - 0.3) / 1.05 * 15), 0, 15);
  // 종이·조각은 경로(fill·stroke) 대신 색판 한 장에서 잘라 붙인다
  // — 경로 그리기는 큰 빛 위에 섞이면 래스터가 크게 느려진다
  const CELL = 16, PAD = 2, IN = CELL - PAD * 2;
  function atlas(pal, tri) {
    const key = tri ? 'tri' : 'sq';
    const a = pal.res[key];
    if (a) return a;
    const c = newCanvas(pal.K * CELL, 16 * CELL), g = c.getContext('2d');
    for (let i = 0; i < pal.K; i++) {
      const sh = shades(pal, i), x = i * CELL;
      for (let k = 0; k < 16; k++) {
        const y = k * CELL;
        g.fillStyle = sh[k];
        if (!tri) { g.fillRect(x, y, CELL, CELL); continue; }
        // 직각삼각형 (0,0)·(1,0)·(0,1) — 아핀 변환으로 어떤 삼각형이든 된다
        g.beginPath();
        g.moveTo(x + PAD, y + PAD); g.lineTo(x + CELL - PAD, y + PAD); g.lineTo(x + PAD, y + CELL - PAD);
        g.closePath();
        g.fill();
      }
    }
    return (pal.res[key] = settle(c));
  }
  // 바탕 변환 m(6개 값) 위에 단위 정사각형을 (ax,ay)·(bx,by)·(cx,cy)로 보내는 변환을 얹고 색판 칸 하나를 붙인다
  function cell(img, i, k, m, ax, ay, bx, by, cx, cy) {
    const ux = bx - ax, uy = by - ay, vx = cx - ax, vy = cy - ay;
    ctx.setTransform(
      m[0] * ux + m[2] * uy, m[1] * ux + m[3] * uy,
      m[0] * vx + m[2] * vy, m[1] * vx + m[3] * vy,
      m[0] * ax + m[2] * ay + m[4], m[1] * ax + m[3] * ay + m[5]);
    ctx.drawImage(img, i * CELL + PAD, k * CELL + PAD, IN, IN, 0, 0, 1, 1);
  }
  const M = [1, 0, 0, 1, 0, 0];

  // ── 입자 저장소 ──
  function take() {
    const p = spare.pop() || new Particle();
    p.dead = false; p.owner = null; p.alpha = 1; p.age = 0;
    p.ax = 0; p.ay = 0; p.k = 0; p.vx = 0; p.vy = 0;
    p.rot = 0; p.vrot = 0; p.flip = 0; p.vflip = 0; p.flag = 0; p.a1 = 0; p.depth = 1;
    return p;
  }
  function release(p) {
    if (p.owner) { p.owner.live--; p.owner = null; }
    p.pal = null;
    if (spare.length < 2000) spare.push(p);
  }
  // 같은 화면에 입자 1,500개까지 — 넘으면 오래된 것부터 버린다
  function capOldest() {
    const over = parts.length - MAX_PARTICLES;
    if (over <= 0) return;
    for (let i = 0; i < over; i++) release(parts[i]);
    parts.splice(0, over);
  }

  // ── 루프 ──
  function hasWork() { return parts.length > 0 || fxList.length > 0 || emitters.length > 0; }
  function wake() {
    if (dead || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function timeScaleAt(now) {
    if (!slow) return tsBase;
    const u = (now - slow.t0) / 1000 / slow.dur;
    if (u >= 1) { slow = null; tsBase = 1; return 1; }
    // 느린 채로 머물다가 점점 빨라진다
    return slow.from + (1 - slow.from) * (u > 0 ? u * u : 0);
  }
  // 느긋한 효과(lazy 먼지·빛줄기)만 남았으면 초당 30번까지만 그린다 — 가만히 있는 화면에서 GPU를 덜 쓰게
  const LAZY_MS = 1000 / 30;
  let lastDraw = -1e9;
  // 손잡이로 값을 막 바꾼(set) 효과는 잠깐(150ms) 제한에서 뺀다 — 카드를 따라 움직이는 빛줄기가 끊겨 보이지 않게
  function lazyOnly(now) {
    if (fxList.length || slow || !emitters.length) return false;
    for (let i = 0; i < emitters.length; i++) { const e = emitters[i]; if (!e.lazy || now - e.setAt < 150) return false; }
    for (let i = 0; i < parts.length; i++) { const o = parts[i].owner; if (!o || !o.lazy) return false; }
    return true;
  }
  function frame(now) {
    raf = 0;
    if (dead) return;
    if (now - lastDraw < LAZY_MS - 1 && lazyOnly(now)) { raf = requestAnimationFrame(frame); return; }   // last는 그대로: 다음 그릴 때 건너뛴 시간까지 한 번에
    lastDraw = now;
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    else if (dt > MAX_DT) dt = MAX_DT;
    const t0 = performance.now();
    step(dt * timeScaleAt(now));
    if (hasWork()) {
      render();
      const ms = performance.now() - t0;
      st.frames++; st.sum += ms; st.last = ms;
      if (ms > st.max) st.max = ms;
      raf = requestAnimationFrame(frame);
    } else {
      wipe();
    }
  }
  function wipe() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function step(dt) {
    simTime += dt;
    for (let i = fxList.length - 1; i >= 0; i--) {
      const e = fxList[i];
      e.age += dt;
      if (e.age >= e.life) fxList.splice(i, 1);
    }
    for (let i = 0; i < emitters.length; i++) {
      const e = emitters[i];
      if (!e.dead) e.update(dt);
    }
    let k = 0;
    for (let i = 0; i < emitters.length; i++) if (!emitters[i].dead) emitters[k++] = emitters[i];
    emitters.length = k;
    let j = 0;
    solids = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p.dead) stepParticle(p, dt);
      if (p.dead) { release(p); continue; }
      if (PASS[p.kind] === 1) solids++;
      parts[j++] = p;
    }
    parts.length = j;
  }

  function stepParticle(p, dt) {
    p.age += dt;
    switch (p.kind) {
      case BUBBLE:
      case STREAK: {
        const e = p.owner;
        if (!e || e.dead) { p.dead = true; return; }
        p.y -= e.speed * p.depth * dt;
        const tail = p.kind === STREAK ? (e.speed * p.depth * 0.085 + 6) * SPARK_HEAD : p.size * 1.6;
        if (p.y < -tail - 12) p.dead = true;
        return;
      }
      case MOTE: {
        const e = p.owner;
        if (!e || e.dead || p.age >= p.life) { p.dead = true; return; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        return;
      }
      case CONF:
        integrate(p, dt);
        p.rot += p.vrot * dt;
        p.flip += p.vflip * dt;
        if (p.y > H() + 60 || p.age > p.life) p.dead = true;
        return;
      default:
        if (p.age >= p.life) { p.dead = true; return; }
        integrate(p, dt);
        p.rot += p.vrot * dt;
        p.flip += p.vflip * dt;
        // 화면 밑으로 멀리 떨어진 건 일찍 치운다
        if (p.y > H() + 160 && p.vy > 0 && p.ay >= 0) p.dead = true;
    }
  }

  // ── 그리기 ──
  function setBase() {
    if (!baseXf) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); baseXf = true; }
  }
  function render() {
    wipe();
    if (!canvas.width || !canvas.height) return;
    baseXf = false;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < emitters.length; i++) {
      const e = emitters[i];
      if (e.draw) e.draw(e);
    }
    for (let i = 0; i < fxList.length; i++) {
      const e = fxList[i];
      if (e.type === 'glow') drawGlow(e);
      else if (e.type === 'ring') drawRing(e);
    }
    baseXf = false;
    drawParticles(0);
    if (solids) {
      ctx.globalCompositeOperation = 'source-over';
      drawParticles(1);
      ctx.globalCompositeOperation = 'lighter';
    }
    drawParticles(2);
    for (let i = 0; i < fxList.length; i++) if (fxList[i].type === 'flash') drawFlash(fxList[i]);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function glowFill(pal, slot, a) {
    ctx.fillStyle = res(pal, 'glow', slot);
    while (a > 0.004) {
      ctx.globalAlpha = a > 1 ? 1 : a;
      ctx.fillRect(-1, -1, 2, 2);
      a -= 1;
    }
  }
  // 여러 색이면 이웃한 두 칸을 겹쳐 그린다(더하기라 선형 보간과 같다)
  function glowAt(pal, phase, a) {
    if (!pal.flow) { glowFill(pal, 0, a); return; }
    const n = pal.n;
    let f = phase % n;
    if (f < 0) f += n;
    const i0 = f | 0, t = f - i0;
    glowFill(pal, i0, a * (1 - t));
    if (t > 0.004) glowFill(pal, (i0 + 1) % n, a * t);
  }

  function drawGlow(e) {
    const t = e.age / e.life;
    const env = t < 0.1 ? easeOut2(t / 0.1) : (1 - (t - 0.1) / 0.9) ** 1.7;
    const a = e.intensity * env;
    if (a < 0.004) return;
    const R = e.radius * (0.55 + 0.45 * easeOut3(Math.min(1, t / 0.4)));
    ctx.setTransform(R * dpr, 0, 0, R * dpr, e.x * dpr, e.y * dpr);
    glowAt(e.pal, simTime * FLOW + e.ph, a);
  }

  function drawRing(e) {
    const t = e.age / e.life;
    const a = (1 - t) ** 1.6;
    if (a < 0.004) return;
    const r = e.maxR * (0.05 + 0.95 * easeOut4(t));
    const lw = Math.max(0.5, e.width * (1.3 - 0.8 * t));
    const pal = e.pal, ph = simTime * FLOW + e.ph;
    const rgb = lightRgb(pal, ph);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    // 부드러운 고리(안쪽으로 길게 끌리는 빛)
    const inner = Math.max(0, r - lw * 6), outer = r + lw * 2.6;
    const g = ctx.createRadialGradient(e.x, e.y, inner, e.x, e.y, outer);
    const m = (r - inner) / (outer - inner);
    g.addColorStop(0, css(rgb, 0));
    g.addColorStop(m * 0.45, css(rgb, 0.1 * a));
    g.addColorStop(m * 0.8, css(rgb, 0.42 * a));
    g.addColorStop(m, css(rgb, a));
    g.addColorStop(m + (1 - m) * 0.35, css(rgb, 0.3 * a));
    g.addColorStop(1, css(rgb, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(e.x, e.y, outer, 0, TAU);
    ctx.fill();
    // 얇고 밝은 앞선(무지개면 둘레를 따라 색이 돈다)
    ctx.lineWidth = Math.max(1, lw * 0.55);
    ctx.globalAlpha = a;
    if (pal.flow && canConic) {
      const cg = ctx.createConicGradient(ph * 0.8, e.x, e.y);
      for (let i = 0; i <= pal.n; i++) cg.addColorStop(i / pal.n, css(mixRgb(pal.base[i % pal.n], WHITE, 0.35)));
      ctx.strokeStyle = cg;
    } else {
      ctx.strokeStyle = css(mixRgb(rgb, WHITE, 0.45));
    }
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, TAU);
    ctx.stroke();
  }

  function drawFlash(e) {
    const t = e.age / e.life, a = e.alpha * (1 - t) ** 2.6;
    if (a < 0.003) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.fillStyle = e.fill;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function rayImg(pal, slot, a, L, hw) {
    if (a < 0.003) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(res(pal, 'ray', slot), 0, -hw, L, hw * 2);
  }
  function drawRays(e) {
    const I = e.cur * e.env;
    if (I < 0.004) return;
    const pal = e.pal, t = e.age, n = e.count;
    const layers = q === 'low' ? 1 : 2;
    for (let layer = 0; layer < layers; layer++) {
      // 둘째 겹: 넓고 옅은 빛이 반대로 천천히 돌아 겹치며 일렁인다
      const base = layer ? e.angle2 : e.angle;
      const wMul = layer ? 1.9 : 1, aMul = layer ? 0.16 : 0.78, lMul = layer ? 0.8 : 1;
      for (let i = 0; i < n; i++) {
        const j = layer * n + i;
        const th = base + (i + e.off[j]) * TAU / n;
        const fl = 0.7 + 0.3 * Math.sin(t * e.fq[j] + e.ph[j]);
        const L = e.length * e.lj[j] * lMul * (0.93 + 0.07 * Math.sin(t * e.fq[j] * 0.61 + e.ph[j] * 1.7));
        const hw = Math.tan(Math.min(1.3, e.width * e.wj[j] * wMul) * 0.5) * L;
        const a = I * aMul * fl * (pal.flow ? 1.25 : 1);
        const c = Math.cos(th) * dpr, s = Math.sin(th) * dpr;
        ctx.setTransform(c, s, -s, c, e.x * dpr, e.y * dpr);
        if (pal.flow) {
          const f = ((i / n) * pal.n + t * FLOW * 0.5) % pal.n;
          const i0 = f | 0, w1 = f - i0;
          rayImg(pal, i0, a * (1 - w1), L, hw);
          if (w1 > 0.004) rayImg(pal, (i0 + 1) % pal.n, a * w1, L, hw);
        } else {
          rayImg(pal, RAY_SLOTS[j % RAY_SLOTS.length], a, L, hw);
        }
      }
    }
    // 가운데 광원: 넓은 색 번짐 + 작은 뜨거운 심
    let R = e.length * 0.34;
    ctx.setTransform(R * dpr, 0, 0, R * dpr, e.x * dpr, e.y * dpr);
    glowAt(pal, t * FLOW * 0.5, 0.34 * I);
    R = e.length * 0.085;
    ctx.setTransform(R * dpr, 0, 0, R * dpr, e.x * dpr, e.y * dpr);
    glowAt(pal, t * FLOW * 0.5 + 0.5, 0.3 * I);
  }

  function bandFill(g, a) {
    if (a < 0.003) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.fillStyle = g;
    ctx.fillRect(-1, 0, 2, h);
  }
  // 세로로 꿰뚫는 띠 하나(가로 단면은 가우스)
  function band(pal, type, phase, slot, cx, hw, a) {
    if (a < 0.003) return;
    ctx.setTransform(hw * dpr, 0, 0, dpr, cx * dpr, 0);
    if (!pal.flow) { bandFill(res(pal, type, slot), a); return; }
    const n = pal.n;
    let f = phase % n;
    if (f < 0) f += n;
    const i0 = f | 0, w1 = f - i0;
    bandFill(res(pal, type, i0), a * (1 - w1));
    if (w1 > 0.004) bandFill(res(pal, type, (i0 + 1) % n), a * w1);
  }
  // 무지개 기둥 몸통: 작은 오프스크린에 세로 무지개를 칠하고 가로 단면으로 깎아 늘려 붙인다
  let profileMask = null;
  function flowBody(e, Wd, I) {
    if (!e.tex) { e.tex = newCanvas(32, 128); e.texG = e.tex.getContext('2d'); }
    if (!profileMask) profileMask = paintMask(32, 1, u => { const d = u * 2 - 1, d2 = d * d; return Math.exp(-d2 * 3.4) * (1 - d2); });
    const g = e.texG, pal = e.pal, t = e.age;
    g.globalCompositeOperation = 'copy';
    const lg = g.createLinearGradient(0, 0, 0, 128);
    // 시간이 지나면 같은 색이 위로 올라간다
    for (let k = 0; k <= 10; k++) lg.addColorStop(k / 10, css(lightRgb(pal, (k / 10) * pal.n * 0.9 + t * FLOW * 0.9)));
    g.fillStyle = lg;
    g.fillRect(0, 0, 32, 128);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(profileMask, 0, 0, 32, 128);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = Math.min(1, 0.75 * I);
    ctx.drawImage(e.tex, e.x - Wd * 0.62, 0, Wd * 1.24, h);
  }
  function drawPillar(e) {
    const I = e.cur * e.env;
    if (I < 0.004 || !h) return;
    const t = e.age, pal = e.pal, x = e.x;
    const Wd = e.width * (1 + 0.05 * Math.sin(t * 2.3) + 0.03 * Math.sin(t * 5.9 + 1.3));
    const ph = t * FLOW * 0.6;
    band(pal, 'band', ph, 0, x, Wd * 1.35, 0.2 * I);
    if (pal.flow) {
      flowBody(e, Wd, I);
    } else {
      // 몸통: 두 색이 살짝 어긋나 프리즘처럼
      band(pal, 'band', ph, 0, x - Wd * 0.07, Wd * 0.5, 0.42 * I);
      band(pal, 'band', ph, 2, x + Wd * 0.07, Wd * 0.5, 0.42 * I);
    }
    band(pal, 'bandCore', ph + 0.6, 1, x, Wd * 0.075 * (1 + 0.14 * Math.sin(t * 10.7)), 0.66 * I);
    // 위로 흐르는 결
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseXf = true;
    for (let i = 0; i < e.blobs.length; i++) {
      const b = e.blobs[i];
      const len = h * b.len, span = h + len;
      const yc = h + len / 2 - ((t * b.sp * h + b.y0 * span) % span);
      const bw = Wd * 0.62;
      const idx = pal.flow ? ((b.ci + t * FLOW * STEPS) % pal.K) | 0 : b.ci;
      const a = 0.24 * I * (0.6 + 0.4 * Math.sin(t * 3 + b.ph));
      if (a < 0.003) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(spr(pal, T_DOT, idx), x - bw / 2, yc - len / 2, bw, len);
    }
    baseXf = false;
  }

  function drawParticles(pass) {
    const n = parts.length;
    for (let i = 0; i < n; i++) {
      const p = parts[i], kind = p.kind;
      if (PASS[kind] !== pass) {
        if (pass === 2 && kind === SHARD) drawGlint(p);
        continue;
      }
      switch (kind) {
        case SPARK: drawSpark(p); break;
        case DOT: drawDot(p); break;
        case EMBER: drawEmber(p); break;
        case STAR: drawStar(p); break;
        case SHARD: drawShard(p); break;
        case CONF: drawConf(p); break;
        case BUBBLE: drawBubble(p); break;
        case STREAK: drawStreak(p); break;
        case MOTE: drawMote(p); break;
        case RISE: drawRise(p); break;
      }
    }
  }

  function drawSpark(p) {
    const t = p.age / p.life;
    const a = (t < 0.04 ? t / 0.04 : 1) * (1 - t) ** 1.3 * p.alpha * (0.86 + 0.14 * Math.sin(p.age * p.f1 + p.ph));
    if (a < 0.004) return;
    const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (sp > 2) { p.dx = p.vx / sp; p.dy = p.vy / sp; }
    const T = p.size * 4 * (1 - 0.4 * t);
    // 막 튀어 나갈 때는 꼬리를 더 길게(속도감)
    const launch = p.age < 0.12 ? 1 + 1.4 * (1 - p.age / 0.12) : 1;
    const L = Math.max(T * 1.8, sp * STREAK_T * launch + T * 1.1);
    const dx = p.dx * dpr, dy = p.dy * dpr;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.setTransform(dx, dy, -dy, dx, p.x * dpr, p.y * dpr);
    baseXf = false;
    ctx.drawImage(spr(p.pal, T_SPARK, heatIdx(p, t)), -L * SPARK_HEAD, -T * 0.5, L, T);
  }
  function drawDot(p) {
    const t = p.age / p.life;
    const a = (t < 0.04 ? t / 0.04 : 1) * (1 - t) ** 1.2 * p.alpha;
    if (a < 0.004) return;
    const R = p.size * 4.2 * (1 - 0.45 * t);
    setBase();
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(spr(p.pal, T_DOT, heatIdx(p, t)), p.x - R, p.y - R, R * 2, R * 2);
  }
  function drawEmber(p) {
    const t = p.age / p.life;
    const fl = 0.75 + 0.25 * Math.sin(p.age * p.f1 + p.ph) * Math.sin(p.age * p.f1 * 0.37 + 1.7);
    let a = (t < 0.08 ? t / 0.08 : 1) * (1 - t) ** 0.8 * p.alpha * fl * 1.2;
    if (a < 0.004) return;
    if (a > 1) a = 1;
    const ramp = Math.min(1, p.age * 1.5), sw = p.age * p.f2 + p.ph;
    const X = p.x + Math.sin(sw) * p.a1 * ramp;
    const ci = heatIdx(p, t);
    // 둘레 번짐
    const R = p.size * 4.6 * (1 - 0.35 * t);
    setBase();
    ctx.globalAlpha = a * 0.55;
    ctx.drawImage(spr(p.pal, T_DOT, ci), X - R, p.y - R, R * 2, R * 2);
    // 흔들림까지 더한 진행 방향으로 늘어난 심
    const vx = p.vx + Math.cos(sw) * p.f2 * p.a1 * ramp, vy = p.vy;
    const sp = Math.sqrt(vx * vx + vy * vy);
    const dx = sp > 1 ? vx / sp : 0, dy = sp > 1 ? vy / sp : -1;
    const T = p.size * 2.6 * (1 - 0.3 * t), L = Math.max(T * 1.7, sp * 0.1 + T);
    ctx.globalAlpha = a;
    ctx.setTransform(dx * dpr, dy * dpr, -dy * dpr, dx * dpr, X * dpr, p.y * dpr);
    baseXf = false;
    ctx.drawImage(spr(p.pal, T_SPARK, ci), -L * SPARK_HEAD, -T * 0.5, L, T);
  }
  function drawStar(p) {
    const t = p.age / p.life;
    const env = t < 0.12 ? easeOut3(t / 0.12) : (1 - (t - 0.12) / 0.88) ** 1.15;
    const tw = 0.6 + 0.4 * Math.sin(p.age * p.f1 + p.ph);
    const a = env * (0.55 + 0.45 * tw) * p.alpha;
    if (a < 0.004) return;
    const R = p.size * 6.5 * (0.55 + 0.45 * env) * (0.82 + 0.18 * tw);
    const c = Math.cos(p.rot) * R * dpr, s = Math.sin(p.rot) * R * dpr;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
    baseXf = false;
    ctx.drawImage(spr(p.pal, T_STAR, heatIdx(p, t)), -1, -1, 2, 2);
  }
  // 회전하는 금속 조각: 두 면으로 나눠 명암을 달리 칠한다
  function drawShard(p) {
    const t = p.age / p.life;
    const a = t > 0.7 ? (1 - t) / 0.3 : 1;
    if (a < 0.004) return;
    const cf = Math.cos(p.flip);
    const R = p.size * 3.2;
    const cr = Math.cos(p.rot) * R * dpr, sr = Math.sin(p.rot) * R * dpr;
    ctx.globalAlpha = a;
    baseXf = false;
    M[0] = cr; M[1] = sr; M[2] = -sr * cf; M[3] = cr * cf; M[4] = p.x * dpr; M[5] = p.y * dpr;
    const img = atlas(p.pal, true), ci = rampIdx(p);
    const lit = 0.32 + 0.85 * Math.abs(cf);
    const hi = Math.sin(p.flip) > 0;
    const mx = (p.s2 + p.s4) / 2, my = (p.s3 + p.s5) / 2;
    cell(img, ci, shadeK(hi ? lit : lit * 0.5), M, p.s0, p.s1, p.s2, p.s3, mx, my);
    cell(img, ci, shadeK(hi ? lit * 0.5 : lit), M, p.s0, p.s1, mx, my, p.s4, p.s5);
  }
  // 조각이 정면을 볼 때 번쩍
  function drawGlint(p) {
    const cf = Math.abs(Math.cos(p.flip));
    if (cf < 0.8) return;
    const t = p.age / p.life, k = (cf - 0.8) / 0.2;
    const a = k * k * (1 - t) * 0.95;
    if (a < 0.004) return;
    const R = p.size * 5.2;
    setBase();
    ctx.globalAlpha = a;
    ctx.drawImage(spr(p.pal, T_STAR, rampIdx(p)), p.x - R, p.y - R, R * 2, R * 2);
  }
  function drawConf(p) {
    const cf = Math.cos(p.flip), acf = Math.abs(cf);
    const X = p.x + Math.sin(p.age * p.f1 + p.ph) * p.a1;
    const cr = Math.cos(p.rot) * dpr, sr = Math.sin(p.rot) * dpr;
    const pal = p.pal;
    let idx = p.ci | 0;
    // 무지개 종이는 기울 때 이웃 색으로 살짝 무지갯빛
    if (pal.flow) idx = ((p.ci + (1 - acf) * 2.5) % pal.K) | 0;
    let b = 0.62 + 0.38 * acf;
    if (cf < 0) b *= 0.86;
    if (p.flag & 2 && acf > 0.88) b = 1 + (acf - 0.88) / 0.12 * 0.35;
    const k = shadeK(b), img = atlas(pal, false);
    const t = p.age / p.life;
    ctx.globalAlpha = t > 0.9 ? (1 - t) / 0.1 : 1;
    baseXf = false;
    if (p.flag & 1) {
      // 리본: 길이 방향으로 굽이치고(S자), 뒤집힐 때 두께가 cos로 변한다
      M[0] = cr; M[1] = sr; M[2] = -sr * cf; M[3] = cr * cf; M[4] = X * dpr; M[5] = p.y * dpr;
      const L = p.size, cu = Math.sin(p.age * p.s2 + p.ph) * p.s1, hw = p.s0 / 2;
      let px = -L / 2, py = 0;
      for (let j = 1; j <= 4; j++) {
        const u = j / 4, v = 1 - u;
        // 베지어 (-L/2,0)·(-L/6,cu)·(L/6,-cu)·(L/2,0)
        const qx = -L / 2 * v * v * v - L / 6 * 3 * v * v * u + L / 6 * 3 * v * u * u + L / 2 * u * u * u;
        const qy = cu * 3 * v * v * u - cu * 3 * v * u * u;
        let dx = qx - px, dy = qy - py;
        const l = Math.sqrt(dx * dx + dy * dy) || 1;
        dx /= l; dy /= l;
        // 토막 사이가 벌어지지 않게 조금 겹친다
        const e = 0.35;
        cell(img, idx, k, M, px - dx * e + dy * hw, py - dy * e - dx * hw, qx + dx * e + dy * hw, qy + dy * e - dx * hw, px - dx * e - dy * hw, py - dy * e + dx * hw);
        px = qx; py = qy;
      }
    } else {
      M[0] = cr * cf; M[1] = sr * cf; M[2] = -sr; M[3] = cr; M[4] = X * dpr; M[5] = p.y * dpr;
      const hx = p.size / 2, hy = p.s0 / 2;
      cell(img, idx, k, M, -hx, -hy, hx, -hy, -hx, hy);
    }
  }
  function drawBubble(p) {
    const e = p.owner, a = e.env * p.alpha;
    if (a < 0.004) return;
    const r = p.size, sv = 1 + Math.min(0.45, e.speed * p.depth / 2600);
    const X = p.x + Math.sin(p.age * p.f1 + p.ph) * p.a1;
    setBase();
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(spr(p.pal, T_BUBBLE, rampIdx(p)), X - r, p.y - r * sv, r * 2, r * 2 * sv);
  }
  function drawStreak(p) {
    const e = p.owner, a = e.env * p.alpha;
    if (a < 0.004) return;
    const L = e.speed * p.depth * 0.085 + 6, T = p.size * 3;
    ctx.globalAlpha = a > 1 ? 1 : a;
    // 머리가 위를 보게 돌린다
    ctx.setTransform(0, -dpr, dpr, 0, p.x * dpr, p.y * dpr);
    baseXf = false;
    ctx.drawImage(spr(p.pal, T_SPARK, rampIdx(p)), -L * SPARK_HEAD, -T * 0.5, L, T);
  }
  function drawMote(p) {
    const e = p.owner, t = p.age / p.life;
    const env = Math.sin(Math.PI * Math.min(1, t)) ** 1.3;
    const X = p.x + Math.sin(p.age * p.f2 + p.ph) * p.a1;
    if (p.flag) {
      // 별가루: 가끔 반짝 솟는다
      const s = 0.5 + 0.5 * Math.sin(p.age * p.f1 + p.ph);
      const pk = s * s * s * s * s * s;
      const a = e.env * p.alpha * env * (0.25 + 0.75 * pk);
      if (a < 0.004) return;
      const R = p.size * (3.2 + 4.2 * pk);
      const c = Math.cos(p.rot) * R * dpr, sn = Math.sin(p.rot) * R * dpr;
      ctx.globalAlpha = a > 1 ? 1 : a;
      ctx.setTransform(c, sn, -sn, c, X * dpr, p.y * dpr);
      baseXf = false;
      ctx.drawImage(spr(p.pal, T_STAR, rampIdx(p)), -1, -1, 2, 2);
      return;
    }
    const a = e.env * p.alpha * env * (0.65 + 0.35 * Math.sin(p.age * p.f1 + p.ph));
    if (a < 0.004) return;
    const R = p.size * 3.6;
    setBase();
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(spr(p.pal, T_DOT, rampIdx(p)), X - R, p.y - R, R * 2, R * 2);
  }
  function drawRise(p) {
    const t = p.age / p.life;
    const a = Math.sin(Math.PI * Math.min(1, t)) * p.alpha;
    if (a < 0.004) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    baseXf = false;
    if (p.flag) {
      const R = p.size * 4.2 * (0.75 + 0.25 * Math.sin(p.age * p.f1 + p.ph));
      const c = Math.cos(p.rot) * R * dpr, s = Math.sin(p.rot) * R * dpr;
      ctx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
      ctx.drawImage(spr(p.pal, T_STAR, rampIdx(p)), -1, -1, 2, 2);
    } else {
      const L = -p.vy * 0.06 + 4, T = p.size * 3;
      ctx.setTransform(0, -dpr, dpr, 0, p.x * dpr, p.y * dpr);
      ctx.drawImage(spr(p.pal, T_SPARK, rampIdx(p)), -L * SPARK_HEAD, -T * 0.5, L, T);
    }
  }

  // ── 방출기(손잡이가 있는 효과) ──
  function emitter(type, fadeIn, defFade) {
    return { type, age: 0, fadeIn: Math.max(0, fadeIn), env: fadeIn > 0 ? 0 : 1, stopAt: -1, fadeOut: 0, stopEnv: 1, dead: false, live: 0, defFade, update: null, draw: null, lazy: false, setAt: -1e9 };
  }
  function stepEnv(e, dt) {
    e.age += dt;
    let env = e.fadeIn > 0 ? easeOut3(Math.min(1, e.age / e.fadeIn)) : 1;
    if (e.stopAt >= 0) {
      const f = e.fadeOut > 0 ? 1 - (e.age - e.stopAt) / e.fadeOut : 0;
      if (f <= 0) { e.dead = true; e.env = 0; return; }
      env = e.stopEnv * smooth(f);
    }
    e.env = env;
  }
  function smoothI(e, dt) {
    e.cur += (e.target - e.cur) * (1 - Math.exp(-dt / 0.09));
  }
  function stopEmitter(e, fade) {
    if (dead || e.dead || e.stopAt >= 0) return;
    e.stopAt = e.age;
    e.fadeOut = Math.max(0, num(fade, e.defFade));
    e.stopEnv = e.env;
    if (e.fadeOut === 0) e.dead = true;
    wake();
  }
  function handle(e, setter) {
    return {
      set(o) {
        if (dead || e.dead || !o || typeof o !== 'object') return;
        setter(o);
        e.setAt = performance.now();
        wake();
      },
      stop(fade) { stopEmitter(e, fade === undefined ? e.defFade : fade); }
    };
  }
  function addEmitter(e) {
    emitters.push(e);
    wake();
  }

  // ── 공개 효과 ──
  function burst(x, y, o = {}) {
    if (dead) return;
    const kind = SHAPES[o.shape] !== undefined ? SHAPES[o.shape] : SPARK;
    let n = Math.round(Math.max(0, num(o.count, 60)) * factor());
    if (!(n > 0)) return;
    if (n > MAX_PARTICLES) n = MAX_PARTICLES;
    const pal = palette(o.colors, [LIGHT]);
    const [s0, s1] = range(o.speed, [120, 520]);
    const [z0, z1] = range(o.size, [1.5, 4]);
    const [l0, l1] = range(o.life, [0.6, 1.4]);
    const g = num(o.gravity, 420), k = Math.max(0, num(o.drag, 1.6));
    const ang = num(o.angle, -Math.PI / 2), spread = num(o.spread, TAU);
    x = num(+x, 0); y = num(+y, 0);
    for (let i = 0; i < n; i++) {
      const p = take();
      p.kind = kind; p.pal = pal; p.ci = pickCi(pal);
      const a = ang + (Math.random() - 0.5) * spread;
      const sp = s0 + (s1 - s0) * Math.random() ** 0.85;
      const ca = Math.cos(a), sa = Math.sin(a);
      p.vx = ca * sp; p.vy = sa * sp; p.dx = ca; p.dy = sa;
      const j = Math.random() * 3;
      p.x = x + ca * j; p.y = y + sa * j;
      p.ay = g; p.k = k;
      p.size = rand(z0, z1); p.life = rand(l0, l1);
      p.ph = Math.random() * TAU; p.f1 = rand(8, 20);
      if (kind === STAR) {
        // 반짝이는 공중에 조금 더 머문다
        p.ay = g * 0.35; p.k = k * 1.3; p.rot = Math.random() * TAU; p.vrot = rand(-2.5, 2.5); p.f1 = rand(10, 22);
      } else if (kind === SHARD) {
        p.rot = Math.random() * TAU; p.vrot = rand(-9, 9);
        p.flip = Math.random() * TAU; p.vflip = rand(6, 16) * (Math.random() < 0.5 ? -1 : 1);
        // 들쭉날쭉한 삼각형
        const b0 = Math.random() * TAU;
        const r0 = rand(0.75, 1), r1 = rand(0.45, 0.9), r2 = rand(0.45, 0.9);
        const b1 = b0 + rand(1.7, 2.5), b2 = b1 + rand(1.7, 2.5);
        p.s0 = Math.cos(b0) * r0; p.s1 = Math.sin(b0) * r0;
        p.s2 = Math.cos(b1) * r1; p.s3 = Math.sin(b1) * r1;
        p.s4 = Math.cos(b2) * r2; p.s5 = Math.sin(b2) * r2;
      } else if (kind === EMBER) {
        // 불씨는 뜨거워서 위로 떠오른다
        p.ay = -(Math.abs(g) * 0.2 + 25); p.k = Math.max(k, 2);
        p.f2 = rand(2.5, 6); p.a1 = rand(5, 16);
      }
      parts.push(p);
    }
    capOldest();
    wake();
  }

  function glow(x, y, o = {}) {
    if (dead) return;
    fxList.push({
      type: 'glow', x: num(+x, 0), y: num(+y, 0), pal: palette(o.color, [LIGHT]),
      radius: Math.max(1, num(o.radius, 220)), intensity: Math.max(0, num(o.intensity, 1)),
      life: Math.max(0.05, num(o.life, 0.8)), age: 0, ph: Math.random() * 5
    });
    wake();
  }

  function ring(x, y, o = {}) {
    if (dead) return;
    fxList.push({
      type: 'ring', x: num(+x, 0), y: num(+y, 0), pal: palette(o.color, [LIGHT]),
      maxR: Math.max(1, num(o.maxR, 260)), width: Math.max(0.5, num(o.width, 6)),
      life: Math.max(0.05, num(o.life, 0.7)), age: 0, ph: Math.random() * 5
    });
    wake();
  }

  function flash(o = {}) {
    if (dead) return;
    const rgb = toRgb(typeof o.color === 'string' ? o.color : '#fff');
    const alpha = clamp(num(o.alpha, 0.9), 0, 1) * (rm ? 0.3 : 1);
    fxList.push({ type: 'flash', fill: css(rgb), alpha, life: Math.max(0.02, num(o.life, 0.35)), age: 0 });
    wake();
  }

  function rays(x, y, o = {}) {
    if (dead) return NOOP_HANDLE;
    const e = emitter('rays', num(o.fadeIn, 0.4), 0.5);
    e.lazy = !!o.lazy;   // 천천히 도는 배경 빛줄기: 이것만 남으면 초당 30번만 그린다
    const n = clamp(Math.round(num(o.count, 14)), 1, 72);
    e.x = num(+x, 0); e.y = num(+y, 0);
    e.pal = palette(o.colors, [LIGHT]);
    e.count = n;
    e.length = Math.max(10, num(o.length, 900));
    e.width = clamp(num(o.width, 0.16), 0.005, 1.5);
    e.spin = num(o.spin, 0.25);
    e.target = e.cur = Math.max(0, num(o.intensity, 1));
    e.angle = Math.random() * TAU;
    e.angle2 = Math.random() * TAU;
    // 기둥마다 길이·굵기·일렁임을 조금씩 다르게
    const m = n * 2;
    e.lj = new Float32Array(m); e.wj = new Float32Array(m); e.fq = new Float32Array(m);
    e.ph = new Float32Array(m); e.off = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      e.lj[i] = rand(0.72, 1); e.wj[i] = rand(0.7, 1.3); e.fq[i] = rand(2.6, 7.5);
      e.ph[i] = Math.random() * TAU; e.off[i] = rand(-0.22, 0.22);
    }
    e.update = dt => {
      stepEnv(e, dt);
      smoothI(e, dt);
      const sp = e.spin * (rm ? 0.5 : 1);
      e.angle += sp * dt;
      e.angle2 -= sp * 0.6 * dt;
    };
    e.draw = drawRays;
    addEmitter(e);
    return handle(e, p => {
      if (p.intensity !== undefined) e.target = Math.max(0, num(+p.intensity, e.target));
      if (p.x !== undefined) e.x = num(+p.x, e.x);
      if (p.y !== undefined) e.y = num(+p.y, e.y);
      if (p.spin !== undefined) e.spin = num(+p.spin, e.spin);
    });
  }

  function spawnRise(e) {
    const p = take();
    p.kind = RISE; p.pal = e.pal; p.ci = pickCi(e.pal);
    const gs = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    p.x = e.x + gs * e.width * 0.32;
    p.y = rand(0.15, 1.05) * H();
    p.vx = rand(-8, 8); p.vy = -rand(160, 480); p.ay = -rand(60, 220);
    p.size = rand(0.9, 2.3); p.life = rand(0.45, 1.1); p.alpha = rand(0.6, 1);
    p.flag = Math.random() < 0.4 ? 1 : 0;
    p.rot = Math.random() * TAU; p.vrot = rand(-3, 3); p.ph = Math.random() * TAU; p.f1 = rand(10, 22);
    parts.push(p);
  }
  function pillar(x, o = {}) {
    if (dead) return NOOP_HANDLE;
    const e = emitter('pillar', num(o.fadeIn, 0.25), 0.6);
    e.x = num(+x, 0);
    e.pal = palette(o.colors, [LIGHT]);
    e.width = Math.max(4, num(o.width, 180));
    e.target = e.cur = Math.max(0, num(o.intensity, 1));
    e.acc = 0;
    e.blobs = [];
    for (let i = 0; i < 5; i++) e.blobs.push({ y0: Math.random(), sp: rand(0.35, 0.8), len: rand(0.12, 0.3), ph: Math.random() * TAU, ci: pickCi(e.pal) });
    e.update = dt => {
      stepEnv(e, dt);
      smoothI(e, dt);
      if (e.dead || e.stopAt >= 0) return;
      // 기둥 안에서 위로 솟는 반짝이(계속 나오는 것이라 자리가 있을 때만)
      e.acc += 72 * e.cur * e.env * factor() * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        if (parts.length < MAX_PARTICLES) spawnRise(e);
      }
    };
    e.draw = drawPillar;
    addEmitter(e);
    return handle(e, p => {
      if (p.intensity !== undefined) e.target = Math.max(0, num(+p.intensity, e.target));
      if (p.x !== undefined) e.x = num(+p.x, e.x);
    });
  }

  function spawnStream(e, initial) {
    const p = take();
    p.kind = e.kind; p.pal = e.pal; p.ci = pickCi(e.pal);
    p.owner = e; e.live++;
    // 멀리 있는(작고 느린) 것이 더 많다
    p.depth = 0.3 + 0.85 * Math.random() ** 1.6;
    p.x = rand(-10, W() + 10);
    p.y = initial ? rand(-0.05, 1.05) * H() : H() + rand(4, 70);
    p.life = 1e9;
    p.ph = Math.random() * TAU; p.f1 = rand(1.2, 3.2); p.a1 = rand(3, 12) * p.depth;
    if (e.kind === BUBBLE) {
      p.size = (2.2 + p.depth * p.depth * 14) * rand(0.7, 1.25) * (Math.random() < 0.07 ? 1.7 : 1);
      p.alpha = 0.4 + 0.5 * p.depth;
    } else {
      p.size = 0.55 + p.depth * 1.35;
      p.alpha = 0.25 + 0.7 * p.depth;
      p.a1 = 0;
    }
    parts.push(p);
  }
  function topUp(e, initial, spawn) {
    let need = Math.round(e.count * factor()) - e.live;
    const room = MAX_PARTICLES - parts.length;
    if (need > room) need = room;
    for (let i = 0; i < need; i++) spawn(e, initial);
  }
  function stream(o = {}) {
    if (dead) return NOOP_HANDLE;
    const kind = o.kind === 'streak' ? STREAK : BUBBLE;
    const e = emitter('stream', 0.35, 0.5);
    e.kind = kind;
    e.pal = palette(o.colors, kind === BUBBLE ? ['#bfeaff'] : ['#cfe7ff']);
    e.speed = Math.max(0, num(o.speed, 600));
    e.count = clamp(num(o.count, 90), 0, MAX_PARTICLES);
    topUp(e, true, spawnStream);
    e.update = dt => {
      stepEnv(e, dt);
      if (!e.dead && e.stopAt < 0) topUp(e, false, spawnStream);
    };
    addEmitter(e);
    return handle(e, p => {
      if (p.speed !== undefined) e.speed = Math.max(0, num(+p.speed, e.speed));
      if (p.count !== undefined) e.count = clamp(num(+p.count, e.count), 0, MAX_PARTICLES);
    });
  }

  function spawnMote(e, initial) {
    const p = take();
    p.kind = MOTE; p.pal = e.pal; p.ci = pickCi(e.pal);
    p.owner = e; e.live++;
    const big = Math.random() < 0.2;   // 흐릿한 큰 보케 몇 개
    p.size = big ? rand(5, 13) : rand(1.1, 2.6);
    p.alpha = big ? rand(0.18, 0.36) : rand(0.7, 1);
    if (!big && Math.random() < 0.3) { p.flag = 1; p.rot = Math.random() * TAU; p.vrot = rand(-0.8, 0.8); }
    const a = Math.random() * TAU, s = e.speed * rand(0.4, 1.3) * (big ? 0.6 : 1);
    p.vx = Math.cos(a) * s;
    p.vy = Math.sin(a) * s - e.speed * 0.25;
    p.x = rand(0, W()); p.y = rand(0, H());
    p.life = rand(3, 7.5);
    p.age = initial ? rand(0, p.life * 0.8) : 0;
    p.ph = Math.random() * TAU; p.f1 = p.flag ? rand(1.2, 2.6) : rand(1.5, 4.5); p.f2 = rand(0.3, 0.9); p.a1 = rand(4, 16);
    parts.push(p);
  }
  function dust(o = {}) {
    if (dead) return NOOP_HANDLE;
    const e = emitter('dust', 0.9, 0.8);
    e.lazy = !!o.lazy;
    e.pal = palette(o.colors, [LIGHT]);
    e.count = clamp(num(o.count, 50), 0, MAX_PARTICLES);
    e.speed = Math.max(0, num(o.speed, 14));
    topUp(e, true, spawnMote);
    e.update = dt => {
      stepEnv(e, dt);
      if (!e.dead && e.stopAt < 0) topUp(e, false, spawnMote);
    };
    addEmitter(e);
    return handle(e, () => {});
  }

  function spawnConfetti(e, first) {
    const p = take(), pal = e.pal;
    p.kind = CONF; p.pal = pal;
    p.ci = pal.flow ? Math.floor(Math.random() * pal.n) * STEPS + Math.random() * 0.5 : pickCi(pal);
    const Ww = W();
    p.x = rand(-0.05, 1.05) * Ww;
    p.y = first ? rand(-90, -10) : rand(-60, -14);
    p.vx = rand(-80, 80);
    p.vy = first ? rand(200, 680) : rand(30, 160);
    // 끝속도 = ay / k — 종이답게 천천히
    const vt = rand(130, 230);
    p.k = rand(1.6, 2.6); p.ay = vt * p.k;
    p.rot = Math.random() * TAU; p.vrot = rand(-4, 4);
    p.flip = Math.random() * TAU; p.vflip = rand(4, 11) * (Math.random() < 0.5 ? -1 : 1);
    p.ph = Math.random() * TAU; p.f1 = rand(1.8, 4.2); p.a1 = rand(14, 40);
    p.flag = (Math.random() < 0.28 ? 1 : 0) | (Math.random() < 0.35 ? 2 : 0);  // 1 리본 · 2 금속박
    if (p.flag & 1) {
      p.size = rand(20, 32); p.s0 = rand(3.5, 5); p.s1 = rand(4, 9); p.s2 = rand(5, 9);
    } else {
      p.size = rand(10, 17); p.s0 = rand(5.5, 9);
    }
    p.life = 14;
    parts.push(p);
  }
  function confetti(o = {}) {
    if (dead || rm) return;
    const total = Math.round(Math.max(0, num(o.count, 180)) * factor());
    if (!(total > 0)) return;
    const e = emitter('confetti', 0, 0);
    e.pal = palette(o.colors, CONFETTI);
    const dur = Math.max(0.05, num(o.duration, 3));
    let emitted = 0;
    // 처음에 한 움큼 쏟고, 나머지는 duration 동안 잦아들며 흩뿌린다
    e.update = dt => {
      e.age += dt;
      const t = Math.min(1, e.age / dur);
      const want = Math.round(total * (0.35 + 0.65 * (1 - (1 - t) * (1 - t))));
      while (emitted < want) { spawnConfetti(e, emitted < total * 0.35); emitted++; }
      capOldest();
      if (emitted >= total) e.dead = true;
    };
    e.update(0);
    if (!e.dead) emitters.push(e);
    wake();
  }

  // ── 손잡이 없는 제어 ──
  function clear() {
    for (let i = 0; i < parts.length; i++) release(parts[i]);
    parts.length = 0;
    for (let i = 0; i < emitters.length; i++) emitters[i].dead = true;
    emitters.length = 0;
    fxList.length = 0;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    wipe();
  }
  // 안 보일 때: 다 치우고 그림판 메모리(픽셀 버퍼)도 놓아 준다. 다음 resize()가 되살린다.
  function park() {
    if (dead) return;
    clear();
    parked = true;
    if (canvas.width || canvas.height) { canvas.width = 0; canvas.height = 0; }
  }
  function destroy() {
    if (dead) return;
    clear();
    dead = true;
    if (warmId) { unlater(warmId); warmId = 0; }
    if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', onResize);
    if (mq) {
      if (mq.removeEventListener) mq.removeEventListener('change', onMotion);
      else if (mq.removeListener) mq.removeListener(onMotion);
    }
    // 스프라이트(ImageBitmap)를 놓아 준다
    for (const p of pals.values()) {
      for (const a of p.spr) for (const b of a) if (b && b.close) b.close();
      if (p.res.ray) for (const b of p.res.ray) if (b && b.close) b.close();
      for (const b of [p.res.sq, p.res.tri]) if (b && b.close) b.close();
    }
    pals.clear();
    masks.length = 0;
    spare.length = 0;
  }

  const api = {
    resize,
    burst, ring, glow, rays, flash, confetti, dust, pillar, stream,
    get timeScale() { return timeScaleAt(performance.now()); },
    set timeScale(v) { slow = null; tsBase = Math.max(0, num(+v, 1)); },
    slowmo(scale, seconds) {
      const s = Math.max(0, num(+scale, 0.25)), d = num(+seconds, 1);
      if (!(d > 0)) { slow = null; tsBase = 1; return; }
      slow = { from: s, dur: d, t0: performance.now() };
    },
    clear,
    park,
    destroy,
    get active() { return !dead && hasWork(); },
    // 계약 밖 도움(읽기 전용) — 시험·조율용
    get quality() { return q; },
    get reducedMotion() { return rm; },
    get particleCount() { return parts.length; },
    get stats() {
      return { particles: parts.length, effects: fxList.length, emitters: emitters.length, frames: st.frames, lastMs: st.last, avgMs: st.frames ? st.sum / st.frames : 0, maxMs: st.max };
    },
    resetStats() { st.frames = 0; st.sum = 0; st.max = 0; st.last = 0; },
    shake(el, o = {}) { return shake(el, { ...o, reducedMotion: o.reducedMotion === undefined ? rm : o.reducedMotion }); }
  };
  resize();
  warmId = later(warm);
  return api;
}
