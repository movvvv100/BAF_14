'use strict';
/* ═════════════════════════════════════════════════════════════
   ebuTuoY 시각화: 4. 필터 버블 · 리포트 상세 · 5. 다른 사람들 · 6. 복원
   ═════════════════════════════════════════════════════════════ */
const Viz = (() => {
  let S = null;                       // 현재 결과 (STATE)
  const C = {mine:'var(--series-1)', other:'var(--series-2)', pred:'var(--series-3)', accent:'var(--accent)', muted:'var(--text-3)'};

  /* ───────── 공통 계산 ───────── */
  const shares = A => CAT_IDS.map(id => (A.catCount[id]||0) / (A.n||1));
  const trendShares = A => { if (!A.trend) return null; const t = Object.values(A.trend).reduce((a,b)=>a+b,0)||1; return CAT_IDS.map(id => (A.trend[id]||0)/t); };
  function stereo(mbti, age, gender){
    const v = STEREO.base.slice();
    const add = row => row && row.forEach((x,i) => v[i] += x);
    for (const ch of String(mbti||'').toUpperCase()) add(STEREO.mbti[ch]);
    add(STEREO.age[age]); add(STEREO.gender[gender]);
    const s = v.reduce((a,b)=>a+b,0)||1; return v.map(x => x/s);
  }
  const overlap = (p,q) => p.reduce((s,x,i) => s + Math.min(x, q[i]), 0);

  /* ───────── 리포트 상세 (기존 패널) ───────── */
  function renderReport(){
    const A = S.A, ids = CAT_IDS;
    const share = id => (A.catCount[id]||0)/A.n;
    $('rSummary').textContent = A.summary;
    $('rTraits').innerHTML = (A.traits||[]).map(t=>`<li>${esc(t)}</li>`).join('');
    const zero = ids.filter(i=>!A.catCount[i]).length;
    $('rTiles').innerHTML = [
      [A.n,'개','분석한 영상','캡처에서 읽어낸 추천 영상 수'],
      [A.diversity,'/100','다양성 점수','카테고리가 고르게 섞일수록 높음'],
      [pct(A.top3Share),'%','상위 3개 채널 비중','피드에서 세 채널이 차지한 몫'],
      [zero,'/15','사각지대','한 번도 안 나온 카테고리 수']
    ].map(t=>`<div class="tile"><div class="v">${t[0]}<small>${t[1]}</small></div><div class="l">${t[2]}</div><div class="d">${t[3]}</div></div>`).join('');

    const mx = Math.max(...ids.map(share), 0.01);
    $('rBlind').innerHTML = ids.slice().sort((a,b)=>share(b)-share(a)).map(id => {
      const s = share(id); if(!s) return `<div class="cell zero" data-tip="${esc(CATS[id])}: 피드에 0개"><span class="n">${esc(CATS[id])}</span><span class="p">사각지대</span></div>`;
      const step = Math.min(4, 1+Math.floor(s/mx*3.999));
      return `<div class="cell" style="background:var(--seq-${step});color:${step>=4?'var(--seq-ink-4)':'var(--text)'}" data-tip="${esc(CATS[id])}: ${A.catCount[id]}개 (${pct(s)}%)"><span class="n">${esc(CATS[id])}</span><span class="p">${pct(s)}%</span></div>`;
    }).join('');

    if (A.trend){
      const tn = Object.values(A.trend).reduce((a,b)=>a+b,0)||1, ts = id => (A.trend[id]||0)/tn;
      $('rCompareDesc').textContent = `${COUNTRY[A.mainCountry]||A.mainCountry} 인기 영상 ${tn}개의 카테고리 분포와 비교했습니다. 주황 막대만 길게 나온 곳이 남들은 보는데 나는 안 보는 영역입니다.`;
      pairBars('rBars', 'rTable', ids.map(share), ids.map(ts), ['내 피드','인기 영상'], [C.mine, C.other]);
      $('pCompare').classList.remove('hidden');
    } else $('pCompare').classList.add('hidden');

    $('rChannels').innerHTML = (A.topChannels||[]).map(c=>`<li><span class="cn">${esc(c.name)}</span><span class="cc">${c.count}회 등장</span>${c.tendency?`<span class="ct">${esc(c.tendency)}</span>`:''}</li>`).join('');
    $('rWorlds').innerHTML = (A.plan?.unknownWorlds||[]).map(w=>`<div class="world"><b>${esc(w.title)}</b><span>${esc(w.desc)}</span></div>`).join('');
    $('rClosing').textContent = (A.politics?.detected && A.politics.note ? A.politics.note+' ' : '') + (A.plan?.closing||'');
    requestAnimationFrame(drawCloud);
  }
  // 두 분포를 카테고리별 짝 막대로 (+ 표 보기)
  function pairBars(boxId, tableId, a, b, names, colors){
    const order = CAT_IDS.map((id,i)=>i).sort((i,j)=> (a[j]-a[i]) || (b[j]-b[i]));
    const m = Math.max(...a, ...b, 0.01);
    $(boxId).innerHTML = order.map(i => `<div class="row"><span class="name">${esc(CATS[CAT_IDS[i]])}</span><div class="pair">
      <div class="bar" style="width:${a[i]/m*100}%;background:${colors[0]}" data-tip="${names[0]} · ${esc(CATS[CAT_IDS[i]])}: ${pct(a[i])}%"></div>
      <div class="bar" style="width:${b[i]/m*100}%;background:${colors[1]}" data-tip="${names[1]} · ${esc(CATS[CAT_IDS[i]])}: ${pct(b[i])}%"></div></div></div>`).join('');
    if (tableId) $(tableId).innerHTML = `<table><tr><th>카테고리</th><th>${names[0]}</th><th>${names[1]}</th></tr>${order.map(i=>`<tr><td>${esc(CATS[CAT_IDS[i]])}</td><td>${pct(a[i])}%</td><td>${pct(b[i])}%</td></tr>`).join('')}</table>`;
  }
  function drawCloud(){
    const box = $('rCloud'), W = box.clientWidth, H = box.clientHeight; if(!W || !S) return;
    box.innerHTML = '';
    const words = (S.A.keywords||[]).slice().sort((a,b)=>b.n-a.n), placed = [];
    const scale = Math.min(1, W/560);
    for (const k of words){
      const n = Math.max(1, Math.min(10, +k.n||1)), el = document.createElement('span');
      el.textContent = k.w; el.style.fontSize = Math.round((13+n*3.6)*scale)+'px';
      el.style.color = n>=8 ? 'var(--text)' : n>=5 ? 'var(--text-2)' : 'var(--text-3)';
      el.dataset.tip = `${k.w} · 중요도 ${n}/10`;
      box.appendChild(el);
      const w = el.offsetWidth+10, h = el.offsetHeight+6; let ok = false;
      for (let t=0;t<900;t++){
        const r = 3.2*Math.sqrt(t)*2.2, a = t*0.5;
        const x = W/2 + r*Math.cos(a)*1.5 - w/2, y = H/2 + r*Math.sin(a)*0.8 - h/2;
        if (x<0||y<0||x+w>W||y+h>H) continue;
        if (placed.every(p => x+w<p.x || p.x+p.w<x || y+h<p.y || p.y+p.h<y)){ placed.push({x,y,w,h}); el.style.left=(x+5)+'px'; el.style.top=(y+3)+'px'; ok = true; break; }
      }
      if (!ok) el.remove();
    }
  }

  /* ───────── 4. 필터 버블 스크롤리텔링 ───────── */
  const Bubble = {
    scene: 0, obs: null,
    steps(A){
      const sh = shares(A), top = CAT_IDS.map((id,i)=>[id,sh[i]]).sort((a,b)=>b[1]-a[1])[0];
      const zero = CAT_IDS.filter(id=>!A.catCount[id]).length, hasTrend = !!A.trend;
      return [
        {h:'이것이 당신의 필터 버블', p:`<b>${A.n}개</b>의 추천 영상이 이 방울을 채웠습니다. 가장 큰 원은 <b>${esc(CATS[top[0]])}</b>, 혼자서 피드의 <b>${pct(top[1])}%</b>를 차지합니다.`},
        {h:'방울 밖의 세계', p:`유튜브의 15개 카테고리 중 <b>${zero}개</b>는 당신의 피드에 한 번도 나오지 않았습니다. 점선 원들이 알고리즘이 보여주지 않은 곳입니다.`},
        {h:'방울을 터뜨리면', p: hasTrend
          ? `지금 ${esc(COUNTRY[A.mainCountry]||'한국')}에서 사람들이 실제로 많이 보는 유튜브는 이런 모양입니다. <b style="color:var(--series-2)">주황 원</b>은 남들은 보는데 당신 피드에는 없던 카테고리입니다.`
          : `방울이 터지면 15개 카테고리가 모두 같은 크기로 보입니다. <b style="color:var(--series-2)">주황 원</b>은 당신 피드에 없던 카테고리입니다.`},
        {h:'나란히 놓고 보면', p:`꽉 찬 원은 내 피드, 테두리 원은 ${hasTrend?'인기 영상':'평균'}의 비중입니다. 둘의 크기가 다를수록 알고리즘이 당신을 한쪽으로 데려간 것입니다. 다양성 점수는 <b>${A.diversity}/100</b>.`}
      ];
    },
    render(){
      const A = S.A, steps = this.steps(A);
      $('bLead').textContent = '스크롤을 내리면 장면이 바뀝니다.';
      $('bSteps').innerHTML = steps.map((s,i)=>`<div class="sstep" data-i="${i}"><div class="box"><h3>${s.h}</h3><p>${s.p}</p></div></div>`).join('');
      this.obs?.disconnect();
      this.obs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) this.go(+e.target.dataset.i); }), {rootMargin:'-45% 0px -45% 0px'});
      document.querySelectorAll('#bSteps .sstep').forEach(el => this.obs.observe(el));
      const svg = d3.select('#bSvg'); svg.selectAll('*').remove();
      svg.append('circle').attr('class','outer');
      svg.append('g').attr('class','nodes');
      svg.append('g').attr('class','sparks');
      this.scene = -1; this.go(0, true);
    },
    layout(scene){
      const A = S.A, el = $('bSvg'), W = el.clientWidth || 600, H = el.clientHeight || 500;
      const sh = shares(A), tr = trendShares(A) || CAT_IDS.map(()=>1/15);
      const cx = W/2, cy = H/2 + 10, R = Math.min(W, H)*0.34;
      const nodes = CAT_IDS.map((id,i) => ({id, i, name:CATS[id], mine:sh[i], trend:tr[i]}));
      const pos = {};
      if (scene <= 1){
        const mine = nodes.filter(n=>n.mine>0);
        const root = d3.pack().size([2*R, 2*R]).padding(5)(d3.hierarchy({children:mine}).sum(d=>d.mine||0));
        root.leaves().forEach(l => pos[l.data.id] = {x:cx-R+l.x, y:cy-R+l.y, r:l.r, show:true, dash:false, fill:C.mine, label:pct(l.data.mine)+'%'});
        const out = nodes.filter(n=>!n.mine);
        out.forEach((n,k) => {
          const a = -Math.PI/2 + (k+0.5) * 2*Math.PI/Math.max(out.length,1);
          const rr = Math.min(R + 64, Math.min(W,H)/2 - 30);
          pos[n.id] = scene===0
            ? {x:cx, y:cy, r:0, show:false}
            : {x:cx + rr*Math.cos(a), y:cy + rr*Math.sin(a)*0.92, r:24, show:true, dash:true, fill:'none', label:'0%'};
        });
        return {nodes, pos, outer:{x:cx, y:cy, r:R+8, o:1}};
      }
      if (scene === 2){
        const root = d3.pack().size([W*0.92, H*0.88]).padding(6)(d3.hierarchy({children:nodes}).sum(d=>d.trend+0.004));
        root.leaves().forEach(l => pos[l.data.id] = {x:W*0.04+l.x, y:H*0.08+l.y, r:l.r, show:true, dash:false, fill:l.data.mine>0?C.mine:C.other, label:pct(l.data.trend)+'%'});
        return {nodes, pos, outer:{x:cx, y:cy, r:R*2.4, o:0}};
      }
      // scene 3: 5×3 격자, 꽉 찬 원 = 내 피드, 테두리 = 인기
      const cols = W < 520 ? 3 : 5, rows = Math.ceil(15/cols), cw = W/cols, rh = (H-20)/rows;
      const maxR = Math.min(cw, rh)*0.42, mx = Math.max(...nodes.map(n=>Math.max(n.mine,n.trend)), 0.01);
      const order = nodes.slice().sort((a,b)=>(b.mine-a.mine)||(b.trend-a.trend));
      order.forEach((n,k) => {
        const x = cw*(k%cols)+cw/2, y = 20 + rh*Math.floor(k/cols) + rh/2 - 8;
        pos[n.id] = {x, y, r: n.mine ? Math.max(4, maxR*Math.sqrt(n.mine/mx)) : 4, ring: Math.max(4, maxR*Math.sqrt(n.trend/mx)), show:true, dash:!n.mine, fill:n.mine?C.mine:'none', label:`${pct(n.mine)}% · ${pct(n.trend)}%`, grid:true};
      });
      return {nodes, pos, outer:{x:cx, y:cy, r:R*2.4, o:0}};
    },
    go(scene, force){
      if (scene === this.scene && !force) return;
      const prev = this.scene; this.scene = scene;
      document.querySelectorAll('#bSteps .sstep').forEach(s => s.classList.toggle('on', +s.dataset.i===scene));
      const L = this.layout(scene), svg = d3.select('#bSvg'), T = d3.transition().duration(force?0:900).ease(d3.easeCubicInOut);
      const hasTrend = !!S.A.trend;
      $('bLegend').innerHTML = scene>=2
        ? `<span><i style="background:var(--series-1)"></i>내 피드에 있던 것</span><span><i style="background:var(--series-2)"></i>내 피드에 없던 것</span>${scene===3?`<span><i style="border:1.5px solid var(--text-2)"></i>${hasTrend?'인기 영상':'평균'} 비중</span>`:''}`
        : `<span><i style="background:var(--series-1)"></i>내 피드의 카테고리</span>${scene===1?'<span><i style="border:1.5px dashed var(--text-3)"></i>한 번도 안 나온 곳</span>':''}`;
      svg.select('circle.outer').transition(T)
        .attr('cx', L.outer.x).attr('cy', L.outer.y).attr('r', L.outer.r).style('opacity', L.outer.o)
        .attr('fill','var(--bubble-fill)').attr('stroke', C.accent).attr('stroke-width', 2.5);
      if (prev === 1 && scene === 2) this.pop(L.outer);
      const g = svg.select('g.nodes').selectAll('g.n').data(L.nodes, d => d.id)
        .join(enter => { const e = enter.append('g').attr('class','n').attr('transform',`translate(${L.outer.x},${L.outer.y})`);
          e.append('circle').attr('class','ring'); e.append('circle').attr('class','dot'); e.append('text').attr('class','bub-label'); e.append('text').attr('class','bub-pct'); return e; });
      g.attr('data-tip', d => `${d.name} · 내 피드 ${pct(d.mine)}%${hasTrend?` · 인기 영상 ${pct(d.trend)}%`:''}`);
      g.transition(T).attr('transform', d => `translate(${L.pos[d.id].x},${L.pos[d.id].y})`).style('opacity', d => L.pos[d.id].show?1:0);
      g.select('circle.dot').transition(T)
        .attr('r', d => L.pos[d.id].r)
        .attr('fill', d => L.pos[d.id].fill==='none' ? 'transparent' : L.pos[d.id].fill)
        .attr('fill-opacity', d => L.pos[d.id].fill==='none' ? 0 : .85)
        .attr('stroke', d => L.pos[d.id].dash ? 'var(--text-3)' : 'var(--surface)')
        .attr('stroke-width', d => L.pos[d.id].dash ? 1.5 : 2)
        .attr('stroke-dasharray', d => L.pos[d.id].dash ? '4 4' : null);
      g.select('circle.ring').transition(T)
        .attr('r', d => L.pos[d.id].ring || 0).attr('fill','none').attr('stroke','var(--text-2)').attr('stroke-width',1.5)
        .style('opacity', d => L.pos[d.id].ring ? .9 : 0);
      g.select('text.bub-label').text(d => d.name).transition(T)
        .attr('y', d => { const p = L.pos[d.id]; return p.grid ? Math.max(p.r, p.ring||0) + 16 : (p.r > 26 ? -2 : p.r + 14); })
        .style('font-size', d => { const p = L.pos[d.id]; return p.grid || p.r <= 26 ? '11px' : Math.min(15, 9 + p.r/9) + 'px'; });
      g.select('text.bub-pct').text(d => L.pos[d.id].label || '').transition(T)
        .attr('y', d => { const p = L.pos[d.id]; return p.grid ? Math.max(p.r, p.ring||0) + 30 : (p.r > 26 ? 14 : p.r + 27); })
        .style('opacity', d => { const p = L.pos[d.id]; return p.grid || p.r > 18 || p.dash ? 1 : 0; });
    },
    pop(o){
      const svg = d3.select('#bSvg').select('g.sparks'), n = 28;
      const sp = svg.selectAll('circle.sp').data(d3.range(n)).join('circle').attr('class','sp')
        .attr('cx', i => o.x + 0.42*o.r*Math.cos(i/n*2*Math.PI)).attr('cy', i => o.y + 0.42*o.r*Math.sin(i/n*2*Math.PI))
        .attr('r', 3).attr('fill', C.accent).style('opacity', 1);
      sp.transition().duration(800).ease(d3.easeCubicOut)
        .attr('cx', i => o.x + 0.75*o.r*Math.cos(i/n*2*Math.PI)).attr('cy', i => o.y + 0.75*o.r*Math.sin(i/n*2*Math.PI))
        .style('opacity', 0).remove();
    },
    resize(){ if (S && this.scene >= 0) this.go(this.scene, true); }
  };

  /* ───────── 5. 다른 사람들: 고정관념 비교 + 피드 지도 ───────── */
  const Others = {
    friends: [],
    async load(){
      const list = [];
      try { const r = await fetch('data/friends.json', {cache:'no-store'}); if (r.ok){ const j = await r.json(); (Array.isArray(j)?j:[]).forEach((x,i) => { const f = decode(x); if (f){ f.name = f.name || `친구 ${i+1}`; list.push(f); } }); } } catch {}
      try { JSON.parse(store.get('friends')||'[]').forEach(x => { const f = decode(x); if (f) list.push(f); }); } catch {}
      this.friends = list;
    },
    render(){
      const A = S.A, p = A.profile || {};
      fillSelect($('sMbti'), MBTI_TYPES); fillSelect($('sAge'), AGES); fillSelect($('sGender'), GENDERS);
      $('sMbti').value = p.mbti || 'INFP'; $('sAge').value = p.age || '20대'; $('sGender').value = p.gender || '선택 안 함';
      ['sMbti','sAge','sGender'].forEach(id => $(id).onchange = () => this.update());
      this.update();
      this.load().then(() => this.map());
    },
    update(){
      const A = S.A, m = $('sMbti').value, a = $('sAge').value, g = $('sGender').value;
      const real = shares(A), pred = stereo(m, a, g), ov = overlap(real, pred);
      const s = Math.round(ov*100);
      $('simNum').innerHTML = `${s}<small>%</small>`;
      $('simText').textContent = s>=65 ? `일치: ${m}·${a}${g!=='선택 안 함'?'·'+g:''}의 고정관념 틀에 딱 맞는 피드입니다.`
        : s>=50 ? `대체로 일치: 알고리즘의 예측대로 흘러가고 있습니다.`
        : s>=35 ? `반쯤 일치: 고정관념의 절반은 맞고 절반은 빗나갔습니다.`
        : `거의 불일치: 고정관념으로는 예측할 수 없는 피드입니다.`;
      pairBars('sBars', 'sTable', real, pred, ['실제 내 피드','고정관념 예측'], [C.mine, C.pred]);
      this.map();
    },
    map(){
      const box = $('mapBox'); if (!box.clientWidth) return;
      const A = S.A, a = $('sAge').value, g = $('sGender').value, me = $('sMbti').value;
      const pts = MBTI_TYPES.map(t => ({kind:'persona', name:t, v:stereo(t, a, g), hi: t===me}));
      this.friends.forEach(f => pts.push({kind:'friend', name:f.name + (f.m?` (${f.m})`:''), v:f.d}));
      const tr = trendShares(A); if (tr) pts.push({kind:'trend', name:'지금 인기 영상', v:tr});
      pts.push({kind:'me', name:'나', v:shares(A)});
      const X = pts.map(p => p.v.map(Math.sqrt));      // 제곱근: 작은 비중 차이도 보이게
      // 축은 고정관념 페르소나와 친구들로만 정하고, 나와 인기 영상은 그 위에 놓는다
      const fit = pts.map((p,i)=>i).filter(i => pts[i].kind==='persona' || pts[i].kind==='friend');
      const {proj, axes} = pca2(fit.map(i=>X[i]), X);
      const W = box.clientWidth, H = box.clientHeight, pad = 46;
      const ext = k => { const e = d3.extent(fit, i=>proj[i][k]), m = (e[1]-e[0])*0.25 || 1; return [e[0]-m, e[1]+m]; };
      const dx = ext(0), dy = ext(1);
      proj.forEach((q,i) => { const f = q[0]<dx[0]||q[0]>dx[1]||q[1]<dy[0]||q[1]>dy[1]; pts[i].far = f; q[0] = Math.max(dx[0], Math.min(dx[1], q[0])); q[1] = Math.max(dy[0], Math.min(dy[1], q[1])); });
      const xs = d3.scaleLinear().domain(dx).range([pad, W-pad]);
      const ys = d3.scaleLinear().domain(dy).range([H-pad, pad]);
      const svg = d3.select('#mapSvg'); svg.selectAll('*').remove();
      const ax = (i, sign) => axes[i].map((w,k)=>[w*sign,k]).sort((p,q)=>q[0]-p[0]).slice(0,2).map(x=>CATS[CAT_IDS[x[1]]]).join('·');
      svg.append('line').attr('x1',pad).attr('x2',W-pad).attr('y1',H/2).attr('y2',H/2).attr('stroke','var(--line)');
      svg.append('line').attr('y1',pad-10).attr('y2',H-pad+10).attr('x1',W/2).attr('x2',W/2).attr('stroke','var(--line)');
      svg.append('text').attr('class','axis').attr('x',W-pad).attr('y',H/2-8).attr('text-anchor','end').text(`${ax(0,1)} 쪽 →`);
      svg.append('text').attr('class','axis').attr('x',pad).attr('y',H/2-8).text(`← ${ax(0,-1)} 쪽`);
      svg.append('text').attr('class','axis').attr('x',W/2+8).attr('y',pad-14).text(`↑ ${ax(1,1)} 쪽`);
      svg.append('text').attr('class','axis').attr('x',W/2+8).attr('y',H-pad+24).text(`↓ ${ax(1,-1)} 쪽`);
      const meI = pts.length-1, hiI = pts.findIndex(p=>p.hi);
      if (hiI >= 0) svg.append('line').attr('x1',xs(proj[meI][0])).attr('y1',ys(proj[meI][1])).attr('x2',xs(proj[meI][0])).attr('y2',ys(proj[meI][1]))
        .attr('stroke','var(--series-3)').attr('stroke-width',1.5).attr('stroke-dasharray','5 4')
        .transition().duration(700).attr('x2',xs(proj[hiI][0])).attr('y2',ys(proj[hiI][1]));
      const order = d => ({persona:0, trend:1, friend:2, me:3})[d.kind];
      const G = svg.append('g').selectAll('g').data(pts.map((p,i)=>({...p, x:xs(proj[i][0]), y:ys(proj[i][1])})).sort((p,q)=>order(p)-order(q))).join('g')
        .attr('transform', d=>`translate(${d.x},${d.y})`)
        .attr('data-tip', d => d.kind==='persona' ? `${d.name} 고정관념 피드 · 상위: ${top3(d.v)}` : `${d.name} · 상위: ${top3(d.v)}`);
      G.append('circle').attr('r', 12).attr('fill','transparent');   // 마우스 영역을 넓게
      G.append('circle').attr('r', d => ({persona:5, trend:7, friend:6, me:9})[d.kind] + (d.hi?2:0))
        .attr('fill', d => ({persona:'var(--text-3)', trend:'var(--series-2)', friend:'var(--series-1)', me:'var(--accent)'})[d.kind])
        .attr('stroke', d => d.hi ? 'var(--series-3)' : 'var(--surface)').attr('stroke-width', d => d.hi?3:2);
      G.filter(d=>d.far).append('circle').attr('r', 15).attr('fill','none').attr('stroke','var(--text-3)').attr('stroke-dasharray','3 3');
      G.append('text').attr('class','pt-label').attr('x', d=>d.far?18:10).attr('y', 4).text(d => d.name + (d.far?' (지도 밖, 아주 멀리)':''))
        .style('font-weight', d => d.kind==='me'||d.hi ? 700 : 400).style('fill', d => d.kind==='me' ? 'var(--text)' : null);
    }
  };
  const top3 = v => v.map((x,i)=>[x,i]).sort((a,b)=>b[0]-a[0]).slice(0,3).map(([x,i])=>`${CATS[CAT_IDS[i]]} ${pct(x)}%`).join(', ');
  // 주성분 분석 2축 (공분산 행렬의 고유벡터를 거듭제곱법으로)
  function pca2(X, all){
    const n = X.length, d = X[0].length, mean = Array(d).fill(0);
    X.forEach(r => r.forEach((x,j)=>mean[j]+=x/n));
    const Z = X.map(r => r.map((x,j)=>x-mean[j]));
    const Zall = (all||X).map(r => r.map((x,j)=>x-mean[j]));
    const cov = Array.from({length:d}, (_,i) => Array.from({length:d}, (_,j) => Z.reduce((s,r)=>s+r[i]*r[j],0)/Math.max(n-1,1)));
    const axes = [];
    for (let k=0;k<2;k++){
      let v = Array.from({length:d}, (_,i)=> Math.sin(i*1.7+k+1));
      for (let it=0; it<200; it++){
        const w = cov.map(row => row.reduce((s,x,j)=>s+x*v[j],0));
        axes.forEach(a => { const dot = w.reduce((s,x,j)=>s+x*a[j],0); for (let j=0;j<d;j++) w[j]-=dot*a[j]; });
        const nn = Math.hypot(...w) || 1; v = w.map(x=>x/nn);
      }
      axes.push(v);
    }
    return {axes, proj: Zall.map(r => axes.map(a => r.reduce((s,x,j)=>s+x*a[j],0)))};
  }
  // 결과 코드: EBT1.<base64(JSON)>
  function encode(A, prof){
    const o = {m:prof.mbti||'', a:prof.age||'', g:prof.gender||'', d:shares(A).map(x=>+x.toFixed(3))};
    return 'EBT1.' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  }
  function decode(x){
    try {
      const o = typeof x === 'string' ? JSON.parse(decodeURIComponent(escape(atob(x.trim().replace(/^EBT1\./,''))))) : x;
      if (!o || !Array.isArray(o.d) || o.d.length !== 15) return null;
      return {name:o.name||'', m:o.m||'', a:o.a||'', g:o.g||'', d:o.d.map(Number)};
    } catch { return null; }
  }
  $('btnCopyCode').onclick = async () => {
    const code = encode(S.A, {mbti:$('sMbti').value, age:$('sAge').value, gender:$('sGender').value});
    try { await navigator.clipboard.writeText(code); $('codeMsg').textContent = '복사했습니다. 친구에게 보내거나, 모아서 data/friends.json에 넣으면 모두의 지도에 나옵니다.'; }
    catch { $('inCode').value = code; $('codeMsg').textContent = '자동 복사가 안 돼서 입력칸에 넣어 두었습니다. 직접 복사해 주세요.'; }
  };
  $('btnAddCode').onclick = () => {
    const f = decode($('inCode').value);
    if (!f){ $('codeMsg').textContent = '올바른 결과 코드가 아닙니다. EBT1. 로 시작하는 코드를 붙여넣어 주세요.'; return; }
    const saved = (() => { try { return JSON.parse(store.get('friends')||'[]'); } catch { return []; } })();
    f.name = `친구 ${Others.friends.length+1}`; saved.push(f); store.set('friends', JSON.stringify(saved));
    Others.friends.push(f); $('inCode').value = ''; $('codeMsg').textContent = `${f.name}를 지도에 추가했습니다. (이 브라우저에만 저장)`;
    Others.map();
  };

  /* ───────── 6. 복원: 추구미 경로 ───────── */
  const Restore = {
    pick: '',
    render(){
      $('aspi').innerHTML = ASPIRATIONS.map(a => `<button aria-pressed="${a===this.pick}">${esc(a)}</button>`).join('');
      $('aspi').onclick = e => { const b = e.target.closest('button'); if (!b) return; this.pick = b.textContent; $('inAspi').value = ''; this.render(); };
      $('btnAspi').onclick = () => this.make(($('inAspi').value.trim() || this.pick));
      const last = S.restore && Object.keys(S.restore).pop();
      if (last) this.draw(last, S.restore[last]); else $('restoreOut').innerHTML = '';
    },
    async make(asp){
      if (!asp){ $('restoreOut').innerHTML = '<p class="small">위에서 추구미를 고르거나 직접 써 주세요.</p>'; return; }
      $('btnAspi').disabled = true;
      $('restoreOut').innerHTML = `<p class="loading"><i></i>'${esc(asp)}'의 피드로 가는 길을 찾는 중…</p>`;
      try {
        const A = S.A;
        const cur = CAT_IDS.map(id => `${id}=${CATS[id]} ${pct((A.catCount[id]||0)/A.n)}%`).join(', ');
        const r = await gemini([{text:`한 사용자의 유튜브 알고리즘을 그가 원하는 모습(추구미)에 맞게 다시 짓는 계획을 세워라.
[현재 피드 카테고리 비중] ${cur}
[자주 나온 채널] ${(A.topChannels||[]).map(c=>c.name).join(', ')}
[관심 키워드] ${(A.keywords||[]).slice(0,15).map(k=>k.w).join(', ')}
[추구미] ${asp}

JSON만 출력:
{"summary":"현재 피드에서 추구미 피드로 가려면 무엇이 달라져야 하는지 두 문장",
 "target":{"카테고리ID":목표 비중} 위 15개 카테고리 ID 모두, 합이 1, 추구미에 맞는 현실적인 분포 (기존 취미를 0으로 만들지 말 것),
 "routine":[{"day":1,"title":"2~5단어","todo":"그날 할 구체적인 행동 한 문장: 어떤 검색어를 치고, 무엇을 구독하고, 무엇에 '관심 없음'을 누를지"}] 정확히 7개,
 "channels":["추구미와 관련된 실제 한국 유튜브 채널명"] 4개, 확실하지 않으면 줄일 것,
 "searches":["유튜브 검색어 2~4단어"] 4개,
 "hashtags":["#해시태그"] 8개, 인스타그램·유튜브 쇼츠 공용,
 "influencers":["이 분야로 알려진 실제 크리에이터 이름"] 3개, 확실하지 않으면 빈 배열,
 "lessOf":["지금 피드에서 줄이면 좋을 것 (위 키워드 중)"] 3~4개}`}]);
        const tgt = CAT_IDS.map(id => Math.max(0, +r.target?.[id] || +r.target?.[String(id)] || 0));
        const ts = tgt.reduce((a,b)=>a+b,0) || 1;
        const res = {summary:r.summary||'', target:tgt.map(x=>x/ts), routine:(r.routine||[]).slice(0,7), searches:(r.searches||[]).slice(0,4),
          hashtags:(r.hashtags||[]).slice(0,10), influencers:(r.influencers||[]).slice(0,3), lessOf:(r.lessOf||[]).slice(0,4), channels:[], videos:[]};
        // 실제 채널과 영상 붙이기 (검색 약 6회)
        const names = (r.channels||[]).slice(0,4);
        const chs = await Promise.all(names.map(q => ytTry('search', {part:'snippet', type:'channel', q, maxResults:1})));
        res.channels = chs.map((s,i) => { const it = s.items?.[0]; return it ? {id:it.id.channelId, title:it.snippet.channelTitle||it.snippet.title, thumb:it.snippet.thumbnails?.default?.url, desc:(it.snippet.description||'').slice(0,80), asked:names[i]} : null; }).filter(Boolean);
        const vs = await Promise.all(res.searches.slice(0,2).map(q => ytTry('search', {part:'snippet', type:'video', q, maxResults:8, videoDuration:'medium', regionCode:'KR', relevanceLanguage:'ko', safeSearch:'moderate'})));
        const vids = vs.flatMap(s => (s.items||[]).map(i=>i.id?.videoId)).filter(Boolean);
        if (vids.length){ const V = await videoDetails([...new Set(vids)]); res.videos = Object.values(V).filter(v => !v.short).slice(0,8); }
        S.restore = S.restore || {}; S.restore[asp] = res; save();
        this.draw(asp, res);
      } catch(e){ console.error(e); $('restoreOut').innerHTML = `<div class="error">${esc(e.message||String(e))}</div>`; }
      finally { $('btnAspi').disabled = false; }
    },
    draw(asp, R){
      const cur = shares(S.A);
      $('restoreOut').innerHTML = `
        <div class="panels">
          <div class="panel wide">
            <h3>'${esc(asp)}'의 피드로 가는 7일</h3>
            <p class="desc">${esc(R.summary)}</p>
            <div class="daybar"><input type="range" id="dayR" min="0" max="7" step="1" value="0" aria-label="루틴 진행 일수"><output id="dayO">0일차</output></div>
            <div class="legend"><span><i style="background:var(--accent)"></i>루틴을 따른 내 피드 (예상)</span><span><i style="border:1.5px solid var(--text-2)"></i>추구미 피드 목표</span></div>
            <div class="bars" id="restBars"></div>
            <ol class="routine" id="routine" style="margin-top:20px">${R.routine.map(d=>`<li data-d="${d.day}"><b>${d.day}일차 · ${esc(d.title)}</b>${esc(d.todo)}</li>`).join('')}</ol>
          </div>
          <div class="panel">
            <h3>검색해 볼 말</h3>
            <div class="tagcloud">${R.searches.map(q=>`<a href="https://www.youtube.com/results?search_query=${encodeURIComponent(q)}" target="_blank" rel="noopener"><span>🔍 ${esc(q)}</span></a>`).join('')}</div>
            <h3 style="margin-top:18px">해시태그</h3>
            <div class="tagcloud">${R.hashtags.map(h=>`<span>${esc(h.startsWith('#')?h:'#'+h)}</span>`).join('')}</div>
            <h3 style="margin-top:18px">줄여 볼 것</h3>
            <div class="tagcloud">${R.lessOf.map(h=>`<span class="stop">${esc(h)}</span>`).join('')}</div>
            ${R.influencers.length?`<h3 style="margin-top:18px">참고할 크리에이터</h3><div class="tagcloud">${R.influencers.map(h=>`<span>${esc(h)}</span>`).join('')}</div><p class="small">AI가 추천한 이름이라 실제 계정인지 확인해 보세요.</p>`:''}
          </div>
          <div class="panel">
            <h3>구독해 볼 채널</h3>
            ${R.channels.length ? `<div class="chcards" style="grid-template-columns:1fr">${R.channels.map(c=>`<a class="chcard" href="https://www.youtube.com/channel/${encodeURIComponent(c.id)}" target="_blank" rel="noopener"><img src="${esc(c.thumb||'')}" alt=""><div><b>${esc(c.title)}</b><span>${esc(c.desc||'')}</span></div></a>`).join('')}</div>` : '<p class="small">채널을 찾지 못했습니다. 위 검색어로 직접 찾아보세요.</p>'}
          </div>
          ${R.videos.length?`<div class="panel wide"><h3>오늘 첫 영상으로</h3><div class="grid" style="margin-top:12px">${R.videos.map(v=>`<a class="card" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener"><div class="thumb"><img loading="lazy" src="${esc(v.thumb)}" alt="">${v.dur?`<span class="dur">${esc(v.dur)}</span>`:''}</div><div class="meta"><h3 class="title">${esc(v.title)}</h3><div class="sub">${esc(v.channel)} · 조회수 ${views(v.views)}</div></div></a>`).join('')}</div></div>`:''}
        </div>`;
      const order = CAT_IDS.map((_,i)=>i).sort((i,j)=>(R.target[j]-R.target[i])||(cur[j]-cur[i]));
      const m = Math.max(...R.target, ...cur, 0.01);
      $('restBars').innerHTML = order.map(i => `<div class="row"><span class="name">${esc(CATS[CAT_IDS[i]])}</span><div class="pair" style="position:relative">
        <div class="bar now" data-i="${i}" style="height:10px;background:var(--accent);transition:width .5s"></div>
        <div class="bar" style="position:absolute;left:0;top:1px;height:10px;width:${R.target[i]/m*100}%;background:transparent;border:1.5px solid var(--text-2);box-sizing:border-box" data-tip="${esc(CATS[CAT_IDS[i]])} · 지금 ${pct(cur[i])}% → 목표 ${pct(R.target[i])}%"></div></div></div>`).join('');
      const set = d => {
        const t = d/7;
        document.querySelectorAll('#restBars .bar.now').forEach(b => { const i = +b.dataset.i; b.style.width = ((cur[i]*(1-t) + R.target[i]*t)/m*100) + '%'; });
        document.querySelectorAll('#routine li').forEach(li => li.classList.toggle('on', +li.dataset.d <= d));
        $('dayO').textContent = d ? `${d}일차` : '오늘';
      };
      $('dayR').oninput = e => set(+e.target.value);
      set(0);
      // 스크롤해서 보이면 0→7일 자동 재생 한 번
      const io = new IntersectionObserver(es => { if (es[0].isIntersecting){ io.disconnect(); let d = 0; const t = setInterval(() => { d++; $('dayR').value = d; set(d); if (d>=7) clearInterval(t); }, 450); } }, {threshold:.4});
      io.observe($('restBars'));
    }
  };

  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!S) return; drawCloud(); Bubble.resize(); Others.map(); }, 200); });

  return {
    render(state){
      S = state;
      renderReport();
      Bubble.render();
      Others.render();
      Restore.render();
    }
  };
})();
