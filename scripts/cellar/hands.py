"""What you see of yourself: python hands.py <work> [size] [look]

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
look = len(sys.argv) > 3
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


def living(m, joints, tips, side, seed):
    """Skin that is cold, dirty and still in use."""
    m = m.finer().finer().finer()
    p = m.v
    s = side.lower()
    big, mid, fine = fbm(p, 14, 3, seed=seed), fbm(p, 55, 4, seed=seed + 1), fbm(p, 330, 2, seed=seed + 2)
    paint = Paint(len(p), 0xb27f63, 0.58)
    paint.lay(0.5 * step(-0.2, 0.5, big), 0x9a604a)
    paint.lay(0.4 * step(0.0, 0.6, mid), 0xc6957a)
    back = step(0.004, -0.012, p[:, 1])
    knuckle = np.zeros(len(p))
    folds = np.zeros(len(p))
    for q in ('index', 'middle', 'ring', 'pinky'):
        for k in '123':
            at = joints[f'{q}_0{k}_{s}']
            d = np.linalg.norm(p - at, axis=1)
            knuckle += bell(d, 0.006, 0.0095) * (1.0 if k == '1' else 0.8)
            a = unit((tips[q] if k == '3' else joints[f'{q}_0{int(k) + 1}_{s}']) - at)
            t = (p - at) @ a
            if k != '1':
                b_ = unit(at - joints[f'{q}_0{int(k) - 1}_{s}'])
                rear = unit(b_ - a * (b_ @ a) + 1e-6)
                over = step(-0.001, 0.004, (p - at) @ rear)
                folds += over * np.exp(-(t / 0.0042) ** 2) * (d < 0.016) * np.exp(-((((t + 0.0009 * mid) / 0.0026) % 1 - 0.5) / 0.15) ** 2)
    knuckle = np.clip(knuckle, 0, 1)
    paint.lay(0.6 * knuckle, 0x8a4638)
    nails = np.zeros(len(p))
    n = m.normals()
    for q, tip in tips.items():
        end = joints[f'{q}_03_{s}']
        a = unit(tip - end)
        l = np.linalg.norm(tip - end)
        t = (p - end) @ a / l
        c = end + np.outer((p - end) @ a, a)
        # The back of a finger: away from where it bends to.
        prev = unit(end - joints[f'{q}_02_{s}'])
        up = unit(prev - a * (prev @ a)) if np.linalg.norm(np.cross(prev, a)) > 0.12 else np.array([0, -1.0, 0])
        w = np.cross(a, up)
        r = p - c
        side_ = np.abs(r @ w)
        ok = (np.linalg.norm(r, axis=1) < 0.014) & (r @ up > 0.001)
        k = ok * step(0.0068, 0.0055, side_) * step(0.42, 0.50, t) * step(1.18, 1.10, t)
        rim = ok * bell(side_, 0.0068, 0.0009) * step(0.42, 0.5, t) + ok * bell(t, 0.44, 0.05) * step(0.0075, 0.006, side_)
        nails = np.maximum(nails, k)
        m.push(0.0006 * k - 0.0009 * np.clip(rim, 0, 1))
        paint.lay(0.9 * np.clip(rim, 0, 1), 0x2d1a14)
    vein_ = vein(p, 34, seed + 9, 0.05) * back * step(0.05, 0.02, np.abs(p[:, 0] + 0.045))
    m.push(0.0006 * mid + 0.00022 * fine + 0.0013 * vein_ + 0.0011 * knuckle * mid - 0.00075 * np.clip(folds, 0, 1))
    paint.lay(0.3 * vein_, 0x6d5a62)
    crease = np.exp(-(fbm(p * [1, 1, 1.4], 120, 3, seed=seed + 14) / 0.08) ** 2)
    m.push(-0.0004 * crease)
    grime = np.clip(np.clip(folds, 0, 1) * 0.8 + 0.5 * crease, 0, 1)
    paint.lay(0.75 * grime * step(-0.5, 0.3, big + mid), 0x35231a, 0.75)
    paint.lay(0.6 * step(0.1, 0.5, fbm(p, 24, 5, 0.6, seed=seed + 12)), 0x3a281d, 0.8)
    paint.lay(0.5 * step(0.28, 0.5, fbm(p, 60, 3, seed=seed + 31)), 0x26190f, 0.8)
    paint.lay(0.92 * nails, 0xb08a74, 0.35).lay(0.6 * nails * step(-0.2, 0.4, mid), 0x5b4230)
    # A graze that has not closed.
    at = joints['middle_01_' + s] + np.array([-0.018, -0.006, 0.006])
    d = np.linalg.norm((p - at) * [0.6, 1, 1.6], axis=1) + 0.004 * mid
    paint.lay(0.9 * step(0.013, 0.007, d) * back, 0x5a1510, 0.35)
    paint.r += 0.07 * fine
    return m, paint


def sleeve(m, joints, side, seed, start=0.055, radius=0.044):
    """The end of a greatcoat sleeve: horizon blue, a turned-back cuff."""
    s = side.lower()
    W, E = joints['hand_' + s], joints['elbow']
    a = unit(E - W)
    u = unit(np.cross(a, [0.3, 1, 0.2]))
    w = np.cross(a, u)
    cuff = 0.105
    prof = [(start + 0.016, radius - 0.006), (start + 0.004, radius - 0.003), (start, radius + 0.002), (start + 0.004, radius + 0.0065), (start + 0.02, radius + 0.0085), (start + cuff * 0.5, radius + 0.0098), (start + cuff - 0.012, radius + 0.0105), (start + cuff, radius + 0.0085), (start + cuff + 0.001, radius + 0.002), (start + cuff + 0.02, radius + 0.0022)]
    prof += [(start + cuff + 0.02 + 0.03 * k, radius + 0.003 + 0.0012 * k) for k in range(1, 7)]
    n = 40
    v = []
    for l, r in prof:
        for i in range(n):
            t = i / n * 2 * np.pi
            v.append(W + a * l + (u * np.cos(t) * 1.06 + w * np.sin(t) * 0.94) * r)
    f = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(len(prof) - 1) for i in range(n)]
    c = Mesh(np.array(v), f).finer().finer()
    p = c.v
    l = (p - W) @ a
    out = p - W - np.outer(l, a)
    turn = np.arctan2(out @ w, out @ u)
    # Folds run round the arm and wander.
    z = l + 0.012 * np.sin(turn * 2 + seed) + 0.006 * np.sin(turn * 3 + 2 * seed)
    fold = np.sin(z * 150 + 2.2 * fbm(p, 9, 2, seed=seed)) * step(start + cuff, start + cuff + 0.03, l)
    mid, fine = fbm(p, 38, 4, seed=seed + 1), fbm(p, 420, 2, seed=seed + 2)
    c.push(0.0042 * fold + 0.0022 * mid + 0.0004 * fine)
    tone = 0x5f6d78
    paint = Paint(len(p), tone, 0.95)
    paint.lay(0.6 * step(-0.1, 0.5, fbm(p, 11, 4, seed=seed + 3)), 0x4a5660)
    paint.lay(0.35 * step(0, 0.5, -mid), 0x77848c)
    seam = bell(l, start + cuff - 0.008, 0.0011) + bell(l, start + 0.009, 0.0011)
    paint.lay(0.8 * seam, 0x2b333a)
    mud = step(0.0, 0.5, fbm(p, 16, 5, 0.62, seed=seed + 7)) * 0.85 + 0.5 * step(start + 0.05, start, l)
    paint.lay(mud, 0x3b3226, 0.9)
    paint.lay(0.75 * step(0.3, 0.45, fbm(p, 26, 4, seed=seed + 9)) * step(start + 0.09, start + 0.02, l), 0x34120d, 0.6)
    paint.c *= (1 + 0.2 * fine)[:, None]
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
