"""python packhands.py <work> <out>: what you see of yourself, for the game.

hands.bin: [u32 header length][JSON header][blocks], hands.webp, hands-n.jpg.
"""
import json, os, pickle, struct, sys
import numpy as np
from PIL import Image

work, out = sys.argv[1], sys.argv[2]
parts = pickle.load(open(work + '/hands.pkl', 'rb'))
SPAN = 0.6 / 32767
blocks, at = [], 0


def block(a):
    global at
    b = a.tobytes()
    b += b'\0' * (-len(b) % 4)
    blocks.append(b)
    at += len(b)
    return [at - len(b), int(a.size)]


groups, pos, nrm, uvs, index = {}, [], [], [], []
nv = nf = 0
for p in parts:
    f, uv = p['f'], p['uv']
    corner = np.concatenate([f.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 65535)], 1).astype(np.int64)
    u, back = np.unique(corner, axis=0, return_inverse=True)
    back = back.ravel()
    v, n = p['v'][u[:, 0]], p['n'][u[:, 0]]
    q = np.round(v / SPAN)
    assert np.abs(q).max() < 32767, p['name']
    pos.append(np.concatenate([q, np.zeros((len(q), 1))], 1).astype(np.int16))
    nrm.append(np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype(np.int8))
    uvs.append(np.stack([u[:, 1], 65535 - u[:, 2]], 1).astype(np.uint16))
    index.append((back + nv).astype(np.uint16))
    groups[p['name']] = [nf, len(back)]
    nv += len(u)
    nf += len(back)
assert nv < 65536
head = dict(vertices=nv, unit=SPAN, parts=groups, position=block(np.concatenate(pos)), normal=block(np.concatenate(nrm)), uv=block(np.concatenate(uvs)), index=block(np.concatenate(index)))
j = json.dumps(head, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
open(out + '/hands.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(blocks))
Image.open(work + '/hands-colour.png').convert('RGB').save(out + '/hands.webp', quality=86, method=6)
Image.open(work + '/hands-normal.png').convert('RGB').save(out + '/hands-n.jpg', quality=88, subsampling=0, optimize=True)
print('hands', nv, 'vertices', nf // 3, 'triangles', groups, [os.path.getsize(out + '/' + k) // 1024 for k in ('hands.bin', 'hands.webp', 'hands-n.jpg')], 'KB')
