"""Draws the app icons with Pillow. Run: npm run gen:icons"""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
S = 4  # draw big, then shrink for smooth edges


def draw(size, pad=0.0, rounded=True, flat=False):
    n = size * S
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if flat:
        d.rectangle((0, 0, n, n), fill='#2c1633')
    elif rounded:
        d.rounded_rectangle((0, 0, n - 1, n - 1), radius=int(n * 0.237), fill='#2c1633')
    else:
        d.rectangle((0, 0, n, n), fill='#2c1633')
    k = (1 - 2 * pad) * n / 76
    o = pad * n

    def ell(cx, cy, rx, ry, c):
        d.ellipse((o + (cx - rx) * k, o + (cy - ry) * k, o + (cx + rx) * k, o + (cy + ry) * k), fill=c)

    ell(38, 58, 22, 8, '#c75a41')
    ell(38, 45, 17, 7, '#d8a240')
    ell(38, 33, 12, 6, '#5b82ab')
    d.polygon([(o + x * k, o + y * k) for x, y in [(38, 19), (44, 24), (38, 29), (32, 24)]], fill='#43d9d2')
    return img.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
draw(192).save(os.path.join(OUT, 'icon-192.png'))
draw(512).save(os.path.join(OUT, 'icon-512.png'))
draw(512, pad=0.14, flat=True).save(os.path.join(OUT, 'maskable-512.png'))
draw(180, rounded=False).convert('RGB').save(os.path.join(OUT, 'apple-touch-icon.png'))

# monochrome badge for the Android status bar
b = Image.new('RGBA', (96, 96), (0, 0, 0, 0))
bd = ImageDraw.Draw(b)
for cx, cy, rx, ry in [(48, 72, 30, 11), (48, 52, 23, 10), (48, 34, 16, 8)]:
    bd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill='white')
b.save(os.path.join(OUT, 'badge.png'))
print('icons written to', os.path.normpath(OUT))
