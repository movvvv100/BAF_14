/* ebuTuoY · 나의 시점 (Three.js 몰입 체험)
   1) 우주: 스크롤을 내리면 위에서 보던 작은 태양계에서 '나' 행성 위로 내려와, 내 주위를 공전하는 알고리즘 행성들을 올려다본다
      크기 = 내 피드 비중, 거리 = 보통 사람보다 몇 배 더 보나(가까울수록 더 많이 봄), 사각지대 카테고리는 멀고 흐린 회색 행성
   2) Enter → '나' 행성 대기권 돌입 → 행성 안의 바다와 빙산 (물 위 일부)
   3) Enter → 물에 빠진다 (흔들림·물보라·거품·소리·진동) → 물 아래 대부분을 따라 가라앉는다
   4) Enter → 체험을 마치고 아래 '알고리즘 빙산' 음파 탐사로 이어진다 / Esc → 우주로 돌아가기 */
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Sky} from 'three/addons/objects/Sky.js';
import {Water} from 'three/addons/objects/Water.js';
import {Lensflare, LensflareElement} from 'three/addons/objects/Lensflare.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';

// 잘못된 픽셀(NaN·무한대)을 블룸 전에 지운다. 그대로 두면 블룸이 번지게 해서 검은 네모가 깜빡인다
const SafePass = {uniforms: {tDiffuse: {value: null}},
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); bool bad = any(isnan(c)) || any(isinf(c)); gl_FragColor = bad ? vec4(0.) : clamp(c, 0., 64.); }'};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const EX = () => (typeof Explore !== 'undefined' ? Explore : null);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3)/2;
const easeIn = t => t*t*t, easeOut = t => 1 - Math.pow(1 - t, 3);
const pct = v => Math.round(v * 100);   // 다른 장과 같은 반올림 (정수 %)
function lcg(seed){ let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function webglOK(){ try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; } }

/* ── GLSL: 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT) + fbm ── */
const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+10.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
  return 105.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<6;i++){ s+=a*snoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
float fbm3(vec3 p){ float s=0., a=.5; for(int i=0;i<3;i++){ s+=a*snoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
`;

/* 카테고리별 행성 외형: 종류(0 가스, 1 얼음거인, 2 바다, 3 얼음, 4 암석) · 색 3단 · 고리 · 구름 */
const LOOK = {
  1:  {t:4, c:['#3a1410','#a8442c','#e9a27a'], cl:.15},
  2:  {t:4, c:['#26282c','#6f747c','#c3c8cf'], cl:0},
  10: {t:0, c:['#4a1030','#c2417f','#f8c3db']},
  15: {t:4, c:['#3d2a12','#b0782f','#efcf96'], cl:.35},
  17: {t:2, c:['#0b2a3a','#2f8a52','#b8e6c0'], cl:.5},
  19: {t:2, c:['#06304a','#3a8f5a','#e3d3a8'], cl:.55},
  20: {t:0, c:['#1e1040','#6b4bc4','#d4c6ff'], ring:'#b9a6ff'},
  22: {t:0, c:['#5a3f12','#d9a441','#fbe6b8'], ring:'#e9d3a0'},
  23: {t:4, c:['#2a0d05','#d2552a','#ffc08a'], cl:.1},
  24: {t:0, c:['#2c0f3d','#a64ec4','#f6d2ff'], ring:'#e7c3ff'},
  25: {t:1, c:['#0b1f4d','#2f6fd1','#b4d2ff']},
  26: {t:3, c:['#5a3346','#e58fb7','#fff0f6']},
  27: {t:4, c:['#1d2c0d','#7aa83a','#dff3b0'], cl:.3},
  28: {t:1, c:['#15183f','#4a55c2','#c7cdff']},
  29: {t:4, c:['#2b1d14','#8a6a50','#dccab4'], cl:.25}
};
const NEON = CAT_NEON;   // 카테고리 색은 js/data.js 한 곳에서

/* ── 작은 캔버스 텍스처들 ── */
function canvasTex(w, h, draw){ const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); return t; }
const glowTex = (inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,.25)') => canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64,64,0,64,64,64); r.addColorStop(0, inner); r.addColorStop(.25, mid); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0,0,128,128); });
const ringFlareTex = () => canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64,64,40,64,64,62); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(.6, 'rgba(160,210,255,.35)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0,0,128,128); });
const bubbleTex = () => canvasTex(64, 64, (g) => {
  g.strokeStyle = 'rgba(220,250,255,.9)'; g.lineWidth = 3; g.beginPath(); g.arc(32,32,26,0,Math.PI*2); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(23,22,6,0,Math.PI*2); g.fill();
  const r = g.createRadialGradient(32,32,10,32,32,30); r.addColorStop(0,'rgba(180,240,255,.05)'); r.addColorStop(1,'rgba(180,240,255,.3)'); g.fillStyle = r; g.beginPath(); g.arc(32,32,27,0,Math.PI*2); g.fill();
});
const rayTex = () => canvasTex(64, 256, (g) => {
  const v = g.createLinearGradient(0,0,0,256); v.addColorStop(0,'rgba(220,250,255,1)'); v.addColorStop(1,'rgba(220,250,255,0)'); g.fillStyle = v; g.fillRect(0,0,64,256);
  g.globalCompositeOperation = 'destination-in'; const h = g.createLinearGradient(0,0,64,0); h.addColorStop(0,'rgba(0,0,0,0)'); h.addColorStop(.5,'rgba(0,0,0,1)'); h.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(0,0,64,256);
});
// 물결 노멀 맵: 정수 주파수 사인파를 겹쳐 이음매 없이 반복된다
function waterNormals(){
  const N = 128, rnd = lcg(21), waves = Array.from({length: 22}, () => ({kx: Math.round(rnd()*14 - 7) || 1, ky: Math.round(rnd()*14 - 7) || 2, a: .3 + rnd(), p: rnd()*6.28}));
  const hgt = (x, y) => waves.reduce((s, w) => s + w.a/Math.hypot(w.kx, w.ky) * Math.sin(2*Math.PI*(w.kx*x + w.ky*y)/N + w.p), 0);
  const n = new THREE.Vector3();
  const t = canvasTex(N, N, (g) => {
    const img = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){
      const dx = hgt(x+1, y) - hgt(x-1, y), dy = hgt(x, y+1) - hgt(x, y-1), i = (y*N + x)*4;
      n.set(-dx*9, -dy*9, 1).normalize();
      img.data[i] = (n.x*.5+.5)*255; img.data[i+1] = (n.y*.5+.5)*255; img.data[i+2] = (n.z*.5+.5)*255; img.data[i+3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/* ── 소리: 전부 Web Audio로 합성 (Enter를 누른 뒤에만 켜짐) ── */
const Sound = {
  on: true, ctx: null,
  init(){ if (this.ctx) return this.ctx.resume(); try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = this.on ? .8 : 0; this.master.connect(this.ctx.destination);
    const n = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random()*2 - 1; this.noiseBuf = b; } catch { this.ctx = null; } },
  toggle(){ this.on = !this.on; if (this.master) this.master.gain.setTargetAtTime(this.on ? .8 : 0, this.ctx.currentTime, .1); return this.on; },
  noise(){ const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; return s; },
  env(g, t0, a, peak, hold, rel){ g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.setValueAtTime(peak, t0 + a + hold); g.gain.exponentialRampToValueAtTime(.0001, t0 + a + hold + rel); },
  whoosh(dur = 3){ if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = this.noise(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(150, t); f.frequency.exponentialRampToValueAtTime(2400, t + dur*.8);
    this.env(g, t, dur*.7, .55, dur*.1, .6); s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + dur + .8);
    const r = this.noise(), lf = c.createBiquadFilter(), rg = c.createGain(); lf.type = 'lowpass'; lf.frequency.value = 110; this.env(rg, t, dur*.8, 1.4, .1, .8); r.connect(lf).connect(rg).connect(this.master); r.start(t); r.stop(t + dur + 1); },
  splash(){ if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const s = this.noise(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = 700; this.env(g, t, .01, .9, .05, .9); s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 1.2);
    const o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + .5); this.env(og, t, .01, .9, .05, .6); o.connect(og).connect(this.master); o.start(t); o.stop(t + .8);
    for (let i = 0; i < 14; i++) this.blip(t + .25 + Math.random()*1.8); },
  blip(t){ const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; const f0 = 500 + Math.random()*900; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0*2.2, t + .08); this.env(g, t, .005, .05, .02, .08); o.connect(g).connect(this.master); o.start(t); o.stop(t + .15); },
  ambience(kind){ if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    if (this.amb){ this.amb.g.gain.setTargetAtTime(.0001, t, .4); const old = this.amb; setTimeout(() => old.nodes.forEach(n => { try { n.stop(); } catch {} }), 2000); this.amb = null; }
    if (!kind) return;
    const g = c.createGain(); g.gain.value = .0001; g.connect(this.master); const nodes = [];
    if (kind === 'space'){ [55, 82.4, 110.3].forEach((fq, i) => { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = fq; og.gain.value = [.12, .06, .03][i]; o.connect(og).connect(g); o.start(); nodes.push(o); }); }
    const s = this.noise(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'under' ? 380 : kind === 'sea' ? 900 : 300; const sg = c.createGain(); sg.gain.value = kind === 'space' ? .05 : .22; s.connect(f).connect(sg).connect(g); s.start(); nodes.push(s);
    g.gain.setTargetAtTime(kind === 'under' ? .9 : .6, t, .8); this.amb = {g, nodes, kind};
    if (kind === 'under'){ clearInterval(this.bt); this.bt = setInterval(() => { if (this.amb?.kind === 'under') this.blip(c.currentTime + Math.random()*.3); }, 900); } else clearInterval(this.bt);
  }
};
const buzz = p => { try { navigator.vibrate?.(p); } catch {} };

/* ── 행성 셰이더 ── */
function planetMat(look, seed){
  const c = look.c.map(h => new THREE.Color(h));
  return new THREE.ShaderMaterial({
    uniforms: {uC1: {value: c[0]}, uC2: {value: c[1]}, uC3: {value: c[2]}, uType: {value: look.t}, uCloud: {value: look.cl ?? 0}, uSeed: {value: seed},
      uSun: {value: new THREE.Vector3(1,0,0)}, uTime: {value: 0}, uSat: {value: 1}, uDim: {value: 1}, uAtm: {value: new THREE.Color(look.c[2])}},
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vW;
      void main(){ vP = position; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE + `uniform vec3 uC1,uC2,uC3,uSun,uAtm; uniform float uType,uCloud,uSeed,uTime,uSat,uDim; varying vec3 vP; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 p = normalize(vP); float a = uTime*.02 + uSeed; mat2 R = mat2(cos(a),-sin(a),sin(a),cos(a)); p.xz = R*p.xz;
        vec3 q = p + uSeed; vec3 col;
        if (uType < .5){                      // 가스 행성: 휘감긴 띠와 폭풍
          float w = fbm(q*vec3(1.2,4.,1.2));
          float b = p.y*11. + w*1.3 + .25*snoise(q*vec3(3.,30.,3.));
          col = mix(uC1, uC2, .5+.5*sin(b)); col = mix(col, uC3, smoothstep(.35,1.,.5+.5*sin(b*2.1+1.3+w))*.75);
          col *= .88 + .24*fbm3(q*vec3(4.,26.,4.));
          float st = smoothstep(.22,.0,length((p - normalize(vec3(.7,-.28,.65)))*vec3(1.,1.8,1.)));
          col = mix(col, mix(uC3,uC1,.3), st*.85);
        } else if (uType < 1.5){              // 얼음 거인: 부드러운 띠
          float b = p.y*5. + fbm(q*2.5)*1.2; col = mix(uC1, uC2, .5+.5*sin(b)); col = mix(col, uC3, smoothstep(.45,1.,fbm3(q*3.+4.))*.6);
        } else if (uType < 2.5){              // 바다 행성: 대륙·만년설·구름
          float h = fbm(q*1.8); float land = smoothstep(.04,.1,h);
          vec3 sea = mix(uC1*.7, uC1*1.6, smoothstep(-.4,.04,h));
          col = mix(sea, mix(uC2, uC3, smoothstep(.15,.45,h)), land);
          col = mix(col, vec3(.92,.96,1.), smoothstep(.78,.86,abs(p.y)+fbm3(q*4.)*.08));
        } else if (uType < 3.5){              // 얼음 행성: 갈라진 결정
          float h = fbm(q*2.6); col = mix(uC2, uC3, .5+.6*h);
          col = mix(col, uC1, smoothstep(.035,.0,abs(snoise(q*5.)))*.8);
        } else {                              // 암석 행성: 고원·협곡·크레이터
          float h = fbm(q*2.2); col = mix(uC1, uC2, smoothstep(-.35,.15,h)); col = mix(col, uC3, smoothstep(.2,.55,h)*.8);
          float cr = snoise(q*9.); col *= 1. - smoothstep(.55,.75,cr)*.35 + smoothstep(.75,.8,cr)*.25;
        }
        if (uCloud > 0.){ float cl = smoothstep(.05,.55, fbm(q*2.6 + vec3(uTime*.006,0.,0.)) + .15*snoise(q*12.)); col = mix(col, vec3(.96,.97,1.), cl*uCloud*1.4); }
        vec3 N = normalize(vN), L = normalize(uSun), V = normalize(cameraPosition - vW);
        float ndl = dot(N, L), diff = smoothstep(-.1, .6, ndl);
        vec3 lit = col * (diff*1.35 + .025);
        lit += col * vec3(1.,.45,.2) * smoothstep(.25,.0,abs(ndl+.02)) * .25;      // 노을빛 경계
        float fr = pow(1. - max(dot(N,V),0.), 3.);
        lit += uAtm * fr * smoothstep(-.25,.45,ndl) * (uType < 1.5 ? .6 : 1.);     // 대기 가장자리
        lit = mix(vec3(dot(lit, vec3(.3,.59,.11))), lit, uSat) * uDim;
        gl_FragColor = vec4(lit, 1.);
      }`
  });
}
function atmoMat(color, power = 1){
  return new THREE.ShaderMaterial({
    uniforms: {uC: {value: new THREE.Color(color)}, uSun: {value: new THREE.Vector3(1,0,0)}, uK: {value: power}},
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uC, uSun; uniform float uK; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        float f = pow(smoothstep(0., .3, -dot(N, V)), 1.6);                        // 행성 가장자리 바로 바깥이 가장 밝고 바깥으로 갈수록 사라진다
        float lit = smoothstep(-.35, .6, dot(N, normalize(uSun)));
        gl_FragColor = vec4(uC * f * (.15 + 1.3*lit) * uK, 1.); }`
  });
}
function ringMat(color, R){
  return new THREE.ShaderMaterial({
    uniforms: {uC: {value: new THREE.Color(color)}, uSun: {value: new THREE.Vector3(1,0,0)}, uCenter: {value: new THREE.Vector3()}, uR: {value: R}, uIn: {value: R*1.35}, uOut: {value: R*2.35}, uDim: {value: 1}},
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vL; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE + `uniform vec3 uC, uSun, uCenter; uniform float uR, uIn, uOut, uDim; varying vec3 vL; varying vec3 vW;
      void main(){
        float r = length(vL.xy), t = (r - uIn)/(uOut - uIn); if (t < 0. || t > 1.) discard;
        float bands = .6 + .3*snoise(vec3(t*22., 0., 0.)) + .12*snoise(vec3(t*70., 1., 0.));
        float gap = smoothstep(.0,.02,abs(t-.62)-.018);
        float a = bands * gap * smoothstep(0.,.06,t) * smoothstep(1.,.88,t) * .85;
        vec3 L = normalize(uSun), o = vW - uCenter; float b = dot(o, L), c = dot(o,o) - uR*uR;   // 행성 그림자
        float sh = (b < 0. && b*b - c > 0.) ? .12 : 1.;
        vec3 col = uC * (.55 + .45*bands) * sh * 1.1 * uDim;
        gl_FragColor = vec4(col, a);
      }`
  });
}

const TOUCH = matchMedia('(hover: none)').matches;   // 폰: 키보드가 없으니 Enter·Esc 대신 버튼 안내
const V = {
  ok: webglOK(), ready: false, visible: false, mode: 'space', p: 0, t0: performance.now(), last: performance.now(),
  yawOff: 0, pitchOff: 0, shake: 0, tweens: [], _pending: false,
  _v1: new THREE.Vector3(), _v2: new THREE.Vector3(), _v3: new THREE.Vector3(), _v4: new THREE.Vector3(),
  _hi: new THREE.Vector3(0, 900, 700), _eye: new THREE.Vector3(0, 0, 0),

  /* ───────── 기본 틀 ───────── */
  init(){
    const stage = $('vgStage'); if (this.ready || !stage) return; this.ready = true; this.stage = stage;
    const R = this.renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
    R.setPixelRatio(Math.min(devicePixelRatio, 1.5)); R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping;
    R.domElement.className = 'vg-canvas'; stage.prepend(R.domElement);
    this.cam = new THREE.PerspectiveCamera(55, 1, .1, 20000);
    this.composer = new EffectComposer(R);
    this.rp = new RenderPass(new THREE.Scene(), this.cam); this.composer.addPass(this.rp);
    this.composer.addPass(new ShaderPass(SafePass));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .7, .55, .72); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.buildSpace(); this.buildSea();
    this.ui();
    new ResizeObserver(() => { this.bleed(); this.resize(); }).observe(stage); this.bleed(); this.resize(); addEventListener('resize', () => this.bleed());
    new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible){ this.loop(); this.loadBerg(); } }, {threshold: .01}).observe(stage);
    addEventListener('keydown', e => {
      if (e.defaultPrevented || e.isComposing) return;
      if (document.documentElement.classList.contains('cp-lock') || document.documentElement.classList.contains('ts-lock')) return;
      const isOpen = id => { const el = $(id); return !!el && !el.classList.contains('hidden'); };
      if (isOpen('ask') || isOpen('stage') || isOpen('vwCard')) return;
      // 우주 모드에선 02 무대가 화면 가운데를 차지할 때만 Enter를 받는다 (03장으로 내려간 뒤 Enter를 누르면 행성 진입이 다시 시작되던 문제)
      if (this.mode === 'space'){ const r = this.stage.getBoundingClientRect(); if (!this.visible || !(r.top < innerHeight*.5 && r.bottom > innerHeight*.5)) return; }
      const act = document.activeElement;
      if (e.key === 'Enter' && !act?.closest?.('input,textarea,select,button,a,summary,[role="button"],[contenteditable]')){ e.preventDefault(); this.next(); }
      else if (e.key === 'Escape' && this.mode !== 'space') this.exit();
    });
    this.setMode('space');
  },
  resize(){
    const W = this.stage.clientWidth, H = this.stage.clientHeight; if (!W || !H) return;
    if (W === this.W && H === this.H) return; const first = !this.W;   // 크기가 그대로면 캔버스를 지우지 않는다 (지우면 한 프레임 검게 깜빡임)
    this.W = W; this.H = H; this.renderer.setSize(W, H, false); this.composer.setSize(W, H);
    this.bloom.resolution.set(W/2, H/2); this.cam.aspect = W/H; this.cam.updateProjectionMatrix();
    this.narrow = W < 700; this.zf = clamp(.95 / this.cam.aspect, 1, 2);   // 세로 화면에서는 빙산을 더 멀리서 본다
    if (!first) this.frame();   // 크기를 바꾼 그 자리에서 바로 다시 그려 빈 캔버스가 보이지 않게
  },
  bleed(){ const box = $('voyage'); if (!box || this.stage.classList.contains('cinema')) return; const sec = box.parentElement.getBoundingClientRect(); box.style.setProperty('--vgx', -sec.left + 'px'); },
  ui(){
    this.stage.insertAdjacentHTML('beforeend', `
      <div class="vg-frame"></div><div class="vg-bars"></div><div class="vg-labels" id="vgLabels"></div>
      <div class="vg-top"><span class="vg-eye" id="vgEye">'나'에서 본 알고리즘 궤도</span>
        <span class="vg-btns"><button type="button" id="vgSound" aria-label="소리 켜고 끄기">♪ 소리 켬</button><button type="button" id="vgExit" class="hide">${TOUCH ? '우주로 돌아가기' : 'Esc 우주로'}</button></span></div>
      <div class="vg-card" id="vgCard"></div>
      <div class="vg-cap" id="vgCap"><small></small><b></b></div>
      <button type="button" class="vg-go" id="vgGo"><kbd>Enter</kbd><span></span></button>
      <div class="vg-flash" id="vgFlash"></div><div class="vg-tint" id="vgTint"></div><div class="vg-warp" id="vgWarp"></div>`);
    $('vgGo').onclick = () => this.next();
    $('vgExit').onclick = () => this.exit();
    $('vgSound').onclick = () => { Sound.init(); $('vgSound').textContent = Sound.toggle() ? '♪ 소리 켬' : '♪ 소리 끔'; };
    // 끌어서 둘러보기 (가로 끌기만 가로채고 세로는 페이지 스크롤)
    const el = this.renderer.domElement; let drag = null;
    el.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, yaw: this.yawOff, pitch: this.pitchOff}; });
    addEventListener('pointerup', () => drag = null);
    el.addEventListener('pointermove', e => { if (this.busy) drag = null; if (!drag) return;   // 장면이 넘어가는 동안의 끌기는 무시 (끝나는 순간 화면이 휙 돌아가지 않게)
      this.yawOff = drag.yaw + (e.clientX - drag.x) * .0045; this.pitchOff = clamp(drag.pitch + (e.clientY - drag.y) * .003, -.5, .6); });
  },
  cap(small, big){ const c = $('vgCap'); if (c.dataset.k === small + big) return; c.dataset.k = small + big; c.classList.remove('on'); clearTimeout(this.capT);
    this.capT = setTimeout(() => { c.querySelector('small').innerHTML = small; c.querySelector('b').innerHTML = big; c.classList.toggle('on', !!(small || big)); }, 260); },
  go(label){ const g = $('vgGo'); if (!label){ g.classList.remove('on'); return; } g.querySelector('span').textContent = label; g.classList.add('on'); },
  flash(color, inT, hold, outT){ const f = $('vgFlash'); f.style.background = color; f.style.transition = `opacity ${inT}s ease-in`; f.style.opacity = 1;
    return new Promise(r => setTimeout(() => { f.style.transition = `opacity ${outT}s ease-out`; f.style.opacity = 0; r(); }, (inT + hold) * 1000)); },
  tween(dur, fn){ return new Promise(res => this.tweens.push({t0: performance.now(), dur: dur*1000, fn, res})); },
  wait: s => new Promise(r => setTimeout(r, s*1000)),

  /* ───────── 1. 우주 ───────── */
  buildSpace(){
    const sc = this.space = new THREE.Scene();
    this.sunDir = new THREE.Vector3(.75, .32, -.58).normalize();
    // 성운 하늘
    sc.add(new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: {uSun: {value: this.sunDir}},
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: NOISE + `uniform vec3 uSun; varying vec3 vD;
        void main(){ vec3 d = normalize(vD);
          float n1 = fbm(d*1.7 + 3.), n2 = fbm(d*3.4 - 7.), n3 = fbm(d*7. + 11.);
          vec3 col = vec3(.004,.006,.016);
          col += vec3(.20,.06,.30) * smoothstep(-.05,.7,n1) * (.5+.5*n3) * .55;
          col += vec3(.03,.13,.24) * smoothstep(.0,.7,n2) * .55;
          float band = exp(-pow(dot(d, normalize(vec3(.25,1.,.35)))/.2, 2.));
          col += vec3(.42,.32,.15) * band * (.35 + .65*smoothstep(-.2,.6,n3)) * .32;
          col += vec3(.55,.28,.12) * pow(max(dot(d, uSun), 0.), 10.) * .5;
          gl_FragColor = vec4(col, 1.); }`
    })));
    // 별
    const rnd = lcg(7), n = 7000, pos = new Float32Array(n*3), col = new Float32Array(n*3), sz = new Float32Array(n), c = new THREE.Color();
    for (let i = 0; i < n; i++){
      const u = rnd()*2 - 1, a = rnd()*Math.PI*2, r = 8000, s = Math.sqrt(1 - u*u);
      pos.set([r*s*Math.cos(a), r*u, r*s*Math.sin(a)], i*3);
      c.setHSL(rnd() < .7 ? .6 : .08, .5, .75 + rnd()*.25); col.set([c.r, c.g, c.b], i*3); sz[i] = rnd() < .97 ? .8 + rnd()*1.6 : 2.6 + rnd()*2.5;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('size', new THREE.BufferAttribute(sz, 1));
    this.starU = {uTime: {value: 0}, uPR: {value: this.renderer.getPixelRatio()}};
    sc.add(new THREE.Points(g, new THREE.ShaderMaterial({uniforms: this.starU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float size; attribute vec3 color; uniform float uTime, uPR; varying vec3 vC;
        void main(){ vC = color * (.75 + .25*sin(uTime*1.5 + position.x*.01 + position.y*.013)); gl_PointSize = size*uPR; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * smoothstep(.5, .05, d), 1.); }`})));
    // 태양 + 렌즈 플레어
    const sunPos = this.sunDir.clone().multiplyScalar(5200);
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex('rgba(255,250,235,1)', 'rgba(255,190,110,.35)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
    sun.position.copy(sunPos); sun.scale.set(1500, 1500, 1); sc.add(sun);
    const pl = new THREE.PointLight(0xffffff, 0); pl.position.copy(sunPos);
    const lf = new Lensflare(), t0 = glowTex('rgba(255,255,255,1)', 'rgba(255,200,140,.2)'), t1 = ringFlareTex();
    lf.addElement(new LensflareElement(t0, 380, 0, new THREE.Color(1, .92, .8)));
    [[60,.6],[90,.7],[140,.9],[70,1.]].forEach(([s, d]) => lf.addElement(new LensflareElement(t1, s, d, new THREE.Color(.6,.8,1))));
    pl.add(lf); sc.add(pl);
    sc.add(new THREE.AmbientLight(0x223344, .3));
    // '나' 행성: 발아래의 푸른 바다 행성 (카메라는 표면 바로 위 궤도)
    this.ME_R = 30; this.ME_C = new THREE.Vector3(0, -this.ME_R - 3.2, 0);
    const me = new THREE.Mesh(new THREE.SphereGeometry(this.ME_R, 128, 96), planetMat({t:2, c:['#0b4a66','#d8e9ee','#ffffff'], cl:.55}, 4.2));
    me.material.uniforms.uAtm.value = new THREE.Color('#7fdcff'); me.position.copy(this.ME_C); me.rotation.set(Math.PI/2 - .25, 0, .4); sc.add(me); this.me = me;   // 적도 쪽 바다가 발아래로
    const ma = new THREE.Mesh(new THREE.SphereGeometry(this.ME_R * 1.035, 96, 64), atmoMat('#6fd6ff', 1.2)); ma.position.copy(this.ME_C); sc.add(ma); this.meAtm = ma;
    this.orbitGrp = new THREE.Group(); sc.add(this.orbitGrp);   // 궤도의 중심 = 나(카메라 자리)
    this.planets = [];
  },
  // 카테고리 데이터 → 행성 배치 (크기 = 비중, 거리 = 평균(인기 영상) 대비 배수)
  data(){
    const S = EX()?.state?.(); if (!S?.A) return null;
    const A = S.A, n = A.n || 1, ids = typeof CAT_IDS !== 'undefined' ? CAT_IDS : Object.keys(LOOK).map(Number);
    const tr = A.trend, tn = tr ? Object.values(tr).reduce((a,b) => a+b, 0) : 0, K = ids.length, base = id => tn ? (tr[id] > 0 ? tr[id]/tn : 1/(tn + K)) : 1/K;   // explore.js baseOf와 같은 식: 인기 영상에 있는 카테고리는 보정 없이
    const done = new Set((S.explored || []).map(x => x.cat));
    return ids.map(id => { const s = (A.catCount[id] || 0)/n; return {id, s, k: s/base(id), zero: !!tn && !tr[id], opened: !s && done.has(id), name: typeof CATS !== 'undefined' ? CATS[id] : String(id)}; });
  },
  build(){
    const D = this.data(); if (!D || !this.ready) return;
    this.orbitGrp.clear(); this.planets = [];
    const mx = Math.max(...D.map(d => d.s), .01), rnd = lcg(99);
    const rOf = k => { const L = Math.log2(Math.max(k, 1e-3)); return lerp(110, 520, clamp((2 - L)/4)); };   // 4배 이상 → 110, 1/4 이하 → 520
    const order = [...D].sort((a, b) => b.s - a.s);
    order.forEach((d, i) => {
      const mine = d.s > 0, look = LOOK[d.id] || LOOK[2];
      const R = mine ? Math.max(3, 35*Math.sqrt(d.s/mx)) : 3.2;   // 단면 넓이 = 비중 (0에서 시작)
      const r = mine ? rOf(d.zero ? 4 : d.k) : 600 + rnd()*120;   // 인기 영상에 0개인 카테고리는 4배 이상과 같은 맨 안쪽
      const grp = new THREE.Group();
      const m = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), planetMat(look, 1.3 + i*2.7));
      const atm = new THREE.Mesh(new THREE.SphereGeometry(R*1.06, 64, 32), atmoMat(look.t === 0 ? look.c[2] : NEON[d.id], look.t === 4 ? .5 : .9));
      m.rotation.set(rnd()*.5 - .25, 0, rnd()*.6 - .3); grp.add(m, atm);
      let ring = null;
      if (look.ring && mine){ ring = new THREE.Mesh(new THREE.RingGeometry(R*1.35, R*2.35, 160, 1), ringMat(look.ring, R)); ring.rotation.set(-Math.PI/2 + .45 + rnd()*.3, rnd()*.4, 0); grp.add(ring); }
      const pl = {d, R, r, grp, m, atm, ring, mine, th: (i === 0 ? 0 : i * 2.39996) + rnd()*.4, el: mine ? THREE.MathUtils.degToRad(2 + rnd()*14) : THREE.MathUtils.degToRad(rnd()*24 - 4), w: .012 * Math.pow(110/r, 1.3)};
      if (!mine){ m.material.uniforms.uSat.value = d.opened ? 1 : .05; m.material.uniforms.uDim.value = d.opened ? 1 : .45; atm.visible = d.opened; }
      // 궤도 흔적: 행성 뒤로 120도만 희미하게
      const N = 240, pts = [], al = [];
      for (let j = 0; j <= N; j++){ const a = j/N*Math.PI*2; pts.push(Math.cos(a)*r, 0, Math.sin(a)*r); al.push(j/N); }
      const og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); og.setAttribute('a', new THREE.Float32BufferAttribute(al, 1));
      const orb = new THREE.Line(og, new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: {uTh: {value: 0}, uC: {value: new THREE.Color(mine ? '#d9c08a' : '#6b7a90')}, uK: {value: mine ? .55 : .18}, uView: {value: 0}},
        vertexShader: `attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform float uTh, uK, uView; uniform vec3 uC; varying float vA;
          void main(){ float d = fract(uTh/6.28318 - vA); float f = mix(smoothstep(.36, .0, d) * .9 + .1, smoothstep(.12, .0, d), uView); gl_FragColor = vec4(uC * f * uK * (1. - uView*.5), 1.); }`}));
      const tilt = new THREE.Group(); tilt.rotation.z = pl.el * .35; tilt.rotation.x = (rnd() - .5) * .12;
      orb.position.y = Math.tan(pl.el) * r; tilt.add(orb, grp); this.orbitGrp.add(tilt);
      pl.orb = orb; pl.tilt = tilt;
      this.planets.push(pl);
    });
    $('vgLabels').innerHTML = this.planets.map((p, i) => `<div class="vgl${p.mine ? '' : ' off'}" data-i="${i}" style="--c:${NEON[p.d.id]}"><b>${esc(p.d.name)}</b><span>${p.mine ? `${pct(p.d.s)}% · ${p.d.zero ? '인기 영상엔 없는 카테고리' : '인기 영상의 ' + (p.d.k >= 1 ? p.d.k.toFixed(1) + '배' : '1/' + (1/p.d.k).toFixed(1) + '배')}` : p.d.opened ? '체험으로 열림' : '한 번도 안 나옴'}</span></div>`).join('');
    this.labels = [...$('vgLabels').children];
    this.top = order[0]; this.blind = D.filter(d => !d.s).length; this.D = D;
  },
  explore(){ const D = this.data(); if (!this.ready || !D || !this.planets?.length) return;
    this.planets.forEach(p => { const d = D.find(x => x.id === p.d.id); if (!p.mine && d.opened && !p.d.opened){ p.d.opened = true; p.m.material.uniforms.uSat.value = 1; p.m.material.uniforms.uDim.value = 1; p.atm.visible = true; this.labels[this.planets.indexOf(p)].querySelector('span').textContent = '체험으로 열림'; } }); },

  /* ───────── 2·3. 행성 안의 바다와 빙산 ───────── */
  buildSea(){
    const sc = this.sea = new THREE.Scene();
    const sky = this.sky = new Sky(); sky.scale.setScalar(12000);
    const U = sky.material.uniforms; U.turbidity.value = 9; U.rayleigh.value = 1.6; U.mieCoefficient.value = .006; U.mieDirectionalG.value = .82;
    this.seaSun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(84), THREE.MathUtils.degToRad(150));
    U.sunPosition.value.copy(this.seaSun); sc.add(sky);
    const pm = new THREE.PMREMGenerator(this.renderer), skyScene = new THREE.Scene(); skyScene.add(sky.clone());
    this.env = pm.fromScene(skyScene, .04).texture; sc.environment = this.env;
    pm.dispose();
    sc.fog = new THREE.FogExp2(0x8fa3b3, .00045);
    sc.add(new THREE.HemisphereLight(0xcfe3f2, 0x24465c, .9));
    const sun = this.seaLight = new THREE.DirectionalLight(0xfff1e0, 2.4); sun.position.copy(this.seaSun).multiplyScalar(500); sc.add(sun);
    // 물 (위에서 볼 때)
    const water = this.water = new Water(new THREE.PlaneGeometry(14000, 14000), {textureWidth: 512, textureHeight: 512, waterNormals: waterNormals(),
      sunDirection: this.seaSun.clone(), sunColor: 0xffffff, waterColor: 0x0c3646, distortionScale: 2.6, fog: true});
    water.rotation.x = -Math.PI/2; water.material.uniforms.size.value = 2.2; sc.add(water);
    // 물 밑면 (아래에서 올려다볼 때 반짝이는 수면)
    this.under = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(Math.PI/2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {uTime: {value: 0}},
      vertexShader: `varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: NOISE + `uniform float uTime; varying vec3 vW;
        void main(){ float d = length(vW.xz - cameraPosition.xz);
          float n = fbm3(vec3(vW.xz*.012, uTime*.25)); float c = pow(abs(sin(n*9.)), 6.);
          vec3 col = mix(vec3(.25,.65,.72), vec3(.85,1.,1.), c*.8);
          float snell = smoothstep(420., 60., d);
          gl_FragColor = vec4(col * (.55 + .7*snell), mix(.25, .95, snell) * smoothstep(1300., 500., d)); }`}));   // 멀수록 전반사로 어두워져 수평선에 녹아든다
    this.under.visible = false; sc.add(this.under);
    // 물속 배경 (빛이 오른쪽 위에서 들어오는 청록빛)
    this.deep = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, uniforms: {uY: {value: 0}, uFog: {value: new THREE.Color()}},
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float uY; uniform vec3 uFog; varying vec3 vD; void main(){ vec3 d = normalize(vD); float k = clamp(-uY/260., 0., 1.);
        vec3 col = d.y > 0. ? mix(uFog, uFog*2.1 + vec3(.04,.1,.1)*(1.-k), smoothstep(0., .7, d.y)) : mix(uFog, uFog*.35, smoothstep(0., -.5, d.y));   // 수평선 = 안개 색
        col += vec3(.1,.3,.32) * pow(max(dot(d, normalize(vec3(.7,.45,.2))), 0.), 4.) * (1.-k*.7);
        gl_FragColor = vec4(col, 1.); }`}));
    this.deep.visible = false; this.deep.renderOrder = -1; sc.add(this.deep);
    // 빛줄기
    const rt = rayTex(), rnd = lcg(5);
    this.rays = Array.from({length: 16}, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({map: rt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}));
      const w = 14 + rnd()*40, h = 260 + rnd()*200; s.scale.set(w, h, 1); s.position.set(-420 + rnd()*840, -h/2 + 2, -300 + rnd()*520); s.material.rotation = -.32 + rnd()*.1;
      s.userData = {b: .05 + rnd()*.09, ph: rnd()*6}; s.visible = false; sc.add(s); return s;
    });
    // 해저와 바위
    const sg = new THREE.PlaneGeometry(3000, 3000, 120, 120).rotateX(-Math.PI/2), sp = sg.attributes.position;
    for (let i = 0; i < sp.count; i++){ const x = sp.getX(i), z = sp.getZ(i); sp.setY(i, -330 + 18*Math.sin(x*.01)*Math.cos(z*.012) + 9*Math.sin(x*.03 + z*.02) + (rnd()-.5)*5); }
    sg.computeVertexNormals();
    this.bed = new THREE.Group(); this.bed.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({color: 0x1a2c33, roughness: 1, flatShading: true})));
    const rock = (x, y, z, s) => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position;
      for (let i = 0; i < p.count; i++){ const v = new THREE.Vector3().fromBufferAttribute(p, i), k = 1 + .35*Math.sin(v.x*3.1 + x)*Math.cos(v.y*2.7) + .15*Math.sin(v.z*7.3); p.setXYZ(i, v.x*k, v.y*k*.8, v.z*k); }
      g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({color: 0x24363d, roughness: .95, flatShading: true})); m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = x; this.bed.add(m); };
    rock(-520, -260, -60, 130); rock(-430, -320, 140, 110); rock(560, -280, -20, 150); rock(470, -330, 180, 90); rock(-300, -330, -260, 80); rock(320, -320, -300, 100);
    this.bed.visible = false; sc.add(this.bed);
    // 먼 바다의 작은 얼음 조각들
    const chip = new THREE.MeshStandardMaterial({color: 0xeaf6fb, roughness: .5, flatShading: true});
    for (let i = 0; i < 14; i++){
      const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) p.setY(j, Math.max(p.getY(j), -.3) * (1 + rnd()*.6));
      g.computeVertexNormals(); const m = new THREE.Mesh(g, chip); const a = rnd()*Math.PI*2, r = 520 + rnd()*1600;
      m.position.set(Math.cos(a)*r, 0, Math.sin(a)*r - 300); m.scale.set(8 + rnd()*30, 5 + rnd()*16, 8 + rnd()*22); m.rotation.y = rnd()*6; sc.add(m);
    }
    // 눈송이(물 위) · 해양 눈과 거품(물속)
    const mkPts = (n, box, size, tex, color, op) => { const pos = new Float32Array(n*3); for (let i = 0; i < n; i++) pos.set([box[0] + rnd()*(box[1]-box[0]), box[2] + rnd()*(box[3]-box[2]), box[4] + rnd()*(box[5]-box[4])], i*3);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      return new THREE.Points(g, new THREE.PointsMaterial({size, map: tex, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending})); };
    const dot = glowTex();
    this.flakes = mkPts(1400, [-300, 300, 0, 160, -100, 400], 1.3, dot, 0xffffff, .7); sc.add(this.flakes);
    this.snow = mkPts(2600, [-300, 300, -330, 0, -100, 380], 1.1, dot, 0xbff4ff, .55); this.snow.visible = false; sc.add(this.snow);
    this.bub = {n: 500, pos: new Float32Array(500*3), vel: new Float32Array(500*3), life: new Float32Array(500)};
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(this.bub.pos, 3));
    this.bubbles = new THREE.Points(bg, new THREE.PointsMaterial({size: 2.4, map: bubbleTex(), transparent: true, depthWrite: false, opacity: .9})); this.bubbles.frustumCulled = false; this.bubbles.visible = false; sc.add(this.bubbles);
    this.bergGrp = new THREE.Group(); sc.add(this.bergGrp);
  },
  loadBerg(){
    if (this.bergLoading) return; this.bergLoading = true;
    new GLTFLoader().load('assets/iceberg.glb', g => {
      let mesh; g.scene.traverse(o => { if (o.isMesh) mesh = o; });
      mesh.geometry.computeVertexNormals();
      // 넓이 0인 삼각형에서 나온 길이 0 법선 → 셰이더에서 NaN → 검은 깜빡임. 위쪽 법선으로 바꿔 둔다
      { const n = mesh.geometry.attributes.normal; for (let i = 0; i < n.count; i++){ const x = n.getX(i), y = n.getY(i), z = n.getZ(i), L = Math.hypot(x, y, z); if (!(L > 1e-6)) n.setXYZ(i, 0, 1, 0); } n.needsUpdate = true; }
      const mat = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .32, metalness: 0, envMapIntensity: .9});
      mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fr = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.2); totalEmissiveRadiance += vColor.rgb * vec3(.32,.72,.85) * (fr*.45 + .06); }`); };
      mesh.material = mat; mesh.scale.setScalar(3); mesh.position.set(0, 0, 0);
      this.bergGrp.add(mesh); this.berg = mesh;
      // 바다 장면 셰이더를 미리 컴파일: 처음 들어갈 때 화면이 멈추거나 검게 비는 것 방지
      try { this.renderer.compile(this.sea, this.cam); } catch (e) {}
    });
  },

  /* ───────── 장면 전환 ───────── */
  setMode(m){
    this.mode = m; const st = this.stage; st.dataset.mode = m;
    const sea = m !== 'space' && m !== 'warp';
    this.rp.scene = sea ? this.sea : this.space;
    this.renderer.toneMappingExposure = sea ? (m === 'under' || m === 'deep' ? .95 : .4) : 1;
    this.bloom.strength = sea ? (m === 'under' || m === 'deep' ? .45 : .18) : .75; this.bloom.threshold = sea ? .88 : .7;
    $('vgEye').textContent = {space: "'나'에서 본 알고리즘 궤도", warp: "'나' 행성 대기권 돌입", surface: "'나' 행성 안 · 내 피드라는 바다", plunge: "'나' 행성 안 · 입수", under: '물 아래 · 알고리즘 아래의 대부분', deep: '물 아래 · 알고리즘 아래의 대부분'}[m];
    $('vgExit').classList.toggle('hide', m === 'space');
    $('vgLabels').style.display = m === 'space' ? '' : 'none'; $('vgCard').classList.toggle('hide', m !== 'space');
  },
  cinema(on){
    this.stage.classList.toggle('cinema', on); document.documentElement.classList.toggle('vg-lock', on);
    this.resize();   // 다음 프레임까지 미루면 커진 화면에 옛 크기 캔버스가 남아 검은 띠가 번쩍인다
  },
  async next(){
    if (this.busy) return;
    if (this.mode === 'space'){ if (this.p < .3) return this.stage.scrollIntoView({behavior: 'smooth', block: 'end'}); return this.enterPlanet(); }
    if (this.mode === 'surface') return this.plunge();
    if (this.mode === 'deep' || this.mode === 'under') return this.finish();
  },
  lookFront(){ this.yawOff = this.pitchOff = 0; },
  async enterPlanet(){
    this.busy = true; Sound.init(); this.cinema(true); this.go(); this.cap('', ''); this.loadBerg();
    this.setMode('warp'); Sound.ambience(null); Sound.whoosh(3.2); buzz([30, 60, 30, 60, 120]);
    const q0 = this.cam.quaternion.clone(), p0 = this.cam.position.clone(), f0 = this.cam.fov;
    const look = new THREE.Matrix4().lookAt(p0, this.ME_C, new THREE.Vector3(0, 0, -1)), q1 = new THREE.Quaternion().setFromRotationMatrix(look);
    $('vgTint').style.background = 'radial-gradient(circle, transparent 25%, rgba(120,220,255,.6) 75%, rgba(255,240,220,.8))';
    const surf = new THREE.Vector3(0, -2.75, 0), warp = $('vgWarp');
    await this.tween(3, t => {
      const e = easeIn(t);
      this.cam.quaternion.slerpQuaternions(q0, q1, ease(clamp(t*1.8)));
      this.cam.position.copy(p0).lerp(surf, ease(t));
      this.cam.fov = f0 + 45*e; this.cam.updateProjectionMatrix();
      this.shake = (.05 + e*.5) * .1; $('vgTint').style.opacity = e;
      warp.style.opacity = clamp(t*1.4 - .2); warp.style.transform = `scale(${1 + e*1.8}) rotate(${t*30}deg)`;
      this.meAtm.material.uniforms.uK.value = 1.2 + e*8;
    });
    warp.style.opacity = 0;
    await this.flash('#eafcff', .25, .25, 1.4);
    this.meAtm.material.uniforms.uK.value = 1.2; $('vgTint').style.opacity = 0;
    this.cam.fov = 50; this.cam.updateProjectionMatrix(); this.shake = 0;
    this.lookFront();   // 우주에서 끌어 돌린 각도가 바다까지 이어지면 빙산이 화면 밖으로 밀려난다
    this.setMode('surface'); Sound.ambience('sea');
    this.cap('', '');
    const zf = this.zf, from = new THREE.Vector3(60, 320, 760*zf), to = new THREE.Vector3(0, 14, 285*zf);
    await this.tween(4.2, t => { const e = easeOut(t); this.cam.position.lerpVectors(from, to, e); this.cam.lookAt(0, lerp(-40, 40, e), 0); });
    this.hover0 = performance.now(); this.busy = false;
    this.cap(`'나' 행성 안 · 내 피드라는 바다`, `수면 위로 솟은 건 알고리즘이 매일 띄워 주는 <em>${esc(this.top?.name || '')} ${pct(this.top?.s || 0)}%</em> 같은 익숙한 세계뿐이에요.<br>빙산의 대부분은 물 아래에 잠겨 있어요.`);
    this.go('물속으로 뛰어들기');
  },
  async plunge(){
    this.busy = true; this.go(); this.cap('', ''); Sound.init();
    const p0 = this.cam.position.clone();
    // 1) 숨 고르기: 살짝 떠올랐다가
    await this.tween(.7, t => { const e = ease(t); this.cam.position.set(lerp(p0.x, 0, e), lerp(p0.y, 24, e), lerp(p0.z, 245*this.zf, e)); this.cam.lookAt(0, lerp(40, 4, e), 0); });
    // 2) 떨어진다
    let splashed = false;
    await this.tween(1.05, t => { const e = easeIn(t); const y = lerp(24, -22, e);
      this.cam.position.set(0, y, lerp(245, 232, t)*this.zf); this.cam.lookAt(0, lerp(4, -60, e), 0); this.cam.fov = 50 + 12*e; this.cam.updateProjectionMatrix();
      this.shake = e*.4;
      if (!splashed && y < .6){ splashed = true; this.splash(); }
    });
    // 3) 물속에서 흔들리며 자리 잡기
    await this.tween(2.4, t => { const e = easeOut(t); this.cam.position.set(0, lerp(-22, -34, e), lerp(232, 226, e)*this.zf); this.cam.lookAt(0, lerp(-60, -70, e), 0); this.cam.fov = 62 - 8*e; this.cam.updateProjectionMatrix(); this.shake = 2.2*(1 - e); });
    this.lookFront(); this.shake = 0; this.setMode('deep'); this.deep0 = performance.now(); this.busy = false;
    const blind = this.blind || 0;
    this.cap('물 아래 · 알고리즘이 데려가지 않는 대부분', `여기엔 내 피드에 한 번도 나오지 않은 카테고리 <em>${blind}개</em>, 다른 나라 사람들이 보는 영상, 아직 아무도 발견하지 못한 영상이 잠겨 있어요.`);
    setTimeout(() => { if (this.mode === 'deep') this.go('음파 탐사로 더 깊이'); }, 3500);
  },
  splash(){
    this.setMode('under'); Sound.splash(); Sound.ambience('under'); buzz([90, 40, 140]);
    this.flash('rgba(200,250,255,.95)', .04, .06, .9);
    const B = this.bub, c = this.cam.position;
    for (let i = 0; i < B.n; i++){
      B.pos.set([c.x + (Math.random()-.5)*30, c.y - 4 - Math.random()*26, c.z - 6 - Math.random()*40], i*3);
      B.vel.set([(Math.random()-.5)*6, 10 + Math.random()*26, (Math.random()-.5)*6], i*3); B.life[i] = 1.5 + Math.random()*3;
    }
    this.bubbles.geometry.attributes.position.needsUpdate = true;
  },
  finish(){
    this.exit(true);
    setTimeout(() => $('s-iceberg')?.scrollIntoView({behavior: 'smooth'}), 60);
  },
  exit(toIceberg){
    this.tweens.forEach(t => t.res()); this.tweens = []; this.busy = false; this.shake = 0;
    this.lookFront(); this.cinema(false); this.setMode('space'); this.cam.fov = 55; this.cam.updateProjectionMatrix();
    Sound.ambience(null); this.cap('', ''); $('vgTint').style.opacity = 0;
    if (!toIceberg) this.onScroll(true);
  },

  /* ───────── 매 프레임 ───────── */
  onScroll(force){
    if (!this.ready || document.body.dataset.tab !== 'explore') return;
    const sr = this.stage.getBoundingClientRect(); document.body.classList.toggle('vg-on', sr.top < innerHeight*.5 && sr.bottom > innerHeight*.5);
    if (this.mode !== 'space') return;
    const box = $('voyage'), r = box.getBoundingClientRect(), run = box.offsetHeight - this.stage.offsetHeight;
    const top = parseFloat(getComputedStyle(this.stage).top) || 0;
    // 목표값만 정하고, 실제 진행도(this.p)는 매 프레임 따라가게 해서 휠이 끊겨도 카메라가 부드럽게 움직인다
    this.tp = clamp((top - r.top) / Math.max(run, 1));
    if (force || this.p == null){ this.p = this.tp; this.render1(); }
  },
  spaceCam(time){
    const p = this.p, a = ease(clamp(p / .3));
    const lead = this.planets[0], th0 = lead ? lead.th + lead.w*time : 0;
    const phi = th0 + clamp((p - .3)/.62) * Math.PI * 1.75 - this.yawOff;      // 가장 큰 행성부터 한 바퀴 가까이 둘러본다
    const pitch = (this.narrow ? -.02 : -.08) + this.pitchOff;
    const fwd = this._v1.set(Math.cos(phi) * Math.cos(pitch), Math.sin(pitch), Math.sin(phi) * Math.cos(pitch));
    // 위에서 내려다보는 시점 → '나' 행성 위
    this.cam.position.lerpVectors(this._hi, this._eye, a);
    const lookPt = this._v2.copy(this._eye).addScaledVector(fwd, 100);
    const tgt = this._v3.lerpVectors(this.ME_C, lookPt, clamp(a*1.2));
    this.cam.up.set(0, 1, 0); this.cam.lookAt(tgt);
    // 자막과 버튼
    if (p < .08) this.cap('02장 · 나의 시점', '위에서 내려다보던 작은 태양계로 들어가요');
    else if (p < .3) this.cap('', '');
    else if (p > .9){ this.cap(TOUCH ? '아래 버튼을 누르면' : 'Enter를 누르면', `'나' 행성의 대기권을 뚫고 안으로 들어가요`); }
    else this.cap('', '');
    this.go(p > .55 ? `'나' 행성 안으로 들어가기` : null);
  },
  frame(){
    const now = performance.now(), dt = Math.min(.05, (now - this.last)/1000), time = (now - this.t0)/1000; this.last = now;
    for (const tw of [...this.tweens]){ const t = clamp((now - tw.t0)/tw.dur); tw.fn(t); if (t >= 1){ this.tweens.splice(this.tweens.indexOf(tw), 1); tw.res(); } }
    if (this.tp != null && this.p != null) this.p += (this.tp - this.p) * (1 - Math.exp(-dt * 6));
    const m = this.mode;
    if (m === 'space' || m === 'warp'){
      this.starU.uTime.value = time;
      this.me.material.uniforms.uTime.value = time; this.me.material.uniforms.uSun.value.copy(this.sunDir);
      this.meAtm.material.uniforms.uSun.value.copy(this.sunDir);
      for (const pl of this.planets){
        const th = pl.th + pl.w * time; pl.grp.position.set(Math.cos(th)*pl.r, Math.tan(pl.el)*pl.r, Math.sin(th)*pl.r);
        pl.orb.material.uniforms.uTh.value = th; pl.orb.material.uniforms.uView.value = clamp((this.p - .1)/.2); pl.m.material.uniforms.uTime.value = time;
        pl.grp.updateMatrixWorld();
        if (!pl.wp) pl.wp = new THREE.Vector3();
        const wp = pl.grp.getWorldPosition(pl.wp);
        const sd = this.sunDir; pl.m.material.uniforms.uSun.value.copy(sd); pl.atm.material.uniforms.uSun.value.copy(sd);
        if (pl.ring){ pl.ring.material.uniforms.uSun.value.copy(sd); pl.ring.material.uniforms.uCenter.value.copy(wp); }
      }
      if (m === 'space') this.spaceCam(time);
    } else {
      this.water.material.uniforms.time.value = time * .6;
      this.under.material.uniforms.uTime.value = time;
      const y = this.cam.position.y, uw = y < .5;
      this.water.visible = !uw; this.under.visible = uw; this.deep.visible = uw; this.bed.visible = uw; this.snow.visible = uw; this.bubbles.visible = uw; this.flakes.visible = !uw; this.sky.visible = !uw;
      this.deep.position.copy(this.cam.position); this.deep.material.uniforms.uY.value = y;
      if (uw){ const k = clamp(-y/200); this.sea.fog.color.setRGB(lerp(.06, .015, k), lerp(.26, .09, k), lerp(.3, .12, k)); this.sea.fog.density = lerp(.0026, .004, k) / this.zf; }
      else { this.sea.fog.color.set(0x7f93a3); this.sea.fog.density = .0005; }
      this.deep.material.uniforms.uFog.value.copy(this.sea.fog.color);
      this.seaLight.intensity = uw ? 1.2 : 2.4;
      this.rays.forEach(s => { s.visible = uw; s.material.opacity = s.userData.b * clamp(1 + y/260) * (.7 + .3*Math.sin(time*.5 + s.userData.ph)); });
      // 눈송이 · 해양 눈
      const fp = this.flakes.geometry.attributes.position; for (let i = 0; i < fp.count; i++){ let yy = fp.getY(i) - dt*6; if (yy < 0) yy += 160; fp.setY(i, yy); fp.setX(i, fp.getX(i) + Math.sin(time + i)*dt*1.5); } fp.needsUpdate = true;
      const sp = this.snow.geometry.attributes.position; for (let i = 0; i < sp.count; i++){ let yy = sp.getY(i) - dt*1.6; if (yy < -330) yy += 330; sp.setY(i, yy); } sp.needsUpdate = true;
      // 거품
      if (uw){ const B = this.bub; for (let i = 0; i < B.n; i++){ if (B.life[i] <= 0){ if (Math.random() < .004){ const c = this.cam.position; B.pos.set([c.x + (Math.random()-.5)*60, c.y - 30 - Math.random()*30, c.z - 20 - Math.random()*60], i*3); B.vel.set([0, 6 + Math.random()*8, 0], i*3); B.life[i] = 5; } else { B.pos[i*3+1] = 9999; continue; } }
          B.life[i] -= dt; B.vel[i*3+1] *= .995; B.pos[i*3] += (B.vel[i*3] + Math.sin(time*3 + i)*2)*dt; B.pos[i*3+1] += B.vel[i*3+1]*dt; B.pos[i*3+2] += B.vel[i*3+2]*dt; if (B.pos[i*3+1] > -.5) B.life[i] = 0; }
        this.bubbles.geometry.attributes.position.needsUpdate = true; }
      if (m === 'surface' && !this.busy){ const t = (now - this.hover0)/1000; this.cam.position.set(Math.sin(t*.07)*55, 14 + Math.sin(t*.5)*1.2, 285*this.zf - Math.sin(t*.07)*8); this.cam.lookAt(clamp(this.yawOff, -.8, .8)*-120, 40 - this.pitchOff*80, 0); }
      if (m === 'deep'){ const t = (now - this.deep0)/1000, k = ease(clamp(t/26)); const a = Math.sin(t*.05)*.35;
        this.cam.position.set(Math.sin(a)*226*this.zf, lerp(-34, -150, k) + Math.sin(t*.6)*.8, Math.cos(a)*226*this.zf); this.cam.lookAt(clamp(this.yawOff, -.8, .8)*-150, lerp(-70, -170, k) - this.pitchOff*100, 0); }
    }
    if (this.shake){ const s = this.shake; this.cam.position.x += (Math.random()-.5)*s; this.cam.position.y += (Math.random()-.5)*s; this.cam.rotation.z += (Math.random()-.5)*s*.006; }
    this.composer.render(dt);
    if (m === 'space') this.labelsUpdate();
  },
  labelsUpdate(){
    if (!this.labels) return; const v = this._v4, W = this.W, H = this.H; let best = null, bd = 1e9;
    this.planets.forEach((pl, i) => {
      v.copy(pl.wp).project(this.cam); const el = this.labels[i];
      const behind = v.z > 1, x = (v.x + 1)/2*W, y = (1 - v.y)/2*H;
      const dist = this.cam.position.distanceTo(pl.wp), rpx = pl.R / (dist * Math.tan(THREE.MathUtils.degToRad(this.cam.fov/2))) * H/2;
      const show = !behind && x > -50 && x < W + 50 && y > -50 && y < H + 50 && this.p > .22;
      el.style.visibility = show ? '' : 'hidden';
      if (show){ el.style.transform = `translate(${x.toFixed(0)}px,${(y + rpx + 8).toFixed(0)}px)`; const dc = Math.hypot(x - W/2, y - H*.45); if (pl.mine && dc < bd && dc < W*.28){ bd = dc; best = pl; } }
    });
    const card = $('vgCard');
    if (best && this.p > .3 && this.p < .97){
      if (card.dataset.id !== String(best.d.id)){ card.dataset.id = best.d.id; const d = best.d;
        card.innerHTML = `<small style="color:${NEON[d.id]}">내 궤도</small><b>${esc(d.name)}</b>
          <p>내 피드의 <em>${pct(d.s)}%</em>. ${d.zero ? `한국 인기 영상에는 <em>한 개도 없는</em> 카테고리예요.` : `한국 인기 영상보다 <em>${d.k >= 1 ? d.k.toFixed(1) + '배 많이' : (1/d.k).toFixed(1) + '배 적게'}</em> 나와요.`}
          ${d.zero || d.k >= 2 ? '그래서 나에게 바짝 붙어 돌아요.' : d.k >= 1 ? '그래서 기준 거리보다 조금 가까이 돌아요.' : '그래서 기준 거리보다 멀리 돌아요.'}</p>`; }
      card.classList.add('on');
    } else { card.classList.remove('on'); card.dataset.id = ''; }
  },
  loop(){
    if (this.raf || document.hidden) return;
    const step = () => { this.raf = null; if (document.hidden || (!this.visible && !this.stage.classList.contains('cinema'))) return; this.frame(); this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  },
  render1(){ if (this.ready) this.frame(); }
};

window.Voyage = V;
if (V.ok){
  const start = () => {
    if (!EX()?.state?.()) return;
    if (document.body.dataset.tab !== 'explore'){ V._pending = true; return; }
    V._pending = false;
    V.init();
    if (V.mode !== 'space') V.exit(true);
    V.build();
    V.onScroll(true);
  };
  addEventListener('ebutuoy:render', () => { V._pending = true; start(); });
  addEventListener('ebutuoy:tab', e => {
    if (e.detail === 'explore'){
      if (!V.ready || V._pending) start();
      else { V.onScroll(true); if (V.visible) V.loop(); }
    } else if (V.ready && V.mode === 'space'){
      V.visible = false;
      document.body.classList.remove('vg-on');
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && V.ready && (V.visible || V.stage?.classList.contains('cinema')) && document.body.dataset.tab === 'explore') V.loop();
  });
  addEventListener('ebutuoy:explore', () => V.explore());
  let tk = false;
  addEventListener('scroll', () => {
    if (tk || !V.ready || document.body.dataset.tab !== 'explore') return;
    tk = true;
    requestAnimationFrame(() => { tk = false; V.onScroll(); });
  }, {passive: true});
  if (EX()?.state?.()) start();
} else document.documentElement.classList.add('no-voyage');
