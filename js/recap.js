'use strict';
/* ═════════════════════════════════════════════════════════════
   리캡: 분석 결과를 카드 한 장씩 넘겨 보기 (리캡 탭 맨 위)
   - 카드를 잡아 옆으로 던지면 다음 장, 오른쪽으로 끌면 이전 장
   - 눌러도 넘어감(오른쪽 60% = 다음), ← → 키, 위쪽 진행 막대, 사이드 패널 목차
   - 카드마다 배경 단색 + 그 카드 숫자로 그린 모양. 카드 단추는 아래 상세 장으로 이어진다
   ═════════════════════════════════════════════════════════════ */
const Recap = (() => {
  const box = $('recapDeck');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cards = [], els = [], at = 0, busy = false, drag = null;
  let started = false;   // 안내 카드를 지나 리캡을 시작했는지 (이번 접속 동안 기억)

  const pc = x => Math.round(x * 100);
  // 채널 이름: '디글 클래식 :Diggle Classic' → '디글 클래식' (콜론·세로줄 뒤 별칭과 (샘플) 표시는 뗀다)
  const shortName = n => String(n).replace(/^\(샘플\)\s*/, '').split(/\s*[:|｜]\s*/)[0].trim() || n;
  // 받침 있으면 a, 없으면 b (을/를, 과/와)
  const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return c >= 0 && c <= 11171 && c % 28 ? a : b; };
  const nameOf = id => CATS[id] || '기타';
  // 제목 속 분야 이름은 그 분야 색으로 (밝은 화면 CAT_COLOR, 어두운 화면 CAT_NEON)
  const catTag = id => `<span class="rc-cat" style="--c:${CAT_COLOR[id] || '#888'};--cn:${CAT_NEON[id] || '#aaa'}">${esc(nameOf(id))}</span>`;
  // 카테고리 색을 검게 눌러 카드 배경으로
  const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

  function build(){
    const S = Explore.state(); if (!S) return [];
    const A = S.A, n = A.n || 1, ids = CAT_IDS;
    const share = id => (A.catCount[id] || 0) / n;
    const order = ids.filter(id => A.catCount[id]).sort((a, b) => share(b) - share(a));
    const top = order[0] ?? 24;
    // 비교 기준 = 평균 시청자(CJ메조미디어 설문, js/data.js). 설문에 없는 카테고리는 null
    const ts = id => AVG_HAS.has(+id) ? avgOf(id) : null;
    const out = [];

    // 1. 표지: 피드 영상 한 칸씩, 색 = 분야
    const tiles = order.flatMap(id => Array(A.catCount[id]).fill(CAT_COLOR[id]));
    out.push({name: '한눈에 보기', html: `
      <span class="k">한눈에 보기</span>
      <h2 class="t">내 홈 피드 ${n}개를<br>카테고리별로 칠해 봤어요</h2>
      <div class="rc-tiles flow" style="--cols:${Math.min(tiles.length > 35 ? 12 : 7, Math.ceil(Math.sqrt(tiles.length * 1.6)))}">${tiles.map(c => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="rc-lg rc-tlg">${order.slice(0, order.length > 8 ? 7 : 8).map(id => `<span><i style="background:${CAT_COLOR[id]}"></i>${esc(nameOf(id))} <b>${A.catCount[id]}</b></span>`).join('')}${order.length > 8 ? `<span>그 밖에 ${order.length - 7}개 카테고리</span>` : ''}</div>
      <p class="sub">칸 하나가 영상 하나, 같은 색은 같은 카테고리예요.</p>`});

    // 2. 콘텐츠 지도 (지도를 한 번 열어야 계산됨)
    const atl = window.ebAtlas;
    // 점 360개 중 강조한 점의 수 = 내 버블 비율 (가운데에서 가까운 순으로 고른다). 지도를 아직 안 열었으면 강조 없음
    const DOTS = 360, dpos = Array.from({length: DOTS}, (_, i) => ({i, x: (i * 73.13) % 100, y: 30 + ((i * 41.7) % 62)}));
    const nHi = atl ? Math.round(DOTS * atl.inside / atl.n) : 0;
    const hiSet = new Set([...dpos].sort((a, b) => Math.hypot(a.x - 70, (a.y - 52) * 1.6) - Math.hypot(b.x - 70, (b.y - 52) * 1.6)).slice(0, nHi).map(d => d.i));
    const dots = dpos.map(d => `<i ${hiSet.has(d.i) ? 'class="hi" ' : ''}style="left:${d.x}%;top:${d.y}%"></i>`).join('');
    out.push({name: '내 버블 크기', sec: 's-atlas', html: `
      <div class="art rc-dots">${dots}</div>
      <span class="k">내 버블 크기</span>
      <h2 class="t">10개국 인기 영상 중<br>내 피드와 닮은 건</h2>
      ${atl ? `<div class="huge hi">${(atl.inside / atl.n * 100).toFixed(1)}<small>%</small></div>
      <p class="sub">${atl.n.toLocaleString()}개 중 ${atl.inside.toLocaleString()}개뿐이에요. 위 그림은 점 ${DOTS}개 중 ${nHi}개를 같은 비율로 칠한 거예요.</p>`
      : `<div class="huge hi">?</div><p class="sub">지도를 열면 바로 계산돼요.</p>`}
      <button class="rc-chip" data-go="s-atlas">지도 열어 보기</button>`});

    // 3. 가장 많은 분야 vs 평균 시청자
    const tTop = ts(top), tc = CAT_COLOR[top];
    // 밝은 카테고리 색(모래색·노랑·연두 등) 위에서는 흰 글자가 안 읽혀서 어두운 글자로
    const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
    out.push({name: '제일 많이 나온 카테고리', pad: tTop != null, onfill: share(top) >= .36, inkdark: lum(tc) > .27, sec: 's-report', html: `
      <div class="art"><i style="position:absolute;inset:auto 0 0 0;height:${pc(share(top))}%;background:${tc}"></i>
        ${tTop != null ? `<i class="rc-band" style="background:${shade(tc, .55)}">평균 시청자는 ${esc(nameOf(top))} ${pc(tTop)}%</i>` : ''}</div>
      <span class="k">제일 많이 나온 카테고리</span>
      <h2 class="t">내 피드의 주인공은<br>${catTag(top)}</h2>
      <div class="huge">${pc(share(top))}<small>%</small></div>
      <p class="sub">${tTop != null ? (share(top) >= tTop ? `평균 시청자보다 ${(share(top) / tTop).toFixed(1)}배 많이 나와요.` : `평균 시청자(${pc(tTop)}%)보다는 적게 나와요.`) : `피드 ${n}개 중 ${A.catCount[top]}개예요.`}</p>`});

    // 4. 나와 남들 (평균 시청자와 비교)
    {
      // 차이 막대: 가운데 0에서 오른쪽 = 내 피드에 더 많음, 왼쪽 = 평균 시청자가 더 많이 봄.
      // 막대 길이 = 화면에 적힌 두 비율(반올림한 %)의 차이(%p). 양쪽 눈금은 같은 크기(±mx)라 좌우가 왜곡되지 않는다
      const all = ids.filter(id => ts(id) != null).map(id => ({id, a: pc(share(id)), b: pc(ts(id) || 0)})).map(r => ({...r, d: r.a - r.b})).filter(r => r.d);
      // 차이가 큰 순서로 8개. 8번째와 차이가 같은 카테고리는 함께 넣는다(같은 −4%p인데 하나만 빠지지 않게).
      // 그래서 10개를 넘으면 그 같은 값 묶음을 통째로 뺀다 — 어느 쪽이든 같은 값이 갈라지지 않는다
      const byAbs = [...all].sort((x, y) => Math.abs(y.d) - Math.abs(x.d) || x.id - y.id);
      let nShow = Math.min(8, byAbs.length);
      if (nShow < byAbs.length && Math.abs(byAbs[nShow].d) === Math.abs(byAbs[nShow - 1].d)){
        const tie = Math.abs(byAbs[nShow - 1].d), upTo = byAbs.filter(r => Math.abs(r.d) >= tie).length, above = byAbs.filter(r => Math.abs(r.d) > tie).length;
        nShow = upTo <= 10 || !above ? Math.min(upTo, 12) : above;
      }
      const rows = byAbs.slice(0, nShow).sort((x, y) => y.d - x.d);
      const mine = rows.filter(r => r.d > 0), them = rows.filter(r => r.d < 0).reverse();
      const mx = Math.max(10, Math.ceil(Math.max(0, ...rows.map(r => Math.abs(r.d))) / 10) * 10);
      const pick = g => g.slice(0, 2).map(r => nameOf(r.id)).join('·').length <= 8 ? g.slice(0, 2) : g.slice(0, 1);   // 제목이 두 줄을 넘지 않게
      const names = g => pick(g).map(r => catTag(r.id)).join('·'), lastName = g => nameOf(pick(g).at(-1).id);
      const title = them.length && mine.length ? `평균은 ${names(them)},<br>내 피드는 ${names(mine)}`
        : them.length ? `평균 시청자는<br>${names(them)}${josa(lastName(them), '이', '가')} 더 많아요`
        : mine.length ? `내 피드엔<br>${names(mine)}${josa(lastName(mine), '이', '가')} 더 많아요`
        : '내 피드와 평균 시청자는<br>카테고리 비중이 같아요';
      const row = r => `<div class="r"><span class="nm"><i style="background:${CAT_COLOR[r.id]}"></i>${esc(nameOf(r.id))}</span>
        <div class="tr"><i class="bar" style="${r.d > 0 ? 'left:50%' : 'right:50%'};width:${Math.abs(r.d) / mx * 50}%;background:${CAT_COLOR[r.id]}"></i></div>
        <span class="v"><b>${r.d > 0 ? '+' : '−'}${Math.abs(r.d)}%p</b><small>${r.a}% · ${r.b}%</small></span></div>`;
      out.push({name: '남들과 다른 점', sec: 's-report', html: `
        <span class="k">남들과 다른 점</span>
        <h2 class="t">${title}</h2>
        <p class="sub">평균 시청자(CJ메조미디어 설문)와 카테고리 비중을 비교했어요. 막대 길이가 비중 차이(%p)예요.</p>
        <div class="rc-diff">
          <div class="r ax"><span class="nm"></span><div class="tr"><em style="left:0">−${mx}</em><em style="left:25%">−${mx / 2}</em><em style="left:50%">0</em><em style="left:75%">+${mx / 2}</em><em style="left:100%">+${mx}</em></div><span class="v"><b>차이(%p)</b><small>내 피드 · 평균</small></span></div>
          <div class="r dir"><span class="nm"></span><div class="tr"><span>← 평균 시청자에<br>더 많음</span><span>내 피드에<br>더 많음 →</span></div><span class="v"></span></div>
          <div class="rows">${rows.map(row).join('')}</div>
          ${all.length > rows.length ? `<p class="nt">차이가 큰 ${rows.length}개만 보여요. 나머지 ${all.length - rows.length}개는 차이가 ${Math.max(...all.filter(r => !rows.includes(r)).map(r => Math.abs(r.d)))}%p 이하예요. 설문에 없는 ${ids.filter(id => ts(id) == null).map(nameOf).join('·')}는 뺐어요.</p>` : ''}
        </div>`});
    }

    // 5. 채널
    const ch = (A.topChannels || []).filter(c => c?.name && shortName(c.name)).slice(0, 5);
    if (ch.length){
      const chMax = Math.max(1, ...ch.map(c => c.count || 0));
      out.push({name: '자주 나온 채널', sec: 's-report', html: `
            <span class="k">자주 나온 채널</span>
      <h2 class="t">알고리즘이 가장 자주<br>보여 준 채널</h2>
      <div class="rc-rank">${ch.map((c, i) => `<div><b>${i + 1}</b><span title="${esc(c.name)}">${esc(shortName(c.name))}</span><span>${c.count ? c.count + '번' : ''}</span><i class="rc-rbar" style="--w:${Math.max(12, Math.round((c.count || 0) / chMax * 100))}%"></i></div>`).join('')}</div>
      ${A.mainCountryShare != null ? `<p class="foot">피드 ${n}개 중 ${pc(A.mainCountryShare)}%가 ${esc(COUNTRY[A.mainCountry] || A.mainCountry || '한 나라')} 영상이에요.</p>` : ''}`});
    }

    // 6. 키워드: Gemini가 뽑은 관심사 키워드. 크기 = 중요도, 색 = 카테고리
    const kw = (A.keywords || []).filter(k => String(k?.w || '').trim()).slice().sort((a, b) => (b.n || 1) - (a.n || 1)).slice(0, 10);   // 중요도 높은 10개
    if (kw.length){
      const kmax = Math.max(...kw.map(k => k.n || 1)), kmin = Math.min(...kw.map(k => k.n || 1));
      // 워드클라우드: 중요한 낱말일수록 가운데로 (큰 것부터 가운데에 두고 양옆으로 번갈아)
      const cloud = kw.map((_, i) => i).sort((a, b) => (kw[b].n || 1) - (kw[a].n || 1)).reduce((o, i, j) => (j % 2 ? o.unshift(i) : o.push(i), o), []);
      const kwCat = k => {
        if (CATS[k.c]) return +k.c;                                   // 새 분석: Gemini가 정해 준 카테고리
        for (const [id, words] of Object.entries(typeof KW_CAT !== 'undefined' ? KW_CAT : {})) if (words.some(w => k.w.toUpperCase().includes(w.toUpperCase()))) return +id;   // 단어 사전
        const hit = {}; (A.feed || []).forEach(f => { if (f.t?.includes(k.w)) hit[f.cat] = (hit[f.cat] || 0) + 1; });
        const best = Object.keys(hit).sort((a, b) => hit[b] - hit[a])[0];
        return best && CATS[best] ? +best : null;                     // 그 단어가 들어간 피드 영상의 카테고리, 없으면 회색
      };
      const kc = kw.map(kwCat), used = [...new Set(kc.filter(c => c != null))];
      out.push({name: '관심사 키워드', sec: 's-report', html: `
        <span class="k">관심사 키워드</span>
        <h2 class="t">알고리즘이 읽어 낸<br>내 관심사</h2>
        <div class="rc-words">${cloud.map(i => { const k = kw[i];   // 글자 크기 = 중요도에 정비례 (0에서 시작. 가장 중요한 낱말이 46px)
          return `<span class="${kc[i] != null ? 'rc-cat' : 'rc-nocat'}" data-c="${kc[i] ?? ''}" title="${esc(k.w)}" style="font-size:${Math.max(14, Math.round(46 * (k.n || 1) / kmax))}px;${kc[i] != null ? `--c:${CAT_COLOR[kc[i]]};--cn:${CAT_NEON[kc[i]]}` : ''}">${esc(k.w)}</span>`; }).join('')}</div>
        <div class="rc-lg rc-kwlg">${used.slice(0, 6).map(id => `<span data-c="${id}"><i class="rc-cat" style="--c:${CAT_COLOR[id]};--cn:${CAT_NEON[id]}"></i>${esc(nameOf(id))}</span>`).join('')}</div>
        <p class="foot">글자 크기는 AI가 매긴 중요도(1~10)에 비례하고, 색은 카테고리예요.${kc.some(c => c == null) ? ' 회색은 카테고리를 정하기 어려운 단어예요.' : ''}</p>`});
    }

    // 7. 스펙트럼: 색 몇 가지 + 빠진 카테고리 이름 직접 표시
    const missing = ids.filter(id => !A.catCount[id]);
    const missHtml = missing.length
      ? `<div class="rc-miss">${missing.slice(0, 6).map(id => `<span>${esc(nameOf(id))}</span>`).join('')}${missing.length > 6 ? `<span class="more">외 ${missing.length - 6}개</span>` : ''}</div>`
      : '';
    out.push({name: '한 번도 안 나온 카테고리', sec: 's-spectrum', html: `
      <div class="art rc-stripes">${order.map(id => {
        const p = pc(share(id));
        const darkInk = lum(CAT_COLOR[id]) > .27;
        return `<i style="flex:${A.catCount[id]};background:${CAT_COLOR[id]};color:${darkInk ? '#111118' : '#fff'}" title="${esc(nameOf(id))} ${p}%">${p >= 14 ? `<em>${esc(nameOf(id).split('/')[0])}<small>${p}%</small></em>` : ''}</i>`;
      }).join('')}</div>
      <span class="k">한 번도 안 나온 카테고리</span>
      <h2 class="t">${order.length < ids.length ? `유튜브 ${ids.length}개 카테고리 중<br>내 피드엔 ${order.length}개만 있어요` : `유튜브 ${ids.length}개 카테고리가<br>내 피드에 다 나왔어요`}</h2>
      <p class="sub">${order.length < ids.length ? `${missing.length}개 카테고리는 한 번도 안 나왔어요. 아래 띠 너비가 피드 비중이에요.` : '그래도 몇 카테고리에 몰려 있는지는 아래 띠 너비로 보여요.'}</p>
      ${missHtml}
      <button class="rc-chip" data-go="s-spectrum">빠진 카테고리 채우러 가기</button>`});

    // 8. 다른 사람들 (고정관념 예측과 겹치는 정도: 07장 숫자를 그대로)
    const sim = parseInt($('simNum')?.textContent || '', 10);
    if (!isNaN(sim)) out.push({name: '나이·성별로 맞힌 내 피드', sec: 's-others', html: `
      
      <span class="k">나이·성별로 맞힌 내 피드</span>
      <h2 class="t">예상한 피드와 내 피드,<br>얼마나 겹칠까요?</h2>
      <div class="rc-venn" data-sim="${sim}"><i class="rc-c them"></i><i class="rc-c me"></i></div>
      <div class="rc-lg"><span><i class="them"></i>나이·성별로 예상한 피드</span><span><i class="me"></i>내 피드</span></div>
      <div class="huge">${sim}<small>%</small></div>
      <p class="sub">${sim >= 65 ? '예상과 거의 똑같은 피드예요.' : sim >= 50 ? '대체로 예상대로 흘러가고 있어요.' : sim >= 35 ? '절반쯤 맞았어요.' : '예상을 벗어난 피드예요.'}</p>
      <button class="rc-chip" data-go="s-others">어떻게 맞혔는지 보기</button>`});

    // 9. 피드 바꾸기
    out.push({name: '7일 루틴', sec: 's-restore', html: `
      <span class="k">7일 루틴</span>
      <h2 class="t">되고 싶은 모습을 고르면<br>7일 루틴을 짜 드려요</h2>
      <ul class="rc-rplan">
        <li><b>Day 1–2</b><span>새 관심사 채널 1~2개 구독하기</span></li>
        <li><b>Day 3–5</b><span>반대 영상 매일 10분씩 끝까지 보기</span></li>
        <li><b>Day 6–7</b><span>달라진 홈 피드 색깔 확인하기</span></li>
      </ul>
      <div class="rc-days">${[1, 2, 3, 4, 5, 6, 7].map(d => `<div style="--p:${Math.round(14 + d * 12)}%"><span>${d}일</span></div>`).join('')}</div>
      <p class="sub">하루에 몇 개씩만 바꿔 봐도, 7일 뒤 피드가 달라져요.</p>
      <button class="rc-chip" data-go="s-restore">7일 루틴 만들기</button>`});

    // 10. 편향 지수
    const b = Explore.bias(), b0 = Explore.bias(false), ex = (S.explored || []).length;
    const bLabel = b >= 60 ? '한쪽으로 강하게 쏠린 상태' : b >= 35 ? '몇 개 카테고리에 기울어진 상태' : '비교적 고루 퍼진 상태';
    const bTitle = !ex
      ? '처음 보는 카테고리 영상을 열면<br>편향 지수가 내려가요'
      : b < b0 ? `반대 영상 ${ex}개를 봤더니<br>편향 지수가 ${b0 - b} 내려갔어요`
      : b > b0 ? `반대 영상 ${ex}개를 봤더니<br>편향 지수가 ${b - b0} 올라갔어요`
      : `반대 영상 ${ex}개를 봤지만<br>편향 지수는 ${b} 그대로예요`;
    out.push({name: '편향 지수 변화', html: `
      <span class="k">편향 지수 변화</span>
      <h2 class="t">${bTitle}</h2>
      <span class="rc-btag">${bLabel}</span>
      <div class="huge sm">${ex && b !== b0 ? `${b0}<small>→</small>${b}` : b}</div>
      <div class="rc-meter"><i style="width:${b}%"></i>${ex ? `<b style="left:${b0}%"></b>` : ''}</div>
      <div class="rc-scale"><span>0 여러 카테고리가 고루</span><span>100 한 카테고리로 쏠림</span></div>
      <p class="sub">새 카테고리를 열수록 내려가고, 이미 많이 보던 분야를 더 보면 올라갈 수도 있어요.</p>
      <button class="rc-chip" data-tabgo="feed">반대 피드 보러 가기</button>`});

    // 11. 직접 해 보기: 아래 장에서 손으로 만져 볼 수 있는 것들 모음
    const acts = [
      ['s-atlas', '콘텐츠 지도 둘러보기', '10개국 영상 사이 내 자리'],
      ['btnBridge', '카테고리 사이에 다리 놓기', '낯선 카테고리까지 영상 5개로'],
      ['s-others', '나이·성별·MBTI 바꿔 보기', '예상 피드가 어떻게 바뀌는지'],
      ['mapBox', '친구 결과와 비교하기', '결과 코드로 지도에 나란히'],
      ['btnBrowse', '다른 사람 보고서 보기', '익명으로 올라온 알고리즘'],
      ['s-restore', '7일 루틴 만들기', '되고 싶은 모습으로 피드 바꾸기']
    ].filter(([id]) => $(id));
    out.push({name: '직접 해 보기', html: `
      <span class="k">직접 해 보기</span>
      <h2 class="t">카드로 본 것들,<br>직접 만져 볼 수 있어요</h2>
      <div class="rc-acts">${acts.map(([id, t, d]) => `<button class="rc-act" type="button" data-go="${id}"><b>${t}</b><span>${d}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`).join('')}</div>`});
    return out;
  }

  function render(){
    if (!Explore.state()) return;
    cards = build(); at = Math.min(at, cards.length - 1); busy = false;
    box.innerHTML = `
      <div class="rc-bars" role="tablist" aria-label="리캡 진행">${cards.map((c, i) => `<button role="tab" aria-label="${i + 1}번째 카드: ${esc(c.name)}"></button>`).join('')}</div>
      <div class="rc-row">
        <button class="rc-arrow" data-d="-1" aria-label="이전 카드">‹</button>
        <div class="rc-deck" aria-live="polite"></div>
        <button class="rc-arrow" data-d="1" aria-label="다음 카드">›</button>
      </div>
      <p class="rc-hint">카드를 잡아서 옆으로 던져 보세요<span class="kbd-only"> · ← → 키도 돼요</span></p>
      <p class="rc-more">↓ 아래로 내리면 장마다 자세히 볼 수 있어요</p>`;
    const deck = box.querySelector('.rc-deck');
    els = cards.map((c, i) => {
      const el = document.createElement('section');
      el.className = 'rc-card'; el.innerHTML = c.html;
      if (c.pad) el.classList.add('pad');
      if (c.onfill) el.classList.add('onfill');
      if (c.onfill && c.inkdark) el.classList.add('inkdark');
      if (c.inkdark) el.dataset.ink = 'dark';
      el.setAttribute('aria-label', `${i + 1} / ${cards.length} ${c.name}`);
      el.querySelectorAll('.rc-tlg span').forEach((x, j) => x.style.setProperty('--i', j));
      el.querySelectorAll('.rc-tiles i, .rc-rank div, .rc-words span, .rc-db .r, .rc-stripes i, .rc-days div, .rc-how li, .rc-act, .rc-rplan li').forEach((x, j) => x.style.setProperty('--i', j));
      deck.appendChild(el); return el;
    });
    $('recapToc').innerHTML = cards.map((c, i) => `<li><button data-i="${i}"><i></i>${esc(c.name)}</button></li>`).join('');
    // 안내 카드: 리캡에 처음 들어오면 맨 앞에. '리캡 시작하기'를 누르면 날아가고 첫 카드가 나온다
    const n = Explore.state().A.n;
    const intro = document.createElement('section');
    intro.className = 'rc-card rc-intro';
    intro.setAttribute('aria-label', '리캡 안내');
    intro.innerHTML = `
      <span class="k">내 알고리즘 리캡</span>
      <h2 class="t rc-en">What’s<br>in my<br><em>algorithm?</em></h2>
      <p class="sub">알고리즘은 그동안 나한테 뭘 보여 줬을까요?<br>홈 피드 ${n}개를 카드 ${cards.length}장에 담았어요.</p>
      <ul class="rc-how">
        <li><svg viewBox="0 0 24 24"><rect x="7" y="4" width="10" height="16" rx="2"/><path d="M3 12h3M4.5 10.5 3 12l1.5 1.5"/></svg><div><b>옆으로 넘기면 시작해요</b><span>카드를 잡아 던지거나 누르면 돼요<em class="kbd-only"> · ← → 키도 돼요</em></span></div></li>
        <li><svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg><div><b>더 알고 싶으면</b><span>카드 아래 버튼이나 스크롤로 자세한 장까지</span></div></li>
      </ul>
      <button class="rc-start" type="button">리캡 시작하기</button>`;
    intro.style.cursor = 'grab'; intro.style.touchAction = 'pan-y';
    deck.appendChild(intro);
    box.classList.toggle('intro', !started);
    intro.hidden = started;
    if (!started) requestAnimationFrame(() => intro.classList.add('live'));
    bind(deck); place(false);
    requestAnimationFrame(fitAll); document.fonts?.ready.then(fitAll);
  }

  // 글자가 카드 밖으로 나가지 않게: 큰 숫자·키워드·제목을 넘치는 만큼 줄인다
  function fit(card){
    card.classList.remove('fit1', 'fit2', 'fit3'); card.style.paddingBottom = '';
    card.querySelectorAll('.huge').forEach(el => el.style.fontSize = '');
    card.querySelectorAll('.rc-words span').forEach(el => el.hidden = false);
    const over = () => card.scrollHeight > card.clientHeight + 1;
    // 큰 숫자(35→30 같은)만 가로 폭에 맞춘다. 제목·이름·본문 글자 크기는 고정
    card.querySelectorAll('.huge').forEach(el => {
      let fs = parseFloat(getComputedStyle(el).fontSize), g = 30;
      while (g-- && fs > 48 && el.scrollWidth > el.clientWidth + 1){ fs *= .94; el.style.fontSize = fs + 'px'; }
    });
    // 세로로 넘치면: 키워드는 덜 나온 단어부터 빼고, 그다음 큰 숫자를 조금 줄인다
    const words = [...card.querySelectorAll('.rc-words span')].sort((a, b) => parseFloat(b.style.fontSize) - parseFloat(a.style.fontSize));   // 덜 중요한(작은) 낱말부터 뺀다
    while (over() && words.length > 3) words.pop().hidden = true;
    // 빠진 낱말의 카테고리는 범례에서도 뺀다
    const shown = new Set([...card.querySelectorAll('.rc-words span:not([hidden])')].map(s => s.dataset.c));
    card.querySelectorAll('.rc-kwlg span[data-c]').forEach(s => s.hidden = !shown.has(s.dataset.c));
    // 그래도 넘치면(사파리 도구 막대로 화면이 낮을 때 등) 줄 간격부터 촘촘하게 → 그다음 설명 문장을 뺀다. 막대 길이·축 눈금은 그대로
    if (over()) card.classList.add('fit1');
    if (over()) card.classList.add('fit2');
    if (over()) card.classList.add('fit3');   // 아주 낮은 화면: 제목·여백을 줄이고, 그래도 넘치는 목록·차트 줄은 카드 안에서 스크롤
    let g = 12;
    while (g-- && over()) card.querySelectorAll('.huge').forEach(el => el.style.fontSize = parseFloat(getComputedStyle(el).fontSize) * .94 + 'px');
  }
  // 바닥에 깔린 그림(색 띠·색칠한 면)은 글자 흐름과 따로 놓여서 넘침 검사에 안 걸린다 → 글자·단추 아래 끝을 재서 그림이 침범하지 않게 맞춘다
  function clear(card){
    const st = card.querySelector('.rc-stripes');
    const below = el => el.offsetTop + el.offsetHeight;
    if (st){
      st.style.height = '';
      const H = card.clientHeight, room = () => H - Math.max(...[...card.children].filter(e => e !== st && e.offsetHeight).map(below)) - 16;
      if (room() < 96) card.classList.add('fit1');
      if (room() < 96) card.classList.add('fit2');   // 아주 낮은 화면: 설명 문장을 빼고 띠 자리를 만든다
      st.style.height = Math.max(56, Math.min(H * .44, room())) + 'px';
    }
    const big = card.querySelector('.huge'), tint = card.querySelector('.art > i[style*="height"]'), fill = card.classList.contains('onfill') && tint;
    const sub = card.querySelector('.sub'); if (sub) sub.style.color = '';
    if (tint && !fill && sub){   // 칠한 면이 낮을 때(36% 미만): 숫자는 면에 걸친 채 두고, 색 위에 놓인 회색 설명만 읽히는 색으로 바꾼다
      const top = card.clientHeight * (1 - parseFloat(tint.style.height) / 100);
      if (sub.offsetTop + sub.offsetHeight / 2 > top) sub.style.color = card.dataset.ink === 'dark' ? '#111118' : '#fff';
    }
    if (fill && big){   // 흰 숫자가 색칠한 면 위로 삐져나오면 숫자를 줄인다
      let g = 14; const top = card.clientHeight * (1 - parseFloat(fill.style.height) / 100) + 10;
      while (g-- && big.offsetTop < top) big.style.fontSize = parseFloat(getComputedStyle(big).fontSize) * .93 + 'px';
    }
  }
  // 겹침 원: 원 크기는 남은 높이에 맞추고, 겹친 넓이 = 일치율 (원 하나 넓이 대비)
  // 일치율은 카테고리마다 두 비율 중 작은 쪽을 더한 값이라, 겹친 넓이로 그대로 그릴 수 있다
  const lens = c => { const t = Math.min(1, c / 2); return (2 * Math.acos(t) - 2 * t * Math.sqrt(1 - t * t)) / Math.PI; };  // 반지름 1인 두 원, 중심 거리 c일 때 겹친 넓이 비율
  function venn(card){
    const v = card.querySelector('.rc-venn'); if (!v) return;
    const f = Math.max(0, Math.min(1, (+v.dataset.sim || 0) / 100));
    let lo = 0, hi = 2; for (let i = 0; i < 40; i++){ const m = (lo + hi) / 2; lens(m) > f ? lo = m : hi = m; }
    const [a, b] = v.children, k = (lo + hi) / 4;   // 중심 거리 / 지름
    const d = Math.min(v.clientHeight, v.clientWidth / (1 + k) * .9);
    const total = d + d * k, x0 = (v.clientWidth - total) / 2;
    for (const c of [a, b]) Object.assign(c.style, {width: d + 'px', height: d + 'px'});
    a.style.left = x0 + 'px'; b.style.left = x0 + d * k + 'px';
  }
  let fitT;
  // 폰: 카드 높이를 '실제로 보이는' 높이에 맞춘다 (사파리 주소창·도구 막대, 아래 탭 막대에 카드 아래쪽이 가려지던 문제)
  function fitDeck(){
    const dk = box.querySelector('.rc-deck'); if (!dk) return;
    if (!(PHONE.matches && document.documentElement.classList.contains('rc-lock'))){ dk.style.height = dk.style.minHeight = ''; return; }
    const nav = $('mNav'), nr = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect() : null;   // 고정 위치라 offsetParent는 늘 null
    const vh = window.visualViewport ? visualViewport.height : innerHeight;
    const limit = Math.min(vh, nr && nr.height ? nr.top : vh);
    const h = Math.floor(limit - dk.getBoundingClientRect().top - 12);
    if (h > 200){ dk.style.height = h + 'px'; dk.style.minHeight = Math.min(380, h) + 'px'; }
  }
  function fitAll(){ fitDeck(); els.forEach(c => { fit(c); clear(c); venn(c); }); }
  window.visualViewport?.addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(() => { if (Tabs.current() === 'recap') fitAll(); }, 150); });
  // 모바일: 카드가 화면을 채우는 동안 아래 편향 지수 칩을 숨긴다 (style.css body.rc-inview)
  if ('IntersectionObserver' in window){
    const io = new IntersectionObserver(es => document.body.classList.toggle('rc-inview', es[0].isIntersecting && Tabs.current() === 'recap'), {threshold: .5});
    io.observe(box);
    // 탭을 바꾼 직후엔 교차 상태가 그대로라 콜백이 안 올 수 있다 → 다시 관찰해 지금 상태로 맞춘다 (리캡 카드 위에 칩이 남던 문제, 모바일 점검 12/18)
    addEventListener('ebutuoy:tab', () => { io.unobserve(box); io.observe(box); });
  }
  addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(() => { if (Tabs.current() === 'recap') fitAll(); }, 150); });

  function place(anim = true){
    els.forEach((el, i) => {
      const d = i - at;
      if (d >= 0) delete el.dataset.thrown;
      if (!el.dataset.thrown) el.style.transition = anim && !reduce ? 'transform .5s cubic-bezier(.2,.9,.25,1), opacity .35s' : 'none';
      el.style.zIndex = 100 - Math.abs(d);
      if (d < 0){ if (!el.dataset.thrown){ el.style.transform = 'translateX(-130%) rotate(-14deg)'; el.style.opacity = 0; } el.style.pointerEvents = 'none'; }
      else if (d === 0){ el.style.transform = 'none'; el.style.opacity = 1; el.style.pointerEvents = 'auto'; }
      else { el.style.transform = `translateY(${Math.min(d, 2) * -18}px) scale(${1 - Math.min(d, 2) * .05})`; el.style.opacity = d > 2 ? 0 : 1; el.style.pointerEvents = 'none'; }
      // 뒤 카드는 불투명하게(반투명이면 그 뒤 카드 색이 비쳐 잔상처럼 보임), 대신 살짝 어둡게
      el.style.setProperty('--dim', d > 0 ? (d === 1 ? .1 : .2) : 0);
      el.inert = d !== 0;
      if (d === 0 && !el.classList.contains('live')) { clearTimeout(el._rv); el._rv = setTimeout(() => at === i && reveal(el), anim && !reduce ? 110 : 0); }
      if (d > 0) el.classList.remove('live');   // 뒤에 쌓인 카드만 비운다 (날아가는 카드는 내용을 들고 나간다)
    });
    box.querySelectorAll('.rc-bars button').forEach((b, i) => { b.className = i < at ? 'done' : i === at ? 'now' : ''; b.setAttribute('aria-selected', i === at); });
    $('recapToc').querySelectorAll('button').forEach((b, i) => b.className = i < at ? 'done' : i === at ? 'now' : '');
    $('recapCnt').textContent = cards.length && started ? `${at + 1} / ${cards.length}` : '';
    if (!started) $('recapToc').querySelectorAll('button').forEach(b => b.className = '');
  }
  // 카드가 앞에 올 때 한 번: 요소들이 차례로 나타나고 큰 숫자는 0부터 올라간다
  function reveal(el){
    if (!started && !el.classList.contains('rc-intro')) return;
    // offsetWidth로 강제 배치하면 긴 페이지 전체를 다시 계산해서 한 프레임이 끊긴다 → 다음 프레임에 붙이기
    el.classList.remove('live'); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('live')));
    if (reduce) return;
    el.querySelectorAll('.huge').forEach(h => [...h.childNodes].filter(n => n.nodeType === 3 && /\d/.test(n.textContent)).forEach(n => {
      const end = n.textContent.trim(), v = parseFloat(end), dec = (end.split('.')[1] || '').length, t0 = performance.now(), D = 800;
      const step = now => { const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3); n.textContent = k < 1 ? (v * e).toFixed(dec) : end; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }));
  }
  function start(dir = -1){
    if (started) return;
    started = true;
    const intro = box.querySelector('.rc-intro'); box.classList.remove('intro');
    if (!intro) return place();
    intro.style.transition = reduce ? 'none' : 'transform .45s cubic-bezier(.3,.6,.4,1), opacity .35s';
    intro.style.transform = `translate(${dir * innerWidth * .9}px, -40px) rotate(${dir * 24}deg)`; intro.style.opacity = 0;
    setTimeout(() => { intro.hidden = true; }, reduce ? 0 : 450);
    els[at]?.classList.remove('live'); place();
  }
  function go(n){
    if (!started) start();
    n = Math.max(0, Math.min(cards.length - 1, n));
    if (n === at || busy) return;
    at = n; place(); box.querySelector('.rc-hint')?.classList.add('off');
  }
  function next(){ if (!started) return start(); if (at < cards.length - 1 && !busy) throwOut(els[at], 1.6); }
  function throwOut(el, v){
    busy = true;
    const speed = Math.max(1.2, Math.abs(v));
    const t = Math.max(.32, .6 / speed);
    el.dataset.thrown = 1;
    el.style.transition = reduce ? 'none' : `transform ${t}s cubic-bezier(.25,.7,.35,1), opacity ${t}s ease-in`;
    el.style.transform = `translate(${-innerWidth * .9}px, -40px) rotate(-24deg)`; el.style.opacity = 0;
    // 다음 카드는 바로 앞으로 (던진 카드가 날아가는 동안 함께 올라온다)
    busy = false; at += 1; place(); box.querySelector('.rc-hint')?.classList.add('off');
  }

  function bind(deck){
    // 지금 맨 앞 카드: 시작 전이면 안내 카드, 그 뒤엔 리캡 카드
    const front = () => started ? els[at] : box.querySelector('.rc-intro');
    const behind = () => started ? els[at + 1] : els[at];
    deck.addEventListener('pointerdown', e => {
      const el = front(); if (!el?.contains(e.target) || busy || e.target.closest('.rc-chip,.rc-act,.rc-start')) return;
      drag = {x: e.clientX, y: e.clientY, vx: 0, lx: e.clientX, lt: performance.now(), moved: false};
      try { el.setPointerCapture(e.pointerId); } catch {}; el.style.transition = 'none';
    });
    deck.addEventListener('pointermove', e => {
      if (!drag) return;
      const el = front(), dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now();
      drag.vx = (e.clientX - drag.lx) / Math.max(1, now - drag.lt); drag.lx = e.clientX; drag.lt = now;
      if (Math.abs(dx) > 4) drag.moved = true;
      el.style.transform = `translate(${dx}px, ${dy * .25}px) rotate(${dx * .05}deg) rotateY(${dx * .03}deg)`;
      const nx = behind(); if (nx && started){ const k = Math.min(1, Math.abs(dx) / 260); nx.style.transition = 'none'; nx.style.transform = `translateY(${-18 + 18 * k}px) scale(${.95 + .05 * k})`; nx.style.setProperty('--dim', .1 * (1 - k)); }
    });
    const release = e => {
      if (!drag) return;
      const el = front(), dx = e.clientX - drag.x, v = drag.vx, W = deck.clientWidth, moved = drag.moved; drag = null;
      const fling = Math.abs(dx) > W * .28 || Math.abs(v) > .55;
      // 안내 카드: 누르거나 어느 쪽으로든 던지면 시작
      if (!started){
        if (!moved || fling) return start(dx > 0 ? 1 : -1);
        el.style.transition = 'transform .45s cubic-bezier(.2,.9,.25,1)'; el.style.transform = 'none'; return;
      }
      if (!moved){ el.style.transform = 'none'; const r = deck.getBoundingClientRect(); return e.clientX > r.left + r.width * .4 ? next() : go(at - 1); }
      if (fling && dx < 0 && at < cards.length - 1) return throwOut(el, v);
      if (fling && dx > 0 && at > 0) return go(at - 1);
      place();
    };
    deck.addEventListener('pointerup', release);
    deck.addEventListener('pointercancel', release);
  }

  box.addEventListener('click', e => {
    if (e.target.closest('.rc-start')) return start();
    const a = e.target.closest('.rc-arrow'); if (a) return +a.dataset.d > 0 ? next() : go(at - 1);
    const bar = e.target.closest('.rc-bars button'); if (bar) return go([...bar.parentElement.children].indexOf(bar));
    const c = e.target.closest('.rc-chip,.rc-act'); if (!c) return;
    if (c.dataset.tabgo) return Tabs.show(c.dataset.tabgo);
    lock(false);
    const t = $(c.dataset.go); (t?.closest('.panel') || t)?.scrollIntoView({behavior: 'smooth', block: 'start'});
  });

  // 폰: 리캡 탭에선 화면을 고정하고 카드만 넘긴다. 카드의 버튼으로 아래 장에 갈 때만 풀고, 맨 위로 돌아오면 다시 고정
  const PHONE = matchMedia('(max-width: 640px)');
  let away = false;
  function lock(on){
    on = on && PHONE.matches && Tabs.current() === 'recap';
    document.documentElement.classList.toggle('rc-lock', on);
    if (on){ away = false; window.scrollTo({top: 0, behavior: 'instant'}); }
    requestAnimationFrame(() => { if (Tabs.current() === 'recap') fitAll(); });
  }
  addEventListener('ebutuoy:tab', e => lock(e.detail === 'recap'));
  PHONE.addEventListener?.('change', () => lock(true));
  addEventListener('scroll', () => {
    if (document.documentElement.classList.contains('rc-lock') || Tabs.current() !== 'recap') return;
    if (scrollY > 200) away = true; else if (away && scrollY < 4) lock(true);
  }, {passive: true});
  requestAnimationFrame(() => lock(true));
  // 카드의 '자세히' 단추로 아래 장에 내려갔을 때: 보던 리캡 카드로 돌아가는 단추
  const back = document.createElement('button');
  back.type = 'button'; back.setAttribute('aria-label', '리캡 카드로 돌아가기'); back.className = 'rc-back'; back.hidden = true;
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg><span>리캡 카드로 돌아가기</span>';
  document.body.append(back);
  const syncBack = () => { back.hidden = !(Tabs.current() === 'recap' && started && box.getBoundingClientRect().bottom < innerHeight * .35); };
  addEventListener('scroll', syncBack, {passive: true});
  addEventListener('ebutuoy:tab', syncBack);
  back.addEventListener('click', () => {
    back.hidden = true;
    if (PHONE.matches) lock(true); else box.scrollIntoView({behavior: 'smooth', block: 'start'});
  });
  // 리캡 탭 맨 끝 '표지로 돌아가기'가 숨겨진 artCover 대신 리캡 카드 덱으로 올라가게 (tabs.js보다 먼저 window 캡처에서 가로챔)
  const syncEndBtn = () => {
    const a = $('artEnd')?.querySelector('a[href="#article"], a[href="#artCover"]');
    if (a) a.textContent = Tabs.current() === 'recap' ? '↑ 리캡 카드로 돌아가기' : '↑ 표지로 돌아가기';
  };
  addEventListener('ebutuoy:tab', syncEndBtn);
  addEventListener('ebutuoy:render', () => setTimeout(syncEndBtn, 0));
  window.addEventListener('click', e => {
    if (Tabs.current() !== 'recap') return;
    const btn = e.target.closest?.('#artEnd a, #artEnd button');
    if (!btn || !/표지|돌아가기|맨 위/.test(btn.textContent || '')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (PHONE.matches) lock(true); else box.scrollIntoView({behavior: 'smooth', block: 'start'});
  }, true);
  $('recapToc').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    document.body.classList.remove('open');
    if (Tabs.current() !== 'recap') Tabs.show('recap');
    start(); go(+b.dataset.i); box.scrollIntoView({behavior: 'smooth', block: 'start'}); lock(true);
  });
  addEventListener('keydown', e => {
    if (Tabs.current() !== 'recap' || e.target.closest?.('input,select,textarea,[contenteditable]')) return;
    const r = box.getBoundingClientRect(); if (r.bottom < innerHeight * .4 || r.top > innerHeight * .6) return;
    if (e.key === 'ArrowRight' || (e.key === 'Enter' && !started && !e.target.closest?.('button,a'))){ e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft'){ e.preventDefault(); go(at - 1); }
  });

  // 리캡 탭에 들어올 때마다 최신 숫자로 (탐험·07장 입력·지도 계산이 바뀌었을 수 있음)
  addEventListener('ebutuoy:render', () => { at = 0; if (Tabs.current() === 'recap') render(); });
  addEventListener('ebutuoy:tab', e => { if (e.detail === 'recap') render(); });
  addEventListener('ebutuoy:atlas', () => { if (Tabs.current() === 'recap') render(); });
  addEventListener('ebutuoy:explore', () => { if (Tabs.current() === 'recap') render(); });

  return {render, go};
})();
