"""Furniture, doors and pipes of the cellar.

python things.py <plan.json> <poly haven models> <work> [only,these,kinds]
  -> <work>/things.pkl  mesh: kind -> parts, place: kind -> spots, tiles
"""
import hashlib, json, math, os, pickle, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector, noise
from shape import Model, cloth_over, ground, merged, rot, solid_cloth, turn
import plant

P = json.load(open(sys.argv[1]))
HAVEN, work = sys.argv[2], sys.argv[3]
only = sys.argv[4].split(',') if len(sys.argv) > 4 else None
TILES = {}  # picture -> size it deserves
PAINT = (1.55, 1.6, 1.5)  # old white paint on iron
DIRTY = (0.8, 0.74, 0.6)
R = lambda *a: np.random.default_rng(int(hashlib.md5(repr(a).encode()).hexdigest()[:8], 16))


# --- borrowed models ---------------------------------------------------------------
_raw = {}


def borrow(name, tris, size=None, keep=None, drop=None, tile=256, tint=(1, 1, 1), up=False):
    """A Poly Haven model, thinned out and fitted into `size` (w, h, d)."""
    key = (name, tris, keep, drop)
    if key not in _raw:
        store = f'{work}/raw/{name}-{tris}-{keep}-{drop}.pkl'
        if os.path.exists(store):
            _raw[key] = pickle.load(open(store, 'rb'))
        else:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=f'{HAVEN}/{name}/{name}.gltf')
            obs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and (not keep or any(k in o.name for k in keep.split('|'))) and not (drop and any(k in o.name for k in drop.split('|')))]
            total = 0
            for o in obs:
                o.data.calc_loop_triangles()
                total += len(o.data.loop_triangles)
            got = []
            for o in obs:
                if tris < total:
                    m = o.modifiers.new('d', 'DECIMATE')
                    m.ratio = tris / total
                ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
                me = ev.to_mesh()
                me.calc_loop_triangles()
                if not len(me.loop_triangles):
                    continue
                uvl = me.uv_layers.active
                v = np.array([(o.matrix_world @ p.co)[:] for p in me.vertices])
                m3 = np.array(o.matrix_world.to_3x3().inverted().transposed())
                li = np.array([t.loops[:] for t in me.loop_triangles]).ravel()
                mats = np.array([t.material_index for t in me.loop_triangles])
                vi = np.array([me.loops[i].vertex_index for i in li])
                uv = np.array([uvl.data[i].uv[:] for i in li])
                nn = np.array([me.corner_normals[i].vector[:] for i in li]) @ m3.T
                for k in np.unique(mats):
                    image = None
                    mat = o.material_slots[int(k)].material
                    if 'flame' in mat.name:
                        continue
                    for q in mat.node_tree.nodes:
                        if q.type == 'BSDF_PRINCIPLED' and q.inputs['Base Color'].links:
                            todo = [q.inputs['Base Color'].links[0].from_node]
                            while todo:
                                t = todo.pop()
                                if t.type == 'TEX_IMAGE':
                                    image = os.path.basename(t.image.filepath)
                                    break
                                todo += [l.from_node for i in t.inputs for l in i.links]
                    sel = np.repeat(mats == k, 3)
                    a = np.concatenate([v[vi[sel]], nn[sel], uv[sel]], 1)
                    a[:, :3] = np.round(a[:, :3], 5)
                    u, back = np.unique(np.round(a, 4), axis=0, return_inverse=True)
                    got.append(dict(image=image, glass='glass' in mat.name, v=u[:, [0, 2, 1]] * [1, 1, -1], n=u[:, [3, 5, 4]] * [1, 1, -1], uv=np.stack([u[:, 6], 1 - u[:, 7]], 1), f=back.reshape(-1, 3)))
            os.makedirs(work + '/raw', exist_ok=True)
            pickle.dump(got, open(store, 'wb'))
            _raw[key] = got
    m = Model()
    lo = np.min([p['v'].min(0) for p in _raw[key]], 0)
    hi = np.max([p['v'].max(0) for p in _raw[key]], 0)
    mid = (lo + hi) / 2
    k = np.ones(3) if size is None else np.array([s / max(1e-6, e) if s else 1 for s, e in zip(size, hi - lo)])
    for p in _raw[key]:
        n = p['n'] / k
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        v = (p['v'] - [mid[0], lo[1], mid[2]]) * k
        if p['image'] is None or p['glass']:
            m.add('glass', v, n, p['uv'], p['f'], (0.05, 0.055, 0.05))
            continue
        TILES[p['image']] = max(TILES.get(p['image'], 0), tile)
        m.add('@' + p['image'], v, n, p['uv'], p['f'], tint)
    return m


def stain(m, colour=(0.32, 0.05, 0.04), amount=0.5, scale=3.0, seed=0, where=None, surf='linen'):
    """Old blood, or worse, in the weave."""
    for p in m.parts:
        if p['surf'] != surf:
            continue
        for i, q in enumerate(p['v']):
            k = noise.noise(Vector((q[0] * scale + seed * 9.7, q[1] * scale * 0.6, q[2] * scale - seed * 3.1))) + 0.4 * noise.noise(Vector((q[0] * scale * 4, q[2] * scale * 4, seed)))
            k = np.clip((k - (0.5 - amount)) * 3.2, 0, 1) * (1 if where is None else where(q))
            p['c'][i] = p['c'][i] * (1 - k) + np.array(colour) * p['c'][i].mean() * k
    return m


def dirty(m, scale=2.2, depth=0.35, seed=0, surf=None):
    for p in m.parts:
        if surf and p['surf'] != surf:
            continue
        for i, q in enumerate(p['v']):
            p['c'][i] *= 1 - depth * (0.5 + 0.5 * noise.noise(Vector((q[0] * scale + seed, q[1] * scale, q[2] * scale + seed * 2))))
    return m


# --- soft things ----------------------------------------------------------------------
def pad(m, size, at, surf='linen', tint=DIRTY, sag=0.02, seed=0, puff=0.35, n=(9, 15)):
    """A mattress or a pillow: a box blown up a little and slept on."""
    w, h, d = size
    nx, nz = n
    top, f = [], []
    for side in (1, -1):
        base = len(top)
        for j in range(nz + 1):
            for i in range(nx + 1):
                a, b = i / nx * 2 - 1, j / nz * 2 - 1
                edge = (1 - abs(a) ** 5) * (1 - abs(b) ** 7)
                y = side * h / 2 * (puff + (1 - puff) * max(0, edge) ** 0.45)
                if side > 0:
                    y -= sag * math.exp(-(a * 1.6) ** 2 - (b * 0.8) ** 2) + 0.012 * noise.noise(Vector((a * 3 + seed, b * 5, seed)))
                k = 1 - 0.02 * (1 - puff)
                top.append((a * w / 2 * k, y, b * d / 2 * k))
        for j in range(nz):
            for i in range(nx):
                q = base + j * (nx + 1) + i
                f.append((q, q + nx + 1, q + nx + 2, q + 1) if side > 0 else (q, q + 1, q + nx + 2, q + nx + 1))
    k = (nx + 1) * (nz + 1)
    ring = [i for i in range(nx + 1)] + [j * (nx + 1) + nx for j in range(1, nz + 1)] + [nz * (nx + 1) + i for i in range(nx - 1, -1, -1)] + [j * (nx + 1) for j in range(nz - 1, 0, -1)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        f.append((a, b, b + k, a + k))
    m.mesh(surf, top, f, at=at, tint=tint)


def corpse(y=0.0, z=0.0, tall=1.7):
    """Something to put under a sheet."""
    m = Model()
    ball = lambda p, r, k=(1, 1, 1): m.lathe('x', [(r * math.sin(t), -r * math.cos(t)) for t in np.linspace(0, math.pi, 9)], 12, at=p, m=np.diag(k).astype(float))
    head = z - tall / 2 + 0.12
    ball((0, y + 0.13, head), 0.115, (0.85, 1, 1.15))
    ball((0, y + 0.235, head + 0.02), 0.03)
    ball((0, y + 0.14, head + 0.45), 0.2, (1.05, 0.7, 1.35))
    ball((0, y + 0.12, head + 0.8), 0.17, (1.05, 0.72, 1.2))
    for s in (-1, 1):
        m.cyl('x', (s * 0.24, y + 0.1, head + 0.28), (s * 0.27, y + 0.07, head + 0.85), 0.05, 0.035, 8)
        ball((s * 0.23, y + 0.12, head + 0.27), 0.075)
        m.cyl('x', (s * 0.1, y + 0.1, head + 0.85), (s * 0.12, y + 0.09, head + 1.28), 0.075, 0.055, 8)
        m.cyl('x', (s * 0.12, y + 0.09, head + 1.28), (s * 0.13, y + 0.07, head + 1.62), 0.055, 0.04, 8)
        m.cyl('x', (s * 0.13, y + 0.05, head + 1.62), (s * 0.17, y + 0.25, head + 1.68), 0.045, 0.035, 8)
    return m


solidify = lambda m: [(p['v'], [tuple(t) for t in p['f']]) for p in m.parts]


def shroud(m, under, size, start, seed, tint=DIRTY, centre=(0, 0), grid=(26, 38), blood=0.35, floor=0.0, frames=60, bend=0.4):
    v, f, uv = cloth_over(solidify(under), size, start, grid, frames, seed=seed, centre=centre, floor=floor, bend=bend)
    n = len(m.parts)
    solid_cloth(m, 'linen', v, f, uv, 0.006, tint)
    s = Model()
    s.parts = m.parts[n:]
    if blood:
        stain(s, amount=blood, seed=seed, scale=3.2)
    dirty(s, seed=seed)


# --- beds and tables on wheels ------------------------------------------------------------
def bed(sheet=0):
    m = Model()
    t = PAINT
    for z, h in ((-0.99, 1.08), (0.99, 0.8)):
        r = 0.09
        arch = [(-0.47, 0.0, z), (-0.47, h - r, z), (-0.47 + r * 0.3, h - r * 0.3, z), (-0.47 + r, h, z), (0.47 - r, h, z), (0.47 - r * 0.3, h - r * 0.3, z), (0.47, h - r, z), (0.47, 0, z)]
        m.tube('iron', arch, 0.017, 7, t)
        m.cyl('iron', (-0.47, 0.36, z), (0.47, 0.36, z), 0.012, n=6, tint=t)
        m.cyl('iron', (-0.47, h - 0.17, z), (0.47, h - 0.17, z), 0.009, n=6, tint=t)
        for x in np.linspace(-0.47, 0.47, 7)[1:-1]:
            m.cyl('iron', (x, 0.36, z), (x, h - 0.17, z), 0.007, n=5, tint=t, caps=(False, False))
        for x in (-0.47, 0.47):
            m.lathe('iron', [(0.0, 0.032), (0.018, 0.026), (0.024, 0.01), (0.016, -0.004), (0.017, -0.01)], 8, at=(x, h - r + 0.0, z), tint=t)
    for x in (-0.46, 0.46):
        m.box('iron', (0.028, 0.045, 1.98), (x, 0.36, 0), tint=t, bevel=0.004)
    for z in np.linspace(-0.8, 0.8, 7):
        m.box('iron', (0.92, 0.006, 0.03), (0, 0.375, z), tint=(0.8, 0.8, 0.8), bevel=0)
    pad(m, (0.9, 0.17, 1.9), (0, 0.475, 0), sag=0.045, seed=sheet, tint=(0.62, 0.56, 0.44))
    pad(m, (0.62, 0.13, 0.36), (0.02 * sheet, 0.6, -0.72), sag=0.035, seed=sheet + 5, puff=0.15, n=(8, 6), tint=(0.8, 0.75, 0.62))
    if sheet < 2:
        under = Model()
        under.box('x', (0.9, 0.15, 1.9), (0, 0.475, 0))
        under.cyl('x', (-0.4, 0.55, 0.62), (0.4, 0.55, 0.45), 0.07 if sheet else 0.1)
        shroud(m, under, (1.24, 1.15 if sheet else 1.35), 0.72, 11 + sheet, tint=(0.62, 0.62, 0.54) if sheet else (0.78, 0.74, 0.62), centre=(0.07 - 0.1 * sheet, 0.42), grid=(24, 24), blood=0.3 if sheet else 0.12, bend=1.2)
    # A mattress somebody died on.
    s = Model()
    s.parts = m.parts
    stain(s, (0.3, 0.12, 0.05), 0.42 if sheet == 2 else 0.25, 2.1, 3 + sheet, lambda q: float(q[1] > 0.4) * math.exp(-(q[0] / 0.34) ** 2))
    return m


def cot():
    m = Model()
    for x in (-0.4, 0.4):
        m.tube('iron', [(x, 0, -0.94), (x, 0.72, -0.94)], 0.015, 6)
        m.tube('iron', [(x, 0, 0.94), (x, 0.42, 0.94)], 0.015, 6)
        m.box('iron', (0.026, 0.04, 1.9), (x, 0.28, 0), bevel=0.003)
    m.tube('iron', [(-0.4, 0.72, -0.94), (0.4, 0.72, -0.94)], 0.015, 6)
    m.tube('iron', [(-0.4, 0.42, 0.94), (0.4, 0.42, 0.94)], 0.015, 6)
    for x in np.linspace(-0.4, 0.4, 6)[1:-1]:
        m.cyl('iron', (x, 0.28, -0.94), (x, 0.72, -0.94), 0.007, n=5)
    pad(m, (0.76, 0.1, 1.84), (0, 0.35, 0), sag=0.05, seed=8, tint=(0.5, 0.45, 0.34))
    stain(m, (0.26, 0.11, 0.05), 0.55, 2.4, 6)
    # Straps for the wrists and the ankles.
    for z, x in ((-0.25, -0.41), (-0.25, 0.41), (0.72, -0.41), (0.72, 0.41)):
        m.box('leather', (0.012, 0.19, 0.05), (x * 1.02, 0.3, z), bevel=0.002)
        m.box('leather', (0.16, 0.01, 0.05), (x * 0.85, 0.402, z), turn(('z', 6 * np.sign(x))), bevel=0.002)
    return m


def wheel(m, at, r=0.07, w=0.02, spokes=False):
    a = np.array(at, float)
    m.cyl('plain', a - [w / 2, 0, 0], a + [w / 2, 0, 0], r, n=12, tint=(0.06, 0.055, 0.05))
    m.cyl('iron', a - [w * 0.7, 0, 0], a + [w * 0.7, 0, 0], r * 0.55, n=10)


def gurney(covered=False):
    m = Model()
    t = (1.25, 1.28, 1.22)
    for x in (-0.31, 0.31):
        for z in (-0.78, 0.78):
            m.tube('iron', [(x, 0.13, z), (x * 0.98, 0.72, z * 0.97)], 0.014, 6, t)
            wheel(m, (x, 0.075, z), 0.075)
        m.tube('iron', [(x, 0.24, -0.78), (x, 0.24, 0.78)], 0.01, 6, t)
        m.tube('iron', [(x * 1.06, 0.74, -0.99), (x * 1.06, 0.74, 0.99)], 0.016, 7, t)
    for z in (-0.99, 0.99):
        m.tube('iron', [(-0.33, 0.74, z), (0.33, 0.74, z)], 0.016, 7, t)
    m.tube('iron', [(-0.33, 0.74, -0.99), (-0.33, 0.9, -1.02), (0.33, 0.9, -1.02), (0.33, 0.74, -0.99)], 0.012, 6, t, soft=1)
    m.box('iron', (0.62, 0.012, 1.94), (0, 0.745, 0), bevel=0.002)
    m.box('iron', (0.56, 0.01, 1.4), (0, 0.24, 0), bevel=0.002)
    pad(m, (0.62, 0.09, 1.92), (0, 0.795, 0), 'leather' if not covered else 'linen', (0.9, 0.85, 0.8) if not covered else DIRTY, sag=0.02, seed=2, puff=0.6)
    if covered:
        under = Model()
        under.box('x', (0.66, 0.1, 1.98), (0, 0.79, 0))
        under.take(corpse(0.84, 0.02))
        shroud(m, under, (1.3, 2.25), 1.18, 21, tint=(0.86, 0.82, 0.7), blood=0.3, bend=0.25)
    else:
        for z in (-0.35, 0.45):
            m.box('leather', (0.7, 0.012, 0.06), (0, 0.848, z), bevel=0.003, tint=(1.3, 1.2, 1.1))
        m.box('leather', (0.06, 0.4, 0.008), (0.37, 0.62, 0.47), turn(('x', 8)), bevel=0.002, tint=(1.3, 1.2, 1.1))
    return m


def trolley(n=0):
    m = Model()
    t = (1.3, 1.32, 1.28)
    for x in (-0.46, 0.46):
        for z in (-0.25, 0.25):
            m.tube('iron', [(x, 0.09, z), (x, 0.92, z)], 0.012, 6, t)
            wheel(m, (x, 0.05, z), 0.05)
    for y in (0.3, 0.86):
        m.box('steel', (0.94, 0.012, 0.52), (0, y, 0), bevel=0.003, tint=(1.5, 1.5, 1.5))
        for x, z, w, d in ((0, 0.26, 0.94, 0.01), (0, -0.26, 0.94, 0.01), (0.47, 0, 0.01, 0.53), (-0.47, 0, 0.01, 0.53)):
            m.box('steel', (w, 0.035, d), (x, y + 0.012, z), bevel=0.002, tint=(1.5, 1.5, 1.5))
    r = R('trolley', n)
    v = np.array([(x + 0.02 * math.sin(z * 40), 0.872 + 0.006 * noise.noise(Vector((x * 9, z * 9, n))), z) for z in np.linspace(-0.2, 0.2, 9) for x in np.linspace(-0.42, 0.05, 11)])
    f = [(j * 11 + i, (j + 1) * 11 + i, (j + 1) * 11 + i + 1, j * 11 + i + 1) for j in range(8) for i in range(10)]
    solid_cloth(m, 'linen', v, f, v[:, [0, 2]], 0.004, DIRTY)
    stain(m, amount=0.62, scale=6, seed=n)
    # Knives, clamps, a saw.
    for k in range(9):
        x, z, a, l = -0.4 + 0.055 * k, r.uniform(-0.08, 0.08), r.uniform(-14, 14) + 90, r.uniform(0.13, 0.22)
        w = turn(('y', a))
        m.box('steel', (l, 0.004, 0.011), (x, 0.884, z), w, 0.001, (2, 2, 2))
        m.box('steel', (l * 0.4, 0.007, 0.014), np.array([x, 0.885, z]) + w @ [l * 0.3, 0, 0], w, 0.002, (1.6, 1.6, 1.6))
    m.take(borrow('rusted_hacksaw', 260, (0.42, 0.012, 0.1) if n else (0.42, 0.1, 0.02), tile=128), (0.2, 0.876, -0.13), turn(('x', 90), ('y', 12)) if not n else turn(('y', 12)))
    m.take(borrow('metal_jug', 260, (0.17, 0.25, 0.17), tile=128), (0.34, 0.87, 0.1), tint=(0.44, 0.4, 0.34))
    m.lathe('plain', [(0.0, 0.004), (0.05, 0.004), (0.085, 0.03), (0.1, 0.055), (0.105, 0.055), (0.088, 0.024), (0.05, 0.0)], 14, at=(0.18, 0.868, 0.1), tint=(0.95, 0.93, 0.85))
    m.lathe('glass', [(0.0, 0.034), (0.086, 0.034)], 14, at=(0.18, 0.868, 0.1), tint=(0.16, 0.012, 0.01))
    if n:
        m.take(borrow('vintage_hand_drill', 380, (0.13, 0.48, 0.13), tile=128), (-0.1, 0.33, 0), turn(('z', 90), ('y', 20)))
    m.lathe('plain', [(0.14, 0.0), (0.15, 0.02), (0.16, 0.16), (0.165, 0.165), (0.155, 0.165), (0.145, 0.03), (0.0, 0.03)], 14, at=(-0.25, 0.308, 0.03), tint=(0.9, 0.88, 0.8))
    return m


def opchair():
    m = borrow('BarberShopChair_01', 2600, (0.8, 1.42, 1.36), tile=512)
    for y, z in ((0.72, 0.12), (0.98, -0.33)):
        m.box('leather', (0.66, 0.05, 0.014), (0, y, z), turn(('x', -18)), 0.004, (1.4, 1.3, 1.2))
    for x in (-0.33, 0.33):
        m.box('leather', (0.05, 0.012, 0.2), (x, 0.79, 0.1), None, 0.003, (1.4, 1.3, 1.2))
    return m


def slab(covered=False):
    m = Model()
    m.lathe('glaze', [(0.3, 0), (0.3, 0.1), (0.22, 0.16), (0.2, 0.62), (0.3, 0.74)], 14, squash=(1, 1.9))
    m.box('concrete2', (0.86, 0.1, 2.1), (0, 0.79, 0), bevel=0.02, tint=(1.35, 1.35, 1.3))
    for x, z, w, d in ((0, 1.02, 0.86, 0.06), (0, -1.02, 0.86, 0.06), (0.4, 0, 0.06, 2.1), (-0.4, 0, 0.06, 2.1)):
        m.box('concrete2', (w, 0.05, d), (x, 0.86, z), bevel=0.015, tint=(1.35, 1.35, 1.3))
    m.box('plain', (0.03, 0.004, 1.7), (0, 0.842, 0.1), bevel=0, tint=(0.05, 0.03, 0.025))
    for z in np.linspace(-0.7, 0.8, 7):
        for s in (-1, 1):
            m.box('plain', (0.3, 0.003, 0.02), (s * 0.17, 0.842, z), turn(('y', s * 20)), 0, (0.07, 0.045, 0.035))
    m.box('timber', (0.3, 0.09, 0.14), (0, 0.88, -0.78), bevel=0.02)
    if covered:
        under = Model()
        under.box('x', (0.86, 0.12, 2.1), (0, 0.8, 0))
        under.take(corpse(0.86, 0.0))
        shroud(m, under, (1.36, 2.4), 1.22, 33, tint=(0.9, 0.86, 0.74), blood=0.38, bend=0.25)
    else:
        m.lathe('glass', [(0, 0.0), (0.16, 0.001), (0.2, 0.0)], 14, at=(0.08, 0.842, -0.3), tint=(0.11, 0.012, 0.01), squash=(1, 1.7))
    return m


def tub():
    m = Model()
    t = np.linspace(0, 2 * math.pi, 22, endpoint=False)

    def ring(a, b, y, k=2.6):
        c, s = np.cos(t), np.sin(t)
        q = (np.abs(c) ** k + np.abs(s) ** k) ** (-1 / k)
        return np.stack([c * q * a, np.full(22, y), s * q * b], 1)

    e = (1.75, 1.75, 1.65)
    m.loft('plain', [ring(0.3, 0.62, 0.14), ring(0.34, 0.72, 0.22), ring(0.38, 0.81, 0.4), ring(0.4, 0.85, 0.58), ring(0.42, 0.88, 0.61), ring(0.415, 0.875, 0.635), ring(0.385, 0.845, 0.635)], tint=(0.55, 0.54, 0.48))
    m.loft('plain', [ring(0.385, 0.845, 0.635), ring(0.36, 0.81, 0.58), ring(0.33, 0.75, 0.36), ring(0.24, 0.6, 0.21), ring(0.02, 0.05, 0.2)], tint=(0.68, 0.66, 0.56), flip=True)
    m.loft('glass', [ring(0.35, 0.79, 0.47), ring(0.001, 0.001, 0.47)], tint=(0.05, 0.022, 0.015))
    for x in (-0.24, 0.24):
        for z in (-0.52, 0.52):
            m.lathe('iron', [(0.045, 0), (0.05, 0.02), (0.02, 0.06), (0.03, 0.13), (0.055, 0.2)], 7, at=(x, 0, z))
    m.tube('steel', [(0, 0.1, -0.92), (0, 0.86, -0.92), (0, 0.9, -0.86), (0, 0.84, -0.76)], 0.016, 7, (1.6, 1.5, 1.2), soft=1)
    for s in (-1, 1):
        m.box('steel', (0.075, 0.012, 0.012), (s * 0.07, 0.8, -0.89), None, 0.003, (1.6, 1.5, 1.2))
    p = Model()
    p.parts = m.parts
    dirty(p, 4, 0.35, 2, 'plain')
    stain(p, (0.3, 0.14, 0.06), 0.35, 3.5, 4, surf='plain')
    return m


def sinks(short=False):
    m = Model()
    w = 1.45 if short else 2.9
    t = (1.3, 1.3, 1.22)
    m.box('concrete2', (w, 0.05, 0.5), (0, 0.6, 0.02), bevel=0.01, tint=t)
    for z, d in ((0.25, 0.06), (-0.22, 0.06)):
        m.box('concrete2', (w, 0.24, d), (0, 0.72, z), bevel=0.02, tint=t)
    for x in ([-w / 2 + 0.03, w / 2 - 0.03] + ([0] if not short else [])):
        m.box('concrete2', (0.06, 0.24, 0.46), (x, 0.72, 0.01), bevel=0.012, tint=t)
    for x in np.arange(-w / 2 + 0.3, w / 2, 0.75):
        m.box('brick', (0.14, 0.58, 0.4), (x, 0.29, 0.0), bevel=0.008)
        m.tube('steel', [(x + 0.05, 1.12, -0.26), (x + 0.05, 1.12, -0.12), (x + 0.05, 1.05, -0.08)], 0.013, 6, (1.5, 1.35, 1.0))
        m.box('steel', (0.06, 0.012, 0.012), (x + 0.05, 1.15, -0.17), turn(('y', 30)), 0.003, (1.5, 1.35, 1.0))
    m.tube('iron', [(-w / 2 + 0.05, 1.12, -0.262), (w / 2 - 0.05, 1.12, -0.262)], 0.014, 6)
    m.tube('iron', [(w / 2 - 0.12, 0.58, 0.02), (w / 2 - 0.12, 0.2, 0.02), (w / 2 - 0.12, 0.14, -0.1), (w / 2 - 0.12, 0.14, -0.27)], 0.03, 8, soft=1)
    m.box('glass', (w - 0.14, 0.004, 0.4), (0, 0.66, 0.015), bevel=0, tint=(0.03, 0.028, 0.022))
    return m


def screen():
    m = Model()
    x = -0.82
    for i, a in enumerate((16, -20, 14)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        w = 0.56
        p = np.array([x, 0, 0.0 if i % 2 == 0 else -0.155 * 1])
        d = np.array([c, 0, -s])
        q = p + d * w
        for e in (p, q):
            m.tube('iron', [e + [0, 0.05, 0], e + [0, 1.72, 0]], 0.011, 6, PAINT)
            m.lathe('iron', [(0, 0), (0.03, 0.01), (0.012, 0.05)], 7, at=tuple(e), tint=PAINT)
        for y in (0.22, 1.66):
            m.cyl('iron', p + [0, y, 0], q + [0, y, 0], 0.008, n=5, tint=PAINT)
        nx, ny = 9, 12
        v = np.array([p + d * w * (0.02 + 0.96 * k / nx) + np.array([-d[2], 0, d[0]]) * 0.022 * math.sin(k * 2.4 + i) * (0.5 + 0.5 * math.sin(j * 0.7 + k)) + [0, 0.24 + 1.4 * j / ny, 0] for j in range(ny + 1) for k in range(nx + 1)])
        f = [(j * (nx + 1) + k, j * (nx + 1) + k + 1, (j + 1) * (nx + 1) + k + 1, (j + 1) * (nx + 1) + k) for j in range(ny) for k in range(nx)]
        uv = np.array([(k / nx * w, j / ny * 1.4) for j in range(ny + 1) for k in range(nx + 1)])
        solid_cloth(m, 'linen', v, f, uv, 0.004, (0.72, 0.66, 0.5))
        x = q[0]
    # Somebody held on to it.
    stain(m, amount=0.42, scale=3.4, seed=5)
    return dirty(m, seed=3)


def column():
    m = Model()
    h = 3.54
    m.box('iron', (0.34, 0.1, 0.34), (0, 0.05, 0), bevel=0.015, tint=(1.2, 1.25, 1.15))
    m.lathe('iron', [(0.15, 0.1), (0.15, 0.13), (0.12, 0.17), (0.115, 0.2), (0.115, 0.2), (0.095, 0.24), (0.085, h - 0.5), (0.085, h - 0.5), (0.11, h - 0.47), (0.11, h - 0.43), (0.088, h - 0.4), (0.095, h - 0.28), (0.15, h - 0.12), (0.17, h - 0.1), (0.17, h - 0.1), (0.17, h - 0.04)], 12, tint=(1.2, 1.25, 1.15))
    m.box('iron', (0.4, 0.06, 0.4), (0, h - 0.02, 0), bevel=0.01, tint=(1.2, 1.25, 1.15))
    return m


def drawers():
    m = Model()
    t = (1.5, 1.5, 1.45)
    m.box('steel', (5.0, 2.5, 0.5), (0, 1.25, -0.1), bevel=0.01, tint=(0.8, 0.8, 0.8))
    r = R('drawers')
    k = 0
    opened = {(4, 0): 1.15, (1, 1): 0.0}
    for i in range(7):
        for j in range(3):
            x, y = -2.13 + i * 0.71, 0.46 + j * 0.78
            hole = (i, j) in opened
            if hole:
                m.box('plain', (0.6, 0.64, 0.01), (x, y, 0.155), bevel=0, tint=(0.008, 0.008, 0.008))
            for dx, dy, w, h in ((0, 0.355, 0.7, 0.05), (0, -0.355, 0.7, 0.05), (0.335, 0, 0.04, 0.68), (-0.335, 0, 0.04, 0.68)):
                m.box('steel', (w, h, 0.05), (x + dx, y + dy, 0.17), bevel=0.008, tint=t)
            if not hole:
                m.box('steel', (0.62, 0.66, 0.05), (x, y, 0.185), bevel=0.02, tint=(1.35, 1.35, 1.3))
            swing = 105 if (i, j) == (4, 0) else 128
            a = turn(('y', swing if hole else 0))
            if hole:
                m.box('steel', (0.62, 0.66, 0.05), np.array([x + 0.31, y, 0.2]) + a @ [-0.31, 0, 0], a, 0.02, (1.35, 1.35, 1.3))
            hinge = np.array([x + 0.31, y, 0.2])
            hx = a @ [-0.56, 0, 0.045] if hole else np.array([-0.56, 0, 0.03])
            m.box('steel', (0.035, 0.16, 0.03), hinge + hx, a, 0.008, (1.9, 1.75, 1.4))
            m.box('linen', (0.1, 0.06, 0.004), hinge + (a @ [-0.31, 0.2, 0.03]), a, 0, (0.85, 0.8, 0.62))
            k += 1
    # One of them is out, and not empty.
    x, y = -2.13 + 4 * 0.71, 0.46
    m.box('steel', (0.54, 0.03, 1.5), (x, y - 0.2, 0.85), bevel=0.008, tint=t)
    for s in (-1, 1):
        m.box('steel', (0.02, 0.06, 1.5), (x + s * 0.27, y - 0.18, 0.85), bevel=0.004, tint=t)
    under = Model()
    under.box('x', (0.54, 0.05, 1.5), (0, y - 0.2, 0))
    under.take(corpse(y - 0.17, -0.12, 1.66))
    s = Model()
    shroud(s, under, (0.86, 1.62), y + 0.2, 41, tint=(0.85, 0.8, 0.68), blood=0.34, grid=(22, 36), bend=0.3)
    m.take(s, (x, 0, 0.88))
    return m


def boiler():
    m = Model()
    t = (0.75, 0.72, 0.7)
    m.box('brick', (3.7, 0.8, 2.2), (0.15, 0.4, 0), bevel=0.02)
    n = 28
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    ring = lambda x, r: np.stack([np.full(n, x), 1.45 + np.sin(a) * r, np.cos(a) * r], 1)
    m.loft('iron', [ring(-1.95, 0.98), ring(-1.93, 1.0), ring(1.9, 1.0), ring(1.95, 0.96), ring(2.02, 0.7), ring(2.05, 0.0)], tint=t)
    m.loft('steel', [ring(-1.95, 0.98), ring(-2.0, 0.93), ring(-2.0, 0.0)], tint=(0.8, 0.8, 0.8))
    for x in (-1.88, -0.7, 0.55, 1.82):
        m.loft('iron', [ring(x - 0.05, 1.0), ring(x - 0.045, 1.022), ring(x + 0.045, 1.022), ring(x + 0.05, 1.0)], tint=(0.9, 0.88, 0.85))
        for b in np.linspace(0, 2 * math.pi, 22, endpoint=False):
            c = np.array([x, 1.45 + math.sin(b) * 1.024, math.cos(b) * 1.024])
            d = np.array([0, math.sin(b), math.cos(b)])
            if math.sin(b) > -0.6:
                m.cyl('iron', c, c + d * 0.014, 0.017, 0.009, 5, (False, True))
    # Two fire doors in the front, one hanging open.
    for z in (-0.45, 0.45):
        for r0, r1, x in ((0.36, 0.36, -2.05), (0.31, 0.29, -2.08)):
            b = np.linspace(0, 2 * math.pi, 16, endpoint=False)
            c = lambda xx, r: np.stack([np.full(16, xx), 1.12 + np.sin(b) * r, z + np.cos(b) * r], 1)
            if r0 == 0.31 and z > 0:
                m.loft('plain', [c(-2.052, 0.3), c(-2.052, 0.0)], tint=(0.01, 0.008, 0.007))
                w = turn(('y', -70))
                q = c(0, 0.31) - [0, 0, z + 0.31]
                m.loft('iron', [np.array([-2.08, 0, z + 0.31]) + (q * [1, 1, 1] + [0.0, 0, 0]) @ w.T, np.array([-2.08, 0, z + 0.31]) + (q + [-0.04, 0, 0]) @ w.T], caps=(True, True), tint=(0.8, 0.75, 0.7))
            else:
                m.loft('iron', [c(-2.0, r0), c(x, r0), c(x - 0.012, r1)], caps=(False, True), tint=(1.1, 1.05, 1))
        m.box('steel', (0.05, 0.05, 0.2), (-2.12, 1.12, z - 0.12), None, 0.012, (1.5, 1.4, 1.2))
    m.box('iron', (0.08, 0.3, 1.7), (-1.98, 0.55, 0), bevel=0.01)
    # Water glass and two gauges.
    for z, r in ((-0.22, 0.11), (0.24, 0.14)):
        m.lathe('steel', [(0, 0.05), (r * 0.9, 0.05), (r * 0.9, 0.05), (r, 0.03), (r, 0)], 16, at=(-2.0, 1.98, z), m=turn(('z', 90)), tint=(1.9, 1.6, 1.0))
        m.lathe('plain', [(0, 0.052), (r * 0.84, 0.052)], 16, at=(-2.0, 1.98, z), m=turn(('z', 90)), tint=(0.8, 0.76, 0.62))
        m.box('plain', (0.004, r * 0.7, 0.008), (-2.056, 1.98 + r * 0.25, z + 0.01), turn(('x', 40)), 0, (0.03, 0.02, 0.02))
    m.cyl('glass', (-2.07, 1.5, 0), (-2.07, 1.82, 0), 0.014, n=6, tint=(0.1, 0.13, 0.1))
    # Pipes up into the roof, valves, a chimney.
    m.cyl('iron', (1.5, 2.3, 0), (1.5, 4.4, 0), 0.24, n=16, tint=t)
    for y in (2.55, 3.4, 4.1):
        m.cyl('iron', (1.5, y - 0.03, 0), (1.5, y + 0.03, 0), 0.265, n=16)
    m.tube('iron', [(0, 2.4, 0), (0, 3.2, 0), (0, 3.55, 0), (-0.35, 3.55, 0), (-2.8, 3.55, 0), (-3.2, 3.55, 0), (-3.2, 3.9, 0), (-3.2, 4.4, 0)], 0.075, 10, (1, 0.95, 0.9))
    m.tube('steel', [(-1.2, 2.4, 0.2), (-1.2, 2.9, 0.2), (-1.2, 3.1, 0.2), (-1.2, 3.1, 1.0), (-1.2, 3.1, 2.1)], 0.04, 8, (1.4, 1.2, 0.9))
    for at in ((0, 2.75, 0.0), (-1.2, 2.72, 0.2)):
        m.lathe('iron', [(0.13, 0), (0.15, 0.015), (0.13, 0.03), (0.115, 0.015), (0.13, 0)], 14, at=(at[0], at[1], at[2] + 0.16), m=turn(('x', 90)), tint=(1.5, 0.5, 0.42))
        m.cyl('iron', at, (at[0], at[1], at[2] + 0.18), 0.018, n=6)
    return m


def engine():
    m = Model()
    # Forty years of oil and coal dust on it.
    m.box('concrete2', (2.5, 0.22, 1.2), (0, 0.11, 0), bevel=0.02, tint=(0.4, 0.36, 0.31))
    m.take(borrow('old_military_compressor', 3400, (0.62, 1.12, 1.62), tile=512), (0.35, 0.22, 0), turn(('y', 90)), tint=(0.3, 0.29, 0.26))
    # Flywheel and belt to the dynamo.
    c = np.array([-0.62, 0.86, 0.34])
    w = turn(('x', 90))
    m.lathe('iron', [(0.5, -0.05), (0.56, -0.05), (0.56, -0.05), (0.56, 0.05), (0.56, 0.05), (0.5, 0.05), (0.5, 0.05), (0.49, 0), (0.5, -0.05)], 26, at=c, m=w)
    m.lathe('iron', [(0, -0.09), (0.09, -0.09), (0.09, -0.09), (0.09, 0.09), (0.09, 0.09), (0, 0.09)], 12, at=c, m=w)
    for k in range(6):
        a = math.radians(60 * k + 8)
        d = np.array([math.cos(a), math.sin(a), 0])
        m.cyl('iron', c + d * 0.08, c + d * 0.5, 0.026, 0.02, 7, (False, False))
    m.lathe('enamel', [(0, -0.3), (0.2, -0.3), (0.24, -0.26), (0.24, -0.26), (0.24, 0.26), (0.24, 0.26), (0.2, 0.3), (0, 0.3)], 18, at=(-0.95, 0.5, -0.18), m=w)
    m.box('iron', (0.5, 0.1, 0.5), (-0.95, 0.27, -0.18), bevel=0.015)
    m.cyl('iron', (-0.95, 0.5, 0.1), (-0.95, 0.5, 0.42), 0.05, n=10)
    for s in (-1, 1):
        m.box('leather', (0.66, 0.012, 0.07), (-0.78, 0.7 + s * 0.2 + (0.2 if s > 0 else -0.02), 0.34), turn(('z', 14 if s > 0 else 62)), 0.002)
    m.take(borrow('metal_jug', 260, (0.17, 0.25, 0.17), tile=128), (1.05, 0.22, 0.42), tint=(0.36, 0.32, 0.28))
    m.tube('iron', [(1.1, 1.0, 0), (1.18, 1.25, 0), (1.2, 1.6, 0), (1.2, 4.3, 0)], 0.055, 9)
    return m


def board():
    """Where the fuses go."""
    m = Model()
    m.box('timber', (1.5, 1.7, 0.05), (0, 1.15, -0.1), bevel=0.008, tint=(0.8, 0.7, 0.6))
    m.box('steel', (1.36, 1.5, 0.03), (0, 1.17, -0.065), bevel=0.006, tint=(0.5, 0.52, 0.55))
    b = (1.9, 1.45, 0.8)
    for i in range(6):
        x = -0.52 + 0.208 * i
        for y in (1.05, 1.28):
            m.box('steel', (0.05, 0.05, 0.04), (x, y, -0.03), bevel=0.006, tint=b)
        up = i in (1, 4)
        m.box('steel', (0.022, 0.25, 0.012), (x, 1.16, 0.0) if not up else (x, 1.12, 0.09), turn(('x', 0 if not up else 55)), 0.003, b)
        m.lathe('plain', [(0, 0.08), (0.016, 0.07), (0.013, 0)], 8, at=(x, 1.28, 0.0) if not up else (x, 1.18, 0.2), m=turn(('x', 0 if not up else 55)), tint=(0.09, 0.05, 0.035))
    for i in range(3):
        x = -0.3 + 0.3 * i
        m.box('plain', (0.14, 0.3, 0.05), (x, 0.7, -0.04), bevel=0.01, tint=(0.5, 0.48, 0.42))
        for y in (0.6, 0.8):
            m.box('steel', (0.05, 0.035, 0.05), (x, y, 0.0), bevel=0.004, tint=b)
    for x in (-0.36, 0.0, 0.36):
        m.lathe('steel', [(0.13, 0), (0.13, 0.035), (0.12, 0.045), (0.105, 0.045)], 18, at=(x, 1.68, -0.05), m=turn(('x', 90)), tint=(0.8, 0.75, 0.6))
        m.lathe('plain', [(0, 0.03), (0.108, 0.03)], 18, at=(x, 1.68, -0.05), m=turn(('x', 90)), tint=(0.72, 0.68, 0.55))
        m.box('plain', (0.005, 0.09, 0.003), (x - 0.02, 1.7, -0.015), turn(('z', 38)), 0, (0.03, 0.02, 0.02))
    for x in (-0.5, -0.2, 0.15, 0.42):
        m.tube('iron', [(x, 1.95, -0.09), (x, 4.3, -0.09)], 0.017, 6, (0.7, 0.7, 0.7))
    m.box('timber', (0.1, 0.5, 0.06), (-0.7, 0.25, -0.1), bevel=0.005)
    m.box('timber', (0.1, 0.5, 0.06), (0.7, 0.25, -0.1), bevel=0.005)
    return m


def bench2():
    m = Model()
    for z in (-0.24, 0, 0.24):
        m.box('timber', (2.1, 0.055, 0.23), (0, 0.86, z), bevel=0.006, grain=0)
    for x in (-0.95, 0.95):
        for z in (-0.28, 0.28):
            m.box('timber', (0.08, 0.84, 0.08), (x, 0.42, z), bevel=0.006, grain=1)
    m.box('timber', (1.9, 0.14, 0.03), (0, 0.76, 0.3), bevel=0.004, grain=0)
    m.box('timber', (1.86, 0.03, 0.56), (0, 0.25, 0), bevel=0.004, grain=0)
    m.box('iron', (0.12, 0.1, 0.2), (-0.72, 0.94, 0.22), bevel=0.012)
    m.box('iron', (0.17, 0.12, 0.04), (-0.72, 0.98, 0.34), bevel=0.01)
    m.cyl('iron', (-0.72, 0.93, 0.3), (-0.72, 0.93, 0.5), 0.014, n=6)
    m.cyl('steel', (-0.83, 0.93, 0.47), (-0.61, 0.93, 0.47), 0.007, n=5, tint=(1.6, 1.6, 1.6))
    m.take(borrow('crowbar_01', 180, None, tile=128), (0.2, 0.9, 0.05), turn(('x', 90), ('y', 70)))
    m.take(borrow('hatchet', 220, None, tile=128), (0.55, 0.905, 0.1), turn(('z', 90), ('x', 90), ('y', 20)), 1.3)
    m.take(borrow('metal_jug', 260, (0.17, 0.25, 0.17), tile=128), (0.86, 0.888, -0.12), tint=(0.44, 0.4, 0.34))
    m.take(borrow('wooden_bucket_01', 420, (0.32, 0.45, 0.32), tile=256), (0.5, 0.265, 0))
    return m


def coal():
    m = Model()
    n, k = 26, 22
    v = []
    for j in range(k + 1):
        for i in range(n + 1):
            a, b = i / n * 2 - 1, j / k * 2 - 1
            h = 0.85 * max(0, 1 - (max(0, (a + 0.35)) ** 2 * 0.5 + (b + 0.2) ** 2 * 0.62)) if a > -0.35 else 0.85 * max(0, 1 - (a + 0.35) ** 2 * 2.3 - (b + 0.2) ** 2 * 0.62)
            h *= 1 + 0.25 * noise.noise(Vector((a * 3, b * 3, 1)))
            h += (0.05 * abs(noise.noise(Vector((a * 14, b * 14, 4))))) * (h > 0.03)
            v.append((a * 1.2, max(-0.01, h - 0.03), b * 1.0))
    f = [(j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1) for j in range(k) for i in range(n)]
    m.mesh('earth', v, f, tint=(0.16, 0.2, 0.28), uvk=1.6)
    r = R('coal')
    for _ in range(26):
        s = r.uniform(0.04, 0.1)
        a = r.uniform(0, 6.28)
        q = (-0.2 + math.cos(a) * r.uniform(0.7, 1.1), s * 0.3, math.sin(a) * r.uniform(0.6, 0.95))
        m.box('earth', (s, s * 0.8, s * 1.1), q, turn(('x', r.uniform(0, 90)), ('y', r.uniform(0, 90))), s * 0.25, (0.16, 0.2, 0.28))
    return m


def machine():
    """It plays one note."""
    m = Model()
    wood = (0.62, 0.5, 0.4)
    brass = (2.0, 1.5, 0.75)
    m.box('timber', (3.4, 0.12, 1.3), (0, 0.06, 0), bevel=0.012, tint=wood, grain=0)
    m.box('panel', (1.5, 1.15, 0.8), (0, 0.7, -0.15), bevel=0.012, tint=(1.4, 1.3, 1.2))
    m.box('timber', (1.62, 0.06, 0.92), (0, 1.3, -0.15), bevel=0.012, tint=wood, grain=0)
    # The horn, wide open to the pews.
    prof = [(0.05, 0.0), (0.06, 0.25), (0.09, 0.5), (0.15, 0.72), (0.27, 0.92), (0.45, 1.05), (0.62, 1.1), (0.66, 1.1)]
    w = turn(('x', 78))
    base = np.array([0, 1.72, -0.5])
    m.lathe('steel', prof, 28, at=base, m=w, tint=(1.35, 1.0, 0.55))
    m.lathe('steel', [(r - 0.012 if r > 0.06 else r * 0.7, h) for r, h in prof[:-1]] + [(0.66, 1.1)], 28, at=base, m=w, tint=(0.5, 0.36, 0.2), flip=True)
    m.tube('steel', [(0, 1.32, -0.45), (0, 1.5, -0.62), (0, 1.66, -0.62), (0, 1.73, -0.48)], 0.05, 10, brass, soft=1)
    # The roll that turns under a row of needles.
    m.cyl('plain', (-0.5, 1.47, 0.1), (0.5, 1.47, 0.1), 0.12, n=20, tint=(0.34, 0.26, 0.12))
    for x in (-0.55, 0.55):
        m.box('steel', (0.04, 0.3, 0.1), (x, 1.46, 0.1), None, 0.008, brass)
    for x in np.linspace(-0.45, 0.45, 25):
        m.box('steel', (0.006, 0.09, 0.006), (x, 1.62, 0.1), turn(('x', 12)), 0, brass)
    m.box('steel', (1.0, 0.03, 0.04), (0, 1.67, 0.11), None, 0.006, brass)
    # Coils and valves either side.
    for s in (-1, 1):
        x = s * 1.22
        m.box('timber', (0.7, 0.5, 0.7), (x, 0.37, -0.1), bevel=0.012, tint=wood, grain=0)
        m.cyl('plain', (x, 0.62, -0.1), (x, 1.75, -0.1), 0.13, n=16, tint=(0.06, 0.05, 0.045))
        turns = [(x + math.cos(t) * 0.165, 0.72 + t * 0.0118, -0.1 + math.sin(t) * 0.165) for t in np.linspace(0, 2 * math.pi * 12, 12 * 9)]
        m.tube('steel', turns, 0.013, 4, (2.0, 1.1, 0.6), caps=(True, True))
        m.lathe('steel', [(0, 0.2), (0.09, 0.17), (0.12, 0.1), (0.09, 0.03), (0.04, 0)], 14, at=(x, 1.75, -0.1), tint=brass)
        for z in (0.32,):
            for k in (-0.18, 0.18):
                m.lathe('glass', [(0.03, 0), (0.075, 0.06), (0.085, 0.16), (0.06, 0.26), (0.02, 0.32), (0, 0.33)], 12, at=(x + k, 0.62, z - 0.18), tint=(0.12, 0.1, 0.07))
                m.cyl('steel', (x + k, 0.6, z - 0.18), (x + k, 0.64, z - 0.18), 0.045, n=10, tint=brass)
        m.tube('plain', [(x, 1.95, -0.1), (x - s * 0.25, 2.4, -0.2), (x - s * 0.6, 2.62, -0.35), (x - s * 0.9, 2.7, -0.5)], 0.014, 6, (0.05, 0.04, 0.035), soft=2)
        m.tube('plain', [(x, 1.95, -0.1), (x + s * 0.2, 2.6, -0.3), (x + s * 0.7, 3.3, -0.55)], 0.014, 6, (0.05, 0.04, 0.035), soft=2)
    m.take(borrow('vintage_radio_transceiver', 2400, None, drop='antenna|microphone', tile=512), (-0.3, 0.75, 0.24), scale=1.35)
    for i, x in enumerate((0.2, 0.42, 0.62)):
        m.lathe('steel', [(0.08, 0), (0.08, 0.025), (0.07, 0.03)], 16, at=(x, 0.98, 0.25), m=turn(('x', 90)), tint=brass)
        m.lathe('plain', [(0, 0.02), (0.072, 0.02)], 16, at=(x, 0.98, 0.25), m=turn(('x', 90)), tint=(0.76, 0.7, 0.52))
        m.box('plain', (0.004, 0.06, 0.003), (x, 1.0, 0.275), turn(('z', 30 - 25 * i)), 0, (0.03, 0.02, 0.02))
    m.box('steel', (0.05, 0.3, 0.03), (0.42, 0.7, 0.29), turn(('x', 25)), 0.006, brass)
    m.lathe('plain', [(0, 0.05), (0.025, 0.035), (0.02, 0)], 10, at=(0.42, 0.84, 0.35), m=turn(('x', 25)), tint=(0.4, 0.03, 0.025))
    r = R('cables')
    for k in range(7):
        x0, x1 = r.uniform(-1.5, 1.5), r.uniform(-2.6, 2.6)
        pts = [(x0, 0.14, 0.5), (x0 + r.uniform(-0.3, 0.3), 0.03, 0.8), ((x0 + x1) / 2, 0.012, 1.4 + r.uniform(0, 0.5)), (x1, 0.012, 2.2 + r.uniform(0, 1.2))]
        m.tube('plain', pts, 0.012, 5, (0.05, 0.04, 0.035), soft=2, caps=(False, True))
    return m


def pew():
    m = Model()
    t = (0.72, 0.62, 0.52)
    for x in (-1.27, 1.27):
        m.box('timber', (0.06, 0.95, 0.12), (x, 0.475, -0.24), turn(('x', -6)), 0.01, t, grain=1)
        m.box('timber', (0.06, 0.45, 0.46), (x, 0.225, 0.02), bevel=0.01, tint=t, grain=1)
    m.box('timber', (2.6, 0.045, 0.4), (0, 0.45, 0.06), bevel=0.01, tint=t, grain=0)
    for y in (0.6, 0.77, 0.92):
        m.box('timber', (2.56, 0.13, 0.028), (0, y, -0.2 - (y - 0.45) * 0.1), turn(('x', -6)), 0.006, t, grain=0)
    return m


def altar():
    m = Model()
    m.box('concrete2', (1.9, 0.9, 0.7), (0, 0.45, 0), bevel=0.02, tint=(1.1, 1.1, 1.05))
    m.box('concrete2', (2.0, 0.09, 0.8), (0, 0.95, 0), bevel=0.015, tint=(1.1, 1.1, 1.05))
    under = Model()
    under.box('x', (2.0, 1.0, 0.8), (0, 0.5, 0))
    shroud(m, under, (1.7, 1.5), 1.08, 52, tint=(0.75, 0.7, 0.6), blood=0.45, grid=(32, 28), bend=0.3)
    return m


def jars():
    m = Model()
    t = (0.7, 0.62, 0.55)
    for x in (-0.84, 0.84):
        m.box('timber', (0.05, 2.05, 0.36), (x, 1.02, 0), bevel=0.006, tint=t, grain=1)
    m.box('timber', (1.66, 2.0, 0.02), (0, 1.02, -0.17), bevel=0.002, tint=(0.4, 0.36, 0.32), grain=1)
    r = R('jars')
    for y in (0.12, 0.6, 1.05, 1.48, 2.0):
        m.box('timber', (1.68, 0.035, 0.36), (0, y, 0), bevel=0.004, tint=t, grain=0)
    for y, high in ((0.62, 0.36), (1.07, 0.34), (1.5, 0.4)):
        x = -0.74
        while x < 0.74:
            a = r.uniform(0.045, 0.095)
            h = r.uniform(0.55, 0.95) * high
            if r.random() < 0.86:
                c = [(0.16, 0.17, 0.07), (0.17, 0.12, 0.04), (0.08, 0.12, 0.08), (0.2, 0.17, 0.1)][r.integers(4)]
                z = r.uniform(-0.05, 0.05)
                m.lathe('glass', [(a * 0.96, 0), (a, 0.012), (a, h * 0.8), (a * 0.8, h * 0.88), (a * 0.8, h * 0.93)], 11, at=(x + a, y, z), tint=c)
                m.lathe('plain', [(a * 0.86, h * 0.92), (a * 0.86, h), (0, h * 1.01)], 11, at=(x + a, y, z), tint=(0.1, 0.085, 0.07))
                m.box('linen', (a * 1.1, h * 0.26, 0.002), (x + a, y + h * 0.4, z + a), None, 0, (0.8, 0.72, 0.5))
                # What is in it presses against the glass.
                if r.random() < 0.6:
                    s = a * r.uniform(0.35, 0.6)
                    m.lathe('glass', [(0, -s), (s, -s * 0.4), (s * 0.9, s * 0.6), (0, s)], 8, at=(x + a + r.uniform(-0.2, 0.2) * a, y + h * r.uniform(0.25, 0.6), z + a * 0.62), tint=(0.42, 0.3, 0.2))
            x += a * 2 + r.uniform(0.01, 0.07)
    for x in (-0.5, 0.1, 0.55):
        m.box('timber', (0.3, 0.2, 0.26), (x, 0.24, 0.02), turn(('y', 6)), 0.006, (0.8, 0.75, 0.7))
    return m


def copper():
    m = Model()
    m.lathe('brick', [(0.56, 0), (0.56, 0.62), (0.56, 0.62), (0.42, 0.64)], 14)
    m.lathe('steel', [(0.42, 0.5), (0.47, 0.75), (0.5, 1.0), (0.54, 1.08), (0.54, 1.1), (0.5, 1.1), (0.46, 0.9)], 18, tint=(1.5, 0.95, 0.65))
    m.lathe('glass', [(0, 0.93), (0.47, 0.93)], 18, tint=(0.03, 0.025, 0.02))
    m.cyl('timber', (0.2, 0.75, 0.1), (-0.45, 1.5, -0.2), 0.018, n=7)
    m.box('iron', (0.3, 0.26, 0.03), (0, 0.24, 0.55), bevel=0.01)
    return m


def rubble():
    m = Model()
    r = R('rubble')
    n, k = 18, 18
    v = []
    for j in range(k + 1):
        for i in range(n + 1):
            a, b = i / n * 2 - 1, j / k * 2 - 1
            h = 0.24 * max(0, 1 - (a * a + b * b)) ** 1.3 * (1 + 0.6 * noise.noise(Vector((a * 3, b * 3, 9))))
            v.append((a * 0.95, h - 0.004, b * 0.85))
    f = [(j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1) for j in range(k) for i in range(n) if math.hypot((i + 0.5) / n * 2 - 1, (j + 0.5) / k * 2 - 1) < 1.02]
    m.mesh('earth', v, f, tint=(1.1, 1.1, 1.1))
    for _ in range(34):
        a, d = r.uniform(0, 6.28), abs(r.normal(0, 0.42))
        s = r.uniform(0.6, 1.0) if r.random() < 0.6 else 0.45
        y = 0.22 * max(0, 1 - d * d) + 0.02
        m.box('brick' if r.random() < 0.7 else 'plaster', (0.22 * s, 0.065, 0.105), (math.cos(a) * d, y * r.uniform(0.6, 1.1), math.sin(a) * d * 0.9), turn(('x', r.uniform(-50, 50)), ('z', r.uniform(-40, 40)), ('y', r.uniform(0, 360))), 0.008, (1.25, 1.2, 1.15))
    for k_ in range(4):
        a = r.uniform(0, 180)
        m.box('timber', (r.uniform(0.6, 1.1), 0.02, 0.05), (r.uniform(-0.3, 0.3), 0.2 + 0.03 * k_, r.uniform(-0.3, 0.3)), turn(('z', r.uniform(-18, 18)), ('y', a)), 0.002, (0.9, 0.85, 0.8), grain=0)
    return m


def bag():
    m = Model()
    v, f = [], []
    n, k = 14, 20
    for j in range(k + 1):
        t = j / k * 2 - 1
        body = math.sqrt(max(0, 1 - abs(t) ** 3.5))
        w = 0.25 * body * (1 - 0.25 * abs(t + 0.15)) * (0.72 if t > 0.15 else 1)
        if abs(t + 0.62) < 0.1:
            w *= 0.7
        for i in range(n):
            a = 2 * math.pi * i / n
            x, y = math.cos(a) * w, math.sin(a) * w * 0.62
            q = 1 + 0.16 * noise.noise(Vector((x * 9, y * 9, t * 5)))
            v.append((x * q, max(0.004, y * q + 0.6 * w * 0.62), t * 0.92))
    f = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(k) for i in range(n)]
    m.mesh('linen', v, f, tint=(0.52, 0.47, 0.36))
    for z in (-0.5, -0.05, 0.42):
        t = z / 0.92
        w = 0.25 * math.sqrt(1 - abs(t) ** 3.5) * (1 - 0.25 * abs(t + 0.15)) * (0.72 if t > 0.15 else 1) * 1.03
        m.tube('leather', [(math.cos(a) * w, max(0.0, math.sin(a) * w * 0.64 + 0.6 * w * 0.62), z) for a in np.linspace(0, math.pi, 12)], 0.01, 5, (1.6, 1.4, 1.1))
    return stain(m, amount=0.45, scale=3, seed=7)


def sheet():
    """Washing that never dried."""
    m = Model()
    w, top, low = 1.6, 2.28, 0.32
    nx, ny = 22, 20
    v, uv = [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            a, b = i / nx, j / ny
            sag = 0.05 * (1 - (2 * a - 1) ** 2)
            y = top - sag - b * (top - low) * (1 + 0.05 * math.sin(a * 7))
            z = 0.075 * math.sin(a * 17 + 0.7 * math.sin(b * 3)) * (0.25 + 0.75 * b) + 0.05 * math.sin(a * 5 + b * 2)
            x = (a - 0.5) * w * (1 - 0.05 * b)
            v.append((x, y, z))
            uv.append((a * w * 1.1, b * (top - low)))
    f = [(j * (nx + 1) + i, (j + 1) * (nx + 1) + i, (j + 1) * (nx + 1) + i + 1, j * (nx + 1) + i + 1) for j in range(ny) for i in range(nx)]
    solid_cloth(m, 'linen', np.array(v), f, np.array(uv), 0.004, (0.92, 0.88, 0.76))
    stain(m, amount=0.36, scale=2.2, seed=12)
    dirty(m, 1.4, 0.4, 2)
    m.tube('plain', [(-1.05, top + 0.02, 0), (0, top - 0.045, 0), (1.05, top + 0.02, 0)], 0.005, 4, (0.3, 0.26, 0.18), soft=2)
    for x in (-0.76, 0, 0.76):
        m.box('timber', (0.014, 0.08, 0.02), (x, top - 0.04 * (1 - (x / 0.8) ** 2), 0), None, 0.002, (1.6, 1.5, 1.3))
    return m


def papers():
    m = Model()
    r = R('papers')
    for k in range(9):
        w = turn(('y', r.uniform(0, 360)))
        at = np.array([r.normal(0, 0.24), 0.004 + 0.0025 * k, r.normal(0, 0.2)])
        a, b = 0.105, 0.148
        v = np.array([(-a, 0, -b), (a, 0.008 * r.random(), -b), (a, 0, b), (-a, 0.012 * r.random(), b)])
        m.add('linen', v, [(0, 1, 0)] * 4, v[:, [0, 2]] * 0.4, [(0, 2, 1), (0, 3, 2)], np.array((1.5, 1.4, 1.12)) * r.uniform(0.7, 1), at, w)
        for q in range(6):
            y = -b + 0.05 + q * 0.035
            l = a * r.uniform(1.1, 1.6)
            u = np.array([(-l / 2, 0.007, y), (l / 2, 0.007, y), (l / 2, 0.007, y + 0.007), (-l / 2, 0.007, y + 0.007)])
            m.add('plain', u, [(0, 1, 0)] * 4, u[:, [0, 2]], [(0, 2, 1), (0, 3, 2)], (0.14, 0.11, 0.09), at, w)
    return m


def candles():
    m = Model()
    m.take(borrow('brass_candleholders', 900, None, keep='brass_candleholder_03', tile=256), (0, 0, 0), scale=0.7)
    r = R('candles')
    for k in range(7):
        a, d = r.uniform(0, 6.28), r.uniform(0.12, 0.3)
        h, q = r.uniform(0.05, 0.2), r.uniform(0.018, 0.03)
        x, z = math.cos(a) * d, math.sin(a) * d
        m.lathe('plain', [(q * 1.9, 0), (q * 1.5, 0.01), (q, 0.02), (q * 0.95, h * 0.8), (q * 1.05, h), (q * 0.6, h - 0.005), (0, h - 0.006)], 9, at=(x, 0, z), tint=(0.85, 0.76, 0.55))
        m.cyl('plain', (x, h - 0.006, z), (x, h + 0.012, z), 0.0025, n=4, tint=(0.03, 0.02, 0.02))
    return m


def lantern():
    return borrow('Lantern_01', 1100, None, tile=256).__class__().take(borrow('Lantern_01', 1100, None, tile=256), scale=1.35)


def desk():
    m = Model()
    t = (0.85, 0.72, 0.6)
    m.box('timber', (1.6, 0.045, 0.8), (0, 0.757, 0), bevel=0.008, tint=t, grain=0)
    for x in (-0.6, 0.6):
        m.box('timber', (0.36, 0.7, 0.7), (x, 0.38, -0.01), bevel=0.008, tint=(0.7, 0.6, 0.5), grain=1)
        for i, y in enumerate((0.2, 0.42, 0.63)):
            out = 0.13 if (x > 0 and i == 1) else 0
            m.box('timber', (0.31, 0.19, 0.02), (x, y, -0.365 - out), bevel=0.005, tint=t, grain=0)
            m.cyl('steel', (x, y, -0.375 - out), (x, y, -0.4 - out), 0.016, 0.02, 8, tint=(1.7, 1.4, 0.8))
            if out:
                m.box('timber', (0.28, 0.13, out + 0.02), (x, y - 0.02, -0.36 - out / 2), bevel=0.003, tint=(0.5, 0.42, 0.35))
    m.box('timber', (0.85, 0.5, 0.025), (0, 0.48, 0.33), bevel=0.004, tint=t, grain=0)
    m.take(borrow('book_encyclopedia_set_01', 420, None, keep='book01|book02|book03|book04|book05|book06', tile=128), (0.42, 0.78, 0.2), turn(('y', 184)))
    return m


def bust():
    m = Model()
    m.box('concrete2', (0.42, 0.98, 0.42), (0, 0.49, 0), bevel=0.02, tint=(0.9, 0.9, 0.85))
    m.box('concrete2', (0.5, 0.06, 0.5), (0, 1.0, 0), bevel=0.015, tint=(0.9, 0.9, 0.85))
    return m.take(borrow('marble_bust_01', 900, None, tile=256), (0, 1.03, 0))


def stove():
    m = borrow('barrel_stove', 1000, (0.56, 0.82, 0.56), tile=256)
    m.tube('iron', [(0, 0.78, -0.12), (0, 2.6, -0.12), (0, 2.75, -0.12), (0, 2.82, -0.2), (0, 2.82, -0.36)], 0.06, 10, (0.8, 0.8, 0.8))
    for y in (1.3, 2.0):
        m.cyl('iron', (0, y - 0.015, -0.12), (0, y + 0.015, -0.12), 0.068, n=10)
    return m


# --- doors ---------------------------------------------------------------------------------
def leaf(w, h, window=False):
    """Hinge at x = 0. The leaf hangs towards +x."""
    m = Model()
    t = 0.045
    s, top, low, mid = 0.115, 0.115, 0.23, 0.14
    y1 = h * 0.45
    g = lambda *a, **k: m.box('paint', *a, bevel=0.004, **k)
    g((s, h, t), (s / 2, h / 2, 0), grain=1)
    g((s, h, t), (w - s / 2, h / 2, 0), grain=1)
    for y, d in ((low / 2, low), (y1, mid), (h - top / 2, top)):
        g((w - 2 * s, d, t), (w / 2, y, 0), grain=0)
    split = w > 0.99
    if split:
        g((0.1, h - top - low, t), (w / 2, (h - top + low) / 2, 0), grain=1)
    rooms = [(low, y1 - mid / 2), (y1 + mid / 2, h - top)]
    for i, (a, b) in enumerate(rooms):
        xs = [(s, w / 2 - 0.05), (w / 2 + 0.05, w - s)] if split else [(s, w - s)]
        for x0, x1 in xs:
            if i and window:
                m.box('glass', (x1 - x0 + 0.01, b - a + 0.01, 0.006), ((x0 + x1) / 2, (a + b) / 2, 0), bevel=0, tint=(0.05, 0.06, 0.055))
                for y in np.linspace(a, b, 4)[1:-1]:
                    g((x1 - x0, 0.022, 0.03), ((x0 + x1) / 2, y, 0), grain=0)
                g((0.022, b - a, 0.03), ((x0 + x1) / 2, (a + b) / 2, 0), grain=1)
            else:
                m.box('paint', (x1 - x0 + 0.01, b - a + 0.01, 0.016), ((x0 + x1) / 2, (a + b) / 2, 0), bevel=0.0, tint=(0.88, 0.9, 0.88), grain=1)
                m.box('paint', (x1 - x0 - 0.08, b - a - 0.08, 0.028), ((x0 + x1) / 2, (a + b) / 2, 0), bevel=0.012, grain=1)
    for z in (-1, 1):
        m.box('steel', (0.045, 0.2, 0.006), (w - 0.055, h * 0.47, z * 0.025), None, 0.002, (1.7, 1.4, 0.8))
        m.lathe('steel', [(0.01, 0), (0.012, 0.03), (0.028, 0.045), (0.03, 0.06), (0.018, 0.072), (0, 0.075)], 10, at=(w - 0.055, h * 0.48, z * 0.024), m=turn(('x', 90 * z)), tint=(1.7, 1.4, 0.8))
    for y in (0.25, h - 0.3):
        m.cyl('iron', (0, y - 0.05, 0.02), (0, y + 0.05, 0.02), 0.011, n=6)
    dirty(m, 1.7, 0.35, w)
    return m


def plate(w, h, slit=False):
    m = Model()
    m.box('iron', (w, h, 0.035), (w / 2, h / 2, 0), bevel=0.004, tint=(1.0, 1.0, 1.0))
    for z in (-1, 1):
        for y in (0.12, h * 0.5, h - 0.12):
            m.box('iron', (w - 0.02, 0.085, 0.012), (w / 2, y, z * 0.022), bevel=0.003, tint=(1.25, 1.2, 1.15))
            for x in np.arange(0.06, w - 0.02, 0.115):
                m.lathe('iron', [(0.014, 0), (0.011, 0.007), (0, 0.01)], 5, at=(x, y, z * 0.028), m=turn(('x', 90 * z)), tint=(1.3, 1.25, 1.2))
        for x in (0.045, w - 0.045):
            m.box('iron', (0.07, h - 0.02, 0.01), (x, h / 2, z * 0.021), bevel=0.003, tint=(1.15, 1.1, 1.05))
        if slit:
            m.box('iron', (0.34, 0.2, 0.02), (w / 2, h - 0.42, z * 0.024), bevel=0.005, tint=(1.25, 1.2, 1.15))
            m.box('plain', (0.25, 0.1, 0.004), (w / 2, h - 0.42, z * 0.035), bevel=0, tint=(0.004, 0.004, 0.004))
            for x in np.linspace(-0.1, 0.1, 5):
                m.cyl('iron', (w / 2 + x, h - 0.48, z * 0.037), (w / 2 + x, h - 0.36, z * 0.037), 0.006, n=5)
        m.box('iron', (0.3, 0.045, 0.03), (w - 0.13, h * 0.5 + 0.12, z * 0.04), None, 0.006, (1.4, 1.35, 1.3))
        m.box('iron', (0.03, 0.12, 0.025), (w - 0.14, h * 0.5 + 0.08, z * 0.062), None, 0.006, (1.4, 1.35, 1.3))
    return dirty(m, 1.3, 0.4, h)


def bars(w, h, side):
    """A leaf of the gate, cut to the arch."""
    m = Model()
    r = 0.42
    top = lambda x: h - 0.03 - (r - math.sqrt(max(0, 1 - min(1, abs(x - w) / w) ** 2)) * r)
    t = (0.9, 0.88, 0.85)
    m.box('iron', (0.05, top(0.03), 0.03), (0.03, top(0.03) / 2 + 0.02, 0), bevel=0.004, tint=t)
    m.box('iron', (0.05, top(w - 0.03), 0.03), (w - 0.035, top(w) / 2 + 0.02, 0), bevel=0.004, tint=t)
    for y in (0.12, 1.0, 1.72):
        m.box('iron', (w - 0.04, 0.045, 0.022), (w / 2, y, 0), bevel=0.003, tint=t)
    for x in np.linspace(0.03, w - 0.035, 9)[1:-1]:
        m.cyl('iron', (x, 0.05, 0), (x, top(x), 0), 0.0105, n=6, tint=t)
    m.tube('iron', [(x, top(x), 0) for x in np.linspace(0.03, w - 0.035, 9)], 0.014, 6, t)
    if side:
        m.box('iron', (0.12, 0.16, 0.05), (w - 0.09, 1.0, 0), bevel=0.008, tint=(1.2, 1.15, 1.1))
    return m


def heap():
    """What they pushed in front of it."""
    m = Model()
    chair = lambda **k: borrow('painted_wooden_chair_02', 520, (0.46, 0.95, 0.5), tile=512)
    m.take(borrow('painted_wooden_cabinet', 900, (1.12, 1.02, 0.5), tile=512), (-0.45, 0, 0.1), turn(('y', 8)))
    m.take(borrow('painted_wooden_bench', 520, (1.24, 0.9, 0.46), tile=512), (0.55, 0.45, 0.05), turn(('z', 78), ('y', -10)))
    m.take(chair(), (-0.6, 1.02, 0.05), turn(('y', 30)))
    m.take(chair(), (0.1, 1.45, -0.05), turn(('z', 152), ('y', 60)))
    m.take(chair(), (0.75, 1.1, 0.1), turn(('x', 70), ('y', -40)))
    m.take(chair(), (0.25, 0.02, -0.25), turn(('x', -80), ('y', 15)))
    m.take(borrow('wooden_crate_01', 560, (0.83, 0.42, 0.45), tile=256), (0.6, 0, -0.15), turn(('y', -14)))
    m.take(borrow('wooden_crate_01', 560, (0.83, 0.42, 0.45), tile=256), (-0.1, 1.03, 0.16), turn(('y', 24)))
    for a, y, z, l in ((14, 0.7, -0.33, 2.3), (-22, 1.2, -0.36, 2.2), (6, 1.65, 0.34, 2.2), (-36, 1.0, 0.38, 2.4), (74, 1.1, -0.4, 2.0)):
        m.box('timber', (l, 0.15, 0.03), (0, y, z), turn(('z', a)), 0.004, (0.9, 0.85, 0.8), grain=0)
    return m


def plank():
    m = Model()
    m.box('timber', (1.78, 0.17, 0.032), (0, 0, 0), bevel=0.005, tint=(1.15, 1.08, 1.0), grain=0)
    for x in (-0.8, 0.8):
        for y in (-0.045, 0.045):
            m.cyl('iron', (x, y, 0.014), (x, y, 0.02), 0.008, n=6)
    return m


def cage():
    """The lift. Its floor is the origin."""
    m = Model()
    t = (0.95, 0.92, 0.9)
    m.box('timber', (2.4, 0.06, 2.3), (0, -0.03, 1.2), bevel=0.005, grain=2)
    m.box('iron', (2.4, 0.05, 2.3), (0, 2.6, 1.2), bevel=0.005, tint=t)
    for x in (-1.18, 1.18):
        for z in (0.07, 2.33):
            m.box('iron', (0.06, 2.6, 0.06), (x, 1.3, z), bevel=0.006, tint=t)
        for y in (0.1, 1.0, 1.9):
            m.box('iron', (0.02, 0.05, 2.3), (x, y, 1.2), bevel=0.003, tint=t)
        for z in np.linspace(0.07, 2.33, 11)[1:-1]:
            m.cyl('iron', (x, 0, z), (x, 2.6, z), 0.008, n=5, tint=t, caps=(False, False))
    for x in np.linspace(-1.18, 1.18, 13)[1:-1]:
        m.cyl('iron', (x, 0, 2.33), (x, 2.6, 2.33), 0.008, n=5, tint=t, caps=(False, False))
    for y in (0.1, 1.0, 1.9):
        m.box('iron', (2.3, 0.05, 0.02), (0, y, 2.33), bevel=0.003, tint=t)
    for x in (-0.12, 0.12):
        m.cyl('plain', (x, 2.6, 1.2), (x, 9, 1.2), 0.018, n=6, tint=(0.05, 0.045, 0.04))
    m.box('steel', (0.12, 0.2, 0.05), (1.1, 1.25, 0.4), None, 0.01, (1.6, 1.3, 0.8))
    return m


def lattice():
    """Folding gate in front of the shaft: one half, hinged at x = 0."""
    m = Model()
    w, h = 1.3, 2.7
    n = 6
    t = (1.05, 1.0, 0.95)
    for i in range(n + 1):
        x = 0.02 + (w - 0.04) * i / n
        m.box('iron', (0.022, h, 0.01), (x, h / 2 + 0.01, 0), bevel=0.002, tint=t)
    for y0 in np.arange(0.12, h - 0.45, 0.42):
        for i in range(n):
            a, b = 0.02 + (w - 0.04) * i / n, 0.02 + (w - 0.04) * (i + 1) / n
            for s in (-1, 1):
                p, q = np.array([a, y0 + (0 if s > 0 else 0.42), 0.007 * s]), np.array([b, y0 + (0.42 if s > 0 else 0), 0.007 * s])
                d = q - p
                m.box('iron', (np.linalg.norm(d), 0.016, 0.004), (p + q) / 2, turn(('z', math.degrees(math.atan2(d[1], d[0])))), 0, t)
    m.box('iron', (w, 0.05, 0.05), (w / 2, 0.02, 0), bevel=0.005, tint=t)
    m.box('iron', (0.03, 0.22, 0.05), (w - 0.03, 1.1, -0.02), None, 0.008, (1.6, 1.3, 0.8))
    return m


def bulb():
    return borrow('hanging_industrial_lamp', 620, None, tile=256)


def operating():
    """The big lamp over the chair. Bulb at y = 0."""
    m = Model()
    prof = [(0.62, 0.02), (0.6, 0.1), (0.5, 0.2), (0.32, 0.28), (0.1, 0.32), (0.06, 0.32)]
    m.lathe('enamel', prof, 22, tint=(1.5, 1.6, 1.5))
    m.lathe('steel', [(r * 0.97, h - 0.012) for r, h in prof], 22, tint=(1.9, 1.9, 1.8), flip=True)
    for k in range(6):
        a = math.radians(60 * k)
        m.lathe('plain', [(0, 0.05), (0.045, 0.06), (0.05, 0.1), (0.02, 0.14)], 8, at=(math.cos(a) * 0.33, 0.02, math.sin(a) * 0.33), tint=(0.8, 0.78, 0.65))
    m.tube('iron', [(0, 0.32, 0), (0, 0.55, 0), (0.12, 0.75, 0), (0.12, 1.45, 0)], 0.024, 8, PAINT)
    return m


# --- pipes along the vaults ----------------------------------------------------------------------
def runs(r):
    """What hangs from the ceiling of one room, in place."""
    m = Model()
    rid, h = r['id'], r['h']
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    if r.get('vault') and rid != 'chapel':
        along = r['vault'] == 'x'
        lo, hi = (x0, x1) if along else (z0, z1)
        mid = (z0 + z1) / 2 if along else (x0 + x1) / 2
        half = (z1 - z0) / 2 if along else (x1 - x0) / 2
        at = (lambda s, y, c: (s, y, c)) if along else (lambda s, y, c: (c, y, s))
        side = 1 if rid in ('south', 'west') else -1
        gaps = [g['x'] if along else g['z'] for g in P['gaps'] if g['room'] == rid]
        for off, rad, y, surf, t in ((0.62, 0.06, 2.72, 'iron', (1.1, 1.0, 0.95)), (0.8, 0.032, 2.66, 'steel', (1.3, 1.05, 0.8))):
            c = mid + side * off
            cut = sorted(gaps)
            a = lo
            for g in cut + [None]:
                b = hi if g is None else g - 0.75
                if b - a > 0.5:
                    if g is None:
                        m.tube(surf, [at(a, y, c), at(b, y, c)], rad, 10 if rad > 0.05 else 7, t)
                    else:
                        # Torn off, hanging.
                        m.tube(surf, [at(a, y, c), at(b - 0.5, y, c), at(b - 0.1, y - 0.05, c), at(b + 0.12, y - 0.32, c - side * 0.05)], rad, 10 if rad > 0.05 else 7, t)
                a = b + 1.55 if g is not None else b
            for s in np.arange(lo + 0.9, hi - 0.3, 1.875):
                if any(abs(s - g) < 1.0 for g in gaps):
                    continue
                top = r['h'] - r['rise'] + r['rise'] * math.sqrt(1 - (off / half) ** 2)
                m.box('iron', (0.012, top - y + 0.05, 0.03) if not along else (0.03, top - y + 0.05, 0.012), at(s, (top + y) / 2, c), bevel=0)
                m.cyl('iron', at(s - 0.018, y, c), at(s + 0.018, y, c), rad + 0.012, n=9)
            if rad > 0.05:
                for s in np.arange(lo + 1.8, hi - 1, 3.75):
                    if not any(abs(s - g) < 1.2 for g in gaps):
                        m.cyl('iron', at(s - 0.03, y, c), at(s + 0.03, y, c), rad + 0.026, n=10, tint=(0.8, 0.75, 0.7))
        # The wire to the lamps.
        m.tube('plain', [at(s, h - 0.02 - (0.12 if any(abs(s - g) < 0.9 for g in gaps) else 0), mid + 0.02 * math.sin(s * 3)) for s in np.linspace(lo + 0.05, hi - 0.05, int((hi - lo) / 0.8))], 0.008, 4, (0.07, 0.06, 0.05))
    if rid in ('wash', 'boiler', 'stores', 'morgue'):
        y = h - 0.42
        r0 = R('runs', rid)
        for k in range(2 if rid != 'boiler' else 3):
            z = z0 + (z1 - z0) * (0.12 + 0.76 * k / (1 if rid != 'boiler' else 2)) if rid != 'stores' else z0 + 0.3 + 0.2 * k
            m.tube('iron', [(x0, y - 0.1 * k, z), (x1, y - 0.1 * k, z)], 0.05 + 0.02 * (k == 1), 9, (1, 0.95, 0.9))
            for x in np.arange(x0 + 0.8, x1, 2.1):
                m.box('iron', (0.03, h - y + 0.1 * k, 0.012), (x, (h + y - 0.1 * k) / 2, z), bevel=0)
        if rid == 'wash':
            for x in (4.4, 6.4, 8.3):
                m.tube('steel', [(x, y, z0 + 0.84), (x, y - 0.3, z0 + 0.84), (x, y - 0.4, z0 + 0.9)], 0.02, 6, (1.4, 1.2, 0.9))
    if rid == 'ward':
        for s, x in ((1, x0 + 0.12), (-1, x1 - 0.12)):
            m.tube('iron', [(x, 2.95, z0), (x, 2.95, z1)], 0.03, 7, PAINT)
        for z in (-6.6, -2.2, 2.1):
            m.tube('plain', [(x, 3.5 + 0.02 * math.sin(x * 4), z + 0.16) for x in np.linspace(x0, x1, 14)], 0.007, 4, (0.07, 0.06, 0.05))
    # Laths and wire left hanging out of the holes in the ceiling.
    for g in P['gaps']:
        if g['room'] != rid:
            continue
        q = R('gap', g['id'])
        for k in range(6):
            a = q.uniform(0, 6.28)
            d = 0.55
            p = np.array([g['x'] + math.cos(a) * d, h + 0.02, g['z'] + math.sin(a) * d * 0.9])
            if r.get('vault'):
                along = r['vault'] == 'x'
                half = ((z1 - z0) if along else (x1 - x0)) / 2
                c = (p[2] - (z0 + z1) / 2) if along else (p[0] - (x0 + x1) / 2)
                p[1] = h - r['rise'] + r['rise'] * math.sqrt(max(0, 1 - (c / half) ** 2)) + 0.03
            l = q.uniform(0.35, 0.8)
            dirn = np.array([-math.cos(a) * 0.5, -q.uniform(0.35, 1.1), -math.sin(a) * 0.5])
            dirn /= np.linalg.norm(dirn)
            e = p + dirn * l
            side = np.cross(dirn, [0, 1, 0])
            side /= np.linalg.norm(side)
            up = np.cross(side, dirn)
            m.box('timber', (l, 0.012, 0.035), (p + e) / 2, np.stack([dirn, up, side], 1), 0.001, (0.85, 0.8, 0.75), grain=0)
        w = np.array([g['x'] + q.uniform(-0.3, 0.3), h + 0.2, g['z'] + q.uniform(-0.3, 0.3)])
        m.tube('plain', [w, w - [0.05, 0.5, 0], w - [-0.06, 0.95, 0.04], w - [0.02, 1.25, -0.05]], 0.008, 4, (0.06, 0.05, 0.045), soft=2)
    return m


crate = lambda: borrow('wooden_crate_01', 620, (0.94, 0.5, 0.52), tile=256)
KINDS = {
    'bed0': (lambda: bed(0), 'bed'), 'bed1': (lambda: bed(1), 'bed'), 'bed2': (lambda: bed(2), 'bed'), 'cot': (cot, 'cot'), 'gurney': (gurney, 'gurney'), 'gurneyC': (lambda: gurney(True), 'gurney'),
    'stand': (lambda: borrow('painted_wooden_nightstand', 470, (0.46, 0.68, 0.44), tile=256), 'stand'), 'chair': (lambda: borrow('painted_wooden_chair_02', 760, (0.46, 0.95, 0.5), tile=512), 'chair'),
    'stool': (lambda: borrow('painted_wooden_stool', 500, (0.38, 0.6, 0.4), tile=256), 'stool'), 'bench': (lambda: borrow('painted_wooden_bench', 630, (1.24, 0.9, 0.48), tile=512), 'bench'),
    'cabinet': (lambda: borrow('painted_wooden_cabinet', 1300, (1.12, 1.02, 0.54), tile=512), 'cabinet'), 'dresser': (lambda: borrow('painted_wooden_cabinet_02', 966, (0.68, 1.95, 0.5), tile=512), 'dresser'),
    'index': (lambda: borrow('vintage_wooden_drawer_01', 1100, (0.95, 0.92, 0.5), tile=512), 'index'), 'shelf': (lambda: borrow('wooden_bookshelf_worn', 1400, (1.02, 2.0, 0.4), tile=512).take(borrow('book_encyclopedia_set_01', 520, None, keep='book0', tile=128), (-0.4, 0.92, 0.02), scale=1.2).take(borrow('wicker_basket_01', 380, (0.4, 0.14, 0.3), tile=256), (0.15, 1.36, 0.0)), 'shelf'),
    'rack': (lambda: borrow('worn_metal_rack', 1100, (0.95, 1.85, 0.48), tile=512).take(borrow('wooden_military_crate', 420, (0.62, 0.24, 0.32), tile=512), (-0.08, 0.98, 0)).take(borrow('metal_jug', 260, (0.17, 0.25, 0.17), tile=128), (0.3, 0.54, 0), tint=(0.44, 0.4, 0.34)), 'rack'),
    'crate': (crate, 'crate'), 'arms': (lambda: borrow('wooden_military_crate', 1300, (1.2, 0.54, 0.52), tile=512), 'arms'), 'barrel': (lambda: borrow('wine_barrel_01', 760, (0.68, 0.95, 0.68), tile=512), 'barrel'),
    'clock': (lambda: borrow('vintage_grandfather_clock_01', 1300, (0.56, 2.1, 0.38), tile=512), 'clock'), 'trolley0': (lambda: trolley(0), 'trolley'), 'trolley1': (lambda: trolley(1), 'trolley'),
    'wheelchair': (lambda: borrow('wheelchair_01', 3400, (0.7, 1.0, 1.02), tile=512), 'wheelchair'), 'desk': (desk, 'desk'), 'opchair': (opchair, 'opchair'), 'slab': (slab, 'slab'), 'slabC': (lambda: slab(True), 'slab'),
    'tub': (tub, 'tub'), 'sinks': (sinks, 'sinks'), 'sinksS': (lambda: sinks(True), 'sinks'), 'screen': (screen, 'screen'), 'column': (column, 'column'), 'drawers': (drawers, 'drawers'), 'boiler': (boiler, 'boiler'),
    'engine': (engine, 'engine'), 'board': (board, 'board'), 'bench2': (bench2, 'bench2'), 'coal': (coal, 'coal'), 'machine': (machine, 'machine'), 'pew': (pew, 'pew'), 'altar': (altar, 'altar'),
    'rocker': (lambda: borrow('Rockingchair_01', 1500, (0.7, 1.08, 0.95), tile=512), 'rocker'), 'stove': (stove, 'stove'), 'jars': (jars, 'jars'), 'bucket': (lambda: borrow('wooden_bucket_01', 520, (0.34, 0.5, 0.33), tile=256), 'bucket'),
    'sheet': (sheet, 'sheet'), 'papers': (papers, 'papers'), 'lantern': (lantern, 'lantern'), 'candles': (candles, 'candles'), 'bust': (bust, 'bust'), 'copper': (copper, 'copper'),
    'basket': (lambda: borrow('wicker_basket_01', 760, (0.66, 0.36, 0.46), tile=256), 'basket'), 'rubble': (rubble, 'rubble'), 'bag': (bag, 'bag'), 'crutch': (lambda: borrow('vintage_crutches_01', 420, None, keep='crutch01', tile=256), 'crutch'),
    # Not furniture: the view moves these.
    'door': (lambda: leaf(1.08, 2.08), None), 'swing': (lambda: leaf(0.94, 2.27, True), None), 'iron1': (lambda: plate(0.98, 1.98, True), None), 'iron15': (lambda: plate(1.48, 2.18), None), 'iron09': (lambda: plate(0.89, 2.28), None),
    'gateL': (lambda: bars(1.09, 2.3, 0), None), 'gateR': (lambda: bars(1.09, 2.3, 1), None), 'heap': (heap, None), 'plank': (plank, None), 'cage': (cage, None), 'lattice': (lattice, None), 'bulb': (bulb, None), 'operating': (operating, None),
}
KINDS.update(plant.KINDS)
FLOORLESS = plant.FLOORLESS | {'plank', 'bulb', 'operating', 'door', 'swing', 'iron1', 'iron15', 'iron09', 'gateL', 'gateR', 'lattice', 'cage', 'papers'}


def place():
    """kind -> spots. Beds and trolleys come in more than one state."""
    out = {k: [] for k in KINDS}
    beds = 0
    for b in P['props']:
        k = b['kind']
        if k in ('body', 'cloth'):
            continue
        if k == 'bed':
            k = 'bed2' if b.get('dead') else ['bed0', 'bed1', 'bed2', 'bed1', 'bed0'][beds % 5]
            beds += 1
        elif k == 'trolley':
            k = 'trolley' + str(b['id'] % 2)
        elif k in ('gurney', 'slab') and b.get('covered'):
            k += 'C'
        elif k == 'sinks' and b.get('short'):
            k = 'sinksS'
        elif k == 'tonic':
            k += '-' + b['what']
        out[k].append(dict(id=b['id'], room=b['room'], x=b['x'], z=b['z'], y=b.get('y') or 0, turn=b['turn'], scale=b.get('scale') or 1))
    for r in P['rooms']:
        out['runs-' + r['id']] = [dict(room=r['id'], x=0, z=0, y=0, turn=0, scale=1)]
    return out


if __name__ == '__main__':
    os.makedirs(work, exist_ok=True)
    store = work + '/things.pkl'
    old = pickle.load(open(store, 'rb')) if only and os.path.exists(store) else dict(mesh={}, tiles={})
    TILES.update(old['tiles'])
    total = 0
    todo = {k: v[0] for k, v in KINDS.items()}
    todo.update({'runs-' + r['id']: (lambda r=r: runs(r)) for r in P['rooms']})
    for k, make in todo.items():
        if only and k not in only and not (k.startswith('runs') and 'runs' in only):
            continue
        m = make()
        if not m.parts:
            continue
        ground(m, floor=k not in FLOORLESS and not k.startswith('runs'), rays=28)
        old['mesh'][k] = merged(m)
        n = sum(len(p['f']) for p in old['mesh'][k])
        total += n
        print(k, n, 'triangles', {p['surf'][:24]: len(p['f']) for p in old['mesh'][k]}, flush=True)
    old['tiles'] = TILES
    spots = place()
    old['place'] = {k: v for k, v in spots.items() if k in old['mesh'] and v}
    pickle.dump(old, open(store, 'wb'))
    print('all', total)
