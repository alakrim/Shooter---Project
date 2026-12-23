"""Pack the cellar for the game: python pack.py <plan.json> <surfaces.json> <work> <out dir>

house.bin: [u32 header length][JSON][blocks]. Positions are whole millimetres
from the `from` of their mesh.
A vertex of a wall is i16 xyz + pad, i8 normal + pad, i16 uv (1/1024 of a
tile), u16 light map uv.
"""
import json, os, pickle, struct, sys
import numpy as np
from PIL import Image

plan, surfaces, work, out = sys.argv[1:5]
SURF = json.load(open(surfaces))
SURF['pane'] = dict(size=1)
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
    start = np.round(np.mean([c['v'].mean(0) for c, _ in cs], 0) * [1, 0, 1])
    for c, lm in cs:
        uv = np.stack([c['uv'][:, 0], c['uv'][:, 1]], 1) / SURF[surf]['size']
        uv = uv - np.floor(uv.min(0) + uv.max(0)) // 2
        v_all.append(np.concatenate([i16(c['v'] - start, 1000), np.zeros((len(c['v']), 1), np.int16)], 1))
        n_all.append(np.concatenate([np.round(c['n'] * 127).astype(np.int8), np.zeros((len(c['v']), 1), np.int8)], 1))
        t_all.append(i16(uv, 1024))
        l_all.append(np.clip(np.round(lm * 65535), 0, 65535).astype(np.uint16))
        i_all.append((c['f'] + nv).ravel().astype(np.uint32))
        nv += len(c['v'])
        ni += c['f'].size
        lo, hi = np.minimum(lo, c['v'].min(0)), np.maximum(hi, c['v'].max(0))
    meshes.append(dict(room=room, surf=surf, from_=[int(x) for x in start], first=first, count=ni - first, lo=[round(float(x), 2) for x in lo], hi=[round(float(x), 2) for x in hi]))
# What was written and spilled, cut to the shape of the wall it lies on.
ON = {'plaster', 'blue', 'glaze', 'white', 'brick', 'concrete', 'concrete2', 'paper', 'panel', 'tiles', 'boards', 'square', 'flags', 'stone', 'chalk', 'chalk2', 'trodden', 'timber'}


def clip(poly, k, limit, sign):
    out_ = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        da, db = sign * (limit - a[k]), sign * (limit - b[k])
        if da >= 0:
            out_.append(a)
        if (da > 0) != (db > 0) and da != db:
            out_.append(a + (b - a) * (da / (da - db)))
    return out_


def cut(q):
    v, n, t, l, f = [], [], [], [], []
    for c, lm in zip(shell, light['uv']):
        if c['room'] != q['room'] or c['surf'] not in ON:
            continue
        p = c['v'] - q['at']
        loc = np.stack([p @ q['u'] / q['w'] + 0.5, p @ q['v'] / q['h'] + 0.5, p @ q['n']], 1)
        turned = c['n'] @ q['n']
        tri = loc[c['f']]
        ok = (tri[..., :2].min(1) < 1).all(1) & (tri[..., :2].max(1) > 0).all(1) & (tri[..., 2].min(1) < q['deep']) & (tri[..., 2].max(1) > -q['deep']) & (turned[c['f']].min(1) > 0.3)
        for a in c['f'][ok]:
            poly = [np.concatenate([loc[k], c['v'][k], c['n'][k], lm[k]]) for k in a]
            for k, limit, sign in ((0, 0, -1), (0, 1, 1), (1, 0, -1), (1, 1, 1), (2, -q['deep'], -1), (2, q['deep'], 1)):
                poly = clip(poly, k, limit, sign)
                if len(poly) < 3:
                    break
            if len(poly) < 3:
                continue
            b = len(v)
            for w in poly:
                m = w[6:9] / max(1e-6, np.linalg.norm(w[6:9]))
                v.append(w[3:6] + m * 0.003)
                n.append(m)
                s = 1 - w[0] if q['flip'] else w[0]
                t.append((q['uv'][0] + np.clip(s, 0, 1) * q['uv'][2], q['uv'][1] + (1 - np.clip(w[1], 0, 1)) * q['uv'][3]))
                l.append(w[9:11])
            f += [(b, b + k, b + k + 1) for k in range(1, len(poly) - 1)]
    return v, n, t, l, f


if os.path.exists(work + '/marks.pkl'):
    lie = {}
    for q in pickle.load(open(work + '/marks.pkl', 'rb')):
        got = cut(q)
        if not got[4]:
            print('lies nowhere:', q['room'], q['name'], q['at'].round(2))
            continue
        lie.setdefault((q['room'], 'sheets' if q['sheet'] else 'marks'), []).append(got)
    before = ni
    for (room, surf), cs in sorted(lie.items()):
        first = ni
        lo, hi = np.full(3, 9e9), np.full(3, -9e9)
        start = np.round(np.mean([np.mean(q[0], 0) for q in cs], 0) * [1, 0, 1])
        for v, n, t, l, f in cs:
            v = np.array(v)
            v_all.append(np.concatenate([i16(v - start, 1000), np.zeros((len(v), 1), np.int16)], 1))
            n_all.append(np.concatenate([np.round(np.array(n) * 127).astype(np.int8), np.zeros((len(v), 1), np.int8)], 1))
            t_all.append(i16(np.array(t), 32000))
            l_all.append(np.clip(np.round(np.array(l) * 65535), 0, 65535).astype(np.uint16))
            i_all.append((np.array(f) + nv).ravel().astype(np.uint32))
            nv += len(v)
            ni += len(f) * 3
            lo, hi = np.minimum(lo, v.min(0)), np.maximum(hi, v.max(0))
        meshes.append(dict(room=room, surf=surf, from_=[int(x) for x in start], first=first, count=ni - first, lo=[round(float(x), 2) for x in lo], hi=[round(float(x), 2) for x in hi]))
    print('marks', (ni - before) // 3, 'triangles')
index = np.concatenate(i_all)
index = index.astype(np.uint16) if nv < 65536 else index
head = dict(vertices=nv, indices=ni, wide=nv >= 65536, position=block(np.concatenate(v_all)), normal=block(np.concatenate(n_all)), uv=block(np.concatenate(t_all)), light=block(np.concatenate(l_all)), index=block(index), meshes=meshes)
if light['probes'] is not None:
    # A picture with depth is stored slice by slice: z, y, x.
    p = light['probes'].transpose(1, 0, 2, 3)
    from_ = np.concatenate([p[..., 4:7], np.zeros_like(p[..., :1]), p[..., 7:10], np.zeros_like(p[..., :1])], -1)
    ways = (np.clip(from_ * 0.5 + 0.5, 0, 1) * 255 + 0.5).astype(np.uint8)
    head['probes'] = dict(at=block((np.clip(p[..., :4], 0, 1) * 255 + 0.5).astype(np.uint8)), lamps=block(np.ascontiguousarray(ways[..., :4])), flames=block(np.ascontiguousarray(ways[..., 4:])), size=[p.shape[2], p.shape[1], p.shape[0]], origin=light['origin'], step=light['step'])
for q in meshes:
    q['from'] = q.pop('from_')
j = json.dumps(head, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
os.makedirs(out, exist_ok=True)
open(out + '/house.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(blocks))
print('house', nv, 'vertices', ni // 3, 'triangles', len(meshes), 'meshes', os.path.getsize(out + '/house.bin') // 1024, 'KB')


def shut(light, plan):
    """The night sky finds hairlines between two walls that nobody sees. In a
    room without a hole to the sky nothing may be brighter than the dark is,
    except near a doorway of a room that has one."""
    pos, value = light['position'], light['map'][..., 0]
    x, z, y = pos[..., 0], -pos[..., 1], pos[..., 2]
    most = 0.034 ** 0.25  # DARK in light.py
    open_ = {r['id'] for r in plan['rooms'] if r.get('sky') or r.get('open') or r.get('windows')}
    for r in plan['rooms']:
        if r['id'] in open_:
            continue
        near = np.zeros(value.shape, np.float32)
        for w in plan['ways']:
            if r['id'] in (w['a'], w['b']) and open_ & {w['a'], w['b']}:
                near = np.maximum(near, np.clip((7 - np.hypot(x - w['x'], z - w['z'])) / 4, 0, 1))
        inside = light['cover'] & (x > r['x0'] - 0.35) & (x < r['x1'] + 0.35) & (z > r['z0'] - 0.35) & (z < r['z1'] + 0.35) & (y < r['h'] + 0.6)
        for o in plan['rooms']:
            if o['id'] in open_:
                inside &= ~((x > o['x0']) & (x < o['x1']) & (z > o['z0']) & (z < o['z1']))
        value[inside] = np.minimum(value[inside], most + (1 - most) * near[inside])


if light['map'] is not None:
    shut(light, json.load(open(plan)))
    m = (np.clip(light['map'], 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(m, 'RGBA').save(out + '/light.webp', lossless=True, exact=True, method=4)
    print('light', m.shape, os.path.getsize(out + '/light.webp') // 1024, 'KB')
