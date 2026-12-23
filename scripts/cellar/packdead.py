"""Pack the dead: python packdead.py <work folder> <motion.pkl> <out folder> [name kind…]

With a name, only these kinds go into <name>.bin: the comrade has a file of his own.

Writes dead.bin (bodies and their motion) and two pictures a body. Layout: u32
length of the header, JSON, raw blocks. A vertex is i16 xyz in units of
1/16384 of 2.4 m + u16 eye flag, i8 normal, u16 uv, four u8 bones, four u8
weights. The last run of triangles of a body is a thin copy for shadows.
Blender (x, y, z) becomes (-x, z, y): facing -Z, right hand at +x.
"""
import json, os, pickle, struct, sys
import numpy as np
import bpy
from mathutils.kdtree import KDTree
from PIL import Image, ImageFilter

work, motion, out = sys.argv[1:4]
NAME = sys.argv[4] if len(sys.argv) > 4 else 'dead'
KINDS = ['patient', 'volunteer', 'orderly', 'runner', 'dodger', 'crawler', 'stoker', 'matron'] if NAME == 'dead' else sys.argv[5:]
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw'] + [n + s for s in 'LR' for n in ('clavicle', 'arm', 'fore', 'hand', 'grip', 'thigh', 'calf', 'foot', 'toe')]
from importlib.util import spec_from_file_location, module_from_spec
# The order the builder used.
order = None
for line in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'flesh.py')):
    if line.startswith('BONES ='):
        order = eval(line.split('=', 1)[1])
BONES = order
PIECE = {'head': ['head', 'jaw'], 'armL': ['foreL', 'handL', 'gripL'], 'armR': ['foreR', 'handR', 'gripR'], 'legL': ['calfL', 'footL', 'toeL'], 'legR': ['calfR', 'footR', 'toeR']}
SPAN = 2.4 / 16384
game = lambda v: np.stack([-v[..., 0], v[..., 2], v[..., 1]], -1)
blocks, offset = [], 0


def block(a):
    global offset
    b = a.tobytes()
    b += b'\0' * (-len(b) % 4)
    blocks.append(b)
    at = offset
    offset += len(b)
    return at


def thin(v, f, n):
    """The same body with few triangles."""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('m')
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(ob)
    w = ob.modifiers.new('w', 'WELD')
    w.merge_threshold = 0.004
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = min(1, n / len(f))
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    e.calc_loop_triangles()
    return np.array([q.co[:] for q in e.vertices]), np.array([t.vertices[:] for t in e.loop_triangles])


def four(w):
    top = np.argsort(-w, axis=1)[:, :4]
    k = np.take_along_axis(w, top, 1)
    k = k / np.maximum(1e-9, k.sum(1, keepdims=True))
    q = np.floor(k * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    return top.astype(np.uint8), q.astype(np.uint8)


pos, nrm, uvs, si, sw, index = [], [], [], [], [], []
kinds, nv, nf = {}, 0, 0
for kind in KINDS:
    D = pickle.load(open(f'{work}/{kind}.pkl', 'rb'))
    v, n, uv, w, eye, f = [], [], [], [], [], []
    base = 0
    for p in D['parts']:
        # A vertex for every corner that has its own place on the sheet.
        key = np.concatenate([p['f'].reshape(-1, 1), np.round(p['uv'].reshape(-1, 2) * 16384).astype(int)], 1)
        u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        i = u[:, 0]
        v.append(p['v'][i]); n.append(p['n'][i]); w.append(p['w'][i]); eye.append(p['eye'][i])
        uv.append(p['uv'].reshape(-1, 2)[first])
        f.append(inv.reshape(-1, 3) + base)
        base += len(u)
    v, n, w, eye, uv, f = (np.concatenate(q) for q in (v, n, w, eye, uv, f))
    w = np.asarray(w, float)
    # Triangles in order of the piece they would fly off with.
    piece = np.zeros(len(f), int)
    for k, names in enumerate(PIECE.values()):
        piece[w[:, [BONES.index(q) for q in names]].sum(1)[f].mean(1) > 0.5] = k + 1
    f = f[np.argsort(piece, kind='stable')]
    piece = np.sort(piece)
    lv, lf = thin(v, f, 1100)
    t = KDTree(len(v))
    for i, q in enumerate(v):
        t.insert(q, i)
    t.balance()
    at = [t.find(q)[1] for q in lv]
    V = np.concatenate([v, lv]); W = np.concatenate([w, w[at]])
    a, b = four(W)
    m = len(V)
    q = np.round(game(V) / SPAN)
    assert np.abs(q).max() < 32767, kind
    pos.append(np.concatenate([q, np.concatenate([eye, np.zeros(len(lv))])[:, None] * 32767], 1).astype(np.int16))
    nn = game(np.concatenate([n, n[at]]))
    nn /= np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True))
    nrm.append(np.concatenate([np.round(nn * 127), np.zeros((m, 1))], 1).astype(np.int8))
    U = np.concatenate([uv, np.zeros((len(lv), 2))])
    uvs.append(np.round(np.clip(np.stack([U[:, 0], 1 - U[:, 1]], 1), 0, 1) * 65535).astype(np.uint16))
    si.append(a); sw.append(b)
    index.append((f + nv).ravel()); index.append((lf + len(v) + nv).ravel())
    J = {k: game(np.asarray(q)) for k, q in D['joints'].items()}
    E = {k: game(np.asarray(q)) for k, q in D['ends'].items()}
    # Which way the back of a hand looks.
    back = {}
    for s in 'LR':
        hand = v[w[:, [BONES.index('hand' + s), BONES.index('grip' + s)]].sum(1) > 0.8]
        g = game(hand)
        _, _, vt = np.linalg.svd(g - g.mean(0), full_matrices=False)
        k = vt[2]
        tip = E['grip' + s] - J['hand' + s]
        along = J['grip' + s] - J['hand' + s]
        curl = tip - along * (tip @ along) / (along @ along)
        back[s] = (k * -np.sign(k @ curl)).round(4).tolist()
    r = lambda q: np.asarray(q).round(4).tolist()
    span = lambda k: [int(nf + 3 * np.nonzero(piece == k)[0][0]), int(3 * (piece == k).sum())] if (piece == k).any() else [nf, 0]
    kinds[kind] = dict(first=nf, count=3 * len(f), low=[nf + 3 * len(f), 3 * len(lf)], pieces={q: span(k + 1) for k, q in enumerate(PIECE)}, rest=[r(J[b]) for b in BONES], ends={k: r(q) for k, q in E.items()}, back=back, eyes={k: r(game(np.asarray(q))) for k, q in D['eyes'].items()}, mouth=r(game(np.asarray(D['mouth']))))
    nf += 3 * (len(f) + len(lf))
    nv += m
    print(kind, len(v), 'vertices', len(f), 'triangles', len(lv), len(lf), 'shadow', {q: k['pieces'] if 0 else kinds[kind]['pieces'][q][1] // 3 for q in PIECE for k in [kinds[kind]]}, 'back', back)
    # Pictures. Hairline gaps between patches are not holes in the cloth.
    c = Image.open(f'{work}/{kind}-colour.png')
    alpha = c.split()[3].filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))
    c = c.convert('RGB')
    c.putalpha(alpha)
    c.save(f'{out}/{NAME}-{kind}.webp', quality=80, method=6, exact=True)
    Image.open(f'{work}/{kind}-normal.png').convert('RGB').save(f'{out}/{NAME}-{kind}-n.jpg', quality=84, subsampling=0, optimize=True)
assert nv < 65536
M = pickle.load(open(motion, 'rb'))
clips = {}
for k, c in M['clips'].items():
    q = c['q'].reshape(-1, 4)
    clips[k] = dict(n=int(c['n']), speed=round(float(c['speed']), 4), hips=block(np.round(c['hips'] * 8192).clip(-32767, 32767).astype(np.int16)), turns=block(np.round(q * 32767).astype(np.int16)))
head = dict(vertices=nv, indices=nf, unit=SPAN, bones=BONES, position=block(np.concatenate(pos)), normal=block(np.concatenate(nrm)), uv=block(np.concatenate(uvs)), joints=block(np.concatenate(si)), weights=block(np.concatenate(sw)), index=block(np.concatenate(index).astype(np.uint16)), kinds=kinds, hz=M['hz'], tracks=M['bones'], dirs={k: d.round(4).tolist() for k, d in M['dirs'].items()}, clips=clips)
j = json.dumps(head, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
open(f'{out}/{NAME}.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(blocks))
print(NAME, nv, 'vertices', nf // 3, 'triangles', os.path.getsize(f'{out}/{NAME}.bin') // 1024, 'KB')
