# Gemini가 그려 준 원본 → 사이트용 에셋 (검은 배경 → 투명, 워터마크 제거, 행성 자르기)
# python3 tools/make_assets.py <행성시트.png> <나.png> <빙산.png>
import sys, cv2, numpy as np
from PIL import Image
sheet, me, berg = sys.argv[1:4]
OUT = 'assets'
ORDER = [1, 2, 10, 15, 17, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29]   # 시트 5×3 순서

def load(p): return np.array(Image.open(p).convert('RGB')).astype(np.float32)

def black_to_alpha(rgb, boost=1.25):
    a = np.clip(rgb.max(axis=2) / 255 * boost, 0, 1)
    out = np.zeros(rgb.shape[:2] + (4,), np.float32)
    out[..., :3] = np.clip(rgb / np.maximum(a, 1e-3)[..., None], 0, 255)
    out[..., 3] = a * 255
    return out

def erase_watermark(rgb, box):
    x0, y0, x1, y1 = box
    roi = rgb[y0:y1, x0:x1].astype(np.uint8)
    hsv = cv2.cvtColor(roi, cv2.COLOR_RGB2HSV)
    m = ((hsv[..., 1] < 45) & (hsv[..., 2] > 70)).astype(np.uint8) * 255
    m = cv2.dilate(m, np.ones((7, 7), np.uint8))
    rgb[y0:y1, x0:x1] = cv2.inpaint(roi, m, 9, cv2.INPAINT_TELEA)
    return rgb

def save(arr, path, size=None):
    im = Image.fromarray(arr.astype(np.uint8), 'RGBA')
    if size: im = im.resize((size, size), Image.LANCZOS)
    im.save(path, 'WEBP', quality=90, method=4)

# ── 행성 시트
S = load(sheet); H, W = S.shape[:2]
S = erase_watermark(S, (int(W * .90), int(H * .85), W, H))
cw, ch = W / 5, H / 3
info = {}
for i, cid in enumerate(ORDER):
    c, r = i % 5, i // 5
    x0, y0 = int(c * cw), int(r * ch)
    cell = S[y0:int(y0 + ch), x0:int(x0 + cw)]
    # 칸마다 행성 중심 (시트를 보고 맞춘 격자, 반지름은 모두 같게)
    cx, cy, rad = [268, 805, 1344, 1880, 2417][c] - x0, [249, 755, 1258][r] - y0, 170
    half = int(rad * 1.5)
    gx, gy = x0 + cx, y0 + cy
    pad = np.zeros((2 * half, 2 * half, 3), np.float32)
    sx0, sy0 = max(0, gx - half), max(0, gy - half)
    sx1, sy1 = min(W, gx + half), min(H, gy + half)
    pad[sy0 - (gy - half):sy1 - (gy - half), sx0 - (gx - half):sx1 - (gx - half)] = S[sy0:sy1, sx0:sx1]
    # 이웃 칸이 섞이지 않게 바깥 원 밖은 서서히 지운다
    yy, xx = np.mgrid[:2 * half, :2 * half]
    d = np.hypot(xx - half, yy - half) / half
    pad *= np.clip((1.0 - d) / 0.08, 0, 1)[..., None]
    # 몸통 바깥의 흐린 네온 번짐은 지우고, 밝은 고리·위성 선만 남긴다
    db = np.hypot(xx - half, yy - half) / rad
    v = pad.max(axis=2) / 255
    keep = np.clip((v - 0.42) / 0.3, 0, 1)
    edge = np.clip((db - 1.0) / 0.05, 0, 1)
    pad *= (1 - edge + edge * keep)[..., None]
    save(black_to_alpha(pad), f'{OUT}/planets/p{cid}.webp', 384)
    info[cid] = (gx, gy, round(rad))
print('planets', info)

# ── 나 (가운데 행성)
M = load(me); h, w = M.shape[:2]
M[int(h * .85):, int(w * .85):] = 0          # 워터마크
s = int(w * .80); x0 = (w - s) // 2
save(black_to_alpha(M[x0:x0 + s, x0:x0 + s].copy()), f'{OUT}/me.webp', 512)

# ── 빙산
B = load(berg); h, w = B.shape[:2]
B[int(h * .85):, int(w * .85):] = 0
x0, x1, y0, y1 = int(w * .295), int(w * .71), int(h * .12), int(h * .9)
crop = B[y0:y1, x0:x1].copy()
ch_, cw_ = crop.shape[:2]
fx = np.clip(np.minimum(np.arange(cw_), cw_ - 1 - np.arange(cw_)) / (cw_ * .12), 0, 1)
fy = np.clip((ch_ - 1 - np.arange(ch_)) / (ch_ * .08), 0, 1)
crop *= (fy[:, None] * fx[None, :])[..., None]
a = black_to_alpha(crop, 1.1)
Image.fromarray(a.astype(np.uint8), 'RGBA').resize((cw_ * 2 // 3, ch_ * 2 // 3), Image.LANCZOS).save(f'{OUT}/iceberg.webp', 'WEBP', quality=90, method=4)
print('iceberg crop', (x0, y0, x1, y1), 'size', (cw_ * 2 // 3, ch_ * 2 // 3))
# 빙산 외곽선(행마다 왼쪽·오른쪽 끝) → 핑 위치 계산용
v = crop.max(axis=2)
rows = []
for f in np.linspace(0, 1, 101):
    y = min(ch_ - 1, int(f * (ch_ - 1))); xs = np.where(v[y] > 110)[0]
    rows.append((round(xs.min() / cw_, 3), round(xs.max() / cw_, 3)) if len(xs) > 8 else None)
import json; json.dump(rows, open('/tmp/berg_edges.json', 'w'))
