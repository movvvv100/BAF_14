'use strict';
/* ═════════════════════════════════════════════════════════════
   ebuTuoY 앱: 업로드 → 분석 → 거울·반전 → 반대 피드
   시각화(4~6단계)는 viz.js가 그립니다.
   ═════════════════════════════════════════════════════════════ */

/* ───────── 유틸 ───────── */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k){ try { return localStorage.getItem('ebutuoy.'+k) || ''; } catch { return ''; } },
  set(k,v){ try { localStorage.setItem('ebutuoy.'+k, v); } catch {} },
  del(k){ try { localStorage.removeItem('ebutuoy.'+k); } catch {} }
};
const shuffle = a => { a = a.slice(); for (let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; };
const norm = s => String(s||'').toLowerCase().replace(/\s+/g,'');
const pct = x => Math.round(x*100);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function LOG(text, cls){ if (typeof Stage !== 'undefined') Stage.log(text, cls); }   // 분석 화면에 한 줄 쏟아내기
function views(n){ n=+n||0; if(n>=1e8) return (n/1e8).toFixed(1).replace(/\.0$/,'')+'억회'; if(n>=1e4) return (n/1e4).toFixed(n>=1e5?0:1).replace(/\.0$/,'')+'만회'; if(n>=1e3) return (n/1e3).toFixed(1).replace(/\.0$/,'')+'천회'; return n+'회'; }
function ago(iso){ const d=(Date.now()-new Date(iso))/864e5; if(d<1) return Math.max(1,Math.round(d*24))+'시간 전'; if(d<30) return Math.round(d)+'일 전'; if(d<365) return Math.round(d/30)+'개월 전'; return Math.round(d/365)+'년 전'; }
function secs(iso){ const m=/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso||''); return m ? (+m[1]||0)*3600 + (+m[2]||0)*60 + (+m[3]||0) : 0; }
function dur(iso){ const m=/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso||''); if(!m) return ''; const h=+m[1]||0, mi=+m[2]||0, s=+m[3]||0; return (h? h+':'+String(mi).padStart(2,'0') : mi)+':'+String(s).padStart(2,'0'); }

/* ───────── API ───────── */
async function gemini(parts){
  const key = KEYS.gemini;
  const models = [...new Set([CONFIG.MODEL,'gemini-3.5-flash-lite','gemini-3.8-flash','gemini-flash-lite-latest'])];
  const body = JSON.stringify({contents:[{role:'user',parts}], generationConfig:{responseMimeType:'application/json',temperature:0.3}});
  let last;
  for (const m of models){
    for (let attempt=0; attempt<3; attempt++){
      let r, j = {};
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {method:'POST', headers:{'Content-Type':'application/json','x-goog-api-key':key}, body});
        j = await r.json().catch(()=>({}));
      } catch(e){ last = new Error('Gemini에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'); await sleep(1500); continue; }
      if (r.ok){
        const text = (j.candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');
        try { return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g,'')); }
        catch { last = new Error('Gemini 응답을 해석하지 못했습니다. 다시 시도해 주세요.'); continue; }
      }
      last = new Error(`Gemini 오류 (${m}, ${r.status}): ${j.error?.message||'알 수 없는 오류'}`);
      if (r.status===400 || r.status===401 || r.status===403) throw last;
      if (r.status===500 || r.status===503){ await sleep(2000*(attempt+1)); continue; }
      break;
    }
  }
  throw last;
}
let ytUnits = {search:0, other:0};
async function yt(path, params){
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?`+new URLSearchParams({...params,key:KEYS.youtube}));
  ytUnits[path==='search'?'search':'other']++;
  const j = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(`YouTube 오류 (${path}, ${r.status}): ${j.error?.message||''}`);
  return j;
}
const ytTry = (path, params) => yt(path, params).catch(e => { console.warn(e.message); return {items:[]}; });

/* ───────── 1단계: 캡처 읽기 + 성향 분석 ───────── */
const images = []; // {b64, url} — 이번 접속 중에만 메모리에 둠
function fileToJpeg(file){
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 1600/Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width*s); c.height = Math.round(img.height*s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      // 평균 밝기(0~1): 흰 화면이면 높고 다크모드면 낮다
      const t = document.createElement('canvas'); t.width = 64; t.height = 36;
      const tc = t.getContext('2d'); tc.drawImage(c, 0, 0, 64, 36);
      const px = tc.getImageData(0, 0, 64, 36).data; let L = 0;
      for (let i=0;i<px.length;i+=4) L += (0.2126*px[i] + 0.7152*px[i+1] + 0.0722*px[i+2]) / 255;
      const data = c.toDataURL('image/jpeg', 0.82);
      res({b64: data.split(',')[1], url: data, w: img.width, h: img.height, lum: L/(px.length/4)});
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('이미지를 읽지 못했습니다: '+file.name)); };
    img.src = url;
  });
}
async function readScreens(){
  const prompt = `다음 이미지들은 한 사용자의 PC 유튜브 홈 화면(추천 피드) 캡처다. 구독 목록 캡처가 섞여 있을 수 있다.
1) 추천 피드에 보이는 모든 영상의 제목과 채널명을 빠짐없이 읽어라. 같은 영상은 한 번만. 광고는 제외. 글자가 잘려 있으면 보이는 만큼만 적는다. 없는 영상을 지어내지 마라.
2) 각 영상에 유튜브 카테고리 ID 하나를 붙여라. 가능한 ID: ${Object.entries(CATS).map(([k,v])=>k+'='+v).join(', ')}
3) 각 영상의 제작 국가를 ISO 2자리 코드로 추정하라(한국어 영상이면 KR).
4) 구독 목록 캡처가 있으면 채널명을 subscriptions에 적어라(없으면 빈 배열).
5) 전체를 보고 이 사용자의 관심사를 분석하라.
JSON만 출력:
{"videos":[{"t":"제목","ch":"채널명","cat":20,"cc":"KR"}],
 "subscriptions":["채널명"],
 "keywords":[{"w":"관심사 키워드(명사, 채널명 제외)","n":1에서 10 사이 중요도}],
 "summary":"이 사용자의 알고리즘이 어떤 모습인지 2~3문장. '당신의 피드는'으로 시작.",
 "traits":["짧은 특징 태그 4~6개 (예: 게임 실황 위주, 국내 영상 편중)"],
 "mainCountry":"가장 많은 제작 국가 코드",
 "politics":{"detected":시사·정치 영상이 3개 이상이면 true,"note":"detected일 때만: 어떤 관점의 채널이 많은지 중립적으로 한 문장, '~로 추정'으로 끝낼 것"}}
keywords는 30~40개.`;
  const parts = [{text: prompt}, ...images.map(i => ({inline_data:{mime_type:'image/jpeg', data:i.b64}}))];
  const r = await gemini(parts);
  if(!Array.isArray(r.videos) || !r.videos.length) throw new Error('캡처에서 영상을 찾지 못했습니다. 유튜브 홈 화면 캡처가 맞는지 확인해 주세요.');
  return r;
}
function summarize(raw){
  const vids = raw.videos.filter(v => v && v.t);
  const n = vids.length, catCount = {}, chCount = {}, ccCount = {};
  for (const v of vids){
    const c = CATS[v.cat] ? v.cat : 22; v.cat = c; catCount[c] = (catCount[c]||0)+1;
    if (v.ch) chCount[v.ch] = (chCount[v.ch]||0)+1;
    const cc = (v.cc||'').toUpperCase(); if(cc) ccCount[cc] = (ccCount[cc]||0)+1;
  }
  const chans = Object.entries(chCount).sort((a,b)=>b[1]-a[1]);
  const top3 = chans.slice(0,3).reduce((s,c)=>s+c[1],0)/n;
  let H = 0; for (const c of Object.values(catCount)){ const p=c/n; H -= p*Math.log(p); }
  const mainCountry = (raw.mainCountry||'').toUpperCase() || (Object.entries(ccCount).sort((a,b)=>b[1]-a[1])[0]||['KR'])[0];
  return {
    n, catCount, mainCountry, mainCountryShare: (ccCount[mainCountry]||0)/n,
    diversity: Math.round(H/Math.log(Object.keys(CATS).length)*100), top3Share: top3,
    topChannels: chans.slice(0, CONFIG.TOP_CHANNELS).map(([name,count])=>({name,count})),
    allChannels: chans.map(c=>c[0]).concat(raw.subscriptions||[]),
    subscriptions: raw.subscriptions||[],
    keywords: (raw.keywords||[]).filter(k=>k&&k.w).slice(0,40),
    summary: raw.summary||'', traits: raw.traits||[], politics: raw.politics||{detected:false},
    feed: vids.slice(0,24).map(v=>({t:v.t, ch:v.ch||'', cat:v.cat})),
    titles: vids.map(v=>v.t).slice(0,120)
  };
}

/* ───────── 2단계: 자주 나온 채널 깊이 보기 ───────── */
async function deepChannels(A){
  const found = [];
  for (const ch of A.topChannels){
    const s = await ytTry('search', {part:'snippet', type:'channel', q:ch.name, maxResults:1});
    const id = s.items?.[0]?.id?.channelId; if (id) found.push({ch, id});
    LOG(`채널 검색 '${ch.name}' (${ch.count}회 등장) → ${id ? '찾음' : '못 찾음'}`);
  }
  if (!found.length) return;
  const info = await ytTry('channels', {part:'snippet,statistics,contentDetails', id:found.map(f=>f.id).join(',')});
  const byId = Object.fromEntries((info.items||[]).map(i=>[i.id,i]));
  await Promise.all(found.map(async f => {
    const c = byId[f.id]; if(!c) return;
    f.ch.desc = (c.snippet?.description||'').slice(0,300); f.ch.id = f.id; f.ch.thumb = c.snippet?.thumbnails?.default?.url || '';
    f.ch.subs = +c.statistics?.subscriberCount||0;
    const up = c.contentDetails?.relatedPlaylists?.uploads;
    if (up){ const p = await ytTry('playlistItems', {part:'snippet', playlistId:up, maxResults:8}); f.ch.recent = (p.items||[]).map(i=>i.snippet.title); }
    LOG(`  ${f.ch.name} · 구독자 ${views(f.ch.subs).replace('회','명')} · 최근 영상 ${(f.ch.recent||[]).length}개${f.ch.recent?.[0] ? ` · "${f.ch.recent[0]}"` : ''}`);
  }));
}
async function trendDist(region){
  const t = await ytTry('videos', {part:'snippet', chart:'mostPopular', regionCode:region, maxResults:50});
  if (!t.items?.length) return null;
  const d = {}; for (const i of t.items){ const c=+i.snippet.categoryId; if(CATS[c]) d[c]=(d[c]||0)+1; }
  return d;
}

/* ───────── 3단계: 채널 성향 + 반대 기준 ───────── */
async function makePlan(A){
  const catLine = Object.keys(CATS).map(id => `${CATS[id]} ${A.catCount[id]||0}개`).join(', ');
  const prompt = `한 사용자의 유튜브 추천 피드 분석 결과다. 이 사용자의 알고리즘과 "반대되는" 영상을 찾기 위한 기준을 만들어라.

[요약] ${A.summary}
[영상 ${A.n}개의 카테고리 분포] ${catLine}
[주 제작 국가] ${A.mainCountry}
[관심 키워드] ${A.keywords.map(k=>k.w).join(', ')}
[시사·정치] ${A.politics?.detected ? A.politics.note : '시사·정치 영상 거의 없음'}
[자주 나온 채널]
${A.topChannels.map(c=>`- ${c.name} (${c.count}회${c.subs?', 구독자 '+c.subs:''}) 소개: ${c.desc||'정보 없음'} / 최근 영상: ${(c.recent||[]).join(' | ')||'정보 없음'}`).join('\n')}
[구독 채널] ${A.subscriptions.join(', ')||'정보 없음'}
[피드 영상 제목 일부] ${A.titles.slice(0,60).join(' | ')}

JSON만 출력:
{"channels":[{"name":"위 채널명 그대로","tendency":"이 채널이 어떤 채널이고 어떤 성향·시청층인지 한 문장. 추정임을 드러낼 것"}],
 "sameDifferent":[{"q":"유튜브 검색어","reason":"이 사용자의 알고리즘에서 어떻게 한 걸음 벗어나는지 한 문장"}],
 "otherPerspective":[{"q":"유튜브 검색어","reason":"한 문장"}],
 "rookie":{"q":"유튜브 검색어","reason":"한 문장"},
 "unknownWorlds":[{"title":"짧은 제목","desc":"이 사용자가 모르는 세계를 한두 문장으로 소개"}],
 "closing":"이 사용자에게 건네는 마무리 두 문장. 왜 이런 영상들을 추천하는지."}

규칙:
- sameDifferent는 정확히 4개이고, 1번이 사용자 취향에 가장 가깝고 4번으로 갈수록 멀어지게 순서대로 쓴다.
  1~2번: 이 사용자가 피드에서 보면 눌러 볼 만큼 가깝지만 지금 피드에는 없는 바로 옆 주제(예: 해외 축구 → K리그·여자 축구, FPS → 전략 게임 대회).
  3~4번: 사용자가 많이 보는 카테고리 "안에서" 결이 꽤 다른 것(예: 개 영상 → 고양이, 축구 → 배구, FPS 게임 → 농사 게임).
  서로 다른 관심사에서 고를 것. 성별 고정관념으로 반대를 정하지 말 것.
- otherPerspective는 정확히 2개. 시사·정치 영상이 있으면 그와 다른 관점의 시사 콘텐츠를, 없으면 이 사용자와 다른 연령대·생활방식의 사람들이 즐겨 보는 주제를 고른다.
- rookie는 이 사용자가 보지 않는 주제 중 개인이 막 올린 영상이 많을 법한 짧은 검색어 2단어(예: 첫 브이로그, 자취 요리).
- 검색어는 사용자의 주 언어로 2~4단어, 실제로 유튜브에 치면 영상이 나올 법한 말.
- unknownWorlds는 3개. 특정 집단을 비하하거나 단정하지 말 것.`;
  const p = await gemini([{text: prompt}]);
  for (const c of (p.channels||[])){ const t = A.topChannels.find(x => norm(x.name)===norm(c.name)); if (t) t.tendency = c.tendency; }
  A.plan = {
    sameDifferent: (p.sameDifferent||[]).filter(x=>x&&x.q).slice(0,4),
    otherPerspective: (p.otherPerspective||[]).filter(x=>x&&x.q).slice(0,2),
    rookie: p.rookie?.q ? p.rookie : {q:'첫 브이로그', reason:'알고리즘이 거의 보여주지 않는 갓 시작한 채널입니다.'},
    unknownWorlds: (p.unknownWorlds||[]).slice(0,3), closing: p.closing||''
  };
}

/* ───────── 4단계: 반대 피드 만들기 ───────── */
function missingCats(A){
  const ids = Object.keys(CATS).map(Number).sort((a,b)=>(A.catCount[a]||0)-(A.catCount[b]||0));
  const zero = ids.filter(i=>!A.catCount[i]);
  return shuffle(zero.length>=4 ? zero : ids.slice(0,4)).slice(0,6);
}
async function videoDetails(ids){
  const V = {};
  for (let i=0;i<ids.length;i+=50){
    const r = await ytTry('videos', {part:'snippet,statistics,contentDetails', id:ids.slice(i,i+50).join(',')});
    for (const it of (r.items||[])) {
    V[it.id] = {
      id:it.id, title:it.snippet.title, channel:it.snippet.channelTitle, chId:it.snippet.channelId, desc:(it.snippet.description||'').replace(/\s+/g,' ').slice(0,160),
      thumb:it.snippet.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${it.id}/mqdefault.jpg`,
      views:+it.statistics?.viewCount||0, at:it.snippet.publishedAt, dur:dur(it.contentDetails?.duration), cat:+it.snippet.categoryId
    };
    // 쇼츠 판별: 3분 이하이거나 제목·설명에 #shorts (세로 썸네일이 잘려 보기 싫어서 제외)
    const v = V[it.id], sec = secs(it.contentDetails?.duration);
    v.short = it.contentDetails?.duration === 'P0D' || sec <= CONFIG.SHORTS_MAX_SEC || /#shorts?\b/i.test(it.snippet.title + ' ' + (it.snippet.description||''));
    }
  }
  // 채널 프로필 사진 (50개당 1단위)
  const chIds = [...new Set(Object.values(V).map(v => v.chId).filter(Boolean))], av = {};
  for (let i=0;i<chIds.length;i+=50){
    const r = await ytTry('channels', {part:'snippet', id:chIds.slice(i,i+50).join(',')});
    for (const c of (r.items||[])) av[c.id] = c.snippet?.thumbnails?.default?.url;
  }
  for (const v of Object.values(V)) v.avatar = av[v.chId] || '';
  return V;
}
async function buildFeed(A){
  const region = COUNTRY[A.mainCountry] ? A.mainCountry : 'KR';
  const lang = region==='KR' ? 'ko' : undefined;
  const mine = new Set((A.allChannels||[]).map(norm));
  const P = A.plan, pools = {same:[], other:[], cat:[], foreign:[], rookie:[]};
  const sp = q => { const o = {part:'snippet', type:'video', q, maxResults:25, regionCode:region, safeSearch:'moderate'}; if(lang) o.relevanceLanguage = lang; return o; };
  const ids = r => (r.items||[]).map(i=>i.id?.videoId||i.id).filter(x=>typeof x==='string');
  const jobs = [];
  P.sameDifferent.forEach((s, step) => jobs.push(ytTry('search', sp(s.q)).then(r => { LOG(`검색 '${s.q}' → 영상 ${ids(r).length}개`); pools.same.push({ids:ids(r), reason:s.reason, tag:s.q, step}); })));
  P.otherPerspective.forEach(s => jobs.push(ytTry('search', sp(s.q)).then(r => { LOG(`검색 '${s.q}' → 영상 ${ids(r).length}개`); pools.other.push({ids:ids(r), reason:s.reason, tag:s.q}); })));
  jobs.push(ytTry('search', {...sp(P.rookie.q), order:'date', maxResults:50, videoDuration:'medium', publishedAfter:new Date(Date.now()-30*864e5).toISOString()})
    .then(r => pools.rookie.push({ids:ids(r), reason:P.rookie.reason, tag:P.rookie.q})));
  let fallback = 0;
  for (const c of missingCats(A)){
    const cnt = A.catCount[c]||0;
    const reason = cnt ? `피드 ${A.n}개 중 '${CATS[c]}' 영상은 ${cnt}개뿐입니다. 다른 사람들은 지금 이걸 많이 봅니다.` : `피드 ${A.n}개 중 '${CATS[c]}' 영상은 하나도 없었습니다. 다른 사람들은 지금 이걸 많이 봅니다.`;
    jobs.push(yt('videos', {part:'id', chart:'mostPopular', regionCode:region, videoCategoryId:c, maxResults:30})
      .catch(() => (fallback++ < CONFIG.CAT_SEARCH_FALLBACK)
        ? ytTry('search', {part:'snippet', type:'video', videoCategoryId:c, regionCode:region, maxResults:25, videoDuration:'medium', publishedAfter:new Date(Date.now()-90*864e5).toISOString(), ...(lang?{relevanceLanguage:lang, q:CAT_Q[c]||CATS[c]}:{order:'viewCount'})})
        : {items:[]})
      .then(r => { const l = ids(r); LOG(`사각지대 '${CATS[c]}' 인기 영상 → ${l.length}개`); if (l.length) pools.cat.push({ids:l, reason, tag:CATS[c]}); }));
  }
  for (const rc of shuffle(CONFIG.FOREIGN.filter(r=>r!==region)).slice(0, CONFIG.SETS)){
    jobs.push(ytTry('videos', {part:'id', chart:'mostPopular', regionCode:rc, maxResults:20}).then(r => {
      const l = ids(r); LOG(`${COUNTRY[rc]} 실시간 인기 → ${l.length}개`); if (l.length) pools.foreign.push({ids:l, tag:COUNTRY[rc],
        reason:`피드의 ${pct(A.mainCountryShare)}%가 ${COUNTRY[region]||region} 영상입니다. 이건 지금 ${COUNTRY[rc]}에서 가장 많이 보는 영상이에요.`});
    }));
  }
  await Promise.all(jobs);

  const V = await videoDetails([...new Set(Object.values(pools).flat().flatMap(p=>p.ids))]);
  LOG(`영상 상세 정보 ${Object.keys(V).length}개 수신 (조회수·길이·채널)`);
  const used = new Set();
  for (const k in pools) for (const p of pools[k]){
    p.items = p.ids.map(id=>V[id]).filter(v => v && !v.short && !mine.has(norm(v.channel)));
    if (k==='rookie') p.items = p.items.filter(v=>v.views<=CONFIG.ROOKIE_MAX_VIEWS).sort((a,b)=>a.views-b.views);
  }
  const lowIds = new Set(), low = [];
  for (const k of ['same','other']) for (const p of pools[k]) for (const v of p.items) if (v.views<=CONFIG.ROOKIE_MAX_VIEWS && !lowIds.has(v.id)){ lowIds.add(v.id); low.push({...v, src:p.tag}); }
  if (low.length){
    for (const k of ['same','other']) for (const p of pools[k]) p.items = p.items.filter(v=>!lowIds.has(v.id));
    pools.rookie.push({items:low.sort((a,b)=>a.views-b.views), tag:'신인', reason:'알고리즘이 거의 보여주지 않는, 아직 본 사람이 거의 없는 영상입니다.'});
  }
  // 후보 모으기: 풀마다 앞쪽 14개까지
  const cands = [], seenId = new Set();
  for (const k in pools) for (const p of pools[k]) for (const v of p.items.slice(0, 14)){
    if (seenId.has(v.id)) continue; seenId.add(v.id);
    cands.push({...v, kind:k, tag:p.tag, grp:v.src||p.tag, step:p.step, reason: k==='rookie' ? `조회수 ${views(v.views)}. ${p.reason}` : p.reason});
  }
  if (!cands.length) throw new Error('반대 영상을 가져오지 못했습니다. YouTube API 한도를 확인해 주세요.');
  await scoreDistance(A, cands);
  const sets = ladder(cands);
  sets.forEach((set, i) => LOG(`${i+1}단계 ${STEPS[i]||''} · 거리 ${set[0].d}~${set[set.length-1].d}`));
  return sets;
}
/* ───────── 내 알고리즘과의 거리 (0 = 내 피드 그대로, 100 = 정반대) ───────── */
const STEPS = ['한 걸음 옆','조금 낯선','낯선','아주 낯선','정반대'];
const KIND_PRIOR = {same:.2, other:.5, rookie:.55, cat:.7, foreign:.8};
// 계산으로 바로 내는 거리: 카테고리 비중, 관심 키워드 겹침, 언어, 후보 종류
function roughDistance(A, v){
  const maxS = Math.max(...CAT_IDS.map(id => A.catCount[id]||0)) || 1;
  const cat = 1 - (A.catCount[v.cat]||0)/maxS;
  const text = norm((v.title||'') + ' ' + (v.desc||''));
  const hits = (A.keywords||[]).filter(k => norm(k.w).length > 1 && text.includes(norm(k.w))).length;
  const kw = Math.max(0, 1 - hits*.4);
  const lang = (A.mainCountry||'KR')==='KR' && !/[가-힣]/.test(v.title||'') ? 1 : 0;
  const prior = v.kind==='same' && v.step!=null ? .08 + v.step*.1 : (KIND_PRIOR[v.kind] ?? .5);
  return Math.round(100*(.35*cat + .25*kw + .15*lang + .25*prior));
}
// Gemini가 제목·채널을 읽고 매긴 거리와 계산 거리를 7:3으로 섞는다
async function scoreDistance(A, cands){
  cands.forEach(v => v.d0 = roughDistance(A, v));
  LOG(`후보 ${cands.length}개의 '내 알고리즘과의 거리' 채점`, 'h');
  const feedTitles = (A.titles || (A.feed||[]).map(f => f.t)).slice(0, 40);
  const prompt = `한 사용자의 유튜브 추천 피드와, 그 피드에 없던 후보 영상 목록이다. 후보 영상마다 이 사용자의 알고리즘(취향)에서 얼마나 먼지 0~100 점수를 매겨라.

[사용자 요약] ${A.summary||''}
[많이 본 카테고리] ${CAT_IDS.filter(id => A.catCount[id]).sort((a,b)=>A.catCount[b]-A.catCount[a]).map(id => `${CATS[id]} ${A.catCount[id]}개`).join(', ')}
[관심 키워드] ${(A.keywords||[]).map(k=>k.w).join(', ')}
[자주 나온 채널] ${(A.topChannels||[]).map(c=>c.name).join(', ')}
[피드 영상 제목] ${feedTitles.join(' | ')}

[후보 영상]
${cands.map((v,i) => `${i}. [${CATS[v.cat]||'기타'}] ${v.title} — ${v.channel}`).join('\n')}

점수 기준:
0 = 지금 피드에 그대로 떠도 어색하지 않음
25 = 관심사 바로 옆이라 이 사용자가 눌러 볼 만함
50 = 관심사와 겹치는 부분이 조금 있음
75 = 접점이 거의 없음
100 = 이 사용자가 가장 관심 없을 영상
카테고리 이름만 보지 말고 주제, 분위기, 시청층, 언어를 함께 보라.
JSON만 출력: {"d":{"0":점수,"1":점수,...}} 모든 번호를 빠짐없이.`;
  let g = null;
  Stage.heartbeat(['제목과 내 관심 키워드 대조 중','채널 분위기 비교 중','시청층 겹침 추정 중','가까운 순서로 줄 세우는 중']);
  try { g = (await gemini([{text: prompt}]))?.d; } catch(e){ console.warn(e); }
  Stage.stopBeat();
  let n = 0;
  cands.forEach((v, i) => {
    const raw = g ? (Array.isArray(g) ? g[i] : (g[i] ?? g[String(i)])) : null, x = Number(raw);
    if (raw != null && Number.isFinite(x)){ n++; v.d = Math.round(.7*Math.max(0, Math.min(100, x)) + .3*v.d0); }
    else v.d = v.d0;
    v.dr = v.d0; delete v.d0;
  });
  LOG(n ? `Gemini 채점 ${n}개 + 계산 거리로 보정` : 'Gemini 채점 실패 · 계산 거리만 사용', n ? 'k' : 'dim');
}
// 가까운 것부터 먼 것까지 고르게: 후보를 거리 순으로 줄 세운 뒤 60칸에 고르게 나눠 뽑는다
// (Gemini 점수가 몇 개 값에 몰려도 순위로 나누면 단계가 고르게 벌어진다)
const KIND_CAP = {same:7, other:4, cat:4, foreign:3, rookie:3};
function ladder(cands){
  const per = CONFIG.LAYOUT.length, total = Math.min(cands.length, per*CONFIG.SETS);
  const list = cands.slice().sort((a,b) => a.d - b.d || a.dr - b.dr), N = list.length;
  list.forEach((v, i) => v.r = N > 1 ? i/(N-1) : 0);
  const used = new Set(), chUsed = new Set(), out = [];
  for (let j=0; j<total; j++){
    const t = total > 1 ? j/(total-1) : 0, start = j - j%per, grpN = {}, kindN = {};
    for (let q=start; q<j; q++){ grpN[out[q].grp] = (grpN[out[q].grp]||0) + 1; kindN[out[q].kind] = (kindN[out[q].kind]||0) + 1; }
    // 한 묶음 안에서 같은 검색어·나라·카테고리는 2개, 종류별 개수도 제한, 채널은 전체에서 1개 (모자라면 조건을 푼다)
    let best = null;
    for (const strict of [2, 1, 0]){
      let bc = Infinity;
      for (const v of list){
        if (used.has(v.id)) continue;
        if (strict >= 1 && ((grpN[v.grp]||0) >= (strict === 2 ? 2 : 3) || chUsed.has(norm(v.channel)))) continue;
        if (strict === 2 && (kindN[v.kind]||0) >= (KIND_CAP[v.kind] || 4)) continue;
        const c = Math.abs(v.r - t);
        if (c < bc){ bc = c; best = v; }
      }
      if (best) break;
    }
    if (!best) break;
    used.add(best.id); chUsed.add(norm(best.channel)); out.push(best);
  }
  const sets = [];
  for (let i=0; i<out.length; i+=per) sets.push(out.slice(i, i+per).sort((a,b) => a.d - b.d || a.r - b.r).map(({r, dr, grp, src, ...v}) => v));
  return sets;
}
function placeholderFeed(A){
  const P = A.plan, mk = (kind, q, reason, tag) => ({kind, tag, reason, ph:true, title:`'${q}' 영상 찾아보기`, channel:'YouTube 검색으로 이동', q});
  const cats = missingCats(A), f = shuffle(CONFIG.FOREIGN.filter(r=>r!==A.mainCountry));
  const sets = [];
  for (let k=0;k<CONFIG.SETS;k++){
    const seen = {}, set = [];
    for (const kind of CONFIG.LAYOUT){
      const i = seen[kind] = (seen[kind]??-1)+1;
      if (kind==='same'){ const s=P.sameDifferent[(k+i)%P.sameDifferent.length]; if(s) set.push(mk(kind,s.q,s.reason,s.q)); }
      else if (kind==='other'){ const s=P.otherPerspective[(k+i)%P.otherPerspective.length]; if(s) set.push(mk(kind,s.q,s.reason,s.q)); }
      else if (kind==='rookie') set.push(mk(kind,P.rookie.q,P.rookie.reason,P.rookie.q));
      else if (kind==='cat'){ const c=cats[(k+i)%cats.length]; set.push(mk(kind,CATS[c],`피드 ${A.n}개 중 '${CATS[c]}' 영상은 ${A.catCount[c]||0}개였습니다.`,CATS[c])); }
      else { const rc=f[k%f.length]; set.push(mk(kind,COUNTRY[rc]+' 인기 영상',`피드의 ${pct(A.mainCountryShare)}%가 ${COUNTRY[A.mainCountry]||A.mainCountry} 영상입니다.`,COUNTRY[rc])); }
    }
    sets.push(set);
  }
  // 검색 링크만 있을 때도 가까운 종류부터 먼 종류 순으로 다시 나눈다
  const all = sets.flat().map(v => ({...v, d: Math.round(100*(KIND_PRIOR[v.kind] ?? .5))})).sort((a,b)=>a.d-b.d), per = CONFIG.LAYOUT.length, out = [];
  for (let i=0; i<all.length; i+=per) out.push(all.slice(i, i+per));
  return out;
}

/* ───────── 1·2. 분석 텍스트 → 캡처 넘기기 → 반전 ───────── */
const Stage = {
  on:false, skip:false, q:[], timer:null, beat:null,
  open(){
    this.on = true; this.skip = false; this.q = []; clearTimeout(this.timer); this.timer = null; this.stopBeat();
    const st = $('stage'); st.style.transition = ''; st.style.opacity = 1;
    $('log').innerHTML = ''; $('log').classList.remove('hidden');
    $('slides').classList.add('hidden'); $('slides').classList.remove('inv'); $('slides').innerHTML = '';
    $('stPhase').textContent = ''; this.step('알고리즘 분석'); st.classList.remove('sliding');
    st.classList.remove('hidden'); document.body.style.overflow = 'hidden';
  },
  step(t){ $('stStep').textContent = t; },
  log(text, cls){ if (!this.on) return; this.q.push([String(text), cls||'']); this.pump(); },
  pump(){
    if (this.timer) return;
    const tick = () => {
      if (!this.q.length){ this.timer = null; return; }
      const box = $('log'), n = this.skip ? this.q.length : this.q.length > 40 ? 4 : this.q.length > 12 ? 2 : 1;
      for (let i=0;i<n && this.q.length;i++){ const [t,c] = this.q.shift(); const d = document.createElement('div'); d.textContent = t; if (c) d.className = c; box.appendChild(d); }
      while (box.children.length > 240) box.firstChild.remove();
      this.timer = setTimeout(tick, this.skip ? 0 : this.q.length > 12 ? 18 : 55);
    };
    tick();
  },
  async drain(){ while (this.q.length || this.timer) await sleep(40); },
  heartbeat(lines){ this.stopBeat(); let i = 0; this.beat = setInterval(() => this.log('· ' + lines[i++ % lines.length] + '…', 'dim'), 700); },
  stopBeat(){ clearInterval(this.beat); this.beat = null; },
  wait(ms){ return this.skip ? Promise.resolve() : sleep(ms); },
  // 캡처가 없을 때 쓰는 가상 유튜브 화면 (피드 제목으로 만든다)
  fakeScreens(feed, theme){
    const hue = id => (CAT_IDS.indexOf(+id)*37 + 200) % 360, list = (feed && feed.length ? feed : SAMPLE.feed), out = [];
    for (let k=0;k<4;k++){
      const part = list.slice((k*8) % list.length).concat(list).slice(0, 8);
      out.push(`<div class="fake ${theme}"><div class="fbar"><i></i>YouTube<span></span></div><div class="fg">${part.map(v =>
        `<div class="fc"><div class="ft" style="background:linear-gradient(135deg,hsl(${hue(v.cat)} 35% ${theme==='light'?72:30}%),hsl(${hue(v.cat)} 25% ${theme==='light'?58:18}%))"></div><b>${esc(v.t)}</b><span>${esc(v.ch||CATS[v.cat]||'')}</span></div>`).join('')}</div></div>`);
    }
    return out;
  },
  // 올린 캡처를 처음엔 천천히, 점점 빠르게 넘기다 마지막 장에서 멈춘다
  async flipThrough(shots, feed, theme){
    this.stopBeat(); await this.drain();
    this.step('내가 올린 화면'); $('stPhase').textContent = '';
    $('log').classList.add('hidden'); $('stage').classList.add('sliding');
    const sl = $('slides'); sl.classList.remove('hidden', 'inv');
    const frames = shots.length ? shots.map(s => s.url) : this.fakeScreens(feed, theme);
    const n = frames.length, show = i => {
      sl.innerHTML = (shots.length ? `<img alt="올린 캡처 ${i+1}" src="${frames[i]}">` : frames[i]) + `<span class="count">${i+1} / ${n}</span>`;
    };
    for (let i=0;i<n;i++){
      show(i);
      if (i < n-1) await this.wait(Math.max(70, 420 * Math.pow(1 - i/n, 1.8)));
    }
    await this.wait(900);
  },
  // 색반전: 처음엔 천천히 깜빡이다 갑자기 미친 듯이 빨라진다
  async flicker(){
    const sl = $('slides'), fl = $('flash');
    this.step('반전'); $('stPhase').textContent = 'ALGORITHM REVERSED';
    for (const ms of [700, 560, 460, 380, 320]){ sl.classList.toggle('inv'); await this.wait(ms); }
    for (let i=0;i<34 && !this.skip;i++){ sl.classList.toggle('inv'); await sleep(i < 10 ? 45 : 28); }
    sl.classList.add('inv');
    fl.style.transition = 'none'; fl.style.opacity = .85; void fl.offsetWidth;
    fl.style.transition = 'opacity .35s'; fl.style.opacity = 0;
    await this.wait(260);
  },
  async reveal(theme){
    setTheme(theme);
    this.on = false; this.stopBeat();
    const st = $('stage');
    st.style.transition = 'opacity .45s'; st.style.opacity = 0;
    await sleep(this.skip ? 0 : 450);
    st.classList.add('hidden'); document.body.style.overflow = '';
    animateCards();
  }
};
$('btnSkip').onclick = () => { Stage.skip = true; };
function setTheme(t){ if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme; }
// 캡처 밝기 → 캡처가 흰 화면이면 사이트는 검게, 다크모드면 사이트는 하얗게
function themesFor(imgs){
  if (!imgs.length) return {shot:'light', site:'dark'};
  const ls = imgs.map(i => i.lum ?? 0.5).sort((a,b)=>a-b), med = ls[Math.floor(ls.length/2)];
  return med >= 0.5 ? {shot:'light', site:'dark'} : {shot:'dark', site:'light'};
}
// 분석 결과를 텍스트로 쏟아내기
function logAnalysis(A, raw){
  LOG(`영상 ${A.n}개 판독 완료`, 'h');
  (raw ? raw.videos : A.feed).forEach(v => LOG(`[${CATS[v.cat]||CATS[22]}] ${v.t}${v.ch ? '  — ' + v.ch : ''}`));
  LOG('카테고리 분포', 'h');
  CAT_IDS.map(id => [id, (A.catCount[id]||0)/A.n]).sort((a,b)=>b[1]-a[1]).forEach(([id,p]) =>
    LOG(`${CATS[id].padEnd(8,'　')} ${'█'.repeat(Math.round(p*40)) || '·'} ${pct(p)}%`, p ? '' : 'dim'));
  LOG('관심사 키워드: ' + (A.keywords||[]).slice(0,24).map(k=>k.w).join(' · '), 'k');
  const top = CAT_IDS.map(id => [id, A.catCount[id]||0]).sort((a,b)=>b[1]-a[1])[0];
  LOG(`당신의 피드 ${pct(top[1]/A.n)}%는 ${CATS[top[0]]}입니다`, 'big');
  if (A.summary) LOG(A.summary, 'k');
}
function logPlan(A){
  LOG('채널 성향', 'h');
  (A.topChannels||[]).forEach(c => c.tendency && LOG(`${c.name}: ${c.tendency}`));
  LOG('반대 기준', 'h');
  (A.plan.sameDifferent||[]).forEach(x => LOG(`같은 관심사, 다른 것 → '${x.q}'  ${x.reason}`));
  (A.plan.otherPerspective||[]).forEach(x => LOG(`다른 관점 → '${x.q}'  ${x.reason}`));
  LOG(`신인 영상 → '${A.plan.rookie.q}'`);
  const zero = CAT_IDS.filter(id => !A.catCount[id]).map(id => CATS[id]);
  if (zero.length) LOG(`한 번도 안 나온 카테고리 ${zero.length}개: ${zero.join(' · ')}`, 'k');
}

/* ───────── 화면 그리기 ───────── */
let STATE = null, current = 0;
const MORE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
const avaColor = t => `hsl(${[...String(t||'?')].reduce((h,c)=>(h*31+c.charCodeAt(0))%360,7)} 45% 42%)`;
// 유튜브 홈과 같은 영상 카드 (반대 피드와 복원에서 같이 씀)
function cardHTML(v, opt={}){
  const href = v.ph ? 'https://www.youtube.com/results?search_query='+encodeURIComponent(v.q) : 'https://www.youtube.com/watch?v='+encodeURIComponent(v.id);
  const what = v.ph ? '눌러서 유튜브에서 직접 찾아보세요.' : (v.desc || `${v.channel} 채널의 ${CATS[v.cat]||''} 영상입니다.`);
  const ava = v.avatar ? `<img loading="lazy" src="${esc(v.avatar)}" alt="">` : esc(String(v.channel||'?').trim().charAt(0));
  const hasD = Number.isFinite(v.d) && !v.ph;
  const why = v.reason ? `<div class="why">${hasD ? `<div class="dist"><b>내 알고리즘과의 거리 ${v.d}</b><i style="--d:${v.d}%"></i></div>` : ''}<div><b>왜 내 알고리즘과 반대일까</b><p>${esc(v.reason)}</p></div><div><b>어떤 영상?</b><p>${esc(what)}</p></div></div>` : '';
  const kind = v.kind && !opt.noKind ? `<span class="badge">${hasD ? `<em>${v.d}</em>` : ''}${esc(KIND[v.kind])}${v.kind==='foreign'||v.kind==='cat'?' · '+esc(v.tag):''}</span>` : '';
  const data = v.ph ? '' : ` data-id="${esc(v.id)}" data-cat="${+v.cat||22}" data-kind="${esc(v.kind||'')}" data-title="${esc(v.title)}"`;
  return `<a class="card" href="${href}" target="_blank" rel="noopener"${data}>
    <div class="thumb">${v.ph ? `<div class="ph">${esc(v.tag)}</div>` : `<img loading="lazy" src="${esc(v.thumb)}" alt="">`}${v.dur?`<span class="dur">${esc(v.dur)}</span>`:''}${kind}${why}</div>
    <div class="details">
      <span class="ava" style="background:${v.avatar?'var(--surface-2)':avaColor(v.channel)}">${ava}</span>
      <div class="meta"><h3 class="title">${esc(v.title)}</h3>
        <div class="sub">${esc(v.channel)}</div>
        ${v.ph ? '' : `<div class="sub">조회수 ${views(v.views)} · ${ago(v.at)}</div>`}
      </div>
      <span class="more" aria-hidden="true">${MORE}</span>
    </div></a>`;
}
function renderFeed(){
  const sets = STATE.sets;
  const laddered = sets.every(s => s.every(v => Number.isFinite(v.d)));
  $('chips').innerHTML = sets.map((_,i)=>`<button class="chip${laddered?' step':''}" aria-pressed="${i===current}" data-i="${i}"${laddered?` style="--k:${sets.length>1?i/(sets.length-1):0}"`:''}>${laddered ? `${i+1}단계 · ${STEPS[i]||''}` : `추천 ${i+1}`}</button>`).join('')
    + `<span class="note">${STATE.A.sample?'샘플 데이터 · ':''}${laddered ? '단계가 오를수록, 같은 묶음에서도 뒤로 갈수록 내 알고리즘에서 멀어집니다' : '누를 때마다 다른 반대 영상 12개'}${STATE.live?'':' · 지금은 YouTube 한도 초과로 검색 링크만 표시됩니다'}</span>`;
  $('grid').innerHTML = sets[current].map(v => cardHTML(v)).join('');
}
// 사이드바 '구독' 자리에 내 알고리즘을 채운 채널
function renderSideChannels(){
  const list = (STATE?.A?.topChannels||[]).slice(0,7);
  $('sideChannels').innerHTML = list.length ? `<div class="navh">내 알고리즘의 채널 <span style="font-weight:400">›</span></div>` + list.map(c => {
    const href = c.id ? `https://www.youtube.com/channel/${encodeURIComponent(c.id)}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(c.name)}`;
    const ava = c.thumb ? `<img src="${esc(c.thumb)}" alt="">` : `<span class="ch-ava" style="background:${avaColor(c.name)}">${esc(c.name.replace(/^\(샘플\)\s*/,'').charAt(0))}</span>`;
    return `<a class="nav" href="${href}" target="_blank" rel="noopener" title="${esc(c.name)} · 피드에 ${c.count}회">${ava}<span style="overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</span><span class="dot"></span></a>`;
  }).join('') + '<hr>' : '';
}
function animateCards(){
  document.querySelectorAll('#grid .card').forEach((c,i) => { c.classList.remove('enter'); void c.offsetWidth; c.style.animationDelay = (i*70)+'ms'; c.classList.add('enter'); });
}
function show(state){
  STATE = state; current = 0;
  $('viewUpload').classList.add('hidden'); $('viewResult').classList.remove('hidden');
  $('sideResult').classList.remove('hidden'); $('sideStart').classList.add('hidden');
  setTheme(STATE.A.siteTheme || 'dark');
  renderFeed(); renderSideChannels(); window.scrollTo(0,0); setNav('s-feed');
  $('avatar').textContent = '나';
  try { Viz.render(STATE); } catch(e){ console.error('시각화 오류', e); }
  try { Explore.render(STATE); } catch(e){ console.error('탐험 시각화 오류', e); }
}
function save(){ try { store.set('result', JSON.stringify(STATE)); } catch {} }

/* ───────── 전체 흐름 ───────── */
function profileFromInputs(){ return {}; }   // MBTI·나이·성별은 5단계 화면에서만 고른다
async function run(){
  $('error').classList.add('hidden');
  $('btnRun').disabled = true; $('btnSample').disabled = true;
  const shots = images.slice(), th = themesFor(shots);
  Stage.open(); ytUnits = {search:0, other:0};
  try {
    Stage.step('1/4 캡처 읽기');
    LOG(`$ ebutuoy analyze --captures ${shots.length}`, 'h');
    shots.forEach((im,i) => LOG(`캡처 ${i+1}/${shots.length} · ${im.w||'?'}×${im.h||'?'} · 밝기 ${pct(im.lum??.5)}% · ${(im.lum??.5) >= .5 ? '흰 화면' : '다크 모드'}`));
    LOG(`브라우저 화면은 ${th.shot==='light'?'흰색':'검은색'} → 반전된 사이트는 ${th.site==='dark'?'검은색':'흰색'}`, 'k');
    LOG('Gemini에 캡처 전송, 영상 카드 판독 시작', 'h');
    Stage.heartbeat(['영상 카드 경계 찾는 중','썸네일 아래 제목 줄 판독 중','채널명과 조회수 줄 분리 중','광고 카드 걸러내는 중','유튜브 카테고리 15종과 대조 중','제작 국가 추정 중','관심사 키워드 묶는 중']);
    const raw = await readScreens(); Stage.stopBeat();
    const A = summarize(raw); A.profile = profileFromInputs(); A.shotTheme = th.shot; A.siteTheme = th.site;
    logAnalysis(A, raw);

    Stage.step('2/4 채널 깊이 보기'); LOG('자주 나온 채널 깊이 보기', 'h');
    await deepChannels(A);
    const region = COUNTRY[A.mainCountry] ? A.mainCountry : 'KR';
    LOG(`${COUNTRY[region]} 실시간 인기 영상 50개의 카테고리 분포 수집`);
    A.trend = await trendDist(region);
    if (A.trend){ const t = Object.entries(A.trend).sort((a,b)=>b[1]-a[1]).slice(0,4); LOG('지금 사람들이 많이 보는 것: ' + t.map(([id,c]) => `${CATS[id]} ${c}개`).join(' · '), 'k'); }

    Stage.step('3/4 반대 기준 만들기'); LOG('Gemini에 채널 정보 전송, 반대 기준 생성', 'h');
    Stage.heartbeat(['채널 소개글 읽는 중','최근 영상 제목으로 성향 추정 중','같은 관심사 안의 반대 찾는 중','다른 관점의 검색어 고르는 중','당신이 모르는 세계 정리 중']);
    await makePlan(A); Stage.stopBeat();
    logPlan(A);

    Stage.step('4/4 반대 영상 모으기'); LOG('반대 영상 수집', 'h');
    let sets, live = true;
    try { sets = await buildFeed(A); } catch(e){ console.warn(e); LOG('YouTube 한도 초과: 검색 링크로 대신합니다', 'err'); sets = placeholderFeed(A); live = false; }
    LOG(`반대 피드 ${sets.length}묶음 × 12칸 완성`, 'h');
    LOG('알고리즘을 뒤집습니다.', 'big');
    delete A.titles;
    show({A, sets, live, at:Date.now()}); save();
    console.info('YouTube 호출 수', ytUnits);
    await Stage.flipThrough(shots, A.feed, th.shot);
    await Stage.flicker();
    await Stage.reveal(th.site);
  } catch(e){
    console.error(e); Stage.stopBeat();
    LOG('오류: ' + (e.message || String(e)), 'err');
    LOG('건너뛰기를 누르면 처음 화면으로 돌아갑니다.', 'dim');
    $('btnSkip').onclick = () => { $('stage').classList.add('hidden'); document.body.style.overflow = ''; Stage.on = false; $('btnSkip').onclick = () => { Stage.skip = true; }; };
  } finally { $('btnRun').disabled = !images.length; $('btnSample').disabled = false; }
}
async function runSample(){
  const A = JSON.parse(JSON.stringify(SAMPLE)); A.allChannels = []; A.shotTheme = 'light'; A.siteTheme = 'dark';
  const p = profileFromInputs(); if (p.mbti||p.age||p.gender) A.profile = p;
  Stage.open();
  LOG('$ ebutuoy analyze --sample', 'h');
  LOG('샘플 피드: 가상의 사용자 한 명의 유튜브 홈 화면', 'dim');
  logAnalysis(A, null);
  Stage.step('반대 영상 모으기'); logPlan(A); LOG('반대 영상 수집', 'h');
  let sets = null, live = false;
  await Promise.all([buildFeed(A).then(s => { sets = s; live = true; }).catch(e => console.warn(e)), sleep(2500)]);
  if (!sets) sets = placeholderFeed(A);
  LOG(`반대 피드 ${sets.length}묶음 × 12칸 완성`, 'h'); LOG('알고리즘을 뒤집습니다.', 'big');
  show({A, sets, live}); save();
  await Stage.flipThrough([], A.feed, 'light');
  await Stage.flicker();
  await Stage.reveal('dark');
}
async function replay(){
  if (!STATE) return;
  const A = STATE.A;
  Stage.open(); window.scrollTo(0,0);
  LOG('$ ebutuoy replay', 'h');
  logAnalysis(A, null);
  await sleep(1200);
  await Stage.flipThrough(images.slice(), A.feed, A.shotTheme || 'light');
  await Stage.flicker();
  await Stage.reveal(A.siteTheme || 'dark');
}

/* ───────── 이벤트 ───────── */
function refreshThumbs(){
  $('thumbs').innerHTML = images.map((im,i)=>`<div><img src="${im.url}" alt="캡처 ${i+1}"><button data-i="${i}" aria-label="캡처 ${i+1} 삭제">×</button></div>`).join('');
  $('count').textContent = images.length ? `${images.length}장 선택됨` + (images.length<10 ? ' · 10장 이상이면 분석이 더 정확합니다' : '') : '';
  $('btnRun').disabled = !images.length;
}
async function addFiles(files){
  for (const f of files){ if (!f.type.startsWith('image/') || images.length>=CONFIG.MAX_IMAGES) continue; try { images.push(await fileToJpeg(f)); } catch(e){ console.warn(e); } }
  refreshThumbs();
}
const fillSelect = (el, list, first) => { el.innerHTML = (first!==undefined?`<option value="">${first}</option>`:'') + list.map(v=>`<option>${esc(v)}</option>`).join(''); };

const drop = $('drop');
drop.onclick = () => $('file').click();
drop.onkeydown = e => { if (e.key==='Enter'||e.key===' '){ e.preventDefault(); $('file').click(); } };
$('file').onchange = e => { addFiles([...e.target.files]); e.target.value=''; };
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); };
document.addEventListener('paste', e => { const fs=[...(e.clipboardData?.files||[])]; if (fs.length && !$('viewUpload').classList.contains('hidden')) addFiles(fs); });
$('thumbs').onclick = e => { const i = e.target.dataset?.i; if (i!==undefined){ images.splice(+i,1); refreshThumbs(); } };
$('btnRun').onclick = run;
$('btnSample').onclick = runSample;
$('btnSampleSide').onclick = runSample;
$('searchForm').onsubmit = e => { e.preventDefault(); const q = $('q').value.trim(); if (q) window.open('https://www.youtube.com/results?search_query='+encodeURIComponent(q), '_blank', 'noopener'); };
$('btnMic').onclick = () => {
  const P = STATE?.A?.plan, qs = P ? [...P.sameDifferent, ...P.otherPerspective, P.rookie].map(x=>x.q).filter(Boolean) : SAMPLE.plan.sameDifferent.map(x=>x.q);
  $('q').value = qs[Math.floor(Math.random()*qs.length)]; $('q').focus();
};
$('btnCreate').onclick = () => { if (STATE) $('btnNew').click(); else { window.scrollTo({top:0, behavior:'smooth'}); $('drop').focus(); } };
$('navMirror').onclick = () => { document.body.classList.remove('open'); replay(); };
$('chips').onclick = e => { const i = e.target.dataset?.i; if (i!==undefined){ current = +i; renderFeed(); animateCards(); } };
$('btnNew').onclick = () => {
  store.del('result'); STATE = null; setTheme('dark'); Explore.reset();
  $('viewResult').classList.add('hidden'); $('viewUpload').classList.remove('hidden');
  $('sideResult').classList.add('hidden'); $('sideStart').classList.remove('hidden'); $('avatar').textContent = '나';
  setNav('top'); window.scrollTo(0,0);
};

// 사이드바: 접기/펼치기, 목차 이동, 현재 위치 표시
const narrow = () => matchMedia('(max-width:860px)').matches;
$('burger').onclick = () => document.body.classList.toggle(narrow() ? 'open' : 'collapsed');
function setNav(id){ document.querySelectorAll('#side a.nav').forEach(a => a.classList.toggle('on', a.dataset.sec===id)); }
$('side').addEventListener('click', e => {
  const a = e.target.closest('a.nav'); if (!a) return;
  document.body.classList.remove('open');
  if (a.dataset.sec==='top'){ e.preventDefault(); window.scrollTo({top:0, behavior:'smooth'}); }
});
const SECS = ['s-feed','s-universe','s-iceberg','s-report','s-spectrum','s-others','s-restore'];
addEventListener('scroll', () => {
  if (!STATE) return;
  let cur = 's-feed';
  for (const id of SECS){ const el = $(id); if (el && el.getBoundingClientRect().top < 190) cur = id; }
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = 's-restore';
  setNav(cur);
}, {passive:true});

// 반대 영상 카드를 누르면 '탐험'으로 기록 (유니버스·게이지·색이 같이 반응)
document.addEventListener('click', e => {
  const c = e.target.closest?.('a.card[data-id]'); if (!c || !STATE) return;
  Explore.add({id:c.dataset.id, cat:+c.dataset.cat, kind:c.dataset.kind, title:c.dataset.title});
});
const tip = $('tip');
document.addEventListener('mousemove', e => { const t = e.target.closest?.('[data-tip]'); if (t){ tip.textContent = t.dataset.tip; tip.style.left = Math.min(e.clientX, innerWidth-tip.offsetWidth-24)+'px'; tip.style.top = e.clientY+'px'; tip.classList.remove('hidden'); } else tip.classList.add('hidden'); });

// 이전 분석 결과가 있으면 바로 보여주기 (API 한도 절약)
addEventListener('DOMContentLoaded', () => {
  try { const saved = JSON.parse(store.get('result')||'null'); if (saved?.A && saved?.sets?.length) show(saved); } catch(e){ console.warn(e); }
});
