"""python fit.py <arm.npz> <pose> [seconds] [seed]: look for the way a hand really lies.

Moves the hand over the thing it holds until the palm rests on it, the fingers
wrap round, the index finds the trigger, the thumb its place and the wrist is not
broken. The best one so far is kept in grips.json, next to grips.py.
"""
import fcntl, os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from grips import *

cache, name = sys.argv[1:3]
limit, seed = float(sys.argv[3]) if len(sys.argv) > 3 else 60, int(sys.argv[4]) if len(sys.argv) > 4 else 1
kit.clear()
G = Grips(cache, talk=False)
L = G.L
base = G.idea(name)
S = 'R' if name.startswith('right') else 'L'
base = {**dict(bends=OPEN, most=FIST, spread=(0, 0, 0, 0), touch=None, rest=None, wrap=150, loose=26), **base}
touch, near = base['touch'] or {}, L.gap(base['held'])
pinch = len(touch) > 1
LEN = {q: [float(np.linalg.norm(L.J[q][k + 1] - L.J[q][k])) for k in range(3)] for q in (*QS, 'thumb')}
rest = unit(L.E - L.W)
# Where the palm is: skin of the hand itself that looks the way the palm does.
skin, faces = L.lv[2]
own = (L.w[:, BONE.index('hand')] > 0.85) & (Mesh(skin, faces).normals()[:, 1] > 0.45)
palm = skin[np.nonzero(own)[0][::max(1, own.sum() // 60)]]
aim = np.mean([*touch.values(), base['rest']], 0) if pinch else None
D3 = lambda v: np.asarray(v, float)
A0, P0 = unit(D3(base['ahead'])), None
P0 = unit(D3(base['palm']) - A0 * (D3(base['palm']) @ A0))
Z0 = np.cross(A0, P0)
E0 = unit(D3(base['elbow']))
ER = unit(np.cross(E0, [0, 1, 0]))
EU = np.cross(ER, E0)
AT = D3(base['at'])


def pad(q, bend):
    b, y = ways_of(q, 0)
    at, t = L.J[q][0], 0
    for k in range(3):
        t += np.radians(bend[k])
        w = b * np.cos(t) + y * np.sin(t)
        spot, at = at + w * LEN[q][k] * 0.55, at + w * LEN[q][k]
    return spot


def ways_of(q, s):
    d = L.J[q][1] - L.J[q][0]
    b = unit([d[0], 0, d[2]])
    c, k = np.cos(s), np.sin(s)
    b = np.array([b[0] * c - b[2] * k, 0, b[0] * k + b[2] * c])
    h = unit(np.cross(b, [0, 1.0, 0]))
    return b, np.cross(h, b)


if pinch:
    # Where the thing would be between the tips of an easy hand.
    AT = np.mean([D3(q) for q in touch.values()], 0) - turned(A0, P0, S) @ np.mean([pad(q, (46, 46, 24)) + [0, -0.004, 0] for q in touch], 0)


def place(x):
    """x: shift (3, mm), pitch, yaw and roll of the hand, elbow up and out (degrees)."""
    ry, rz, rr = np.radians(x[3:6])
    a = unit(A0 * np.cos(ry) + P0 * np.sin(ry))
    a = unit(a * np.cos(rz) + Z0 * np.sin(rz))
    p = unit(P0 - a * (P0 @ a))
    p = p * np.cos(rr) + np.cross(a, p) * np.sin(rr)
    R = turned(a, p, S)
    # A pinch turns about what is between the fingers, a grip about the palm.
    o = AT if aim is None else aim - R @ (turned(A0, P0, S).T @ (aim - AT))
    return R, o + D3(x[:3]) / 1000, a, p, unit(E0 + np.tan(np.radians(x[6])) * EU + np.tan(np.radians(x[7])) * ER)


def down(cost, y, h, end):
    best = cost(y)
    while h > end:
        some = False
        for k in range(len(y)):
            for s in (h, -h):
                z = y.copy()
                z[k] += s
                c = cost(z)
                if c < best - 1e-6:
                    y, best, some = z, c, True
        h *= 1 if some else 0.5
    return y, best


def finger(q, to, R, o, gap, end=0.012):
    i, J, thick = QS.index(q), L.J[q][0], [t * SCALE for t in THICK[q]]

    def cost(y):
        b, u = ways_of(q, y[3])
        t, at, out = 0, J, 0
        for k in range(3):
            t += y[k]
            w = b * np.cos(t) + u * np.sin(t)
            for s in (0.25, 0.7) if k < 2 else (0.35, 0.6):
                out += (max(0, thick[k] - 0.0015 - gap(at + w * LEN[q][k] * s)) * 1000) ** 2 * 1.5
            pad = at + w * LEN[q][k] * 0.55
            at = at + w * LEN[q][k]
        return out + np.sum((R @ pad + o - to) ** 2) * 1e6 + 40 * (y[2] - 0.55 * y[1]) ** 2 + 900 * sum(min(0, a) ** 2 for a in y[:3]) + 30 * y[3] ** 2 + 3000 * max(0, abs(y[3]) - 0.16) ** 2 + 200 * max(0, y[1] - 1.75) ** 2 + (45 * (y[0] - 0.7 * y[1] - 0.15) ** 2 if pinch else 0)

    return down(cost, np.array([*np.radians(base['bends'][i]), np.radians(base['spread'][i])]), 0.3, end)


def thumb(to, R, o, gap, end=0.03):
    w0, n0 = unit(D3(base['thumb'][0])), unit(D3(base['thumb'][1]))
    u = unit(np.cross(w0, n0))
    v = np.cross(u, w0)
    thick = np.array([0.0135, 0.0112, 0.0092]) * SCALE - 0.0012

    def read(y):
        way = unit(w0 + y[0] * u + y[1] * v)
        m = unit(n0 - way * (n0 @ way))
        return way, m * np.cos(y[2]) + np.cross(way, m) * np.sin(y[2])

    def cost(y):
        way, m = read(y)
        h = unit(np.cross(m, way))
        g = np.cross(h, way)
        at, out, a = L.J['thumb'][0], 0, 0
        for k, some in enumerate(((0.7,), (0.3, 0.85), (0.3, 0.8))):
            a += (0, y[3], y[4])[k]
            w = way * np.cos(a) + g * np.sin(a)
            for s in some:
                out += (max(0, thick[k] - gap(at + w * LEN['thumb'][k] * s)) * 1000) ** 2 * 2
            pad = at + w * LEN['thumb'][k] * 0.6
            at = at + w * LEN['thumb'][k]
        b = np.array(y[3:])
        return out + np.sum((R @ pad + o - to) ** 2) * 1e6 + 60 * (y[0] ** 2 + y[1] ** 2) + 900 * max(0, np.hypot(y[0], y[1]) - 0.55) ** 2 + 12 * y[2] ** 2 + 500 * (np.maximum(0, np.array([-0.05, -0.05]) - b) ** 2 + np.maximum(0, b - np.array([0.9, 1.0])) ** 2).sum() + 8 * (b ** 2).sum()

    y, c = down(cost, np.array([0, 0, 0, np.radians(base['thumb'][2]), np.radians(base['thumb'][3])]), 0.3, end)
    return read(y), y, c


def judge(x, stop=1e9, end=(0.012, 0.03)):
    """How wrong a placement is, and all there is to know about it."""
    R, o, a, p, e = place(x)
    gap = lambda q: near(R @ q + o)
    arm = e @ R
    turn = np.degrees(np.arccos(np.clip(arm @ rest, -1, 1)))
    side = np.degrees(np.arctan2(arm[2], abs(arm[0])) - np.arctan2(rest[2], abs(rest[0])))
    d = dict(R=R, at=o, ahead=a, palm=p, elbow=e, turn=turn, side=side, bends=[None] * 4, spread=[float(s) for s in base['spread']], tips=[0] * 4)
    c = 0.5 * max(0, turn - base['loose']) + 0.6 * max(0, abs(side) - 18) + 0.10 * max(0, np.hypot(x[6], x[7]) - 12) + 0.03 * np.abs(x[:3]).sum() / 3
    far = np.array([gap(q) for q in palm]) * 1000
    d['far'] = far
    deep = np.maximum(0, -far - 1.0)
    c += 2.5 * deep.max() + 0.1 * deep.sum()
    if not pinch:
        c += 0.8 * max(0, np.sort(np.maximum(0, far))[:len(palm) // 3].mean() - 1.5)
    if c > stop:
        return c, d
    curl = []
    for i, q in enumerate(QS):
        if q in touch:
            continue
        b, y = ways_of(q, np.radians(base['spread'][i]))
        at, total, out = L.J[q][0], 0.0, []
        for k in range(3):
            t, top = np.radians(base['bends'][i][k]), np.radians(base['most'][i][k])
            some = ((0.5, 0.75, 1), (0.7, 1), (0.4, 0.7))[k]
            while True:
                w = b * np.cos(total + t) + y * np.sin(total + t)
                if t >= top or min(gap(at + w * LEN[q][k] * s) for s in some) < THICK[q][k] * SCALE - 0.0022:
                    break
                t += np.radians(2)
            out.append(t)
            total += t
            at = at + w * LEN[q][k]
        d['bends'][i] = out
        d['tips'][i] = t = 1000 * (gap(at - w * 0.3 * LEN[q][2]) - THICK[q][2] * SCALE)
        if sum(base['most'][i]) > 135:
            curl.append(np.degrees(total))
            c += 0.12 * max(0, base['wrap'] - curl[-1]) + 0.8 * max(0, -t - 3) + 0.5 * max(0, t - 3)
    c += 0.08 * sum(max(0, abs(a - b) - 25) for a, b in zip(curl, curl[1:]))
    for q, to in touch.items():
        if c > stop:
            return c, d
        y, miss = finger(q, D3(to), R, o, gap, end[0])
        i = QS.index(q)
        d['bends'][i], d['spread'][i], d[q] = y[:3], float(np.degrees(y[3])), miss ** 0.5
        c += 1.6 * max(0, miss ** 0.5 - 2)
    if pinch and d['bends'][1] is not None:
        for i in (2, 3):
            more = np.radians((7, 9, 4))
            b, y = ways_of(QS[i], 0)
            bend = np.minimum(np.asarray(d['bends'][i - 1]) + more, np.radians((84, 100, 55)))
            deep = 9
            for _ in range(8):
                at, total, deep = L.J[QS[i]][0], 0, 0
                for k in range(3):
                    total += bend[k]
                    w = b * np.cos(total) + y * np.sin(total)
                    deep = max(deep, *(THICK[QS[i]][k] * SCALE - 0.0015 - gap(at + w * LEN[QS[i]][k] * s) for s in (0.3, 0.7, 0.95)))
                    at = at + w * LEN[QS[i]][k]
                if deep <= 0:
                    break
                bend = bend * 0.88
            d['bends'][i], d['tips'][i] = bend, -1000 * deep
            c += 0.8 * 1000 * max(0, deep) + 0.05 * abs(np.degrees(np.sum(d['bends'][i - 1]) + 0.35 - np.sum(bend)))
    if base['rest'] is not None and c < stop:
        (way, nail), y, miss = thumb(D3(base['rest']), R, o, gap, end[1])
        d['thumb'], d['lies'] = (way, nail, float(np.degrees(y[3])), float(np.degrees(y[4]))), miss ** 0.5
        c += (1.4 if pinch else 0.7) * max(0, miss ** 0.5 - 3)
    return c, d


rng = np.random.default_rng(seed)
x = np.zeros(8)
best, d = judge(x)
print(name, 'was', round(best, 1), flush=True)
size = np.array([6, 6, 6, 16, 16, 16, 8, 8.0]) if pinch else np.array([8, 8, 10, 14, 12, 12, 8, 8.0])
t0, k, step = time.time(), 0, 1.0
while time.time() - t0 < limit:
    k += 1
    y = x + rng.normal(size=8) * size * step * (rng.random(8) < 0.6)
    y[:3], y[3:6], y[6:] = np.clip(y[:3], -36, 36), np.clip(y[3:6], -55, 55), np.clip(y[6:], -30, 30)
    c, e = judge(y, best)
    if c < best:
        x, best, d, step = y, c, e, min(1.0, step * 1.3)
    else:
        step = max(0.05, step * 0.985)
        if step == 0.05 and k % 60 == 0:
            step = 0.6
best, d = judge(x, end=(0.003, 0.003))
if base['rest'] is None:
    d['thumb'] = base['thumb']
print(name, 'now', round(best, 1), 'after', k, 'tries; wrist', round(float(d['turn'])), round(float(d['side'])), 'palm', round(float(d['far'].min()), 1), round(float(np.sort(np.maximum(0, d['far']))[:len(palm) // 3].mean()), 1), 'tips', np.round(d['tips'], 1).tolist(), {k: round(float(d[k]), 1) for k in ('index', 'middle', 'lies') if k in d})
r = lambda v, n=4: [round(float(a), n) for a in v]
found = dict(miss=round(best, 1), ahead=r(d['ahead']), palm=r(d['palm']), at=r(d['at'], 5), elbow=r(d['elbow']), bends=[r(np.degrees(b), 1) for b in d['bends']], spread=r(d['spread'], 1), thumb=[r(d['thumb'][0]), r(d['thumb'][1]), round(d['thumb'][2], 1), round(d['thumb'][3], 1)])
print('  ', found['bends'], found['spread'], found['thumb'])
with open(FOUND, 'a+') as f:
    fcntl.flock(f, fcntl.LOCK_EX)
    f.seek(0)
    t = f.read()
    all_ = json.loads(t) if t.strip() else {}
    if name not in all_ or os.environ.get('NEW') or all_[name]['miss'] > found['miss']:
        all_[name] = found
        f.seek(0)
        f.truncate()
        f.write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(all_[k])}' for k in sorted(all_)) + '\n}\n')
        print('  kept')
