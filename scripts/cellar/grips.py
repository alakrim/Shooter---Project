"""How each thing is held. One arm, many poses: the skin is painted once, and
every other grip is the same skin somewhere else.

A pose is told by where the fingers and the palm look, where the palm lies and
where the elbow is; the fingers close by themselves on what they hold. What is
written here is only the idea of a grip. tools/fit.py looks for the way the hand
really lies and keeps it in grips.json, which goes before what is said here.
"""
import json, os
from limb import *
import longarms
import pistol

D = np.pi / 180
FOUND = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grips.json')
deg = lambda q: [tuple(a * D for a in b) for b in q]
OPEN = [(12, 14, 8)] * 4
FIST = [(84, 100, 55)] * 4


def turned(ahead, palm, side):
    """From the hand's own frame into the game's."""
    x = unit(ahead)
    y = unit(np.asarray(palm, float) - x * (np.asarray(palm, float) @ x))
    return np.stack([x, y, np.cross(x, y) * (1 if side == 'R' else -1)], 1)


def solid_of(m):
    """Triangles of a mesh, for the fingers to feel."""
    f = m.f
    return m.v, np.concatenate([f[:, [0, 1, 2]], f[f[:, 2] != f[:, 3]][:, [0, 2, 3]]])


class Grips:
    def __init__(self, cache, talk=True):
        self.L, self.talk, self.kept = Limb(cache), talk, {}

    def held(self, gun, *pieces):
        """What there is to hold, as one closed lump."""
        key = (gun, *pieces)
        if key not in self.kept:
            if gun == 'revolver':
                ms = [pistol.frame(0), pistol.grip(0)]
            else:
                r = longarms.rough(gun)
                ms = [r[k] for k in pieces]
            self.kept[key] = solid_of(pistol.cast(pistol.glue(ms), 0.0011))
        return self.kept[key]

    def arm(self, name, side, ahead, palm, at, elbow, thumb, bends=OPEN, most=FIST, held=None, spread=(0, 0, 0, 0), touch=None, rest=None, squeeze=0.0022):
        """ahead, palm: where the fingers and the palm look; elbow: the way the arm
        goes from the wrist; held: a solid for the fingers to close on; touch, rest:
        where the pad of a finger or of the thumb lies on it."""
        L = self.L
        R, at = turned(ahead, palm, side), np.asarray(at, float)
        flip = np.linalg.det(R) < 0
        bends = deg(bends)
        if held is not None:
            v, f = held
            held = ((v - at) @ R, f[:, ::-1] if flip else f)
            spread = list(spread)
            bends = L.grip(held, bends, deg(most), np.array(spread) * D, squeeze)
            told = []
            for q, to in (touch or {}).items():
                i = QS.index(q)
                x, left = L.reach(q, held, (np.asarray(to, float) - at) @ R, [*bends[i], spread[i] * D])
                bends[i], spread[i] = tuple(x[:3]), x[3] / D
                told.append(f'{q} {float(left) ** 0.5:.1f} mm')
            if rest is not None:
                thumb, left = L.lay(held, (np.asarray(rest, float) - at) @ R, thumb)
                told.append(f'thumb {float(left) ** 0.5:.1f} mm {np.round(thumb[0], 2).tolist()} {np.round(thumb[1], 2).tolist()} {thumb[2]:.0f} {thumb[3]:.0f}')
            if self.talk:
                print(name, [tuple(int(round(a / D)) for a in q) for q in bends], *told, flush=True)
        way, nail, t2, t3 = thumb
        bones, ends = L.bones(bends, (np.asarray(way, float), np.asarray(nail, float), t2 * D, t3 * D), np.asarray(elbow, float) @ R, np.array(spread) * D)
        v, f = L.pose(bones)
        move = lambda q: np.asarray(q) @ R.T + at
        ends = {k: move(q) for k, q in ends.items()}
        ends['wrist'] = move(L.W)
        return Mesh(move(v), f[:, ::-1] if flip else f), ends, bones, R, at

    def idea(self, name):
        return getattr(self, name.replace('.', '_'))()

    def pose(self, name):
        found = json.load(open(FOUND)) if os.path.exists(FOUND) else {}
        if name in found:
            how = {k: found[name][k] for k in ('ahead', 'palm', 'at', 'elbow', 'thumb', 'bends', 'spread')}
        else:
            how = {k: v for k, v in self.idea(name).items() if k not in ('wrap', 'loose')}
        return self.arm(name, 'R' if name.startswith('right') else 'L', **how)

    # --- the right hand ---------------------------------------------------------
    def right_revolver(self):
        return dict(ahead=(0.0, -0.40, -0.915), palm=(-1, 0, -0.06), at=(0.0270, -0.0085, 0.016), elbow=(0.30, -0.36, 0.88), thumb=((0.55, 0.68, 0.48), (-0.45, 0.45, 0.77), 14, 16),
            bends=[(14, 42, 22), (30, 40, 20), (30, 40, 20), (30, 40, 20)], most=[(14, 42, 22), (82, 104, 55), (84, 100, 55), (84, 96, 55)],
            held=self.held('revolver'), spread=(0, 0, 2, 6), touch=dict(index=(0.002, 0.0235, -0.0485)), rest=(-0.0198, 0.0445, -0.0120))

    def wrist(self, gun, trigger, web, **kw):
        """Round the neck of a stock, the thumb over the top."""
        return {**dict(thumb=((0.50, 0.74, 0.45), (-0.55, 0.20, 0.81), 12, 18),
            bends=[(10, 30, 14), (4, 10, 4), (2, 8, 4), (0, 8, 4)], most=[(10, 30, 14), (84, 104, 55), (84, 100, 55), (84, 96, 55)],
            held=self.held(gun, 'frame', 'stock'), spread=(6, 0, 0, 2), touch=dict(index=trigger), rest=web), **kw}

    def right_trenchgun(self):
        return self.wrist('trenchgun', (0.0020, 0.0070, -0.0660), (-0.0150, 0.0230, 0.0040), ahead=(-0.159, -0.422, -0.893), palm=(-0.973, 0.218, 0.070), at=(0.0366, -0.0111, 0.0158), elbow=(0.537, -0.016, 0.844))

    def right_berthier(self):
        return self.wrist('berthier', (0.0020, -0.0110, -0.0640), (-0.0150, 0.0200, 0.0090), ahead=(-0.003, -0.362, -0.932), palm=(-1.000, 0.016, -0.003), at=(0.0402, -0.0201, 0.0298), elbow=(0.427, 0.012, 0.904))

    def right_mp18(self):
        return self.wrist('mp18', (0.0020, -0.0070, -0.0700), (-0.0155, 0.0205, 0.0140), ahead=(0.005, -0.534, -0.845), palm=(-1.000, -0.015, 0.003), at=(0.0371, -0.0071, 0.0264), elbow=(0.320, 0.206, 0.925))

    def handle(self, gun, trigger, web, **kw):
        """Round a pistol grip under the gun."""
        return {**dict(ahead=(0.0, -0.20, -0.98), palm=(-1, 0, -0.06), at=(0.0285, -0.0120, 0.0190), elbow=(0.34, -0.40, 0.85), thumb=((0.55, 0.68, 0.48), (-0.45, 0.45, 0.77), 14, 16),
            bends=[(14, 42, 22), (30, 40, 20), (30, 40, 20), (30, 40, 20)], most=[(14, 42, 22), (82, 104, 55), (84, 100, 55), (84, 96, 55)],
            held=self.held(gun, 'frame', 'stock'), spread=(0, 0, 2, 4), touch=dict(index=trigger), rest=web), **kw}

    def right_chauchat(self):
        return self.handle('chauchat', (0.0020, 0.0250, -0.0490), (-0.0185, 0.0250, -0.0060))

    def right_lewis(self):
        return self.handle('lewis', (0.0020, 0.0250, -0.0500), (-0.0190, 0.0250, -0.0040))

    def right_bolt(self):
        # The knob between two fingers, the thumb on top of it.
        k = np.array([0.0366, 0.0120, -0.0928])
        return dict(ahead=(-0.45, -0.05, -0.89), palm=(-0.50, 0.84, 0.20), at=(0.0570, -0.0040, -0.0400), elbow=(0.52, -0.42, 0.74), thumb=((0.72, 0.62, 0.30), (0.0, -0.30, 0.95), 16, 22),
            bends=[(30, 34, 14), (30, 34, 14), (42, 46, 20), (50, 52, 22)], most=[(30, 34, 14), (30, 34, 14), (42, 46, 20), (50, 52, 22)], held=self.held('berthier', 'bolt'),
            touch=dict(index=k + [0.001, -0.0060, -0.0072], middle=k + [0.003, -0.0080, 0.0050]), rest=k + [0.0, 0.0096, 0.002], loose=42)

    # --- the left hand ----------------------------------------------------------
    def left_lamp(self, solid=None):
        return dict(ahead=(0.10, 0.02, -0.99), palm=(1, 0, 0.1), at=(-0.050, 0.012, 0.006), elbow=(-0.30, -0.40, 0.86), thumb=((0.50, 0.62, 0.60), (-0.1, -0.35, 0.93), 10, 10),
            bends=[(20, 20, 10)] * 4, most=[(80, 72, 42)] * 4, held=solid or self.tin, spread=(-6, 0, 2, 6))

    def under(self, held, at, **kw):
        """Under a fore-end: the wood lies in the palm, the thumb along its near side."""
        return {**dict(ahead=(0.62, 0.34, -0.70), palm=(-0.05, 1, 0.05), at=at, elbow=(-0.52, -0.46, 0.72), thumb=((0.62, 0.42, 0.66), (-0.45, 0.1, 0.88), 8, 10),
            bends=[(10, 12, 6)] * 4, most=[(64, 78, 45)] * 4, held=held, spread=(0, 0, 2, 4)), **kw}

    def left_trenchgun(self):
        return self.under(self.held('trenchgun', 'pump'), (-0.0040, 0.0040, -0.3680), rest=(-0.0205, 0.0400, -0.3900))

    def left_berthier(self):
        return self.under(self.held('berthier', 'stock', 'barrel'), (-0.0040, 0.0060, -0.2560), rest=(-0.0190, 0.0440, -0.2800))

    def left_mp18(self):
        return self.under(self.held('mp18', 'stock', 'frame'), (-0.0050, -0.0060, -0.1880), rest=(-0.0235, 0.0360, -0.2100))

    def left_chauchat(self):
        return dict(ahead=(0.02, -0.16, -0.98), palm=(1, 0, 0.10), at=(-0.0300, 0.0020, -0.1190), elbow=(-0.36, -0.44, 0.82), thumb=((0.55, 0.68, 0.48), (-0.45, 0.45, 0.77), 14, 16),
            bends=[(30, 40, 20)] * 4, most=[(84, 104, 55)] * 4, held=self.held('chauchat', 'stock', 'frame'), spread=(0, 0, 2, 4), rest=(0.0080, 0.0340, -0.1480))

    def left_lewis(self):
        return self.under(self.held('lewis', 'stock'), (-0.0030, -0.0330, -0.4360), ahead=(0.74, 0.14, -0.66), most=[(84, 100, 55)] * 4, thumb=((0.62, 0.42, 0.66), (-0.45, 0.1, 0.88), 14, 16), rest=(-0.0150, 0.0030, -0.4620))

    def left_shell(self):
        c = np.array([0.0, 0.0125, -0.1650])
        v, f = self.held('trenchgun', 'shell')
        return dict(ahead=(0.66, 0.16, -0.73), palm=(-0.10, 0.97, 0.20), at=(-0.0450, -0.0120, -0.1150), elbow=(-0.40, -0.56, 0.72), thumb=((0.78, 0.52, 0.36), (-0.2, 0.15, 0.96), 12, 14),
            bends=[(34, 34, 14), (34, 34, 14), (46, 50, 22), (54, 56, 24)], most=[(34, 34, 14), (34, 34, 14), (46, 50, 22), (54, 56, 24)], held=(v + c, f),
            touch=dict(index=c + [0.0085, -0.0040, -0.0120], middle=c + [0.0070, -0.0070, 0.0080]), rest=c + [-0.0085, 0.0050, 0.0080], loose=42)

    def left_clip(self):
        c = np.array([0.0, 0.1180, -0.1330])
        v, f = self.held('berthier', 'clip')
        return dict(ahead=(0.60, -0.30, -0.74), palm=(0.40, -0.80, 0.30), at=c + [-0.0330, 0.0420, 0.0480], elbow=(-0.52, -0.36, 0.78), thumb=((0.80, 0.52, 0.30), (-0.2, 0.0, 0.97), 12, 14),
            bends=[(34, 34, 14), (34, 34, 14), (46, 50, 22), (54, 56, 24)], most=[(34, 34, 14), (34, 34, 14), (46, 50, 22), (54, 56, 24)], held=(v + c, f),
            touch=dict(index=c + [0.0078, 0.0200, -0.0080], middle=c + [0.0078, 0.0120, 0.0120]), rest=c + [-0.0078, 0.0160, 0.0140], loose=45)

    def left_drum(self):
        return dict(ahead=(0.10, 0.06, -0.99), palm=(0.96, 0.20, 0.05), at=(-0.1745, 0.0120, -0.2760), elbow=(-0.46, -0.42, 0.78), thumb=((0.52, 0.72, 0.46), (-0.5, 0.3, 0.81), 20, 24),
            bends=[(4, 10, 4)] * 4, most=[(70, 90, 55)] * 4, held=self.held('mp18', 'drum'), spread=(6, 2, -2, -6), rest=(-0.1290, 0.0440, -0.2745), wrap=105, loose=32)

    def left_mag(self):
        return dict(ahead=(0.90, -0.02, -0.42), palm=(0.05, 1.0, 0.05), at=(-0.0050, -0.0540, -0.2560), elbow=(-0.52, -0.46, 0.72), thumb=((0.42, 0.72, 0.55), (-0.5, 0.2, 0.84), 16, 20),
            bends=[(4, 10, 4)] * 4, most=[(84, 95, 55)] * 4, held=self.held('chauchat', 'mag'), spread=(4, 1, -1, -4), rest=(-0.0131, -0.0050, -0.2880), wrap=120, loose=32)

    def left_pan(self):
        # Like a plate: fingers under it, the thumb on top.
        return dict(ahead=(0.80, 0.0, -0.60), palm=(0.0, 1.0, 0.0), at=(-0.1040, 0.1175, -0.1350), elbow=(-0.52, -0.46, 0.72), thumb=((0.42, 0.80, 0.42), (-0.5, 0.2, 0.84), 30, 40),
            bends=[(2, 6, 3)] * 4, most=[(60, 60, 30)] * 4, held=self.held('lewis', 'pan', 'frame'), spread=(6, 2, -2, -6), rest=(-0.0930, 0.1800, -0.1800), wrap=20, loose=32)


RIGHT = ['revolver', 'trenchgun', 'berthier', 'mp18', 'chauchat', 'lewis', 'bolt']
LEFT = ['lamp', 'trenchgun', 'berthier', 'mp18', 'chauchat', 'lewis', 'shell', 'clip', 'drum', 'mag', 'pan']
