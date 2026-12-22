"""Pack CC0 Poly Haven scans into two texture-array strips.

    python ground.py <download folder> <out dir>

ground.webp    linear-space detail albedo, 512 px a layer
ground-n.webp  R, G = normal XY, B = height, equalised per layer
"""
import json, os, sys, urllib.request
import numpy as np
from PIL import Image

LAYERS = ['brown_mud_03', 'brown_mud_rocks_01', 'rough_wood', 'hessian_380', 'rock_boulder_dry', 'bark_brown_02']
src, out = sys.argv[1], sys.argv[2]
os.makedirs(src, exist_ok=True)
N = 512


def fetch(name, kind):
    path = f'{src}/{name}-{kind}.jpg'
    if not os.path.exists(path):
        head = {'User-Agent': 'texture-pack/1.0'}
        info = json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/files/{name}', headers=head)))
        entry = info.get(kind) or info.get(kind.lower()) or info.get({'Diffuse': 'Color'}.get(kind, kind))
        url = entry['1k']['jpg']['url']
        open(path, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers=head)).read())
    return Image.open(path)


albedo, normal = [], []
for name in LAYERS:
    c = np.asarray(fetch(name, 'Diffuse').convert('RGB').resize((N, N), Image.LANCZOS), float) / 255
    n = np.asarray(fetch(name, 'nor_gl').convert('RGB').resize((N, N), Image.LANCZOS), float)
    h = np.asarray(fetch(name, 'Displacement').convert('L').resize((N, N), Image.LANCZOS), float)
    lo, hi = np.percentile(h, [1, 99])
    h = np.clip((h - lo) / max(1, hi - lo), 0, 1) * 255
    # Flatten slow drift in brightness so the repeat does not show.
    lum = c.mean(-1)
    f = np.fft.fft2(lum)
    y, x = np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N), indexing='ij')
    slow = np.fft.ifft2(f * np.exp(-((x**2 + y**2) * (N / 2.2) ** 2))).real
    c = np.clip(c * (lum.mean() / np.maximum(slow, 0.02))[..., None], 0, 1)
    print(name, 'mean', np.round((c ** 2.2).mean((0, 1)), 3))
    albedo.append(np.round(c * 255).astype(np.uint8))
    normal.append(np.round(np.stack([n[..., 0], n[..., 1], h], -1)).astype(np.uint8))
Image.fromarray(np.concatenate(albedo)).save(f'{out}/ground.webp', quality=80, method=6)
Image.fromarray(np.concatenate(normal)).save(f'{out}/ground-n.webp', quality=84, method=6)
