"""The dead, one kind at a time: python dead.py <kind> <work> [size] [look]

Sculpts, dresses, thins out, unwraps and bakes one of them.
  -> <work>/<kind>.pkl, <kind>-colour.png (alpha: holes in cloth), <kind>-normal.png (B: roughness)
With `look`, only renders the sculpt.
"""
import os, pickle, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flesh import *
from mathutils.bvhtree import BVHTree

kind, work = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
look = len(sys.argv) > 4
t0 = time.time()
kit.clear()
parts = []
MACRO = lambda *w: [('macrodetails', n, k) for n, k in w]
AGED = MACRO(('caucasian-male-old', 0.6), ('caucasian-male-young', 0.4), ('universal-male-old-minmuscle-minweight', 0.8), ('universal-male-young-minmuscle-minweight', 0.2))
LEAN = MACRO(('caucasian-male-young', 1), ('universal-male-young-averagemuscle-minweight', 0.55), ('universal-male-young-minmuscle-minweight', 0.45))
HEAVY = MACRO(('caucasian-male-old', 0.4), ('caucasian-male-young', 0.6), ('universal-male-young-averagemuscle-averageweight', 0.5), ('universal-male-old-minmuscle-averageweight', 0.5))
GIANT = MACRO(('caucasian-male-young', 1), ('universal-male-young-maxmuscle-maxweight', 1))
WOMAN = MACRO(('caucasian-female-old', 0.5), ('caucasian-female-young', 0.5), ('universal-female-old-minmuscle-minweight', 0.5), ('universal-female-young-minmuscle-minweight', 0.5))
UNIT = 'expression/units/caucasian'
SNARL = [(UNIT, 'mouth-retraction', 0.8), (UNIT, 'mouth-upward-retraction', 0.7), (UNIT, 'mouth-open', 0.35), (UNIT, 'mouth-depression', 0.7), ('mouth', 'mouth-angles-down', 0.8), ('mouth', 'mouth-upperlip-height-decr', 0.7), (UNIT, 'nose-left-elevation', 0.6), (UNIT, 'nose-right-elevation', 0.6)]
HOLLOW = [('head', 'head-fat-decr', 0.8), ('cheek', 'l-cheek-inner-decr', 0.8), ('cheek', 'r-cheek-inner-decr', 0.8), ('cheek', 'l-cheek-bones-incr', 0.7), ('cheek', 'r-cheek-bones-incr', 0.7), ('eyes', 'l-eye-bag-incr', 0.6), ('eyes', 'r-eye-bag-incr', 0.6)]
WIDE = [(UNIT, 'eye-left-opened-up', 0.9), (UNIT, 'eye-right-opened-up', 0.9)]
SLIT = [(UNIT, 'eye-left-slit', 0.5), (UNIT, 'eye-right-slit', 0.3)]


def add(name, m, paint, tris, density=1.0, cloth=False, skirt=None, bones=None, keep=None, image=None):
    parts.append(dict(name=name, m=m, p=paint, tris=tris, density=density, cloth=cloth, skirt=skirt, bones=bones, keep=keep, image=image))


def snap(m, at):
    return m.v[np.argmin(np.linalg.norm(m.v - np.asarray(at), axis=1))]


def flesh(b, tris, wounds=(), hide=None, ribs_=0.003, spine=0.007, cord=0.0022, sunk=1.0, blood=0.7, stitch=None, tattoo=None, keep_=None, extra=None, eyes=True, bite=1.4, **skin):
    """The body itself, with everything that was done to it."""
    m = b.skin(2)
    m.push(ribs(b, m, ribs_) + backbone(b, m, spine) + cords(b, m, cord) + skull(b, m, sunk))
    if extra:
        extra(m)
    paint = dead_skin(b, m, **skin)
    face_paint(b, m, paint, blood=blood, seed=skin.get('seed', 0))
    for k, w in enumerate(wounds):
        w.at = snap(m, w.at)
        m.push(w.relief(m.v, k + 3))
        w.paint(paint, m.v, k + 3)
    if stitch:
        sew(m, paint, stitch)
    if tattoo:
        stencil(m, paint, *tattoo)
    head = m.a['w'][:, [I['head'], I['jaw']]].sum(1)
    if hide is not None:
        gone = hide(m.v, m.a['w'])
        m2 = m.keep(np.nonzero(gone[m.f].mean(1) < 0.5)[0])
        q = Paint(len(m2.v), 0)
        q.c, q.r, q.a = paint.c[m2.of], paint.r[m2.of], paint.a[m2.of]
        m, paint, head = m2, q, head[m2.of]
    hands = m.a['w'][:, [I[k + s] for s in 'LR' for k in ('hand', 'grip', 'toe')]].sum(1)
    add('body', m, paint, tris, keep=np.clip(head * 0.85 + hands * 0.45, 0, 1))
    for n, q, c in teeth(b, bite, skin.get('seed', 0)) if bite else ():
        add(n, q, c, 90 if n != 'tongue' else 40, 1.3)
    if eyes:
        for n, q, c in eyeballs(b, **(eyes if isinstance(eyes, dict) else {})):
            add(n, q, c, 60, 1.6)
    return m, paint


def polyline(p, pts):
    """Distance to a path, and how far along it."""
    best, along, run = np.full(len(p), 1e9), np.zeros(len(p)), 0.0
    for a, c in zip(pts, pts[1:]):
        a, c = np.asarray(a, float), np.asarray(c, float)
        l = np.linalg.norm(c - a)
        t = np.clip((p - a) @ (c - a) / l ** 2, 0, 1)
        d = np.linalg.norm(p - a - t[:, None] * (c - a), axis=1)
        k = d < best
        best[k], along[k] = d[k], run + t[k] * l
        run += l
    return best, along


def sew(m, paint, paths):
    """Closed with whatever thread there was."""
    for pts in paths:
        pts = [snap(m, q) for q in pts]
        dense = [snap(m, np.asarray(a) + (np.asarray(c) - a) * t) for a, c in zip(pts, pts[1:]) for t in np.linspace(0, 1, 7)[:-1]] + [pts[-1]]
        d, s = polyline(m.v, dense)
        d = d + 0.0025 * fbm(m.v, 55, 2, seed=77)
        k = (s / 0.021) % 1
        cross = bell(np.abs(k - 0.5), 0, 0.09) * (1 - step(0.014, 0.017, d))
        m.push(0.0032 * bell(d, 0.007, 0.0045) - 0.004 * bell(d, 0, 0.0024) + 0.0016 * cross)
        paint.lay(0.7 * bell(d, 0, 0.017), 0x5b2f33).lay(0.95 * bell(d, 0, 0.0032), 0x1c0505, 0.35).lay(cross * 0.95, 0x14110f, 0.8)


def stencil(m, paint, text, centre, height, normal, up=(0, 0, 1), colour=0x15161c):
    """Letters put on with a brush and a zinc plate."""
    from PIL import Image, ImageDraw, ImageFont
    f = ImageFont.load_default(120)
    w = int(f.getlength(text)) + 40
    im = Image.new('L', (w, 170))
    ImageDraw.Draw(im).text((20, 12), text, font=f, fill=255)
    a = np.asarray(im, float) / 255
    centre, n, up = snap(m, centre), np.asarray(normal, float), np.asarray(up, float)
    n /= np.linalg.norm(n)
    side = np.cross(up, n)
    side /= np.linalg.norm(side)
    q = m.v - centre
    u, v = (q @ side) / height * 170 + w / 2, 85 - (q @ np.cross(n, side)) / height * 170
    ok = (u > 1) & (v > 1) & (u < w - 2) & (v < 168) & (np.abs(q @ n) < 0.05) & (m.normals() @ n > 0.2)
    k = np.zeros(len(m.v))
    k[ok] = a[v[ok].astype(int), u[ok].astype(int)]
    paint.lay(k * step(-0.55, 0.05, fbm(m.v, 70, 3, seed=41)) * 0.85, colour)


# --- things to wear --------------------------------------------------------------------
def linen(m, tone, seed=0, blood=0.5, dirt=0.7, rough=0.92, weave=1.0, hem=None, seat=False):
    p = m.v
    paint = Paint(len(p), tone, rough)
    big, mid, fine = fbm(p, 4.5, 4, seed=seed), fbm(p, 17, 4, seed=seed + 1), fbm(p, 150, 2, seed=seed + 2)
    paint.lay(0.6 * step(-0.05, 0.45, big), np.array(hexa(tone)) * [0.62, 0.54, 0.4])
    ring = bell(fbm(p, 6, 3, seed=seed + 3), 0.12, 0.035)
    paint.lay(0.55 * ring, np.array(hexa(tone)) * [0.4, 0.3, 0.18])
    paint.lay(dirt * 0.6 * step(0.05, 0.5, mid), 0x2a241b)
    if hem is not None:
        paint.lay(dirt * step(0.32, 0.0, p[:, 2] - hem + 0.08 * mid), 0x1d1812)
    if blood:
        k = fbm(p, 5.2, 5, 0.6, seed=seed + 5)
        if seat:  # trousers stay clean around the hips
            k = k - 1.2 * step(0.19, 0.12, abs(p[:, 0])) * step(0.6, 0.7, p[:, 2]) - 1.2 * step(0.74, 0.82, p[:, 2])
        paint.lay(step(0.62 - blood, 0.74 - blood, k) * 0.92, 0x35090a, 0.6)
        paint.lay(step(0.76 - blood, 0.95 - blood, k) * 0.6, 0x170304, 0.42)
        paint.lay(step(0.42, 0.5, fbm(p * [1, 1, 0.5], 60, 2, seed=seed + 6)) * step(0.45 - blood, 0.7 - blood, k) * 0.8, 0x3a0b0a)
    m.push(0.0004 * weave * fine + 0.0018 * mid)
    paint.c *= (1 + 0.14 * fine)[:, None]
    return paint


def tatter(m, paint, edge, seed=0, holes=0.0, depth=0.07):
    """`edge`: distance to the nearest hem. Threads, tears and holes."""
    p = m.v
    n = fbm(p * [1, 1, 0.4], 26, 4, 0.6, seed=seed + 51) + 0.35 * fbm(p * [1.5, 1.5, 0.12], 120, 2, seed=seed + 52)
    paint.a = np.minimum(paint.a, (edge > depth * (0.5 + 0.9 * n)).astype(float))
    if holes:
        h = fbm(p, 9, 4, 0.62, seed=seed + 53) + 0.18 * fbm(p * [2, 2, 0.4], 70, 2, seed=seed + 54)
        cut = step(0.6 - holes, 0.61 - holes, h)
        paint.a = np.minimum(paint.a, 1 - cut)
        paint.lay(bell(h, 0.58 - holes, 0.06) * 0.7, 0x2b231a)
    return paint


def coat(b, waist, hem, sleeve, loose=0.03, flare=0.3, pleats=0.03, neck=None, front=0.0, frames=26, bend=0.3, shrink=-0.05, under=None, belt=0.0, seed=0):
    """Shirt, gown, greatcoat or dress: cut round the body, then let hang."""
    J = b.J
    neck = neck or J['neck'][2] - 0.03
    arm_ = lambda c: np.linalg.norm(c - J['armL'] * [np.sign(c[0]) or 1, 1, 1])
    sl = np.linalg.norm(J['foreL'] - J['armL']) + np.linalg.norm(J['handL'] - J['foreL'])

    def inside(c, f):
        side = J['armL'][0]
        if abs(c[0]) > side + 0.02:
            return arm_(c) < sleeve * sl
        return c[2] > waist - 0.06 and c[2] < neck - 0.3 * (c[1] - J['neck'][1])

    m = b.group('helper-tights', inside)
    arm = step(0.0, 0.08, np.abs(m.v[:, 0]) - J['armL'][0])
    m.push(loose * (1 - 0.25 * arm) - belt * bell(m.v[:, 2], waist, 0.035) * (1 - arm))
    faces = [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in m.f]
    loops = kit.boundary(faces)
    low = min((l for l in loops if abs(m.v[l][:, 0].mean()) < 0.05), key=lambda l: m.v[l][:, 2].mean())
    c0, ring = m.v[low].mean(0), m.v[low].copy()
    rows = max(3, int((ring[:, 2].mean() - hem) / 0.05))
    v, prev = [m.v], list(low)
    r = np.random.default_rng(seed + 3)
    ph = r.uniform(0, 6.28, 3)
    for j in range(1, rows + 1):
        k = j / rows
        q = ring.copy()
        q[:, 2] = ring[:, 2] * (1 - k) + hem * k
        ang = np.arctan2(q[:, 1] - c0[1], q[:, 0])
        s = 1 + k * flare + k * pleats * (np.sin(ang * 8 + ph[0]) + 0.6 * np.sin(ang * 13 + ph[1]))
        q[:, 0] = c0[0] + (q[:, 0] - c0[0]) * s
        q[:, 1] = c0[1] + (q[:, 1] - c0[1]) * (s + 0.25 * k * flare)
        base = sum(len(x) for x in v)
        cur = list(range(base, base + len(q)))
        v.append(q)
        for i in range(len(q)):
            n = (i + 1) % len(q)
            faces.append((prev[n], prev[i], cur[i], cur[n]))
        prev = cur
    g = Mesh(np.concatenate(v), faces).finer()
    sk = b.group('body')
    col = (sk.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in sk.f])
    if under is not None:
        col = kit.join(col, under)
    p = g.v
    pin = np.zeros(len(p))
    pin[(p[:, 2] > neck - 0.07) & (np.abs(p[:, 0]) < 0.12)] = 1
    pin[(p[:, 2] > J['armL'][2] - 0.02) & (np.abs(p[:, 0]) < J['armL'][0] * 0.95)] = np.maximum(pin[(p[:, 2] > J['armL'][2] - 0.02) & (np.abs(p[:, 0]) < J['armL'][0] * 0.95)], 0.6)
    if belt:
        pin[(np.abs(p[:, 2] - waist) < 0.015) & (np.abs(p[:, 0]) < J['armL'][0])] = 1
    away = np.linalg.norm(p - J['armL'] * np.stack([np.where(p[:, 0] < 0, -1, 1), np.ones(len(p)), np.ones(len(p))], 1), axis=1)
    cuff = (np.abs(p[:, 0]) > J['armL'][0] + 0.03) & (away > sleeve * sl - 0.05)
    pin[cuff] = 0.85
    fine, _ = kit.drape((p, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in g.f]), col, pin, frames=frames, bend=bend, tension=16, shrink=shrink, gravity=0.9)
    g.v = fine
    g = g.finer()
    g = g.finer() if len(g.v) < 60000 else g
    return g, away


def trousers(b, hem=0.08, top=None, loose=0.017, seed=0, bag=0.012):
    top = top or b.J['pelvis'][2] + 0.09
    m = b.group('helper-tights', lambda c, f: hem < c[2] < top and abs(c[0]) < b.J['armL'][0] + 0.09)
    m = m.finer().finer()
    p = m.v
    knee = bell(p[:, 2], b.J['calfL'][2], 0.09)
    fold = 0.004 * np.sin(p[:, 2] * 85 + 3 * np.sin(p[:, 0] * 30 + seed) + 2.4 * np.sin(p[:, 1] * 24)) + 0.003 * np.sin(p[:, 2] * 37 + p[:, 1] * 55 + seed)
    m.push(loose + bag * knee + fold * (0.5 + 0.9 * knee) + 0.004 * fbm(p, 16, 3, seed=seed))
    return m


def boots(b, top=0.2):
    m = b.group('helper-tights', lambda c, f: c[2] < top and abs(c[0]) < 0.45).finer().finer()
    p = m.v
    crease = bell(-p[:, 1], 0.05, 0.03) * np.sin(-p[:, 1] * 330) * step(0.05, 0.07, p[:, 2])
    m.push(0.012 + 0.0025 * crease + 0.003 * fbm(p, 20, 3, seed=4) * step(0.05, 0.12, p[:, 2]))
    m.v[:, 2] = np.maximum(m.v[:, 2], 0.0)
    paint = Paint(len(p), 0x2e2219, 0.6)
    paint.lay(0.7 * step(-0.1, 0.5, fbm(p, 14, 4, seed=5)), 0x4b3a2a, 0.75).lay(step(0.07, 0.0, p[:, 2] + 0.03 * fbm(p, 20, 3, seed=6)), 0x241d15, 0.9)
    return m, paint


def wrap(b, m, path, width, turns_lift=0.004, seed=0, tone=0x8f866c, blood=0.5):
    """A bandage laid along a path on the surface."""
    s = kit.tree(m.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in m.f])
    v, f = kit.strap(path, width, 0.0022, s, turns_lift, step=0.009)
    g = Mesh(v, f).finer(False)
    p = g.v
    g.push(0.0012 * fbm(p, 60, 3, seed=seed))
    paint = linen(g, tone, seed, blood, 0.6)
    g.push(0.0009 * np.sin(p[:, 2] * 520 + 9 * fbm(p, 20, 2, seed=seed)))
    return g, paint


def winding(centre, axis, r0, r1, length, turns, start=0.0, wobble=0.0, seed=0):
    """Points of a spiral round an axis."""
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    u = np.cross(axis, [0.3, 1, 0.1])
    u /= np.linalg.norm(u)
    w = np.cross(axis, u)
    rng = np.random.default_rng(seed)
    out = []
    n = int(turns * 14)
    for i in range(n + 1):
        t = i / n
        a = start + 2 * np.pi * turns * t
        r = r0 + (r1 - r0) * t
        out.append(np.asarray(centre) + axis * (length * t + wobble * np.sin(a + rng.uniform(-0.2, 0.2))) + (u * np.cos(a) + w * np.sin(a)) * r)
    return out


def rag(points, width, seed=0, tone=0x8f866c, blood=0.5):
    """A loose end hanging in the air."""
    path = kit.curve(points, 0.012)
    tan = np.gradient(path, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    side = np.cross(tan, [0.2, 1, 0.1])
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    k = 7
    v = np.array([p + s * width * (q / (k - 1) - 0.5) + 0.004 * np.sin(q * 1.7 + i * 0.4) * np.cross(s, t) for i, (p, s, t) in enumerate(zip(path, side, tan)) for q in range(k)])
    f = [(i * k + q, i * k + q + 1, (i + 1) * k + q + 1, (i + 1) * k + q) for i in range(len(path) - 1) for q in range(k - 1)]
    m = Mesh(v, f).finer().finer()
    paint = linen(m, tone, seed, blood)
    end = np.linalg.norm(m.v - path[-1], axis=1)
    return m, tatter(m, paint, end, seed, 0.0, 0.05)


def strap(b, m, pts, width, thick=0.004, tone=0x2e2017, lift=0.003, closed=False):
    s = kit.tree(m.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in m.f])
    v, f = kit.strap(pts, width, thick, s, lift, closed=closed)
    g = Mesh(v, f).finer(False)
    paint = Paint(len(g.v), tone, 0.6)
    paint.lay(0.7 * step(0, 0.5, fbm(g.v, 40, 3, seed=2)), np.array(hexa(tone)) * 2.1, 0.75)
    return g, paint


def iron(m, seed=0, tone=0x3b3835, rust=0.6, soot=0.4):
    p = m.v
    paint = Paint(len(p), tone, 0.46)
    n, k = fbm(p, 9, 5, 0.6, seed=seed), fbm(p, 60, 4, seed=seed + 1)
    paint.lay(rust * step(-0.05, 0.4, n + 0.3 * k), 0x4d2a18, 0.85).lay(rust * 0.7 * step(0.2, 0.55, n + 0.4 * k), 0x7a4322, 0.9)
    paint.lay(soot * step(0.0, 0.5, -n + 0.3 * k), 0x100e0d, 0.75)
    m.push(0.0012 * k + 0.0016 * np.minimum(0, n))
    return paint


def rivets(m, paint, pts, r=0.011, h=0.007):
    for q in pts:
        d = np.linalg.norm(m.v - q, axis=1)
        m.push(h * np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)))
        paint.lay(0.7 * bell(d, r * 1.25, r * 0.25), 0x0c0a09)


def hang(b, under, top, low, width, seed=0, lift=0.012, waist=None):
    """An apron: lies on what is under it, then falls straight."""
    s = kit.tree(*under)
    nx, nz = 34, 60
    v = np.zeros((nz + 1, nx + 1, 3))
    for j in range(nz + 1):
        z = top + (low - top) * j / nz
        for i in range(nx + 1):
            u = i / nx * 2 - 1
            x = u * width(z)
            hit = s.ray_cast(Vector((x, -1.2, z)), Vector((0, 1, 0)))[0]
            v[j, i] = (x, hit[1] - lift if hit else np.nan, z)
    y = v[..., 1]
    touch = np.where(np.isnan(y), 9, y + lift * 0.5)
    for j in range(nz + 1):
        ok = ~np.isnan(y[j])
        y[j] = np.interp(np.arange(nx + 1), np.nonzero(ok)[0], y[j][ok]) if ok.any() else y[j - 1]
        # Past the hips it bends back instead of standing out like a board.
        x, mid = np.abs(v[j, :, 0]), y[j].min()
        r = max(0.12, np.abs(v[j, ok, 0]).max() if ok.any() else 0.18)
        y[j] = np.maximum(y[j], mid + (r * 1.25) * (1 - np.sqrt(np.clip(1 - (x / (r * 1.32)) ** 2, 0, 1))) * step(0.3, 0.9, x / r))
    waist = waist or b.J['pelvis'][2] + 0.06
    for j in range(1, nz + 1):
        if v[j, 0, 2] < waist:
            # Cloth cannot fall inward faster than it hangs.
            y[j] = np.minimum(y[j], y[j - 1] + 0.004)
    for _ in range(3):
        y[1:-1] = (y[:-2] + y[1:-1] * 2 + y[2:]) / 4
        y[:, 1:-1] = np.minimum(y[:, 1:-1], (y[:, :-2] + y[:, 1:-1] * 2 + y[:, 2:]) / 4)
    y[:] = np.minimum(y, touch)
    fall = step(waist, low, v[..., 2])
    u = np.linspace(-1, 1, nx + 1)[None]
    v[..., 1] -= fall * (0.018 * (1 + np.sin(u * 9 + seed)) + 0.012 * (1 + np.sin(u * 17 + 2 * seed)))
    f = [(j * (nx + 1) + i, (j + 1) * (nx + 1) + i, (j + 1) * (nx + 1) + i + 1, j * (nx + 1) + i + 1) for j in range(nz) for i in range(nx)]
    m = Mesh(v.reshape(-1, 3), f).finer().finer()
    return m


# --- who they were --------------------------------------------------------------------------
def patient():
    b = Body(AGED + HOLLOW + SNARL + [('neck', 'neck-scale-horiz-decr', 0.5)], claw=1.0, gape=0.16)
    g, away = coat(b, 1.0, 0.50, 0.62, loose=0.024, flare=0.34, pleats=0.05, seed=1)
    paint = linen(g, 0x8f8b7d, 3, 0.36, 0.9, hem=0.5)
    edge = np.where(np.abs(g.v[:, 0]) > b.J['armL'][0] + 0.06, 1, g.v[:, 2] - g.v[:, 2].min())
    tatter(g, paint, edge, 4, 0.05, 0.13)
    wounds = [Wound([0.07, -0.1, 0.42], 0.035, 0.008, 0.2), Wound([-0.3, -0.1, 1.2], 0.04, 0.01, 0.1), Wound(b.eyes['r'] + [-0.03, 0, 0.055], 0.022, 0.005, 0.1)]
    hide = lambda p, w: ((p[:, 2] > 0.66) & (p[:, 2] < b.J['neck'][2] - 0.07) & (np.abs(p[:, 0]) < b.J['armL'][0] + 0.0)).astype(float)
    m, sk = flesh(b, 2700, wounds, hide, tone=0x9c978b, seed=1, eyes=dict(colour=0xb9b6a8, iris=0xa9ada6, pupil=0x8b908a))
    add('gown', g, paint, 1500, 0.72, cloth=True, skirt=(1.0, 0.18))
    # Half the head under a dressing that was never changed.
    head = b.skin(1)
    c = b.J['head'] + [0, 0.035, 0.085]
    band, bp = wrap(b, head, winding(c - [0, 0, 0.028], [0.12, -0.10, 1], 0.11, 0.105, 0.05, 2.6, 0.4, 0.012, 3), 0.042, 0.005, 9, blood=0.34)
    band2, bp2 = wrap(b, head, winding(c + [0, 0.01, -0.03], [0.62, -0.18, 0.78], 0.115, 0.11, 0.03, 1.55, 1.4, 0.01, 4), 0.04, 0.0072, 10, blood=0.5)
    add('band', band, bp, 260, 0.9, cloth=True)
    add('band2', band2, bp2, 200, 0.9, cloth=True)
    r1, rp = rag([c + [-0.09, 0.07, -0.02], c + [-0.10, 0.10, -0.10], c + [-0.085, 0.12, -0.2], c + [-0.10, 0.10, -0.29]], 0.036, 5)
    add('rag', r1, rp, 60, 0.7, cloth=True, bones=dict(head=1))
    w1, wp = wrap(b, b.skin(1), winding(b.J['foreL'] * 0.75 + b.J['handL'] * 0.25, b.J['handL'] - b.J['foreL'], 0.05, 0.045, 0.13, 3.2, 0, 0, 6), 0.036, 0.004, 12, blood=0.42)
    add('wrist', w1, wp, 200, 0.8, cloth=True)
    return b


def volunteer():
    b = Body(LEAN + HOLLOW + SNARL + SLIT + [('head', 'head-rectangular', 0.4)], claw=0.85, gape=0.12)
    n, c = b.J['neck'], b.J['chest']
    low = b.J['pelvis'][2]
    s = b.J['armL'] - [0.055, 0.03, 0.0]
    y = [[s * [1, 1, 1], [0.075, -0.15, 1.33], [0, -0.17, 1.24], [0, -0.17, low + 0.1]], [s * [-1, 1, 1], [-0.075, -0.15, 1.33], [0, -0.17, 1.24]]]
    cheek = b.eyes['r'] + [-0.018, 0.012, -0.075]
    wounds = [Wound(cheek, 0.027, 0.016, 0.22), Wound([0.17, 0.0, 1.45], 0.045, 0.014, 0.3), Wound([-0.12, -0.12, 1.02], 0.03, 0.01, 0.12)]
    hide = lambda p, w: ((p[:, 2] < low + 0.02) & (p[:, 2] > 0.13) & (np.abs(p[:, 0]) < 0.3)).astype(float)
    m, sk = flesh(b, 3100, wounds, hide, ribs_=0.0035, tone=0x99968c, seed=5, stitch=y, tattoo=('14', [0.085, -0.2, 1.36], 0.06, (0.25, -1, 0.1)), eyes=dict(colour=0xc2bfae, iris=0x8f9a9c, pupil=0x14181a))
    t = trousers(b, 0.10, low + 0.1, seed=2)
    tp = linen(t, 0x4d5358, 21, 0.3, 0.9, hem=0.1, seat=True)
    tatter(t, tp, t.v[:, 2] - t.v[:, 2].min(), 6, 0.1, 0.1)
    add('trousers', t, tp, 900, 0.75, cloth=True)
    belt, bp = strap(b, t, winding([0, 0.0, low + 0.075], [0, 0.02, 1], 0.17, 0.17, 0.0, 1.0)[:-1], 0.034, 0.004, 0x2b1d13, closed=True)
    add('belt', belt, bp, 110, 0.8)
    for k, x in enumerate((0.09, -0.1)):
        r1, rp = rag([[x, -0.13, low + 0.08], [x * 1.25, -0.165, low - 0.03], [x * 1.3, -0.15, low - 0.17], [x * 1.1, -0.17, low - 0.24]], 0.03, 7 + k, 0x5b4a35, 0.2)
        add('brace' + str(k), r1, rp, 44, 0.6, cloth=True, skirt=(low + 0.02, 0.2))
    return b


def orderly():
    b = Body(HEAVY + SNARL + [('head', 'head-square', 0.4), ('stomach', 'stomach-tone-decr', 0.6)], claw=0.7, gape=0.2)
    low = b.J['pelvis'][2]
    g, away = coat(b, 1.02, 0.86, 0.5, loose=0.02, flare=0.05, pleats=0.0, seed=4, frames=22)
    paint = linen(g, 0x87816d, 13, 0.32, 0.6)
    tatter(g, paint, np.full(len(g.v), 1.0), 14, 0.1, 0.05)
    scalp = b.J['head'] + [0.05, 0.03, 0.15]
    wounds = [Wound(b.eyes['l'] + [0.012, 0.01, -0.012], 0.036, 0.014, 0.35), Wound(scalp, 0.045, 0.012, 0.3), Wound(b.J['foreR'] + [0, -0.05, -0.06], 0.05, 0.014, 0.0)]
    hide = lambda p, w: (((p[:, 2] < b.J['neck'][2] - 0.06) & (np.abs(p[:, 0]) < b.J['armL'][0] + 0.0)) & (p[:, 2] > 0.02)).astype(float)
    m, sk = flesh(b, 1900, wounds, hide, ribs_=0, spine=0.002, cord=0.0012, sunk=0.5, tone=0xa09a90, seed=9, blue=0.8, eyes=dict(colour=0xc9c2a4, iris=0xa5a48f, pupil=0x7a7a6c))
    t = trousers(b, 0.10, low + 0.12, seed=5)
    tp = linen(t, 0x3a3835, 31, 0.12, 0.8, hem=0.1, seat=True)
    add('trousers', t, tp, 620, 0.62, cloth=True)
    add('shirt', g, paint, 1000, 0.75, cloth=True)
    bo, bp = boots(b)
    add('boots', bo, bp, 420, 0.7)
    solid = kit.join((g.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in g.f]), (t.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in t.f]))
    a = hang(b, solid, 1.32, 0.42, lambda z: 0.115 + 0.095 * step(1.24, 1.05, z), 2)
    ap = linen(a, 0xa39c86, 41, 0.5, 0.75, hem=0.42)
    tatter(a, ap, np.minimum(a.v[:, 2] - a.v[:, 2].min(), 1), 16, 0.06, 0.09)
    add('apron', a, ap, 620, 0.8, cloth=True, skirt=(low + 0.05, 0.22))
    for s in (-1, 1):
        q, qp = strap(b, g, [[s * 0.11, -0.2, 1.31], [s * 0.1, -0.12, 1.46], [s * 0.06, 0.02, 1.5], [s * -0.02, 0.12, 1.44]], 0.028, 0.003, 0x8a836d)
        add('tie' + str(s), q, qp, 70, 0.6)
    return b


def runner():
    b = Body(LEAN + HOLLOW + SNARL + WIDE + [('head', 'head-invertedtriangular', 0.4), ('neck', 'neck-scale-horiz-decr', 0.4)], claw=1.15, gape=0.42)
    low = b.J['pelvis'][2]
    temple = [b.eyes[s] + [k * 0.045, 0.05, 0.02] for s, k in (('l', 1), ('r', -1))]
    wounds = [Wound(temple[0], 0.02, 0.004, 0.05), Wound(temple[1], 0.02, 0.004, 0.05), Wound([-0.1, -0.13, 1.18], 0.055, 0.016, 0.4), Wound([0.2, -0.05, 0.8], 0.04, 0.01, 0.3)]
    hide = lambda p, w: ((p[:, 2] < low + 0.0) & (p[:, 2] > 0.60) & (np.abs(p[:, 0]) < 0.3)).astype(float)
    m, sk = flesh(b, 3300, wounds, hide, ribs_=0.004, spine=0.008, cord=0.003, blood=1.0, tone=0xa39d92, seed=14, tattoo=('22', [-0.09, -0.2, 1.37], 0.055, (-0.25, -1, 0.1)), eyes=dict(colour=0xd2cbb8, iris=0xb8c2c0, pupil=0x0d0f10))
    t = trousers(b, 0.44, low + 0.1, seed=8, bag=0.004)
    tp = linen(t, 0x8c8570, 23, 0.4, 0.8, hem=0.44, seat=True)
    tatter(t, tp, t.v[:, 2] - t.v[:, 2].min(), 9, 0.14, 0.16)
    add('trousers', t, tp, 760, 0.75, cloth=True)
    belt, bp = strap(b, t, winding([0, 0.0, low + 0.08], [0, 0.02, 1], 0.17, 0.17, 0.0, 1.0)[:-1], 0.012, 0.004, 0x6d634b, closed=True)
    add('cord', belt, bp, 90, 0.7)
    # What he was tied down with.
    for s in 'LR':
        at = b.J['fore' + s] * 0.16 + b.J['hand' + s] * 0.84
        q, qp = strap(b, b.skin(1), winding(at, b.J['hand' + s] - b.J['fore' + s], 0.05, 0.05, 0.0, 1.0)[:-1], 0.044, 0.005, 0x3a2516, closed=True)
        add('cuff' + s, q, qp, 90, 0.8)
        k = 1 if s == 'L' else -1
        r1, rp = rag([at + [k * 0.02, 0.03, -0.02], at + [k * 0.04, 0.05, -0.12], at + [k * 0.02, 0.04, -0.26], at + [k * 0.05, 0.05, -0.36]], 0.034, 17 + k, 0x3a2516, 0.0)
        add('tail' + s, r1, rp, 44, 0.6, cloth=True, bones={'hand' + s: 0.5, 'fore' + s: 0.5})
    return b


def crawler():
    long = dict(armL=1.22, armR=1.22, foreL=1.42, foreR=1.42, gripL=1.25, gripR=1.25, handL=1.15, handR=1.15, thighL=1.08, thighR=1.08, calfL=1.25, calfR=1.25, neck=1.5)
    b = Body(LEAN + HOLLOW + SNARL + [('head', 'head-scale-depth-incr', 0.6)], claw=1.25, gape=0.5, long=long)
    low = b.J['pelvis'][2]

    def blind(m):
        # Skin has grown over where the eyes were.
        for s, e in b.eyes.items():
            r = np.linalg.norm((m.v - e) / [0.026, 0.05, 0.02], axis=1)
            k = bell(r, 0, 0.75) * (m.v[:, 1] < e[1] + 0.02)
            m.v[:, 1] += k * (e[1] - 0.006 - m.v[:, 1]) * 0.9

    wounds = [Wound([0.1, 0.08, 1.1], 0.06, 0.012, 0.2), Wound([-0.13, -0.05, 1.0], 0.05, 0.016, 0.2)]
    m, sk = flesh(b, 3900, wounds, None, ribs_=0.006, spine=0.017, cord=0.0036, sunk=0.8, blood=1.0, tone=0xa3a198, seed=21, blue=0.8, vein_amp=1.5, eyes=dict(colour=0x9b8f88, iris=0x9b8f88, pupil=0x9b8f88), extra=blind, dirt=0.9, bite=1.6)
    for q in parts:
        if q['name'].startswith('eye'):
            e = b.eyes[q['name'][-1]]
            q['m'].v = e + (q['m'].v - e) * 1.16
            q['m'].a['eye'][:] = 0
            q['p'].r[:] = 0.4
            q['p'].lay(0.8 * bell(np.abs(q['m'].v[:, 2] - e[2] + 0.0015 * np.sin(q['m'].v[:, 0] * 300)), 0, 0.0012), 0x3b1d1c)
    for e in b.eyes.values():
        r = np.linalg.norm((m.v - e) / [0.024, 0.06, 0.018], axis=1)
        crease = bell(np.abs(m.v[:, 2] - e[2] + 0.002 * np.sin(m.v[:, 0] * 260)), 0, 0.0016) * (1 - step(0.6, 1.0, r)) * (m.v[:, 1] < e[1] + 0.02)
        sk.lay(crease * 0.8, 0x3b1d1c)
    body_ = b.skin(1)
    w1, wp = wrap(b, body_, winding([0, 0.0, low - 0.045], [0.06, 0.04, 1], 0.17, 0.165, 0.15, 3.6, 0, 0.012, 2), 0.06, 0.005, 25, blood=0.45)
    add('wrap', w1, wp, 380, 0.7, cloth=True)
    w2, wp2 = wrap(b, body_, winding(b.J['armR'] * 0.6 + b.J['foreR'] * 0.4, b.J['foreR'] - b.J['armR'], 0.06, 0.055, 0.16, 3.4, 0, 0, 6), 0.04, 0.004, 26, blood=0.5)
    add('sling', w2, wp2, 220, 0.7, cloth=True)
    r1, rp = rag([[-0.1, -0.1, low - 0.02], [-0.12, -0.15, low - 0.12], [-0.1, -0.13, low - 0.26], [-0.13, -0.14, low - 0.36]], 0.05, 27, blood=0.5)
    add('rag', r1, rp, 60, 0.6, cloth=True, bones=dict(pelvis=0.6, thighR=0.4))
    return b


def dodger():
    b = Body(LEAN + HOLLOW, claw=0.9, gape=0.0)
    low = b.J['pelvis'][2]
    t = trousers(b, 0.09, low + 0.1, seed=12)
    tp = linen(t, 0x45443c, 51, 0.1, 1.0, hem=0.1, seat=True)
    solid = lambda q: (q.v, [tuple(x) if x[2] != x[3] else tuple(x[:3]) for x in q.f])
    g, away = coat(b, 1.04, 0.44, 0.93, loose=0.03, flare=0.42, pleats=0.05, seed=9, frames=30, bend=0.45, belt=0.014)
    paint = linen(g, 0x5b5f55, 61, 0.2, 0.95, hem=0.44)
    # Buttoned once. The skirts have gone to ribbons.
    x = np.abs(g.v[:, 0] + 0.012 * np.sin(g.v[:, 2] * 9)) + (g.v[:, 1] > -0.02)
    slit = np.where(g.v[:, 2] < 0.95, x, 1)
    tatter(g, paint, np.minimum(g.v[:, 2] - g.v[:, 2].min(), slit * 1.2), 18, 0.08, 0.17)
    seam = bell(g.v[:, 0], 0.012, 0.004) * (g.v[:, 1] < 0) * (g.v[:, 2] > 0.95)
    g.push(-0.004 * seam)
    paint.lay(seam * 0.6, 0x15140f)
    hide = lambda p, w: 1 - ((w[:, [I[k + s] for s in 'LR' for k in ('hand', 'grip')]].sum(1) > 0.35) | ((w[:, I['neck']] > 0.35) & (p[:, 2] < b.J['head'][2] + 0.015))).astype(float)
    m, sk = flesh(b, 1300, [], hide, ribs_=0, spine=0, tone=0x8f8d80, seed=31, blood=0, eyes=False, bite=0)
    add('trousers', t, tp, 420, 0.6, cloth=True)
    add('coat', g, paint, 1900, 0.8, cloth=True, skirt=(1.0, 0.2))
    bo, bp = boots(b, 0.3)
    add('boots', bo, bp, 440, 0.7)
    belt, bp2 = strap(b, g, winding([0, 0.0, 1.04], [0, 0.02, 1], 0.2, 0.2, 0.0, 1.0)[:-1], 0.042, 0.005, 0x33231a, closed=True)
    add('belt', belt, bp2, 110, 0.8)
    mask(b, g)
    return b


def mask(b, clothes):
    """Poly Haven's old gas mask, pulled over what is left of the face."""
    from PIL import Image
    folder = os.environ['ASHLINE_HAVEN'] + '/old_gas_mask/'
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=folder + 'old_gas_mask.gltf')
    o = next(q for q in bpy.data.objects if q not in before and q.type == 'MESH')
    me = o.data
    v = np.array([(o.matrix_world @ q.co)[:] for q in me.vertices])
    uv = np.zeros((len(v), 2))
    for l, u in zip(me.loops, me.uv_layers.active.data):
        uv[l.vertex_index] = u.uv
    for q in [q for q in bpy.data.objects if q not in before]:
        bpy.data.objects.remove(q)
    m = Mesh(v, [tuple(q.vertices) for q in me.polygons], uv=uv)
    m = m.keep(np.nonzero(m.v[m.f][..., 2].mean(1) > -0.208)[0]).finer(False)
    pick = lambda n: np.asarray(Image.open(folder + 'textures/' + n).convert('RGB'), float) / 255
    at = lambda im: im[np.clip(((1 - m.a['uv'][:, 1] % 1) * len(im)).astype(int), 0, len(im) - 1), np.clip((m.a['uv'][:, 0] % 1 * len(im)).astype(int), 0, len(im) - 1)]
    paint = Paint(len(m.v), 0)
    paint.c = at(pick('old_gas_mask_diff_1k.jpg')) ** 2.2 * 1.9
    paint.r = at(pick('old_gas_mask_arm_1k.jpg'))[:, 1]
    x, z = np.abs(m.v[:, 0]) - 0.0485, m.v[:, 2] - 0.006
    lens = step(0.030, 0.026, np.hypot(x, z * 0.92)) * (m.v[:, 1] < -0.06)
    paint.lay(lens, 0x0d100e, 0.06)
    paint.lay(0.6 * step(0.0, 0.5, fbm(m.v, 26, 4, seed=3)) * (1 - lens), 0x4a4235, 0.85)
    paint.lay(0.8 * step(0.35, 0.5, fbm(m.v * [1, 1, 0.4], 30, 3, seed=6)) * (m.v[:, 2] < 0.0) * (1 - lens), 0x2a0808, 0.5)
    m.a['eye'] = lens
    eye_ = (b.eyes['l'] + b.eyes['r']) / 2
    shift = eye_ - [0, -0.105, 0.006] + [0, 0.004, 0]
    m.v = m.v * [1.0, 1.06, 1.06] + shift
    add('mask', m, paint, 900, 1.35, bones=dict(head=1))
    mouth = np.array([0, -0.150, -0.2]) * [1.0, 1.06, 1.06] + shift
    low = b.J['spine'][2] + 0.06
    s = kit.tree(clothes.v, [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in clothes.f])
    y = lambda x_, z_: s.ray_cast(Vector((x_, -1, z_)), Vector((0, 1, 0)))[0][1]
    can = np.array([0.10, y(0.1, low) - 0.045, low])
    path = [mouth + [0, 0.012, 0.02], mouth + [0, -0.012, -0.05], [0.012, y(0.012, 1.34) - 0.05, 1.335], [0.05, y(0.05, 1.24) - 0.035, 1.235], can + [0, 0, 0.075]]
    hv, hf = kit.tube(path, 0.0185, 20, 0.0028)
    h = Mesh(hv, hf)
    turn = np.repeat(np.arange(len(hv) // 20), 20)
    h.push(0.0032 * np.sin(turn * 2 * np.pi / 4.0))
    hp = Paint(len(hv), 0x1b1917, 0.6).lay(0.5 * step(0, 0.5, fbm(hv, 30, 3, seed=7)), 0x4a4235, 0.85)
    along = turn / turn.max()
    h.a['along'] = along
    add('hose', h, hp, 460, 0.8, bones='hose')
    cv, cf = kit.lathe([(0.0, -0.085), (0.046, -0.085), (0.05, -0.08), (0.05, -0.03), (0.0475, -0.027), (0.05, -0.022), (0.05, 0.05), (0.046, 0.055), (0.024, 0.062), (0.022, 0.08), (0.0, 0.082)], 40, (1.15, 0.85))
    c = Mesh(cv + can, cf).finer()
    add('canister', c, iron(c, 5, 0x3c4238, 0.5, 0.4), 150, 0.8, bones=dict(spine=0.6, chest=0.4))


def stoker():
    b = Body(GIANT + [('head', 'head-scale-horiz-decr', 0.2), ('neck', 'neck-scale-horiz-incr', 0.8), ('torso', 'torso-vshape-incr', 0.4)], claw=0.9, gape=0.1)
    for a in ('V',):
        b.V = b.V * 1.17
    b.J = {k: v * 1.17 for k, v in b.J.items()}
    b.ends = {k: v * 1.17 for k, v in b.ends.items()}
    b.eyes = {k: v * 1.17 for k, v in b.eyes.items()}
    b.mouth = b.mouth * 1.17
    low = b.J['pelvis'][2]

    def burnt(m):
        k = fbm(m.v, 24, 4, seed=5)
        m.push(-0.004 * np.exp(-(fbm(m.v, 17, 3, seed=8) / 0.05) ** 2) + 0.002 * k)

    hide = lambda p, w: ((p[:, 2] < low + 0.05) & (np.abs(p[:, 0]) < 0.36) | (w[:, [I['head'], I['jaw']]].sum(1) > 0.5)).astype(float)
    m, sk = flesh(b, 2100, [Wound([0.1, 0.2, 1.35], 0.09, 0.016, 0.4), Wound([-0.16, 0.18, 1.2], 0.07, 0.014, 0.3)], hide, ribs_=0, spine=0.006, cord=0.003, tone=0x6b5a50, seed=41, blood=0, extra=burnt, eyes=False, dirt=1.0, bite=0)
    crack = np.exp(-(fbm(m.v, 17, 3, seed=8) / 0.05) ** 2)
    char = step(-0.15, 0.4, fbm(m.v, 6, 4, seed=43))
    sk.lay(0.8 * char, 0x191412, 0.8).lay(0.7 * crack * char, 0x4e120d, 0.35)
    t = trousers(b, 0.12, low + 0.12, loose=0.02, seed=15)
    tp = linen(t, 0x2e2a26, 71, 0.05, 1.0, hem=0.1, seat=True)
    add('trousers', t, tp, 700, 0.6, cloth=True)
    bo, bp = boots(b, 0.3)
    add('boots', bo, bp, 460, 0.7)
    tup = lambda q: (q.v, [tuple(x) if x[2] != x[3] else tuple(x[:3]) for x in q.f])
    solid = kit.join(tup(b.skin(1)), tup(t))
    # Boiler plate over the ribs, bent to fit with a hammer.
    top, bot = b.J['armL'][2] - 0.0, low + 0.2
    pl = hang(b, solid, top, bot, lambda z: 0.17 + 0.05 * step(top, top - 0.2, z), 0, 0.03, waist=0)
    q = pl.v
    flat = (q[:, 1] - np.median(q[:, 1])) * 0.55 + np.median(q[:, 1]) - 0.035
    pl.v = np.stack([q[:, 0], np.minimum(flat, q[:, 1]), q[:, 2]], 1)
    back = Mesh(pl.v + [0, 0.012, 0], pl.f[:, ::-1])
    pl = Mesh(np.concatenate([pl.v, back.v]), np.concatenate([pl.f, back.f + len(pl.v)]))
    ip = iron(pl, 3)
    half = len(pl.v) // 2
    f_ = pl.v[:half]
    pts = []
    for z in np.linspace(bot + 0.03, top - 0.03, 6):
        w = 0.17 + 0.05 * step(top, top - 0.2, z) - 0.022
        pts += [f_[np.argmin(np.abs(f_[:, 0] - x) + np.abs(f_[:, 2] - z))] for x in (-w, w)]
    for x in np.linspace(-0.12, 0.12, 4):
        pts += [f_[np.argmin(np.abs(f_[:, 0] - x) + np.abs(f_[:, 2] - z))] for z in (bot + 0.03, top - 0.03, (top + bot) / 2)]
    rivets(pl, ip, pts, 0.013, 0.009)
    seam = bell(pl.v[:, 2], (top + bot) / 2 - 0.025, 0.002)
    ip.lay(seam, 0x070606)
    add('plate', pl, ip, 420, 0.9, bones=dict(chest=0.75, spine=0.25))
    for s in (-1, 1):
        sp, spp = strap(b, b.skin(1), [[s * 0.14, -0.2, top - 0.02], [s * 0.15, -0.02, top + 0.12], [s * 0.1, 0.16, top - 0.02], [s * -0.03, 0.2, top - 0.22]], 0.05, 0.006, 0x2a1b12)
        add('strap' + str(s), sp, spp, 90, 0.6)
    # And a pot for a head: rolled sheet, one slit.
    h = b.J['head'] + [0, 0.03, 0.0]
    prof = [(0.138, -0.10), (0.142, -0.098), (0.142, 0.02), (0.142, 0.17), (0.136, 0.20), (0.115, 0.216), (0.06, 0.225), (0.0, 0.227)]
    dense = [(np.interp(t_, np.arange(len(prof)), [p_[0] for p_ in prof]), np.interp(t_, np.arange(len(prof)), [p_[1] for p_ in prof])) for t_ in np.linspace(0, len(prof) - 1, 90)]
    v, f = kit.lathe(dense, 150, (0.9, 1.12))
    pot = Mesh(v + h, f).finer()
    ang = np.arctan2(pot.v[:, 0] - h[0], -(pot.v[:, 1] - h[1]))
    z = pot.v[:, 2] - h[2]
    pot.push(-0.012 * bell(ang, 0.5, 0.18) * bell(z, 0.12, 0.04) - 0.008 * bell(ang, -1.6, 0.25) * bell(z, 0.05, 0.05))
    pp = iron(pot, 9, rust=0.5, soot=0.7)
    ring = [h + [np.sin(a) * 0.142 * 0.9, -np.cos(a) * 0.142 * 1.12, zz] for a in np.linspace(-np.pi, np.pi, 17)[:-1] for zz in (-0.08, 0.175)]
    rivets(pot, pp, ring, 0.010, 0.006)
    band = step(0.022, 0.018, np.abs(z - 0.075)) * step(0.72, 0.68, np.abs(ang))
    pot.push(0.005 * band)
    slot = step(0.0085, 0.0065, np.abs(z - 0.076)) * step(0.52, 0.49, np.abs(ang))
    pot.push(-0.02 * slot)
    pp.lay(slot, 0x010101, 0.95)
    holes_ = np.zeros(len(z))
    for i in range(-2, 3):
        for j in range(3):
            holes_ = np.maximum(holes_, step(0.0055, 0.004, np.hypot((ang - i * 0.16 - 0.08 * (j % 2)) * 0.14, z + 0.02 + 0.02 * j)))
    pot.push(-0.008 * holes_)
    pp.lay(holes_, 0x010101, 0.95)
    add('pot', pot, pp, 520, 1.2, bones=dict(head=1))
    a = hang(b, solid, low + 0.12, 0.5, lambda z_: 0.25, 5, 0.03)
    ap = Paint(len(a.v), 0x2c1e15, 0.62)
    n = fbm(a.v, 11, 4, seed=81)
    ap.lay(0.7 * step(-0.1, 0.5, n), 0x4a3424, 0.75).lay(0.7 * step(0.0, 0.5, -n), 0x0f0b09, 0.5)
    a.push(0.002 * fbm(a.v, 40, 3, seed=82))
    tatter(a, ap, a.v[:, 2] - a.v[:, 2].min(), 19, 0.0, 0.08)
    add('apron', a, ap, 420, 0.8, cloth=True, skirt=(low, 0.25))
    return b


def matron():
    long = dict(foreL=1.14, foreR=1.14, gripL=1.35, gripR=1.35, neck=1.25)
    b = Body(WOMAN + HOLLOW + SNARL, claw=0.6, gape=0.3, long=long)
    k = 1.09
    b.V, b.mouth = b.V * k, b.mouth * k
    b.J, b.ends, b.eyes = ({n: v * k for n, v in d.items()} for d in (b.J, b.ends, b.eyes))
    low, neck = b.J['pelvis'][2], b.J['neck'][2]
    g, away = coat(b, b.J['spine'][2] + 0.06, 0.015, 0.98, loose=0.016, flare=0.85, pleats=0.07, neck=neck + 0.03, seed=6, frames=26, bend=0.5, belt=0.006)
    paint = linen(g, 0x3b4148, 91, 0.16, 0.7, hem=0.0)
    tatter(g, paint, np.minimum(g.v[:, 2] - g.v[:, 2].min(), 1), 20, 0.0, 0.05)
    hide = lambda p, w: 1 - ((w[:, [I[q + s] for s in 'LR' for q in ('hand', 'grip')]].sum(1) > 0.35) | (w[:, [I['head'], I['jaw'], I['neck']]].sum(1) > 0.5)).astype(float)
    m, sk = flesh(b, 1700, [], hide, ribs_=0, spine=0, tone=0xaaa69c, seed=51, blood=0.9, sunk=1.4, eyes=dict(colour=0x121010, iris=0x0c0a0a, pupil=0x050404))
    add('dress', g, paint, 1700, 0.62, cloth=True, skirt=(low + 0.12, 0.5))
    tup = lambda q: (q.v, [tuple(x) if x[2] != x[3] else tuple(x[:3]) for x in q.f])
    a = hang(b, tup(g), b.J['armL'][2] - 0.1, 0.2, lambda z: 0.105 + 0.115 * step(low + 0.24, low + 0.06, z), 3, 0.022)
    ap = linen(a, 0xa5a296, 95, 0.42, 0.8, hem=0.2)
    tatter(a, ap, a.v[:, 2] - a.v[:, 2].min(), 22, 0.02, 0.07)
    add('apron', a, ap, 700, 0.85, cloth=True, skirt=(low + 0.12, 0.5))
    # The veil hangs over the face as well.
    top = b.ends['head'][2] + 0.02
    h = b.J['head']
    head = b.skin(1)
    sel = head.keep(np.nonzero((head.a['w'][:, [I['head'], I['jaw'], I['neck'], I['chest'], I['clavicleL'], I['clavicleR'], I['armL'], I['armR']]].sum(1) > 0.4)[head.f].mean(1) > 0.5)[0])
    n = 40
    zt = head.v[:, 2].max()
    grid = np.array([((i / n - 0.5) * 0.78, h[1] + 0.05 + (j / n - 0.6) * 0.9, zt + 0.03 + 0.0004 * ((i * 7 + j * 3) % 5)) for j in range(n + 1) for i in range(n + 1)])
    f = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    pin = np.zeros(len(grid))
    pin[np.linalg.norm(grid[:, :2] - [0, h[1] + 0.03], axis=1) < 0.035] = 1
    v, _ = kit.drape((grid, f), kit.join(tup(sel), tup(g)), pin, frames=46, bend=0.1, tension=12, shrink=0.0, gravity=1.0, thickness=0.004)
    # Cloth may not pass through a face.
    face = tree_of(sel.v)
    out = sel.normals()
    sheet = Mesh(v, f).finer()
    for _ in range(3):
        for i, q in enumerate(sheet.v):
            co, k, d = face.find(Vector(q))
            if d < 0.05:
                s = (q - sel.v[k]) @ out[k]
                if s < 0.007:
                    sheet.v[i] = q + out[k] * (0.007 - s)
        faces_ = [tuple(q) for q in sheet.f]
        sheet.v = kit.smooth(sheet.v, faces_, 2, 0.35)
    veil = sheet.finer()
    vp = linen(veil, 0x9f9c90, 97, 0.12, 0.7)
    q = np.linalg.norm((veil.v - (b.mouth + [0, -0.02, -0.015])) / [0.035, 0.06, 0.05], axis=1) + 0.35 * fbm(veil.v, 30, 3, seed=98)
    fall = (b.mouth[2] - veil.v[:, 2]) * (veil.v[:, 1] < h[1])
    vp.lay(step(1.3, 0.6, q) * 0.95, 0x200607, 0.5)
    vp.lay(step(0.05, 0.01, np.abs(veil.v[:, 0]) + 0.02 * fbm(veil.v, 25, 3, seed=99)) * step(0, 0.02, fall) * step(0.3, 0.05, fall) * 0.8, 0x2c0909, 0.6)
    for e in b.eyes.values():
        q = np.linalg.norm((veil.v - (e + [0, -0.02, 0])) / [0.024, 0.05, 0.02], axis=1)
        vp.lay(step(1.4, 0.4, q + 0.3 * fbm(veil.v, 40, 2, seed=100)) * 0.75, 0x1a1210)
    tatter(veil, vp, np.minimum(1, (0.41 - np.maximum(np.abs(np.repeat(0, len(veil.v))), 0)) * 9), 23, 0.0, 0.0)
    add('veil', veil, vp, 900, 0.95, cloth=True)
    band, bp = strap(b, veil, winding([0, h[1] + 0.035, h[2] + 0.115], [0, -0.16, 1], 0.12, 0.12, 0.0, 1.0)[:-1], 0.036, 0.003, 0x9d9785, 0.003, closed=True)
    add('band', band, bp, 120, 0.8, bones=dict(head=1))
    return b


def helmet(b, tone=0x3f4b55):
    """An Adrian: a bowl, a brim that dips front and back, a comb along the top."""
    h = b.J['head'] + [0, 0.014, 0.118]
    prof = [(0.166, -0.034), (0.169, -0.031), (0.163, -0.022), (0.137, -0.008), (0.131, 0.004), (0.129, 0.03), (0.121, 0.062), (0.102, 0.092), (0.07, 0.113), (0.034, 0.123), (0.0, 0.126)]
    at = lambda k, t_: np.interp(t_, np.arange(len(prof)), [q[k] for q in prof])
    v, f = kit.lathe([(at(0, t_), at(1, t_)) for t_ in np.linspace(0, len(prof) - 1, 70)], 120, (0.86, 1.06))
    m = Mesh(v, f).finer()
    r = np.hypot(m.v[:, 0] / 0.86, m.v[:, 1] / 1.06)
    brim = step(0.133, 0.165, r)
    long = np.abs(m.v[:, 1]) / np.maximum(1e-6, np.hypot(m.v[:, 0], m.v[:, 1]))
    m.v[:, 2] -= brim * (0.004 + 0.02 * long ** 2)
    m.v[:, 1] *= 1 + 0.10 * brim * long ** 2
    # The comb, from the forehead to the neck.
    comb = bell(m.v[:, 0], 0, 0.011) * step(0.03, 0.055, m.v[:, 2]) * step(0.128, 0.11, np.abs(m.v[:, 1]))
    m.v[:, 2] += 0.017 * comb
    # Where the brim is riveted on.
    seam = bell(m.v[:, 2] + 0.012 * long ** 2, 0.0, 0.0035) * (r > 0.12)
    m.push(-0.0016 * seam)
    badge = bell(np.hypot(m.v[:, 0], (m.v[:, 2] - 0.05) * 0.8), 0, 0.016) * (m.v[:, 1] < 0)
    m.push(0.004 * badge)
    m.push(-0.009 * bell(np.linalg.norm(m.v - [0.1, -0.03, 0.06], axis=1), 0, 0.022))
    # Set low over the eyes.
    a = 0.05
    m.v = m.v @ np.array([[1, 0, 0], [0, np.cos(a), np.sin(a)], [0, -np.sin(a), np.cos(a)]]) + h
    p = m.v
    paint = Paint(len(p), tone, 0.62)
    n, k = fbm(p, 14, 5, 0.6, seed=11), fbm(p, 70, 4, seed=12)
    paint.lay(0.75 * seam, 0x12161a, 0.8).lay(0.55 * step(0.0, 0.45, n + 0.25 * k), np.array(hexa(tone)) * [0.62, 0.58, 0.5], 0.8)
    paint.lay(0.8 * step(0.38, 0.52, np.abs(n) + 0.45 * k + 0.25 * comb + 0.15 * brim), 0x4d2f1d, 0.85)
    paint.lay(0.7 * step(0.44, 0.52, k + 0.3 * comb + 0.12 * brim), 0x6f7274, 0.38)
    paint.lay(0.6 * step(0.15, 0.5, fbm(p, 9, 4, seed=13)) * step(h[2] + 0.07, h[2] - 0.02, p[:, 2]), 0x372c1f, 0.95)
    add('helmet', m, paint, 620, 1.2, bones=dict(head=1))
    # And the strap under the chin.
    s = b.skin(1)
    side = 0.082
    pts = [[side, h[1] - 0.02, h[2] - 0.02], [side * 0.92, h[1] - 0.035, h[2] - 0.12], [side * 0.45, h[1] - 0.07, h[2] - 0.185], [0, h[1] - 0.085, h[2] - 0.195], [-side * 0.45, h[1] - 0.07, h[2] - 0.185], [-side * 0.92, h[1] - 0.035, h[2] - 0.12], [-side, h[1] - 0.02, h[2] - 0.02]]
    q, qp = strap(b, s, pts, 0.014, 0.003, 0x2b1d13, 0.016)
    add('chin', q, qp, 70, 0.8, bones=dict(head=1))


def hood(b, tone=0x5d6156):
    """The M2: layers of muslin from the forehead to the chin, two round panes."""
    e = (b.eyes['l'] + b.eyes['r']) / 2
    # No nose, no mouth: one blunt snout of cloth. Round the head, then down.
    na, nz = 150, 110
    A, Z = np.meshgrid(np.linspace(-2.15, 2.15, na), np.linspace(0.075, -0.172, nz))
    snout = np.exp(-(A / 0.60) ** 2) * step(0.018, -0.062, Z) * step(-0.19, -0.10, Z)
    rad = 0.121 + 0.052 * snout - 0.016 * step(0.02, 0.08, Z) - 0.045 * step(-0.105, -0.172, Z) - 0.012 * np.exp(-(A / 0.5) ** 2) * bell(Z, 0.0, 0.022)
    grid = np.stack([np.sin(A) * rad * (0.70 - 0.10 * step(-0.06, -0.17, Z)), 0.098 - np.cos(A) * rad, Z], -1).reshape(-1, 3)
    f = [(j * na + i, (j + 1) * na + i, (j + 1) * na + i + 1, j * na + i + 1) for j in range(nz - 1) for i in range(na - 1)]
    m = Mesh(grid + e, f).finer(False)
    d = m.v - e
    pleat = np.sin(d[:, 2] * 210 + 60 * np.abs(d[:, 0])) * step(0.025, 0.055, np.abs(d[:, 0])) * step(-0.02, -0.045, d[:, 2])
    m.push(0.0016 * pleat + 0.0022 * fbm(m.v, 38, 3, seed=61) - 0.0016 * bell(d[:, 0], 0, 0.002) * step(-0.01, -0.03, d[:, 2]))
    paint = linen(m, tone, 63, 0.0, 0.8, weave=1.6)
    paint.lay(0.55 * bell(np.hypot(d[:, 0] / 0.045, (d[:, 2] + 0.075) / 0.04), 0, 0.75), 0x25271f, 0.95)
    paint.lay(0.6 * bell(d[:, 0], 0, 0.0014) * step(0.0, -0.02, d[:, 2]), 0x17180f)
    # The panes: a tin ring, and gelatine that has gone brown.
    c = [np.array([s * 0.034, 0, -0.002]) for s in (-1, 1)]
    r = np.min([np.hypot(d[:, 0] - q[0], (d[:, 2] - q[2])) for q in c], axis=0)
    face = d[:, 1] < 0.02
    m.push((0.005 * bell(r, 0.0275, 0.0035) - 0.003 * step(0.026, 0.023, r)) * face)
    paint.lay(bell(r, 0.0275, 0.0035) * face, 0x54544c, 0.45)
    lens = step(0.0255, 0.0235, r) * face
    paint.lay(lens, 0x0b0a06, 0.07)
    add('hood', m, paint, 760, 1.35, bones=dict(head=1))
    for s in (0.05, -0.078):
        pts = winding(b.J['head'] + [0, 0.035, e[2] - b.J['head'][2] + s], [0, 0, 1], 0.1, 0.1, 0.0, 1.0)[:-1]
        q, qp = strap(b, b.skin(1), pts, 0.016, 0.0025, 0x6a6350, 0.012, closed=True)
        add('tape' + str(int(s > 0)), q, qp, 60, 0.7, bones=dict(head=1))


def comrade():
    """The other one who walked in. Nobody has seen his face since."""
    b = Body(LEAN[:1] + MACRO(('universal-male-young-averagemuscle-averageweight', 1)), claw=1.0, gape=0.0)
    low = b.J['pelvis'][2]
    blue = 0x5f7386
    t = trousers(b, 0.36, low + 0.1, seed=22, bag=0.016)
    tp = linen(t, blue, 51, 0.0, 0.7, hem=0.35)
    solid = lambda q: (q.v, [tuple(x) if x[2] != x[3] else tuple(x[:3]) for x in q.f])
    g, _ = coat(b, 1.04, 0.62, 0.95, loose=0.03, flare=0.36, pleats=0.03, seed=5, frames=30, bend=0.45, belt=0.015)
    paint = linen(g, blue, 71, 0.0, 0.62, hem=0.62)
    p = g.v
    # Two rows of buttons down to the belt, the skirts parted in front.
    x = np.abs(p[:, 0])
    seam = bell(p[:, 0], 0.052, 0.003) * (p[:, 1] < 0) * (p[:, 2] > 0.70)
    g.push(-0.003 * seam)
    paint.lay(seam * 0.6, 0x1c222a)
    for z in np.linspace(1.09, 1.42, 5):
        for s in (-1, 1):
            q = snap(g, [s * 0.062, -0.24, z])
            d = np.linalg.norm(p - q, axis=1)
            g.push(0.005 * step(0.0115, 0.008, d))
            paint.lay(step(0.0115, 0.009, d), 0x4a4433, 0.5)
    slit = np.where(p[:, 2] < 0.92, np.maximum(0, x - 0.02 - 0.16 * step(0.92, 0.62, p[:, 2])) + (p[:, 1] > -0.02) + 0.001, 1)
    paint.a = np.minimum(paint.a, (slit > 0.0015).astype(float))
    far = np.linalg.norm(p - b.J['armL'] * np.stack([np.where(p[:, 0] < 0, -1, 1), np.ones(len(p)), np.ones(len(p))], 1), axis=1)
    sleeve = np.linalg.norm(b.J['foreL'] - b.J['armL']) + np.linalg.norm(b.J['handL'] - b.J['foreL'])
    cuff = bell(far, sleeve * 0.76, 0.003) * (x > b.J['armL'][0])
    g.push(-0.0025 * cuff)
    paint.lay(0.6 * cuff, 0x1c222a)
    hide = lambda q, w: 1 - ((w[:, [I[k + s] for s in 'LR' for k in ('hand', 'grip')]].sum(1) > 0.35) | ((w[:, [I['neck'], I['head']]].sum(1) > 0.35) & (q[:, 2] < b.J['head'][2] + 0.1) & (q[:, 1] > b.J['head'][1] - 0.03))).astype(float)
    m, sk = flesh(b, 1500, [], hide, ribs_=0, spine=0, cord=0.0008, sunk=0, tone=0xa8876f, seed=31, blood=0, blue=0, eyes=False, bite=0)
    # Cropped by the regiment.
    sk.lay(step(b.J['neck'][2] + 0.075, b.J['neck'][2] + 0.09, m.v[:, 2]) * (0.8 + 0.2 * step(0, 0.3, fbm(m.v, 200, 2, seed=33))), 0x17110c, 0.9)
    add('trousers', t, tp, 520, 0.6, cloth=True)
    add('coat', g, paint, 1900, 0.85, cloth=True, skirt=(1.0, 0.24))
    bo, bp = boots(b, 0.16)
    add('boots', bo, bp, 420, 0.7)
    # Puttees: three metres of cloth to a leg.
    for s, q in (('L', 1), ('R', -1)):
        knee, foot = b.J['calf' + s], b.J['foot' + s]
        w1 = b.group('helper-tights', lambda c, f: 0.10 < c[2] < 0.43 and c[0] * q > 0).finer().finer()
        turn = np.arctan2(w1.v[:, 1] - foot[1] - (knee - foot)[1] * (w1.v[:, 2] - foot[2]) / (knee - foot)[2], (w1.v[:, 0] - foot[0]) * q)
        lap = (w1.v[:, 2] / 0.046 + turn / (2 * np.pi)) % 1
        w1.push(0.008 + 0.0065 * lap + 0.0016 * fbm(w1.v, 30, 3, seed=30 + q))
        wp = linen(w1, 0x55687a, 40 + q, 0.0, 0.9, hem=0.1)
        wp.lay(0.75 * (step(0.93, 1.0, lap) + step(0.06, 0.0, lap)), 0x161a1e)
        add('puttee' + s, w1, wp, 380, 0.75, cloth=True)
    # Belt, braces, three pouches, what he carries on his hip.
    belt, bp2 = strap(b, g, winding([0, 0.0, 1.04], [0, 0.02, 1], 0.2, 0.2, 0.0, 1.0)[:-1], 0.05, 0.005, 0x3a2617, closed=True)
    add('belt', belt, bp2, 130, 0.8, bones=dict(spine=0.75, pelvis=0.25))
    for s in (-1, 1):
        sp, spp = strap(b, g, [[s * 0.105, -0.24, 1.06], [s * 0.115, -0.2, 1.32], [s * 0.1, -0.02, 1.52], [s * 0.05, 0.16, 1.36], [s * 0.012, 0.18, 1.06]], 0.032, 0.0045, 0x3a2617)
        add('brace' + str(s), sp, spp, 120, 0.75)
    s_ = kit.tree(*solid(g))
    front = lambda x_, z_, d_=-1: s_.ray_cast(Vector((x_, d_, z_)), Vector((0, -d_, 0)))[0][1]
    for k, (x_, d_) in enumerate(((0.105, -1), (-0.105, -1), (0.0, 1))):
        y_ = front(x_, 1.035, d_)
        v, f = kit.box((0.1, 0.052, 0.08), 0.010)
        q = Mesh(v + [x_, y_ + d_ * 0.02, 1.03], f).finer().finer()
        flap = bell(q.v[:, 2], 1.028 + 0.0, 0.0025) * ((q.v[:, 1] - y_) * d_ > 0.02)
        q.push(-0.002 * flap + 0.001 * fbm(q.v, 40, 3, seed=k))
        qp = Paint(len(q.v), 0x3f2a1a, 0.55).lay(0.8 * flap, 0x120b06).lay(0.6 * step(0, 0.5, fbm(q.v, 26, 4, seed=81 + k)), 0x6a4a30, 0.7)
        add('pouch' + str(k), q, qp, 90, 0.75, bones=dict(spine=0.6, pelvis=0.4))
    # A haversack on the left, slung from the other shoulder.
    y_ = 0.05
    hx = s_.ray_cast(Vector((1, y_, 0.93)), Vector((-1, 0, 0)))[0][0]
    v, f = kit.box((0.09, 0.24, 0.21), 0.03)
    q = Mesh(v + [hx + 0.03, y_, 0.90], f).finer().finer()
    q.push(0.006 * fbm(q.v, 9, 3, seed=91) + 0.003 * fbm(q.v, 30, 3, seed=92))
    lid = bell(q.v[:, 2] - 0.02 * np.cos((q.v[:, 1] - y_) * 18), 0.875, 0.004)
    q.push(-0.004 * lid)
    qp = linen(q, 0x6d6651, 93, 0.0, 0.9)
    qp.lay(0.6 * lid, 0x1d1a12)
    add('bag', q, qp, 190, 0.75, bones=dict(pelvis=0.75, thighL=0.25))
    sl, slp = strap(b, g, [[hx - 0.01, y_ - 0.05, 1.0], [0.1, -0.24, 1.2], [-0.05, -0.22, 1.36], [-0.12, -0.05, 1.5], [-0.05, 0.16, 1.36], [0.12, 0.17, 1.12], [hx - 0.01, y_ + 0.05, 1.0]], 0.03, 0.003, 0x6d6651, 0.009)
    add('sling', sl, slp, 150, 0.7)
    # The scarf his mother sent, over the collar.
    n = b.J['neck']
    na, nb = 160, 44
    A, B_ = np.meshgrid(np.linspace(0, 2 * np.pi, na, endpoint=False), np.linspace(0, 2 * np.pi, nb, endpoint=False), indexing='ij')
    fold = 0.010 * np.sin(2 * B_ + A + 0.5) + 0.006 * np.sin(3 * B_ - 2 * A) + 0.005 * np.sin(5 * A + 2 * B_)
    out = 0.036 + fold
    R_ = 0.092 + np.cos(B_) * out
    ring = np.stack([np.sin(A) * R_ * 0.98, -np.cos(A) * R_ * 1.05, np.sin(B_) * (0.043 + fold) - 0.016 * np.cos(A)], -1).reshape(-1, 3)
    f = [(i * nb + j, ((i + 1) % na) * nb + j, ((i + 1) % na) * nb + (j + 1) % nb, i * nb + (j + 1) % nb) for i in range(na) for j in range(nb)]
    sc = Mesh(ring + n + [0, -0.020, 0.012], f).finer()
    scp = linen(sc, 0x54504a, 55, 0.0)
    add('scarf', sc, scp, 320, 0.9, bones=dict(neck=0.6, chest=0.4))
    hood(b)
    helmet(b)
    return b


b = dict(patient=patient, volunteer=volunteer, orderly=orderly, runner=runner, crawler=crawler, dodger=dodger, stoker=stoker, matron=matron, comrade=comrade)[kind]()
print('sculpted', round(time.time() - t0, 1), [(p['name'], len(p['m'].v)) for p in parts], flush=True)


import atlas

if look:
    h = b.J['head']
    atlas.preview(parts, [((0.5, -2.1, h[2]), (0, 0, h[2] * 0.62), 38, 62), ((0.22, h[1] - 0.72, h[2] + 0.02), (0, h[1], h[2] - 0.03), 50, 12), ((-0.9, 1.9, h[2]), (0, 0, h[2] * 0.62), 40, 62)], f'{work}/{kind}')
    print('looked', round(time.time() - t0, 1))
    sys.exit()


def weigh(p, v, at, near):
    """Which bones each vertex follows."""
    m = p['m']
    if p['name'] == 'body':
        p['w'] = nearest(near, m.a['w'], v, 3)
        print('head triangles', int((p['w'][:, [I['head'], I['jaw']]].sum(1)[p['f']].mean(1) > 0.5).sum()), 'hands', int((p['w'][:, [I['gripL'], I['gripR'], I['handL'], I['handR']]].sum(1)[p['f']].mean(1) > 0.5).sum()), 'of', len(p['f']))
    elif p['name'].startswith('eye'):
        p['w'] = np.eye(len(BONES))[np.full(len(v), I['head'])]
    elif p['name'] in ('upper-teeth', 'lower-teeth', 'tongue'):
        p['w'] = np.eye(len(BONES))[np.full(len(v), I['head' if p['name'][0] == 'u' else 'jaw'])]
    elif p['bones'] == 'hose':
        a = m.a['along'][at]
        w = np.zeros((len(v), len(BONES)))
        w[:, I['head']], w[:, I['chest']], w[:, I['spine']] = 1 - step(0.1, 0.55, a), step(0.1, 0.55, a) * (1 - 0.6 * step(0.7, 1, a)), 0.6 * step(0.7, 1, a)
        p['w'] = w
    elif p['bones']:
        w = np.zeros((len(v), len(BONES)))
        for q, k in p['bones'].items():
            w[:, I[q]] = k
        p['w'] = w
    else:
        w = b.reach()(v)
        w[:, I['head']] += w[:, I['jaw']]
        w[:, I['jaw']] = 0
        if p['skirt']:
            top, length = p['skirt']
            k = step(0, 1, (top - v[:, 2]) / length)
            left = np.clip(v[:, 0] / 0.2 + 0.5, 0, 1)
            hang_ = 0.12 + 0.42 * np.clip(v[:, 1] / 0.16 + 0.45, 0, 1)
            shin = step(b.J['calfL'][2] + 0.08, b.J['footL'][2] + 0.1, v[:, 2]) * 0.55
            w = w * (1 - k)[:, None]
            w[:, I['pelvis']] += k * hang_
            for s, side in (('L', left), ('R', 1 - left)):
                w[:, I['thigh' + s]] += k * (1 - hang_) * side * (1 - shin)
                w[:, I['calf' + s]] += k * (1 - hang_) * side * shin
        p['w'] = w


def fine(p):
    # Faces and hands get more of the sheet.
    if p['keep'] is None:
        return None
    return p['w'][:, [I[q] for q in ('head', 'jaw')]].sum(1) + 0.45 * p['w'][:, [I[q + s] for s in 'LR' for q in ('hand', 'grip')]].sum(1)


atlas.finish(parts, size, f'{work}/{kind}', weigh, fine)
out = dict(joints=b.J, ends=b.ends, eyes=b.eyes, mouth=b.mouth, parts=[dict(name=p['name'], v=p['v'], f=p['f'], uv=p['uv'], n=p['n'], w=p['w'], eye=p['eye'], cloth=p['cloth']) for p in parts])
pickle.dump(out, open(f'{work}/{kind}.pkl', 'wb'))
