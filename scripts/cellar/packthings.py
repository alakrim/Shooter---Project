"""Pack the furniture: python packthings.py <surfaces.json> <poly haven models> <work> <out dir>

things.bin: [u32 header length][JSON][blocks]; things.webp and things-n.jpg
hold the pictures of all borrowed models side by side.
A vertex is i16 xyz (times `unit`) + pad, i8 normal + pad, i16 uv, u8 tint
(128 is one).
"""
import glob, json, os, pickle, struct, sys
import numpy as np
from PIL import Image

surfaces, haven, work, out = sys.argv[1:5]
SURF = json.load(open(surfaces))
T = pickle.load(open(work + '/things.pkl', 'rb'))
W = 2048

# --- the sheet of pictures -------------------------------------------------------
tiles = sorted(T['tiles'].items(), key=lambda t: (-t[1], t[0]))
spot = {}
x = y = 0
free = []  # squares left over, as (size, x, y)
rows = 0


def slot(size):
    """Powers of two fill a sheet without gaps."""
    global rows
    fit = sorted((f for f in free if f[0] >= size), key=lambda f: (f[0], f[2], f[1]))
    if not fit:
        for i in range(0, W, 512):
            free.append((512, i, rows))
        rows += 512
        return slot(size)
    s, a, b = fit[0]
    free.remove(fit[0])
    while s > size:
        s //= 2
        free.extend([(s, a + s, b), (s, a, b + s), (s, a + s, b + s)])
    return a, b


for name, size in tiles:
    spot[name] = (*slot(size), size)
H = rows
col, nor = np.zeros((H, W, 3), np.float32), np.zeros((H, W, 3), np.float32)
nor[...] = (0.5, 0.5, 0.8)
for name, (a, b, s) in spot.items():
    f = glob.glob(f'{haven}/*/textures/{name}')[0]
    load = lambda p: np.asarray(Image.open(p).convert('RGB').resize((s, s), Image.LANCZOS), np.float32) / 255
    c = load(f) ** 2.2
    arm = f.replace('_diff_', '_arm_')
    if os.path.exists(arm):
        arm = load(arm)
        c *= (0.35 + 0.65 * arm[..., :1]) * (1 - 0.55 * arm[..., 2:3])
        r = arm[..., 1]
    else:
        g = glob.glob(os.path.dirname(f) + '/' + name.split('_diff_')[0] + '_rough*')
        r = load(g[0])[..., 0] if g else np.full((s, s), 0.6, np.float32)
    n = load(f.replace('_diff_', '_nor_gl_'))
    col[b:b + s, a:a + s] = np.clip(c, 0, 1) ** (1 / 2.2)
    nor[b:b + s, a:a + s] = np.stack([n[..., 0], n[..., 1], r], -1)
u8 = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
u8(col).save(out + '/things.webp', quality=84, method=6)
u8(nor).save(out + '/things-n.jpg', quality=86, subsampling=0)
print('sheet', W, 'x', H, os.path.getsize(out + '/things.webp') // 1024, os.path.getsize(out + '/things-n.jpg') // 1024, 'KB')

# --- the shapes --------------------------------------------------------------------
blocks, offset, kinds = [], 0, {}
nv = nf = 0
pos, nrm, uvs, tint, index = [], [], [], [], []
for kind, parts in T['mesh'].items():
    top = max(abs(p['v']).max() for p in parts)
    unit = top / 32000
    group = {}
    for p in parts:
        surf = p['surf']
        uv = p['uv']
        if surf[0] == '@':
            a, b, s = spot[surf[1:]]
            q = uv - np.floor(uv)
            q = np.where((uv > 1.0001) | (uv < -0.0001), q, uv)
            uv = (np.stack([a + 1 + q[:, 0] * (s - 2), b + 1 + q[:, 1] * (s - 2)], 1) / [W, H]) * 32000
            surf = 'sheet'
        elif surf in ('glass', 'plain', 'x'):
            uv = uv * 0
        else:
            surf = SURF[surf].get('use', surf)
            uv = uv / SURF[surf]['size']
            uv = (uv - np.round(uv.mean(0))) * 1024
        assert abs(uv).max() < 32767, (kind, surf, abs(uv).max())
        group.setdefault((surf, bool(p['thin'])), []).append((p, uv))
    kinds[kind] = dict(unit=unit, lo=[round(float(v), 3) for v in np.min([p['v'].min(0) for p in parts], 0)], hi=[round(float(v), 3) for v in np.max([p['v'].max(0) for p in parts], 0)], parts=[])
    for (surf, thin), ps in group.items():
        first = nf
        for p, uv in ps:
            n = len(p['v'])
            pos.append(np.concatenate([np.round(p['v'] / unit), np.zeros((n, 1))], 1).astype(np.int16))
            nrm.append(np.concatenate([np.round(np.clip(p['n'], -1, 1) * 127), np.zeros((n, 1))], 1).astype(np.int8))
            uvs.append(np.round(uv).astype(np.int16))
            tint.append(np.concatenate([np.clip(np.round(p['c'] * 128), 0, 255), np.full((n, 1), 255)], 1).astype(np.uint8))
            index.append((p['f'] + nv).ravel())
            nv += n
            nf += p['f'].size
        kinds[kind]['parts'].append(dict(surf=surf, thin=thin, first=first, count=nf - first))


def block(a):
    global offset
    b = a.tobytes()
    b += b'\0' * (-len(b) % 4)
    blocks.append(b)
    at = offset
    offset += len(b)
    return at


idx = np.concatenate(index)
head = dict(vertices=nv, indices=nf, position=block(np.concatenate(pos)), normal=block(np.concatenate(nrm)), uv=block(np.concatenate(uvs)), tint=block(np.concatenate(tint)), index=block(idx.astype(np.uint32)), kinds=kinds, place=T['place'])
j = json.dumps(head, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
open(out + '/things.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(blocks))
print('things', nv, 'vertices', nf // 3, 'triangles', os.path.getsize(out + '/things.bin') // 1024, 'KB')
