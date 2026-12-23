"""Small shapes for the cellar's furniture. y up, front towards +z, metres.

A Model collects parts by surface. Surfaces that repeat are mapped in metres,
parts of a downloaded model keep their own picture in the atlas.
"""
import math
import bpy
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree


def rot(axis, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis], float)


def turn(*steps):
    m = np.eye(3)
    for axis, deg in steps:
        m = rot(axis, deg) @ m
    return m


class Model:
    def __init__(self):
        self.parts = []

    def add(self, surf, v, n, uv, f, tint=(1, 1, 1), at=(0, 0, 0), m=None, thin=False, shade=None):
        v, n, uv, f = np.asarray(v, float), np.asarray(n, float), np.asarray(uv, float), np.asarray(f, int).reshape(-1, 3)
        if m is not None:
            v, n = v @ m.T, n @ m.T
        v = v + np.asarray(at, float)
        c = np.ones((len(v), 3)) * np.asarray(tint, float)
        if shade is not None:
            c = c * np.asarray(shade)[:, None]
        self.parts.append(dict(surf=surf, v=v, n=n, uv=uv, f=f, c=c, thin=thin))
        return self.parts[-1]

    # --- primitives
    def box(self, surf, size, at=(0, 0, 0), m=None, bevel=0.006, tint=(1, 1, 1), uv0=None, grain=None, thin=False):
        """Chamfered box, `at` its middle. Shaded as if the edges were round.
        `grain`: axis along which the picture's v runs."""
        w, h, d = (s / 2 for s in size)
        b = min(bevel, w * 0.45, h * 0.45, d * 0.45)
        r = np.random.default_rng(int(abs(hash((round(w, 3), round(h, 3), round(d, 3), round(at[0], 2), round(at[1], 2), round(at[2], 2)))) % 2**31)) if uv0 is None else None
        o = r.random(2) * 3 if uv0 is None else np.asarray(uv0, float)
        half = np.array([w, h, d])
        v, n, uv = [], [], []
        index = {}
        for a in range(3):
            for s in (-1, 1):
                p, q = [k for k in range(3) if k != a]
                # Planks run up their picture, the painted boards across it.
                if grain is not None and (q if surf == 'paint' else p) == grain:
                    p, q = q, p
                for i in (-1, 1):
                    for j in (-1, 1):
                        e = np.zeros(3)
                        e[a], e[p], e[q] = s * half[a], i * (half[p] - b), j * (half[q] - b)
                        index[a, s, *((i, j) if p < q else (j, i))] = len(v)
                        v.append(e)
                        k = np.zeros(3)
                        k[a] = s
                        n.append(k)
                        uv.append((e[p] + o[0], e[q] + o[1]))
        f = []

        def tri(a, b_, c):
            x = np.cross(np.subtract(v[b_], v[a]), np.subtract(v[c], v[a]))
            if x @ (np.add(np.add(v[a], v[b_]), v[c])) < 0:
                b_, c = c, b_
            f.append((a, b_, c))

        for a in range(3):
            for s in (-1, 1):
                k = [index[a, s, i, j] for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                tri(k[0], k[1], k[2])
                tri(k[0], k[2], k[3])
        if b > 1e-5:
            def vert(face, s, corner):
                p, q = [k for k in range(3) if k != face]
                return index[face, s, corner[p], corner[q]]
            for a, b_ in ((0, 1), (0, 2), (1, 2)):
                c = 3 - a - b_
                for sa in (-1, 1):
                    for sb in (-1, 1):
                        k = []
                        for face, sf, sc in ((a, sa, -1), (b_, sb, -1), (b_, sb, 1), (a, sa, 1)):
                            corner = {a: sa, b_: sb, c: sc}
                            k.append(vert(face, sf, corner))
                        tri(k[0], k[1], k[2])
                        tri(k[0], k[2], k[3])
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        tri(*(vert(a, s, {0: sx, 1: sy, 2: sz}) for a, s in ((0, sx), (1, sy), (2, sz))))
        return self.add(surf, v, n, uv, f, tint, at, m, thin)

    def loft(self, surf, rings, tint=(1, 1, 1), closed=True, caps=(False, False), at=(0, 0, 0), m=None, flip=False, uvk=1.0, thin=False, flat=False):
        """Skin over rings (k, n, 3)."""
        r = np.asarray(rings, float)
        k, n, _ = r.shape
        if closed:
            r = np.concatenate([r, r[:, :1]], 1)
        q = r.shape[1]
        around = np.concatenate([np.zeros((k, 1)), np.cumsum(np.linalg.norm(np.diff(r, axis=1), axis=2), 1)], 1)
        around = np.repeat(around.max(0)[None] if closed else around.mean(0)[None], k, 0)
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(r, axis=0), axis=2).max(1))])
        du = np.gradient(r, axis=1)
        if closed:
            du[:, 0] = du[:, -1] = (r[:, 1] - r[:, -2]) / 2
        dv = np.gradient(r, axis=0) if k > 1 else r * 0
        nn = np.cross(du, dv)
        l = np.linalg.norm(nn, axis=2, keepdims=True)
        bad = l[..., 0] < 1e-9
        nn = nn / np.maximum(l, 1e-9)
        if bad.any():
            # Poles take the normal of their neighbours.
            for i in np.unique(np.nonzero(bad)[0]):
                j = i + 1 if i == 0 else i - 1
                g = nn[j].mean(0)
                nn[i][bad[i]] = g / max(1e-9, np.linalg.norm(g))
        if closed:
            c = r[:, :-1].mean(1, keepdims=True)
            if (nn * (r - c)).sum() < 0:
                nn = -nn
        if flip:
            nn = -nn
        v = r.reshape(-1, 3)
        uv = np.stack([around, np.repeat(along[:, None], q, 1)], -1).reshape(-1, 2) * uvk
        f = []
        for j in range(k - 1):
            for i in range(q - 1):
                a = j * q + i
                f += [(a, a + 1, a + q + 1), (a, a + q + 1, a + q)]
        nn = nn.reshape(-1, 3)
        f = self._wind(v, nn, f)
        self.add(surf, v, nn, uv, f, tint, at, m, thin)
        for on, i, s in ((caps[0], 0, 1), (caps[1], k - 1, -1)):
            if on:
                ring = np.asarray(rings[i], float)
                mid = ring.mean(0)
                other = np.asarray(rings[1 if i == 0 else k - 2], float).mean(0)
                a = mid - other
                a /= np.linalg.norm(a) + 1e-9
                e = np.cross(a, [0, 1, 0] if abs(a[1]) < 0.9 else [1, 0, 0])
                e /= np.linalg.norm(e)
                g = np.cross(a, e)
                w = np.concatenate([ring, mid[None]])
                fs = self._wind(w, np.repeat(a[None], len(w), 0), [(x, (x + 1) % n, n) for x in range(n)])
                self.add(surf, w, np.repeat(a[None], len(w), 0), np.stack([(w - mid) @ e, (w - mid) @ g], 1) * uvk, fs, tint, at, m, thin)

    @staticmethod
    def _wind(v, n, f):
        v, n, f = np.asarray(v), np.asarray(n), np.asarray(f, int).reshape(-1, 3)
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        l = np.linalg.norm(g, axis=1)
        f = f[l > 1e-12]
        g = g[l > 1e-12]
        bad = (g * n[f].sum(1)).sum(1) < 0
        f[bad] = f[bad][:, ::-1]
        return f

    def cyl(self, surf, a, b, r0, r1=None, n=12, caps=(True, True), tint=(1, 1, 1), uvk=1.0):
        a, b = np.asarray(a, float), np.asarray(b, float)
        r1 = r0 if r1 is None else r1
        d = (b - a) / np.linalg.norm(b - a)
        e = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0])
        e /= np.linalg.norm(e)
        g = np.cross(d, e)
        t = np.linspace(0, 2 * math.pi, n, endpoint=False)
        c = np.outer(np.cos(t), e) + np.outer(np.sin(t), g)
        self.loft(surf, [a + c * r0, b + c * r1], tint, caps=caps, uvk=uvk)

    def tube(self, surf, points, r, n=7, tint=(1, 1, 1), soft=0, caps=(True, True), uvk=1.0):
        p = np.asarray(points, float)
        for _ in range(soft):
            q = [p[0]]
            for a, b in zip(p, p[1:]):
                q += [a * 0.75 + b * 0.25, a * 0.25 + b * 0.75]
            p = np.array([p[0]] + q[2:-1] + [p[-1]])
        d = np.gradient(p, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        e = np.cross(d[0], [0, 1, 0] if abs(d[0][1]) < 0.9 else [1, 0, 0])
        rings = []
        t = np.linspace(0, 2 * math.pi, n, endpoint=False)
        for q, a in zip(p, d):
            e = e - a * (e @ a)
            e /= np.linalg.norm(e)
            g = np.cross(a, e)
            rings.append(q + (np.outer(np.cos(t), e) + np.outer(np.sin(t), g)) * r)
        self.loft(surf, rings, tint, caps=caps, uvk=uvk)

    def lathe(self, surf, profile, n=16, at=(0, 0, 0), m=None, tint=(1, 1, 1), squash=(1, 1), flip=False, uvk=1.0):
        """[(radius, height)] turned about y. Repeat a point for a sharp edge."""
        t = np.linspace(0, 2 * math.pi, n, endpoint=False)
        runs, run = [], [profile[0]]
        for a, b in zip(profile, profile[1:]):
            if math.dist(a, b) < 1e-9:
                runs.append(run)
                run = [b]
            else:
                run.append(b)
        runs.append(run)
        for run in runs:
            if len(run) > 1:
                rings = [np.stack([np.cos(t) * max(r, 1e-5) * squash[0], np.full(n, h), np.sin(t) * max(r, 1e-5) * squash[1]], 1) for r, h in run]
                self._lathe(surf, rings, run, t, squash, tint, at, m, flip, uvk)

    def _lathe(self, surf, rings, run, t, squash, tint, at, m, flip, uvk):
        k, n = len(rings), len(t)
        r = np.asarray(rings)
        r = np.concatenate([r, r[:, :1]], 1)
        p = np.asarray(run, float)
        d = np.gradient(p, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
        tt = np.append(t, t[0])
        nn = np.stack([np.outer(d[:, 1], np.cos(tt) / squash[0]), np.repeat(-d[:, :1], n + 1, 1), np.outer(d[:, 1], np.sin(tt) / squash[1])], -1)
        nn /= np.linalg.norm(nn, axis=2, keepdims=True) + 1e-9
        if flip:
            nn = -nn
        big = max(p[:, 0].max(), 1e-3)
        u = np.linspace(0, 2 * math.pi * big, n + 1)
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        uv = np.stack([np.repeat(u[None], k, 0), np.repeat(along[:, None], n + 1, 1)], -1).reshape(-1, 2) * uvk
        f = []
        for j in range(k - 1):
            for i in range(n):
                a = j * (n + 1) + i
                f += [(a, a + 1, a + n + 2), (a, a + n + 2, a + n + 1)]
        v, nn = r.reshape(-1, 3), nn.reshape(-1, 3)
        self.add(surf, v, nn, uv, self._wind(v, nn, f), tint, at, m)

    def mesh(self, surf, v, f, uvk=1.0, tint=(1, 1, 1), at=(0, 0, 0), m=None, thin=False, uv=None, project='box'):
        """Any triangles or quads, smooth, mapped from the side they face."""
        v = np.asarray(v, float)
        t = [x for q in f for x in ((q[0], q[1], q[2]),) + (((q[0], q[2], q[3]),) if len(q) == 4 else ())]
        t = np.asarray(t, int)
        g = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        n = np.zeros_like(v)
        for k in range(3):
            np.add.at(n, t[:, k], g)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        if uv is not None:
            return self.add(surf, v, n, uv, t, tint, at, m, thin)
        axis = np.abs(g).argmax(1)
        key = np.stack([t, np.repeat(axis[:, None], 3, 1)], -1).reshape(-1, 2)
        u, back = np.unique(key, axis=0, return_inverse=True)
        p = v[u[:, 0]]
        uv = np.where(u[:, 1:] == 0, p[:, [2, 1]], np.where(u[:, 1:] == 1, p[:, [0, 2]], p[:, [0, 1]]))
        return self.add(surf, p, n[u[:, 0]], uv * uvk, back.reshape(-1, 3), tint, at, m, thin)

    def take(self, other, at=(0, 0, 0), m=None, scale=1.0, tint=None):
        for p in other.parts:
            v, n = p['v'] * scale, p['n']
            if np.ndim(scale):
                n = n / np.asarray(scale)
                n = n / np.linalg.norm(n, axis=1, keepdims=True)
            q = self.add(p['surf'], v, n, p['uv'], p['f'], at=at, m=m, thin=p['thin'])
            q['c'] = p['c'] * (1 if tint is None else np.asarray(tint))
        return self


# --- whole objects -------------------------------------------------------------
def ground(m, floor=True, rays=36, far=0.55, strength=0.85, grime=0.25, seed=1):
    """Darken creases and the parts near the floor, in the vertices."""
    parts = m.parts
    base = np.cumsum([0] + [len(p['v']) for p in parts])
    v = np.concatenate([p['v'] for p in parts])
    f = np.concatenate([p['f'] + b for p, b in zip(parts, base)])
    if floor:
        lo, hi = v.min(0) - 1.5, v.max(0) + 1.5
        y = min(0.0, v[:, 1].min()) - 0.002
        k = len(v)
        v2 = np.concatenate([v, [[lo[0], y, lo[2]], [hi[0], y, lo[2]], [hi[0], y, hi[2]], [lo[0], y, hi[2]]]])
        f2 = np.concatenate([f, [[k, k + 1, k + 2], [k, k + 2, k + 3]]])
    else:
        v2, f2 = v, f
    tree = BVHTree.FromPolygons(v2.tolist(), f2.tolist())
    rng = np.random.default_rng(seed)
    g = rng.normal(size=(rays, 3))
    g /= np.linalg.norm(g, axis=1, keepdims=True)
    for p in parts:
        ao = np.ones(len(p['v']))
        for i, (q, n) in enumerate(zip(p['v'], p['n'])):
            d = g + n * 1.02
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            o = Vector(q + n * 0.004)
            hit = 0.0
            for r in d:
                t = tree.ray_cast(o, Vector(r), far)[3]
                if t is not None:
                    hit += 1 - t / far
            ao[i] = 1 - hit / rays
        k = 1 - strength * (1 - ao) ** 0.9
        y = p['v'][:, 1]
        k *= 1 - grime * np.clip(1 - y / 0.35, 0, 1) if floor else 1
        p['c'] = p['c'] * k[:, None]
    return m


def merged(m):
    """One mesh for every surface."""
    out = {}
    for p in m.parts:
        out.setdefault((p['surf'], p['thin']), []).append(p)
    done = []
    for (surf, thin), ps in out.items():
        b = np.cumsum([0] + [len(p['v']) for p in ps])
        done.append(dict(surf=surf, thin=thin, v=np.concatenate([p['v'] for p in ps]), n=np.concatenate([p['n'] for p in ps]), uv=np.concatenate([p['uv'] for p in ps]), c=np.concatenate([p['c'] for p in ps]), f=np.concatenate([p['f'] + k for p, k in zip(ps, b)])))
    return done


# --- cloth ---------------------------------------------------------------------
def cloth_over(collider, size, start, grid=(30, 40), frames=55, thick=0.012, bend=0.6, seed=0, centre=(0, 0), pins=None, floor=0.0, quality=5, sink=None):
    """Let a sheet fall over things. Returns v, quads, uv in metres (y up)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    up = lambda v: [(p[0], -p[2], p[1]) for p in v]
    for v, f in collider + ([(np.array([[-5, floor, -5], [5, floor, -5], [5, floor, 5], [-5, floor, 5]], float), [(0, 3, 2, 1)])] if floor is not None else []):
        me = bpy.data.meshes.new('c')
        me.from_pydata(up(v), [], [tuple(int(x) for x in q) for q in f])
        me.update()
        o = bpy.data.objects.new('c', me)
        sc.collection.objects.link(o)
        o.modifiers.new('c', 'COLLISION')
        o.collision.thickness_outer = 0.008
        o.collision.cloth_friction = 12
    nx, nz = grid
    rng = np.random.default_rng(seed)
    pts, uv = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            x, z = (i / nx - 0.5) * size[0] + centre[0], (j / nz - 0.5) * size[1] + centre[1]
            y = start + 0.02 * noise.noise(Vector((x * 2.3, z * 2.3, seed)))
            pts.append((x, y, z))
            uv.append((i / nx * size[0], j / nz * size[1]))
    f = [(j * (nx + 1) + i, (j + 1) * (nx + 1) + i, (j + 1) * (nx + 1) + i + 1, j * (nx + 1) + i + 1) for j in range(nz) for i in range(nx)]
    me = bpy.data.meshes.new('s')
    me.from_pydata(up(pts), [], f)
    o = bpy.data.objects.new('s', me)
    sc.collection.objects.link(o)
    mod = o.modifiers.new('s', 'CLOTH')
    s = mod.settings
    s.quality = quality
    s.mass = 0.25
    s.tension_stiffness = s.compression_stiffness = 14
    s.shear_stiffness = 6
    s.bending_stiffness = bend
    s.air_damping = 1.5
    if pins:
        g = o.vertex_groups.new(name='pin')
        g.add([k for k, p in enumerate(pts) if pins(p)], 1.0, 'REPLACE')
        s.vertex_group_mass = 'pin'
        s.pin_stiffness = 1
    c = mod.collision_settings
    c.collision_quality = 3
    c.distance_min = 0.008
    c.use_self_collision = False
    for k in range(1, frames + 1):
        sc.frame_set(k)
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    q = np.empty(len(ev.vertices) * 3)
    ev.vertices.foreach_get('co', q)
    q = q.reshape(-1, 3)
    return np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1), f, np.array(uv)


def solid_cloth(m, surf, v, f, uv, thick=0.008, tint=(1, 1, 1), uvk=1.0, shade=None, **kw):
    """One layer, drawn from both sides."""
    v = np.asarray(v, float)
    t = np.array([x for q in f for x in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))])
    g = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], g)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    if n[:, 1].mean() < 0:
        n = -n
        t = t[:, ::-1]
    m.add(surf, v, n, uv * uvk, t, tint, shade=shade, thin=True, **kw)
