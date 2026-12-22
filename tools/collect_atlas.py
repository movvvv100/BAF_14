# 콘텐츠 지도용 영상 모으기: tools/collect.html 과 같은 방법을 명령 하나로
#   python3 tools/collect_atlas.py ebutuoy-atlas-raw.json   → 다음: python3 tools/build_atlas.py ebutuoy-atlas-raw.json
# 10개국 × (전체 + 카테고리 15개) 인기 차트를 최대 4쪽씩. 검색은 쓰지 않고 한 쪽에 1단위.
# YouTube 키는 코드에 없다. 사이트 서버(/api/youtube)를 거쳐서 부른다.
import json, os, re, sys, time, datetime, urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor

API = os.getenv('YT_PROXY', 'https://baf14.vercel.app/api/youtube')
REGIONS = ['KR', 'US', 'JP', 'IN', 'BR', 'TR', 'GB', 'MX', 'FR', 'ID']
CATS = [None, 1, 2, 10, 15, 17, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29]
SHORTS_MAX = 180
units = 0


def sec(d):
    m = re.match(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', d or '')
    dd, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return dd * 86400 + h * 3600 + mi * 60 + s


def page(region, cat, token):
    global units
    p = {'path': 'videos', 'part': 'snippet,statistics,contentDetails', 'chart': 'mostPopular', 'regionCode': region, 'maxResults': 50}
    if cat: p['videoCategoryId'] = cat
    if token: p['pageToken'] = token
    for k in range(3):
        units += 1
        try:
            with urllib.request.urlopen(API + '?' + urllib.parse.urlencode(p), timeout=40) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read().decode('utf-8', 'ignore')
            if e.code in (403, 429) and 'quota' in body.lower(): os._exit(print('YouTube 한도 초과: 멈춤', flush=True) or 1)
            if e.code in (400, 404): return None      # 그 나라에 없는 카테고리 차트
        except Exception: pass
        time.sleep(k + 1)
    print('  ! 실패', region, cat, flush=True); return None


def job(rc):
    region, cat = rc; out, token = [], ''
    for _ in range(4):
        j = page(region, cat, token)
        if not j: break
        out += j.get('items', []); token = j.get('nextPageToken')
        if not token: break
    return region, out


V = {}
with ThreadPoolExecutor(6) as ex:
    for region, items in ex.map(job, [(r, c) for r in REGIONS for c in CATS]):
        for v in items:
            s, st = v.get('snippet', {}), v.get('statistics', {}); n = sec(v.get('contentDetails', {}).get('duration'))
            if n <= SHORTS_MAX or '#shorts' in (s.get('title', '') + ' ' + s.get('description', '')).lower(): continue
            if v['id'] in V:
                if region not in V[v['id']]['rg']: V[v['id']]['rg'].append(region)
                continue
            V[v['id']] = {'id': v['id'], 't': s.get('title'), 'ch': s.get('channelTitle'), 'cid': s.get('channelId'), 'cat': int(s.get('categoryId') or 0),
                          'rg': [region], 'v': int(st.get('viewCount') or 0), 'sec': n, 'at': (s.get('publishedAt') or '')[:10],
                          'lang': s.get('defaultAudioLanguage') or s.get('defaultLanguage') or '', 'd': re.sub(r'\s+', ' ', s.get('description') or '')[:200],
                          'tags': (s.get('tags') or [])[:8], 'th': s.get('thumbnails', {}).get('medium', {}).get('url', '')}
made = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
json.dump({'made': made, 'regions': REGIONS, 'videos': list(V.values())}, open(sys.argv[1], 'w'), ensure_ascii=False)
print(f'영상 {len(V):,}개 · {units}단위 → {sys.argv[1]}')
