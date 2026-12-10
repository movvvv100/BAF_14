// ebuTuoY 카드팩 — 소리 엔진. 모든 소리를 Web Audio로 그 자리에서 합성한다(외부 파일 없음).
// 길: 소리별 gain → 마른 버스 + 공용 리버브 send → master → 24Hz 하이패스 → 컴프레서(리미터, -6dB) → 안전 클리퍼 → 스피커
// import 순간에는 아무것도 만들지 않는다. AudioContext는 처음 unlock()(사용자 제스처) 때 만든다.

// ── 음 ──────────────────────────────────────────────
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// D 장조 펜타토닉(D E F# A B). penta(0) = D4, penta(5) = D5, penta(-5) = D3
const STEPS = [0, 2, 4, 7, 9];
function penta(k) {
  const o = Math.floor(k / 5);
  return mtof(62 + o * 12 + STEPS[k - o * 5]);
}

// ── 작은 도구 ────────────────────────────────────────
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function num(v, lo, hi, def) {
  const x = typeof v === 'boolean' ? NaN : Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def;
}
const unit = (v, def) => num(v, 0, 1, def);

// 소리별 [동시 발음 수, 같은 소리 최소 간격(초)]
const LIMITS = {
  hover: [3, 0.035], ui: [3, 0.03], tick: [4, 0.012], bubble: [5, 0.02], flip: [5, 0.03],
  thud: [4, 0.03], tear: [3, 0.05], whoosh: [3, 0.05], boom: [3, 0.05], reveal: [4, 0.03],
  riser: [2, 0.05], stamp: [3, 0.05], sonar: [3, 0.08], sparkle: [3, 0.04], fanfare: [2, 0.1],
};
const MAX_VOICES = 40;   // 한 번 소리 전체 한도
const MAX_NODES = 1200;  // 살아 있는 노드 한도(미리 예약한 소리 포함)
const LOOP_MAX = 2;      // 같은 이름 loop 동시 수
const LEAD = 0.012;      // 실시간 예약 여유(첫 소리가 잘리지 않게)

// ── 버퍼·곡선 (unlock 때 한 번 만든다) ─────────────────
// 반복해도 이음매 없는 잡음(2ch, RMS 0.5). kind: white | pink | brown
function noiseBuffer(ctx, kind, sec, seed) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec), F = Math.floor(sr * 0.05);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed + c * 101), x = new Float32Array(n + F), R = 1 - 2 * Math.PI * 20 / sr;
    let b0 = 0, b1 = 0, b2 = 0, br = 0, m = 0, px = 0, py = 0;
    for (let i = 0; i < n + F; i++) {
      const w = r() * 2 - 1;
      if (kind === 'white') x[i] = w;
      else if (kind === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        x[i] = b0 + b1 + b2 + w * 0.1848;
      } else {
        br = 0.996 * br + w * 0.06;
        x[i] = br;
      }
      if (kind !== 'white') { py = x[i] - px + R * py; px = x[i]; x[i] = py; }   // 20Hz 아래(DC) 걷어냄
      m += x[i];
    }
    m /= n + F;
    let s = 0;
    for (let i = 0; i < n + F; i++) { x[i] -= m; s += x[i] * x[i]; }
    const k = 0.5 / Math.sqrt(s / (n + F) || 1);
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      // 앞머리를 꼬리와 겹쳐 반복 이음매를 없앤다
      const v = i < F ? x[i] * Math.sqrt(i / F) + x[n + i] * Math.sqrt(1 - i / F) : x[i];
      d[i] = v * k;
    }
  }
  return buf;
}

// 리버브 임펄스: 초기 반사 + 높은 음이 먼저 줄어드는 꼬리(채널별 에너지 1)
function impulse(ctx, sec) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec), pre = Math.floor(sr * 0.011);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(77 + c * 13), d = buf.getChannelData(c);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const k = 0.07 + 0.6 * Math.exp(-t / 0.45);
      lp += k * (r() * 2 - 1 - lp);
      const fade = Math.min(1, t / 0.006) * Math.min(1, (n - i) / (sr * 0.08));
      d[i] = lp * Math.exp(-t / 0.34) * fade;
    }
    for (let j = 0; j < 8; j++) {
      const at = pre + Math.floor(sr * (0.003 + r() * 0.07));
      if (at < n) d[at] += (r() < 0.5 ? -1 : 1) * (0.9 - j * 0.08);
    }
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    const g = 1 / Math.sqrt(e || 1);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return buf;
}

// 은박 바삭 소리 재료: 짧은 잡음 알갱이를 찢는 모양(빠른 시작·빽빽·끝으로 성김)으로 뿌린다
function crackleBuffer(ctx, seed) {
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.42);
  const buf = ctx.createBuffer(2, n, sr);
  let peak = 0;
  for (let c = 0; c < 2; c++) {
    const r = rng(seed * 31 + c * 7 + 1), d = buf.getChannelData(c);
    // 찌-찍-찌익: 짧은 덩어리 몇 개(같은 seed면 두 채널이 같은 리듬)
    const rb = rng(seed * 97 + 5), bursts = [];
    for (let bt = 0; bt < 0.34;) {
      const bd = 0.045 + rb() * 0.09;
      bursts.push([bt, bd, bursts.length ? 0.55 + rb() * 0.45 : 1]);
      bt += bd * (0.55 + rb() * 0.6);
    }
    const densAt = (sec) => {
      let v = 0.06;
      for (const [b0, bd, ba] of bursts) if (sec >= b0 && sec < b0 + bd) v = Math.max(v, ba * Math.pow(Math.sin(Math.PI * (sec - b0) / bd), 0.4));
      return v * (1 - 0.35 * sec / 0.42);
    };
    let i = Math.floor(sr * 0.001);
    while (i < n) {
      const dens = densAt(i / sr);
      i += Math.max(1, Math.floor(sr * (0.0005 + r() * 0.003) / (0.12 + dens)));
      if (i >= n) break;
      const big = r() < 0.07;
      const A = (big ? 0.75 + r() * 0.25 : 0.12 + r() * r() * 0.55) * (0.35 + 0.65 * dens);
      const L = Math.floor(sr * (big ? 0.0025 : 0.0005 + r() * 0.0016)), tau = L / 3 + 1;
      for (let j = 0; j < L && i + j < n; j++) d[i + j] += A * (r() * 2 - 1) * Math.exp(-j / tau);
    }
    let lp = 0;
    for (let k = 0; k < n; k++) {
      const x = k / n;
      lp += 0.5 * (r() * 2 - 1 - lp);
      d[k] += lp * 0.05 * Math.min(1, x / 0.04) * Math.min(1, (1 - x) / 0.2);
      peak = Math.max(peak, Math.abs(d[k]));
    }
  }
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let k = 0; k < n; k++) d[k] *= 0.9 / (peak || 1);
  }
  return buf;
}

// 안전 클리퍼: 0.7까지는 그대로, 그 위는 부드럽게 눌러 0.87을 넘지 않는다(길이 홀수 → 0은 0)
function safetyCurve() {
  const n = 4097, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.18 * Math.tanh((a - 0.7) / 0.18));
  }
  return c;
}
// 비대칭 포화: 낮은 사인에서 짝·홀수 배음을 만들어 폰 스피커에서도 '쿵'이 들리게
function satCurve() {
  const n = 1025, c = new Float32Array(n), k = 2.6, b = 0.3, off = Math.tanh(k * b);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * (x + b)) - off;
  }
  return c;
}

// AudioContext가 없을 때: 모든 것이 조용히 아무것도 안 한다
function noopSfx() {
  let muted = false, volume = 0.8;
  const handle = Object.freeze({ set() {}, stop() {} });
  return {
    unlock: () => Promise.resolve(false),
    suspend: () => Promise.resolve(false),
    get muted() { return muted; },
    set muted(v) { muted = !!v; },
    get volume() { return volume; },
    set volume(v) { volume = num(v, 0, 1, volume); },
    get ctx() { return null; },
    get stats() { return { enabled: false, state: 'none', voices: 0, loops: 0, nodes: 0, peakNodes: 0, byName: {} }; },
    play() {},
    loop() { return handle; },
  };
}

// ── 엔진 ─────────────────────────────────────────────
// context를 주면 그것을 쓴다(OfflineAudioContext 시험용). 없으면 처음 unlock() 때 만든다.
export function createSfx(opts) {
  try {
    const context = opts && typeof opts === 'object' ? opts.context || null : null;
    const G = typeof window !== 'undefined' ? window : globalThis;
    const AC = G.AudioContext || G.webkitAudioContext;
    if (!context && typeof AC !== 'function') return noopSfx();
    return engine(context, AC);
  } catch (e) {
    return noopSfx();
  }
}

function engine(given, AC) {
  let ctx = given, g = null, A = null, dead = false, primed = false;
  let muted = false, volume = 0.8;
  const active = [];   // 살아 있는 보이스(한 번 소리 + loop)
  const loops = [];    // 돌고 있는 loop
  const pending = [];  // ctx가 생기기 전에 부른 loop
  const st = { nodes: 0, peak: 0, dropped: 0, stolen: 0, fading: 0 };   // fading: 멈추는 중인 보이스의 노드 수

  const isOff = () => typeof ctx.startRendering === 'function';
  const now = () => ctx.currentTime;
  const level = () => (muted ? 0 : (volume * volume) / 0.64);   // 기본 0.8 = 1배
  const gesture = () => {
    try { const u = navigator.userActivation; return !!(u && u.isActive); } catch (e) { return false; }
  };

  function ensure(create) {
    if (dead) return false;
    if (!ctx) {
      if (!create || typeof AC !== 'function') return false;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) {
        try { ctx = new AC(); } catch (e2) { dead = true; return false; }
      }
    }
    if (!g) {
      try { build(); } catch (e) { dead = true; g = null; return false; }
      for (const L of pending.splice(0)) if (!L.stopped) { try { startLoop(L); } catch (e) { /* 무시 */ } }
    }
    return true;
  }

  function build() {
    const B = {
      white: noiseBuffer(ctx, 'white', 2, 11),
      pink: noiseBuffer(ctx, 'pink', 3, 23),
      brown: noiseBuffer(ctx, 'brown', 4, 37),
      silent: ctx.createBuffer(1, 128, ctx.sampleRate),
      crackle: [],
    };
    const master = ctx.createGain();
    master.gain.value = level();
    const comp = ctx.createDynamicsCompressor();
    const cp = { threshold: -6, knee: 3, ratio: 20, attack: 0.002 };
    for (const k in cp) { try { comp[k].value = cp[k]; } catch (e) { /* 무시 */ } }
    // 크롬 컴프레서는 이득이 0에서 release 속도로 올라온다 → 처음 잠깐만 release를 아주 짧게(첫 소리가 먹히지 않게)
    try {
      const t0 = ctx.currentTime;
      comp.release.setValueAtTime(0.002, t0);
      comp.release.setValueAtTime(0.14, t0 + 0.06);
    } catch (e) { try { comp.release.value = 0.14; } catch (e2) { /* 무시 */ } }
    const hp = ctx.createBiquadFilter();   // 들리지 않는 20Hz 아래를 걷어 리미터 여유를 지킨다
    hp.type = 'highpass';
    hp.frequency.value = 24;
    hp.Q.value = 0.6;
    const clip = ctx.createWaveShaper();
    clip.curve = safetyCurve();
    const dry = ctx.createGain();
    const verbIn = ctx.createGain();
    const verbHp = ctx.createBiquadFilter();
    verbHp.type = 'highpass';
    verbHp.frequency.value = 200;
    const verb = ctx.createConvolver();
    verb.normalize = false;
    verb.buffer = impulse(ctx, 2.2);
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.8;
    dry.connect(master);
    verbIn.connect(verbHp); verbHp.connect(verb); verb.connect(verbOut); verbOut.connect(master);
    master.connect(hp); hp.connect(comp); comp.connect(clip); clip.connect(ctx.destination);
    g = { master, comp, dry, verbIn, ready: ctx.currentTime + 0.05 };
    A = kit(B);
  }

  // 소리를 짓는 도구. 만든 노드는 보이스에 적어 두었다가 끝나면 한꺼번에 끊는다
  function kit(B) {
    const reg = (V, n) => { V.nodes.push(n); st.nodes++; if (st.nodes > st.peak) st.peak = st.nodes; return n; };
    const SAT = satCurve();
    const K = {
      B, ctx, SAT,
      amp(V, v = 0) { const n = reg(V, ctx.createGain()); n.gain.value = v; return n; },
      osc(V, type, f, t0, t1) {
        const o = reg(V, ctx.createOscillator());
        o.type = type;
        o.frequency.setValueAtTime(f, t0);
        o.start(t0);
        if (t1 != null) o.stop(t1);
        return o;
      },
      noise(V, buf, t0, t1, rate = 1) {
        const s = reg(V, ctx.createBufferSource());
        s.buffer = buf;
        s.loop = true;
        if (rate !== 1) s.playbackRate.value = rate;
        s.start(t0, Math.random() * buf.duration * 0.98);
        if (t1 != null) s.stop(t1);
        return s;
      },
      once(V, buf, t0, rate = 1) {
        const s = reg(V, ctx.createBufferSource());
        s.buffer = buf;
        s.playbackRate.value = rate;
        s.start(t0);
        s.stop(t0 + buf.duration / rate + 0.01);
        return s;
      },
      filt(V, type, f, q = 0.707, gain = 0) {
        const n = reg(V, ctx.createBiquadFilter());
        n.type = type;
        n.frequency.value = f;
        n.Q.value = q;
        if (gain) n.gain.value = gain;
        return n;
      },
      pan(V, p) {
        if (typeof ctx.createStereoPanner !== 'function') return K.amp(V, 1);
        const n = reg(V, ctx.createStereoPanner());
        n.pan.value = p;
        return n;
      },
      shaper(V, curve) { const n = reg(V, ctx.createWaveShaper()); n.curve = curve; return n; },
      delay(V, sec, max) { const n = reg(V, ctx.createDelay(max)); n.delayTime.value = sec; return n; },
      wet(V, v) { const s = K.amp(V, v); V.out.connect(s); s.connect(g.verbIn); return s; },
      crackle() {
        if (B.crackle.length < 3) B.crackle.push(crackleBuffer(ctx, B.crackle.length + 1));
        return pick(B.crackle);
      },
      chain(...ns) { for (let i = 0; i < ns.length - 1; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; },
      // 타악 엔벨로프: 0 → a초 뒤 peak → (hold) → tau로 감쇠. 돌려주는 값 ≈ -60dB 시각
      perc(p, t, a, peak, tau, hold = 0) {
        p.setValueAtTime(0, t);
        p.linearRampToValueAtTime(peak, t + a);
        if (hold > 0) p.setValueAtTime(peak, t + a + hold);
        p.setTargetAtTime(0, t + a + hold, tau);
        return t + a + hold + tau * 7;
      },
      glide(p, from, to, t, dur) { p.setValueAtTime(from, t); p.exponentialRampToValueAtTime(to, t + dur); },
      // FM 종·유리: 모듈레이터 깊이가 빨리 줄어 처음만 반짝인다
      bell(V, dest, f, t, peak, tau, { ratio = 3.5, index = 1.5, itau = 0, a = 0.002 } = {}) {
        const end = t + a + tau * 7;
        const c = K.osc(V, 'sine', f, t, end);
        const m = K.osc(V, 'sine', f * ratio, t, end);
        const mg = K.amp(V, 0);
        m.connect(mg); mg.connect(c.frequency);
        mg.gain.setValueAtTime(index * f * ratio, t);
        mg.gain.setTargetAtTime(0, t, itau || tau * 0.3);
        const e = K.amp(V, 0);
        c.connect(e); e.connect(dest);
        K.perc(e.gain, t, a, peak, tau);
        return end;
      },
      // 서브 충격: 떨어지는 사인 + 포화 배음 층(폰에서도 들리게)
      subhit(V, dest, t, { f0 = 110, f1 = 45, glide = 0.3, peak = 0.6, tau = 0.3, harm = 0.3 } = {}) {
        const end = t + 0.003 + tau * 7;
        const o = K.osc(V, 'sine', f0, t, end);
        K.glide(o.frequency, f0, f1, t, glide);
        const e = K.amp(V);
        o.connect(e); e.connect(dest);
        K.perc(e.gain, t, 0.003, peak, tau);
        if (harm > 0) K.chain(e, K.shaper(V, SAT), K.filt(V, 'bandpass', 190, 0.6), K.amp(V, harm), dest);
        return end;
      },
    };
    return K;
  }

  // ── 보이스 ──
  function voice(name, t) {
    const V = { name, t, end: t + 0.1, nodes: [], out: null, sentinel: null, loop: false, dead: false, clean: false, timer: null, fade: 0 };
    V.out = A.amp(V, 1);
    V.out.connect(g.dry);
    return V;
  }
  // 끝 시각에 멈추는 조용한 소스 하나를 붙여, 끝나면 노드를 전부 끊는다
  function commit(V, end) {
    const s = ctx.createBufferSource();
    V.nodes.push(s); st.nodes++;
    if (st.nodes > st.peak) st.peak = st.nodes;
    s.buffer = A.B.silent;
    s.loop = true;
    s.connect(V.out);
    s.onended = () => cleanup(V);
    s.start(V.t);
    if (end != null) s.stop(end + 0.02);
    V.sentinel = s;
    active.push(V);
  }
  function drop(V) { const i = active.indexOf(V); if (i >= 0) active.splice(i, 1); }
  function cleanup(V) {
    if (V.clean) return;
    V.clean = V.dead = true;
    drop(V);
    if (V.timer) { clearInterval(V.timer); V.timer = null; }
    if (V.sentinel) V.sentinel.onended = null;
    if (V.fade) { st.fading -= V.fade; V.fade = 0; }
    for (const n of V.nodes) {
      if (typeof n.stop === 'function') { try { n.stop(); } catch (e) { /* 이미 멈춤 */ } }
      try { n.disconnect(); } catch (e) { /* 무시 */ }
    }
    st.nodes -= V.nodes.length;
    V.nodes.length = 0;
  }
  // 빨리 멈추기(한도 초과 때). 아직 소리 나기 전이면 바로 치운다
  function kill(V, at) {
    if (V.dead) return;
    V.dead = true;
    drop(V);
    const t = Math.max(at, now());
    if (V.t > now() + 0.001 || V.t >= t - 0.001) { cleanup(V); return; }
    V.fade = V.nodes.length;
    st.fading += V.fade;
    try {
      V.out.gain.cancelScheduledValues(t);
      V.out.gain.setTargetAtTime(0, t, 0.008);
      V.sentinel.stop(t + 0.06);
    } catch (e) { cleanup(V); }
  }

  // 오디오 시간으로 이미 끝났는데 onended가 늦은 보이스는 바로 치운다
  function reap() {
    const t = now() - 0.03;
    for (let i = active.length - 1; i >= 0; i--) {
      const v = active[i];
      if (!v.loop && v.end < t) cleanup(v);
    }
  }
  function play(name, params) {
    try {
      const fn = SOUNDS[name];
      if (typeof fn !== 'function' || muted) return;
      if (!ensure(gesture())) return;
      if (!isOff() && ctx.state !== 'running') {
        // 멈춘 채(iOS 끊김 등)라면 제스처 안에서 다시 깨운다. 이번 소리는 건너뜀
        if (gesture()) unlock();
        return;
      }
      reap();
      const p = params && typeof params === 'object' ? params : {};
      const [max, gap] = LIMITS[name] || [3, 0.03];
      const t = Math.max(g.ready, now() + (isOff() ? 0 : LEAD) + num(p.when, 0, 60, 0));
      // 같은 소리를 거의 같은 순간에 또 부르면 버린다
      for (const v of active) if (v.name === name && !v.loop && Math.abs(v.t - t) < gap) { st.dropped++; return; }
      const V = voice(name, t);
      try { V.end = fn(A, V, p, t); } catch (e) { cleanup(V); return; }
      // 같은 소리끼리 겹치는 수 제한: 오래된 것부터 멈춤
      const over = active.filter((v) => v.name === name && !v.loop && v.t < V.end && v.end > now()).sort((a, b) => a.t - b.t);
      while (over.length >= max) { kill(over.shift(), t); st.stolen++; }
      const shots = active.filter((v) => !v.loop).sort((a, b) => a.t - b.t);
      while (shots.length >= MAX_VOICES) { kill(shots.shift(), t); st.stolen++; }
      // 노드 한도: 오래된 것부터(예약만 된 것은 바로 치움). 멈추는 중인 노드는 곧 풀리니 빼고 센다
      let live = st.nodes - st.fading;
      while (live > MAX_NODES && shots.length) {
        const v = shots.shift();
        live -= v.nodes.length;
        kill(v, t);
        st.stolen++;
      }
      commit(V, V.end);
    } catch (e) { /* 소리 때문에 화면이 멈추면 안 된다 */ }
  }

  // ── loop ──
  function startLoop(L) {
    const same = loops.filter((x) => x.name === L.name);
    while (same.length >= LOOP_MAX) stopLoop(same.shift(), 0.3);
    const t = now() + (isOff() ? 0 : LEAD);
    const V = voice(L.name, t);
    V.loop = true;
    V.out.gain.setValueAtTime(0, t);
    V.out.gain.setTargetAtTime(1, t, 0.05);
    L.V = V;
    try { L.ctl = LOOPS[L.name].init(A, V, L.p, t, { isOff, now }) || null; } catch (e) { cleanup(V); L.stopped = true; return; }
    commit(V, null);
    loops.push(L);
  }
  function stopLoop(L, fade) {
    if (L.stopped) return;
    L.stopped = true;
    let i = pending.indexOf(L);
    if (i >= 0) pending.splice(i, 1);
    i = loops.indexOf(L);
    if (i >= 0) loops.splice(i, 1);
    const V = L.V;
    if (!V || V.dead) return;
    V.dead = true;
    V.fade = V.nodes.length;
    st.fading += V.fade;
    if (V.timer) { clearInterval(V.timer); V.timer = null; }
    const f = num(fade, 0, 20, 0.3), t = Math.max(now(), V.t);
    try {
      V.out.gain.cancelScheduledValues(t);
      V.out.gain.setTargetAtTime(0, t, Math.max(0.004, f / 6));
      V.sentinel.stop(t + Math.max(f, 0.03) + 0.02);
    } catch (e) { cleanup(V); }
  }
  function loop(name, params) {
    const def = LOOPS[name];
    const L = { name, p: {}, V: null, ctl: null, stopped: !def };
    const merge = (np) => {
      if (!def || !np || typeof np !== 'object') return;
      for (const k in def.def) if (k in np) L.p[k] = unit(np[k], L.p[k]);
    };
    const h = {
      set(np) {
        try {
          if (L.stopped) return;
          merge(np);
          if (L.ctl && L.V && !L.V.dead) L.ctl.set(L.p, now());
        } catch (e) { /* 무시 */ }
      },
      stop(fade = 0.3) { try { stopLoop(L, fade); } catch (e) { /* 무시 */ } },
    };
    if (!def) return h;
    try {
      Object.assign(L.p, def.def);
      merge(params);
      if (!ensure(gesture())) { if (!dead) pending.push(L); return h; }
      startLoop(L);
    } catch (e) { /* 무시 */ }
    return h;
  }

  function fadeMaster(tau) {
    if (!g) return;
    try {
      const t = now();
      g.master.gain.cancelScheduledValues(t);
      g.master.gain.setTargetAtTime(level(), t, tau);
    } catch (e) { /* 무시 */ }
  }

  function unlock() {
    try {
      if (!ensure(true)) return Promise.resolve(false);
      if (isOff()) return Promise.resolve(true);
      if (!primed) {
        // iOS: 제스처 안에서 무음 한 번 → 오디오 길이 확실히 열린다
        primed = true;
        try {
          const s = ctx.createBufferSource();
          s.buffer = A.B.silent;
          s.connect(ctx.destination);
          s.onended = () => { try { s.disconnect(); } catch (e) { /* 무시 */ } };
          s.start(0);
        } catch (e) { /* 무시 */ }
      }
      if (ctx.state === 'running') return Promise.resolve(true);
      let r = null;
      try { r = ctx.resume ? ctx.resume() : null; } catch (e) { r = null; }
      const wait = new Promise((res) => setTimeout(res, 800));
      return Promise.race([Promise.resolve(r).catch(() => {}), wait]).then(() => ctx.state === 'running', () => false);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  // 창을 닫거나 탭을 가렸을 때 오디오 장치를 쉬게 한다. 다음 unlock()이 다시 깨운다.
  function suspend() {
    try {
      if (ctx && !isOff() && ctx.state === 'running' && typeof ctx.suspend === 'function') return ctx.suspend().then(() => true, () => false);
    } catch (e) { /* 무시 */ }
    return Promise.resolve(false);
  }

  return {
    unlock,
    suspend,
    get muted() { return muted; },
    set muted(v) { muted = !!v; fadeMaster(0.03); },   // 0.15초 안에 사라짐
    get volume() { return volume; },
    set volume(v) { volume = num(v, 0, 1, volume); fadeMaster(0.05); },
    get ctx() { return ctx; },
    // 디버그용: 살아 있는 보이스·노드 수
    get stats() {
      // byName: 지금 울리거나 예약된 보이스 수(끝났지만 아직 안 치운 것은 빼고)
      const byName = {}, t = ctx ? ctx.currentTime : 0;
      for (const v of active) if (!v.loop && v.end > t) byName[v.name] = (byName[v.name] || 0) + 1;
      return {
        enabled: !dead && !!g, state: ctx ? ctx.state : 'none',
        voices: active.filter((v) => !v.loop).length, loops: loops.length, nodes: st.nodes, peakNodes: st.peak, fading: st.fading,
        dropped: st.dropped, stolen: st.stolen, byName,
      };
    },
    play,
    loop,
  };
}

// ── 한 번 울리는 소리 ─────────────────────────────────
// 각 함수는 (도구 A, 보이스 V, params p, 시작 시각 t)를 받아 노드를 V.out에 잇고 끝 시각을 돌려준다
const SOUNDS = {
  // 유리 같은 아주 작은 반짝
  hover(A, V, p, t) {
    return A.bell(V, V.out, pick([penta(13), penta(14), penta(15)]), t, 0.03, 0.018, { ratio: 2.76, index: 0.5, a: 0.0015 });
  },

  // 부드러운 버튼 딸깍
  ui(A, V, p, t) {
    const o = A.osc(V, 'sine', 1320, t, t + 0.09);
    A.glide(o.frequency, 1320, 760, t, 0.018);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, t, 0.0015, 0.09, 0.013);
    const n = A.noise(V, A.B.white, t, t + 0.04);
    const ne = A.amp(V);
    A.chain(n, A.filt(V, 'bandpass', 3400, 1.4), ne, V.out);
    A.perc(ne.gain, t, 0.0008, 0.07, 0.005);
    const b = A.osc(V, 'sine', 300, t, t + 0.09);
    const be = A.amp(V);
    A.chain(b, be, V.out);
    A.perc(be.gain, t, 0.002, 0.05, 0.014);
    return t + 0.095;
  },

  // 숫자 카운트 째깍
  tick(A, V, p, t) {
    const f = 1700 * Math.pow(2, unit(p.pitch, 0.5) * 1.2) * rand(0.985, 1.015);
    const o = A.osc(V, 'sine', f * 1.3, t, t + 0.035);
    A.glide(o.frequency, f * 1.3, f, t, 0.004);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, t, 0.0005, 0.07, 0.0042);
    const n = A.noise(V, A.B.white, t, t + 0.02);
    const ne = A.amp(V);
    A.chain(n, A.filt(V, 'highpass', 5000, 0.7), ne, V.out);
    A.perc(ne.gain, t, 0.0003, 0.035, 0.0015);
    return t + 0.032;
  },

  // 물방울 '뽁' — 위로 미끄러지는 짧은 사인
  bubble(A, V, p, t) {
    const f0 = 320 * Math.pow(2, unit(p.pitch, 0.5) * 1.6) * rand(0.95, 1.05);
    const o = A.osc(V, 'sine', f0, t, t + 0.08);
    A.glide(o.frequency, f0, f0 * 2.4, t, 0.045);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, t, 0.002, 0.12, 0.0105);
    return t + 0.078;
  },

  // 카드 뒤집기: 스윽 + 톡(순서대로 음이 올라감)
  flip(A, V, p, t) {
    const f = penta(5 + Math.round(num(p.index, 0, 4, 0))), k = f / penta(5);
    const n = A.noise(V, A.B.white, t, t + 0.16);
    const bp = A.filt(V, 'bandpass', 6000 * k, 1.2);
    A.glide(bp.frequency, 6000 * k, 1900 * k, t, 0.11);
    const ne = A.amp(V);
    A.chain(n, bp, ne, V.out);
    ne.gain.setValueAtTime(0, t);
    ne.gain.linearRampToValueAtTime(0.06, t + 0.035);
    ne.gain.setTargetAtTime(0, t + 0.05, 0.022);
    const tt = t + 0.045;
    const o = A.osc(V, 'sine', f * 1.5, tt, tt + 0.2);
    A.glide(o.frequency, f * 1.5, f, tt, 0.01);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, tt, 0.001, 0.14, 0.024);
    const c = A.noise(V, A.B.white, tt, tt + 0.03);
    const ce = A.amp(V);
    A.chain(c, A.filt(V, 'bandpass', 1700 * k, 2.5), ce, V.out);
    A.perc(ce.gain, tt, 0.0005, 0.12, 0.006);
    A.wet(V, 0.04);
    return tt + 0.2;
  },

  // 둔한 착지
  thud(A, V, p, t) {
    const o = A.osc(V, 'sine', 125, t, t + 0.4);
    A.glide(o.frequency, 125, 52, t, 0.09);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, t, 0.002, 0.32, 0.05);
    const o2 = A.osc(V, 'triangle', 250, t, t + 0.25);
    A.glide(o2.frequency, 250, 110, t, 0.07);
    const e2 = A.amp(V);
    A.chain(o2, e2, V.out);
    A.perc(e2.gain, t, 0.002, 0.13, 0.03);
    const sl = A.noise(V, A.B.white, t, t + 0.06);
    const sle = A.amp(V);
    A.chain(sl, A.filt(V, 'bandpass', 900, 1.2), sle, V.out);
    A.perc(sle.gain, t, 0.001, 0.12, 0.012);
    const n = A.noise(V, A.B.brown, t, t + 0.25);
    const ne = A.amp(V);
    A.chain(n, A.filt(V, 'lowpass', 600, 0.7), ne, V.out);
    A.perc(ne.gain, t, 0.001, 0.22, 0.03);
    return t + 0.37;
  },

  // 은박 포장 찢기 (dull: 낮고 둔한 종이)
  tear(A, V, p, t) {
    const dull = !!p.dull;
    const s = A.once(V, A.crackle(), t, dull ? 0.75 : rand(0.95, 1.06));
    const ce = A.amp(V, dull ? 0.55 : 0.42);
    A.chain(s, A.filt(V, dull ? 'lowpass' : 'highpass', dull ? 1500 : 900, 0.7),
      A.filt(V, 'peaking', dull ? 600 : 3300, 1, dull ? 4 : 5), A.filt(V, 'lowpass', dull ? 4000 : 9000, 0.7), ce, V.out);
    // 지익: 올라가는 띠 노이즈(찢는 방향)
    const n = A.noise(V, A.B.white, t, t + 0.55);
    const bp = A.filt(V, 'bandpass', 1800, dull ? 1.2 : 2.5);
    A.glide(bp.frequency, dull ? 350 : 1800, dull ? 1100 : 6500, t, 0.38);
    const ne = A.amp(V);
    A.chain(n, bp, ne, V.out);
    ne.gain.setValueAtTime(0, t);
    ne.gain.linearRampToValueAtTime(dull ? 0.1 : 0.08, t + 0.25);
    ne.gain.setTargetAtTime(0, t + 0.36, 0.03);
    // 처음 '퍽' 몸통
    const b = A.noise(V, A.B.brown, t, t + 0.35);
    const be = A.amp(V);
    A.chain(b, A.filt(V, 'lowpass', dull ? 260 : 420, 0.8), be, V.out);
    A.perc(be.gain, t, 0.002, dull ? 0.4 : 0.28, dull ? 0.06 : 0.04);
    if (!dull) {
      // 끝에 떨어져 나가는 '착'
      const sn = A.noise(V, A.B.white, t + 0.37, t + 0.43);
      const se = A.amp(V);
      A.chain(sn, A.filt(V, 'highpass', 3000, 0.7), se, V.out);
      A.perc(se.gain, t + 0.37, 0.0005, 0.2, 0.008);
    }
    A.wet(V, dull ? 0.03 : 0.05);
    return t + 0.6;
  },

  // 올라가는 바람
  whoosh(A, V, p, t) {
    const d = num(p.duration, 0.2, 4, 0.7);
    const top = t + d * 0.82;
    const n = A.noise(V, A.B.white, t, t + d * 1.4);
    const bp = A.filt(V, 'bandpass', 260, 1.6);
    A.glide(bp.frequency, 260, 3600, t, d * 0.9);
    const bp2 = A.filt(V, 'bandpass', 520, 5);
    A.glide(bp2.frequency, 520, 7000, t, d * 0.9);
    const e = A.amp(V);
    n.connect(bp); bp.connect(e);
    A.chain(n, bp2, A.amp(V, 0.35), e);
    const pn = A.pan(V, -0.55);
    if (pn.pan) { pn.pan.setValueAtTime(-0.55, t); pn.pan.linearRampToValueAtTime(0.55, t + d); }
    A.chain(e, pn, V.out);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(0.05, t + d * 0.35);
    e.gain.linearRampToValueAtTime(0.42, top);
    e.gain.setTargetAtTime(0, top, d * 0.07);
    A.wet(V, 0.2);
    return top + d * 0.5;
  },

  // 서브 저음 충격 + 꼬리
  boom(A, V, p, t) {
    const s = unit(p.size, 0.6);
    let end = A.subhit(V, V.out, t, { f0: 110 - 20 * s, f1: 42 - 6 * s, glide: 0.3 + 0.2 * s, peak: 0.45 + 0.3 * s, tau: 0.2 + 0.22 * s, harm: 0.42 });
    // 몸통: 북 가죽 같은 중저음 잡음(폰 스피커가 내는 대역)
    const bd = A.noise(V, A.B.pink, t, t + 0.6);
    const bde = A.amp(V);
    A.chain(bd, A.filt(V, 'bandpass', 420, 0.8), bde, V.out);
    A.perc(bde.gain, t, 0.002, 0.42 + 0.2 * s, 0.08 + 0.05 * s);
    // 노크: 짧은 중음
    const k = A.osc(V, 'sine', 200, t, t + 0.3);
    A.glide(k.frequency, 200, 70, t, 0.06);
    const ke = A.amp(V);
    A.chain(k, ke, V.out);
    A.perc(ke.gain, t, 0.001, 0.3, 0.04);
    // 딱: 첫 순간
    const c = A.noise(V, A.B.white, t, t + 0.12);
    const ce = A.amp(V);
    A.chain(c, A.filt(V, 'lowpass', 5000, 0.7), ce, V.out);
    A.perc(ce.gain, t, 0.0005, 0.22 + 0.12 * s, 0.018);
    // 잔해 꼬리: 점점 어두워지는 브라운 노이즈
    const b = A.noise(V, A.B.brown, t, t + 3);
    const bl = A.filt(V, 'lowpass', 1400, 0.6);
    A.glide(bl.frequency, 1400, 110, t, 1 + 0.4 * s);
    const be = A.amp(V);
    A.chain(b, bl, be, V.out);
    end = Math.max(end, A.perc(be.gain, t, 0.004, 0.22 + 0.2 * s, 0.2 + 0.2 * s));
    A.wet(V, 0.3 + 0.3 * s);
    return end;
  },

  // 등급 공개
  reveal(A, V, p, t) {
    const r = Math.round(num(p.rarity, 0, 4, 0));
    return REVEAL[r](A, V, t);
  },

  // 긴장 고조: 역재생 심벌 같은 노이즈 + 상승 사인. 정확히 duration에 최고점, 바로 끊김
  riser(A, V, p, t) {
    const d = num(p.duration, 0.3, 12, 2), T = t + d;
    const n = A.noise(V, A.B.white, t, T + 0.08);
    const hp = A.filt(V, 'highpass', 350, 0.7);
    A.glide(hp.frequency, 350, 5200, t, d);
    const ne = A.amp(V);
    A.chain(n, hp, A.filt(V, 'peaking', 6000, 0.8, 5), ne, V.out);
    const knee = Math.max(t + d * 0.5, T - 0.25);
    ne.gain.setValueAtTime(0.0003, t);
    ne.gain.exponentialRampToValueAtTime(0.09, knee);
    ne.gain.exponentialRampToValueAtTime(0.2, T);
    ne.gain.setTargetAtTime(0, T, 0.004);
    // 상승 사인 3겹(근음·5도·옥타브) + 빨라지는 떨림
    const trem = A.amp(V, 0.75);
    const lfo = A.osc(V, 'sine', 4, t, T + 0.08);
    A.glide(lfo.frequency, 4, 26, t, d);
    A.chain(lfo, A.amp(V, 0.25), trem.gain);
    for (const [ratio, lvl] of [[1, 1], [1.5, 0.45], [2, 0.3]]) {
      const o = A.osc(V, 'sine', penta(-5) * ratio, t, T + 0.08);
      A.glide(o.frequency, penta(-5) * ratio, penta(10) * ratio, t, d);
      A.chain(o, A.amp(V, lvl), trem);
    }
    const vg = A.amp(V);
    A.chain(trem, vg, V.out);
    vg.gain.setValueAtTime(0.0003, t);
    vg.gain.exponentialRampToValueAtTime(0.04, knee);
    vg.gain.exponentialRampToValueAtTime(0.085, T);
    vg.gain.setTargetAtTime(0, T, 0.004);
    A.wet(V, 0.08);
    return T + 0.06;
  },

  // 웃긴 '중복!' 도장: 쿵 + 바람 빠지는 '뿌웅'. n이 클수록 크고 낮고 길게
  stamp(A, V, p, t) {
    const n = Math.round(num(p.n, 1, 5, 1)), k = (n - 1) / 4;
    A.subhit(V, V.out, t, { f0: 150, f1: 50, glide: 0.08 + 0.03 * k, peak: 0.28 + 0.22 * k, tau: 0.07 + 0.05 * k, harm: 0.22 + 0.13 * k });
    const c = A.noise(V, A.B.white, t, t + 0.12);
    const ce = A.amp(V);
    A.chain(c, A.filt(V, 'lowpass', 1400, 0.8), ce, V.out);
    A.perc(ce.gain, t, 0.0008, 0.2 + 0.15 * k, 0.018);
    // 뿌웅: 톱니 + 한 옥타브 아래 사각, 미끄러지며 떨린다
    const t2 = t + 0.05, len = 0.3 + 0.24 * k, f0 = 250 - 60 * k, f1 = 115 - 55 * k;
    const lp = A.filt(V, 'lowpass', 2200, 5);
    A.glide(lp.frequency, 2200, 380 - 100 * k, t2, len);
    const lfo = A.osc(V, 'sine', 9 + 3 * k, t2, t2 + len + 0.25);
    const lg = A.amp(V, 0);
    lfo.connect(lg);
    lg.gain.setValueAtTime(10, t2);
    lg.gain.linearRampToValueAtTime(60 + 70 * k, t2 + len);
    for (const [type, mul, lvl] of [['sawtooth', 1, 1], ['square', 0.5, 0.35 + 0.2 * k]]) {
      const o = A.osc(V, type, f0 * mul, t2, t2 + len + 0.25);
      o.frequency.linearRampToValueAtTime(f0 * mul * 1.08, t2 + 0.04);
      o.frequency.exponentialRampToValueAtTime(f1 * mul, t2 + len);
      o.detune.value = type === 'sawtooth' ? 8 : -6;
      lg.connect(o.detune);
      A.chain(o, A.amp(V, lvl), lp);
    }
    const ve = A.amp(V);
    A.chain(lp, ve, V.out);
    const lv = 0.15 + 0.04 * k;
    ve.gain.setValueAtTime(0, t2);
    ve.gain.linearRampToValueAtTime(lv, t2 + 0.02);
    ve.gain.setValueAtTime(lv, t2 + len * 0.6);
    ve.gain.linearRampToValueAtTime(lv * 0.65, t2 + len * 0.92);
    ve.gain.setTargetAtTime(0, t2 + len * 0.92, 0.02);
    A.wet(V, 0.05);
    return t2 + len + 0.2;
  },

  // 잠수함 소나 핑 + 긴 메아리 (깊을수록 낮고 메아리 길게)
  sonar(A, V, p, t) {
    const d = unit(p.depth, 0.3), f = penta(10) * Math.pow(2, -d * 5 / 12);
    const mix = A.amp(V, 1);
    const o = A.osc(V, 'sine', f, t, t + 1.4);
    o.frequency.linearRampToValueAtTime(f * 0.985, t + 1.2);
    const e = A.amp(V);
    A.chain(o, e, mix);
    A.perc(e.gain, t, 0.004, 0.18, 0.17, 0.02);
    const o2 = A.osc(V, 'sine', f * 2, t, t + 0.45);
    const e2 = A.amp(V);
    A.chain(o2, e2, mix);
    A.perc(e2.gain, t, 0.002, 0.04, 0.05);
    mix.connect(V.out);
    // 메아리: 지연 + 되먹임(되먹임 안에서 점점 어두워짐)
    const tail = 1.5 + 1.2 * d;
    const dl = A.delay(V, 0.3 + 0.14 * d, 1);
    const fl = A.filt(V, 'lowpass', 2600 - 1000 * d, 0.5);
    const fb = A.amp(V, 0.3 + 0.17 * d);
    const wg = A.amp(V, 0.5);
    A.chain(mix, dl, fl, fb, dl);
    A.chain(fl, wg, V.out);
    wg.gain.setValueAtTime(0.5, t + tail - 0.3);
    wg.gain.setTargetAtTime(0, t + tail - 0.3, 0.06);
    A.wet(V, 0.3 + 0.25 * d);
    return t + tail;
  },

  // 반짝이 여러 개
  sparkle(A, V, p, t) {
    const pans = [-0.7, 0, 0.7].map((x) => { const pn = A.pan(V, x); pn.connect(V.out); return pn; });
    let end = t;
    for (let i = 0; i < 8; i++) {
      const tt = t + i * 0.05 + Math.random() * 0.025;
      const f = penta(12 + Math.floor(Math.random() * 6) + Math.floor(i / 3));
      end = Math.max(end, A.bell(V, pans[i % 3], f, tt, rand(0.05, 0.09), rand(0.07, 0.12), { ratio: 2, index: 0.8 }));
    }
    const n = A.noise(V, A.B.white, t, t + 0.9);
    const ne = A.amp(V);
    A.chain(n, A.filt(V, 'highpass', 7500, 0.7), ne, V.out);
    ne.gain.setValueAtTime(0, t);
    ne.gain.linearRampToValueAtTime(0.025, t + 0.1);
    ne.gain.setTargetAtTime(0, t + 0.15, 0.12);
    A.wet(V, 0.32);
    return Math.max(end, t + 0.95);
  },

  // 짧은 승리 팡파르 (도감 이정표)
  fanfare(A, V, p, t) {
    const brass = (f, t0, dur, lvl, rel = 0.07) => {
      const lp = A.filt(V, 'lowpass', 400, 1.2);
      lp.frequency.setValueAtTime(400, t0);
      lp.frequency.exponentialRampToValueAtTime(Math.min(5200, f * 8), t0 + 0.035);
      lp.frequency.setTargetAtTime(Math.min(2600, f * 4), t0 + 0.04, 0.12);
      for (const dt of [-7, 7]) {
        const o = A.osc(V, 'sawtooth', f, t0, t0 + dur + 0.45);
        o.detune.value = dt;
        o.connect(lp);
      }
      const e = A.amp(V);
      A.chain(lp, e, V.out);
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(lvl, t0 + 0.015);
      e.gain.setTargetAtTime(lvl * 0.75, t0 + 0.02, 0.06);
      e.gain.setTargetAtTime(0, t0 + dur, rel);
      return t0 + dur + 0.45;
    };
    // 앞 세 음(따·따·따): 한 옥타브 아래를 겹쳐 금관 합주처럼
    [3, 5, 7].forEach((k, i) => {
      brass(penta(k), t + i * 0.11, 0.08, 0.115 + i * 0.006, 0.03);   // 짧게 끊어 또박또박
      brass(penta(k - 5), t + i * 0.11, 0.08, 0.045, 0.03);
    });
    const T = t + 0.33;
    let end = brass(penta(8), T, 0.72, 0.1);
    for (const f of [penta(-5), penta(0), penta(2), penta(3)]) brass(f, T, 0.72, 0.035);
    end = Math.max(end, A.subhit(V, V.out, T, { f0: 110, f1: 55, glide: 0.2, peak: 0.3, tau: 0.18, harm: 0.25 }));
    const n = A.noise(V, A.B.white, T, T + 1.2);
    const ne = A.amp(V);
    A.chain(n, A.filt(V, 'highpass', 6000, 0.7), ne, V.out);
    A.perc(ne.gain, T, 0.002, 0.06, 0.3);
    [15, 17, 18].forEach((k, i) => { end = Math.max(end, A.bell(V, V.out, penta(k), T + 0.08 + i * 0.08, 0.05, 0.12, { ratio: 2, index: 0.7 })); });
    A.wet(V, 0.3);
    return end;
  },
};

// 등급별 공개음 0~4 (위로 갈수록 크고 길고 화려하게)
// 디튠 톱니 화음을 좌우 두 갈래로 벌려 넓게: 갈래마다 같은 필터를 거쳐 왼쪽·오른쪽으로 보낸다
function wideChord(A, V, notes, dets, t, t1, side) {
  const out = A.amp(V, 1);
  [-1, 1].forEach((sg) => {
    const bus = A.amp(V, 1 / (notes.length * 1.7));
    for (const f of notes) for (const dt of dets) {
      if (dt * sg < 0) continue;
      const o = A.osc(V, 'sawtooth', f, t, t1);
      o.detune.value = dt + rand(-2, 2);
      if (V.vib) V.vib.connect(o.detune);
      A.chain(o, A.amp(V, dt === 0 ? 0.7 : 1), bus);
    }
    const pn = A.pan(V, sg * 0.7);
    side(bus, pn);
    pn.connect(out);
  });
  return out;
}
const REVEAL = [
  // 0 일반: 부드러운 한 음 블립
  (A, V, t) => {
    const f = penta(8);
    const o = A.osc(V, 'sine', f, t, t + 0.8);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, t, 0.006, 0.14, 0.09);
    const o2 = A.osc(V, 'sine', f * 2, t, t + 0.4);
    const e2 = A.amp(V);
    A.chain(o2, e2, V.out);
    A.perc(e2.gain, t, 0.004, 0.02, 0.04);
    A.wet(V, 0.12);
    return t + 0.75;
  },
  // 1 희귀: 두 음 상승
  (A, V, t) => {
    let end = A.bell(V, V.out, penta(5), t, 0.11, 0.12, { ratio: 2, index: 0.9 });
    end = Math.max(end, A.bell(V, V.out, penta(8), t + 0.09, 0.145, 0.2, { ratio: 2, index: 1.1 }));
    const o = A.osc(V, 'triangle', penta(3), t + 0.09, t + 1.2);
    const e = A.amp(V);
    A.chain(o, e, V.out);
    A.perc(e.gain, t + 0.09, 0.01, 0.045, 0.16);
    A.wet(V, 0.25);
    return end;
  },
  // 2 영웅: 밝은 3화음 아르페지오
  (A, V, t) => {
    const pans = [-0.45, 0.45].map((x) => { const pn = A.pan(V, x); pn.connect(V.out); return pn; });
    let end = t;
    [10, 12, 13, 15].forEach((k, i) => {
      end = Math.max(end, A.bell(V, pans[i % 2], penta(k), t + i * 0.055, 0.115, 0.26, { ratio: 2, index: 0.9 }));
    });
    const lp = A.filt(V, 'lowpass', 3000, 0.7);
    const pe = A.amp(V);
    for (const k of [5, 7, 8]) A.chain(A.osc(V, 'triangle', penta(k), t, t + 1.6), lp);
    A.chain(lp, pe, V.out);
    pe.gain.setValueAtTime(0, t);
    pe.gain.linearRampToValueAtTime(0.045, t + 0.08);
    pe.gain.setTargetAtTime(0, t + 0.25, 0.3);
    A.wet(V, 0.35);
    return Math.max(end, t + 1.4);
  },
  // 3 전설: 웅장한 장화음 스웰 + 종소리 + 서브 (~2초)
  (A, V, t) => {
    let end = A.subhit(V, V.out, t, { f0: 128, f1: 50, glide: 0.35, peak: 0.27, tau: 0.42, harm: 0.28 });
    const chord = wideChord(A, V, [-5, -2, 0, 2, 3, 5].map(penta), [-9, 9], t, t + 3, (bus, pn) => {
      const lp = A.filt(V, 'lowpass', 250, 1.1);
      lp.frequency.setValueAtTime(250, t);
      lp.frequency.exponentialRampToValueAtTime(3800, t + 0.38);
      lp.frequency.setTargetAtTime(1500, t + 0.42, 0.5);
      A.chain(bus, lp, pn);
    });
    const vca = A.amp(V);
    A.chain(chord, vca, V.out);
    vca.gain.setValueAtTime(0, t);
    vca.gain.linearRampToValueAtTime(0.16, t + 0.05);
    vca.gain.linearRampToValueAtTime(0.4, t + 0.38);   // 스웰
    vca.gain.setTargetAtTime(0.25, t + 0.4, 0.3);
    vca.gain.setTargetAtTime(0, t + 0.95, 0.3);
    end = Math.max(end, A.bell(V, V.out, penta(10), t + 0.01, 0.09, 0.5, { ratio: 3.5, index: 1.3, itau: 0.12 }));
    end = Math.max(end, A.bell(V, V.out, penta(13), t + 0.11, 0.08, 0.45, { ratio: 3.5, index: 1.1, itau: 0.1 }));
    const pans = [-0.6, 0.6].map((x) => { const pn = A.pan(V, x); pn.connect(V.out); return pn; });
    for (let i = 0; i < 5; i++) {
      end = Math.max(end, A.bell(V, pans[i % 2], penta(14 + Math.floor(Math.random() * 5)), t + 0.2 + i * 0.13 + Math.random() * 0.04, 0.04, 0.1, { ratio: 2, index: 0.7 }));
    }
    const n = A.noise(V, A.B.white, t, t + 2);
    const ne = A.amp(V);
    A.chain(n, A.filt(V, 'highpass', 6500, 0.7), ne, V.out);
    ne.gain.setValueAtTime(0, t);
    ne.gain.linearRampToValueAtTime(0.03, t + 0.2);
    ne.gain.setTargetAtTime(0, t + 0.4, 0.3);
    A.wet(V, 0.42);
    return Math.max(end, t + 2.6);
  },
  // 4 신화: 큰 충격 + 넓은 합창 패드 + 위로 흩뿌려지는 무지개 글리터 (~2.8초)
  (A, V, t) => {
    let end = A.subhit(V, V.out, t, { f0: 150, f1: 40, glide: 0.45, peak: 0.34, tau: 0.45, harm: 0.4 });
    const cr = A.noise(V, A.B.white, t, t + 3.5);
    const ce = A.amp(V);
    A.chain(cr, A.filt(V, 'highpass', 2500, 0.6), A.filt(V, 'peaking', 7000, 0.7, 4), ce, V.out);
    A.perc(ce.gain, t, 0.002, 0.14, 0.55);
    // 합창 패드: D 6/9 화음, 톱니 3겹(좌·가운데·우) + 비브라토 → 열리는 로우패스 + '아' 모음 포먼트
    V.vib = A.amp(V, 9);
    A.chain(A.osc(V, 'sine', 5.2, t, t + 4), V.vib);
    const pad = wideChord(A, V, [-5, -2, 0, 1, 2, 3, 4].map(penta), [-13, 0, 13], t, t + 4, (bus, pn) => {
      const lp = A.filt(V, 'lowpass', 300, 0.8);
      lp.frequency.setValueAtTime(400, t);
      lp.frequency.exponentialRampToValueAtTime(5600, t + 0.22);
      lp.frequency.setTargetAtTime(2600, t + 0.3, 0.7);
      A.chain(bus, lp, A.amp(V, 0.55), pn);
      for (const [ff, q, gg] of [[730, 6, 2.2], [1090, 7, 1.2], [2440, 9, 0.7]]) A.chain(bus, A.filt(V, 'bandpass', ff, q), A.amp(V, gg), pn);
    });
    const vca = A.amp(V);
    A.chain(pad, vca, V.out);
    vca.gain.setValueAtTime(0, t);
    vca.gain.linearRampToValueAtTime(0.74, t + 0.08);
    vca.gain.linearRampToValueAtTime(1.07, t + 0.7);   // 충격 뒤에 한 번 더 부풀어 오름
    vca.gain.setValueAtTime(1.07, t + 1.7);
    vca.gain.setTargetAtTime(0, t + 1.7, 0.34);
    // 글리터 아르페지오: D5 → D8, 점점 빨라지며 좌우로 흩뿌림 + 5도 위 메아리 줄기
    const pans = [-0.85, -0.4, 0.4, 0.85].map((x) => { const pn = A.pan(V, x); pn.connect(V.out); return pn; });
    for (let i = 0; i <= 15; i++) {
      const tt = t + 0.09 + 0.72 * Math.pow(i / 15, 1.25), side = (i * 3 + Math.floor(Math.random() * 2)) % 4;
      end = Math.max(end, A.bell(V, pans[side], penta(5 + i), tt, 0.12 - i * 0.003, 0.18, { ratio: i % 2 || i > 9 ? 2 : 3, index: 0.7 }));
      if (i % 2 === 1 && i < 14) end = Math.max(end, A.bell(V, pans[3 - side], penta(8 + i), tt + 0.021, 0.05, 0.14, { ratio: 2, index: 0.5 }));
    }
    // 늦게 흩날리는 반짝이(가벼운 사인)
    for (let i = 0; i < 9; i++) {
      const tt = t + 0.8 + Math.random() * 1.6, f = penta(13 + Math.floor(Math.random() * 8)), e = A.amp(V);
      A.chain(A.osc(V, 'sine', f, tt, tt + 0.9), e, pick(pans));
      end = Math.max(end, A.perc(e.gain, tt, 0.002, rand(0.03, 0.06), 0.12));
    }
    // 무지개 쉬머: 올라가는 띠 노이즈
    const sh = A.noise(V, A.B.white, t, t + 3.2);
    const sb = A.filt(V, 'bandpass', 2500, 3);
    A.glide(sb.frequency, 2500, 11000, t, 2.2);
    const se = A.amp(V);
    A.chain(sh, sb, se, V.out);
    se.gain.setValueAtTime(0, t);
    se.gain.linearRampToValueAtTime(0.05, t + 0.5);
    se.gain.setTargetAtTime(0, t + 1.6, 0.35);
    A.wet(V, 0.5);
    return Math.max(end, t + 3.9);
  },
];

// ── 계속 도는 소리 ───────────────────────────────────
// init(A, V, p, t, env)가 노드를 V.out에 잇고 { set(p, 시각) }을 돌려준다. 바꿀 때는 부드럽게(setTargetAtTime)
const LOOPS = {
  // 팩 충전 우르르: 브라운 노이즈 + 낮은 사인, 진폭 LFO. intensity를 올리면 음높이·볼륨·필터가 올라감
  rumble: {
    def: { intensity: 0.3 },
    init(A, V, p, t) {
      const n = A.noise(V, A.B.brown, t, null);
      const lp = A.filt(V, 'lowpass', 200, 0.9);
      const trem = A.amp(V, 0.7);
      const lfo = A.osc(V, 'sine', 8, t, null);
      A.chain(lfo, A.amp(V, 0.3), trem.gain);
      const ng = A.amp(V, 0);
      A.chain(n, lp, ng, trem);
      const sub = A.osc(V, 'sine', 36.7, t, null);
      const sg = A.amp(V, 0);
      A.chain(sub, sg, trem);
      A.chain(sg, A.shaper(V, A.SAT), A.filt(V, 'bandpass', 170, 0.7), A.amp(V, 0.45), trem);
      const grit = A.noise(V, A.B.white, t, null);
      const gg = A.amp(V, 0);
      A.chain(grit, A.filt(V, 'bandpass', 1800, 1.5), gg, trem);
      trem.connect(V.out);
      const apply = (q, at, tau) => {
        const i = q.intensity;
        lp.frequency.setTargetAtTime(180 + 1300 * Math.pow(i, 1.5), at, tau);
        lfo.frequency.setTargetAtTime(6 + 10 * i, at, tau);
        ng.gain.setTargetAtTime(0.06 + 0.3 * i, at, tau);
        sub.frequency.setTargetAtTime(36.7 * Math.pow(2, i), at, tau);
        sg.gain.setTargetAtTime(0.05 + 0.2 * i, at, tau);
        gg.gain.setTargetAtTime(0.004 + 0.05 * i * i, at, tau);
      };
      apply(p, t, 0.005);
      return { set: (q, at) => apply(q, at, 0.08) };
    },
  },

  // 화면 대기용 아주 작은 앰비언트 패드
  hum: {
    def: { level: 0.5 },
    init(A, V, p, t) {
      const lp = A.filt(V, 'lowpass', 900, 0.5);
      const trem = A.amp(V, 0.8);
      const lfo = A.osc(V, 'sine', 0.13, t, null);
      A.chain(lfo, A.amp(V, 0.2), trem.gain);
      for (const [k, a, off] of [[-5, 0.5, 0.13], [-2, 0.32, 0.21], [1, 0.16, 0.29]]) {
        A.chain(A.osc(V, 'triangle', penta(k) - off, t, null), A.amp(V, a * 0.6), lp);
        A.chain(A.osc(V, 'sine', penta(k) + off, t, null), A.amp(V, a * 0.4), lp);
      }
      const air = A.noise(V, A.B.pink, t, null);
      A.chain(air, A.filt(V, 'bandpass', 3000, 0.6), A.amp(V, 0.025), trem);
      const lv = A.amp(V, 0);
      A.chain(lp, trem, lv, V.out);
      A.wet(V, 0.2);
      const apply = (q, at, tau) => lv.gain.setTargetAtTime(0.05 * q.level, at, tau);
      apply(p, t, 0.005);
      return { set: (q, at) => apply(q, at, 0.15) };
    },
  },

  // 물속으로 내려가기: 로우패스 노이즈 + 느린 흔들림 + 낮은 압력음 + 가끔 물방울. 깊을수록 어둡고 낮게
  dive: {
    def: { depth: 0 },
    init(A, V, p, t, env) {
      const n = A.noise(V, A.B.brown, t, null);
      const lp = A.filt(V, 'lowpass', 1200, 0.8);
      const wob = A.osc(V, 'sine', 0.22, t, null);
      const wg = A.amp(V, 200);
      A.chain(wob, wg, lp.frequency);
      const ng = A.amp(V, 0);
      A.chain(n, lp, ng, V.out);
      const drone = A.osc(V, 'sine', 55, t, null);
      const dg = A.amp(V, 0);
      const sw = A.amp(V, 0.8);
      A.chain(A.osc(V, 'sine', 0.35, t, null), A.amp(V, 0.2), sw.gain);
      A.chain(drone, dg, sw, V.out);
      A.chain(dg, A.shaper(V, A.SAT), A.filt(V, 'bandpass', 160, 0.7), A.amp(V, 0.25), sw);
      // 물방울: 오실레이터 하나를 다시 써서 예약만 한다(노드가 늘지 않음)
      const bo = A.osc(V, 'sine', 400, t, null);
      const be = A.amp(V, 0);
      const bl = A.filt(V, 'lowpass', 2500, 0.7);
      A.chain(bo, be, bl, V.out);
      let next = t + rand(0.5, 1.2);
      const pump = () => {
        const until = env.now() + (env.isOff() ? 30 : 0.8);
        while (next < until) {
          const f0 = rand(300, 800) * (1 - 0.4 * p.depth);
          A.glide(bo.frequency, f0, f0 * 2.4, next, 0.045);
          A.perc(be.gain, next, 0.002, rand(0.04, 0.09), 0.011);
          next += Math.random() < 0.3 ? rand(0.08, 0.14) : rand(0.4, 1.5);
        }
      };
      const apply = (q, at, tau) => {
        const d = q.depth, cut = 1400 * Math.pow(1 - d, 1.6) + 200;
        lp.frequency.setTargetAtTime(cut, at, tau);
        wg.gain.setTargetAtTime(cut * 0.25, at, tau);
        ng.gain.setTargetAtTime(0.13 + 0.09 * d, at, tau);
        drone.frequency.setTargetAtTime(55 * Math.pow(2, -0.6 * d), at, tau);
        dg.gain.setTargetAtTime(0.05 + 0.15 * d, at, tau);
        bl.frequency.setTargetAtTime(Math.max(500, cut * 2.5), at, tau);
      };
      apply(p, t, 0.005);
      pump();
      if (!env.isOff()) V.timer = setInterval(pump, 300);
      return { set: (q, at) => { apply(q, at, 0.25); pump(); } };
    },
  },
};
