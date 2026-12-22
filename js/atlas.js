/* ebuTuoY · 콘텐츠 지도 (Three.js)
   수천 개 YouTube 인기 영상을 bge-m3 문장 임베딩 → UMAP 3D로 펼친 지도 위에
   내 피드(초록)와 반대 피드(하늘색)를 얹는다. 데이터: data/atlas.json (tools/build_atlas.py로 생성) */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
// 점은 직접 만든 셰이더로 그려서 색 공간 변환이 없다 → 색을 넣을 때도 변환하지 않아야 범례와 같은 색이 나온다
// (THREE.ColorManagement를 끄면 같은 three를 쓰는 체험 탭 장면 색까지 바뀌므로 색마다 따로 되돌린다)
const rawColor = (c, hex) => c.set(hex).convertLinearToSRGB();

const $ = id => document.getElementById(id);
const EX = () => (typeof Explore !== 'undefined' ? Explore : null);   // explore.js의 전역 const
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const NEON = CAT_NEON;   // 카테고리 색은 js/data.js 한 곳에서
const RG = {KR:'한국',US:'미국',JP:'일본',IN:'인도',BR:'브라질',TR:'튀르키예',GB:'영국',MX:'멕시코',FR:'프랑스',ID:'인도네시아',DE:'독일'};
const fmtV = n => n >= 1e8 ? (n/1e8).toFixed(1)+'억' : n >= 1e4 ? Math.round(n/1e4)+'만' : n >= 1e3 ? (n/1e3).toFixed(1)+'천' : String(n);

const A = {
  data: null, ready: false, visible: false, filter: 'all',
  _starting: false, _dirtyMine: false, _io: null, _rayDirty: false, _frame: 0,
  _tmpV: new THREE.Vector3(), _tipOn: false, _tipKey: '', _tipW: 0, _tipH: 0, W: 0, H: 0,

  async load(){
    if (this.data) return this.data;
    const r = await fetch('data/atlas.json?v=1222');
    if (!r.ok) throw new Error('atlas.json 없음');
    const d = await r.json();
    const n = d.id.length;
    d.n = n;
    d.pos = new Float32Array(d.xyz);
    d.rgList = d.rg.map(code => code.split(','));
    this.data = d;
    this.buildIndex();
    return d;
  },

  /* ── 제목 글자 2-gram TF-IDF 색인: 내 피드 제목을 지도 위 가장 가까운 영상들 사이에 놓는 데 쓴다 */
  grams(s){
    const t = String(s||'').toLowerCase().replace(/[\[\]【】()（）|#"'“”‘’!?.,:;~\-_/\\]+/g, ' ').replace(/\s+/g, ' ').trim();
    const g = new Set();
    for (const w of t.split(' ')){ if (!w) continue; if (w.length === 1){ g.add(w); continue; } for (let i = 0; i < w.length - 1; i++) g.add(w.slice(i, i+2)); }
    return [...g];
  },
  buildIndex(){
    const d = this.data, inv = new Map();
    d.id.forEach((_, i) => { for (const g of this.grams(d.t[i] + ' ' + d.ch[i])) { let a = inv.get(g); if (!a) inv.set(g, a = []); a.push(i); } });
    const idf = new Map(); for (const [g, a] of inv) idf.set(g, Math.log(d.n / a.length));
    this.inv = inv; this.idf = idf; this.byId = new Map(d.id.map((v, i) => [v, i]));
    // 카테고리별 무게중심 (비슷한 제목이 없을 때 그 카테고리 근처에 놓기)
    // 한국 인기 영상 중 그 카테고리가 있으면 그 중심, 없으면 전체 중심
    const cen = {}, cenKR = {};
    d.cat.forEach((c, i) => { for (const [m, ok] of [[cen, true], [cenKR, d.rgList[i].includes('KR')]]){ if (!ok) continue;
      const o = m[c] || (m[c] = [0,0,0,0]); o[0]+=d.pos[i*3]; o[1]+=d.pos[i*3+1]; o[2]+=d.pos[i*3+2]; o[3]++; } });
    const mean = o => [o[0]/o[3], o[1]/o[3], o[2]/o[3]];
    this.catCen = Object.fromEntries(Object.keys(cen).map(c => [c, cenKR[c] && cenKR[c][3] >= 5 ? mean(cenKR[c]) : mean(cen[c])]));
  },
  place(title, cat, id, seed){
    const d = this.data;
    if (id && this.byId.has(id)){ const i = this.byId.get(id); return {p:[d.pos[i*3], d.pos[i*3+1], d.pos[i*3+2]], exact:true}; }
    const sc = new Map();
    for (const g of this.grams(title)){ const a = this.inv.get(g); if (!a || a.length > d.n * .08) continue; const w = this.idf.get(g); for (const i of a) sc.set(i, (sc.get(i)||0) + w); }
    let top = [...sc.entries()].map(([i, s]) => [i, s * (d.cat[i] === cat ? 1.35 : 1)]).sort((a,b) => b[1]-a[1]).slice(0, 8);
    const rnd = k => { const x = Math.sin((seed+1) * 9301 + k * 49297) * 233280; return (x - Math.floor(x)) - .5; };
    if (!top.length || top[0][1] < 3){
      const c = this.catCen[cat] || [0,0,0];
      return {p:[c[0] + rnd(1)*6, c[1] + rnd(2)*6, c[2] + rnd(3)*6], exact:false};
    }
    let W = 0, p = [0,0,0];
    for (const [i, s] of top){ W += s; p[0] += d.pos[i*3]*s; p[1] += d.pos[i*3+1]*s; p[2] += d.pos[i*3+2]*s; }
    return {p:[p[0]/W + rnd(1)*1.2, p[1]/W + rnd(2)*1.2, p[2]/W + rnd(3)*1.2], exact:false};
  },

  /* ── 장면 */
  init(){
    const box = $('atlasBox'); if (!box || this.ready) return;
    this.ready = true;
    const W = box.clientWidth || 640, H = box.clientHeight || 480;
    this.W = W; this.H = H;
    const renderer = this.renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H);
    box.prepend(renderer.domElement);
    const scene = this.scene = new THREE.Scene();
    const camera = this.camera = new THREE.PerspectiveCamera(50, W/H, .1, 2000);
    camera.position.set(0, 18, 120);
    const controls = this.controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = .08; controls.enableZoom = false; controls.enablePan = false;
    controls.autoRotate = true; controls.autoRotateSpeed = .35; controls.rotateSpeed = .6;
    // 배경 별가루
    const sg = new THREE.BufferGeometry(), sp = new Float32Array(1500*3);
    for (let i = 0; i < sp.length; i++) sp[i] = (Math.random() - .5) * 900;
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({color: 0x8fa6d8, size: .9, transparent: true, opacity: .35, depthWrite: false})));
    this.ray = new THREE.Raycaster(); this.ray.params.Points.threshold = 1.1; this.mouse = new THREE.Vector2(-9, -9);
    const aim = e => { const r = renderer.domElement.getBoundingClientRect(); if (!r.width || !r.height) return; this.mouse.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1); this.mx = e.clientX - r.left; this.my = e.clientY - r.top; this._rayDirty = true; };
    renderer.domElement.addEventListener('pointermove', aim);
    // 터치: 손을 떼면 pointerleave가 바로 오므로 말풍선을 지우지 않는다 (지우면 눌러도 정보가 안 보임)
    renderer.domElement.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; this.mouse.set(-9,-9); this._rayDirty = false; this.hover = null; this.tip(); });
    // 터치에는 손가락이 움직이기 전 pointermove가 없어서, 누른 자리로 조준을 옮긴다 (안 그러면 이전에 누른 점이 열림)
    renderer.domElement.addEventListener('pointerdown', e => { aim(e); this.down = performance.now(); controls.autoRotate = false; });
    // 터치: 한 번 누르면 말풍선, 같은 점을 한 번 더 누르면 영상 열기 (마우스는 바로 열기)
    renderer.domElement.addEventListener('pointerup', e => {
      if (performance.now() - this.down >= 250 || !this.hover) { this.tapped = null; return; }
      if (e.pointerType === 'touch' && this.tapped !== this.hover.t){ this.tapped = this.hover.t; return; }
      this.tapped = null; this.open(this.hover);
    });
    new ResizeObserver(() => this.resize()).observe(box);
    new IntersectionObserver(es => { this.visible = es[0].isIntersecting && document.body.dataset.tab === 'recap'; if (this.visible) this.loop(); }, {threshold: .05}).observe(box);
    $('atlasZoomIn').onclick = () => this.zoom(.75); $('atlasZoomOut').onclick = () => this.zoom(1.33);
    $('atlasMe').onclick = () => this.fly(this.bubbleC, 70);
    $('atlasAll').onclick = () => this.fly(new THREE.Vector3(0,0,0), 120);
    box.querySelectorAll('[data-rg]').forEach(b => b.onclick = () => { this.filter = b.dataset.rg; box.querySelectorAll('[data-rg]').forEach(x => x.classList.toggle('on', x === b)); this.applyFilter(); });
  },
  resize(){
    const box = $('atlasBox'); if (!this.renderer || !box) return;
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    this.W = W; this.H = H;
    this.renderer.setSize(W, H); this.hudBox = null; this.camera.aspect = W/H; this.camera.updateProjectionMatrix();
  },
  zoom(k){ const c = this.controls, v = this.camera.position.clone().sub(c.target); v.multiplyScalar(k); v.clampLength(12, 260); this.camera.position.copy(c.target).add(v); },
  fly(target, dist){
    if (!target) return;
    const c = this.controls, from = c.target.clone(), fromPos = this.camera.position.clone();
    const dir = fromPos.clone().sub(from).normalize(), toPos = target.clone().add(dir.multiplyScalar(dist)), t0 = performance.now();
    c.autoRotate = false;
    const step = () => { const t = Math.min(1, (performance.now() - t0) / 1100), e = t < .5 ? 2*t*t : 1 - Math.pow(-2*t+2, 2)/2;
      c.target.lerpVectors(from, target, e); this.camera.position.lerpVectors(fromPos, toPos, e); if (t < 1) requestAnimationFrame(step); };
    step();
  },
  pointsMat(){
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {uScale: {value: this.renderer.getPixelRatio() * 260}},
      vertexShader: `attribute float size; attribute vec3 color; attribute float vis; varying vec3 vC; varying float vV;
        void main(){ vC = color; vV = vis; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (uScale / -mv.z); gl_Position = projectionMatrix * mv; }`.replace('void main', 'uniform float uScale; void main'),
      fragmentShader: `varying vec3 vC; varying float vV;
        void main(){ vec2 p = gl_PointCoord - .5; float r = length(p); if (r > .5) discard;
          float core = smoothstep(.5, .0, r); gl_FragColor = vec4(vC, core * vV); }`
    });
  },
  build(){
    const d = this.data, scene = this.scene;
    const col = new Float32Array(d.n*3), size = new Float32Array(d.n), vis = new Float32Array(d.n).fill(1), c = new THREE.Color();
    for (let i = 0; i < d.n; i++){
      rawColor(c, NEON[d.cat[i]] || '#9aa6c4'); col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
      size[i] = .9 + Math.max(0, Math.log10(d.v[i] + 10) - 3) * .35;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    g.setAttribute('vis', new THREE.BufferAttribute(vis, 1));
    this.cloud = new THREE.Points(g, this.pointsMat()); scene.add(this.cloud);
    // 색 범례: 지도 아래 한 줄 (지도에 실제로 있는 카테고리만, 많은 순)
    const cnt = {}; for (let i = 0; i < d.n; i++) cnt[d.cat[i]] = (cnt[d.cat[i]] || 0) + 1;
    const key = document.getElementById('atlasKey');
    if (key) key.innerHTML = `<span class="ak-me"><i></i>내 피드</span><span class="ak-opp"><i></i>반대 피드</span>` +
      Object.keys(cnt).filter(id => CATS[id]).sort((a, b) => cnt[b] - cnt[a]).map(id => `<span><i style="background:${NEON[id]}"></i>${esc(CATS[id])}</span>`).join('');
    // 주제 덩어리 이름표
    const lab = $('atlasLabels');
    lab.innerHTML = (d.clusters || []).slice(0, 22).map((k, i) => `<span data-i="${i}">${esc(k.label)}</span>`).join('');
    this.labelEls = [...lab.children].map((el, i) => ({el, p: new THREE.Vector3(...d.clusters[i].c)}));
  },
  /* 내 피드·반대 피드를 지도에 올리기 (분석할 때마다) */
  mine(){
    const S = EX()?.state?.(); if (!S || !this.data) return;
    this.scene.remove(...[this.myPts, this.oppPts, this.bubble, this.links].filter(Boolean));
    const feed = (S.A.feed || []).map((f, k) => ({...this.place(f.t, f.cat, null, k), t: f.t, ch: f.ch, cat: f.cat, kind: 'feed'}));
    const done = new Set((S.explored || []).map(x => x.id));
    const opp = (EX().videos?.() || []).map((v, k) => ({...this.place(v.title, +v.cat, v.id, 100 + k), t: v.title, ch: v.channel, cat: +v.cat, id: v.id, kind: v.kind, found: done.has(v.id)}));
    this.feed = feed; this.opp = opp;
    const mk = (arr, color, sz) => {
      const g = new THREE.BufferGeometry(), p = new Float32Array(arr.length*3), c = new Float32Array(arr.length*3), s = new Float32Array(arr.length), v = new Float32Array(arr.length).fill(1), cc = new THREE.Color();
      arr.forEach((o, i) => { p.set(o.p, i*3); rawColor(cc, o.found ? '#ffffff' : color); c.set([cc.r, cc.g, cc.b], i*3); s[i] = o.found ? sz*1.5 : sz; });
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.setAttribute('size', new THREE.BufferAttribute(s, 1)); g.setAttribute('vis', new THREE.BufferAttribute(v, 1));
      const m = this.pointsMat(); m.blending = THREE.NormalBlending;
      // 내 피드·반대 피드 점은 흰 테두리를 둘러 같은 색 카테고리 점(스포츠 초록, 과학 하늘색)과 구분
      m.fragmentShader = `varying vec3 vC; varying float vV;
        void main(){ vec2 p = gl_PointCoord - .5; float r = length(p); if (r > .5) discard;
          vec3 c = r > .36 ? vec3(1.0) : vC; gl_FragColor = vec4(c, vV); }`;
      return new THREE.Points(g, m);
    };
    this.myPts = mk(feed, '#3fd068', 4.4); this.oppPts = mk(opp, '#5fd8ff', 3.4);
    this.scene.add(this.myPts, this.oppPts);
    // 필터 버블: 내 피드 영상마다 반지름 BR의 작은 버블. 버블들이 덮는 영상 비율을 센다
    const BR = 7, d = this.data, fp = feed.map(o => new THREE.Vector3(...o.p));
    const C = new THREE.Vector3(); fp.forEach(v => C.add(v)); C.divideScalar(Math.max(1, fp.length));
    this.bubbleC = C; this.bubbleR = 14;
    const bm = new THREE.ShaderMaterial({transparent: true, depthWrite: false,
      uniforms: {uC: {value: rawColor(new THREE.Color(), '#3fd068')}},
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(uC, .025 + f * .42); }`});
    const geo = new THREE.SphereGeometry(BR, 32, 20);
    this.bubble = new THREE.Group();
    fp.forEach(v => { const m = new THREE.Mesh(geo, bm); m.position.copy(v); this.bubble.add(m); });
    this.scene.add(this.bubble);
    let inside = 0;
    for (let i = 0; i < d.n; i++){
      const x = d.pos[i*3], y = d.pos[i*3+1], z = d.pos[i*3+2];
      if (fp.some(v => (v.x-x)**2 + (v.y-y)**2 + (v.z-z)**2 < BR*BR)) inside++;
    }
    const near = o => Math.min(...fp.map(v => v.distanceTo(new THREE.Vector3(...o.p)))) / BR;
    const outN = fp.length ? opp.filter(o => near(o) >= 1).length : 0;   // 어느 버블에도 안 드는 반대 영상 수
    window.ebAtlas = {inside, n: d.n}; dispatchEvent(new Event('ebutuoy:atlas'));   // 리캡 카드가 씀
    $('atlasHud').innerHTML = `<div class="ah-eye">콘텐츠 지도 · ${d.regions.length}개국 인기 영상 ${d.n.toLocaleString()}개</div>
      <div class="ah-big"><b>${(inside / d.n * 100).toFixed(1)}%</b><span>내 피드 버블 안에 드는 영상 (${d.n.toLocaleString()}개 중 ${inside.toLocaleString()}개)</span></div>
      ${opp.length && fp.length ? `<div class="ah-sub">반대 피드 ${opp.length}개 중 <b>${outN}개</b>가 내 버블 밖에 있어요</div>` : ''}`;
    this.hudBox = null;
  },
  applyFilter(){
    const d = this.data; if (!d || !this.cloud) return;
    const vis = this.cloud.geometry.attributes.vis;
    for (let i = 0; i < d.n; i++){
      const rg = d.rgList[i];
      vis.array[i] = this.filter === 'all' ? 1 : this.filter === 'KR' ? (rg.includes('KR') ? 1 : .06) : (rg.some(r => r !== 'KR') ? 1 : .06);
    }
    vis.needsUpdate = true;
  },
  tip(){
    const t = $('atlasTip'), h = this.hover;
    if (!h){
      if (this._tipOn){ t.style.opacity = 0; this._tipOn = false; this._tipKey = ''; }
      return;
    }
    const key = `${h.kind}:${h.id || h.t}`;
    if (key !== this._tipKey){
      this._tipKey = key;
      t.innerHTML = `<small style="color:${h.kind === 'feed' ? '#3fd068' : h.kind === 'atlas' ? (NEON[h.cat] || '#9aa6c4') : '#5fd8ff'}">${h.kind === 'feed' ? '내 피드' : h.kind === 'atlas' ? esc((CATS[h.cat] ? CATS[h.cat] + ' · ' : '') + (h.where || '')) : '반대 피드'}</small><b>${esc(h.t)}</b><span>${esc(h.ch || '')}${h.v ? ' · 조회수 ' + fmtV(h.v) : ''}</span>`;
      this._tipW = t.offsetWidth; this._tipH = t.offsetHeight;
    }
    const tw = this._tipW, th = this._tipH, floor = (this.H || 480) - 64;   // 아래 64px은 버튼 줄
    const y = this.my + 14 + th < floor ? this.my + 14 : Math.max(8, Math.min(this.my - 14, floor) - th);   // 버튼을 가리게 되면 점 위로 띄운다
    if (!this._tipOn){ t.style.opacity = 1; this._tipOn = true; }
    t.style.transform = `translate(${Math.max(8, Math.min(this.mx + 14, (this.W || 640) - tw - 8))}px, ${y}px)`;
  },
  open(h){
    if (!h.id) return;
    const T = window.Taste;
    if (T?.open){
      const v = T.findVideo?.(h.id) || {
        id: h.id, title: h.t || '', channel: h.ch || '',
        cat: +h.cat || 22, kind: h.kind === 'atlas' ? 'foreign' : (h.kind || 'cat'),
        views: h.v || 0, tag: h.where || '',
        reason: h.kind === 'atlas' ? `${h.where || '세계 인기 영상'} 지도에서 고른 영상이에요.` : '반대 피드에 포함된 영상이에요.'
      };
      T.open(v);
      return;
    }
    window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(h.id), '_blank', 'noopener');
    EX()?.add?.({id: h.id, cat: h.cat, kind: h.kind === 'atlas' ? 'atlas' : h.kind, title: h.t});
  },
  loop(){
    if (this.raf || document.hidden) return;
    const tick = () => {
      this.raf = null; if (!this.visible || document.hidden || document.body.dataset.tab !== 'recap') return;
      this.controls.update();
      this._frame++;
      // 마우스 아래 점 (포인터가 캔버스 안에 있고 이동했거나 3프레임마다 1회만 레이캐스트)
      if (this.mouse.x > -2 && (this._rayDirty || this._frame % 3 === 0)){
        this._rayDirty = false;
        this.ray.setFromCamera(this.mouse, this.camera);
        const hits = this.ray.intersectObjects([this.myPts, this.oppPts, this.cloud].filter(Boolean));
        const hit = hits.find(x => x.object !== this.cloud || this.cloud.geometry.attributes.vis.array[x.index] > .5);
        let h = null;
        if (hit){
          const i = hit.index, d = this.data;
          if (hit.object === this.cloud) h = {kind: 'atlas', id: d.id[i], t: d.t[i], ch: d.ch[i], cat: d.cat[i], v: d.v[i], where: d.rgList[i].map(r => RG[r] || r).join(' · ') + ' 인기'};
          else { const o = (hit.object === this.myPts ? this.feed : this.opp)[i]; h = {...o, kind: hit.object === this.myPts ? 'feed' : 'opp'}; }
        }
        if ((h && h.t) !== (this.hover && this.hover.t)){ this.hover = h; this.renderer.domElement.style.cursor = h && h.id ? 'pointer' : 'grab'; }
      }
      if (this.hover || this._tipOn) this.tip();
      // 이름표: 화면 좌표로
      const W = this.W, H = this.H, v = this._tmpV;
      // 왼쪽 위 글자 판과 겹치거나 더 큰 덩어리의 이름표와 겹치면 숨긴다
      const hud = this.hudBox ||= (h => ({x: h.offsetLeft, y: h.offsetTop, w: h.offsetWidth, h: h.offsetHeight}))($('atlasHud')), taken = [];
      for (const L of this.labelEls || []){
        v.copy(L.p).project(this.camera);
        L.w ||= L.el.offsetWidth; L.h ||= L.el.offsetHeight;
        const lx = (v.x*.5+.5)*W - L.w/2, ly = (-v.y*.5+.5)*H - L.h/2;
        const hits = b => lx < b.x + b.w && lx + L.w > b.x && ly < b.y + b.h && ly + L.h > b.y;
        const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && !hits(hud) && !taken.some(hits);
        if (on) taken.push({x: lx - 4, y: ly - 3, w: L.w + 8, h: L.h + 6});
        L.el.style.opacity = on ? Math.max(.25, 1 - (this.camera.position.distanceTo(L.p) - 60) / 140) : 0;
        L.el.style.transform = `translate(${(v.x*.5+.5)*W}px, ${(-v.y*.5+.5)*H}px) translate(-50%,-50%)`;
      }

      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  },
  async start(){
    const box = $('atlasBox'); if (!box || this._starting) return;
    if (this.ready && this.cloud){
      this.mine(); this.applyFilter(); this.resize();
      if (this.visible) this.loop();
      return;
    }
    this._starting = true;
    try {
      await this.load();
      this.init();
      if (!this.cloud) this.build();
      this.mine(); this.applyFilter(); this.resize();
      const r = box.getBoundingClientRect();
      this.visible = document.body.dataset.tab === 'recap' && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
      if (this.visible) this.loop();
      box.classList.remove('loading');
      this._starting = false;
    } catch (e){
      this._starting = false;
      console.warn(e); box.classList.add('empty');
      $('atlasHud').innerHTML = '<div class="ah-eye">콘텐츠 지도</div><div class="ah-sub">지도 데이터를 아직 만들지 않았어요.</div>';
    }
  }
};
window.Atlas = A;
function maybeStartAtlas(){
  const box = $('atlasBox');
  if (!box || !EX()?.state?.() || document.body.dataset.tab !== 'recap') return;
  if (A.cloud){
    if (A._dirtyMine){ A.mine(); A.applyFilter(); A._dirtyMine = false; }
    A.resize();
    const r = box.getBoundingClientRect();
    A.visible = r.height > 0 && r.bottom > 0 && r.top < innerHeight;
    if (A.visible) A.loop();
    return;
  }
  if (A._starting) return;
  A._io?.disconnect();
  A._io = new IntersectionObserver((es, io) => {
    if (es[0].isIntersecting && document.body.dataset.tab === 'recap'){
      io.disconnect(); A._io = null; A.start();
    }
  }, {rootMargin: '400px'});
  A._io.observe(box);
}
// 분석 결과가 그려질 때와 리캡 탭 진입 시에만 지연 로드/갱신
addEventListener('ebutuoy:render', () => {
  if (A.cloud) A._dirtyMine = true;
  maybeStartAtlas();
});
addEventListener('ebutuoy:tab', e => {
  if (e.detail === 'recap') maybeStartAtlas();
  else { A.visible = false; A._io?.disconnect(); A._io = null; }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && A.ready && A.visible && document.body.dataset.tab === 'recap') A.loop();
});
addEventListener('ebutuoy:explore', () => {
  if (!A.cloud) return;
  if (document.body.dataset.tab === 'recap') A.mine();
  else A._dirtyMine = true;
});
if (EX()?.state?.()) maybeStartAtlas();
