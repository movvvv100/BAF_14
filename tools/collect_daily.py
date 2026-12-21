# 매일 아침 영상 수집 → data/pool/ 에 쌓기 (GitHub Actions .github/workflows/daily.yml 이 06:07 KST에 실행)
#   python3 tools/collect_daily.py            # 수집하고 쌓기
#   KEEP_DAYS=14 python3 tools/collect_daily.py   # 마지막으로 뽑힌 지 14일 지난 영상은 지우기 (발표 뒤에 켤 것)
#
# 하루 목표: 한국 9,000개 + 해외 1,000개 = 1만 개. 검색(search.list)은 한 번도 쓰지 않는다.
#   1. 한국 채널 목록(data/pool/channels.json): 처음엔 data/pool.json·data/atlas.json에서 시작, 매일 한국 인기 차트 채널을 더함
#   2. 채널마다 YouTube RSS(할당량 0)로 최근 영상 받기
#   3. 처음 보는 영상만 videos.list로 조회수·길이·카테고리 받기 (50개에 1단위)
#   4. 쇼츠·3분 이하·도박·성인·라이브 빼기 (tools/make_pool.py와 같은 기준)
#   5. 한국: 신인(조회수 2,000 이하) 1,000개 + 15개 카테고리에 나머지를 고르게 / 해외: 14개국 인기 차트에서 나라마다 고르게
#   6. 뽑힌 영상을 data/pool/kr_<카테고리>.json, global.json 에 더해 쌓는다 (이미 있으면 조회수만 새로)
# YouTube 키는 코드에 없다. 사이트 서버(/api/youtube)를 거쳐서 부른다.
import json, os, re, sys, time, datetime, threading, collections, urllib.request, urllib.parse, urllib.error
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

API = os.getenv('YT_PROXY', 'https://baf14.vercel.app/api/youtube')
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'pool')
CAT_IDS = [1, 2, 10, 15, 17, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29]          # js/data.js CAT_IDS
FOREIGN = ['IN', 'BR', 'JP', 'US', 'MX', 'FR', 'DE', 'ID', 'TR', 'EG', 'VN', 'TH', 'GB', 'ES']   # js/data.js CONFIG.FOREIGN
KR_TARGET, GL_TARGET, ROOKIE, ROOKIE_MAX = 9000, 1000, 1000, 2000
FRESH_DAYS = 45            # RSS에서 이 기간 안에 올라온 영상만 후보
PER_CH = 6                 # 한 카테고리에서 한 채널은 최대 6개 (뉴스 채널이 칸을 다 차지하지 않게)
KEEP_DAYS = int(os.getenv('KEEP_DAYS', '0'))
COLS = ['id', 'title', 'channel', 'chId', 'cat', 'views', 'at', 'sec', 'sub', 'global', 'rg', 'hot', 'first', 'last', 'days']

BAD = re.compile(r'토토|프로토|카지노|도박|배팅|베팅|(?<!알파)(?<!티)벳|단폴|바카라|슬롯|홀덤|사설|19금|스포츠\s*분석|승부\s*예측|경기\s*예측|배당|betting|casino|gambl', re.I)   # 스포츠토토 예측 채널도 뺌
HANGUL = re.compile(r'[가-힣]')
KST = datetime.timezone(datetime.timedelta(hours=9))
TODAY = datetime.datetime.now(KST).strftime('%Y-%m-%d')
units, lock = 0, threading.Lock()


def log(*a): print(*a, flush=True)


def yt(path, **p):
    """사이트 서버를 거쳐 YouTube Data API 호출. 없는 차트(404)는 None, 한도 초과면 멈춤"""
    global units
    url = API + '?' + urllib.parse.urlencode({'path': path, **p})
    for k in range(4):
        try:
            with lock: units += 1
            with urllib.request.urlopen(url, timeout=40) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read().decode('utf-8', 'ignore')
            if e.code in (403, 429) and 'quota' in body.lower(): sys.exit('YouTube 한도 초과: 오늘 수집을 멈춰요 (어제까지 쌓인 데이터는 그대로)')
            if e.code in (400, 404): return None
            err = f'{e.code} {body[:120]}'
        except Exception as e: err = repr(e)
        time.sleep(2 * (k + 1))
    log(f'  ! {path} 실패: {err}'); return None


def iso_sec(d):
    m = re.fullmatch(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', d or '')
    if not m: return 0
    dd, h, mi, s = (int(x or 0) for x in m.groups())
    return dd * 86400 + h * 3600 + mi * 60 + s


def details(ids):
    """id 목록 → {id: 영상 정보}. 50개씩, 8개 동시에"""
    ids = list(dict.fromkeys(ids)); out = {}
    def one(chunk):
        r = yt('videos', part='snippet,statistics,contentDetails', id=','.join(chunk), maxResults=50) or {}
        for i in r.get('items', []):
            s, st, cd = i['snippet'], i.get('statistics', {}), i.get('contentDetails', {})
            out[i['id']] = {'id': i['id'], 'title': s.get('title', ''), 'channel': s.get('channelTitle', ''), 'chId': s.get('channelId', ''),
                            'cat': int(s.get('categoryId') or 0), 'views': int(st['viewCount']) if 'viewCount' in st else None,
                            'at': (s.get('publishedAt') or '')[:10], 'sec': iso_sec(cd.get('duration')),
                            'live': s.get('liveBroadcastContent', 'none'), 'lang': (s.get('defaultAudioLanguage') or s.get('defaultLanguage') or '').lower()}
    with ThreadPoolExecutor(8) as ex: list(ex.map(one, [ids[i:i + 50] for i in range(0, len(ids), 50)]))
    return out


def chart(region, cat=None, pages=4):
    """인기 차트 id 목록 (순위대로). 차트가 없는 카테고리면 []"""
    ids, tok = [], None
    for _ in range(pages):
        p = dict(part='id', chart='mostPopular', regionCode=region, maxResults=50)
        if cat: p['videoCategoryId'] = cat
        if tok: p['pageToken'] = tok
        r = yt('videos', **p)
        if not r: break
        ids += [i['id'] for i in r.get('items', [])]
        tok = r.get('nextPageToken')
        if not tok: break
    return ids


NS = {'a': 'http://www.w3.org/2005/Atom', 'yt': 'http://www.youtube.com/xml/schemas/2015'}
def rss(ch):
    """채널 RSS(최근 15개) → [(id, 게시일)]. 할당량을 쓰지 않음. 실패하면 None (한 번만 시도: 막혔을 때 오래 걸리지 않게)"""
    url = f'https://www.youtube.com/feeds/videos.xml?channel_id={ch}'
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 ebuTuoY-collector'}), timeout=10) as r:
            root = ET.fromstring(r.read())
        return [(e.findtext('yt:videoId', '', NS), e.findtext('a:published', '', NS)[:10]) for e in root.findall('a:entry', NS)]
    except urllib.error.HTTPError as e:
        return [] if e.code == 404 else None
    except Exception: return None


def uploads(ch):
    """RSS가 막힌 채널: 업로드 목록(playlistItems)으로 최근 15개. 채널당 1단위"""
    if not ch.startswith('UC'): return []
    r = yt('playlistItems', part='contentDetails', playlistId='UU' + ch[2:], maxResults=15) or {}
    return [(i['contentDetails'].get('videoId', ''), (i['contentDetails'].get('videoPublishedAt') or '')[:10]) for i in r.get('items', [])]


def ok(v):
    return (v and v['views'] is not None and v['sec'] > 180 and v['cat'] in CAT_IDS and v['live'] == 'none'
            and not BAD.search(v['title'] + ' ' + v['channel']))
def korean(v): return bool(HANGUL.search(v['title'] + ' ' + v['channel'])) or v['lang'].startswith('ko')


def read(name, default):
    p = os.path.join(OUT, name)
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else default
def write(name, obj, rows=None):
    p = os.path.join(OUT, name)
    with open(p, 'w', encoding='utf-8') as f:
        if rows is None: json.dump(obj, f, ensure_ascii=False, separators=(',', ':')); return
        # 한 줄에 영상 하나: 매일 커밋할 때 바뀐 줄만 보이게
        f.write('{"cols":' + json.dumps(COLS) + ',"v":[\n')
        f.write(',\n'.join(json.dumps([r.get(c) for c in COLS], ensure_ascii=False, separators=(',', ':')) for r in rows))
        f.write('\n]}\n')


def main():
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    meta = read('meta.json', {'runs': []})
    if any(r['date'] == TODAY for r in meta['runs']) and not os.getenv('FORCE'):
        log(f'{TODAY}는 이미 수집했어요 (다시 하려면 FORCE=1)'); return

    # ── 쌓인 영상 불러오기 ──
    store = {}
    for fn in os.listdir(OUT):
        if fn.startswith(('kr_', 'global')) and fn.endswith('.json'):
            j = read(fn, None)
            for r in j['v']: store[r[0]] = dict(zip(j['cols'], r))
    log(f'쌓인 영상 {len(store):,}개')

    # ── 1. 한국 채널 목록 ──
    chans = read('channels.json', {})
    if not chans:
        pool = json.load(open(os.path.join(ROOT, 'data', 'pool.json'), encoding='utf-8'))
        for r in pool['v']:
            v = dict(zip(pool['cols'], r))
            if not v['global']: chans.setdefault(v['chId'], [v['channel'], TODAY, 'pool'])
        atlas = json.load(open(os.path.join(ROOT, 'data', 'atlas.json'), encoding='utf-8'))
        kr_ids = [i for i, rg in zip(atlas['id'], atlas['rg']) if 'KR' in rg]
        for v in details(kr_ids).values():
            if korean(v): chans.setdefault(v['chId'], [v['channel'], TODAY, 'atlas'])
        log(f'채널 목록 처음 만들기: {len(chans):,}개 (영상 풀 + 콘텐츠 지도)')

    # ── 2. 오늘의 인기 차트 (한국 전체·카테고리별, 해외 14개국) ──
    trend = {'made': TODAY, 'KR': chart('KR'), 'cat': {}, 'foreign': {}}
    for c in CAT_IDS:
        trend['cat'][c] = chart('KR', c)
    for rc in FOREIGN:
        trend['foreign'][rc] = chart(rc, pages=4)
    kr_chart = list(dict.fromkeys(trend['KR'] + [i for c in CAT_IDS for i in trend['cat'][c]]))
    gl_chart = list(dict.fromkeys(i for rc in FOREIGN for i in trend['foreign'][rc]))
    log(f'인기 차트: 한국 {len(kr_chart)}개 (차트 있는 카테고리 {sum(1 for c in CAT_IDS if trend["cat"][c])}/15), 해외 {len(gl_chart)}개')

    # ── 3. 채널마다 RSS ──
    since = (datetime.datetime.now(KST) - datetime.timedelta(days=FRESH_DAYS)).strftime('%Y-%m-%d')
    # GitHub 서버에서는 RSS가 자주 막힌다: 처음 300개 중 절반 넘게 실패하면 RSS를 그만두고 업로드 목록(API)으로 받는다
    fresh, failed, ids = [], [], list(chans)
    if os.getenv('RSS_OFF'): failed = ids[:]
    else:
        with ThreadPoolExecutor(16) as ex:
            for k in range(0, len(ids), 300):
                chunk = ids[k:k + 300]
                got = list(ex.map(rss, chunk))
                for ch, g in zip(chunk, got):
                    if g is None: failed.append(ch)
                    else: fresh += [i for i, at in g if i and at >= since]
                if sum(g is None for g in got) > len(chunk) / 2:
                    failed += ids[k + 300:]; log(f'  RSS가 막힌 것 같아요 ({k + len(chunk):,}개 중 {len(failed) - len(ids[k + 300:]):,}개 실패) → 나머지는 업로드 목록으로'); break
    log(f'RSS: 채널 {len(ids):,}개 중 {len(ids) - len(failed):,}개 성공')
    if failed:
        # 하루 최대 PL_CAP개 채널 (날마다 다른 채널부터 돌아가며)
        cap = int(os.getenv('PL_CAP', '3000')); off = (datetime.date.today().toordinal() * 997) % max(1, len(failed))
        todo = (failed[off:] + failed[:off])[:cap]
        with ThreadPoolExecutor(8) as ex:
            for g in ex.map(uploads, todo): fresh += [i for i, at in g if i and at >= since]
        log(f'업로드 목록: 채널 {len(todo):,}개 ({len(todo)}단위)')
    fail = len(failed)
    log(f'최근 {FRESH_DAYS}일 영상 {len(fresh):,}개')

    # ── 4. 처음 보는 영상만 상세 정보 ──
    # 쇼츠·3분 이하처럼 한 번 걸러진 영상은 skip.json에 기억해 두고 다시 조회하지 않는다 (할당량 절약)
    skip = read('skip.json', {})
    want = list(dict.fromkeys(kr_chart + gl_chart + fresh))
    ask = [i for i in want if i not in store and i not in skip] + [i for i in kr_chart + gl_chart if i in store]
    info = details(ask)
    for i in ask:
        if not ok(info.get(i)): skip[i] = TODAY
    cut = (datetime.datetime.now(KST) - datetime.timedelta(days=FRESH_DAYS + 5)).strftime('%Y-%m-%d')
    skip = {i: d for i, d in skip.items() if d >= cut}
    for i in want:   # 이미 쌓인 영상은 쌓인 정보를 후보로 쓴다
        if i not in info and i in store:
            s = store[i]; info[i] = {**s, 'live': 'none', 'lang': 'ko' if not s['global'] else ''}
    log(f'상세 정보: {len(ask):,}개 조회 (걸러 둔 영상 {sum(1 for i in want if i in skip):,}개는 건너뜀)')

    # 인기 차트에 나온 한국 채널은 목록에 더함 (내일부터 RSS로 새 영상을 받음)
    added = 0
    for i in kr_chart:
        v = info.get(i)
        if v and korean(v) and v['chId'] and v['chId'] not in chans:
            chans[v['chId']] = [v['channel'], TODAY, 'chart']; added += 1
    log(f'채널 목록 +{added}개 → {len(chans):,}개')

    # ── 5. 고르기 ──
    hot_rank = {i: n for n, i in enumerate(kr_chart)}
    kr = [info[i] for i in dict.fromkeys(kr_chart + fresh) if ok(info.get(i)) and korean(info[i])]
    pick, seen = [], set()
    def add(v):
        if v['id'] in seen: return False
        seen.add(v['id']); pick.append(v); return True
    # 신인: 조회수 2,000 이하, 처음 보는 영상 먼저, 그다음 최근 순
    rook = sorted((v for v in kr if v['views'] <= ROOKIE_MAX), key=lambda v: (v['id'] in store, -int(v['at'].replace('-', '') or 0)))
    for v in rook[:ROOKIE]: add(v)
    n_rook = len(pick)
    # 카테고리마다 고르게: 남는 자리는 후보가 많은 카테고리로 넘긴다
    by = collections.defaultdict(list)
    for v in kr:
        if v['id'] not in seen: by[v['cat']].append(v)
    def order(lst):
        # 오늘 인기 차트(순위대로) → 아직 안 쌓인 영상(조회수 많은 것과 최근 것을 번갈아) → 쌓였던 영상
        hot = sorted((v for v in lst if v['id'] in hot_rank), key=lambda v: hot_rank[v['id']])
        rest = [v for v in lst if v['id'] not in hot_rank]
        out = hot[:]
        for group in ([v for v in rest if v['id'] not in store], [v for v in rest if v['id'] in store]):
            a, b = sorted(group, key=lambda v: -v['views']), sorted(group, key=lambda v: v['at'], reverse=True)
            for x, y in zip(a, b): out += [x, y]
        res, per = [], collections.Counter()
        for v in dict((v['id'], v) for v in out).values():
            if per[v['chId']] < PER_CH: per[v['chId']] += 1; res.append(v)
        return res
    lists = {c: order(by[c]) for c in CAT_IDS}
    room, quota = KR_TARGET - len(pick), {c: 0 for c in CAT_IDS}
    while room > 0:
        open_ = [c for c in CAT_IDS if quota[c] < len(lists[c])]
        if not open_: break
        share = max(1, room // len(open_))
        for c in open_:
            g = min(share, len(lists[c]) - quota[c], room); quota[c] += g; room -= g
            if room <= 0: break
    for c in CAT_IDS:
        for v in lists[c][:quota[c]]: add(v)
    n_kr = len(pick)
    # 해외: 나라마다 고르게, 한글 영상 제외
    gl_by = {rc: [info[i] for i in trend['foreign'][rc] if ok(info.get(i)) and not korean(info[i])] for rc in FOREIGN}
    gq, room = {rc: 0 for rc in FOREIGN}, GL_TARGET
    while room > 0:
        open_ = [rc for rc in FOREIGN if gq[rc] < len(gl_by[rc])]
        if not open_: break
        share = max(1, room // len(open_))
        for rc in open_:
            g = min(share, len(gl_by[rc]) - gq[rc], room); gq[rc] += g; room -= g
            if room <= 0: break
    for rc in FOREIGN:
        for v in gl_by[rc][:gq[rc]]:
            if add(v): v['rg'] = rc; v['global'] = 1
    n_gl = len(pick) - n_kr
    log(f'오늘 고른 영상: 한국 {n_kr:,}개 (신인 {n_rook:,}) + 해외 {n_gl:,}개 = {len(pick):,}개')
    log('  카테고리별 한국: ' + ', '.join(f'{c}:{quota[c]}' for c in CAT_IDS))

    # ── 6. 쌓기 ──
    new = 0
    for v in pick:
        old = store.get(v['id'])
        row = {'id': v['id'], 'title': v['title'], 'channel': v['channel'], 'chId': v['chId'], 'cat': v['cat'], 'views': v['views'],
               'at': v['at'], 'sec': v['sec'], 'sub': (old or {}).get('sub', ''), 'global': 1 if v.get('global') else 0,
               'rg': v.get('rg') or (old or {}).get('rg') or '',
               'hot': ((old or {}).get('hot') or 0) + (1 if v['id'] in hot_rank or v['id'] in gl_chart else 0),
               'first': (old or {}).get('first') or TODAY, 'last': TODAY, 'days': ((old or {}).get('days') or 0) + 1}
        if not old: new += 1
        store[v['id']] = row
    if KEEP_DAYS:
        cut = (datetime.datetime.now(KST) - datetime.timedelta(days=KEEP_DAYS)).strftime('%Y-%m-%d')
        before = len(store); store = {k: r for k, r in store.items() if r['last'] >= cut}
        log(f'{KEEP_DAYS}일 지난 영상 {before - len(store):,}개 지움')
    files = collections.defaultdict(list)
    for r in store.values(): files['global.json' if r['global'] else f'kr_{r["cat"]}.json'].append(r)
    counts = {}
    for fn, rows in sorted(files.items()):
        rows.sort(key=lambda r: (r['first'], r['id'])); write(fn, None, rows); counts[fn] = len(rows)
    write('channels.json', chans)
    write('skip.json', skip)
    with open(os.path.join(ROOT, 'data', 'trending.json'), 'w', encoding='utf-8') as f:
        json.dump(trend, f, separators=(',', ':'))
    meta['runs'].append({'date': TODAY, 'kr': n_kr, 'rookie': n_rook, 'global': n_gl, 'new': new, 'total': len(store),
                         'channels': len(chans), 'rss_fail': fail, 'units': units, 'sec': round(time.time() - t0)})
    meta.update({'made': datetime.datetime.now(KST).isoformat(timespec='minutes'), 'cols': COLS, 'files': counts, 'total': len(store),
                 'source': '매일 아침 한국 채널 RSS + 인기 차트 (tools/collect_daily.py)'})
    write('meta.json', meta)
    log(f'새로 쌓인 영상 {new:,}개 → 전체 {len(store):,}개 · YouTube {units}단위 · 검색 0회 · {time.time() - t0:.0f}초')


if __name__ == '__main__':
    main()
