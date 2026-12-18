'use strict';
/* ═════════════════════════════════════════════════════════════
   모두의 피드: 사람들이 익명으로 공유한 피드 (Firebase Realtime Database, people/)
   - people/: 카테고리 15개 비중, 나이대, 성별, MBTI(선택), 출처, 종류(홈/시청 기록), 시각
   - reports/(사이트에서 공유할 때): 보고서 전체 — 피드 영상 제목, 자주 나온 채널 이름, 키워드, 요약, 반대 피드 포함
   - cards/(공유한 뒤 카드팩을 까면): 뽑은 카드 목록. 공유한 브라우저의 익명 ID(people/의 u)만 고칠 수 있음
   - 이름·연락처·구독 목록·캡처 이미지는 저장하지 않음
   - Firebase 프로젝트 ebutuoy-people (js/people-config.js), 익명 로그인 뒤 읽고 씀
   - 규칙: firebase/people.rules.json
   ═════════════════════════════════════════════════════════════ */
const People = (() => {
  const V = '10.12.2';
  // 화면 표기 ↔ 저장 코드 (규칙에서 한글 정규식을 피하려고 짧은 코드로 저장)
  const AGE = {'10대':'10','20대':'20','30대':'30','40대':'40','50대 이상':'50'};
  const GEN = {'남':'m','여':'f','선택 안 함':''};
  const AGE_R = Object.fromEntries(Object.entries(AGE).map(([k,v]) => [v,k]));
  const GEN_R = {m:'남', f:'여', '':''};
  let api = null, rows = [], status = 'idle', error = '';
  const subs = new Set();

  function toRow(id, o){
    if (!o || !o.d || !AGE_R[o.a]) return null;
    const d = Array.from({length:15}, (_,i) => Math.max(0, +o.d[i] || 0)), s = d.reduce((a,b)=>a+b,0);
    if (!s) return null;
    return {id, d: d.map(x => x/s), age: AGE_R[o.a], gender: GEN_R[o.g] ?? '', mbti: o.m || '', src: o.src || 'site', kind: o.kind || 'home', ts: o.ts || 0, report: !!o.r};
  }
  function emit(){ subs.forEach(cb => { try { cb(rows, status, error); } catch(e){ console.warn(e); } }); }

  function open(){
    if (api) return api;
    status = 'loading'; emit();
    api = (async () => {
      const base = document.baseURI;
      const [{firebaseConfig}, {initializeApp}, auth, db] = await Promise.all([
        import(new URL('js/people-config.js', base).href),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`)
      ]);
      const app = initializeApp(firebaseConfig, 'people');
      const cred = await auth.signInAnonymously(auth.getAuth(app)), uid = cred.user.uid;
      const d = db.getDatabase(app), ref = db.ref(d, 'people');
      db.onValue(ref, snap => {
        const v = snap.val() || {};
        rows = Object.entries(v).map(([id, o]) => toRow(id, o)).filter(Boolean);
        status = 'ok'; error = ''; emit();
      }, e => { status = 'err'; error = msg(e); emit(); });
      return {
        // 요약(people/)과 보고서 전체(reports/)를 한 번에 저장. 보고서가 없으면 요약만
        async add(rec, report){
          const id = db.push(ref).key, up = {};
          up[`people/${id}`] = {...rec, ...(report ? {r: true} : {}), u: uid, ts: db.serverTimestamp()};
          if (report) up[`reports/${id}`] = {s: report, ts: db.serverTimestamp()};
          await db.update(db.ref(d), up);
          return id;
        },
        async report(id){ const snap = await db.get(db.ref(d, `reports/${id}`)); return snap.exists() ? snap.val().s : null; },
        // 뽑은 카드 도감: 공유한 사람(같은 브라우저의 익명 ID)만 고칠 수 있음
        async saveCards(id, s){ await db.set(db.ref(d, `cards/${id}`), {s, ts: db.serverTimestamp()}); },
        async cards(id){ const snap = await db.get(db.ref(d, `cards/${id}`)); return snap.exists() ? snap.val().s : null; }
      };
    })();
    api.catch(e => { console.warn(e); status = 'err'; error = msg(e); api = null; emit(); });
    return api;
  }
  // 화면에는 사용자용 문장만. 원인(관리자가 고칠 것)은 콘솔에 남긴다
  function msg(e){
    const c = String(e?.code || e?.message || e);
    const admin = /unauthorized-domain/.test(c) ? '이 주소가 Firebase 승인된 도메인에 없음'
      : /operation-not-allowed|admin-restricted/.test(c) ? 'Firebase 익명 로그인이 꺼져 있음'
      : /PERMISSION_DENIED|permission/i.test(c) ? '배포된 Firebase 규칙에 people/reports 항목이 없음 (intro/classroom/database.rules.json 배포 필요)'
      : '';
    if (admin) console.warn('[모두의 피드]', admin, c);
    return '지금은 모두의 피드를 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.';
  }

  return {
    AGES: Object.keys(AGE), GENDERS: Object.keys(GEN),
    get rows(){ return rows; }, get status(){ return status; }, get error(){ return error; },
    // cb(rows, status, error): 연결되면 바로 한 번, 바뀔 때마다 다시 불림
    watch(cb){ subs.add(cb); open(); cb(rows, status, error); return () => subs.delete(cb); },
    // share: d = 카테고리 15개 비중(CAT_IDS 순서), age/gender = 화면 표기, mbti, src = 'site'|'karrot', kind = 'home'|'history'
    // report: 보고서 전체(JSON 문자열, 개인 정보는 빼고). 있으면 다른 사람이 넘겨 볼 수 있음
    async share({d, age, gender, mbti = '', src = 'site', kind = 'home', report = null}){
      if (!AGE[age]) throw new Error('나이대를 골라 주세요.');
      if (!Array.isArray(d) || d.length !== 15) throw new Error('카테고리 비중이 올바르지 않아요.');
      const s = d.reduce((a,b)=>a+(+b||0),0) || 1;
      const m = String(mbti||'').toUpperCase();
      const rec = {d: d.map(x => Math.round((+x||0)/s*1000)/1000), a: AGE[age], g: GEN[gender] ?? '', m: /^[EI][NS][FT][JP]$/.test(m) ? m : '', src, kind};
      try { return await (await open()).add(rec, report); }
      catch(e){ throw new Error(msg(e)); }
    },
    async report(id){
      try { const s = await (await open()).report(id); return s ? JSON.parse(s) : null; }
      catch(e){ throw new Error(msg(e)); }
    },
    async saveCards(id, book){
      const s = JSON.stringify({got: book.got || {}, opened: book.opened || [], watched: book.watched || {}, algo: +book.algo || 0});
      if (s.length > 60000) return;
      await (await open()).saveCards(id, s);
    },
    async cards(id){
      try { const s = await (await open()).cards(id); return s ? JSON.parse(s) : null; }
      catch { return null; }
    },
    // 나이대·성별로 묶은 평균. gender가 '' 또는 '선택 안 함'이면 성별 무관
    group(age, gender){
      const g = gender === '선택 안 함' ? '' : gender;
      const list = rows.filter(r => r.age === age && (!g || r.gender === g));
      if (!list.length) return {n:0, avg:null};
      const avg = Array(15).fill(0); list.forEach(r => r.d.forEach((x,i) => avg[i] += x/list.length));
      return {n:list.length, avg};
    }
  };
})();
