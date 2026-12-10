"""ebuTuoY 3D 빙산 모델 생성기 → assets/iceberg.glb
부호 거리장(SDF)으로 빙산 모양(물 위 봉우리·선반·석판 + 물 아래 거대한 덩어리·고드름)을 만들고,
무작위 평면으로 깎아 각진 얼음 면을 낸 뒤, 노이즈로 거칠게 하고, 마칭 큐브로 메시를 뽑는다.
꼭짓점 색에는 눈·물빛·깊이·틈새 그늘(AO)을 미리 구워 둔다.  실행: python3 tools/make_iceberg.py"""
import numpy as np, trimesh, fast_simplification
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates, gaussian_filter
rng = np.random.default_rng(14)
STEP = .42
xs, ys, zs = np.arange(-40, 40, STEP), np.arange(-78, 34, STEP), np.arange(-30, 30, STEP)
X, Y, Z = np.meshgrid(xs, ys, zs, indexing='ij'); X, Y, Z = X.astype(np.float32), Y.astype(np.float32), Z.astype(np.float32)

# ── 3D 그라디언트 노이즈 (Perlin) ──
perm = rng.permutation(256); perm = np.concatenate([perm, perm])
G = rng.normal(size=(256, 3)); G /= np.linalg.norm(G, axis=1, keepdims=True); G = G.astype(np.float32)
def perlin(x, y, z):
    xi, yi, zi = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32), np.floor(z).astype(np.int32)
    xf, yf, zf = x - xi, y - yi, z - zi; xi &= 255; yi &= 255; zi &= 255
    f = lambda t: t*t*t*(t*(t*6-15)+10); u, v, w = f(xf), f(yf), f(zf)
    def g(dx, dy, dz):
        h = perm[perm[perm[xi+dx]+yi+dy]+zi+dz]; gg = G[h]
        return gg[...,0]*(xf-dx) + gg[...,1]*(yf-dy) + gg[...,2]*(zf-dz)
    l = lambda a, b, t: a + (b-a)*t
    return l(l(l(g(0,0,0),g(1,0,0),u), l(g(0,1,0),g(1,1,0),u), v), l(l(g(0,0,1),g(1,0,1),u), l(g(0,1,1),g(1,1,1),u), v), w)
def fbm(x, y, z, oct=4, ridged=False):
    s, a, tot = 0, 1, 0
    for o in range(oct):
        n = perlin(x*2**o + 17*o, y*2**o, z*2**o)
        if ridged: n = .5 - np.abs(n)
        s = s + a*n; tot += a; a *= .5
    return s / tot

def smin(a, b, k):
    h = np.clip(.5 + .5*(b-a)/k, 0, 1); return b + (a-b)*h - k*h*(1-h)
def rbox(px, py, pz, h, r):
    qx, qy, qz = np.abs(px)-h[0]+r, np.abs(py)-h[1]+r, np.abs(pz)-h[2]+r
    return np.sqrt(np.maximum(qx,0)**2+np.maximum(qy,0)**2+np.maximum(qz,0)**2) + np.minimum(np.maximum(qx,np.maximum(qy,qz)),0) - r
def cone_up(cx, cz, ybase, ytop, r, sx=1., sz=1.):    # 위로 뾰족한 원뿔
    q = np.sqrt(((X-cx)/sx)**2 + ((Z-cz)/sz)**2); h = ytop - ybase
    rr = r * np.clip((ytop - Y)/h, 0, None)
    return np.maximum((q - rr) * (h/np.hypot(h, r)), np.maximum(Y - ytop, ybase - Y))
def cone_down(cx, cz, ytop, ybot, r):                  # 아래로 뾰족한 고드름
    q = np.hypot(X-cx, Z-cz); h = ytop - ybot
    rr = r * np.clip((Y - ybot)/h, 0, None)
    return np.maximum((q - rr) * (h/np.hypot(h, r)), np.maximum(ybot - Y, Y - ytop))

# 저주파 왜곡으로 모양 자체를 비튼다
wx = 4*perlin(X*.03+3, Y*.03, Z*.03); wz = 4*perlin(X*.03, Y*.03+7, Z*.03)
X0, Z0 = X, Z; X, Z = X + wx, Z + wz

# ── 물 위 ──
shelf = rbox(X+3, Y-2.6, Z, (27, 4.4, 16.5), 2.2)
peak = cone_up(-3, 1, 2, 30, 16, 1.0, .8)
peak2 = cone_up(-15, -3, 2, 15, 10)
peak3 = cone_up(5, 4, 2, 20, 9)
c, s = np.cos(-.12), np.sin(-.12)
sx, sy = (X-18)*c - (Y-11)*s, (X-18)*s + (Y-11)*c
slab = rbox(sx, sy, Z+2, (6.5, 10.5, 8.5), 3.4)
spire = cone_up(11, -7, 6, 25, 3.6)
top = smin(smin(smin(smin(shelf, peak, 3), peak2, 3), peak3, 3), slab, 2)
top = np.minimum(top, spire)
def shard(cx, cz, yb, yt, r, tx, tz):              # 기울어진 얼음 조각(가는 원뿔)
    h = yt - yb; ox, oz = X - cx - tx*(Y - yb), Z - cz - tz*(Y - yb)
    q = np.maximum(np.abs(ox)*1.0, np.abs(oz)*1.3) * .55 + np.hypot(ox, oz) * .5   # 모서리진 단면
    rr = r * np.clip((yt - Y)/h, 0, None)
    return np.maximum((q - rr) * .85, np.maximum(Y - yt, yb - Y))
for i in range(16):                                    # 가운데 봉우리를 이루는 뾰족한 조각들
    a, rad = rng.uniform(0, 2*np.pi), rng.uniform(0, 9)
    cx_, cz_ = -3 + rad*np.cos(a), 1 + rad*np.sin(a)*.8
    top = smin(top, shard(cx_, cz_, 3, 31 - rad*1.6 + rng.uniform(-3, 3), rng.uniform(4, 7), rng.uniform(-.12, .12), rng.uniform(-.12, .12)), 1.2)
for i in range(26):                                    # 선반 위에 쌓인 깨진 얼음 덩어리
    a = rng.uniform(0, np.pi); bx, bz, by = rng.uniform(-24, 14), rng.uniform(-12, 12), rng.uniform(4, 9)
    c2, s2 = np.cos(a), np.sin(a)
    lx, lz = (X-bx)*c2 - (Z-bz)*s2, (X-bx)*s2 + (Z-bz)*c2
    top = smin(top, rbox(lx, Y-by, lz, (rng.uniform(1.5, 4), rng.uniform(1.2, 3), rng.uniform(1.5, 3.5)), .4), .6)
for tx in np.linspace(-12, 16, 6):                     # 앞쪽 가장자리의 얼음 이빨
    top = smin(top, cone_up(tx + rng.uniform(-1.5, 1.5), 15.5, 2, 2 + rng.uniform(6, 10), 2.6 + rng.uniform(0, 1.2)), 1)
# 물 위 덩어리도 평면으로 깎아 결정면을 낸다 (위로 기운 평면은 얕게)
for i in range(46):
    n = rng.normal(size=3); n[1] = np.clip(n[1], -.25, .75); n /= np.linalg.norm(n)
    proj = X*n[0] + Y*n[1] + Z*n[2]; inside = top < 0
    h = proj[inside].max(); top = np.maximum(top, proj - (h - rng.uniform(.6, 2.6) * (.6 if n[1] > .3 else 1)))

# ── 물 아래 ──
t = np.clip(-Y/74, 0, 1)
f = np.clip((1 - t**1.45) * (1 + .25*np.sin(t*3.1)), .02, None)
rx, rz = 34*f + 1, 23*f + 1
cx = 4*t - 2
under = (np.sqrt(((X-cx)/rx)**2 + (Z/rz)**2) - 1) * np.minimum(rx, rz)
under = np.maximum(under, np.maximum(Y - 1, -76 - Y))
X, Z = X0, Z0
# 물 아래 덩어리: 거칠게 → 큰 평면으로 깎아 각진 면 (고드름보다 먼저 깎아야 고드름이 살아남는다)
under = under + 2.2*fbm(X*.06, Y*.06, Z*.06, 3)
pts = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)
for i in range(34):
    n = rng.normal(size=3); n[1] = -abs(n[1])*.7; n /= np.linalg.norm(n)
    proj = (pts @ n).reshape(d.shape) if False else (X*n[0] + Y*n[1] + Z*n[2])
    h = proj[under < 0].max(); under = np.maximum(under, proj - (h - rng.uniform(1.5, 4)))
for i in range(17):                                     # 아래로 늘어진 고드름: 덩어리 바깥 면에 붙어 매달린다
    a = i/17*2*np.pi + rng.uniform(-.15, .15); yt = rng.uniform(-14, -3); yb = yt - rng.uniform(14, 38)
    tt = np.clip(-yt/74, 0, 1); ff = (1 - tt**1.45) * (1 + .25*np.sin(tt*3.1))
    under = smin(under, cone_down((34*ff+1)*np.cos(a)*.84 + 4*tt - 2, (23*ff+1)*np.sin(a)*.84, yt, yb, rng.uniform(2.5, 5.5)), 1.8)
d = smin(top, under, 3.5)
# 세로로 흘러내린 결(고드름 줄무늬)
d = d + 1.4*np.clip(-Y/6, 0, 1) * fbm(X*.3, Y*.03, Z*.3, 3, True) - .5*np.clip(-Y/6, 0, 1)
# 보로노이 조각: 물 위를 깨진 얼음 블록과 틈으로
from scipy.spatial import cKDTree
seeds = np.c_[rng.uniform(-35, 35, 300), rng.uniform(0, 32, 300), rng.uniform(-27, 27, 300)]
near = (d.ravel() < 4) & (pts[:, 1] > -1)
dd, ii = cKDTree(seeds).query(pts[near], k=2)
off = rng.uniform(0, .3, 300)
dv = d.ravel(); upw = np.clip(pts[near][:, 1] / 3, 0, 1)
dv[near] += upw * (off[ii[:, 0]] + .3*np.clip(1 - (dd[:, 1] - dd[:, 0])/1.1, 0, 1) - .2); d = dv.reshape(d.shape)
d = d + np.where(Y > 1, .5, 0)*fbm(X*.06, Y*.06, Z*.06, 3)
# 표면 여기저기를 국소 평면으로 깎아 작은 결정면을 낸다
surf = np.argwhere((d < 0) & (d > -.6)); surf = surf[ys[surf[:, 1]] > -1]; fx = gaussian_filter(d, 1.5); gx, gy, gz = np.gradient(fx)
for k in range(0):
    i, j, l = surf[rng.integers(len(surf))]
    n = np.array([gx[i,j,l], gy[i,j,l], gz[i,j,l]]); n = n/(np.linalg.norm(n)+1e-6) + rng.normal(size=3)*.45; n /= np.linalg.norm(n)
    c = np.array([xs[i], ys[j], zs[l]]) - n*rng.uniform(.3, 1.2); R = rng.uniform(3, 8)
    a0, a1 = max(i-int(R/STEP)-1, 0), i+int(R/STEP)+2; b0, b1 = max(j-int(R/STEP)-1, 0), j+int(R/STEP)+2; c0, c1 = max(l-int(R/STEP)-1, 0), l+int(R/STEP)+2
    px, py, pz = X[a0:a1, b0:b1, c0:c1]-c[0], Y[a0:a1, b0:b1, c0:c1]-c[1], Z[a0:a1, b0:b1, c0:c1]-c[2]
    w = np.clip((R - np.sqrt(px*px+py*py+pz*pz)) / (R*.45), 0, 1); w = w*w*(3-2*w)   # 가운데서만 평면이 먹고 가장자리로 갈수록 풀린다
    plane = px*n[0]+py*n[1]+pz*n[2]
    d[a0:a1, b0:b1, c0:c1] = np.maximum(d[a0:a1, b0:b1, c0:c1], plane - (1-w)*6)
d = d + .3*fbm(X*.3, Y*.3, Z*.3, 3)
d = gaussian_filter(d, .45)
print('volume', d.shape, 'inside', (d < 0).mean())

V, F, N, _ = marching_cubes(d, 0, spacing=(STEP,)*3)
V += np.array([xs[0], ys[0], zs[0]])
print('mc', len(V), len(F))
V2, F2 = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int64), target_reduction=max(0, 1 - 120000/len(F)))
m = trimesh.Trimesh(V2, F2, process=True)
parts = m.split(only_watertight=False); m = max(parts, key=lambda q: len(q.faces))   # 떠다니는 조각 제거
print('simplified', len(m.vertices), len(m.faces))

# ── 꼭짓점 색 굽기 ──
P, Nn = m.vertices, m.vertex_normals
def sdf_at(p):
    idx = [(p[:,0]-xs[0])/STEP, (p[:,1]-ys[0])/STEP, (p[:,2]-zs[0])/STEP]
    return map_coordinates(d, idx, order=1, mode='nearest')
ao = np.clip((sdf_at(P + Nn*1.5)/1.5 + sdf_at(P + Nn*4)/4 + sdf_at(P + Nn*9)/9) / 3, 0, 1) ** .8
y = P[:,1]; ny = Nn[:,1]
snow, side, crev = np.array([.95,.97,1.]), np.array([.80,.88,.94]), np.array([.36,.58,.76])
teal, deep = np.array([.52,.83,.90]), np.array([.10,.26,.40])
above = np.where((ny > .45)[:,None], snow, side)
above = crev + (above - crev) * np.clip(ao*1.15, 0, 1)[:,None]
tw = np.clip((-y)/70, 0, 1)[:,None] ** .8
below = (teal*(1-tw) + deep*tw) * (.45 + .55*ao)[:,None]
band = np.clip(1 - np.abs(y + 1.2)/3, 0, 1)[:,None]
col = np.where((y > .5)[:,None], above, below)
col = col*(1-band*.6) + np.array([.55,.9,.95])*band*.6
col = np.clip(col * (.92 + .16*rng.random(len(col)))[:,None], 0, 1)
m.visual.vertex_colors = np.c_[(col*255).astype(np.uint8), np.full(len(col), 255, np.uint8)]
m.vertex_normals  # 노멀은 브라우저에서 다시 계산
open('/home/claude/baf_14/assets/iceberg.glb','wb').write(trimesh.exchange.gltf.export_glb(trimesh.Scene(m), include_normals=False))
import os; print('glb', os.path.getsize('/home/claude/baf_14/assets/iceberg.glb')//1024, 'KB', 'bounds', m.bounds.round(1).tolist())
