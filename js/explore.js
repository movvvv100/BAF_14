'use strict';
/* ═════════════════════════════════════════════════════════════
   탐험: 반대 영상을 볼 때마다 유니버스·편향 지수·화면 색이 함께 반응
   - 알고리즘 유니버스 (4단계)
   - 알고리즘 빙산
   - 관점의 스펙트럼 + 다리 놓기
   ═════════════════════════════════════════════════════════════ */
const Explore = (() => {
  let S = null;
  const W_EXPLORE = 3;                  // 탐험한 영상 1개 = 피드 영상 3개만큼의 무게
  const catOf = c => CATS[c] ? +c : 22;
  const allVideos = () => {             // 반대 피드 전체 (중복 제거)
    const seen = new Set(), out = [];
    (S?.sets||[]).flat().forEach(v => { if (!v.ph && v.id && !seen.has(v.id)){ seen.add(v.id); out.push(v); } });
    return out;
  };
  const explored = () => S?.explored || [];
  const isExplored = id => explored().some(x => x.id === id);

  /* ───────── 분포·편향 지수 ───────── */
  function mixCounts(withExplore = true){
    const c = {}; CAT_IDS.forEach(id => c[id] = S.A.catCount[id] || 0);
    if (withExplore) explored().forEach(x => c[catOf(x.cat)] += W_EXPLORE);
    return c;
  }
  function diversity(c){
    const n = Object.values(c).reduce((a,b)=>a+b,0) || 1; let H = 0;
    for (const v of Object.values(c)) if (v){ const p = v/n; H -= p*Math.log(p); }
    return Math.round(H/Math.log(CAT_IDS.length)*100);
  }
  const bias = (withExplore=true) => 100 - diversity(mixCounts(withExplore));

  /* ───────── 기록 ───────── */
  function add(v){
    if (!S || !v?.id || isExplored(v.id)) return;
    S.explored = explored().concat([{id:v.id, cat:catOf(v.cat), kind:v.kind||'', title:v.title||'', at:Date.now()}]);
    save();
    updateAll(v.id);
  }
  function updateAll(newId){
    Gauge.update(); Tint.update(); Spectrum.update();
    Universe.onExplore(newId); Iceberg.mark();
  }

  /* ───────── 편향 지수 게이지 (화면 오른쪽에 떠 있음) ───────── */
  const Gauge = {
    depth: null,
    update(){
      const b = bias(), b0 = bias(false), n = explored().length;
      $('gauge').classList.remove('hidden');
      $('gNum').textContent = b;
      $('gFill').style.height = b + '%'; $('gFill').style.setProperty('--w', b + '%');
      $('gFill').style.background = b >= 70 ? 'var(--series-2)' : b >= 45 ? '#f0b429' : 'var(--accent)';
      $('gMark').style.left = b0 + '%';
      $('gMark').title = `처음 ${b0}`;
      $('gSub').textContent = this.depth != null ? `수심 ${this.depth.toLocaleString()}m` : n ? `처음 ${b0} → 지금 ${b} · 탐험 ${n}` : '반대 영상을 눌러 낮춰 보세요';
    }
  };

  /* ───────── 배경 물들이기 ───────── */
  const Tint = {
    update(){
      const c = mixCounts(), tot = Object.values(c).reduce((a,b)=>a+b,0) || 1;
      const top = CAT_IDS.filter(id => c[id]).sort((a,b)=>c[b]-c[a]).slice(0,6);
      const pos = [[12,18],[88,22],[30,85],[78,80],[50,45],[6,60]];
      $('tint').style.background = top.map((id,i) => {
        const a = Math.min(.9, .25 + c[id]/tot*1.6);
        return `radial-gradient(circle at ${pos[i][0]}% ${pos[i][1]}%, ${CAT_COLOR[id]}${Math.round(a*255).toString(16).padStart(2,'0')} 0%, transparent 55%)`;
      }).join(',');
    },
    clear(){ $('tint').style.background = 'none'; }
  };

  /* ───────── 행성 그림 (카테고리마다 고정, 크기만 바뀜) ───────── */
  const NEON = {1:'#ff4d5e',2:'#c3cfe2',10:'#ff3d9a',15:'#ffa94d',17:'#3dffa8',19:'#3de0ff',20:'#a66bff',22:'#ffe36e',23:'#ff6f4d',24:'#ff7af0',25:'#4d8dff',26:'#ffb3e6',27:'#b5ff4d',28:'#6b7bff',29:'#ffcf8a'};
  const PLANET = id => `assets/planets/p${id}.webp`;   // 그림 한 장 = 몸통 지름의 1.5배 (고리 포함)

  /* ───────── 4. 알고리즘 유니버스 ───────── */
  const Universe = {
    timer: null, angle: 0, paused: false, stars: [], g: null, R: 0,
    render(){
      const box = $('uniBox'), W = box.clientWidth || 900, H = box.clientHeight || 620;
      const svg = d3.select('#uniSvg').attr('viewBox', `0 0 ${W} ${H}`); svg.selectAll('*').remove();
      this.timer?.stop();
      const cx = W/2, cy = H/2, R = Math.min(W, H)/2 - 24; this.R = R;
      const defs = svg.append('defs');
      const glow = defs.append('filter').attr('id','glow').attr('x','-80%').attr('y','-80%').attr('width','260%').attr('height','260%');
      glow.append('feGaussianBlur').attr('stdDeviation', 6).attr('result','b');
      const fm = glow.append('feMerge'); fm.append('feMergeNode').attr('in','b'); fm.append('feMergeNode').attr('in','SourceGraphic');
      const sun = defs.append('radialGradient').attr('id','sun');
      sun.append('stop').attr('offset','0%').attr('stop-color','#ffffff');
      sun.append('stop').attr('offset','45%').attr('stop-color','#b8f5c3');
      sun.append('stop').attr('offset','100%').attr('stop-color','#2fb344');

      // 배경 별
      const rnd = d3.randomLcg(7);
      svg.append('g').selectAll('circle').data(d3.range(180)).join('circle')
        .attr('cx', () => rnd()*W).attr('cy', () => rnd()*H).attr('r', () => rnd()*1.1 + .2)
        .attr('fill','#fff').attr('class', (d,i) => i%5 ? 'tw' : 'tw slow').style('opacity', () => .15 + rnd()*.5);

      const sys = svg.append('g').attr('transform', `translate(${cx},${cy})`);
      this.g = sys.append('g');
      const A = S.A, n = A.n || 1, share = id => (A.catCount[id]||0)/n;
      const mx = Math.max(...CAT_IDS.map(share), .01);
      const me = Math.max(28, Math.min(R*.11, 46));
      const Rin = Math.max(R*0.34, me*1.6 + 44), Rmid = R*0.6, Rout = R*0.74;
      const ang = id => CAT_IDS.indexOf(id) / CAT_IDS.length * 2*Math.PI - Math.PI/2;
      const planets = CAT_IDS.map(id => {
        const s = share(id), mine = s > 0;
        const r = mine ? Rin + (1 - Math.sqrt(s/mx)) * (Rmid - Rin) : Rout;
        return {id, s, mine, a: ang(id), r, size: mine ? 12 + Math.min(R*.075, 28)*Math.sqrt(s/mx) : 12};
      });
      this.planets = planets;
      // 궤도
      this.g.append('g').selectAll('circle').data(planets.filter(p=>p.mine)).join('circle')
        .attr('r', p => p.r).attr('fill','none').attr('stroke','rgba(126,232,255,.12)');
      this.g.append('circle').attr('r', Rout).attr('fill','none').attr('stroke','rgba(255,122,217,.28)').attr('stroke-dasharray','2 7');
      this.g.append('circle').attr('r', R*0.78).attr('fill','none').attr('stroke','rgba(255,255,255,.05)');
      // 빛의 길 (탐험한 별까지)
      this.links = this.g.append('g');
      // 반대 영상 별
      const vids = allVideos(), r2 = d3.randomLcg(3);
      this.stars = vids.map(v => {
        const c = catOf(v.cat), a = ang(c) + (r2() - .5) * 1.3;
        const rr = R*0.82 + r2() * R*0.17;
        return {v, c, x: rr*Math.cos(a), y: rr*Math.sin(a)};
      });
      const st = this.g.append('g').selectAll('g').data(this.stars).join('g')
        .attr('class','star').attr('transform', d => `translate(${d.x},${d.y})`)
        .attr('data-tip', d => `${d.v.title} · ${KIND[d.v.kind]||''}${d.v.tag?' · '+d.v.tag:''}`)
        .style('cursor','pointer')
        .on('click', (e, d) => { window.open('https://www.youtube.com/watch?v='+encodeURIComponent(d.v.id), '_blank', 'noopener'); add(d.v); });
      st.append('circle').attr('r', 9).attr('fill','transparent');
      st.append('circle').attr('class','core').attr('r', 2.4).attr('fill','#dfe7ff');
      // 행성
      const pg = this.g.append('g').selectAll('g').data(planets).join('g')
        .attr('class','planet').attr('transform', p => `translate(${p.r*Math.cos(p.a)},${p.r*Math.sin(p.a)})`)
        .attr('data-tip', p => p.mine ? `${CATS[p.id]} · 내 피드의 ${pct(p.s)}%` : `${CATS[p.id]} · 한 번도 안 나온 카테고리`);
      const pin = pg.append('g').attr('class','pin');
      pin.append('circle').attr('class','ring').attr('r', p => p.size + 4).attr('fill','none')
        .attr('stroke','rgba(255,255,255,.4)').attr('stroke-dasharray','3 4');
      pin.append('image').attr('class','pimg').attr('href', p => PLANET(p.id))
        .attr('x', p => -p.size*1.5).attr('y', p => -p.size*1.5).attr('width', p => p.size*3).attr('height', p => p.size*3);
      pin.append('text').attr('class','plabel').attr('text-anchor','middle').attr('y', p => p.size + 16)
        .text(p => CATS[p.id]).style('font-weight', p => p.mine ? 700 : 400);
      // 중심: 나
      sys.append('circle').attr('r', me*.9).attr('fill','#3de0ff').attr('opacity',.18).attr('filter','url(#glow)');
      sys.append('image').attr('href','assets/me.webp').attr('x',-me*1.6).attr('y',-me*1.6).attr('width',me*3.2).attr('height',me*3.2);
      sys.append('text').attr('class','plabel me').attr('text-anchor','middle').attr('y', me*1.05 + 14).text('나');

      this.paint();
      // 천천히 공전 (마우스를 올리면 멈춤)
      box.onmouseenter = () => this.paused = true; box.onmouseleave = () => this.paused = false;
      let last = 0;
      this.timer = d3.timer(t => {
        const dt = t - last; last = t; if (this.paused || document.hidden) return;
        this.angle = (this.angle + dt*0.0016) % 360;
        this.g.attr('transform', `rotate(${this.angle})`);
        this.g.selectAll('.pin').attr('transform', `rotate(${-this.angle})`);
      });
    },
    paint(){
      const done = new Set(explored().map(x => x.id)), doneCat = new Set(explored().map(x => x.cat));
      this.g.selectAll('g.star').select('circle.core')
        .attr('r', d => done.has(d.v.id) ? 4.5 : 2.4)
        .attr('fill', d => done.has(d.v.id) ? NEON[d.c] : '#dfe7ff')
        .attr('filter', d => done.has(d.v.id) ? 'url(#glow)' : null);
      this.links.selectAll('line').data(this.stars.filter(d => done.has(d.v.id)), d => d.v.id).join('line')
        .attr('x1',0).attr('y1',0).attr('x2', d=>d.x).attr('y2', d=>d.y)
        .attr('stroke', d => NEON[d.c]).attr('stroke-width', 1.6).attr('stroke-opacity', .75).attr('filter','url(#glow)');
      // 사각지대 행성은 꺼져 있다가, 그 카테고리 영상을 보면 켜진다
      this.g.selectAll('g.planet').attr('class', p => 'planet ' + (p.mine ? 'mine' : doneCat.has(p.id) ? 'opened' : 'off'))
        .attr('data-tip', p => p.mine ? `${CATS[p.id]} · 내 피드의 ${pct(p.s)}%` : doneCat.has(p.id) ? `${CATS[p.id]} · 새로 탐험한 카테고리` : `${CATS[p.id]} · 한 번도 안 나온 카테고리`);
      const blind = this.planets.filter(p => !p.mine), opened = blind.filter(p => doneCat.has(p.id)).length;
      $('uniHud').innerHTML = `<b>${done.size}</b> / ${this.stars.length} 별 탐험 · 사각지대 <b>${opened}</b> / ${blind.length} 개척<br><span>행성 크기 = 내 피드 비중 · 점선 행성 = 사각지대 · 별 = 반대 영상 · 마우스를 올리면 공전이 멈춥니다</span>`;
    },
    onExplore(id){
      if (!this.g) return;
      this.paint();
      const d = this.stars.find(s => s.v.id === id); if (!d) return;
      // 새 빛의 길: 나에게서 별까지 그려지는 애니메이션
      const len = Math.hypot(d.x, d.y);
      this.links.selectAll('line').filter(x => x.v.id === id)
        .attr('stroke-dasharray', `${len} ${len}`).attr('stroke-dashoffset', len).attr('stroke-width', 3)
        .transition().duration(1100).ease(d3.easeCubicOut).attr('stroke-dashoffset', 0)
        .transition().duration(600).attr('stroke-width', 1.6);
    }
  };

  /* ───────── 알고리즘 빙산 (음파 단면도) ───────── */
  const LAYERS = [
    {kind:'same',    depth:50,   name:'같은 관심사', note:'같은 관심사 안의, 내가 안 보던 것'},
    {kind:'other',   depth:300,  name:'다른 관점',   note:'다른 관점, 다른 사람들의 일상'},
    {kind:'cat',     depth:1500, name:'사각지대',    note:'한 번도 안 가 본 카테고리'},
    {kind:'foreign', depth:4000, name:'해외',        note:'지금 다른 나라에서 보는 것'},
    {kind:'rookie',  depth:8000, name:'심해',        note:'아직 아무도 보지 않은 영상'}
  ];
  // 빙산 그림 안의 위치 (그림 높이·너비에 대한 비율). 수면 .286, 각 층 높이와 그 높이에서 얼음의 왼쪽·오른쪽 끝
  const BERG = {water:.286, rows:[[.36,.211,.773],[.50,.248,.756],[.64,.289,.68],[.78,.37,.634],[.90,.454,.558]]};
  const Iceberg = {
    pick: {},
    render(){
      const A = S.A, vids = allVideos(), oc = $('ocean');
      const top = CAT_IDS.map(id => [id, A.catCount[id]||0]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,4);
      oc.innerHTML = `
        <div class="bs-stage">
          <div class="bs-berg"><img src="assets/iceberg.webp" alt="" draggable="false"><div class="bs-pings"></div></div>
          <div class="bs-sky">
            <div class="bs-eyebrow">SONAR CROSS-SECTION · DEPTH TELEMETRY</div>
            <div class="bs-hud">
              <div><span>BIAS PRESSURE</span><b id="bsBias"></b><small id="bsBias0"></small></div>
              <div><span>TARGET DEPTH</span><b id="bsDepth">0m</b><small>스크롤해서 잠수</small></div>
            </div>
            <div class="bs-tip"><span>수면 위 · 내 알고리즘이 보여주는 세계 (영상 ${A.n}개)</span>
              ${top.map(([id,c])=>`<b style="--c:${NEON[id]}">${esc(CATS[id])} ${pct(c/A.n)}%</b>`).join('')}</div>
          </div>
          <div class="bs-ruler"><span>0m</span></div>
          ${LAYERS.map((L,li) => {
            const list = vids.filter(v => v.kind === L.kind).slice(0, 6);
            const [y] = BERG.rows[li];
            return `<section class="layer" data-depth="${L.depth}" data-li="${li}" style="top:calc(${(y*100).toFixed(1)}% - 42px)">
              <div class="dl"><b>${L.depth.toLocaleString()}m</b></div>
              <div class="lab">${L.name}<small>${L.note}</small>${list.length > 1 ? `<div class="nav2"><button type="button" data-step="-1" aria-label="이전 영상">‹</button><em>1 / ${list.length}</em><button type="button" data-step="1" aria-label="다음 영상">›</button></div>` : ''}</div>
              <div class="cards">${list.length ? list.map((v,i) => `
                <a class="creature${i?'':' on'}" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener"
                   data-id="${esc(v.id)}" data-cat="${catOf(v.cat)}" data-kind="${esc(v.kind)}" data-title="${esc(v.title)}" data-i="${i}" style="--c:${NEON[catOf(v.cat)]}"
                   data-tip="${esc(v.reason||'')}">
                  <img loading="lazy" src="${esc(v.thumb)}" alt="">
                  <div><small>PING ${String(li+1).padStart(2,'0')}·${i+1} · ${L.depth.toLocaleString()}m · ${esc(v.tag || CATS[catOf(v.cat)])}</small>
                  <b>${esc(v.title)}</b><span>${esc(v.channel)} · 조회수 ${views(v.views)}</span></div></a>`).join('')
                : '<p class="empty">이 깊이에서는 영상을 찾지 못했습니다.</p>'}</div>
            </section>`;
          }).join('')}
        </div>
        <div class="seabed">해저 ${LAYERS[LAYERS.length-1].depth.toLocaleString()}m · 여기까지 내려온 당신의 편향 지수는 <b id="bedBias"></b></div>`;
      // 얼음 위의 음파 점: 층마다 영상 수만큼
      const pings = oc.querySelector('.bs-pings');
      pings.innerHTML = LAYERS.map((L,li) => {
        const n = vids.filter(v => v.kind === L.kind).slice(0,6).length, [y,l,rr] = BERG.rows[li];
        return Array.from({length:n}, (_,i) => {
          const x = l + (rr-l) * (n === 1 ? .5 : .14 + .72*i/(n-1));
          return `<button type="button" class="ping${i?'':' on'}" data-li="${li}" data-i="${i}" style="left:${(x*100).toFixed(1)}%;top:${(y*100).toFixed(1)}%" aria-label="${L.name} ${i+1}번 영상"></button>`;
        }).join('');
      }).join('');
      this.pick = {};
      oc.onclick = e => {
        const step = e.target.closest('.nav2 button'), ping = e.target.closest('.ping');
        if (step || ping){
          e.preventDefault();
          const li = +(step ? step.closest('.layer').dataset.li : ping.dataset.li);
          const n = oc.querySelectorAll(`.layer[data-li="${li}"] .creature`).length;
          const cur = this.pick[li] || 0, next = ping ? +ping.dataset.i : (cur + +step.dataset.step + n) % n;
          return this.select(li, next);
        }
        const c = e.target.closest('a.creature'); if (!c) return;
        add({id:c.dataset.id, cat:+c.dataset.cat, kind:c.dataset.kind, title:c.dataset.title});
      };
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('seen'); }), {threshold:.25});
      oc.querySelectorAll('.layer').forEach(l => io.observe(l));
      this.mark();
    },
    select(li, i){
      this.pick[li] = i;
      const oc = $('ocean');
      oc.querySelectorAll(`.layer[data-li="${li}"] .creature`).forEach(c => c.classList.toggle('on', +c.dataset.i === i));
      oc.querySelectorAll(`.ping[data-li="${li}"]`).forEach(p => p.classList.toggle('on', +p.dataset.i === i));
      const em = oc.querySelector(`.layer[data-li="${li}"] .nav2 em`);
      if (em) em.textContent = `${i+1} / ${oc.querySelectorAll(`.layer[data-li="${li}"] .creature`).length}`;
    },
    mark(){
      const done = new Set(explored().map(x => x.id)), oc = $('ocean'); if (!oc) return;
      oc.querySelectorAll('.creature').forEach(c => c.classList.toggle('found', done.has(c.dataset.id)));
      oc.querySelectorAll('.ping').forEach(p => {
        const c = oc.querySelector(`.layer[data-li="${p.dataset.li}"] .creature[data-i="${p.dataset.i}"]`);
        p.classList.toggle('found', !!c && done.has(c.dataset.id));
      });
      const b = bias(), b0 = bias(false);
      const bb = $('bedBias'); if (bb) bb.textContent = b;
      if ($('bsBias')){ $('bsBias').innerHTML = `${b}<i> / 100</i>`; $('bsBias0').textContent = `처음 ${b0}${b < b0 ? ` → ${b0 - b} 낮아짐` : ''}`; }
    },
    onScroll(){
      const oc = $('ocean'); if (!oc || !S) return;
      const st = oc.querySelector('.bs-stage'); if (!st) return;
      const r = st.getBoundingClientRect(), mid = innerHeight * .5;
      const ls = [...st.querySelectorAll('.layer')];
      if (r.top > mid || r.bottom < mid){
        ls.forEach(l => l.classList.remove('active'));
        if (Gauge.depth != null){ Gauge.depth = null; Gauge.update(); } return;
      }
      // 화면 가운데 높이 → 수심 (층 사이를 선형 보간)
      const ys = [r.top + r.height*BERG.water, ...ls.map(l => l.getBoundingClientRect().top + l.offsetHeight/2)];
      const ds = [0, ...LAYERS.map(L => L.depth)];
      let d = 0, act = -1;
      for (let i = 1; i < ys.length; i++){
        if (mid < ys[i]){ d = ds[i-1] + (ds[i]-ds[i-1]) * Math.max(0, (mid - ys[i-1])/(ys[i]-ys[i-1])); act = (mid - ys[i-1]) > (ys[i] - mid) ? i-1 : i-2; break; }
        d = ds[i]; act = i-1;
      }
      ls.forEach((l,i) => l.classList.toggle('active', i === act));
      Gauge.depth = Math.round(d/10)*10; Gauge.update();
      if ($('bsDepth')) $('bsDepth').textContent = Gauge.depth.toLocaleString() + 'm';
    }
  };
  addEventListener('scroll', () => Iceberg.onScroll(), {passive:true});

  /* ───────── 관점의 스펙트럼 ───────── */
  const mixColor = c => {
    const tot = Object.values(c).reduce((a,b)=>a+b,0) || 1; let r=0,g=0,b=0;
    for (const id of CAT_IDS){ const w = (c[id]||0)/tot, h = CAT_COLOR[id]; r += w*parseInt(h.slice(1,3),16); g += w*parseInt(h.slice(3,5),16); b += w*parseInt(h.slice(5,7),16); }
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  };
  const Spectrum = {
    update(){
      if (!S) return;
      const c0 = mixCounts(false), c = mixCounts(), tot = Object.values(c).reduce((a,b)=>a+b,0) || 1;
      const hues = CAT_IDS.filter(id => c[id]).length, hues0 = CAT_IDS.filter(id => c0[id]).length;
      $('mixRow').innerHTML = `
        <div class="mix"><i style="background:${mixColor(c0)}"></i><div><b>처음 내 피드의 색</b><span>${hues0}가지 색 · 편향 지수 ${bias(false)}</span></div></div>
        <div class="mix-arrow">→</div>
        <div class="mix"><i style="background:${mixColor(c)}"></i><div><b>지금 내 색</b><span>${hues}가지 색 · 편향 지수 ${bias()} · 탐험 ${explored().length}개</span></div></div>`;
      const order = CAT_IDS.filter(id => c[id]).sort((a,b)=>c[b]-c[a]);
      $('specBar').innerHTML = order.map(id => `<i style="flex:${c[id]};background:${CAT_COLOR[id]}" data-tip="${esc(CATS[id])} ${pct(c[id]/tot)}%${c[id]>(c0[id]||0)?' (탐험으로 늘어남)':''}"></i>`).join('');
      $('specLegend').innerHTML = CAT_IDS.map(id => `<span class="${c[id]?'':'off'}"><i style="background:${CAT_COLOR[id]}"></i>${esc(CATS[id])}${c[id]?` ${pct(c[id]/tot)}%`:''}</span>`).join('');
    }
  };

  /* ───────── 다리 놓기: A에서 Z까지 징검다리 영상 ───────── */
  const Bridge = {
    render(){
      const A = S.A;
      const from = [...new Set([...(A.keywords||[]).slice(0,8).map(k=>k.w), ...CAT_IDS.filter(id=>A.catCount[id]).map(id=>CATS[id])])];
      const to = [...new Set([...CAT_IDS.filter(id=>!A.catCount[id]).map(id=>CATS[id]), ...(A.plan?.unknownWorlds||[]).map(w=>w.title), '우주 망원경','심해 생물','클래식 음악','도시 농업'])];
      $('brFrom').innerHTML = from.map(x=>`<option>${esc(x)}</option>`).join('');
      $('brTo').innerHTML = to.map(x=>`<option>${esc(x)}</option>`).join('');
      $('btnBridge').onclick = () => this.make($('brFrom').value, $('brTo').value);
      const last = S.bridges && Object.keys(S.bridges).pop();
      if (last) this.draw(S.bridges[last]); else $('bridgeOut').innerHTML = '';
    },
    async make(a, z){
      if (!a || !z) return;
      const key = a + '→' + z;
      if (S.bridges?.[key]) return this.draw(S.bridges[key]);
      $('btnBridge').disabled = true;
      $('bridgeOut').innerHTML = `<p class="loading"><i></i>'${esc(a)}'에서 '${esc(z)}'까지 징검다리를 찾는 중…</p>`;
      try {
        const r = await gemini([{text:`'${a}'를 좋아하는 사람이 '${z}'까지 자연스럽게 관심을 넓혀 가는 징검다리를 만들어라.
출발과 도착을 포함해 정확히 5단계. 각 단계는 앞 단계와 한 가지 공통점으로 이어져야 한다 (예: 축구 하이라이트 → 스포츠 과학 → 물리학 다큐 → 우주 망원경 원리).
JSON만 출력:
{"steps":[{"topic":"짧은 주제 이름","q":"이 주제의 유튜브 검색어 2~4단어, 한국어","link":"앞 단계와 이어지는 이유 한 문장 (첫 단계는 빈 문자열)"}]}`}]);
        const steps = (r.steps||[]).slice(0,5);
        if (steps.length < 3) throw new Error('징검다리를 만들지 못했습니다. 다시 시도해 주세요.');
        const found = await Promise.all(steps.map(s => ytTry('search', {part:'snippet', type:'video', q:s.q, maxResults:6, videoDuration:'medium', regionCode:'KR', relevanceLanguage:'ko', safeSearch:'moderate'})));
        const ids = found.map(f => (f.items||[]).map(i=>i.id?.videoId).filter(Boolean));
        const V = await videoDetails([...new Set(ids.flat())]);
        const used = new Set();
        const res = {a, z, steps: steps.map((s,i) => {
          const v = ids[i].map(id=>V[id]).find(v => v && !v.short && !used.has(v.id));
          if (v) used.add(v.id);
          return {...s, v: v ? {id:v.id, title:v.title, channel:v.channel, thumb:v.thumb, cat:v.cat, views:v.views, dur:v.dur} : null};
        })};
        S.bridges = S.bridges || {}; S.bridges[key] = res; save();
        this.draw(res);
      } catch(e){ console.error(e); $('bridgeOut').innerHTML = `<div class="error">${esc(e.message||String(e))}</div>`; }
      finally { $('btnBridge').disabled = false; }
    },
    draw(R){
      $('bridgeOut').innerHTML = `<div class="bridge">${R.steps.map((s,i) => `
        ${i ? `<div class="edge" style="--i:${i}"><span>${esc(s.link||'')}</span></div>` : ''}
        <div class="node ${i===0?'start':i===R.steps.length-1?'end':''}" style="--i:${i}">
          <small>${i===0?'출발':i===R.steps.length-1?'도착':i+'번째 다리'}</small><b>${esc(s.topic)}</b>
          ${s.v ? `<a class="card mini" href="https://www.youtube.com/watch?v=${encodeURIComponent(s.v.id)}" target="_blank" rel="noopener" data-id="${esc(s.v.id)}" data-cat="${catOf(s.v.cat)}" data-kind="bridge" data-title="${esc(s.v.title)}">
              <div class="thumb"><img loading="lazy" src="${esc(s.v.thumb)}" alt="">${s.v.dur?`<span class="dur">${esc(s.v.dur)}</span>`:''}</div><p>${esc(s.v.title)}</p></a>`
            : `<a class="nolink" href="https://www.youtube.com/results?search_query=${encodeURIComponent(s.q)}" target="_blank" rel="noopener">🔍 ${esc(s.q)}</a>`}
        </div>`).join('')}</div>`;
    }
  };

  return {
    render(state){
      S = state; S.explored = S.explored || [];
      Gauge.depth = null; Gauge.update(); Tint.update(); Spectrum.update();
      Universe.render(); Iceberg.render(); Bridge.render();
    },
    add, reset(){ S = null; $('gauge').classList.add('hidden'); Tint.clear(); Universe.timer?.stop(); },
    resize(){ if (S) Universe.render(); }
  };
})();
let exRz; addEventListener('resize', () => { clearTimeout(exRz); exRz = setTimeout(() => Explore.resize(), 250); });
