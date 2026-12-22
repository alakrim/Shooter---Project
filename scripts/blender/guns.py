"""The arsenal, modelled to scale: python guns.py <out dir> [preview dir]

Game space straight away: metres, Y up, muzzle toward -Z, +X is the bolt
side. The origin sits in the palm of the firing hand at the wrist of the
stock, so one pose fits every weapon.
"""
import sys, os, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy, kit
from mathutils import Vector
from mathutils.bvhtree import BVHTree

WALNUT, BEECH, DARK = 0x6b4227, 0x82552f, 0x4a2e1d
STEEL, BLUED, BRIGHT = 0x4b4e50, 0x26292c, 0x9a9b96
BRASS, CANVAS, LEATHER, GREY, OLIVE = 0xa98242, 0x8f8362, 0x4d3222, 0x555b56, 0x5b6049
WOOD, METAL, CLOTH = 0.0, 0.6, 1.0
rgb = lambda h: np.array([h >> 16 & 255, h >> 8 & 255, h & 255]) / 255


class Gun:
    def __init__(self):
        self.parts = []

    def add(self, v, f, colour, kind, hard=50):
        v, f = np.asarray(v, float), [tuple(q) for q in f]
        # A closed piece encloses a positive volume. If not, it is inside out.
        o = v.mean(0)
        volume = sum(np.dot(v[q[0]] - o, np.cross(v[q[i]] - o, v[q[i + 1]] - o)) for q in f for i in range(1, len(q) - 1))
        if volume < 0:
            f = [q[::-1] for q in f]
        self.parts.append((v, f, rgb(colour), kind, hard))

    def loft(self, stations, colour, kind=WOOD, n=12, power=2.6, x=0.0, cap=True):
        """Stations run along z: (z, top, bottom, half width[, x])."""
        v, f = [], []
        for s in stations:
            z, top, bottom, w = s[:4]
            cx = s[4] if len(s) > 4 else x
            for i in range(n):
                a = 2 * np.pi * (i + 0.5) / n
                c, d = np.cos(a), np.sin(a)
                c, d = np.sign(c) * abs(c) ** (2 / power), np.sign(d) * abs(d) ** (2 / power)
                v.append((cx + w * c, (top + bottom) / 2 + (top - bottom) / 2 * d, z))
        forward = stations[-1][0] < stations[0][0]
        for j in range(len(stations) - 1):
            for i in range(n):
                k = (i + 1) % n
                q = (j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i)
                f.append(q if forward else q[::-1])
        if cap:
            a, b = tuple(range(n)), tuple((len(stations) - 1) * n + i for i in range(n))
            f += [a[::-1], b] if forward else [a, b[::-1]]
        self.add(v, f, colour, kind)

    def turn(self, profile, y, colour, kind=METAL, n=10, x=0.0, axis='z', at=0.0):
        """Lathe. profile: (radius, distance along the axis)."""
        v, f = [], []
        for r, h in profile:
            for i in range(n):
                a = 2 * np.pi * i / n
                p = (np.cos(a) * r, np.sin(a) * r)
                v.append({'z': (x + p[0], y + p[1], h), 'x': (x + h, y + p[0], at + p[1]), 'y': (x + p[0], y + h, at + p[1])}[axis])
        up = profile[-1][1] > profile[0][1]
        flip = {'z': not up, 'x': not up, 'y': up}[axis]
        for j in range(len(profile) - 1):
            for i in range(n):
                k = (i + 1) % n
                q = (j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i)
                f.append(q[::-1] if flip else q)
        a, b = tuple(range(n)), tuple((len(profile) - 1) * n + i for i in range(n))
        if profile[0][0] > 1e-4:
            f.append(a if flip else a[::-1])
        if profile[-1][0] > 1e-4:
            f.append(b[::-1] if flip else b)
        self.add(v, f, colour, kind, 40)

    def pipe(self, path, r, colour, kind=METAL, n=6, flat=1.0):
        path = np.asarray(path, float)
        r = np.broadcast_to(r, len(path))
        t = np.gradient(path, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        ref = np.array([1.0, 0, 0]) if abs(t[:, 0]).mean() < 0.7 else np.array([0, 1.0, 0])
        v, f = [], []
        for p, d, q in zip(path, t, r):
            a = np.cross(d, ref)
            a /= np.linalg.norm(a)
            b = np.cross(d, a)
            for i in range(n):
                g = 2 * np.pi * i / n
                v.append(p + a * np.cos(g) * q * flat + b * np.sin(g) * q)
        for j in range(len(path) - 1):
            for i in range(n):
                k = (i + 1) % n
                f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
        f += [tuple(range(n))[::-1], tuple((len(path) - 1) * n + i for i in range(n))]
        self.add(v, f, colour, kind, 40)

    def box(self, at, size, colour, kind=METAL, rot=(0, 0, 0), bevel=0.002, taper=0.0):
        v, f = kit.box(size, min(bevel, min(size) * 0.3), 1, taper)
        v, f = kit.place((v, f), at, rot)
        self.add(v, f, colour, kind, 30)

    # ---- shared furniture --------------------------------------------------
    def stock(self, nose, wood=WALNUT, bore=0.052, belly=0.0, deep=-0.026, butt=0.36, straight=False, guard=None, grip=False):
        """Shoulder stock, wrist, magazine well and fore-end in one length of wood."""
        wrist = [(0.09, 0.018, -0.046, 0.0195), (0.045, 0.013, -0.036, 0.0185), (0.0, 0.016, -0.031, 0.0185), (-0.045, 0.032, -0.029, 0.021)]
        if grip:
            wrist = [(0.09, 0.016, -0.056, 0.0195), (0.045, 0.012, -0.060, 0.0185), (0.012, 0.016, -0.066, 0.0185), (-0.012, 0.020, -0.050, 0.0185), (-0.045, 0.032, -0.031, 0.021)]
        run = [(butt - 0.004, 0.000, -0.122, 0.0185), (butt - 0.02, 0.004, -0.124, 0.022), (0.24, 0.016, -0.098, 0.0225), (0.15, 0.022, -0.068, 0.0215)] + wrist
        run += [(-0.085, 0.040, deep - 0.004, 0.0235), (-0.27, 0.043, deep, 0.0235)]
        length = -nose - 0.27
        for t in (0.25, 0.6, 1.0):
            run.append((-0.27 - length * t, 0.050 - 0.002 * t, deep + (0.030 + belly) * t ** 0.8, 0.0225 - 0.0065 * t))
        run.append((nose - 0.008, 0.044, deep + 0.036 + belly, 0.0125))
        self.loft(run, wood)
        self.loft([(butt + 0.006, 0.000, -0.121, 0.018), (butt - 0.004, 0.003, -0.125, 0.0205)], STEEL, METAL)
        if guard:
            self.loft([(guard[0], bore + 0.013, bore - 0.012, 0.0155), (guard[0] - 0.01, bore + 0.018, bore - 0.012, 0.019), (guard[1] + 0.01, bore + 0.016, bore - 0.012, 0.0155), (guard[1], bore + 0.012, bore - 0.012, 0.0135)], wood)

    def barrel(self, muzzle, bore=0.052, r=(0.0135, 0.0082), start=-0.20, colour=BLUED, mouth=None):
        self.turn([(r[0], start), (r[0], start - 0.05), ((r[0] + r[1]) / 2, start - 0.16), (r[1], muzzle + 0.004), (r[1] - 0.001, muzzle), (0.0042, muzzle), (0.0042, muzzle + 0.012)], bore, colour, n=10)

    def action(self, bore=0.052, length=0.19, handle='turned', colour=STEEL, x=0.0):
        """Receiver, bolt body, cocking piece and handle."""
        front = -0.24
        self.loft([(front, bore + 0.016, bore - 0.024, 0.0165), (front + 0.04, bore + 0.017, bore - 0.025, 0.0178), (front + 0.052, bore + 0.004, bore - 0.025, 0.0178), (front + length - 0.045, bore + 0.004, bore - 0.025, 0.0178), (front + length - 0.035, bore + 0.015, bore - 0.025, 0.017), (front + length, bore + 0.006, bore - 0.025, 0.013)], colour, METAL, n=12)
        self.turn([(0.0088, front + 0.045), (0.0088, front + length + 0.01), (0.0105, front + length + 0.014), (0.0105, front + length + 0.036), (0.005, front + length + 0.045)], bore + 0.003, BRIGHT, n=8)
        z = front + length - 0.012
        if handle == 'straight':
            self.pipe([(0.008, bore + 0.003, z), (0.05, bore + 0.003, z), (0.058, bore + 0.003, z)], [0.0046, 0.0042, 0.0042], BRIGHT)
            k = (0.064, bore + 0.003, z)
        else:
            self.pipe([(0.008, bore + 0.003, z), (0.022, bore + 0.0, z), (0.036, bore - 0.026, z + 0.004), (0.042, bore - 0.042, z + 0.006)], [0.0052, 0.0048, 0.0042, 0.0042], BRIGHT)
            k = (0.044, bore - 0.049, z + 0.007)
        self.turn([(0.002, -0.009), (0.0072, -0.006), (0.0092, 0), (0.0072, 0.006), (0.002, 0.009)], k[1], BRIGHT, n=8, x=k[0], axis='y', at=k[2])

    def guard(self, z=-0.075, y=-0.028, colour=STEEL, drop=0.026):
        self.pipe([(0, y, z + 0.05), (0, y - drop * 0.75, z + 0.038), (0, y - drop, z + 0.012), (0, y - drop, z - 0.02), (0, y - drop * 0.6, z - 0.04), (0, y, z - 0.048)], 0.0034, colour, flat=0.7)
        self.pipe([(0, y + 0.006, z + 0.006), (0, y - 0.01, z + 0.002), (0, y - 0.019, z - 0.006)], [0.003, 0.0026, 0.002], BRIGHT, n=5)

    def band(self, z, top, bottom, w, colour=STEEL, thick=0.012):
        self.loft([(z + thick / 2, top + 0.0022, bottom - 0.0022, w + 0.0022), (z - thick / 2, top + 0.0022, bottom - 0.0022, w + 0.0022)], colour, METAL, n=12)

    def sights(self, muzzle, bore=0.052, rear=-0.31, ear=False):
        self.box((0, bore + 0.018, rear), (0.017, 0.010, 0.062), STEEL)
        self.box((0, bore + 0.027, rear + 0.022), (0.020, 0.010, 0.006), STEEL)
        self.box((0, bore + 0.014, muzzle + 0.028), (0.006, 0.013, 0.014), BLUED)
        if ear:
            for s in (-1, 1):
                self.box((s * 0.0105, bore + 0.018, muzzle + 0.03), (0.004, 0.024, 0.02), STEEL)

    def sling(self, front, back=0.25, sag=0.10, low=0.0, colour=LEATHER):
        a, b = np.array([0.0, low, front]), np.array([0.0, -0.105, back])
        t = np.linspace(0, 1, 9)[:, None]
        p = a * (1 - t) + b * t
        p[:, 1] -= sag * 4 * t[:, 0] * (1 - t[:, 0]) * 0.55
        w, h = 0.0135, 0.0018
        v, f = [], []
        for q in p:
            v += [q + (-w, h, 0), q + (w, h, 0), q + (w, -h, 0), q + (-w, -h, 0)]
        for j in range(len(p) - 1):
            for i in range(4):
                k = (i + 1) % 4
                f.append((j * 4 + i, j * 4 + k, (j + 1) * 4 + k, (j + 1) * 4 + i)[::-1])
        self.add(v, f, colour, CLOTH, 30)

    def spike(self, muzzle, length, y, kind='needle'):
        if kind == 'needle':
            self.turn([(0.011, muzzle + 0.09), (0.011, muzzle + 0.02), (0.0075, muzzle), (0.0052, muzzle - 0.03), (0.0036, muzzle - length * 0.8), (0.0004, muzzle - length)], y, BRIGHT, n=6)
            self.pipe([(0, y, muzzle + 0.03), (0, y - 0.03, muzzle + 0.028), (0, y - 0.042, muzzle + 0.018)], 0.0038, BRIGHT, n=5)
        else:
            self.loft([(muzzle + 0.12, y + 0.013, y - 0.013, 0.009), (muzzle + 0.01, y + 0.012, y - 0.012, 0.009)], DARK, WOOD, n=8)
            self.box((0, y + 0.004, muzzle + 0.004), (0.012, 0.052, 0.008), BRIGHT)
            self.loft([(muzzle, y + 0.012, y - 0.013, 0.0042), (muzzle - length * 0.82, y + 0.010, y - 0.012, 0.0032), (muzzle - length, y - 0.009, y - 0.011, 0.0008)], BRIGHT, METAL, n=6, power=1.4)

    def scope(self, x, y, front, back, r=0.0125):
        self.turn([(r * 1.15, back), (r * 1.25, back - 0.03), (r, back - 0.045), (r, front + 0.075), (r * 1.62, front + 0.045), (r * 1.7, front), (r * 1.5, front), (r * 1.4, front + 0.01)], y, BLUED, n=12, x=x)
        self.turn([(0.0075, 0.0), (0.0075, r + 0.011), (0.009, r + 0.011), (0.009, r + 0.016)], y, STEEL, n=8, x=x, axis='y', at=(front + back) / 2)
        for z in (back - 0.075, front + 0.10):
            self.turn([(r + 0.0035, z + 0.007), (r + 0.0035, z - 0.007)], y, STEEL, n=12, x=x)
            self.box(((x) * 0.6, (y + 0.05) / 2 + 0.004, z), (0.012, abs(y - 0.05), 0.014), STEEL)

    def bipod(self, z, y, spread=0.10, drop=0.26, folded=True):
        for s in (-1, 1):
            if folded:
                self.pipe([(s * 0.012, y, z), (s * 0.020, y - 0.022, z + 0.03), (s * 0.026, y - 0.032, z + drop)], 0.0042, STEEL, n=5)
            else:
                self.pipe([(s * 0.012, y, z), (s * spread, y - drop, z + 0.02)], 0.0045, STEEL, n=5)
        self.box((0, y, z), (0.034, 0.014, 0.018), STEEL)

    def clip(self, z, depth, w=0.0135, long=0.07, colour=STEEL):
        self.box((0, -0.026 - depth / 2, z), (w * 2, depth + 0.02, long), colour, bevel=0.004)

    # ---- output --------------------------------------------------------------
    def finish(self):
        V, F, C, N = [], [], [], []
        base = 0
        for v, f, c, kind, hard in self.parts:
            tri = [(q[0], q[i], q[i + 1]) for q in f for i in range(1, len(q) - 1)]
            tri = np.array(tri)
            e = v[tri]
            n = np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0])
            area = np.linalg.norm(n, axis=1)
            keep = area > 1e-10
            tri, n, area = tri[keep], n[keep], area[keep]
            u = n / area[:, None]
            # Smooth across shallow edges only.
            around = [[] for _ in v]
            for i, t in enumerate(tri):
                for k in t:
                    around[k].append(i)
            cos = np.cos(np.radians(hard))
            vn = np.zeros((len(tri), 3, 3))
            for i, t in enumerate(tri):
                for j, k in enumerate(t):
                    o = [q for q in around[k] if u[q] @ u[i] > cos]
                    s = n[o].sum(0)
                    vn[i, j] = s / np.linalg.norm(s)
            V.append(v[tri].reshape(-1, 3))
            N.append(vn.reshape(-1, 3))
            C.append(np.tile(np.append(c, kind), (len(tri) * 3, 1)))
        return np.concatenate(V), np.concatenate(N), np.concatenate(C)


def rifle(nose, muzzle, wood=WALNUT, bands=(), handle='turned', guard=(-0.36, -0.72), bore=0.052, **kw):
    g = Gun()
    g.stock(nose, wood, bore, guard=guard, **kw)
    g.barrel(muzzle, bore)
    g.action(bore, handle=handle)
    g.guard()
    for z, w, top, bottom in bands:
        g.band(z, top, bottom, w)
    g.sights(muzzle, bore)
    return g


def fore(nose, z, deep=-0.026, belly=0.0):
    """Section of the fore-end at z, for the bands that clamp it."""
    t = np.clip((-0.27 - z) / (-nose - 0.27), 0, 1)
    return 0.0225 - 0.0065 * t, 0.069, deep + (0.030 + belly) * t ** 0.8


def lebel(scope=False):
    nose, muzzle = -0.80, -0.905
    bands = [(-0.46, *fore(nose, -0.46)), (-0.79, *fore(nose, -0.785))]
    g = rifle(nose, muzzle, WALNUT, bands, 'straight', (-0.37, -0.46))
    g.loft([(-0.27, 0.052, -0.022, 0.0215), (-0.06, 0.052, -0.022, 0.0215)][::-1], STEEL, METAL, n=12)
    g.turn([(0.0095, -0.78), (0.0095, -0.875), (0.004, -0.88)], 0.030, BLUED, n=8)
    g.sling(-0.46, low=-0.012)
    if scope:
        g.scope(-0.031, 0.094, -0.36, -0.05)
    else:
        g.spike(muzzle, 0.46, 0.030)
    return g, dict(muzzle=-muzzle, fore=0.37)


def mosin():
    nose, muzzle = -0.86, -0.93
    g = rifle(nose, muzzle, BEECH, [(-0.50, *fore(nose, -0.50)), (-0.78, *fore(nose, -0.78))], 'straight', (-0.36, -0.82))
    g.box((0, -0.044, -0.175), (0.018, 0.05, 0.085), STEEL, taper=-0.2)
    g.spike(muzzle, 0.40, 0.030)
    g.sling(-0.50, low=-0.012)
    return g, dict(muzzle=-muzzle, fore=0.37)


def smle():
    nose, muzzle = -0.775, -0.80
    g = Gun()
    g.stock(nose, WALNUT, guard=(-0.29, -0.765), deep=-0.022, belly=-0.012)
    g.barrel(muzzle)
    g.action()
    g.guard()
    g.loft([(-0.745, 0.076, -0.004, 0.0185), (-0.752, 0.080, -0.010, 0.0205), (-0.782, 0.080, -0.010, 0.0205), (-0.788, 0.070, 0.0, 0.016)], STEEL, METAL)
    for s in (-1, 1):
        g.box((s * 0.013, 0.088, -0.768), (0.004, 0.022, 0.024), STEEL)
    g.band(-0.52, *fore(nose, -0.52)[1:], fore(nose, -0.52)[0])
    g.clip(-0.175, 0.062, 0.0125, 0.078)
    g.box((0, 0.076, -0.33), (0.022, 0.012, 0.09), STEEL)
    g.sling(-0.52, low=-0.012, colour=CANVAS)
    return g, dict(muzzle=-muzzle, fore=0.36)


def gew98(scope=False):
    nose, muzzle = -0.83, -0.93
    g = rifle(nose, muzzle, BEECH, [(-0.53, *fore(nose, -0.53)), (-0.79, *fore(nose, -0.79))], 'turned' if scope else 'straight', (-0.40, -0.60))
    # The roller-coaster rear sight of the 98.
    if not scope:
        g.loft([(-0.27, 0.072, 0.060, 0.010), (-0.31, 0.096, 0.060, 0.011), (-0.335, 0.090, 0.060, 0.011), (-0.37, 0.070, 0.060, 0.009)], STEEL, METAL, n=8)
    g.box((0, -0.030, -0.175), (0.020, 0.012, 0.088), STEEL)
    g.box((0, 0.012, -0.90), (0.012, 0.012, 0.09), STEEL)
    g.sling(-0.53, low=-0.012)
    if scope:
        g.scope(0, 0.112, -0.36, -0.03)
    else:
        g.spike(muzzle, 0.36, 0.026, 'blade')
    return g, dict(muzzle=-muzzle, fore=0.38)


def carbine(kind):
    nose, muzzle = (-0.60, -0.70) if kind == 'berthier' else (-0.72, -0.77)
    g = rifle(nose, muzzle, WALNUT if kind == 'berthier' else BEECH, [(-0.43, *fore(nose, -0.43)), (nose + 0.02, *fore(nose, nose + 0.02))], 'turned', (-0.36, -0.44 if kind == 'berthier' else -0.70))
    if kind == 'berthier':
        g.box((0, -0.048, -0.165), (0.020, 0.052, 0.082), STEEL)
    else:
        g.box((0, -0.030, -0.175), (0.020, 0.012, 0.088), STEEL)
        g.pipe([(0, -0.004, -0.70), (0, -0.020, -0.735), (0, -0.018, -0.75)], 0.0034, STEEL, n=5)
    g.sling(-0.43, low=-0.012)
    return g, dict(muzzle=-muzzle, fore=0.34)


def trenchgun():
    g = Gun()
    g.loft([(0.35, 0.002, -0.118, 0.021), (0.33, 0.006, -0.120, 0.0235), (0.2, 0.018, -0.085, 0.022), (0.08, 0.016, -0.054, 0.019), (0.02, 0.018, -0.052, 0.0185), (-0.03, 0.030, -0.034, 0.020)], WALNUT)
    g.loft([(0.356, 0.0, -0.117, 0.019), (0.346, 0.003, -0.119, 0.021)], DARK, CLOTH)
    g.loft([(-0.02, 0.034, -0.030, 0.019), (-0.05, 0.058, -0.032, 0.020), (-0.24, 0.066, -0.026, 0.020), (-0.25, 0.062, -0.018, 0.018)], BLUED, METAL, power=5)
    g.box((0, 0.044, -0.022), (0.008, 0.026, 0.014), STEEL, rot=(0.5, 0, 0))
    g.barrel(-0.76, 0.050, (0.0135, 0.0125))
    g.turn([(0.011, -0.24), (0.011, -0.60), (0.008, -0.605)], 0.020, BLUED)
    prof = []
    for i in range(9):
        prof += [(0.021, -0.36 - i * 0.02), (0.0235, -0.365 - i * 0.02), (0.0235, -0.373 - i * 0.02), (0.021, -0.378 - i * 0.02)]
    g.turn(prof, 0.020, WALNUT, WOOD)
    # Perforated hand guard.
    for a in np.linspace(-0.95, 0.95, 5):
        r = 0.0225
        g.pipe([(np.sin(a) * r, 0.050 + np.cos(a) * r, z) for z in np.linspace(-0.44, -0.72, 3)], 0.0028, STEEL, n=4)
    for z in np.linspace(-0.44, -0.72, 6):
        g.pipe([(np.sin(a) * 0.0228, 0.050 + np.cos(a) * 0.0228, z) for a in np.linspace(-1.2, 1.2, 7)], 0.0042, STEEL, n=4)
    g.guard()
    g.spike(-0.74, 0.40, 0.018, 'blade')
    return g, dict(muzzle=0.76, fore=0.42)


def jacket(g, y, r, a, b, colour, rows=5, n=8):
    """Barrel shroud: a tube, with its cooling holes laid on as dark discs."""
    g.turn([(r * 0.9, a), (r, a - 0.004), (r, b + 0.006), (r * 0.8, b), (r * 0.45, b), (r * 0.4, b + 0.01)], y, colour, n=12)
    for i in range(rows):
        z = a - 0.03 - (a - b - 0.05) * i / max(1, rows - 1)
        for k in range(6):
            t = np.pi * (k + (i % 2) * 0.5) / 3
            c, s = np.cos(t), np.sin(t)
            v = [(c * (r + 0.0006) - s * np.cos(q) * r * 0.24, y + s * (r + 0.0006) + c * np.cos(q) * r * 0.24, z + np.sin(q) * r * 0.40) for q in np.linspace(0, 2 * np.pi, 7)[:-1]]
            e = np.cross(np.subtract(v[1], v[0]), np.subtract(v[2], v[0]))
            f = tuple(range(6))
            g.add(v, [f if e @ (c, s, 0) > 0 else f[::-1]], 0x0a0a0a, METAL)


def mp18():
    g = Gun()
    g.stock(-0.30, BEECH, butt=0.35, deep=-0.030)
    g.turn([(0.012, 0.02), (0.0185, 0.01), (0.0185, -0.25), (0.022, -0.255), (0.022, -0.275)], 0.056, BLUED, n=12)
    jacket(g, 0.056, 0.0205, -0.27, -0.50, BLUED)
    g.turn([(0.0085, -0.50), (0.0085, -0.52), (0.004, -0.52)], 0.056, STEEL)
    # Snail drum out to the left.
    g.box((-0.045, 0.050, -0.20), (0.062, 0.034, 0.036), STEEL)
    g.turn([(0.006, -0.128), (0.040, -0.126), (0.044, -0.118), (0.044, -0.085), (0.040, -0.078), (0.01, -0.076)], 0.034, BLUED, n=14, axis='x', at=-0.215)
    g.box((0.026, 0.060, -0.13), (0.026, 0.008, 0.010), BRIGHT)
    g.guard()
    g.box((0, 0.082, -0.22), (0.016, 0.014, 0.03), STEEL)
    g.sling(-0.30, low=0.02, sag=0.06)
    return g, dict(muzzle=0.52, fore=0.27)


def ovp():
    g = Gun()
    g.stock(-0.20, WALNUT, butt=0.35, deep=-0.030)
    g.turn([(0.012, 0.03), (0.019, 0.02), (0.019, -0.21), (0.015, -0.215)], 0.056, STEEL, n=12)
    g.turn([(0.0215, -0.04), (0.0225, -0.05), (0.0225, -0.10), (0.0215, -0.11)], 0.056, BLUED, n=12)
    g.barrel(-0.53, 0.056, (0.0125, 0.0095), start=-0.20)
    p = [(0, 0.07, -0.165), (0, 0.13, -0.163), (0, 0.19, -0.152), (0, 0.24, -0.135)]
    v, f = [], []
    for i, q in enumerate(p):
        a = 0.09 * i * 1.3
        for x, z in ((-0.009, 0.019), (0.009, 0.019), (0.009, -0.019), (-0.009, -0.019)):
            v.append((x, q[1] + z * np.sin(-a), q[2] + z * np.cos(a)))
    for j in range(3):
        for i in range(4):
            k = (i + 1) % 4
            f.append((j * 4 + i, j * 4 + k, (j + 1) * 4 + k, (j + 1) * 4 + i))
    f += [(3, 2, 1, 0), (12, 13, 14, 15)]
    g.add(v, f, STEEL, METAL, 30)
    g.guard()
    g.pipe([(0, -0.028, -0.115), (0, -0.045, -0.12), (0, -0.047, -0.127)], [0.003, 0.0026, 0.002], BRIGHT, n=5)
    return g, dict(muzzle=0.53, fore=0.27)


def chauchat():
    g = Gun()
    g.loft([(0.33, -0.002, -0.110, 0.018), (0.31, 0.002, -0.112, 0.021), (0.16, 0.018, -0.060, 0.019), (0.09, 0.022, -0.030, 0.016)], DARK)
    g.loft([(0.10, 0.044, -0.012, 0.018), (0.08, 0.062, -0.018, 0.020), (-0.25, 0.062, -0.018, 0.020), (-0.26, 0.055, -0.012, 0.018)], GREY, METAL, power=6)
    g.loft([(0.022, -0.012, -0.095, 0.014), (-0.012, -0.012, -0.090, 0.014)], DARK, WOOD, n=10)
    g.loft([(-0.185, -0.016, -0.100, 0.013), (-0.215, -0.016, -0.096, 0.013)], WALNUT, WOOD, n=10)
    prof = [(0.020, -0.25)]
    for i in range(12):
        z = -0.27 - i * 0.022
        prof += [(0.017, z), (0.0265, z - 0.004), (0.0265, z - 0.008), (0.017, z - 0.012)]
    g.turn(prof + [(0.014, -0.55)], 0.046, STEEL, n=12)
    g.turn([(0.0125, -0.55), (0.011, -0.66), (0.0175, -0.665), (0.0195, -0.72), (0.007, -0.725)], 0.046, BLUED)
    # The open half-moon magazine.
    t = np.linspace(0.12, 2.75, 12)
    outer = [(np.cos(a) * 0.105, np.sin(a) * 0.105) for a in t]
    inner = [(np.cos(a) * 0.052, np.sin(a) * 0.052) for a in t]
    v, f = [], []
    for (a, b), (c, d) in zip(outer, inner):
        for x in (-0.012, 0.012):
            v += [(x, -0.012 - b, -0.115 + a * 0.9), (x, -0.012 - d, -0.115 + c * 0.9)]
    for j in range(11):
        o, q = j * 4, j * 4 + 4
        f += [(o, q, q + 1, o + 1), (o + 2, o + 3, q + 3, q + 2), (o, o + 2, q + 2, q), (o + 1, q + 1, q + 3, o + 3)]
    f += [(0, 1, 3, 2), (44, 46, 47, 45)]
    g.add(v, f, STEEL, METAL, 30)
    g.bipod(-0.56, 0.030, drop=0.24)
    g.box((-0.012, 0.078, -0.23), (0.005, 0.03, 0.012), STEEL)
    g.box((-0.012, 0.078, -0.53), (0.005, 0.03, 0.008), STEEL)
    return g, dict(muzzle=0.725, fore=0.21)


def lewis():
    g = Gun()
    g.loft([(0.34, -0.004, -0.122, 0.0195), (0.32, 0.002, -0.124, 0.0225), (0.18, 0.020, -0.075, 0.021), (0.07, 0.030, -0.040, 0.0195)], WALNUT)
    g.loft([(0.348, -0.004, -0.120, 0.018), (0.336, 0.0, -0.123, 0.0205)], STEEL, METAL)
    g.loft([(0.012, -0.010, -0.098, 0.0145), (-0.024, -0.010, -0.092, 0.0145)], WALNUT, WOOD, n=10)
    g.loft([(0.08, 0.050, -0.018, 0.019), (0.06, 0.062, -0.022, 0.021), (-0.24, 0.062, -0.022, 0.021), (-0.25, 0.058, -0.016, 0.019)], STEEL, METAL, power=5)
    # The great aluminium radiator.
    g.turn([(0.030, -0.24), (0.0425, -0.25), (0.0425, -0.70), (0.039, -0.705), (0.031, -0.715), (0.031, -0.80), (0.022, -0.80), (0.020, -0.79)], 0.046, 0x3b3f41, n=16)
    # 47-round pan with its ribs.
    g.turn([(0.02, 0.070), (0.098, 0.070), (0.104, 0.075), (0.104, 0.098), (0.094, 0.104), (0.032, 0.106), (0.026, 0.114), (0.006, 0.114)], 0.0, BLUED, n=20, axis='y', at=-0.135)
    for i in range(12):
        a = 2 * np.pi * i / 12
        g.box((np.cos(a) * 0.066, 0.1065, -0.135 + np.sin(a) * 0.066), (0.054, 0.004, 0.006), STEEL, rot=(0, -a, 0), bevel=0.001)
    g.guard(y=-0.022)
    g.bipod(-0.60, 0.0, drop=0.28)
    g.box((0, 0.098, -0.69), (0.005, 0.026, 0.012), STEEL)
    return g, dict(muzzle=0.80, fore=0.31)


def maxim(kind):
    g = Gun()
    german = kind == 'mg0815'
    if german:
        g.loft([(0.34, -0.010, -0.128, 0.020), (0.32, -0.004, -0.130, 0.023), (0.20, 0.014, -0.085, 0.022), (0.10, 0.030, -0.050, 0.020)], BEECH)
        g.loft([(0.012, -0.030, -0.110, 0.0145), (-0.022, -0.030, -0.104, 0.0145)], DARK, WOOD, n=10)
        g.guard(y=-0.040)
    else:
        for s in (-1, 1):
            g.pipe([(s * 0.030, 0.03, 0.10), (s * 0.040, 0.02, 0.15), (s * 0.044, -0.05, 0.165)], 0.006, STEEL, n=6)
            g.turn([(0.012, -0.06), (0.0155, -0.03), (0.0155, 0.02), (0.012, 0.04)], 0.0, WALNUT, WOOD, n=8, x=s * 0.042, axis='y', at=0.16)
        g.loft([(0.012, -0.030, -0.100, 0.0135), (-0.018, -0.030, -0.095, 0.0135)], DARK, WOOD, n=10)
    g.loft([(0.11, 0.066, -0.046, 0.029), (0.10, 0.072, -0.050, 0.032), (-0.22, 0.072, -0.050, 0.032), (-0.23, 0.066, -0.046, 0.029)], GREY if german else OLIVE, METAL, power=8)
    c = 0x4a5045 if german else 0x5d634e
    prof = [(0.030, -0.225), (0.046, -0.235)]
    if german:
        prof += [(0.046, -0.80), (0.040, -0.812)]
    else:
        for i in range(15):
            z = -0.25 - i * 0.037
            prof += [(0.0475, z), (0.0505, z - 0.012), (0.0505, z - 0.024), (0.0475, z - 0.036)]
        prof += [(0.040, -0.815)]
    g.turn(prof, 0.024, c, n=16)
    g.turn([(0.017, -0.81), (0.017, -0.835), (0.024, -0.845), (0.030, -0.895), (0.012, -0.90)] if german else [(0.017, -0.81), (0.022, -0.83), (0.024, -0.87), (0.012, -0.875)], 0.020, BLUED, n=12)
    g.turn([(0.012, 0.0), (0.012, 0.014), (0.015, 0.014), (0.015, 0.022)], 0.066, BRASS, n=8, axis='y', at=-0.36)
    # Feed block and a hanging belt.
    g.box((0.0, 0.036, -0.165), (0.108, 0.036, 0.058), BRASS if german else STEEL)
    p = [(0.05, 0.038, -0.165), (0.085, 0.030, -0.165), (0.112, 0.0, -0.165), (0.122, -0.05, -0.163), (0.122, -0.11, -0.160), (0.116, -0.16, -0.158)]
    v, f = [], []
    for q in p:
        for dz in (0.030, -0.030):
            v.append((q[0], q[1], q[2] + dz))
    for j in range(len(p) - 1):
        q = (j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2)
        f += [q, q[::-1]]
    g.add(v, f, CANVAS, CLOTH, 60)
    for j in range(12):
        t = j / 12 * (len(p) - 1)
        i = int(t)
        q = np.array(p[i]) * (1 - t + i) + np.array(p[i + 1]) * (t - i)
        g.turn([(0.0052, -0.128), (0.0052, -0.176), (0.0038, -0.186), (0.0006, -0.206)], q[1], BRASS, n=5, x=q[0] + 0.004)
    g.box((0.044, 0.030, 0.03), (0.024, 0.014, 0.016), STEEL)
    g.pipe([(0.036, 0.030, 0.03), (0.060, 0.040, 0.05), (0.060, 0.062, 0.07)], 0.005, BRIGHT)
    g.bipod(-0.50, -0.020, drop=0.25)
    g.box((0, 0.082, -0.03), (0.018, 0.022, 0.05), STEEL)
    return g, dict(muzzle=0.90 if german else 0.875, fore=0.33, wide=True)


def tgewehr():
    g = Gun()
    g.loft([(0.36, -0.004, -0.132, 0.022), (0.33, 0.004, -0.136, 0.0265), (0.18, 0.020, -0.080, 0.025), (0.07, 0.026, -0.036, 0.022), (-0.02, 0.034, -0.036, 0.024), (-0.10, 0.044, -0.036, 0.029), (-0.36, 0.044, -0.030, 0.029), (-0.62, 0.046, -0.010, 0.022), (-0.63, 0.040, -0.004, 0.018)], BEECH)
    g.loft([(0.012, -0.026, -0.112, 0.0155), (-0.024, -0.026, -0.106, 0.0155)], BEECH, WOOD, n=10)
    g.turn([(0.024, 0.03), (0.024, -0.36), (0.020, -0.38), (0.0135, -1.16), (0.0125, -1.18), (0.007, -1.18), (0.007, -1.16)], 0.056, BLUED, n=12)
    g.turn([(0.013, 0.02), (0.013, 0.09), (0.016, 0.095), (0.016, 0.125), (0.006, 0.135)], 0.058, BRIGHT)
    g.pipe([(0.01, 0.058, 0.05), (0.045, 0.040, 0.055), (0.060, 0.005, 0.06)], 0.006, BRIGHT)
    g.turn([(0.002, -0.013), (0.011, -0.008), (0.0135, 0), (0.011, 0.008), (0.002, 0.013)], -0.004, BRIGHT, n=8, x=0.062, axis='y', at=0.061)
    g.guard(y=-0.034)
    g.box((0, 0.086, -0.42), (0.02, 0.016, 0.08), STEEL)
    g.box((0, 0.078, -1.13), (0.006, 0.018, 0.016), STEEL)
    g.band(-0.58, 0.072, -0.013, 0.023)
    g.bipod(-0.60, -0.012, spread=0.14, drop=0.26)
    return g, dict(muzzle=1.18, fore=0.40)


ARSENAL = dict(lebel=lebel, mosin=mosin, smle=smle, gew98=gew98, berthier=lambda: carbine('berthier'), kar98az=lambda: carbine('kar98az'), trenchgun=trenchgun, mp18=mp18, ovp=ovp, chauchat=chauchat, lewis=lewis, mg0815=lambda: maxim('mg0815'), vickers=lambda: maxim('vickers'), lebelapx=lambda: lebel(True), gew98scope=lambda: gew98(True), tgewehr=tgewehr)


def occlusion(v, n):
    """Hemisphere rays from every vertex: grime and shadow where parts meet."""
    tree = BVHTree.FromPolygons([tuple(p) for p in v], [tuple(range(i, i + 3)) for i in range(0, len(v), 3)])
    rng = np.random.default_rng(4)
    d = rng.normal(size=(28, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    out = np.ones(len(v))
    key = {}
    for i, (p, m) in enumerate(zip(v, n)):
        k = (*np.round(p, 4), *np.round(m, 1))
        if k not in key:
            hit = 0
            for r in d:
                r = r if r @ m > 0 else -r
                h = tree.ray_cast(Vector(p + m * 0.0012), Vector(r), 0.06)
                hit += (1 - h[3] / 0.06) if h[0] is not None else 0
            key[k] = 1 - hit / len(d)
        out[i] = key[k]
    return np.clip(out, 0, 1) ** 1.4


def reduce(v, c, ratio):
    """Distant copy: fewer triangles, colours fetched from the nearest corner."""
    q, inv = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    ob = kit.make('low', q, inv.reshape(-1, 3), False)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = ratio
    m.use_collapse_triangulate = True
    w, f = kit.data(ob)
    bpy.data.objects.remove(ob)
    tri = np.array([t for t in f if len(t) == 3])
    p = w[tri]
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    k = np.linalg.norm(n, axis=1) > 1e-9
    p, n = p[k], n[k]
    vn = np.repeat(n / np.linalg.norm(n, axis=1, keepdims=True), 3, 0)
    mid = p.mean(1)
    centre = v.reshape(-1, 3, 3).mean(1)
    colour = c.reshape(-1, 3, 4).mean(1)
    col = np.array([colour[np.argmin(((centre - m) ** 2).sum(1))] for m in mid])
    return p.reshape(-1, 3), vn, np.repeat(col, 3, 0)


if __name__ == '__main__':
    out = sys.argv[1]
    kit.clear()
    header, blocks, offset = {}, [], 0
    for name, build in ARSENAL.items():
        g, info = build()
        v, n, c = g.finish()
        c[:, :3] *= (0.35 + 0.65 * occlusion(v, n))[:, None]
        entry = dict(info, lods=[])
        for lod in ((v, n, c), reduce(v, c, 0.16)):
            row = np.zeros(len(lod[0]), dtype=[('p', '<i2', 4), ('n', 'i1', 4), ('c', 'u1', 4)])
            row['p'][:, :3] = np.round(lod[0] / 2 * 32767)
            row['n'][:, :3] = np.round(lod[1] * 127)
            row['c'] = np.round(np.clip(lod[2], 0, 1) * 255)
            u, inv = np.unique(row, return_inverse=True)
            ib = inv.astype('<u2').tobytes()
            ib += b'\0' * (-len(ib) % 4)
            vb = u.tobytes()
            entry['lods'].append(dict(vertices=len(u), indices=len(inv), at=offset, index=offset + len(vb)))
            blocks += [vb, ib]
            offset += len(vb) + len(ib)
        header[name] = entry
        print(name, [e['indices'] // 3 for e in entry['lods']], 'length', round(v[:, 2].max() - v[:, 2].min(), 2))
    h = json.dumps(header, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    open(f'{out}/guns.bin', 'wb').write(struct.pack('<I', len(h)) + h + b''.join(blocks))
    print('bytes', offset)
