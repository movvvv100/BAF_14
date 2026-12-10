/* ebuTuoY · 3D 알고리즘 유니버스 (Three.js)
   - 크기 = 내 피드 비중, 거리 = 보통 사람보다 몇 배 더 보나 (로그, ±4배)
   - 스크롤 진행도 p: 0 = 비중 순위 한 줄(정면) → 1 = 궤도에 배치(카메라가 위로 올라가 궤도면을 내려다봄)
   - 사각지대 행성은 흑백·점선 고리, 탐험하면 켜짐 / 바깥 띠의 별 = 반대 영상, 누르면 열림 */
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const EX = () => (typeof Explore !== 'undefined' ? Explore : null);
const CATN = id => (typeof CATS !== 'undefined' ? CATS[id] : String(id));
const NEON = {1:'#ff4d5e',2:'#c3cfe2',10:'#ff3d9a',15:'#ffa94d',17:'#3dffa8',19:'#3de0ff',20:'#a66bff',22:'#ffe36e',23:'#ff6f4d',24:'#ff7af0',25:'#4d8dff',26:'#ffb3e6',27:'#b5ff4d',28:'#6b7bff',29:'#ffcf8a'};
const GOLD = 0xd9b46a, CY = '#5fd8ff';
const clamp = v => Math.max(0, Math.min(1, v));
const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3)/2;
function lcg(seed){ let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function webglOK(){ try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

// 캔버스로 만드는 작은 텍스처: 부드러운 빛, 점선 고리
function glowTex(color){
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64,64,0,64,64,64); r.addColorStop(0, color); r.addColorStop(.25, color + 'aa'); r.addColorStop(1, color + '00');
  g.fillStyle = r; g.fillRect(0,0,128,128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ringTex(){
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.setLineDash([7,7]); g.beginPath(); g.arc(64,64,58,0,Math.PI*2); g.stroke();
  return new THREE.CanvasTexture(c);
}
const circle = (r, seg = 160) => { const p = []; for (let i = 0; i <= seg; i++){ const a = i/seg*Math.PI*2; p.push(new THREE.Vector3(r*Math.cos(a), 0, r*Math.sin(a))); } return new THREE.BufferGeometry().setFromPoints(p); };

const U = {
  ok: webglOK(), ready: false, visible: false, p: 0, ang: 0, paused: false,
  init(){
    const box = $('uniBox'); if (this.ready || !box) return;
    this.ready = true;
    const W = box.clientWidth, H = box.clientHeight;
    const R = this.renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
    R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.setSize(W, H); R.outputColorSpace = THREE.SRGBColorSpace;
    R.domElement.className = 'u3-canvas'; box.prepend(R.domElement);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(38, W/H, .1, 3000);
    box.insertAdjacentHTML('beforeend', `<div class="u3-labels" id="u3Labels"></div><div class="u3-deco" id="u3Deco"><b>내 피드 비중 순위</b><span>행성 크기 = 내 피드에서의 비중 · 아래로 내리면 각자의 궤도로 흩어집니다</span></div><div class="atlas-tip u3-tip" id="u3Tip"></div>`);
    this.loader = new THREE.TextureLoader();
    this.tex = {};
    this.glow = {}; this.ring = ringTex();
    this.buildSky(); this.buildDisc();
    this.ray = new THREE.Raycaster(); this.ray.params.Points.threshold = 1.2; this.mouse = new THREE.Vector2(-9,-9);
    const el = R.domElement;
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); this.mouse.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1); this.mx = e.clientX - r.left; this.my = e.clientY - r.top; this.paused = true; });
    el.addEventListener('pointerleave', () => { this.mouse.set(-9,-9); this.paused = false; this.hover = null; this.tip(); });
    el.addEventListener('click', () => { const h = this.hover; if (h?.star){ const v = h.star.v; window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(v.id), '_blank', 'noopener'); EX()?.add?.(v); } });
    new ResizeObserver(() => this.resize()).observe(box);
    new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible) this.loop(); }, {threshold: .02}).observe(box);
  },
  resize(){ const box = $('uniBox'); if (!this.renderer) return; const W = box.clientWidth, H = box.clientHeight; this.renderer.setSize(W, H); this.cam.aspect = W/H; this.cam.updateProjectionMatrix(); this.layoutLine(); this.setProgress(this.p); },

  /* 하늘: 별, 금빛 은하수 띠, 별자리 (돌지 않음) */
  buildSky(){
    const sc = this.scene, rnd = lcg(7);
    const n = 2600, pos = new Float32Array(n*3), col = new Float32Array(n*3), c = new THREE.Color();
    for (let i = 0; i < n; i++){
      const u = rnd()*2-1, t = rnd()*Math.PI*2, r = 700 + rnd()*200, s = Math.sqrt(1-u*u);
      pos.set([r*s*Math.cos(t), r*u, r*s*Math.sin(t)], i*3); c.setHSL(.6, .3, .6 + rnd()*.4); col.set([c.r, c.g, c.b], i*3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    sc.add(new THREE.Points(g, new THREE.PointsMaterial({size: 1.6, vertexColors: true, transparent: true, opacity: .8, depthWrite: false})));
    // 은하수: 기울어진 큰 원을 따라 금빛 별가루 + 빛무리
    const band = new THREE.Group(); band.rotation.set(-.62, 0, -.38);   // 다 펼친 카메라(위 40°)에서 궤도면 뒤로 비스듬히 지나가게
    const m = 9000, bp = new Float32Array(m*3), bc = new Float32Array(m*3), gauss = () => { let a = 0; for (let k = 0; k < 6; k++) a += rnd(); return a - 3; };
    for (let i = 0; i < m; i++){
      const t = rnd()*Math.PI*2, lat = gauss() * .09, r = 650;
      bp.set([r*Math.cos(t)*Math.cos(lat), r*Math.sin(lat), r*Math.sin(t)*Math.cos(lat)], i*3);
      c.setHSL(.1 + rnd()*.04, .7, .55 + rnd()*.35); bc.set([c.r, c.g, c.b], i*3);
    }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    band.add(new THREE.Points(bg, new THREE.PointsMaterial({size: 1.3, vertexColors: true, transparent: true, opacity: .75, depthWrite: false, blending: THREE.AdditiveBlending})));
    const haze = glowTex('#e0a04a');
    for (let i = 0; i < 40; i++){
      const t = i/40*Math.PI*2 + rnd()*.1, s = new THREE.Sprite(new THREE.SpriteMaterial({map: haze, transparent: true, opacity: .12 + rnd()*.12, depthWrite: false, blending: THREE.AdditiveBlending}));
      s.position.set(640*Math.cos(t), (rnd()-.5)*20, 640*Math.sin(t)); s.scale.setScalar(140 + rnd()*120); band.add(s);
    }
    sc.add(band);
    // 별자리
    const cons = new THREE.Group(), lm = new THREE.LineBasicMaterial({color: GOLD, transparent: true, opacity: .45}), star = glowTex('#ffe2a3');
    for (let k = 0; k < 14; k++){
      const u = rnd()*1.6-.8, t = rnd()*Math.PI*2, base = new THREE.Vector3(Math.sqrt(1-u*u)*Math.cos(t), u, Math.sqrt(1-u*u)*Math.sin(t)).multiplyScalar(600);
      const pts = [base.clone()];
      for (let j = 0, nn = 3 + Math.floor(rnd()*4); j < nn; j++){ const q = pts.at(-1).clone().add(new THREE.Vector3((rnd()-.5)*90, (rnd()-.5)*70, (rnd()-.5)*90)); pts.push(q.setLength(600)); }
      cons.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm));
      pts.forEach((q, j) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({map: star, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending})); s.position.copy(q); s.scale.setScalar(j ? 7 : 12); cons.add(s); });
    }
    sc.add(cons); this.cons = cons;
  },
  /* 궤도면: 극좌표 격자, 눈금 고리 (금색) */
  buildDisc(){
    const g = this.disc = new THREE.Group();
    const faint = new THREE.LineBasicMaterial({color: GOLD, transparent: true, opacity: .12});
    for (let r = 10; r <= 50; r += 10) g.add(new THREE.LineLoop(circle(r), faint));
    const rad = []; for (let a = 0; a < 360; a += 30){ const t = a*Math.PI/180; rad.push(new THREE.Vector3(6*Math.cos(t), 0, 6*Math.sin(t)), new THREE.Vector3(52*Math.cos(t), 0, 52*Math.sin(t))); }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rad), faint));
    const dial = new THREE.LineBasicMaterial({color: GOLD, transparent: true, opacity: .55}), tk = [];
    for (let a = 0; a < 360; a += 5){ const t = a*Math.PI/180, L = a % 30 ? 1.2 : 2.6; tk.push(new THREE.Vector3(55*Math.cos(t), 0, 55*Math.sin(t)), new THREE.Vector3((55-L)*Math.cos(t), 0, (55-L)*Math.sin(t))); }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tk), dial));
    g.add(new THREE.LineLoop(circle(55), dial));
    this.scene.add(g);
  },

  /* 분석 결과로 행성·별 만들기 */
  render(D){
    this.init(); this.D = D;
    const sc = this.scene;
    if (this.sys) sc.remove(this.sys);
    const sys = this.sys = new THREE.Group(); sc.add(sys);
    const rot = this.rot = new THREE.Group(); sys.add(rot);        // 공전하는 것 (별·빛의 길)
    const Rin = 13, Rmax = 34, Rout = 40, SPAN = 2;
    this.rOf = L => Rin + (Rmax - Rin) * (SPAN - Math.max(-SPAN, Math.min(SPAN, L))) / (2*SPAN);
    const ang = id => CAT_IDS.indexOf(id) / CAT_IDS.length * Math.PI*2 - Math.PI/2;
    const P = D.planets.map(p => ({...p, a: ang(p.id), r: p.mine ? this.rOf(Math.log2(p.k)) : Rout, size: p.mine ? 1.5 + 3.2*Math.sqrt(p.s / D.mx) : 1.3}));
    // 겹치면 각도를 벌린다
    for (let it = 0; it < 200; it++){ let mv = false;
      for (let i = 0; i < P.length; i++) for (let j = i+1; j < P.length; j++){
        const p = P[i], q = P[j], d = Math.hypot(p.r*Math.cos(p.a) - q.r*Math.cos(q.a), p.r*Math.sin(p.a) - q.r*Math.sin(q.a)), need = p.size + q.size + 3.2;
        if (d >= need) continue; let da = Math.atan2(Math.sin(q.a - p.a), Math.cos(q.a - p.a)) || .01;
        const push = Math.min(.06, (need - d) / ((p.r + q.r)/2) * .5) * Math.sign(da); p.a -= push; q.a += push; mv = true; }
      if (!mv) break; }
    [...P].sort((a,b) => b.s - a.s || a.id - b.id).forEach((p, i) => p.rank = i);
    this.P = P;
    // 궤도·평균 고리·바퀴살
    const orbits = this.orbits = new THREE.Group(); sys.add(orbits);
    P.filter(p => p.mine).forEach(p => { const l = new THREE.LineLoop(circle(p.r), new THREE.LineBasicMaterial({color: GOLD, transparent: true, opacity: .32})); orbits.add(l); });
    const ref = new THREE.LineLoop(circle(this.rOf(0), 200), new THREE.LineDashedMaterial({color: 0xffd27a, dashSize: .5, gapSize: 1.6, transparent: true, opacity: .85}));
    ref.computeLineDistances(); orbits.add(ref);
    const out = new THREE.LineLoop(circle(Rout, 200), new THREE.LineDashedMaterial({color: GOLD, dashSize: 1.4, gapSize: 1.6, transparent: true, opacity: .45}));
    out.computeLineDistances(); orbits.add(out);
    this.spokeGeo = new THREE.BufferGeometry(); this.spokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P.length*6), 3));
    this.spokes = new THREE.LineSegments(this.spokeGeo, new THREE.LineBasicMaterial({color: 0xe8eeff, transparent: true, opacity: .2})); sys.add(this.spokes);
    // 나
    const me = this.me = new THREE.Group(); sys.add(me);
    this.tex.me = this.tex.me || this.loader.load('assets/me.webp', t => t.colorSpace = THREE.SRGBColorSpace);
    const meGlow = new THREE.Sprite(new THREE.SpriteMaterial({map: this.glowOf('#3de0ff'), transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending})); meGlow.scale.setScalar(16); me.add(meGlow);
    const meS = new THREE.Sprite(new THREE.SpriteMaterial({map: this.tex.me, transparent: true, depthWrite: false})); meS.scale.setScalar(13); me.add(meS);
    // 행성
    P.forEach(p => {
      const g = p.obj = new THREE.Group(); sys.add(g);
      if (!this.tex[p.id]) this.tex[p.id] = this.loader.load(`assets/planets/p${p.id}.webp`, t => t.colorSpace = THREE.SRGBColorSpace);
      p.halo = new THREE.Sprite(new THREE.SpriteMaterial({map: this.glowOf(NEON[p.id]), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending}));
      p.halo.scale.setScalar(p.size * 5); g.add(p.halo);
      p.spr = new THREE.Sprite(new THREE.SpriteMaterial({map: this.tex[p.id], transparent: true, depthWrite: false})); p.spr.scale.setScalar(p.size * 3); p.spr.userData.p = p; g.add(p.spr);
      p.ringS = new THREE.Sprite(new THREE.SpriteMaterial({map: this.ring, transparent: true, opacity: .7, depthWrite: false})); p.ringS.scale.setScalar(p.size * 2.6); g.add(p.ringS);
    });
    // 반대 영상 별 (공전)
    const rnd = lcg(11), S = this.stars = D.stars.map(s => { const a = ang(s.c) + (rnd() - .5) * 1.3, r = 43 + rnd() * 8; return {...s, p: new THREE.Vector3(r*Math.cos(a), (rnd() - .5) * 3, r*Math.sin(a))}; });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S.flatMap(s => s.p.toArray())), 3));
    sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(S.length*3), 3));
    this.starPts = new THREE.Points(sg, new THREE.PointsMaterial({size: 2.2, map: this.dot || (this.dot = glowTex('#ffffff')), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending})); rot.add(this.starPts);
    this.links = new THREE.Group(); rot.add(this.links);
    this.layoutLine(); this.paint(); this.hud();
    this.setProgress(this.p);
    this.loop();
  },
  glowOf(col){ return this.glow[col] || (this.glow[col] = glowTex(col)); },
  /* 처음 모습: 비중 순위로 한 줄 (카메라 정면, z = 18 평면) */
  layoutLine(){
    if (!this.P) return;
    const order = [...this.P].sort((a,b) => a.rank - b.rank);
    const camDist = 98 - 18, tn = Math.tan(THREE.MathUtils.degToRad(this.cam.fov/2));
    const halfW = tn * camDist * this.cam.aspect * .92, avail = tn * camDist * 2 * .7;   // 위쪽은 제목 자리
    let k = 1, rows, rowH;
    for (;; k *= .92){            // 폭과 높이에 다 들어갈 때까지 줄이기
      rows = [[]]; let w = 0;
      for (const p of order){ const slot = Math.max(p.size * k * 2.6 + 1.6, 7.2 * Math.max(k, .7)); if (w + slot > halfW*2 && rows.at(-1).length){ rows.push([]); w = 0; } rows.at(-1).push({p, slot}); w += slot; }
      rowH = rows.map(rw => Math.max(...rw.map(o => o.p.size)) * k * 2 + 9 * Math.max(k, .75));
      if ((rows.length <= 2 || this.cam.aspect < .9) && rowH.reduce((a,b) => a+b, 0) <= avail || k < .3) break;
    }
    let y = rowH.reduce((a,b) => a+b, 0)/2 - tn * camDist * .14;
    rows.forEach((rw, ri) => { const tot = rw.reduce((a,o) => a + o.slot, 0); let x = -tot/2;
      rw.forEach(o => { o.p.line = new THREE.Vector3(x + o.slot/2, y - rowH[ri]/2, 18); o.p.lk = k; x += o.slot; }); y -= rowH[ri]; });
  },
  /* 탐험 상태 칠하기 */
  paint(){
    this.P.forEach(p => {
      const off = !p.mine && !p.opened;
      p.spr.material.color.set(off ? '#5a5f70' : '#ffffff'); p.spr.material.opacity = off ? .55 : 1;
      p.ringS.visible = !p.mine; p.ringS.material.color.set(p.opened ? '#ffffff' : '#9aa3bb');
      p.halo.material.opacity = p.opened ? .55 : p.mine ? .18 : 0;
    });
    const col = this.starPts.geometry.attributes.color, c = new THREE.Color();
    this.stars.forEach((s, i) => { c.set(s.found ? CY : '#a9d8ff'); if (!s.found) c.multiplyScalar(.75); col.setXYZ(i, c.r, c.g, c.b); });
    col.needsUpdate = true;
    this.links.clear();
    this.stars.filter(s => s.found).forEach(s => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), s.p]), new THREE.LineDashedMaterial({color: CY, dashSize: 1.2, gapSize: .9, transparent: true, opacity: .95}));
      l.computeLineDistances(); l.userData.s = s; this.links.add(l);
    });
  },
  update(D, newId){
    this.D = D;
    D.planets.forEach(q => { const p = this.P.find(x => x.id === q.id); if (p) p.opened = q.opened; });
    const f = new Set(D.stars.filter(s => s.found).map(s => s.v.id)); this.stars.forEach(s => s.found = f.has(s.v.id));
    this.paint(); this.hud();
    const l = this.links.children.find(x => x.userData.s.v.id === newId);
    if (l){ const t0 = performance.now(), end = l.userData.s.p.clone(), pos = l.geometry.attributes.position;
      const grow = () => { const t = clamp((performance.now() - t0) / 1100), e = 1 - Math.pow(1-t, 3); pos.setXYZ(1, end.x*e, end.y*e, end.z*e); pos.needsUpdate = true; l.computeLineDistances(); if (t < 1) requestAnimationFrame(grow); };
      grow(); }
  },
  hud(){
    const D = this.D, blind = this.P.filter(p => !p.mine), opened = blind.filter(p => p.opened).length, ratio = D.stars.length ? D.explored / D.stars.length : 0;
    $('uniHud').innerHTML = `<div class="u-eye">PLANETARIUM · 3D 알고리즘 천체 투영도</div>
      <div class="u-stat">FEED n=${D.n} · EXPLORED ${D.explored}/${D.stars.length} · BLIND SECTORS ${blind.length - opened}/${blind.length}</div>
      <div class="u-bar"><i style="width:${Math.max(2, ratio*100).toFixed(1)}%"></i></div>`;
    if (!$('uniLegend')) $('uniBox').insertAdjacentHTML('beforeend', `<div class="uni-legend" id="uniLegend"><b>범례 <span>LEGEND</span></b>
      <div><i class="lg-solid"></i>실선 궤도 · 내 카테고리</div><div><i class="lg-dash"></i>점선 행성 · 사각지대</div>
      <div><i class="lg-dot"></i>하늘색 별 · 탐험한 영상</div><div><i class="lg-line"></i>크기 = 내 피드 비중</div><div><i class="lg-ref"></i>거리 = 평균보다 몇 배 더 보나</div>
      <small>평균 = ${esc(D.baseName)} · 드래그 없이 스크롤만으로 펼쳐집니다</small></div>`);
  },
  /* 스크롤 진행도 → 행성 위치·카메라 */
  setProgress(p){
    this.p = p; if (!this.P) return;
    const f = (a, b) => clamp((p - a)/(b - a)), n = this.P.length, e = ease(p);
    // 카메라: 정면(낮게) → 비스듬히 위에서
    const fitD = 60 / (Math.tan(THREE.MathUtils.degToRad(this.cam.fov/2)) * this.cam.aspect);   // 세로 화면이면 더 멀리서
    const top = this.cam.aspect < .8 ? 68 : 40;   // 세로 화면은 거의 위에서 내려다봄
    const el = THREE.MathUtils.degToRad(3 + (top - 3)*e), dist = 98 + (Math.max(112, fitD) - 98)*e;
    this.cam.position.set(0, Math.sin(el)*dist, Math.cos(el)*dist); this.cam.lookAt(0, -2*e, 0);
    const ca = Math.cos(this.ang), sa = Math.sin(this.ang), sp = this.spokeGeo.attributes.position;
    this.P.forEach((q, i) => {
      const t = ease(clamp((p - .06 - q.rank * (.4/n)) / .45));
      const a = q.a + this.ang, orbit = new THREE.Vector3(q.r*Math.cos(a), 0, q.r*Math.sin(a));
      // 한 줄 위치는 '정면 카메라 기준'이라 카메라가 올라가도 처음엔 그대로 보이게 그대로 둔다
      const pos = q.line.clone().lerp(orbit, t); pos.y += Math.sin(Math.PI*t) * 6;
      q.obj.position.copy(pos); q.obj.scale.setScalar(q.lk + (1 - q.lk) * t);
      q.t = t; q.world = pos;
      const s = f(.5, .9); sp.setXYZ(i*2, 0, 0, 0); sp.setXYZ(i*2+1, q.mine ? orbit.x*s : 0, 0, q.mine ? orbit.z*s : 0);
    });
    sp.needsUpdate = true;
    this.orbits.children.forEach(l => l.material.opacity = (l.material.isLineDashedMaterial ? .7 : .32) * f(.3,.8));
    this.disc.children.forEach(l => { if (l.material.userData.base == null) l.material.userData.base = l.material.opacity; });
    this.disc.visible = p > .15; this.disc.children.forEach(l => l.material.opacity = l.material.userData.base * f(.15, .7));
    const m = f(.12,.5); this.me.scale.setScalar(.3 + .7*m); this.me.children.forEach(s => s.material.opacity = (s === this.me.children[0] ? .55 : 1) * m);
    this.starPts.material.opacity = f(.7, 1); this.links.children.forEach(l => l.material.opacity = .95 * f(.7, 1));
    this.spokes.material.opacity = .2 * f(.5,.9);
    $('u3Deco').style.opacity = 1 - f(0, .22);
    for (const id of ['uniHud','uniLegend']) if ($(id)) $(id).style.opacity = f(.55, 1);
    this.render1();
  },
  tip(){
    const t = $('u3Tip'), h = this.hover; if (!t) return;
    if (!h){ t.style.opacity = 0; return; }
    if (h.star){ const v = h.star.v; t.innerHTML = `<small style="color:${h.star.found ? CY : '#a9d8ff'}">${h.star.found ? '★ 탐험한 영상' : '반대 영상 · 누르면 열림'}</small><b>${esc(v.title)}</b><span>${esc(v.channel || '')}${v.tag ? ' · ' + esc(v.tag) : ''}</span>`; }
    else { const p = h.planet; t.innerHTML = `<small style="color:${NEON[p.id]}">${esc(CATN(p.id))}</small><b>${p.mine ? `내 피드의 ${(p.s*100).toFixed(1)}% · 평균의 ${p.k >= 1 ? p.k.toFixed(1) + '배' : '1/' + (1/p.k).toFixed(1)}` : p.opened ? '새로 탐험한 카테고리' : '한 번도 안 나온 카테고리 (사각지대)'}</b>`; }
    t.style.opacity = 1; t.style.transform = `translate(${Math.min(this.mx + 14, $('uniBox').clientWidth - 280)}px, ${this.my + 14}px)`;
  },
  /* 이름표: 행성 옆(궤도) / 아래(한 줄) */
  labels(){
    const box = $('u3Labels'); if (!box || !this.P) return;
    if (box.children.length !== this.P.length + 1){
      box.innerHTML = this.P.map(p => `<span class="u3l" style="--c:${p.mine || p.opened ? NEON[p.id] : 'rgba(200,210,230,.55)'}"><b></b><em></em></span>`).join('') + '<span class="u3l me">나</span>';
    }
    const W = this.renderer.domElement.clientWidth, H = this.renderer.domElement.clientHeight, v = new THREE.Vector3();
    const ppu = (H/2) / Math.tan(THREE.MathUtils.degToRad(this.cam.fov/2));
    this.P.forEach((p, i) => {
      const el = box.children[i]; v.copy(p.world).project(this.cam);
      const x = (v.x*.5+.5)*W, y = (-v.y*.5+.5)*H, depth = this.cam.position.distanceTo(p.world), rpx = p.size * p.obj.scale.x * ppu / depth;
      const inLine = p.t < .5, left = !inLine && v.x < -.02;
      el.firstChild.textContent = CATN(p.id);
      el.lastChild.textContent = p.mine ? `${(p.s*100).toFixed(1)}%` : p.opened ? '개척' : '사각지대';
      el.className = 'u3l' + (inLine ? ' line' : left ? ' left' : '');
      el.style.setProperty('--c', p.mine || p.opened ? NEON[p.id] : 'rgba(200,210,230,.55)');
      el.style.transform = inLine ? `translate(${x}px, ${y + rpx*1.25 + 4}px) translate(-50%, 0)` : `translate(${x + (left ? -1 : 1) * (rpx + 6)}px, ${y}px) translate(${left ? '-100%' : '0'}, -50%)`;
      el.style.opacity = inLine ? 1 - clamp((p.t - .2)/.2) : clamp((p.t - .7)/.3);
    });
    const me = box.lastChild; v.set(0,0,0).project(this.cam); me.style.transform = `translate(${(v.x*.5+.5)*W}px, ${(-v.y*.5+.5)*H}px) translate(-50%,-50%)`; me.style.opacity = clamp((this.p - .2)/.3);
  },
  render1(){ if (!this.renderer || !this.P) return; this.labels(); this.renderer.render(this.scene, this.cam); },
  loop(){
    if (this.raf || !this.visible) return;
    let last = performance.now();
    const tick = t => {
      this.raf = null; if (!this.visible) return;
      const dt = Math.min(50, t - last); last = t;
      if (this.p >= 1 && !this.paused && !document.hidden){ this.ang += dt * .00004; this.rot.rotation.y = -this.ang; }
      // 마우스 아래: 별 → 행성
      this.ray.setFromCamera(this.mouse, this.cam);
      let h = null;
      if (this.p > .7){ const hs = this.ray.intersectObject(this.starPts); if (hs.length) h = {star: this.stars[hs[0].index]}; }
      if (!h){ const hp = this.ray.intersectObjects(this.P.map(p => p.spr)); if (hp.length) h = {planet: hp[0].object.userData.p}; }
      if ((h?.star || h?.planet) !== (this.hover?.star || this.hover?.planet)){ this.hover = h; this.renderer.domElement.style.cursor = h?.star ? 'pointer' : 'default'; }
      this.tip();
      this.setProgress(this.p);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
};
window.Uni3D = U;
// 2D로 먼저 그려졌으면 3D로 다시 그리기
if (U.ok) EX()?.rerenderUniverse?.();
