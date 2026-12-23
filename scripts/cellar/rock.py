"""Rooms that were dug and not built: the chalk quarry. Used by shell.py.

One smooth field moves every point of the rock, whatever surface it belongs to,
so that corners stay closed. It fades out where something has to stand flat:
round doors, holes, and whatever hangs on a wall.
"""
import math
import numpy as np
import __main__ as S
from mathutils import Vector, noise

STEP, ROUND = 0.62, 0.8
flat = {}  # room -> boxes in which the wall is left alone: (lo, hi, how far it reaches)


def surf_of(r):
    return 'chalk' if r['z1'] > -0.5 or r['id'] == 'strip' else 'chalk2'


def spare(room, lo, hi, reach=0.75):
    flat.setdefault(room, []).append((np.array(lo, float), np.array(hi, float), reach))


def mortar(d):
    """The strip was walled up from both sides: ours in brick, theirs in concrete."""
    return None if 'strip' not in (d['a'], d['b']) else 'concrete2' if d['a'] != 'strip' else 'brick'


def prepare():
    P = S.P
    for d in P['ways']:
        wide = 0.8 if mortar(d) else 0.12
        for k in 'ab':
            r = S.ROOM[d[k]]
            lo, hi = [d['x0'] - 0.5, 0, d['z0'] - wide], [d['x1'] + 0.5, r['h'] if mortar(d) else d['h'] + 0.12, d['z1'] + wide]
            if d['axis'] == 'z':
                lo, hi = [d['x0'] - wide, 0, d['z0'] - 0.5], [d['x1'] + wide, hi[1], d['z1'] + 0.5]
            spare(d[k], lo, hi)
    for h in P['holes']:
        q = np.array(S.HOLE[h['id']])
        a, b = q.min(0) - 0.06, q.max(0) + 0.06
        spare(h['room'], *(([a[0], a[1], h['z'] - 0.3], [b[0], b[1], h['z'] + 0.3]) if h['side'] in 'ns' else ([h['x'] - 0.3, a[1], a[0]], [h['x'] + 0.3, b[1], b[0]])), 0.6)
    for g in P['gaps']:
        h = S.ROOM[g['room']]['h']
        spare(g['room'], [g['x'] - 0.85, h - 0.2, g['z'] - 0.8], [g['x'] + 0.85, h + 1, g['z'] + 0.8], 0.6)
    for v in P['lockers'] + P['tonics'] + P['hatches'] + P['phones'] + [p for p in P['props'] if p['kind'].startswith('relief') or p['kind'] in ('board', 'altar', 'index', 'cabinet', 'safe', 'slot')]:
        w = 0.62 if not v.get('kind', '').startswith('relief') else 0.4
        spare(v['room'], [v['x'] - w, 0, v['z'] - w], [v['x'] + w, 2.2, v['z'] + w], 0.55)
    for l in P['lamps']:
        h = S.ROOM[l['room']]['h']
        spare(l['room'], [l['x'] - 0.1, h - 0.1, l['z'] - 0.1], [l['x'] + 0.1, h + 0.1, l['z'] + 0.1], 0.5)
    q = P['shaft']
    if P.get('fall'):
        spare(q['room'], [q['x0'] - 0.2, 0, q['z0'] - 0.5], [q['x1'] + 0.2, 3, q['z0'] + 0.5])
    for r in P['rooms']:
        if r.get('open'):
            x0, x1, z0, z1, _ = r['open']
            spare(r['id'], [x0, r['h'] - 0.2, z0], [x1, r['h'] + 0.4, z1], 0.5)


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def loose(room, p):
    """0 where the rock has to stay as it was drawn, 1 where it is free."""
    m = np.ones(len(p))
    for lo, hi, reach in flat.get(room, []):
        d = np.linalg.norm(np.maximum(np.maximum(lo - p, p - hi), 0), axis=1)
        m = np.minimum(m, ease(d / reach))
    return m


def field(p):
    """Metres by which the pick went too far, or not far enough."""
    out = np.empty_like(p)
    for i, v in enumerate(p):
        a = noise.noise_vector(Vector((v[0] * 0.42 + 3.1, v[1] * 0.55, v[2] * 0.42)))
        b = noise.noise_vector(Vector((v[0] * 1.15, v[1] * 1.3 + 7.7, v[2] * 1.15)))
        out[i] = (a.x * 0.3 + b.x * 0.13, a.y * 0.2 + b.y * 0.1, a.z * 0.3 + b.z * 0.13)
    return np.clip(out, -0.17, 0.17)


def talus(y, p):
    """What has crumbled off lies at the foot."""
    n = np.array([noise.noise(Vector((v[0] * 0.8, 3.3, v[2] * 0.8))) for v in p])
    return 0.24 * np.clip(1 - y / 0.42, 0, 1) ** 2 * (1 + 0.9 * n)


def hollow(r):
    """The inside of a room, its corners worn round."""
    lo, hi = np.array([r['x0'], -9, r['z0']], float), np.array([r['x1'], r['h'], r['z1']], float)
    a, b = lo + [ROUND, 0, ROUND], hi - ROUND

    def bend(p):
        c = np.clip(p, a, b)
        d = p - c
        l = np.linalg.norm(d, axis=1, keepdims=True)
        q = np.where(l > 1e-6, c + d * ROUND / np.maximum(l, 1e-6), p)
        m = loose(r['id'], p)[:, None]
        flat_ = d * [1, 0, 1]
        inward = -flat_ / np.maximum(np.linalg.norm(flat_, axis=1, keepdims=True), 1e-6)
        out = p + (q - p) * m + field(p) * m + inward * talus(p[:, 1], p)[:, None] * m
        out[:, 1] = np.where(p[:, 1] <= 1e-4, 0, out[:, 1])
        return out
    return bend


def pillar(r, x0, x1, z0, z1):
    lo, hi, R = np.array([x0, -9, z0], float), np.array([x1, 99, z1], float), 0.34

    def bend(p):
        c = np.clip(p, lo + [R, 0, R], hi - [R, 0, R])
        d = (p - c) * [1, 0, 1]
        l = np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
        m = loose(r['id'], p)[:, None]
        head = 0.42 * np.clip(1 - (r['h'] - p[:, 1]) / 1.1, 0, 1.3) ** 2
        q = p + (c + d * R / l - p) * m
        out = q + field(p) * m + d / l * (head * m[:, 0] + talus(p[:, 1], p) * m[:, 0])[:, None]
        out[:, 1] = np.where(p[:, 1] <= 1e-4, 0, out[:, 1])
        return out
    return bend


def lines(lo, hi, near, far, step=STEP):
    """Where a sheet is folded: closer together at its ends."""
    a, b = [lo + q for q in near], [hi - q for q in reversed(far)]
    m, n = a[-1], b[0]
    if n - m < 0.1:
        k = max(2, round((hi - lo) / 0.4))
        return [lo + (hi - lo) * i / k for i in range(k + 1)]
    k = max(1, round((n - m) / step))
    return a + [m + (n - m) * i / k for i in range(1, k)] + b


def bent(room, surf, at, normal, bend, ss, tt, cuts=(), res=1.0, keep=None):
    p, f = S.cut_sheet(ss[0], ss[-1], tt[0], tt[-1], cuts, lines=(ss, tt))
    if not len(f):
        return
    q = lambda ds, dt: bend(at(p[:, 0] + ds, p[:, 1] + dt))
    e = 0.06
    n = np.cross(q(e, 0) - q(-e, 0), q(0, e) - q(0, -e))
    n *= np.sign((n * normal).sum(1, keepdims=True) + 1e-9)
    # Which way round is settled before the rock is bent: a fold stays a fold and never becomes a hole.
    w = at(p[:, 0], p[:, 1])
    g = np.cross(w[f[:, 1]] - w[f[:, 0]], w[f[:, 2]] - w[f[:, 0]]) @ normal
    f[g < 0] = f[g < 0][:, ::-1]
    v = q(0, 0)
    ends = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    pair, many = np.unique(ends, axis=0, return_counts=True)
    fixed = np.zeros(len(v), bool)
    fixed[pair[many == 1].ravel()] = True
    for _ in range(40):
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        bad = g @ normal < 0.12 * np.linalg.norm(g, axis=1)
        move = np.zeros(len(v), bool)
        move[f[bad].ravel()] = True
        move &= ~fixed
        if not move.any():
            break
        total, count = np.zeros_like(v), np.zeros(len(v))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(total, pair[:, a], v[pair[:, b]])
            np.add.at(count, pair[:, a], 1)
        v[move] = 0.4 * v[move] + 0.6 * total[move] / count[move, None]
    S.push(room, surf, v, n, p, p, f, res, True)


CORNER = [0, ROUND * 0.5, ROUND]
FOOT = [0, 0.17, 0.42]


def build(r):
    rid, surf = r['id'], surf_of(r)
    bend = hollow(r)
    e = 0.2
    S.sheet(rid, 'trodden', lambda s, t: S.stack(s, 0, t), lambda s, t: S.stack(s * 0, 1, 0), r['x0'] - e, r['x1'] + e, r['z0'] - e, r['z1'] + e)
    up = lines(0, r['h'], FOOT, CORNER)
    for side in 'nswe':
        wall = S.wall_of(r, side)
        at, lo, hi, n = wall
        c = S.cuts_of(r, side)
        polys = [p for _, _, p in c]
        ss = lines(lo, hi, CORNER, CORNER)
        # Where a gallery was closed, the wall is one that somebody built.
        built = [(d['at'] - d['w'] / 2 - 0.75, d['at'] + d['w'] / 2 + 0.75, mortar(d)) for kind, d, _ in c if kind == 'way' and mortar(d)]
        rock = list(S.clear([(max(a, lo), min(b, hi)) for a, b, _ in built], lo, hi))
        for a, b in rock:
            bent(rid, surf, at, n, bend, [a] + [s for s in ss if a + 0.08 < s < b - 0.08] + [b], up, polys)
        for a, b, what in built:
            S.sheet(rid, what, at, lambda s, t, n=n: np.repeat(n[None], len(s), 0), max(a, lo), min(b, hi), 0, r['h'], polys)
        for kind, d, _ in c:
            if kind == 'way' and d['kind'] in ('door', 'double', 'iron'):
                a, b, h, w = d['at'] - d['w'] / 2, d['at'] + d['w'] / 2, d['h'], 0.13
                s_ = 'iron' if d['kind'] == 'iron' else 'timber'
                S.bar(rid, s_, wall, a - w, a, 0, h, 0.05, res=0.8)
                S.bar(rid, s_, wall, b, b + w, 0, h, 0.05, res=0.8)
                S.bar(rid, s_, wall, a - w - 0.06, b + w + 0.06, h, h + 0.17, 0.07, res=0.8)
    # overhead
    gaps = [g for g in S.P['gaps'] if g['room'] == rid]
    polys = [S.ragged(g['x'], g['z'], 1.35, 1.2, 40 + g['id'], 24, 2.6, 0.24) for g in gaps]
    cut = list(polys)
    if r.get('open'):
        x0, x1, z0, z1, _ = r['open']
        cut.append([(x0, z0), (x0, z1), (x1, z1), (x1, z0)])
    bent(rid, surf, lambda s, t: S.stack(s, r['h'], t), np.array([0, -1, 0]), bend, lines(r['x0'], r['x1'], CORNER, CORNER), lines(r['z0'], r['z1'], CORNER, CORNER), cut)
    for g, q in zip(gaps, polys):
        S.burst(rid, g, [(p[0], r['h'], p[1]) for p in q], r['h'], (surf, surf))
    if r.get('open'):
        chimney(r)
    if r.get('sets'):
        sets(r)


def chimney(r):
    """The way down: rock below, a ring of brick at the top, and a windlass."""
    x0, x1, z0, z1, top = r['open']
    rid, h = r['id'], r['h']
    lay = top - 2.6

    def bend(p):
        m = ease(np.minimum((p[:, 1] - h) / 0.7, (lay - p[:, 1]) / 0.5))[:, None]
        return p + field(p) * m * [1, 0.4, 1]
    for side in 'nswe':
        at, lo, hi, n = S.wall_of(dict(x0=x0, x1=x1, z0=z0, z1=z1), side)
        bent(rid, 'chalk', at, n, bend, lines(lo, hi, [0, 0.4], [0, 0.4]), lines(h, lay, [0, 0.4], [0, 0.4]), (), 0.8)
        S.sheet(rid, 'brick', at, lambda s, t, n=n: np.repeat(n[None], len(s), 0), lo, hi, lay, top, res=0.6)
    x, z = (x0 + x1) / 2, (z0 + z1) / 2
    S.beam(rid, 'timber', (x0 - 0.3, top - 0.1, z), (x1 + 0.3, top - 0.1, z), 0.24)
    for d in (-0.62, 0.62):
        S.beam(rid, 'timber', (x0 - 0.3, top + 0.12, z + d), (x1 + 0.3, top + 0.12, z + d), 0.16)
    for a, b in ((0.0, 0.5), (0.5, 0.92)):
        S.beam(rid, 'linen', (x + 0.02 * math.sin(a * 5), top - 0.2 - a, z), (x + 0.02 * math.sin(b * 5), top - 0.2 - b, z), 0.032, res=0.4)
    # Footholds, up to where they stop.
    for i in range(9):
        y = 0.55 + i * 0.42 + (0.05 if i % 2 else 0)
        S.beam(rid, 'iron', (-3.98, y, 14.1), (-3.8, y, 14.1), 0.03, res=0.3)
        S.beam(rid, 'iron', (-3.98, y, 14.42), (-3.8, y, 14.42), 0.03, res=0.3)
        S.beam(rid, 'iron', (-3.81, y, 14.1), (-3.81, y, 14.42), 0.03, res=0.3)


def sets(r):
    """Pit props: two legs and a cap, wedged against the roof."""
    axis, *places = r['sets']
    rid, h = r['id'], r['h']
    lo, hi = (r['z0'], r['z1']) if axis == 'x' else (r['x0'], r['x1'])
    pt = (lambda s, y, c: (s, y, c)) if axis == 'x' else (lambda s, y, c: (c, y, s))
    for i, s in enumerate(places):
        w = 0.17 + 0.03 * math.sin(i * 7.1)
        lean = 0.035 * math.sin(i * 3.7)
        S.beam(rid, 'timber', pt(s + lean, 0, lo + 0.2), pt(s, h - 0.24, lo + 0.27), w, res=0.8)
        S.beam(rid, 'timber', pt(s - lean, 0, hi - 0.2), pt(s, h - 0.24, hi - 0.27), w, res=0.8)
        S.beam(rid, 'timber', pt(s, h - 0.15, lo + 0.04), pt(s, h - 0.15, hi - 0.04), 0.2, 0.18, res=0.8)
        for c in (lo + 0.3, hi - 0.3):
            S.beam(rid, 'timber', pt(s - 0.05, h - 0.02, c), pt(s + 0.05, h - 0.02, c), 0.2, 0.1, res=0.3)
    # Boards laid over the caps, where any are left.
    for i, (a, b) in enumerate(zip(places, places[1:])):
        for j in range(5):
            if (i * 3 + j * 5) % 7 < 3 and b - a < 4.5:
                c = lo + 0.45 + (hi - lo - 0.9) * j / 4 + 0.08 * math.sin(i * 5 + j)
                S.beam(rid, 'timber', pt(a - 0.15, h - 0.04, c), pt(b + 0.15, h - 0.045, c + 0.06 * math.sin(i + j * 3)), 0.21, 0.035, res=0.6)


def standing(r, x0, x1, z0, z1):
    bend = pillar(r, x0, x1, z0, z1)
    up = lines(0, r['h'] + 0.3, FOOT, [0, 0.45, 0.9])
    for side in 'nswe':
        at, lo, hi, n = S.wall_of(dict(x0=x0, x1=x1, z0=z0, z1=z1), side)
        bent(r['id'], surf_of(r), at, -n, bend, lines(lo, hi, [0, 0.17, 0.34], [0, 0.17, 0.34]), up)


def tunnel():
    """The cart road goes on uphill, behind what came down."""
    q = S.P['shaft']
    room, z0 = q['room'], S.ROOM[q['room']]['z1']
    m = np.array(S.mouth(q))
    m[:, 1] = np.maximum(m[:, 1], 0)
    fine = []
    for a, b in zip(m, np.roll(m, -1, 0)):
        k = max(1, round(np.linalg.norm(b - a) / 0.45))
        fine += [a + (b - a) * i / k for i in range(k)]
    m, c = np.array(fine), (q['x0'] + q['x1']) / 2
    rings = []
    for i, d in enumerate([0, 0.4, 1.1, 1.9, 2.8, 3.8, 4.9, 6.1, 7.4, 8.8, 10.2]):
        wide = 1 + 0.14 * min(1, d / 1.5)
        p = S.stack(c + (m[:, 0] - c) * wide, m[:, 1] * (1 + 0.12 * min(1, d)) + max(0, d - 0.6) * 0.23, np.full(len(m), z0 + d))
        rings.append(p + field(p) * min(1, d / 1.2) * np.where(m[:, 1:2] < 0.05, 0.25, 1.4))
    S.tube(room, 'chalk', rings, res=0.6)


def rails(t):
    x = t['x']
    for s in (-0.3, 0.3):
        S.solid(t['room'], 'iron', (x + s - 0.022, 0, t['z0']), (x + s + 0.022, 0.05, t['z1']), 'weu', 0.8)
    n = round((t['z1'] - t['z0']) / 0.75)
    for i in range(n):
        z = t['z0'] + 0.3 + i * 0.75
        S.solid(t['room'], 'timber', (x - 0.48 + 0.04 * math.sin(i * 5), -0.05, z - 0.07), (x + 0.48 + 0.04 * math.sin(i * 3), 0.018, z + 0.07), 'uwens', 0.5)


def wire(points):
    """The firing cable, laid on the floor from the charges to the plunger."""
    at = lambda x, z: next((r['id'] for r in S.P['rooms'] if r['x0'] <= x <= r['x1'] and r['z0'] <= z <= r['z1']), None)
    q = []
    for (ax, az), (bx, bz) in zip(points, points[1:]):
        k = max(1, round(math.dist((ax, az), (bx, bz)) / 0.7))
        q += [(ax + (bx - ax) * i / k, az + (bz - az) * i / k) for i in range(k)]
    q.append(points[-1])
    q = [(x + 0.07 * math.sin(i * 2.3), z + 0.07 * math.sin(i * 1.7)) for i, (x, z) in enumerate(q)]
    for a, b in zip(q, q[1:]):
        room = at(*a) or at(*b)
        S.beam(room or 'gal0', 'leather', (a[0], 0.012, a[1]), (b[0], 0.012, b[1]), 0.02, res=0.2, faces='tlr')
