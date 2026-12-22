"""Distil CMU motion capture into phase-indexed gait curves.

    python gaits.py <folder of skeleton .glb clips> <out.json>

Source: mocap.cs.cmu.edu (free for all uses), as GLB skeletons from the
codepawl/cmu-mocap-glb set. Phase 0 is the left heel strike, 2 pi the next.
Body channels are Fourier series; left-right symmetry is enforced so a
soldier does not limp with the performer's habits.
"""
import json, struct, sys, os
import numpy as np

CLIPS = {
    'walk': ['139_28', '139_30', '02_01', '07_01', '08_01', '35_01'],
    'jog': ['127_04', '16_35', '16_45', '35_24', '104_01'],
    'run': ['09_01', '09_02', '09_03', '16_55', '127_03', '139_10'],
    'crouch': ['136_09', '136_10'],
}
SPEED = {'walk': (0.9, 1.9), 'jog': (2.2, 3.6), 'run': (3.6, 7), 'crouch': (0.5, 1.6)}


def load(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    blob = b[28 + n:]

    def acc(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(blob, '<f4', a['count'] * k, o).reshape(a['count'], k).astype(float)

    an = j['animations'][0]
    names = [x['name'] for x in j['nodes']]
    parent = {c: i for i, x in enumerate(j['nodes']) for c in x.get('children') or []}
    length = max(len(acc(s['input'])) for s in an['samplers'])
    t = max((acc(s['input'])[:, 0] for s in an['samplers']), key=len)
    rot = {i: np.tile(x.get('rotation', [0, 0, 0, 1]), (length, 1)).astype(float) for i, x in enumerate(j['nodes'])}
    pos = {i: np.tile(x.get('translation', [0, 0, 0]), (length, 1)).astype(float) for i, x in enumerate(j['nodes'])}
    for c in an['channels']:
        s = an['samplers'][c['sampler']]
        ti, val = acc(s['input'])[:, 0], acc(s['output'])
        full = np.stack([np.interp(t, ti, val[:, k]) for k in range(val.shape[1])], 1)
        (rot if c['target']['path'] == 'rotation' else pos)[c['target']['node']] = full

    def mat(q):
        q = q / np.linalg.norm(q, axis=1, keepdims=True)
        x, y, z, w = q.T
        return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3)

    R, P = {}, {}
    for i in range(len(names)):
        r = mat(rot[i])
        if i in parent:
            q = parent[i]
            R[i] = R[q] @ r
            P[i] = P[q] + np.einsum('nij,nj->ni', R[q], pos[i])
        else:
            R[i], P[i] = r, pos[i]
    id_ = {n_: i for i, n_ in enumerate(names)}
    return t, {k: P[v] for k, v in id_.items()}, {k: R[v] for k, v in id_.items()}


def smooth(a, n):
    k = np.hanning(n * 2 + 1)
    k /= k.sum()
    pad = np.concatenate([np.repeat(a[:1], n, 0), a, np.repeat(a[-1:], n, 0)])
    return np.stack([np.convolve(pad[:, i], k, 'valid') for i in range(a.shape[1])], 1)


N = 48
out = {}
for gait, clips in CLIPS.items():
    cycles = []
    for clip in clips:
        path = os.path.join(sys.argv[1], clip + '.glb')
        if not os.path.exists(path):
            continue
        t, P, R = load(path)
        dt = np.median(np.diff(t))
        leg = np.linalg.norm(P['lfemur'][0] - P['ltibia'][0]) + np.linalg.norm(P['ltibia'][0] - P['lfoot'][0])
        root = P['root']
        vel = np.gradient(smooth(root[:, [0, 2]], 14), dt, axis=0)
        speed = np.linalg.norm(vel, axis=1)
        head = np.arctan2(vel[:, 0], vel[:, 1])
        # A strike is where the foot, ahead of the hips, stops moving forward.
        ahead = {s: ((P[s + 'foot'] - root)[:, [0, 2]] * np.stack([np.sin(head), np.cos(head)], 1)).sum(1) for s in 'lr'}
        strikes = {}
        for s in 'lr':
            a = smooth(ahead[s][:, None], 3)[:, 0]
            strikes[s] = [i for i in range(4, len(a) - 4) if a[i] == a[i - 4:i + 5].max() and a[i] > 0.05]
        for i, k in zip(strikes['l'], strikes['l'][1:]):
            T = (k - i) * dt
            v = speed[i:k].mean()
            lo, hi = SPEED[gait]
            turn = abs(np.arctan2(np.sin(head[k] - head[i]), np.cos(head[k] - head[i])))
            if not 0.3 < T < 1.9 or not lo < v < hi or turn > 0.22:
                continue
            h = head[i] + np.linspace(0, 1, k - i + 1) * np.arctan2(np.sin(head[k] - head[i]), np.cos(head[k] - head[i]))
            c, s_ = np.cos(h), np.sin(h)
            # World -> travel frame, turned to the game's convention (-Z ahead).
            A = np.zeros((k - i + 1, 3, 3))
            A[:, 0, 0], A[:, 0, 2], A[:, 1, 1], A[:, 2, 0], A[:, 2, 2] = -c, s_, 1, -s_, -c
            seg = slice(i, k + 1)
            chan = {}
            line = root[i] + np.linspace(0, 1, k - i + 1)[:, None] * (root[k] - root[i])
            d = np.einsum('nij,nj->ni', A, root[seg] - line)
            chan['sway'], chan['surge'] = d[:, 0] / leg, d[:, 2] / leg
            chan['bob'] = (root[seg][:, 1] - min(P['lfoot'][seg][:, 1].min(), P['rfoot'][seg][:, 1].min())) / leg
            B = np.diag([-1, 1, -1])
            for name, joint in (('hip', 'root'), ('chest', 'thorax'), ('head', 'head')):
                M = A @ R[joint][seg] @ B
                f, u = -M[:, :, 2], M[:, :, 1]
                chan[name + 'Yaw'] = np.arctan2(f[:, 0], -f[:, 2])
                chan[name + 'Pitch'] = np.arcsin(np.clip(f[:, 1], -1, 1))
                chan[name + 'Roll'] = np.arcsin(np.clip(M[:, 1, 0], -1, 1))
            for s in 'lr':
                f = np.einsum('nij,nj->ni', A, P[s + 'foot'][seg] - root[seg])
                chan[s + 'Ahead'] = -f[:, 2] / leg
                chan[s + 'Side'] = f[:, 0] / leg
                chan[s + 'Lift'] = P[s + 'foot'][seg][:, 1] / leg
                toe = np.einsum('nij,nj->ni', A, P[s + 'toes_end'][seg] - P[s + 'foot'][seg])
                chan[s + 'Toe'] = np.arctan2(toe[:, 1], -toe[:, 2])
            x = np.linspace(0, 1, k - i + 1)
            g = np.arange(N) / N
            cycles.append((v / leg, T, leg, {q: np.interp(g, x, w) for q, w in chan.items()}))
    assert cycles, gait
    med = lambda q: np.median([c[3][q] for c in cycles], 0)
    ph = np.arange(N) * 2 * np.pi / N
    half = N // 2

    def series(y, odd):
        """Keep the harmonics a symmetric gait may have."""
        y = (y - np.roll(y, half)) / 2 if odd else (y + np.roll(y, half)) / 2
        out = [0.0 if odd else float(y.mean())]
        for k in range(1, 5):
            if (k % 2 == 1) == odd:
                out += [float(2 * (y * np.cos(k * ph)).mean()), float(2 * (y * np.sin(k * ph)).mean())]
            else:
                out += [0.0, 0.0]
        return [round(q, 4) for q in out]

    g = dict(cycles=len(cycles), speed=round(float(np.median([c[0] for c in cycles]) * 0.84), 2), period=round(float(np.median([c[1] for c in cycles])), 3))
    for q in ('sway', 'hipYaw', 'hipRoll', 'chestYaw', 'chestRoll', 'headYaw', 'headRoll'):
        g[q] = series(med(q), True)
    for q in ('surge', 'bob', 'hipPitch', 'chestPitch', 'headPitch'):
        g[q] = series(med(q), False)
    # The right foot is the left one half a cycle later, mirrored.
    for q, sign in (('Ahead', 1), ('Side', -1), ('Lift', 1), ('Toe', 1)):
        l, r = med('l' + q), np.roll(med('r' + q), -half) * sign
        g['foot' + q] = (l + r) / 2
    g['footLift'] = g['footLift'] - np.sort(g['footLift'])[:6].mean()
    ground = g['footToe'][np.argsort(g['footLift'])[:8]].mean()
    g['footToe'] = g['footToe'] - np.median(g['footToe'][(ph > 0.5) & (ph < 1.6)])
    # Stance: from the strike until the foot stops travelling back.
    lift_off = int(np.argmin(g['footAhead']))
    g['stance'] = round(lift_off / N, 3)
    for q in ('footAhead', 'footSide', 'footLift', 'footToe'):
        g[q] = [round(float(x), 3) for x in g[q][::2]]
    out[gait] = g
    print(gait, 'cycles', len(cycles), 'speed', g['speed'], 'period', g['period'], 'step', round(g['speed'] * g['period'] / 2, 2), 'stance', g['stance'], 'bob', g['bob'][:5], 'chestPitch', g['chestPitch'][0], 'hipPitch', g['hipPitch'][0], 'headPitch', g['headPitch'][0])
    print('   lift', g['footLift'], '\n   toe', g['footToe'])
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
