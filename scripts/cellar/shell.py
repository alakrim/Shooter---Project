"""Walls, floors, vaults, breaches and trim of the cellar.

python shell.py <plan.json> <work dir>  ->  <work>/shell.pkl

Everything is a "sheet": a flat rectangle in metres, cut by openings and then
bent into place. Its flat coordinates double as the light map chart.
Game space throughout: x east, y up, z south.
"""
import json, math, os, pickle, sys
import bpy  # noqa: F401  brings mathutils
import numpy as np
from mathutils import Vector, noise
from mathutils.geometry import delaunay_2d_cdt

P = json.load(open(sys.argv[1]))
work = sys.argv[2]
rng = np.random.default_rng(19)
ROOM = {r['id']: r for r in P['rooms']}
T = P['thick']
out = []  # charts: dict(room, surf, v, n, uv, lm, f, size)

# floor, lower wall and its height, rail, upper wall, ceiling, skirting, frames
SKIN = {
    'corridor': dict(floor='tiles', low=('blue', 1.32), rail='paint', high='plaster', ceil='plaster', skirt='stone', frame='paint'),
    'office': dict(floor='boards', low=('panel', 1.02), rail='panelrail', high='paper', ceil='plaster', skirt='panelrail', frame='panelrail'),
    'stores': dict(floor='concrete', low=None, rail=None, high='white', ceil='concrete', skirt=None, frame='paint'),
    'ward': dict(floor='boards', low=('blue', 1.32), rail='paint', high='plaster', ceil='plaster', skirt='stone', frame='paint'),
    'theatre': dict(floor='square', low=('glaze', 2.1), rail='stone', high='plaster', ceil='plaster', skirt='stone', frame='paint'),
    'wash': dict(floor='square', low=('glaze', 1.5), rail='stone', high='white', ceil='concrete', skirt='stone', frame='paint'),
    'cell': dict(floor='concrete', low=None, rail=None, high='concrete2', ceil='concrete2', skirt=None, frame='iron'),
    'morgue': dict(floor='square', low=('glaze', 2.1), rail='stone', high='concrete2', ceil='concrete', skirt='stone', frame='iron'),
    'boiler': dict(floor='concrete', low=None, rail=None, high='brick', ceil='brick', skirt=None, frame='iron'),
    'drain': dict(floor='concrete', low=None, rail=None, high='brick', ceil='brick', skirt=None, frame='iron'),
    'works': dict(floor='concrete', low=('blue', 1.6), rail=None, high='white', ceil='timber', skirt=None, frame='iron'),
    'store': dict(floor='boards', low=None, rail=None, high='white', ceil='timber', skirt=None, frame='paint'),
    'shed': dict(floor='flags', low=('brick', 1.5), rail=None, high='white', ceil='timber', skirt=None, frame='iron'),
    'kiln': dict(floor='concrete', low=None, rail=None, high='brick', ceil='concrete', skirt=None, frame='iron'),
    'char': dict(floor='concrete', low=None, rail=None, high='concrete2', ceil='concrete', skirt=None, frame='iron'),
    'lined': dict(floor='boards', low=None, rail=None, high='timber', ceil='timber', skirt=None, frame='timber'),
    'chalk': dict(frame='timber', high='chalk'),
    'chapel': dict(floor='flags', low=None, rail=None, high='white', ceil='white', skirt='stone', frame='stone'),
}


# --- sheets --------------------------------------------------------------------
def inside(poly, x, y):
    """Which points lie in a polygon."""
    hit = np.zeros(len(x), bool)
    q = np.asarray(poly)
    for (ax, ay), (bx, by) in zip(q, np.roll(q, -1, 0)):
        c = (ay > y) != (by > y)
        with np.errstate(divide='ignore', invalid='ignore'):
            hit ^= c & (x < (bx - ax) * (y - ay) / (by - ay) + ax)
    return hit


def cut_sheet(s0, s1, t0, t1, cuts, step=None, lines=None):
    """Triangles of a rectangle minus polygons. `step` adds inner points, `lines`
    says where they are."""
    pts = [(s0, t0), (s1, t0), (s1, t1), (s0, t1)]
    edges = [(0, 1), (1, 2), (2, 3), (3, 0)]
    live = []
    for c in cuts:
        c = np.asarray(c, float)
        if c[:, 0].max() <= s0 + 1e-4 or c[:, 0].min() >= s1 - 1e-4 or c[:, 1].max() <= t0 + 1e-4 or c[:, 1].min() >= t1 - 1e-4:
            continue
        live.append(c)
        k = len(pts)
        pts += [tuple(p) for p in c]
        edges += [(k + i, k + (i + 1) % len(c)) for i in range(len(c))]
    if step:
        ds, dt = step
        ns, nt = max(1, round((s1 - s0) / ds)), max(1, round((t1 - t0) / dt))
        for i in range(ns + 1):
            for j in range(nt + 1):
                p = (s0 + (s1 - s0) * i / ns, t0 + (t1 - t0) * j / nt)
                if 0 < i < ns and 0 < j < nt:
                    pts.append(p)
                elif 0 < i < ns or 0 < j < nt:
                    pts.append(p)
    for i, s in enumerate(lines[0] if lines else []):
        for j, y in enumerate(lines[1]):
            pts.append((s, y))
    v, _, f, *_ = delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-5)
    v = np.array([p[:] for p in v])
    f = np.array(f)
    m = v[f].mean(1)
    e, g = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
    area = np.abs(e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]) / 2
    keep = (m[:, 0] > s0) & (m[:, 0] < s1) & (m[:, 1] > t0) & (m[:, 1] < t1) & (area > 1e-7)
    for c in live:
        keep &= ~inside(c, m[:, 0], m[:, 1])
    f = f[keep]
    used, f = np.unique(f, return_inverse=True)
    return v[used], f.reshape(-1, 3)


def push(room, surf, v, n, uv, lm, f, res=1.0, turned=False):
    v, n, uv, lm, f = (np.asarray(a, float) for a in (v, n, uv, lm, f))
    f = f.astype(int)
    if not len(f):
        return
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    if not turned:
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        flip = (g * n[f].sum(1)).sum(1) < 0
        f[flip] = f[flip][:, ::-1]
    lm = lm - lm.min(0)
    out.append(dict(room=room, surf=surf, v=v, n=n, uv=uv, lm=lm, f=f, size=lm.max(0), res=res))


def sheet(room, surf, at, normal, s0, s1, t0, t1, cuts=(), step=None, uv=None, res=1.0):
    if s1 - s0 < 1e-3 or t1 - t0 < 1e-3:
        return
    p, f = cut_sheet(s0, s1, t0, t1, cuts, step)
    if not len(f):
        return
    push(room, surf, at(p[:, 0], p[:, 1]), normal(p[:, 0], p[:, 1]), p if uv is None else uv(p[:, 0], p[:, 1]), p, f, res)


def stack(*a):
    return np.stack(np.broadcast_arrays(*a), -1).astype(float)


def wall_of(r, side):
    """at(s, y, out) of a wall, its length range and inward normal."""
    if side in 'ns':
        c, k = (r['z0'], 1) if side == 'n' else (r['z1'], -1)
        return (lambda s, y, d=0: stack(s, y, c + k * d)), r['x0'], r['x1'], np.array([0, 0, k])
    c, k = (r['x0'], 1) if side == 'w' else (r['x1'], -1)
    return (lambda s, y, d=0: stack(c + k * d, y, s)), r['z0'], r['z1'], np.array([k, 0, 0])


def bar(room, surf, wall, s0, s1, y0, y1, depth, ends=(True, True), res=1.0, bevel=0.012):
    """A raised strip on a wall: skirting, rail, frame, pilaster."""
    at, _, _, n = wall
    b = min(bevel, depth * 0.5, (y1 - y0) * 0.3)
    prof = [(y0, 0), (y0, depth - b), (y0 + b, depth), (y1 - b, depth), (y1, depth - b), (y1, 0)]
    if y0 < 1e-4:
        prof = prof[1:]
        prof[0] = (0, depth)
        prof.pop(1)
    along = n * 0
    along[2 if n[0] else 0] = 1
    arc = np.cumsum([0] + [math.dist(a, b_) for a, b_ in zip(prof, prof[1:])])
    v, nn, uv, lm, f = [], [], [], [], []
    for (ya, da), (yb, db), ta, tb in zip(prof, prof[1:], arc, arc[1:]):
        k = len(v)
        d = np.array([-(db - da), (yb - ya)])  # outward in (y, depth)
        d = d / (np.linalg.norm(d) + 1e-9)
        nor = np.array([0, d[0], 0]) + n * d[1]
        for s, y, q, t in ((s0, ya, da, ta), (s1, ya, da, ta), (s1, yb, db, tb), (s0, yb, db, tb)):
            v.append(at(np.array([s]), y, q)[0])
            nn.append(nor)
            uv.append((s, y + q))
            lm.append((s, t))
        f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    for on, s, sign, inner in ((ends[0], s0, -1, 0.02), (ends[1], s1, 1, -0.02)):
        if not on:
            continue
        k = len(v)
        for y, q in ((y0, 0), (y0, depth), (y1, depth), (y1, 0)):
            v.append(at(np.array([s]), y, q)[0])
            nn.append(along * sign)
            uv.append((s + q, y))
            lm.append((s + inner, arc[-1] * (y - y0) / max(1e-6, y1 - y0)))
        f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    push(room, surf, v, nn, uv, lm, f, res)


# --- openings ------------------------------------------------------------------
def arch_poly(at, w, h, r=0.5, n=9):
    """A doorway with a low arch for a head."""
    a = w / 2
    return [(at - a, -0.5), (at - a, h - r)] + [(at - a * math.cos(t), h - r + r * math.sin(t)) for t in np.linspace(0, math.pi, n + 2)[1:-1]] + [(at + a, h - r), (at + a, -0.5)]


def rect_poly(at, w, h):
    return [(at - w / 2, -0.5), (at - w / 2, h), (at + w / 2, h), (at + w / 2, -0.5)]


def ragged(cx, cy, w, h, seed, n=26, power=3.2, rough=0.13):
    """A broken outline, in jumps the size of bricks."""
    q = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        k = (abs(c) ** power + abs(s) ** power) ** (-1 / power)
        j = 1 + rough * (noise.noise(Vector((c * 2.2, s * 2.2, seed * 7.1))) * 1.4 + (rng.random() - 0.5) * 0.9)
        q.append((cx + c * k * j * w / 2, cy + s * k * j * h / 2))
    return q


def dug(d):
    """Whether a doorway was only cut through the rock."""
    return 'chalk' in (ROOM[d['a']]['skin'], ROOM[d['b']]['skin'])


def mouth(q):
    """Where the cart road leaves the quarry."""
    return arch_poly((q['x0'] + q['x1']) / 2, q['x1'] - q['x0'], 2.75, 0.8)


def way_poly(d):
    if d['kind'] == 'arch' and dug(d):
        q = arch_poly(d['at'], d['w'], d['h'], min(1.0, d['w'] * 0.42), 11)
        rough = lambda i, a: 0.09 * noise.noise(Vector((d['at'] * 3 + i * 1.7, a * 5.3, d['w'])))
        side = lambda x: [(x + rough(i, x), y) for i, y in enumerate((0.01, 0.5, 1.0, q[1][1] - 0.15))]
        top = [(x + rough(i, 2), y + rough(i, 3)) for i, (x, y) in enumerate(q[1:-1])]
        return [(q[0][0], -0.5)] + side(q[0][0]) + top + side(q[-1][0])[::-1] + [(q[-1][0], -0.5)]
    return arch_poly(d['at'], d['w'], d['h'], 0.42) if d['kind'] in ('arch', 'gate', 'heap') else rect_poly(d['at'], d['w'], d['h'])


HOLE = {h['id']: ragged(h['x'] if h['side'] in 'ns' else h['z'], h['sill'] + (h['h'] - h['sill']) / 2 + 0.03, h['w'] + 0.12, h['h'] - h['sill'] + 0.16, h['id'], 30) for h in P['holes']}


def cuts_of(r, side):
    c = []
    for d in P['ways']:
        if r['id'] not in (d['a'], d['b']) or (d['axis'] == 'z') != (side in 'ns'):
            continue
        edge = {'n': d['z1'] - r['z0'], 's': d['z0'] - r['z1'], 'w': d['x1'] - r['x0'], 'e': d['x0'] - r['x1']}[side]
        if abs(edge) < 0.05:
            c.append(('way', d, way_poly(d)))
    for h in P['holes']:
        if h['room'] == r['id'] and h['side'] == side:
            c.append(('hole', h, HOLE[h['id']]))
    S = P['shaft']
    if r['id'] == S['room'] and side == 's':
        c.append(('shaft', None, mouth(S) if P.get('fall') else rect_poly((S['x0'] + S['x1']) / 2, S['x1'] - S['x0'], 2.75)))
    for q in panes(r, side):
        c.append(('window', q, [(q[0], q[2]), (q[0], q[3]), (q[1], q[3]), (q[1], q[2])]))
    return c


# --- the works ------------------------------------------------------------------
def bays(r):
    """Where the roof is carried: along x or z, and at which places."""
    n = r.get('bays')
    if not n:
        return None, []
    lo, hi = (r['x0'], r['x1']) if n[0] == 'x' else (r['z0'], r['z1'])
    return n[0], [lo + (hi - lo) * i / n[1] for i in range(1, n[1])]


def panes(r, side):
    """Tall windows high up in a wall: from, to, sill, head."""
    out_ = []
    for s, a, b, y0, y1, n in r.get('windows') or []:
        if s == side:
            w = (b - a) / n
            out_ += [(a + w * i + w * 0.16, a + w * (i + 1) - w * 0.16, y0, y1) for i in range(n)]
    return out_


def clear(spans, lo, hi):
    """What is left of [lo, hi] between spans."""
    a = lo
    for s, e in sorted(spans):
        if s > a + 0.03:
            yield a, min(s, hi)
        a = max(a, e)
    if hi > a + 0.03:
        yield a, hi


# --- vaults --------------------------------------------------------------------
class Vault:
    def __init__(self, r):
        self.x = r['vault'] == 'x'
        lo, hi = (r['z0'], r['z1']) if self.x else (r['x0'], r['x1'])
        self.c, self.a, self.rise, self.y0 = (lo + hi) / 2, (hi - lo) / 2, r['rise'], r['h'] - r['rise']
        th = np.linspace(0, math.pi, 400)
        self.th = th
        p = np.stack([-np.cos(th) * self.a, np.sin(th) * self.rise], 1)
        self.arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        self.length = self.arc[-1]

    def at(self, s, t, inset=0.0):
        th = np.interp(t, self.arc, self.th)
        c, y = self.c - np.cos(th) * (self.a - inset), self.y0 + np.sin(th) * (self.rise - inset)
        return stack(s, y, c) if self.x else stack(c, y, s)

    def normal(self, s, t):
        th = np.interp(t, self.arc, self.th)
        c, y = np.cos(th) / self.a, -np.sin(th) / self.rise
        z = np.zeros_like(c)
        return stack(z, y, c) if self.x else stack(c, y, z)

    def arc_of(self, c):
        """Arc length above a point across the room."""
        return float(np.interp(math.acos(max(-1, min(1, -(c - self.c) / self.a))), self.th, self.arc))

    def height(self, c):
        q = np.clip((c - self.c) / self.a, -1, 1)
        return self.y0 + self.rise * np.sqrt(1 - q * q)


def tube(room, surf, rings, normals_out=-1, res=1.0, uvscale=1.0):
    """Loft of closed rings (k, n, 3). Normals point inward by default."""
    rings = np.asarray(rings, float)
    k, n, _ = rings.shape
    r = np.concatenate([rings, rings[:, :1]], 1)
    around = np.concatenate([np.zeros((k, 1)), np.cumsum(np.linalg.norm(np.diff(r, axis=1), axis=2), 1)], 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rings.mean(1), axis=0), axis=1) + 0.04)])
    v = r.reshape(-1, 3)
    centre = np.repeat(rings.mean(1), n + 1, 0)
    du = np.gradient(r, axis=1).reshape(-1, 3)
    dv = (np.gradient(r, axis=0) if k > 1 else r * 0).reshape(-1, 3)
    nn = np.cross(du, dv)
    want = (v - centre) * normals_out
    nn *= np.sign((nn * want).sum(1, keepdims=True) + 1e-9)
    # The seam shares one normal.
    nn = nn.reshape(k, n + 1, 3)
    m = nn[:, 0] + nn[:, -1]
    nn[:, 0] = nn[:, -1] = m
    lm = np.stack([around, np.repeat(along[:, None], n + 1, 1)], -1).reshape(-1, 2)
    f = []
    for j in range(k - 1):
        for i in range(n):
            a = j * (n + 1) + i
            f += [(a, a + 1, a + n + 2), (a, a + n + 2, a + n + 1)]
    push(room, surf, v, nn.reshape(-1, 3), lm * uvscale, lm, f, res)


def cap(room, surf, ring, normal, res=0.6):
    ring = np.asarray(ring, float)
    m = ring.mean(0)
    v = np.concatenate([ring, m[None]])
    n = len(ring)
    a = np.array(normal, float)
    e = np.cross(a, [0, 1, 0] if abs(a[1]) < 0.9 else [1, 0, 0])
    e /= np.linalg.norm(e)
    g = np.cross(a, e)
    p = np.stack([(v - m) @ e, (v - m) @ g], 1)
    push(room, surf, v, np.repeat(a[None], n + 1, 0), p, p, [(i, (i + 1) % n, n) for i in range(n)], res)


# --- rooms ---------------------------------------------------------------------
def build(r):
    if r['skin'] == 'chalk':
        return rock.build(r)
    k = SKIN[r['skin']]
    rid = r['id']
    vault = Vault(r) if r.get('vault') else None
    top = r['h'] - r['rise'] if vault else r['h']
    # floor
    sheet(rid, k['floor'], lambda s, t: stack(s, 0, t), lambda s, t: stack(s * 0, 1, 0), r['x0'], r['x1'], r['z0'], r['z1'])
    # walls
    for side in 'nswe':
        wall = wall_of(r, side)
        at, lo, hi, n = wall
        c = cuts_of(r, side)
        polys = [p for _, _, p in c]
        end = vault and (side in 'we') == vault.x
        bands = []
        y = 0
        if k['low']:
            bands.append((0, k['low'][1], k['low'][0]))
            y = k['low'][1]
        if top > 4.2:
            # Nobody gets close to the upper half.
            bands += [(y, 3, k['high']), (3, top, k['high'])]
        else:
            bands.append((y, top, k['high']))
        for a, b, surf in bands:
            sheet(rid, surf, at, lambda s, t, n=n: np.repeat(n[None], len(s), 0), lo, hi, a, b, polys, res=0.72 if a == 3 else 1.0)
        if end:
            # The half moon under the vault.
            m = 24
            q = np.linspace(lo, hi, m + 1)
            g = vault.height(q)
            v = np.concatenate([at(q, np.full(m + 1, top)), at(q, g)])
            uv = np.concatenate([np.stack([q, np.full(m + 1, top)], 1), np.stack([q, g], 1)])
            f = [t for i in range(m) for t in ((i, i + 1, i + m + 2), (i, i + m + 2, i + m + 1))]
            push(rid, k['ceil'], v, np.repeat(n[None], len(v), 0), uv, uv, f)
        # trim, cut where something goes through
        glazed = [q for kind, q, _ in c if kind == 'window']
        c = [q for q in c if q[0] != 'window']
        for q in glazed:
            window(rid, wall, q)
        spans = [(min(p[0] for p in poly), max(p[0] for p in poly)) for _, _, poly in c]
        axis, at_ = bays(r)
        if axis and (side in 'ns') == (axis == 'x'):
            # Piers under the trusses.
            for s in at_:
                if not any(a - 0.3 < s < b + 0.3 for (a, b), (kind, _, _) in zip(spans, c)):
                    bar(rid, 'brick', wall, s - 0.24, s + 0.24, 0, top - 0.55, 0.13, res=0.6)
                    bar(rid, 'stone', wall, s - 0.29, s + 0.29, top - 0.55, top - 0.4, 0.2, res=0.5)
        low = [(a, b) if kind != 'hole' else (a - 9, a - 9) for (a, b), (kind, _, _) in zip(spans, c)]
        framed = [(a - 0.11, b + 0.11) for (a, b), (kind, d, _) in zip(spans, c) if kind == 'way' and d['kind'] in ('door', 'double', 'iron')] + [(a, b) for (a, b), (kind, d, _) in zip(spans, c) if kind == 'shaft' or (kind == 'way' and d['kind'] not in ('door', 'double', 'iron'))]
        broken = framed + [(a, b) for (a, b), (kind, _, _) in zip(spans, c) if kind == 'hole']
        if k['skirt']:
            for a, b in clear(framed, lo, hi):
                bar(rid, k['skirt'], wall, a, b, 0, 0.15, 0.022, res=0.8)
        if k['rail']:
            for a, b in clear(broken, lo, hi):
                h = k['low'][1]
                bar(rid, k['rail'], wall, a, b, h - 0.03, h + 0.035, 0.03, res=0.8)
        if k['skirt'] == 'panelrail':
            # Panelling: stiles every so often.
            for a, b in clear(broken, lo, hi):
                m = max(1, round((b - a) / 0.72))
                for i in range(m + 1):
                    x = a + (b - a) * i / m
                    x = min(max(x, a + 0.04), b - 0.04)
                    bar(rid, 'panelrail', wall, x - 0.04, x + 0.04, 0.15, k['low'][1] - 0.03, 0.014, res=0.6)
        # frames round the doors
        for kind, d, _ in c:
            if kind != 'way' or d['kind'] not in ('door', 'double', 'iron'):
                continue
            a, b, h = d['at'] - d['w'] / 2, d['at'] + d['w'] / 2, d['h']
            surf = 'iron' if d['kind'] == 'iron' else k['frame']
            w = 0.1
            bar(rid, surf, wall, a - w, a, 0, h, 0.035, res=0.8)
            bar(rid, surf, wall, b, b + w, 0, h, 0.035, res=0.8)
            bar(rid, surf, wall, a - w - 0.02, b + w + 0.02, h, h + 0.13, 0.045, res=0.8)
    # ceiling
    gaps = [g for g in P['gaps'] if g['room'] == rid]
    if vault:
        lo, hi = (r['x0'], r['x1']) if vault.x else (r['z0'], r['z1'])
        polys = []
        for g in gaps:
            s, c = (g['x'], g['z']) if vault.x else (g['z'], g['x'])
            polys.append(ragged(s, vault.arc_of(c), 1.25, 1.15, 40 + g['id'], 24, 2.6, 0.24))
        sheet(rid, k['ceil'], vault.at, vault.normal, lo, hi, 0, vault.length, polys, step=(1.6, vault.length / 18))
        for g, q in zip(gaps, polys):
            burst(rid, g, [vault.at(np.array([p[0]]), np.array([p[1]]))[0] for p in q], r['h'])
        # ribs that carry it
        every = 3.75 if rid != 'chapel' else 2.05
        m = max(1, round((hi - lo) / every))
        for i in range(0 if rid == 'chapel' else 1, m + (1 if rid == 'chapel' else 0)):
            s = lo + (hi - lo) * i / m
            s = min(max(s, lo + 0.16), hi - 0.16)
            if any(abs((g['x'] if vault.x else g['z']) - s) < 0.95 for g in gaps):
                s += 1.0 if (g['x'] if vault.x else g['z']) < s else -1.0
            rib(rid, k['ceil'] if rid != 'chapel' else 'stone', vault, s, 0.3 if rid != 'chapel' else 0.34, 0.11 if rid != 'chapel' else 0.2)
    else:
        polys = [ragged(g['x'], g['z'], 1.35, 1.2, 40 + g['id'], 24, 2.6, 0.24) for g in gaps]
        glass = [[(a, c), (a, d), (b, d), (b, c)] for a, b, c, d in r.get('sky') or []]
        sheet(rid, k['ceil'], lambda s, t: stack(s, r['h'], t), lambda s, t: stack(s * 0, -1, 0), r['x0'], r['x1'], r['z0'], r['z1'], polys + glass, res=0.72 if r['h'] > 4.2 else 1.0)
        for q in r.get('sky') or []:
            lantern(rid, q, r['h'])
        for g, q in zip(gaps, polys):
            burst(rid, g, [(p[0], r['h'], p[1]) for p in q], r['h'])
        joists(r, gaps)


def rib(room, surf, vault, s, w, d):
    th = np.linspace(0, vault.length, 19)
    prof = [(-w / 2, 0), (-w / 2, d * 0.75), (-w / 2 + d * 0.25, d), (w / 2 - d * 0.25, d), (w / 2, d * 0.75), (w / 2, 0)]
    arc = np.cumsum([0] + [math.dist(a, b) for a, b in zip(prof, prof[1:])])
    v, nn, lm, f = [], [], [], []
    axis = np.array([1, 0, 0]) if vault.x else np.array([0, 0, 1])
    for (sa, da), (sb, db), ta, tb in zip(prof, prof[1:], arc, arc[1:]):
        k = len(v)
        e = np.array([-(db - da), sb - sa])
        e /= np.linalg.norm(e)
        inward = vault.normal(np.zeros(len(th)), th)
        inward /= np.linalg.norm(inward, axis=1, keepdims=True)
        nor = axis * e[0] + inward * e[1]
        for q, dd, t in ((sa, da, ta), (sb, db, tb)):
            v += list(vault.at(np.full(len(th), s + q), th, dd))
            nn += list(nor)
            lm += [(x, t) for x in th]
        m = len(th)
        f += [x for i in range(m - 1) for x in ((k + i, k + i + 1, k + m + i + 1), (k + i, k + m + i + 1, k + m + i))]
    push(room, surf, v, nn, lm, lm, f, 0.8)
    # A corbel at either foot.
    r = ROOM[room]
    for side in ('ns' if vault.x else 'we'):
        bar(room, 'stone', wall_of(r, side), s - w / 2 - 0.03, s + w / 2 + 0.03, vault.y0 - 0.2, vault.y0 + 0.01, d + 0.02, res=0.6, bevel=0.05)


def solid(room, surf, lo, hi, faces='nsweub', res=0.8):
    """An upright box in the open: beams and the like."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    for a in range(3):
        for sign in (-1, 1):
            tag = {(0, -1): 'w', (0, 1): 'e', (1, -1): 'b', (1, 1): 'u', (2, -1): 'n', (2, 1): 's'}[a, sign]
            if tag not in faces:
                continue
            b, c = [q for q in range(3) if q != a]
            if hi[b] - lo[b] < hi[c] - lo[c]:
                b, c = c, b
            v, uv = [], []
            for p, q in ((0, 0), (1, 0), (1, 1), (0, 1)):
                e = np.zeros(3)
                e[a] = hi[a] if sign > 0 else lo[a]
                e[b] = (lo, hi)[p][b]
                e[c] = (lo, hi)[q][c]
                v.append(e)
                uv.append((e[b], e[c]))
            n = np.zeros(3)
            n[a] = sign
            push(room, surf, v, [n] * 4, uv, uv, [(0, 1, 2), (0, 2, 3)], res)


def beam(room, surf, p, q, w, h=None, faces='tblr', res=0.5):
    """A straight piece between two points, any way round. `h` is across, up."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    h = w if h is None else h
    l = np.linalg.norm(q - p)
    d = (q - p) / l
    side = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.95 else [1, 0, 0])
    side /= np.linalg.norm(side)
    up = np.cross(side, d)
    for tag, n, e, a, b in (('t', up, side, h / 2, w), ('b', -up, side, h / 2, w), ('l', -side, up, w / 2, h), ('r', side, up, w / 2, h)):
        if tag not in faces:
            continue
        v = [p + n * a - e * b / 2, q + n * a - e * b / 2, q + n * a + e * b / 2, p + n * a + e * b / 2]
        uv = [(0, 0), (l, 0), (l, b), (0, b)]
        push(room, surf, v, [n] * 4, uv, uv, [(0, 1, 2), (0, 2, 3)], res)


def flat(room, surf, v, n, res=0.5):
    """One flat piece, given its corners in turn."""
    v, n = np.asarray(v, float), np.asarray(n, float)
    e = v[1] - v[0]
    e /= np.linalg.norm(e)
    g = np.cross(n, e)
    uv = np.stack([(v - v[0]) @ e, (v - v[0]) @ g], 1)
    push(room, surf, v, [n] * len(v), uv, uv, [(0, i, i + 1) for i in range(1, len(v) - 1)], res)


def lantern(room, rect, h):
    """A ridge of glass on the roof. Most of the panes are gone."""
    x0, x1, z0, z1 = rect
    long_x = x1 - x0 > z1 - z0
    a0, a1, b0, b1 = (x0, x1, z0, z1) if long_x else (z0, z1, x0, x1)
    pt = (lambda a, y, b: (a, y, b)) if long_x else (lambda a, y, b: (b, y, a))
    mid, curb = (b0 + b1) / 2, h + 0.36
    ridge = curb + (b1 - b0) * 0.3
    for b, s in ((b0, 1), (b1, -1)):
        flat(room, 'timber', [pt(a0, h, b), pt(a1, h, b), pt(a1, curb, b), pt(a0, curb, b)], pt(0, 0, s))
        beam(room, 'iron', pt(a0, curb + 0.02, b), pt(a1, curb + 0.02, b), 0.07)
    for a, s in ((a0, 1), (a1, -1)):
        flat(room, 'timber', [pt(a, h, b0), pt(a, h, b1), pt(a, curb, b1), pt(a, ridge, mid), pt(a, curb, b0)], pt(s, 0, 0))
    beam(room, 'iron', pt(a0, ridge, mid), pt(a1, ridge, mid), 0.09)
    n = max(3, round((a1 - a0) / 0.72))
    for b, s in ((b0, 1), (b1, -1)):
        half = lambda t: (curb + (ridge - curb) * t, b + (mid - b) * t)
        up = np.array(pt(0, -(mid - b) * s, (ridge - curb) * s), float)
        up /= np.linalg.norm(up)
        beam(room, 'iron', pt(a0, half(0.52)[0], half(0.52)[1]), pt(a1, half(0.52)[0], half(0.52)[1]), 0.035, faces='blr', res=0.25)
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            beam(room, 'iron', pt(a, half(0)[0], half(0)[1]), pt(a, half(1)[0], half(1)[1]), 0.035, 0.05, faces='blr', res=0.25)
            for t0, t1 in ((0, 0.52), (0.52, 1)):
                if i < n and rng.random() < 0.42:
                    c = a + (a1 - a0) / n
                    flat(room, 'pane', [pt(a, *half(t0)), pt(c, *half(t0)), pt(c, *half(t1)), pt(a, *half(t1))], up)


def window(room, wall, q):
    """High in the wall, painted over so that no light got out. It gets in."""
    at, _, _, n = wall
    a, b, y0, y1 = q
    p = lambda s, y, d: at(np.array([s]), y, -d)[0]
    along = p(1, 0, 0) - p(0, 0, 0)
    for v, m in (([p(a, y0, 0), p(a, y1, 0), p(a, y1, 0.4), p(a, y0, 0.4)], along), ([p(b, y0, 0), p(b, y1, 0), p(b, y1, 0.4), p(b, y0, 0.4)], -along),
                 ([p(a, y0, 0), p(b, y0, 0), p(b, y0, 0.4), p(a, y0, 0.4)], (0, 1, 0)), ([p(a, y1, 0), p(b, y1, 0), p(b, y1, 0.4), p(a, y1, 0.4)], (0, -1, 0))):
        flat(room, 'brick', v, m)
    bar(room, 'stone', wall, a - 0.1, b + 0.1, y0 - 0.12, y0, 0.07, res=0.5)
    nx, ny = max(2, round((b - a) / 0.42)), max(3, round((y1 - y0) / 0.5))
    for i in range(nx + 1):
        s = a + (b - a) * i / nx
        beam(room, 'iron', p(s, y0, 0.24), p(s, y1, 0.24), 0.05 if i in (0, nx) else 0.028, res=0.25)
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        beam(room, 'iron', p(a, y, 0.24), p(b, y, 0.24), 0.05 if j in (0, ny) else 0.028, res=0.25)
        for i in range(nx):
            if j < ny and rng.random() < 0.7:
                s, e = a + (b - a) * i / nx, a + (b - a) * (i + 1) / nx
                f = y + (y1 - y0) / ny
                flat(room, 'pane', [p(s, y, 0.25), p(e, y, 0.25), p(e, f, 0.25), p(s, f, 0.25)], n)


def truss(r, axis, s, deep=0.95):
    """Angle iron, riveted, from pier to pier."""
    rid, h = r['id'], r['h']
    lo, hi = (r['z0'], r['z1']) if axis == 'x' else (r['x0'], r['x1'])
    pt = (lambda c, y: (s, y, c)) if axis == 'x' else (lambda c, y: (c, y, s))
    top, low = h - 0.08, h - deep
    beam(rid, 'iron', pt(lo, top), pt(hi, top), 0.16, 0.12, 'blr')
    beam(rid, 'iron', pt(lo, low), pt(hi, low), 0.12, 0.1)
    n = max(4, 2 * round((hi - lo) / 2.6))
    for i in range(n + 1):
        c = lo + (hi - lo) * i / n
        if 0 < i < n:
            beam(rid, 'iron', pt(c, low), pt(c, top), 0.05, res=0.3)
        if i < n:
            d = lo + (hi - lo) * (i + 1) / n
            beam(rid, 'iron', pt(c, top if i < n / 2 else low), pt(d, low if i < n / 2 else top), 0.055, res=0.3)


def carried(r):
    """Roofs of the works."""
    rid, h = r['id'], r['h']
    axis, at_ = bays(r)
    skies = r.get('sky') or []
    for s in at_:
        truss(r, axis, s, 0.95 if h > 7 else 0.78)
    # Purlins across them, broken by the glass.
    if axis:
        lo, hi = (r['z0'], r['z1']) if axis == 'x' else (r['x0'], r['x1'])
        a0, a1 = (r['x0'], r['x1']) if axis == 'x' else (r['z0'], r['z1'])
        for i in range(1, round((hi - lo) / 1.5)):
            c = lo + (hi - lo) * i / round((hi - lo) / 1.5)
            holes = [(q[0], q[1]) if axis == 'x' else (q[2], q[3]) for q in skies if (q[2] - 0.05 < c < q[3] + 0.05 if axis == 'x' else q[0] - 0.05 < c < q[1] + 0.05)]
            for a, b in clear(holes, a0, a1):
                p = ((a, h - 0.07, c), (b, h - 0.07, c)) if axis == 'x' else ((c, h - 0.07, a), (c, h - 0.07, b))
                beam(rid, 'timber', *p, 0.1, 0.14, 'blr')


def tracks():
    """Rails let into the floor, and the gate they went out by."""
    for t in P.get('tracks') or []:
        r = ROOM[t['room']]
        if 'x' in t:
            rock.rails(t)
            continue
        for s in (-0.72, 0.72):
            solid(t['room'], 'iron', (t['x0'], 0, t['z'] + s - 0.035), (t['x1'], 0.03, t['z'] + s + 0.035), 'nsu', 0.8)
            flat(t['room'], 'iron', [(t['x0'], 0.004, t['z'] + s - 0.12), (t['x1'], 0.004, t['z'] + s - 0.12), (t['x1'], 0.004, t['z'] + s + 0.12), (t['x0'], 0.004, t['z'] + s + 0.12)], (0, 1, 0), 0.6)
        wall = wall_of(r, 'e')
        z, w, h = t['z'], 1.75, 3.7
        for s in (-1, 1):
            for i in range(6):
                a, b = sorted((z + s * w * i / 6, z + s * w * (i + 1) / 6))
                bar(t['room'], 'timber', wall, a + 0.006, b - 0.006, 0.03, h, 0.06, res=0.7, bevel=0.006)
            for y in (0.4, 1.8, 3.2):
                a, b = sorted((z + s * 0.05, z + s * (w - 0.05)))
                bar(t['room'], 'iron', wall, a, b, y, y + 0.14, 0.085, res=0.6)
        bar(t['room'], 'iron', wall, z - w - 0.3, z + w + 0.3, h, h + 0.26, 0.14, res=0.6)
        bar(t['room'], 'iron', wall, z - 0.9, z + 0.9, 1.08, 1.3, 0.17, res=0.6)


def piers():
    """Rock or masonry left standing in a room."""
    for room, x0, x1, z0, z1 in P['pillars']:
        r = ROOM[room]
        if r['skin'] == 'chalk':
            rock.standing(r, x0, x1, z0, z1)
            continue
        inner = dict(x0=x0, x1=x1, z0=z0, z1=z1)
        for side in 'nswe':
            at, lo, hi, n = wall_of(inner, side)
            sheet(room, SKIN[r['skin']]['high'], at, lambda s, t, n=n: np.repeat(-n[None], len(s), 0), lo, hi, 0, r['h'])


def joists(r, gaps):
    rid, h = r['id'], r['h']
    near = lambda x: any(abs(g['x'] - x) < 0.85 for g in gaps)
    if r.get('bays'):
        carried(r)
        return
    if r['skin'] == 'lined':
        lined(r)
    elif rid == 'ward':
        solid(rid, 'plaster', (-5.68, h - 0.36, r['z0']), (-5.32, h, r['z1']), 'web')
        for z in (-6.6, -2.2, 2.1):
            solid(rid, 'plaster', (r['x0'], h - 0.24, z - 0.13), (-5.68, h, z + 0.13), 'nsb')
            solid(rid, 'plaster', (-5.32, h - 0.24, z - 0.13), (r['x1'], h, z + 0.13), 'nsb')
    elif rid in ('theatre', 'morgue', 'lift', 'lab'):
        a, b = r['x0'], r['x1']
        for i in (1, 2):
            x = a + (b - a) * i / 3 + (0.5 if rid == 'theatre' and i == 2 else 0)
            solid(rid, 'plaster' if rid != 'morgue' else 'concrete2', (x - 0.13, h - 0.26, r['z0']), (x + 0.13, h, r['z1']), 'web')
    elif rid in ('stores', 'office', 'count', 'wash', 'boiler', 'pay', 'pack', 'kiln', 'char'):
        every, w, d = (1.05, 0.07, 0.2) if rid not in ('pack', 'kiln', 'char') else (1.9, 0.12, 0.3)
        n = round((r['x1'] - r['x0']) / every)
        for i in range(1, n):
            x = r['x0'] + (r['x1'] - r['x0']) * i / n
            if near(x):
                # Broken off either side of the gap.
                g = [g for g in gaps if abs(g['x'] - x) < 0.85][0]
                solid(rid, 'timber', (x - w, h - d, r['z0']), (x + w, h, g['z'] - 0.75), 'webs')
                solid(rid, 'timber', (x - w, h - d, g['z'] + 0.8), (x + w, h, r['z1']), 'webn')
            else:
                solid(rid, 'timber', (x - w, h - d, r['z0']), (x + w, h, r['z1']), 'web')


def lined(r):
    """Posts and caps over boards: how the Germans liked to live."""
    rid, h = r['id'], r['h']
    n = round((r['x1'] - r['x0']) / 1.6)
    for i in range(1, n):
        x = r['x0'] + (r['x1'] - r['x0']) * i / n
        g = [g for g in P['gaps'] if g['room'] == rid and abs(g['x'] - x) < 0.85]
        for a, b in clear([(q['z'] - 0.78, q['z'] + 0.78) for q in g], r['z0'], r['z1']):
            solid(rid, 'timber', (x - 0.09, h - 0.2, a), (x + 0.09, h, b), 'webns')
    for side in 'nswe':
        wall = wall_of(r, side)
        _, lo, hi, _ = wall
        taken = [(min(p[0] for p in q) - 0.12, max(p[0] for p in q) + 0.12) for _, _, q in cuts_of(r, side)]
        m = round((hi - lo) / 1.6)
        for i in range(1, m):
            s = lo + (hi - lo) * i / m
            if not any(a - 0.08 < s < b + 0.08 for a, b in taken):
                bar(rid, 'timber', wall, s - 0.08, s + 0.08, 0, h - (0.2 if side in 'ns' else 0), 0.12, res=0.7)
        for a, b in clear(taken, lo, hi):
            bar(rid, 'timber', wall, a, b, 0, 0.16, 0.03, res=0.7)


def burst(room, g, ring, h, of=('brick', 'earth')):
    """What is above a hole in the ceiling: broken brick, then dark earth."""
    ring = np.array(ring, float)
    m = ring.mean(0)
    rings = [ring]
    for i, (dy, k) in enumerate([(0.16, 1.03), (0.3, 1.0), (0.42, 1.28), (0.8, 1.34), (1.15, 1.02)]):
        q = m + (ring - m) * [k, 1, k]
        q[:, 1] = np.maximum(ring[:, 1] + dy * 0.7, h + dy) if i > 1 else ring[:, 1] + dy
        for j in range(len(q)):
            q[j] += np.array(noise.noise_vector(Vector(q[j] * 2.4))) * [0.09, 0.05, 0.09] * (1 + i * 0.4)
        rings.append(q)
    tube(room, of[0], rings[:3], res=0.7)
    tube(room, of[1], rings[2:], res=0.5)
    cap(room, of[1], rings[-1], (0, -1, 0))


def breach(h):
    """The hole they dug: torn brick, then a burrow into the ground."""
    r = ROOM[h['room']]
    at, _, _, n = wall_of(r, h['side'])
    q = np.array(HOLE[h['id']])
    ring = at(q[:, 0], q[:, 1])
    m = ring.mean(0)
    rings = [ring]
    for d, k in ((0.13, 0.97), (0.27, 1.03), (0.4, 1.04)):
        p = m + (ring - m) * k - n * d
        for j in range(len(p)):
            p[j] += np.array(noise.noise_vector(Vector(p[j] * 5))) * 0.05
        rings.append(p)
    wall_, ground = (rock.surf_of(r),) * 2 if r['skin'] == 'chalk' else ('brick', 'chalk2') if P.get('fall') else ('brick', 'earth')
    tube(h['room'], wall_, rings, res=1.0)
    s, y = q[:, 0], q[:, 1]
    sc = s.mean()
    big = []
    for d, w, top, bottom, rough in ((0.42, 1.0, 2.0, 0.24, 0.03), (0.6, 1.22, 2.12, 0.0, 0.08), (1.1, 1.36, 2.2, -0.03, 0.14), (1.7, 1.3, 2.12, -0.02, 0.16), (2.3, 1.36, 2.2, 0.0, 0.18), (2.9, 1.16, 1.95, 0.05, 0.16), (3.3, 0.75, 1.6, 0.35, 0.1)):
        yy = np.interp(y, [y.min(), y.max()], [bottom, top])
        p = at(sc + (s - sc) * w, yy) - n * d
        for j in range(len(p)):
            p[j] += np.array(noise.noise_vector(Vector(p[j] * 1.9))) * rough * 1.5
            p[j][1] = max(p[j][1], -0.04)
        big.append(p)
    tube(h['room'], ground, big, res=0.7)
    cap(h['room'], ground, big[-1], n)


def reveal(d):
    """The thickness of the wall inside a doorway, and its threshold."""
    q = np.array(way_poly(d))
    q[:, 1] = np.maximum(q[:, 1], 0)
    a, b = (d['x0'], d['x1']) if d['axis'] == 'x' else (d['z0'], d['z1'])
    ra, rb = ROOM[d['a']], ROOM[d['b']]
    room = d['b'] if ra['skin'] in ('corridor',) and rb['skin'] != 'corridor' else d['a']
    k = SKIN[ROOM[room]['skin']]
    # Seen from both sides, so it belongs to the doorway and not to a room.
    room = 'way:' + d['id']
    surf = {'iron': 'iron', 'door': k['frame'], 'double': k['frame']}.get(d['kind'], 'plaster')
    if d['kind'] in ('door', 'double') and k['frame'] == 'iron':
        surf = 'paint'
    if P.get('fall') and d['kind'] in ('arch', 'gate', 'heap'):
        surf = rock.mortar(d) or rock.surf_of(ra)
    mid = q.mean(0)
    for (p, r) in zip(q, q[1:]):
        w = r - p
        l = np.linalg.norm(w)
        if l < 1e-4:
            continue
        nor = np.array([-w[1], w[0]]) / l
        if nor @ (mid - (p + r) / 2) < 0:
            nor = -nor
        v, nn, uv = [], [], []
        for s, y, c, i, j in ((*p, a, 0, 0), (*r, a, 1, 0), (*r, b, 1, 1), (*p, b, 0, 1)):
            v.append((c, y, s) if d['axis'] == 'x' else (s, y, c))
            nn.append((0, nor[1], nor[0]) if d['axis'] == 'x' else (nor[0], nor[1], 0))
            uv.append((j * (b - a), i * l + (0 if abs(w[1]) > 0.1 else 0)))
        push(room, surf, v, nn, uv, [(j * (b - a), i * l) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))], [(0, 1, 2), (0, 2, 3)], 0.9)
    # threshold
    x0, x1, z0, z1 = d['x0'], d['x1'], d['z0'], d['z1']
    y = 0.004 if P.get('fall') else 0
    v = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    uv = [(p[0], p[2]) for p in v]
    push(room, 'iron' if d['kind'] == 'iron' else 'trodden' if P.get('fall') else 'stone', v, [(0, 1, 0)] * 4, uv, uv, [(0, 1, 2), (0, 2, 3)], 0.9)


def well():
    """The lift shaft, up into the dark."""
    s = P['shaft']
    id_, c, zz = s['room'], (s['x0'] + s['x1']) / 2, ROOM[s['room']]['z1']
    x0, x1, z0, z1, h = s['x0'] - 0.15, s['x1'] + 0.15, zz, s['z1'] + 0.2, 9.0
    r = dict(x0=x0, x1=x1, z0=z0, z1=z1)
    for side in 'swe':
        at, lo, hi, n = wall_of(r, side)
        sheet(id_, 'brick', at, lambda a, t, n=n: np.repeat(n[None], len(a), 0), lo + (0.4 if side != 's' else 0), hi, -1.2, h, res=0.5)
    at, lo, hi, n = wall_of(dict(r, z0=zz + 0.4), 'n')
    sheet(id_, 'brick', at, lambda a, t: np.repeat(np.array([[0, 0, 1]]), len(a), 0), lo, hi, 2.75, h, res=0.4)
    sheet(id_, 'concrete', lambda a, b: stack(a, -1.2, b), lambda a, t: stack(a * 0, 1, 0), x0, x1, zz, z1, res=0.5)
    # the thickness of the wall round it
    for x, k in ((c - 1.3, 1), (c + 1.3, -1)):
        v = [(x, 0, zz), (x, 2.75, zz), (x, 2.75, zz + 0.4), (x, 0, zz + 0.4)]
        uv = [(p[2], p[1]) for p in v]
        push(id_, 'stone', v, [(k, 0, 0)] * 4, uv, uv, [(0, 1, 2), (0, 2, 3)], 0.8)
    v = [(c - 1.3, 2.75, zz), (c + 1.3, 2.75, zz), (c + 1.3, 2.75, zz + 0.4), (c - 1.3, 2.75, zz + 0.4)]
    uv = [(p[0], p[2]) for p in v]
    push(id_, 'stone', v, [(0, -1, 0)] * 4, uv, uv, [(0, 1, 2), (0, 2, 3)], 0.8)
    wall = wall_of(ROOM[id_], 's')
    bar(id_, 'iron', wall, c - 1.45, c - 1.3, 0, 2.75, 0.07)
    bar(id_, 'iron', wall, c + 1.3, c + 1.45, 0, 2.75, 0.07)
    bar(id_, 'iron', wall, c - 1.5, c + 1.5, 2.75, 2.98, 0.09)


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rock  # noqa: E402  works with what is defined above
if P.get('fall'):
    rock.prepare()
for r in P['rooms']:
    build(r)
for h in P['holes']:
    breach(h)
for d in P['ways']:
    reveal(d)
rock.tunnel() if P.get('fall') else well()
if P.get('cable'):
    rock.wire(P['cable'])
tracks()
piers()
tri = sum(len(c['f']) for c in out)
area = sum(np.linalg.norm(np.cross(c['v'][c['f'][:, 1]] - c['v'][c['f'][:, 0]], c['v'][c['f'][:, 2]] - c['v'][c['f'][:, 0]]), axis=1).sum() / 2 for c in out)
print('charts', len(out), 'triangles', tri, 'vertices', sum(len(c['v']) for c in out), 'area', round(area), 'm2')
from collections import Counter
print(Counter(c['surf'] for c in out))
pickle.dump(out, open(work + '/shell.pkl', 'wb'))
