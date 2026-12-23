"""A hand worth looking at: the sculpted arm from Blender's Human Base Meshes
(CC0, Blender Studio and its community), given joints, weights and a grip.

ASHLINE_BASE points at human_base_meshes_bundle.blend (demo assets on blender.org).
Everything is kept in a frame of the hand's own: fingers to +X, out of the palm +Y,
index side +Z, metres. The same numbers make a left hand and a right one.
"""
import os
from flesh import *
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

unit = lambda q: np.asarray(q, float) / np.linalg.norm(q)
QS = ('index', 'middle', 'ring', 'pinky')
SCALE = 1.05
# Read off the creases of the sculpt, in centimetres across and along the hand.
MID, AHEAD, SIDE = np.array([0.391, -0.1135, 0.801]), np.array([0.57198106, -0.24397056, -0.78314496]), np.array([-0.02833868, -0.96005165, 0.27838416])
PLAN = dict(index=[(1.62, 0.05), (2.72, 4.0), (3.2, 5.65)], middle=[(-0.72, 0.9), (0.0, 5.5), (0.22, 7.5)], ring=[(-2.88, 0.8), (-2.76, 5.0), (-2.7, 6.8)], pinky=[(-5.0, 0.1), (-5.95, 3.65), (-6.55, 5.05)])
TIPS = dict(middle=(0.433, -0.144, 0.717), ring=(0.426, -0.113, 0.712), index=(0.419, -0.168, 0.741), pinky=(0.425, -0.064, 0.721), thumb=(0.368, -0.177, 0.804))
DEEP = dict(index=0.0100, middle=0.0108, ring=0.0098, pinky=0.0088)
THICK = dict(index=(0.0098, 0.0086, 0.0078), middle=(0.0100, 0.0088, 0.0080), ring=(0.0095, 0.0084, 0.0077), pinky=(0.0084, 0.0074, 0.0068))
BONE = ['fore', 'hand'] + [f'{q}{k}' for q in ('thumb',) + QS for k in '123']


def levels(path):
    """The left arm of the sculpted man at every fineness."""
    if os.path.exists(path):
        z = np.load(path)
        return {k: (z[f'v{k}'], z[f'f{k}']) for k in (1, 2, 3)}
    bpy.ops.wm.open_mainfile(filepath=os.environ['ASHLINE_BASE'], load_ui=False, use_scripts=False)
    sc = bpy.data.scenes.new('arm')
    bpy.context.window.scene = sc
    o = bpy.data.objects['GEO-body_male_realistic']
    sc.collection.objects.link(o)
    o.location, o.rotation_euler, o.hide_viewport = (0, 0, 0), (0, 0, 0), False
    out = {}
    for k in (1, 2, 3):
        for m in o.modifiers:
            if m.type == 'MULTIRES':
                m.levels = k
        bpy.context.view_layer.update()
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        v = np.zeros(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3)
        f = np.zeros(len(me.polygons) * 4, np.int32)
        me.polygons.foreach_get('vertices', f)
        f = f.reshape(-1, 4)
        f = f[((v[:, 0] > 0.2) & (v[:, 2] > 0.5))[f].all(1)]
        used, back = np.unique(f, return_inverse=True)
        out[k] = (v[used].astype(float), back.reshape(-1, 4))
    np.savez_compressed(path, **{f'v{k}': a for k, (a, _) in out.items()}, **{f'f{k}': b for k, (_, b) in out.items()})
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return out


def along(v, f, start, far):
    """How far every point is from `start`, over the skin."""
    import heapq
    e = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]], f[:, [0, 2]], f[:, [1, 3]]]), 1), axis=0)
    l = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
    nb = [[] for _ in v]
    for (a, b), q in zip(e.tolist(), l.tolist()):
        nb[a].append((b, q))
        nb[b].append((a, q))
    d = np.full(len(v), 1e9)
    d[start] = 0
    heap = [(0.0, int(start))]
    while heap:
        k, a = heapq.heappop(heap)
        if k > d[a] or k > far:
            continue
        for b, q in nb[a]:
            if k + q < d[b]:
                d[b] = k + q
                heapq.heappush(heap, (k + q, b))
    return d


class Limb:
    def __init__(self, cache):
        lv = levels(cache)
        out = np.cross(SIDE, AHEAD)
        flat = np.stack([SIDE, AHEAD, out])
        # First in centimetres of the plan, to find the joints.
        v, f = lv[2]
        p = (v - MID) @ flat.T * 100
        up = Mesh(v, f).normals() @ flat.T
        J, self.half = {}, {}
        for q in QS:
            tip = int(np.argmin(np.linalg.norm(v - np.array(TIPS[q]), axis=1)))
            mine = along(v, f, tip, 0.085) < 0.082
            joints = []
            for k, (x, y) in enumerate(PLAN[q]):
                if k == 0:
                    # Under the knuckle: straight down from the back of the hand.
                    near = (np.hypot(p[:, 0] - x, p[:, 1] - y) < 0.35) & (up[:, 2] > 0.5)
                    joints.append(np.array([x, y, p[near][:, 2].mean() - DEEP[q] * 100]))
                else:
                    a = unit(np.array([*PLAN[q][min(k + 1, 2)], 0]) - [*PLAN[q][k - 1 if k == 2 else k], 0]) if k < 2 else unit(np.array([*PLAN[q][2], 0]) - [*PLAN[q][1], 0])
                    ring = mine & (np.abs((p - [x, y, 0]) @ a) < 0.12)
                    c = p[ring]
                    joints.append((c.min(0) + c.max(0)) / 2)
            joints.append(p[tip])
            J[q] = joints
        # The thumb lies on its side.
        tip = int(np.argmin(np.linalg.norm(v - np.array(TIPS['thumb']), axis=1)))
        d = along(v, f, tip, 0.07)
        ring = lambda a: p[np.abs(d - a) < 0.0022].mean(0)
        J['thumb'] = [np.array([0.15, -6.35, 0.9]), np.array([2.95, -4.15, -0.55]), ring(0.0325), p[tip]]
        # The wrist, and the way to the elbow.
        around = lambda z: (lambda c: (c.min(0) + c.max(0)) / 2)(p[np.abs(v[:, 2] - z) < 0.003])
        W, E = around(0.878), around(1.04)
        cm = lambda q: np.stack([np.asarray(q)[..., 1], -np.asarray(q)[..., 2], np.asarray(q)[..., 0]], -1) * 0.01 * SCALE
        J = {q: [cm(a) for a in js] for q, js in J.items()}
        self.centre = (J['middle'][0] + J['ring'][0]) / 2 - [0.02, 0, 0]
        self.J = {q: np.array([a - self.centre for a in js]) for q, js in J.items()}
        self.W, self.E = cm(W) - self.centre, cm(E) - self.centre
        # These numbers are mirrored, so the faces turn round with them.
        self.lv = {k: (cm((a - MID) @ flat.T * 100) - self.centre, b[:, ::-1]) for k, (a, b) in lv.items()}
        # Hinges: a finger bends in the plane it already lies bent in.
        self.H = {}
        for q in QS:
            M, P, D, T = self.J[q]
            h = unit(np.cross(P - M, T - P))
            lie = unit(np.cross(unit(T - M), [0, 1.0, 0]))
            self.H[q] = unit(0.5 * h + 0.5 * lie)
        n = Mesh(*self.lv[2]).normals()
        t = self.J['thumb']
        a = unit(t[3] - t[2])
        q = self.lv[2][0] - (t[3] - a * 0.009)
        nail = (np.linalg.norm(q, axis=1) < 0.013) & (n[:, 2] > 0.55) & (np.abs(q @ a) < 0.004)
        self.nail = unit(n[nail].sum(0) - a * (n[nail].sum(0) @ a))
        self.H['thumb'] = unit(np.cross(self.nail, a))
        self.w = self.heat()

    def rest(self):
        """Every bone as (from, to)."""
        out = dict(fore=(self.E, self.W))
        for q in QS:
            out['meta_' + q] = (self.W + (self.J[q][0] - self.W) * 0.12, self.J[q][0])
        for q in ('thumb',) + QS:
            for k in range(3):
                out[f'{q}{k + 1}'] = (self.J[q][k], self.J[q][k + 1])
        return out

    def heat(self):
        """Blender's own bone heat on the coarse arm; back to the finest by position."""
        v, f = self.lv[1]
        ob = kit.make('arm', v, [tuple(q) for q in f])
        ar = bpy.data.objects.new('rig', bpy.data.armatures.new('rig'))
        bpy.context.scene.collection.objects.link(ar)
        bpy.context.view_layer.objects.active = ar
        bpy.ops.object.mode_set(mode='EDIT')
        for n, (a, b) in self.rest().items():
            e = ar.data.edit_bones.new(n)
            e.head, e.tail = Vector(a), Vector(b)
        bpy.ops.object.mode_set(mode='OBJECT')
        for o in bpy.data.objects:
            o.select_set(o in (ob, ar))
        bpy.context.view_layer.objects.active = ar
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        names = {g.index: g.name for g in ob.vertex_groups}
        w = np.zeros((len(v), len(BONE)))
        for i, q in enumerate(ob.data.vertices):
            for g in q.groups:
                n = names[g.group]
                w[i, BONE.index('hand' if n.startswith('meta') else n)] += g.weight
        for o in (ob, ar):
            bpy.data.objects.remove(o)
        lost = w.sum(1) < 0.01
        print('bone heat', len(v), 'points,', int(lost.sum()), 'without', flush=True)
        if lost.any():
            t = tree_of(v[~lost])
            some = np.nonzero(~lost)[0]
            for i in np.nonzero(lost)[0]:
                w[i] = w[some[t.find(Vector(v[i]))[1]]]
        # Knuckles, not rubber.
        w = w ** 1.7
        w /= w.sum(1, keepdims=True)
        return self.over(v, f, w, self.lv[2][0])

    @staticmethod
    def spots(v, f, at):
        """The nearest place on a mesh for every point: three corners and their shares."""
        tri = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
        t = BVHTree.FromPolygons(v.tolist(), tri.tolist())
        hit = [t.find_nearest(Vector(q)) for q in at]
        c = tri[[h[2] for h in hit]]
        q = np.array([h[0][:] for h in hit])
        a, b, d = v[c[:, 0]], v[c[:, 1]], v[c[:, 2]]
        n = np.cross(b - a, d - a)
        nn = np.maximum((n * n).sum(1), 1e-20)
        u = (np.cross(b - q, d - q) * n).sum(1) / nn
        w = (np.cross(d - q, a - q) * n).sum(1) / nn
        return c, np.clip(np.stack([u, w, 1 - u - w], 1), 0, 1), q

    def over(self, v, f, w, at):
        c, k, _ = self.spots(v, f, at)
        return (w[c] * k[..., None]).sum(1)

    # --- a pose -----------------------------------------------------------------
    def bones(self, bends, thumb, arm, spread=(0, 0, 0, 0), roll=(0, 0, 0, 0)):
        """bends: three angles a finger, from the straight hand; spread: sideways,
        towards the index. thumb: way of its first bone, way of its nail, two bends.
        arm: way from the wrist to the elbow. Returns name -> (turn, from, to)."""
        frame = lambda d, h: (lambda x, z: np.stack([x, z, np.cross(x, z)], 1))(unit(d), unit(h - unit(d) * (h @ unit(d))))
        out = dict(hand=(np.eye(3), np.zeros(3), np.zeros(3)))
        ends = {}

        def chain(q, ways, hinge):
            js, at = self.J[q], self.J[q][0]
            ends[q] = [at]
            for k, d in enumerate(ways):
                R = frame(d, hinge) @ frame(js[k + 1] - js[k], self.H[q]).T
                out[f'{q}{k + 1}'] = (R, js[k], at)
                at = at + R @ (js[k + 1] - js[k])
                ends[q].append(at)

        for q, (a1, a2, a3), s, r in zip(QS, bends, spread, roll):
            d = self.J[q][1] - self.J[q][0]
            b = unit([d[0], 0, d[2]])
            c, k = np.cos(s), np.sin(s)
            b = np.array([b[0] * c - b[2] * k, 0, b[0] * k + b[2] * c])
            y = np.array([0, 1.0, 0])
            h = unit(np.cross(b, y))
            y = np.cross(h, b)
            if r:
                h = h * np.cos(r) + y * np.sin(r)
                y = np.cross(h, b)
            ways = [b * np.cos(a) + y * np.sin(a) for a in np.cumsum([a1, a2, a3])]
            chain(q, ways, h)
        way, nail, t2, t3 = thumb
        way = unit(way)
        h = unit(np.cross(nail, way))
        y = np.cross(h, way)
        chain('thumb', [way * np.cos(a) + y * np.sin(a) for a in np.cumsum([0, t2, t3])], h)
        a, b = unit(self.E - self.W), unit(arm)
        x = np.cross(a, b)
        s, c = np.linalg.norm(x), a @ b
        K = np.array([[0, -x[2], x[1]], [x[2], 0, -x[0]], [-x[1], x[0], 0]])
        out['fore'] = (np.eye(3) + K + K @ K * ((1 - c) / max(s * s, 1e-12)), self.W, self.W)
        ends['elbow'] = self.W + out['fore'][0] @ (self.E - self.W)
        return out, ends

    def grip(self, solid, bends, most, spread=(0, 0, 0, 0), squeeze=0.0022):
        """Close every finger, joint after joint, until it lies on `solid` = (v, tris).
        bends: where each starts; most: how far each joint may go."""
        gap = self.gap(solid)
        out = [list(b) for b in bends]
        arm = self.E - self.W
        for i, q in enumerate(QS):
            for k in range(3):
                while out[i][k] < most[i][k]:
                    out[i][k] += np.pi / 180
                    _, e = self.bones(out, ((1, 0, 0), (0, 0, 1), 0, 0), arm, spread)
                    a, b = e[q][k], e[q][k + 1]
                    if min(gap(a + (b - a) * s) for s in ((0.5, 0.75, 1), (0.7, 1), (0.4, 0.7))[k]) < THICK[q][k] * SCALE - squeeze:
                        break
        return out

    @staticmethod
    def gap(solid):
        """How far outside a solid a point is."""
        t = BVHTree.FromPolygons(np.asarray(solid[0]).tolist(), np.asarray(solid[1]).tolist())

        def of(p):
            at, n, _, d = t.find_nearest(Vector(p))
            return d if (Vector(p) - at) @ n >= 0 else -d

        return of

    def reach(self, q, solid, to, start, squeeze=0.0015):
        """Bend one finger until its pad is at `to` and nothing of it is in the solid.
        Returns three bends and a spread, in radians."""
        gap, i, arm = self.gap(solid), QS.index(q), self.E - self.W

        def cost(x):
            b = [(0, 0, 0)] * 4
            b[i] = x[:3]
            s = [0] * 4
            s[i] = x[3]
            _, e = self.bones(b, ((1, 0, 0), (0, 0, 1), 0, 0), arm, s)
            e = e[q]
            pad = e[2] + (e[3] - e[2]) * 0.55
            c = np.sum((pad - to) ** 2) * 1e6
            for k in range(3):
                for u in (0.2, 0.5, 0.8) if k < 2 else (0.3, 0.6):
                    c += (max(0, THICK[q][k] * SCALE - squeeze - gap(e[k] + (e[k + 1] - e[k]) * u)) * 1000) ** 2 * 1.5
            # The last joint follows the middle one; nobody bends a finger back.
            c += 40 * (x[2] - 0.55 * x[1]) ** 2 + 400 * sum(min(0, a) ** 2 for a in x[:3]) + 30 * x[3] ** 2 + 200 * max(0, x[1] - 1.75) ** 2
            return c

        x, h = np.array(start, float), 0.25
        best = cost(x)
        while h > 0.004:
            some = False
            for k in range(4):
                for s in (h, -h):
                    y = x.copy()
                    y[k] += s
                    c = cost(y)
                    if c < best - 1e-9:
                        x, best, some = y, c, True
            h *= 1 if some else 0.5
        return x, best

    def lay(self, solid, to, start, squeeze=0.0012):
        """Put the pad of the thumb on `to`, with the thumb along the solid and not
        in it. start: way, nail, two bends in degrees; so comes the answer."""
        gap, arm, thick = self.gap(solid), self.E - self.W, np.array([0.0135, 0.0112, 0.0092]) * SCALE
        w0, n0 = unit(np.asarray(start[0], float)), unit(np.asarray(start[1], float))
        u = unit(np.cross(w0, n0))
        v = np.cross(u, w0)

        def read(x):
            way = unit(w0 + x[0] * u + x[1] * v)
            n = unit(n0 - way * (n0 @ way))
            return way, n * np.cos(x[2]) + np.cross(way, n) * np.sin(x[2]), x[3], x[4]

        def cost(x):
            _, e = self.bones([(0, 0, 0)] * 4, read(x), arm)
            e = e['thumb']
            c = np.sum((e[2] + (e[3] - e[2]) * 0.6 - to) ** 2) * 1e6
            for k, some in enumerate(((0.6, 0.85), (0.15, 0.5, 0.85), (0.2, 0.55, 0.85))):
                for s in some:
                    c += (max(0, thick[k] - squeeze - gap(e[k] + (e[k + 1] - e[k]) * s)) * 1000) ** 2 * 2
            lo, hi = np.array([-0.05, -0.05]), np.array([0.9, 1.0])
            b = np.array(x[3:])
            return c + 60 * (x[0] ** 2 + x[1] ** 2) + 12 * x[2] ** 2 + 500 * (np.maximum(0, lo - b) ** 2 + np.maximum(0, b - hi) ** 2).sum() + 8 * (b ** 2).sum()

        x = np.array([0, 0, 0, np.radians(start[2]), np.radians(start[3])])
        best, h = cost(x), 0.3
        while h > 0.003:
            some = False
            for k in range(5):
                for s in (h, -h):
                    y = x.copy()
                    y[k] += s
                    c = cost(y)
                    if c < best - 1e-9:
                        x, best, some = y, c, True
            h *= 1 if some else 0.5
        way, nail, a, b = read(x)
        return (way, nail, np.degrees(a), np.degrees(b)), best

    def pose(self, bones):
        """The finest arm in that pose: turned as solid joints, then eased."""
        v, f = self.lv[2]
        me = bpy.data.meshes.new('cage')
        me.from_pydata(v.tolist(), [], f.tolist())
        ob = bpy.data.objects.new('cage', me)
        bpy.context.scene.collection.objects.link(ob)
        ar = bpy.data.objects.new('rig', bpy.data.armatures.new('rig'))
        bpy.context.scene.collection.objects.link(ar)
        bpy.context.view_layer.objects.active = ar
        bpy.ops.object.mode_set(mode='EDIT')
        for n in BONE:
            e = ar.data.edit_bones.new(n)
            e.head, e.tail = (0, 0, 0), (0, 0, 0.05)
        bpy.ops.object.mode_set(mode='OBJECT')
        for i, n in enumerate(BONE):
            g = ob.vertex_groups.new(name=n)
            for a in range(1, 51):
                some = np.nonzero(np.round(self.w[:, i] * 50) == a)[0]
                if len(some):
                    g.add(some.tolist(), a / 50, 'REPLACE')
            R, a, b = bones[n]
            M = Matrix([[*R[k], (b - R @ a)[k]] for k in range(3)] + [[0, 0, 0, 1]])
            l = ar.data.bones[n].matrix_local
            ar.pose.bones[n].matrix_basis = l.inverted() @ M @ l
        m = ob.modifiers.new('a', 'ARMATURE')
        m.object, m.use_deform_preserve_volume = ar, True
        m = ob.modifiers.new('s', 'CORRECTIVE_SMOOTH')
        m.factor, m.iterations, m.smooth_type, m.rest_source = 0.5, 14, 'LENGTH_WEIGHTED', 'ORCO'
        bpy.context.view_layer.update()
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        a = np.zeros(len(v) * 3)
        me.vertices.foreach_get('co', a)
        a = a.reshape(-1, 3)
        for o in (ob, ar):
            bpy.data.objects.remove(o)
        # The fine relief rides on the eased surface.
        fine, ff = self.lv[3]
        if not hasattr(self, 'bound'):
            c, k, q = self.spots(v, f, fine)
            n = Mesh(v, f).normals()
            n = (n[c] * k[..., None]).sum(1)
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            self.bound = c, k, ((fine - q) * n).sum(1)
        c, k, d = self.bound
        n = Mesh(a, f).normals()
        n = (n[c] * k[..., None]).sum(1)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        return (a[c] * k[..., None]).sum(1) + n * d[:, None], ff

    def share(self, *names):
        """How much of the finest skin belongs to these bones."""
        return self.over(*self.lv[2], self.w[:, [BONE.index(n) for n in names]].sum(1, keepdims=True), self.lv[3][0])[:, 0]

    def relief(self, times):
        """How far each point of the finest skin stands off the same skin smoothed."""
        v, f = self.lv[3]
        e = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1), axis=0)
        many = np.bincount(e.ravel(), minlength=len(v))[:, None]
        p = v
        for _ in range(times):
            q = np.stack([np.bincount(e[:, 0], p[e[:, 1], k], len(v)) + np.bincount(e[:, 1], p[e[:, 0], k], len(v)) for k in range(3)], 1)
            p = 0.5 * p + 0.5 * q / many
        return ((v - p) * Mesh(v, f).normals()).sum(1)

    def nails(self):
        """The plates themselves: from the middle of each to the furrow round it."""
        v, f = self.lv[3]
        n = Mesh(v, f).normals()
        fine = self.relief(5)
        e = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1), axis=0)
        nb = [[] for _ in v]
        for a, b in e.tolist():
            nb[a].append(b)
            nb[b].append(a)
        out = np.zeros(len(v))
        for q in ('thumb',) + QS:
            j = self.J[q]
            a = unit(j[3] - j[2])
            up = self.nail if q == 'thumb' else unit(np.cross(a, self.H[q]))
            if q != 'thumb' and up[1] > 0:
                up = -up
            c = j[3] - a * (0.0075 if q == 'thumb' else 0.0062) + up * 0.006
            i = int(np.argmin(np.linalg.norm(v - c, axis=1) + 0.01 * (n @ up < 0.7)))
            seen, todo = {i}, [i]
            while todo:
                k = todo.pop()
                for b in nb[k]:
                    if b not in seen and fine[b] > -0.00001 and n[b] @ up > 0.45 and np.linalg.norm(v[b] - v[i]) < 0.0095:
                        seen.add(b)
                        todo.append(b)
            out[list(seen)] = 1
        return out
