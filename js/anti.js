/* ───────── 반대 피드 v2 (12/21) ─────────
   아침마다 쌓는 영상 저장본(data/pool/, tools/collect_daily.py)을 먼저 쓰고, 모자랄 때만 YouTube 검색을 쓴다.
   주소에 ?v1 을 붙이면 예전 방식(app.js buildFeed)으로 돌아간다.

   칸 구성 (큰 종류 5개는 빙산 층과 같고, 그 아래 세부 유형이 이동훈 님이 정한 반대 방식)
   - same  · diff    같은 카테고리 안의 다른 것 (헬스→클라이밍, 주식→비트코인)
   - other · stance  같은 카테고리 안의 반대 입장 (정치 진보↔보수, 기술 낙관→비판, 내 아이돌→다른 그룹)
   - rookie· minor   내가 잘 아는 분야의 조회수 낮은 마이너 영상
   - rookie· fresh   내 분야에 방금 올라온 영상
   - cat   · far     평범한 시청자보다 내가 덜 보는 영역의 인기·재미 영상 (평균 반사: 목표 = 2×평균 − 나)
   - foreign         해외 인기
   점수 (v2): S = 100 × (0.45·의미 거리 + 0.25·카테고리 거리 + 0.15·입장 반대 + 0.15·익숙도 규칙)
     익숙도 규칙 P = f·n + (1−f)·(1−n)  (f = 그 카테고리를 내가 얼마나 보나, n = 영상의 비인기도)
       → 잘 아는 분야에선 마이너 영상, 모르는 분야에선 인기 영상이 높은 점수
   카드 등급: 세부 유형마다 등급 범위를 정하고 그 안에서 점수 순서로 (같은 카테고리에서 신화·전설은 2장까지)

   참고: Kaminskas & Bridge 2017(다양성·세렌디피티), Steck 2018(보정 추천 → 평균 반사),
         Oh et al. 2011(개인 인기 성향 → 익숙도 규칙), Abdollahpouri et al. 2019(인기 편향·롱테일),
         Garimella et al. 2017·Munson & Resnick 2010(반대 관점 잇기), Bail et al. 2018(반대 관점 노출의 역효과 → 같은 관심사 안에서 천천히),
         Zhang et al. 2012 Auralist(세렌디피티), Ribeiro et al. 2020(추천이 사람을 조금씩 옮긴다 → 징검다리를 반대 방향으로)
*/
const ANTI = (() => {
  const W = {sem: .45, cat: .25, st: .15, pop: .15};
  // 받침 있으면 '을', 없으면 '를' ('음악'을, '뉴스/정치'를)
  const eulReul = w => { const c = String(w).replace(/[^가-힣]/g, '').slice(-1); return c && (c.charCodeAt(0) - 0xAC00) % 28 ? '을' : '를'; };
  const SUB = {diff: '같은 관심사, 다른 것', stance: '반대 입장', minor: '내 분야 마이너', fresh: '방금 올라옴', far: '사각지대 인기', foreign: '해외 인기'};
  // 세부 유형별 카드 등급 범위 [최저, 최고] (0 일반 · 1 희귀 · 2 영웅 · 3 전설 · 4 신화)
  const BAND = {diff: [0, 1], minor: [1, 2], fresh: [1, 2], stance: [2, 3], foreign: [2, 3], far: [2, 4]};
  // 도박·토토 영상 (검색 결과와 저장본 모두). '알파벳'·'티벳'은 빼고
  const BAD = /토토|프로토|카지노|도박|배팅|베팅|(?<!알파|티)벳|단폴|바카라|슬롯|홀덤|19금|스포츠\s*분석|승부\s*예측|경기\s*예측|betting|casino|gambl/i;
  const fmtSec = n => { n = +n || 0; const h = Math.floor(n/3600), m = Math.floor(n%3600/60), s = String(n%60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  const toVideo = o => ({id: o.id, title: o.title, channel: o.channel, chId: o.chId, cat: +o.cat, views: +o.views || 0, at: o.at, secs: o.sec, dur: fmtSec(o.sec),
    thumb: `https://i.ytimg.com/vi/${o.id}/mqdefault.jpg`, desc: '', avatar: '', global: !!o.global, rg: o.rg || '', hot: o.hot || 0, sub: '', short: false, pool: true});

  /* ── 저장본 읽기 ── */
  let META, CH;
  const FILES = {};
  async function meta(){
    if (META !== undefined) return META;
    try { const r = await fetch('data/pool/meta.json', {cache: 'no-cache'}); META = r.ok ? await r.json() : null; } catch { META = null; }
    return META;
  }
  function file(name){
    return FILES[name] ||= fetch(`data/pool/${name}.json`).then(r => r.ok ? r.json() : null)
      .then(j => j ? j.v.map(r => toVideo(Object.fromEntries(j.cols.map((k, i) => [k, r[i]])))) : []).catch(() => []);
  }
  async function videos(cats, foreign){
    const lists = await Promise.all([...cats.map(c => file('kr_' + c)), foreign ? file('global') : Promise.resolve([])]);
    return lists.flat().filter(v => !(typeof DEAD !== 'undefined' && DEAD.has(v.id)));
  }
  // 채널 이름 → 채널 ID (검색 대신 저장본의 한국 채널 목록에서)
  async function channelId(name){
    if (CH === undefined){
      try { const j = await (await fetch('data/pool/channels.json')).json(); CH = {}; for (const [id, x] of Object.entries(j)) CH[norm(x[0])] = id; } catch { CH = null; }
    }
    return CH?.[norm(name)] || '';
  }

  /* ── 평균 반사: 평범한 시청자(설문 10개 나이·성별 평균) 기준으로 내가 덜 보는 영역 ── */
  function reflect(A){
    const n = A.n || 1, me = CAT_IDS.map(id => (A.catCount[id] || 0) / n);
    const groups = Object.values(STEREO.ageGender).flatMap(g => [g.남, g.여]).map(v => { const s = v.reduce((a, b) => a + b, 0) || 1; return v.map(x => x / s); });
    // 설문에 없는 카테고리(자동차·과학기술·코미디·사회)는 0이 되지 않게 바닥값을 둔다
    let avg = CAT_IDS.map((_, i) => Math.max(.03, groups.reduce((s, g) => s + g[i], 0) / groups.length));
    const sa = avg.reduce((a, b) => a + b, 0); avg = avg.map(x => x / sa);
    let anti = avg.map((a, i) => Math.max(0, 2 * a - me[i]));
    const s = anti.reduce((a, b) => a + b, 0) || 1; anti = anti.map(x => x / s);
    const max = Math.max(...me) || 1;
    return {me, avg, anti, fam: Object.fromEntries(CAT_IDS.map((id, i) => [id, me[i] / max]))};
  }

  /* ── 저장본에서 고르거나, 모자라면 검색 ── */
  let SEARCH = 0;
  // 저장본 낱말 찾기: 검색어 낱말의 60% 이상(최소 2개)이 제목·채널에 겹쳐야 고른다 ('인디'가 '인디언'에 걸리는 식의 엉뚱한 영상을 줄이려고)
  function wmatch(list, q){
    const ws = String(q || '').toLowerCase().split(/[\s,·/]+/).filter(w => w.length >= 2);
    const need = Math.min(ws.length, Math.max(2, Math.ceil(ws.length * .6)));
    return list.map(v => { const h = (v.title + ' ' + v.channel).toLowerCase(), t = v.title.toLowerCase(), m = ws.filter(w => h.includes(w));
        return {v, n: m.length, s: m.length * 2 + m.filter(w => t.includes(w)).length}; })
      .filter(x => x.n && x.n >= need).sort((a, b) => b.s - a.s).map(x => x.v);
  }
  async function findOrSearch(list, q, need, opt = {}){
    const hit = wmatch(list, q);
    if (hit.length >= need) return {items: hit, src: 'pool'};
    SEARCH++;
    const r = await ytTry('search', {part: 'snippet', type: 'video', q, maxResults: 25, regionCode: 'KR', relevanceLanguage: 'ko', safeSearch: 'moderate', videoDuration: 'medium', ...opt});
    const ids = (r.items || []).map(i => i.id?.videoId).filter(Boolean);
    const V = ids.length ? await videoDetails(ids) : {};
    return {items: [...hit, ...ids.map(id => V[id]).filter(v => v && !v.short && !BAD.test(v.title + ' ' + v.channel))], src: 'search'};
  }

  /* ── Gemini 한 번으로 후보 영상 채점: 의미 거리·입장 반대·품질·재미 ── */
  async function judge(A, cands){
    const P = A.plan?.persona || {};
    const lines = cands.map((v, i) => `${i}\t${CATS[v.cat] || ''}\t${v.title.slice(0, 70)}\t${v.channel.slice(0, 20)}`).join('\n');
    const prompt = `한 사람의 유튜브 추천 피드와, 그 사람에게 보여 줄 "반대 영상" 후보가 있다. 후보마다 점수를 매겨라.
[이 사람의 피드 영상 제목 일부] ${(A.titles || A.feed?.map(f => f.t) || []).slice(0, 50).join(' | ')}
[뚜렷한 쏠림] ${Object.entries(A.plan?.axes || {}).filter(([, x]) => x.ok).map(([k, x]) => k === '아이돌' ? `아이돌 '${x.name}'` : `${k} ${x.mean > 0 ? '+' : ''}${x.mean.toFixed(1)} (${k === '기술' ? '−1 비판 ~ 1 낙관' : '−1 진보 ~ 1 보수'})`).join(', ') || '없음 (입장이 없는 영상은 s=0)'}, 특징: ${(P.traits || []).map(t => t.t || t).join(', ')}
[후보: 번호, 카테고리, 제목, 채널]
${lines}

각 후보에 대해:
- d: 이 사람 피드와 내용이 얼마나 먼가 (0 거의 같은 주제 ~ 1 전혀 다른 세계)
- s: 이 사람의 입장(정치·기술 태도·좋아하는 대상)과 반대되는 정도 (0 입장 없음 또는 같은 편 ~ 1 정반대 입장). 입장이 없는 영상은 0
- q: 1 보여 줘도 되는 영상, 0 광고·도박·성인·혐오·사기·낚시성·조악한 짜깁기 영상
- f: 처음 보는 사람도 재밌게 볼 만한 정도 (0~1)
JSON만 출력: {"r":[[번호,d,s,q,f], ...]} 모든 후보를 빠짐없이, 숫자는 소수 한 자리.`;
    try {
      const r = await gemini([{text: prompt}]);
      const out = {};
      for (const x of (r.r || [])) if (Array.isArray(x) && cands[x[0]]) out[cands[x[0]].id] = {d: +x[1], s: +x[2], q: +x[3], f: +x[4]};
      return out;
    } catch (e){ console.warn('채점 실패', e); return {}; }
  }

  /* ── 반대 피드 만들기 ── */
  async function buildFeed(A){
    const M = await meta();
    if (!M || !M.total) return null;   // 저장본이 없으면 예전 방식으로
    SEARCH = 0;
    const R = reflect(A), P = A.plan || {}, today = M.made?.slice(0, 10) || new Date().toISOString().slice(0, 10);
    const mine = new Set((A.allChannels || []).map(norm));
    const top = CAT_IDS.filter(id => A.catCount[id]).sort((a, b) => A.catCount[b] - A.catCount[a]);
    // '잘 아는 분야' = 피드의 10% 이상(최소 3개)인 카테고리만 (12/21 피드백: 몇 개 안 나온 분야를 잘 안다고 보지 않음)
    const top3 = top.filter(id => A.catCount[id] >= Math.max(3, A.n * .1)).slice(0, 3);
    if (!top3.length && top.length) top3.push(top[0]);
    // 사각지대 (12/21 피드백으로 빡세게): 내 피드에 0~1개만 나온 카테고리만. 한 번도 안 나온 카테고리가 먼저, 그 안에서는 평균 반사 비중 순
    //  - 0개: 그 분야 최상위 인기 영상 (단, AI 채점에서 내 피드와 비슷한 내용이면 뺀다)
    //  - 1개: 그 분야 조회수 상위 10~50% (오늘 인기 차트에 오른 영상은 뺀다)
    let far = CAT_IDS.map((id, i) => ({id, w: R.anti[i], have: A.catCount[id] || 0})).filter(x => x.have <= 1 && x.w > 0)
      .sort((a, b) => (a.have - b.have) || (b.w - a.w)).slice(0, 6);
    if (far.length < 3) far = far.concat(CAT_IDS.map((id, i) => ({id, w: R.anti[i], have: A.catCount[id] || 0})).filter(x => x.have === 2 && x.w > 0).sort((a, b) => b.w - a.w)).slice(0, 3);
    LOG(`저장본 ${M.total.toLocaleString()}개 (${M.runs?.length || 1}일치, 마지막 ${today}) 에서 먼저 찾아요`, 'k');
    LOG('사각지대 (평균 반사): ' + far.map(x => `${CATS[x.id]} ${pct(x.w)}% (${x.have ? '내 피드에 ' + x.have + '개' : '한 번도 없음'})`).join(' · '), 'k');

    const all = await videos([...new Set([...CAT_IDS])], true);
    const clean = v => !BAD.test(v.title + ' ' + v.channel);
    const home = all.filter(v => !v.global && !mine.has(norm(v.channel)) && clean(v));
    const abroad = all.filter(v => v.global && !mine.has(norm(v.channel)) && clean(v));
    // 내 관심사 키워드: '같은 관심사, 다른 것'·사각지대 영상 제목에 이 낱말이 있으면 이미 보는 주제로 본다
    const myWords = (A.keywords || []).slice(0, 10).map(k => String(k.w || '').toLowerCase()).filter(w => w.length >= 2);
    // 제목 비교: 피드 영상 제목과 낱말이 몇 개 겹치나 (AI 채점이 '멀다'고 해도 제목이 거의 같으면 가까운 영상)
    const toks = t => new Set(String(t || '').toLowerCase().split(/[^0-9a-z가-힣]+/).filter(w => w.length >= 2));
    const feedToks = (A.titles || A.feed?.map(f => f.t) || []).map(toks);
    const overlap = v => { const t = toks(v.title); let best = 0; for (const f of feedToks){ let n = 0; for (const w of t) if (f.has(w)) n++; if (n > best) best = n; } return best; };
    // 조회수 백분위 (한국 저장본 기준) → 인기도
    const lv = home.map(v => Math.log10(v.views + 1)).sort((a, b) => a - b);
    const popOf = v => { const x = Math.log10(v.views + 1); let lo = 0, hi = lv.length; while (lo < hi){ const m = (lo + hi) >> 1; lv[m] < x ? lo = m + 1 : hi = m; } return lv.length ? lo / lv.length : .5; };
    const words = (A.keywords || []).slice(0, 15).map(k => k.w).join(' ');
    const pools = {same: [], other: [], cat: [], foreign: [], rookie: []};
    const jobs = [];

    // 같은 관심사, 다른 것: 검색어 4개 → 저장본에서 먼저
    for (const s of (P.sameDifferent || [])) jobs.push(findOrSearch(home, s.q, 6).then(r => {
      LOG(`같은 관심사, 다른 것 '${s.q}' → ${r.src === 'pool' ? '저장본' : '검색'} ${r.items.length}개`);
      pools.same.push({items: r.items, reason: s.reason, tag: s.q, sub: 'diff'});
    }));
    // 반대 입장: 정치·기술·아이돌 등 축마다
    for (const s of (P.otherPerspective || [])) jobs.push(findOrSearch(home, s.q, Infinity).then(r => {   // 반대 입장은 낱말로는 잘 안 맞아서 늘 검색
      LOG(`반대 입장${s.axis ? ' (' + s.axis + ')' : ''} '${s.q}' → ${r.src === 'pool' ? '저장본' : '검색'} ${r.items.length}개`);
      pools.other.push({items: r.items, reason: s.reason, tag: s.q, sub: 'stance', axis: s.axis || ''});
    }));
    await Promise.all(jobs);

    // 내 분야 마이너: 자주 보는 카테고리 안, 조회수 2,000 이하, 내 관심사 낱말이 겹치는 것부터
    const inTop = home.filter(v => top3.includes(v.cat));
    const low = inTop.filter(v => v.views <= CONFIG.ROOKIE_MAX_VIEWS);
    const minor = [...new Set([...poolMatch(low, words), ...shuffle(low)])].slice(0, 40);   // 관심사 키워드는 여러 개라 넓게 (poolMatch)
    if (minor.length) pools.rookie.push({items: minor, sub: 'minor', tag: '내 분야 마이너',
      reason: `내가 자주 보는 ${top3.map(c => `'${CATS[c]}'`).join('·')} 안에 있지만, 알고리즘이 인기 영상만 데려와서 닿지 않은 영상이에요.`});
    // 방금 올라옴: 내 분야에 이틀 안에 올라온 영상
    const since = new Date(Date.parse(today) - 2 * 864e5).toISOString().slice(0, 10);
    const freshL = inTop.filter(v => v.at >= since);
    const fresh = [...new Set([...poolMatch(freshL, words), ...freshL.sort((a, b) => (b.at > a.at) - (b.at < a.at))])].slice(0, 40);
    if (fresh.length) pools.rookie.push({items: fresh, sub: 'fresh', tag: '방금 올라옴',
      reason: '내 관심 분야에 방금 올라와서 아직 알고리즘이 누구에게 보여 줄지 정하지 않은 영상이에요.'});
    if (!pools.rookie.length && P.rookie?.q){   // 저장본에 없으면 예전처럼 검색 한 번
      const r = await findOrSearch(home.filter(v => v.views <= CONFIG.ROOKIE_MAX_VIEWS), P.rookie.q, 6, {order: 'date'});
      pools.rookie.push({items: r.items.filter(v => v.views <= CONFIG.ROOKIE_MAX_VIEWS), sub: 'minor', tag: P.rookie.q, reason: P.rookie.reason});
    }

    // 사각지대 인기: 평균 반사 비중만큼 칸을 나눠 준다. 그 카테고리에서 인기 차트에 오래 있었던·조회수 많은 영상부터
    const catSlots = CONFIG.SETS * CONFIG.LAYOUT.filter(k => k === 'cat').length;
    const wsum = far.reduce((s, x) => s + x.w, 0) || 1;
    for (const x of far){
      const inCat = home.filter(v => v.cat === x.id), avg = pct(R.avg[CAT_IDS.indexOf(x.id)]);
      let items, tier;
      if (x.have === 0){   // 아예 안 뜨는 분야: 최상위 인기 영상부터
        tier = 'top'; items = inCat.sort((a, b) => b.hot - a.hot || b.views - a.views).slice(0, 30);
      } else {             // 조금이라도 뜨는 분야: 조회수 상위 10~50%, 오늘 인기 차트 영상은 빼고
        tier = 'mid'; const byV = inCat.filter(v => !v.hot).sort((a, b) => b.views - a.views);
        items = byV.slice(Math.floor(byV.length * .1), Math.ceil(byV.length * .5)).slice(0, 30);
      }
      if (!items.length) continue;
      const pool = {items, sub: 'far', tier, tag: CATS[x.id],
        reason: x.have === 0
          ? `평범한 시청자는 '${CATS[x.id]}'${eulReul(CATS[x.id])} ${avg}% 보는데, 내 피드에는 하나도 없었어요. 이 분야에서 가장 많이 본 영상부터 보여 드려요.`
          : `평범한 시청자는 '${CATS[x.id]}'${eulReul(CATS[x.id])} ${avg}% 보는데, 내 피드에는 ${A.n}개 중 ${x.have}개뿐이었어요. 이 분야 사람들은 아는데 나는 모를 영상이에요.`};
      const k = Math.max(1, Math.round(catSlots * x.w / wsum / Math.max(1, items.length >= 3 ? 1 : 2)));
      for (let j = 0; j < Math.min(k, 4); j++) pools.cat.push(pool);   // 같은 묶음을 여러 번 넣어 칸 수를 비중에 맞춘다
    }
    // 해외: 나라마다 인기 영상
    const region = COUNTRY[A.mainCountry] ? A.mainCountry : 'KR';
    const byRg = {}; for (const v of abroad) (byRg[v.rg] ||= []).push(v);
    for (const rc of shuffle(Object.keys(byRg).filter(r => r && r !== region)).slice(0, CONFIG.SETS)){
      pools.foreign.push({items: byRg[rc].sort((a, b) => b.hot - a.hot || b.views - a.views).slice(0, 20), sub: 'foreign', tag: COUNTRY[rc] || rc,
        reason: `피드의 ${pct(A.mainCountryShare || 1)}%가 ${COUNTRY[region] || region} 영상이에요. 이건 지금 ${COUNTRY[rc] || rc}에서 많이 보는 영상이에요.`});
    }

    // 채점: 칸마다 앞쪽 후보만 Gemini에 보낸다 (한 번)
    const seen = new Set(), cands = [];
    for (const k in pools) for (const p of pools[k]) for (const v of p.items.slice(0, k === 'foreign' ? 5 : 12)) if (!seen.has(v.id)){ seen.add(v.id); cands.push(v); }
    LOG(`후보 ${cands.length}개를 Gemini로 채점 (의미 거리·반대 입장·품질·재미)`, 'h');
    const J = await judge(A, cands);
    const judged = Object.keys(J).length;
    if (judged) LOG(`채점 ${judged}개 · 품질 탈락 ${Object.values(J).filter(x => x.q < .5).length}개`, 'k');
    for (const v of cands){
      const j = J[v.id] || {}, f = R.fam[v.cat] ?? 0, n = 1 - popOf(v);
      const dSem = isFinite(j.d) ? j.d : (top3.includes(v.cat) ? .3 : .7), st = isFinite(j.s) ? j.s : 0;
      v.parts = {sem: dSem, cat: 1 - f, st, pop: f * n + (1 - f) * (1 - n)};
      v.score = Math.round(100 * (W.sem * v.parts.sem + W.cat * v.parts.cat + W.st * v.parts.st + W.pop * v.parts.pop));
      v.ok = !(j.q < .5); v.fun = isFinite(j.f) ? j.f : .5;
    }
    // 너무 가까운 영상 거르기: 채점에서 '거의 같은 주제'(의미 거리 0.4 미만)면 뺀다. 반대 입장 칸은 입장이 반대인 것(0.4 이상)만.
    // 거르고 3개가 안 남으면 그 검색어(묶음)는 통째로 뺀다 — 검색어 자체가 이미 보는 주제라는 뜻 (같은 종류의 다른 묶음이 있을 때만)
    // 12/21 피드백: 기준을 올림. 사각지대 '최상위' 묶음은 내 피드와 내용까지 아주 달라야(0.6 이상) 들어간다
    const MIN = {diff: ['sem', .5], far: ['sem', .5], minor: ['sem', .4], fresh: ['sem', .4], stance: ['st', .4]};
    const hasMyWord = v => myWords.some(w => v.title.toLowerCase().includes(w));
    const dropped = new Set();
    for (const k in pools) for (const p of pools[k]){
      let scored = p.items.filter(v => v.score !== undefined && v.ok);
      const m = MIN[p.sub];
      if (m){ const th = p.tier === 'top' ? .6 : m[1];
        const kept = scored.filter(v => v.parts[m[0]] >= th && !((p.sub === 'diff' || p.sub === 'far') && hasMyWord(v))
          && overlap(v) < (p.sub === 'stance' ? 3 : 2));
        if (kept.length >= 3) scored = kept;
        else if (pools[k].some(q => q !== p && q.sub === p.sub && q.items.length)){
          if (!dropped.has(p.tag)) LOG(p.sub === 'stance' ? `'${p.tag}' 묶음에서 입장이 반대인 영상을 찾지 못해 뺐어요` : `'${p.tag}' 묶음은 이미 보는 주제와 너무 가까워서 뺐어요`, 'dim');
          dropped.add(p.tag); scored = []; } }
      const key = v => v.score + (p.sub === 'far' ? 20 * v.fun : 0) + (p.tier === 'top' ? 10 * (1 - v.parts.pop) : 0) + (p.sub === 'stance' ? 20 * v.parts.st : 0);
      p.items = scored.sort((a, b) => key(b) - key(a)).filter(v => !v.short && !mine.has(norm(v.channel)));
    }
    for (const k in pools) pools[k] = pools[k].filter(p => p.items.length);

    // 저장본 영상은 채널 사진이 없어서 한 번에 받는다 (50개당 1단위)
    const sets = assembleV2(pools);
    const flat = sets.flat(), need = [...new Set(flat.filter(v => !v.avatar).map(v => v.chId).filter(Boolean))], av = {};
    for (let i = 0; i < need.length; i += 50){
      const r = await ytTry('channels', {part: 'snippet', id: need.slice(i, i + 50).join(',')});
      for (const c of (r.items || [])) av[c.id] = c.snippet?.thumbnails?.default?.url;
    }
    for (const v of flat) if (!v.avatar) v.avatar = av[v.chId] || '';
    grade(flat);
    sets.v2 = {search: SEARCH, judged, far: far.map(x => [x.id, x.w]), made: today};
    LOG(`반대 피드 v2: 검색 ${SEARCH}회 · 채점 ${judged}개`, 'k');
    return sets;
  }

  // 칸 조립: app.js assemble과 같지만 세부 유형·점수·이유를 붙인다
  function assembleV2(pools){
    const sets = assemble(pools);
    // 걸러져서 빈 칸은 남은 영상으로 채운다 (같은 관심사 → 마이너 → 반대 입장 → 해외 → 사각지대 순서: 인기 영상이 빈 칸을 메우지 않게)
    const used = new Set(sets.flat().map(v => v.id)), full = CONFIG.LAYOUT.length;
    const spare = [];
    for (const k of ['same', 'rookie', 'other', 'foreign', 'cat']) for (const p of (pools[k] || [])) for (const v of p.items) if (!used.has(v.id)) spare.push([k, p, v]);
    while (sets.length < CONFIG.SETS && spare.length) sets.push([]);
    for (const set of sets) while (set.length < full && spare.length){
      const [k, p, v] = spare.shift(); if (used.has(v.id)) continue; used.add(v.id);
      set.push({...v, kind: k, tag: p.tag, reason: p.reason});
    }
    for (const set of sets) for (const v of set){
      const p = (pools[v.kind] || []).find(p => p.tag === v.tag) || {};
      v.sub = p.sub || ''; v.axis = p.axis || '';
      v.label = (SUB[v.sub] || KIND[v.kind]) + (v.axis ? ' · ' + v.axis : (v.kind === 'cat' || v.kind === 'foreign') ? ' · ' + v.tag : '');
      if (v.kind === 'rookie') v.reason = `조회수 ${views(v.views)} · ${ago(v.at)}. ${p.reason || ''}`;
    }
    return sets;
  }
  // 카드 등급: 세부 유형마다 범위 안에서 점수 순서로. 같은 카테고리에 신화·전설은 2장까지
  function grade(flat){
    const by = {};
    for (const v of flat) (by[v.sub || v.kind] ||= []).push(v);
    for (const [sub, list] of Object.entries(by)){
      const [lo, hi] = BAND[sub] || [0, 1];
      list.sort((a, b) => (b.score || 0) - (a.score || 0));
      list.forEach((v, i) => {
        const q = i / Math.max(1, list.length);
        v.r = hi - lo === 2 ? (q < .15 ? hi : q < .5 ? hi - 1 : lo) : (q < .5 ? hi : lo);
      });
    }
    const top = {};
    for (const v of flat.sort((a, b) => (b.score || 0) - (a.score || 0))) if (v.r >= 3){ top[v.cat] = (top[v.cat] || 0) + 1; if (top[v.cat] > 2) v.r = 2; }
  }

  return {buildFeed, channelId, reflect, meta, videos, findOrSearch, SUB};
})();
