"""Build the infantry: a French poilu (side 0) and a German rifleman (side 1).

    ASHLINE_MPFB=.../anny/data/mpfb2 python soldier.py <side> <work dir> [preview]

Dresses MakeHuman's CC0 body in cloth-simulated uniforms, then pickles every
part (high-poly surface, material, skin weights, visibility flag) for bake.py.
"""
import sys, os, pickle, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Vector
from mathutils.kdtree import KDTree
import human
import kit
from kit import box, curve, fix, join, lathe, place, strap, subdivide, tube

side, work = int(sys.argv[1]), sys.argv[2]
rng = np.random.default_rng(1917 + side)
I = human.INDEX
B = len(human.BONES)

# Parts a soldier can wear or leave off. Bit index in the exported mesh.
FLAGS = dict(core=0, pack=1, tin=2, moustache=3, grenades=4, medic=5, scarf=6, helmet=7, cap=8, glasses=9, bayonet=10, mask=11)

kit.clear()
shape = [
    ('macrodetails', 'caucasian-male-young', 1),
    ('macrodetails', 'universal-male-young-maxmuscle-maxweight', 0.35),
    ('macrodetails', 'universal-male-young-maxmuscle-averageweight', 0.65),
]
if side:
    shape += [('head', 'head-rectangular', 0.55), ('chin', 'chin-width-incr', 0.4), ('cheek', 'l-cheek-bones-incr', 0.6), ('cheek', 'r-cheek-bones-incr', 0.6)]
else:
    shape += [('head', 'head-oval', 0.5), ('cheek', 'l-cheek-inner-decr', 0.5), ('cheek', 'r-cheek-inner-decr', 0.5), ('chin', 'chin-triangle', 0.3)]
V, F, G = human.body(shape)
J = human.rig(V, F, G)
W, full = human.weights(len(V))

# Curl the fingers around a stock before anything is dressed.
for s, sign in (('l', 1), ('r', -1)):
    palm = np.cross(J['index_01_' + s][0] - J['hand_' + s][0], J['pinky_01_' + s][0] - J['hand_' + s][0]) * sign
    palm /= np.linalg.norm(palm)
    for finger, bends in dict(index=(0.85, 1.05, 0.7), middle=(0.95, 1.1, 0.75), ring=(1.0, 1.1, 0.75), pinky=(1.05, 1.1, 0.75), thumb=(0.2, 0.45, 0.6)).items():
        for k, a in enumerate(bends, 1):
            name = f'{finger}_0{k}_{s}'
            d = J[name][1] - J[name][0]
            below = [f'{finger}_0{q}_{s}' for q in range(k + 1, 4)]
            V, J = human.bend(V, full, J, name, np.cross(d, -palm), a, below)

ref = KDTree(len(V))
worn = np.unique([i for g in ('body', 'helper-tights') for f in G[g] for i in F[f]])
for i in worn:
    ref.insert(Vector(V[i]), int(i))
ref.balance()

parts = []


def nearest_weights(v, k=6, blur=0.0):
    out = np.zeros((len(v), B))
    for n, p in enumerate(v):
        for co, i, d in ref.find_n(Vector(p), k):
            out[n] += W[i] / (d + 0.004)
    return out / out.sum(1, keepdims=True)


def rigid(v, **bones):
    out = np.zeros((len(v), B))
    for name, w in bones.items():
        out[:, I[name]] = w
    return out / out.sum(1, keepdims=True)


def skirt_weights(v, w, top, length):
    """Coat tails ride on both thighs and trail from the pelvis."""
    k = np.clip((top - v[:, 2]) / length, 0, 1)
    k = k * k * (3 - 2 * k)
    left = np.clip(v[:, 0] / 0.2 + 0.5, 0, 1)
    out = w * (1 - k)[:, None]
    # In front the cloth lies on the thighs; behind, it mostly hangs.
    hang = 0.10 + 0.42 * np.clip(v[:, 1] / 0.16 + 0.45, 0, 1)
    out[:, I['pelvis']] += k * hang
    out[:, I['thighL']] += k * (1 - hang) * left
    out[:, I['thighR']] += k * (1 - hang) * (1 - left)
    return out


def add(name, part, weights, material, tris, flag='core', density=1.0, tint=None, far=None):
    v, f = part
    parts.append(dict(name=name, v=v, f=f, w=weights, mat=material, tris=tris, flag=FLAGS[flag], density=density, tint=tint, far=far))


def group_of(name, keep):
    faces = [f for f in G[name] if keep(V[F[f]].mean(0))]
    return kit.select(V, F, faces)


def inflate(v, f, amount):
    return v + kit.normals(v, f) * np.reshape(amount, (-1, 1))


body = kit.select(V, F, G['body'])[:2]
t0 = time.time()


def cached(name, build):
    """Cloth takes most of a minute. Reuse it until the garment changes."""
    import hashlib
    key = hashlib.sha1(np.round(coat[0], 5).tobytes() + np.round(collider[0], 4).tobytes()).hexdigest()[:12]
    path = os.path.join(work, f'{name}{side}-{key}.npz.pkl')
    if not os.path.exists(path):
        pickle.dump(build(), open(path, 'wb'))
    return pickle.load(open(path, 'rb'))


# ---------------------------------------------------------------- legs
tv, tf, _ = group_of('helper-tights', lambda c: 0.30 < c[2] < 1.02 and abs(c[0]) < 0.3)
knee = np.exp(-(((tv[:, 2] - 0.44) / 0.07) ** 2))
tv = inflate(tv, tf, 0.018 + 0.014 * knee)
tr = subdivide((tv, tf), 2)
p = tr[0]
fold = 0.0035 * np.sin(p[:, 2] * 95 + 3 * np.sin(p[:, 0] * 30) + 2.2 * np.sin(p[:, 1] * 24)) + 0.0025 * np.sin(p[:, 2] * 41 + p[:, 1] * 60)
tr = (inflate(p, tr[1], fold * np.clip((1.0 - p[:, 2]) * 3, 0.3, 1.2)), tr[1])
# Only what shows is kept: nothing inside the wraps, slim under the coat.
gaiter, tails = (0.455, 0.80) if side == 0 else (0.40, 0.84)
slim = (inflate(tr[0], tr[1], -0.014 * np.clip((tr[0][:, 2] - tails) / 0.06, 0, 1)), tr[1])
# Breeches bag over the knee and tuck in under the top turn of the puttee.
z_ = slim[0][:, 2]
slim = (inflate(slim[0], slim[1], 0.016 * np.exp(-(((z_ - gaiter - 0.075) / 0.045) ** 2)) - 0.030 * np.clip((gaiter + 0.012 - z_) / 0.025, 0, 1)), slim[1])
seen = [n for n, f in enumerate(slim[1]) if gaiter - 0.035 < slim[0][list(f)][:, 2].mean() < tails + 0.26]
cut = kit.select(slim[0], slim[1], seen)[:2]
add('trousers', cut, nearest_weights(cut[0]), 'trousers', 700, density=0.8, far=110)


# ---------------------------------------------------------------- the coat
waist = 1.045
hem = 0.56 if side == 0 else 0.80
cv, cf, ci = group_of('helper-tights', lambda c: (c[2] > 0.97 or abs(c[0]) > 0.3) and c[2] < 1.497 - 0.25 * c[1])
arm = np.clip((np.abs(cv[:, 0]) - 0.2) / 0.08, 0, 1)
belt = np.exp(-(((cv[:, 2] - waist) / 0.035) ** 2)) * (1 - arm)
cv = inflate(cv, cf, 0.038 * (1 - arm) + 0.031 * arm - 0.017 * belt + 0.006 * np.clip(cv[:, 2] - 1.3, 0, 0.1) * 10)
loops = kit.boundary(cf)
low = min((l for l in loops if abs(cv[l][:, 0].mean()) < 0.05), key=lambda l: cv[l][:, 2].mean())
c0 = cv[low].mean(0)
ring = cv[low].copy()
rows = 9 if side == 0 else 4
verts, faces = [cv], list(cf)
prev = list(low)
for r in range(1, rows + 1):
    k = r / rows
    p = ring.copy()
    p[:, 2] = ring[:, 2].mean() * (1 - k) + hem * k if r > 1 else ring[:, 2] * 0.3 + 0.7 * (ring[:, 2].mean() - 0.03)
    ang = np.arctan2(p[:, 1] - c0[1], p[:, 0])
    if side == 0:
        p[:, 2] += 0.20 * k * np.exp(-((np.arctan2(p[:, 0], -(p[:, 1] - c0[1])) / 0.52) ** 2))
    flare = 1 + k * (0.42 if side == 0 else 0.2)
    pleat = 1 + 0.05 * k * np.sin(ang * 9 + 0.7) * (1 if side == 0 else 0.4)
    p[:, 0] = c0[0] + (p[:, 0] - c0[0]) * flare * pleat
    p[:, 1] = c0[1] + (p[:, 1] - c0[1]) * (flare + 0.12 * k) * pleat
    base = sum(len(q) for q in verts)
    cur = list(range(base, base + len(p)))
    verts.append(p)
    for i in range(len(p)):
        j = (i + 1) % len(p)
        faces.append((prev[j], prev[i], cur[i], cur[j]))
    prev = cur
coat = subdivide(fix((np.concatenate(verts), faces)), 2)
collider = join(body, (tr[0], tr[1]))
v = coat[0]
armc = np.abs(v[:, 0]) > 0.2
pin = np.zeros(len(v))
pin[(~armc) & (np.abs(v[:, 2] - waist) < 0.014)] = 1
pin[(v[:, 2] > 1.475) & (np.abs(v[:, 0]) < 0.1)] = 1
pin[(v[:, 2] > 1.43) & (np.abs(v[:, 0]) < 0.17)] = np.maximum(pin[(v[:, 2] > 1.43) & (np.abs(v[:, 0]) < 0.17)], 0.5)
wrist = np.abs(v[:, 0]) > np.abs(v[:, 0]).max() - 0.018
pin[wrist] = 0.9
coat = cached('coat', lambda: kit.drape(coat, collider, pin, frames=34, bend=0.35 if side == 0 else 0.5, tension=18, shrink=-0.085, gravity=0.9))
print('coat', len(coat[0]), round(time.time() - t0, 1), flush=True)
v = coat[0]
cw = skirt_weights(v, nearest_weights(v), 0.99, 0.2)
add('coat', coat, cw, 'cloth', 2100 if side == 0 else 1700, far=260)
surface = kit.tree(*coat)


def on(x, z, front=True, lift=0.0):
    """Point and normal on the coat, cast from in front or behind."""
    y = -1 if front else 1
    loc, n, _, _ = surface.ray_cast(Vector((x, y, z)), Vector((0, -y, 0)))
    n = np.array(n)
    if n[1] * y < 0:
        n = -n
    return np.array(loc) + n * lift, n


def stick(part, x, z, front=True, lift=0.0, roll=0.0, flat=True, y_only=False):
    """Seat a prop on the coat, its -Y face outward."""
    p, n = on(x, z, front, lift)
    if y_only:
        n[2] = 0
        n /= np.linalg.norm(n)
    out = Vector(n)
    q = (-out).to_track_quat('Y', 'Z')
    v, f = part
    from mathutils import Quaternion
    q = q @ Quaternion((0, 1, 0), roll)
    m = np.array(q.to_matrix())
    return v @ m.T + p, f


# Stand collar: Red folds it over, Blue wears it upright with patches.
nv, nf, _ = group_of('helper-tights', lambda c: c[2] > 1.475 and abs(c[0]) < 0.14)
top = inflate(nv, nf, 0.03)
neck_y = J['neck_01'][0][1]
collar = [(0.098, 1.452), (0.100, 1.485), (0.104, 1.530), (0.112, 1.572), (0.119, 1.588), (0.115, 1.592), (0.100, 1.560), (0.092, 1.50)] if side == 0 else [(0.096, 1.452), (0.097, 1.49), (0.100, 1.535), (0.106, 1.560), (0.112, 1.566), (0.108, 1.570), (0.096, 1.545), (0.090, 1.50)]
c = lathe(collar, 44, (1.0, 1.05))
cvv = c[0]
# Open at the throat, with the points standing out.
throat = np.arctan2(cvv[:, 0], -cvv[:, 1])
up_ = np.clip((cvv[:, 2] - 1.49) / 0.09, 0, 1)
gapv = np.exp(-((throat / 0.42) ** 2)) * up_
cvv[:, 2] -= 0.085 * gapv
points = np.exp(-(((np.abs(throat) - 0.62) / 0.2) ** 2)) * up_
cvv[:, 1] -= 0.016 * points
cvv[:, 0] += np.sign(cvv[:, 0]) * 0.007 * points
cvv += 0.0022 * np.sin(cvv[:, [2, 0, 1]] * 95) * up_[:, None]
cvv[:, 1] += neck_y + 0.008
cvv[:, 2] += (cvv[:, 1] - neck_y) * 0.30
c = subdivide((cvv, c[1]), 1)
add('collar', c, rigid(c[0], chest=0.6, neck=0.4), 'cloth', 300, tint=None if side == 0 else 'patch', density=1.1, far=60)

# What a tailor adds: turned-back cuffs, a front edge, pocket flaps and the
# half belt behind. They catch the light where a bare tube would not.
cuffs = []
for s_ in 'lr':
    a_, b_ = J['lowerarm_' + s_][0], J['hand_' + s_][0]
    d_ = (b_ - a_) / np.linalg.norm(b_ - a_)
    u_ = np.cross(d_, [0, 1, 0]); u_ /= np.linalg.norm(u_)
    w_ = np.cross(d_, u_)
    ring_v, ring_f = [], []
    prof = [(0.085, 0.004), (0.080, 0.013), (0.045, 0.015), (0.010, 0.016), (-0.002, 0.012), (-0.004, 0.002)]
    for back_, out_ in prof:
        o_ = b_ - d_ * back_
        for i in range(30):
            g_ = 2 * np.pi * i / 30
            dirn = u_ * np.cos(g_) + w_ * np.sin(g_)
            loc, _, _, dist = surface.ray_cast(Vector(o_ - d_ * 0.02 + dirn * 0.12), Vector(-dirn))
            r_ = 0.12 - dist if loc else 0.045
            ring_v.append(o_ + dirn * (np.clip(r_, 0.036, 0.062) + out_ + 0.0015 * np.sin(g_ * 5)))
    for r in range(len(prof) - 1):
        for i in range(30):
            j = (i + 1) % 30
            ring_f.append((r * 30 + i, r * 30 + j, (r + 1) * 30 + j, (r + 1) * 30 + i))
    cuffs.append(fix((np.array(ring_v), ring_f)))
cu = subdivide(join(*cuffs), 1)
add('cuffs', cu, nearest_weights(cu[0]), 'cloth', 300, density=0.9, tint=None if side == 0 else 'patch', far=0)
flaps = [stick(subdivide(box((0.135, 0.012, 0.055), 0.006, 3), 1), s_ * (0.105 if side == 0 else 0.10), 0.965 if side == 0 else 0.93, True, 0.004, 0, y_only=True) for s_ in (-1, 1)]
flaps += [stick(subdivide(box((0.105, 0.011, 0.045), 0.005, 3), 1), s_ * 0.085, 1.335, True, 0.003, 0) for s_ in (-1, 1)] if side else []
fp = join(*flaps)
add('flaps', fp, skirt_weights(fp[0], nearest_weights(fp[0]), 0.99, 0.2), 'cloth', 150, density=0.9, tint='edge', far=0)


def leg_wrap(z0, z1, amount, kind):
    lv, lf, _ = group_of('helper-tights', lambda c: z0 < c[2] < z1 and abs(c[0]) < 0.3)
    lv = inflate(lv, lf, amount)
    w = subdivide((lv, lf), 3)
    q = w[0]
    out = np.zeros(len(q))
    for sign in (-1, 1):
        m = q[:, 0] * sign > 0
        cx, cy = q[m, 0].mean(), q[m, 1].mean()
        a = np.arctan2(q[m, 1] - cy, q[m, 0] - cx) * sign
        if kind == 'puttee':
            # One strip of cloth wound up the shin: a rising saw-tooth edge.
            t = (q[m, 2] / 0.047 + a / (2 * np.pi)) % 1
            out[m] = 0.0065 * t ** 1.5 - 0.001 + 0.0012 * np.sin(q[m, 2] * 160 + a * 3)
        else:
            fold = np.exp(-(((q[m, 2] - 0.15) / 0.05) ** 2))
            out[m] = 0.004 * fold * np.sin(q[m, 2] * 230 + 2 * np.sin(a * 2)) + 0.002 * np.sin(a * 2 + q[m, 2] * 30)
    return inflate(q, w[1], out), w[1]


if side == 0:
    pt = leg_wrap(0.105, 0.475, 0.016, 'puttee')
    add('puttees', pt, nearest_weights(pt[0]), 'puttee', 420, density=0.9, far=70)
    bv, bf, _ = group_of('helper-tights', lambda c: c[2] < 0.15 and abs(c[0]) < 0.4)
else:
    pt = leg_wrap(0.105, 0.42, 0.02, 'boot')
    add('puttees', pt, nearest_weights(pt[0]), 'leather', 360, density=0.9, far=70)
    bv, bf, _ = group_of('helper-tights', lambda c: c[2] < 0.15 and abs(c[0]) < 0.4)
bv = inflate(bv, bf, 0.012)
boots = subdivide((bv, bf), 2)
q = boots[0]
q[:, 2] = np.maximum(q[:, 2], 0.013)
# Toe cap seam, ankle creases and a counter at the heel.
crease = np.exp(-(((-q[:, 1] - 0.112) / 0.006) ** 2)) * (q[:, 2] > 0.02)
folds_ = np.exp(-(((-q[:, 1] - 0.055) / 0.03) ** 2)) * np.sin(-q[:, 1] * 330) * np.clip((q[:, 2] - 0.05) / 0.02, 0, 1)
boots = (inflate(q, boots[1], -0.0028 * crease + 0.0022 * folds_), boots[1])
q = boots[0]
toe = np.clip((-q[:, 1] - 0.13) / 0.08, 0, 1)
q[:, 2] += 0.010 * toe * (q[:, 2] > 0.03)
sole = []
for sign in (-1, 1):
    m = (q[:, 0] * sign > 0) & (q[:, 2] < 0.045)
    pts = q[m][:, :2]
    ctr = pts.mean(0)
    a = np.arctan2(pts[:, 1] - ctr[1], pts[:, 0] - ctr[0])
    outline = []
    for k in range(28):
        g = -np.pi + 2 * np.pi * k / 28
        near = np.abs(np.arctan2(np.sin(a - g), np.cos(a - g))) < 0.13
        d = pts[near] - ctr
        r = np.linalg.norm(d, axis=1).max() if near.any() else 0.05
        outline.append(ctr + np.array([np.cos(g), np.sin(g)]) * (r + 0.001))
    o = np.array(outline)
    h = [(-0.004, 0.97), (0.004, 1.0), (0.018, 1.0), (0.022, 0.98)]
    sv = np.concatenate([np.c_[ctr + (o - ctr) * s, np.full(28, z)] for z, s in h])
    sf = [(r * 28 + i, r * 28 + (i + 1) % 28, (r + 1) * 28 + (i + 1) % 28, (r + 1) * 28 + i) for r in range(3) for i in range(28)]
    sf += [tuple(range(28))[::-1], tuple(84 + i for i in range(28))]
    sole.append((sv, sf))
boots = join(boots, *sole)
add('boots', boots, nearest_weights(boots[0]), 'boot', 560, density=0.8, far=90)

# ---------------------------------------------------------------- hands and head
hf = [f for f in G['body'] if W[F[f]][:, [I['handL'], I['handR']]].sum(1).mean() > 0.35]
hv, hfc, hi = kit.select(V, F, hf)
# Leather gloves: thick fingers and a cuff that swallows the sleeve.
hands = subdivide((inflate(hv, hfc, 0.0055), hfc), 1)
add('hands', hands, nearest_weights(hands[0]), 'glove', 620, density=1.0, far=70)

heads = [f for f in G['body'] if V[F[f]].mean(0)[2] > 1.475 and abs(V[F[f]].mean(0)[0]) < 0.12]
hv, hfc, hi = kit.select(V, F, heads)
head = subdivide((hv, hfc), 2)
eye_l, eye_r = [V[np.unique([i for f in G['joint-%s-eye' % s] for i in F[f]])].mean(0) for s in 'lr']
teeth = V[np.unique([i for f in G['helper-upper-teeth'] for i in F[f]])]
mouth = np.array([0, teeth[:, 1].min(), teeth[:, 2].min() + 0.002])
face_y = head[0][np.abs(head[0][:, 0]) < 0.01][:, 1].min()
hw = nearest_weights(head[0])
add('head', head, hw, 'face', 1500, density=2.1, far=130)
parts[-1]['marks'] = dict(eye_l=eye_l, eye_r=eye_r, mouth=mouth, face=face_y)
eyes = []
for s in 'lr':
    ev, ef, _ = kit.select(V, F, G['helper-%s-eye' % s])
    eyes.append((ev, ef))
eyes = subdivide(join(*eyes), 2)
add('eyes', eyes, rigid(eyes[0], head=1), 'eye', 60, density=2.6, far=0)
parts[-1]['marks'] = dict(eye_l=eye_l, eye_r=eye_r)

ftree = kit.tree(*head)


def on_face(x, z, lift):
    loc, n, _, _ = ftree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    return np.array(loc) + np.array(n) * lift


mz = mouth[2] + 0.0125
hair = []
for s in (-1, 1):
    pts = [on_face(s * x, mz + dz, 0.0025) for x, dz in ((0.001, 0.001), (0.010, 0.002), (0.020, -0.001), (0.030, -0.007), (0.037 if side == 0 else 0.032, -0.013))]
    hair.append(tube(pts, [0.0055, 0.0072, 0.0068, 0.0045, 0.0015], 12, 0.003))
m = join(*hair)
add('moustache', m, rigid(m[0], head=1), 'hair', 90, 'moustache', density=1.4, far=0)

# ---------------------------------------------------------------- gas mask
# Rubbered cloth drawn tight over the face, two round glasses in brass rims
# and a screw-in canister. The Germans wore theirs in leather.
gf = [f for f in heads if (lambda c: c[1] < J['head'][0][1] - 0.012 - 0.25 * max(0, abs(c[0]) - 0.06) and mouth[2] - 0.058 < c[2] < eye_l[2] + 0.055)(V[F[f]].mean(0))]
gv, gfc, _ = kit.select(V, F, gf)
gv = inflate(gv, gfc, 0.009)
gv = kit.smooth(gv, gfc, 9, 0.55)
gv = inflate(gv, gfc, 0.010)
gm = subdivide((gv, gfc), 2)
q = gm[0]
gm = (inflate(q, gm[1], 0.0011 * np.sin(np.arctan2(q[:, 0], q[:, 2] - mouth[2]) * 11 + 2 * np.sin(q[:, 2] * 70)) * np.clip(np.hypot(q[:, 0], q[:, 2] - mouth[2]) / 0.05 - 0.6, 0, 1)), gm[1])
add('mask', gm, rigid(gm[0], head=1), 'rubber', 420, 'mask', density=1.7, far=60)
mtree = kit.tree(*gm)


def on_mask(x, z):
    loc, n, _, _ = mtree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    return np.array(loc), np.array(n)


rims, panes = [], []
for e in (eye_l, eye_r):
    p_, n_ = on_mask(e[0] * 1.13, e[2] - 0.001)
    n_ = n_ * [0.75, 1, 0.5]
    n_ /= np.linalg.norm(n_)
    rot = np.array((-Vector(n_)).to_track_quat('Y', 'Z').to_matrix())
    ring_ = lathe([(0.0230, 0.004), (0.0280, 0.002), (0.0292, -0.005), (0.0276, -0.0095), (0.0238, -0.010), (0.0220, -0.006)], 28, axis='y')
    rims.append((ring_[0] @ rot.T + p_, ring_[1]))
    pane = lathe([(0.0005, -0.0085), (0.011, -0.0082), (0.0195, -0.0066), (0.0232, -0.0045)], 28, axis='y')
    panes.append((pane[0] @ rot.T + p_, pane[1]))
rim_ = join(*map(fix, rims))
add('rims', rim_, rigid(rim_[0], head=1), 'brass' if side == 0 else 'steel', 190, 'mask', density=1.3, far=30)
pane = join(*map(fix, panes))
add('panes', pane, rigid(pane[0], head=1), 'glass', 70, 'mask', density=1.4, far=24)
p_, n_ = on_mask(0, mouth[2] - 0.004)
if side == 0:
    can_ = [(0.0005, -0.088), (0.030, -0.088), (0.036, -0.085), (0.0375, -0.080), (0.0375, -0.066), (0.0395, -0.065), (0.0395, -0.060), (0.0375, -0.059), (0.0375, -0.024), (0.031, -0.020), (0.030, 0.012)]
else:
    can_ = [(0.0005, -0.074), (0.036, -0.074), (0.0425, -0.071), (0.0435, -0.066), (0.0435, -0.050), (0.0455, -0.049), (0.0455, -0.044), (0.0435, -0.043), (0.0435, -0.026), (0.033, -0.018), (0.032, 0.012)]
snout = place(lathe(can_, 32, axis='y'), p_ + [0, 0.004, 0], (0.42, 0, 0))
add('canister', fix(snout), rigid(snout[0], head=1), 'canister', 260, 'mask', density=1.2, far=44)
bands = []
for s_ in (-1, 1):
    for z0, z1 in ((eye_l[2] + 0.012, eye_l[2] + 0.004), (mouth[2] - 0.004, eye_l[2] - 0.034)):
        bands.append([(s_ * 0.068, hy_ := J['head'][0][1] - 0.045, z0), (s_ * 0.088, hy_ + 0.05, (z0 + z1) / 2), (s_ * 0.07, hy_ + 0.115, z1), (s_ * 0.004, hy_ + 0.145, z1)])
bs = join(*[strap(b_, 0.014, 0.003, ftree, 0.004, (0, J['head'][0][1], 0), 0.008) for b_ in bands])
add('bands', bs, rigid(bs[0], head=1), 'leather', 160, 'mask', density=0.8, far=0)

# ---------------------------------------------------------------- headgear
hc = np.array([0, J['head'][0][1] + 0.002, 0.0])
crown = head[0][:, 2].max()
hy = 0.5 * (head[0][head[0][:, 2] > 1.66][:, 1].min() + head[0][head[0][:, 2] > 1.66][:, 1].max())


def seat(part, z=0.0, tilt=0.06):
    v, f = part
    v = v * 1.09
    c, s = np.cos(tilt), np.sin(tilt)
    y, zz = v[:, 1].copy(), v[:, 2].copy()
    v[:, 1] = y * c + zz * s + hy
    v[:, 2] = -y * s + zz * c + z
    return v, f


n = 64
if side == 0:
    # Adrian M15: rolled bowl, separate brim, comb and a stamped badge.
    bowl = [(0.1005, 0.0), (0.1015, 0.012), (0.1015, 0.035), (0.099, 0.058), (0.092, 0.08), (0.079, 0.099), (0.060, 0.113), (0.036, 0.1215), (0.012, 0.1245), (0.0005, 0.125)]
    dome = lathe(bowl, n, (1.0, 1.24))
    rim = [(0.099, 0.003), (0.104, 0.001), (0.119, -0.011), (0.1255, -0.0165), (0.1265, -0.0185), (0.125, -0.0195), (0.1185, -0.0145), (0.103, -0.003), (0.097, -0.001)]
    brim = lathe(rim, n, (1.0, 1.21))
    b = brim[0]
    y = b[:, 1] / 0.15
    b[:, 2] += -0.010 * np.clip(-y, 0, 1) ** 2 + -0.013 * np.clip(y, 0, 1) ** 2 + 0.008 * np.clip(np.abs(b[:, 0]) / 0.12, 0, 1) ** 2 * (1 - np.abs(y)).clip(0, 1)
    path = [(0, 0.1235 * np.sin(a) * 1.0 + 0.0, 0.035 + 0.09 * np.cos(a)) for a in np.linspace(-1.05, 1.25, 14)]
    comb_v, comb_f = [], []
    for k, (x, yy, z) in enumerate(path):
        e = np.sin(np.pi * (k + 0.35) / 13.7) ** 0.5
        t = np.array([0, np.sin(np.linspace(-1.05, 1.25, 14)[k]) * 1.0, np.cos(np.linspace(-1.05, 1.25, 14)[k])])
        base = np.array([x, yy, z])
        for ox, up in ((-0.0125, -0.002), (-0.009, 0.004 * e), (-0.005, 0.0135 * e), (0.0, 0.016 * e), (0.005, 0.0135 * e), (0.009, 0.004 * e), (0.0125, -0.002)):
            comb_v.append(base + np.array([ox, 0, 0]) + t * up)
    for k in range(13):
        for i in range(6):
            comb_f.append((k * 7 + i, k * 7 + i + 1, (k + 1) * 7 + i + 1, (k + 1) * 7 + i))
    badge = place(box((0.034, 0.005, 0.038), 0.006, 3), (0, -0.1265, 0.040), (-0.12, 0, 0))
    grenade = place(lathe([(0.0005, -0.009), (0.0085, -0.005), (0.0098, 0), (0.0085, 0.006), (0.0005, 0.0095)], 16), (0, -0.1295, 0.036))
    flame = place(box((0.012, 0.004, 0.020), 0.0035, 2, 0.4), (0, -0.1280, 0.052), (-0.12, 0, 0))
    hat = join(fix(dome), fix(brim), fix((np.array(comb_v), comb_f)), badge, grenade, flame)
    hat = seat(subdivide(hat, 1), eye_l[2] + 0.034, 0.07)
    tilt_z = eye_l[2] + 0.034
else:
    # Stahlhelm M16: deep skirt over the ears, stepped visor, side lugs.
    bowl = [(0.109, 0.0), (0.110, 0.02), (0.1085, 0.045), (0.103, 0.07), (0.092, 0.093), (0.075, 0.110), (0.052, 0.121), (0.026, 0.1265), (0.0005, 0.128)]
    dome = lathe(bowl, n, (1.0, 1.21))
    rim = [(0.109, 0.002), (0.1115, -0.010), (0.118, -0.027), (0.124, -0.042), (0.1255, -0.046), (0.1240, -0.0475), (0.116, -0.030), (0.108, -0.006)]
    brim = lathe(rim, n, (1.0, 1.2))
    b = brim[0]
    ang = np.abs(np.arctan2(b[:, 0], -b[:, 1]))
    visor = 1 - np.clip((ang - 0.95) / 0.3, 0, 1)
    visor = visor * visor * (3 - 2 * visor)
    down = np.clip(-b[:, 2] / 0.047, 0, 1)
    b[:, 2] += visor * down * 0.031 - (1 - visor) * down * 0.012
    b[:, 1] -= visor * down * 0.017
    b[:, 0] *= 1 - 0.05 * (1 - visor) * down
    lugs = [place(lathe([(0.0105, 0), (0.0105, 0.012), (0.008, 0.0155), (0.0005, 0.016)], 18, axis='x'), (s * 0.106, -0.012, 0.045), (0, 0, 0 if s > 0 else np.pi)) for s in (-1, 1)]
    hat = join(fix(dome), fix(brim), *lugs)
    hat = seat(subdivide(hat, 1), eye_l[2] + 0.040, 0.05)
    tilt_z = eye_l[2] + 0.04
liner = seat(lathe([(0.097, 0.018), (0.099, -0.004), (0.0935, -0.006), (0.0915, 0.02)], 40, (1.0, 1.22)), tilt_z, 0.06)
add('helmet', fix(hat), rigid(hat[0], head=1), 'helmet', 1000, 'helmet', density=1.3, far=150)
add('liner', fix(liner), rigid(liner[0], head=1), 'leather', 80, 'helmet', density=0.6, far=0)
chin = []
for s in (-1, 1):
    pts = [(s * 0.088, hy - 0.012, tilt_z), (s * 0.0795, hy - 0.022, tilt_z - 0.05), (s * 0.063, hy - 0.052, mouth[2] - 0.028), (s * 0.03, mouth[1] - 0.004, mouth[2] - 0.052), (0, mouth[1] - 0.010, mouth[2] - 0.056)]
    chin.append(pts)
ch = strap(chin[0] + chin[1][::-1][1:], 0.011, 0.0025, ftree, 0.002, (0, hy, 0), 0.006)
add('chinstrap', ch, rigid(ch[0], head=1), 'leather', 110, 'helmet', density=0.8, far=0)

if side == 0:
    cap = lathe([(0.0965, -0.012), (0.099, 0.0), (0.099, 0.034), (0.094, 0.066), (0.089, 0.076), (0.083, 0.078), (0.0005, 0.072)], 48, (1.0, 1.22))
else:
    cap = lathe([(0.0965, -0.012), (0.0985, 0.0), (0.0985, 0.034), (0.112, 0.056), (0.117, 0.064), (0.112, 0.072), (0.07, 0.080), (0.0005, 0.081)], 48, (1.0, 1.2))
    cap[0][:, 2] += np.clip(-cap[0][:, 1], 0, 0.1) * 0.16 * (cap[0][:, 2] > 0.045)
peak_v, peak_f = [], []
for r in range(5):
    for i in range(17):
        a = -1.05 + 2.1 * i / 16
        q = 0.098 + 0.040 * (r / 4) * np.cos(a * 1.32) ** 0.7
        peak_v.append((np.sin(a) * q, -np.cos(a) * q * 1.21, 0.002 - 0.021 * (r / 4) ** 1.2 * np.cos(a)))
for r in range(4):
    for i in range(16):
        peak_f.append((r * 17 + i, r * 17 + i + 1, (r + 1) * 17 + i + 1, (r + 1) * 17 + i))
pv = np.array(peak_v)
pn = len(pv)
pv = np.concatenate([pv, pv - [0, 0, 0.003]])
peak = pv, peak_f + [tuple(i + pn for i in f[::-1]) for f in peak_f] + [(4 * 17 + i, 4 * 17 + i + 1, pn + 4 * 17 + i + 1, pn + 4 * 17 + i) for i in range(16)]
cap = seat(subdivide(fix(cap), 1), tilt_z + 0.004, 0.09)
peak = seat(fix(peak), tilt_z + 0.004, 0.09)
add('cap', cap, rigid(cap[0], head=1), 'cloth', 260, 'cap', density=1.2, tint='cap', far=90)
add('peak', peak, rigid(peak[0], head=1), 'black', 70, 'cap', density=0.8, far=20)

# ---------------------------------------------------------------- webbing
centre = (0, 0.02, 0)
rings = [(0.20 * np.sin(a), 0.02 - 0.16 * np.cos(a), waist - 0.006 * np.cos(a)) for a in np.linspace(0, 2 * np.pi, 20, endpoint=False)]
bl = strap(rings, 0.052, 0.0065, surface, 0.0035, centre, 0.012, True)
add('belt', bl, nearest_weights(bl[0]), 'leather', 170, density=0.9, far=0)
buckle = join(stick(box((0.058, 0.007, 0.046), 0.005, 2), 0, waist, True, 0.012), stick(lathe([(0.0005, 0), (0.017, 0), (0.018, -0.003), (0.015, -0.005), (0.0005, -0.006)], 20, axis='y'), 0, waist, True, 0.0165))
add('buckle', buckle, nearest_weights(buckle[0]), 'brass', 70, density=1.0, far=0)
yoke = []
for s in (-1, 1):
    yoke.append(strap([on(s * 0.095, waist + 0.02)[0], on(s * 0.10, 1.2)[0], on(s * 0.10, 1.36)[0], (s * 0.097, 0.0, 1.50), on(s * 0.085, 1.36, False)[0], on(s * 0.045, 1.22, False)[0], on(s * 0.03, waist + 0.02, False)[0]], 0.036, 0.0055, surface, 0.0045, centre, 0.014))
y = join(*yoke)
add('yoke', y, nearest_weights(y[0]), 'leather', 300, density=0.8, far=0)


def pouch(w, h, d):
    lid = place(box((w + 0.005, d + 0.004, h * 0.46), 0.006, 3), (0, -d * 0.5 - 0.001, h * 0.28))
    tab = place(box((0.013, 0.005, h * 0.42), 0.003, 2), (0, -d - 0.0035, -h * 0.06))
    stud = place(lathe([(0.0005, -0.004), (0.0035, -0.003), (0.004, 0)], 10, axis='y'), (0, -d - 0.006, -h * 0.17))
    return join(place(box((w, d, h), 0.008, 3), (0, -d * 0.5, 0)), lid, tab, stud)


pouches = []
if side == 0:
    for x in (-0.105, 0.105):
        pouches.append(stick(pouch(0.118, 0.092, 0.052), x, waist - 0.008, True, 0.004, 0, y_only=True))
    pouches.append(stick(pouch(0.118, 0.092, 0.052), 0, waist - 0.008, False, 0.004, 0, y_only=True))
else:
    for x in (-0.142, -0.095, -0.048, 0.048, 0.095, 0.142):
        pouches.append(stick(pouch(0.046, 0.092, 0.044), x, waist - 0.006, True, 0.004, 0, y_only=True))
po = join(*pouches)
add('pouches', po, nearest_weights(po[0]), 'leather', 420 if side == 0 else 560, density=0.8, far=60)

if side == 0:
    buttons = [stick(lathe([(0.0005, -0.005), (0.006, -0.004), (0.0085, -0.001), (0.0085, 0.001)], 14, axis='y'), s * 0.062, z, True, 0.002) for z in (1.42, 1.34, 1.26, 1.18, 1.10) for s in (-1, 1)]
else:
    buttons = [stick(lathe([(0.0005, -0.005), (0.006, -0.004), (0.0085, -0.001), (0.0085, 0.001)], 14, axis='y'), 0.0, z, True, 0.002) for z in (1.42, 1.33, 1.24, 1.15)]
bt = join(*buttons)
add('buttons', bt, nearest_weights(bt[0]), 'brass', 100, density=0.6, far=0)
sh = join(*[strap([(s * 0.10, -0.008, 1.50), (s * 0.135, -0.010, 1.475), (s * 0.180, -0.014, 1.44)], 0.042, 0.004, surface, 0.004, (0, 0, 0), 0.01) for s in (-1, 1)])
add('epaulettes', sh, nearest_weights(sh[0]), 'cloth', 60, density=0.8, tint='edge', far=0)

# ---------------------------------------------------------------- things carried
def sling(points, width, mat, flag, thick=0.003, tris=150, density=0.7):
    st = strap(points, width, thick, surface, 0.007, centre, 0.014)
    add('sling-' + flag + str(len(parts)), st, nearest_weights(st[0]), mat, tris, flag, density=density, far=0)


hip_l, hip_r = [np.array(on(x, 0.95, False)[0]) for x in (0.15, -0.15)]
# Haversack on the left hip, canteen on the right.
bag = subdivide(box((0.235, 0.075, 0.19), 0.022, 3), 1)
bvv = bag[0]
bvv[:, 1] *= 1 + 0.5 * np.clip(-bvv[:, 2] / 0.1, -0.4, 1)
bvv += 0.003 * np.sin(bvv[:, [1, 2, 0]] * 70)
flap = place(subdivide(box((0.242, 0.012, 0.125), 0.005, 2), 1), (0, 0.046, 0.035), (-0.06, 0, 0))
bag = place(join(bag, flap), (0.182, 0.095, 0.93), (0.06, -0.05, -0.95))
add('haversack', bag, rigid(bag[0], pelvis=0.75, thighL=0.25), 'canvas', 260, density=0.8, far=40)
can = lathe([(0.0005, -0.036), (0.06, -0.035), (0.082, -0.026), (0.088, 0), (0.082, 0.026), (0.06, 0.035), (0.0005, 0.036)], 32, axis='y')
can[0][:, 2] *= 1.12
neckp = place(lathe([(0.013, 0), (0.013, 0.028), (0.016, 0.03), (0.016, 0.045), (0.0005, 0.046)], 16), (0, 0, 0.094))
can = place(join(fix(can), fix(neckp)), (-0.185, 0.09, 0.945), (0.05, 0.12, 0.9))
add('canteen', can, rigid(can[0], pelvis=0.75, thighR=0.25), 'canteen', 190, density=0.7, far=30)
sling([on(0.13, 0.99, False)[0], on(0.06, 1.2, False)[0], (-0.13, 0.02, 1.49), on(-0.07, 1.33)[0], on(0.05, 1.16)[0], on(0.15, 1.0)[0]], 0.03, 'canvas', 'core')
sling([on(-0.14, 0.99, False)[0], on(-0.05, 1.2, False)[0], (0.125, 0.02, 1.49), on(0.075, 1.33)[0], on(-0.04, 1.16)[0], on(-0.15, 1.0)[0]], 0.022, 'leather', 'core')

# Gas mask tin, worn high on the chest or slung behind.
if side == 0:
    tin = place(box((0.17, 0.055, 0.12), 0.012, 3), (0, 0, 0))
    lid = place(box((0.176, 0.06, 0.03), 0.008, 3), (0, 0, 0.052))
    tin = stick(join(tin, lid), -0.02, 1.17, True, 0.034, 0.03, y_only=True)
    add('tin', tin, nearest_weights(tin[0]), 'canvas', 130, 'tin', density=0.9, far=30)
else:
    tin = lathe([(0.0005, -0.082), (0.05, -0.081), (0.053, -0.076), (0.053, 0.05), (0.056, 0.052), (0.056, 0.08), (0.052, 0.083), (0.0005, 0.084)], 28)
    ribs = 0.0018 * np.sin(tin[0][:, 2] * 260)
    tin = place(fix(tin), (0.03, 0.155, 1.02), (0.05, 1.35, 0.1))
    add('tin', tin, rigid(tin[0], pelvis=0.5, spine=0.5), 'canteen', 160, 'tin', density=0.8, far=40)

# The pack: squared knapsack, rolled blanket over the top, mess tin, spare boots.
back = on(0, 1.3, False)[0][1]
sack = subdivide(box((0.335, 0.165, 0.345), 0.028, 4), 1)
q = sack[0]
q[:, 1] *= 1 + 0.16 * np.cos(q[:, 0] * 8) * np.cos(q[:, 2] * 7)
q[:, 0] *= 1 + 0.05 * np.cos(q[:, 2] * 8)
q += 0.0035 * np.sin(q[:, [2, 0, 1]] * 52 + 1) + 0.0018 * np.sin(q[:, [1, 2, 0]] * 120)
sack = place(sack, (0, back + 0.094, 1.245), (0.05, 0, 0))
fl = subdivide(box((0.350, 0.018, 0.245), 0.008, 3), 1)
fl[0][:] += 0.003 * np.sin(fl[0][:, [2, 0, 1]] * 48)
fl[0][:, 1] -= 0.012 * np.clip(np.abs(fl[0][:, 0]) / 0.17, 0, 1) ** 3
fl = place(fl, (0, back + 0.188, 1.305), (0.05, 0, 0))
lid_ = place(subdivide(box((0.350, 0.175, 0.020), 0.008, 3), 1), (0, back + 0.100, 1.422), (0.05, 0, 0))
flank = [place(subdivide(box((0.050, 0.105, 0.16), 0.016, 3), 1), (s_ * 0.188, back + 0.100, 1.20), (0.05, 0, 0)) for s_ in (-1, 1)]
if side == 0:
    # Blanket and tent half rolled hard and strapped across the top.
    roll_pts = [(x_, back + 0.092 + 0.010 * (x_ / 0.26) ** 2, 1.497 - 0.050 * (abs(x_) / 0.26) ** 2.6) for x_ in np.linspace(-0.265, 0.265, 9)]
    roll = tube(roll_pts, 0.064, 28, 0.012)
else:
    roll_pts = [(-0.212, back + 0.090, 1.13), (-0.210, back + 0.090, 1.29), (-0.178, back + 0.086, 1.425), (-0.08, back + 0.080, 1.478), (0.08, back + 0.080, 1.478), (0.178, back + 0.086, 1.425), (0.210, back + 0.090, 1.29), (0.212, back + 0.090, 1.13)]
    roll = tube(roll_pts, 0.052, 28, 0.012)
r = roll[0]
nr_ = 28
seg = np.arange(len(r)) // nr_
gth = np.arange(len(r)) % nr_
pinch = sum(np.exp(-(((r[:, 0] - c_) / 0.016) ** 2)) for c_ in (-0.105, 0.105)) if side == 0 else 0
roll = (inflate(r, roll[1], 0.0045 * np.sin(gth * 2 * np.pi / nr_ * 5 + seg * 0.09) + 0.003 * np.sin(seg * 0.8 + gth) - 0.013 * pinch), roll[1])
mess = place(lathe([(0.0005, 0), (0.064, 0), (0.067, 0.004), (0.067, 0.060), (0.071, 0.062), (0.071, 0.080), (0.063, 0.087), (0.0005, 0.088)], 30, (1.1, 0.78), 'y'), (0, back + 0.192, 1.335 if side == 0 else 1.31))
body_ = join(sack, fl, lid_, *flank)
add('pack', body_, rigid(body_[0], pack=1), 'canvas' if side == 0 else 'hide', 560, 'pack', density=1.0, far=90)
add('roll', roll, rigid(roll[0], pack=1), 'blanket', 420, 'pack', density=0.9, far=90)
add('mess', fix(mess), rigid(mess[0], pack=1), 'steel', 190, 'pack', density=0.8, far=30)
ties, bucks = [], []
over = kit.tree(*join(body_, roll))
for s in (-0.105, 0.105):
    pts_ = [(s, back + 0.0, 1.462), (s, back + 0.030, 1.560), (s, back + 0.095, 1.585), (s, back + 0.160, 1.545), (s, back + 0.196, 1.43), (s, back + 0.215, 1.30), (s, back + 0.200, 1.16), (s, back + 0.170, 1.075)]
    ties.append(strap(pts_, 0.024, 0.005, over, 0.005, (0, back + 0.09, 0), 0.014))
    hit_, nh, _, _ = over.ray_cast(Vector((s, 1.5, 1.185)), Vector((0, -1, 0)))
    if hit_:
        fr = join(place(box((0.038, 0.008, 0.007), 0.002, 1), (0, 0, 0.015)), place(box((0.038, 0.008, 0.007), 0.002, 1), (0, 0, -0.015)), place(box((0.007, 0.008, 0.036), 0.002, 1), (0.0165, 0, 0)), place(box((0.007, 0.008, 0.036), 0.002, 1), (-0.0165, 0, 0)))
        bucks.append(place(fr, (hit_[0], hit_[1] + 0.012, 1.185)))
ti = join(*ties)
add('ties', ti, rigid(ti[0], pack=1), 'leather', 200, 'pack', density=0.7, far=0)
if bucks:
    bk = join(*bucks)
    add('buckles', bk, rigid(bk[0], pack=1), 'brass', 120, 'pack', density=0.6, far=0)
# Entrenching spade on the flank of the pack: blade up, ash handle down.
blade = subdivide(box((0.016, 0.150, 0.190), 0.006, 2, -0.12), 1)
shaft = lathe([(0.0005, -0.27), (0.017, -0.268), (0.019, -0.25), (0.014, -0.23), (0.0135, 0.0), (0.016, 0.06), (0.0005, 0.065)], 14)
sx = 0.232 if side == 0 else -0.262
spade = place(fix(shaft), (sx, back + 0.10, 1.19), (0.05, 0, 0))
bl_ = place(blade, (sx, back + 0.10, 1.325), (0.05, 0, 0))
add('spade', bl_, rigid(bl_[0], pack=1), 'steel', 90, 'pack', density=0.7, far=16)
add('handle', spade, rigid(spade[0], pack=1), 'ash', 90, 'pack', density=0.6, far=16)

# Assault troops: grenade sacks under both arms.
sacks = []
for s in (-1, 1):
    g = subdivide(box((0.12, 0.085, 0.19), 0.03, 3), 1)
    g[0][:] += 0.004 * np.sin(g[0][:, [1, 2, 0]] * 55 + s)
    top_ = [place(lathe([(0.0005, -0.03), (0.026, -0.026), (0.03, 0), (0.026, 0.026), (0.01, 0.034), (0.008, 0.05), (0.0005, 0.051)], 16), (dx, dy, 0.1)) for dx, dy in ((-0.028, -0.012), (0.026, 0.01))] if side == 0 else [place(lathe([(0.0005, 0), (0.012, 0), (0.0115, 0.10), (0.015, 0.112), (0.0005, 0.115)], 12), (dx, 0, 0.05), (0.1 * dx, 0.3 * dx, 0)) for dx in (-0.03, 0.0, 0.03)]
    sacks.append(place(join(g, *map(fix, top_)), (s * 0.19, -0.03, 1.16), (0.05, s * 0.10, s * 1.25)))
gs = join(*sacks)
add('grenades', gs, rigid(gs[0], spine=0.7, chest=0.3), 'canvas', 420, 'grenades', density=0.8, far=70)
sling([on(0.10, 1.24, False)[0], (0.085, 0.03, 1.53), on(0.10, 1.38)[0], on(0.145, 1.24)[0]], 0.026, 'canvas', 'grenades', tris=90)
sling([on(-0.10, 1.24, False)[0], (-0.085, 0.03, 1.53), on(-0.10, 1.38)[0], on(-0.145, 1.24)[0]], 0.026, 'canvas', 'grenades', tris=90)

# Medics: brassard on the left arm, white-flapped satchel.
ax = J['upperarm_l'][0] * 0.42 + J['lowerarm_l'][0] * 0.58
ad = J['lowerarm_l'][0] - J['upperarm_l'][0]
ad /= np.linalg.norm(ad)
u = np.cross(ad, [0, 1, 0]); u /= np.linalg.norm(u)
w = np.cross(ad, u)
pts = []
for a in np.linspace(0, 2 * np.pi, 16, endpoint=False):
    pts.append(ax + (u * np.cos(a) + w * np.sin(a)) * 0.07)
arm_tree = surface
band_v, band_f = [], []
for k, t in enumerate(np.linspace(-0.05, 0.05, 6)):
    for i in range(32):
        a = 2 * np.pi * i / 32
        d = u * np.cos(a) + w * np.sin(a)
        o = ax + ad * t
        loc, nn, _, dist = surface.ray_cast(Vector(o + d * 0.12), Vector(-d))
        rad = 0.12 - dist if loc else 0.065
        band_v.append(o + d * (min(rad, 0.085) + 0.004))
for k in range(5):
    for i in range(32):
        j = (i + 1) % 32
        band_f.append((k * 32 + i, k * 32 + j, (k + 1) * 32 + j, (k + 1) * 32 + i))
band = fix((np.array(band_v), band_f))
add('brassard', subdivide(band, 1), nearest_weights(subdivide(band, 1)[0]), 'brassard', 120, 'medic', density=1.3, far=40)
parts[-1]['marks'] = dict(origin=ax, axis=ad, out=np.array([0.78, -0.55, 0.3]))
md = subdivide(box((0.25, 0.10, 0.2), 0.02, 3), 1)
md = place(join(md, place(subdivide(box((0.255, 0.012, 0.15), 0.005, 2), 1), (0, -0.056, 0.03))), (0.215, 0.0, 0.93), (0.0, 0.04, 1.45))
add('medic bag', md, rigid(md[0], pelvis=0.7, thighL=0.3), 'redcross', 230, 'medic', density=1.1, far=60)
parts[-1]['marks'] = dict(origin=np.array([0.215, 0, 0.93]))

# A knitted scarf bunched into the collar.
sc = []
for k, (z, r_) in enumerate(((1.485, 0.118), (1.525, 0.108))):
    ring_ = [(np.sin(a) * r_, neck_y + 0.006 - np.cos(a) * r_ * 1.04, z + 0.034 * -np.cos(a) * 0.9 + 0.006 * np.sin(3 * a + k)) for a in np.linspace(0, 2 * np.pi, 16, endpoint=False)]
    sc.append(ring_)
tv_, tf_ = [], []
for ring_ in sc:
    pth = curve(list(ring_) + [ring_[0]], 0.012)[:-1]
    m_, k_ = len(pth), 12
    base = len(tv_)
    tan = np.roll(pth, -1, 0) - np.roll(pth, 1, 0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    for i, (p_, t_) in enumerate(zip(pth, tan)):
        a_ = np.cross(t_, [0, 0, 1.0]); a_ /= np.linalg.norm(a_)
        b_ = np.cross(t_, a_)
        rad = 0.024 + 0.004 * np.sin(i * 0.9)
        for q_ in range(k_):
            g_ = 2 * np.pi * q_ / k_
            tv_.append(p_ + (a_ * np.cos(g_) + b_ * np.sin(g_)) * rad)
    for i in range(m_):
        j = (i + 1) % m_
        for q_ in range(k_):
            z_ = (q_ + 1) % k_
            tf_.append((base + i * k_ + q_, base + i * k_ + z_, base + j * k_ + z_, base + j * k_ + q_))
scarf = subdivide(fix((np.array(tv_), tf_)), 1)
add('scarf', scarf, rigid(scarf[0], chest=0.5, neck=0.5), 'wool', 260, 'scarf', density=0.9, far=40)

# Officer's field glasses and map case.
g1 = [place(lathe([(0.0005, -0.05), (0.022, -0.05), (0.024, -0.045), (0.022, 0.0), (0.016, 0.02), (0.017, 0.045), (0.014, 0.05), (0.0005, 0.05)], 18), (s * 0.03, 0, 0)) for s in (-1, 1)]
g1.append(box((0.05, 0.014, 0.05), 0.004, 2))
gl = stick(join(*map(fix, g1)), 0, 1.24, True, 0.028, 0, y_only=True)
add('glasses', gl, nearest_weights(gl[0]), 'black', 260, 'glasses', density=0.9, far=30)
sling([on(0.03, 1.27)[0], on(0.075, 1.42)[0], (0.08, 0.04, 1.545), (0, 0.085, 1.535), (-0.08, 0.04, 1.545), on(-0.075, 1.42)[0], on(-0.03, 1.27)[0]], 0.011, 'leather', 'glasses', tris=110)
mc = place(join(box((0.21, 0.03, 0.25), 0.012, 3), place(box((0.215, 0.012, 0.13), 0.005, 2), (0, -0.018, 0.063))), (0.21, 0.0, 0.9), (0.0, 0.05, 1.5))
add('map case', mc, rigid(mc[0], pelvis=0.65, thighL=0.35), 'leather', 110, 'glasses', density=0.8, far=30)

# Scabbard on the left hip.
scab = place(join(box((0.028, 0.018, 0.34), 0.007, 2), place(box((0.024, 0.02, 0.11), 0.006, 2), (0, 0, 0.225))), (0.175, 0.02, 0.87), (-0.12, 0.05, 1.2))
add('bayonet', scab, rigid(scab[0], pelvis=0.6, thighL=0.4), 'black', 80, 'bayonet', density=0.6, far=20)

joints = {}
src = dict(pelvis='pelvis', spine='spine_01', chest='spine_03', neck='neck_01', head='head')
for s in 'LR':
    e = '_' + s.lower()
    src.update({'clavicle' + s: 'clavicle' + e, 'arm' + s: 'upperarm' + e, 'fore' + s: 'lowerarm' + e, 'hand' + s: 'hand' + e, 'thigh' + s: 'thigh' + e, 'calf' + s: 'calf' + e, 'foot' + s: 'foot' + e, 'toe' + s: 'ball' + e})
for k, n_ in src.items():
    joints[k] = J[n_][0].tolist()
joints['pack'] = [0, float(back), 1.33]
joints['handTipL'] = J['middle_01_l'][0].tolist()
joints['handTipR'] = J['middle_01_r'][0].tolist()
joints['palmL'] = np.mean([J[f'{f}_01_l'][0] for f in ('index', 'pinky')], 0).tolist()
joints['palmR'] = np.mean([J[f'{f}_01_r'][0] for f in ('index', 'pinky')], 0).tolist()
pickle.dump(dict(side=side, parts=parts, joints=joints), open(os.path.join(work, f'soldier{side}.pkl'), 'wb'))
print('parts', len(parts), 'low tris', sum(p['tris'] for p in parts), round(time.time() - t0, 1), flush=True)
