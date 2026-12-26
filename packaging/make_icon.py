"""Builds packaging/app.ico: the painted burning gate (fire-gate.webp) on the app's dark ground."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
N = 512
# the gate, cut to its flames and set in the middle with a little room around it
fire = Image.open(HERE / 'fire-gate.webp').convert('RGBA')
fire = fire.crop(fire.getchannel('A').point(lambda v: 255 * (v > 60)).getbbox())
fire.thumbnail((N * .84, N * .84), Image.LANCZOS)
gate = Image.new('RGBA', (N, N))
gate.paste(fire, ((N - fire.width) // 2, (N - fire.height) // 2))
img = Image.new('RGBA', (N, N), (20, 9, 6, 255))
img.alpha_composite(gate.filter(ImageFilter.GaussianBlur(N * .06)))        # its own light on the ground
img.alpha_composite(gate)
# rounded corners
mask = Image.new('L', (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, N - 1, N - 1), radius=N * .22, fill=255)
img.putalpha(mask)
img.save(HERE / 'app.png')
img.save(HERE / 'app.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('icon written')
