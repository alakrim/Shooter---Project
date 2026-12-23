"""What the dead are made of: MakeHuman's CC0 body, sculpted and painted in
numpy at a couple of millimetres, ready for baking.

Blender space: Z up, facing -Y, metres; x > 0 is the body's own left.
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender'))
import numpy as np
import bpy, human, kit
from mathutils import Vector
from mathutils.kdtree import KDTree

BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'clavicleL', 'armL', 'foreL', 'handL', 'gripL', 'clavicleR', 'armR', 'foreR', 'handR', 'gripR', 'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR']
PARENT = dict(spine='pelvis', chest='spine', neck='chest', head='neck', jaw='head', **{k + s: p + (s if p != 'chest' and p != 'pelvis' else '') for s in 'LR' for k, p in dict(clavicle='chest', arm='clavicle', fore='arm', hand='fore', grip='hand', thigh='pelvis', calf='thigh', foot='calf', toe='foot').items()})
I = {b: i for i, b in enumerate(BONES)}
FINGERS = ('index', 'middle', 'ring', 'pinky')


# --- noise -----------------------------------------------------------------------
def lattice(p, seed):
    """Value noise, -1 to 1, for any number of points at once."""
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        q = i + o
        h = (q[:, 0] * 374761393 + q[:, 1] * 668265263 + q[:, 2] * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        h = ((h ^ (h >> 16)) & 0xFFFF) / 32767.5 - 1
        out = out + h * np.prod(np.where(o, f, 1 - f), axis=1)
    return out


def fbm(p, scale, octaves=4, rough=0.5, seed=0):
    p = np.asarray(p, float) * scale + [17.3 + seed * 3.7, 5.1 - seed * 1.9, 41.7 + seed]
    out, a, t = 0, 1.0, 0
    for k in range(octaves):
        out = out + a * lattice(p, seed + k * 7)
        t += a
        a *= rough
        p = p * 2.03 + 11.5
    return out / t


def vein(p, scale, seed, width=0.06, warp=0.35):
    """Thin branching lines."""
    q = p + warp / scale * np.stack([fbm(p, scale * 1.7, 2, seed=seed + k) for k in (1, 2, 3)], 1)
    return np.exp(-(fbm(q, scale, 2, 0.4, seed) / width) ** 2)


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
bell = lambda x, c, w: np.exp(-(((x - c) / w) ** 2))


# --- meshes of quads ---------------------------------------------------------------
class Mesh:
    """v, quads (tri: last index repeated), and per-vertex attributes."""

    def __init__(self, v, faces, **attr):
        self.v = np.asarray(v, float)
        if not isinstance(faces, np.ndarray):
            quads = []
            for q in faces:
                q = tuple(q)
                while len(q) > 4:
                    quads.append((q[0], q[1], q[2], q[3]))
                    q = (q[0], *q[3:])
                quads.append(q if len(q) == 4 else (*q, q[-1]))
            faces = np.array(quads)
        self.f = faces
        self.a = {k: np.asarray(x, float) for k, x in attr.items()}

    def normals(self):
        v, f = self.v, self.f
        n = np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]])
        flat = f[:, 2] == f[:, 3]
        if flat.any():
            n[flat] = np.cross(v[f[flat, 1]] - v[f[flat, 0]], v[f[flat, 2]] - v[f[flat, 0]])
        out = np.zeros_like(v)
        for k in range(4):
            np.add.at(out, f[:, k], n)
        return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)

    def push(self, d):
        self.v = self.v + self.normals() * np.reshape(d, (-1, 1))
        return self

    def keep(self, faces):
        used, back = np.unique(self.f[faces], return_inverse=True)
        m = Mesh(self.v[used], back.reshape(-1, 4))
        m.a = {k: x[used] for k, x in self.a.items()}
        m.of = used
        return m

    def finer(self, smooth=True):
        """One step of Catmull-Clark; attributes go along in a straight line."""
        v, f = self.v, self.f
        n = len(v)
        tri = f[:, 2] == f[:, 3]
        size = np.where(tri, 3, 4)
        share = lambda x: (x[f[:, 0]] + x[f[:, 1]] + x[f[:, 2]] + np.where(tri.reshape((-1,) + (1,) * (x.ndim - 1)), 0, x[f[:, 3]])) / size.reshape((-1,) + (1,) * (x.ndim - 1))
        e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], np.stack([f[:, 3], f[:, 0]], 1)])
        e[len(f) * 2:len(f) * 3][tri] = 0
        key = np.sort(e, 1)
        uniq, inv = np.unique(key[:, 0] * n + key[:, 1], return_inverse=True)
        ends = np.stack([uniq // n, uniq % n], 1)
        real = ends[:, 0] != ends[:, 1]
        inv = inv.reshape(4, -1)
        fp = share(v)
        mid = (v[ends[:, 0]] + v[ends[:, 1]]) / 2
        cnt = np.zeros(len(uniq))
        acc = np.zeros((len(uniq), 3))
        for k in range(4):
            m = ~tri if k == 2 else np.ones(len(f), bool)
            np.add.at(cnt, inv[k][m], 1)
            np.add.at(acc, inv[k][m], fp[m])
        inner = cnt == 2
        ep = np.where(inner[:, None], (v[ends[:, 0]] + v[ends[:, 1]] + acc) / 4, mid) if smooth else mid
        vp = v.copy()
        if smooth:
            val, F_, R_ = np.zeros(n), np.zeros((n, 3)), np.zeros((n, 3))
            for k in range(4):
                m = ~tri if k == 3 else np.ones(len(f), bool)
                np.add.at(F_, f[m, k], fp[m])
                np.add.at(val, f[m, k], 1)
            ev = np.zeros(n)
            for k in (0, 1):
                np.add.at(R_, ends[real, k], mid[real])
                np.add.at(ev, ends[real, k], 1)
            edge = np.zeros(n, bool)
            rim = np.zeros((n, 3))
            for k in (0, 1):
                b = real & (cnt == 1)
                edge[ends[b, k]] = True
                np.add.at(rim, ends[b, k], v[ends[b, 1 - k]])
            ok = (val > 2) & ~edge
            vp[ok] = ((F_[ok] / val[ok, None]) + 2 * R_[ok] / ev[ok, None] + (val[ok, None] - 3) * v[ok]) / val[ok, None]
            vp[edge] = v[edge] * 0.75 + rim[edge] / 8
        m = Mesh(np.concatenate([vp, ep, fp]), np.zeros((0, 4), int))
        m.a = {k: np.concatenate([x, (x[ends[:, 0]] + x[ends[:, 1]]) / 2, share(x)]) for k, x in self.a.items()}
        at, cp = n + inv, n + len(uniq) + np.arange(len(f))
        quads = [np.stack([f[:, 0], at[0], cp, at[3]], 1), np.stack([f[:, 1], at[1], cp, at[0]], 1)]
        last = np.where(tri, at[3], at[2])
        quads.append(np.stack([f[:, 2], last, cp, at[1]], 1))
        quads.append(np.stack([f[:, 3], at[3], cp, at[2]], 1)[~tri])
        m.f = np.concatenate(quads)
        return m


def tree_of(v):
    t = KDTree(len(v))
    for i, p in enumerate(v):
        t.insert(Vector(p), i)
    t.balance()
    return t


def nearest(t, w, v, k=6):
    out = np.zeros((len(v), w.shape[1]))
    for n, p in enumerate(v):
        for co, i, d in t.find_n(Vector(p), k):
            out[n] += w[i] / (d + 0.004)
    return out / np.maximum(out.sum(1, keepdims=True), 1e-9)


# --- a body ------------------------------------------------------------------------
class Body:
    def __init__(self, shape, claw=0.9, gape=0.35, long=None):
        V, F, G = human.body(shape)
        J = human.rig(V, F, G)
        W, full = human.weights(len(V))
        for s, sign in (('l', 1), ('r', -1)):
            palm = np.cross(J['index_01_' + s][0] - J['hand_' + s][0], J['pinky_01_' + s][0] - J['hand_' + s][0]) * sign
            palm /= np.linalg.norm(palm)
            for n, finger in enumerate(FINGERS + ('thumb',)):
                bends = (0.02 + 0.09 * n, 0.75 * claw + 0.05 * n, 0.8 * claw) if finger != 'thumb' else (0.1, 0.35 * claw, 0.55 * claw)
                for k, a in enumerate(bends, 1):
                    name = f'{finger}_0{k}_{s}'
                    d = J[name][1] - J[name][0]
                    V, J = human.bend(V, full, J, name, np.cross(d, -palm), a, [f'{finger}_0{q}_{s}' for q in range(k + 1, 4)])
        # Weights: hands get a joint at the knuckles, heads get a jaw.
        old = human.INDEX
        w = np.zeros((len(V), len(BONES)))
        for b in BONES:
            if b in old:
                w[:, I[b]] = W[:, old[b]]
        for s in 'LR':
            g = sum(full[f'{q}_0{k}_{s.lower()}'] for q in FINGERS for k in '123')
            w[:, I['grip' + s]] = np.minimum(g, w[:, I['hand' + s]])
            w[:, I['hand' + s]] -= w[:, I['grip' + s]]
        idx, delta = human.target(human.find('expression/units/caucasian', 'mouth-open'))
        drop = np.zeros(len(V))
        drop[idx] = np.linalg.norm(delta, axis=1)
        self.drop = drop / np.percentile(drop[idx], 97)
        for g in ('helper-lower-teeth', 'helper-tongue'):
            self.drop[np.unique([i for q in G[g] for i in F[q]])] = 1
        for g in ('helper-upper-teeth', 'helper-l-eye', 'helper-r-eye'):
            self.drop[np.unique([i for q in G[g] for i in F[q]])] = 0
        jaw = step(0.12, 0.75, self.drop)
        w[:, I['jaw']] = w[:, I['head']] * jaw
        w[:, I['head']] *= 1 - jaw
        self.V, self.F, self.G, self.W, self.full = V, F, G, w / np.maximum(w.sum(1, keepdims=True), 1e-9), full
        side = lambda b: b[:-1] + '_' + b[-1].lower()
        name = dict(pelvis='pelvis', spine='spine_01', chest='spine_03', neck='neck_01', head='head', clavicle='clavicle', arm='upperarm', fore='lowerarm', hand='hand', thigh='thigh', calf='calf', foot='foot', toe='ball')
        self.J = {}
        for b in BONES:
            if b == 'jaw':
                ear = V[np.unique([i for q in G['joint-head'] for i in F[q]])].mean(0)
                chin = V[np.unique([i for q in G['joint-jaw'] for i in F[q]])].mean(0)
                self.J[b] = np.array([0, ear[1] - 0.012, chin[2] + 0.012])
            elif b.startswith('grip'):
                s = b[-1].lower()
                self.J[b] = np.mean([J[f'{q}_01_{s}'][0] for q in FINGERS], 0)
            else:
                s = b[-1] if b[-1] in 'LR' and b[:-1] in name else ''
                self.J[b] = np.array(J[name[b[:-1] if s else b] + ('_' + s.lower() if s else '')][0])
        self.ends = {b: np.array(J[k][1]) for b, k in dict(head='head', toeL='ball_l', toeR='ball_r').items()}
        for s in 'LR':
            self.ends['grip' + s] = np.array(J[f'middle_03_{s.lower()}'][1])
        self.eyes = {s: V[np.unique([i for q in G[f'helper-{s}-eye'] for i in F[q]])].mean(0) for s in 'lr'}
        self.mouth = V[np.unique([i for q in G['joint-mouth'] for i in F[q]])].mean(0)
        if gape:
            self.open(gape)
        self.long = {}
        for b, k in (long or {}).items():
            self.stretch(b, k)

    def open(self, angle):
        """Drop the jaw for good."""
        p = self.V - self.J['jaw']
        k = self.W[:, I['jaw']] * angle
        c, s = np.cos(k), np.sin(k)
        self.V = np.stack([p[:, 0], p[:, 1] * c - p[:, 2] * s, p[:, 1] * s + p[:, 2] * c], 1) + self.J['jaw']

    def stretch(self, bone, k):
        """Make one bone k times as long and carry what hangs from it."""
        kids = [b for b in BONES if PARENT.get(b) == bone and b not in ('jaw',)]
        a = self.J[bone]
        b = self.J[kids[0]] if len(kids) == 1 else self.ends.get(bone)
        d = (b - a) * (k - 1)
        below = [q for q in BONES if self.under(q, bone) and q != bone]
        w = self.W[:, [I[q] for q in below]].sum(1) if below else np.zeros(len(self.V))
        t = np.clip((self.V - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        self.V = self.V + d * (w + self.W[:, I[bone]] * t)[:, None]
        for q in below:
            self.J[q] = self.J[q] + d
            if q in self.ends:
                self.ends[q] = self.ends[q] + d

    @staticmethod
    def under(b, top):
        while b:
            if b == top:
                return True
            b = PARENT.get(b)
        return False

    def group(self, name, keep=None):
        faces = self.G[name]
        if keep is not None:
            faces = [f for f in faces if keep(self.V[self.F[f]].mean(0), f)]
        used = np.unique([i for f in faces for i in self.F[f]])
        back = {int(o): n for n, o in enumerate(used)}
        m = Mesh(self.V[used], [tuple(back[i] for i in self.F[f]) for f in faces], w=self.W[used], drop=self.drop[used])
        m.of = used
        return m

    def skin(self, levels=2):
        m = self.group('body')
        for _ in range(levels):
            m = m.finer()
        return m

    def reach(self):
        """Nearest-skin weights for whatever is worn."""
        if not hasattr(self, '_tree'):
            used = np.unique([i for g in ('body', 'helper-tights') for f in self.G[g] for i in self.F[f]])
            self._tree, self._w = tree_of(self.V[used]), self.W[used]
        return lambda v: nearest(self._tree, self._w, v)


# --- colour ---------------------------------------------------------------------------
def hexa(h):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Paint:
    """Linear colour and roughness per vertex, laid on in coats."""

    def __init__(self, n, colour, rough=0.55):
        self.c = np.tile(hexa(colour) if isinstance(colour, int) else colour, (n, 1)).astype(float)
        self.r = np.full(n, float(rough))
        self.a = np.ones(n)

    def lay(self, mask, colour, rough=None, multiply=False):
        k = np.clip(mask, 0, 1)
        col = hexa(colour) if isinstance(colour, int) else np.asarray(colour)
        self.c = self.c * (1 - k[:, None]) + (self.c * col if multiply else col) * k[:, None]
        if rough is not None:
            self.r = self.r * (1 - k) + rough * k
        return self


# --- sculpting, all of it as distances along the normal ----------------------------------
def ribs(b, m, amp=0.003):
    """Slats under the skin."""
    p, w = m.v, m.a['w']
    top, low = b.J['armL'][2] - 0.02, b.J['spine'][2] + 0.02
    cy = b.J['chest'][1]
    phi = np.abs(np.arctan2(p[:, 0], -(p[:, 1] - cy)))
    lift = 0.085 * step(0.75, 2.7, phi) + 0.075 * (1 - np.clip(phi / 0.75, 0, 1)) ** 1.6 * step(top, low, p[:, 2])
    wave = 0.5 + 0.5 * np.cos(2 * np.pi * (p[:, 2] - lift) / 0.031)
    body_ = step(0.55, 0.95, w[:, [I['chest'], I['spine']]].sum(1))
    zone = step(low - 0.05, low + 0.03, p[:, 2] - 0.05 * np.clip(phi - 0.9, 0, 2)) * (1 - step(top - 0.03, top + 0.03, p[:, 2])) * body_
    zone = zone * (0.25 + 0.75 * step(0.2, 0.7, phi)) * (1 - 0.7 * step(2.4, 2.9, phi)) * (0.75 + 0.35 * fbm(p, 9, 2, seed=71))
    return zone * amp * (wave ** 1.4 * 2 - 1.1)


def backbone(b, m, amp=0.007):
    p = m.v
    top, low = b.J['neck'][2] + 0.05, b.J['pelvis'][2] - 0.02
    behind = step(-0.02, 0.05, p[:, 1] - b.J['chest'][1] + 0.0)
    zone = step(low, low + 0.06, p[:, 2]) * (1 - step(top - 0.02, top + 0.03, p[:, 2])) * behind
    knob = 0.55 + 0.45 * np.cos(2 * np.pi * p[:, 2] / 0.036)
    return zone * (amp * bell(p[:, 0], 0, 0.013) * knob - 0.35 * amp * (bell(p[:, 0], 0.03, 0.017) + bell(p[:, 0], -0.03, 0.017)))


def cords(b, m, amp=0.0022):
    """Sinews along the limbs."""
    p = m.v
    out = np.zeros(len(p))
    for s in 'LR':
        for a, c, m in (('fore', 'hand', 5), ('hand', 'grip', 4), ('arm', 'fore', 3), ('calf', 'foot', 4), ('foot', 'toe', 5), ('thigh', 'calf', 4)):
            A, C = b.J[a + s], b.J[c + s]
            d = (C - A) / np.linalg.norm(C - A)
            t = (p - A) @ d / np.linalg.norm(C - A)
            u = np.cross(d, [0, 1, 0.01])
            u /= np.linalg.norm(u)
            q = p - A - np.outer((p - A) @ d, d)
            r = np.linalg.norm(q, axis=1)
            phi = np.arctan2(q @ np.cross(d, u), q @ u)
            near = (1 - step(0.055, 0.1, r)) * step(-0.05, 0.15, t) * (1 - step(0.9, 1.08, t))
            out += near * amp * np.cos(phi * m + 1.5 * np.sin(t * 4)) ** 3
    return out


class Wound:
    """A hole with torn edges, and what has run out of it."""

    def __init__(self, at, r, deep=0.012, run=0.25, kind='bite'):
        self.at, self.r, self.deep, self.run, self.kind = np.asarray(at, float), r, deep, run, kind

    def dist(self, p, seed=0):
        d = np.linalg.norm((p - self.at) * [1, 1, 0.85], axis=1) / self.r
        return d + 0.42 * fbm(p, 3.2 / self.r * 0.35, 3, seed=seed) + 0.12 * fbm(p, 9 / self.r * 0.35, 2, seed=seed + 5)

    def relief(self, p, seed=0):
        d = self.dist(p, seed)
        inside = 1 - step(0.72, 0.98, d)
        meat = 0.35 * self.deep * fbm(p * [1, 1, 0.35], 160, 3, seed=seed + 2)
        return -inside * self.deep + inside * meat + 0.22 * self.deep * bell(d, 1.06, 0.1)

    def paint(self, m, p, seed=0):
        d = self.dist(p, seed)
        inside = 1 - step(0.78, 0.98, d)
        m.lay(bell(d, 1.35, 0.42) * 0.55, 0x4b2a3a)
        m.lay(bell(d, 1.02, 0.09) * 0.8, 0x8a5a3c)
        fibre = 0.5 + 0.5 * fbm(p * [1, 1, 0.3], 190, 3, seed=seed + 2)
        m.lay(inside, hexa(0x4d0d0b)[None] * (0.45 + 1.1 * fibre[:, None]), 0.26)
        m.lay(inside * step(0.62, 0.8, fibre) * 0.5, 0x8c5a35)
        m.lay(inside * (1 - step(0.2, 0.55, d)) * 0.75, 0x160304, 0.2)
        # Runs downward, thinner and drier the further it got.
        if self.run:
            fall = self.at[2] - p[:, 2]
            off = np.linalg.norm((p - self.at)[:, :2], axis=1)
            thread = 0.5 + 0.5 * fbm(p * [1, 1, 0.09], 95, 3, seed=seed + 3)
            k = (1 - step(self.r * 0.7, self.r * 1.7, off + 0.02 * fbm(p, 40, 2, seed=seed))) * step(-self.r * 0.3, self.r * 0.6, fall) * (1 - np.clip(fall / self.run, 0, 1)) ** 0.7
            k = step(0.42, 0.62, k * 0.75 + thread * 0.42) * (fall > -self.r * 0.3)
            m.lay(k * 0.9, 0x33090a, 0.5)


def dead_skin(b, m, tone=0x9a958a, seed=0, age=0.5, blue=0.5, dirt=0.6, vein_amp=1.0):
    """Relief and colour of skin that has not seen the sun or a doctor."""
    p = m.v
    paint = Paint(len(p), tone, 0.52)
    big, mid, fine = fbm(p, 5, 3, seed=seed), fbm(p, 22, 4, seed=seed + 1), fbm(p, 120, 3, seed=seed + 2)
    z = p[:, 2] / b.J['head'][2]
    paint.lay(0.55 * step(-0.1, 0.5, big), 0x77806f)
    paint.lay(0.5 * step(-0.1, 0.55, -big + 0.25 * mid), 0xa58f82)
    # Blood that settled where it stopped: legs, seat, back of the neck.
    low = step(0.7, 0.05, z) * 0.75 + step(0.0, 0.09, p[:, 1] - b.J['chest'][1]) * 0.35
    paint.lay(blue * low * step(-0.35, 0.35, mid + 0.7 * big), 0x5a3f4c)
    paint.lay(0.32 * step(0.15, 0.6, mid), 0x4f5348)
    v1 = vein(p, 13, seed + 9, 0.045) * step(-0.2, 0.3, fbm(p, 6, 2, seed=seed + 4))
    v2 = vein(p, 30, seed + 19, 0.06) * step(0.0, 0.4, fbm(p, 9, 2, seed=seed + 6))
    paint.lay(vein_amp * (0.5 * v1 + 0.32 * v2), 0x3a4650)
    # Thin over the knuckles, elbows, knees: darker and dirty.
    joint = np.zeros(len(p))
    for k, r in dict(fore=0.05, hand=0.045, grip=0.05, calf=0.065, foot=0.06, toe=0.05).items():
        for s in 'LR':
            joint += bell(np.linalg.norm(p - b.J[k + s], axis=1), 0, r)
    paint.lay(0.4 * joint * (0.7 + 0.6 * mid), 0x5d3b37)
    tips = np.zeros(len(p))
    for s in 'LR':
        tips = np.maximum(tips, step(0.10, 0.0, np.linalg.norm(p - b.ends['grip' + s], axis=1)))
        tips = np.maximum(tips, step(0.16, 0.02, np.linalg.norm(p - b.ends['toe' + s], axis=1)))
    ground_ = step(0.14, 0.0, p[:, 2])
    paint.lay(dirt * np.maximum(tips * 0.95, ground_) * step(-0.75, 0.1, mid + 0.4 * fine), 0x1f1812, 0.8)
    paint.lay(dirt * 0.55 * step(0.05, 0.5, fbm(p, 8, 5, 0.62, seed=seed + 12)), 0x2f281f, 0.75)
    # Sores, liver spots, a bloom of mould.
    spot = step(0.5, 0.62, fbm(p, 46, 2, seed=seed + 21))
    paint.lay(0.6 * spot * step(-0.1, 0.4, big), 0x54382c)
    paint.lay(0.45 * step(0.28, 0.55, fbm(p, 14, 4, 0.7, seed=seed + 23)) * step(0.0, 0.4, fbm(p, 75, 2, seed=seed + 24)), 0x59604a)
    # Pores and dry creases.
    crease = np.exp(-(fbm(p * [1.6, 1, 0.5], 60, 3, seed=seed + 14) / 0.1) ** 2)
    m.push(0.0011 * mid + 0.00045 * fine + vein_amp * (0.0011 * v1 + 0.0005 * v2) - age * 0.0011 * crease)
    paint.c *= (1 + 0.16 * fine)[:, None]
    paint.r += 0.08 * fine - 0.06 * v1
    return paint


def skull(b, m, sunk=1.0, seed=0):
    """Eye sockets, temples and cheeks fall in."""
    p = m.v
    d = np.zeros(len(p))
    front = step(b.eyes['l'][1] + 0.06, b.eyes['l'][1] + 0.0, p[:, 1])
    for s, e in b.eyes.items():
        q = (p - e) / [0.027, 0.05, 0.021]
        r = np.linalg.norm(q, axis=1)
        d -= 0.0055 * bell(r, 1.05, 0.5) * front
        sx = np.sign(e[0])
        d -= 0.0075 * np.exp(-(np.linalg.norm((p - (e + [sx * 0.024, 0.02, -0.052])) / [0.021, 0.04, 0.028], axis=1) ** 2))
        d -= 0.005 * np.exp(-(np.linalg.norm((p - (e + [sx * 0.038, 0.045, 0.03])) / [0.02, 0.03, 0.028], axis=1) ** 2))
    return d * sunk * m.a['w'][:, [I['head'], I['jaw']]].sum(1)


def face_paint(b, m, paint, dark=0.8, blood=0.7, seed=0):
    p = m.v
    head = m.a['w'][:, [I['head'], I['jaw'], I['neck']]].sum(1)
    for s, e in b.eyes.items():
        r = np.linalg.norm((p - e) / [0.03, 0.05, 0.024], axis=1)
        paint.lay(dark * bell(r, 0.55, 0.7) * head, 0x2a2024)
        paint.lay(0.8 * bell(r, 0.42, 0.2) * head, 0x3f1512, 0.4)
    q = (p - b.mouth) / [0.036, 0.04, 0.026]
    r = np.linalg.norm(q, axis=1)
    n = fbm(p, 60, 3, seed=seed + 31)
    paint.lay(0.9 * step(1.25, 0.5, r + 0.35 * n) * head, 0x2b0d0c, 0.35)
    if blood:
        # Down the chin and onto the chest.
        fall = b.mouth[2] - p[:, 2]
        front = step(b.J['chest'][1] + 0.02, b.J['chest'][1] - 0.06, p[:, 1])
        k = (1 - step(0.028, 0.06, np.abs(p[:, 0]) + 0.025 * fbm(p, 18, 3, seed=seed + 33))) * step(-0.01, 0.02, fall) * (1 - step(0.12, 0.42, fall))
        thread = 0.5 + 0.5 * fbm(p * [1, 1, 0.12], 80, 3, seed=seed + 35)
        paint.lay(blood * front * step(0.45, 0.7, k * 0.62 + thread * 0.52) * (fall > -0.01) * (k > 0), 0x33090a, 0.55)
    # Inside of the mouth.
    inner = m.a.get('inner')
    if inner is not None:
        paint.lay(inner, 0x230808, 0.22)
    return paint


def teeth(b, long=1.4, seed=0):
    parts = []
    for g, rough in (('helper-upper-teeth', 0.3), ('helper-lower-teeth', 0.3), ('helper-tongue', 0.25)):
        m = b.group(g).finer().finer()
        n = fbm(m.v, 90, 3, seed=3)
        if 'teeth' in g:
            # Gums have drawn back; some are broken.
            s = -1 if 'upper' in g else 1
            up = m.v[:, 2] * s
            root = np.percentile(up, 30)
            m.v[:, 2] += s * np.maximum(0, up - root) * (long - 1) * (1 + 0.5 * fbm(m.v * [1, 1, 0], 110, 2, seed=seed + 4))
        paint = Paint(len(m.v), 0x9c8c62 if 'teeth' in g else 0x3a1714, rough)
        if 'teeth' in g:
            up = m.v[:, 2] if 'upper' in g else -m.v[:, 2]
            gum = step(np.percentile(up, 55), np.percentile(up, 85), up)
            paint.lay(gum, 0x4a1512).lay(0.6 * step(-0.1, 0.5, n), 0x4b3a1e)
        parts.append((g[7:], m, paint))
    return parts


def eyeballs(b, colour=0xb8b5a5, iris=0x9aa3a0, pupil=0x5b6462, seed=0):
    out = []
    for s, e in b.eyes.items():
        m = b.group(f'helper-{s}-eye').finer().finer()
        ctr = m.v.mean(0)
        d = (m.v - ctr) / np.linalg.norm(m.v - ctr, axis=1, keepdims=True)
        a = np.arccos(np.clip(-d[:, 1], -1, 1))
        paint = Paint(len(m.v), colour, 0.12)
        paint.lay(0.75 * vein(m.v, 260, seed + 3, 0.12) * step(0.4, 1.1, a), 0x6d1a16)
        paint.lay(step(0.52, 0.42, a), iris).lay(step(0.24, 0.17, a), pupil).lay(0.5 * bell(a, 0.5, 0.05), 0x4a4f4c)
        m.a['eye'] = np.ones(len(m.v))
        out.append((f'eye-{s}', m, paint))
    return out
