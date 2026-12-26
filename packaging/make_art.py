"""Cuts the app's pictures out of the Remastered splash art (1920x1080):

    python packaging/make_art.py <splash.png>
  art.webp    the whole painting, behind the window
  knight.webp the knight alone, laid over it so a carried save goes behind him into the gate
  fire.webp   the gate without the knight, so moving flames never drag a piece of him along (read by fire.js)
  flames.webp where the fire is (red: flames that move, green: the light around them), also for fire.js
knight, fire and flames cover the same part of the painting: BOX. fire.js and app.css use the same numbers.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'osc' / 'ui' / 'assets'
BOX = (600, 60, 1320, 900)
# the knight's outline, in BOX pixels
KNIGHT = [(381, 145), (398, 165), (407, 197), (402, 228), (424, 226), (440, 262), (455, 300), (452, 325), (437, 345),
          (438, 368), (462, 357), (495, 385), (525, 440), (512, 490), (490, 540), (462, 566), (447, 570), (500, 602),
          (556, 640), (555, 648), (520, 638), (450, 607), (440, 630), (447, 650), (436, 715), (426, 752), (384, 752),
          (380, 700), (377, 640), (392, 622), (392, 595), (386, 568), (365, 556), (353, 585), (350, 615), (348, 640),
          (335, 700), (331, 756), (292, 756), (290, 700), (282, 650), (300, 615), (306, 575), (303, 540), (288, 532),
          (279, 510), (262, 500), (247, 487), (246, 470), (212, 456), (210, 445), (244, 454), (235, 430), (232, 395),
          (224, 382), (227, 350), (243, 345), (248, 310), (232, 295), (240, 265), (282, 237), (294, 213), (315, 235),
          (329, 248), (340, 235), (338, 190), (355, 165)]


def blur(a, r):
    return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)),
                      dtype='float32') / 255


def gauss(a, r):
    """A soft blur that keeps full precision (three box blurs), edges repeated."""
    for _ in range(3):
        for ax in (0, 1):
            pad = [(r + 1, r) if i == ax else (0, 0) for i in (0, 1)]
            s = np.cumsum(np.pad(a, pad, mode='edge').astype('float64'), axis=ax)
            hi, lo = [slice(None)] * 2, [slice(None)] * 2
            hi[ax], lo[ax] = slice(2 * r + 1, None), slice(None, -(2 * r + 1))
            a = (s[tuple(hi)] - s[tuple(lo)]) / (2 * r + 1)
    return a


def step(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


art = Image.open(sys.argv[1]).convert('RGB')
assert art.size == (1920, 1080), art.size
art.save(OUT / 'art.webp', quality=90, method=6)
crop = art.crop(BOX)
w, h = crop.size

big = Image.new('L', (w * 4, h * 4))
ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in KNIGHT], fill=255)
shape = big.resize((w, h), Image.LANCZOS)
yy, xx = np.mgrid[0:h, 0:w].astype('float32')
# his boots fade into the smoke
alpha = blur(np.asarray(shape, dtype='float32') / 255, 1.2) * (1 - step(yy, 690, 750))
knight = crop.convert('RGBA')
knight.putalpha(Image.fromarray((alpha * 255).astype('uint8')))
knight.save(OUT / 'knight.webp', quality=90, method=6)

rgb = np.asarray(crop, dtype='float32') / 255
# fill the knight's place with the colours around him, from coarse to fine (only its edge is ever seen)
gone = np.asarray(shape.filter(ImageFilter.MaxFilter(13)), dtype='float32') > 20
fill, have = np.where(gone[..., None], 0, rgb), (~gone).astype('float32')
for r in (3, 6, 12, 24, 48, 96, 160):
    k = gauss(have, r)
    c = np.stack([gauss(fill[..., i] * have, r) for i in range(3)], -1) / np.maximum(k, 1e-4)[..., None]
    new = (have < .5) & (k > .04)
    fill[new], have[new] = c[new], 1
fill[have < .5] = rgb[~gone].mean(0)
smooth = np.stack([gauss(fill[..., i], 5) for i in range(3)], -1)
soft = blur(gone.astype('float32'), 3)[..., None]
plate = np.where(gone[..., None], smooth, fill) * soft + rgb * (1 - soft) * ~gone[..., None] + fill * (1 - soft) * gone[..., None]
Image.fromarray((np.clip(plate, 0, 1) * 255).astype('uint8')).save(OUT / 'fire.webp', quality=90, method=6)

near = blur(np.asarray(shape.filter(ImageFilter.MaxFilter(9)), dtype='float32') / 255, 4)
flame = step(blur(rgb[..., 1], 3), .30, .56) * (1 - near)
edge = step(np.minimum.reduce([xx, w - 1 - xx, yy, h - 1 - yy]), 2, 46)      # nothing may end at the box's border
flame = blur(flame, 2.5) * edge
glow = blur(flame, 38) * edge
rgb8 = np.stack([flame, np.clip(glow * 1.3, 0, 1), np.zeros_like(flame)], -1)
Image.fromarray((rgb8 * 255).astype('uint8')).save(OUT / 'flames.webp', quality=88, method=6)
for f in ('art', 'knight', 'fire', 'flames'):
    print(f, (OUT / f'{f}.webp').stat().st_size // 1024, 'KB')
