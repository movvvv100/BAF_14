# 콘텐츠 지도 만들기: tools/collect.html 로 모은 영상 → data/atlas.json
#   python3 tools/build_atlas.py ebutuoy-atlas-raw.json
# 1) 제목·채널·태그를 BAAI/bge-m3 (다국어 문장 임베딩, 1024차원)로 벡터화
# 2) UMAP으로 3차원에 펼치기 (코사인 거리)
# 3) HDBSCAN으로 주제 덩어리를 찾고, 덩어리마다 c-TF-IDF 상위 단어로 이름 붙이기
import sys, json, re, collections, math, os
import numpy as np

CATS = {1:'영화/애니',2:'자동차',10:'음악',15:'동물',17:'스포츠',19:'여행',20:'게임',22:'일상/브이로그',23:'코미디',24:'엔터',25:'뉴스/정치',26:'노하우/스타일',27:'교육',28:'과학기술',29:'사회/비영리'}
raw = json.load(open(sys.argv[1]))
V = raw['videos']
cache = sys.argv[2] if len(sys.argv) > 2 else '/tmp/atlas_emb.npy'

def text(v):
    tags = ', '.join(v.get('tags', [])[:5])
    return f"{v['t']} / {v['ch']}" + (f" / {tags}" if tags else '')

if os.path.exists(cache) and np.load(cache).shape[0] == len(V):
    E = np.load(cache)
else:
    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer('BAAI/bge-m3', device='cpu')
    E = m.encode([text(v) for v in V], batch_size=32, normalize_embeddings=True, show_progress_bar=False)
    np.save(cache, E)
print('emb', E.shape)

xcache = cache.replace('.npy', '_X.npy')
if os.path.exists(xcache) and np.load(xcache).shape[0] == len(V):
    X = np.load(xcache)
else:
    import umap
    X = umap.UMAP(n_components=3, n_neighbors=25, min_dist=.15, metric='cosine', random_state=7).fit_transform(E)
    X -= X.mean(0)
    X *= 45 / np.sqrt((X ** 2).sum(1).mean())          # 평균 반지름 45
    np.save(xcache, X)
print('umap', X.min(0).round(1), X.max(0).round(1))

from sklearn.cluster import HDBSCAN
lab = HDBSCAN(min_cluster_size=25, min_samples=5, cluster_selection_method='leaf', copy=True).fit_predict(X)   # 덩어리에 안 든 점(-1)도 지도에는 그대로 그림
print('clusters', lab.max() + 1, 'noise', (lab < 0).sum())

STOP = set('''the a an of and or to in on for with by at from is are be this that it its you your my me we our i
official video music audio lyric lyrics lyricvideo mv m/v full hd 4k live ep episode part vs ft feat new
de la el los las y en del con por para un una le les des du et à au en o os da do das dos e um uma em no na com
ve bir ile için bu da de ki ne ya ka ya का की के है में और
topic ost trailer teaser shorts highlights highlight clip
que por mas más como pra pro sur pour avec est qui dec december diciembre décembre dezembro aralık desember 12월 live stream oficial officiel resmi
'''.split())
def toks(s):
    s = re.sub(r'https?://\S+', ' ', s.lower())
    out = []
    for w in re.findall(r"[0-9a-z가-힣ぁ-んァ-ヶ一-龯À-ɏ']+", s):
        w = w.strip("'")
        if len(w) < 2 or w in STOP or w.isdigit(): continue
        out.append(w)
    return out

docs = collections.defaultdict(collections.Counter)
for i, v in enumerate(V):
    if lab[i] >= 0:
        docs[lab[i]].update(set(toks(v['t'] + ' ' + v['ch'])))
df = collections.Counter()
for c in docs.values(): df.update(c.keys())
K = len(docs)
clusters = []
for k, cnt in docs.items():
    idx = np.where(lab == k)[0]
    size = len(idx)
    score = {w: (n / size) * math.log(1 + K / df[w]) for w, n in cnt.items() if n >= max(3, size * .08)}
    top = [w for w, _ in sorted(score.items(), key=lambda x: -x[1])[:2]]
    cat = collections.Counter(V[i]['cat'] for i in idx).most_common(1)[0][0]
    rgs = collections.Counter(r for i in idx for r in V[i]['rg']).most_common(2)
    label = ' · '.join(top) if top else CATS.get(cat, '')
    clusters.append({'label': label, 'cat': cat, 'n': int(size), 'c': [round(float(x), 2) for x in X[idx].mean(0)],
                     'rg': [r for r, _ in rgs]})
clusters.sort(key=lambda c: -c['n'])
for c in clusters[:30]: print(c['n'], CATS.get(c['cat']), c['rg'], c['label'])

out = {'made': raw.get('made'), 'model': 'BAAI/bge-m3 + UMAP(3D, cosine) + HDBSCAN',
       'regions': raw.get('regions', []),
       'id': [v['id'] for v in V], 't': [v['t'] for v in V], 'ch': [v['ch'] for v in V],
       'cat': [v['cat'] for v in V], 'v': [v['v'] for v in V], 'rg': [','.join(v['rg']) for v in V],
       'cl': [int(x) for x in lab],
       'xyz': [round(float(x), 2) for x in X.reshape(-1)],
       'clusters': clusters}
json.dump(out, open('data/atlas.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('saved', os.path.getsize('data/atlas.json') // 1024, 'KB')
