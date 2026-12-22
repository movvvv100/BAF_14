'use strict';
/* ═════════════════════════════════════════════════════════════
   ebuTuoY 시각화: 4. 필터 버블 · 리포트 상세 · 5. 다른 사람들 · 6. 복원
   ═════════════════════════════════════════════════════════════ */
const Viz = (() => {
  let S = null, dirty = false;        // 현재 결과 (STATE), 리캡 탭 지연 렌더 플래그
  const C = {mine:'var(--accent)', other:'var(--series-1)', pred:'var(--text-3)', accent:'var(--accent)', muted:'var(--text-3)'};

  /* ───────── 공통 계산 ───────── */
  const shares = A => CAT_IDS.map(id => (A.catCount[id]||0) / (A.n||1));
  const trendShares = A => { if (!A.trend) return null; const t = Object.values(A.trend).reduce((a,b)=>a+b,0)||1; return CAT_IDS.map(id => (A.trend[id]||0)/t); };
  function stereo(mbti, age, gender){
    const v = STEREO.base.slice();
    const add = row => row && row.forEach((x,i) => v[i] += x);
    for (const ch of String(mbti||'').toUpperCase()) add(STEREO.mbti[ch]);
    add(STEREO.ageGender[age]?.[gender] || STEREO.age[age] || STEREO.gender[gender]);   // 나이·성별: 실제 설문값 (data.js SURVEY)
    const s = v.reduce((a,b)=>a+b,0)||1; return v.map(x => x/s);
  }
  const overlap = (p,q) => p.reduce((s,x,i) => s + Math.min(x, q[i]), 0);

  /* ───────── 리포트 상세 (기존 패널) ───────── */
  // 숫자 확인 전에 쓴 AI 요약(예전 결과)은 순위가 틀릴 수 있어, 실제 분포로 문장을 만든다
  function factSummary(A){
    const top = CAT_IDS.filter(id => A.catCount[id]).sort((a,b) => A.catCount[b]-A.catCount[a]);
    const p = id => Math.round(A.catCount[id]/A.n*100);
    // 같은 개수끼리 묶어서 말한다(공동 3위를 하나만 고르지 않게)
    const head = []; let used = 0;
    for (const n of [...new Set(top.map(id => A.catCount[id]))]){
      if (used >= 3 || head.length >= 3) break;
      const tier = top.filter(id => A.catCount[id] === n); used += tier.length;
      head.push(tier.length > 1 ? `${tier.map(id => CATS[id]).join('·')} 각 ${p(tier[0])}%` : `${CATS[tier[0]]} ${p(tier[0])}%`);
    }
    const kw = [...(A.keywords||[])].sort((a,b) => (+b.n||0)-(+a.n||0)).slice(0,3).map(k => k.w);
    const jo = w => { const c = w.charCodeAt(w.length-1); return c >= 0xAC00 && c <= 0xD7A3 && (c-0xAC00)%28 ? '이에요' : '예요'; };
    return `당신의 피드는 ${head.join(', ')} 순으로 채워져 있어요. ${top.length >= CAT_IDS.length ? '15개 카테고리가 모두 나왔어요.' : `15개 카테고리 중 ${top.length}개만 나왔어요.`}` +
      (kw.length ? ` 자주 보인 관심사는 ${kw.join(', ')}${jo(kw[kw.length-1])}.` : '');
  }
  function renderReport(){
    const A = S.A, ids = CAT_IDS;
    const share = id => (A.catCount[id]||0)/A.n;
    $('rSummary').textContent = A.summaryChecked ? A.summary : factSummary(A);
    $('rTraits').innerHTML = (A.traits||[]).map(t=>`<li>${esc(t)}</li>`).join('');
    const zero = ids.filter(i=>!A.catCount[i]).length;
    const topId = ids.slice().sort((a,b)=>share(b)-share(a))[0];
    // 상위 3개 채널 비중: 값이 없으면 채널 횟수로 계산, 채널 정보도 없으면 이 칸은 뺀다
    const chs = (A.topChannels||[]).filter(c => +c.count > 0), top3 = A.top3Share ?? (chs.length ? chs.slice(0,3).reduce((a,c)=>a + +c.count,0) / (A.n||1) : null);
    $('rTiles').innerHTML = [
      [A.n,'개','분석한 영상','캡처에서 읽어 낸 홈 피드 영상 수'],
      // (예전 '다양성 점수'는 편향 지수와 같은 식의 반대값이라 빼고, 가장 많은 분야를 보여 준다)
      [pct(share(topId)),'%',`가장 많은 카테고리`,`<span class="rc-cat" style="--c:${CAT_COLOR[topId]};--cn:${CAT_NEON[topId]}">${esc(CATS[topId])}</span> · ${A.n}개 중 ${A.catCount[topId]||0}개`],
      Number.isFinite(top3) ? [pct(Math.min(1, top3)),'%','상위 3개 채널 비중','내 피드에서 세 채널이 차지한 비중'] : null,
      [zero,'개','한 번도 안 나온 카테고리','유튜브 15개 카테고리 중']
    ].filter(Boolean).map(t=>`<div class="tile"><div class="v">${t[0]}<small>${t[1]}</small></div><div class="l">${t[2]}</div><div class="d">${t[3]}</div></div>`).join('');

    const mx = Math.max(...ids.map(share), 0.01);
    $('rBlind').innerHTML = ids.slice().sort((a,b)=>share(b)-share(a)).map(id => {
      const s = share(id); if(!s) return `<div class="cell zero" data-tip="${esc(CATS[id])}: 피드에 0개"><span class="n">${esc(CATS[id]).replace('/','/<wbr>')}</span><span class="p">0%</span></div>`;
      const step = Math.min(4, 1+Math.floor(s/mx*3.999));
      return `<div class="cell" data-step="${step}" style="background:var(--seq-${step});color:var(--seq-ink-${step},var(--text))" data-tip="${esc(CATS[id])}: ${A.catCount[id]}개 (${pct(s)}%)"><span class="n">${esc(CATS[id]).replace('/','/<wbr>')}</span><span class="p">${pct(s)}%</span></div>`;
    }).join('');

    if (A.trend && Object.values(A.trend).some(v => +v > 0)){
      const tn = Object.values(A.trend).reduce((a,b)=>a+b,0)||1, ts = id => (A.trend[id]||0)/tn;
      $('rCompareDesc').textContent = `${COUNTRY[A.mainCountry]||A.mainCountry} 인기 영상 ${tn}개와 비교 · 가로축 = 카테고리 비중(%) · 위쪽은 내 피드에 더 많은 카테고리, 아래쪽은 인기 영상에 더 많은 카테고리`;
      pairBars('rBars', 'rTable', ids.map(share), ids.map(ts), ['내 피드','한국 인기 영상'], [C.mine, C.pred]);
      $('pCompare').classList.remove('hidden');
    } else $('pCompare').classList.add('hidden');

    // 채널·모르는 세계가 비어 있으면 제목만 남지 않게 칸을 숨긴다
    $('rChannels').closest('.panel').classList.toggle('hidden', !(A.topChannels||[]).length);
    $('rWorlds').closest('.panel').classList.toggle('hidden', !(A.plan?.unknownWorlds||[]).length);
    $('rChannels').innerHTML = (A.topChannels||[]).map(c=>`<li><span class="cn">${esc(c.name)}</span><span class="cc">${+c.count > 0 ? c.count+'번' : ''}</span>${c.tendency?`<span class="ct">${esc(c.tendency)}</span>`:''}</li>`).join('');
    $('rWorlds').innerHTML = (A.plan?.unknownWorlds||[]).map(w=>`<div class="world"><b>${esc(w.title)}</b><span>${esc(w.desc)}</span></div>`).join('');
    $('rClosing').textContent = (A.politics?.detected && A.politics.note ? A.politics.note+' ' : '') + (A.plan?.closing||'');
    requestAnimationFrame(drawCloud);
  }
  // 두 분포를 카테고리별 '점 두 개 + 잇는 선'으로 (+ 표 보기)
  // ● 채운 점 = 첫 번째(보통 나), ○ 빈 점 = 비교 대상. 선이 길수록 차이가 큼. 내가 더 많은 카테고리가 위, 적은 카테고리가 아래.
  // 첫 번째 값이 0%인 카테고리(같은 줄이 여러 개 반복돼 잡음이 되므로)는 맨 아래 한 줄로 묶고, 비교 대상 값만 글로 적는다.
  // 숫자는 오른쪽 끝이 아니라 점 바로 옆에 (좁은 화면에서는 오른쪽 칸으로: CSS 컨테이너 쿼리)
  function pairBars(boxId, tableId, a, b, names, colors){
    const idx = CAT_IDS.map((id,i)=>i);
    const live = idx.filter(i => a[i] > 0).sort((i,j) => (a[j]-b[j]) - (a[i]-b[i]) || a[j]-a[i]);
    const gone = idx.filter(i => !(a[i] > 0)).sort((i,j) => b[j]-b[i]);
    const mx = Math.max(...live.map(i => Math.max(a[i], b[i])), .01);
    let top = Math.max(.1, Math.ceil(mx * 10) / 10);                                 // 축 끝: 10% 단위로 올림
    if (mx / top > .8) top += .1;                                                      // 점 옆 숫자 자리
    const X = v => (v / top * 100).toFixed(2) + '%';
    const ticks = d3.range(0, top + 1e-9, top > .5 ? .2 : .1);
    const axis = `<div class="db-row db-axis"><span></span><div class="db-track">${ticks.map(t => `<i style="left:${X(t)}">${Math.round(t*100)}%</i>`).join('')}</div><span></span></div>`;
    const grid = `background-image:${ticks.slice(1).map(t => `linear-gradient(90deg,transparent calc(${X(t)} - .5px),var(--line) calc(${X(t)} - .5px),var(--line) calc(${X(t)} + .5px),transparent calc(${X(t)} + .5px))`).join(',') || 'none'}`;
    const row = i => {
      const lo = Math.min(a[i], b[i]), hi = Math.max(a[i], b[i]), more = a[i] >= b[i], name = esc(CATS[CAT_IDS[i]]);
      const val = `<b style="color:${colors[0]}">${pct(a[i])}%</b><small>${pct(b[i])}%</small>`;
      return `<div class="db-row" data-tip="${name} · ${names[0]} ${pct(a[i])}% · ${names[1]} ${pct(b[i])}%">
        <span class="name"><i class="db-cat" style="--c:${CAT_COLOR[CAT_IDS[i]]};--cn:${CAT_NEON[CAT_IDS[i]]}"></i>${name}</span>
        <div class="db-track" style="${grid}">
          <b class="db-line" style="left:${X(lo)};width:calc(${X(hi)} - ${X(lo)});background:${more ? colors[0] : 'var(--text-3)'}"></b>
          <i class="db-b" style="left:${X(b[i])};border-color:${colors[1]}"></i>
          <i class="db-a" style="left:${X(a[i])};background:${colors[0]}"></i>
          <span class="db-val db-tag" style="left:calc(${X(hi)} + 14px)">${val}</span>
        </div>
        <span class="db-val db-col">${val}</span>
      </div>`;
    };
    $(boxId).classList.add('db');
    $(boxId).innerHTML = axis + live.map(row).join('') +
      (gone.length ? `<p class="db-zero"><b>${esc(names[0])}에 안 나온 카테고리 ${gone.length}개</b><span>${gone.map(i => `${esc(CATS[CAT_IDS[i]])}${b[i] > 0 ? ` <small>${pct(b[i])}%</small>` : ''}`).join(' · ')}</span>${gone.some(i => b[i] > 0) ? `<em>옆 숫자는 ${esc(names[1])} 비중</em>` : ''}</p>` : '');
    if (tableId) $(tableId).innerHTML = `<table><tr><th>카테고리</th><th>${names[0]}</th><th>${names[1]}</th></tr>${[...live, ...gone].map(i=>`<tr><td>${esc(CATS[CAT_IDS[i]])}</td><td>${pct(a[i])}%</td><td>${pct(b[i])}%</td></tr>`).join('')}</table>`;
  }
  function drawCloud(){
    const box = $('rCloud'), W = box.clientWidth, H = box.clientHeight; if(!W || !S) return;
    box.innerHTML = '';
    const words = (S.A.keywords||[]).filter(k => String(k?.w||'').trim()).sort((a,b)=>(+b.n||0)-(+a.n||0)), placed = [];
    box.classList.toggle('is-empty', !words.length);
    if (!words.length){ box.innerHTML = '<p class="cloud-empty">아직 키워드가 없어요. 캡처에 영상이 더 많으면 관심사를 읽어 낼 수 있어요.</p>'; return; }
    const scale = Math.min(1, W/560);
    for (const k of words){
      const n = Math.max(1, Math.min(10, +k.n||1)), el = document.createElement('span');
      el.textContent = k.w; el.style.fontSize = Math.max(12, Math.round(n*5*scale))+'px';   // 글자 크기 = 중요도에 정비례(0에서 시작), 읽을 수 있게 최소 12px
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

  /* ───────── 5. 다른 사람들: 고정관념 비교 + 피드 지도 ───────── */
  const SMALL_N = 30;   // 실제 사람 평균을 '참고용'으로 표시하는 인원 기준
  const Others = {
    friends: [], people: [], pplOn: false,
    async load(){
      const list = [];
      try { const r = await fetch('data/friends.json', {cache:'no-store'}); if (r.ok){ const j = await r.json(); (Array.isArray(j)?j:[]).forEach((x,i) => { const f = decode(x); if (f){ f.name = f.name || `친구 ${i+1}`; list.push(f); } }); } } catch {}
      try { JSON.parse(store.get('friends')||'[]').forEach(x => { const f = decode(x); if (f) list.push(f); }); } catch {}
      this.friends = list;
    },
    render(){
      const A = S.A, p = A.profile || {};
      fillSelect($('sMbti'), MBTI_TYPES, '모름 (MBTI 빼고)'); fillSelect($('sAge'), AGES); fillSelect($('sGender'), GENDERS);
      $('sMbti').value = p.mbti || ''; $('sAge').value = p.age || '20대'; $('sGender').value = p.gender || '선택 안 함';
      ['sMbti','sAge','sGender'].forEach(id => $(id).onchange = () => this.update());
      this.update();
      this.load().then(() => this.map());
      this.shareUI();
      if (!this.pplOn && typeof People !== 'undefined'){
        this.pplOn = true;
        People.watch((rows, st, err) => { this.people = rows; this.pplStatus = st; this.pplErr = err; this.ppl(); if (S) this.map(); });
      }
    },
    update(){
      const A = S.A, m = $('sMbti').value, a = $('sAge').value, g = $('sGender').value;
      const real = shares(A), pred = stereo(m, a, g), ov = overlap(real, pred);
      const s = Math.round(ov*100);
      $('simNum').innerHTML = `${s}<small>%</small>`;
      // 리캡 카드(recap.js)와 같은 기준·같은 말투
      const who = [m, a, g !== '선택 안 함' ? g : ''].filter(Boolean).join(' · ');
      $('simText').innerHTML = `<b>${s>=65 ? '예상과 거의 똑같은 피드예요.' : s>=50 ? '대체로 예상대로 흘러가고 있어요.' : s>=35 ? '절반쯤 맞았어요.' : '예상을 벗어난 피드예요.'}</b><span>${esc(who)} 기준으로 예상한 피드와 내 피드가 ${s}% 겹쳐요. 카테고리마다 두 비중 중 작은 쪽을 더한 값이에요.</span>`;
      const pn = this.predName();
      document.querySelectorAll('.pred-name').forEach(e => e.textContent = pn);
      pairBars('sBars', 'sTable', real, pred, ['내 피드', pn], [C.mine, C.pred]);
      this.map(); this.ppl(); this.shareUI();
    },
    predName(){ return ($('sMbti').value ? 'MBTI·' : '') + '나이·성별로 예상한 피드'; },
    // 실제 사람들(익명 공유)의 나이대·성별 평균 vs 고정관념
    ppl(){
      if (!S || !$('pplPanel')) return;
      const a = $('sAge').value, g = $('sGender').value, m = $('sMbti').value;
      const label = [a, g !== '선택 안 함' ? g : ''].filter(Boolean).join(' ');
      if (this.pplStatus === 'err'){ $('pplNum').innerHTML = '–'; $('pplText').textContent = this.pplErr || '모두의 피드에 연결하지 못했어요.'; $('pBars').innerHTML = ''; $('pTable').innerHTML = ''; }
      else {
        const grp = People.group(a, g), pred = stereo(m, a, g);
        // 인원이 적으면(30명 미만) 평균과 겹침 %가 한 사람만 더해져도 크게 바뀐다 → 숫자는 그대로 두고 '참고용'이라고 밝힌다
        const few = grp.n > 0 && grp.n < SMALL_N;
        $('pplName').textContent = `실제 ${label} 평균 (${grp.n}명${few ? ' · 참고용' : ''})`;
        $('pplPanel').classList.toggle('few', few);
        if (!grp.n){
          $('pplNum').innerHTML = '–';
          $('pplText').textContent = this.pplStatus === 'ok' ? `아직 공유된 ${label} 피드가 없어요. 첫 번째로 올려 주세요.` : '모두의 피드를 불러오는 중…';
          $('pBars').innerHTML = ''; $('pTable').innerHTML = '';
        } else {
          const hit = Math.round(overlap(grp.avg, pred)*100), mine = Math.round(overlap(shares(S.A), grp.avg)*100);
          $('pplNum').innerHTML = `${hit}<small>%</small>`;
          $('pplText').innerHTML = `${few ? `<b class="few-note">${grp.n}명 기준이라 참고용이에요.</b>` : ''}<span>${esc(this.predName())}가 실제 ${esc(label)} ${grp.n}명의 평균 피드와 ${hit}% 겹쳐요. 내 피드는 이 사람들의 평균과 ${mine}% 겹쳐요.${few ? ` 사람이 ${SMALL_N}명보다 적어서 한 명만 더 올려도 숫자가 크게 바뀔 수 있어요.` : ''}</span>`;
          pairBars('pBars', 'pTable', grp.avg, pred, [`실제 ${label} 평균${few ? ` (${grp.n}명, 참고용)` : ''}`, this.predName()], [C.other, C.pred]);
        }
      }
      // 나이대 × 성별 인원표
      const rows = this.people || [], ages = People.AGES;
      // 데이터가 없으면 빈 점수(–)·빈 차트·0명 표 대신 안내 문장만 보이게
      const grpN = this.pplStatus === 'err' ? 0 : People.group(a, g).n;
      $('pplPanel').classList.toggle('nogrp', !grpN);
      $('pplPanel').classList.toggle('nopeople', !rows.length);
      const cnt = (x, y) => rows.filter(r => r.age === x && (y === '' || r.gender === y)).length;
      $('pplGrid').innerHTML = `<table><tr><th>나이대</th><th>남</th><th>여</th><th>전체</th></tr>${ages.map(x => `<tr><td>${esc(x)}</td>${['남','여',''].map(y => { const n = cnt(x, y), on = x === a && (y === (g === '선택 안 함' ? '' : g)); return `<td class="${n?'':'zero'}${on?' on':''}">${n}</td>`; }).join('')}</tr>`).join('')}<tr><td>합계</td><td>${rows.filter(r=>r.gender==='남').length}</td><td>${rows.filter(r=>r.gender==='여').length}</td><td>${rows.length}</td></tr></table>`;
    },
    shareUI(){
      if (!S || !$('btnShare')) return;
      const key = 'shared.' + shares(S.A).map(x => x.toFixed(3)).join(',');
      const done = !!store.get(key), sample = !!S.A.sample, viewing = !!S.viewing;
      $('btnShare').disabled = done || sample || viewing || !$('pplOk').checked;
      if (viewing) $('pplMsg').textContent = '';
      else if (sample) $('pplMsg').textContent = '샘플 데이터는 공유할 수 없어요. 내 캡처로 분석하면 올릴 수 있어요.';
      else if (done) $('pplMsg').textContent = '이 피드는 이미 모두의 지도에 올렸어요. 고마워요!';
      else $('pplMsg').textContent = '이름, 구독 목록, 캡처 이미지는 올라가지 않아요. 올린 보고서는 이 사이트를 보는 모든 사람이 이름 없이 넘겨 볼 수 있어요.';
      $('pplOk').onchange = () => this.shareUI();
      $('btnShare').onclick = async () => {
        $('btnShare').disabled = true; $('pplMsg').textContent = '올리는 중…';
        try { await this.share($('sAge').value, $('sGender').value, $('sMbti').value); }
        catch(e){ $('pplMsg').textContent = '올리지 못했어요: ' + (e.message || e); $('btnShare').disabled = false; }
      };
    },
    // 익명으로 올리기 (07장 버튼, 그리고 분석 시작 전에 '네'를 고른 경우 분석이 끝나자마자 자동으로)
    async share(age, gender, mbti){
      const key = 'shared.' + shares(S.A).map(x => x.toFixed(3)).join(',');
      if (store.get(key) || S.A.sample || S.viewing) return false;
      const src = /[?&]karrot\b/.test(location.search) ? 'karrot' : 'site';   // 모집 참여자 캡처를 대신 분석해 올릴 때는 주소 끝에 ?karrot
      const report = typeof Viewer !== 'undefined' ? Viewer.pack(S, {age, gender, mbti}) : null;
      const id = await People.share({d: shares(S.A), age, gender, mbti, src, kind: 'home', report});
      store.set(key, String(Date.now())); if (id && typeof Viewer !== 'undefined') Viewer.rememberShared(id, S.at);
      if ($('pplMsg')) $('pplMsg').textContent = `익명으로 올렸어요. ${age}${gender !== '선택 안 함' ? ' ' + gender : ''} 평균과 모두의 지도에 반영돼요.`;
      this.shareUI();
      return true;
    },
    map(){
      const box = $('mapBox'); if (!box.clientWidth) return;
      const A = S.A, a = $('sAge').value, g = $('sGender').value, me = $('sMbti').value;
      const pts = MBTI_TYPES.map(t => ({kind:'persona', name:t, v:stereo(t, a, g), hi: t===me}));
      this.friends.forEach(f => pts.push({kind:'friend', name:f.name + (f.m?` (${f.m})`:''), v:f.d}));
      (this.people || []).forEach(r => pts.push({kind:'people', name:[r.age, r.gender, r.mbti].filter(Boolean).join(' · ') + (r.src==='karrot' ? ' (모집 참여자)' : ''), v:r.d}));
      const tr = trendShares(A); if (tr) pts.push({kind:'trend', name:'한국 인기 영상', v:tr});
      pts.push({kind:'me', name: S.viewing ? S.viewing.label : '내 피드', v:shares(A)});
      const X = pts.map(p => p.v.map(Math.sqrt));      // 제곱근: 작은 비중 차이도 보이게
      // 축은 고정관념 페르소나와 친구들로만 정하고, 나와 인기 영상은 그 위에 놓는다
      const fit = pts.map((p,i)=>i).filter(i => pts[i].kind==='persona' || pts[i].kind==='friend' || pts[i].kind==='people');
      const {proj, axes} = pca2(fit.map(i=>X[i]), X);
      const W = box.clientWidth, H = box.clientHeight, pad = 46;
      // 화면 범위: 페르소나·사람들 + '나'까지는 지도 안에 들어오게 (인기 영상만 너무 멀면 가장자리에 표시)
      const inView = [...fit, pts.length-1];
      const ext = k => { const e = d3.extent(inView, i=>proj[i][k]), m = (e[1]-e[0])*0.12 || 1; return [e[0]-m, e[1]+m]; };
      const dx = ext(0), dy = ext(1);
      proj.forEach((q,i) => { const f = q[0]<dx[0]||q[0]>dx[1]||q[1]<dy[0]||q[1]>dy[1]; pts[i].far = f; q[0] = Math.max(dx[0], Math.min(dx[1], q[0])); q[1] = Math.max(dy[0], Math.min(dy[1], q[1])); });
      // 가로·세로 눈금을 같은 크기로(1단위 = 같은 픽셀): 눈금이 다르면 '가까울수록 비슷하다'는 거리가 한쪽으로 늘어나 보인다
      const kpx = Math.min((W - 2*pad) / (dx[1] - dx[0]), (H - 2*pad) / (dy[1] - dy[0]));
      const mxc = (dx[0] + dx[1]) / 2, myc = (dy[0] + dy[1]) / 2;
      const xs = v => W/2 + (v - mxc) * kpx, ys = v => H/2 - (v - myc) * kpx;
      const svg = d3.select('#mapSvg'); svg.selectAll('*').remove();
      const ax = (i, sign) => axes[i].map((w,k)=>[w*sign,k]).sort((p,q)=>q[0]-p[0]).slice(0,2).map(x=>CATS[CAT_IDS[x[1]]]).join('·');
      svg.append('line').attr('x1',pad).attr('x2',W-pad).attr('y1',H/2).attr('y2',H/2).attr('stroke','var(--line)');
      svg.append('line').attr('y1',pad-10).attr('y2',H-pad+10).attr('x1',W/2).attr('x2',W/2).attr('stroke','var(--line)');
      svg.append('text').attr('class','axis').attr('x',W-pad).attr('y',H/2-8).attr('text-anchor','end').text(`${ax(0,1)} 쪽 →`);
      svg.append('text').attr('class','axis').attr('x',pad).attr('y',H/2-8).text(`← ${ax(0,-1)} 쪽`);
      svg.append('text').attr('class','axis').attr('x',W/2+8).attr('y',pad-14).text(`↑ ${ax(1,1)} 쪽`);
      svg.append('text').attr('class','axis').attr('x',W/2+8).attr('y',H-pad+24).text(`↓ ${ax(1,-1)} 쪽`);
      // 좁은 화면: 가로축 이름 둘이 가운데에서 부딪히면 지도 맨 아래 양 끝으로 내린다 (점과도 겹치지 않게)
      const axT = svg.selectAll('text.axis').nodes(), axW = axT.slice(0, 2).reduce((a, n) => a + n.getComputedTextLength(), 0);
      if (axW > W - 2*pad - 60){
        d3.select(axT[0]).attr('x', W - 4).attr('y', H - 4);
        d3.select(axT[1]).attr('x', 4).attr('y', H - 4);
      }
      const meI = pts.length-1, hiI = pts.findIndex(p=>p.hi);
      if (hiI >= 0) svg.append('line').attr('x1',xs(proj[meI][0])).attr('y1',ys(proj[meI][1])).attr('x2',xs(proj[meI][0])).attr('y2',ys(proj[meI][1]))
        .attr('stroke', ME_COLOR).attr('stroke-width',1.5).attr('stroke-dasharray','5 4')
        .transition().duration(700).attr('x2',xs(proj[hiI][0])).attr('y2',ys(proj[hiI][1]));
      const order = d => ({persona:0, people:1, trend:2, friend:3, me:4})[d.kind];
      const G = svg.append('g').selectAll('g').data(pts.map((p,i)=>({...p, x:xs(proj[i][0]), y:ys(proj[i][1])})).sort((p,q)=>order(p)-order(q))).join('g')
        .attr('transform', d=>`translate(${d.x},${d.y})`)
        .attr('data-tip', d => d.kind==='persona' ? `${d.name}·나이·성별로 예상한 피드 · 상위: ${top3(d.v)}` : d.kind==='people' ? `실제 피드 · ${d.name} · 상위: ${top3(d.v)}` : `${d.name} · 상위: ${top3(d.v)}`);
      G.append('circle').attr('r', 12).attr('fill','transparent');   // 마우스 영역을 넓게
      G.append('circle').attr('r', d => ({persona:5, people:4.5, trend:7, friend:6, me:9})[d.kind] + (d.hi?2:0))
        .attr('fill', d => ({persona:'var(--text-3)', people:'var(--series-1)', trend:'var(--series-2)', friend:'var(--series-1)', me:ME_COLOR})[d.kind])
        .attr('fill-opacity', d => d.kind==='people' ? .75 : 1)
        .attr('stroke', d => d.hi ? ME_COLOR : 'var(--surface)').attr('stroke-width', d => d.hi?3:2);
      G.filter(d=>d.far).append('circle').attr('r', 15).attr('fill','none').attr('stroke','var(--text-3)').attr('stroke-dasharray','3 3');
      G.filter(d => d.kind !== 'people' && (d.kind !== 'persona' || d.hi)).append('text').attr('class','pt-label')   // MBTI 이름표는 내가 고른 것 하나만(나머지는 마우스를 올리면 보임)
        .attr('x', d=>d.far?18:10).attr('y', 4).text(d => d.name + (d.far?' (지도 밖, 아주 멀리)':''))
        .style('font-weight', d => d.kind==='me'||d.hi ? 700 : 400).style('fill', d => d.kind==='me' ? 'var(--text)' : null);
      placeLabels(svg, G, W, H);
      // 이름표 없는 회색 점(다른 MBTI 예상 피드)을 보는 법
      const nOther = pts.filter(p => p.kind === 'persona' && !p.hi).length, hint = $('mapHint');
      if (hint){ hint.hidden = !nOther; hint.textContent = nOther ? `이름 없는 회색 점 ${nOther}개는 다른 MBTI로 예상한 피드예요. 마우스를 올리면(휴대폰은 누르면) 어떤 MBTI인지 보여요.` : ''; }
    }
  };
  // 피드 지도의 '나' 색: 설명 문구('초록 점이 나')와 사이트의 '나' 색(유니버스 가운데 행성)에 맞춘 초록. 테마와 상관없이 고정
  const ME_COLOR = 'var(--accent)';   // 색 규칙: 나 = 보라(강조색), 비교 대상 = 회색
  // 점 라벨 겹침 피하기: 중요한 것(나 → 인기 영상 → 내 MBTI → 나머지)부터 8방향 빈 자리에 여백을 두고 놓는다
  function placeLabels(svg, G, W, H = 460){
    const boxes = svg.selectAll('text.axis').nodes().map(n => { const b = n.getBBox(); return {x:b.x-3, y:b.y-2, width:b.width+6, height:b.height+4}; });
    G.each(d => boxes.push({x:d.x-7, y:d.y-7, width:14, height:14}));   // 점 자리
    const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const rank = d => d.kind==='me' ? 0 : d.kind==='trend' ? 1 : d.hi ? 2 : 3;
    const items = [];
    G.each(function(d){ const t = this.querySelector('text.pt-label'); if (t) items.push({d, t}); });
    items.sort((a, b) => rank(a.d) - rank(b.d));
    for (const {d, t} of items){
      const w = Math.max(t.getComputedTextLength() || 0, (t.textContent || '').length * 7.2), h = 15, off = d.far ? 18 : 11;
      const cands = [
        {x:off, y:4, a:'start', bx:d.x+off, dy:-11},
        {x:-off, y:4, a:'end', bx:d.x-off-w, dy:-11},
        {x:0, y:-off-2, a:'middle', bx:d.x-w/2, dy:-off-15},
        {x:0, y:off+12, a:'middle', bx:d.x-w/2, dy:off-1},
        {x:off, y:-off+2, a:'start', bx:d.x+off, dy:-off-12},
        {x:-off, y:-off+2, a:'end', bx:d.x-off-w, dy:-off-12},
        {x:off, y:off+10, a:'start', bx:d.x+off, dy:off-3},
        {x:-off, y:off+10, a:'end', bx:d.x-off-w, dy:off-3},
        {x:0, y:-off-20, a:'middle', bx:d.x-w/2, dy:-off-33},
        {x:-off, y:-off-14, a:'end', bx:d.x-off-w, dy:-off-28},
        {x:-off, y:off+26, a:'end', bx:d.x-off-w, dy:off+13},
        {x:0, y:off+30, a:'middle', bx:d.x-w/2, dy:off+17}
      ].map(c => ({...c, box:{x:c.bx-3, y:d.y+c.dy-2, width:w+6, height:h+4}}));
      const fits = c => c.box.x >= 4 && c.box.x + c.box.width <= W - 4 && c.box.y >= 12 && c.box.y + c.box.height <= H - 10;
      const free = cands.find(c => fits(c) && !boxes.some(b => hit(c.box, b)));
      // 빈 자리가 없으면: 덜 중요한 MBTI 이름표는 숨긴다(점에 마우스를 올리면 이름이 나옴). 나·인기 영상·내 MBTI는 겹쳐도 표시
      if (!free && rank(d) === 3){ d3.select(t).attr('display', 'none'); continue; }
      const area = b => boxes.reduce((s, o) => s + Math.max(0, Math.min(b.x+b.width, o.x+o.width) - Math.max(b.x, o.x)) * Math.max(0, Math.min(b.y+b.height, o.y+o.height) - Math.max(b.y, o.y)), 0);
      const pick = free || cands.filter(fits).sort((p, q) => area(p.box) - area(q.box))[0] || cands[0];   // 빈 자리가 없으면 가장 덜 겹치는 자리
      d3.select(t).attr('display', null).attr('x', pick.x).attr('y', pick.y).attr('text-anchor', pick.a);
      boxes.push(pick.box);
    }
  }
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
    try { await navigator.clipboard.writeText(code); $('codeMsg').textContent = '복사했어요. 친구에게 보내거나, 모아서 data/friends.json에 넣으면 모두의 지도에 나와요.'; }
    catch { $('inCode').value = code; $('codeMsg').textContent = '자동 복사가 안 돼서 입력칸에 넣어 뒀어요. 직접 복사해 주세요.'; }
  };
  $('btnAddCode').onclick = () => {
    const f = decode($('inCode').value);
    if (!f){ $('codeMsg').textContent = '올바른 결과 코드가 아니에요. EBT1. 로 시작하는 코드를 붙여넣어 주세요.'; return; }
    const saved = (() => { try { return JSON.parse(store.get('friends')||'[]'); } catch { return []; } })();
    f.name = `친구 ${Others.friends.length+1}`; saved.push(f); store.set('friends', JSON.stringify(saved));
    Others.friends.push(f); $('inCode').value = ''; $('codeMsg').textContent = `${f.name}를 지도에 추가했어요. (이 브라우저에만 저장)`;
    Others.map();
  };

  /* ───────── 6. 복원: 추구미 경로 ───────── */
  const Restore = {
    pick: '', _timer: null, _io: null,
    stopAnim(){ clearInterval(this._timer); this._timer = null; this._io?.disconnect(); this._io = null; },
    render(){
      this.stopAnim();
      $('aspi').innerHTML = ASPIRATIONS.map(a => `<button aria-pressed="${a===this.pick}">${esc(a)}</button>`).join('');
      $('aspi').onclick = e => { const b = e.target.closest('button'); if (!b) return; this.pick = b.textContent; $('inAspi').value = ''; this.render(); };
      $('btnAspi').onclick = () => this.make(($('inAspi').value.trim() || this.pick));
      const last = S.restore && Object.keys(S.restore).pop();
      if (last) this.draw(last, S.restore[last]); else $('restoreOut').innerHTML = '';
    },
    async make(asp){
      if (!asp){ $('restoreOut').innerHTML = '<p class="small">위에서 되고 싶은 모습을 고르거나 직접 써 주세요.</p>'; return; }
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
      } catch(e){
        console.error(e);
        $('restoreOut').innerHTML = `<div class="error">${esc(e.message||String(e))}<button type="button" class="err-retry">다시 시도</button></div>`;
        $('restoreOut').querySelector('.err-retry')?.addEventListener('click', () => this.make(asp));
      }
      finally { $('btnAspi').disabled = false; }
    },
    draw(asp, R){
      this.stopAnim();
      const cur = shares(S.A);
      $('restoreOut').innerHTML = `
        <div class="panels">
          <div class="panel wide">
            <h3>'${esc(asp)}'의 피드로 가는 7일</h3>
            <p class="desc">${esc(R.summary)}</p>
            <div class="daybar"><input type="range" id="dayR" min="0" max="7" step="1" value="0" aria-label="루틴 진행 일수"><output id="dayO">0일차</output></div>
            <div class="legend"><span><i style="background:var(--accent)"></i>루틴을 따른 내 피드 (AI 예상)</span><span><i style="border:1.5px solid var(--text-2)"></i>목표 피드</span></div>
            <p class="desc">막대 길이 = 카테고리 비중(%). 0일차는 지금 내 피드, 7일차는 목표 피드와 같아지도록 날마다 같은 폭으로 바뀐다고 가정한 값이에요.</p>
            <div class="bars" id="restBars"></div>
            <ol class="routine" id="routine" style="margin-top:20px">${R.routine.map(d=>`<li data-d="${d.day}"><b>${d.day}일차 · ${esc(d.title)}</b>${esc(d.todo)}</li>`).join('')}</ol>
          </div>
          <div class="panel">
            <h3>검색해 볼 말</h3>
            <div class="tagcloud">${R.searches.map(q=>`<a href="https://www.youtube.com/results?search_query=${encodeURIComponent(q)}" target="_blank" rel="noopener"><span>${esc(q)}</span></a>`).join('')}</div>
            <h3 style="margin-top:18px">해시태그</h3>
            <div class="tagcloud">${R.hashtags.map(h=>`<span>${esc(h.startsWith('#')?h:'#'+h)}</span>`).join('')}</div>
            <h3 style="margin-top:18px">줄여 볼 것</h3>
            <div class="tagcloud">${R.lessOf.map(h=>`<span class="stop">${esc(h)}</span>`).join('')}</div>
            ${R.influencers.length?`<h3 style="margin-top:18px">참고할 크리에이터</h3><div class="tagcloud">${R.influencers.map(h=>`<span>${esc(h)}</span>`).join('')}</div><p class="small">AI가 추천한 이름이라 실제 계정인지 확인해 보세요.</p>`:''}
          </div>
          <div class="panel">
            <h3>구독해 볼 채널</h3>
            ${R.channels.length ? `<div class="chcards" style="grid-template-columns:1fr">${R.channels.map(c=>`<a class="chcard" href="https://www.youtube.com/channel/${encodeURIComponent(c.id)}" target="_blank" rel="noopener"><img src="${esc(c.thumb||'')}" alt=""><div><b>${esc(c.title)}</b><span>${esc(c.desc||'')}</span></div></a>`).join('')}</div>` : '<p class="small">채널을 찾지 못했어요. 위 검색어로 직접 찾아보세요.</p>'}
          </div>
          ${R.videos.length?`<div class="panel wide"><h3>오늘 첫 영상으로</h3><div class="grid" style="margin-top:12px">${R.videos.map(v=>cardHTML(v,{noKind:true})).join('')}</div></div>`:''}
        </div>`;
      const order = CAT_IDS.map((_,i)=>i).sort((i,j)=>(R.target[j]-R.target[i])||(cur[j]-cur[i]));
      const m = Math.max(.1, Math.ceil(Math.max(...R.target, ...cur, 0.01) * 10) / 10);   // 축 끝: 10% 단위로 올림
      const rticks = d3.range(0, m + 1e-9, m > .5 ? .2 : .1);
      $('restBars').classList.add('rest');
      $('restBars').innerHTML = `<div class="row rest-axis"><span class="name"></span><div class="pair">${rticks.map(t => `<em style="left:${t/m*100}%">${Math.round(t*100)}%</em>`).join('')}</div><span class="rv">지금 → 목표</span></div>` + order.map(i => `<div class="row"><span class="name">${esc(CATS[CAT_IDS[i]])}</span><div class="pair" style="position:relative">
        <div class="bar now" data-i="${i}" style="height:10px;background:var(--accent);transition:width .5s"></div>
        <div class="bar" style="position:absolute;left:0;top:1px;height:10px;width:${R.target[i]/m*100}%;background:transparent;border:1.5px solid var(--text-2);box-sizing:border-box" data-tip="${esc(CATS[CAT_IDS[i]])} · 지금 ${pct(cur[i])}% → 목표 ${pct(R.target[i])}%"></div></div><span class="rv"><b data-i="${i}">${pct(cur[i])}%</b> → ${pct(R.target[i])}%</span></div>`).join('');
      const set = d => {
        const t = d/7;
        document.querySelectorAll('#restBars .bar.now').forEach(b => { const i = +b.dataset.i; b.style.width = ((cur[i]*(1-t) + R.target[i]*t)/m*100) + '%'; });
        document.querySelectorAll('#restBars .rv b').forEach(b => { const i = +b.dataset.i; b.textContent = pct(cur[i]*(1-t) + R.target[i]*t) + '%'; });
        document.querySelectorAll('#routine li').forEach(li => li.classList.toggle('on', +li.dataset.d <= d));
        $('dayO').textContent = d ? `${d}일차` : '오늘';
      };
      $('dayR').oninput = e => { this.stopAnim(); set(+e.target.value); };
      set(0);
      // 스크롤해서 보이면 0→7일 자동 재생 한 번
      this._io = new IntersectionObserver(es => {
        if (es[0].isIntersecting){
          this._io?.disconnect(); this._io = null;
          let d = 0;
          this._timer = setInterval(() => {
            const el = $('dayR');
            if (!el || !S || $('viewResult')?.classList.contains('hidden')){ this.stopAnim(); return; }
            d++; el.value = d; set(d);
            if (d>=7) this.stopAnim();
          }, 450);
        }
      }, {threshold:.4});
      this._io.observe($('restBars'));
    }
  };

  function flush(){
    if (!S || !dirty || document.body.dataset.tab !== 'recap') return;
    dirty = false;
    renderReport();
    Others.render();
    Restore.render();
  }
  addEventListener('ebutuoy:tab', e => { if (e.detail === 'recap') flush(); });
  addEventListener('ebutuoy:render', () => flush());

  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!S || dirty || document.body.dataset.tab !== 'recap') return; drawCloud(); Others.map(); }, 200); });

  return {
    render(state){
      S = state;
      dirty = true;
      flush();
    },
    share: (age, gender, mbti) => Others.share(age, gender, mbti)
  };
})();
