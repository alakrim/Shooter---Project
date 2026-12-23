"""python fit.py <arm.npz> <pose> [seconds] [seed]: look for the way a hand really lies.

Moves the hand over the thing it holds until the palm rests on it, the fingers
wrap round, the index finds the trigger and the wrist is not broken. Prints what
to write into grips.py.
"""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from grips import *

cache, name = sys.argv[1:3]
limit, seed = float(sys.argv[3]) if len(sys.argv) > 3 else 60, int(sys.argv[4]) if len(sys.argv) > 4 else 1
kit.clear()
G = Grips(cache, talk=False)
L = G.L
side, what = name.split('.')
S = 'R' if side == 'right' else 'L'
base = {**dict(bends=OPEN, most=FIST, spread=(0, 0, 0, 0), touch=None, rest=None), **getattr(G, side + '_' + what)()}
near = L.gap(base['held'])
LEN = {q: [float(np.linalg.norm(L.J[q][k + 1] - L.J[q][k])) for k in range(3)] for q in (*QS, 'thumb')}
rest = unit(L.E - L.W)
# Where the palm is: skin of the hand itself that looks the way the palm does.
skin, faces = L.lv[2]
n = Mesh(skin, faces).normals()
own = L.w[:, BONE.index('hand')] > 0.85
at = own & (n[:, 1] > 0.45)
palm = skin[np.nonzero(at)[0][::max(1, at.sum() // 70)]]
index_side = np.sign(L.J['index'][0][2] - L.J['pinky'][0][2])


def ways_of(q, s):
    d = L.J[q][1] - L.J[q][0]
    b = unit([d[0], 0, d[2]])
    c, k = np.cos(s), np.sin(s)
    b = np.array([b[0] * c - b[2] * k, 0, b[0] * k + b[2] * c])
    h = unit(np.cross(b, [0, 1.0, 0]))
    return b, np.cross(h, b)


def look(x):
    """Everything about one placement. x: at (3, mm), slope, yaw and roll of the hand, elbow up and out (degrees)."""
    a0, p0 = unit(base['ahead']), unit(base['palm'])
    z = np.cross(a0, p0)
    ry, rz, rr = np.radians(x[3:6])
    a = unit(a0 * np.cos(ry) + p0 * np.sin(ry))          # bends the hand up and down the thing it holds
    a = unit(a * np.cos(rz) + z * np.sin(rz))             # turns it along the thing
    p = unit(p0 - a * (p0 @ a))
    p = p * np.cos(rr) + np.cross(a, p) * np.sin(rr)
    R, o = turned(a, p, S), np.asarray(base['at'], float) + np.asarray(x[:3]) / 1000
    e0 = unit(base['elbow'])
    right, up = unit(np.cross(e0, [0, 1, 0])), None
    up = np.cross(right, e0)
    e = unit(e0 + np.tan(np.radians(x[6])) * up + np.tan(np.radians(x[7])) * right)
    gap = lambda q: near(R @ q + o)
    bends, tips = [], []
    for i, q in enumerate(QS):
        if base['touch'] and q in base['touch']:
            bends.append(None)
            tips.append(0)
            continue
        b, y = ways_of(q, np.radians(base['spread'][i]))
        go = lambda t: b * np.cos(t) + y * np.sin(t)
        o_, total, out = L.J[q][0], 0.0, []
        for k in range(3):
            t, top = np.radians(base['bends'][i][k]), np.radians(base['most'][i][k])
            some = ((0.5, 0.75, 1), (0.7, 1), (0.4, 0.7))[k]
            while True:
                w = go(total + t)
                if min(gap(o_ + w * LEN[q][k] * s) for s in some) < THICK[q][k] * SCALE - 0.0022 or t >= top:
                    break
                t += np.radians(2)
            out.append(t)
            total += t
            o_ = o_ + w * LEN[q][k]
        bends.append(out)
        tips.append(1000 * (gap(o_ - w * 0.3 * LEN[q][2]) - THICK[q][2] * SCALE))
    far = arm = np.array([gap(q) for q in palm]) * 1000
    in_hand = e @ R
    turn = np.degrees(np.arccos(np.clip(in_hand @ rest, -1, 1)))
    side_way = np.degrees(np.arctan2(in_hand[2], abs(in_hand[0])) - np.arctan2(rest[2], abs(rest[0])))
    return dict(R=R, at=o, a=a, p=p, e=e, bends=bends, tips=tips, palm=far, turn=turn, side=side_way, gap=gap)


def pay(d, x, close=False):
    c = 0.0
    curl = [np.degrees(sum(b)) for b in d['bends'] if b]
    for b, t in zip(d['bends'], d['tips']):
        if b:
            c += 0.12 * max(0, WRAP - np.degrees(sum(b))) + 0.8 * max(0, -t - 3) + 0.5 * max(0, t - 3)
    c += 0.08 * sum(max(0, abs(a - b) - 25) for a, b in zip(curl, curl[1:]))
    deep = np.maximum(0, -d['palm'] - 1.0)
    c += 2.5 * deep.max() + 0.5 * deep.sum() / 5
    c += 0.8 * max(0, np.sort(np.maximum(0, d['palm']))[:len(palm) // 3].mean() - 1.5)
    c += 0.5 * max(0, d['turn'] - 26) + 0.6 * max(0, abs(d['side']) - 18)
    c += 0.10 * max(0, np.hypot(x[6], x[7]) - 12) + 0.05 * np.abs(x[:3]).sum() / 5
    if c > 60 and not close:
        return c + 40
    for q, to in (base['touch'] or {}).items():
        i = QS.index(q)
        to = np.asarray(to, float)
        J = L.J[q][0]
        thick = [t * SCALE for t in THICK[q]]

        def cost(y):
            b, u = ways_of(q, y[3])
            t, o_, pts, out = 0, J, [], 0
            for k in range(3):
                t += y[k]
                w = b * np.cos(t) + u * np.sin(t)
                for s in (0.25, 0.7) if k < 2 else (0.35, 0.6):
                    out += (max(0, thick[k] - 0.0015 - d['gap'](o_ + w * LEN[q][k] * s)) * 1000) ** 2 * 1.5
                pad = o_ + w * LEN[q][k] * 0.55
                o_ = o_ + w * LEN[q][k]
            return out + np.sum((d['R'] @ pad + d['at'] - to) ** 2) * 1e6 + 40 * (y[2] - 0.55 * y[1]) ** 2 + 400 * sum(min(0, a) ** 2 for a in y[:3]) + 30 * y[3] ** 2 + 200 * max(0, y[1] - 1.75) ** 2

        y, h = np.array([*np.radians(base['bends'][i]), np.radians(base['spread'][i])]), 0.3
        best = cost(y)
        while h > 0.012:
            some = False
            for k in range(4):
                for s in (h, -h):
                    v = y.copy()
                    v[k] += s
                    u = cost(v)
                    if u < best - 1e-6:
                        y, best, some = v, u, True
            h *= 1 if some else 0.5
        d['index'], d['bend'] = best ** 0.5, np.degrees(y)
        c += 1.6 * max(0, best ** 0.5 - 2)
    return c


WRAP = float(os.environ.get('WRAP', 150))
rng = np.random.default_rng(seed)
x = np.zeros(8)
d = look(x)
best = pay(d, x, True)
print(name, 'was', round(best, 1), flush=True)
size = np.array([8, 8, 10, 14, 12, 12, 8, 8.0])
t0, k, step = time.time(), 0, 1.0
while time.time() - t0 < limit:
    k += 1
    y = x + rng.normal(size=8) * size * step * (rng.random(8) < 0.6)
    y[:3] = np.clip(y[:3], -34, 34)
    y[3:6] = np.clip(y[3:6], -50, 50)
    y[6:] = np.clip(y[6:], -30, 30)
    e = look(y)
    c = pay(e, y)
    if c < best:
        x, best, d, step = y, c, e, min(1.0, step * 1.3)
    else:
        step = max(0.05, step * 0.985)
        if step == 0.05 and k % 60 == 0:
            step = 0.5
r = lambda v, n=3: '(' + ', '.join(f'{a:.{n}f}' for a in v) + ')'
print(name, 'now', round(best, 1), 'after', k, 'tries')
print('  ahead=' + r(d['a']) + ', palm=' + r(d['p']) + ', at=' + r(d['at'], 4) + ', elbow=' + r(d['e']))
print('  curl', [[int(np.degrees(a)) for a in b] if b else None for b in d['bends']], 'tips', np.round(d['tips'], 1).tolist(), 'palm', round(float(d['palm'].min()), 1), round(float(np.sort(np.maximum(0, d['palm']))[:len(palm) // 3].mean()), 1), 'wrist', round(float(d['turn'])), round(float(d['side'])), 'index', round(float(d.get('index', 0)), 1), np.round(d.get('bend', 0)).tolist())
