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
FLAGS = dict(core=0, pack=1, tin=2, moustache=3, grenades=4, medic=5, scarf=6, helmet=7, cap=8, glasses=9, bayonet=10)

kit.clear()
shape = [
    ('macrodetails', 'caucasian-male-young', 1),
    ('macrodetails', 'universal-male-young-averagemuscle-averageweight', 0.75),
    ('macrodetails', 'universal-male-young-maxmuscle-averageweight', 0.25),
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
gaiter, tails = (0.445, 0.60) if side == 0 else (0.39, 0.84)
slim = (inflate(tr[0], tr[1], -0.014 * np.clip((tr[0][:, 2] - tails) / 0.06, 0, 1)), tr[1])
seen = [n for n, f in enumerate(slim[1]) if gaiter < slim[0][list(f)][:, 2].mean() < tails + 0.26]
cut = kit.select(slim[0], slim[1], seen)[:2]
add('trousers', cut, nearest_weights(cut[0]), 'trousers', 560, density=0.8, far=110)


# ---------------------------------------------------------------- the coat
waist = 1.045
hem = 0.56 if side == 0 else 0.80
cv, cf, ci = group_of('helper-tights', lambda c: (c[2] > 0.97 or abs(c[0]) > 0.3) and c[2] < 1.497 - 0.25 * c[1])
arm = np.clip((np.abs(cv[:, 0]) - 0.2) / 0.08, 0, 1)
belt = np.exp(-(((cv[:, 2] - waist) / 0.035) ** 2)) * (1 - arm)
cv = inflate(cv, cf, 0.030 * (1 - arm) + 0.024 * arm - 0.015 * belt + 0.006 * np.clip(cv[:, 2] - 1.3, 0, 0.1) * 10)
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
coat = cached('coat', lambda: kit.drape(coat, collider, pin, frames=34, bend=0.35 if side == 0 else 0.5, tension=18, shrink=-0.055, gravity=0.9))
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
collar = []
for k, (r, z) in enumerate([(0.083, 1.455), (0.08, 1.495), (0.079, 1.53), (0.083, 1.535), (0.086, 1.528), (0.09, 1.49)] if side == 0 else [(0.085, 1.455), (0.08, 1.50), (0.079, 1.527), (0.086, 1.53), (0.098, 1.485), (0.094, 1.478)]):
    collar.append((r, z))
c = lathe(collar, 40, (1.0, 1.05))
cvv = c[0]
cvv[:, 1] += neck_y + 0.008
cvv[:, 2] += (cvv[:, 1] - neck_y) * 0.36
c = subdivide((cvv, c[1]), 1)
add('collar', c, rigid(c[0], chest=0.6, neck=0.4), 'cloth', 130, tint='patch', density=1.2, far=0)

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
bv = inflate(bv, bf, 0.011)
boots = subdivide((bv, bf), 2)
q = boots[0]
q[:, 2] = np.maximum(q[:, 2], 0.013)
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
        near = np.abs(np.arctan2(np.sin(a - g), np.cos(a - g))) < 0.25
        d = pts[near] - ctr
        r = np.linalg.norm(d, axis=1).max() if near.any() else 0.05
        outline.append(ctr + np.array([np.cos(g), np.sin(g)]) * (r + 0.004))
    o = np.array(outline)
    h = [(-0.004, 0.97), (0.004, 1.0), (0.018, 1.0), (0.022, 0.98)]
    sv = np.concatenate([np.c_[ctr + (o - ctr) * s, np.full(28, z)] for z, s in h])
    sf = [(r * 28 + i, r * 28 + (i + 1) % 28, (r + 1) * 28 + (i + 1) % 28, (r + 1) * 28 + i) for r in range(3) for i in range(28)]
    sf += [tuple(range(28))[::-1], tuple(84 + i for i in range(28))]
    sole.append((sv, sf))
boots = join(boots, *sole)
add('boots', boots, nearest_weights(boots[0]), 'leather', 520, density=0.8, far=90)

# ---------------------------------------------------------------- hands and head
hf = [f for f in G['body'] if W[F[f]][:, [I['handL'], I['handR']]].sum(1).mean() > 0.35]
hv, hfc, hi = kit.select(V, F, hf)
hands = subdivide((hv, hfc), 1)
add('hands', hands, nearest_weights(hands[0]), 'skin', 620, density=1.0, far=70)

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

# ---------------------------------------------------------------- headgear
hc = np.array([0, J['head'][0][1] + 0.002, 0.0])
crown = head[0][:, 2].max()
hy = 0.5 * (head[0][head[0][:, 2] > 1.66][:, 1].min() + head[0][head[0][:, 2] > 1.66][:, 1].max())


def seat(part, z=0.0, tilt=0.06):
    v, f = part
    v = v.copy()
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
add('helmet', fix(hat), rigid(hat[0], head=1), 'helmet', 760, 'helmet', density=1.2, far=130)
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
bl = strap(rings, 0.045, 0.0045, surface, 0.0035, centre, 0.012, True)
add('belt', bl, nearest_weights(bl[0]), 'leather', 170, density=0.9, far=0)
buckle = join(stick(box((0.058, 0.007, 0.046), 0.005, 2), 0, waist, True, 0.012), stick(lathe([(0.0005, 0), (0.017, 0), (0.018, -0.003), (0.015, -0.005), (0.0005, -0.006)], 20, axis='y'), 0, waist, True, 0.0165))
add('buckle', buckle, nearest_weights(buckle[0]), 'brass', 70, density=1.0, far=0)
yoke = []
for s in (-1, 1):
    yoke.append(strap([on(s * 0.095, waist + 0.02)[0], on(s * 0.10, 1.2)[0], on(s * 0.10, 1.36)[0], (s * 0.097, 0.0, 1.50), on(s * 0.085, 1.36, False)[0], on(s * 0.045, 1.22, False)[0], on(s * 0.03, waist + 0.02, False)[0]], 0.026, 0.0035, surface, 0.0035, centre, 0.014))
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
        pouches.append(stick(pouch(0.105, 0.078, 0.042), x, waist - 0.008, True, 0.004, 0, y_only=True))
    pouches.append(stick(pouch(0.105, 0.078, 0.042), 0, waist - 0.008, False, 0.004, 0, y_only=True))
else:
    for x in (-0.142, -0.095, -0.048, 0.048, 0.095, 0.142):
        pouches.append(stick(pouch(0.043, 0.082, 0.036), x, waist - 0.006, True, 0.004, 0, y_only=True))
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
sack = subdivide(box((0.30, 0.125, 0.31), 0.02, 3), 1)
q = sack[0]
q[:, 1] *= 1 + 0.12 * np.cos(q[:, 0] * 9) * np.cos(q[:, 2] * 8)
q += 0.0025 * np.sin(q[:, [2, 0, 1]] * 60 + 1)
sack = place(sack, (0, back + 0.075, 1.27), (0.05, 0, 0))
fl = place(subdivide(box((0.31, 0.015, 0.21), 0.006, 2), 1), (0, back + 0.142, 1.31), (0.05, 0, 0))
roll_pts = [(-0.185, back + 0.075, 1.17), (-0.182, back + 0.075, 1.30), (-0.155, back + 0.07, 1.415), (-0.07, back + 0.065, 1.452), (0.07, back + 0.065, 1.452), (0.155, back + 0.07, 1.415), (0.182, back + 0.075, 1.30), (0.185, back + 0.075, 1.17)]
roll = tube(roll_pts, 0.046, 24, 0.012)
r = roll[0]
seg = np.repeat(np.arange(len(r) // 24), 24) if len(r) % 24 == 0 else np.arange(len(r)) // 24
gth = np.arange(len(r)) % 24
roll = (inflate(r, roll[1], 0.003 * np.sin(gth * 2 * np.pi / 24 * 5 + seg * 0.09) + 0.0022 * np.sin(seg * 0.8 + gth)), roll[1])
mess = place(lathe([(0.0005, 0), (0.062, 0), (0.064, 0.004), (0.064, 0.075), (0.068, 0.077), (0.068, 0.092), (0.06, 0.099), (0.0005, 0.1)], 28, (1.15, 0.72), 'y'), (0, back + 0.145, 1.325))
add('pack', join(sack, fl), rigid(join(sack, fl)[0], pack=1), 'canvas', 260, 'pack', density=0.9, far=60)
add('roll', roll, rigid(roll[0], pack=1), 'blanket', 330, 'pack', density=0.8, far=60)
add('mess', fix(mess), rigid(mess[0], pack=1), 'steel', 150, 'pack', density=0.7, far=20)
ties = []
for s in (-0.085, 0.085):
    ties.append(strap([(s, back + 0.0, 1.462), (s, back + 0.075, 1.505), (s, back + 0.135, 1.455), (s, back + 0.158, 1.35), (s, back + 0.153, 1.2), (s, back + 0.13, 1.115)], 0.018, 0.0035, kit.tree(*join(sack, fl, roll)), 0.004, (0, back + 0.06, 0), 0.014))
ti = join(*ties)
add('ties', ti, rigid(ti[0], pack=1), 'leather', 150, 'pack', density=0.6, far=0)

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
for k, (z, r_) in enumerate(((1.50, 0.090), (1.527, 0.086))):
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
        rad = 0.017 + 0.003 * np.sin(i * 0.9)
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
