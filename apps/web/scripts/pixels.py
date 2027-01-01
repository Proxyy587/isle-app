# Isle's landscape in dots. Takes the three pictures island.html draws (1920 x 1080, named l0, l1, l2: day, dusk, night) and writes
# public/assets/land/{day,dusk,night}.webp, 640 x 360 dots, and the beach that lies in front of them, a tile 320 dots wide.
#   uv run --no-project --with pillow --with numpy python3 pixels.py <folder with the pictures> <folder to write to>
import math, sys
import numpy as np
from PIL import Image, ImageEnhance
SRC, OUT = sys.argv[1:3]; W, H = 640, 360
B = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - .47
SAND = {'day': [(247, 226, 178), (240, 214, 160), (226, 194, 136), (255, 255, 255), (150, 206, 236)], 'dusk': [(236, 182, 142), (226, 166, 130), (202, 140, 114), (255, 232, 206), (190, 128, 150)], 'night': [(46, 54, 96), (41, 48, 88), (34, 40, 76), (124, 142, 196), (62, 80, 140)]}
LAMP = ["...r...", "..rrr..", ".rrrrr.", "..yyy..", "..yyy..", ".ddddd.", "..www..", "..wwv..", "..www..", "..rrs..", "..rrs..", "..rrs..", "..rrs..", ".wwwv..", ".wwwv..", ".wwwv..", ".rrrs..", ".rrrs..", ".rrrs..", ".rrrs..", ".wwwwv.", ".wwwwv.", ".wwwwv.", ".wwwwv."]
TINT = {'day': dict(r=(226, 58, 48), s=(178, 40, 40), w=(255, 252, 244), v=(206, 214, 226), y=(120, 170, 200), d=(60, 66, 84)), 'dusk': dict(r=(198, 56, 52), s=(148, 40, 52), w=(255, 226, 200), v=(206, 160, 160), y=(255, 240, 170), d=(74, 46, 66)), 'night': dict(r=(120, 40, 66), s=(84, 30, 58), w=(150, 162, 206), v=(96, 108, 160), y=(255, 236, 150), d=(20, 24, 50))}
def moon(out):
    """The blur leaves the moon lopsided, so it is drawn again: a round one, with two small seas."""
    y, x = np.mgrid[0:H, 0:W]; lit = (out.min(-1) > 215) & (y < 200) & (x < 300); cy, cx = y[lit].mean(), x[lit].mean(); d = np.hypot(x - cx, y - cy)
    sky = out[int(cy) - 17, int(cx)].copy(); out[d < 16] = sky; out[d < 11.4] = (238, 241, 245)
    for u, v, r in ((-4, -3, 2.7), (3.5, 4, 2.1), (5, -4, 1.4)): out[np.hypot(x - cx - u, y - cy - v) < r] = (208, 216, 234)
for i, name in enumerate(TINT):
    im = Image.open(f'{SRC}/l{i}-1920.png').convert('RGB').resize((W, H), Image.BOX); im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(1.25)).enhance(1.05)
    P = np.array(im.quantize(40, method=Image.Quantize.MEDIANCUT, kmeans=14).getpalette()[:120], float).reshape(-1, 3)
    a = np.array(im, float) + np.tile(B, (H // 4 + 1, W // 4 + 1))[:H, :W, None] * 8
    out = P[((a[:, :, None] - P[None, None]) ** 2 * [.9, 1.4, .7]).sum(-1).argmin(-1)].astype('uint8')
    # the lighthouse is too small to come through that: drawn by hand, on its own hill
    fx, gy = 421, 266
    if name == 'day': day = np.array(im, float); hill = (day[:, :, 1] > day[:, :, 0] + 6) & (day[:, :, 1] > day[:, :, 2] + 14); hill[292:] = False; light = day.sum(-1) + np.tile(B, (H // 4 + 1, W // 4 + 1))[:H, :W] * 40
    if name == 'dusk': low, high = np.percentile(light[hill], [28, 72]); out[hill] = np.select([(light[hill] < low)[:, None], (light[hill] < high)[:, None]], [(86, 72, 64), (118, 96, 66)], (158, 124, 76))
    for y, row in enumerate(LAMP):
        for x, ch in enumerate(row):
            if ch != '.': out[gy - len(LAMP) + 3 + y, fx - 3 + x] = TINT[name][ch]
    if name == 'night': moon(out)
    Image.fromarray(out).save(f'{OUT}/{name}.webp', lossless=True, method=6)
    sand, w, h = SAND[name], 320, 60; o = np.zeros((h, w, 4), 'uint8'); rng = np.random.default_rng(4)
    for x in range(w):
        t = 2 * math.pi * x / w; edge = 7 + 2.6 * math.sin(2 * t + .6) + 1.7 * math.sin(5 * t) + 1.1 * math.sin(11 * t + 2)
        for y in range(h):
            k = y - edge
            if k < 0: continue
            c = sand[4] if k < 2 and (x // 3 + y) % 2 else sand[3] if k < 4 else sand[2] if k < 7 else sand[1] if k < 8 + 9 * (B[y % 4, x % 4] + .5) else sand[0]
            if 14 < k and y < h - 4 and rng.random() < .008: c = sand[2]
            o[y, x] = (*c, 255)
    Image.fromarray(o).save(f'{OUT}/shore-{name}.webp', lossless=True, method=6)
    print(name, 'top of the sky', out[0, 320], 'lamp', fx, gy, 'sand', sand[0])
