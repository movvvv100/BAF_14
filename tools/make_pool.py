# 예비 영상 풀 만들기: outside-the-feed 수집 원본(raw_pool.json) → data/pool.json
#   python3 tools/make_pool.py <outside-the-feed>/data/raw_pool.json
# YouTube 검색 한도가 끝났을 때(또는 주소에 ?pool) 반대 피드를 이 풀에서 채운다 (js/app.js poolFeed).
# - 도박·성인 영상, 쇼츠·3분 이하·카테고리 없는 영상은 뺀다 (사이트 반대 피드와 같은 기준)
# - 카테고리 × (한국/해외)마다 최근 영상 PER개, 조회수 2,000 이하 한국 영상(신인 칸) ROOKIE개
# - 한 줄: [id, 제목, 채널, 채널ID, 카테고리, 조회수, 게시일, 길이(초), 세부 주제, 해외면 1]
import sys, json, collections, datetime, re, urllib.request
from concurrent.futures import ThreadPoolExecutor

PER, ROOKIE, ROOKIE_MAX = 220, 300, 2000
raw = json.load(open(sys.argv[1]))
BAD = re.compile(r'토토|카지노|도박|배팅|베팅|바카라|슬롯|홀덤|사설|19금|betting|casino|gambl', re.I)   # 도박·성인 영상은 빼기
V = [v for v in raw['videos']
     if not BAD.search(v['title'] + ' ' + v['channel']) and not v.get('shorts') and v.get('category') and v.get('views') is not None and (v.get('duration') or 0) > 180]

recent = lambda v: (v.get('published') or '', v.get('first_seen') or '')
groups = collections.defaultdict(list)
for v in V: groups[(int(v['category']), v.get('lang') == 'global')].append(v)

pick, seen = [], set()
def add(v):
    if v['id'] in seen: return
    seen.add(v['id']); pick.append(v)
for k in sorted(groups):
    for v in sorted(groups[k], key=recent, reverse=True)[:PER]: add(v)
rook = [v for v in V if v.get('lang') != 'global' and v['views'] <= ROOKIE_MAX]
for v in sorted(rook, key=recent, reverse=True)[:ROOKIE]: add(v)

# 지워지거나 비공개가 된 영상은 썸네일 주소가 404 → 빼기 (썸네일 서버에 HEAD 요청만)
def alive(v):
    try:
        urllib.request.urlopen(urllib.request.Request(f"https://i.ytimg.com/vi/{v['id']}/mqdefault.jpg", method='HEAD'), timeout=10)
        return True
    except urllib.error.HTTPError as e: return e.code != 404
    except Exception: return True
with ThreadPoolExecutor(32) as ex: ok = list(ex.map(alive, pick))
dead = sum(1 for x in ok if not x)
pick = [v for v, x in zip(pick, ok) if x]
print(f'썸네일 확인: 지워진 영상 {dead}개 뺌')

row = lambda v: [v['id'], v['title'], v['channel'], v.get('channel_id', ''), int(v['category']), int(v['views']),
                 v.get('published', ''), int(v['duration']), v.get('prior_sub', ''), 1 if v.get('lang') == 'global' else 0]
out = {'made': datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%MZ'),
       'source': 'outside-the-feed 수집 원본 (YouTube RSS + Data API, 매일 수집)',
       'cols': ['id', 'title', 'channel', 'chId', 'cat', 'views', 'at', 'sec', 'sub', 'global'],
       'v': [row(v) for v in pick]}
json.dump(out, open('data/pool.json', 'w'), ensure_ascii=False, separators=(',', ':'))
c = collections.Counter((r[4], r[9]) for r in out['v'])
print(f"data/pool.json: 영상 {len(pick)}개 (원본 {len(raw['videos'])}개 중 조건 맞는 {len(V)}개에서)")
print(' · '.join(f"{cat}:{c[(cat,0)]}/{c[(cat,1)]}" for cat in sorted({k[0] for k in c})), '(카테고리: 한국/해외)')
