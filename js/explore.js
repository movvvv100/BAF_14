'use strict';
/* ═════════════════════════════════════════════════════════════
   탐험: 반대 영상을 볼 때마다 유니버스·편향 지수·화면 색이 함께 반응
   - 알고리즘 유니버스 (4단계)
   - 알고리즘 빙산
   - 관점의 스펙트럼 + 다리 놓기
   ═════════════════════════════════════════════════════════════ */
const Explore = (() => {
  let S = null, dirtyExplore = false, dirtyRecap = false;
  const W_EXPLORE = 3;                  // 탐험한 영상 1개 = 피드 영상 3개만큼의 무게
                                        // 왜 3: 샘플 피드(21개, 지수 35)에 새 카테고리 영상 1개를 넣으면 1배 32, 2~5배 30, 10배 33.
                                        //        1배는 변화가 안 보이고 10배는 그 카테고리로 다시 쏠림 → 결과가 같은 2~5배의 가운데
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
    if (!S || !v?.id) return;
    const prev = explored().find(x => x.id === v.id);
    if (prev){
      if (v.via === 'plant' && prev.via !== 'plant'){
        prev.via = 'plant';
        if (v.sec) prev.sec = v.sec;
        save(); updateAll(v.id);
      }
      return;
    }
    S.explored = explored().concat([{id:v.id, cat:catOf(v.cat), kind:v.kind||'', title:v.title||'', via:v.via||'plant', ...(v.sec ? {sec:v.sec} : {}), at:Date.now()}]);
    save();
    updateAll(v.id);
  }
  function updateAll(newId){
    Gauge.update(); Tint.update();
    if (!dirtyRecap) Spectrum.update();
    if (!dirtyExplore){ Universe.onExplore(newId); Iceberg.mark(); Article.mark(); }
    dispatchEvent(new Event('ebutuoy:explore'));
  }
  // 비교 기준(한국 인기 영상) 대비 내 비중의 배수 — 유니버스 거리와 표지 제목이 같이 씀
  // zero(id): 인기 영상에 그 분야가 0개 → 배수가 +1 보정값에서 나오므로 숫자로 말하지 않는다
  function baseOf(A){
    const tr = A.trend && Object.values(A.trend).some(v => +v > 0) ? A.trend : null, tn = tr ? Object.values(tr).reduce((a,b)=>a+b,0) : 0, K = CAT_IDS.length;   // 인기 영상이 비어 있으면 '고르게 볼 때'와 비교
    // 인기 영상에 있는 카테고리는 보정 없이 실제 비중으로 나눈다(화면에 적힌 두 %로 나눈 값과 같게). 0개인 카테고리만 +1 보정값으로 자리만 잡고 숫자로는 말하지 않는다
    return {fn: id => tr ? (tr[id] > 0 ? tr[id] / tn : 1 / (tn + K)) : 1/K, zero: id => !!tr && !tr[id], name: tr ? '한국 인기 영상' : '모든 카테고리가 고르게 나올 때', short: tr ? '인기 영상' : '고른 분포', n: tn};
  }

  /* ───────── 탐사 기록(기사) 모드: 표지 · 진행 막대 · 마무리 ───────── */
  const Article = {
    render(){
      const A = S.A, n = A.n || 1, B = baseOf(A);
      // 화면에 보이는 장만 (다른 사람 보고서를 볼 때만 나오는 '나와 비교' 장은 숨겨져 있으면 뺀다)
      const secs = [...document.querySelectorAll('#article .sec')].filter(sec => sec.id !== 's-compare' || S.viewing);
      const rows = CAT_IDS.map(id => { const s = (A.catCount[id]||0)/n; return {id, s, k: s / B.fn(id), zero: B.zero(id)}; });
      const top = [...rows].sort((a,b) => b.s - a.s)[0];
      // 배수는 평균에도 있는 분야끼리만 비교 (평균에 0개인 분야는 배수가 보정값이라 제외)
      const big = rows.filter(r => r.s >= .05 && !r.zero).sort((a,b) => b.k - a.k)[0] || top;
      this.blind = rows.filter(r => !r.s).map(r => CATS[r.id]);
      const d = new Date(), date = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`;
      const who = S.viewing ? `${esc(S.viewing.label)}의` : '당신의';
      // 가장 많은 카테고리가 인기 영상에는 하나도 없으면, 배수보다 이 사실을 제목으로 (리캡 '제일 많이 나온 카테고리' 카드와 같은 카테고리)
      const topZero = top.zero && top.s >= .1;
      const title = topZero
        ? `${S.viewing ? who : '내'} 피드의 ${pct(top.s)}%는 <span class="rc-cat" style="--c:${CAT_COLOR[top.id]};--cn:${CAT_NEON[top.id]}">${esc(CATS[top.id])}</span>,<br>인기 영상에는 하나도 없어요`
        : big.k >= 1.3 && !big.zero
        ? `${who} 알고리즘은<br><span class="rc-cat" style="--c:${CAT_COLOR[big.id]};--cn:${CAT_NEON[big.id]}">${esc(CATS[big.id])}</span> 쪽으로 ${big.k.toFixed(1)}배 기울어 있어요`
        : `${S.viewing ? who : '내'} 피드의 ${pct(top.s)}%는<br><span class="rc-cat" style="--c:${CAT_COLOR[top.id]};--cn:${CAT_NEON[top.id]}">${esc(CATS[top.id])}</span>예요`;
      this.big = big;
      // 표지 숫자를 01장 그림으로 잇는 한 줄 (표지 제목이 '몇 배'일 때만)
      const br = $('uniBridge'); if (br) br.innerHTML = !topZero && big.k >= 1.3 && !big.zero ? `표지의 <b>${esc(CATS[big.id])} ${big.k.toFixed(1)}배</b>는 '${esc(B.short)}만큼(1배)' 고리보다 안쪽에 있어요. ` : '';
      $('artCover').innerHTML = `
        <div class="kick">탐사 기록 · ${date} · 영상 ${A.n}개 분석${S.viewing ? ` · ${esc(S.viewing.label)}` : ''}</div>
        <h1>${title}</h1>
        <p class="dek">홈 피드 영상 ${A.n}개를 읽고 ${B.name}${B.n ? ` ${B.n}개` : ''}와 비교했어요.</p>
        <div class="art-stats">
          <div><small>편향 지수</small><b id="artBias"></b><span id="artBiasSub"></span></div>
          ${big.zero ? `<div><small>가장 많은 카테고리</small><b>${esc(CATS[top.id])} ${pct(top.s)}%</b><span>내 피드 ${A.n}개 중 ${A.catCount[top.id]}개</span></div>`
            : `<div><small>${esc(B.short)}보다 가장 많이 나온 카테고리</small><b>${esc(CATS[big.id])}</b><span>${big.k >= 1 ? `내 피드 ${pct(big.s)}% · ${esc(B.short)} ${pct(B.fn(big.id))}% → ${big.k.toFixed(1)}배` : `${esc(B.short)}과 비슷하게 나옴`}</span></div>`}
          <div><small>한 번도 안 나온 카테고리</small><b>${this.blind.length}개</b><span>${this.blind.length ? esc(this.blind.slice(0,3).join(' · ')) + (this.blind.length > 3 ? ` 외 ${this.blind.length - 3}개` : '') : '모든 카테고리가 한 번은 나옴'}</span></div>
        </div>`;
      // 진행 막대: 기사 안 챕터들
      const sub = {'s-universe':'내 피드의 태양계','s-voyage':'나 행성에서 올려다보기','s-iceberg':'알고리즘 아래로 잠수','s-atlas':'수천 개 영상 속 내 자리','s-report':'키워드와 채널','s-spectrum':'관점의 분포','s-others':'나와 비슷한 피드','s-restore':'목표 피드까지 7일','s-compare':'이 사람과 내 알고리즘'};
      $('artRail').innerHTML = `<div class="rail-g"><small>편향 지수</small><b id="railBias"></b><em id="railDelta"></em><div class="bar"><i id="railBar"></i></div></div>
        <ol class="rail-ch">${secs.map((sec, i) => `<li><a href="#${sec.id}" data-id="${sec.id}"><i></i><span>${String(i+1).padStart(2,'0')} ${esc((sec.querySelector('.eyebrow')?.textContent || '').split('·').pop().trim())}<small>${sub[sec.id] || ''}</small></span></a></li>`).join('')}</ol>`;
      $('artEnd').innerHTML = `<div class="kick">탐사 끝</div><p>탐사를 마쳤어요. 지금 편향 지수 <b id="endBias"></b></p>
        <a href="#article">↑ 표지로 돌아가기</a><a class="pri" href="#s-others">친구에게 내 코드 보내기</a>`;
      this.mark(); this.onScroll();
    },
    mark(){
      if (!S || !$('artBias')) return;
      const b = bias(), b0 = bias(false), cnt = explored().length;
      $('artBias').textContent = b0 === b ? `${b}` : `${b0} → ${b}`;
      $('artBiasSub').textContent = !cnt ? '처음 보는 카테고리를 열면 내려가요'
        : b < b0 ? `영상 ${cnt}개 체험으로 ${b0 - b} 낮아짐`
        : b > b0 ? `영상 ${cnt}개 체험으로 ${b - b0} 높아짐`
        : `영상 ${cnt}개 체험 · 지수 변동 없음`;
      $('railBias').textContent = b;
      $('railDelta').textContent = b < b0 ? `▼ ${b0 - b}` : b > b0 ? `▲ ${b - b0}` : '';
      $('railBar').style.width = Math.max(2, b) + '%'; $('endBias').textContent = b;
    },
    onScroll(){
      const art = $('article'); if (!art || !S) return;
      const r = art.getBoundingClientRect(), on = r.top < innerHeight * .45 && r.bottom > innerHeight * .3;
      document.body.classList.toggle('in-article', on);
      const dz = art.querySelector('.deep-zone')?.getBoundingClientRect();
      document.body.classList.toggle('deep', !!dz && dz.top < 260 && dz.bottom > 360);
      if (!on) return;
      const links = [...$('artRail').querySelectorAll('a')];
      let cur = -1;
      links.forEach((a, i) => { const el = $(a.dataset.id); if (el && el.getBoundingClientRect().top < innerHeight * .4) cur = i; });
      links.forEach((a, i) => { a.classList.toggle('now', i === cur); a.classList.toggle('done', i < cur); });
    }
  };

  /* ───────── 편향 지수 게이지 (화면 오른쪽에 떠 있음) ───────── */
  const Gauge = {
    depth: null,
    update(){
      const b = bias(), b0 = bias(false), n = explored().length;
      $('gauge').classList.remove('hidden');
      $('gNum').textContent = b;
      $('gFill').style.height = b + '%'; $('gFill').style.setProperty('--w', b + '%');
      $('gFill').style.background = 'var(--accent)';   // 색은 한 가지(값에 따라 색을 바꾸면 범례 없는 색 단계가 생김)
      $('gMark').style.left = b0 + '%';
      $('gMark').title = `처음 ${b0}`;
      $('gSub').textContent = this.depth != null ? `수심 ${this.depth.toLocaleString()}m` : n ? `처음 ${b0} → 지금 ${b} · 체험 ${n}개` : '처음 보는 카테고리 영상으로 낮춰 보세요';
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
  const NEON = CAT_NEON;   // 카테고리 색은 js/data.js 한 곳에서
  const PLANET = id => `assets/planets/p${id}.webp`;   // 그림 한 장 = 몸통 지름의 1.5배 (고리 포함)

  /* ───────── 4. 알고리즘 유니버스 ───────── */
  const Universe = {
    timer: null, angle: 0, paused: false, stars: [], g: null, R: 0,
    render(){
      const box = $('uniBox'), W = box.clientWidth || 900, H = box.clientHeight || 620;
      const svg = d3.select('#uniSvg').attr('viewBox', `0 0 ${W} ${H}`); svg.selectAll('*').remove();
      this.timer?.stop();
      const cx = W/2, cy = H/2, R = Math.min(W, H)/2 - 24; this.R = R; this.W = W;
      const defs = svg.append('defs');
      const glow = defs.append('filter').attr('id','glow').attr('x','-80%').attr('y','-80%').attr('width','260%').attr('height','260%');
      glow.append('feGaussianBlur').attr('stdDeviation', 6).attr('result','b');
      const fm = glow.append('feMerge'); fm.append('feMergeNode').attr('in','b'); fm.append('feMergeNode').attr('in','SourceGraphic');
      const sun = defs.append('radialGradient').attr('id','sun');
      sun.append('stop').attr('offset','0%').attr('stop-color','#ffffff');
      sun.append('stop').attr('offset','45%').attr('stop-color','#b8f5c3');
      sun.append('stop').attr('offset','100%').attr('stop-color','#2fb344');

      // ── 천체 투영도 배경 (돌지 않음): 은하수 · 격자 · 별자리 · 눈금 · 모서리
      const rnd = d3.randomLcg(7), gauss = d3.randomNormal.source(d3.randomLcg(9))(0, 1);
      const mw = defs.append('filter').attr('id','mw').attr('x','-50%').attr('y','-50%').attr('width','200%').attr('height','200%');
      mw.append('feGaussianBlur').attr('stdDeviation', Math.max(W,H)*.03);
      const tilt = -24, band = svg.append('g').attr('transform', `translate(${cx},${cy}) rotate(${tilt})`);
      // 노란 은하수: 넓은 금빛 띠 + 밝은 중심 + 어두운 먼지 띠 + 별 가루
      const mw2 = defs.append('filter').attr('id','mw2').attr('x','-50%').attr('y','-50%').attr('width','200%').attr('height','200%');
      mw2.append('feGaussianBlur').attr('stdDeviation', Math.max(W,H)*.012);
      const mw3 = defs.append('filter').attr('id','mw3').attr('x','-50%').attr('y','-50%').attr('width','200%').attr('height','200%');
      mw3.append('feGaussianBlur').attr('stdDeviation', 5);
      band.append('ellipse').attr('rx', W*.8).attr('ry', H*.17).attr('fill','#3d4f8a').attr('opacity',.14).attr('filter','url(#mw)');
      band.append('ellipse').attr('rx', W*.7).attr('ry', H*.10).attr('fill','#c98a3c').attr('opacity',.26).attr('filter','url(#mw)');
      band.append('ellipse').attr('cx', -W*.04).attr('rx', W*.42).attr('ry', H*.055).attr('fill','#f2c46e').attr('opacity',.32).attr('filter','url(#mw)');
      band.append('ellipse').attr('cx', -W*.06).attr('rx', W*.16).attr('ry', H*.035).attr('fill','#ffeec4').attr('opacity',.38).attr('filter','url(#mw2)');
      // 구름처럼 뭉친 빛
      const r3 = d3.randomLcg(21);
      band.append('g').selectAll('ellipse').data(d3.range(16)).join('ellipse')
        .attr('cx', () => (r3()-.5)*W*1.2).attr('cy', () => (r3()-.5)*H*.12)
        .attr('rx', () => 30 + r3()*80).attr('ry', () => 10 + r3()*22)
        .attr('fill', (d,i) => i%3 ? '#ffd27a' : '#ff9e6b').attr('opacity', () => .06 + r3()*.1).attr('filter','url(#mw2)');
      // 어두운 먼지 띠
      band.append('path').attr('d', `M${-W*.62} ${H*.01} C${-W*.3} ${-H*.025} ${-W*.05} ${H*.03} ${W*.2} ${H*.005} S${W*.5} ${-H*.02} ${W*.68} ${H*.012}`)
        .attr('fill','none').attr('stroke','#04060d').attr('stroke-width', H*.022).attr('stroke-opacity',.55).attr('filter','url(#mw3)');
      band.append('path').attr('d', `M${-W*.35} ${H*.04} C${-W*.15} ${H*.055} ${W*.05} ${H*.035} ${W*.3} ${H*.05}`)
        .attr('fill','none').attr('stroke','#04060d').attr('stroke-width', H*.012).attr('stroke-opacity',.45).attr('filter','url(#mw3)');
      // 별 가루 (띠 가운데로 갈수록 빽빽하게)
      const DUST = ['#fff6df','#ffe2a3','#ffd27a','#e8eeff'];
      band.append('g').selectAll('circle').data(d3.range(1100)).join('circle')
        .attr('cx', () => (rnd()-.5)*W*1.5).attr('cy', () => gauss()*H*.055).attr('r', () => rnd() < .93 ? rnd()*.8 + .25 : rnd()*1.2 + .9)
        .attr('fill', () => DUST[Math.floor(rnd()*4)]).style('opacity', () => .2 + rnd()*.65);
      svg.append('g').selectAll('circle').data(d3.range(140)).join('circle')
        .attr('cx', () => rnd()*W).attr('cy', () => rnd()*H).attr('r', () => rnd()*1.1 + .2)
        .attr('fill','#fff').attr('class', (d,i) => i%4 ? 'tw' : 'tw slow').style('opacity', () => .15 + rnd()*.5);
      const GOLD = '#d9b46a', step = Math.max(40, Math.round(Math.min(W, H)/14));
      const grid = svg.append('g').attr('stroke', GOLD).attr('stroke-opacity', .14);
      for (let x = cx % step; x < W; x += step) grid.append('line').attr('x1', x).attr('x2', x).attr('y1', 0).attr('y2', H);
      for (let y = cy % step; y < H; y += step) grid.append('line').attr('y1', y).attr('y2', y).attr('x1', 0).attr('x2', W);
      svg.append('g').attr('stroke', GOLD).attr('stroke-opacity', .3)
        .call(g => { g.append('line').attr('x1',0).attr('x2',W).attr('y1',cy).attr('y2',cy); g.append('line').attr('y1',0).attr('y2',H).attr('x1',cx).attr('x2',cx); });
      // 별자리 (장식): 바깥 고리 너머에 금빛 선으로
      const cons = svg.append('g').attr('class','cons'); this.cons = cons;
      for (let k = 0, made = 0; k < 80 && made < 13; k++){
        let x = 20 + rnd()*(W-40), y = 20 + rnd()*(H-40);
        if (Math.hypot(x-cx, y-cy) < R*.9 || (x > W-240 && y < 190) || (x < 380 && y < 90)) continue;
        made++;
        const pts = [[x,y]];
        for (let j = 0, n = 3 + Math.floor(rnd()*4); j < n; j++){
          x = Math.max(12, Math.min(W-12, x + (rnd()-.5)*110)); y = Math.max(12, Math.min(H-12, y + (rnd()-.5)*80)); pts.push([x,y]);
        }
        cons.append('path').attr('d', d3.line()(pts)).attr('fill','none').attr('stroke', GOLD).attr('stroke-opacity', .5).attr('stroke-width', .9);
        pts.forEach(([px,py], j) => {
          const big = j === 0 || rnd() > .7;
          cons.append('circle').attr('cx', px).attr('cy', py).attr('r', big ? 2.4 : 1.6).attr('fill', '#ffe2a3').attr('filter', big ? 'url(#glow)' : null);
          if (big) cons.append('path').attr('transform', `translate(${px},${py})`).attr('d', 'M0 -7 L1 -1 L7 0 L1 1 L0 7 L-1 1 L-7 0 L-1 -1Z').attr('fill','#fff3d1').attr('opacity', .8);
        });
      }
      // 바깥 눈금 고리 (다이얼)
      const dial = svg.append('g').attr('transform', `translate(${cx},${cy})`).attr('stroke', GOLD); this.dial = dial;
      dial.append('circle').attr('r', R*.99).attr('fill','none').attr('stroke-opacity', .45);
      dial.append('circle').attr('r', R*.93).attr('fill','none').attr('stroke-opacity', .2).attr('stroke-dasharray','2 6');
      for (let d = 0; d < 360; d += 5){
        const t = d*Math.PI/180, L = d % 30 ? 5 : 11;
        dial.append('line').attr('x1', R*.99*Math.cos(t)).attr('y1', R*.99*Math.sin(t)).attr('x2', (R*.99-L)*Math.cos(t)).attr('y2', (R*.99-L)*Math.sin(t)).attr('stroke-opacity', d % 30 ? .35 : .7);
      }
      // 모서리 괄호
      const br = 34, m = 12, cg = svg.append('g').attr('fill','none').attr('stroke','#9fc6ff').attr('stroke-opacity', .45).attr('stroke-width', 1.5);
      [[m,m,1,1],[W-m,m,-1,1],[m,H-m,1,-1],[W-m,H-m,-1,-1]].forEach(([x,y,sx,sy]) => cg.append('path').attr('d', `M${x} ${y+sy*br} V${y} H${x+sx*br}`));

      const sys = svg.append('g').attr('transform', `translate(${cx},${cy})`);
      this.angle = this.angle || 0; this.g = sys.append('g').attr('transform', `rotate(${this.angle})`);   // 다시 그릴 때도 공전 각도를 이어받아야 한 줄 배치가 뒤집히지 않음
      $('uniLegend')?.remove();
      const A = S.A, n = A.n || 1, share = id => (A.catCount[id]||0)/n;
      const mx = Math.max(...CAT_IDS.map(share), .01);
      const me = Math.max(28, Math.min(R*.11, 46));
      const Rin = Math.max(R*0.3, me*1.6 + 40), Rmax = R*0.68, Rout = R*0.76;
      // 거리 = 인기 영상보다 몇 배 많이 나오나(로그 눈금). 기준은 한국 인기 영상의 카테고리 비중, 없으면 고르게 1/15
      const BS = baseOf(A), base = BS.fn;
      const SPAN = 2;   // 2의 2제곱 = 4배 이상이면 가장 안쪽, 1/4 이하면 가장 바깥
      const rOf = L => Rin + (Rmax - Rin) * (SPAN - Math.max(-SPAN, Math.min(SPAN, L))) / (2*SPAN);
      this.baseName = BS.name; this.baseShort = BS.short; this.baseN = BS.n;
      // 각도 = 내 피드 비중 순위: 1위부터 시계 방향으로 같은 간격 (같은 비중이면 카테고리 번호 순)
      const RANK = CAT_IDS.slice().sort((a, b) => share(b) - share(a) || CAT_IDS.indexOf(a) - CAT_IDS.indexOf(b));
      const ang = id => RANK.indexOf(id) / RANK.length * 2*Math.PI - Math.PI/4;   // 1위는 1시 반 자리에서 출발 (12시는 거리 눈금 글자 자리)
      const PR = 12 + Math.min(R*.075, 28);   // 가장 큰 행성의 반지름
      const planets = CAT_IDS.map(id => {
        const s = share(id), mine = s > 0, k = s / base(id);
        const r = mine ? rOf(BS.zero(id) ? SPAN : Math.log2(k)) : Rout;   // 인기 영상에 0개인 카테고리는 배수를 셀 수 없으니(무한대) 맨 안쪽 고리에 둔다
        // 행성 넓이 = 내 피드 비중 (반지름 ∝ √비중, 0에서 시작). 한 번도 안 나온 카테고리는 크기 없는 작은 점선 표시
        return {id, s, mine, k, zero: BS.zero(id), a: ang(id), r, size: mine ? Math.max(3, PR*Math.sqrt(s/mx)) : 6};
      });
      // 겹치는 행성은 각도를 조금씩 벌린다 (거리는 그대로)
      for (let it = 0; it < 160; it++){
        let moved = false;
        for (let i = 0; i < planets.length; i++) for (let j = i+1; j < planets.length; j++){
          const p = planets[i], q = planets[j];
          const dx = p.r*Math.cos(p.a) - q.r*Math.cos(q.a), dy = p.r*Math.sin(p.a) - q.r*Math.sin(q.a);
          const need = p.size + q.size + 26, d = Math.hypot(dx, dy);
          if (d >= need) continue;
          let da = Math.atan2(Math.sin(q.a - p.a), Math.cos(q.a - p.a)); if (!da) da = .01;
          const push = Math.min(.08, (need - d) / ((p.r + q.r) / 2) * .5) * Math.sign(da);
          p.a -= push * (q.size/(p.size+q.size)) * 2; q.a += push * (p.size/(p.size+q.size)) * 2; moved = true;
        }
        if (!moved) break;
      }
      this.planets = planets;
      // 궤도
      this.orbits = this.g.append('g');
      this.orbits.selectAll('circle').data(planets.filter(p=>p.mine)).join('circle')
        .attr('r', p => p.r).attr('fill','none').attr('stroke','#d9b46a').attr('stroke-opacity', .32);
      this.outer = this.g.append('g');
      this.outer.append('circle').attr('r', Rout).attr('fill','none').attr('stroke','#d9b46a').attr('stroke-opacity', .4).attr('stroke-dasharray','5 6');
      this.outer.append('circle').attr('r', R*0.82).attr('fill','none').attr('stroke','#d9b46a').attr('stroke-opacity', .14);
      const ref = this.outer.append('g').attr('class','refring');
      ref.append('circle').attr('r', rOf(0)).attr('fill','none').attr('stroke','#ffd27a').attr('stroke-opacity', .55).attr('stroke-width', 1.2).attr('stroke-dasharray','1 5').attr('stroke-linecap','round');
      this.refLabels = sys.append('g').attr('class','reflab');
      // 거리 눈금: 2배마다 같은 간격(로그). 간격이 좁으면(폰) 기준 고리만
      const gapR = (Rmax - Rin) / (2*SPAN);
      // 글자 순서도 화면에 보이는 순서(바깥 → 안쪽)와 같게: 1/4배 이하 · 1/2배 · 1배 · 2배 · 4배 이상 (읽어 주는 순서가 뒤섞이지 않게)
      [[-2,'1/4배 이하'],[-1,'1/2배'],[0, BS.short + '만큼(1배)'],[1,'2배'],[2,'4배 이상']].forEach(([L, t]) => {
        if (L === 0){ this.refLabels.append('text').attr('class','zero').attr('text-anchor','middle').attr('y', -rOf(0) + 4).text(t); return; }
        if (gapR < 15) return;
        ref.append('circle').attr('r', rOf(L)).attr('fill','none').attr('stroke','#ffd27a').attr('stroke-opacity', .22).attr('stroke-dasharray','1 7').attr('stroke-linecap','round');
        this.refLabels.append('text').attr('text-anchor','middle').attr('y', -rOf(L) + 4).text(t);
      });
      this.spokes = this.g.append('g');
      this.spokes.selectAll('line').data(planets.filter(p=>p.mine)).join('line')
        .attr('x1',0).attr('y1',0).attr('x2', p => p.r*Math.cos(p.a)).attr('y2', p => p.r*Math.sin(p.a))
        .attr('stroke','#e8eeff').attr('stroke-opacity', .22);
      // 빛의 길 (탐험한 별까지)
      this.links = this.g.append('g');
      // 반대 영상 별
      const vids = allVideos(), r2 = d3.randomLcg(3);
      this.starG = null;
      this.stars = vids.map(v => {
        const c = catOf(v.cat), a = ang(c) + (r2() - .5) * 1.3;
        const rr = R*0.82 + r2() * R*0.17;
        return {v, c, x: rr*Math.cos(a), y: rr*Math.sin(a)};
      });
      this.starG = this.g.append('g');
      const st = this.starG.selectAll('g').data(this.stars).join('g')
        .attr('class','star').attr('transform', d => `translate(${d.x},${d.y})`)
        .attr('data-tip', d => `${d.v.title} · ${KIND[d.v.kind]||''}${d.v.tag?' · '+d.v.tag:''}`)
        .style('cursor','pointer')
        .on('click', (e, d) => {
          if (typeof Taste !== 'undefined' && d.v?.id){
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) Taste.plant(d.v);
            else Taste.open(d.v, e.currentTarget);
            return;
          }
          window.open('https://www.youtube.com/watch?v='+encodeURIComponent(d.v.id), '_blank', 'noopener');
          add(d.v);
        });
      st.append('circle').attr('r', 9).attr('fill','transparent');
      st.append('circle').attr('class','core').attr('r', 2.2).attr('fill','#a9d8ff');
      st.append('g').attr('class','pin slabel');
      // 행성
      const pg = this.g.append('g').selectAll('g').data(planets).join('g')
        .attr('class','planet').attr('transform', p => `translate(${p.r*Math.cos(p.a)},${p.r*Math.sin(p.a)})`)
        .attr('data-tip', p => p.mine ? `${CATS[p.id]} · 내 피드의 ${pct(p.s)}%` : `${CATS[p.id]} · 한 번도 안 나온 카테고리`);
      // 빛: 행성마다 제 색의 빛무리(뒤) + '나'(가운데 항성) 쪽에서 빛을 받는 낮·밤 음영(앞)
      // 음영은 회전하는 궤도 그룹 안에 두어, 공전해도 늘 '나' 쪽이 밝다
      planets.filter(p => p.mine).forEach(p => {
        const h = defs.append('radialGradient').attr('id', `halo${p.id}`);
        h.append('stop').attr('offset', '0%').attr('stop-color', NEON[p.id]).attr('stop-opacity', .55);
        h.append('stop').attr('offset', '45%').attr('stop-color', NEON[p.id]).attr('stop-opacity', .18);
        h.append('stop').attr('offset', '100%').attr('stop-color', NEON[p.id]).attr('stop-opacity', 0);
        const ux = -Math.cos(p.a), uy = -Math.sin(p.a);   // 행성 → 나 방향
        const sh = defs.append('radialGradient').attr('id', `shade${p.id}`)
          .attr('cx', .5 + ux*.18).attr('cy', .5 + uy*.18).attr('fx', .5 + ux*.32).attr('fy', .5 + uy*.32).attr('r', .72);
        sh.append('stop').attr('offset', '0%').attr('stop-color', '#fff').attr('stop-opacity', .22);
        sh.append('stop').attr('offset', '38%').attr('stop-color', '#fff').attr('stop-opacity', 0);
        sh.append('stop').attr('offset', '55%').attr('stop-color', '#020512').attr('stop-opacity', .1);
        sh.append('stop').attr('offset', '100%').attr('stop-color', '#020512').attr('stop-opacity', .88);
      });
      pg.filter(p => p.mine).append('circle').attr('class','halo').attr('r', p => p.size*2.6).attr('fill', p => `url(#halo${p.id})`).style('mix-blend-mode','screen').style('pointer-events','none');   // 빛무리가 옆 행성을 덮어 다른 행성 설명이 뜨던 문제
      const pin = pg.append('g').attr('class','pin');
      pin.append('circle').attr('class','ring').attr('r', p => p.size + 4).attr('fill','none')
        .attr('stroke','rgba(255,255,255,.4)').attr('stroke-dasharray','3 4');
      pin.append('image').attr('class','pimg').attr('href', p => PLANET(p.id))
        .attr('x', p => -p.size*1.5).attr('y', p => -p.size*1.5).attr('width', p => p.size*3).attr('height', p => p.size*3);
      pin.select('image').style('filter', p => p.mine ? `drop-shadow(0 0 ${Math.round(p.size*.35)}px ${NEON[p.id]}aa)` : null);
      // 음영과 대기 테두리는 pin(글자를 세우려고 반대로 도는 그룹) 밖에 둔다
      const lit = pg.filter(p => p.mine).append('g').attr('class','lit').style('pointer-events','none');
      lit.append('circle').attr('r', p => p.size*.98).attr('fill', p => `url(#shade${p.id})`);
      lit.append('circle').attr('r', p => p.size*1.02).attr('fill','none').attr('stroke', p => NEON[p.id]).attr('stroke-opacity', .55).attr('stroke-width', 1.2).attr('filter','url(#glow)');
      pin.raise();   // 글자는 음영 위에
      pg.select('.pin').attr('transform', `rotate(${-this.angle})`);
      const ll = pin.append('text').attr('class','llabel').attr('text-anchor','middle').attr('y', p => p.size*1.25 + 15);
      ll.append('tspan').attr('x', 0).text(p => CATS[p.id]);
      ll.append('tspan').attr('class','llp').attr('x', 0).attr('dy', 15).style('fill', p => p.mine ? NEON[p.id] : null).text(p => p.mine ? `${pct(p.s)}%` : '0%');
      pin.append('text').attr('class','plabel').attr('x', p => p.size*1.08 + 6).attr('y', 4)
        .style('fill', p => p.mine ? NEON[p.id] : null)
        .text(p => p.mine ? `${CATS[p.id]} ${pct(p.s)}%` : CATS[p.id]);
      // 중심: 나
      this.meG = sys.append('g').style('pointer-events','none'); const meG = this.meG;   // '나'의 빛(지름 약 300px)이 안쪽 행성 위를 덮어 마우스 설명이 안 뜨던 문제
      // '나' = 가운데 항성: 넓게 번지는 빛 (행성 음영의 광원)
      const sg = defs.append('radialGradient').attr('id','starGlow');
      [[0,'#ffffff',.7],[.16,'#bff6ff',.45],[.4,'#3de0ff',.16],[1,'#3de0ff',0]].forEach(([o,c,a]) => sg.append('stop').attr('offset', o*100+'%').attr('stop-color', c).attr('stop-opacity', a));
      meG.append('circle').attr('class','starglow').attr('r', me*4.2).attr('fill','url(#starGlow)').style('mix-blend-mode','screen');
      meG.append('circle').attr('r', me*.9).attr('fill','#3de0ff').attr('opacity',.18).attr('filter','url(#glow)');
      meG.append('image').attr('href','assets/me.webp').attr('x',-me*1.6).attr('y',-me*1.6).attr('width',me*3.2).attr('height',me*3.2);
      meG.append('circle').attr('r', me*.62).attr('fill','rgba(4,10,24,.35)').attr('stroke','#bff6ff').attr('stroke-opacity',.7);
      meG.append('text').attr('class','plabel me').attr('text-anchor','middle').attr('y', 7).text('나');

      // 처음 모습: 비중 큰 순서로 한 줄 (넘치면 두 줄).
      // 한 줄에 다 안 들어가면 0% 카테고리는 새 줄에서 시작한다: 크기가 제각각인 윗줄 밑에 몇 개만 걸쳐서 칸이 어긋나 보이지 않게
      const order = [...planets].sort((a,b) => b.s - a.s || a.id - b.id);
      const aw = W - 70;
      let k = 1, rows;
      for (;;){
        rows = [[]]; let w = 0, prev = null;
        const slotOf = p => Math.max(2*p.size*k*1.3 + 14, 86);
        const oneRow = order.reduce((a, p) => a + slotOf(p), 0) <= aw;
        for (const p of order){
          const slot = slotOf(p), cut = !oneRow && !p.mine && prev && prev.mine;
          if ((w + slot > aw || cut) && rows[rows.length-1].length){ rows.push([]); w = 0; }
          rows[rows.length-1].push({p, slot}); w += slot; prev = p;
        }
        if (rows.length <= (W < 640 ? 6 : 2) || k < .6) break;
        k *= .92;
      }
      const rowH = rows.map(rw => Math.max(...rw.map(o => o.p.size))*k*2 + 62);
      let y0 = -rowH.reduce((a,b)=>a+b,0)/2 + 18;
      this.lineDeco = svg.append('g').attr('transform', `translate(${cx},${cy})`).attr('class','linedeco').style('pointer-events','none');   // 사라진 '비중 순위' 제목이 마우스를 가로채지 않게
      // 제목·부제 뒤 어두운 판: 은하수 띠 위에서도 회색 부제가 읽히게
      const capW = W < 640 ? 270 : 430;
      this.lineDeco.append('rect').attr('class','ld-bg').attr('x', -capW/2).attr('y', y0 - 64).attr('width', capW).attr('height', 58).attr('rx', 12);
      this.lineDeco.append('text').attr('class','ld-t').attr('text-anchor','middle').attr('y', y0 - 38).text('내 피드 비중 순위');
      this.lineDeco.append('text').attr('class','ld-s').attr('text-anchor','middle').attr('y', y0 - 18).text(W < 640 ? '넓이 = 비중 · 내리면 궤도로 흩어져요' : '행성 넓이 = 내 피드에서의 비중 · 아래로 내리면 각자의 궤도로 흩어져요');
      let zeroX = null;
      rows.forEach((rw, ri) => {
        const total = rw.reduce((a,o) => a + o.slot, 0), allZero = rw.every(o => !o.p.mine);
        // 0% 줄이 여러 줄이면 왼쪽 끝을 맞춘다 (마지막 줄이 짧아도 칸이 위아래로 맞게)
        let x = allZero && zeroX != null ? zeroX : -total/2; if (allZero && zeroX == null) zeroX = x;
        const yc = y0 + rowH[ri]/2 - 16;
        this.lineDeco.append('line').attr('x1', x - 10).attr('x2', x + total + 10).attr('y1', yc).attr('y2', yc).attr('class','ld-l');
        const rmax = Math.max(...rw.map(o => o.p.size));
        rw.forEach(o => { o.p.lx = x + o.slot/2; o.p.ly = yc; o.p.lk = k; o.p.lly = rmax*1.2 + 16/k; x += o.slot; });
        y0 += rowH[ri];
      });
      order.forEach((p,i) => p.rank = i);
      pg.select('.llabel').attr('y', p => p.lly).style('font-size', (12.5/k) + 'px').selectAll('tspan.llp').attr('dy', 15/k).style('font-size', (13/k) + 'px');
      this.paint();
      this.labelSide();
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.onScroll(true);
      // 천천히 공전 (마우스를 올리면 멈춤)
      // 화면 밖이면 공전·글자 정리를 쉰다 (체험 탭 스크롤이 버벅이던 원인)
      this.io?.disconnect();
      this.io = new IntersectionObserver(es => { this.off = !es[0].isIntersecting; }, {rootMargin: '100px'});
      this.io.observe(box);
      box.onmouseenter = () => this.paused = true; box.onmouseleave = () => this.paused = false;
      let last = 0;
      this.timer = d3.timer(t => {
        const dt = t - last; last = t; if (this.paused || document.hidden || this.p < 1 || this.off) return;
        this.angle = (this.angle + dt*0.0016) % 360;
        this.g.attr('transform', `rotate(${this.angle})`);
        this.g.selectAll('.pin').attr('transform', `rotate(${-this.angle})`);
        this.labelSide();
        if (t - (this._dc || 0) > 120){ this._dc = t; this.declutter(); }
      });
    },
    // 글자 겹침 막기: 행성 그림·행성 이름 > 체험한 별 이름 > 거리 눈금 글자 순서로 우선. 겹친 낮은 쪽은 잠깐 숨긴다
    declutter(){
      const svg = this.g?.node()?.ownerSVGElement; if (!svg) return;
      const box = el => { const r = el.getBoundingClientRect(); return r.width ? r : null; };
      const hit = (a, b, pad = 3) => a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad;
      const shown = el => parseFloat(el.style.opacity || 1) > .05 && getComputedStyle(el).display !== 'none';
      // 1) 행성 이름이 다른 행성에 얹히거나 화면 밖이면 반대쪽·아래·위 중 빈 자리로. 지금 자리가 괜찮으면 그대로 둔다(왔다 갔다 깜빡임 방지)
      const place = this._place, frame = ($('uniBox') || svg).getBoundingClientRect();
      const bodies = [...svg.querySelectorAll('g.planet')].map(g => ({g, r: g.querySelector('.lit circle, image.pimg')?.getBoundingClientRect()}));
      // 기준 글자('인기 영상만큼(1배)')와 범례도 피한다. 빈 자리가 없으면 행성만 피하는 원래 규칙으로
      const lg = $('uniLegend'), avoid = [svg.querySelector('.reflab .zero'), lg].filter(e => e && +getComputedStyle(e).opacity > .05).map(box).filter(Boolean);
      // 가운데 '나' 행성도 피한다 (고리까지 포함한 상자라 조금 줄여서)
      const me = this.meG?.node() && box(this.meG.node());
      if (me){ const cx = (me.left + me.right)/2, cy = (me.top + me.bottom)/2, h = Math.min(me.width, me.height, 44)/2; avoid.push({left:cx-h, right:cx+h, top:cy-h, bottom:cy+h}); }
      // 여덟 자리(좌·우·아래·위·대각선)를 재서 덜 겹치는 곳으로. 비중 큰 행성부터 자리를 잡고, 지금 자리가 괜찮으면 안 옮긴다
      if (place){
        const over = (a, b, pad) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + pad) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + pad);
        const labs = []; this.g.selectAll('g.planet').select('text.plabel').each(function(p){ if (shown(this)) labs.push({el:this, p, own:this.closest('g.planet')}); });
        labs.sort((a, b) => b.p.s - a.p.s).forEach(l => { l.r = box(l.el); });
        labs.forEach((l, n) => {
          const cost = r => {
            if (!r) return 0;
            let c = (Math.max(0, frame.left + 2 - r.left) + Math.max(0, r.right - frame.right + 2)) * 60;   // 화면 밖이 제일 나쁨
            bodies.forEach(b => { if (b.g !== l.own && b.r && b.r.width) c += over(r, b.r, 1) * 1.5; });
            avoid.forEach(a => { c += over(r, a, 1) * 2; });
            labs.forEach((o, m) => { if (m !== n && o.r) c += over(r, o.r, 1) * (m < n ? 2 : .7); });   // 먼저 앉은 이름은 더 세게 피한다
            return c;
          };
          const cur = l.el._alt || 0; let best = cur, br = l.r, min = cost(l.r);
          if (min < 12) return;
          const now = min;
          for (let alt = 0; alt < 8; alt++){
            if (alt === cur) continue;
            place(l.el, l.p, alt); const r = box(l.el), c = cost(r);
            if (c < min && c < now * .6){ min = c; best = alt; br = r; if (c < 1) break; }   // 확실히 나아질 때만 옮긴다(깜빡임 방지)
          }
          place(l.el, l.p, best); l.el._alt = best; l.r = br;
        });
      }
      const keep = [];
      svg.querySelectorAll('g.planet image.pimg, g.planet text.plabel, g.planet text.llabel').forEach(el => { if (shown(el)) { const r = box(el); if (r) keep.push(r); } });
      const tiers = [svg.querySelectorAll('.slabel text')];   // 거리 눈금 글자(2배·4배 이상)는 숨기지 않는다: 안쪽 행성 거리를 읽을 유일한 단서
      tiers.forEach(list => list.forEach(el => {
        const r = box(el); if (!r) return;
        // 숨긴 글자는 여유(10px)가 생겨야 다시 보인다 (경계에서 켜졌다 꺼졌다 반복 방지)
        const clash = keep.some(k => hit(r, k, el.style.opacity === '0' ? 10 : 3));
        el.style.transition = 'opacity .25s'; el.style.opacity = clash ? '0' : '';
        if (!clash) keep.push(r);
      }));
    },
    // 화면 왼쪽에 있는 행성은 이름표를 왼쪽에 (가운데 '나'를 가리지 않게)
    // alt: 0 기본 쪽, 1 반대쪽, 2 아래, 3 위 (다른 행성에 겹치면 declutter가 바꿔 줌)
    labelSide(){
      const a0 = (this.angle || 0) * Math.PI/180, W = this.W || 900;
      // alt 0: 기본 (화면 왼쪽 행성은 이름을 왼쪽에. 폰에서 옆에 두면 화면 밖이면 아래 가운데로)
      // alt 1: 반대쪽, 2: 아래, 3: 위 — 다른 행성에 얹힐 때만 declutter가 바꾼다
      const place = (el, p, alt) => {
        const left = Math.cos(p.a + a0) < -0.05, gap = p.size*1.08 + 6, s = d3.select(el);
        if (alt === 0 && W < 560){
          if (el._t !== el.textContent){ el._t = el.textContent; el._w = el.getComputedTextLength(); }
          const px = W/2 + p.r*Math.cos(p.a + a0), w = el._w || 80;
          if (left ? px - gap - w < 4 : px + gap + w > W - 4){
            const dx = Math.max(w/2 + 4 - px, Math.min(0, W - 4 - w/2 - px));
            s.attr('text-anchor', 'middle').attr('x', dx).attr('y', p.size*1.1 + 14); return;
          }
        }
        if (alt >= 4){   // 대각선: 4 오른쪽 위, 5 왼쪽 위, 6 오른쪽 아래, 7 왼쪽 아래
          const l = alt % 2 === 1, up = alt < 6;
          s.attr('text-anchor', l ? 'end' : 'start').attr('x', (l ? -1 : 1) * p.size * .6).attr('y', up ? -p.size - 3 : p.size + 13); return;
        }
        if (alt >= 2){ s.attr('text-anchor', 'middle').attr('x', 0).attr('y', alt === 2 ? p.size*1.1 + 14 : -p.size*1.1 - 6); return; }
        const L = alt ? !left : left;
        s.attr('text-anchor', L ? 'end' : 'start').attr('x', (L ? -1 : 1) * gap).attr('y', 4);
      };
      this._place = place;
      this.g.selectAll('g.planet').select('text.plabel').each(function(p){ place(this, p, this._alt || 0); });
    },
    // 스크롤 진행도 p: 0 = 비중 순서로 한 줄, 1 = 우주에 배치 끝
    onScroll(force){
      const wrap = $('uniScroll'), box = $('uniBox'); if (!wrap || !box || !this.planets) return;
      if (this._lgDirty) this.placeLegend();
      let p = 1;
      if (!this.reduced && innerWidth > 0){
        const top = parseFloat(getComputedStyle(box).top) || 0, rr = wrap.getBoundingClientRect();
        const run = Math.max(1, rr.height - box.offsetHeight);
        p = Math.max(0, Math.min(1, (top - rr.top) / (run * .82)));
      }
      // 스크롤 값으로 바로 점프하지 않고 목표값을 따라가게 해서, 휠이 툭툭 끊겨도 행성은 부드럽게 움직인다
      this.tp = p;
      if (force || this.reduced || this.p == null){ cancelAnimationFrame(this.raf); this.raf = 0; this.setProgress(p); return; }
      if (this.raf) return;
      const step = () => {
        const d = this.tp - this.p;
        if (Math.abs(d) < .0015){ this.raf = 0; this.setProgress(this.tp); return; }
        this.setProgress(this.p + d * .12);
        this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    },
    setProgress(p){
      this.p = p;
      const clamp = v => Math.max(0, Math.min(1, v)), ease = d3.easeCubicInOut;
      const th = (this.angle || 0) * Math.PI/180, c = Math.cos(th), sn = Math.sin(th);
      const n = this.planets.length;
      this.g.selectAll('g.planet').each(function(q){
        const t = ease(clamp((p - .06 - q.rank * (.4/n)) / .45));
        // 궤도 위치를 화면 좌표로
        const ox = q.r*Math.cos(q.a), oy = q.r*Math.sin(q.a), sx = ox*c - oy*sn, sy = ox*sn + oy*c;
        const X = q.lx + (sx - q.lx)*t, Y = q.ly + (sy - q.ly)*t - Math.sin(Math.PI*t)*40;
        const gx = X*c + Y*sn, gy = -X*sn + Y*c, k = q.lk + (1 - q.lk)*t;
        const g = d3.select(this).attr('transform', `translate(${gx.toFixed(1)},${gy.toFixed(1)}) scale(${k.toFixed(3)})`);
        g.select('.llabel').style('opacity', 1 - clamp(t/.35));
        g.select('.plabel').style('opacity', clamp((t - .7)/.3));
        g.select('.lit').style('opacity', t);   // 한 줄로 늘어선 동안엔 음영 없이, 궤도에 자리 잡으며 '나' 쪽 빛을 받는다
      });
      const f = (a, b) => clamp((p - a)/(b - a));
      this.orbits.selectAll('circle').attr('stroke-dasharray', q => { const L = 2*Math.PI*q.r, v = f(.35, .85); return v >= 1 ? null : `${L*v} ${L}`; });
      this.spokes.selectAll('line').attr('x2', q => q.r*Math.cos(q.a)*f(.5,.9)).attr('y2', q => q.r*Math.sin(q.a)*f(.5,.9));
      this.outer.style('opacity', f(.3,.8)); this.refLabels.style('opacity', f(.5,.9)); this.dial.style('opacity', .25 + .75*f(.2,.7));
      const m = f(.12, .5); this.meG.attr('transform', `scale(${(.4 + .6*m).toFixed(3)})`).style('opacity', m);
      const st = f(.7, 1); this.starG.style('opacity', st).style('pointer-events', st > .5 ? null : 'none');
      this.links.style('opacity', st); this.cons.style('opacity', .3 + .7*f(.5,1));
      this.lineDeco.style('opacity', 1 - f(0, .22));
      d3.selectAll('#uniHud,#uniLegend').style('opacity', f(.55, 1));
    },
    paint(){
      const done = new Set(explored().map(x => x.id)), doneCat = new Set(explored().map(x => x.cat));
      const stars = this.g.selectAll('g.star');
      stars.select('circle.core')
        .attr('r', d => done.has(d.v.id) ? 4.2 : 2.2)
        .attr('fill', d => done.has(d.v.id) ? '#5fd8ff' : '#a9d8ff')
        .attr('filter', d => done.has(d.v.id) ? 'url(#glow)' : null);
      // 탐험한 별 옆에 이름표 (많이 보면 글자가 뒤엉키므로 최근 6개만, 나머지는 빛나는 점과 선으로)
      const named = new Set(explored().slice(-6).map(x => x.id));
      stars.select('g.slabel').attr('transform', `rotate(${-this.angle})`).each(function(d){
        const g = d3.select(this); g.selectAll('*').remove();
        if (!named.has(d.v.id)) return;
        const t = d.v.title.length > 18 ? d.v.title.slice(0,18) + '…' : d.v.title;
        g.append('text').attr('class','slab-k').attr('x', 9).attr('y', -4).text('★ 체험함');
        g.append('text').attr('class','slab-t').attr('x', 9).attr('y', 11).text(t);
      });
      this.links.selectAll('line').data(this.stars.filter(d => done.has(d.v.id)), d => d.v.id).join('line')
        .attr('x1',0).attr('y1',0).attr('x2', d=>d.x).attr('y2', d=>d.y)
        .attr('stroke', '#5fd8ff').attr('stroke-width', 1.6).attr('stroke-dasharray', '6 5').attr('stroke-opacity', .9);
      // 사각지대 행성은 꺼져 있다가, 그 카테고리 영상을 보면 켜진다
      this.g.selectAll('g.planet').attr('class', p => 'planet ' + (p.mine ? 'mine' : doneCat.has(p.id) ? 'opened' : 'off'))
        .attr('data-tip', p => p.mine ? `${CATS[p.id]} · 내 피드의 ${pct(p.s)}% · ${p.zero ? '인기 영상엔 없는 카테고리' : '인기 영상의 ' + (p.k >= 1 ? p.k.toFixed(1) + '배' : '1/' + (1/p.k).toFixed(1) + '배')}` : doneCat.has(p.id) ? `${CATS[p.id]} · 체험으로 새로 열린 카테고리` : `${CATS[p.id]} · 한 번도 안 나온 카테고리`)
        .select('text.plabel').style('fill', p => p.mine || doneCat.has(p.id) ? NEON[p.id] : null)
        .text(p => p.mine ? `${CATS[p.id]} ${pct(p.s)}%` : doneCat.has(p.id) ? `${CATS[p.id]} · 체험으로 열림` : CATS[p.id]);
      const blind = this.planets.filter(p => !p.mine), opened = blind.filter(p => doneCat.has(p.id)).length;
      const ratio = this.stars.length ? done.size / this.stars.length : 0;
      $('uniHud').innerHTML = `<div class="u-eye">알고리즘 천체 투영도</div>
        <div class="u-stat">피드 영상 ${S.A.n}개 · 체험한 반대 영상 ${done.size}/${this.stars.length}개 · ${blind.length ? `안 나온 카테고리 ${blind.length}개 중 ${blind.length - opened}개 남음` : '안 나온 카테고리 없음'}</div>
        <div class="u-bar" title="체험한 반대 영상 ${done.size}/${this.stars.length}개"><i style="width:${(ratio*100).toFixed(1)}%"></i></div>`;
      if (!$('uniLegend')) $('uniBox').insertAdjacentHTML('beforeend', `<div class="uni-legend" id="uniLegend"><b role="button" tabindex="0">읽는 법</b>
        <div class="lg-key"><i class="lg-area"></i>행성 넓이 = 내 피드에서의 비중</div>
        <div class="lg-key"><i class="lg-ref"></i>'나'에 가까울수록 ${this.baseShort}보다 많이 나옴</div><div class="lg-sub">고리 한 칸 = 2배 · ${this.baseShort}에 없는 카테고리도 맨 안쪽</div>
        <div class="lg-hd">그 밖의 표시</div>
        <div><i class="lg-dash"></i>점선 행성 · 한 번도 안 나온 카테고리 (크기 고정)</div>
        <div><i class="lg-star"></i>옅은 별 · 반대 영상</div><div><i class="lg-dot"></i>밝은 별과 점선 · 체험한 반대 영상</div>
        <div class="lg-sub" style="margin-left:0">순서 = 비중이 큰 것부터 시계 방향</div>
        <small>비교 기준 = ${this.baseName}${this.baseN ? ` ${this.baseN}개` : ''}</small></div>`);
      // 좁은 화면(폰·아이패드 세로)에선 범례가 행성을 가려서 접어 두고, 누르면 펼친다
      const lg = $('uniLegend'); if (lg && !lg._tog){
        lg._tog = 1;
        // PC는 펼친 채 시작하고 제목을 누르면 접힘(fold), 좁은 화면은 접힌 채 시작하고 누르면 펼침(open)
        const narrow = () => matchMedia('(max-width:1100px)').matches, head = lg.querySelector('b');
        const aria = () => head.setAttribute('aria-expanded', String(narrow() ? lg.classList.contains('open') : !lg.classList.contains('fold')));
        const tog = () => { if (narrow()) lg.classList.toggle('open'); else this._fold = lg.classList.toggle('fold'); aria(); };
        lg.classList.toggle('fold', !!this._fold); aria();   // 창 크기를 바꿔 다시 그려도 접어 둔 상태 유지
        lg.addEventListener('click', e => { e.stopPropagation(); if (narrow() || e.target.closest('b')) tog(); });
        head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); e.stopPropagation(); tog(); } });
      }
      this._lgDirty = true;
    },
    // PC: 범례가 행성 이름·체험한 영상 이름표를 덮지 않는 구석(오른쪽 위 → 오른쪽 아래 → 왼쪽 아래)을 골라 앉힌다
    placeLegend(){
      const lg = $('uniLegend'), box = $('uniBox'); if (!lg || !box || !box.offsetWidth) return;
      this._lgDirty = false; lg.classList.remove('at-br', 'at-bl', 'fold');   // 자리는 펼친 크기로 고른다
      if (matchMedia('(max-width:1100px)').matches) return;   // 좁은 화면은 접힌 단추라 자리 고를 필요 없음
      const p0 = this.p;
      try {
        this.setProgress(1);   // 행성이 다 자리 잡은 모습으로 잠깐 놓고 잰 뒤 되돌린다 (같은 프레임 안이라 화면엔 안 보임)
        const rs = [...box.querySelectorAll('g.planet text.plabel, g.planet circle, g.slabel text, #uniHud')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
        const hit = () => { const L = lg.getBoundingClientRect(); return rs.reduce((n, r) => n + Math.max(0, Math.min(L.right, r.right) - Math.max(L.left, r.left)) * Math.max(0, Math.min(L.bottom, r.bottom) - Math.max(L.top, r.top)), 0); };
        let best = '', min = hit();
        for (const c of ['at-br', 'at-bl']){ if (min < 1) break; lg.classList.add(c); const h = hit(); lg.classList.remove(c); if (h < min - 1){ min = h; best = c; } }
        if (best) lg.classList.add(best);
      } catch (e) {}
      lg.classList.toggle('fold', !!this._fold);
      this.setProgress(p0 == null ? 0 : p0); this.p = p0;
    },
    onExplore(id){
      if (!this.g) return;
      this.paint();
      const d = this.stars.find(s => s.v.id === id); if (!d) return;
      // 새 빛의 길: 나에게서 별까지 그려지는 애니메이션
            this.links.selectAll('line').filter(x => x.v.id === id)
        .attr('x2', 0).attr('y2', 0).attr('stroke-width', 3)
        .transition().duration(1100).ease(d3.easeCubicOut).attr('x2', d.x).attr('y2', d.y)
        .transition().duration(600).attr('stroke-width', 1.6);
    }
  };

  /* ───────── 알고리즘 빙산: 스크롤로 잠수하는 음파 단면도 ───────── */
  const LAYERS = [
    {kind:'same',    depth:50,   name:'같은 관심사', zone:'얕은 바다',
     desc:'내 관심사 안에서 알고리즘이 안 보여 준 다른 것이에요.'},
    {kind:'other',   depth:300,  name:'반대 입장',   zone:'박광층',
     desc:'같은 주제를 반대쪽에서 보는 영상이에요.'},
    {kind:'cat',     depth:1500, name:'사각지대 인기', zone:'빛이 끊기는 곳',
     desc:'내 피드에 거의 안 나온 카테고리의 인기 영상이에요. 열면 유니버스의 꺼진 행성이 켜져요.'},
    {kind:'foreign', depth:4000, name:'해외 인기',   zone:'심해',
     desc:'지금 다른 나라에서 많이 보는 영상이에요.'},
    {kind:'rookie',  depth:8000, name:'마이너 · 방금 올라옴', zone:'초심해대',
     desc:'조회수가 적거나 막 올라와서, 추천이 아직 닿지 않은 영상이에요.'}
  ];
  // 빙산 그림 안의 위치 (그림 높이·너비에 대한 비율): 수면 .286, 층마다 [높이, 얼음 왼쪽 끝, 오른쪽 끝]
  const BERG = {water:.286, rows:[[.36,.211,.773],[.50,.248,.756],[.64,.289,.68],[.78,.37,.634],[.90,.454,.558]]};
  const FOCUS = [.17, ...BERG.rows.map(r => r[0]), .985], DEPTHS = [0, ...LAYERS.map(L => L.depth), 8000];
  const Iceberg = {
    pick: {}, ok: false,
    render(){
      const A = S.A, vids = allVideos(), oc = $('ocean');
      const top = CAT_IDS.map(id => [id, A.catCount[id]||0]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,5);
      const seenCats = CAT_IDS.filter(id => A.catCount[id]).length;
      const lists = LAYERS.map(L => vids.filter(v => v.kind === L.kind).slice(0, 6));
      const fmt = d => d.toLocaleString() + 'm';
      oc.innerHTML = `
      <div class="dive">
        <div class="dive-stick">
          <div class="dive-world">
            <div class="dw-water"></div><div class="dw-rays"></div><div class="dw-snow"></div>
            <div class="bs-berg"><img src="assets/iceberg.webp" alt="" draggable="false"><div class="bs-pings"></div></div>
          </div>
          <div class="dive-hud">
            <div><span>수심</span><b id="bsDepth">0m</b><small id="bsZone">수면</small></div>
            <div><span>편향 지수</span><b id="bsBias"></b><small id="bsBias0"></small></div>
          </div>
          <div class="dive-ruler"><i id="bsMark"></i>
            <em style="top:${BERG.water*100}%">0m</em>
            ${LAYERS.map((L,li) => `<em style="top:${BERG.rows[li][0]*100}%">${fmt(L.depth)}</em>`).join('')}
          </div>
        </div>
        <div class="dive-steps">
          <section class="dstep intro"><div class="dcard">
            <div class="dk">수면 · 0m</div>
            <h3>물 위에 보이는 건 일부분일 뿐</h3>
            <p>빙산은 대부분이 물 아래에 잠겨 있어요. 유튜브도 마찬가지예요.<br>알고리즘은 내가 이미 좋아하는 것만 골라 수면 위로 띄워 줘요.<br>지금 내 피드 영상 ${A.n}개에 가장 많이 나온 카테고리 ${top.length}개예요.</p>
            <div class="bs-tip">${top.map(([id,c])=>`<b style="--c:${NEON[id]}">${esc(CATS[id])} ${pct(c/A.n)}%</b>`).join('')}</div>
            <p class="hint">↓ 스크롤해서 잠수하기</p>
            <p class="dnote">수심(m)은 실제로 잰 값이 아니라 내 알고리즘에서 먼 순서를 나타내는 비유예요. 눈금 간격도 층 순서일 뿐 거리에 비례하지 않아요.</p>
          </div></section>
          ${LAYERS.map((L,li) => {
            const list = lists[li];
            return `<section class="dstep layer" data-li="${li}" data-depth="${L.depth}"><div class="dcard" style="--c:${['#9aa4b2','#3d9bff','#b45cff','#ffbf1f','#ff4fd8'][li]}">
              <div class="dk">${li+1}층 · ${fmt(L.depth)} · ${L.zone}</div>
              <h3>${L.name}</h3>
              <p>${L.desc}</p>
              <div class="cards">${list.length ? list.map((v,i) => `
                <a class="creature${i?'':' on'}" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener"
                   data-id="${esc(v.id)}" data-cat="${catOf(v.cat)}" data-kind="${esc(v.kind)}" data-title="${esc(v.title)}" data-i="${i}" style="--c:${NEON[catOf(v.cat)]}"
                   data-tip="${esc(v.reason||'')}">
                  <img loading="lazy" src="${esc(v.thumb)}" alt="">
                  <div><small>${esc(v.tag || CATS[catOf(v.cat)])}</small><b>${esc(v.title)}</b><span>${esc(v.channel)} · 조회수 ${views(v.views)}</span></div></a>`).join('')
                : '<p class="empty">이 깊이에서는 영상을 찾지 못했어요.</p>'}</div>
              ${list.length > 1 ? `<div class="nav2"><button type="button" data-step="-1" aria-label="이전 영상">‹</button><em>1 / ${list.length}</em><button type="button" data-step="1" aria-label="다음 영상">›</button><span>얼음 위 점을 눌러도 바뀌어요</span></div>` : ''}
            </div></section>`;
          }).join('')}
          <section class="dstep bed"><div class="dcard">
            <div class="dk">해저 도착</div>
            <h3>여기까지 내려온 지금, 편향 지수 <b id="bedBias"></b></h3>
            <p>처음 보는 카테고리 영상을 열수록 편향 지수가 내려가고, 체험한 영상은 빙산 위에서 초록빛 점으로 바뀌어요. 이미 많은 분야를 열면 오를 수도 있어요.</p>
            <p class="bed-cards">지나온 깊이의 반대 영상이 카드팩에 들어 있어요. 깊은 층일수록 희귀한 카드예요.</p>
            <div class="bed-act"><button type="button" class="up go" id="btnCards">카드팩 열기</button><button type="button" class="up" id="btnSurface">↑ 다시 수면으로</button></div>
          </div></section>
        </div>
      </div>`;
      // 얼음 위의 음파 점: 층마다 영상 수만큼
      oc.querySelector('.bs-pings').innerHTML = LAYERS.map((L,li) => {
        const n = lists[li].length, [y,l,rr] = BERG.rows[li];
        return Array.from({length:n}, (_,i) => {
          const x = l + (rr-l) * (n === 1 ? .5 : .12 + .76*i/(n-1));
          const yy = (rr - l) < .4 && n > 3 ? y + (i % 2 ? .016 : -.006) : y;   // 얼음이 좁은 깊은 층은 지그재그로
          return `<button type="button" class="ping${i?'':' on'}" data-li="${li}" data-i="${i}" style="left:${(x*100).toFixed(1)}%;top:${(yy*100).toFixed(1)}%" aria-label="${L.name} ${i+1}번 영상"></button>`;
        }).join('');
      }).join('');
      this.pick = {};
      oc.onclick = e => {
        if (e.target.closest('#btnSurface')) return $('s-iceberg').scrollIntoView({behavior:'smooth'});
        if (e.target.closest('#btnCards')) return window.ebutuoyCardpack?.open();
        const step = e.target.closest('.nav2 button'), ping = e.target.closest('.ping');
        if (step || ping){
          e.preventDefault();
          const li = +(step ? step.closest('.layer').dataset.li : ping.dataset.li);
          const n = oc.querySelectorAll(`.layer[data-li="${li}"] .creature`).length;
          const cur = this.pick[li] || 0, next = ping ? +ping.dataset.i : (cur + +step.dataset.step + n) % n;
          if (ping) oc.querySelector(`.layer[data-li="${li}"]`).scrollIntoView({behavior:'smooth', block:'center'});
          return this.select(li, next);
        }
        const c = e.target.closest('a.creature'); if (!c) return;
        if (typeof Taste !== 'undefined' && c.dataset.id){
          const v = Taste.findVideo(c.dataset.id) || {
            id: c.dataset.id, cat: +c.dataset.cat, kind: c.dataset.kind, title: c.dataset.title,
            channel: (c.querySelector('span')?.textContent || '').split(' · ')[0],
            thumb: c.querySelector('img')?.src || '', reason: c.dataset.tip || ''
          };
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1){ Taste.startTrip(v); return; }
          e.preventDefault();
          Taste.open(v, c);
          return;
        }
        add({id:c.dataset.id, cat:+c.dataset.cat, kind:c.dataset.kind, title:c.dataset.title});
      };
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('seen'); }), {threshold:.08});
      oc.querySelectorAll('.dstep').forEach(l => io.observe(l));
      this.ok = true; this.layout(); this.mark(); this.onScroll();
    },
    // 빙산을 화면 높이의 1.6배로 키워, 스크롤에 따라 카메라가 내려가게 한다
    layout(){
      const st = $('ocean')?.querySelector('.dive-stick'); if (!st) return;
      const W = st.clientWidth, Hs = st.clientHeight, Hi = Math.round(W > 900 ? Math.max(Hs * 1.6, 900) : Math.max(Hs * 1.35, 640));   // 좁은 화면은 덜 확대
      const bw = Hi * 744/786, textW = W > 900 ? Math.min(480, W*.42) + 24 : 0;
      const bx = textW ? textW + (W - textW)/2 - bw/2 : W/2 - bw/2;
      this.Hs = Hs; this.Hi = Hi; this.Hw = Math.round(Hi * 1.25);   // 빙산 아래로 심해가 조금 더 이어진다
      this.anchor = W > 900 ? .5 : .3;   // 좁은 화면은 카드가 아래를 덮으니 위쪽을 비춘다
      st.style.setProperty('--hi', Hi + 'px'); st.style.setProperty('--hw', this.Hw + 'px'); st.style.setProperty('--bw', bw + 'px'); st.style.setProperty('--bx', bx + 'px');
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
      if ($('bsBias')){ $('bsBias').innerHTML = `${b}<i> / 100</i>`; $('bsBias0').textContent = `처음 ${b0}${b < b0 ? ` → ${b0 - b} 낮아짐` : b > b0 ? ` → ${b - b0} 높아짐` : ''}`; }
    },
    onScroll(){
      const oc = $('ocean'); if (!oc || !S || !this.ok) return;
      const dive = oc.querySelector('.dive'), world = oc.querySelector('.dive-world'); if (!dive) return;
      const r = dive.getBoundingClientRect(), st = oc.querySelector('.dive-stick').getBoundingClientRect();
      const mid = st.top + st.height/2;
      const steps = [...oc.querySelectorAll('.dstep')];
      const cs = steps.map(e => { const b = e.getBoundingClientRect(); return b.top + b.height/2; });
      let f = 0;
      if (mid >= cs[cs.length-1]) f = cs.length - 1;
      else for (let i = 0; i < cs.length - 1; i++) if (mid >= cs[i] && mid < cs[i+1]){ f = i + (mid - cs[i])/(cs[i+1] - cs[i]); break; }
      const i0 = Math.floor(f), i1 = Math.min(i0 + 1, FOCUS.length - 1), t = f - i0;
      const ease = t < .5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2)/2;          // 층 사이를 부드럽게
      const focus = FOCUS[i0] + (FOCUS[i1] - FOCUS[i0]) * ease;
      // 카드가 화면 가운데 근처면 그 층의 깊이를 그대로 보여 준다 (카드 숫자와 계기판이 같게)
      const act0 = Math.round(f), near = Math.abs(f - act0) < .3;
      const depth = near ? DEPTHS[act0] : Math.round((DEPTHS[i0] + (DEPTHS[i1] - DEPTHS[i0]) * ease) / 10) * 10;
      const ty = Math.max(this.Hs - this.Hw, Math.min(0, this.Hs*this.anchor - focus*this.Hi));
      world.style.transform = `translate3d(0,${ty.toFixed(1)}px,0)`;
      const act = Math.round(f);
      steps.forEach((e,i) => e.classList.toggle('active', i === act));
      // 안드로이드: 더 깊은 층에 닿을 때마다 짧게 진동 (깊을수록 조금 길게, 해저는 두 번). 아이폰은 브라우저가 진동을 막아 둠
      const inV = r.top < innerHeight*.5 && r.bottom > innerHeight*.5;
      if (inV && this._act != null && act > this._act && navigator.vibrate && matchMedia('(pointer: coarse)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches){
        try { navigator.vibrate(act > LAYERS.length ? [40, 70, 90] : 12 + act * 10); } catch {}
      }
      this._act = act;
      const li = act - 1;
      oc.querySelectorAll('.ping').forEach(p => p.classList.toggle('dim', li >= 0 && li < LAYERS.length && +p.dataset.li !== li));
      const hud = oc.querySelector('.dive-hud');
      if (hud){ const h = hud.getBoundingClientRect();
        hud.classList.toggle('under', [...oc.querySelectorAll('.dcard')].some(c => { const b = c.getBoundingClientRect(); return b.top < h.bottom + 8 && b.bottom > h.top - 8 && b.right > h.left && b.left < h.right; })); }
      $('bsMark').style.top = (focus*100).toFixed(2) + '%';
      $('bsDepth').textContent = depth.toLocaleString() + 'm';
      $('bsZone').textContent = act === 0 ? '수면' : act > LAYERS.length ? '해저' : LAYERS[act-1].zone;
      const inView = r.top < innerHeight*.5 && r.bottom > innerHeight*.5;
      const gd = inView ? depth : null;
      if (Gauge.depth !== gd){ Gauge.depth = gd; Gauge.update(); }
    }
  };
  // 섹션 제목이 스크롤로 떠오르게 (탭 전환 직후 화면에 보이는 장은 즉시 표시)
  const revealVisible = () => {
    document.querySelectorAll('.sec.rv:not(.in):not(.tab-off)').forEach(sec => {
      const r = sec.getBoundingClientRect();
      if (r.height > 0 && r.top < innerHeight * 0.98) sec.classList.add('in');
    });
  };
  if ('IntersectionObserver' in window){
    const rv = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting){ e.target.classList.add('in'); rv.unobserve(e.target); } }), {threshold:0, rootMargin:'0px 0px -2% 0px'});
    document.querySelectorAll('.sec').forEach(sec => { sec.classList.add('rv'); rv.observe(sec); });
    addEventListener('ebutuoy:tab', () => requestAnimationFrame(revealVisible));
    addEventListener('ebutuoy:render', () => requestAnimationFrame(revealVisible));
  }
  let expTick = false;
  addEventListener('scroll', () => {
    const tab = document.body.dataset.tab;
    if (expTick || tab === 'feed') return;
    expTick = true;
    requestAnimationFrame(() => {
      expTick = false;
      Article.onScroll();
      if (document.body.dataset.tab === 'explore'){
        Universe.onScroll();
        Iceberg.onScroll();
      }
    });
  }, {passive:true});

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
        <div class="mix"><i style="background:${mixColor(c)}"></i><div><b>지금 내 피드의 색</b><span>${hues}가지 색 · 편향 지수 ${bias()} · 체험 ${explored().length}개</span></div></div>`;
      const order = CAT_IDS.filter(id => c[id]).sort((a,b)=>c[b]-c[a]);
      $('specBar').innerHTML = order.map(id => `<i style="flex:${c[id]};background:${CAT_COLOR[id]}" data-tip="${esc(CATS[id])} ${pct(c[id]/tot)}%${c[id]>(c0[id]||0)?' (체험으로 늘어남)':''}"></i>`).join('');
      $('specLegend').innerHTML = (explored().length ? `<p class="spec-note">띠 너비 = 지금 비중. 체험한 반대 영상 ${explored().length}개를 피드 영상 3개만큼씩 반영해 다시 계산한 비중이라, 리포트의 처음 비중과 달라요.</p>` : `<p class="spec-note">띠 너비 = 내 피드 비중이에요.</p>`) + CAT_IDS.map(id => `<span class="${c[id]?'':'off'}"><i style="background:${CAT_COLOR[id]}"></i>${esc(CATS[id])}${c[id]?` ${pct(c[id]/tot)}%`:''}</span>`).join('');
    }
  };

  /* ───────── 다리 놓기: A에서 Z까지 징검다리 영상 ───────── */
  const Bridge = {
    render(){
      const A = S.A;
      const B = A.plan?.bridge || {};   // v2: 반대 기준을 만들 때 Gemini가 고른 출발·도착을 먼저
      const from = [...new Set([B.from, ...(A.keywords||[]).slice(0,8).map(k=>k.w), ...CAT_IDS.filter(id=>A.catCount[id]).map(id=>CATS[id])].filter(Boolean))];
      const to = [...new Set([B.to, ...CAT_IDS.filter(id=>!A.catCount[id]).map(id=>CATS[id]), ...(A.plan?.persona?.blind||[]), ...(A.plan?.unknownWorlds||[]).map(w=>w.title), '우주 망원경','심해 생물','클래식 음악','도시 농업'].filter(Boolean))];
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
        if (steps.length < 3) throw new Error('징검다리를 만들지 못했어요. 다시 시도해 주세요.');
        // v2: 아침 저장본에서 먼저 찾고, 3개가 안 되면 검색
        const home = typeof ANTI !== 'undefined' && !V1 ? (await ANTI.videos(CAT_IDS, false)) : [];
        const found = await Promise.all(steps.map(s => { const hit = home.length ? poolMatch(home, s.q).slice(0, 6) : [];
          return hit.length >= 3 ? {items: hit.map(v => ({id: {videoId: v.id}}))} : ytTry('search', {part:'snippet', type:'video', q:s.q, maxResults:6, videoDuration:'medium', regionCode:'KR', relevanceLanguage:'ko', safeSearch:'moderate'}); }));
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
      } catch(e){
        console.error(e);
        $('bridgeOut').innerHTML = `<div class="error">${esc(e.message||String(e))}<button type="button" class="err-retry">다시 시도</button></div>`;
        $('bridgeOut').querySelector('.err-retry')?.addEventListener('click', () => this.make(a, z));
      }
      finally { $('btnBridge').disabled = false; }
    },
    draw(R){
      $('bridgeOut').innerHTML = `<div class="bridge">${R.steps.map((s,i) => `
        ${i ? `<div class="edge" style="--i:${i}"><span>${esc(s.link||'')}</span></div>` : ''}
        <div class="node ${i===0?'start':i===R.steps.length-1?'end':''}" style="--i:${i}">
          <small>${i===0?'출발':i===R.steps.length-1?'도착':i+'번째 다리'}</small><b>${esc(s.topic)}</b>
          ${s.v ? `<a class="card mini" href="https://www.youtube.com/watch?v=${encodeURIComponent(s.v.id)}" target="_blank" rel="noopener" data-id="${esc(s.v.id)}" data-cat="${catOf(s.v.cat)}" data-kind="bridge" data-title="${esc(s.v.title)}">
              <div class="thumb"><img loading="lazy" src="${esc(s.v.thumb)}" alt="">${s.v.dur?`<span class="dur">${esc(s.v.dur)}</span>`:''}</div><p>${esc(s.v.title)}</p></a>`
            : `<a class="nolink" href="https://www.youtube.com/results?search_query=${encodeURIComponent(s.q)}" target="_blank" rel="noopener">검색: ${esc(s.q)}</a>`}
        </div>`).join('')}</div>`;
    }
  };

  function flushTab(tab){
    if (!S) return;
    if (tab === 'explore' && dirtyExplore){
      dirtyExplore = false;
      Universe.render(); Iceberg.render(); Article.render();
    } else if (tab === 'recap' && dirtyRecap){
      dirtyRecap = false;
      Spectrum.update(); Bridge.render();
    }
  }
  addEventListener('ebutuoy:tab', e => flushTab(e.detail));

  return {
    render(state){
      S = state; S.explored = S.explored || [];
      Gauge.depth = null; Gauge.update(); Tint.update();
      Universe.played = false; dirtyExplore = true; dirtyRecap = true;
      dispatchEvent(new Event('ebutuoy:render'));
      flushTab(document.body.dataset.tab);
    },
    state: () => S, videos: () => allVideos(), bias: (w = true) => S ? bias(w) : null,
    add, reset(){ S = null; dirtyExplore = false; dirtyRecap = false; document.body.classList.remove('in-article','deep','vg-on'); document.documentElement.classList.remove('vg-lock'); $('gauge').classList.add('hidden'); Tint.clear(); Universe.timer?.stop(); if (window.Voyage && window.Voyage.mode !== 'space') window.Voyage.exit(true); dispatchEvent(new Event('ebutuoy:reset')); },
    resize(){ if (S && !dirtyExplore && document.body.dataset.tab === 'explore'){ Universe.render(); Iceberg.layout(); Iceberg.onScroll(); } }
  };
})();
let exRz; addEventListener('resize', () => { clearTimeout(exRz); exRz = setTimeout(() => Explore.resize(), 250); });
