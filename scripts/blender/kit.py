"""Small modelling toolkit on top of bpy: cloth shells, lathes, straps, boxes.

Everything returns a Part: numpy verts, faces, and per-face material slots.
Boxes and lathes are dense enough to bake from; the low-poly mesh is
decimated from the same surface, so silhouettes always match.
"""
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make(name, verts, faces, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate(clean_customdata=False)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def data(ob):
    """Evaluated vertices and faces, modifiers applied."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    f = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    return v.reshape(-1, 3), f


def select(verts, faces, keep):
    """Sub-mesh of the given faces. Returns verts, faces, original indices."""
    used = np.unique([i for f in keep for i in faces[f]])
    back = {int(o): n for n, o in enumerate(used)}
    return verts[used].copy(), [tuple(back[i] for i in faces[f]) for f in keep], used


def normals(verts, faces):
    n = np.zeros_like(verts)
    for f in faces:
        p = verts[list(f)]
        c = np.zeros(3)
        for i in range(len(f)):
            a, b = p[i] - p[0], p[(i + 1) % len(f)] - p[0]
            c += np.cross(a, b)
        n[list(f)] += c
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def boundary(faces):
    """Ordered open edge loops."""
    count = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            count.setdefault((min(a, b), max(a, b)), []).append((a, b))
    nxt = {e[0][0]: e[0][1] for e in count.values() if len(e) == 1}
    loops = []
    while nxt:
        start = cur = next(iter(nxt))
        loop = []
        while cur in nxt:
            loop.append(cur)
            cur = nxt.pop(cur)
        loops.append(loop)
    return loops


def smooth(verts, faces, times=1, amount=0.5, pin=None):
    n = len(verts)
    pairs = np.array([(a, b) for f in faces for a, b in zip(f, f[1:] + f[:1])])
    pairs = np.concatenate([pairs, pairs[:, ::-1]])
    v = verts.copy()
    deg = np.bincount(pairs[:, 0], minlength=n)[:, None]
    for _ in range(times):
        acc = np.zeros_like(v)
        np.add.at(acc, pairs[:, 0], v[pairs[:, 1]])
        d = (acc / np.maximum(deg, 1) - v) * amount
        if pin is not None:
            d[pin] = 0
        v += d
    return v


def box(size, bevel=0.012, segments=3, taper=0.0, divide=1):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for p in bm.verts:
        k = 1 - taper * (p.co.z + 0.5)
        p.co = Vector((p.co.x * size[0] * k, p.co.y * size[1] * k, p.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=segments, profile=0.6, affect='EDGES')
    if divide > 1:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=divide - 1, use_grid_fill=True)
    v = np.array([p.co[:] for p in bm.verts])
    f = [tuple(q.index for q in p.verts) for p in bm.faces]
    bm.free()
    return v, f


def lathe(profile, n=32, squash=(1, 1), axis='z', cap=False):
    """profile: [(radius, height)]. Optional ellipse squash (x, y)."""
    v, f = [], []
    for r, h in profile:
        for i in range(n):
            a = 2 * np.pi * i / n
            v.append((np.cos(a) * r * squash[0], np.sin(a) * r * squash[1], h))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n
            f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    if cap:
        f.append(tuple(range(n))[::-1])
        f.append(tuple((len(profile) - 1) * n + i for i in range(n)))
    v = np.array(v)
    if axis == 'x':
        v = v[:, [2, 0, 1]]
    elif axis == 'y':
        v = v[:, [1, 2, 0]]
    return v, f


def place(part, pos=(0, 0, 0), rot=(0, 0, 0), scale=1):
    v, f = part
    m = Matrix.Translation(Vector(pos)) @ _euler(rot)
    m3 = np.array(m.to_3x3())
    return v * scale @ m3.T + np.array(pos), f


def _euler(rot):
    from mathutils import Euler
    return Euler(rot, 'XYZ').to_matrix().to_4x4()


def join(*parts):
    v, f, n = [], [], 0
    for pv, pf in parts:
        v.append(pv)
        f += [tuple(i + n for i in q) for q in pf]
        n += len(pv)
    return np.concatenate(v), f


def tree(verts, faces):
    return BVHTree.FromPolygons([Vector(p) for p in verts], [list(f) for f in faces])


def curve(points, step=0.01):
    """Catmull-Rom through points, resampled at about `step` metres."""
    p = np.array(points, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for i in range(1, len(p) - 2):
        n = max(2, int(np.linalg.norm(p[i + 1] - p[i]) / step))
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return np.array(out)


def strap(points, width, thick, surface=None, lift=0.004, centre=None, step=0.012, closed=False, slack=0.0):
    """A flat leather band following a path, laid on a surface if given."""
    path = curve(list(points) + ([points[0]] if closed else []), step)
    if closed:
        path = path[:-1]
    n = len(path)
    nor = np.zeros((n, 3))
    for i, p in enumerate(path):
        if surface is not None:
            loc, normal, _, _ = surface.find_nearest(Vector(p))
            c = np.zeros(3) if centre is None else np.array(centre)
            q = np.array(loc)
            m = np.array(normal)
            if m @ (q - np.array([c[0], c[1], q[2]])) < 0:
                m = -m
            nor[i] = m
            path[i] = q + m * lift
        else:
            nor[i] = (0, 0, 1)
    if surface is not None:
        # Leather bridges the folds instead of sinking into each one: pull
        # the path taut, then push it back out wherever it cuts the cloth.
        for turn in range(26):
            mid = (np.roll(path, 1, 0) + np.roll(path, -1, 0)) / 2
            if not closed:
                mid[[0, -1]] = path[[0, -1]]
            path = path + (mid - path) * 0.6
            for i, p in enumerate(path):
                loc, normal, _, _ = surface.find_nearest(Vector(p))
                q, m = np.array(loc), np.array(normal)
                if m @ nor[i] < 0:
                    m = -m
                d = (p - q) @ m
                if d < lift:
                    path[i] = p + m * (lift - d)
                nor[i] = nor[i] * 0.7 + m * 0.3
            nn = nor + np.roll(nor, 1, 0) + np.roll(nor, -1, 0)
            if not closed:
                nn[[0, -1]] = nor[[0, -1]]
            nor = nn / np.linalg.norm(nn, axis=1, keepdims=True)
    tan = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    if not closed:
        tan[0], tan[-1] = path[1] - path[0], path[-1] - path[-2]
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    side = np.cross(nor, tan)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    section = [(-0.5, 0), (-0.5, 0.7), (-0.38, 1), (0.38, 1), (0.5, 0.7), (0.5, 0)]
    v = np.array([path + side * a * width + nor * b * thick for a, b in section]).transpose(1, 0, 2).reshape(-1, 3)
    k = len(section)
    f = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for a in range(k):
            b = (a + 1) % k
            f.append((i * k + a, i * k + b, j * k + b, j * k + a))
    if not closed:
        f.append(tuple(range(k))[::-1])
        f.append(tuple((n - 1) * k + a for a in range(k)))
    return v, f


def tube(points, radius, n=10, step=0.02, closed=False):
    path = curve(points, step)
    r = np.interp(np.linspace(0, 1, len(path)), np.linspace(0, 1, len(np.atleast_1d(radius))), np.atleast_1d(radius)) if np.ndim(radius) else np.full(len(path), radius)
    tan = np.gradient(path, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    up = np.array([0, 0, 1.0]) if abs(tan[0][2]) < 0.9 else np.array([1.0, 0, 0])
    v, f = [], []
    for p, t, q in zip(path, tan, r):
        a = np.cross(t, up)
        a /= np.linalg.norm(a)
        b = np.cross(t, a)
        up = -np.cross(t, a) if False else up
        for i in range(n):
            g = 2 * np.pi * i / n
            v.append(p + (a * np.cos(g) + b * np.sin(g)) * q)
    m = len(path)
    for i in range(m - 1):
        for k in range(n):
            j = (k + 1) % n
            f.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    f.append(tuple(range(n))[::-1])
    f.append(tuple((m - 1) * n + k for k in range(n)))
    return np.array(v), f


def fix(part):
    """Consistent outward normals."""
    v, f = part
    ob = make('fix', v, f)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.verts.ensure_lookup_table()
    out = np.array([p.co[:] for p in bm.verts]), [tuple(q.index for q in p.verts) for p in bm.faces]
    bm.free()
    bpy.data.objects.remove(ob)
    return out


def subdivide(part, levels=1, simple=False):
    ob = make('sub', *part)
    m = ob.modifiers.new('s', 'SUBSURF')
    m.levels = m.render_levels = levels
    if simple:
        m.subdivision_type = 'SIMPLE'
    out = data(ob)
    bpy.data.objects.remove(ob)
    return out


def drape(part, body, pins, frames=40, bend=0.5, tension=25, shrink=0.0, gravity=1.0, thickness=0.006, quality=6):
    """Let a garment settle on the body. pins: vertex weights 0..1."""
    scene = bpy.context.scene
    b = make('collider', *body)
    c = b.modifiers.new('c', 'COLLISION')
    b.collision.thickness_outer = thickness
    b.collision.cloth_friction = 12
    ob = make('garment', *part)
    g = ob.vertex_groups.new(name='pin')
    for i, w in enumerate(pins):
        if w > 0:
            g.add([i], float(w), 'REPLACE')
    m = ob.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = quality
    s.mass = 0.35
    s.tension_stiffness = s.compression_stiffness = tension
    s.shear_stiffness = 6
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 8
    s.vertex_group_mass = 'pin'
    s.pin_stiffness = 1
    s.shrink_min = shrink
    s.effector_weights.gravity = gravity
    m.collision_settings.distance_min = thickness
    m.collision_settings.collision_quality = 3
    m.point_cache.frame_end = frames
    scene.frame_start, scene.frame_end = 1, frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    out = data(ob)
    bpy.data.objects.remove(ob)
    bpy.data.objects.remove(b)
    scene.frame_set(1)
    return out


def light_rig():
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.7, 0.8, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    s = bpy.data.lights.new('sun', 'SUN')
    s.energy = 3.2
    s.angle = 0.1
    o = bpy.data.objects.new('sun', s)
    o.rotation_euler = (0.85, 0.2, 0.9)
    bpy.context.scene.collection.objects.link(o)


def shot(path, eye, look, lens=60, size=(500, 700), samples=12):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    cam.lens = lens
    ob = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(ob)
    ob.location = eye
    ob.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = ob
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = path
    sc.view_settings.view_transform = 'Standard'
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(ob)
