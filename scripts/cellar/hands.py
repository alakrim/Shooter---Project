"""What you see of yourself: python hands.py <work> [size]

The right hand round a grip, the left hand round a pocket lamp or a fore-end,
the ordnance revolver and the lamp. Game space straight away: muzzle to -Z,
Y up, the middle of the grip at the origin.
  -> <work>/hands.pkl, hands-colour.png, hands-normal.png
"""
import os, pickle, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from limb import *
import atlas

work = sys.argv[1]
size = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
t0 = time.time()
kit.clear()
parts = []


def add(name, m, paint, tris, density=1.0, keep=None, group='', **kw):
    parts.append(dict(name=name, m=m, p=paint, tris=tris, density=density, keep=keep, group=group, **kw))


# --- hands ------------------------------------------------------------------------
L = Limb(work + '/arm.npz')
D = np.pi / 180
deg = lambda q: [tuple(a * D for a in b) for b in q]


def turned(ahead, palm, side):
    """From the hand's own frame into the game's."""
    x = unit(ahead)
    y = unit(np.asarray(palm, float) - x * (np.asarray(palm, float) @ x))
    return np.stack([x, y, np.cross(x, y) * (1 if side == 'R' else -1)], 1)


def arm(name, side, ahead, palm, at, elbow, thumb, bends, most=None, held=None, spread=(0, 0, 0, 0), touch=None):
    """ahead, palm: where the fingers and the palm look; elbow: the way the arm
    goes from the wrist; held: a solid for the fingers to close on."""
    R, at = turned(ahead, palm, side), np.asarray(at, float)
    flip = np.linalg.det(R) < 0
    bends = deg(bends)
    if held is not None:
        v, f = held
        held = ((v - at) @ R, f[:, ::-1] if flip else f)
        spread = list(spread)
        bends = L.grip(held, bends, deg(most), np.array(spread) * D)
        for q, to in (touch or {}).items():
            i = QS.index(q)
            x, left = L.reach(q, held, (np.asarray(to, float) - at) @ R, [*bends[i], spread[i] * D])
            bends[i], spread[i] = tuple(x[:3]), x[3] / D
            print(name, q, 'reaches to', round(float(left) ** 0.5, 2), 'mm, spread', round(spread[i]), flush=True)
        print(name, 'closed at', [tuple(int(round(a / D)) for a in q) for q in bends], flush=True)
    way, nail, t2, t3 = thumb
    bones, ends = L.bones(bends, (np.asarray(way, float), np.asarray(nail, float), t2 * D, t3 * D), np.asarray(elbow, float) @ R, np.array(spread) * D)
    v, f = L.pose(bones)
    move = lambda q: np.asarray(q) @ R.T + at
    m = Mesh(move(v), f[:, ::-1] if flip else f)
    ends = {k: move(q) for k, q in ends.items()}
    ends['wrist'] = move(L.W)
    return m, ends, bones, R


REST = L.lv[3]
KNOW = dict(nail=L.nails(), crease=L.relief(6), form=L.relief(80), arm=L.share('fore'), digit=L.share(*[f'{q}{k}' for q in ('thumb',) + QS for k in '123']))


def lines(p, ways):
    """Distance to the nearest of some wandering lines on the back of the hand."""
    d = np.full(len(p), 1.0)
    for way in ways:
        c = np.asarray(way, float) / 1000
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
        t = np.arange(0, s[-1], 0.0015)
        c = np.stack([np.interp(t, s, c[:, k]) for k in (0, 1)], 1)
        for _ in range(6):
            c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
        for q in c:
            d = np.minimum(d, np.hypot(p[:, 0] - q[0], p[:, 2] - q[1]))
    return d


def living(m, seed, soot=0.0, blood=0.0):
    """Skin that is cold, dirty and still in use. Painted where it lay before it was bent."""
    m = Mesh(m.v, m.f, rest=REST[0], up=Mesh(*REST).normals(), **KNOW).finer(False)
    p, up, a = m.a['rest'], m.a['up'], m.a
    J = L.J
    back = step(0.05, -0.45, up[:, 1])
    palm = step(0.1, 0.6, up[:, 1])
    big, mid, small, fine = fbm(p, 16, 3, seed=seed), fbm(p, 75, 4, seed=seed + 1), fbm(p, 260, 3, seed=seed + 2), fbm(p, 820, 2, seed=seed + 3)
    paint = Paint(len(p), 0xb08d78, 0.5)
    # Blood under it: warmer where it is thin, paler over the bone and in the palm.
    paint.lay(0.45 * step(-0.45, 0.5, big), 0xa3796a)
    paint.lay(0.3 * step(0.0, 0.6, -big), 0xbda28c)
    paint.lay(0.4 * palm, 0xbf9682)
    red = np.zeros(len(p))
    for q in ('thumb',) + QS:
        for k in (1, 2) if q != 'thumb' else (1, 2):
            red += np.exp(-(np.linalg.norm(p - J[q][k], axis=1) / 0.0125) ** 4) * back
        if q != 'thumb':
            red += 0.8 * np.exp(-(np.linalg.norm(p - J[q][0], axis=1) / 0.0165) ** 4) * back
        red += 0.75 * np.exp(-(np.linalg.norm(p - J[q][3], axis=1) / 0.017) ** 4) * (1 - a['nail'])
    paint.lay(0.52 * np.clip(red, 0, 1) * (0.8 + 0.4 * mid), 0x99594b)
    paint.lay(0.22 * step(0.05, 0.45, small + 0.5 * mid), 0x935d4d)
    paint.lay(0.16 * step(0.05, 0.5, -small), 0xc6ab95)
    # Veins over the back of the hand and up the arm.
    d = lines(p + 0.0016 * np.stack([fbm(p, 90, 2, seed=5), 0 * mid, fbm(p, 90, 2, seed=6)], 1), [[(24, -23), (6, -21), (-16, -13), (-42, -12), (-78, -20), (-130, -24)], [(28, 0), (10, 1), (-8, -5), (-16, -13)], [(28, 23), (8, 24), (-14, 17), (-40, 6), (-60, -4), (-78, -20)], [(-14, 17), (-34, 24), (-62, 17), (-95, 14), (-140, 10)], [(-42, -12), (-50, -2), (-60, -4)]])
    vein_ = np.exp(-(d / 0.00155) ** 2) * back * (0.55 + 0.45 * step(-0.4, 0.3, big))
    paint.lay(0.34 * np.exp(-(d / 0.0024) ** 2) * back, 0x7d7a76)
    # What the sculptor cut, a net of the finest lines, and pores.
    crease = step(-0.00002, -0.00010, a['crease'])
    u1, u2 = (p[:, 0] * 0.80 + p[:, 2] * 0.60) / 0.00175 + 0.55 * small + 0.8 * mid, (p[:, 0] * 0.80 - p[:, 2] * 0.60) / 0.00175 + 0.55 * small - 0.8 * mid
    ridge = lambda u, w: np.exp(-(((u % 1) - 0.5) / w) ** 2)
    net = np.maximum(ridge(u1, 0.16), ridge(u2, 0.16)) * back * (1 - a['nail'])
    # Wrinkles over the middle joints, across the finger.
    fold = np.zeros(len(p))
    for q in ('thumb',) + QS:
        for k, w in ((1, 0.006), (2, 0.0042)) if q != 'thumb' else ((2, 0.0055),):
            ax = unit(J[q][k + 1] - J[q][k - 1])
            t_ = (p - J[q][k]) @ ax
            near = np.exp(-(np.linalg.norm(p - J[q][k], axis=1) / 0.013) ** 6) * back
            fold = np.maximum(fold, near * np.exp(-(t_ / w) ** 2) * ridge((t_ + 0.0007 * mid) / 0.0019, 0.17))
    lying = 1 - a['nail']
    m.push(0.00062 * vein_ - 0.00016 * net * (0.6 + 0.8 * step(-0.3, 0.4, mid)) - 0.00042 * fold + lying * (0.00016 * mid + 0.00006 * fine) - 0.00025 * crease)
    # Dirt goes where water does not reach; soot where the powder does.
    dirt = np.clip(0.85 * crease + 0.5 * fold + 0.28 * net * step(-0.2, 0.4, big + mid), 0, 1)
    paint.lay(0.62 * dirt, 0x38281e, 0.75)
    # Ragged: a thin film, rubbed off where the hand touches things, grains in it.
    rough_ = 0.6 * fbm(p, 210, 4, 0.72, seed=seed + 14) + 0.45 * fbm(p * [0.5, 1, 1.6], 90, 3, 0.7, seed=seed + 15)
    grime = step(-0.15, 0.75, fbm(p, 26, 3, seed=seed + 12) + rough_ + 0.35 * np.clip(-a['form'] / 0.0007, -1, 1))
    paint.lay(0.5 * grime * lying, 0x57453a, 0.68)
    paint.lay(0.55 * step(0.42, 0.62, 0.6 * fbm(p, 60, 2, seed=seed + 31) + rough_) * lying, 0x33261d, 0.8)
    if soot:
        t_ = np.minimum(np.linalg.norm(p - (J['thumb'][2] + J['thumb'][1]) / 2, axis=1), np.linalg.norm(p - (J['index'][0] + J['index'][1]) / 2, axis=1))
        paint.lay(soot * step(0.034, 0.008, t_ + 0.012 * mid) * (0.6 + 0.4 * step(-0.3, 0.3, small)), 0x1d1b1a, 0.85)
    # The nails, chipped and black at the edges.
    n = a['nail']
    rim = bell(n, 0.5, 0.42) * step(-0.35, 0.2, mid + 0.3)
    end = np.zeros(len(p))
    for q in ('thumb',) + QS:
        ax = unit(J[q][3] - J[q][2])
        end = np.maximum(end, step(-0.0034, -0.0012, (p - J[q][3]) @ ax) * (np.linalg.norm(p - J[q][3], axis=1) < 0.012))
    paint.lay(0.85 * step(0.4, 0.9, n), 0xb0887a, 0.34).lay(0.5 * step(0.4, 0.9, n) * step(-0.1, 0.4, mid), 0x6d5140, 0.5)
    paint.lay(0.7 * step(0.4, 0.9, n) * end, 0x9c8d78, 0.45).lay(0.9 * rim, 0x1f1510, 0.8)
    # Scratches that have not closed.
    for x, z, ang, long in ((-0.006, 0.012, 0.5, 0.012), (-0.013, 0.0150, 0.75, 0.007), (0.034, 0.045, 1.1, 0.007)):
        q = p - [x, 0, z]
        s, w = q[:, 0] * np.cos(ang) + q[:, 2] * np.sin(ang), -q[:, 0] * np.sin(ang) + q[:, 2] * np.cos(ang)
        w = w + 0.0011 * fbm(p, 150, 3, seed=seed + 50) + 0.03 * s * s / long
        taper = step(long, long * 0.2, np.abs(s)) * back
        paint.lay(0.3 * np.exp(-(w / 0.0024) ** 2) * taper, 0x96584a)
        paint.lay(0.85 * np.exp(-(w / (0.00025 + 0.00045 * taper)) ** 2) * taper * step(-0.35, 0.1, small + mid), 0x35120e, 0.45)
    if blood:
        q = step(0.12, 0.4, fbm(p * [0.55, 1, 1], 46, 4, 0.55, seed=seed + 60)) * step(-0.09, -0.02, p[:, 0])
        paint.lay(blood * q, 0x3c0e0b, 0.42)
    paint.c *= (1 + 0.07 * small + 0.05 * fine)[:, None]
    paint.r += 0.06 * fine + 0.05 * mid - 0.05 * np.clip(red, 0, 1)
    return m, paint


def cloth(seed, folds=0.05):
    """A sleeve pushed up an arm until it folds by itself; the arm lies along +X.
    Slow, so it is kept."""
    path = f'{work}/sleeve{seed}.npz'
    long, n, rows = 0.25, 44, 46
    if os.path.exists(path):
        return np.load(path)['v'], n, rows, np.linspace(0, long + folds, rows)
    l = np.linspace(0, long + folds, rows)
    turn = np.arange(n) / n * 2 * np.pi
    ring = np.stack([0 * turn, np.cos(turn) * 1.08, np.sin(turn) * 0.95], 1)
    k = np.random.default_rng(seed).normal(size=8)
    uneven = 0.0014 * np.interp(turn, np.linspace(0, 2 * np.pi, 9), np.append(k, k[0]))
    v = np.concatenate([[q, 0, 0] + ring * (0.0405 + 0.052 * q + uneven * np.sin(q * 40 + seed))[:, None] for q in l])
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(rows - 1) for i in range(n)]
    # The arm inside it.
    arm_, faces = [], []
    for j, q in enumerate(np.linspace(-0.03, long + 0.09, 14)):
        r = np.interp(q, [-0.03, 0.03, 0.12, 0.3], [0.026, 0.030, 0.039, 0.046])
        arm_ += [[q, 0, 0] + d * r for d in ring[::2]]
        if j:
            faces += [((j - 1) * 22 + i, (j - 1) * 22 + (i + 1) % 22, j * 22 + (i + 1) % 22, j * 22 + i) for i in range(22)]
    hidden = [o for o in bpy.data.objects if not o.hide_viewport]
    for o in hidden:
        o.hide_viewport = True
    scene = bpy.context.scene
    body = kit.make('arm', np.array(arm_), faces)
    body.modifiers.new('c', 'COLLISION')
    body.collision.thickness_outer, body.collision.cloth_friction = 0.004, 14
    ob = kit.make('sleeve', v, f)
    g = ob.vertex_groups.new(name='pin')
    g.add(list(range((rows - 3) * n, rows * n)), 1.0, 'REPLACE')
    g.add(list(range(0, 4 * n)), 0.35, 'REPLACE')
    ob.shape_key_add(name='rest')
    key = ob.shape_key_add(name='push')
    moved = v.copy()
    moved[(rows - 3) * n:, 0] -= folds
    key.data.foreach_set('co', moved.ravel())
    for fr, x in ((1, 0.0), (30, 1.0)):
        key.value = x
        key.keyframe_insert('value', frame=fr)
    m = ob.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality, s.mass = 5, 0.5
    s.tension_stiffness = s.compression_stiffness = 30
    s.shear_stiffness, s.bending_stiffness = 12, 22
    s.tension_damping = s.compression_damping = 10
    s.vertex_group_mass, s.pin_stiffness = 'pin', 1
    s.effector_weights.gravity = 0.2
    m.collision_settings.distance_min, m.collision_settings.collision_quality = 0.003, 2
    m.point_cache.frame_end = 38
    scene.frame_start, scene.frame_end = 1, 38
    for fr in range(1, 39):
        scene.frame_set(fr)
    got = np.asarray(kit.data(ob)[0])
    for o in (ob, body):
        bpy.data.objects.remove(o)
    for o in hidden:
        o.hide_viewport = False
    scene.frame_set(1)
    got = kit.smooth(got, f, 2, 0.4)
    np.savez(path, v=got)
    print('cloth', seed, round(time.time() - t0, 1), flush=True)
    return got, n, rows, l


def sleeve(ends, seed, start=0.012):
    """The end of a greatcoat sleeve: horizon blue, with a turned-back cuff."""
    W, E = ends['wrist'], ends['elbow']
    got, n, rows, long = cloth(seed)
    a = unit(E - W)
    u = unit(np.cross(a, [0.3, 1, 0.2]))
    w = np.cross(a, u)
    f = np.array([(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(rows - 1) for i in range(n)])
    v = W + a * start + got @ np.stack([a, u, w])
    at = np.repeat(long, n)
    c = Mesh(v, f)
    # The lining goes back inside; the cuff, nearly a hand high, lies over the end.
    c.v = np.concatenate([v] + [v[:n] - c.normals()[:n] * 0.0045 + a * k for k in (0.0, 0.014, 0.034)])
    lip = [list(range(n))] + [list(range(len(v) + j * n, len(v) + (j + 1) * n)) for j in range(3)]
    c.f = np.concatenate([f, [(x[(i + 1) % n], x[i], y[i], y[(i + 1) % n]) for x, y in zip(lip, lip[1:]) for i in range(n)]])
    c.a['l'] = np.concatenate([at] + [np.full(n, -k) for k in (0.001, 0.01, 0.02)])[:, None]
    c = c.finer().finer().finer(False)
    top = 0.088
    p, l = c.v, c.a['l'][:, 0]
    mid, small, fine = fbm(p, 42, 4, seed=seed + 1), fbm(p, 190, 3, seed=seed + 4), fbm(p, 640, 2, seed=seed + 2)
    round_ = np.arctan2((p - W) @ w, (p - W) @ u) * 0.043
    over = step(top + 0.0012, top - 0.0004, l) * step(-0.004, 0.0, l)
    twill = np.sin((l + round_) / 0.0021 * 2 * np.pi)
    stitch = bell(l, top - 0.0085, 0.0007) + bell(l, 0.0062, 0.0007)
    c.push(0.0036 * over + 0.0006 * mid + 0.0002 * small + 0.00011 * fine + 0.00012 * twill - 0.0008 * np.clip(stitch, 0, 1))
    paint = Paint(len(p), 0x56636e, 0.95)
    paint.lay(0.5 * step(-0.2, 0.5, fbm(p, 13, 4, seed=seed + 3)), 0x46525c)
    paint.lay(0.4 * step(0, 0.5, -mid), 0x6a7780)
    paint.lay(0.16 * (0.5 + 0.5 * twill), 0x7f8b93)
    paint.lay(0.6 * np.clip(stitch, 0, 1), 0x2b333a)
    paint.lay(0.55 * step(top + 0.005, top, l) * step(top - 0.001, top + 0.0006, l), 0x20262b)
    rough_ = 0.55 * fbm(p, 150, 4, 0.72, seed=seed + 14)
    paint.lay(0.75 * step(-0.1, 0.6, fbm(p, 15, 3, seed=seed + 7) + rough_ + 0.5 * step(0.05, 0.0, l)), 0x443a2d, 0.92)
    paint.lay(0.8 * step(0.35, 0.55, fbm(p, 22, 2, seed=seed + 9) + rough_) * step(0.12, 0.02, l), 0x2e120e, 0.6)
    paint.lay(0.9 * step(-0.004, -0.012, l), 0x15181a)
    paint.c *= (1 + 0.12 * small + 0.16 * fine)[:, None]
    return c, paint


# --- the revolver ---------------------------------------------------------------------
def metal(m, tone, seed, worn=0.6, rust=0.35, rough=0.34):
    p = m.v
    mid, fine = fbm(p, 60, 4, seed=seed), fbm(p, 500, 2, seed=seed + 1)
    paint = Paint(len(p), tone, rough)
    # Bright where a holster rubs: edges stand out of the smoothed form.
    n = m.normals()
    edge = np.zeros(len(p))
    np.add.at(edge, m.f.ravel(), 0)
    s = kit.smooth(p, [tuple(q) for q in m.f], 4, 0.5)
    out = ((p - s) * n).sum(1)
    paint.lay(0.5 * step(-0.1, 0.5, mid), np.array(hexa(tone)) * 1.7)
    paint.lay(worn * step(0.00012, 0.0006, out) * step(-0.6, 0.2, mid), 0x8d9092, 0.28)
    paint.lay(rust * step(0.2, 0.5, fbm(p, 90, 4, seed=seed + 5)), 0x4a2a18, 0.8)
    paint.lay(0.5 * step(-0.00005, -0.0005, out), 0x0c0b0a, 0.8)
    m.push(0.00008 * mid + 0.00004 * fine)
    paint.r += 0.12 * mid
    return paint


def solid(outline, width, bevel=0.0012, cuts=None):
    """A side view (z, y) given a thickness: width may be a number a point."""
    o = np.asarray(outline, float)
    w = np.broadcast_to(np.asarray(width, float), len(o))
    c = o.mean(0)
    rings = []
    for x, k in ((-1, 0.0), (-1, bevel), (-0.0, None), (1, bevel), (1, 0.0)):
        rings.append((x, k))
    v, f, n = [], [], len(o)

    def shrink(q, k):
        d = np.roll(q, -1, 0) - np.roll(q, 1, 0)
        nrm = np.stack([d[:, 1], -d[:, 0]], 1)
        nrm /= np.maximum(1e-9, np.linalg.norm(nrm, axis=1, keepdims=True))
        area = 0.5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
        return q - nrm * k * (1 if area > 0 else -1)

    layers = [(-1, bevel * 1.0, 1.0), (-1, 0.0, 1 - 0), (1, 0.0, 1), (1, bevel, 1)]
    for side, inset, _ in layers:
        q = shrink(o, inset)
        x = side * (w / 2 - (bevel if inset == 0 else 0))
        for (z, y), xx in zip(q, x):
            v.append((xx, y, z))
    for a in range(3):
        for i in range(n):
            j = (i + 1) % n
            f.append((a * n + i, a * n + j, (a + 1) * n + j, (a + 1) * n + i))
    for a, flip in ((0, True), (3, False)):
        v.append((np.mean([v[a * n + i][0] for i in range(n)]), c[1], c[0]))
        k = len(v) - 1
        for i in range(n):
            j = (i + 1) % n
            f.append((a * n + i, k, k, a * n + j) if not flip else (a * n + j, k, k, a * n + i))
    m = Mesh(np.array(v), f)
    # Right way out.
    vol = sum(np.dot(m.v[q[0]], np.cross(m.v[q[1]], m.v[q[2]])) + np.dot(m.v[q[0]], np.cross(m.v[q[2]], m.v[q[3]])) for q in m.f)
    if vol < 0:
        m.f = m.f[:, ::-1]
    return m


def barrel(profile, at, n=32):
    """profile: (z, radius) along the bore."""
    v, f = kit.lathe([(r, z) for z, r in profile], n)
    v = np.asarray(v)
    return Mesh(np.stack([v[:, 0] + at[0], v[:, 1] + at[1], v[:, 2] + at[2]], 1), [tuple(q) if len(q) == 4 else tuple(q) + (q[-1],) for q in f])


def glue(*ms):
    v, f, k = [], [], 0
    for m in ms:
        v.append(m.v)
        f.append(m.f + k)
        k += len(m.v)
    return Mesh(np.concatenate(v), [tuple(q) for q in np.concatenate(f)])


def dense(m, step_):
    """Split until no edge is longer than `step_`."""
    for _ in range(6):
        e = np.linalg.norm(m.v[m.f] - np.roll(m.v[m.f], -1, 1), axis=2).max()
        if e < step_ or len(m.f) > 60000:
            break
        m = m.finer(False)
    return m


BORE = 0.074


def revolver():
    # Frame: a strap over the cylinder, the back plate, down into the grip.
    frame = solid([(-0.066, BORE + 0.0175), (-0.02, BORE + 0.0185), (-0.004, BORE + 0.017), (0.010, BORE + 0.010), (0.018, BORE - 0.004), (0.022, BORE - 0.022), (0.0195, BORE - 0.036), (0.012, 0.024), (-0.012, 0.030), (-0.020, BORE - 0.030), (-0.040, BORE - 0.0305), (-0.066, BORE - 0.027), (-0.071, BORE - 0.012), (-0.071, BORE + 0.010)], 0.0195, 0.002)
    ring = barrel([(-0.0165, 0.0075), (-0.0165, 0.0145), (-0.012, 0.0165), (-0.004, 0.0165), (0.0, 0.015)], (0, BORE - 0.004, 0))
    cyl = barrel([(-0.0605, 0.004), (-0.0605, 0.0185), (-0.0585, 0.0205), (-0.040, 0.0208), (-0.022, 0.0208), (-0.0205, 0.0195), (-0.0205, 0.004)], (0, BORE - 0.0055, 0), 72)
    p = cyl.v
    a = np.arctan2(p[:, 1] - BORE + 0.0055, p[:, 0])
    cyl = dense(cyl, 0.0022)
    p = cyl.v
    a = np.arctan2(p[:, 1] - (BORE - 0.0055), p[:, 0])
    r = np.hypot(p[:, 0], p[:, 1] - (BORE - 0.0055))
    flute = np.maximum(0, np.cos(a * 6)) ** 3 * step(-0.030, -0.042, p[:, 2]) * step(0.012, 0.019, r)
    notch = np.maximum(0, np.cos(a * 6 + np.pi)) ** 40 * bell(p[:, 2], -0.0262, 0.0022) * step(0.018, 0.02, r)
    holes = np.zeros(len(p))
    for k in range(6):
        t = (k + 0.5) / 6 * 2 * np.pi
        holes = np.maximum(holes, step(0.0052, 0.0044, np.hypot(p[:, 0] - 0.0128 * np.cos(t), p[:, 1] - (BORE - 0.0055) - 0.0128 * np.sin(t))))
    d = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    cyl.v = p - d * (0.0048 * flute + 0.0022 * notch)[:, None]
    face = np.abs(p[:, 2] + 0.0205) < 0.0006
    cyl.v[:, 2] -= 0.0016 * holes * face
    tube_ = barrel([(-0.196, 0.0042), (-0.196, 0.0076), (-0.1945, 0.0084), (-0.186, 0.0084), (-0.12, 0.0088), (-0.088, 0.0102), (-0.074, 0.0125), (-0.0655, 0.0128)], (0, BORE + 0.0045, 0), 48)
    rib = solid([(-0.190, BORE + 0.0125), (-0.0655, BORE + 0.0165), (-0.0655, BORE + 0.010), (-0.190, BORE + 0.009)], 0.0056, 0.0008)
    sight = solid([(-0.189, BORE + 0.0115), (-0.187, BORE + 0.0215), (-0.182, BORE + 0.0215), (-0.170, BORE + 0.0125)], 0.0026, 0.0006)
    rod = barrel([(-0.121, 0.002), (-0.121, 0.0042), (-0.116, 0.0048), (-0.112, 0.0036), (-0.066, 0.0036)], (0, BORE - 0.0125, 0), 24)
    guard = Mesh(*kit.tube([[0, 0.043, -0.0655], [0, 0.022, -0.0625], [0, 0.009, -0.051], [0, 0.0045, -0.036], [0, 0.008, -0.021], [0, 0.0185, -0.0135], [0, 0.028, -0.0125]], 0.0031, 14, 0.0022))
    guard.v[:, 0] *= 1.5
    trig = solid([(-0.0395, 0.043), (-0.0355, 0.030), (-0.0375, 0.019), (-0.0425, 0.0125), (-0.0405, 0.0118), (-0.0335, 0.019), (-0.0305, 0.030), (-0.0315, 0.043)], 0.0058, 0.0012)
    ham = solid([(0.004, BORE + 0.002), (0.0085, BORE + 0.019), (0.0165, BORE + 0.0265), (0.0245, BORE + 0.0275), (0.0265, BORE + 0.0245), (0.0195, BORE + 0.0195), (0.0165, BORE + 0.008), (0.0185, BORE - 0.006)], 0.0068, 0.0014)
    steel = glue(dense(frame, 0.004), dense(ring, 0.004), dense(tube_, 0.004), dense(rib, 0.004), dense(sight, 0.003), dense(rod, 0.003), dense(guard, 0.003), dense(trig, 0.003))
    paint = metal(steel, 0x26292d, 7)
    p = steel.v
    paint.lay(0.55 * step(-0.16, -0.196, p[:, 2]) + 0.35 * bell(p[:, 2], -0.0635, 0.004), 0x0b0a0a, 0.7)
    add('revolver', steel, paint, 2000, 1.7, group='revolver', cage=0.004)
    add('cylinder', cyl, metal(cyl, 0x26292d, 17), 640, 1.7, group='revolver', cage=0.003)
    ham = dense(ham, 0.003)
    add('hammer', ham, metal(ham, 0x34373a, 19, worn=0.9), 160, 1.7, group='revolver', cage=0.003)
    # The grip: chequered walnut either side of the strap.
    outline = [(-0.0065, 0.030), (0.012, 0.026), (0.0235, 0.010), (0.0325, -0.012), (0.0395, -0.034), (0.0425, -0.050), (0.0365, -0.0575), (0.0215, -0.0565), (0.0135, -0.050), (0.0095, -0.034), (0.0035, -0.014), (-0.0035, 0.008)]
    g = dense(solid(outline, 0.0275, 0.0062), 0.0021)
    for _ in range(2):
        g.v = kit.smooth(g.v, [tuple(q) for q in g.f], 2, 0.4)
    p = g.v
    k1, k2 = (p[:, 1] * 0.83 + p[:, 2] * 0.55) / 0.0021, (p[:, 1] * 0.83 - p[:, 2] * 0.55) / 0.0021
    area = step(0.0105, 0.0125, np.abs(p[:, 0])) * step(0.018, 0.012, p[:, 1]) * step(-0.052, -0.045, p[:, 1])
    cut = np.maximum(np.exp(-(((k1 % 1) - 0.5) / 0.17) ** 2), np.exp(-(((k2 % 1) - 0.5) / 0.17) ** 2)) * area
    g.push(-0.00055 * cut)
    wood = Paint(len(p), 0x4d2f1c, 0.55)
    grain = fbm(p * [9, 1, 1.6], 60, 4, seed=3)
    wood.lay(0.7 * step(-0.1, 0.4, grain), 0x2c1a0f).lay(0.75 * cut, 0x150d08, 0.8).lay(0.4 * step(0.1, 0.5, fbm(p, 60, 3, seed=8)), 0x7a5433, 0.4)
    strap_ = step(0.0045, 0.0035, np.abs(p[:, 0]))
    wood.lay(strap_, 0x2a2c2f, 0.35).lay(0.6 * strap_ * step(-0.2, 0.3, fbm(p, 70, 3, seed=9)), 0x77797a, 0.3)
    add('grip', g, wood, 700, 1.7, group='revolver', cage=0.004)
    v, f = kit.tube([[0, -0.056, 0.031], [0.006, -0.0625, 0.0315], [0.0062, -0.070, 0.0325], [0, -0.0745, 0.033], [-0.0062, -0.070, 0.0325], [-0.006, -0.0625, 0.0315], [0, -0.056, 0.031]], 0.0016, 10, 0.002)
    l = Mesh(v, f)
    add('ring', l, metal(l, 0x3b3d3f, 9), 120, 0.8, group='revolver', cage=0.004)


def lamp():
    """Poly Haven's signal lamp: a pocket battery in a tin with a bull's eye."""
    from PIL import Image
    folder = os.environ['ASHLINE_HAVEN'] + '/signal_flashlight/'
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=folder + 'signal_flashlight.gltf')
    tex = {}
    ms, paints = [], []
    for o in [q for q in bpy.data.objects if q not in before and q.type == 'MESH']:
        me = o.data
        v = np.array([(o.matrix_world @ q.co)[:] for q in me.vertices])
        uv = np.zeros((len(v), 2))
        for l, u in zip(me.loops, me.uv_layers.active.data):
            uv[l.vertex_index] = u.uv
        faces = []
        for q in me.polygons:
            c = tuple(q.vertices)
            faces += [c if len(c) == 4 else c + (c[-1],)] if len(c) < 5 else [(c[0], c[i], c[i + 1], c[i + 1]) for i in range(1, len(c) - 1)]
        m = Mesh(v, faces, uv=uv).finer(False)
        ms.append(m)
    for o in [q for q in bpy.data.objects if q not in before]:
        bpy.data.objects.remove(o)
    files = os.listdir(folder + 'textures')
    pick = lambda k: np.asarray(Image.open(folder + 'textures/' + next(f for f in files if k in f)).convert('RGB'), float) / 255
    dif, arm_ = pick('diff'), pick('arm')
    v = np.concatenate([m.v for m in ms])
    uv = np.concatenate([m.a['uv'] for m in ms])
    k, f = 0, []
    for m in ms:
        f.append(m.f + k)
        k += len(m.v)
    at = lambda im: im[np.clip(((1 - uv[:, 1] % 1) * len(im)).astype(int), 0, len(im) - 1), np.clip((uv[:, 0] % 1 * len(im)).astype(int), 0, len(im) - 1)]
    paint = Paint(len(v), 0)
    paint.c = at(dif) ** 2.2
    # Field grey under the green, and most of that gone.
    grey = paint.c.mean(1, keepdims=True)
    paint.c = grey * 0.6 + paint.c * [0.75, 0.5, 0.42]
    paint.r = at(arm_)[:, 1]
    # Lens to -Z, up is up, the middle of the tin at the origin.
    q = v - [0, 0, 0.055]
    m = Mesh(np.stack([-q[:, 0], q[:, 2], q[:, 1]], 1), [tuple(c) for c in np.concatenate(f)])
    paint.lay(0.6 * step(0.05, 0.5, fbm(m.v, 40, 4, seed=4)), 0x2e2318, 0.85)
    paint.lay(0.7 * step(0.3, 0.5, fbm(m.v, 60, 4, seed=6)), 0x4a2413, 0.9)
    add('lamp', m, paint, 1300, 1.15, group='lamp', cage=0.006)


def solid_of(m):
    """Triangles of a mesh, for the fingers to feel."""
    f = m.f
    return m.v, np.concatenate([f[:, [0, 1, 2]], f[f[:, 2] != f[:, 3]][:, [0, 2, 3]]])


def rod(r, length, squash=1.0):
    v, f = kit.lathe([(0.0001, -length / 2), (r, -length / 2), (r, length / 2), (0.0001, length / 2)], 28)
    v = np.asarray(v)
    return solid_of(Mesh(np.stack([v[:, 0], v[:, 1] * squash, v[:, 2]], 1), [tuple(q) if len(q) == 4 else tuple(q) + (q[-1],) for q in f]))


# --- all of it -----------------------------------------------------------------------
def worn(name, group, got, seed, start=0.012, tris=3000, **kw):
    """Paint an arm and dress it; nothing further up the sleeve than anyone can see."""
    m, ends, _, _ = got
    skin, paint = living(m, seed, **kw)
    up = (skin.v - ends['wrist']) @ unit(ends['elbow'] - ends['wrist'])
    skin = skin.keep(up[skin.f].max(1) < start + 0.035)
    paint.c, paint.r, paint.a = paint.c[skin.of], paint.r[skin.of], paint.a[skin.of]
    add(name, skin, paint, tris, 1.3, keep=0.75 * skin.a['digit'], group=group, cage=0.003)
    c, cp = sleeve(ends, seed, start)
    add(name + '-sleeve', c, cp, 1000, 0.62, group=group, cage=0.006)
    print(name, 'painted', round(time.time() - t0, 1), flush=True)


revolver()
lamp()
by = {p['name']: p['m'] for p in parts}
# Fist round the grip, one finger at the trigger.
worn('right', 'revolver', arm('right', 'R', ahead=(0.0, -0.40, -0.915), palm=(-1, 0, -0.06), at=(0.0270, -0.0085, 0.016), elbow=(0.30, -0.36, 0.88),
    thumb=((0.62, 0.62, 0.48), (-0.35, -0.35, 0.87), 24, 20), bends=[(14, 42, 22), (30, 40, 20), (30, 40, 20), (30, 40, 20)], most=[(14, 42, 22), (82, 104, 55), (84, 100, 55), (84, 96, 55)],
    held=solid_of(glue(by['grip'], by['revolver'])), spread=(0, 0, 2, 6), touch=dict(index=(0.002, 0.0235, -0.0485))), 1, soot=0.5)
# Thumb over the top of the lamp, fingers round its front, clear of the lens.
worn('left', 'lamp', arm('left', 'L', ahead=(0.10, 0.02, -0.99), palm=(1, 0, 0.1), at=(-0.050, 0.012, 0.006), elbow=(-0.30, -0.40, 0.86),
    thumb=((0.50, 0.62, 0.60), (-0.1, -0.35, 0.93), 10, 10), bends=[(20, 20, 10)] * 4, most=[(80, 72, 42)] * 4, held=solid_of(by['lamp']), spread=(-6, 0, 2, 6)), 2)
# Under a fore-end: the wood lies in the palm, the thumb along its near side.
worn('under', 'under', arm('under', 'L', ahead=(0.62, 0.38, -0.68), palm=(-0.05, 1, 0.05), at=(-0.004, -0.032, 0.012), elbow=(-0.34, -0.52, 0.78),
    thumb=((0.62, 0.42, 0.66), (-0.45, 0.1, 0.88), 8, 10), bends=[(15, 15, 8)] * 4, most=[(60, 75, 45)] * 4, held=rod(0.0175, 0.5), spread=(0, 0, 2, 4)), 3)
print('sculpted', round(time.time() - t0, 1), [(p['name'], len(p['m'].f)) for p in parts], flush=True)
atlas.finish(parts, size, f'{work}/hands', None, None, cage=0.008, reach=0.012, margin=8, ao=0.05)
pickle.dump([dict(name=p['name'], group=p['group'], v=p['v'], f=p['f'], uv=p['uv'], n=p['n']) for p in parts], open(f'{work}/hands.pkl', 'wb'))
