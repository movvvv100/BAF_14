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
// Gemini가 가끔 JSON을 살짝 틀리게 준다(따옴표 없는 키 `_blind:`, 끝 쉼표, 앞뒤 설명 글). 바로 버리지 말고 고쳐서 한 번 더 읽는다
function lenientJSON(text){
  const t0 = String(text||'').replace(/^```(?:json)?\s*|\s*```$/g,'').trim();
  try { return JSON.parse(t0); } catch {}
  const a = Math.min(...['{','['].map(c => { const i = t0.indexOf(c); return i < 0 ? Infinity : i; }));
  const z = Math.max(t0.lastIndexOf('}'), t0.lastIndexOf(']'));
  if (!isFinite(a) || z <= a) return undefined;
  let t = t0.slice(a, z + 1);
  // 문자열 밖에서만 고친다: 따옴표 없는 키에 따옴표, 닫는 괄호 앞 쉼표 지우기
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < t.length; i++){
    const ch = t[i];
    if (inStr){ out += ch; if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"'){ inStr = true; out += ch; continue; }
    if (ch === ','){ const m = /^\s*[}\]]/.exec(t.slice(i + 1)); if (m) continue; }
    if (/[A-Za-z_$]/.test(ch) && /[{,]\s*$/.test(out)){
      const m = /^[A-Za-z_$][\w$]*(?=\s*:)/.exec(t.slice(i));
      if (m){ out += '"' + m[0] + '"'; i += m[0].length - 1; continue; }
    }
    out += ch;
  }
  try { return JSON.parse(out); } catch { return undefined; }
}
async function gemini(parts){
  const models = [...new Set([CONFIG.MODEL,'gemini-3.5-flash-lite','gemini-3.8-flash','gemini-flash-lite-latest'])];
  const body = JSON.stringify({contents:[{role:'user',parts}], generationConfig:{responseMimeType:'application/json',temperature:0.3}});
  let last;
  // Gemini가 붐빌 때(503) 모델을 한 바퀴 다 돌아도 안 되면, 잠깐 쉬고 한 바퀴 더 (발표 중 라이브 분석이 한 번에 끊기지 않게)
  for (let round=0; round<2; round++){
  if (round){ LOG?.('Gemini가 붐벼요. 잠깐 기다렸다가 다시 시도해요.', 'dim'); await sleep(6000); }
  for (const m of models){
    for (let attempt=0; attempt<3; attempt++){
      let r, j = {};
      try {
        r = await fetch(`/api/gemini?model=${encodeURIComponent(m)}`, {method:'POST', headers:{'Content-Type':'application/json'}, body});
        j = await r.json().catch(()=>({}));
      } catch(e){ last = new Error('Gemini에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'); await sleep(1500); continue; }
      if (r.ok){
        const text = (j.candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');
        let lenient = lenientJSON(text);
        // Gemini가 가끔 답을 [ {...} ]처럼 배열로 한 번 감싸 준다. 그대로 쓰면 keywords·traits를 못 찾아 빈칸으로 저장되므로 벗겨 낸다
        if (Array.isArray(lenient) && lenient.length === 1 && lenient[0] && typeof lenient[0] === 'object' && !Array.isArray(lenient[0])) lenient = lenient[0];
        if (lenient !== undefined) return lenient;
        last = new Error('Gemini 응답을 해석하지 못했어요. 다시 시도해 주세요.'); continue;
      }
      last = r.status===413
        ? new Error('캡처 용량이 너무 커요. 장수를 줄이거나 다시 시도해 주세요.')
        : (r.status===404 || r.status===501)
          ? new Error('백엔드(/api/gemini)가 연결되지 않았어요. Vercel 배포 주소나 백엔드 서버에서 실행해 주세요.')
          : new Error(`Gemini 오류 (${m}, ${r.status}): ${j.error?.message||'알 수 없는 오류'}`);
      if (j.error?.code==='MISSING_KEY' || r.status===400 || r.status===401 || r.status===403 || r.status===404 || r.status===413 || r.status===501) throw last;
      if (r.status===500 || r.status===503){ await sleep(2000*(attempt+1)); continue; }
      break;
    }
  }
  }
  throw last;
}
let ytUnits = {search:0, other:0};
// 주소에 ?pool 이 있으면 YouTube를 부르지 않고 한도가 끝난 것처럼 동작 (예비 풀 시험용, 한도를 쓰지 않음)
const POOL_TEST = new URLSearchParams(location.search).has('pool');
// 주소에 ?save 가 있으면 하루 100번뿐인 검색만 모아 둔 영상으로 대신하고, 싼 조회(인기 차트·채널, 1단위)는 그대로 쓴다. 친구들에게 나눠 줄 때 한도를 아끼는 용도
const SAVE = new URLSearchParams(location.search).has('save');
const V1 = new URLSearchParams(location.search).has('v1');   // ?v1 이면 예전 반대 피드 (12/21 이전) — 비교용
let ytOut = POOL_TEST;   // YouTube 한도가 끝났는지
async function yt(path, params){
  if (ytOut || (SAVE && path === 'search')){   // 한도가 끝났으면 검색·영상 정보는 예비 풀에서 YouTube 응답 모양으로 돌려준다 (다리 놓기·7일 루틴도 그대로 동작)
    const fake = await poolApi(path, params).catch(e => (console.warn(e), null));
    if (fake) return fake;
    throw new Error(`${ytOut ? 'YouTube 한도 초과' : '아껴 쓰기'} (${path}, 호출 안 함)`);
  }
  const r = await fetch('/api/youtube?'+new URLSearchParams({path,...params}));
  ytUnits[path==='search'?'search':'other']++;
  const j = await r.json().catch(()=>({}));
  if(!r.ok){
    if ((r.status===403 || r.status===429) && /quota/i.test(JSON.stringify(j))) ytOut = true;   // 12/21: 검색 한도 초과가 429로 옴
    throw new Error(`YouTube 오류 (${path}, ${r.status}): ${j.error?.message||''}`);
  }
  return j;
}
const ytTry = (path, params) => yt(path, params).catch(e => { console.warn(e.message); return {items:[]}; });

/* ───────── 1단계: 캡처 읽기 + 성향 분석 ───────── */
const images = []; // {b64, url} — 이번 접속 중에만 메모리에 둠
function sourceToShot(src, w, h){
  const s = Math.min(1, 1280/Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w*s); c.height = Math.round(h*s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  // 평균 밝기(0~1): 흰 화면이면 높고 다크모드면 낮다
  const t = document.createElement('canvas'); t.width = 64; t.height = 36;
  const tc = t.getContext('2d'); tc.drawImage(c, 0, 0, 64, 36);
  const px = tc.getImageData(0, 0, 64, 36).data; let L = 0;
  for (let i=0;i<px.length;i+=4) L += (0.2126*px[i] + 0.7152*px[i+1] + 0.0722*px[i+2]) / 255;
  const data = c.toDataURL('image/jpeg', 0.75);
  return {b64: data.split(',')[1], url: data, w, h, lum: L/(px.length/4)};
}
function fileToJpeg(file){
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const shot = sourceToShot(img, img.width, img.height); URL.revokeObjectURL(url); res(shot); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('이미지를 읽지 못했어요: '+file.name)); };
    img.src = url;
  });
}
async function readScreens(){
  const catSpec = Object.entries(CATS).map(([k,v])=>k+'='+v).join(', ');
  if (images.length <= 4){
    const prompt = `다음 이미지들은 한 사용자의 PC 유튜브 홈 화면(추천 피드) 캡처다. 구독 목록 캡처가 섞여 있을 수 있다.
1) 추천 피드에 보이는 모든 영상의 제목과 채널명을 빠짐없이 읽어라. 같은 영상은 한 번만. 광고는 제외. 글자가 잘려 있으면 보이는 만큼만 적는다. 없는 영상을 지어내지 마라.
2) 각 영상에 유튜브 카테고리 ID 하나를 붙여라. 가능한 ID: ${catSpec}
3) 각 영상의 제작 국가를 ISO 2자리 코드로 추정하라(한국어 영상이면 KR).
4) 구독 목록 캡처가 있으면 채널명을 subscriptions에 적어라(없으면 빈 배열).
5) 전체를 보고 이 사용자의 관심사를 분석하라.
JSON만 출력:
{"videos":[{"t":"제목","ch":"채널명","cat":20,"cc":"KR"}],
 "subscriptions":["채널명"],
 "keywords":[{"w":"관심사 키워드(명사, 채널명 제외)","n":1에서 10 사이 중요도,"c":이 키워드가 가장 잘 맞는 유튜브 카테고리 ID(위 목록 중 하나)}],
 "summary":"이 사용자의 알고리즘이 어떤 모습인지 2~3문장. '당신의 피드는'으로 시작.",
 "traits":["짧은 특징 태그 4~6개 (예: 게임 실황 위주, 국내 영상 편중)"],
 "mainCountry":"가장 많은 제작 국가 코드",
 "politics":{"detected":시사·정치 영상이 3개 이상이면 true,"note":"detected일 때만: 어떤 관점의 채널이 많은지 중립적으로 한 문장, '~로 추정'으로 끝낼 것"}}
keywords는 30~40개.`;
    const parts = [{text: prompt}, ...images.map(i => ({inline_data:{mime_type:'image/jpeg', data:i.b64}}))];
    const r = await gemini(parts);
    if(!Array.isArray(r.videos) || !r.videos.length) throw new Error('캡처에서 영상을 찾지 못했어요. 유튜브 홈 화면 캡처가 맞는지 확인해 주세요.');
    return r;
  }
  // 5장 이상: Vercel 서버리스 요청 크기 한도(4.5MB)를 넘지 않게 4장씩 나눠 판독 후 텍스트로 종합
  const batchPrompt = `다음 이미지들은 한 사용자의 PC 유튜브 홈 화면(추천 피드) 캡처다. 구독 목록 캡처가 섞여 있을 수 있다.
1) 추천 피드에 보이는 모든 영상의 제목과 채널명을 빠짐없이 읽어라. 같은 영상은 한 번만. 광고는 제외. 글자가 잘려 있으면 보이는 만큼만 적는다. 없는 영상을 지어내지 마라.
2) 각 영상에 유튜브 카테고리 ID 하나를 붙여라. 가능한 ID: ${catSpec}
3) 각 영상의 제작 국가를 ISO 2자리 코드로 추정하라(한국어 영상이면 KR).
4) 구독 목록 캡처가 있으면 채널명을 subscriptions에 적어라(없으면 빈 배열).
JSON만 출력:
{"videos":[{"t":"제목","ch":"채널명","cat":20,"cc":"KR"}],"subscriptions":["채널명"]}`;
  const seenV = new Map(), seenS = new Set(), subs = [];
  for (let i = 0; i < images.length; i += 4){
    const chunk = images.slice(i, i + 4);
    LOG(`캡처 ${i+1}~${i+chunk.length}/${images.length}장 판독 중…`, 'dim');
    const r = await gemini([{text: batchPrompt}, ...chunk.map(x => ({inline_data:{mime_type:'image/jpeg', data:x.b64}}))]);
    for (const v of (r.videos || [])){
      if (!v || !v.t) continue;
      const k = norm(v.t); if (!k) continue;
      const prev = seenV.get(k);
      if (!prev || (!prev.ch && v.ch)) seenV.set(k, v);
    }
    for (const s of (r.subscriptions || [])){
      const k = norm(s); if (k && !seenS.has(k)){ seenS.add(k); subs.push(s); }
    }
  }
  const videos = [...seenV.values()];
  if (!videos.length) throw new Error('캡처에서 영상을 찾지 못했어요. 유튜브 홈 화면 캡처가 맞는지 확인해 주세요.');
  LOG(`전체 ${videos.length}개 영상 종합 분석 중…`, 'dim');
  const lines = videos.slice(0, 180).map(v => `[${CATS[v.cat]||CATS[22]}|${(v.cc||'KR').toUpperCase()}] ${v.t}${v.ch ? ' — ' + v.ch : ''}`).join('\n');
  const sumPrompt = `다음은 한 사용자의 유튜브 홈 화면 캡처에서 읽어 낸 영상 ${videos.length}개 목록이다.
${lines}${subs.length ? `\n[구독 채널] ${subs.slice(0, 80).join(', ')}` : ''}

가능한 카테고리 ID: ${catSpec}
전체를 보고 이 사용자의 관심사를 분석하라.
JSON만 출력:
{"keywords":[{"w":"관심사 키워드(명사, 채널명 제외)","n":1에서 10 사이 중요도,"c":이 키워드가 가장 잘 맞는 유튜브 카테고리 ID(위 목록 중 하나)}],
 "summary":"이 사용자의 알고리즘이 어떤 모습인지 2~3문장. '당신의 피드는'으로 시작.",
 "traits":["짧은 특징 태그 4~6개 (예: 게임 실황 위주, 국내 영상 편중)"],
 "mainCountry":"가장 많은 제작 국가 코드",
 "politics":{"detected":시사·정치 영상이 3개 이상이면 true,"note":"detected일 때만: 어떤 관점의 채널이 많은지 중립적으로 한 문장, '~로 추정'으로 끝낼 것"}}
keywords는 30~40개.`;
  let meta = await gemini([{text: sumPrompt}]);
  // 관심사 키워드가 비어 오면 한 번 더 받는다 (빈 워드클라우드로 저장되지 않게)
  if (!Array.isArray(meta?.keywords) || !meta.keywords.length){
    LOG('관심사 키워드를 다시 받는 중…', 'dim');
    try { const again = await gemini([{text: sumPrompt}]); if (Array.isArray(again?.keywords) && again.keywords.length) meta = {...meta, ...again}; } catch(e){ console.warn(e); }
  }
  return {...meta, videos, subscriptions: subs};
}
function summarize(raw){
  const seen = new Map();
  for (const v of (raw.videos || [])){
    if (!v || !v.t) continue;
    const k = norm(v.t) || v.t;
    const prev = seen.get(k);
    if (!prev || (!prev.ch && v.ch)) seen.set(k, v);
  }
  const vids = [...seen.values()];
  const n = vids.length || 1, catCount = {}, chCount = {}, ccCount = {};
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
    // 아침 저장본의 한국 채널 목록에서 먼저 찾고, 없을 때만 검색 (v2)
    const known = !V1 && typeof ANTI !== 'undefined' ? await ANTI.channelId(ch.name) : '';
    const s = known ? null : await ytTry('search', {part:'snippet', type:'channel', q:ch.name, maxResults:1});
    const id = known || s.items?.[0]?.id?.channelId; if (id) found.push({ch, id});
    LOG(`채널 ${known ? '저장본' : '검색'} '${ch.name}' (${ch.count}번) → ${id ? '찾음' : '못 찾음'}`);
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
  const catLine = Object.keys(CATS).sort((a,b)=>(A.catCount[b]||0)-(A.catCount[a]||0)).map(id => `${CATS[id]} ${A.catCount[id]||0}개(${Math.round((A.catCount[id]||0)/A.n*100)}%)`).join(', ');
  const prompt = `한 사용자의 유튜브 추천 피드 분석 결과다. 이 사용자의 알고리즘과 "반대되는" 영상을 찾기 위한 기준을 만들어라.

[첫 인상 요약(숫자 확인 전)] ${A.summary}
[영상 ${A.n}개의 카테고리 분포, 많은 순] ${catLine}
[주 제작 국가] ${A.mainCountry}
[관심 키워드] ${A.keywords.map(k=>k.w).join(', ')}
[시사·정치] ${A.politics?.detected ? A.politics.note : '시사·정치 영상 거의 없음'}
[자주 나온 채널]
${A.topChannels.map(c=>`- ${c.name} (${c.count}회${c.subs?', 구독자 '+c.subs:''}) 소개: ${c.desc||'정보 없음'} / 최근 영상: ${(c.recent||[]).join(' | ')||'정보 없음'}`).join('\n')}
[구독 채널] ${A.subscriptions.join(', ')||'정보 없음'}
[피드 영상 제목 일부] ${A.titles.slice(0,60).join(' | ')}

JSON만 출력:
{"summary":"이 사용자의 알고리즘이 어떤 모습인지 2~3문장. '당신의 피드는'으로 시작.",
 "channels":[{"name":"위 채널명 그대로","tendency":"이 채널이 어떤 채널이고 어떤 성향·시청층인지 한 문장. 추정임을 드러낼 것"}],
 "sameDifferent":[{"q":"유튜브 검색어","reason":"왜 이 사용자의 알고리즘과 반대인지 한 문장"}],
 "facets":[{"t":"피드 영상 제목 앞 20자","topic":"세부 주제 (예: 클라이밍, AI 산업, 아이돌 무대)","tech":"제목이 기술을 찬양·과장하면 1, 비판·우려하면 −1, 그 밖에는 null","pol":"제목에 정파적 관점이 드러나면 −1 진보 ~ 1 보수, 그 밖에는 null"}],
 "persona":{"tech":"−1~1 숫자: 피드 전체의 기술 태도","pol":"−1~1 숫자 또는 null: 시사·정치 영상이 없으면 null","idol":"자주 나오는 아이돌·연예인 이름, 없으면 빈 문자열","traits":[{"t":"특징 (예: 기술 낙관)","why":"근거가 된 영상 제목"}],"blind":["이 사람이 모를 법한 세계"]},
 "otherPerspective":[{"axis":"정치|기술|아이돌|생활","q":"유튜브 검색어","reason":"한 문장"}],
 "bridge":{"from":"이 사람 피드의 대표 관심사 한 단어","to":"이 사람이 거의 안 보는 분야 한 단어"},
 "rookie":{"q":"유튜브 검색어","reason":"한 문장"},
 "unknownWorlds":[{"title":"짧은 제목","desc":"이 사용자가 모르는 세계를 한두 문장으로 소개"}],
 "closing":"이 사용자에게 건네는 마무리 두 문장. 알고리즘이 이 피드를 어떻게 좁혀 왔는지, 그리고 반대 영상이 그 바깥을 보여 준다는 것."}

규칙:
- sameDifferent는 정확히 4개. 사용자가 많이 보는 카테고리 "안에서" 보지 않는 것을 고른다(예: 개 영상 → 고양이, 축구 → 배구, FPS 게임 → 농사 게임). 서로 다른 카테고리에서 고를 것. 반드시 위 분포에서 피드의 10% 이상을 차지하는 카테고리 안에서 고르고, reason에 어느 카테고리 안에서 무엇이 다른지 적을 것. 성별 고정관념으로 반대를 정하지 말 것.
- facets: 피드 영상 제목을 하나씩 쪼개 본다 (피드 영상 전부, 최대 100개). 제목·채널로 주제와 태도를 추정하고, 모르면 null. tech·pol은 엄격하게: 기술을 다루는 강의·리뷰·사용법·뉴스·실습은 태도가 없으니 null이다. "혁명", "미쳤다", "끝났다", "핵폭탄급", "무조건 사라" 같은 찬양·과장이 제목에 있을 때만 1, "위험", "거품", "부작용", "규제해야" 같은 비판이 있을 때만 −1. pol도 단순 보도·중계는 null, 한쪽 진영을 편드는 표현이 있을 때만 값을 준다.
- persona: facets를 종합한다. traits는 근거 영상이 5개 이상인 특징만 3~5개, 각각 근거 영상 제목과 개수를 붙인다. blind는 3개.
- otherPerspective는 해당하는 축마다 하나씩, 그리고 마지막에 axis "생활" 하나는 항상 넣는다 (최대 4개). 같은 관심사 "안에서" 반대 입장을 고른다. 쏠림이 뚜렷한지는 사이트가 facets 개수로 다시 판정하니, 축은 가능성이 있으면 넣어라:
  · 시사·정치 영상이 있으면 axis "정치": 피드에 많은 쪽과 반대 성향의 시사 콘텐츠. 검색어에 반대 성향이 드러나야 한다 (예: 피드가 보수 성향이면 "진보 성향 시사 해설", 진보 성향이면 "보수 성향 시사 해설"). 중계·속보처럼 성향이 없는 검색어 금지. 특정 정당·인물 비하 금지
  · 기술 영상에 낙관적이면 axis "기술": 같은 기술의 부작용·비판·규제를 다루는 영상 (비관적이면 그 반대)
  · 특정 아이돌·연예인이 많으면 axis "아이돌": 다른 그룹·다른 장르의 인기 무대
  · axis "생활"(항상 마지막): 이 사용자와 다른 연령대·생활방식의 사람들이 즐겨 보는 주제
- bridge: from은 이 사람이 가장 좋아하는 주제, to는 아래 '한 번도 안 나온 카테고리'나 blind 중 하나.
- rookie는 이 사용자가 보지 않는 주제 중 개인이 막 올린 영상이 많을 법한 짧은 검색어 2단어(예: 첫 브이로그, 자취 요리).
- 검색어는 사용자의 주 언어로 2~4단어, 실제로 유튜브에 치면 영상이 나올 법한 말.
- unknownWorlds는 3개. 특정 집단을 비하하거나 단정하지 말 것.
- closing은 알고리즘을 칭찬하거나 지금 피드가 잘 짜였다고 말하지 말 것. 이 사이트는 알고리즘이 보여 주지 않은 것을 보여 주는 곳이다.
- summary는 위 카테고리 분포를 근거로 다시 쓴다. 카테고리를 말할 때는 분포의 순서를 그대로 따르고, 가장 많은 카테고리를 먼저 말할 것. 상위 3개가 아닌 카테고리를 '비중이 높다', '많다'고 하지 말 것. 퍼센트를 쓰면 위 숫자를 그대로 쓸 것. 숫자에 없는 내용은 키워드·제목에서 보이는 사실만.
- 맞춤법을 지킬 것.`;
  const p = await gemini([{text: prompt}]);
  if (p.summary){ A.summary = p.summary; A.summaryChecked = true; }   // 숫자를 보고 다시 쓴 요약
  for (const c of (p.channels||[])){ const t = A.topChannels.find(x => norm(x.name)===norm(c.name)); if (t) t.tendency = c.tendency; }
  A.plan = {
    sameDifferent: (p.sameDifferent||[]).filter(x=>x&&x.q).slice(0,4),
    otherPerspective: (p.otherPerspective||[]).filter(x=>x&&x.q).slice(0,4),
    facets: (p.facets||[]).slice(0,100), persona: p.persona||{}, bridge: p.bridge||null,
    rookie: p.rookie?.q ? p.rookie : {q:'첫 브이로그', reason:'알고리즘이 거의 보여주지 않는 갓 시작한 채널이에요.'},
    unknownWorlds: (p.unknownWorlds||[]).slice(0,3), closing: p.closing||''
  };
  judgeAxes(A);
}

// 쏠림 판정 (12/21 피드백): 관련 영상이 충분히 많고 한쪽으로 확실히 치우쳤을 때만 '반대 입장' 축으로 쓴다.
// 기술 영상 몇 개로 '기술 낙관'이라고 단정하면, 결국 비슷한 과학기술 영상이 반대 영상으로 뜬다.
const AXIS_RULE = {
  기술: {key:'tech', min:6, share:.15, mean:.5, side:.8},   // 관련 영상 6개 이상·피드의 15% 이상, 평균 태도 ±0.5 이상, 80% 이상이 한쪽
  정치: {key:'pol',  min:5, share:.10, mean:.4, side:.75}
};
function judgeAxes(A){
  const P = A.plan, F = P.facets || [], n = Math.max(F.length, 1), out = {};
  for (const [name, r] of Object.entries(AXIS_RULE)){
    const num = v => /진보/.test(v) ? -1 : /보수/.test(v) ? 1 : parseFloat(v);   // AI가 숫자 대신 '보수'처럼 답할 때도 있다
    const xs = F.map(f => num(f?.[r.key])).filter(x => isFinite(x) && x !== 0);
    const pos = xs.filter(x => x > 0).length, neg = xs.length - pos, mean = xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
    out[name] = {cnt: xs.length, n, mean, ok: xs.length >= r.min && xs.length/n >= r.share && Math.abs(mean) >= r.mean && Math.max(pos,neg)/Math.max(1,xs.length) >= r.side};
  }
  const idol = String(P.persona?.idol || '').trim(), titles = (A.titles || []).map(norm);
  const names = idol.split(/[,/·、]+/).map(norm).filter(x => x.length >= 2);   // '투어스, 하츠투하츠'처럼 여러 이름
  const hit = names.length ? titles.filter(t => names.some(nm => t.includes(nm))).length : 0;
  out.아이돌 = {cnt: hit, n: Math.max(titles.length, 1), name: idol, ok: !!idol && hit >= 5 && hit / Math.max(titles.length,1) >= .08};
  // 통과한 축 + '생활'만 남기고, 2개가 안 되면 '생활'로 채운다
  const keep = (P.otherPerspective || []).filter(x => x.axis === '생활' || out[x.axis]?.ok);
  const life = (P.otherPerspective || []).filter(x => x.axis === '생활');
  P.otherPerspective = [...keep.filter(x => x.axis !== '생활'), ...life].slice(0, Math.max(2, keep.filter(x => x.axis !== '생활').length));
  P.axes = out;
  return out;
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
  if (ytOut) return poolFeed(A);
  if (!V1 && typeof ANTI !== 'undefined'){
    try { const s = await ANTI.buildFeed(A); if (s && s.flat().length >= CONFIG.SETS * CONFIG.LAYOUT.length * .6) return s; }
    catch(e){ console.warn('반대 피드 v2 실패, 예전 방식으로', e); }
  }
  const region = COUNTRY[A.mainCountry] ? A.mainCountry : 'KR';
  const lang = region==='KR' ? 'ko' : undefined;
  const mine = new Set((A.allChannels||[]).map(norm));
  const P = A.plan, pools = {same:[], other:[], cat:[], foreign:[], rookie:[]};
  const sp = q => { const o = {part:'snippet', type:'video', q, maxResults:25, regionCode:region, safeSearch:'moderate'}; if(lang) o.relevanceLanguage = lang; return o; };
  const ids = r => (r.items||[]).map(i=>i.id?.videoId||i.id).filter(x=>typeof x==='string');
  const jobs = [];
  P.sameDifferent.forEach(s => jobs.push(ytTry('search', sp(s.q)).then(r => { LOG(`검색 '${s.q}' → 영상 ${ids(r).length}개`); pools.same.push({ids:ids(r), reason:s.reason, tag:s.q}); })));
  P.otherPerspective.forEach(s => jobs.push(ytTry('search', sp(s.q)).then(r => { LOG(`검색 '${s.q}' → 영상 ${ids(r).length}개`); pools.other.push({ids:ids(r), reason:s.reason, tag:s.q}); })));
  jobs.push(ytTry('search', {...sp(P.rookie.q), order:'date', maxResults:50, videoDuration:'medium', publishedAfter:new Date(Date.now()-30*864e5).toISOString()})
    .then(r => pools.rookie.push({ids:ids(r), reason:P.rookie.reason, tag:P.rookie.q})));
  let fallback = 0;
  for (const c of missingCats(A)){
    const cnt = A.catCount[c]||0;
    // 이유 문구는 영상을 어디서 가져왔는지에 맞춘다: 인기 차트면 '지금 인기', 차트가 없어 검색으로 채웠으면 인기라고 하지 않는다
    const head = cnt ? `피드 ${A.n}개 중 '${CATS[c]}' 영상은 ${cnt}개뿐이에요.` : `피드 ${A.n}개 중 '${CATS[c]}' 영상은 하나도 없었어요.`;
    const why = {chart: `${head} 지금 ${COUNTRY[region]||region}에서 이 카테고리 인기 영상이에요.`, search: `${head} 내 알고리즘이 데려가지 않은 카테고리의 영상이에요.`};
    let src = 'chart';
    jobs.push(yt('videos', {part:'id', chart:'mostPopular', regionCode:region, videoCategoryId:c, maxResults:30})
      .catch(() => (src = 'search', fallback++ < CONFIG.CAT_SEARCH_FALLBACK)
        ? ytTry('search', {part:'snippet', type:'video', videoCategoryId:c, regionCode:region, maxResults:25, videoDuration:'medium', order:'viewCount', publishedAfter:new Date(Date.now()-90*864e5).toISOString(), ...(lang?{relevanceLanguage:lang, q:CAT_Q[c]||CATS[c]}:{})})
        : {items:[]})
      .then(r => { const l = ids(r); LOG(`안 나온 카테고리 '${CATS[c]}' ${src === 'chart' ? '인기 영상' : '검색 영상'} → ${l.length}개`); if (l.length) pools.cat.push({ids:l, reason: why[src], tag:CATS[c]}); }));
  }
  for (const rc of shuffle(CONFIG.FOREIGN.filter(r=>r!==region)).slice(0, CONFIG.SETS)){
    jobs.push(ytTry('videos', {part:'id', chart:'mostPopular', regionCode:rc, maxResults:20}).then(r => {
      const l = ids(r); LOG(`${COUNTRY[rc]} 실시간 인기 → ${l.length}개`); if (l.length) pools.foreign.push({ids:l, tag:COUNTRY[rc],
        reason:`피드의 ${pct(A.mainCountryShare)}%가 ${COUNTRY[region]||region} 영상이에요. 이건 지금 ${COUNTRY[rc]}에서 가장 많이 보는 영상이에요.`});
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
  for (const k of ['same','other']) for (const p of pools[k]) for (const v of p.items) if (v.views<=CONFIG.ROOKIE_MAX_VIEWS && !lowIds.has(v.id)){ lowIds.add(v.id); low.push(v); }
  if (low.length){
    for (const k of ['same','other']) for (const p of pools[k]) p.items = p.items.filter(v=>!lowIds.has(v.id));
    pools.rookie.push({items:low.sort((a,b)=>a.views-b.views), tag:'마이너', reason:'알고리즘이 거의 보여주지 않는, 아직 본 사람이 거의 없는 영상이에요.'});
  }
  const sets = assemble(pools);
  // 도중에 한도가 끝나 칸이 많이 비었으면 예비 풀로 다시 채운다
  if (ytOut && sets.flat().length < CONFIG.SETS * CONFIG.LAYOUT.length * .6) return poolFeed(A);
  if (!sets.length) throw new Error('반대 영상을 가져오지 못했어요. YouTube API 한도를 확인해 주세요.');
  return sets;
}
// 칸 종류별 영상 묶음(pools)을 반대 피드 묶음 SETS개 × LAYOUT 12칸으로 조립
function assemble(pools, layout = CONFIG.LAYOUT){
  const used = new Set();
  const take = (kind, k, i, setTags) => {
    const list = pools[kind]; if(!list.length) return null;
    const turn = k*layout.filter(x=>x===kind).length + i;
    // 한 묶음 안에서는 아직 안 쓴 분야(태그)를 먼저: 사각지대 4칸이 한 분야로 몰리지 않게
    const order = list.map((_, t) => list[(turn+t)%list.length]);
    order.sort((a, b) => setTags.has(a.tag) - setTags.has(b.tag));
    for (const p of order){
      const v = p.items.find(x=>!used.has(x.id));
      if (v){ used.add(v.id); setTags.add(p.tag);
        const reason = kind==='rookie' ? `조회수 ${views(v.views)}. ${p.reason}` : p.reason;
        return {...v, kind, tag:p.tag, reason}; }
    }
    return null;
  };
  const sets = [];
  for (let k=0;k<CONFIG.SETS;k++){
    const seen = {}, set = [], setTags = new Set();
    for (const kind of layout){ const i = seen[kind] = (seen[kind]??-1)+1; const v = take(kind,k,i,setTags); if (v) set.push(v); }
    if (set.length) sets.push(set);
  }
  return sets;
}

/* ───────── 예비 풀: YouTube 한도가 끝났을 때 ─────────
   data/pool.json = outside-the-feed가 매일 모으는 영상 중 쇼츠를 뺀 한국·해외 영상 (tools/make_pool.py)
   검색 대신 제목·채널·세부 주제에 검색어 낱말이 몇 개 들어 있는지로 고르고, 인기 차트 대신 카테고리별 최근 영상을 쓴다 */
let POOL = null;
async function loadPool(){
  if (POOL) return POOL;
  const j = await (await fetch('data/pool.json')).json();
  const c = j.cols, sec = n => { const h = Math.floor(n/3600), m = Math.floor(n%3600/60), s2 = String(n%60).padStart(2,'0'); return h ? `${h}:${String(m).padStart(2,'0')}:${s2}` : `${m}:${s2}`; };
  POOL = j.v.map(r => { const o = Object.fromEntries(c.map((k, i) => [k, r[i]]));
    return {id:o.id, title:o.title, channel:o.channel, chId:o.chId, desc:'', thumb:`https://i.ytimg.com/vi/${o.id}/mqdefault.jpg`,
      views:o.views, at:o.at, dur:sec(o.sec), secs:o.sec, cat:o.cat, short:false, avatar:'', sub:o.sub, global:!!o.global, pool:true}; });
  POOL.made = j.made;
  return POOL;
}
// 지워지거나 비공개가 된 영상은 썸네일이 120×90 회색 그림으로 온다 → 미리 걸러 낸다
const DEAD = new Set(), THUMB_OK = new Map();
function thumbOk(id){
  if (!THUMB_OK.has(id)) THUMB_OK.set(id, new Promise(res => {
    const i = new Image(), t = setTimeout(() => res(true), 6000);
    i.onload = () => { clearTimeout(t); res(i.naturalWidth > 120); };
    i.onerror = () => { clearTimeout(t); res(false); };
    i.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
  }).then(ok => (ok || DEAD.add(id), ok)));
  return THUMB_OK.get(id);
}
async function aliveOnly(list, need){
  const out = [];
  for (let i = 0; i < list.length && out.length < need; i += need){
    const chunk = list.slice(i, i + need), ok = await Promise.all(chunk.map(v => thumbOk(v.id)));
    chunk.forEach((v, j) => { if (ok[j] && out.length < need) out.push(v); });
  }
  return out;
}
const poolWords = q => String(q||'').toLowerCase().split(/[\s,·/]+/).filter(w => w.length >= 2);
const poolHay = v => (v.title + ' ' + v.channel + ' ' + v.sub).toLowerCase();
// 검색어 낱말이 2개 이상이면 2개 이상 겹쳐야 고른다 (낱말 하나만 겹쳐 엉뚱한 영상이 나오지 않게). 제목에 겹치면 더 높게
function poolMatch(list, q){
  const ws = poolWords(q), need = Math.min(2, ws.length);
  return list.map(v => { const h = poolHay(v), t = v.title.toLowerCase(), m = ws.filter(w => h.includes(w));
      return {v, n: m.length, s: m.length * 2 + m.filter(w => t.includes(w)).length}; })
    .filter(x => x.n && x.n >= need).sort((a, b) => b.s - a.s || Math.random() - .5).map(x => x.v);
}
// YouTube API 흉내: search(영상·채널), videos(id로 상세). 나머지는 null → 원래처럼 실패
async function poolApi(path, p){
  const all = (await loadPool()).filter(v => !DEAD.has(v.id));
  const iso = sec => `PT${Math.floor(sec/3600)}H${Math.floor(sec%3600/60)}M${sec%60}S`;
  if (path === 'search' && p.type === 'video'){
    const hit = await aliveOnly(poolMatch(all.filter(v => !v.global), p.q), +p.maxResults || 10);
    return {items: hit.map(v => ({id: {videoId: v.id}}))};
  }
  if (path === 'search' && p.type === 'channel'){
    const q = norm(p.q), v = all.find(v => norm(v.channel) === q) || all.find(v => norm(v.channel).includes(q) || (norm(v.channel).length >= 3 && q.includes(norm(v.channel))));
    return {items: v ? [{id: {channelId: v.chId}, snippet: {channelTitle: v.channel, title: v.channel, description: '', thumbnails: {}}}] : []};
  }
  if (path === 'videos' && p.id){
    const want = new Set(String(p.id).split(','));
    return {items: all.filter(v => want.has(v.id)).map(v => ({id: v.id,
      snippet: {title: v.title, channelTitle: v.channel, channelId: v.chId, description: '', thumbnails: {medium: {url: v.thumb}}, publishedAt: v.at, categoryId: String(v.cat)},
      statistics: {viewCount: String(v.views)}, contentDetails: {duration: iso(v.secs)}}))};
  }
  return null;
}
// 썸네일이 죽은 영상이 섞이면 그 영상을 빼고 다시 고른다 (최대 3번)
async function poolFeed(A){
  for (let k = 0; k < 3; k++){
    const sets = await poolFeedOnce(A), flat = sets.flat(), ok = await Promise.all(flat.map(v => thumbOk(v.id)));
    if (ok.every(Boolean) || k === 2){
      const out = sets.map(set => set.filter(v => !DEAD.has(v.id))).filter(set => set.length);
      out.pool = true;
      LOG(`YouTube 한도가 끝나 예비 영상 풀(${POOL.length.toLocaleString()}개, ${String(POOL.made||'').slice(0, 10)} 수집)에서 채웠어요`, 'k');
      return out;
    }
  }
}
async function poolFeedOnce(A){
  const all = (await loadPool()).filter(v => !DEAD.has(v.id));
  const region = COUNTRY[A.mainCountry] ? A.mainCountry : 'KR';
  const mine = new Set((A.allChannels||[]).map(norm));
  const home = all.filter(v => !v.global && !mine.has(norm(v.channel))), abroad = all.filter(v => v.global && !mine.has(norm(v.channel)));
  const byWords = poolMatch;
  const top = Object.keys(A.catCount||{}).sort((a, b) => A.catCount[b] - A.catCount[a]).map(Number);
  const pools = {same:[], other:[], cat:[], foreign:[], rookie:[]};
  // 같은 관심사·다른 관점: 검색어 낱말이 겹치는 영상. 하나도 없으면 사실대로 밝히고 내가 덜 보는 카테고리 영상으로
  const near = (kind, s, cats) => {
    const hit = byWords(home, s.q).slice(0, 25);
    pools[kind].push(hit.length ? {items: hit, reason: s.reason, tag: s.q}
      : {items: shuffle(home.filter(v => cats.includes(v.cat))).slice(0, 25), tag: s.q,
         reason: `'${s.q}'에 맞는 영상이 미리 모아 둔 영상 중엔 없어서, 대신 내가 덜 보는 카테고리 영상을 골랐어요.`});
  };
  const less = CAT_IDS.filter(c => !top.slice(0, 3).includes(c));
  (A.plan?.sameDifferent||[]).forEach(s => near('same', s, top.slice(0, 2)));
  (A.plan?.otherPerspective||[]).forEach(s => near('other', s, less));
  // 빠진 카테고리: 그 카테고리의 최근 영상
  for (const c of missingCats(A)){
    const cnt = A.catCount[c]||0, items = shuffle(home.filter(v => v.cat === c)).concat(shuffle(abroad.filter(v => v.cat === c))).slice(0, 25);
    const head = cnt ? `피드 ${A.n}개 중 '${CATS[c]}' 영상은 ${cnt}개뿐이에요.` : `피드 ${A.n}개 중 '${CATS[c]}' 영상은 하나도 없었어요.`;
    if (items.length) pools.cat.push({items, reason:`${head} 내 알고리즘이 데려가지 않은 카테고리의 영상이에요.`, tag:CATS[c]});
  }
  // 신인: 조회수 2,000 이하 한국 영상, 검색어와 겹치는 것부터
  const low = home.filter(v => v.views <= CONFIG.ROOKIE_MAX_VIEWS);
  const rk = [...new Set([...byWords(low, A.plan?.rookie?.q), ...shuffle(low)])].slice(0, 40).sort((a, b) => a.views - b.views);
  if (rk.length) pools.rookie.push({items: rk, reason: A.plan?.rookie?.reason || '알고리즘이 거의 보여주지 않는, 아직 본 사람이 거의 없는 영상이에요.', tag: A.plan?.rookie?.q || '마이너'});
  // 해외: 나라별 인기 차트 대신 해외 채널 영상 (카테고리 하나씩)
  for (const c of shuffle([...new Set(abroad.map(v => v.cat))]).slice(0, CONFIG.SETS)){
    pools.foreign.push({items: shuffle(abroad.filter(v => v.cat === c)).slice(0, 20), tag:'해외 ' + CATS[c],
      reason:`피드의 ${pct(A.mainCountryShare||1)}%가 ${COUNTRY[region]||region} 영상이에요. 이건 해외 채널이 올린 '${CATS[c]}' 영상이에요.`});
  }
  const sets = assemble(pools);
  if (!sets.length) throw new Error('예비 영상 풀에서도 영상을 고르지 못했어요.');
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
      else if (kind==='cat'){ const c=cats[(k+i)%cats.length]; set.push(mk(kind,CATS[c],`피드 ${A.n}개 중 '${CATS[c]}' 영상은 ${A.catCount[c]||0}개였어요.`,CATS[c])); }
      else { const rc=f[k%f.length]; set.push(mk(kind,COUNTRY[rc]+' 인기 영상',`피드의 ${pct(A.mainCountryShare)}%가 ${COUNTRY[A.mainCountry]||A.mainCountry} 영상이에요.`,COUNTRY[rc])); }
    }
    sets.push(set);
  }
  return sets;
}

/* ───────── 1·2. 분석 텍스트 → 캡처 넘기기 → 반전 ───────── */
const StageSfx = {
  muted: false, ctx: null, lastTick: 0,
  init(){
    try { this.muted = store.get('stageMute') === '1'; } catch { this.muted = false; }
    this.syncBtn();
    const b = $('btnStageMute');
    if (b && !b._bound){ b._bound = 1; b.onclick = () => this.toggle(); }
  },
  syncBtn(){
    const b = $('btnStageMute'); if (!b) return;
    b.textContent = this.muted ? '🔇 음소거' : '🔊 사운드';
    b.setAttribute('aria-pressed', String(this.muted));
    b.classList.toggle('is-muted', this.muted);
  },
  toggle(){
    this.muted = !this.muted;
    try { store.set('stageMute', this.muted ? '1' : '0'); } catch {}
    this.syncBtn();
    if (!this.muted) this.tone(660, 0.06, 'triangle', 0.032, 880);
  },
  ensure(){
    if (this.muted) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch { return null; }
  },
  tone(freq, dur, type = 'sine', gain = 0.04, freqEnd = null, delay = 0){
    const ctx = this.ensure(); if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (freqEnd != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      const peak = Math.min(0.055, Math.max(0.001, gain));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.012, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch {}
  },
  boot(){
    this.tone(330, 0.09, 'triangle', 0.042, 495, 0);
    this.tone(495, 0.13, 'triangle', 0.045, 660, 0.07);
  },
  tick(cls){
    if (this.muted || Stage.skip) return;
    const now = performance.now();
    if (now - this.lastTick < 75) return;
    this.lastTick = now;
    if (cls === 'big') this.tone(520, 0.075, 'triangle', 0.036, 780);
    else this.tone(880, 0.028, 'triangle', 0.018);
  },
  slide(i, n){
    if (this.muted || Stage.skip) return;
    this.tone(260 + Math.min(12, i) * 18, 0.026, 'triangle', 0.022);
  },
  flip(){
    if (this.muted) return;
    this.tone(140, 0.24, 'sawtooth', 0.028, 560, 0);
    this.tone(523.25, 0.28, 'triangle', 0.042, null, 0.06);
    this.tone(783.99, 0.34, 'triangle', 0.038, null, 0.09);
  }
};
StageSfx.init();

const Stage = {
  on:false, skip:false, q:[], timer:null, beat:null, prep:null,
  clockT:null, scanT:null, startedAt:0, lines:0, shots:[],
  // 발표 화면에 보일 필요 없는 개발용 집계 줄 (js/anti.js는 그대로 두고 여기서만 거른다)
  HIDE: [/^반대 피드 v2: 검색/, /^채점 \d+개 · 품질 탈락/],
  stopHud(){
    clearInterval(this.clockT); this.clockT = null;
    clearInterval(this.scanT); this.scanT = null;
  },
  open(){
    this.on = true; this.skip = false; this.q = []; this.prep = null; this.shots = []; this.lines = 0;
    clearTimeout(this.timer); this.timer = null; this.stopBeat(); this.stopHud();
    $('btnSkip').onclick = () => { Stage.skip = true; };
    const st = $('stage'); st.style.transition = ''; st.style.opacity = 1;
    this.fx();
    $('log').innerHTML = ''; $('log').classList.remove('hidden');
    const sl = $('slides'); sl.getAnimations?.().forEach(a => a.cancel());
    sl.classList.add('hidden'); sl.classList.remove('inv', 'mirror'); sl.innerHTML = ''; sl.style.transition = '';
    $('stSeam').classList.remove('on'); $('stMark').classList.remove('on');
    $('stProg').classList.remove('flip'); $('stProg').style.width = '0';
    st.classList.remove('sliding', 'is-err', 'is-flip', 'is-glitch');
    StageSfx.init();
    StageSfx.boot();
    if ($('stUrlTxt')) $('stUrlTxt').textContent = 'youtube.com/feed/recommended';
    if ($('stScanTag')) $('stScanTag').textContent = 'SCANNING';
    if ($('stLineCnt')) $('stLineCnt').textContent = '0 lines';
    if ($('stClock')) $('stClock').textContent = '00:00.0';
    if ($('stBiasHud')) $('stBiasHud').textContent = 'CALC…';
    if ($('stBars')) $('stBars').innerHTML = '<div class="st-bar-empty">피드 카테고리 분포 판독 중…</div>';
    $('stScanImg')?.classList.add('hidden');
    $('stRetroYt')?.classList.remove('hidden');
    $('stPhase').textContent = ''; this.step('알고리즘 분석');
    st.classList.remove('hidden'); document.body.style.overflow = 'hidden';
    this.startedAt = performance.now();
    this.clockT = setInterval(() => {
      if (!this.on) return this.stopHud();
      const s = (performance.now() - this.startedAt) / 1000;
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = (s % 60).toFixed(1).padStart(4, '0');
      if ($('stClock')) $('stClock').textContent = `${mm}:${ss}`;
    }, 100);
  },
  setShots(list){
    clearInterval(this.scanT); this.scanT = null;
    const arr = (list || []).filter(x => x?.url);
    this.shots = arr;
    const img = $('stScanImg'), retro = $('stRetroYt'), tag = $('stScanTag');
    if (!arr.length || !img){ img?.classList.add('hidden'); retro?.classList.remove('hidden'); return; }
    let idx = 0;
    const paint = () => {
      const it = arr[idx % arr.length];
      img.src = it.url; img.classList.remove('hidden'); retro?.classList.add('hidden');
      if (tag) tag.textContent = `CAPTURE ${String((idx % arr.length) + 1).padStart(2, '0')}/${String(arr.length).padStart(2, '0')}`;
      idx++;
    };
    paint();
    if (arr.length > 1) this.scanT = setInterval(() => { if (this.on) paint(); else this.stopHud(); }, 900);
  },
  setStats(A){
    const box = $('stBars'), hud = $('stBiasHud');
    if (!A || !box) return;
    const n = A.n || 1;
    const rows = CAT_IDS.map(id => ({ id, cnt: A.catCount[id] || 0, p: (A.catCount[id] || 0) / n }));
    const top5 = rows.filter(r => r.cnt > 0).sort((a, b) => b.cnt - a.cnt).slice(0, 5);
    const blind = rows.filter(r => !r.cnt).length;
    let H = 0; for (const r of rows) if (r.p > 0) H -= r.p * Math.log(r.p);
    const bias = Math.round(100 - H / Math.log(CAT_IDS.length) * 100);
    if (hud) hud.textContent = `편향 ${bias} · 사각지대 ${blind}`;
    box.innerHTML = top5.map(r => `
      <div class="st-brow">
        <span>${esc(CATS[r.id])}</span>
        <div class="st-btr"><i data-w="${Math.max(4, Math.round(r.p * 100))}%" style="background:${CAT_NEON[r.id] || '#3fd068'}"></i></div>
        <b>${Math.round(r.p * 100)}%</b>
      </div>`).join('');
    requestAnimationFrame(() => box.querySelectorAll('.st-btr i').forEach(el => { el.style.width = el.dataset.w; }));
  },
  // 진행 막대 · 거울 축 · 반전 끝 로고 (처음 한 번만 만든다)
  fx(){
    if ($('stProg')) return;
    $('stage').insertAdjacentHTML('beforeend', `<i class="st-prog" id="stProg" aria-hidden="true"></i>
      <div class="st-seam" id="stSeam" aria-hidden="true"></div>
      <div class="st-mark" id="stMark" aria-hidden="true">
        <div class="st-mk"><svg viewBox="0 0 29 20"><rect width="29" height="20" rx="5.5" fill="#2fb344"/><path d="M18 5.5v9l-7.5-4.5z" fill="#fff"/></svg><span>ebuTuoY<sup>RK</sup></span></div>
        <p>내 유튜브를 거울에 비춰 뒤집었어요</p>
      </div>`);
  },
  // 단계 이름 → 위쪽 진행 막대 + DevTools 탭 + 4단계 파이프라인 동기화
  step(t){
    $('stStep').textContent = t;
    const m = /^(\d)\/4/.exec(t);
    const p = m ? [0, .14, .38, .6, .8][+m[1]] : {'알고리즘 분석': .06, '반대 영상 모으기': .75, '내가 올린 화면': .9, '반전': 1}[t];
    const bar = $('stProg');
    if (bar && p != null){ bar.style.width = (p * 100) + '%'; bar.classList.toggle('flip', t === '반전'); }
    if ($('stPipePct') && p != null) $('stPipePct').textContent = Math.round(p * 100) + '%';
    const curS = m ? +m[1] : (t === '반대 영상 모으기' ? 4 : (t === '내가 올린 화면' || t === '반전') ? 5 : 1);
    document.querySelectorAll('#stTabs span').forEach(el => el.classList.toggle('on', +el.dataset.t === Math.min(4, curS)));
    document.querySelectorAll('#stSteps li').forEach(li => {
      const s = +li.dataset.s, st = s < curS ? 'done' : s === curS ? 'run' : 'wait';
      li.classList.toggle('done', st === 'done');
      li.classList.toggle('run', st === 'run');
      const b = li.querySelector('b');
      if (b) b.textContent = st === 'done' ? '✓ DONE' : st === 'run' ? 'RUN' : 'WAIT';
    });
    if (t === '반전'){
      $('stage').classList.add('is-flip');
      if ($('stUrlTxt')) $('stUrlTxt').textContent = 'ebutuoy.kr/inverted';
    }
  },
  log(text, cls){
    if (!this.on) return;
    text = String(text);
    if (this.HIDE.some(r => r.test(text))) return;
    this.q.push([text, cls||'']); this.pump();
  },
  pump(){
    if (this.timer) return;
    const tick = () => {
      if (!this.q.length){ this.timer = null; return; }
      const box = $('log'), n = this.skip ? this.q.length : this.q.length > 40 ? 4 : this.q.length > 12 ? 2 : 1;
      let hold = false;
      for (let i=0;i<n && this.q.length;i++){
        const [t,c] = this.q.shift(); const d = document.createElement('div'); d.textContent = t; if (c) d.className = c; box.appendChild(d);
        this.lines++;
        if (!this.skip && (c === 'h' || c === 'big')) StageSfx.tick(c);
        if (c === 'big'){ hold = true; break; }   // 큰 초록 문장은 읽을 시간을 준다
      }
      if ($('stLineCnt')) $('stLineCnt').textContent = `${this.lines} lines`;
      while (box.children.length > 240) box.firstChild.remove();
      this.timer = setTimeout(tick, this.skip ? 0 : hold ? 900 : this.q.length > 12 ? 18 : 55);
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
  // 캡처가 없을 때(샘플·다시 보기): 예비 풀의 실제 영상으로 진짜 유튜브 홈처럼. 피드 카테고리 비중대로 고른다
  prefetch(feed, theme){
    if (!this.prep) this.prep = this.realScreens(feed, theme).catch(e => { console.warn('가짜 유튜브 화면 준비 실패', e); return null; });
    return this.prep;
  },
  async realScreens(feed, theme){
    const list = feed && feed.length ? feed : SAMPLE.feed, cnt = {};
    list.forEach(v => { cnt[v.cat] = (cnt[v.cat] || 0) + 1; });
    const cats = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a]);
    const all = (await loadPool()).filter(v => !DEAD.has(v.id) && !v.global && v.secs > 180 && v.views > 20000);
    const byCat = Object.fromEntries(cats.map(c => [c, shuffle(all.filter(v => v.cat === c)).slice(0, 30)]));
    const bag = shuffle(cats.flatMap(c => Array(Math.max(1, Math.round(cnt[c] / list.length * 12))).fill(c)));
    const pick = [];
    for (let k = 0; pick.length < 52 && k < 400; k++){ const v = byCat[bag[k % bag.length]]?.shift(); if (v) pick.push(v); }
    const ok = await Promise.all(pick.map(v => thumbOk(v.id)));
    const alive = pick.filter((v, i) => ok[i]);
    if (this.on && !this.shots?.length && alive.length) this.setShots(alive.slice(0, 8).map(v => ({ url: v.thumb })));
    const per = 12, n = Math.min(4, Math.floor(alive.length / per));
    if (n < 2) return null;
    const chips = ['전체', ...cats.slice(0, 5).map(c => CATS[c]), '실시간', '최근에 업로드된 동영상'];
    const logo = `<span class="fl"><svg viewBox="0 0 29 20"><rect width="29" height="20" rx="5.5" fill="#ff0033"/><path d="M11 5.5v9l7.5-4.5z" fill="#fff"/></svg>YouTube<sup>KR</sup></span>`;
    const out = [];
    for (let f = 0; f < n; f++){
      const cards = alive.slice(f * per, f * per + per).map(v => `<div class="fc"><div class="ft"><img alt="" src="${esc(v.thumb)}"><em>${esc(v.dur)}</em></div>
        <div class="fd"><i class="fv" style="background:${avaColor(v.channel)}">${esc(String(v.channel || '?').trim().charAt(0))}</i>
        <div><b>${esc(v.title)}</b><span>${esc(v.channel)}</span><span>조회수 ${views(v.views)} · ${ago(v.at)}</span></div></div></div>`).join('');
      out.push(`<div class="fyt ${theme === 'dark' ? 'dark' : 'light'}"><div class="fb">${logo}<span class="fs">검색</span><i class="fa"></i></div>
        <div class="fch">${chips.map((c, i) => `<span${i ? '' : ' class="on"'}>${esc(c)}</span>`).join('')}</div><div class="fg">${cards}</div></div>`);
    }
    return out;
  },
  // 올린 캡처를 처음엔 천천히, 점점 빠르게 넘기다 마지막 장에서 멈춘다
  async flipThrough(shots, feed, theme){
    this.stopBeat(); this.stopHud();
    const real = shots.length ? null : Promise.race([this.prefetch(feed, theme), sleep(this.skip ? 0 : 1400).then(() => null)]);
    await this.drain();
    this.step('내가 올린 화면'); $('stPhase').textContent = '';
    const fakes = shots.length ? null : ((await real) || this.fakeScreens(feed, theme));
    const frames = shots.length ? shots.map(s => s.url) : fakes;
    // 캡처는 미리 디코딩해 둔 같은 <img>를 끼운다 (넘길 때마다 새로 만들면 잠깐 까맣게 비어 보임)
    const els = shots.length ? await Promise.all(frames.map(async (u, i) => { const im = new Image(); im.alt = `올린 캡처 ${i+1}`; im.src = u; await Promise.race([im.decode().catch(() => {}), sleep(1500)]); return im; })) : null;
    $('log').classList.add('hidden'); $('stage').classList.add('sliding');
    const sl = $('slides'); sl.classList.remove('hidden', 'inv', 'mirror');
    const n = frames.length, show = i => {
      if (els){ sl.innerHTML = `<span class="count">${i+1} / ${n}</span>`; sl.prepend(els[i]); return; }
      sl.innerHTML = frames[i] + `<span class="count">${i+1} / ${n}</span>`;
    };
    for (let i=0;i<n;i++){
      show(i);
      if (!this.skip) StageSfx.slide(i, n);
      if (i < n-1) await this.wait(Math.max(70, 420 * Math.pow(1 - i/n, 1.8)));
    }
    await this.wait(900);
  },
  // 반전 = 거울 뒤집기: 가운데 세로축이 빛나고 → 화면이 거울처럼 돌아 좌우·색이 뒤집힌 세계가 나오고 → 초록 ebuTuoY 로고
  // (깜빡임 없음. 모션 감소 설정이면 돌지 않고 바로 뒤집힌 화면)
  async flicker(){
    const sl = $('slides'), fl = $('flash'), seam = $('stSeam'), mark = $('stMark');
    this.step('반전'); $('stPhase').textContent = '알고리즘 반전';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    sl.style.transition = 'none';
    if (reduced || this.skip || !sl.animate){
      sl.classList.add('inv', 'mirror');
      if (!this.skip){ mark.classList.add('on'); await this.wait(800); }
      return;
    }
    seam.classList.add('on');
    await this.wait(340);
    const P = 'perspective(1800px) ';
    await sl.animate([{transform: P + 'rotateY(0deg)'}, {transform: P + 'rotateY(90deg)'}], {duration: 430, easing: 'cubic-bezier(.55,0,.8,.35)', fill: 'forwards'}).finished.catch(() => {});
    sl.classList.add('inv', 'mirror');
    $('stage')?.classList.add('is-glitch');
    StageSfx.flip();
    setTimeout(() => $('stage')?.classList.remove('is-glitch'), 280);
    await sl.animate([{transform: P + 'rotateY(-90deg)'}, {transform: P + 'rotateY(0deg)'}], {duration: 560, easing: 'cubic-bezier(.15,.75,.3,1)', fill: 'forwards'}).finished.catch(() => {});
    seam.classList.remove('on');
    fl.style.transition = 'none'; fl.style.opacity = .22; void fl.offsetWidth;
    fl.style.transition = 'opacity .5s'; fl.style.opacity = 0;
    mark.classList.add('on');
    await this.wait(1000);
  },
  async reveal(theme){
    setTheme(theme);
    this.on = false; this.stopBeat(); this.stopHud();
    const st = $('stage');
    st.style.transition = 'opacity .45s'; st.style.opacity = 0;
    await sleep(this.skip ? 0 : 450);
    st.classList.add('hidden'); document.body.style.overflow = '';
    st.classList.remove('is-glitch');
    $('stMark')?.classList.remove('on'); $('stSeam')?.classList.remove('on');
    animateCards();
  }
};
$('btnSkip').onclick = () => { Stage.skip = true; };
// 원래 연출 그대로: 캡처가 흰 화면이면 사이트는 검게, 다크 모드면 사이트는 하얗게 '뒤집힌다' (기기 설정은 따르지 않음)
function setTheme(t){ if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme; }
// 캡처 밝기 → 캡처가 흰 화면이면 사이트는 검게, 다크모드면 사이트는 하얗게
function themesFor(imgs){
  if (!imgs.length) return {shot:'light', site:'dark'};
  const ls = imgs.map(i => i.lum ?? 0.5).sort((a,b)=>a-b), med = ls[Math.floor(ls.length/2)];
  return med >= 0.5 ? {shot:'light', site:'dark'} : {shot:'dark', site:'light'};
}
// '게임' → '게임이에요', '음악' → '음악이에요', '뉴스/정치' → '뉴스/정치예요' (마지막 글자 받침으로)
function ieyo(w){ const ch = String(w).replace(/[^가-힣]/g, '').slice(-1); return w + (ch && (ch.charCodeAt(0) - 0xAC00) % 28 ? '이에요' : '예요'); }
// 분석 결과를 텍스트로 쏟아내기
function logAnalysis(A, raw){
  if (typeof Stage !== 'undefined') Stage.setStats(A);
  LOG(`영상 ${A.n}개 판독 완료`, 'h');
  (raw ? raw.videos : A.feed).forEach(v => LOG(`[${CATS[v.cat]||CATS[22]}] ${v.t}${v.ch ? '  — ' + v.ch : ''}`));
  LOG('카테고리 분포', 'h');
  CAT_IDS.map(id => [id, (A.catCount[id]||0)/A.n]).sort((a,b)=>b[1]-a[1]).forEach(([id,p]) =>
    LOG(`${CATS[id].padEnd(8,'　')} ${'█'.repeat(Math.round(p*40)) || '·'} ${pct(p)}%`, p ? '' : 'dim'));
  LOG('관심사 키워드: ' + (A.keywords||[]).slice(0,24).map(k=>k.w).join(' · '), 'k');
  const top = CAT_IDS.map(id => [id, A.catCount[id]||0]).sort((a,b)=>b[1]-a[1])[0];
  LOG(`내 피드의 ${pct(top[1]/A.n)}%는 ${ieyo(CATS[top[0]])}`, 'big');
  if (A.summary) LOG(A.summary, 'k');
}
function logPlan(A){
  LOG('채널 성향', 'h');
  (A.topChannels||[]).forEach(c => c.tendency && LOG(`${c.name}: ${c.tendency}`));
  const P = A.plan.persona || {};
  if (P.traits?.length){
    LOG('영상을 하나씩 쪼개 본 성향', 'h');
    P.traits.forEach(t => LOG(`${t.t || t}${t.why ? `  ← '${t.why}'` : ''}`));
    for (const [name, x] of Object.entries(A.plan.axes || {})){
      const what = name === '아이돌' ? (x.name ? `'${x.name}' 영상 ${x.cnt}/${x.n}개` : '자주 나오는 아이돌 없음') : `관련 영상 ${x.cnt}/${x.n}개, 평균 ${x.mean >= 0 ? '+' : ''}${x.mean.toFixed(1)}`;
      LOG(`${name}: ${what} → ${x.ok ? '쏠림이 뚜렷해서 반대 입장을 넣어요' : '쏠렸다고 보기 어려워 반대 입장으로 다루지 않아요'}`, x.ok ? 'k' : 'dim');
    }
    if (P.blind?.length) LOG('모를 법한 세계: ' + P.blind.join(' · '), 'k');
  }
  LOG('반대 기준', 'h');
  (A.plan.sameDifferent||[]).forEach(x => LOG(`같은 관심사, 다른 것 → '${x.q}'  ${x.reason}`));
  (A.plan.otherPerspective||[]).forEach(x => LOG(`${x.axis ? '반대 입장 · ' + x.axis : '반대 입장'} → '${x.q}'  ${x.reason}`));
  LOG(`마이너 영상 → '${A.plan.rookie.q}'`);
  const zero = CAT_IDS.filter(id => !A.catCount[id]).map(id => CATS[id]);
  if (zero.length) LOG(`한 번도 안 나온 카테고리 ${zero.length}개: ${zero.join(' · ')}`, 'k');
}

/* ───────── 화면 그리기 ───────── */
let STATE = null, current = 0, feedKind = 'all';
const KIND_ORDER = ['same','cat','other','foreign','rookie'];
const KIND_CHIP = {all:'전체', same:'같은 관심사', cat:'사각지대 인기', other:'반대 입장', foreign:'해외 인기', rookie:'마이너'};
const feedIdxKey = s => 'ebutuoy.feedIdx:' + (s?.viewing ? 'v:' + s.viewing.id : String(s?.at || (s?.A?.sample ? 'sample' : '0')));
function readFeedIdx(s){ try { return Math.max(0, parseInt(sessionStorage.getItem(feedIdxKey(s)) || '0', 10) || 0); } catch { return 0; } }
function saveFeedIdx(s, i){ try { sessionStorage.setItem(feedIdxKey(s), String(i)); } catch {} }
const MORE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
const avaColor = t => `hsl(${[...String(t||'?')].reduce((h,c)=>(h*31+c.charCodeAt(0))%360,7)} 45% 42%)`;
// 유튜브 홈과 같은 영상 카드 (반대 피드와 복원에서 같이 씀)
function cardHTML(v, opt={}){
  const href = v.ph ? 'https://www.youtube.com/results?search_query='+encodeURIComponent(v.q) : 'https://www.youtube.com/watch?v='+encodeURIComponent(v.id);
  const what = v.ph ? '눌러서 유튜브에서 직접 찾아보세요.' : (v.desc || `${v.channel} 채널의 ${CATS[v.cat]||''} 영상이에요.`);
  const ava = v.avatar ? `<img loading="lazy" decoding="async" src="${esc(v.avatar)}" alt="">` : esc(String(v.channel||'?').trim().charAt(0));
  const whyActs = !v.ph && v.id ? `<div class="why-acts"><span class="why-hint">▶ 눌러서 안전 시식</span><button type="button" class="why-plant" data-plant-id="${esc(v.id)}">↗ 바로 심기</button></div>` : '';
  const why = v.reason ? `<div class="why${whyActs ? ' has-acts' : ''}"><div><b>왜 내 알고리즘과 반대일까</b><p>${esc(v.reason)}</p></div><div><b>어떤 영상?</b><p>${esc(what)}</p></div>${whyActs}</div>` : '';
  const kind = v.kind && !opt.noKind ? `<span class="badge">${v.label ? esc(v.label) : esc(KIND[v.kind]) + (v.kind==='foreign'||v.kind==='cat'?' · '+esc(v.tag):'')}</span>` : '';
  const data = v.ph ? '' : ` data-id="${esc(v.id)}" data-cat="${+v.cat||22}" data-kind="${esc(v.kind||'')}" data-title="${esc(v.title)}"`;
  const imgAttrs = opt.eager ? 'loading="eager" fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
  return `<a class="card" href="${href}" target="_blank" rel="noopener"${data}>
    <div class="thumb">${v.ph ? `<div class="ph">${esc(v.tag)}</div>` : `<img ${imgAttrs} src="${esc(v.thumb)}" alt="">`}${v.dur?`<span class="dur">${esc(v.dur)}</span>`:''}${kind}${why}</div>
    <div class="details">
      <span class="ava" style="background:${v.avatar?'var(--surface-2)':avaColor(v.channel)}">${ava}</span>
      <div class="meta"><h3 class="title">${esc(v.title)}</h3>
        <div class="sub">${esc(v.channel)}</div>
        ${v.ph ? '' : `<div class="sub">조회수 ${views(v.views)} · ${ago(v.at)}</div>`}
      </div>
      <span class="more" aria-hidden="true">${MORE}</span>
    </div></a>`;
}
function feedItems(){
  const sets = STATE.sets || [];
  if (!sets.length) return [];
  if (feedKind === 'all') return sets[current % sets.length] || [];
  const seen = new Set(), pool = [];
  for (const set of sets){
    for (const v of (set || [])){
      if (!v || v.kind !== feedKind) continue;
      const k = v.ph ? `ph:${v.kind}:${v.q||v.tag||''}` : `v:${v.id}`;
      if (seen.has(k)) continue;
      seen.add(k); pool.push(v);
    }
  }
  if (!pool.length) return [];
  const shift = sets.length > 1 ? Math.floor((current % sets.length) * pool.length / sets.length) : 0;
  return pool.slice(shift).concat(pool.slice(0, shift)).slice(0, 12);
}
function blindChipBadge(S){
  const missing = CAT_IDS.filter(id => !(S?.A?.catCount?.[id]));
  if (!missing.length) return '';
  const expCats = new Set((S?.explored || []).map(x => +x.cat));
  const left = missing.filter(id => !expCats.has(id)).length;
  return left > 0 ? `<em class="chip-cnt">미개척 ${left}</em>` : `<em class="chip-cnt ok">✓ 완료</em>`;
}
function syncCatChip(){
  const btn = document.querySelector('#chips button[data-kind="cat"]');
  if (!btn || !STATE) return;
  btn.innerHTML = `${KIND_CHIP.cat}${blindChipBadge(STATE)}`;
}
addEventListener('ebutuoy:explore', syncCatChip);

function renderFeed(){
  const sets = STATE.sets || [], all = sets.flat();
  const kinds = ['all', ...KIND_ORDER.filter(k => all.some(v => v && v.kind === k))];
  if (!kinds.includes(feedKind)) feedKind = 'all';
  const tags = [];
  if (STATE.A.sample) tags.push('샘플');
  if (!STATE.live) tags.push('YouTube 한도 초과 · 검색 링크만 표시돼요');
  else if (STATE.pool) tags.push('YouTube 한도가 끝나 미리 모아 둔 영상으로 채웠어요');
  const fresh = sets.length > 1 ? `<button class="chip" type="button" data-fresh="1">새로운 무관 동영상</button>` : '';
  const note = tags.length ? `<span class="note">${tags.join(' · ')}</span>` : '';
  $('chips').innerHTML = kinds.map(k => `<button class="chip" type="button" aria-pressed="${k===feedKind}" data-kind="${k}">${KIND_CHIP[k]}${k==='cat' ? blindChipBadge(STATE) : ''}</button>`).join('') + fresh + note;
  $('grid').innerHTML = feedItems().map((v, i) => cardHTML(v, {eager: i < 4})).join('');
  if (typeof Taste !== 'undefined') Taste.markCards();
}
function refreshFeed(scrollTop = false){
  if (!STATE || !STATE.sets?.length) return;
  if (STATE.sets.length > 1){
    current = (current + 1) % STATE.sets.length;
    saveFeedIdx(STATE, current);
  }
  feedKind = 'all';
  renderFeed(); animateCards();
  if (scrollTop) window.scrollTo({top: 0, behavior: 'smooth'});
}
// 사이드바 '구독' 자리에 내 알고리즘을 채운 채널 (유튜브 데스크톱 구독 섹션 스타일 + 5개 초과 시 더보기)
function renderSideChannels(){
  const list = (STATE?.A?.topChannels||[]).slice(0, 10);
  const el = $('sideChannels');
  if (!el) return;
  if (!list.length){ el.innerHTML = ''; return; }
  const limit = 5;
  const rows = list.map((c, idx) => {
    const href = c.id ? `https://www.youtube.com/channel/${encodeURIComponent(c.id)}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(c.name)}`;
    const ava = c.thumb ? `<img src="${esc(c.thumb)}" alt="">` : `<span class="ch-ava" style="background:${avaColor(c.name)}">${esc(c.name.replace(/^\(샘플\)\s*/,'').charAt(0))}</span>`;
    const nm = c.name.replace(/^\(샘플\)\s*/, '').split(/\s*[:|｜]\s*/)[0].trim() || c.name;
    return `<a class="nav${idx >= limit ? ' ch-extra hidden' : ''}" href="${href}" target="_blank" rel="noopener" title="${esc(c.name)} · 피드에 ${c.count}회">${ava}<span class="ch-nm">${esc(nm)}</span><span class="dot"></span></a>`;
  }).join('');
  const more = list.length > limit
    ? `<button type="button" class="nav ch-more" id="sideChMore"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg><span>${list.length - limit}개 더보기</span></button>` : '';
  el.innerHTML = `<hr><div class="navh">${STATE.viewing ? '이 사람의 구독 채널' : '구독 · 내 알고리즘 채널'}</div>${rows}${more}`;
  $('sideChMore')?.addEventListener('click', e => {
    const b = e.currentTarget, open = b.classList.toggle('open');
    el.querySelectorAll('.ch-extra').forEach(x => x.classList.toggle('hidden', !open));
    b.querySelector('span').textContent = open ? '간략히 보기' : `${list.length - limit}개 더보기`;
  });
}
function animateCards(){
  document.querySelectorAll('#grid .card').forEach((c,i) => { c.classList.remove('enter'); void c.offsetWidth; c.style.animationDelay = (i*70)+'ms'; c.classList.add('enter'); });
}
function show(state, opt = {}){
  const len = state.sets?.length || 1;
  STATE = state; feedKind = 'all';
  current = (opt.rotate && len > 1) ? (readFeedIdx(state) + 1) % len : 0;
  saveFeedIdx(state, current);
  $('viewUpload').classList.add('hidden'); $('viewResult').classList.remove('hidden');
  $('sideResult').classList.remove('hidden'); $('sideStart').classList.add('hidden');
  setTheme(STATE.A.siteTheme || 'dark');
  if (!STATE.viewing){
    document.body.classList.remove('viewing'); delete document.documentElement.dataset.viewing;
    $('vwHead')?.classList.add('hidden'); $('vwMenu')?.classList.add('hidden');
    const av = $('avatar');
    if (av){ av.classList.remove('is-viewing'); av.style.removeProperty('--vw-c'); av.textContent = '나'; av.title = '나'; }
  }
  renderFeed(); renderSideChannels(); window.scrollTo(0,0); setNav('top');
  try { Viz.render(STATE); } catch(e){ console.error('시각화 오류', e); }
  try { Explore.render(STATE); } catch(e){ console.error('탐험 시각화 오류', e); }
  healDead(STATE);
}
// 12/21 저장해 둔 결과에도 지워진 영상(120×90 회색 썸네일)이 섞여 있을 수 있다 (지워진 영상 거르기가 생기기 전에 만든 결과 등).
// 보여 줄 때 한 번 확인해서, 같은 칸 종류·같은 카테고리의 예비 영상으로 바꿔 끼우고 저장한다. 바꿀 게 없으면 그 칸만 뺀다.
async function healDead(st){
  const flat = st.sets.flat(), ok = await Promise.all(flat.map(v => thumbOk(v.id)));
  if (ok.every(Boolean) || st !== STATE) return;
  let pool = [];
  try { pool = (await loadPool()).filter(v => !DEAD.has(v.id)); } catch {}
  const used = new Set(flat.map(v => v.id)), mine = new Set((st.A.allChannels||[]).map(norm));
  const pick = async v => {
    const fit = pool.filter(c => !used.has(c.id) && !mine.has(norm(c.channel)) && c.cat === v.cat && c.global === !!v.global
      && (v.kind !== 'rookie' || c.views <= CONFIG.ROOKIE_MAX_VIEWS));
    for (const c of shuffle(fit).slice(0, 6)) if (await thumbOk(c.id)){ used.add(c.id); return c; }
    return null;
  };
  let changed = 0;
  for (const set of st.sets) for (let i = set.length - 1; i >= 0; i--){
    const v = set[i]; if (!DEAD.has(v.id)) continue;
    const c = await pick(v); changed++;
    if (!c){ set.splice(i, 1); continue; }
    const reason = /^조회수 [\d,]+회/.test(v.reason || '') ? v.reason.replace(/^조회수 [\d,]+회/, `조회수 ${c.views.toLocaleString()}회`) : v.reason;
    set[i] = {...c, kind: v.kind, tag: v.tag, reason};
  }
  if (!changed || st !== STATE) return;
  save(); renderFeed();
}
function save(){ if (STATE?.viewing) return; try { store.set('result', JSON.stringify(STATE)); } catch {} }   // 다른 사람 보고서를 보는 중에는 내 결과를 덮어쓰지 않음

/* ───────── 전체 흐름 ───────── */
// 분석 시작 전에 나이대·성별·MBTI와 익명 공유 동의를 묻는다
let ASK = {profile:{}, share:false};
function profileFromInputs(){ return ASK.profile || {}; }
function openAsk(){
  if (!$('askAge').options.length || $('askAge').options.length < 2){
    $('askAge').insertAdjacentHTML('beforeend', ['10대','20대','30대','40대','50대 이상'].map(a => `<option>${a}</option>`).join(''));
    $('askGender').innerHTML = GENDERS.map(g => `<option>${g}</option>`).join('');
    $('askMbti').insertAdjacentHTML('beforeend', MBTI_TYPES.map(m => `<option>${m}</option>`).join(''));
    $('askGender').value = '선택 안 함';
  }
  $('askErr').classList.add('hidden');
  $('ask').classList.remove('hidden'); $('askAge').focus();
}
function closeAsk(){ $('ask').classList.add('hidden'); $('btnRun').focus(); }
function answer(share){
  const age = $('askAge').value, gender = $('askGender').value, mbti = $('askMbti').value;
  if (share && !age){ $('askErr').textContent = '익명으로 올리려면 나이대를 골라 주세요.'; $('askErr').classList.remove('hidden'); $('askAge').focus(); return; }
  ASK = {profile: {age: age || '', gender, mbti}, share};
  closeAsk(); run();
}
async function run(){
  $('error').classList.add('hidden');
  $('btnRun').disabled = true; $('btnSample').disabled = true;
  const shots = images.slice(), th = themesFor(shots);
  Stage.open(); Stage.setShots(shots); ytUnits = {search:0, other:0};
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
    if (A.trend){ const t = Object.entries(A.trend).sort((a,b)=>b[1]-a[1]).slice(0,4); LOG('한국 인기 영상에 많은 카테고리: ' + t.map(([id,c]) => `${CATS[id]} ${c}개`).join(' · '), 'k'); }

    Stage.step('3/4 반대 기준 만들기'); LOG('Gemini에 채널 정보 전송, 반대 기준 생성', 'h');
    Stage.heartbeat(['채널 소개글 읽는 중','최근 영상 제목으로 성향 추정 중','같은 관심사 안의 반대 찾는 중','반대 입장 검색어 고르는 중','당신이 모르는 세계 정리 중']);
    await makePlan(A); Stage.stopBeat();
    logPlan(A);

    Stage.step('4/4 반대 영상 모으기'); LOG('반대 영상 수집', 'h');
    let sets, live = true;
    try { sets = await buildFeed(A); } catch(e){ console.warn(e);
      try { sets = await poolFeed(A); } catch(e2){ console.warn(e2); LOG('YouTube 한도 초과: 검색 링크로 대신해요', 'err'); sets = placeholderFeed(A); live = false; } }
    const pool = !!sets.pool;
    LOG(`반대 피드 ${sets.length}묶음 × 12칸 완성`, 'h');
    LOG('알고리즘을 뒤집어요.', 'big');
    delete A.titles;
    show({A, sets, live, pool, at:Date.now()}); save();
    if (ASK.share && typeof Viz !== 'undefined'){
      LOG('동의한 대로 익명으로 모두의 지도에 올려요', 'h');
      Viz.share(A.profile.age, A.profile.gender, A.profile.mbti)
        .then(ok => LOG(ok ? '익명으로 올렸어요 (이름·구독·캡처 제외)' : '이미 올린 결과라 다시 올리지 않아요', 'k'))
        .catch(e => { LOG('익명 공유 실패: ' + (e.message || e) + ' · 07장에서 다시 올릴 수 있어요', 'err'); });
    }
    console.info('YouTube 호출 수', ytUnits);
    await Stage.flipThrough(shots, A.feed, th.shot);
    await Stage.flicker();
    await Stage.reveal(th.site);
  } catch(e){
    console.error(e); Stage.stopBeat(); Stage.stopHud();
    $('stage').classList.add('is-err');
    if ($('stScanTag')) $('stScanTag').textContent = 'ERROR';
    LOG('오류: ' + (e.message || String(e)), 'err');
    LOG('건너뛰기를 누르면 처음 화면으로 돌아가요.', 'dim');
    $('btnSkip').onclick = () => { $('stage').classList.add('hidden'); $('stage').classList.remove('is-err'); document.body.style.overflow = ''; Stage.on = false; $('btnSkip').onclick = () => { Stage.skip = true; }; };
  } finally { $('btnRun').disabled = !images.length; $('btnSample').disabled = false; }
}
async function runSample(){
  const A = JSON.parse(JSON.stringify(SAMPLE)); A.allChannels = []; A.shotTheme = 'light'; A.siteTheme = 'dark';
  const p = profileFromInputs(); if (p.mbti||p.age||p.gender) A.profile = p;
  Stage.open(); Stage.prefetch(A.feed, 'light');
  LOG('$ ebutuoy analyze --sample', 'h');
  LOG('샘플 피드: 가상의 사용자 한 명의 유튜브 홈 화면', 'dim');
  logAnalysis(A, null);
  Stage.step('반대 영상 모으기'); logPlan(A); LOG('반대 영상 수집', 'h');
  let sets = null, live = false;
  await Promise.all([buildFeed(A).catch(e => (console.warn(e), poolFeed(A))).then(s => { sets = s; live = true; }).catch(e => console.warn(e)), sleep(2500)]);
  if (!sets) sets = placeholderFeed(A);
  const pool = !!sets.pool;
  LOG(`반대 피드 ${sets.length}묶음 × 12칸 완성`, 'h'); LOG('알고리즘을 뒤집어요.', 'big');
  show({A, sets, live, pool}); save();
  await Stage.flipThrough([], A.feed, 'light');
  await Stage.flicker();
  await Stage.reveal('dark');
}
async function replay(){
  if (!STATE) return;
  const A = STATE.A;
  Stage.open(); window.scrollTo(0,0);
  const shots = images.length ? images.slice() : await demoShots(A);
  if (shots.length) Stage.setShots(shots); else Stage.prefetch(A.feed, A.shotTheme || 'light');
  LOG('$ ebutuoy replay', 'h');
  logAnalysis(A, null);
  await Stage.wait(1200);
  await Stage.flipThrough(shots, A.feed, A.shotTheme || 'light');
  await Stage.flicker();
  await Stage.reveal(A.siteTheme || 'dark');
}

/* ───────── 이벤트 ───────── */
function refreshThumbs(){
  $('thumbs').innerHTML = images.map((im,i)=>`<div><img src="${im.url}" alt="캡처 ${i+1}"><button data-i="${i}" aria-label="캡처 ${i+1} 삭제">×</button></div>`).join('');
  $('count').textContent = images.length ? `${images.length}장 선택됨` + (images.length<10 ? ' · 10장 이상이면 분석이 더 정확해요' : '') : '';
  $('btnRun').disabled = !images.length;
  $('btnRun').textContent = images.length ? `분석 시작 (${images.length}장)` : '분석 시작';
}
async function addFiles(files){
  for (const f of files){ if (!f.type.startsWith('image/') || images.length>=CONFIG.MAX_IMAGES) continue; try { images.push(await fileToJpeg(f)); } catch(e){ console.warn(e); } }
  refreshThumbs();
}
const fillSelect = (el, list, first) => { el.innerHTML = (first!==undefined?`<option value="">${first}</option>`:'') + list.map(v=>`<option>${esc(v)}</option>`).join(''); };

/* ───────── 유튜브 탭 자동 캡처 (getDisplayMedia) ───────── */
const TabCap = {
  stream: null, video: null, timer: null, first: null, prev: null, baseTitle: document.title, doneTitle: false,
  diffC: null, diffCtx: null,
  get on(){ return !!this.stream; },
  changed(v){
    if (!this.diffC){ this.diffC = document.createElement('canvas'); this.diffC.width = 32; this.diffC.height = 18; this.diffCtx = this.diffC.getContext('2d', {willReadFrequently: true}); }
    this.diffCtx.drawImage(v, 0, 0, 32, 18);
    const cur = this.diffCtx.getImageData(0, 0, 32, 18).data;
    if (!this.prev){ this.prev = new Uint8ClampedArray(cur); return true; }
    let sum = 0;
    for (let i = 0; i < cur.length; i += 4) sum += Math.abs(cur[i]-this.prev[i]) + Math.abs(cur[i+1]-this.prev[i+1]) + Math.abs(cur[i+2]-this.prev[i+2]);
    const mad = sum / (cur.length / 4 * 3);
    if (mad < 8) return false;
    this.prev.set(cur);
    return true;
  },
  syncUI(note){
    const btn = $('btnTabCap'), el = $('capNote'), ttl = $('tabCapTitle'), sub = $('tabCapSub');
    if (btn){
      btn.classList.toggle('rec', this.on);
      const tag = btn.querySelector('.up-tag');
      if (tag) tag.textContent = this.on ? '캡처 중' : '추천';
      if (ttl) ttl.textContent = this.on ? `캡처 중지 (${images.length}/${CONFIG.MAX_IMAGES})` : '유튜브 탭 자동 캡처';
      if (sub) sub.textContent = this.on ? '유튜브 탭에서 스크롤하거나 새로고침하세요' : '유튜브 탭을 고르고 스크롤하면 자동 저장';
    }
    if (el){
      if (note){ el.textContent = note; el.classList.remove('hidden'); }
      else el.classList.add('hidden');
    }
    if (this.on) document.title = `캡처 중 (${images.length}/${CONFIG.MAX_IMAGES}) · ebuTuoY`;
  },
  grab(){
    const v = this.video;
    if (!this.on || !v || v.readyState < 2 || !v.videoWidth) return;
    if (images.length >= CONFIG.MAX_IMAGES) return this.stop(true);
    if (!this.changed(v)) return;
    try { images.push(sourceToShot(v, v.videoWidth, v.videoHeight)); } catch { return; }
    refreshThumbs();
    if (images.length >= CONFIG.MAX_IMAGES) return this.stop(true);
    this.syncUI('유튜브 탭을 스크롤하거나 새로고침해 보세요 · 화면이 바뀔 때마다 자동으로 저장돼요 (끝나면 상단 ‘공유 중지’)');
  },
  async start(){
    if (this.on) return this.stop(false);
    $('error').classList.add('hidden');
    if (images.length >= CONFIG.MAX_IMAGES){
      $('error').textContent = `이미 최대 ${CONFIG.MAX_IMAGES}장이 채워져 있어요. 일부를 지운 뒤 다시 시도해 주세요.`;
      $('error').classList.remove('hidden'); return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {displaySurface: 'browser', frameRate: {ideal: 2, max: 5}},
        audio: false, preferCurrentTab: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'include'
      });
    } catch(e){
      if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return;
      $('error').textContent = '탭 공유를 시작하지 못했어요: ' + (e?.message || e);
      $('error').classList.remove('hidden'); return;
    }
    this.stream = stream; this.prev = null; this.doneTitle = false;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => this.stop(false));
    const v = document.createElement('video');
    v.srcObject = stream; v.muted = true; v.playsInline = true;
    v.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1';
    document.body.appendChild(v); this.video = v;
    await v.play().catch(() => {});
    if (!this.on) return;
    this.syncUI('유튜브 탭을 스크롤하거나 새로고침해 보세요 · 화면이 바뀔 때마다 자동으로 저장돼요 (끝나면 상단 ‘공유 중지’)');
    this.first = setTimeout(() => this.grab(), 700);
    this.timer = setInterval(() => this.grab(), 1500);
  },
  stop(full = false){
    if (!this.stream && !this.timer && !this.first) return;
    clearTimeout(this.first); this.first = null;
    clearInterval(this.timer); this.timer = null;
    this.stream?.getTracks().forEach(t => { try { t.stop(); } catch {} });
    this.stream = null;
    this.video?.remove(); this.video = null;
    this.prev = null;
    if (full && document.hidden){ document.title = '캡처 완료 · ebuTuoY'; this.doneTitle = true; }
    else document.title = this.baseTitle;
    this.syncUI(full ? `${CONFIG.MAX_IMAGES}장 캡처 완료! 필요 없는 장을 지우고 ‘분석 시작’을 눌러 주세요.` : '');
  }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && TabCap.doneTitle){ document.title = TabCap.baseTitle; TabCap.doneTitle = false; } });
addEventListener('beforeunload', () => TabCap.stop(false));

const drop = $('drop');
drop.onclick = () => $('file').click();
drop.onkeydown = e => { if (e.key==='Enter'||e.key===' '){ e.preventDefault(); $('file').click(); } };
$('file').onchange = e => { addFiles([...e.target.files]); e.target.value=''; };
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); };
document.addEventListener('paste', e => { const fs=[...(e.clipboardData?.files||[])]; if (fs.length && !$('viewUpload').classList.contains('hidden')) addFiles(fs); });
$('thumbs').onclick = e => { const i = e.target.dataset?.i; if (i!==undefined){ images.splice(+i,1); refreshThumbs(); if (TabCap.on) TabCap.syncUI($('capNote').textContent); } };
$('btnRun').onclick = () => { TabCap.stop(false); openAsk(); };
if (navigator.mediaDevices?.getDisplayMedia){
  const bt = $('btnTabCap');
  if (bt){ bt.classList.remove('hidden'); bt.onclick = () => TabCap.start(); }
}
$('askYes').onclick = () => answer(true);
$('askNo').onclick = () => answer(false);
$('askX').onclick = closeAsk;
$('ask').onclick = e => { if (e.target === $('ask')) closeAsk(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('ask').classList.contains('hidden')) closeAsk(); });
$('btnSample').onclick = () => { TabCap.stop(false); runSample(); };
$('btnSampleSide').onclick = () => { TabCap.stop(false); runSample(); };
$('searchForm').onsubmit = e => { e.preventDefault(); const q = $('q').value.trim(); if (q) window.open('https://www.youtube.com/results?search_query='+encodeURIComponent(q), '_blank', 'noopener'); };
$('btnMic').onclick = () => {
  const P = STATE?.A?.plan, qs = P ? [...P.sameDifferent, ...P.otherPerspective, P.rookie].map(x=>x.q).filter(Boolean) : SAMPLE.plan.sameDifferent.map(x=>x.q);
  $('q').value = qs[Math.floor(Math.random()*qs.length)]; $('q').focus();
};
$('btnCreate').onclick = () => { if (STATE) $('btnNew').click(); else { window.scrollTo({top:0, behavior:'smooth'}); $('drop').focus(); } };
if ($('navMirror')) $('navMirror').onclick = () => { document.body.classList.remove('open'); replay(); };
$('chips').onclick = e => {
  if (e.target.closest?.('button.chip[data-fresh]')){ refreshFeed(false); if (typeof Taste !== 'undefined') Taste.onFreshSkip(); return; }
  const b = e.target.closest?.('button.chip[data-kind]');
  if (!b) return;
  const k = b.dataset.kind;
  if (k === feedKind){ if (k === 'all') refreshFeed(false); return; }
  feedKind = k; renderFeed(); animateCards();
};
$('btnNew').onclick = () => {
  // 저장된 결과는 지우지 않는다: 새 분석이 끝나면 덮어쓰고, 그 전에 로고를 누르면 보던 피드로 돌아간다
  STATE = null; setTheme('dark'); Explore.reset();
  document.body.classList.remove('viewing', 'vg-on'); delete document.documentElement.dataset.viewing;
  document.documentElement.classList.remove('vg-lock');
  $('vwHead')?.classList.add('hidden'); $('vwMenu')?.classList.add('hidden'); $('s-compare')?.classList.add('hidden');
  $('viewResult').classList.add('hidden'); $('viewUpload').classList.remove('hidden');
  $('sideResult').classList.add('hidden'); $('sideStart').classList.remove('hidden');
  if (typeof Viewer !== 'undefined') Viewer.watchStartShelf?.();
  const av = $('avatar');
  if (av){ av.classList.remove('is-viewing'); av.style.removeProperty('--vw-c'); av.textContent = '나'; av.title = '나'; }
  setNav('top'); window.scrollTo(0,0);
};

// 사이드바: 접기/펼치기, 목차 이동, 현재 위치 표시
const narrow = () => matchMedia('(max-width:1100px)').matches;
$('burger').onclick = () => {
  document.body.classList.toggle(narrow() ? 'open' : 'collapsed');
  setTimeout(() => dispatchEvent(new Event('resize')), 260);
};
function setNav(id){ document.querySelectorAll('#side a.nav').forEach(a => a.classList.toggle('on', a.dataset.sec===id)); }
$('side').addEventListener('click', e => {
  const a = e.target.closest('a.nav'); if (!a) return;
  document.body.classList.remove('open');
  if (a.dataset.sec==='top'){ e.preventDefault(); window.scrollTo({top:0, behavior:'smooth'}); }
});
const SECS = ['s-feed','s-universe','s-voyage','s-iceberg','s-atlas','s-report','s-spectrum','s-others','s-restore'];
let navRaf = 0, lastNavId = 'top';
addEventListener('scroll', () => {
  if (!STATE || navRaf) return;
  if (document.body.dataset.tab === 'feed'){
    if (lastNavId !== 'top'){ lastNavId = 'top'; setNav('top'); }
    return;
  }
  navRaf = requestAnimationFrame(() => {
    navRaf = 0;
    let cur = 'top';
    for (const id of SECS){ const el = $(id); if (el && !el.classList.contains('tab-off') && el.getBoundingClientRect().top < 190) cur = id === 's-feed' ? 'top' : id; }
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4 && !$('s-restore')?.classList.contains('tab-off')) cur = 's-restore';
    if (cur !== lastNavId){ lastNavId = cur; setNav(cur); }
  });
}, {passive:true});

// 반대 영상 카드를 누르면 '안전 시식 모달'(피드) 또는 '탐험'으로 기록
document.addEventListener('click', e => {
  const plantBtn = e.target.closest?.('button.why-plant[data-plant-id]');
  if (plantBtn && STATE){
    e.preventDefault();
    e.stopPropagation();
    const id = plantBtn.dataset.plantId;
    const card = plantBtn.closest('a.card[data-id]');
    const v = (typeof Taste !== 'undefined' && Taste.findVideo(id)) || (card ? {
      id, cat: +card.dataset.cat || 22, kind: card.dataset.kind || 'same',
      title: card.dataset.title || card.querySelector('.title')?.textContent?.trim() || ''
    } : null);
    if (v && typeof Taste !== 'undefined') Taste.plant(v);
    return;
  }
  const c = e.target.closest?.('a.card[data-id]'); if (!c || !STATE) return;
  if (typeof Taste !== 'undefined' && Taste.intercept(e, c)) return;
  Explore.add({id:c.dataset.id, cat:+c.dataset.cat, kind:c.dataset.kind, title:c.dataset.title});
});
const tip = $('tip');
let tipTarget = null, tipW = 0, tipRaf = 0, tipX = 0, tipY = 0;
const hideTip = () => {
  if (tipTarget !== null){ tipTarget = null; tip.classList.add('hidden'); }
};
document.addEventListener('mousemove', e => {
  const t = e.target.closest?.('[data-tip]') || null;
  if (!t){ hideTip(); return; }
  tipX = e.clientX; tipY = e.clientY;
  if (t !== tipTarget || tip.textContent !== t.dataset.tip){
    tip.textContent = t.dataset.tip;
    tip.classList.remove('hidden');
    tipW = tip.offsetWidth;
    tipTarget = t;
  }
  if (!tipRaf){
    tipRaf = requestAnimationFrame(() => {
      tipRaf = 0;
      if (!tipTarget) return;
      tip.style.left = Math.min(tipX, innerWidth - tipW - 24) + 'px';
      tip.style.top = tipY + 'px';
    });
  }
}, {passive: true});
// 휴대폰: 피드 지도의 점은 눌러서 이름을 본다 (마우스가 없어서 위 mousemove가 안 생김). 다른 곳을 누르거나 스크롤하면 닫힘
document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  const t = e.target.closest?.('#mapSvg [data-tip]');
  if (!t){ hideTip(); return; }
  tip.textContent = t.dataset.tip; tip.classList.remove('hidden'); tipW = tip.offsetWidth; tipTarget = t;
  tip.style.left = Math.max(8, Math.min(e.clientX, innerWidth - tipW - 24)) + 'px'; tip.style.top = e.clientY + 'px';
}, {passive: true});
addEventListener('scroll', () => { if (tipTarget?.closest?.('#mapSvg')) hideTip(); }, {passive: true});
// 스크롤하면 말풍선을 닫는다 (마우스를 안 움직이고 스크롤하면 다른 장까지 따라오던 문제)
addEventListener('scroll', hideTip, {passive:true, capture:true});
document.addEventListener('mouseleave', hideTip);

// 이전 분석 결과가 있으면 바로 보여주기 (API 한도 절약)
function showSaved(rotate = false){
  try { const saved = JSON.parse(store.get('result')||'null'); if (saved?.A && saved?.sets?.length){ show(saved, rotate ? {rotate: true} : undefined); return true; } } catch(e){ console.warn(e); }
  return false;
}
// 발표 예시: 주소에 ?demo 를 붙이면 미리 분석해 둔 결과(data/demo/result.json)를 API 없이 바로 연다.
// 내 결과로 저장되므로 이후 그 브라우저에서는 그냥 들어와도 이 결과가 보인다. (새로 분석하면 덮어씀)
// 실제 분석과 같은 화면(판독 기록 → 4단계 → 화면 넘기기 → 반전)을 저장된 값으로 재생한다. 약 15초, '건너뛰기'로 바로 결과.
async function showDemo(){
  Stage.open();
  const closeStage = () => { Stage.on = false; Stage.stopBeat(); Stage.stopHud(); $('stage').classList.add('hidden'); document.body.style.overflow = ''; };
  let st;
  try {
    const r = await fetch('data/demo/result.json?v=' + Date.now(), {cache: 'no-store'}); if (!r.ok) throw new Error(r.status);
    st = await r.json(); if (!st?.A || !st?.sets?.length) throw new Error('bad demo');
    st.at = st.at || Date.now(); STATE = st; save(); show(st);
    try { history.replaceState(null, '', location.pathname + location.hash); } catch {}
  } catch(e){ console.warn('demo', e); closeStage(); return false; }
  try { await demoStage(st); } catch(e){ console.warn('demo 연출', e); closeStage(); }   // 연출이 막혀도 결과는 보인다
  return true;
}
// 예시 결과에 같이 넣어 둔 실제 캡처(A.shots). 못 불러온 장은 뺀다. 하나도 없으면 [] → 재현 화면으로
async function demoShots(A){
  const ok = await Promise.all((A.shots || []).map(url => new Promise(res => { const im = new Image(); im.onload = () => res({url}); im.onerror = () => res(null); im.src = url; setTimeout(() => res(null), 5000); })));
  return ok.filter(Boolean);
}
async function demoStage({A, sets}){
  const shot = A.shotTheme || 'light', site = A.siteTheme || 'dark';
  Stage.step('1/4 캡처 읽기');
  const shots = await demoShots(A);
  if (shots.length) Stage.setShots(shots); else Stage.prefetch(A.feed, shot);
  LOG(shots.length ? `$ ebutuoy analyze --captures ${shots.length}` : '$ ebutuoy analyze --demo', 'h');
  LOG('미리 분석해 둔 결과를 다시 재생해요' + (shots.length ? '' : '. 화면은 피드의 카테고리 비중대로 재현한 것이에요'), 'dim');
  Stage.heartbeat(['영상 카드 경계 찾는 중','썸네일 아래 제목 줄 판독 중','채널명과 조회수 줄 분리 중','유튜브 카테고리 15종과 대조 중']);
  await Stage.wait(2200); Stage.stopBeat();
  logAnalysis(A, null); await Stage.drain(); await Stage.wait(500);
  Stage.step('2/4 채널 깊이 보기'); LOG('한국 인기 영상과 비교', 'h');
  if (A.trend){ const t = Object.entries(A.trend).sort((a,b)=>b[1]-a[1]).slice(0,4); LOG('한국 인기 영상에 많은 카테고리: ' + t.map(([id,c]) => `${CATS[id]} ${c}개`).join(' · '), 'k'); }
  await Stage.drain(); await Stage.wait(1200);
  Stage.step('3/4 반대 기준 만들기'); logPlan(A);
  await Stage.drain(); await Stage.wait(1200);
  Stage.step('4/4 반대 영상 모으기'); LOG('반대 영상 수집', 'h');
  await Stage.wait(1000);
  LOG(`반대 피드 ${sets.length}묶음 × 12칸 완성`, 'h'); LOG('알고리즘을 뒤집어요.', 'big');
  await Stage.flipThrough(shots, A.feed, shot);
  await Stage.flicker();
  await Stage.reveal(site);
}
addEventListener('DOMContentLoaded', () => { if (new URLSearchParams(location.search).has('demo')) showDemo().then(ok => ok || showSaved(true)); else showSaved(true); });

addEventListener('load', e => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.naturalWidth === 120 && /i\.ytimg\.com\/vi\//.test(img.src)) img.closest('a.card')?.remove();
}, true);

// 12/18 썸네일 고화질: 화면에 들어오는 썸네일만 320×180(mqdefault) → 640×480(sddefault)으로 바꾼다
// sddefault는 4:3 안에 16:9 그림이 있고 위아래에 검은 띠가 있다.
// - 16:9 칸(가로세로비 1.7 이상): object-fit:cover만으로 띠가 잘린다
// - 그보다 세로가 긴 칸(카드팩 16:10.4 등): .yt-sd로 그림 높이를 4/3배 키워 띠를 칸 밖으로 보낸다 (보이는 범위는 원래 썸네일과 같음)
// 지워진 영상은 120×90 회색 그림이 오므로 그대로 둔다.
(() => {
  const RX = /^https:\/\/i\.ytimg\.com\/vi\/([^/]+)\/mqdefault\.jpg/;
  const up = (img, tries = 0) => {
    const m = RX.exec(img.src); if (!m) return;
    if (getComputedStyle(img).objectFit !== 'cover') return;
    const w = img.clientWidth, h = img.clientHeight;
    if (!h){ if (tries < 8) setTimeout(() => up(img, tries + 1), 600); return; }   // 아직 안 펼친 카드 등
    const k = w / h; if (k < 1) return;
    if (k < 1.7){ const ps = getComputedStyle(img.parentElement); if (ps.position === 'static' || ps.overflow === 'visible') return; }   // 띠를 잘라 낼 틀이 없으면 원래 그림 유지
    const t = new Image();
    t.onload = () => { if (t.naturalWidth > 120 && RX.test(img.src)){ if (k < 1.7) img.classList.add('yt-sd'); img.src = t.src; } };
    t.src = `https://i.ytimg.com/vi/${m[1]}/sddefault.jpg`;
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting){ io.unobserve(e.target); up(e.target); } }), {rootMargin: '400px'});
  const watchImg = img => { if (!img._hq && RX.test(img.src)){ img._hq = 1; io.observe(img); } };
  const scan = root => {
    if (!root) return;
    if (root.tagName === 'IMG'){ watchImg(root); return; }
    root.querySelectorAll?.('img[src*="/mqdefault.jpg"]').forEach(watchImg);
  };
  const pending = new Set();
  let q = 0;
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes){
      if (n.nodeType !== 1) continue;
      if (n.tagName === 'IMG' || n.firstElementChild) pending.add(n);
    }
    if (!pending.size || q) return;
    q = requestAnimationFrame(() => {
      q = 0;
      for (const node of pending) if (node.isConnected) scan(node);
      pending.clear();
    });
  }).observe(document.body, {childList: true, subtree: true});
  scan(document);
})();

// 시작 화면 세로 거울 엠블럼: 커서 각도 반사 + 대칭 글자 쌍(Y↔Y … ◀↔▶) 동시 발광
(() => {
  const m = $('upMirror'); if (!m) return;
  const card = m.closest('.up-card') || m;
  const pairs = Array.from({length: 8}, (_, i) => [...m.querySelectorAll(`.mc[data-p="${i}"]`)]);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timers = [], hoveringChar = false;
  const clearLit = () => pairs.forEach(p => p.forEach(el => el.classList.remove('lit')));
  const litPair = idx => {
    clearLit();
    if (idx != null && pairs[idx]) pairs[idx].forEach(el => el.classList.add('lit'));
  };
  const stopWave = () => { timers.forEach(clearTimeout); timers = []; m.classList.remove('waving'); };
  const playWave = () => {
    if (reduced()) return;
    stopWave(); clearLit();
    void m.offsetWidth;
    m.classList.add('waving');
    pairs.forEach((p, i) => {
      timers.push(setTimeout(() => { if (!hoveringChar) p.forEach(el => el.classList.add('lit')); }, i * 62));
      timers.push(setTimeout(() => { if (!hoveringChar) p.forEach(el => el.classList.remove('lit')); }, i * 62 + 340));
    });
    timers.push(setTimeout(() => m.classList.remove('waving'), 960));
  };
  card.addEventListener('pointermove', e => {
    if (reduced()) return;
    const r = card.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    m.style.setProperty('--mx', ((t - 0.5) * 44).toFixed(1) + '%');
    m.style.setProperty('--tilt', (-22 + t * 14).toFixed(1) + 'deg');
  });
  card.addEventListener('pointerleave', () => {
    m.style.setProperty('--mx', '0%');
    m.style.setProperty('--tilt', '-16deg');
  });
  m.addEventListener('pointermove', e => {
    const ch = e.target.closest?.('.mc[data-p]');
    if (!ch) return;
    hoveringChar = true; stopWave();
    litPair(+ch.dataset.p);
  });
  m.addEventListener('pointerleave', () => { hoveringChar = false; clearLit(); });
  m.addEventListener('click', () => { hoveringChar = false; playWave(); });
  m.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); hoveringChar = false; playWave(); } });
  setTimeout(playWave, 520);
})();

// 시작 화면 예시 재생목록 카드: 대표 실사 썸네일이 삭제됐을 경우 예비 풀 ID로 자동 교체
(() => {
  const img = $('samplePlThumb'); if (!img) return;
  const ids = ['HNoz-Yf9JL4', 'FtZFkrLOSxM', 'xaFUU-xo4Xc', 'iOjJvfxZfTw'];
  (async () => {
    for (const id of ids){
      if (await thumbOk(id)){
        if (!img.src.includes('/' + id + '/')) img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
        return;
      }
    }
  })();
})();
