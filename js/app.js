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
function views(n){ n=+n||0; if(n>=1e8) return (n/1e8).toFixed(1).replace(/\.0$/,'')+'억회'; if(n>=1e4) return (n/1e4).toFixed(n>=1e5?0:1).replace(/\.0$/,'')+'만회'; if(n>=1e3) return (n/1e3).toFixed(1).replace(/\.0$/,'')+'천회'; return n+'회'; }
function ago(iso){ const d=(Date.now()-new Date(iso))/864e5; if(d<1) return Math.max(1,Math.round(d*24))+'시간 전'; if(d<30) return Math.round(d)+'일 전'; if(d<365) return Math.round(d/30)+'개월 전'; return Math.round(d/365)+'년 전'; }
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
      const data = c.toDataURL('image/jpeg', 0.82);
      res({b64: data.split(',')[1], url: data});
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
  }
  if (!found.length) return;
  const info = await ytTry('channels', {part:'snippet,statistics,contentDetails', id:found.map(f=>f.id).join(',')});
  const byId = Object.fromEntries((info.items||[]).map(i=>[i.id,i]));
  await Promise.all(found.map(async f => {
    const c = byId[f.id]; if(!c) return;
    f.ch.desc = (c.snippet?.description||'').slice(0,300);
    f.ch.subs = +c.statistics?.subscriberCount||0;
    const up = c.contentDetails?.relatedPlaylists?.uploads;
    if (up){ const p = await ytTry('playlistItems', {part:'snippet', playlistId:up, maxResults:8}); f.ch.recent = (p.items||[]).map(i=>i.snippet.title); }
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
 "sameDifferent":[{"q":"유튜브 검색어","reason":"왜 이 사용자의 알고리즘과 반대인지 한 문장"}],
 "otherPerspective":[{"q":"유튜브 검색어","reason":"한 문장"}],
 "rookie":{"q":"유튜브 검색어","reason":"한 문장"},
 "unknownWorlds":[{"title":"짧은 제목","desc":"이 사용자가 모르는 세계를 한두 문장으로 소개"}],
 "closing":"이 사용자에게 건네는 마무리 두 문장. 왜 이런 영상들을 추천하는지."}

규칙:
- sameDifferent는 정확히 4개. 사용자가 많이 보는 카테고리 "안에서" 보지 않는 것을 고른다(예: 개 영상 → 고양이, 축구 → 배구, FPS 게임 → 농사 게임). 서로 다른 카테고리에서 고를 것. 성별 고정관념으로 반대를 정하지 말 것.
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
    for (const it of (r.items||[])) V[it.id] = {
      id:it.id, title:it.snippet.title, channel:it.snippet.channelTitle, desc:(it.snippet.description||'').replace(/\s+/g,' ').slice(0,160),
      thumb:it.snippet.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${it.id}/mqdefault.jpg`,
      views:+it.statistics?.viewCount||0, at:it.snippet.publishedAt, dur:dur(it.contentDetails?.duration), cat:+it.snippet.categoryId
    };
  }
  return V;
}
async function buildFeed(A){
  const region = COUNTRY[A.mainCountry] ? A.mainCountry : 'KR';
  const lang = region==='KR' ? 'ko' : undefined;
  const mine = new Set((A.allChannels||[]).map(norm));
  const P = A.plan, pools = {same:[], other:[], cat:[], foreign:[], rookie:[]};
  const sp = q => { const o = {part:'snippet', type:'video', q, maxResults:15, regionCode:region, safeSearch:'moderate'}; if(lang) o.relevanceLanguage = lang; return o; };
  const ids = r => (r.items||[]).map(i=>i.id?.videoId||i.id).filter(x=>typeof x==='string');
  const jobs = [];
  P.sameDifferent.forEach(s => jobs.push(ytTry('search', sp(s.q)).then(r => pools.same.push({ids:ids(r), reason:s.reason, tag:s.q}))));
  P.otherPerspective.forEach(s => jobs.push(ytTry('search', sp(s.q)).then(r => pools.other.push({ids:ids(r), reason:s.reason, tag:s.q}))));
  jobs.push(ytTry('search', {...sp(P.rookie.q), order:'date', maxResults:50, publishedAfter:new Date(Date.now()-30*864e5).toISOString()})
    .then(r => pools.rookie.push({ids:ids(r), reason:P.rookie.reason, tag:P.rookie.q})));
  let fallback = 0;
  for (const c of missingCats(A)){
    const cnt = A.catCount[c]||0;
    const reason = cnt ? `피드 ${A.n}개 중 '${CATS[c]}' 영상은 ${cnt}개뿐입니다. 다른 사람들은 지금 이걸 많이 봅니다.` : `피드 ${A.n}개 중 '${CATS[c]}' 영상은 하나도 없었습니다. 다른 사람들은 지금 이걸 많이 봅니다.`;
    jobs.push(yt('videos', {part:'id', chart:'mostPopular', regionCode:region, videoCategoryId:c, maxResults:10})
      .catch(() => (fallback++ < CONFIG.CAT_SEARCH_FALLBACK)
        ? ytTry('search', {part:'snippet', type:'video', videoCategoryId:c, regionCode:region, maxResults:10, publishedAfter:new Date(Date.now()-90*864e5).toISOString(), ...(lang?{relevanceLanguage:lang, q:CAT_Q[c]||CATS[c]}:{order:'viewCount'})})
        : {items:[]})
      .then(r => { const l = ids(r); if (l.length) pools.cat.push({ids:l, reason, tag:CATS[c]}); }));
  }
  for (const rc of shuffle(CONFIG.FOREIGN.filter(r=>r!==region)).slice(0, CONFIG.SETS)){
    jobs.push(ytTry('videos', {part:'id', chart:'mostPopular', regionCode:rc, maxResults:6}).then(r => {
      const l = ids(r); if (l.length) pools.foreign.push({ids:l, tag:COUNTRY[rc],
        reason:`피드의 ${pct(A.mainCountryShare)}%가 ${COUNTRY[region]||region} 영상입니다. 이건 지금 ${COUNTRY[rc]}에서 가장 많이 보는 영상이에요.`});
    }));
  }
  await Promise.all(jobs);

  const V = await videoDetails([...new Set(Object.values(pools).flat().flatMap(p=>p.ids))]);
  const used = new Set();
  for (const k in pools) for (const p of pools[k]){
    p.items = p.ids.map(id=>V[id]).filter(v => v && !mine.has(norm(v.channel)));
    if (k==='rookie') p.items = p.items.filter(v=>v.views<=CONFIG.ROOKIE_MAX_VIEWS).sort((a,b)=>a.views-b.views);
  }
  const lowIds = new Set(), low = [];
  for (const k of ['same','other']) for (const p of pools[k]) for (const v of p.items) if (v.views<=CONFIG.ROOKIE_MAX_VIEWS && !lowIds.has(v.id)){ lowIds.add(v.id); low.push(v); }
  if (low.length){
    for (const k of ['same','other']) for (const p of pools[k]) p.items = p.items.filter(v=>!lowIds.has(v.id));
    pools.rookie.push({items:low.sort((a,b)=>a.views-b.views), tag:'신인', reason:'알고리즘이 거의 보여주지 않는, 아직 본 사람이 거의 없는 영상입니다.'});
  }
  const take = (kind, k, i) => {
    const list = pools[kind]; if(!list.length) return null;
    const turn = k*CONFIG.LAYOUT.filter(x=>x===kind).length + i;
    for (let t=0;t<list.length;t++){
      const p = list[(turn+t)%list.length];
      const v = p.items.find(x=>!used.has(x.id));
      if (v){ used.add(v.id);
        const reason = kind==='rookie' ? `조회수 ${views(v.views)}. ${p.reason}` : p.reason;
        return {...v, kind, tag:p.tag, reason}; }
    }
    return null;
  };
  const sets = [];
  for (let k=0;k<CONFIG.SETS;k++){
    const seen = {}, set = [];
    for (const kind of CONFIG.LAYOUT){ const i = seen[kind] = (seen[kind]??-1)+1; const v = take(kind,k,i); if (v) set.push(v); }
    if (set.length) sets.push(set);
  }
  if (!sets.length) throw new Error('반대 영상을 가져오지 못했습니다. YouTube API 한도를 확인해 주세요.');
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
  return sets;
}

/* ───────── 1·2. 거울과 반전 무대 ───────── */
const Stage = {
  skip: false, timer: null,
  open(feed){
    this.skip = false;
    const st = $('stage'), m = $('mirror');
    m.classList.remove('flip'); st.style.opacity = 1; st.style.transition = '';
    $('mLogoText').textContent = '내 유튜브'; $('mLogo').style.transform = ''; $('mLogo').querySelector('i').style.background = '';
    $('mLabel').textContent = '거울: 당신이 매일 보는 화면';
    $('mProg').classList.add('hidden');
    const front = $('mFront');
    if (images.length){
      front.innerHTML = `<img class="shot" id="mShot" alt="내가 올린 유튜브 홈 캡처" src="${images[0].url}">`;
      let i = 0; clearInterval(this.timer);
      if (images.length > 1) this.timer = setInterval(() => { const im = $('mShot'); if (im){ i = (i+1) % images.length; im.src = images[i].url; } }, 1400);
    } else {
      const hue = id => (CAT_IDS.indexOf(+id)*37 + 200) % 360;
      front.innerHTML = `<div class="mgrid">${(feed||[]).slice(0,16).map(v =>
        `<div class="mc"><div class="mt" data-c="${esc(CATS[v.cat]||'')}" style="background:linear-gradient(135deg,hsl(${hue(v.cat)} 28% 28%),hsl(${hue(v.cat)} 22% 16%))"></div><b>${esc(v.t)}</b><span>${esc(v.ch||'추천 영상')}</span></div>`).join('')}</div>`;
    }
    st.classList.remove('hidden'); document.body.style.overflow = 'hidden';
  },
  scanning(on){
    const front = $('mFront'); front.querySelector('.scan')?.remove();
    if (on){ const s = document.createElement('div'); s.className = 'scan'; front.appendChild(s); }
  },
  async wait(ms){ if (this.skip) return; await sleep(ms); },
  async transform(){
    const front = $('mFront'), m = $('mirror'), logo = $('mLogo'), lt = $('mLogoText');
    this.scanning(false); $('mProg').classList.add('hidden');
    await this.wait(700);
    $('mLabel').textContent = '반전: 지금부터 거꾸로 봅니다';
    const gaps = [160,140,120,110,100,90,80,70,60,50,45,40];
    for (let i=0;i<gaps.length && !this.skip;i++){
      front.classList.toggle('inv');
      lt.textContent = i%2 ? '내 유튜브' : '브튜유 내';
      await sleep(gaps[i]);
    }
    front.classList.add('inv');
    lt.textContent = 'ebuTuoY'; logo.querySelector('i').style.background = 'var(--accent)'; logo.style.transform = 'scaleX(-1)';
    await this.wait(350);
    logo.style.transform = '';
    m.classList.add('flip');
    await this.wait(1300);
    this.close();
  },
  close(){
    clearInterval(this.timer);
    const st = $('stage');
    st.style.transition = 'opacity .5s'; st.style.opacity = 0;
    setTimeout(() => { st.classList.add('hidden'); $('mFront').classList.remove('inv'); document.body.style.overflow = ''; }, this.skip ? 0 : 500);
    animateCards();
  }
};
$('btnSkip').onclick = () => { Stage.skip = true; if (!STATE_PENDING) Stage.close(); };
let STATE_PENDING = false;

/* ───────── 화면 그리기 ───────── */
let STATE = null, current = 0;
function renderFeed(){
  const sets = STATE.sets;
  $('chips').innerHTML = sets.map((_,i)=>`<button class="chip" aria-pressed="${i===current}" data-i="${i}">${i+1}</button>`).join('')
    + `<span class="note">${STATE.A.sample?'샘플 데이터 · ':''}숫자를 누르면 다른 추천 묶음으로 바뀝니다${STATE.live?'':' · 지금은 YouTube 한도 초과로 검색 링크만 표시됩니다'}</span>`;
  $('grid').innerHTML = sets[current].map(v => {
    const href = v.ph ? 'https://www.youtube.com/results?search_query='+encodeURIComponent(v.q) : 'https://www.youtube.com/watch?v='+encodeURIComponent(v.id);
    const what = v.ph ? '눌러서 유튜브에서 직접 찾아보세요.' : (v.desc || `${v.channel} 채널의 ${CATS[v.cat]||''} 영상입니다.`);
    return `<a class="card" href="${href}" target="_blank" rel="noopener">
      <div class="thumb">${v.ph ? `<div class="ph">${esc(v.tag)}</div>` : `<img loading="lazy" src="${esc(v.thumb)}" alt="">`}
        ${v.dur?`<span class="dur">${esc(v.dur)}</span>`:''}
        <div class="why"><div><b>왜 내 알고리즘과 반대일까</b><p>${esc(v.reason)}</p></div><div><b>어떤 영상?</b><p>${esc(what)}</p></div></div>
      </div>
      <div class="meta"><span class="kind">${esc(KIND[v.kind])}${v.kind==='foreign'||v.kind==='cat'?' · '+esc(v.tag):''}</span>
        <h3 class="title">${esc(v.title)}</h3>
        <div class="sub">${esc(v.channel)}${v.ph?'':` · 조회수 ${views(v.views)} · ${ago(v.at)}`}</div></div></a>`;
  }).join('');
}
function animateCards(){
  document.querySelectorAll('#grid .card').forEach((c,i) => { c.classList.remove('enter'); void c.offsetWidth; c.style.animationDelay = (i*70)+'ms'; c.classList.add('enter'); });
}
function show(state){
  STATE = state; current = 0;
  $('viewUpload').classList.add('hidden'); $('viewResult').classList.remove('hidden');
  $('sideResult').classList.remove('hidden'); $('sideStart').classList.add('hidden');
  renderFeed(); window.scrollTo(0,0); setNav('s-feed');
  try { Viz.render(STATE); } catch(e){ console.error('시각화 오류', e); }
}
function save(){ try { store.set('result', JSON.stringify(STATE)); } catch {} }

/* ───────── 전체 흐름 ───────── */
function step(name, status){ const li = document.querySelector(`#steps li[data-s="${name}"]`); if(li) li.className = status; }
function profileFromInputs(){ return {mbti:$('pMbti').value, age:$('pAge').value, gender:$('pGender').value}; }
async function run(){
  $('error').classList.add('hidden');
  $('btnRun').disabled = true; $('btnSample').disabled = true;
  Stage.open(); Stage.scanning(true);
  $('mProg').classList.remove('hidden'); document.querySelectorAll('#steps li').forEach(l=>l.className='');
  $('mProg').querySelector('.error')?.remove();
  ytUnits = {search:0, other:0}; STATE_PENDING = true;
  try {
    step('read','run'); const A = summarize(await readScreens()); step('read','done');
    A.profile = profileFromInputs();
    step('chan','run'); await deepChannels(A); A.trend = await trendDist(COUNTRY[A.mainCountry]?A.mainCountry:'KR'); step('chan','done');
    step('plan','run'); await makePlan(A); step('plan','done');
    step('feed','run'); let sets, live = true;
    try { sets = await buildFeed(A); } catch(e){ console.warn(e); sets = placeholderFeed(A); live = false; }
    step('feed','done');
    delete A.titles;
    STATE_PENDING = false;
    show({A, sets, live, at:Date.now()}); save();
    console.info('YouTube 호출 수', ytUnits);
    await Stage.transform();
  } catch(e){
    STATE_PENDING = false;
    console.error(e);
    Stage.scanning(false);
    const box = document.createElement('div'); box.className = 'error';
    box.innerHTML = esc(e.message || String(e)) + '<br><button class="skip" style="margin-top:8px">닫고 돌아가기</button>';
    box.querySelector('button').onclick = () => { $('stage').classList.add('hidden'); document.body.style.overflow=''; };
    $('mProg').appendChild(box);
    document.querySelectorAll('#steps li.run').forEach(l=>l.className='');
  } finally { $('btnRun').disabled = !images.length; $('btnSample').disabled = false; }
}
async function runSample(){
  const A = JSON.parse(JSON.stringify(SAMPLE)); A.allChannels = [];
  const p = profileFromInputs(); if (p.mbti||p.age||p.gender) A.profile = p;
  const savedImages = images.splice(0); // 샘플은 가상 거울로
  Stage.open(A.feed); Stage.scanning(true); STATE_PENDING = true;
  let sets = null, live = false;
  const fetching = buildFeed(A).then(s => { sets = s; live = true; }).catch(e => console.warn(e));
  await Promise.all([fetching, sleep(1600)]);
  images.push(...savedImages);
  STATE_PENDING = false;
  show({A, sets: sets || placeholderFeed(A), live}); save();
  await Stage.transform();
}
function replay(){
  if (!STATE) return;
  Stage.open(STATE.A.feed);
  window.scrollTo(0,0);
  Stage.transform();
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
fillSelect($('pMbti'), MBTI_TYPES, 'MBTI'); fillSelect($('pAge'), AGES, '나이대'); fillSelect($('pGender'), GENDERS, '성별');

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
$('navMirror').onclick = () => { document.body.classList.remove('open'); replay(); };
$('chips').onclick = e => { const i = e.target.dataset?.i; if (i!==undefined){ current = +i; renderFeed(); animateCards(); } };
$('btnNew').onclick = () => {
  store.del('result'); STATE = null;
  $('viewResult').classList.add('hidden'); $('viewUpload').classList.remove('hidden');
  $('sideResult').classList.add('hidden'); $('sideStart').classList.remove('hidden');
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
const SECS = ['s-feed','s-bubble','s-report','s-others','s-restore'];
addEventListener('scroll', () => {
  if (!STATE) return;
  let cur = 's-feed';
  for (const id of SECS){ const el = $(id); if (el && el.getBoundingClientRect().top < 190) cur = id; }
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = 's-restore';
  setNav(cur);
}, {passive:true});

const tip = $('tip');
document.addEventListener('mousemove', e => { const t = e.target.closest?.('[data-tip]'); if (t){ tip.textContent = t.dataset.tip; tip.style.left = Math.min(e.clientX, innerWidth-tip.offsetWidth-24)+'px'; tip.style.top = e.clientY+'px'; tip.classList.remove('hidden'); } else tip.classList.add('hidden'); });

// 이전 분석 결과가 있으면 바로 보여주기 (API 한도 절약)
addEventListener('DOMContentLoaded', () => {
  try { const saved = JSON.parse(store.get('result')||'null'); if (saved?.A && saved?.sets?.length) show(saved); } catch(e){ console.warn(e); }
});
