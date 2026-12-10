/* ebuTuoY · 3D 알고리즘 빙산 (Three.js)
   - 절차적으로 만든 각진 빙산: 물 위 10%, 물 아래 90%
   - 스크롤 진행도(explore.js의 Iceberg.onScroll)에 맞춰 카메라가 수면 → 층별 깊이 → 해저로 내려간다
   - 층마다 빙산을 두르는 빛의 등고선, 얼음 표면의 음파 점(.ping)은 HTML로 투영해 기존 클릭 동작을 그대로 쓴다
   - WebGL이 없으면 explore.js가 2D 그림 빙산을 그대로 쓴다 */
import * as THREE from 'three';

const EX = () => (typeof Explore !== 'undefined' ? Explore : null);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function webglOK(){ try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }
function lcg(seed){ let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const hash = (i, j) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };

/* 빙산 모양: 높이 y(수면 0)에 따른 반지름 + 각도별 울퉁불퉁함 */
const TOP = 15, BOT = -88;
const PROF = [[15,0],[12,2.6],[8,6],[4,9.2],[0,12.5],[-5,19],[-12,23.5],[-24,25],[-38,22],[-52,16],[-64,11],[-75,6.5],[-83,3],[-88,0]];
function prof(y){
  if (y >= PROF[0][0] || y <= PROF.at(-1)[0]) return 0;
  for (let i = 0; i < PROF.length - 1; i++){
    const [y0, r0] = PROF[i], [y1, r1] = PROF[i+1];
    if (y <= y0 && y >= y1) return lerp(r1, r0, (y - y1) / (y0 - y1));
  }
  return 0;
}
const wob = (a, y) => 1 + .13*Math.sin(3*a + y*.07) + .08*Math.sin(5*a - y*.05 + 1.3) + .05*Math.sin(8*a + y*.11 + 2.1) + .1*Math.sin(2*a + .7);
const RAD = (a, y) => prof(y) * wob(a, y);
const LEAN = y => y > 0 ? y * .32 : 0;            // 물 위 봉우리는 한쪽으로 기울어 있다

export const LAYER_Y = [-10, -27, -45, -62, -77];
const FOC_Y = [null, ...LAYER_Y, -93];
const LCOL = ['#7ee8ff', '#ff9ad9', '#c9a8ff', '#ffc07a', '#3dffa8'];

function ringCurve(y, out = .5){
  const pts = [];
  for (let i = 0; i < 72; i++){ const a = i / 72 * Math.PI * 2, r = RAD(a, y) * 1.03 + out; pts.push(new THREE.Vector3(LEAN(y) + r*Math.sin(a), y, r*Math.cos(a))); }
  return new THREE.CatmullRomCurve3(pts, true);
}
function dotTex(){
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32,32,0,32,32,32); r.addColorStop(0,'#fff'); r.addColorStop(.3,'rgba(255,255,255,.6)'); r.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0,0,64,64); return new THREE.CanvasTexture(c);
}
function rayTex(){
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(200,245,255,1)'); v.addColorStop(1, 'rgba(200,245,255,0)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in';
  const h = g.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = h; g.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}

const B = {
  ok: webglOK(), ready: false, visible: false, f: 0, li: -1, t0: performance.now(), px: 0,
  cx: null, anchor: .5, q: 1,
  init(){
    if (this.ready) return; this.ready = true;
    const R = this.renderer = new THREE.WebGLRenderer({antialias: true});
    R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.outputColorSpace = THREE.SRGBColorSpace;
    R.domElement.className = 'b3-canvas';
    const sc = this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(40, 1, .1, 2500);
    sc.fog = new THREE.FogExp2(0x0b3042, .003);
    const hemi = new THREE.HemisphereLight(0xbfe8ff, 0x0a1a33, 1.15); sc.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(30, 80, 55); sc.add(sun); this.lights = {hemi, sun};
    const rim = new THREE.DirectionalLight(0xff7ad9, 1.1); rim.position.set(-60, 25, -10); sc.add(rim); this.rimL = rim;
    this.buildSky(); this.buildBerg(); this.buildWater(); this.buildDeep();
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible) this.loop(); }, {threshold: .02});
    this.ro = new ResizeObserver(() => this.fit());
  },

  /* 하늘(물 위는 보랏빛 신스웨이브 밤하늘, 물 아래는 깊이에 따라 어두워지는 바다) + 별 */
  buildSky(){
    this.skyU = {uCamY: {value: 10}, uSea: {value: new THREE.Color(.045,.2,.3)}};
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: `varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: `uniform float uCamY; uniform vec3 uSea; varying vec3 vW;
        void main(){
          vec3 d = normalize(vW - cameraPosition);
          vec3 air = d.y > 0. ? mix(vec3(.165,.06,.27), vec3(.02,.016,.06), pow(d.y, .55)) : vec3(.03,.12,.17);
          float t = clamp(-uCamY/95., 0., 1.);
          vec3 sea = uSea * (1. + 1.1*pow(max(d.y, 0.), .8) * (1. - t*.75) - .45*max(-d.y, 0.));
          gl_FragColor = vec4(mix(sea, air, smoothstep(-1.5, 1.5, uCamY)), 1.);
        }`
    }));
    sky.renderOrder = -10; this.scene.add(sky); this.sky = sky;
    const rnd = lcg(11), n = 900, p = new Float32Array(n*3);
    for (let i = 0; i < n; i++){ const a = rnd()*Math.PI*2, e = Math.asin(.06 + rnd()*.94), r = 1000; p[i*3] = r*Math.cos(e)*Math.cos(a); p[i*3+1] = r*Math.sin(e); p[i*3+2] = r*Math.cos(e)*Math.sin(a); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({size: 2.2, color: 0xffffff, sizeAttenuation: false, transparent: true, opacity: .8, fog: false, depthWrite: false}));
    this.scene.add(this.stars);
  },

  /* 빙산: 각진 얼음(평면 셰이딩) + 가장자리 빛(프레넬) */
  buildBerg(){
    const NX = 24, NY = 34, pos = [], col = [], idx = [];
    const cTop = new THREE.Color('#f4fcff'), cSh = new THREE.Color('#b9ecff'), cMid = new THREE.Color('#3d86bd'), cDeep = new THREE.Color('#0f2f57'), c = new THREE.Color();
    for (let j = 0; j <= NY; j++){
      const v = j / NY, y0 = lerp(TOP, BOT, Math.pow(v, 1.08));
      for (let i = 0; i <= NX; i++){
        const ii = i % NX, a = ii / NX * Math.PI * 2;
        const inner = j > 0 && j < NY, y = inner ? y0 + (hash(ii, j) - .5) * 2.6 : y0;
        const aj = inner ? a + (hash(ii + 3, j + 5) - .5) * (Math.PI * 2 / NX) * .7 : a;
        const r = RAD(aj, y) * (inner ? .9 + hash(j, ii + 7) * .2 : 1);
        pos.push(LEAN(y) + r*Math.sin(aj), y, r*Math.cos(aj));
        if (y > 0) c.copy(cTop); else if (y > -35) c.copy(cSh).lerp(cMid, -y/35); else c.copy(cMid).lerp(cDeep, clamp((-y-35)/50));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++){
      const a = j*(NX+1) + i, b = a + NX + 1;
      idx.push(a, b, a+1, a+1, b, b+1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const grp = this.berg = new THREE.Group(); this.scene.add(grp);
    grp.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: .42, metalness: .04, emissive: 0x0a2a44, emissiveIntensity: .55})));
    const rim = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vec4 w = modelMatrix*vec4(position,1.); vY = w.y; vec4 mv = viewMatrix*w; vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ float f = pow(1. - max(dot(normalize(vN), normalize(vV)), 0.), 2.4);
          vec3 c = mix(vec3(.37,.85,1.), vec3(1.,.48,.86), smoothstep(-.5,.5,vY));
          gl_FragColor = vec4(c * f * mix(.95, .4, clamp(-vY/90., 0., 1.)), 1.); }`
    }));
    grp.add(rim);
    // 수면선(빛나는 띠) + 층마다 등고선
    const tube = (curve, r, color, op) => new THREE.Mesh(new THREE.TubeGeometry(curve, 160, r, 6, true),
      new THREE.MeshBasicMaterial({color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
    const wl = ringCurve(.15, .3);
    grp.add(tube(wl, .22, 0x7ee8ff, .95), tube(wl, .9, 0x7ee8ff, .16));
    this.rings = LAYER_Y.map((y, li) => {
      const cv = ringCurve(y, .7), core = tube(cv, .14, LCOL[li], .5), halo = tube(cv, .75, LCOL[li], .08);
      grp.add(core, halo); return {core, halo};
    });
  },

  /* 수면: 위에서는 네온 격자가 깔린 어두운 바다, 아래에서는 일렁이는 빛 */
  buildWater(){
    this.waterU = {uTime: {value: 0}};
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-Math.PI/2), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, uniforms: this.waterU,
      vertexShader: `varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: `uniform float uTime; varying vec3 vW;
        void main(){
          float d = length(vW.xz - cameraPosition.xz);
          if (gl_FrontFacing){
            vec2 g = abs(fract(vW.xz/14.) - .5); float ln = smoothstep(.485, .5, max(g.x, g.y));
            float glint = .5 + .5*sin(vW.x*.09 + uTime*.6) * sin(vW.z*.07 - uTime*.4);
            vec3 c = vec3(.03,.14,.22) + vec3(.35,.85,1.)*ln*.28*exp(-d/260.) + vec3(.6,.3,.8)*glint*.05*exp(-d/300.);
            gl_FragColor = vec4(c, mix(.8, .95, clamp(d/600., 0., 1.)));
          } else {
            float r = sin(vW.x*.16 + uTime*.9)*sin(vW.z*.13 - uTime*.7) + .6*sin((vW.x + vW.z)*.09 + uTime*.5);
            vec3 c = vec3(.25,.72,.86) + vec3(.35,.45,.4)*r*.45;
            gl_FragColor = vec4(c, .62*exp(-d/260.));
          }
        }`
    }));
    m.renderOrder = 2; this.scene.add(m);
    // 빛줄기
    const tex = rayTex(), rnd = lcg(5);
    this.rays = Array.from({length: 12}, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
      const w = 3 + rnd()*7, h = 40 + rnd()*30;
      s.scale.set(w, h, 1); s.position.set(-80 + rnd()*160, -h/2 + 1, -50 + rnd()*70); s.material.rotation = -.2 + rnd()*.12;
      s.userData.base = .05 + rnd()*.1; s.userData.ph = rnd()*6; this.scene.add(s); return s;
    });
  },

  /* 물속: 해양 눈(떠다니는 입자), 해저 지형, 해저의 생물 빛 */
  buildDeep(){
    const rnd = lcg(3), n = 1800, p = new Float32Array(n*3);
    for (let i = 0; i < n; i++){ p[i*3] = -110 + rnd()*220; p[i*3+1] = -100 * rnd(); p[i*3+2] = -70 + rnd()*150; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.snowU = {uTime: {value: 0}, uScale: {value: 300}};
    this.snow = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.snowU,
      vertexShader: `uniform float uTime; uniform float uScale; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uTime*.7, 100.) - 100.; p.x += sin(uTime*.25 + position.z)*1.2;
          vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
          gl_PointSize = .5 * uScale / -mv.z; vA = clamp(1. - (-mv.z)/170., 0., 1.) * step(p.y, -1.); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.8,.94,1.) * smoothstep(.5, .0, d) * vA * .7, 1.); }`
    }));
    this.scene.add(this.snow);
    // 해저
    const sg = new THREE.PlaneGeometry(2400, 2400, 120, 120).rotateX(-Math.PI/2), sp = sg.attributes.position;
    for (let i = 0; i < sp.count; i++){ const x = sp.getX(i), z = sp.getZ(i); sp.setY(i, -97 + 3.2*Math.sin(x*.05)*Math.cos(z*.045) + 1.6*Math.sin(x*.13 + z*.09) + (hash(i, 3) - .5)*1.4); }
    sg.computeVertexNormals();
    this.scene.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({color: 0x07182a, flatShading: true, roughness: 1, emissive: 0x020b16, emissiveIntensity: 1})));
    const m = 260, bp = new Float32Array(m*3), bc = new Float32Array(m*3), cc = new THREE.Color();
    const pal = ['#3dffa8', '#5fd8ff', '#c9a8ff'];
    for (let i = 0; i < m; i++){ bp[i*3] = -140 + rnd()*280; bp[i*3+1] = -95 + rnd()*4; bp[i*3+2] = -160 + rnd()*185; cc.set(pal[i % 3]); bc.set([cc.r, cc.g, cc.b], i*3); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    this.scene.add(new THREE.Points(bg, new THREE.PointsMaterial({size: 1.3, map: dotTex(), vertexColors: true, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false})));
  },

  /* explore.js가 빙산 섹션을 다시 그릴 때마다 호출: 캔버스와 음파 점을 붙인다 */
  mount(stick, layers){
    this.init();
    this.stick = stick; this.layers = layers;
    stick.prepend(this.renderer.domElement);
    stick.querySelector('.b3-tags')?.remove();
    stick.insertAdjacentHTML('beforeend', `<div class="b3-tags"><span class="b3-tag wl">0m · 수면</span>${layers.map((L, li) =>
      `<span class="b3-tag" style="--c:${LCOL[li]}">${L.depth.toLocaleString()}m · ${L.name}</span>`).join('')}</div>`);
    this.tags = [...stick.querySelectorAll('.b3-tag')];
    // 음파 점: 층마다 얼음 앞쪽 호를 따라 고르게
    this.pings = [...stick.querySelectorAll('.ping')].map(el => {
      const li = +el.dataset.li, i = +el.dataset.i, n = layers[li].n;
      const a = n === 1 ? 0 : -.95 + 1.9 * i / (n - 1), y = LAYER_Y[li] + (n > 3 && li >= 3 ? (i % 2 ? -1.6 : 1) : 0);
      const r = RAD(a, y) * 1.03 + .6;
      return {el, p: new THREE.Vector3(LEAN(y) + r*Math.sin(a), y, r*Math.cos(a))};
    });
    this.io.disconnect(); this.io.observe(stick);
    this.ro.disconnect(); this.ro.observe(stick);
    stick.onpointermove = e => { const b = stick.getBoundingClientRect(); this.px = (e.clientX - b.left) / b.width - .5; };
    this.fit(); this.render1();
  },
  // 화면 크기와 빙산이 놓일 자리(cx: 가로 중심 px, anchor: 세로 위치 비율, q: 빙산이 쓰는 가로 비율)
  place(cx, anchor, q){ this.cx = cx; this.anchor = anchor; this.q = q; this.fit(); },
  fit(){
    const st = this.stick; if (!st || !this.renderer) return;
    const W = st.clientWidth, H = st.clientHeight; if (!W || !H) return;
    this.W = W; this.H = H;
    this.renderer.setSize(W, H);
    const cam = this.cam; cam.aspect = W / H;
    const narrow = W < 700, cx = narrow ? W * .42 : (this.cx ?? W/2);   // 좁은 화면은 오른쪽에 깊이 태그 자리를 남긴다
    cam.setViewOffset(W, H, -(cx - W/2), (.5 - this.anchor) * H, W, H);
    cam.updateProjectionMatrix();
    const tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    this.D = Math.max(64, (narrow ? 44 : 36) / (tn * cam.aspect * this.q));
    this.snowU.uScale.value = H;
    this.setFocus(this.f, this.li);
  },
  // f: 0 = 수면 위, 1..5 = 각 층, 6 = 해저 (소수 = 그 사이) / li: 지금 보고 있는 층
  setFocus(f, li){
    this.f = f; this.li = li;
    if (!this.ready) return;
    const D = this.D || 80;
    const conf = k => k === 0 ? {ty: -14, cy: 20, d: D * 1.5} : {ty: FOC_Y[k], cy: FOC_Y[k] + 5, d: D};
    const i0 = Math.floor(clamp(f, 0, 6)), i1 = Math.min(i0 + 1, 6), t = clamp(f, 0, 6) - i0;
    const a = conf(i0), b = conf(i1);
    this.camT = {ty: lerp(a.ty, b.ty, t), cy: lerp(a.cy, b.cy, t), d: lerp(a.d, b.d, t)};
    this.rings?.forEach((r, i) => { const on = i === li; r.core.material.opacity = on ? 1 : .35; r.halo.material.opacity = on ? .3 : .06; });
    this.tags?.forEach((el, i) => el.classList.toggle('on', i - 1 === li || (i === 0 && li < 0)));
    if (!this.visible) this.render1();
  },
  loop(){
    if (this.raf) return;
    const step = () => { this.raf = null; if (!this.visible) return; this.render1(); this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  },
  render1(){
    if (!this.ready || !this.W) return;
    const time = (performance.now() - this.t0) / 1000, c = this.camT || {ty: -14, cy: 20, d: 120};
    const cam = this.cam, sway = .22 * Math.sin(time * .07);
    this.berg.rotation.y = sway;
    cam.position.set(this.px * 10, c.cy, c.d); cam.lookAt(0, c.ty, 0);
    const y = cam.position.y, deep = clamp(-y / 95);
    this.skyU.uCamY.value = y; this.waterU.uTime.value = time; this.snowU.uTime.value = time;
    const fog = this.scene.fog;
    if (y > 0) { fog.color.setRGB(.09, .05, .18); fog.density = .0018; }
    else { const k = Math.pow(deep, .6); fog.color.setRGB(lerp(.045, .004, k), lerp(.2, .016, k), lerp(.3, .04, k)); fog.density = (.009 + .009 * deep) * 80 / (this.D || 80); }
    this.skyU.uSea.value.copy(y > 0 ? new THREE.Color(.045, .2, .3) : fog.color);
    this.lights.sun.intensity = lerp(2.3, .8, deep); this.rimL.intensity = y > 0 ? 1.1 : .2; this.lights.hemi.intensity = lerp(1.15, .55, deep);
    this.stars.material.opacity = y > 0 ? .8 : 0;
    const shallow = y > 0 ? .45 : clamp(1 - deep * 1.6);
    this.rays.forEach(s => s.material.opacity = s.userData.base * shallow * (.75 + .25 * Math.sin(time * .6 + s.userData.ph)));
    this.renderer.render(this.scene, cam);
    this.project();
  },
  // 3D 위치 → 화면 좌표: 음파 점과 깊이 태그를 따라 붙인다
  project(){
    const v = new THREE.Vector3(), W = this.W, H = this.H, m = this.berg.matrixWorld;
    this.berg.updateMatrixWorld();
    for (const p of this.pings || []){
      v.copy(p.p).applyMatrix4(m).project(this.cam);
      const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      p.el.style.left = ((v.x + 1) / 2 * W).toFixed(1) + 'px'; p.el.style.top = ((1 - v.y) / 2 * H).toFixed(1) + 'px';
      p.el.style.visibility = off ? 'hidden' : '';
    }
    (this.tags || []).forEach((el, i) => {
      const y = i === 0 ? .2 : LAYER_Y[i - 1], a = Math.PI / 2 + .25;
      v.set(LEAN(y) + (RAD(a, y) * 1.03 + 2) * Math.sin(a), y, (RAD(a, y) + 2) * Math.cos(a)).applyMatrix4(m).project(this.cam);
      const off = v.z > 1 || v.y < -1.05 || v.y > 1.05;
      el.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H).toFixed(1)}px)`;
      el.style.visibility = off ? 'hidden' : '';
    });
  }
};

window.Berg3D = B;
if (B.ok) EX()?.rerenderIceberg?.();
