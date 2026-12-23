"""Everything that was written, spilled and worn into the walls of the cellar.

python marks.py <plan.json> <node_modules> <work> <out dir>

  <out>/marks.webp    colour that darkens or lightens the wall under it
                      (128 leaves it as it is) and how much of it there is
  <out>/sheets.webp   paper on the walls
  <work>/marks.pkl    where each of them lies

Letters are drawn stroke by stroke, with a finger or with a nail, because
nobody down there had a typeface. Signs are cut from Besley (OFL).
"""
import json, math, pickle, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

plan, modules, work, out = sys.argv[1:5]
P = json.load(open(plan))
ROOM = {r['id']: r for r in P['rooms']}
SERIF = modules + '/@fontsource/besley/files/besley-latin-%d-normal.woff'
TYPE = '/usr/share/fonts/X11/Type1/c0419bt_.pfb'
rng = np.random.default_rng(1915)
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(v, float) - a) / (b - a), 0, 1))


# --- noise -----------------------------------------------------------------------
def noise(h, w, cell, seed):
    """Smooth blotches between 0 and 1. `cell` in pixels, (down, across) or one number."""
    cy, cx = cell if isinstance(cell, tuple) else (cell, cell)
    r = np.random.default_rng(seed)
    g = r.random((int(h / cy) + 3, int(w / cx) + 3))
    y, x = np.arange(h) / cy, np.arange(w) / cx
    j, i = y.astype(int), x.astype(int)
    t, s = y - j, x - i
    t, s = (t * t * (3 - 2 * t))[:, None], (s * s * (3 - 2 * s))[None]
    a = g[j][:, i] * (1 - s) + g[j][:, i + 1] * s
    b = g[j + 1][:, i] * (1 - s) + g[j + 1][:, i + 1] * s
    return a * (1 - t) + b * t


def fbm(h, w, cell, octaves=4, seed=0, rough=0.55):
    out_, amp, total = 0, 1, 0
    cy, cx = cell if isinstance(cell, tuple) else (cell, cell)
    for o in range(octaves):
        out_ = out_ + amp * noise(h, w, (max(1.01, cy / 2**o), max(1.01, cx / 2**o)), seed * 131 + o)
        total += amp
        amp *= rough
    return out_ / total


# --- one picture on the way -------------------------------------------------------
class Tile:
    """`f` colour factor (0.5 leaves the wall alone), `a` how much of it."""

    def __init__(self, w, h):
        self.w, self.h = int(w), int(h)
        self.f = np.full((self.h, self.w, 3), 0.5)
        self.a = np.zeros((self.h, self.w))

    def lay(self, cover, colour, at=(0, 0)):
        h, w = cover.shape
        x0, y0 = at
        X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(self.w, x0 + w), min(self.h, y0 + h)
        if X1 <= X0 or Y1 <= Y0:
            return self
        c = np.clip(cover[Y0 - y0 : Y1 - y0, X0 - x0 : X1 - x0], 0, 1)
        colour = np.asarray(colour, float)
        if colour.ndim == 3:
            colour = colour[Y0 - y0 : Y1 - y0, X0 - x0 : X1 - x0]
        s = np.s_[Y0:Y1, X0:X1]
        old = self.a[s]
        new = c + old * (1 - c)
        self.f[s] = np.where(new[..., None] > 1e-4, (colour * c[..., None] + self.f[s] * (old * (1 - c))[..., None]) / np.maximum(new, 1e-4)[..., None], self.f[s])
        self.a[s] = new
        return self

    def box(self):
        y, x = np.any(self.a > 0.02, 1).nonzero()[0], np.any(self.a > 0.02, 0).nonzero()[0]
        return max(0, x[0] - 1), max(0, y[0] - 1), min(self.w, x[-1] + 2), min(self.h, y[-1] + 2)

    def image(self):
        x0, y0, x1, y1 = self.box()
        f = np.where(self.a[..., None] > 0.004, self.f, 0.5)
        return np.concatenate([f, self.a[..., None]], -1)[y0:y1, x0:x1]


BLOOD = (0.17, 0.082, 0.066)
TAR = (0.115, 0.09, 0.08)
INK = (0.12, 0.125, 0.15)


# --- strokes ---------------------------------------------------------------------
def spline(points, n=9):
    p = np.asarray(points, float)
    if len(p) < 3:
        return np.linspace(p[0], p[-1], n * 2)
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    run = [0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3) for a, b, c, d in zip(q[:-3], q[1:-2], q[2:-1], q[3:])]
    return np.concatenate(run + [p[-1:]])


def follow(points, h, w, pad):
    """Distance to a line, how far along it, and on which side of it."""
    p = np.asarray(points, float)
    x0, y0 = max(0, int(p[:, 0].min() - pad)), max(0, int(p[:, 1].min() - pad))
    x1, y1 = min(w, int(p[:, 0].max() + pad) + 1), min(h, int(p[:, 1].max() + pad) + 1)
    if x1 <= x0 or y1 <= y0:
        return None
    y, x = np.mgrid[y0:y1, x0:x1].astype(float)
    best, along, side = np.full(x.shape, 1e9), np.zeros(x.shape), np.zeros(x.shape)
    gone = 0
    for a, b in zip(p[:-1], p[1:]):
        v = b - a
        l = math.hypot(*v)
        if l < 1e-6:
            continue
        t = np.clip(((x - a[0]) * v[0] + (y - a[1]) * v[1]) / (l * l), 0, 1)
        dx, dy = x - a[0] - v[0] * t, y - a[1] - v[1] * t
        d = np.hypot(dx, dy)
        m = d < best
        best = np.where(m, d, best)
        along = np.where(m, gone + t * l, along)
        side = np.where(m, np.where(v[0] * dy - v[1] * dx > 0, d, -d), side)
        gone += l
    return x0, y0, best, along, side, max(gone, 1e-6)


def finger(tile, points, r, colour, seed, dry=0.7, wet=0.0):
    """A stroke with a finger dipped in something. It runs out towards the end."""
    got = follow(points, tile.h, tile.w, r * 2.2)
    if got is None:
        return
    x0, y0, d, s, side, total = got
    h, w = d.shape
    lane = np.clip((side / r + 1) * 6, 0, 12.99)
    q = np.random.default_rng(seed)
    grid = q.random((int(total / (r * 2.4)) + 3, 15))
    u = s / (r * 2.4)
    i, j = u.astype(int), lane.astype(int)
    fu, fl = u - i, lane - j
    streak = (grid[i, j] * (1 - fl) + grid[i, j + 1] * fl) * (1 - fu) + (grid[i + 1, j] * (1 - fl) + grid[i + 1, j + 1] * fl) * fu
    edge = fbm(h, w, max(2.0, r * 0.7), 3, seed + 1) - 0.5
    run = s / total
    width = r * (1.04 - 0.22 * run + 0.1 * np.sin(run * 9 + seed))
    body = step(-0.12, 0.16, (width - d) / r + edge * 0.55)
    worn = step(0.0, 0.34, streak + 0.22 * edge + 0.92 - dry * (0.35 + 1.05 * run**1.2))
    rim = np.exp(-(((width - d) / r - 0.16) ** 2) / 0.02)
    tone = np.asarray(colour)[None, None] * (1.12 - 0.34 * rim[..., None] + 0.5 * (streak[..., None] - 0.5) * run[..., None])
    tile.lay(body * worn * 0.96, tone, (x0, y0))
    if wet:
        p = np.asarray(points)
        for _ in range(q.poisson(wet)):
            a = p[q.integers(0, max(1, int(len(p) * 0.7)))]
            drip(tile, a[0] + q.normal(0, r * 0.4), a[1], r * q.uniform(1.6, 9), r * q.uniform(0.12, 0.24), colour, int(q.integers(1 << 30)))


def drip(tile, x, y, l, r, colour, seed):
    q = np.random.default_rng(seed)
    n = max(4, int(l / 6))
    p = np.stack([x + np.cumsum(q.normal(0, r * 0.12, n)), np.linspace(y, y + l, n)], 1)
    got = follow(p, tile.h, tile.w, r * 3 + 2)
    if got is None:
        return
    x0, y0, d, s, side, total = got
    k = s / total
    width = r * (0.62 + 0.25 * np.sin(k * 7 + seed)) * (1 - 0.35 * k) + r * 1.05 * np.exp(-(((k - 0.97) * total) ** 2) / (2 * (r * 1.5) ** 2))
    tile.lay(step(-0.7, 0.7, width - d) * 0.95, np.asarray(colour) * 0.9, (x0, y0))


def nail(tile, points, r, seed, deep=1.0, passes=3):
    """Scratched: bare plaster in the groove, a shadow under its upper lip."""
    q = np.random.default_rng(seed)
    for k in range(passes):
        p = np.asarray(points, float) + q.normal(0, r * 0.7, 2) + q.normal(0, r * 0.22, (len(points), 2))
        if q.random() < 0.6:
            p = p[: max(2, int(len(p) * q.uniform(0.6, 1)))]
        got = follow(p, tile.h, tile.w, r * 4 + 3)
        if got is None:
            continue
        x0, y0, d, s, side, total = got
        run = s / total
        w = r * (0.35 + 0.65 * np.sin(np.clip(run * 1.1 + 0.05, 0, 1) * math.pi) ** 0.5)
        crumb = fbm(*d.shape, max(1.6, r * 1.3), 2, seed + k) - 0.5
        dark = step(-0.8, 0.8, w + 1.0 - np.hypot(d, 0) + crumb * r) * 0.85 * deep
        tile.lay(dark, (0.24, 0.22, 0.2), (x0, y0 - 1))
        tile.lay(step(-0.6, 0.6, w - d + crumb * r * 1.4) * deep, np.array([0.7, 0.68, 0.64])[None, None] * (0.86 + 0.3 * (crumb[..., None] + 0.5)), (x0, y0))


# Letters: unit height, y up. A leading 0 marks a stroke with corners.
R, C = 0, 1
A_ = {
    'A': (0.68, [(R, [(0, 0), (0.34, 1), (0.68, 0)]), (R, [(0.12, 0.34), (0.57, 0.36)])]),
    'B': (0.56, [(R, [(0, 1), (0, 0)]), (C, [(0, 1), (0.36, 0.97), (0.44, 0.77), (0.34, 0.57), (0, 0.53)]), (C, [(0, 0.53), (0.42, 0.5), (0.55, 0.26), (0.42, 0.03), (0, 0)])]),
    'C': (0.6, [(C, [(0.58, 0.84), (0.4, 1), (0.15, 0.9), (0, 0.5), (0.14, 0.09), (0.4, 0), (0.6, 0.15)])]),
    'D': (0.6, [(R, [(0, 1), (0, 0)]), (C, [(0, 1), (0.34, 0.96), (0.58, 0.7), (0.58, 0.3), (0.36, 0.04), (0, 0)])]),
    'E': (0.5, [(R, [(0, 1), (0, 0)]), (R, [(0, 1), (0.5, 0.98)]), (R, [(0, 0.52), (0.4, 0.53)]), (R, [(0, 0), (0.52, 0.02)])]),
    'F': (0.48, [(R, [(0, 1), (0, 0)]), (R, [(0, 1), (0.5, 0.98)]), (R, [(0, 0.52), (0.38, 0.53)])]),
    'G': (0.62, [(C, [(0.58, 0.86), (0.38, 1), (0.14, 0.9), (0, 0.5), (0.14, 0.09), (0.4, 0), (0.6, 0.16), (0.62, 0.42)]), (R, [(0.36, 0.42), (0.64, 0.43)])]),
    'H': (0.56, [(R, [(0, 1), (0, 0)]), (R, [(0.56, 1), (0.56, 0)]), (R, [(0, 0.5), (0.56, 0.52)])]),
    'I': (0.04, [(R, [(0.02, 1), (0.02, 0)])]),
    'J': (0.4, [(C, [(0.38, 1), (0.38, 0.28), (0.26, 0.02), (0.08, 0.02), (0, 0.18)])]),
    'K': (0.56, [(R, [(0, 1), (0, 0)]), (R, [(0.54, 1), (0.02, 0.46)]), (R, [(0.14, 0.56), (0.58, 0)])]),
    'L': (0.48, [(R, [(0, 1), (0, 0), (0.5, 0.02)])]),
    'M': (0.74, [(R, [(0, 0), (0.05, 1)]), (R, [(0.05, 1), (0.37, 0.34), (0.7, 1)]), (R, [(0.7, 1), (0.75, 0)])]),
    'N': (0.58, [(R, [(0, 0), (0, 1)]), (R, [(0, 1), (0.58, 0)]), (R, [(0.58, 0), (0.58, 1)])]),
    'O': (0.64, [(C, [(0.34, 1), (0.1, 0.86), (0, 0.5), (0.1, 0.13), (0.33, 0), (0.55, 0.14), (0.64, 0.5), (0.54, 0.87), (0.3, 1)])]),
    'P': (0.52, [(R, [(0, 1), (0, 0)]), (C, [(0, 1), (0.38, 0.97), (0.5, 0.74), (0.38, 0.5), (0, 0.46)])]),
    'R': (0.56, [(R, [(0, 1), (0, 0)]), (C, [(0, 1), (0.38, 0.97), (0.5, 0.74), (0.38, 0.52), (0, 0.48)]), (R, [(0.2, 0.48), (0.57, 0)])]),
    'S': (0.52, [(C, [(0.5, 0.86), (0.3, 1), (0.06, 0.87), (0.1, 0.62), (0.4, 0.44), (0.5, 0.2), (0.28, 0), (0, 0.13)])]),
    'T': (0.62, [(R, [(0, 1), (0.63, 0.98)]), (R, [(0.31, 1), (0.31, 0)])]),
    'U': (0.58, [(C, [(0, 1), (0, 0.32), (0.1, 0.05), (0.3, 0), (0.48, 0.05), (0.58, 0.32), (0.58, 1)])]),
    'V': (0.62, [(R, [(0, 1), (0.31, 0), (0.63, 1)])]),
    'W': (0.86, [(R, [(0, 1), (0.21, 0), (0.43, 0.7), (0.65, 0), (0.87, 1)])]),
    'X': (0.6, [(R, [(0, 1), (0.6, 0)]), (R, [(0.6, 1), (0, 0)])]),
    'Y': (0.6, [(R, [(0, 1), (0.3, 0.48)]), (R, [(0.61, 1), (0.3, 0.48), (0.28, 0)])]),
    'Z': (0.56, [(R, [(0, 1), (0.55, 1), (0, 0), (0.57, 0.02)])]),
    '1': (0.2, [(R, [(0, 0.8), (0.2, 1), (0.2, 0)])]),
    '9': (0.5, [(C, [(0.48, 0.72), (0.3, 1), (0.06, 0.88), (0.04, 0.62), (0.24, 0.5), (0.46, 0.66), (0.48, 0.74), (0.44, 0.3), (0.24, 0)])]),
    '0': (0.5, [(C, [(0.26, 1), (0.07, 0.86), (0, 0.5), (0.07, 0.13), (0.25, 0), (0.43, 0.14), (0.5, 0.5), (0.43, 0.87), (0.24, 1)])]),
    '2': (0.5, [(C, [(0.02, 0.8), (0.2, 1), (0.43, 0.9), (0.44, 0.64), (0.2, 0.28), (0, 0.02)]), (R, [(0, 0.02), (0.52, 0)])]),
    '3': (0.48, [(C, [(0.02, 0.9), (0.22, 1), (0.43, 0.84), (0.38, 0.6), (0.17, 0.53)]), (C, [(0.17, 0.53), (0.44, 0.43), (0.48, 0.17), (0.25, 0), (0, 0.11)])]),
    '4': (0.52, [(R, [(0.36, 1), (0, 0.32), (0.54, 0.33)]), (R, [(0.38, 0.62), (0.37, 0)])]),
    '5': (0.5, [(R, [(0.46, 1), (0.08, 0.98), (0.05, 0.56)]), (C, [(0.05, 0.56), (0.3, 0.62), (0.5, 0.38), (0.4, 0.08), (0.18, 0), (0, 0.1)])]),
    '6': (0.5, [(C, [(0.42, 0.98), (0.14, 0.74), (0, 0.34), (0.12, 0.04), (0.34, 0.01), (0.48, 0.24), (0.36, 0.5), (0.14, 0.46), (0.03, 0.3)])]),
    '7': (0.5, [(R, [(0, 0.98), (0.5, 1), (0.18, 0)])]),
    '8': (0.5, [(C, [(0.26, 0.54), (0.06, 0.74), (0.22, 1), (0.42, 0.8), (0.25, 0.54), (0.02, 0.26), (0.24, 0), (0.48, 0.24), (0.24, 0.55)])]),
    '.': (0.05, [(R, [(0.02, 0.03), (0.03, 0.0)])]),
    ',': (0.05, [(R, [(0.03, 0.04), (0.0, -0.12)])]),
    "'": (0.05, [(R, [(0.03, 1), (0.02, 0.82)])]),
    ' ': (0.34, []),
    # The men from the penal companies wrote what they knew.
    'И': (0.58, [(R, [(0, 1), (0, 0)]), (R, [(0, 0), (0.58, 1)]), (R, [(0.58, 1), (0.58, 0)])]),
    'Й': (0.58, [(R, [(0, 1), (0, 0)]), (R, [(0, 0), (0.58, 1)]), (R, [(0.58, 1), (0.58, 0)]), (C, [(0.16, 1.24), (0.3, 1.14), (0.44, 1.25)])]),
    'Я': (0.56, [(R, [(0.55, 1), (0.55, 0)]), (C, [(0.55, 1), (0.18, 0.97), (0.06, 0.74), (0.18, 0.52), (0.55, 0.48)]), (R, [(0.36, 0.48), (0, 0)])]),
    'З': (0.5, [(C, [(0, 0.88), (0.24, 1), (0.46, 0.86), (0.4, 0.6), (0.18, 0.52)]), (C, [(0.18, 0.52), (0.46, 0.42), (0.5, 0.16), (0.26, 0), (0, 0.12)])]),
    'Л': (0.62, [(R, [(0, 0), (0.28, 1), (0.6, 1), (0.6, 0)])]),
    'Ь': (0.5, [(R, [(0, 1), (0, 0)]), (C, [(0, 0.55), (0.38, 0.52), (0.5, 0.27), (0.38, 0.03), (0, 0)])]),
    'Ш': (0.8, [(R, [(0, 1), (0, 0), (0.8, 0), (0.8, 1)]), (R, [(0.4, 1), (0.4, 0)])]),
    'У': (0.58, [(R, [(0, 1), (0.3, 0.42)]), (C, [(0.58, 1), (0.34, 0.4), (0.18, 0.04), (0, 0.02)])]),
}
for a, b in ('МM', 'ЕE', 'НH', 'ОO', 'ВB', 'ТT', 'СC', 'АA'):
    A_[a] = A_[b]


def scrawl(text, high, tool, seed, colour=TAR, wide=None, gap=0.24, slope=0.0, lines=1.42, pad=0.55, fat=0.085, dry=0.7, wet=0.0, tired=0.0):
    """A few lines in capitals. `high` is the height of a letter in pixels."""
    q = np.random.default_rng(seed)
    rows = text.split('\n')
    widths = [sum(A_[c][0] + gap for c in r) for r in rows]
    w = int((max(widths) + 2 * pad) * high)
    h = int((len(rows) - 1) * lines * high + (1 + 2 * pad + (1.2 if wet else 0)) * high)
    t = Tile(w, h)
    k = 0
    for j, r in enumerate(rows):
        x = pad + (max(widths) - widths[j]) * q.uniform(0, 0.4)
        base = pad + 1 + j * lines
        for i, c in enumerate(r):
            wide_, strokes = A_[c]
            size = 1 + q.normal(0, 0.05) - tired * 0.3 * i / max(1, len(r))
            lean = q.normal(0, 0.05)
            dy = q.normal(0, 0.035) + slope * x
            for curve, pts in strokes:
                p = np.array(pts, float) + q.normal(0, 0.022, (len(pts), 2))
                p = spline(p) if curve else np.concatenate([np.linspace(a, b, 7, endpoint=False) for a, b in zip(p[:-1], p[1:])] + [p[-1:]])
                p[:, 0] += 0.02 * np.sin(p[:, 1] * 6 + q.uniform(0, 6))
                px = (x + (p[:, 0] + lean * p[:, 1]) * size) * high
                py = (base + dy - p[:, 1] * size) * high
                line = np.stack([px, py], 1)
                k += 1
                if tool == 'finger':
                    finger(t, line, fat * high * q.uniform(0.88, 1.12), colour, seed * 97 + k, min(1.0, dry * q.uniform(0.7, 1.25)), wet)
                else:
                    nail(t, line, fat * high, seed * 97 + k, passes=int(q.integers(2, 5)))
            x += wide_ * size + gap
    return t


# --- signs cut from tin -------------------------------------------------------------
def stencil(text, high, seed, colour=INK, weight=800, arrow=0, worn=0.5):
    f = ImageFont.truetype(SERIF % weight, int(high * 1.42))
    spaced = ' '.join(text) if len(text) > 1 else text
    x, wide = 0, []
    for c in text:
        wide.append((c, x))
        x += f.getlength(c) + high * 0.09
    more = int(high * 1.75) if arrow else 0
    pad = int(high * 0.35)
    w, h = int(x) + 2 * pad + more, int(high * 1.0) + 2 * pad
    im = Image.new('L', (w, h))
    d = ImageDraw.Draw(im)
    left = pad + (more if arrow < 0 else 0)
    top = pad - f.getbbox('H')[1]
    for c, at in wide:
        d.text((left + at, top), c, font=f, fill=255)
        # The tin has to hold together: a bridge through every closed letter.
        if c in 'ABDOPQR04689CGSE':
            a, b = left + at, left + at + f.getlength(c)
            m = (a + b) / 2 + (0 if c in 'O0C8SG' else high * 0.06)
            d.rectangle([m - high * 0.028, 0, m + high * 0.028, h], fill=0)
    if arrow:
        y, a = h / 2, (w - pad - more + high * 0.35 if arrow > 0 else pad)
        b = a + high * 1.25
        s = arrow
        tip, tail = (b, a) if s > 0 else (a, b)
        d.rectangle([min(tail, tip) + (0 if s > 0 else high * 0.4), y - high * 0.075, max(tail, tip) - (high * 0.4 if s > 0 else 0), y + high * 0.075], fill=255)
        d.polygon([(tip, y), (tip - s * high * 0.5, y - high * 0.3), (tip - s * high * 0.5, y + high * 0.3)], fill=255)
    m = np.asarray(im, float) / 255
    n = fbm(h, w, high * 0.16, 4, seed)
    big = fbm(h, w, high * 0.9, 2, seed + 5)
    keep = step(0.3, 0.48, n + (big - 0.5) * 0.7 + 0.2 * (1 - worn))
    # Overspray round the edge of the tin.
    soft = np.asarray(im.filter(ImageFilter.GaussianBlur(high * 0.05)), float) / 255
    t = Tile(w, h)
    t.lay(soft * 0.22, colour)
    t.lay(m * keep * 0.94, np.asarray(colour)[None, None] * (0.9 + 0.5 * (n[..., None] - 0.4)))
    return t


# --- hands and feet -----------------------------------------------------------------
def pads(shapes, px, seed, thirsty=0.35):
    """What a hand or a foot leaves: capsules in units of its length."""
    h, w = px
    y, x = np.mgrid[0:h, 0:w].astype(float)
    m = np.zeros((h, w))
    for (ax, ay), (bx, by), r in shapes:
        vx, vy = bx - ax, by - ay
        l = vx * vx + vy * vy or 1e-9
        t = np.clip(((x - ax) * vx + (y - ay) * vy) / l, 0, 1)
        d = np.hypot(x - ax - vx * t, y - ay - vy * t)
        m = np.maximum(m, step(1.12, 0.82, d / r))
    s = max(w, h)
    grain = fbm(h, w, s * 0.05, 4, seed)
    return m * step(thirsty, thirsty + 0.22, grain + 0.18)


def hand(size, seed, left=False, fingers=(1, 1, 1, 1, 1), spread=1.0, thirsty=0.35):
    q = np.random.default_rng(seed)
    w, h = int(size * 1.3), int(size * 1.35)
    o = np.array([w * 0.5, h * 0.93])
    s = -1 if left else 1
    put = lambda x, y: tuple(o + np.array([s * x, -y]) * size)
    shapes = [(put(-0.13, 0.17), put(-0.15, 0.36), 0.105 * size), (put(0.12, 0.13), put(0.13, 0.4), 0.1 * size), (put(-0.13, 0.47), put(0.14, 0.45), 0.072 * size), (put(-0.02, 0.1), put(0.05, 0.12), 0.07 * size)]
    for k, (bx, by, a, l, r) in enumerate([(-0.155, 0.55, -10, 0.35, 0.045), (-0.045, 0.58, -2, 0.41, 0.047), (0.065, 0.56, 6, 0.37, 0.045), (0.165, 0.49, 16, 0.29, 0.038)]):
        if not fingers[k]:
            continue
        a = math.radians(a * spread + q.normal(0, 3))
        for f0, f1 in ((0.05, 0.33), (0.46, 0.66), (0.8, 0.96)):
            shapes.append((put(bx + math.sin(a) * l * f0, by + math.cos(a) * l * f0), put(bx + math.sin(a) * l * f1, by + math.cos(a) * l * f1), r * size * (1.04 - 0.1 * f1)))
    if fingers[4]:
        a = math.radians(-50 * spread)
        for f0, f1 in ((0.1, 0.46), (0.72, 0.96)):
            shapes.append((put(-0.2 + math.sin(a) * 0.32 * f0, 0.24 + math.cos(a) * 0.32 * f0), put(-0.2 + math.sin(a) * 0.32 * f1, 0.24 + math.cos(a) * 0.32 * f1), 0.05 * size))
    return pads(shapes, (h, w), seed + 3, thirsty)


def foot(size, seed, left=False, thirsty=0.3):
    w, h = int(size * 0.62), int(size * 1.12)
    s = -1 if left else 1
    o = np.array([w * 0.5, h * 0.97])
    put = lambda x, y: tuple(o + np.array([s * x, -y]) * size)
    shapes = [(put(0.0, 0.1), put(0.0, 0.17), 0.095 * size), (put(0.07, 0.24), put(0.09, 0.5), 0.05 * size), (put(-0.07, 0.7), put(0.09, 0.63), 0.085 * size)]
    for x, y, r in ((-0.1, 0.9, 0.05), (-0.02, 0.915, 0.032), (0.05, 0.89, 0.029), (0.105, 0.85, 0.026), (0.15, 0.8, 0.024)):
        shapes.append((put(x, y), put(x, y - 0.02), r * size))
    return pads(shapes, (h, w), seed, thirsty)


def dragged(mask, length, seed, keep=0.988, sideways=0.0):
    """Pull a wet print down the wall."""
    h, w = mask.shape
    q = np.random.default_rng(seed)
    lane = noise(1, w, (1, 2.2), seed)[0]
    k = keep - 0.05 * lane**2
    a = np.zeros((h + length, w))
    a[:h] = mask
    run = np.zeros(w)
    for y in range(h + length):
        run = np.maximum(a[y], run * k)
        a[y] = run
    streak = 0.35 + 0.65 * step(0.2, 0.62, noise(h + length, w, (length * 0.6 + 8, 2.6), seed + 1))
    streak[:h] = np.maximum(streak[:h], mask)
    a = a * streak
    if sideways:
        x = np.arange(w)
        for y in range(h + length):
            a[y] = np.interp(x - sideways * y, x, a[y], 0, 0)
    a[-max(6, length // 5) :] *= np.linspace(1, 0, max(6, length // 5))[:, None]
    return a


# --- what time did ------------------------------------------------------------------
def damp(w, h, seed, runs=0.0):
    y, x = np.mgrid[0:h, 0:w]
    r = np.hypot((x / w - 0.5) * 2.1, (y / h - 0.5 + (0.16 if runs else 0)) * (2.1 if not runs else 1.65))
    g = 0.72 - r + (fbm(h, w, min(w, h) * 0.3, 5, seed) - 0.5) * 1.25
    if runs:
        lane = noise(h, w, (h * 1.2, w * 0.045), seed + 7)
        g = np.maximum(g, (lane - 0.42) * 1.7 - np.abs(x / w - 0.5) * 1.6 - step(0.55, 1.0, y / h) * runs)
    t = Tile(w, h)
    body = step(-0.02, 0.6, g)
    # Every time it dried it left a line.
    faint = 0.35 + 0.65 * fbm(h, w, min(w, h) * 0.16, 2, seed + 9)
    rings = (np.exp(-((g / 0.03) ** 2)) + 0.5 * np.exp(-(((g - 0.15) / 0.024) ** 2)) + 0.3 * np.exp(-(((g - 0.33) / 0.03) ** 2))) * faint
    tone = 0.5 * np.stack([1 - 0.3 * body - 0.13 * rings, 1 - 0.36 * body - 0.18 * rings, 1 - 0.42 * body - 0.24 * rings], -1)
    mould = step(0.56, 0.8, fbm(h, w, 9, 3, seed + 3) * 0.55 + 0.45 * fbm(h, w, min(w, h) * 0.16, 2, seed + 4)) * step(0.1, 0.45, g)
    tone *= (1 - 0.42 * mould)[..., None]
    edge = np.minimum(np.minimum(x, w - 1 - x) / (w * 0.06), np.minimum(y, h - 1 - y) / (h * 0.06))
    t.lay(step(-0.09, 0.0, g) * np.clip(edge, 0, 1), tone)
    return t


def soot(w, h, seed):
    y, x = np.mgrid[0:h, 0:w]
    v = 1 - y / h
    q = (x / w - 0.5) / (0.1 + 0.3 * v**0.8)
    a = np.exp(-(q**2) * 1.3) * step(0.0, 0.12, v) * step(1.0, 0.35, v) * (0.5 + 0.75 * fbm(h, w, w * 0.2, 4, seed))
    t = Tile(w, h)
    return t.lay(np.clip(a, 0, 0.9), (0.09, 0.08, 0.075))


def cracks(w, h, seed, n=2, start=None):
    q = np.random.default_rng(seed)
    t = Tile(w, h)

    def grow(x, y, a, r, l, deep=0):
        p = [(x, y)]
        while l > 0 and -5 < x < w + 5 and -5 < y < h + 5:
            a += q.normal(0, 0.34)
            s = q.uniform(5, 13)
            x, y = x + math.cos(a) * s, y + math.sin(a) * s
            p.append((x, y))
            l -= s
            if deep < 3 and q.random() < 0.085:
                grow(x, y, a + q.choice([-1, 1]) * q.uniform(0.5, 1.1), r * 0.62, l * q.uniform(0.3, 0.7), deep + 1)
        got = follow(p, h, w, 6) if len(p) > 1 else None
        if got:
            x0, y0, d, s, side, total = got
            wide = r * (1.05 - s / total) + 0.28
            t.lay(step(-0.7, 0.7, wide * 1.2 - np.abs(d)) * 0.4, (0.66, 0.64, 0.6), (x0 + 1, y0 + 1))
            t.lay(step(-0.7, 0.7, wide - d) * 0.92, (0.1, 0.085, 0.075), (x0, y0))

    for _ in range(n):
        x, y = start or (q.uniform(0.3, 0.7) * w, q.uniform(0.3, 0.7) * h)
        a = q.uniform(0, 6.28)
        grow(x, y, a, q.uniform(1.3, 2.4), max(w, h) * 0.75)
        grow(x, y, a + math.pi + q.normal(0, 0.4), q.uniform(1.3, 2.4), max(w, h) * 0.75)
    return t


def rust(w, h, seed):
    y, x = np.mgrid[0:h, 0:w]
    q = np.random.default_rng(seed)
    lane = noise(h, w, (h * 0.7, w * 0.05), seed) * 0.7 + noise(h, w, (h * 1.4, w * 0.13), seed + 1) * 0.45
    reach = 0.35 + 0.65 * noise(1, w, (1, w * 0.09), seed + 2)
    v = y / h
    a = step(0.42, 0.75, lane) * step(1.02, 0.2, v / reach) * np.exp(-(((x / w - 0.5) / 0.34) ** 4))
    t = Tile(w, h)
    return t.lay(a * 0.8 * step(0, 0.03, v), np.array([0.3, 0.19, 0.12])[None, None] * (0.8 + 0.5 * lane[..., None]))


def spatter(w, h, seed, origin=(0.1, 0.9), n=260, colour=BLOOD):
    """Thrown from a point outside or inside the picture."""
    q = np.random.default_rng(seed)
    t = Tile(w, h)
    o = np.array([origin[0] * w, origin[1] * h])
    main = q.uniform(-1.25, -0.5)
    for _ in range(n):
        a, d = q.normal(main, 0.34), q.gamma(2.6, 0.17) * max(w, h)
        p = o + d * np.array([math.cos(a), math.sin(a)])
        r = min(q.exponential(2.2) + 0.9, 11) * (1.2 - 0.6 * min(1, d / max(w, h)))
        l = r * q.uniform(1, 4.2)
        e = p + l * np.array([math.cos(a), math.sin(a)])
        got = follow(np.array([p, (p + e) / 2, e]), h, w, r * 2 + 2)
        if got is None:
            continue
        x0, y0, dd, s, side, total = got
        t.lay(step(-0.8, 0.8, r * (1 - 0.72 * s / total) - dd) * 0.95, np.asarray(colour) * q.uniform(0.75, 1.1), (x0, y0))
        if r > 4 and q.random() < 0.55:
            drip(t, p[0], p[1], q.uniform(10, 90), r * 0.35, colour, int(q.integers(1 << 30)))
    return t


def pool(w, h, seed, colour=BLOOD, smear=0):
    y, x = np.mgrid[0:h, 0:w]
    g = 0.62 - np.hypot((x / w - 0.5) * 2, (y / h - 0.5) * 2) + (fbm(h, w, min(w, h) * 0.34, 4, seed) - 0.5) * 0.95
    a = step(-0.02, 0.05, g)
    rim = np.exp(-((g / 0.06) ** 2))
    crack = step(0.47, 0.5, np.abs(fbm(h, w, min(w, h) * 0.09, 2, seed + 2) - 0.5) + 0.47)
    t = Tile(w, h)
    return t.lay(a * (0.72 + 0.24 * rim) * (0.6 + 0.4 * crack), np.asarray(colour)[None, None] * (1.1 - 0.5 * rim[..., None] + 0.3 * (fbm(h, w, 9, 3, seed + 5)[..., None] - 0.5)))


def drag(w, h, seed, colour=BLOOD):
    """Somebody pulled along the floor by the arms: the heels last."""
    y, x = np.mgrid[0:h, 0:w]
    mid = 0.5 + 0.09 * np.sin(y / h * 5 + seed) + 0.05 * np.sin(y / h * 13 + 2 * seed)
    u = x / w - mid
    lane = noise(h, w, (h * 0.5, w * 0.02), seed) * 0.6 + noise(h, w, (h * 0.16, w * 0.012), seed + 1) * 0.4
    broad = np.exp(-((u / 0.17) ** 4)) * step(0.36, 0.68, lane + 0.24 * (1 - y / h))
    heels = sum(np.exp(-(((u - k) / 0.028) ** 2)) for k in (-0.13, 0.12)) * step(0.3, 0.5, noise(h, w, (h * 0.1, w), seed + 3))
    ends = step(0, 0.06, y / h) * step(1, 0.8, y / h)
    t = Tile(w, h)
    return t.lay(np.clip(broad * 0.72 + heels * 0.75, 0, 0.92) * ends, np.asarray(colour)[None, None] * (0.85 + 0.4 * lane[..., None]))


def wave(w, h, seed, tool='finger', r=6, colour=TAR, calm=0.0):
    """What the machine plays, as the men drew it: it rises and falls."""
    q = np.random.default_rng(seed)
    n = int(w / 7)
    x = np.linspace(0, w, n)
    k = x / w
    amp = (0.12 + 0.88 * np.abs(np.sin(k * math.pi * 3)) ** 1.4) * (1 - calm)
    y = h / 2 + h * 0.37 * amp * np.sin(np.cumsum(0.42 + 0.12 * np.sin(k * 9 + seed)) * 7 / 7.4) * np.sin(k * math.pi) ** 0.12 + np.interp(k, np.linspace(0, 1, 9), np.r_[0, q.normal(0, h * 0.03, 7), 0])
    t = Tile(w, h)
    # A finger holds paint for about an arm's length.
    at = 0
    i = 0
    while at < n - 2:
        m = int(q.uniform(22, 46))
        p = np.stack([x, y], 1)[at : at + m + 3]
        if len(p) > 2:
            if tool == 'finger':
                finger(t, p, r * q.uniform(0.85, 1.15), colour, seed * 53 + i, 0.85, 0.25)
            else:
                nail(t, p, r, seed * 53 + i, passes=2)
        at += m
        i += 1
    return t


def tally(w, h, groups, seed, r=1.7, last=5):
    q = np.random.default_rng(seed)
    t = Tile(w, h)
    per = max(1, int(w / 62))
    for g in range(groups):
        x, y = 14 + (g % per) * 60 + q.normal(0, 3), 12 + (g // per) * 58 + q.normal(0, 3)
        for k in range(min(4, last if g == groups - 1 else 4)):
            nail(t, np.linspace((x + k * 9 + q.normal(0, 1.2), y + q.normal(0, 3)), (x + k * 9 + q.normal(0, 2), y + 38 + q.normal(0, 3)), 6), r, seed * 31 + g * 7 + k, passes=2)
        if g < groups - 1 or last == 5:
            nail(t, np.linspace((x - 7, y + 31), (x + 35, y + 7), 7), r, seed * 31 + g * 7 + 5, passes=2)
    return t


def bullet(size, seed):
    q = np.random.default_rng(seed)
    t = Tile(size, size)
    y, x = np.mgrid[0:size, 0:size] - size / 2
    a = np.arctan2(y, x)
    r = np.hypot(x, y) / size
    ragged = (noise(size, size, size * 0.13, seed) - 0.5) * 0.16 + 0.03 * np.sin(a * 5 + seed)
    t.lay(step(0.3, 0.24, r + ragged), np.array([0.6, 0.59, 0.57])[None, None] * (0.86 + 0.24 * noise(size, size, 4, seed + 1)[..., None]))
    t.lay(step(0.12, 0.08, r + ragged * 0.4), (0.05, 0.045, 0.04))
    for k in range(5):
        w = q.uniform(0, 6.28)
        p = np.array([[size / 2 + math.cos(w + q.normal(0, 0.1)) * size * v, size / 2 + math.sin(w + q.normal(0, 0.1)) * size * v] for v in np.linspace(0.16, q.uniform(0.3, 0.47), 5)])
        got = follow(p, size, size, 4)
        if got:
            t.lay(step(-0.6, 0.6, 0.8 - got[2]) * 0.9, (0.12, 0.1, 0.09), got[:2])
    return t


def prints(w, h, seed, steps, size, colour=BLOOD):
    """Bare feet, walking up the picture. They leave less and less."""
    t = Tile(w, h)
    q = np.random.default_rng(seed)
    for k in range(steps):
        m = foot(size, seed + k, k % 2 == 0, 0.24 + 0.36 * k / steps)
        x = w / 2 + (-1 if k % 2 == 0 else 1) * size * 0.34 + q.normal(0, size * 0.05)
        y = h - size * 1.2 - k * (h - size * 1.3) / max(1, steps - 1)
        t.lay(m * (0.9 - 0.55 * k / steps), np.asarray(colour), (int(x - m.shape[1] / 2), int(y)))
    return t


def crowd(w, h, seed, n, size, colour=TAR, up=False, gap=None):
    """Many hands."""
    q = np.random.default_rng(seed)
    t = Tile(w, h)
    for k in range(n):
        m = hand(size * q.uniform(0.9, 1.08), seed * 11 + k, q.random() < 0.5, tuple(q.random(5) > 0.12), q.uniform(0.8, 1.25), q.uniform(0.28, 0.5))
        if q.random() < 0.5:
            m = dragged(m, int(size * q.uniform(0.3, 1.5)), seed * 13 + k, q.uniform(0.975, 0.993))
        a = q.normal(0, 24) + (180 if up and q.random() < 0.4 else 0)
        m = np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).rotate(a, Image.BICUBIC, expand=True), float) / 255
        for _ in range(12):
            x, y = q.uniform(0.02, 0.98) * w - m.shape[1] / 2, q.uniform(0.02, 0.9) * h - m.shape[0] / 2
            if gap is None or not (gap[0] * w < x + m.shape[1] / 2 < gap[1] * w and y + m.shape[0] / 2 > gap[2] * h):
                break
        x, y = np.clip(x, 0, max(0, w - m.shape[1])), np.clip(y, 0, max(0, h - m.shape[0]))
        t.lay(m * q.uniform(0.6, 0.95), np.asarray(colour) * q.uniform(0.85, 1.25), (int(x), int(y)))
    return t


def shade(w, h):
    y, x = np.mgrid[0:h, 0:w]
    e = np.minimum(np.minimum(x, w - 1 - x) / (w * 0.16), np.minimum(y, h - 1 - y) / (h * 0.16))
    t = Tile(w, h)
    return t.lay(step(0, 1, e) * 0.62, (0.14, 0.13, 0.12))


# --- paper ---------------------------------------------------------------------------
def sheet(w, h, seed, tone=(0.80, 0.73, 0.58)):
    """An old sheet: foxed, folded, brown at the edge. Linear 0..1 display values."""
    y, x = np.mgrid[0:h, 0:w]
    n = fbm(h, w, min(w, h) * 0.3, 5, seed)
    e = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / min(w, h)
    c = np.asarray(tone)[None, None] * (0.82 + 0.3 * n[..., None])
    c *= (1 - 0.3 * np.exp(-e / 0.05) * (0.5 + n))[..., None] ** np.array([0.8, 1.0, 1.35])
    spots = step(0.72, 0.84, fbm(h, w, 9, 3, seed + 4))
    c *= (1 - 0.11 * spots)[..., None] ** np.array([0.7, 1, 1.4])
    for k, v in ((0.5, x / w), (0.5, y / h)):
        d = (v - k) * (w if v is x / w else h)
        c *= (1 - 0.16 * np.exp(-((d / 1.6) ** 2)) + 0.07 * np.exp(-(((d - 3) / 2) ** 2)))[..., None]
    # Torn corners and edges.
    ragged = (fbm(h, w, 7, 2, seed + 8) - 0.5) * 0.007 - 0.035 * step(0.76, 0.9, noise(h, w, min(w, h) * 0.11, seed + 12))
    a = step(0.004, 0.012, e + ragged - 0.004)
    q = np.random.default_rng(seed)
    for cx, cy in ((0, 0), (w, 0), (0, h), (w, h)):
        if q.random() < 0.4:
            s = q.uniform(0.03, 0.12) * min(w, h)
            a *= step(s, s + 2.5, np.abs(x - cx) * q.uniform(0.7, 1.4) + np.abs(y - cy) + ragged * 200)
    return Image.fromarray((np.clip(np.concatenate([c, a[..., None]], -1), 0, 1) * 255).astype(np.uint8), 'RGBA')


def print_on(im, draw):
    """Ink soaks in: drawn dark on a mask, then multiplied into the sheet."""
    w, h = im.size
    m = Image.new('L', (w * 2, h * 2), 255)
    draw(ImageDraw.Draw(m), m)
    m = np.asarray(m.resize((w, h), Image.LANCZOS), float) / 255
    p = np.asarray(im, float)
    fade = 0.82 + 0.18 * fbm(h, w, 60, 3, 5)
    k = (1 - (1 - m) * fade)[..., None]
    p[..., :3] *= k ** np.array([0.86, 0.9, 0.94])
    return Image.fromarray(np.clip(p, 0, 255).astype(np.uint8), 'RGBA')


serif = lambda s, k=700: ImageFont.truetype(SERIF % k, int(s))
typed = lambda s: ImageFont.truetype(TYPE, int(s))


def centred(d, x, y, text, font, fill=20):
    d.text((x - font.getlength(text) / 2, y), text, font=font, fill=fill)


def orders():
    im = sheet(400, 540, 31)

    def draw(d, m):
        w, h = m.size
        centred(d, w / 2, 60, 'STANDING ORDERS', serif(58, 800))
        centred(d, w / 2, 138, 'for the lower floor', serif(32, 400))
        d.line([(90, 200), (w - 90, 200)], fill=30, width=4)
        f = typed(35)
        y = 236
        for i, rows in enumerate((('No lamp is to be put out', 'in Ward 9.'), ('Nobody enters the ward', 'alone.'), ('The engine is not to stop.'  , 'Not for any reason.'), ('Doors are shut behind you.', ''), ('What comes to the bed is', 'not to be spoken to.'), ('Volunteers are counted at', 'six, at noon and at ten.'))):
            d.text((74, y), str(i + 1) + '.', font=f, fill=25)
            for r in rows:
                if r:
                    d.text((126, y), r, font=f, fill=25)
                    y += 46
            y += 30
        d.line(np.c_[np.linspace(440, 690, 60), 990 + 24 * np.sin(np.linspace(0, 21, 60)) * np.linspace(1, 0.2, 60)].ravel().tolist(), fill=50, width=5)
        # Somebody has gone over number five with a pencil.
        r = np.random.default_rng(3)
        p = [(70 + 640 * (k % 2) + r.normal(0, 16), 716 + k * 5.4 + r.normal(0, 5)) for k in range(19)]
        d.line(p, fill=70, width=7)

    return print_on(im, draw)


def roll():
    im = sheet(420, 600, 47, (0.78, 0.72, 0.6))

    def draw(d, m):
        w, h = m.size
        r = np.random.default_rng(8)
        centred(d, w / 2, 44, 'VOLUNTEERS', serif(54, 800))
        f = typed(25)
        n = 0
        for c in range(3):
            for k in range(27):
                n += 1
                x, y = 62 + c * 256, 130 + k * 36
                d.text((x, y), f'{n:02d}', font=f, fill=30)
                # Names nobody can read any more.
                l = r.uniform(80, 168)
                q = np.linspace(0, l, int(l / 6))
                d.line(np.c_[x + 46 + q, y + 14 + r.normal(0, 4.2, len(q))].ravel().tolist(), fill=78, width=3)
                if n == 9:
                    d.ellipse([x - 16, y - 12, x + 234, y + 42], outline=18, width=6)
                elif r.random() < 0.9:
                    d.line([(x - 6, y + 15 + r.normal(0, 3)), (x + 60 + l, y + 13 + r.normal(0, 4))], fill=28, width=5)

    return print_on(im, draw)


def tone_strip():
    im = sheet(1000, 230, 71, (0.82, 0.76, 0.62))

    def draw(d, m):
        w, h = m.size
        for x in range(40, w - 30, 50):
            d.line([(x, 30), (x, h - 30)], fill=196, width=2)
        for y in range(40, h - 30, 50):
            d.line([(30, y), (w - 30, y)], fill=196, width=2)
        x = np.linspace(30, w - 30, 2600)
        k = x / w
        a = 0.1 + np.abs(np.sin(k * math.pi * 4)) ** 1.6
        y = h / 2 + 150 * a * np.sin(x * 0.115 + 2.2 * np.sin(k * 19)) * (1 + 0.2 * np.sin(x * 0.7))
        d.line(np.c_[x, y].ravel().tolist(), fill=36, width=4)
        d.text((46, 22), 'No. 31   22.10 to 22.14', font=typed(30), fill=40)
        d.text((w - 420, h - 62), 'it does not repeat', font=typed(30), fill=40)

    return print_on(im, draw)


def chart(seed):
    im = sheet(210, 270, seed, (0.8, 0.75, 0.64))

    def draw(d, m):
        w, h = m.size
        d.text((34, 26), 'BED', font=serif(30, 700), fill=30)
        d.line([(110, 58), (190, 58)], fill=60, width=3)
        for x in range(36, w - 24, 26):
            d.line([(x, 90), (x, h - 60)], fill=190, width=2)
        for y in range(90, h - 50, 26):
            d.line([(36, y), (w - 34, y)], fill=190, width=2)
        # The same curve for every man in the ward.
        k = np.linspace(0, 1, 14)
        y = 300 - 120 * np.abs(np.sin(k * math.pi * 2.5)) ** 0.8
        d.line(np.c_[44 + k * (w - 100), y].ravel().tolist(), fill=34, width=6)
        for a, b in zip(44 + k * (w - 100), y):
            d.ellipse([a - 6, b - 6, a + 6, b + 6], fill=24)
        d.text((36, h - 52), 'day 9', font=typed(28), fill=50)

    return print_on(im, draw)


def snail():
    """The inner ear, from a book, with one place marked."""
    im = sheet(370, 470, 83)

    def draw(d, m):
        w, h = m.size
        centred(d, w / 2, 40, 'FIG. 4.', serif(40, 700))
        c = np.array([w * 0.5, h * 0.5])
        a = np.linspace(0, 2 * math.pi * 2.75, 900)
        r = 250 * np.exp(-a * 0.125)
        out_, in_ = np.c_[np.cos(a) * r, np.sin(a) * r * 0.92] + c, np.c_[np.cos(a) * r * 0.7, np.sin(a) * r * 0.64] + c
        d.line(out_.ravel().tolist(), fill=30, width=7)
        d.line(in_.ravel().tolist(), fill=60, width=3)
        for i in range(0, 900, 7):
            k = i / 900
            p, q = out_[i], in_[i]
            d.line([tuple(p), tuple(p + (q - p) * (0.5 + 0.35 * math.sin(i * 1.3)))], fill=110, width=2)
        d.line([(c[0] + 236, c[1] - 6), (c[0] + 330, c[1] - 160)], fill=40, width=3)
        for k, (s, e) in enumerate((('a', (-300, -230)), ('b', (290, -190)), ('c', (-290, 220)))):
            d.text(tuple(c + e), s, font=serif(38, 400), fill=30)
        d.line([(c[0] - 272, c[1] - 196), (c[0] - 150, c[1] - 120)], fill=60, width=3)
        d.line([(c[0] - 262, c[1] + 232), (c[0] - 40, c[1] + 30)], fill=60, width=3)
        for k in range(3):
            d.arc([c[0] - 58 - k * 5, c[1] - 52 - k * 4, c[0] + 44 + k * 6, c[1] + 50 + k * 3], 0, 350, fill=20, width=6)
        d.text((70, h - 130), 'The seat of balance and of', font=serif(30, 400), fill=40)
        d.text((70, h - 88), 'hearing. It cannot be shut.', font=serif(30, 400), fill=40)

    return print_on(im, draw)


def floor_plan(seed, x0, z0, wide, deep, only, names, title, under, at_title, scribbled=None, k=17.0, more=None):
    """A plan of the place, drawn from the place itself. What `only` leaves out
    is not on the plan."""
    w, h = int(wide * k), int(deep * k)
    im = sheet(w, h, seed, (0.7, 0.67, 0.58))

    def draw(d, m):
        s = k * 2
        at = lambda x, z: ((x - x0) * s, (z - z0) * s)
        rooms = [r for r in P['rooms'] if only(r)]
        for r in rooms + ([P['shaft']] if any(r['id'] == P['shaft']['room'] for r in rooms) else []):
            a, b = at(r['x0'], r['z0']), at(r['x1'], r['z1'])
            t = 0.4 * s
            d.rectangle([a[0] - t, a[1] - t, b[0] + t, b[1] + t], fill=22)
        for r in rooms + ([P['shaft']] if any(r['id'] == P['shaft']['room'] for r in rooms) else []):
            d.rectangle([at(r['x0'], r['z0']), at(r['x1'], r['z1'])], fill=250)
        for room, a0, a1, c0, c1 in P['pillars']:
            if only(ROOM[room]):
                d.rectangle([at(a0, c0), at(a1, c1)], fill=22)
        for v in P['ways']:
            if only(ROOM[v['a']]) and only(ROOM[v['b']]):
                d.rectangle([at(v['x0'] - (0.02 if v['axis'] == 'x' else 0), v['z0'] - (0.02 if v['axis'] == 'z' else 0)), at(v['x1'] + (0.02 if v['axis'] == 'x' else 0), v['z1'] + (0.02 if v['axis'] == 'z' else 0))], fill=250)
        for r in rooms:
            n = names.get(r['id'])
            x, y = at((r['x0'] + r['x1']) / 2, (r['z0'] + r['z1']) / 2)
            if n:
                size = 52
                while serif(size, 800).getlength(n) > (r['x1'] - r['x0']) * s * 0.86:
                    size -= 2
                f = serif(size, 800)
                centred(d, x, y - size * 0.65, n, f, 8)
            if r['id'].startswith('cell'):
                centred(d, x, y - 26, str(int(r['id'][-1]) + 1), serif(36, 400), 50)
        # The way up, crossed like on any plan.
        q = P['shaft']
        if only(ROOM[q['room']]):
            a, b = at(q['x0'], q['z0']), at(q['x1'], q['z1'])
            d.line([a, b], fill=60, width=3)
            d.line([(a[0], b[1]), (b[0], a[1])], fill=60, width=3)
        x, y = at(*at_title)
        centred(d, x, y, title, serif(62, 800), 26)
        centred(d, x, y + 72, under, serif(40, 400), 40)
        a = (x - 7 * s * 0.7 / 1.4, y + 172)
        for i in range(5):
            d.rectangle([a[0] + i * 1.4 * s, a[1], a[0] + (i + 1) * 1.4 * s, a[1] + 12], fill=30 if i % 2 == 0 else 235, outline=30)
        if scribbled:
            # One room has been scribbled out.
            r = np.random.default_rng(77)
            c = ROOM[scribbled]
            pts = []
            for i in range(120):
                t = i / 119
                pts.append(at(c['x0'] + 0.4 + (c['x1'] - c['x0'] - 0.8) * (0.5 + 0.5 * math.sin(i * 2.6 + r.normal(0, 0.3))), c['z0'] + 0.5 + (c['z1'] - c['z0'] - 1) * min(1, max(0, t + r.normal(0, 0.05)))))
            d.line(pts, fill=60, width=9, joint='curve')
        if more:
            more(d, at)

    return print_on(im, draw)


def rates():
    """What the Bureau pays, and for what."""
    im = sheet(400, 520, 113, (0.8, 0.74, 0.6))

    def draw(d, m):
        w, h = m.size
        centred(d, w / 2, 58, 'RATES', serif(62, 800))
        centred(d, w / 2, 140, 'for work on the lower floor', serif(31, 400))
        d.line([(90, 196), (w - 90, 196)], fill=30, width=4)
        f = typed(33)
        y = 232
        for a, b in (('Each one put down', '60'), ('  through the head', '+40'), ('  by hand', '+70'), ('A board nailed up', '10'), ('Every round outlived', '100')):
            d.text((74, y), a, font=f, fill=25)
            q = 74 + f.getlength(a) + 14
            e = w - 74 - f.getlength(b)
            while q < e - 16:
                d.text((q, y), '.', font=f, fill=90)
                q += 20
            d.text((e, y), b, font=f, fill=25)
            y += 58
        y += 26
        for r in ('Tags stay on the body. They', 'are counted afterwards.', '', 'Coins that have gone down', 'are not refunded.'):
            d.text((74, y), r, font=f, fill=25)
            y += 46 if r else 22
        d.line(np.c_[np.linspace(430, 700, 60), 975 + 20 * np.sin(np.linspace(0, 19, 60)) * np.linspace(1, 0.3, 60)].ravel().tolist(), fill=50, width=5)

    return print_on(im, draw)


# --- the pictures and where they go -----------------------------------------------------
MARK, SHEET, placed = {}, {}, []


def wall(room, side, at, y, name, w, h=None, roll=0.0, flip=False, deep=0.14):
    r = ROOM[room]
    if r['skin'] == 'chalk':
        deep = 0.36  # dug walls are never where the plan says
    c, u, n = {
        'n': ((at, y, r['z0']), (1, 0, 0), (0, 0, 1)),
        's': ((at, y, r['z1']), (-1, 0, 0), (0, 0, -1)),
        'w': ((r['x0'], y, at), (0, 0, -1), (1, 0, 0)),
        'e': ((r['x1'], y, at), (0, 0, 1), (-1, 0, 0)),
    }[side]
    put(room, c, u, (0, 1, 0), n, name, w, h, roll, flip, deep)


def ground(room, x, z, turn, name, w, h=None, flip=False):
    a = math.radians(turn)
    put(room, (x, 0, z), (math.cos(a), 0, math.sin(a)), (math.sin(a), 0, -math.cos(a)), (0, 1, 0), name, w, h, 0, flip, 0.05)


def above(room, x, z, turn, name, w, h=None, flip=False):
    r = ROOM[room]
    a = math.radians(turn)
    put(room, (x, r['h'], z), (math.cos(a), 0, math.sin(a)), (-math.sin(a), 0, math.cos(a)), (0, -1, 0), name, w, h, 0, flip, r.get('rise', 0) + 0.3)


def put(room, c, u, v, n, name, w, h, roll, flip, deep):
    t = MARK.get(name) or SHEET.get(name)
    iw, ih = (t.w, t.h) if isinstance(t, Tile) else t.size
    h = h or w * ih / iw
    u, v, n = (np.array(q, float) for q in (u, v, n))
    a = math.radians(roll)
    u, v = u * math.cos(a) + v * math.sin(a), v * math.cos(a) - u * math.sin(a)
    c = np.array(c, float)
    if isinstance(t, Tile):
        # Only the part of the picture that has something on it.
        x0, y0, x1, y1 = t.box()
        c = c + u * w * ((x0 + x1) / 2 / iw - 0.5) * (-1 if flip else 1) + v * h * (0.5 - (y0 + y1) / 2 / ih)
        w, h = w * (x1 - x0) / iw, h * (y1 - y0) / ih
    placed.append(dict(room=room, at=c, u=u, v=v, n=n, w=w, h=h, name=name, flip=flip, deep=deep, sheet=name in SHEET))


def draw_all():
    k = 330  # pixels to a metre for what has to be read
    for n, a in dict(ward9=('WARD 9', 0), lift=('LIFT', 0), records=('RECORDS', 0), stores=('STORES', 0), theatre=('THEATRE', 0), morgue=('MORGUE', 0), boiler=('BOILER ROOM', 0), wash=('WASH HOUSE', 0), toward=('CHAPEL', 1), toleft=('CHAPEL', -1), toward9=('WARD 9', -1), outleft=('LIFT', -1), outright=('LIFT', 1), linen=('BOIL ALL LINEN', 0)).items():
        MARK[n] = stencil(a[0], 0.17 * k, len(MARK) + 3, arrow=a[1], worn=0.45 + 0.4 * rng.random())
    for i in range(1, 12):
        MARK['no%d' % i] = stencil(str(i), 0.15 * k, 60 + i, worn=0.7)
    for i in range(1, 5):
        MARK['cell%d' % i] = stencil(str(i), 0.34 * k, 90 + i, worn=0.6)
    say = lambda n, t, high, seed, **kw: MARK.__setitem__(n, scrawl(t, high * k, kw.pop('tool', 'finger'), seed, **kw))
    say('drains', 'THEY COME UP\nTHROUGH THE DRAINS', 0.24, 3, wet=0.5, fat=0.08, colour=BLOOD)
    say('light', 'KEEP THE LIGHT\nON HER', 0.17, 5, wet=0.25, fat=0.09)
    say('nobody', 'NOBODY IS\nCOMING DOWN', 0.2, 8, wet=0.15, fat=0.085)
    say('engine', 'DO NOT LET\nIT STOP', 0.26, 11, wet=0.3, fat=0.085)
    say('calls', 'IT CALLS\nTHEM', 0.25, 13, wet=0.6, colour=BLOOD, fat=0.085)
    say('head', 'ONE IN THE HEAD.\nDO NOT WASTE TWO.', 0.085, 17, tool='nail', fat=0.03)
    say('up', 'LOOK UP', 0.23, 19, wet=0.35, colour=BLOOD)
    say('close', 'HE STEPS ASIDE.\nLET HIM COME CLOSE.', 0.09, 23, tool='nail', fat=0.03)
    say('dead', 'THEY WERE DEAD\nWHEN WE PUT THEM IN', 0.13, 29, fat=0.09, dry=0.85)
    say('nine', 'WHERE IS NINE', 0.08, 31, tool='nail', fat=0.034)
    say('ilya', 'МЕНЯ ЗОВУТ ИЛЬЯ\nМЕНЯ ЗОВУТ ИЛЬЯ\nМЕНЯ ЗОВУТ\nМЕНЯ ЗОВ', 0.1, 37, tool='nail', fat=0.032, tired=0.4, lines=1.7)
    say('hush', 'ТИШЕ', 0.3, 41, wet=0.4, fat=0.08)
    say('listen', 'СЛУШАЙ', 0.2, 43, fat=0.085, dry=0.9)
    for i in range(3):
        MARK['wave%d' % i] = wave(880, 168, 5 + i, r=4.8)
    MARK['wavelet'] = wave(270, 60, 21, 'nail', 1.4)
    MARK['wavelet2'] = wave(330, 74, 22, 'nail', 1.4)
    MARK['tally81'] = tally(560, 140, 17, 3, last=1)
    MARK['tally'] = tally(250, 200, 10, 9, last=3)
    size = 0.2 * k * 1.15
    for i in range(3):
        m = hand(size, 201 + i, i == 1, (1, 1, 1, 1, 1) if i else (1, 1, 0, 1, 1))
        MARK['hand%d' % i] = Tile(m.shape[1], m.shape[0]).lay(m * 0.92, (BLOOD, TAR, BLOOD)[i])
    for i in range(3):
        m = dragged(hand(size, 211 + i, i == 1), int(size * (2.4 + 1.6 * i)), 221 + i, 0.992)
        MARK['slid%d' % i] = Tile(m.shape[1], m.shape[0]).lay(m * 0.92, (BLOOD, TAR, BLOOD)[i])
    m = dragged(hand(size, 231, False), int(size * 9), 232, 0.9965)
    MARK['trail'] = Tile(m.shape[1], m.shape[0]).lay(m * 0.85, BLOOD)
    MARK['hands'] = crowd(480, 400, 7, 17, size)
    MARK['handsup'] = crowd(400, 400, 8, 11, size, BLOOD, True)
    MARK['handsdoor'] = crowd(430, 330, 9, 13, size, TAR)
    MARK['feet'] = prints(130, 580, 31, 7, 0.25 * 225)
    MARK['wet'] = damp(400, 400, 2)
    MARK['wet2'] = damp(400, 310, 5)
    MARK['seep'] = damp(270, 410, 9, 0.8)
    MARK['soot'] = soot(140, 200, 3)
    for i in range(3):
        MARK['crack%d' % i] = cracks(400, 330, 13 + i, 1 + i % 2)
    MARK['rust'] = rust(130, 300, 4)
    MARK['spray'] = spatter(440, 340, 5)
    MARK['spray2'] = spatter(330, 330, 8, (0.5, 0.55), 170)
    MARK['pool'] = pool(330, 260, 3)
    MARK['pool2'] = pool(230, 200, 6, TAR)
    MARK['drag'] = drag(180, 640, 2)
    for i in range(4):
        MARK['shot%d' % i] = bullet(60, 5 + i)
    MARK['shade'] = shade(64, 64)
    SHEET.update(orders=orders(), rates=rates(), roll=roll(), strip=tone_strip(), snail=snail(), chart=chart(91), chart2=chart(97))


def pinned(room, side, at, y, name, w, roll=0.0):
    im = SHEET[name]
    h = w * im.size[1] / im.size[0]
    wall(room, side, at, y - 0.012, 'shade', w * 1.12, h * 1.12, roll)
    wall(room, side, at, y, name, w, None, roll)


def mill():
    k = 330
    say = lambda n, t, high, seed, **kw: MARK.__setitem__(n, scrawl(t, high * k, kw.pop('tool', 'finger'), seed, **kw))
    tin = lambda n, text, high=0.17, arrow=0, worn=0.6, **kw: MARK.__setitem__(n, stencil(text, high * k, len(MARK) + 3, arrow=arrow, worn=worn, **kw))
    west = lambda r: r['x1'] < 25.5
    SHEET['plan'] = floor_plan(59, -22, -23, 50, 45.5, west, {'lift': 'LIFT', 'office': 'RECORDS', 'stores': 'STORES', 'ward': 'WARD 9', 'theatre': 'THEATRE', 'wash': 'WASH', 'morgue': 'MORGUE', 'boiler': 'BOILER', 'chapel': 'CHAPEL'}, 'THE MILL', 'lower floor', (21.2, 12.1), 'chapel')
    SHEET['plan2'] = floor_plan(63, 21.5, -21.5, 43, 39, lambda r: not west(r), {'press': 'PRESSES', 'pack': 'PACKING', 'boil': 'BOILING', 'siding': 'SIDING', 'pay': 'PAY', 'lab': 'LAB.', 'kiln': 'KILN', 'char': 'CHAR'}, 'SUCRERIE', 'Sainte-Aube, 1888', (31, 12))
    tin('sucrerie', 'SUCRERIE DE SAINTE-AUBE', 0.17, worn=0.75, colour=(0.13, 0.15, 0.2))
    tin('works', 'TO THE WORKS', 0.15, 1)
    tin('mill', 'TO THE MILL', 0.15, -1)
    tin('payoffice', 'PAY OFFICE', 0.17)
    tin('lab', 'LABORATORY', 0.17)
    tin('hands_off', 'STAND CLEAR OF THE BELT', 0.12)
    tin('bones', 'CATTLE BONE ONLY', 0.17)
    say('notall', 'NOT ALL OF IT', 0.17, 131, wet=0.4, colour=BLOOD)
    say('ninety', 'WE TOOK DOWN 81.\nWE HAVE CARRIED UP 93.', 0.12, 133, dry=0.85, fat=0.09)
    say('lime', 'LIME DOES NOT\nHOLD THEM', 0.2, 135, wet=0.3)
    say('ask', 'ASK IT FOR NOTHING.\nIT KEEPS WHAT YOU SAY.', 0.09, 137, tool='nail', fat=0.032)
    say('name', 'DO NOT GIVE IT\nYOUR NAME', 0.1, 139, tool='nail', fat=0.034)
    say('train', 'THE TRAIN CAME.\nNOBODY GOT OFF.', 0.17, 141, wet=0.2)
    say('talk', 'IT LEARNED TO SPEAK\nIN HERE', 0.12, 143, fat=0.085, wet=0.3)
    say('owe', 'WHO COUNTS IT', 0.11, 145, tool='nail', fat=0.034)

    # Lift hall. The plan hangs where the lantern on the desk still lights it.
    pinned('lift', 'w', 12.15, 1.98, 'plan', 1.36, -1.2)
    wall('lift', 's', -2.75, 2.28, 'nobody', 1.72, roll=1.5)
    wall('lift', 's', -1.86, 1.72, 'lift', 0.62)
    wall('lift', 'e', 14.6, 1.5, 'hands', 1.35)
    wall('lift', 'w', 14.8, 2.5, 'seep', 1.5)
    pinned('lift', 'e', 11.95, 1.86, 'orders', 0.46, 1.4)
    pinned('lift', 'e', 11.3, 1.84, 'rates', 0.46, -1.8)
    above('lift', 2.4, 10.6, 20, 'wet', 2.7)
    above('lift', -2.2, 14.6, 200, 'crack0', 2.3)
    wall('lift', 'n', -2.9, 2.0, 'toleft', 1.15)
    wall('lift', 's', 2.75, 2.45, 'handsup', 0.95, flip=True)
    ground('lift', 1.7, 12.7, -25, 'drag', 0.8, 2.8)
    ground('lift', -0.6, 10.9, 10, 'feet', 0.56)
    wall('lift', 'e', 9.9, 1.98, 'wet2', 1.7)
    wall('lift', 'n', 2.9, 1.85, 'crack2', 1.6)

    # South corridor.
    wall('south', 's', -12.35, 1.87, 'drains', 4.1, roll=-1.2)
    wall('south', 'w', 8.35, 1.5, 'slid0', 0.24)
    wall('south', 'n', -4.05, 1.86, 'ward9', 1.02)
    wall('south', 'n', -3.55, 1.5, 'light', 1.5, roll=1.8)
    wall('south', 'n', -7.65, 1.42, 'slid2', 0.24)
    wall('south', 'n', -8.4, 1.1, 'trail', 0.26, roll=-86, flip=True)
    wall('south', 'n', 4.05, 1.86, 'theatre', 1.14)
    wall('south', 's', -7.55, 1.86, 'records', 1.1)
    wall('south', 's', 7.5, 1.86, 'stores', 0.95)
    wall('south', 'e', 5.72, 1.86, 'morgue', 0.0 + 0.5, 0.13)
    wall('south', 'n', 1.2, 1.82, 'toward', 1.15)
    wall('south', 'n', -10.2, 2.0, 'soot', 1.3)
    wall('south', 's', 2.6, 1.7, 'crack1', 1.6)
    wall('south', 's', -3.7, 1.55, 'wavelet', 0.75)
    wall('south', 'n', 10.2, 1.7, 'wet2', 1.9)
    wall('south', 's', 11.6, 1.6, 'handsdoor', 1.2)
    above('south', -10.7, 7, 0, 'wet', 2.9)
    above('south', 5.2, 7, 80, 'wet2', 2.6)
    above('south', -2.4, 6.9, 160, 'crack0', 2.2)
    ground('south', -7.4, 7.0, -80, 'drag', 0.85, 3.4)
    ground('south', -10.9, 6.9, 95, 'drag', 0.8, 3.0, flip=True)
    ground('south', 4.4, 7.4, 100, 'feet', 0.56)
    ground('south', 12.6, 6.5, 40, 'pool', 1.35)
    pinned('south', 'n', 8.2, 1.74, 'orders', 0.5, -2)

    # Records: he fired four times across the table.
    for i, (x, y) in enumerate(((-7.95, 1.52), (-7.42, 1.61), (-6.88, 1.44), (-6.3, 1.58))):
        wall('office', 'n', x, y, 'shot%d' % i, 0.15)
    wall('office', 'n', -5.75, 1.6, 'close', 1.15, roll=-1)
    pinned('office', 'e', 12.2, 1.72, 'roll', 0.44, 1)
    pinned('office', 's', -9.4, 1.86, 'strip', 1.5, -0.8)
    pinned('office', 's', -8.1, 1.5, 'snail', 0.4, 2)
    wall('office', 'w', 14.2, 2.1, 'seep', 1.4)
    above('office', -9.6, 10.6, 50, 'wet2', 2.8)
    ground('office', -7.9, 10.4, 30, 'pool', 1.1)
    wall('office', 'n', -11.6, 1.9, 'crack2', 1.7)
    wall('office', 'e', 14.4, 1.4, 'hand1', 0.21, roll=12)

    # Stores.
    wall('stores', 'n', 11.4, 1.6, 'head', 1.35, roll=1.4)
    wall('stores', 's', 8.1, 1.7, 'tally', 0.75)
    wall('stores', 'w', 12.0, 1.8, 'crack1', 1.7)
    wall('stores', 'e', 14.1, 1.9, 'seep', 1.4)
    above('stores', 8.6, 13.4, 0, 'wet', 2.4)
    ground('stores', 9.1, 12.0, 95, 'drag', 0.7, 2.6)

    # West corridor and the cells.
    for i in range(4):
        z = ROOM['cell%d' % i]['z0'] + 1.6
        wall('west', 'w', z + 0.98, 1.72, 'cell%d' % (i + 1), 0.3)
        above('cell%d' % i, -17.7, z, 90 * i, 'wet2', 2.2)
    wall('west', 'e', 3.55, 1.7, 'wave0', 2.6)
    wall('west', 'e', -5.4, 1.7, 'wave1', 2.9)
    wall('west', 'e', -8.0, 1.72, 'listen', 1.35)
    wall('west', 'w', -5.6, 1.5, 'slid1', 0.24)
    wall('west', 'w', -1.95, 1.45, 'slid2', 0.24)
    above('west', -13.5, -4.2, 10, 'wet', 2.6)
    ground('west', -13.7, 3.4, 184, 'drag', 0.85, 3.4)
    ground('west', -13.2, -1.4, 6, 'feet', 0.56)
    wall('cell0', 'n', -17.9, 1.5, 'tally81', 1.55)
    wall('cell0', 'w', -7.2, 1.45, 'wavelet2', 0.95)
    wall('cell1', 'w', -3.7, 1.5, 'ilya', 1.9)
    wall('cell1', 'n', -17.2, 1.45, 'tally', 0.62)
    wall('cell2', 'w', -0.2, 1.45, 'wave2', 2.7)
    wall('cell2', 's', -17.8, 1.4, 'wave0', 2.9)
    wall('cell2', 'n', -17.7, 1.5, 'wave1', 3.0)
    wall('cell2', 's', -17.5, 1.85, 'wave1', 2.7)
    wall('cell2', 'n', -17.9, 1.0, 'wave2', 2.6)
    ground('cell2', -17.2, -0.3, 0, 'pool2', 1.2)
    wall('cell3', 's', -17.6, 1.4, 'handsup', 1.1)
    wall('cell3', 'n', -18.2, 1.5, 'hands', 1.35)
    above('cell3', -17.4, 3.4, 30, 'handsup', 1.3)
    ground('cell3', -17.0, 3.2, 90, 'feet', 0.52)

    # East corridor.
    wall('east', 'w', -2.6, 1.78, 'up', 1.45, roll=2)
    wall('east', 'e', -6.1, 1.86, 'boiler', 1.62)
    wall('east', 'e', 3.95, 1.86, 'morgue', 1.02)
    wall('east', 'w', 0.0, 1.86, 'theatre', 1.1)
    wall('east', 'w', -7.4, 1.6, 'crack0', 1.6)
    wall('east', 'e', -0.7, 1.7, 'wet2', 1.9)
    above('east', 13.4, 2.6, 40, 'wet2', 2.6)
    ground('east', 13.4, -5.2, 182, 'drag', 0.8, 3.0, flip=True)

    # North corridor: the line leads to the chapel from both ends.
    for i, x in enumerate((-12.3, -9.6, -3.1)):
        wall('north', 'n' if x > -9 else 'n', x, 1.68, 'wave%d' % (i % 3), 2.75)
    for i, x in enumerate((3.0, 6.0, 12.9)):
        wall('north', 'n', x, 1.68, 'wave%d' % ((i + 1) % 3), 2.9, flip=True)
    wall('north', 'n', -1.62, 1.95, 'calls', 0.98, roll=-2)
    wall('north', 'n', 1.62, 1.42, 'handsdoor', 1.05)
    wall('north', 's', 7.1, 1.86, 'wash', 1.5)
    wall('north', 's', -9.55, 1.86, 'ward9', 0.98)
    wall('north', 's', -2.6, 1.75, 'crack1', 1.7)
    above('north', -5.2, -10.9, 0, 'wet', 2.8)
    above('north', 7.6, -10.9, 80, 'crack2', 2.3)
    above('north', 0, -10.9, 0, 'soot', 1.6)
    ground('north', 0.2, -10.7, 2, 'drag', 0.95, 2.9)
    ground('north', -1.1, -10.6, 24, 'feet', 0.56)
    ground('north', 1.4, -10.4, -28, 'feet', 0.54, flip=True)
    ground('north', -10.2, -11.6, 90, 'pool', 1.5)

    # Ward 9.
    beds = [('w', -7.7), ('w', -5.75), ('w', -3.85), ('w', 0.15), ('w', 2.05), ('w', 3.95), ('e', -7.75), ('e', -3.7), ('e', -1.8), ('e', 0.15), ('e', 4.3)]
    for i, (s, z) in enumerate(beds):
        wall('ward', s, z, 1.92, 'no%d' % (i + 1), 0.27)
        if i != 8 and s == 'w' or i in (6, 9):
            pinned('ward', s, z + (0.42 if s == 'w' else -0.42), 1.6, 'chart' if i % 2 else 'chart2', 0.2, (i * 37 % 7) - 3)
    wall('ward', 'e', -1.75, 1.55, 'nine', 0.95, roll=1)
    wall('ward', 'w', -6.75, 1.52, 'wavelet', 0.72)
    wall('ward', 'w', 1.1, 1.54, 'wavelet2', 0.9)
    wall('ward', 'e', -5.0, 1.72, 'wave1', 0.0 + 0.9, 0.2)
    wall('ward', 'n', -4.6, 1.75, 'wave0', 2.9)
    wall('ward', 'n', -1.55, 1.75, 'wave2', 2.9)
    wall('ward', 'n', -10.2, 1.8, 'hush', 1.5, roll=-2)
    wall('ward', 's', -9.6, 2.2, 'tally81', 1.75)
    pinned('ward', 's', -2.5, 1.7, 'roll', 0.44, -1.5)
    pinned('ward', 's', -3.5, 1.72, 'orders', 0.46, 1)
    above('ward', -9.4, -4.9, 40, 'handsup', 1.5)
    above('ward', -10.5, -6.4, 0, 'hands', 1.6)
    wall('ward', 'w', -4.75, 2.9, 'handsup', 1.4)
    above('ward', -3.0, 1.0, 0, 'wet', 3.2)
    above('ward', -8.0, 2.4, 120, 'wet2', 2.8)
    above('ward', -5.6, -7.2, 30, 'crack1', 2.8)
    wall('ward', 's', 0.0, 2.6, 'seep', 1.6)
    wall('ward', 'n', -11.2, 2.7, 'seep', 1.5, flip=True)
    ground('ward', -8.6, -4.2, 20, 'pool', 1.6)
    ground('ward', -6.2, 3.6, 176, 'drag', 0.85, 3.2)
    ground('ward', -2.4, -0.6, 8, 'feet', 0.56)

    # Theatre.
    wall('theatre', 'n', 5.0, 1.4, 'spray', 1.7)
    wall('theatre', 'e', 0.0, 1.5, 'spray2', 1.1)
    ground('theatre', 6.0, 1.7, 15, 'pool', 1.9)
    ground('theatre', 7.6, 2.9, -52, 'feet', 0.56)
    ground('theatre', 8.9, 1.9, 95, 'drag', 0.8, 3.0)
    pinned('theatre', 's', 9.0, 1.72, 'strip', 1.4, 1)
    pinned('theatre', 's', 10.4, 1.7, 'snail', 0.42, -2)
    pinned('theatre', 'w', 1.2, 1.7, 'snail', 0.42, 1)
    wall('theatre', 'w', 2.05, 1.35, 'slid0', 0.24)
    wall('theatre', 'e', 3.7, 1.4, 'hand0', 0.22, roll=-14)
    wall('theatre', 'n', 10.6, 2.9, 'wet2', 2.0)
    above('theatre', 9.6, 3.6, 0, 'wet', 2.8)
    above('theatre', 4.0, 1.4, 70, 'crack0', 2.6)

    # Wash house.
    wall('wash', 'n', 7.4, 2.15, 'linen', 1.95)
    for i, (s, a) in enumerate((('e', -7.9), ('e', -6.2), ('e', -4.5), ('s', 3.2), ('s', 6.4))):
        wall('wash', s, a, 1.0, 'rust', 0.6, flip=bool(i % 2))
    ground('wash', 6.6, -6.9, 90, 'wet2', 2.6)
    ground('wash', 9.5, -6.1, 80, 'pool2', 1.4)
    ground('wash', 8.7, -5.4, -70, 'feet', 0.54)
    wall('wash', 'w', -3.4, 1.35, 'hands', 1.2)
    above('wash', 3.6, -7.6, 0, 'wet', 2.9)
    wall('wash', 'w', -7.4, 2.2, 'seep', 1.5)

    # Morgue.
    wall('morgue', 'n', 18.1, 2.5, 'dead', 2.3, roll=-1)
    wall('morgue', 'w', 1.0, 1.4, 'slid2', 0.24)
    wall('morgue', 'e', 3.2, 1.3, 'spray2', 1.0)
    ground('morgue', 19.3, 3.0, 0, 'wet2', 2.6)
    ground('morgue', 18.4, 2.6, 70, 'pool', 1.4)
    ground('morgue', 21.6, 6.2, 150, 'drag', 0.8, 3.0)
    above('morgue', 19.6, 5.4, 0, 'wet', 3.0)
    wall('morgue', 'e', 7.6, 2.4, 'seep', 1.3)

    # Boiler room.
    wall('boiler', 'w', -7.75, 2.05, 'engine', 2.3, roll=1)
    wall('boiler', 's', 22.8, 3.0, 'soot', 2.6)
    above('boiler', 22.8, -3.2, 0, 'soot', 3.2)
    wall('boiler', 'n', 23.7, 1.3, 'soot', 2.3)
    above('boiler', 18.6, -8, 0, 'soot', 2.6)
    ground('boiler', 18.6, -6.7, 20, 'pool2', 1.9)
    ground('boiler', 21.6, -6.0, 120, 'pool2', 1.5)
    ground('boiler', 17.6, -4.6, 160, 'drag', 0.8, 3.1)
    wall('boiler', 'e', -6.6, 1.5, 'handsdoor', 1.2)

    # Chapel: the line goes round and round it.
    for j, (y, s) in enumerate(((1.62, 2.9), (2.02, 2.8), (1.2, 3.0))):
        for i in range(3):
            z = -19.5 + i * 2.75 + 0.4 * j
            if z + 1.4 < -12.7:
                wall('chapel', 'w', z, y, 'wave%d' % ((i + j) % 3), s, flip=bool((i + j) % 2))
                wall('chapel', 'e', z, y, 'wave%d' % ((i + j + 1) % 3), s, flip=bool((i + j + 1) % 2))
        for i, x in enumerate((-4.3, 4.3)):
            wall('chapel', 's', x, y, 'wave%d' % ((i + 2 * j) % 3), s)
        wall('chapel', 'n', -1.6 + 3.2 * (j % 2), y + 0.5, 'wave%d' % j, s)
    wall('chapel', 's', 2.3, 2.75, 'hush', 1.5, roll=2)
    ground('chapel', 0, -17.4, 0, 'pool', 2.6)
    ground('chapel', -1.8, -15.4, 14, 'feet', 0.56)
    ground('chapel', 1.6, -15.2, -12, 'feet', 0.54, flip=True)
    ground('chapel', 0.1, -14.2, 2, 'drag', 0.95, 3.0)
    wall('chapel', 'e', -18.6, 2.1, 'soot', 1.5)
    above('chapel', 0, -19.0, 0, 'soot', 3.0)

    # The passage under the slope, and the ice cellar beside it.
    wall('morgue', 'e', 1.55, 1.9, 'works', 1.35)
    wall('drain', 'n', 26.9, 1.75, 'wave1', 2.6)
    wall('drain', 'n', 30.2, 1.75, 'wave0', 2.7, flip=True)
    wall('drain', 's', 29.2, 1.5, 'handsdoor', 1.3)
    wall('drain', 's', 32.4, 1.6, 'crack1', 1.6)
    wall('drain', 'n', 33.0, 1.5, 'slid1', 0.24)
    above('drain', 30.4, -7.4, 30, 'wet', 2.8)
    above('drain', 27, -7.6, 100, 'wet2', 2.4)
    ground('drain', 29.6, -7.2, 92, 'drag', 0.9, 3.4)
    ground('drain', 32.6, -7.7, 88, 'feet', 0.56)
    wall('ice', 'n', 29.4, 1.78, 'ninety', 2.7, roll=-0.8)
    wall('ice', 's', 26.8, 1.5, 'wet2', 1.9)
    wall('ice', 's', 32, 1.7, 'tally', 0.8)
    ground('ice', 27.6, 3.6, 88, 'feet', 0.54)
    ground('ice', 30.6, 2.9, 100, 'pool2', 1.4)
    above('ice', 28, 3.3, 0, 'wet', 2.6)

    # Press hall.
    wall('press', 'n', 41.6, 4.55, 'sucrerie', 7.4)
    wall('press', 'w', -9.3, 1.96, 'mill', 1.3)
    wall('press', 'e', -7.0, 1.9, 'crack0', 1.8)
    wall('press', 's', 42.6, 1.95, 'hands_off', 2.0)
    wall('press', 'e', -0.4, 1.5, 'handsup', 1.3)
    wall('press', 'w', -10.9, 2.2, 'seep', 1.6)
    wall('press', 'n', 45.0, 2.4, 'seep', 1.5, flip=True)
    wall('press', 'w', 0.4, 1.35, 'slid2', 0.24)
    pinned('press', 'w', -5.95, 1.75, 'rates', 0.46, 1.6)
    ground('press', 40.4, -8.3, 20, 'pool', 2.0)
    ground('press', 41.2, -2.6, 160, 'drag', 0.95, 3.4)
    ground('press', 38.0, -5.4, 185, 'feet', 0.56)
    ground('press', 44.6, -7.6, 60, 'wet2', 2.8)
    ground('press', 40, 0.2, 100, 'pool2', 1.6)

    # Packing room.
    wall('pack', 'n', 42.2, 1.7, 'hands', 1.35)
    wall('pack', 'e', 7.2, 1.7, 'crack2', 1.8)
    wall('pack', 'w', 5.9, 1.9, 'wet2', 1.9)
    wall('pack', 's', 40.4, 2.2, 'tally81', 1.8)
    pinned('pack', 'n', 38.6, 1.75, 'roll', 0.44, 1.2)
    above('pack', 42, 7.2, 0, 'wet', 2.8)
    above('pack', 37.6, 8.8, 60, 'crack0', 2.3)
    ground('pack', 41.6, 8.6, 110, 'drag', 0.85, 3.2)
    ground('pack', 38.4, 4, 200, 'feet', 0.56)

    # Boiling house.
    wall('boil', 'w', -7.1, 1.62, 'spray2', 1.1)
    wall('boil', 'n', 56.4, 1.9, 'rust', 0.7)
    wall('boil', 'n', 50.6, 2.1, 'soot', 1.8)
    wall('boil', 'e', -3.4, 1.7, 'wave2', 2.7)
    wall('boil', 's', 57.2, 2.2, 'seep', 1.6)
    wall('boil', 's', 52.4, 1.62, 'hush', 1.4, roll=1)
    ground('boil', 52.7, -4.4, 30, 'wet2', 2.8)
    ground('boil', 52.6, -8.6, 10, 'pool2', 1.8)
    ground('boil', 53.4, -2.7, 230, 'drag', 0.85, 3.0)

    # The siding.
    wall('siding', 'n', 57.6, 1.95, 'train', 2.3, roll=-1)
    wall('siding', 's', 51.7, 1.95, 'payoffice', 1.3)
    wall('siding', 's', 57.2, 1.95, 'lab', 1.36)
    wall('siding', 'e', 0.6, 2.4, 'seep', 1.6)
    wall('siding', 'w', 1.6, 1.7, 'crack2', 1.8)
    wall('siding', 'w', 7.9, 1.3, 'name', 1.0, roll=2)
    ground('siding', 53.8, 6.7, 88, 'drag', 0.9, 3.4)
    ground('siding', 58.4, 6.6, 95, 'feet', 0.56)
    ground('siding', 49.0, 1.6, 0, 'wet', 2.6)

    # Pay office and laboratory.
    pinned('pay', 'w', 14.05, 1.72, 'rates', 0.46, -1)
    pinned('pay', 's', 50.8, 1.72, 'plan2', 1.15, 0.8)
    wall('pay', 'n', 50.75, 1.52, 'ask', 1.02, roll=1.5)
    wall('pay', 'e', 10.45, 1.62, 'owe', 1.0, roll=-1.5)
    wall('pay', 's', 49.6, 1.5, 'tally', 0.7)
    above('pay', 52.6, 11.4, 0, 'wet2', 2.4)
    ground('pay', 51, 12.4, 70, 'pool', 1.4)
    pinned('lab', 'n', 60.6, 1.72, 'snail', 0.42, 1.6)
    pinned('lab', 'n', 61.35, 1.78, 'strip', 1.05, -1)
    pinned('lab', 'e', 11.7, 1.72, 'snail', 0.42, -2)
    wall('lab', 'n', 57.8, 2.66, 'wave1', 2.4)
    wall('lab', 's', 60.0, 1.75, 'talk', 2.0, roll=-1)
    ground('lab', 58.8, 12.8, 50, 'pool', 1.6)
    ground('lab', 59.4, 10.4, 10, 'feet', 0.54)
    above('lab', 59, 11.6, 0, 'crack1', 2.4)

    # Lime kiln and char house.
    wall('kiln', 'e', -17.2, 1.7, 'lime', 1.7, roll=1.5)
    wall('kiln', 's', 42.4, 1.7, 'handsdoor', 1.25)
    wall('kiln', 'w', -15.4, 2.2, 'soot', 2.4)
    above('kiln', 42.6, -15.7, 0, 'soot', 3.4)
    above('kiln', 47, -14.4, 60, 'crack0', 2.6)
    ground('kiln', 45.6, -14.6, 95, 'drag', 0.85, 3.2)
    ground('kiln', 41.2, -13.6, 40, 'pool2', 1.7)
    wall('char', 's', 58.8, 1.95, 'bones', 2.05)
    wall('char', 's', 59.2, 1.52, 'notall', 1.75, roll=2)
    wall('char', 'n', 59.6, 1.7, 'wave0', 2.6)
    wall('char', 'w', -17.8, 2.0, 'soot', 1.8)
    above('char', 58.4, -15.2, 0, 'wet', 2.6)
    ground('char', 56.4, -15.0, 85, 'drag', 0.85, 3.3)
    ground('char', 53.4, -15.2, 95, 'feet', 0.56)


def quarry():
    k = 330
    say = lambda n, t, high, seed, **kw: MARK.__setitem__(n, scrawl(t, high * k, kw.pop('tool', 'finger'), seed, **kw))
    tin = lambda n, text, high=0.17, arrow=0, worn=0.6, **kw: MARK.__setitem__(n, stencil(text, high * k, len(MARK) + 3, arrow=arrow, worn=worn, **kw))
    ours = lambda r: r['z0'] >= 0
    theirs = lambda r: r['z1'] < -4

    def unknown(d, at):
        # Nobody measured what lies in between.
        for i in range(9):
            a, b = at(-19 + i * 4.8, -0.9), at(-17 + i * 4.8, -3.4)
            d.line([a, b], fill=120, width=3)
        x, y = at(2, -8.4)
        centred(d, x, y, '?', serif(150, 400), 70)
    SHEET['plan'] = floor_plan(59, -26, -11, 56, 32.5, ours, {'well': 'PUITS', 'gal0': 'GALERIE', 'kitchen': 'CUISINE', 'aid': 'SECOURS', 'bunks': 'ABRI', 'nave': 'CHAPELLE', 'road': 'ROUTE'}, 'CARRIÈRE', 'secteur sud', (22, 13.4), None, 17.0, unknown)
    SHEET['plan2'] = floor_plan(63, -24, -28.6, 52, 28, theirs, {'gal1': 'STOLLEN', 'post': 'KDTR.', 'dorm': 'SCHLAFRAUM', 'gen': 'MASCH.', 'mag': 'MUNITION', 'deep': 'HORCHPOSTEN'}, 'KREIDESTOLLEN', 'Nord, 1916', (20.5, -25.6), 'count')
    tin('abri', 'ABRI 120 HOMMES', 0.17)
    tin('secours', 'POSTE DE SECOURS', 0.13, 1)
    tin('cuisine', 'CUISINE', 0.14, -1)
    tin('feu', 'DÉFENSE DE FUMER', 0.12)
    tin('route', 'ROUTE BARRÉE', 0.17)
    tin('munition', 'MUNITION', 0.19)
    tin('rauchen', 'RAUCHEN VERBOTEN', 0.12)
    tin('feind', 'FEIND HÖRT MIT', 0.17)
    tin('kdtr', 'KOMMANDANTUR', 0.13, -1)
    tin('masch', 'MASCHINENRAUM', 0.12, 1)
    tin('strom', 'NICHT ABSTELLEN', 0.13, colour=(0.42, 0.06, 0.04))
    tin('halt', 'HALT', 0.34)
    say('rope', 'THEY PULLED UP THE ROPE\nBEFORE WE CALLED', 0.13, 151, dry=0.85, fat=0.09)
    say('both', 'WE BUILT THE WALL\nFROM BOTH SIDES', 0.2, 153, wet=0.2)
    say('nogerm', 'THEY ARE NOT GERMANS', 0.24, 155, wet=0.5, colour=BLOOD)
    say('nofran', 'DAS SIND KEINE FRANZOSEN', 0.2, 157, wet=0.35)
    say('ninth', 'WE STOPPED FIGHTING\nON THE NINTH DAY', 0.15, 159, dry=0.85)
    say('knock', 'IF IT KNOCKS\nDO NOT KNOCK BACK', 0.15, 161, wet=0.15)
    say('names', 'YVES\nLE GRAND JULES\nCORENTIN\nMARCEL ET SON FRERE', 0.075, 163, tool='nail', fat=0.034, lines=1.6)
    say('namen', 'KARL  OTTO  WILLI\nDER KLEINE HANS\nUND NOCH EINER', 0.075, 165, tool='nail', fat=0.034, lines=1.6)
    say('faces', '41\n47\n53', 0.12, 167, tool='nail', fat=0.036)
    say('here', 'WE ARE ALL HERE', 0.12, 169, dry=0.8)
    say('sleep', 'DO NOT SLEEP\nFACING THE WALL', 0.14, 171, wet=0.15)
    say('ilcompte', 'IL COMPTE', 0.2, 173, wet=0.3)
    say('erzahlt', 'ER HAT MEINEN NAMEN\nRICHTIG GESCHRIEBEN', 0.055, 175, tool='nail', fat=0.04)
    say('horch', 'HORCH', 0.32, 177, wet=0.4)
    say('outside', 'WE HEARD DIGGING.\nNOT FROM INSIDE.', 0.13, 179, dry=0.85)
    say('sister', 'SHE IS NOT\nFROM THE RED TENT', 0.1, 181, wet=0.2)
    say('spoons', '120 SPOONS\n134 MOUTHS', 0.12, 183, dry=0.85)
    say('push', 'WHO PUSHES', 0.09, 185, tool='nail', fat=0.036)

    # The well.
    pinned('well', 'w', 18.05, 1.7, 'plan', 1.2, -1.4)
    wall('well', 's', -1.0, 1.95, 'rope', 2.0, roll=-1.0)
    wall('well', 'e', 16.85, 2.05, 'secours', 1.15)
    wall('well', 'w', 14.05, 2.2, 'cuisine', 0.8)
    pinned('well', 'e', 18.35, 1.75, 'rates', 0.46, 1.6)
    wall('well', 'w', 13.1, 1.35, 'push', 0.7)
    wall('well', 'n', -2.8, 1.5, 'handsup', 1.0)
    wall('well', 'n', 2.7, 2.6, 'seep', 1.6)
    wall('well', 's', 0.6, 3.4, 'wet2', 2.4)
    ground('well', -0.4, 15.2, 30, 'wet', 2.4)
    ground('well', 0.4, 13.0, 4, 'feet', 0.56)
    # Our gallery.
    wall('gal0', 'n', -6.3, 1.9, 'both', 2.7, roll=1.2)
    wall('gal0', 'n', -11.6, 1.7, 'handsdoor', 1.2)
    wall('gal0', 'n', 3.2, 2.85, 'halt', 0.85)
    wall('gal0', 'w', 2.4, 2.1, 'abri', 1.45)
    wall('gal0', 's', -5.6, 1.75, 'names', 1.3)
    wall('gal0', 's', 3.7, 1.8, 'tally', 0.95)
    wall('gal0', 's', -12.9, 1.8, 'soot', 1.1)
    wall('gal0', 'e', 5.9, 1.95, 'slid1', 0.24)
    wall('gal0', 'w', 9.9, 2.3, 'soot', 1.2)
    wall('gal0', 'e', 0.7, 1.7, 'crack1', 1.4)
    above('gal0', -8, 6.1, 20, 'wet', 2.8)
    above('gal0', 0.4, 7.6, 100, 'crack0', 2.4)
    above('gal0', 0.6, 8.4, 10, 'soot', 1.3)
    ground('gal0', -7.2, 4.4, 5, 'drag', 0.85, 3.3)
    ground('gal0', -1, 9.6, 180, 'feet', 0.56)
    ground('gal0', -7.4, 9.6, 0, 'pool', 1.3)
    ground('gal0', 1.7, 10.3, 60, 'pool2', 0.9)
    # Kitchen, aid post.
    wall('kitchen', 'n', -7.1, 1.75, 'spoons', 1.15)
    wall('kitchen', 'w', 14.6, 2.0, 'soot', 1.9)
    wall('kitchen', 's', -7.9, 2.2, 'feu', 1.2)
    wall('kitchen', 'e', 16.6, 1.6, 'handsup', 0.9)
    above('kitchen', -12.6, 14.3, 0, 'soot', 1.9)
    ground('kitchen', -11.2, 16.9, 60, 'pool', 1.2)
    wall('aid', 'n', 8.4, 1.8, 'sister', 1.35, roll=-1.0)
    wall('aid', 's', 5.2, 1.7, 'spray', 1.3)
    pinned('aid', 'n', 11.4, 1.8, 'chart', 0.42, -1.8)
    pinned('aid', 'n', 11.95, 1.78, 'chart2', 0.42, 1.2)
    wall('aid', 'w', 13.1, 1.6, 'slid0', 0.24)
    ground('aid', 7.4, 15.3, 90, 'pool', 1.5)
    ground('aid', 9.9, 14.9, 80, 'drag', 0.8, 3.0)
    ground('aid', 5.7, 15.4, 100, 'feet', 0.56)
    # Where a hundred and twenty slept.
    wall('bunks', 'e', 8.0, 1.75, 'sleep', 1.7, roll=1.3)
    wall('bunks', 'w', 5.4, 2.0, 'soot', 1.2)
    wall('bunks', 'n', 10, 2.25, 'names', 1.2, flip=False)
    wall('bunks', 's', 12.0, 1.9, 'tally81', 1.9)
    wall('bunks', 's', 7.6, 1.8, 'hands', 1.4)
    wall('bunks', 'n', 16, 1.6, 'handsup', 1.0)
    wall('bunks', 'e', 1.0, 2.35, 'crack2', 1.3)
    above('bunks', 9.6, 7.4, 40, 'wet2', 2.6)
    above('bunks', 16.2, 3.4, 0, 'crack0', 2.2)
    ground('bunks', 16.0, 6.6, 20, 'drag', 0.85, 3.4)
    ground('bunks', 11, 8.2, 90, 'pool', 1.3)
    ground('bunks', 9, 3.4, 80, 'feet', 0.56)
    # The chapel they cut for themselves.
    wall('nave', 's', 23.1, 1.5, 'faces', 0.3)
    wall('nave', 'n', 22.0, 1.7, 'here', 1.6, roll=0.8)
    wall('nave', 'e', 2.9, 1.9, 'handsup', 1.1)
    wall('nave', 'w', 8.6, 1.9, 'hush', 1.0)
    above('nave', 24.6, 5.4, 90, 'soot', 2.6)
    above('nave', 21.8, 7.6, 30, 'wet', 2.4)
    ground('nave', 25.8, 5.5, 90, 'drag', 0.8, 2.8)
    ground('nave', 26, 6.9, 0, 'pool2', 1.0)
    # The cart road.
    wall('road', 'w', 8.7, 1.95, 'route', 1.5)
    wall('road', 's', -16.4, 1.75, 'outside', 1.7, roll=-1.4)
    wall('road', 'e', 10.0, 1.7, 'knock', 1.9)
    wall('road', 's', -22.9, 1.7, 'hands', 1.5)
    wall('road', 'n', -19.8, 1.7, 'crack1', 1.8)
    wall('road', 'e', 2.4, 1.8, 'seep', 1.4)
    above('road', -19.4, 6, 10, 'wet', 3.0)
    above('road', -21, 12.4, 70, 'crack0', 2.4)
    ground('road', -17.3, 14.5, 40, 'pool', 1.3)
    ground('road', -20.6, 5.4, 0, 'drag', 0.85, 3.4)
    ground('road', -18.4, 12.2, 175, 'feet', 0.56)
    # In between. Both sides wrote on it.
    wall('strip', 'n', 9.7, 1.35, 'nogerm', 3.4, roll=-1.0)
    wall('strip', 's', -7.0, 1.4, 'nofran', 3.0, roll=0.8)
    wall('strip', 'n', -14.4, 1.45, 'hands', 1.5)
    wall('strip', 's', 9.6, 1.5, 'handsdoor', 1.5)
    wall('strip', 's', -11.6, 1.3, 'handsup', 1.1)
    wall('strip', 'n', 0.7, 1.55, 'slid2', 0.24)
    wall('strip', 'n', 16.6, 1.5, 'trail', 0.26, roll=-88)
    wall('strip', 's', 18.4, 1.5, 'nine', 1.0)
    wall('strip', 'n', -9.6, 1.3, 'spray2', 1.3)
    above('strip', -4, -2.2, 90, 'wet', 2.6)
    above('strip', 12, -2.2, 60, 'wet2', 2.4)
    for x, a in ((-15.6, 88), (-2, 92), (7.4, 86), (15.2, 94)):
        ground('strip', x, -2.2, a, 'drag', 0.85, 3.4)
    ground('strip', 2.6, -2.0, 92, 'feet', 0.56)
    ground('strip', 10.6, -1.3, 0, 'pool', 1.2)
    ground('strip', -6.6, -3.0, 40, 'pool2', 1.0)
    # Theirs.
    wall('gal1', 's', 0.2, 1.8, 'ninth', 2.1, roll=1.0)
    wall('gal1', 'n', 3.2, 2.2, 'feind', 1.6)
    wall('gal1', 'w', -9.9, 2.0, 'kdtr', 1.15)
    wall('gal1', 'e', -5.4, 2.1, 'masch', 1.15)
    wall('gal1', 'n', -7.4, 1.6, 'hands', 1.5)
    wall('gal1', 's', -10.2, 1.8, 'namen', 1.2)
    wall('gal1', 'e', -15.9, 1.5, 'ilcompte', 0.85)
    pinned('gal1', 'w', -6.0, 1.7, 'orders', 0.46, 1.8)
    above('gal1', -5, -10, 0, 'wet', 2.8)
    above('gal1', 6, -13, 40, 'crack0', 2.4)
    ground('gal1', -2.4, -12.4, 70, 'pool', 1.4)
    ground('gal1', 0.3, -9.6, 5, 'drag', 0.85, 3.4)
    ground('gal1', 6.4, -13.6, 0, 'feet', 0.56)
    pinned('post', 's', -18.3, 1.62, 'plan2', 1.5, 0.8)
    pinned('post', 'w', -8.6 + 1.7, 1.6, 'strip', 0.5, -1.2)
    wall('post', 'n', -17, 1.5, 'spray', 1.2)
    ground('post', -16.2, -8.8, 30, 'pool', 1.3)
    ground('post', -14.6, -9.3, 90, 'drag', 0.8, 2.6)
    wall('dorm', 's', -14.6, 1.6, 'handsup', 1.0)
    pinned('dorm', 'e', -18.9, 1.65, 'roll', 0.46, 1.0)
    wall('dorm', 'w', -14.2, 1.6, 'tally', 0.95)
    ground('dorm', -15.2, -14.4, 70, 'drag', 0.85, 3.0)
    ground('dorm', -17.6, -17.6, 10, 'feet', 0.56)
    wall('gen', 'n', 10.2, 2.1, 'strom', 1.2)
    wall('gen', 's', 9.4, 1.9, 'soot', 1.3)
    wall('gen', 'e', -10.6, 1.6, 'crack2', 1.2)
    above('gen', 12.6, -7.9, 0, 'soot', 2.6)
    ground('gen', 13.8, -9.4, 60, 'pool2', 1.4)
    wall('mag', 'n', 20.4, 2.1, 'munition', 1.1)
    wall('mag', 'w', -6.2, 1.9, 'rauchen', 1.25)
    wall('mag', 's', 22.6 + 0.9, 2.25, 'slid0', 0.22)
    ground('mag', 23.2, -7.6, 40, 'pool', 1.2)
    # Not a mark on the wall in the counting room, but for one, low down.
    wall('count', 'e', -14.9, 0.62, 'erzahlt', 0.62)
    pinned('count', 'n', 10.4, 1.72, 'rates', 0.46, 0.0)
    # The deep gallery.
    wall('deep', 'w', -24.8, 1.8, 'wave0', 2.4)
    wall('deep', 'e', -25.2, 1.9, 'wave1', 2.4)
    wall('deep', 's', -3.6, 1.8, 'horch', 1.5, roll=-1.2)
    wall('deep', 's', 3.7, 1.7, 'handsup', 1.2)
    wall('deep', 'n', 0, 3.1, 'wave2', 2.6)
    wall('deep', 'w', -18.4, 1.6, 'hands', 1.4)
    above('deep', 0, -22, 0, 'wet', 3.0)
    ground('deep', -0.3, -23.8, 4, 'drag', 0.85, 3.4)
    ground('deep', 1.9, -20.6, 60, 'pool', 1.3)
    ground('deep', -1.4, -19.4, 172, 'feet', 0.56)


# --- one sheet each ---------------------------------------------------------------------
def shelves(items, W, pad=4):
    """Every picture as far down in the box as it goes: the lowest gap that is wide enough."""
    line = np.zeros(W, int)
    spots = {}
    for n, (w, h) in sorted(items.items(), key=lambda q: (-q[1][0] * q[1][1] - 40 * max(q[1]), q[0])):
        w, h = w + pad, h + pad
        best = min(range(0, W - w + 1, 2), key=lambda x: (line[x : x + w].max(), x))
        y = int(line[best : best + w].max())
        line[best : best + w] = y + h
        spots[n] = (best, y)
    return spots, int(line.max())


draw_all()
{'mill': mill, 'quarry': quarry}[P['map']]()
used = {q['name'] for q in placed}
W = 2048
sizes = {n: (t.box()[2] - t.box()[0], t.box()[3] - t.box()[1]) for n, t in MARK.items() if n in used}
spots, H = shelves(sizes, W)
H = -(-H // 128) * 128
page = np.zeros((H, W, 4))
page[..., :3] = 0.5
for n, (x, y) in spots.items():
    im = MARK[n].image()
    page[y : y + im.shape[0], x : x + im.shape[1]] = im
rgba = (np.clip(page, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save(out + '/marks.webp', quality=86, alpha_quality=90, method=6, exact=True)
SW = 1408
sspots, SH = shelves({n: t.size for n, t in SHEET.items() if n in used}, SW)
SH = -(-SH // 64) * 64
book = Image.new('RGBA', (SW, SH), (150, 136, 108, 0))
for n, (x, y) in sspots.items():
    book.paste(SHEET[n], (x, y))
book.save(out + '/sheets.webp', quality=84, alpha_quality=80, method=6, exact=True)
for q in placed:
    w, h = SHEET[q['name']].size if q['sheet'] else sizes[q['name']]
    x, y = (sspots if q['sheet'] else spots)[q['name']]
    a, b = (SW, SH) if q['sheet'] else (W, H)
    q['uv'] = (x / a, y / b, w / a, h / b)
pickle.dump(placed, open(work + '/marks.pkl', 'wb'))
print(len(spots), 'marks on', W, 'x', H, len(sspots), 'sheets on', SW, 'x', SH, len(placed), 'placed; not used:', sorted((set(MARK) | set(SHEET)) - used))
