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
      const Rin = R*0.2, Rmid = R*0.52, Rout = R*0.7;
      const ang = id => CAT_IDS.indexOf(id) / CAT_IDS.length * 2*Math.PI - Math.PI/2;
      const planets = CAT_IDS.map(id => {
        const s = share(id), mine = s > 0;
        const r = mine ? Rin + (1 - Math.sqrt(s/mx)) * (Rmid - Rin) : Rout;
        return {id, s, mine, a: ang(id), r, size: mine ? 7 + 30*Math.sqrt(s/mx) : 8};
      });
      this.planets = planets;
      // 궤도
      this.g.append('g').selectAll('circle').data(planets.filter(p=>p.mine)).join('circle')
        .attr('r', p => p.r).attr('fill','none').attr('stroke','rgba(255,255,255,.07)');
      this.g.append('circle').attr('r', Rout).attr('fill','none').attr('stroke','rgba(255,255,255,.12)').attr('stroke-dasharray','2 6');
      this.g.append('circle').attr('r', R*0.78).attr('fill','none').attr('stroke','rgba(255,255,255,.04)');
      // 빛의 길 (탐험한 별까지)
      this.links = this.g.append('g');
      // 반대 영상 별
      const vids = allVideos(), r2 = d3.randomLcg(3);
      this.stars = vids.map(v => {
        const c = catOf(v.cat), a = ang(c) + (r2() - .5) * 1.3;
        const rr = R*0.76 + r2() * R*0.23;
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
      pg.append('circle').attr('class','body').attr('r', p => p.size)
        .attr('fill', p => p.mine ? CAT_COLOR[p.id] : 'rgba(255,255,255,.02)')
        .attr('stroke', p => p.mine ? 'none' : 'rgba(255,255,255,.35)').attr('stroke-dasharray', p => p.mine ? null : '3 3')
        .attr('filter', p => p.mine ? 'url(#glow)' : null);
      pg.append('text').attr('class','plabel').attr('text-anchor','middle').attr('y', p => p.size + 14)
        .text(p => CATS[p.id]).style('fill', p => p.mine ? '#fff' : 'rgba(255,255,255,.45)').style('font-weight', p => p.mine ? 600 : 400);
      // 중심: 나
      sys.append('circle').attr('r', 22).attr('fill','url(#sun)').attr('filter','url(#glow)');
      sys.append('text').attr('class','plabel').attr('text-anchor','middle').attr('y', 5).text('나').style('fill','#06210c').style('font-weight',800).style('font-size','14px');

      this.paint();
      // 천천히 공전 (마우스를 올리면 멈춤)
      box.onmouseenter = () => this.paused = true; box.onmouseleave = () => this.paused = false;
      let last = 0;
      this.timer = d3.timer(t => {
        const dt = t - last; last = t; if (this.paused || document.hidden) return;
        this.angle = (this.angle + dt*0.0016) % 360;
        this.g.attr('transform', `rotate(${this.angle})`);
        this.g.selectAll('.plabel').attr('transform', `rotate(${-this.angle})`);
      });
    },
    paint(){
      const done = new Set(explored().map(x => x.id)), doneCat = new Set(explored().map(x => x.cat));
      this.g.selectAll('g.star').select('circle.core')
        .attr('r', d => done.has(d.v.id) ? 4.5 : 2.4)
        .attr('fill', d => done.has(d.v.id) ? CAT_COLOR[d.c] : '#dfe7ff')
        .attr('filter', d => done.has(d.v.id) ? 'url(#glow)' : null);
      this.links.selectAll('line').data(this.stars.filter(d => done.has(d.v.id)), d => d.v.id).join('line')
        .attr('x1',0).attr('y1',0).attr('x2', d=>d.x).attr('y2', d=>d.y)
        .attr('stroke', d => CAT_COLOR[d.c]).attr('stroke-width', 1.6).attr('stroke-opacity', .75).attr('filter','url(#glow)');
      // 개척한 사각지대 행성은 색이 켜진다
      this.g.selectAll('g.planet').filter(p => !p.mine).select('circle.body')
        .attr('fill', p => doneCat.has(p.id) ? CAT_COLOR[p.id] : 'rgba(255,255,255,.02)')
        .attr('fill-opacity', p => doneCat.has(p.id) ? .7 : 1)
        .attr('stroke-dasharray', p => doneCat.has(p.id) ? null : '3 3');
      this.g.selectAll('g.planet').filter(p => !p.mine).select('text').style('fill', p => doneCat.has(p.id) ? '#fff' : 'rgba(255,255,255,.45)');
      const blind = this.planets.filter(p => !p.mine), opened = blind.filter(p => doneCat.has(p.id)).length;
      $('uniHud').innerHTML = `<b>${done.size}</b> / ${this.stars.length} 별 탐험 · 사각지대 <b>${opened}</b> / ${blind.length} 개척<br><span>행성 크기·거리 = 내 피드 비중 · 별 = 반대 영상 · 마우스를 올리면 공전이 멈춥니다</span>`;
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

  /* ───────── 알고리즘 빙산 ───────── */
  const LAYERS = [
    {kind:'same',    depth:50,   name:'얕은 바다', note:'같은 관심사 안의, 내가 안 보던 것'},
    {kind:'other',   depth:300,  name:'중층',      note:'다른 관점, 다른 사람들의 일상'},
    {kind:'cat',     depth:1500, name:'심해',      note:'한 번도 안 가 본 카테고리'},
    {kind:'foreign', depth:4000, name:'해구',      note:'지금 다른 나라에서 보는 것'},
    {kind:'rookie',  depth:8000, name:'심연',      note:'아직 아무도 보지 않은 영상'}
  ];
  const Iceberg = {
    render(){
      const A = S.A, vids = allVideos(), oc = $('ocean');
      const top = CAT_IDS.map(id => [id, A.catCount[id]||0]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,4);
      const feed = (A.feed||[]).slice(0,6);
      const rnd = d3.randomLcg(11);
      oc.innerHTML = `
        <div class="sky">
          <div class="floating">${feed.map((f,i)=>`<span style="left:${8+i*15}%;animation-delay:${i*.4}s">${esc(f.t)}</span>`).join('')}</div>
          <svg class="berg-tip" viewBox="0 0 400 160" preserveAspectRatio="none"><path d="M40 160 L120 70 L150 90 L200 20 L250 75 L290 55 L360 160 Z"/></svg>
          <div class="tip-label">${top.map(([id,c])=>`<b style="color:${CAT_COLOR[id]}">${esc(CATS[id])} ${pct(c/A.n)}%</b>`).join(' · ')}<br><span>내 알고리즘이 보여주는 세계: 영상 ${A.n}개</span></div>
          <div class="waterline"><span>수면 · 0m</span></div>
        </div>
        <div class="deep">
          <svg class="berg-body" viewBox="0 0 400 600" preserveAspectRatio="none"><path d="M40 0 L360 0 L395 140 L340 330 L250 560 L150 590 L60 420 L5 180 Z"/></svg>
          ${LAYERS.map((L,li) => {
            const list = vids.filter(v => v.kind === L.kind).slice(0, 6);
            return `<section class="layer" data-depth="${L.depth}" style="--d:${li}">
              <div class="dl"><b>${L.depth.toLocaleString()}m</b><span>${L.name}</span><small>${L.note}</small></div>
              <div class="creatures">${list.length ? list.map((v,i) => `
                <a class="creature" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener"
                   data-id="${esc(v.id)}" data-cat="${catOf(v.cat)}" data-kind="${esc(v.kind)}" data-title="${esc(v.title)}"
                   style="left:${3 + (i%3)*33 + rnd()*4}%;top:${(i<3?0:50) + rnd()*6}%;animation-delay:${(rnd()*3).toFixed(2)}s;--c:${CAT_COLOR[catOf(v.cat)]}"
                   data-tip="${esc(v.reason||'')}">
                  <img loading="lazy" src="${esc(v.thumb)}" alt=""><b>${esc(v.title)}</b><span>${esc(v.channel)} · 조회수 ${views(v.views)}</span></a>`).join('')
                : '<p class="empty">이 깊이에서는 영상을 찾지 못했습니다.</p>'}</div>
            </section>`;
          }).join('')}
          <div class="seabed">해저 ${LAYERS[LAYERS.length-1].depth.toLocaleString()}m · 여기까지 내려온 당신의 편향 지수는 <b id="bedBias"></b></div>
        </div>`;
      oc.onclick = e => {
        const c = e.target.closest('a.creature'); if (!c) return;
        add({id:c.dataset.id, cat:+c.dataset.cat, kind:c.dataset.kind, title:c.dataset.title});
      };
      // 잠수: 나타나는 생물 + 깊이계
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('seen'); }), {threshold:.25});
      oc.querySelectorAll('.layer').forEach(l => io.observe(l));
      this.mark();
    },
    mark(){
      const done = new Set(explored().map(x => x.id));
      document.querySelectorAll('#ocean .creature').forEach(c => c.classList.toggle('found', done.has(c.dataset.id)));
      const bb = $('bedBias'); if (bb) bb.textContent = bias();
    },
    onScroll(){
      const oc = $('ocean'); if (!oc || !S) return;
      const deep = oc.querySelector('.deep'); if (!deep) return;
      const r = deep.getBoundingClientRect(), mid = innerHeight * .5;
      if (r.top > mid || r.bottom < mid){ if (Gauge.depth != null){ Gauge.depth = null; Gauge.update(); } return; }
      // 화면 가운데가 어느 층에 있는지로 수심 계산 (층 사이를 선형 보간)
      const ls = [...deep.querySelectorAll('.layer')];
      let d = 0;
      for (let i=0;i<ls.length;i++){
        const b = ls[i].getBoundingClientRect(), d0 = i ? LAYERS[i-1].depth : 0, d1 = LAYERS[i].depth;
        if (mid >= b.top && mid < b.bottom){ d = d0 + (d1-d0) * (mid - b.top)/b.height; break; }
        if (mid >= b.bottom) d = d1;
      }
      Gauge.depth = Math.round(d/10)*10; Gauge.update();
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
