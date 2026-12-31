"""The upper edge of the closing picture: 24 rows of dots that thicken downwards, by the same 8 by 8 pattern the landscape is drawn with. uv run --with pillow scripts/edge.py"""
from PIL import Image
B = [[0]]
for _ in range(3): B = [[4 * v for v in r] + [4 * v + 2 for v in r] for r in B] + [[4 * v + 3 for v in r] + [4 * v + 1 for v in r] for r in B]
im = Image.new("LA", (8, 24))
for y in range(24):
    for x in range(8): im.putpixel((x, y), (0, 255 if (y + 0.5) / 24 * 64 > B[y % 8][x] else 0))
im.save("public/assets/land/edge.png", optimize=True)
