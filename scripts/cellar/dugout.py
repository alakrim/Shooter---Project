"""What stands in the quarry. Same rules as plant.py; made by things.py."""
import hashlib, math
import numpy as np
import __main__ as Th
from mathutils import Vector, noise
from shape import Model, cloth_over, solid_cloth, turn

R = lambda *a: np.random.default_rng(int(hashlib.md5(repr(a).encode()).hexdigest()[:8], 16))
IRON, WOOD, BRASS = (0.95, 0.92, 0.9), (0.9, 0.82, 0.72), (1.9, 1.45, 0.72)
RAW = (1.15, 1.02, 0.84)  # deal that has not been down here for long
SACK = (0.66, 0.6, 0.47)
X90 = turn(('x', 90))


def sandbag(m, at, yaw, r, l=0.6, w=0.33, h=0.19, tilt=0, tint=SACK, n=9, k=5):
    v, s = [], r.uniform(0, 50)
    for j in range(k + 1):
        t = j / k * 2 - 1
        body = max(0.1, 1 - abs(t) ** 5) ** 0.5
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            c, q = math.cos(a), math.sin(a)
            e = (abs(c) ** 3.2 + abs(q) ** 3.2) ** (-1 / 3.2)
            lump = 1 + 0.12 * noise.noise(Vector((t * 2, c * 2 + q, s)))
            v.append((c * e * w / 2 * (0.82 + 0.18 * body) * lump, q * e * h / 2 * body * lump, t * l / 2))
    f = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(k) for i in range(n)]
    v = np.array(v)
    for j in (0, k):
        b = len(v)
        v = np.concatenate([v, v[j * n:(j + 1) * n].mean(0)[None] * [1, 1, 1.03]])
        f += [(j * n + i, b, j * n + (i + 1) % n) if j else (j * n + (i + 1) % n, b, j * n + i) for i in range(n)]
    m.mesh('linen', v, [q[::-1] for q in f], tint=np.array(tint) * r.uniform(0.7, 1.12), at=(at[0], at[1] + h / 2, at[2]), m=turn(('z', tilt), ('y', yaw)))


def bags(wide=2.1, high=8, seed='bags', gone=0.0):
    """A wall of them, laid like bricks with their ends out."""
    m, r = Model(), R(seed)
    h = 0.172
    for j in range(high):
        n = round(wide / 0.34) - j % 2
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.342 + r.uniform(-0.015, 0.015)
            if j > high - 3 and r.random() < 0.18 + gone + 0.2 * (abs(x) > wide * 0.3):
                continue
            sandbag(m, (x, j * h - 0.01, r.uniform(-0.03, 0.03)), r.uniform(-6, 6), r, tilt=r.uniform(-4, 4))
    # One lies where it fell, and has run out.
    sandbag(m, (wide * 0.3, 0, 0.42), 76, r, h=0.13)
    return m


def boulder(m, at, size, r, tint=(1.0, 1.0, 1.0), surf='chalk', n=7, k=5):
    """A lump of rock with flats on it."""
    s = r.uniform(0, 90)
    cuts = r.normal(size=(9, 3))
    cuts /= np.linalg.norm(cuts, axis=1, keepdims=True)
    deep = r.uniform(0.62, 0.92, 9)
    v = [(0, -1, 0)]
    for j in range(1, k):
        t = math.pi * j / k - math.pi / 2
        for i in range(n):
            a = 2 * math.pi * (i + 0.5 * (j % 2)) / n
            v.append((math.cos(t) * math.cos(a), math.sin(t), math.cos(t) * math.sin(a)))
    v.append((0, 1, 0))
    v = np.array(v)
    v *= np.array([1 + 0.22 * noise.noise(Vector((p[0] * 1.6 + s, p[1] * 1.6, p[2] * 1.6))) for p in v])[:, None]
    for c, d in zip(cuts, deep):
        over = np.maximum(v @ c - d, 0)
        v -= over[:, None] * c
    f = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    for j in range(k - 2):
        for i in range(n):
            a, b = 1 + j * n + i, 1 + j * n + (i + 1) % n
            c, d = a + n, b + n
            f += [(a, b, d), (a, d, c)]
    top = len(v) - 1
    f += [(top, top - n + i, top - n + (i + 1) % n) for i in range(n)]
    w = turn(('x', r.uniform(-60, 60)), ('y', r.uniform(0, 360)), ('z', r.uniform(-60, 60)))
    p = (v * np.array(size) / 2) @ w.T + np.array(at)
    # Every flat has its own edge.
    tri = np.array(f)
    q = p[tri]
    g = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    out = np.sign((g * (q.mean(1) - at)).sum(1))
    g *= out[:, None]
    g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    smooth = np.zeros_like(p)
    for a in range(3):
        np.add.at(smooth, tri[:, a], g)
    smooth /= np.maximum(np.linalg.norm(smooth, axis=1, keepdims=True), 1e-9)
    nn = smooth[tri] * 0.45 + g[:, None] * 0.55
    axis = np.abs(g).argmax(1)
    uv = np.stack([np.where(axis == 0, q[..., 2].T, q[..., 0].T).T, np.where(axis == 1, q[..., 2].T, q[..., 1].T).T], -1)
    idx = np.arange(len(tri) * 3).reshape(-1, 3)
    idx[out < 0] = idx[out < 0][:, ::-1]
    m.add(surf, q.reshape(-1, 3), nn.reshape(-1, 3) / np.maximum(np.linalg.norm(nn.reshape(-1, 3), axis=1, keepdims=True), 1e-9), uv.reshape(-1, 2) + r.uniform(0, 3, 2), idx, np.array(tint) * r.uniform(0.82, 1.08))


def spoil():
    """A heap of chalk under a hole in the roof, or beside one in the wall."""
    m, r = Model(), R('spoil')
    n = 16
    v = []
    for j in range(n + 1):
        for i in range(n + 1):
            a, b = i / n * 2 - 1, j / n * 2 - 1
            h = 0.22 * max(0, 1 - (a * a + b * b)) ** 1.2 * (1 + 0.7 * noise.noise(Vector((a * 3, b * 3, 4))))
            v.append((a * 0.95, h - 0.004, b * 0.85))
    f = [(j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1) for j in range(n) for i in range(n) if math.hypot((i + 0.5) / n * 2 - 1, (j + 0.5) / n * 2 - 1) < 1.02]
    m.mesh('trodden', v, f, tint=(1.3, 1.3, 1.28))
    for _ in range(26):
        a, d, s = r.uniform(0, 6.28), abs(r.normal(0, 0.45)), r.uniform(0.07, 0.26)
        boulder(m, (math.cos(a) * d, 0.19 * max(0, 1 - d * d) + s * 0.2, math.sin(a) * d * 0.9), (s * 1.2, s * 0.8, s), r, n=5, k=4)
    return m


def fall(seed='fall', open_=False):
    """What came down on the cart road. Origin: middle of the mouth, front to the room."""
    m, r = Model(), R(seed)
    for i in range(62 if not open_ else 44):
        x = r.uniform(-1.45, 1.45)
        if open_:
            x = math.copysign(0.75 + 0.75 * r.random() ** 1.4, x) if r.random() < 0.72 else x
        z = 1.35 * r.random() ** 1.5 * (1 - 0.3 * abs(x) / 1.45) - 0.25
        top = (2.75 - 1.7 * max(0, z) ** 0.8) if not open_ else (0.3 + 1.0 * max(0, abs(x) - 0.7)) * max(0.2, 1 - 0.5 * max(z, 0))
        y = top * r.random() ** 0.75
        s = (0.34 + 0.55 * r.random()) * (1 if not open_ else 0.72) * (1.15 if y < 1 else 0.95)
        boulder(m, (x * (1 - 0.1 * (y > 1.8)), max(y, s * 0.2), z), (s * 1.25, s * 0.85, s), r)
    if not open_:
        # And behind those, so that nothing shows between them.
        for x in (-0.95, 0, 0.95):
            for y in (0.4, 1.25, 2.1):
                boulder(m, (x, y, -0.55), (1.25, 1.15, 0.9), r)
    # The props that did not hold.
    for x, y, z, a, b, l in ((-0.7, 0.9, 0.75, 38, 14, 2.3), (0.5, 0.55, 1.05, -16, -20, 2.0), (1.0, 1.5, 0.35, 64, 10, 1.9)) if not open_ else ((-1.15, 0.5, 0.6, 58, 14, 1.9), (0.9, 0.16, 1.1, -8, -40, 1.7)):
        m.box('timber', (l, 0.17, 0.17), (x, y, z), turn(('z', a), ('y', b)), 0.015, WOOD, grain=0)
    return m


def charges():
    """Three boxes of it, in the gaps between the stones, wired up."""
    m, r = Model(), R('charges')
    ends = []
    for x, y, z, a, t in ((-0.75, 0.42, 1.02, 12, 6), (0.1, 0.62, 0.98, -8, -4), (0.85, 0.36, 1.0, 20, 3)):
        w = turn(('z', t), ('y', a))
        m.box('timber', (0.36, 0.2, 0.2), (x, y, z), w, 0.006, RAW, grain=0)
        m.box('plain', (0.2, 0.09, 0.004), np.array((x, y, z)) + w @ [0, 0, 0.102], w, 0, (0.5, 0.05, 0.03))
        for s in (-0.09, 0.0, 0.09):
            a_ = np.array((x, y, z)) + w @ [s, 0.1, 0.02]
            m.cyl('plain', a_, a_ + w @ [0, 0.05, 0], 0.016, n=6, tint=(0.45, 0.24, 0.12))
        ends.append(np.array((x, y, z)) + w @ [0.0, 0.15, 0.02])
    for p, q in ((ends[0], ends[1]), (ends[1], ends[2])):
        c = (p + q) / 2 - [0, 0.22, -0.12]
        m.tube('plain', [p, (p + c) / 2 - [0, 0.05, 0], c, (q + c) / 2 - [0, 0.05, 0], q], 0.007, 5, (0.05, 0.045, 0.04), soft=1)
    m.tube('plain', [ends[1], ends[1] + [0.1, -0.2, 0.25], (0.35, 0.02, 1.5), (0.7, 0.012, 1.0)], 0.007, 5, (0.05, 0.045, 0.04), soft=1)
    return m


def heap():
    """How the quarry closes a door: bags, a bedstead, whatever was at hand."""
    m, r = Model(), R('heap')
    for j in range(7):
        n = 6 - j % 2
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.36 + r.uniform(-0.02, 0.02)
            if j < 5 or r.random() < 0.6:
                sandbag(m, (x, j * 0.17 - 0.01, r.uniform(-0.05, 0.05)), r.uniform(-9, 9), r, tilt=r.uniform(-5, 5))
    for a, y, z, l in ((16, 1.35, -0.34, 2.3), (-24, 1.5, 0.35, 2.4), (4, 1.82, -0.3, 2.2), (-6, 0.95, 0.38, 2.2), (82, 1.1, -0.38, 2.1), (76, 1.15, 0.4, 2.0)):
        m.box('timber', (l, 0.16, 0.035), (0.1 * math.sin(a), y, z), turn(('z', a)), 0.004, WOOD, grain=0)
    m.take(Th.borrow('wooden_crate_01', 560, (0.83, 0.42, 0.45), tile=256), (-0.35, 1.18, 0.02), turn(('y', 14), ('z', 5)))
    m.take(Th.borrow('painted_wooden_chair_02', 520, (0.46, 0.95, 0.5), tile=512), (0.5, 1.25, 0.05), turn(('z', 158), ('y', 50)))
    coil(m, (-0.2, 1.3, 0.42), 0.36, 1.6)
    return m


def barbs(m, points, r, every=0.13):
    p = np.asarray(points, float)
    m.tube('iron', p, 0.0032, 3, (0.7, 0.62, 0.55), caps=(False, False))
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    for t in np.arange(every * 0.5, s[-1], every):
        c = np.array([np.interp(t, s, p[:, i]) for i in range(3)])
        d = r.normal(size=3)
        d *= 0.02 / np.linalg.norm(d)
        m.cyl('iron', c - d, c + d, 0.0022, n=3, caps=(False, False), tint=(0.7, 0.62, 0.55))


def coil(m, at, rad, long_, seed='coil', loops=7):
    """Wire that has been dragged out along x."""
    r = R(seed, at)
    t = np.linspace(0, 1, loops * 13)
    a = t * loops * 2 * math.pi
    wob = np.array([noise.noise(Vector((q * 9, at[0], 2))) for q in t])
    barbs(m, np.stack([at[0] + (t - 0.5) * long_ + 0.05 * np.sin(a * 0.5), at[1] + rad * np.sin(a) * (1 + 0.25 * wob), at[2] + rad * np.cos(a) * (1 + 0.25 * wob)], 1), r, 0.16)


def wire():
    """A knife rest: two crosses on a pole, wound round."""
    m, r = Model(), R('wire')
    m.cyl('timber', (-0.98, 0.46, 0), (0.98, 0.46, 0), 0.032, n=7, tint=WOOD)
    ends = []
    for x in (-0.86, 0.86):
        for a in (-1, 1):
            p, q = np.array((x + a * 0.03, 0, -a * 0.38)), np.array((x + a * 0.03, 0.92, a * 0.38))
            m.cyl('timber', p, q, 0.03, 0.026, n=6, tint=WOOD)
            ends += [(p, q)]
    corners = [lambda t, e=e, k=k: (1 - t) * (ends[k][e]) + t * ends[k + 2][e] for k, e in ((0, 0), (0, 1), (1, 0), (1, 1))]
    for c in corners:
        q = np.array([c(t) for t in np.linspace(0, 1, 7)])
        q[1:-1] += r.normal(0, 0.03, (5, 3))
        q[:, 1] = np.maximum(q[:, 1], 0.03)
        barbs(m, q, r)
    coil(m, (0, 0.46, 0), 0.34, 1.7, loops=6)
    return m


def bunk():
    """Two men high. Deal, wire netting, straw."""
    m, r = Model(), R('bunk')
    w, l, h = 0.84, 1.96, 1.72
    for x in (-w / 2, w / 2):
        for z in (-l / 2, l / 2):
            m.box('timber', (0.07, h, 0.07), (x, h / 2, z), None, 0.005, RAW, grain=1)
    for y in (0.36, 1.12):
        for x in (-w / 2, w / 2):
            m.box('timber', (0.035, 0.13, l), (x, y, 0), None, 0.004, RAW, grain=2)
        for z in (-l / 2, l / 2):
            m.box('timber', (w, 0.13, 0.035), (0, y, z), None, 0.004, RAW, grain=0)
        for i in range(11):
            z = -l / 2 + l * (i + 0.5) / 11
            m.cyl('iron', (-w / 2, y - 0.02 - 0.015 * math.sin(i), z), (w / 2, y - 0.02, z + 0.05), 0.003, n=3, caps=(False, False))
        Th.pad(m, (w - 0.08, 0.1, l - 0.1), (0, y + 0.05, 0), tint=(0.62, 0.55, 0.38) if y > 1 else (0.5, 0.45, 0.34), sag=0.05, seed=int(y * 9), n=(7, 11))
        # A pack for a pillow and what is left of a blanket.
        Th.pad(m, (0.5, 0.14, 0.26), (0.05, y + 0.15, -0.78), tint=(0.42, 0.44, 0.42), sag=0.02, seed=int(y * 5), n=(6, 5), puff=0.2)
    m.box('timber', (w, 0.09, 0.035), (0, h - 0.06, -l / 2), None, 0.004, RAW, grain=0)
    for y in (0.75,):
        for z in (-0.35, 0.05):
            m.box('timber', (0.045, 0.045, 0.02), (w / 2 + 0.03, y, z), None, 0.003, RAW)
    under = Model()
    for y in (1.12,):
        under.box('x', (w + 0.03, 0.24, l), (0, y + 0.02, 0))
    v, f, uv = cloth_over(Th.solidify(under), (1.36, 1.25), 1.42, (18, 18), 50, seed=5, centre=(0.24, 0.34), bend=0.8)
    solid_cloth(m, 'linen', v, f, uv, 0.008, (0.3, 0.33, 0.36))
    m.lathe('steel', [(0.0, 0.0), (0.05, 0.0), (0.05, 0.14), (0.053, 0.14), (0.053, 0.0)], 9, at=(-w / 2 + 0.02, 0.78, l / 2 + 0.06), tint=(0.7, 0.75, 0.7))
    return m


def shells():
    """Stacked and never sent over."""
    m, r = Model(), R('shells')
    body = [(0, 0), (0.052, 0), (0.0525, 0.3), (0.042, 0.42), (0.018, 0.52), (0, 0.54)]
    m.box('timber', (1.3, 0.05, 0.07), (0, 0.025, -0.14), None, 0.004, WOOD, grain=0)
    m.box('timber', (1.3, 0.05, 0.07), (0, 0.025, 0.14), None, 0.004, WOOD, grain=0)
    d = 0.112
    for j in range(9):
        n = 11 - j
        if j > 6:
            n -= 2
        for i in range(n):
            x, y = (i - (n - 1) / 2) * d, 0.105 + j * d * 0.87
            flip = 1 if (i + j) % 2 else -1
            w = turn(('x', 90 * flip), ('y', r.uniform(-1, 1)))
            m.lathe('iron', body, 7, at=(x, y, -0.27 * flip), m=w, tint=np.array((0.62, 0.68, 0.6)) * r.uniform(0.8, 1.15))
            m.lathe('steel', [(0.0555, 0.05), (0.0555, 0.072)], 7, at=(x, y, -0.27 * flip), m=w, tint=BRASS)
    for x in (-0.64, 0.64):
        m.box('timber', (0.06, 0.9, 0.07), (x, 0.45, 0), turn(('z', 0)), 0.004, WOOD, grain=1)
    return m


def coins():
    """A long table. Every stack is as high as the one beside it should be."""
    m, r = Model(), R('coins')
    w, d, y = 1.88, 0.74, 0.76
    m.box('timber', (w, 0.04, d), (0, y - 0.02, 0), None, 0.006, (0.8, 0.62, 0.48), grain=0)
    m.box('leather', (w - 0.12, 0.004, d - 0.12), (0, y + 0.001, 0), None, 0.0, (0.4, 0.75, 0.5))
    for x in (-w / 2 + 0.08, w / 2 - 0.08):
        for z in (-d / 2 + 0.08, d / 2 - 0.08):
            m.box('timber', (0.07, y - 0.04, 0.07), (x, (y - 0.04) / 2, z), None, 0.006, (0.7, 0.55, 0.42), grain=1)
    for z in (-d / 2 + 0.08, d / 2 - 0.08):
        m.box('timber', (w - 0.2, 0.1, 0.022), (0, y - 0.09, z), None, 0.004, (0.7, 0.55, 0.42), grain=0)
    for i in range(20):
        for j in range(5):
            x, z = -0.82 + i * 0.0863, -0.24 + j * 0.082
            h = 0.105 if (i * 5 + j) % 23 else 0.045
            if i == 12 and j > 1:
                continue
            t = np.array((1.75, 1.4, 0.75) if j < 2 else (1.55, 1.55, 1.5)) * r.uniform(0.85, 1.1)
            x += r.uniform(-0.0015, 0.0015)
            m.lathe('steel', [(0.018, 0), (0.0186, h * 0.5), (0.0178, h), (0, h)], 7, at=(x, y + 0.003, z), tint=t)
    # The book it all goes into, and a pen that is still wet.
    m.box('leather', (0.5, 0.02, 0.33), (0.22, y + 0.012, 0.21), turn(('y', 2)), 0.004, (0.5, 0.3, 0.24))
    m.box('plain', (0.47, 0.024, 0.3), (0.22, y + 0.02, 0.21), turn(('y', 2)), 0.008, (0.72, 0.67, 0.54))
    for k in range(9):
        for s in (-1, 1):
            m.box('plain', (0.17, 0.001, 0.003), (0.22 + s * 0.115, y + 0.0325, 0.1 + k * 0.026), turn(('y', 2)), 0, (0.07, 0.06, 0.09))
    m.cyl('timber', (0.36, y + 0.037, 0.3), (0.5, y + 0.042, 0.22), 0.004, n=5)
    m.lathe('glass', [(0, 0.05), (0.02, 0.05), (0.028, 0.03), (0.03, 0.0)], 8, at=(0.62, y + 0.002, 0.24), tint=(0.03, 0.03, 0.05))
    return m


def geophone():
    """An ear for listening through rock."""
    m = Model()
    for a in (30, 150, 270):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        m.cyl('timber', (c * 0.33, 0, s * 0.33), (c * 0.05, 0.82, s * 0.05), 0.017, n=6, tint=WOOD)
    m.lathe('steel', [(0.06, 0.0), (0.06, 0.04), (0.02, 0.05), (0.02, 0.12)], 10, at=(0, 0.8, 0), tint=IRON)
    # The horn: a trumpet of zinc, mouth to the wall.
    prof = [(0.025, -0.42), (0.03, -0.25), (0.05, -0.05), (0.1, 0.12), (0.19, 0.25), (0.31, 0.33), (0.315, 0.335), (0.3, 0.325), (0.18, 0.24), (0.09, 0.1), (0.04, -0.06), (0.0, -0.1)]
    m.lathe('steel', prof, 18, at=(0, 0.98, 0), m=turn(('x', 96)), tint=(1.1, 1.05, 0.95))
    m.tube('leather', [(0, 1.02, -0.42), (0.02, 0.95, -0.55), (0.12, 0.6, -0.5), (0.2, 0.45, -0.3), (0.24, 0.5, -0.1)], 0.011, 6, (0.8, 0.6, 0.5), soft=2)
    for s in (-0.04, 0.04):
        m.lathe('plain', [(0.03, 0), (0.034, 0.01), (0.02, 0.025), (0, 0.027)], 9, at=(0.24 + s, 0.5, -0.09), m=turn(('z', -90 if s > 0 else 90)), tint=(0.05, 0.04, 0.04))
    return m


def plunger():
    """The box that does it, on a crate. The handle is a model of its own."""
    m = Model()
    m.take(Th.borrow('wooden_crate_01', 560, (0.6, 0.42, 0.5), tile=256), (0, 0, 0))
    y = 0.42
    m.box('timber', (0.24, 0.3, 0.17), (0, y + 0.15, 0.02), None, 0.008, (0.75, 0.55, 0.42), grain=1)
    m.box('steel', (0.25, 0.02, 0.18), (0, y + 0.305, 0.02), None, 0.004, BRASS)
    for h in (0.05, 0.25):
        m.box('iron', (0.248, 0.022, 0.178), (0, y + h, 0.02), None, 0.002)
    m.lathe('steel', [(0.022, 0), (0.022, 0.025), (0.012, 0.03)], 10, at=(0, y + 0.31, 0.02), tint=BRASS)
    for x in (-0.08, 0.08):
        m.lathe('steel', [(0.012, 0), (0.016, 0.01), (0.012, 0.03), (0, 0.032)], 8, at=(x, y + 0.31, 0.07), tint=BRASS)
        m.tube('plain', [(x, y + 0.33, 0.07), (x * 1.3, y + 0.3, 0.15), (x * 1.2, y - 0.1, 0.27), (0.05, 0.02, 0.32), (0.1, 0.012, 0.5)], 0.006, 5, (0.05, 0.045, 0.04), soft=1)
    m.box('plain', (0.14, 0.06, 0.003), (0, y + 0.16, 0.107), None, 0, (0.6, 0.55, 0.42))
    return m


def plunger_handle():
    """Origin: where the rod goes into the box."""
    m = Model()
    m.cyl('steel', (0, -0.24, 0), (0, 0.03, 0), 0.008, n=8, tint=(1.5, 1.4, 1.2))
    m.cyl('timber', (-0.13, 0.04, 0), (0.13, 0.04, 0), 0.016, n=9, tint=(0.8, 0.6, 0.45))
    m.cyl('steel', (-0.02, 0.04, 0), (0.02, 0.04, 0), 0.02, n=9, tint=BRASS)
    return m


def rope():
    """It came down after you."""
    m, r = Model(), R('rope')
    t = np.linspace(0, 1, 150)
    a = t * 9.3 * 2 * math.pi
    rad = 0.2 + 0.16 * np.array([noise.noise(Vector((q * 7, 1, 1))) for q in t]) + 0.1 * t
    y = 0.018 + 0.1 * np.abs(np.array([noise.noise(Vector((q * 23, 4, 1))) for q in t])) * (1 - t) + 0.05 * (1 - t)
    p = np.stack([rad * np.cos(a), y, rad * np.sin(a) * 0.85], 1)
    tail = np.array([p[-1] + [0.1 * k, -0.01, 0.12 * k + 0.05 * math.sin(k)] for k in range(1, 7)])
    tail[:, 1] = 0.017
    m.tube('linen', np.concatenate([p, tail]), 0.016, 5, (0.95, 0.76, 0.48))
    # Cut, not torn.
    e = tail[-1]
    for k in range(6):
        d = np.array([0.1 + 0.03 * k, 0.01 * k, 0.12 - 0.03 * k])
        m.tube('linen', [e, e + d * 0.35], 0.004, 3, (1.0, 0.82, 0.55))
    return m


def skin(m, rings, tint=(1.0, 1.0, 1.0)):
    """An open sheet that shows its front to the room."""
    m.loft('chalk', rings, tint, closed=False)
    p = m.parts[-1]
    if p['n'][:, 2].sum() < 0:
        p['n'] = -p['n']
        p['f'] = np.asarray(p['f'])[:, ::-1].copy()


# --- cut into the chalk ----------------------------------------------------------------------
def carved(m, at, size, helmet=True, blank=False, turned=0.0, seed=0, flat=0.42, fine=1500):
    """A face out of the wall. `size` is from chin to crown."""
    src = Th.borrow('marble_bust_01', fine, None, tile=256)
    v = np.concatenate([p['v'] for p in src.parts])
    lo, hi = v.min(0), v.max(0)
    tall = hi[1] - lo[1]
    head = lo[1] + tall * 0.44
    k = size / (hi[1] - head)
    w = turn(('y', turned))
    mid = np.array([(lo[0] + hi[0]) / 2, 0, 0])
    band = v[(v[:, 1] > head)]
    mid[0], mid[2] = band[:, 0].mean(), band[:, 2].mean()
    for p in src.parts:
        q = (p['v'] - mid) @ w.T
        nn = p['n'] @ w.T
        # From the collar up, and only the half that looks into the room.
        keep = (p['v'][p['f']][..., 1].max(1) > lo[1] + tall * 0.2) & (q[p['f']][..., 2].max(1) > -0.02)
        f = p['f'][keep]
        if not len(f):
            continue
        used, f = np.unique(f, return_inverse=True)
        q, nn = q[used].copy(), nn[used].copy()
        q[:, 1] -= head
        low = np.clip(-q[:, 1] / (tall * 0.24), 0, 1)
        q[:, 2] = np.maximum(q[:, 2], -0.03) * flat * (1 - 0.8 * low ** 2)
        if blank:
            # Somebody has not been finished, or has been rubbed out again.
            c = np.array([0, tall * 0.26])
            d = np.linalg.norm((q[:, :2] - c) / [tall * 0.15, tall * 0.21], axis=1)
            s = np.clip(1.25 - d, 0, 1)
            q[:, 2] = q[:, 2] * (1 - s) + s * tall * 0.085
            nn = nn * (1 - s[:, None]) + s[:, None] * [0, 0, 1]
        nn[:, 2] /= flat
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        q = q * k + at
        m.add('chalk', q, nn, q[:, :2] + seed, f.reshape(-1, 3), np.array((0.98, 0.97, 0.95)) * (1 - 0.35 * low[:, None]))
    if helmet:
        top = (hi[1] - head) * k
        c = np.array(at) + [0, top * 0.72, 0]
        a = np.linspace(0, math.pi, 13)
        rings = []
        for t, rr, zz in ((0.0, 0.5, 0.3), (0.02, 0.62, 0.4), (0.05, 0.6, 0.38), (0.07, 0.46, 0.29), (0.25, 0.44, 0.27), (0.4, 0.35, 0.2), (0.5, 0.2, 0.1), (0.53, 0.0, 0.0)):
            rings.append([c + top * np.array((math.cos(q) * rr, t, math.sin(q) * zz * flat / 0.42)) for q in a])
        skin(m, rings, (0.98, 0.97, 0.95))
        skin(m, [[c + top * np.array((s * 0.035, 0.12 + 0.44 * math.sin(q), (0.3 * math.cos(q) + 0.05) * flat / 0.42)) for q in np.linspace(0, math.pi / 2, 8)] for s in (-1, 1)])


def relief0():
    m = Model()
    carved(m, (0, 1.42, 0), 0.4)
    m.box('chalk', (0.62, 0.05, 0.07), (0, 1.16, 0.02), None, 0.015)
    return m


def relief1():
    m = Model()
    carved(m, (-0.29, 1.4, 0), 0.36, turned=26, seed=1)
    carved(m, (0.27, 1.46, 0), 0.36, helmet=False, turned=-22, seed=2)
    return m


def relief2():
    """Over the altar: somebody in a long veil, holding out her hands. Taller than she was."""
    m = Model()
    a = np.linspace(0, math.pi, 23)
    rings = []
    for y, w, d in ((1.0, 0.5, 0.16), (1.3, 0.46, 0.17), (1.8, 0.4, 0.17), (2.3, 0.36, 0.17), (2.72, 0.37, 0.17), (2.95, 0.33, 0.15), (3.05, 0.22, 0.14), (3.12, 0.19, 0.14)):
        rings.append([(math.cos(q) * w, y, math.sin(q) * d * (1 + 0.24 * math.sin(q * 13 + y * 1.6) * (1 if y < 2.8 else 0.25)) - 0.01) for q in a])
    skin(m, rings)
    carved(m, (0, 3.13, 0.05), 0.34, helmet=False, blank=True, seed=4, flat=0.5)
    # The veil stands off the head all round.
    hood = []
    for t, w, z in ((0.0, 0.24, 0.05), (0.02, 0.25, 0.2), (0.05, 0.19, 0.215), (0.1, 0.17, 0.12)):
        hood.append([(math.cos(q) * w, 3.02 + math.sin(q) * (0.56 - t * 0.6) if 0 < q < math.pi else 3.02, z) for q in np.linspace(-0.08, math.pi + 0.08, 19)])
    skin(m, hood)
    for s in (-1, 1):
        m.tube('chalk', [(s * 0.32, 2.7, 0.1), (s * 0.42, 2.35, 0.17), (s * 0.4, 2.1, 0.3), (s * 0.36, 2.02, 0.42)], 0.055, 8, soft=1)
        m.lathe('chalk', [(0, 0), (0.045, 0.02), (0.04, 0.08), (0.015, 0.15), (0, 0.16)], 8, at=(s * 0.35, 2.0, 0.44), m=turn(('x', 62)), squash=(1, 0.5))
    # An arch cut round her.
    ring = [(math.cos(q) * 0.86, 2.75 + math.sin(q) * 1.05) for q in np.linspace(0, math.pi, 17)]
    path = [(0.86, 1.0)] + ring + [(-0.86, 1.0)]
    for w, z in ((0.0, 0.07),):
        rows = [[(x * k, 1.0 + (y - 1.0) * (1 + (k - 1) * 0.6), zz) for x, y in path] for k, zz in ((1.0, 0.0), (1.0, z), (1.1, z), (1.1, 0.0))]
        skin(m, rows)
    return m


def relief3():
    """The second section, all of it, and some who were not in it."""
    m, r = Model(), R('platoon')
    for j in range(3):
        for i in range(5):
            carved(m, (-1.0 + i * 0.5 + 0.12 * (j % 2) + r.uniform(-0.03, 0.03), 0.98 + j * 0.5 + r.uniform(-0.02, 0.02), 0), 0.27 + r.uniform(-0.02, 0.02), helmet=(i * 3 + j) % 4 != 1, blank=(i, j) in ((3, 0), (1, 2)), turned=r.uniform(-24, 24), seed=i + j * 7, flat=0.4, fine=620)
    return m


def truck():
    """A flat car for the rails, and what they brought on it under a sheet."""
    m = Model()
    m.box('timber', (1.0, 0.07, 1.7), (0, 0.36, 0), None, 0.006, WOOD, grain=2)
    for x in (-0.38, 0.38):
        m.box('iron', (0.06, 0.1, 1.74), (x, 0.28, 0), None, 0.006, IRON)
    for z in (-0.5, 0.5):
        m.cyl('iron', (-0.36, 0.17, z), (0.36, 0.17, z), 0.025, n=7)
        for x in (-0.3, 0.3):
            m.cyl('iron', (x - 0.025, 0.17, z), (x + 0.025, 0.17, z), 0.155, n=14)
            m.cyl('iron', (x - np.sign(x) * 0.03, 0.17, z), (x - np.sign(x) * 0.018, 0.17, z), 0.18, n=14)
    under = Model()
    under.box('x', (0.98, 0.1, 1.68), (0, 0.36, 0))
    under.take(Th.corpse(0.42, 0.0, 1.55), (-0.24, 0, 0))
    under.take(Th.corpse(0.42, 0.02, 1.5), (0.26, 0, 0.02), turn(('y', 180)))
    under.take(Th.corpse(0.62, 0.0, 1.5), (0.02, 0, 0.0))
    Th.shroud(m, under, (1.62, 2.1), 1.3, 41, tint=(0.44, 0.45, 0.36), blood=0.16, bend=0.35, grid=(28, 36))
    m.tube('linen', [(-0.56, 0.4, -0.35), (-0.4, 0.86, -0.33), (0, 0.94, -0.34), (0.4, 0.86, -0.33), (0.56, 0.4, -0.35)], 0.011, 5, (0.8, 0.64, 0.42), soft=1)
    m.tube('linen', [(-0.56, 0.4, 0.42), (-0.4, 0.84, 0.4), (0, 0.9, 0.4), (0.4, 0.84, 0.41), (0.56, 0.4, 0.42)], 0.011, 5, (0.8, 0.64, 0.42), soft=1)
    return m


def runs(m, r, P):
    """Cables along the German side, roots where the roof is thin."""
    rid, h, x0, x1, z0, z1 = r['id'], r['h'], r['x0'], r['x1'], r['z0'], r['z1']
    for l in P['lamps']:
        if l['room'] != rid:
            continue
        q = R('flex', l['id'])
        m.cyl('plain', (l['x'], l['y'] + 0.2, l['z']), (l['x'], h - 0.02, l['z']), 0.007, n=4, tint=(0.06, 0.05, 0.045), caps=(False, False))
        # To the nearest long wall, in loops between porcelain knobs.
        z = z0 if l['z'] - z0 < z1 - l['z'] else z1
        n = max(2, round(abs(z - l['z']) / 1.1))
        path = []
        for i in range(n + 1):
            c = l['z'] + (z - l['z']) * i / n
            path.append((l['x'], h - 0.07, c))
            if i < n:
                path.append((l['x'] + q.uniform(-0.04, 0.04), h - 0.2, c + (z - l['z']) / n / 2))
            if i:
                m.lathe('glaze', [(0.0, 0.0), (0.022, 0.0), (0.014, 0.018), (0.022, 0.036), (0.018, 0.05), (0, 0.05)], 8, at=(l['x'], h - 0.1, c - np.sign(z - l['z']) * 0.03 * (i == n)), tint=(1.2, 1.2, 1.15))
        m.tube('plain', path, 0.007, 4, (0.06, 0.05, 0.045), soft=1)
    for g in P['gaps']:
        if g['room'] != rid:
            continue
        q = R('roots', g['id'])
        for k in range(9):
            a, d = q.uniform(0, 6.28), q.uniform(0.2, 0.62)
            p = np.array([g['x'] + math.cos(a) * d, h + q.uniform(0.1, 0.4), g['z'] + math.sin(a) * d * 0.9])
            path = [p]
            for i in range(4):
                p = p + [q.uniform(-0.09, 0.09), -q.uniform(0.14, 0.3), q.uniform(-0.09, 0.09)]
                path.append(p)
            m.tube('plain', path, q.uniform(0.004, 0.011), 4, (0.12, 0.085, 0.055), soft=1)


KINDS = {
    'bunk': (bunk, 'bunk'), 'bags': (bags, 'bags'), 'wire': (wire, 'wire'), 'shells': (shells, 'shells'), 'coins': (coins, 'coins'), 'geophone': (geophone, 'geophone'), 'plunger': (plunger, 'plunger'), 'coil': (rope, 'coil'),
    'relief0': (relief0, 'relief0'), 'relief1': (relief1, 'relief1'), 'relief2': (relief2, 'relief2'), 'relief3': (relief3, 'relief3'), 'spoil': (spoil, 'spoil'), 'truck': (truck, 'truck'),
    'fall': (fall, 'fall'), 'fallen': (lambda: fall('fallen', True), None), 'charges': (charges, None), 'heapQ': (heap, None), 'plungerT': (plunger_handle, None),
}
FLOORLESS = {'relief0', 'relief1', 'relief2', 'relief3', 'plungerT', 'charges'}
