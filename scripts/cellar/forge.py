"""Metal and wood by outline: every piece is drawn once and built twice, fine
enough to sculpt and light enough to carry. Shared by pistol.py and longarms.py.
Game space: muzzle to -Z, Y up, metres.
"""
from flesh import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon


def line(points, steps):
    """A closed curve through (z, y) points; a third value keeps the corner."""
    p = np.array([q[:2] for q in points], float)
    hard = [len(q) > 2 for q in points]
    n, out = len(p), []
    way = lambda a, b: (b - a) / max(1e-9, np.linalg.norm(b - a))
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        l = np.linalg.norm(b - a)
        ta = way(a, b) if hard[i] else way(p[i - 1], b)
        tb = way(a, b) if hard[(i + 1) % n] else way(a, p[(i + 2) % n])
        for k in range(1 if hard[i] and hard[(i + 1) % n] else steps):
            t = k / steps
            out.append((2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * l * ta + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * l * tb)
    return np.array(out)


def shrink(q, k):
    """Every side of a closed outline moved in by k."""
    d = np.roll(q, -1, 0) - q
    d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True))
    area = 0.5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
    nrm = np.stack([-d[:, 1], d[:, 0]], 1) * (1 if area > 0 else -1)
    before = np.roll(nrm, 1, 0)
    return q + k * (nrm + before) / np.maximum(0.55, 1 + (nrm * before).sum(1, keepdims=True))


def moved(m, y=0.0, z=0.0):
    m.v = m.v + [0, y, z]
    return m


Mesh.moved = moved


def volume(m):
    v, f = m.v, m.f
    return ((v[f[:, 0]] * np.cross(v[f[:, 1]], v[f[:, 2]])).sum() + (v[f[:, 0]] * np.cross(v[f[:, 2]], v[f[:, 3]])).sum()) / 6


def right_way(m):
    if volume(m) < 0:
        m.f = m.f[:, ::-1]
        m.f = np.where((m.f[:, :1] == m.f[:, 1:2]), np.roll(m.f, -2, 1), m.f)
    return m


def slab(points, width, bevel, fine, deep=None, steps=(3, 7), segs=(2, 5), off=0.0, way='x'):
    """An outline with a thickness and rounded edges. `bevel` goes in from the
    side, `deep` down from the face. Outlines are (z, y) with the thickness
    across; way 'y': (z, x), thick upwards; way 'z': (x, y), thick along the gun."""
    o = line(points, steps[fine])
    s = segs[fine]
    deep = deep or bevel
    half = (width(o[:, 0], o[:, 1]) if callable(width) else np.full(len(o), float(width))) / 2
    n = len(o)
    rows = []
    for side in (-1, 1):
        run = []
        for k in range(s + 1):
            t = k / s * np.pi / 2
            q = shrink(o, bevel * (1 - np.sin(t)))
            run.append(np.stack([side * (half - deep * (1 - np.cos(t))) + off, q[:, 1], q[:, 0]], 1))
        rows += run if side < 0 else run[::-1]
    f = []
    for a in range(len(rows) - 1):
        i, j = np.arange(n), (np.arange(n) + 1) % n
        f += np.stack([a * n + i, a * n + j, (a + 1) * n + j, (a + 1) * n + i], 1).tolist()
    # The two faces.
    cap = [tuple(q) for q in tessellate_polygon([[Vector((p[2], p[1], 0)) for p in rows[0]]])]
    first = rows[0]
    area = sum((first[b, 2] - first[a, 2]) * (first[c, 1] - first[a, 1]) - (first[c, 2] - first[a, 2]) * (first[b, 1] - first[a, 1]) for a, b, c in cap)
    loop = np.sum(first[:, 2] * np.roll(first[:, 1], -1) - np.roll(first[:, 2], -1) * first[:, 1])
    assert abs(abs(area) - abs(loop)) < 0.02 * abs(loop), ('leaks', points[:2], area, loop)
    if area * loop < 0:
        cap = [q[::-1] for q in cap]
    last = (len(rows) - 1) * n
    f += [(c, b, a, a) for a, b, c in cap] + [(last + a, last + b, last + c, last + c) for a, b, c in cap]
    return right_way(Mesh(np.concatenate(rows)[:, dict(x=[0, 1, 2], y=[1, 0, 2], z=[2, 1, 0])[way]], np.array(f)))


def smoothly(x, y, at):
    """A curve through every point that never swings past them."""
    h = np.diff(x)
    d = np.diff(y, axis=0) / h[:, None]
    same = d[:-1] * d[1:] > 0
    a, b = (2 * h[1:] + h[:-1])[:, None], (h[1:] + 2 * h[:-1])[:, None]
    m = np.zeros_like(y)
    m[1:-1] = np.where(same, (a + b) / (a / np.where(same, d[:-1], 1) + b / np.where(same, d[1:], 1)), 0)
    m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(x, at) - 1, 0, len(x) - 2)
    H = h[i][:, None]
    t = (at - x[i])[:, None] / H
    return (2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * H * m[i] + (3 * t ** 2 - 2 * t ** 3) * y[i + 1] + (t ** 3 - t ** 2) * H * m[i + 1]


def loft(rows, fine, n=(16, 72), along=(2, 9), off=0.0):
    """A stock or a frame from its cross-sections, front to back:
    (z, top, bottom, half width, how square, how narrow on top)."""
    r = np.array([(list(q) + [2.5, 1.0][len(q) - 4:])[:6] for q in rows], float)
    k = along[fine]
    z = np.concatenate([np.linspace(a, b, k, endpoint=False) for a, b in zip(r[:-1, 0], r[1:, 0])] + [r[-1:, 0]])
    q = smoothly(r[:, 0], r[:, 1:], z)
    m = n[fine]
    a = (np.arange(m) + 0.5) / m * 2 * np.pi
    c, s = np.cos(a), np.sin(a)
    v = []
    for zz, (top, low, half, square, slim) in zip(z, q):
        rad = (np.abs(c) ** square + np.abs(s) ** square) ** (-1 / square)
        up = s * rad
        v.append(np.stack([half * c * rad * (1 + (slim - 1) * np.maximum(0, up)) + off, (top + low) / 2 + (top - low) / 2 * up, 0 * a + zz], 1))
    f = [(j * m + i, j * m + (i + 1) % m, (j + 1) * m + (i + 1) % m, (j + 1) * m + i) for j in range(len(z) - 1) for i in range(m)]
    e = len(z) * m
    v += [v[0].mean(0)[None], v[-1].mean(0)[None]]
    f += [(e, (i + 1) % m, i, i) for i in range(m)] + [(e + 1, e - m + i, e - m + (i + 1) % m, e - m + (i + 1) % m) for i in range(m)]
    return right_way(Mesh(np.concatenate(v), np.array(f)))


def arc(r, a, b, n, at=(0, 0)):
    """Corners on a circle, degrees from the right, counter-clockwise."""
    t = np.radians(np.linspace(a, b, n))
    return [(at[0] + r * np.cos(q), at[1] + r * np.sin(q), 1) for q in t]


def hose(path, r, fine, n=(8, 24), every=(0.006, 0.0015)):
    """A bent rod."""
    return right_way(Mesh(*kit.tube([list(q) for q in path], r, n[fine], every[fine])))


def turned(profile, at, fine, n=(20, 72), axis='z'):
    """[(along, radius)] turned about the bore, or about x for pins."""
    if profile[0][1] > 0.0005 and profile[-1][1] > 0.0005:
        profile = [*profile, profile[0]]      # a ring is closed on its inside too
    v, f = kit.lathe([(r, z) for z, r in profile], n[fine])
    v = np.asarray(v)
    if axis != 'z':
        v = v[:, dict(x=[2, 0, 1], y=[0, 2, 1])[axis]]
    # Points that share the middle become one.
    q = [tuple(c) for c in f]
    m = Mesh(v + np.asarray(at), q)
    return m if volume(m) > 0 else right_way(m)


def band(path, thick):
    """A closed outline round a strip of metal along a path."""
    p = line([(*q, 1) if i in (0, len(path) - 1) else q for i, q in enumerate(path)], 6)
    p = p[:(len(path) - 1) * 6 + 1]
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    side = np.stack([-t[:, 1], t[:, 0]], 1) * thick / 2
    return np.concatenate([p + side, (p - side)[::-1]])


def glue(ms):
    v, f, k = [], [], 0
    for m in ms:
        v.append(m.v)
        f.append(m.f + k)
        k += len(m.v)
    return Mesh(np.concatenate(v), np.concatenate(f))


def cast(m, voxel):
    """One solid out of many that run into each other, evenly divided."""
    ob = kit.make('cast', m.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in m.f.tolist()])
    r = ob.modifiers.new('r', 'REMESH')
    r.mode, r.voxel_size, r.adaptivity = 'VOXEL', voxel, 0.0
    v, f = kit.data(ob)
    bpy.data.objects.remove(ob)
    m = Mesh(v, [tuple(q) if len(q) == 4 else tuple(q) + (q[-1],) for q in f])
    return right_way(m)


def even(m, times, amount=0.5):
    """Quick smoothing for big meshes."""
    f = m.f
    a = np.concatenate([f[:, 0], f[:, 1], f[:, 2], f[:, 3]])
    b = np.concatenate([f[:, 1], f[:, 2], f[:, 3], f[:, 0]])
    a, b = np.concatenate([a, b]), np.concatenate([b, a])
    n = len(m.v)
    deg = np.maximum(1, np.bincount(a, minlength=n))[:, None]
    v = m.v.copy()
    for _ in range(times):
        acc = np.stack([np.bincount(a, weights=v[b, k], minlength=n) for k in range(3)], 1)
        v += (acc / deg - v) * amount
    return v


def proud(m, times):
    """How far each point stands out of its softened surroundings, 0..1 by rank
    at the top and at the bottom: edges and corners."""
    d = ((m.v - even(m, times)) * m.normals()).sum(1)
    hi, lo = np.percentile(d, 99), np.percentile(d, 1)
    return np.clip(d / max(1e-9, hi), 0, 1), np.clip(d / min(-1e-9, lo), 0, 1)


def thin(low, high, buried=0.0013):
    """Triangles of the light version, without those inside the solid."""
    tri = np.concatenate([low.f[:, [0, 1, 2]], low.f[low.f[:, 2] != low.f[:, 3]][:, [0, 2, 3]]])
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    a, b, c = (low.v[tri[:, k]] for k in range(3))
    big = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-11
    tri, a, b, c = tri[big], a[big], b[big], c[big]
    n = np.cross(b - a, c - a)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    q = high.f
    t = BVHTree.FromPolygons(high.v.tolist(), [tuple(k) if k[2] != k[3] else tuple(k[:3]) for k in q.tolist()])

    def inside(p):
        out = np.zeros(len(p), bool)
        for i, x in enumerate(p):
            at, m, _, d = t.find_nearest(Vector(x))
            out[i] = d > buried and (Vector(x) - at).dot(m) < 0
        return out

    hid = np.ones(len(tri), bool)
    for wa, wb in ((1 / 3, 1 / 3), (0.9, 0.05), (0.05, 0.9), (0.05, 0.05), (0.47, 0.47), (0.06, 0.47), (0.47, 0.06)):
        hid &= inside(a * wa + b * wb + c * (1 - wa - wb) + n * 0.0002)
    tri = tri[~hid]
    used, back = np.unique(tri, return_inverse=True)
    return low.v[used], back.reshape(-1, 3)


def simple(m, tris):
    """For shapes that are one closed skin, collapsing works well."""
    ob = kit.make('simple', m.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in m.f.tolist()])
    w = ob.modifiers.new('w', 'WELD')
    w.merge_threshold = 0.00002
    ob.modifiers.new('t', 'TRIANGULATE')
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = tris / (2 * len(m.f))
    v, f = kit.data(ob)
    bpy.data.objects.remove(ob)
    return v, np.array([q for q in f if len(q) == 3])


# --- what forty years of holsters have done to it ----------------------------------------
def steel(m, tone, seed, worn=0.75, rust=0.3, rough=0.30, wide=10):
    """Blued once, then carried through mud and wiped with a sleeve."""
    p = m.v
    out, dent = proud(m, wide)
    mid, small = fbm(p, 55, 4, seed=seed), fbm(p, 420, 2, seed=seed + 1)
    blue = Paint(len(p), tone, rough)
    # The blue has gone brown in patches, thin where hands have been.
    blue.lay(0.7 * step(-0.05, 0.45, mid), np.array(hexa(tone)) * [1.9, 1.75, 1.55], rough + 0.05)
    bloom = fbm(p, 85, 4, seed=seed + 5) + 0.35 * fbm(p, 520, 3, 0.7, seed=seed + 4)
    blue.lay(rust * (0.45 * step(-0.05, 0.30, bloom) + 0.55 * step(0.22, 0.45, bloom)), 0x3d2416, 0.72)
    blue.lay(0.5 * rust * step(0.3, 0.6, fbm(p, 260, 3, seed=seed + 6)), 0x5a3018, 0.85)
    rubbed = step(-0.35, 0.30, fbm(p, 36, 3, seed=seed + 7) + 0.45 * small)
    blue.lay(worn * step(0.22, 0.75, out) * (0.22 + 0.78 * rubbed), 0x7d8184, 0.25)
    blue.lay(0.75 * step(0.25, 0.9, dent), 0x090807, 0.85)
    # Fine scratches along it.
    s = fbm(p * [1.6, 1.6, 0.09], 900, 2, seed=seed + 9)
    blue.lay(0.3 * step(0.56, 0.72, s) * step(-0.2, 0.4, mid), 0x6c7073, 0.28)
    m.push(0.00005 * mid + 0.00002 * small - 0.00004 * step(0.56, 0.72, s))
    blue.r = np.clip(blue.r + 0.08 * mid + 0.05 * small, 0.16, 0.95)
    return blue


def wood(m, seed, tone=0x3d2617, worn=0.5, rough=0.46, wide=16, up=None):
    """Walnut, dark from oil and hands. The grain runs along the gun, or upwards
    where `up` says so."""
    p = m.v if up is None else np.where(up[:, None], m.v[:, [0, 2, 1]], m.v)
    w1, w2 = fbm(p * [1, 1, 0.22], 16, 3, seed=seed), fbm(p * [1, 1, 0.22], 16, 3, seed=seed + 3)
    r = np.hypot(p[:, 0] + 0.035 + 0.010 * w1, p[:, 1] + 0.11 + 0.06 * p[:, 2] + 0.010 * w2) / 0.0046
    ring = (r + 0.12 * fbm(p * [1, 1, 0.1], 120, 2, seed=seed + 4)) % 1
    late = ring ** 2.5 * step(1.0, 0.93, ring)
    pore = step(0.26, 0.52, fbm(p * [1, 1, 0.05], 760, 2, seed=seed + 6)) * (0.45 + 0.55 * step(0.8, 0.2, ring))
    big, mid, small = fbm(p * [1, 1, 0.4], 13, 3, seed=seed + 8), fbm(p, 60, 4, seed=seed + 9), fbm(p, 330, 3, seed=seed + 10)
    out, dent = proud(m, wide)
    paint = Paint(len(p), tone, rough)
    base = hexa(tone)
    paint.lay(0.6 * step(-0.3, 0.5, big), base * [1.55, 1.45, 1.3])
    paint.lay(0.62 * late, base * [0.42, 0.38, 0.34])
    paint.lay(0.6 * pore, base * [0.22, 0.2, 0.2], 0.62)
    # Dark where it was held for years, bare where it knocked against things.
    paint.lay(0.45 * step(0.0, 0.6, mid + 0.5 * big), base * [0.42, 0.38, 0.36], rough - 0.06)
    paint.lay(worn * step(0.3, 0.85, out) * step(-0.5, 0.2, mid), base * [2.3, 2.1, 1.9], rough - 0.04)
    paint.lay(0.8 * step(0.25, 0.85, dent), 0x0d0805, 0.75)
    # Scratches and dents.
    s = fbm(p * [1.3, 1.3, 0.12] + 0.0009 * np.stack([w1, w2, w1], 1), 620, 2, seed=seed + 12)
    cut = step(0.52, 0.66, s) * step(-0.1, 0.4, fbm(p, 30, 2, seed=seed + 13))
    knock = step(0.50, 0.68, fbm(p, 95, 2, seed=seed + 14))
    paint.lay(0.4 * cut, base * [2.6, 2.4, 2.1], 0.6).lay(0.4 * knock, base * [0.35, 0.3, 0.3], 0.6)
    paint.lay(0.35 * step(0.1, 0.5, fbm(p, 40, 4, seed=seed + 15)), 0x2b2219, 0.7)
    paint.c *= (1 + 0.10 * small)[:, None]
    m.push(-0.00005 * late - 0.00012 * pore + 0.00012 * mid - 0.00010 * cut - 0.00026 * knock)
    return paint


def rods(p, axis, r, z0, z1):
    """Angle from the top and distance from the skin of a tube along the gun."""
    a = np.arctan2(p[:, 0], p[:, 1] - axis)
    d = np.hypot(p[:, 0], p[:, 1] - axis)
    return a, np.abs(d - r) * 1000 + 1e3 * np.maximum(0, np.maximum(z0 - p[:, 2], p[:, 2] - z1))


def screws(p, at, face):
    """How deep the slots and rims of screw heads on the sides are: (z, y, radius, angle)."""
    cut = np.zeros(len(p))
    for z, y, r, a in at:
        d = np.hypot(p[:, 2] - z, p[:, 1] - y)
        u = np.abs((p[:, 2] - z) * np.cos(a) + (p[:, 1] - y) * np.sin(a))
        cut += (0.0008 * step(0.00075, 0.00040, u) * step(r * 0.95, r * 0.85, d) + 0.0005 * bell(d, r, 0.00035)) * (np.abs(p[:, 0]) > face)
    return cut
