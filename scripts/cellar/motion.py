"""How the dead move: python motion.py <mocap folder> <out.json> [look clip]

Source: mocap.cs.cmu.edu (free for all uses) as GLB skeletons from the
codepawl/cmu-mocap-glb set. Every joint becomes a rotation in the space of the
whole body (Y up, facing -Z, x to the right) relative to standing with the
arms out, 30 times a second.
"""
import json, os, struct, sys
import numpy as np

HZ = 30
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clavicleL', 'armL', 'foreL', 'handL', 'clavicleR', 'armR', 'foreR', 'handR', 'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR']
SOURCE = dict(pelvis='root', spine='lowerback', chest='thorax', neck='lowerneck', head='head')
for s in 'LR':
    SOURCE.update({k + s: s.lower() + v for k, v in dict(clavicle='clavicle', arm='humerus', fore='radius', hand='hand', thigh='femur', calf='tibia', foot='foot', toe='toes').items()})
# name: clip, seconds from, to (None: find the best loop), mirror
CLIPS = {
    'shuffle': ('104_41', 'loop', (3.0, 6.0)),
    'lurch': ('120_22', 'loop', (2.5, 7.5)),
    'drag': ('105_25', 'loop', (3.0, 5.5)),
    'hurt': ('105_26', 'loop', (2.5, 5.0)),
    'mummy': ('105_05', 'loop', (2.5, 5.2)),
    'glide': ('104_03', 'loop', (2.0, 5.0)),
    'heavy': ('17_08', 'loop', (2.0, 4.5)),
    'sneak': ('139_31', 'loop', (1.5, 4.0)),
    'stalk': ('137_12', 'loop', (1.6, 4.0)),
    'run': ('09_01', 'loop', (0.5, 1.5)),
    'sprint': ('127_03', 'loop', (0.5, 1.5)),
    'jog': ('35_24', 'loop', (0.5, 1.5)),
    'up': ('140_09', 'cut', (0.5, 5.0, 6)),
    'push': ('140_01', 'cut', (1.9, 5.2, 6.4)),
}
# And how the one who is still alive walks.
if os.environ.get('ASHLINE_ALIVE'):
    CLIPS = {
        'walk': ('07_01', 'loop', (0.8, 1.5)),
        'jog': ('35_24', 'loop', (0.5, 1.5)),
        'run': ('09_01', 'loop', (0.5, 1.5)),
    }


def load(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    blob = b[28 + n:]

    def acc(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        return np.frombuffer(blob, '<f4', a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], k).astype(float)

    an = j['animations'][0]
    parent = {c: i for i, x in enumerate(j['nodes']) for c in x.get('children') or []}
    t = max((acc(s['input'])[:, 0] for s in an['samplers']), key=len)
    T = np.arange(t[0], t[-1], 1 / HZ)
    rot = {i: np.tile(x.get('rotation', [0, 0, 0, 1]), (len(T), 1)).astype(float) for i, x in enumerate(j['nodes'])}
    pos = {i: np.tile(x.get('translation', [0, 0, 0]), (len(T), 1)).astype(float) for i, x in enumerate(j['nodes'])}
    rest = {i: np.array(x.get('translation', [0, 0, 0]), float) for i, x in enumerate(j['nodes'])}
    for c in an['channels']:
        s = an['samplers'][c['sampler']]
        ti, val = acc(s['input'])[:, 0], acc(s['output'])
        if val.shape[1] == 4:
            for i in range(1, len(val)):
                if val[i] @ val[i - 1] < 0:
                    val[i] = -val[i]
        full = np.stack([np.interp(T, ti, val[:, k]) for k in range(val.shape[1])], 1)
        (rot if c['target']['path'] == 'rotation' else pos)[c['target']['node']] = full

    def mat(q):
        q = q / np.linalg.norm(q, axis=1, keepdims=True)
        x, y, z, w = q.T
        return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3)

    R, P = {}, {}
    for i in range(len(j['nodes'])):
        r = mat(rot[i])
        q = parent.get(i)
        R[i] = r if q is None else R[q] @ r
        P[i] = pos[i] if q is None else P[q] + np.einsum('nij,nj->ni', R[q], pos[i])
    ids = {x['name']: i for i, x in enumerate(j['nodes'])}
    return T, {k: P[v] for k, v in ids.items()}, {k: R[v] for k, v in ids.items()}, {k: rest[v] for k, v in ids.items()}


FLIP = np.diag([-1.0, 1, -1])  # facing +Z to facing -Z


def quats(R):
    """Rotation matrices to x y z w, without jumps."""
    out = np.zeros((len(R), 4))
    for i, m in enumerate(R):
        t = np.trace(m)
        if t > 0:
            s = np.sqrt(t + 1) * 2
            q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
        else:
            k = int(np.argmax(np.diag(m)))
            a, b = (k + 1) % 3, (k + 2) % 3
            s = np.sqrt(max(1e-12, 1 + m[k, k] - m[a, a] - m[b, b])) * 2
            q = [0, 0, 0, (m[b, a] - m[a, b]) / s]
            q[k], q[a], q[b] = s / 4, (m[a, k] + m[k, a]) / s, (m[b, k] + m[k, b]) / s
        out[i] = q
        if i and out[i] @ out[i - 1] < 0:
            out[i] = -out[i]
    return out / np.linalg.norm(out, axis=1, keepdims=True)


def smooth(a, n):
    k = np.hanning(n * 2 + 1)
    k /= k.sum()
    pad = np.concatenate([np.repeat(a[:1], n, 0), a, np.repeat(a[-1:], n, 0)])
    return np.stack([np.convolve(pad[:, i], k, 'valid') for i in range(a.shape[1])], 1)


def clip(folder, name):
    """Bone rotations and hip track of a whole take, in a frame that walks along."""
    t, P, R, rest = load(f'{folder}/{name}.glb')
    leg = np.linalg.norm(rest['ltibia']) + np.linalg.norm(rest['lfoot'])
    root = P['root']
    ground = np.minimum(np.minimum(P['lfoot'][:, 1], P['rfoot'][:, 1]), np.minimum(P['ltoes'][:, 1], P['rtoes'][:, 1]))
    return t, P, R, rest, leg, root, ground


def travel(root, R):
    v = np.gradient(smooth(root[:, [0, 2]], HZ), 1 / HZ, axis=0)
    speed = np.linalg.norm(v, axis=1)
    return np.arctan2(v[:, 0], v[:, 1]), speed


def cut(folder, spec):
    name, mode, arg = spec
    t, P, R, rest, leg, root, ground = clip(folder, name)
    head, speed = travel(root, R)
    if mode == 'loop':
        # The stretch whose end meets its beginning best, walking straight.
        lo, hi = (int(x * HZ) for x in arg)
        feel = np.concatenate([(R[SOURCE[b]].reshape(len(t), 9)) * w for b, w in dict(pelvis=1, chest=1, head=0.6, armL=0.8, armR=0.8, foreL=0.5, foreR=0.5, thighL=1.2, thighR=1.2, calfL=1.2, calfR=1.2).items()], 1)
        best = (1e9, 0, 0)
        nose = R['root'][:, :, 2]
        front = (nose[:, 0] * np.sin(head) + nose[:, 2] * np.cos(head)) > 0.6
        ok = (speed > np.percentile(speed, 60) * 0.55) & front
        edge = 4 if len(t) < 5 * HZ else HZ // 2
        for i in range(edge, len(t) - lo - edge, 1 if len(t) < 5 * HZ else 2):
            for k in range(i + lo, min(len(t) - edge, i + hi)):
                if not ok[i:k].all():
                    continue
                turn = np.abs(np.arctan2(np.sin(head[i:k] - head[i]), np.cos(head[i:k] - head[i]))).max()
                if turn > 0.6:
                    continue
                c, s = np.cos(head[i] - head[k]), np.sin(head[i] - head[k])
                d = np.linalg.norm(feel[k] - feel[i]) + 0.6 * np.linalg.norm((feel[k] - feel[k - 1]) - (feel[i] - feel[i - 1])) * 4 + 0.6 * turn - 0.004 * (k - i)
                if d < best[0]:
                    best = (d, i, k)
        _, i, k = best
        assert k, name
    else:
        # One go, seen from where he faces when he stands (`arg[2]`, seconds).
        i, k = (int(x * HZ) for x in arg[:2])
        k = min(k, len(t) - 1)
        nose = R['root'][min(len(t) - 1, int(arg[2] * HZ))][:, 2]
        head = np.full(len(t), np.arctan2(nose[0], nose[2]))
    n = k - i
    idx = np.arange(i, k + 1)
    h0, h1 = head[i], head[k]
    dh = np.arctan2(np.sin(h1 - h0), np.cos(h1 - h0)) if mode == 'loop' else 0.0
    h = h0 + np.linspace(0, 1, n + 1) * dh
    c, s = np.cos(h), np.sin(h)
    A = np.zeros((n + 1, 3, 3))  # world to a frame that faces the way he walks, then flipped to -Z
    A[:, 0, 0], A[:, 0, 2], A[:, 1, 1], A[:, 2, 0], A[:, 2, 2] = c, -s, 1, s, c
    A = FLIP @ A
    q = {b: quats(A @ R[SOURCE[b]][idx] @ FLIP) for b in BONES}
    # The hips against a point that moves evenly.
    line = root[i] + np.linspace(0, 1, n + 1)[:, None] * (root[k] - root[i])
    d = np.einsum('nij,nj->ni', A, root[idx] - line) / leg
    base = np.percentile(ground[idx], 5)
    d[:, 1] = (root[idx][:, 1] - base) / leg
    if mode == 'loop':
        # Close the seam by leaning the last third over to the start.
        w = np.clip((np.arange(n + 1) / n - 0.7) / 0.3, 0, 1)[:, None]
        w = w * w * (3 - 2 * w)
        for b in BONES:
            a = q[b]
            off = a[0] * np.sign(a[0] @ a[-1]) - a[-1]
            a = a + off * w
            q[b] = a / np.linalg.norm(a, axis=1, keepdims=True)
        d = d + (d[0] - d[-1]) * w
    if mode == 'cut':
        d[:, [0, 2]] = np.einsum('nij,nj->ni', A, root[idx] - root[min(len(t) - 1, int(arg[2] * HZ))])[:, [0, 2]] / leg
    v = np.linalg.norm((root[k] - root[i])[[0, 2]]) / (n / HZ) / leg
    keep = n if mode == 'loop' else n + 1
    print(f'{name} {i / HZ:.2f}-{k / HZ:.2f}s  speed {v:.2f} legs/s  fit {best[0]:.2f}' if mode == 'loop' else f'{name} {i / HZ:.2f}-{k / HZ:.2f}s')
    return dict(n=keep, speed=v if mode == 'loop' else 0, hips=d[:keep], q=np.stack([q[b][:keep] for b in BONES], 1))


if __name__ == '__main__':
    import pickle
    out = {}
    if len(sys.argv) > 3:
        # Look at whole takes: name:at[,name:at]
        CLIPS = {}
        for q in sys.argv[3].split(','):
            n, at = q.split(':')
            CLIPS[n] = (n, 'cut', (0, 99, float(at)))
    for k, spec in CLIPS.items():
        out[k] = cut(sys.argv[1], spec)
    # What a rest pose is in the source: directions of each bone.
    t, P, R, rest = load(f'{sys.argv[1]}/104_41.glb')
    nxt = dict(pelvis='lowerback', spine='upperback', chest='lowerneck', neck='upperneck', head='head_end')
    for s in 'LR':
        l = s.lower()
        nxt.update({'clavicle' + s: l + 'humerus', 'arm' + s: l + 'radius', 'fore' + s: l + 'wrist', 'hand' + s: l + 'fingers', 'thigh' + s: l + 'tibia', 'calf' + s: l + 'foot', 'foot' + s: l + 'toes', 'toe' + s: l + 'toes_end'})
    dirs = {b: (FLIP @ rest[nxt[b]]) for b in BONES}
    dirs = {b: d / max(1e-9, np.linalg.norm(d)) for b, d in dirs.items()}
    pickle.dump(dict(hz=HZ, bones=BONES, clips=out, dirs=dirs), open(sys.argv[2], 'wb'))
    print('frames', sum(c['n'] for c in out.values()))
