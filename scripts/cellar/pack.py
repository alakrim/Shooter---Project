"""Pack the cellar for the game: python pack.py <plan.json> <surfaces.json> <work> <out dir>

house.bin: [u32 header length][JSON][blocks]. Positions are whole millimetres.
A vertex of a wall is i16 xyz + pad, i8 normal + pad, i16 uv (1/1024 of a
tile), u16 light map uv.
"""
import json, os, pickle, struct, sys
import numpy as np
from PIL import Image

plan, surfaces, work, out = sys.argv[1:5]
SURF = json.load(open(surfaces))
shell = pickle.load(open(work + '/shell.pkl', 'rb'))
light = pickle.load(open(work + '/light.pkl', 'rb'))
blocks, meshes = [], []
offset = 0


def block(a):
    global offset
    b = a.tobytes()
    b += b'\0' * (-len(b) % 4)
    blocks.append(b)
    at = offset
    offset += len(b)
    return at


def i16(v, k=1.0):
    q = np.round(np.asarray(v) * k)
    assert abs(q).max(initial=0) <= 32767, abs(q).max()
    return q.astype(np.int16)


groups = {}
for c, uv in zip(shell, light['uv']):
    surf = SURF[c['surf']].get('use', c['surf'])
    groups.setdefault((c['room'], surf), []).append((c, uv))
v_all, n_all, t_all, l_all, i_all = [], [], [], [], []
nv = ni = 0
for (room, surf), cs in sorted(groups.items()):
    first = ni
    lo, hi = np.full(3, 9e9), np.full(3, -9e9)
    for c, lm in cs:
        uv = np.stack([c['uv'][:, 0], c['uv'][:, 1]], 1) / SURF[surf]['size']
        uv = uv - np.floor(uv.min(0) + uv.max(0)) // 2
        v_all.append(np.concatenate([i16(c['v'], 1000), np.zeros((len(c['v']), 1), np.int16)], 1))
        n_all.append(np.concatenate([np.round(c['n'] * 127).astype(np.int8), np.zeros((len(c['v']), 1), np.int8)], 1))
        t_all.append(i16(uv, 1024))
        l_all.append(np.clip(np.round(lm * 65535), 0, 65535).astype(np.uint16))
        i_all.append((c['f'] + nv).ravel().astype(np.uint32))
        nv += len(c['v'])
        ni += c['f'].size
        lo, hi = np.minimum(lo, c['v'].min(0)), np.maximum(hi, c['v'].max(0))
    meshes.append(dict(room=room, surf=surf, first=first, count=ni - first, lo=[round(float(x), 2) for x in lo], hi=[round(float(x), 2) for x in hi]))
index = np.concatenate(i_all)
index = index.astype(np.uint16) if nv < 65536 else index
head = dict(vertices=nv, indices=ni, wide=nv >= 65536, position=block(np.concatenate(v_all)), normal=block(np.concatenate(n_all)), uv=block(np.concatenate(t_all)), light=block(np.concatenate(l_all)), index=block(index), meshes=meshes)
if light['probes'] is not None:
    # A picture with depth is stored slice by slice: z, y, x.
    p = light['probes'].transpose(1, 0, 2, 3)
    from_ = np.concatenate([p[..., 4:7], np.zeros_like(p[..., :1]), p[..., 7:10], np.zeros_like(p[..., :1])], -1)
    ways = (np.clip(from_ * 0.5 + 0.5, 0, 1) * 255 + 0.5).astype(np.uint8)
    head['probes'] = dict(at=block((np.clip(p[..., :4], 0, 1) * 255 + 0.5).astype(np.uint8)), lamps=block(np.ascontiguousarray(ways[..., :4])), flames=block(np.ascontiguousarray(ways[..., 4:])), size=[p.shape[2], p.shape[1], p.shape[0]], origin=light['origin'], step=light['step'])
j = json.dumps(head, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
os.makedirs(out, exist_ok=True)
open(out + '/house.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(blocks))
print('house', nv, 'vertices', ni // 3, 'triangles', len(meshes), 'meshes', os.path.getsize(out + '/house.bin') // 1024, 'KB')
if light['map'] is not None:
    m = (np.clip(light['map'], 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(m, 'RGBA').save(out + '/light.webp', lossless=True, exact=True, method=4)
    print('light', m.shape, os.path.getsize(out + '/light.webp') // 1024, 'KB')
