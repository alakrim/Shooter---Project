"""The ordnance revolver, 8 mm, model of 1892, built twice from one set of
outlines: fine enough to sculpt and light enough to carry. Game space: muzzle
to -Z, Y up, the middle of the grip at the origin.

pistol() -> [dict(name, m, p, low, density, group, cage)] for atlas.finish.
"""
from flesh import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

AXIS = 0.0685      # the drum turns about this height
BORE = 0.0795      # and the top chamber stands before the barrel at this one
RING = 0.0115      # chambers from the middle of the drum
HINGE = 0.0425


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


def volume(m):
    v, f = m.v, m.f
    return ((v[f[:, 0]] * np.cross(v[f[:, 1]], v[f[:, 2]])).sum() + (v[f[:, 0]] * np.cross(v[f[:, 2]], v[f[:, 3]])).sum()) / 6


def right_way(m):
    if volume(m) < 0:
        m.f = m.f[:, ::-1]
        m.f = np.where((m.f[:, :1] == m.f[:, 1:2]), np.roll(m.f, -2, 1), m.f)
    return m


def slab(points, width, bevel, fine, deep=None, steps=(3, 7), segs=(2, 5), off=0.0):
    """An outline with a thickness and rounded edges. `bevel` goes in from the
    side, `deep` down from the face."""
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
    return right_way(Mesh(np.concatenate(rows), np.array(f)))


def turned(profile, at, fine, n=(20, 72), axis='z'):
    """[(along, radius)] turned about the bore, or about x for pins."""
    v, f = kit.lathe([(r, z) for z, r in profile], n[fine])
    v = np.asarray(v)
    if axis == 'x':
        v = v[:, [2, 0, 1]]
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


# --- the pieces --------------------------------------------------------------------
GRIP = [(-0.0060, 0.0300), (0.0120, 0.0275), (0.0225, 0.0115), (0.0315, -0.0110), (0.0390, -0.0340), (0.0420, -0.0490), (0.0365, -0.0575), (0.0225, -0.0570), (0.0135, -0.0500), (0.0095, -0.0340), (0.0035, -0.0140), (-0.0030, 0.0080)]
PINS = [(0.0070, 0.0480, 0.0036, 0.0224, 0.4), (-0.0560, 0.0432, 0.0026, 0.0156, 1.3), (-0.0075, 0.0345, 0.0021, 0.0204, 2.2)]


def frame(fine):
    taper = lambda z, y: 0.0195 - 0.0065 * step(0.0835, 0.0925, y) - 0.0035 * step(0.036, 0.024, y)
    guard = band([(-0.0655, 0.0440), (-0.0668, 0.0330), (-0.0648, 0.0215), (-0.0585, 0.0125), (-0.0475, 0.0078), (-0.0350, 0.0070), (-0.0235, 0.0100), (-0.0150, 0.0168), (-0.0105, 0.0250), (-0.0085, 0.0310)], 0.0026)
    out = [
        # Before the drum, over it, under it, behind it.
        slab([(-0.0615, 0.0440, 1), (-0.0615, 0.0950, 1), (-0.0690, 0.0945), (-0.0733, 0.0895), (-0.0745, 0.0790), (-0.0735, 0.0600), (-0.0705, 0.0490), (-0.0660, 0.0440)], 0.0172, 0.0026, fine),
        slab([(-0.0665, 0.0900, 1), (0.0030, 0.0900, 1), (0.0020, 0.0952, 1), (-0.0665, 0.0952, 1)], 0.0128, 0.0013, fine),
        slab([(-0.0665, 0.0470, 1), (-0.0100, 0.0470, 1), (-0.0090, 0.0320, 1), (-0.0180, 0.0348), (-0.0340, 0.0378), (-0.0520, 0.0390), (-0.0660, 0.0412)], 0.0146, 0.0022, fine),
        slab([(-0.0165, 0.0950, 1), (-0.0010, 0.0950), (0.0050, 0.0900), (0.0080, 0.0830), (0.0148, 0.0750), (0.0188, 0.0645), (0.0206, 0.0530), (0.0204, 0.0420), (0.0190, 0.0320), (0.0150, 0.0225), (-0.0080, 0.0250), (-0.0135, 0.0325), (-0.0165, 0.0400, 1)], taper, 0.0034, fine, steps=(2, 5)),
        # The shield that keeps the rounds in.
        turned([(-0.0168, 0.0001), (-0.0168, 0.0186), (-0.0158, 0.0195), (-0.0130, 0.0196), (-0.0090, 0.0180), (-0.0050, 0.0130), (-0.0030, 0.0001)], (0, AXIS, 0), fine, (28, 80)),
        # The plate over the lock, and its screws.
        slab([(-0.0140, 0.0500), (-0.0085, 0.0605), (0.0035, 0.0625), (0.0122, 0.0560), (0.0148, 0.0440), (0.0125, 0.0330), (0.0000, 0.0310), (-0.0110, 0.0365)], 0.0208, 0.0006, fine, steps=(2, 5), segs=(1, 3)),
        slab([tuple(q) + (1,) for q in guard[:: (1 if fine else 3)]], 0.0082, 0.0009, fine, steps=(1, 1), segs=(1, 3)),
        slab([(-0.0395, 0.0430, 1), (-0.0352, 0.0300), (-0.0372, 0.0190), (-0.0428, 0.0125), (-0.0408, 0.0116), (-0.0335, 0.0180), (-0.0300, 0.0300), (-0.0310, 0.0430, 1)], 0.0060, 0.0008, fine, steps=(2, 6)),
        # The barrel with its bore, a rib on it, a half moon on that.
        turned([(-0.1720, 0.0001), (-0.1720, 0.0042), (-0.1950, 0.0042), (-0.1958, 0.0050), (-0.1960, 0.0074), (-0.1948, 0.0084), (-0.1860, 0.0085), (-0.1200, 0.0092), (-0.0900, 0.0104), (-0.0760, 0.0122), (-0.0640, 0.0126), (-0.0640, 0.0001)], (0, BORE, 0), fine, (24, 72)),
        slab([(-0.1905, 0.0860, 1), (-0.1905, 0.0893, 1), (-0.0650, 0.0940, 1), (-0.0650, 0.0880, 1)], 0.0058, 0.0008, fine, segs=(1, 3)),
        slab([(-0.1895, 0.0880, 1), (-0.1890, 0.0925), (-0.1862, 0.0953), (-0.1820, 0.0955), (-0.1765, 0.0928), (-0.1700, 0.0885, 1)], 0.0025, 0.0005, fine, segs=(1, 3)),
        # The rod that throws the empties out.
        turned([(-0.1235, 0.0001), (-0.1235, 0.0034), (-0.1222, 0.0048), (-0.1165, 0.0050), (-0.1150, 0.0038), (-0.0640, 0.0038), (-0.0640, 0.0001)], (0, 0.0652, 0), fine, (14, 48)),
        # The strap round the wood.
        slab([(*q, 1) for q in shrink(line(GRIP, 6 if fine else 3), -0.0006)], 0.0090, 0.0010, fine, steps=(1, 1), segs=(1, 3)),
        turned([(-0.0045, 0.0001), (-0.0045, 0.0030), (0.0045, 0.0030), (0.0045, 0.0001)], (0, -0.0560, 0.0310), fine, (10, 32), 'x'),
    ]
    for z, y, r, w, _ in PINS:
        out.append(turned([(-w / 2, 0.0001), (-w / 2 + 0.0002, r * 0.8), (-w / 2 + 0.0007, r), (w / 2 - 0.0007, r), (w / 2 - 0.0002, r * 0.8), (w / 2, 0.0001)], (0, y, z), fine, (12, 40), 'x'))
    return glue(out)


def spur(z, y):
    return 0.0066 + 0.0034 * step(0.0160, 0.0210, z) * step(0.0900, 0.0935, y)


def hammer(fine):
    return slab([(0.0035, 0.0760), (0.0045, 0.0860), (0.0075, 0.0920), (0.0130, 0.0955), (0.0205, 0.0966), (0.0258, 0.0955), (0.0262, 0.0935), (0.0215, 0.0912), (0.0178, 0.0860), (0.0170, 0.0785), (0.0190, 0.0690), (0.0110, 0.0640)], spur, 0.0014, fine, steps=(2, 6), segs=(1, 4))


def grip(fine):
    fat = lambda z, y: 0.0262 + 0.0030 * step(-0.02, -0.05, y) - 0.0045 * step(0.012, 0.030, y)
    return slab(GRIP, fat, 0.0090, fine, deep=0.0082, steps=(3, 8), segs=(4, 9))


def crane(fine):
    """The arm the drum swings out on."""
    o = [(0.0046, AXIS), (0.0032, AXIS + 0.0033), (0, AXIS + 0.0046), (-0.0032, AXIS + 0.0033), (-0.0046, AXIS), (-0.0036, 0.0550), (-0.0042, HINGE), (0, HINGE - 0.0040), (0.0042, HINGE), (0.0036, 0.0550)]
    m = slab(o, 0.0030, 0.0008, fine, steps=(2, 5), segs=(1, 3))
    m.v = np.stack([m.v[:, 2], m.v[:, 1], m.v[:, 0] - 0.0632], 1)
    rod = turned([(-0.0640, 0.0001), (-0.0640, 0.0030), (-0.0200, 0.0030), (-0.0200, 0.0001)], (0, AXIS, 0), fine, (10, 32))
    return glue([right_way(m), rod])


def drum(fine):
    m = turned([(-0.0605, 0.0001), (-0.0605, 0.0188), (-0.0600, 0.0198), (-0.0585, 0.0205), (-0.0225, 0.0205), (-0.0210, 0.0200), (-0.0205, 0.0190), (-0.0205, 0.0001)], (0, AXIS, 0), fine, (72, 72))
    return m


# --- what forty years of holsters have done to it ----------------------------------------
def steel(m, tone, seed, worn=0.75, rust=0.3, rough=0.30, wide=10):
    p = m.v
    out, dent = proud(m, wide)
    mid, small = fbm(p, 55, 4, seed=seed), fbm(p, 420, 2, seed=seed + 1)
    blue = Paint(len(p), tone, rough)
    # The blue has gone brown in patches, thin where hands have been.
    blue.lay(0.7 * step(-0.05, 0.45, mid), np.array(hexa(tone)) * [1.9, 1.75, 1.55], rough + 0.05)
    blue.lay(rust * step(0.12, 0.42, fbm(p, 85, 4, seed=seed + 5)), 0x3d2416, 0.72)
    blue.lay(0.5 * rust * step(0.3, 0.6, fbm(p, 260, 3, seed=seed + 6)), 0x5a3018, 0.85)
    blue.lay(worn * step(0.18, 0.62, out) * step(-0.75, 0.0, mid), 0x85898c, 0.24)
    blue.lay(0.75 * step(0.25, 0.9, dent), 0x090807, 0.85)
    # Fine scratches along it.
    s = fbm(p * [1.6, 1.6, 0.09], 900, 2, seed=seed + 9)
    blue.lay(0.3 * step(0.56, 0.72, s) * step(-0.2, 0.4, mid), 0x6c7073, 0.28)
    m.push(0.00005 * mid + 0.00002 * small - 0.00004 * step(0.56, 0.72, s))
    blue.r = np.clip(blue.r + 0.08 * mid + 0.05 * small, 0.16, 0.95)
    return blue


def pistol():
    parts = []

    def add(name, m, paint, low, **kw):
        parts.append({**dict(name=name, m=m, p=paint, low=low, tris=len(low[1]), keep=None, density=1.7, group='revolver', cage=0.0012), **kw})

    # --- frame, barrel, guard
    m = cast(frame(1), 0.00042)
    m.v = even(m, 2, 0.4)
    solid = Mesh(m.v.copy(), m.f)
    p = m.v
    x, y, z = p.T
    cut = np.zeros(len(p))
    # The groove to aim along, slots in the screws, a milled edge on the rod.
    cut += 0.0011 * bell(x, 0, 0.0009) * step(0.0944, 0.0950, y) * step(-0.0640, -0.0600, z) * step(0.0035, 0.0020, z)
    for pz, py, r, w, a in PINS:
        u = (z - pz) * np.cos(a) + (y - py) * np.sin(a)
        d = np.hypot(z - pz, y - py)
        cut += 0.0008 * step(0.00065, 0.00035, np.abs(u)) * step(r * 0.93, r * 0.86, d) * step(w / 2 - 0.0009, w / 2 - 0.0004, np.abs(x))
        cut += 0.0004 * bell(d, r + 0.0002, 0.0003) * step(w / 2 - 0.0016, w / 2 - 0.0008, np.abs(x))
    turn = np.arctan2(y - 0.0652, x)
    cut += 0.0003 * (np.cos(turn * 26) > 0) * step(-0.1155, -0.1165, z) * step(-0.1232, -0.1222, z) * bell(np.hypot(x, y - 0.0652), 0.0050, 0.0006)
    m.push(-cut)
    paint = steel(m, 0x1b1f25, 7)
    paint.lay(0.75 * step(-0.155, -0.196, z) * step(-0.4, 0.4, fbm(p, 70, 3, seed=12)) + 0.5 * bell(z, -0.0632, 0.0025), 0x0a0909, 0.75)
    paint.lay(step(0.0046, 0.0040, np.hypot(x, y - BORE)) * step(-0.1900, -0.1945, z), 0x030303, 0.9)
    add('revolver', m, paint, thin(frame(0), solid))

    # --- hammer
    m = cast(hammer(1), 0.0003)
    p = m.v
    k = ((p[:, 2] / 0.0011) % 1 - 0.5) * 2
    top = step(0.0945, 0.0955, p[:, 1]) * step(0.0125, 0.0140, p[:, 2]) * step(0.0258, 0.0245, p[:, 2])
    m.push(-0.00035 * np.exp(-(k / 0.4) ** 2) * top)
    paint = steel(m, 0x2a2c30, 19, worn=0.9, rust=0.2)
    paint.lay(0.6 * top, 0x7f8385, 0.3)
    low = hammer(0)
    add('hammer', m, paint, thin(low, Mesh(m.v + 5, m.f)))

    # --- the wood: chequered, worn flat where the palm lies
    m = cast(grip(1), 0.00045)
    m.v = even(m, 2, 0.4)
    solid = Mesh(m.v.copy(), m.f)
    p = m.v
    k1, k2 = (p[:, 1] * 0.83 + p[:, 2] * 0.55) / 0.0021, (p[:, 1] * 0.83 - p[:, 2] * 0.55) / 0.0021
    side = step(0.0062, 0.0085, np.abs(p[:, 0]))
    area = side * step(0.0205, 0.0165, p[:, 1]) * step(-0.0520, -0.0475, p[:, 1])
    flat = step(-0.1, 0.5, fbm(p, 45, 3, seed=6))
    line_ = np.maximum(np.exp(-(((k1 % 1) - 0.5) / 0.15) ** 2), np.exp(-(((k2 % 1) - 0.5) / 0.15) ** 2)) * area * (1 - 0.6 * flat)
    d = np.hypot(p[:, 2] - 0.0165, p[:, 1] + 0.0080)
    m.push(-0.00050 * line_ - 0.0004 * bell(d, 0.0042, 0.0004) * side)
    wood = Paint(len(p), 0x352317, 0.46)
    out, dent = proud(m, 24)
    grain = fbm(p * [7, 1, 2.6], 55, 4, seed=3)
    wood.lay(0.65 * step(-0.1, 0.4, grain), 0x1a110a).lay(0.4 * step(0.05, 0.5, fbm(p, 50, 3, seed=8)), 0x57402c, 0.38)
    wood.lay(0.8 * line_, 0x0d0805, 0.85).lay(0.35 * step(0.35, 0.9, out), 0x6e5239, 0.35)
    button = step(0.0042, 0.0036, d) * side
    wood.lay(button, 0x5d6063, 0.3).lay(button * step(0.0006, 0.0003, np.abs((p[:, 2] - 0.0165) * 0.7 + (p[:, 1] + 0.0080) * 0.7)), 0x080706, 0.8)
    add('grip', m, wood, thin(grip(0), Mesh(m.v + 5, m.f)))

    # --- drum, its arm, and what is in it
    m = drum(1)
    while len(m.f) < 90000:
        m = m.finer(False)
    p = m.v
    a, r = np.arctan2(p[:, 1] - AXIS, p[:, 0]), np.hypot(p[:, 0], p[:, 1] - AXIS)
    # A straight subdivision leaves flats; put them back on the round.
    skin = step(0.0186, 0.0190, r) * step(-0.0590, -0.0580, p[:, 2]) * step(-0.0222, -0.0230, p[:, 2])
    k = np.where(skin > 0.5, 0.0205 / np.maximum(r, 1e-6), 1)
    m.v = p = np.stack([p[:, 0] * k, AXIS + (p[:, 1] - AXIS) * k, p[:, 2]], 1)
    r = r * k
    chambers = [(RING * np.cos((q + 0.5) / 6 * 2 * np.pi), AXIS + RING * np.sin((q + 0.5) / 6 * 2 * np.pi)) for q in range(6)]
    # Flutes lie between the chambers, notches over them.
    over = (a * 6 / (2 * np.pi) + 0.5) % 1 - 0.5
    flute = 0.0205 - 0.0044 * np.maximum(0, 1 - (over / 0.30) ** 2) ** 0.6 * step(-0.0290, -0.0400, p[:, 2]) ** 0.7
    beside = np.abs((a * 6 / (2 * np.pi)) % 1 - 0.5) / 6 * 2 * np.pi * 0.0205
    notch = step(0.0021, 0.0017, beside) * step(0.0024, 0.0020, np.abs(p[:, 2] + 0.0268)) * step(0.0175, 0.0198, r)
    away = np.min([np.hypot(p[:, 0] - cx, p[:, 1] - cy) for cx, cy in chambers], 0)
    face = (np.abs(p[:, 2] + 0.0205) < 0.0004) | (np.abs(p[:, 2] + 0.0605) < 0.0004)
    holes = step(0.0049, 0.0044, away) * face
    out_ = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    m.v = p - out_ * (np.maximum(0, r - flute) + 0.0013 * notch)[:, None]
    low = m.v.copy()
    m.v[:, 2] += np.where(p[:, 2] > -0.04, -1, 1) * 0.0012 * holes
    shape = Mesh(low, m.f)
    paint = steel(m, 0x1b1f25, 17, worn=0.6, wide=3)
    paint.lay(0.96 * holes, 0x030303, 0.95)
    # The line the catch has worn into it, turning.
    paint.lay(0.7 * bell(p[:, 2], -0.0268, 0.0007) * (1 - notch) * step(0.0195, 0.0203, r), 0x7d8184, 0.26).lay(0.8 * notch, 0x0a0a0a, 0.7)
    paint.lay(0.7 * step(-0.0560, -0.0605, p[:, 2]) * step(-0.5, 0.4, fbm(p, 90, 3, seed=31)), 0x0b0a0a, 0.8)
    add('cylinder', m, paint, simple(shape, 900), cage=0.0016)

    m = cast(crane(1), 0.0004)
    add('crane', m, steel(m, 0x23272c, 23), thin(crane(0), Mesh(m.v + 5, m.f)), density=1.0, group='crane')

    def shells(fine):
        return glue([turned([(-0.0470, 0.0001), (-0.0470, 0.0039), (-0.0205, 0.0042), (-0.0205, 0.0053), (-0.0194, 0.0053), (-0.0191, 0.0050), (-0.0191, 0.0021), (-0.0194, 0.0019), (-0.0194, 0.0001)], (cx, cy, 0), fine, (12, 40)) for cx, cy in chambers])

    m = shells(1)
    while len(m.f) < 24000:
        m = m.finer(False)
    p = m.v
    away = np.min([np.hypot(p[:, 0] - cx, p[:, 1] - cy) for cx, cy in chambers], 0)
    back = step(-0.0203, -0.0196, p[:, 2])
    brass = Paint(len(p), 0x9a7332, 0.34)
    brass.lay(0.6 * step(-0.1, 0.5, fbm(p, 90, 4, seed=21)), 0x4c3414, 0.5)
    brass.lay(0.9 * bell(away, 0.0021, 0.0003) * back, 0x120b05, 0.8).lay(0.5 * step(0.0018, 0.0014, away) * back, 0xb48a52, 0.3)
    add('rounds', m, brass, thin(shells(0), Mesh(m.v + 5, m.f)), group='rounds', density=1.3)

    # --- the ring for the cord
    def ring(fine):
        v, f = kit.tube([[0, -0.0560, 0.0310], [0.0068, -0.0620, 0.0318], [0.0075, -0.0695, 0.0328], [0, -0.0755, 0.0335], [-0.0075, -0.0695, 0.0328], [-0.0068, -0.0620, 0.0318], [0, -0.0560, 0.0310]], 0.0014, (8, 20)[fine], (0.004, 0.0012)[fine])
        return right_way(Mesh(v, f))

    m = ring(1)
    add('ring', m, steel(m, 0x2c2e31, 9, wide=3), thin(ring(0), Mesh(m.v + 5, m.f)), density=0.8)
    return parts


def simple(m, tris):
    """For the fluted drum, which is one closed skin, collapsing works well."""
    ob = kit.make('simple', m.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in m.f.tolist()])
    w = ob.modifiers.new('w', 'WELD')
    w.merge_threshold = 0.00002
    ob.modifiers.new('t', 'TRIANGULATE')
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = tris / (2 * len(m.f))
    v, f = kit.data(ob)
    bpy.data.objects.remove(ob)
    return v, np.array([q for q in f if len(q) == 3])
