"""MakeHuman's CC0 base body: morph targets, joints and skin weights.

The data ships inside the `anny` wheel on PyPI (anny/data/mpfb2, CC0 1.0).
Point ASHLINE_MPFB at that folder. Blender space: Z up, facing -Y, metres.
"""
import gzip, json, os
import numpy as np

DATA = os.environ['ASHLINE_MPFB']
MACRO = os.path.join(DATA, 'targets', 'macrodetails')

# Runtime skeleton. The order is the bone index in the exported mesh.
BONES = [
    ('pelvis', None, ['pelvis', 'Root']),
    ('spine', 'pelvis', ['spine_01', 'spine_02']),
    ('chest', 'spine', ['spine_03']),
    ('neck', 'chest', ['neck_01']),
    ('head', 'neck', ['head']),
    ('clavicleL', 'chest', ['clavicle_l']),
    ('armL', 'clavicleL', ['upperarm_l']),
    ('foreL', 'armL', ['lowerarm_l']),
    ('handL', 'foreL', ['hand_l']),
    ('clavicleR', 'chest', ['clavicle_r']),
    ('armR', 'clavicleR', ['upperarm_r']),
    ('foreR', 'armR', ['lowerarm_r']),
    ('handR', 'foreR', ['hand_r']),
    ('thighL', 'pelvis', ['thigh_l']),
    ('calfL', 'thighL', ['calf_l']),
    ('footL', 'calfL', ['foot_l']),
    ('toeL', 'footL', ['ball_l']),
    ('thighR', 'pelvis', ['thigh_r']),
    ('calfR', 'thighR', ['calf_r']),
    ('footR', 'calfR', ['foot_r']),
    ('toeR', 'footR', ['ball_r']),
    ('pack', 'chest', []),
]
INDEX = {name: i for i, (name, _, _) in enumerate(BONES)}
_owner = {src: i for i, (_, _, srcs) in enumerate(BONES) for src in srcs}
for side in 'lr':
    for finger in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        for k in '123':
            _owner[f'{finger}_0{k}_{side}'] = INDEX['hand' + side.upper()]


def read_obj():
    v, faces, groups, group = [], [], {}, None
    for line in open(os.path.join(DATA, '3dobjs', 'base.obj')):
        p = line.split()
        if not p:
            continue
        if p[0] == 'v':
            v.append([float(c) for c in p[1:4]])
        elif p[0] == 'g':
            group = p[1]
        elif p[0] == 'f':
            groups.setdefault(group, []).append(len(faces))
            faces.append([int(c.split('/')[0]) - 1 for c in p[1:]])
    return np.array(v), faces, groups


def target(path):
    out = {}
    with gzip.open(path, 'rt') as f:
        for line in f:
            p = line.split()
            if len(p) == 4 and p[0] != '#':
                out[int(p[0])] = [float(c) for c in p[1:]]
    return np.array(list(out), dtype=int), np.array(list(out.values())).reshape(-1, 3)


def find(folder, name):
    p = os.path.join(DATA, 'targets', folder, name + '.target.gz')
    return p if os.path.exists(p) else None


def body(shape):
    """shape: list of (folder, target, weight). Returns verts, faces, groups."""
    v, faces, groups = read_obj()
    for folder, name, weight in shape:
        path = find(folder, name)
        assert path, folder + '/' + name
        idx, delta = target(path)
        v[idx] += delta * weight
    # Decimetres, Y up, facing +Z -> metres, Z up, facing -Y.
    v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1) * 0.1
    ground = min(v[i][2] for f in groups['body'] for i in faces[f])
    v[:, 2] -= ground
    return v, faces, groups


def rig(v, faces, groups):
    """Joint heads and tails from the game rig, keyed by source name."""
    data = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'rig.game_engine.json')))
    bones = data.get('bones', data)

    def at(end):
        if end['strategy'] == 'MEAN':
            return v[end['vertex_indices']].mean(0)
        cube = groups[end['cube_name']]
        return v[np.unique([i for f in cube for i in faces[f]])].mean(0)

    return {k: (at(b['head']), at(b['tail']), b['parent']) for k, b in bones.items()}


def weights(n):
    data = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'weights.game_engine.json')))['weights']
    full = {k: np.zeros(n) for k in data}
    for name, pairs in data.items():
        for i, w in pairs:
            full[name][i] = w
    merged = np.zeros((n, len(BONES)))
    for name, w in full.items():
        merged[:, _owner[name]] += w
    merged /= np.maximum(merged.sum(1, keepdims=True), 1e-6)
    return merged, full


def bend(v, full, joints, name, axis, angle, children):
    """Rotate one joint and everything below it with linear blend weights."""
    head = joints[name][0]
    w = np.clip(sum(full[c] for c in [name] + children), 0, 1)[:, None]
    axis = np.asarray(axis, float)
    axis /= np.linalg.norm(axis)
    p = v - head
    c, s = np.cos(angle), np.sin(angle)
    r = p * c + np.cross(axis, p) * s + np.outer(p @ axis, axis) * (1 - c)
    out = v + (r + head - v) * w
    moved = dict(joints)
    for k in [name] + children:
        a, b, parent = moved[k]
        def turn(q):
            q = q - head
            return q * c + np.cross(axis, q) * s + axis * (q @ axis) * (1 - c) + head
        moved[k] = (a if k == name else turn(a), turn(b), parent)
    return out, moved
