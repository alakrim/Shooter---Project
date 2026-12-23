"""What stands in the sugar works, and everything that takes money.

y up, front towards +z, metres. things.py puts these in its own list.
"""
import hashlib, math
import bpy
import numpy as np
from mathutils import Vector, noise
from shape import Model, rot, turn

R = lambda *a: np.random.default_rng(int(hashlib.md5(repr(a).encode()).hexdigest()[:8], 16))
BRASS = (1.9, 1.45, 0.72)
COPPER = (1.75, 0.98, 0.6)
IRON = (0.95, 0.92, 0.9)
DARK = (0.012, 0.011, 0.01)
WOOD = (0.8, 0.7, 0.6)
X90, Z90 = turn(('x', 90)), turn(('z', 90))


def letters(text, size, depth=0.004):
    """Letters as a flat plate: v, f."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = bpy.data.curves.new('t', 'FONT')
    c.body, c.size, c.extrude, c.align_x, c.align_y, c.resolution_u = text, size, depth, 'CENTER', 'CENTER', 2
    o = bpy.data.objects.new('t', c)
    bpy.context.scene.collection.objects.link(o)
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    v = np.array([p.co[:] for p in me.vertices])
    f = np.array([t.vertices[:] for t in me.loop_triangles])
    return v, f


def write(m, text, size, at, w=None, tint=(0.6, 0.57, 0.48), surf='plain'):
    v, f = letters(text, size)
    m.mesh(surf, v, f, tint=tint, at=at, m=w)


def rivets(m, ring, r=0.012, tint=IRON, w=None, surf='iron'):
    for p in ring:
        m.lathe(surf, [(r, 0), (r * 0.8, r * 0.5), (0, r * 0.7)], 5, at=p, m=w, tint=tint)


# --- everything with a slot ------------------------------------------------------------
def coin(m, x, y, z, down=0.7):
    """The slot, a lip under it, and the pipe that takes the coin away."""
    m.box('steel', (0.17, 0.26, 0.05), (x, y, z), bevel=0.006, tint=BRASS)
    m.box('steel', (0.13, 0.2, 0.012), (x, y + 0.01, z + 0.028), bevel=0.004, tint=(1.6, 1.2, 0.6))
    m.box('plain', (0.045, 0.007, 0.006), (x, y + 0.055, z + 0.034), bevel=0, tint=DARK)
    m.lathe('steel', [(0.032, 0), (0.034, 0.012), (0.026, 0.018), (0.026, 0.018), (0.012, 0.012)], 12, at=(x, y - 0.02, z + 0.032), m=X90, tint=BRASS)
    rivets(m, [(x + a, y + b, z + 0.032) for a in (-0.055, 0.055) for b in (-0.075, 0.095)], 0.007, BRASS, X90, 'steel')
    # It goes down and into the wall, whatever is behind that wall.
    m.tube('steel', [(x, y - 0.12, z - 0.004), (x, y - 0.12 - down * 0.55, z - 0.004), (x, y - 0.12 - down * 0.85, z - 0.02), (x, y - 0.12 - down, z - 0.14)], 0.026, 9, (1.35, 1.02, 0.55), soft=1)
    m.cyl('steel', (x, y - 0.15, z - 0.004), (x, y - 0.12, z - 0.004), 0.036, n=10, tint=BRASS)


def slot():
    """For a door: the slot alone, on a board."""
    m = Model()
    m.box('timber', (0.34, 0.62, 0.03), (0, 1.32, 0.015), bevel=0.006, tint=WOOD, grain=1)
    coin(m, 0, 1.3, 0.055, 0.85)
    m.box('plain', (0.24, 0.1, 0.006), (0, 1.55, 0.034), bevel=0.002, tint=(0.62, 0.58, 0.46))
    return m


def locker():
    """A gun behind wire. The gun itself is put in by the view."""
    m = Model()
    t = (0.95, 1.0, 0.92)
    w, h, d = 1.0, 2.04, 0.38
    m.box('enamel', (w, h - 0.1, 0.02), (0, h / 2 + 0.05, -d / 2 + 0.01), bevel=0.002, tint=(0.45, 0.47, 0.42))
    for x in (-w / 2 + 0.015, w / 2 - 0.015):
        m.box('enamel', (0.03, h - 0.1, d), (x, h / 2 + 0.05, 0), bevel=0.004, tint=t)
    for y, k in ((0.13, 0.05), (h - 0.03, 0.06)):
        m.box('enamel', (w, k, d), (0, y, 0), bevel=0.006, tint=t)
    for x in (-w / 2 + 0.05, w / 2 - 0.05):
        for z in (-d / 2 + 0.05, d / 2 - 0.05):
            m.box('iron', (0.05, 0.11, 0.05), (x, 0.055, z), bevel=0.004)
    # The lower part is a drawer full of paper parcels: cartridges.
    m.box('enamel', (w - 0.06, 0.5, 0.02), (0, 0.42, d / 2 - 0.012), bevel=0.004, tint=t)
    m.box('steel', (0.2, 0.02, 0.03), (0, 0.55, d / 2 + 0.012), bevel=0.005, tint=BRASS)
    m.box('enamel', (w - 0.06, 0.02, d - 0.03), (0, 0.69, 0), bevel=0.002, tint=(0.6, 0.62, 0.56))
    r = R('parcels')
    for i in range(6):
        m.box('linen', (0.1, 0.075, 0.13), (-0.38 + i * 0.125 + r.uniform(-0.01, 0.01), 0.738, -0.06 + r.uniform(-0.02, 0.02)), turn(('y', r.uniform(-9, 9))), 0.006, (0.75, 0.6, 0.38))
        if i in (1, 2, 4):
            m.box('linen', (0.1, 0.075, 0.13), (-0.35 + i * 0.125, 0.815, -0.06), turn(('y', r.uniform(-20, 20))), 0.006, (0.68, 0.54, 0.34))
    # Pegs the gun lies on, a hand below the middle.
    for x, y in ((-0.2, 1.42), (0.22, 1.13)):
        m.box('timber', (0.05, 0.12, 0.03), (x, y, -d / 2 + 0.035), bevel=0.005, tint=WOOD)
        m.tube('timber', [(x, y - 0.01, -d / 2 + 0.04), (x, y - 0.015, -0.05), (x, y + 0.01, 0.0)], 0.014, 6, WOOD, soft=1)
    # The door: a frame with wire in it, a little open.
    f = Model()
    y0, y1 = 0.74, h - 0.09
    for x in (0.02, w - 0.08):
        f.box('enamel', (0.045, y1 - y0, 0.022), (x + 0.012, (y0 + y1) / 2, 0), bevel=0.003, tint=t)
    for y in (y0 + 0.02, y1 - 0.02):
        f.box('enamel', (w - 0.06, 0.045, 0.022), ((w - 0.05) / 2, y, 0), bevel=0.003, tint=t)
    a, b = 0.045, w - 0.075
    n = 17
    for i in range(1, n):
        x = a + (b - a) * i / n
        f.cyl('iron', (x, y0 + 0.03, 0), (x, y1 - 0.03, 0), 0.0024, n=3, caps=(False, False), tint=(0.8, 0.8, 0.8))
    for i in range(1, 21):
        y = y0 + 0.03 + (y1 - y0 - 0.06) * i / 21
        f.cyl('iron', (a, y, 0), (b, y, 0), 0.0024, n=3, caps=(False, False), tint=(0.8, 0.8, 0.8))
    f.box('steel', (0.05, 0.1, 0.035), (w - 0.09, 1.25, 0.01), bevel=0.006, tint=BRASS)
    m.take(f, (-w / 2 + 0.025, 0, d / 2 - 0.004))
    coin(m, w / 2 + 0.0, 1.22, d / 2 + 0.02, 0.8)
    m.box('plain', (0.26, 0.11, 0.008), (0, h - 0.0, d / 2 + 0.004), bevel=0.002, tint=(0.62, 0.58, 0.46))
    return m


def hatch():
    """A dumb waiter. Shutter, tray and needle move and are models of their own."""
    m = Model()
    t = (0.75, 0.62, 0.5)
    wide, deep = 1.12, 0.28
    z = deep / 2
    # The case that hides the shaft.
    for x in (-0.47, 0.47):
        m.box('timber', (0.18, 2.24, deep), (x, 1.12, 0), bevel=0.008, tint=t, grain=1)
    m.box('timber', (0.76, 0.82, deep), (0, 0.41, 0), bevel=0.006, tint=t, grain=1)
    m.box('timber', (0.76, 0.66, deep), (0, 1.91, 0), bevel=0.006, tint=t, grain=0)
    m.box('timber', (wide + 0.06, 0.07, deep + 0.05), (0, 2.27, 0.01), bevel=0.012, tint=t, grain=0)
    m.box('timber', (0.88, 0.05, deep + 0.09), (0, 0.84, 0.03), bevel=0.01, tint=(0.95, 0.8, 0.62), grain=0)
    m.box('timber', (wide + 0.03, 0.14, deep + 0.03), (0, 0.07, 0.01), bevel=0.01, tint=(0.6, 0.5, 0.4), grain=0)
    # Behind the shutter there is nothing, and it goes a long way down.
    m.box('plain', (0.76, 0.76, 0.01), (0, 1.21, -z + 0.012), bevel=0, tint=(0.02, 0.018, 0.016))
    for x in (-0.372, 0.372):
        m.box('iron', (0.012, 0.76, deep - 0.03), (x, 1.21, -0.01), bevel=0, tint=(0.35, 0.33, 0.3))
        m.box('steel', (0.016, 0.76, 0.02), (x, 1.21, z - 0.04), bevel=0.002, tint=(1.0, 0.8, 0.5))
    # The half dial over it, with marks for floors nobody has counted.
    m.cyl('steel', (0, 1.86, z), (0, 1.86, z + 0.03), 0.215, n=28, tint=BRASS)
    m.cyl('plain', (0, 1.86, z + 0.03), (0, 1.86, z + 0.034), 0.19, n=28, tint=(0.66, 0.6, 0.46))
    for i, a in enumerate(np.linspace(-80, 200, 8)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        m.box('plain', (0.03 if i else 0.05, 0.008, 0.002), (c * 0.16, 1.86 + s * 0.16, z + 0.036), turn(('z', a)), 0, (0.06, 0.05, 0.04))
    # A bell on a spring, and the pull.
    m.box('iron', (0.03, 0.2, 0.012), (0.43, 2.0, z + 0.008), bevel=0.003)
    m.tube('steel', [(0.43, 2.08, z + 0.01), (0.43, 2.12, z + 0.07), (0.43, 2.06, z + 0.11)], 0.006, 6, (1.4, 1.3, 1.1), soft=2)
    m.lathe('steel', [(0, 0.075), (0.02, 0.07), (0.034, 0.045), (0.042, 0.012), (0.056, 0), (0.05, 0.0), (0.03, 0.04)], 14, at=(0.43, 1.985, z + 0.11), tint=BRASS)
    m.tube('plain', [(-0.43, 2.05, z + 0.03), (-0.43, 1.5, z + 0.035), (-0.43, 1.32, z + 0.035)], 0.008, 6, (0.42, 0.34, 0.2))
    m.lathe('timber', [(0.008, 0), (0.024, 0.02), (0.018, 0.06), (0.024, 0.1), (0.008, 0.12)], 10, at=(-0.43, 1.22, z + 0.035), tint=(1.2, 1.0, 0.8))
    # Where the red lantern hangs while the rope is here.
    m.tube('iron', [(-0.43, 2.1, z), (-0.43, 2.16, z + 0.1), (-0.43, 2.12, z + 0.17)], 0.008, 6, soft=2)
    coin(m, 0.47, 1.24, z + 0.028, 0.8)
    m.box('plain', (0.24, 0.1, 0.008), (0.0, 0.62, z + 0.004), bevel=0.002, tint=(0.62, 0.58, 0.46))
    return m


def hatch_shutter():
    """Slides up behind the case. Origin: middle of its lower edge."""
    m = Model()
    for i in range(6):
        m.box('timber', (0.735, 0.118, 0.018), (0, 0.062 + i * 0.123, 0), bevel=0.006, tint=(0.95, 0.78, 0.6), grain=0)
    m.box('steel', (0.2, 0.022, 0.03), (0, 0.06, 0.02), bevel=0.006, tint=BRASS)
    return m


def hatch_tray():
    """Hangs on two ropes. Origin: its floor."""
    m = Model()
    m.box('timber', (0.7, 0.025, 0.2), (0, -0.012, 0), bevel=0.005, tint=(0.9, 0.75, 0.6), grain=0)
    m.box('timber', (0.7, 0.06, 0.012), (0, 0.03, -0.095), bevel=0.003, tint=(0.8, 0.66, 0.52), grain=0)
    for x in (-0.335, 0.335):
        m.box('timber', (0.012, 0.06, 0.2), (x, 0.03, 0), bevel=0.003, tint=(0.8, 0.66, 0.52), grain=2)
        m.tube('plain', [(x, 0.0, -0.03), (x, 1.4, -0.03)], 0.009, 6, (0.4, 0.33, 0.2))
    m.box('linen', (0.62, 0.012, 0.17), (0, 0.007, 0), bevel=0.004, tint=(0.55, 0.42, 0.32))
    return m


def hatch_needle():
    m = Model()
    m.box('plain', (0.15, 0.012, 0.004), (0.06, 0, 0), bevel=0, tint=(0.05, 0.04, 0.035))
    m.cyl('steel', (0, 0, -0.002), (0, 0, 0.01), 0.016, n=10, tint=BRASS)
    return m


def hatch_lantern():
    """Red glass. The rope is here."""
    m = Model()
    m.lathe('iron', [(0, 0.2), (0.02, 0.195), (0.035, 0.16), (0.05, 0.15), (0.05, 0.13)], 12)
    m.lathe('glass', [(0.044, 0.13), (0.05, 0.09), (0.05, 0.05), (0.042, 0.03)], 12, tint=(0.62, 0.03, 0.02))
    m.lathe('iron', [(0.052, 0.03), (0.052, 0.005), (0, 0.0)], 12)
    for a in range(4):
        c, s = math.cos(a * math.pi / 2 + 0.7), math.sin(a * math.pi / 2 + 0.7)
        m.cyl('iron', (c * 0.053, 0.02, s * 0.053), (c * 0.053, 0.14, s * 0.053), 0.003, n=4)
    m.tube('iron', [(-0.03, 0.18, 0), (0, 0.24, 0), (0.03, 0.18, 0)], 0.003, 4, soft=1)
    return m


LIQUID = {'march': (0.5, 0.3, 0.05), 'iron': (0.32, 0.05, 0.03), 'steady': (0.1, 0.24, 0.12), 'ration': (0.42, 0.38, 0.28)}


def tonic(kind):
    """A medicine cupboard with one sort of bottle in it."""
    m = Model()
    t = (1.5, 1.52, 1.42)
    w, d = 0.6, 0.25
    m.box('paint', (w, 0.72, d), (0, 0.42, 0), bevel=0.006, tint=(1.2, 1.25, 1.15), grain=1)
    m.box('paint', (w - 0.1, 0.58, 0.012), (0, 0.42, d / 2 + 0.004), bevel=0.005, tint=(1.35, 1.4, 1.3), grain=1)
    m.box('steel', (0.02, 0.08, 0.02), (w / 2 - 0.09, 0.45, d / 2 + 0.018), bevel=0.004, tint=BRASS)
    m.box('paint', (w + 0.05, 0.03, d + 0.04), (0, 0.8, 0), bevel=0.006, tint=t, grain=0)
    y0, y1 = 0.82, 1.84
    m.box('paint', (w, y1 - y0, 0.015), (0, (y0 + y1) / 2, -d / 2 + 0.008), bevel=0.002, tint=(0.5, 0.52, 0.48), grain=1)
    for x in (-w / 2 + 0.0125, w / 2 - 0.0125):
        m.box('paint', (0.025, y1 - y0, d), (x, (y0 + y1) / 2, 0), bevel=0.004, tint=t, grain=1)
    m.box('paint', (w + 0.07, 0.05, d + 0.05), (0, y1 + 0.02, 0), bevel=0.012, tint=t, grain=0)
    for y in (1.15, 1.48):
        m.box('paint', (w - 0.05, 0.016, d - 0.04), (0, y, -0.01), bevel=0.002, tint=t, grain=0)
    r = R('tonic', kind)
    c = np.array(LIQUID[kind])
    for y in (0.822, 1.16, 1.49):
        x = -0.22
        while x < 0.23:
            if r.random() < 0.82:
                h, a = 0.2 + 0.01 * r.integers(0, 3), 0.036
                z = -0.02 + r.uniform(-0.02, 0.02)
                m.lathe('glass', [(a * 0.9, 0), (a, 0.01), (a, h * 0.6), (a * 0.35, h * 0.76), (a * 0.33, h)], 9, at=(x, y, z), tint=c * r.uniform(0.8, 1.15))
                m.cyl('plain', (x, y + h, z), (x, y + h + 0.02, z), a * 0.4, n=7, tint=(0.35, 0.26, 0.16))
                m.box('linen', (a * 1.5, h * 0.3, 0.002), (x, y + h * 0.3, z + a), None, 0, (1.1, 1.0, 0.72))
            x += 0.085
    # The glass of the doors is long gone.
    for x in (-w / 2 + 0.03, 0, w / 2 - 0.03):
        m.box('paint', (0.035, y1 - y0, 0.02), (x, (y0 + y1) / 2, d / 2 - 0.004), bevel=0.004, tint=t, grain=1)
    for y in (y0 + 0.02, y1 - 0.02, 1.32):
        m.box('paint', (w, 0.03, 0.018), (0, y, d / 2 - 0.004), bevel=0.004, tint=t, grain=0)
    # A glass to drink from, on a chain.
    m.lathe('glass', [(0.022, 0), (0.026, 0.002), (0.032, 0.075)], 10, at=(-0.2, 0.816, d / 2 + 0.0), tint=(0.14, 0.15, 0.14))
    coin(m, w / 2 + 0.085, 1.24, 0.0, 0.8)
    m.box('timber', (0.2, 0.34, 0.025), (w / 2 + 0.085, 1.23, -0.03), bevel=0.005, tint=WOOD, grain=1)
    m.box('plain', (0.24, 0.1, 0.008), (0, y1 + 0.095, d / 2 - 0.02), turn(('x', -8)), 0.002, (0.62, 0.58, 0.46))
    return m


def phone():
    """On the wall, at the height of a mouth."""
    m = Model()
    t = (1.25, 1.0, 0.75)
    m.box('panel', (0.26, 0.62, 0.03), (0, 1.5, 0.015), bevel=0.008, tint=t)
    m.box('panel', (0.21, 0.28, 0.13), (0, 1.56, 0.09), bevel=0.008, tint=t)
    m.box('panel', (0.23, 0.03, 0.16), (0, 1.35, 0.1), turn(('x', 24)), 0.006, t)
    for x in (-0.052, 0.052):
        m.lathe('steel', [(0.05, 0), (0.049, 0.012), (0.035, 0.03), (0.01, 0.036), (0, 0.036)], 16, at=(x, 1.77, 0.034), m=X90, tint=(1.7, 1.55, 1.2))
    m.cyl('iron', (0, 1.75, 0.03), (0, 1.75, 0.06), 0.006, n=6)
    m.lathe('iron', [(0, 0.01), (0.01, 0.005), (0.01, -0.005), (0, -0.01)], 6, at=(0, 1.745, 0.062), tint=(1.3, 1.2, 1))
    # What you speak into.
    m.tube('plain', [(0, 1.54, 0.15), (0, 1.55, 0.2), (0, 1.565, 0.235)], 0.012, 8, (0.03, 0.028, 0.026))
    m.lathe('plain', [(0.012, 0), (0.024, 0.02), (0.034, 0.045), (0.03, 0.045), (0.012, 0.02)], 14, at=(0, 1.565, 0.23), m=turn(('x', 76)), tint=(0.035, 0.032, 0.03))
    # The receiver on its hook, and its cord.
    m.box('steel', (0.05, 0.012, 0.014), (-0.125, 1.62, 0.1), bevel=0.003, tint=BRASS)
    m.lathe('plain', [(0.03, 0), (0.034, 0.012), (0.02, 0.035), (0.016, 0.1), (0.018, 0.13), (0.01, 0.14), (0, 0.14)], 12, at=(-0.155, 1.5, 0.1), tint=(0.035, 0.032, 0.03))
    m.tube('plain', [(-0.155, 1.64, 0.1), (-0.17, 1.5, 0.06), (-0.17, 1.3, 0.05), (-0.13, 1.18, 0.05), (-0.08, 1.24, 0.04), (-0.06, 1.33, 0.05)], 0.004, 5, (0.2, 0.16, 0.1), soft=2)
    # The crank.
    m.tube('iron', [(0.105, 1.53, 0.09), (0.14, 1.53, 0.09), (0.142, 1.47, 0.09)], 0.005, 6)
    m.cyl('plain', (0.142, 1.47, 0.09), (0.175, 1.47, 0.09), 0.009, n=8, tint=(0.05, 0.04, 0.035))
    m.tube('plain', [(0.06, 1.8, 0.02), (0.07, 2.1, 0.015), (0.05, 2.6, 0.015), (0.06, 3.0, 0.015)], 0.006, 5, (0.06, 0.05, 0.045), soft=1)
    m.box('linen', (0.13, 0.1, 0.002), (0, 1.41, 0.034), None, 0, (1.0, 0.9, 0.62))
    return m


def tuner():
    """The bench. It has everything but somebody who works at it."""
    m = Model()
    m.box('timber', (2.1, 0.08, 0.76), (0, 0.86, 0), bevel=0.01, tint=WOOD, grain=0)
    for x in (-0.95, 0.95):
        for z in (-0.3, 0.3):
            m.box('timber', (0.1, 0.82, 0.1), (x, 0.41, z), bevel=0.008, tint=WOOD, grain=1)
    m.box('timber', (1.9, 0.04, 0.6), (0, 0.24, 0), bevel=0.006, tint=(0.6, 0.5, 0.42), grain=0)
    m.box('timber', (2.06, 0.62, 0.03), (0, 1.2, -0.36), bevel=0.006, tint=(0.62, 0.54, 0.46), grain=0)
    # Tools on the board, every one in its outline.
    r = R('tools')
    for i in range(11):
        x = -0.92 + i * 0.165
        l = r.uniform(0.16, 0.32)
        m.box('timber', (0.026, 0.1, 0.02), (x, 1.42, -0.33), bevel=0.006, tint=(1.4, 1.1, 0.8), grain=1)
        m.cyl('steel', (x, 1.37, -0.33), (x, 1.37 - l, -0.33), 0.006, 0.003, 6, tint=(1.4, 1.4, 1.4))
    # Two jaws that open to take a gun.
    for x in (-0.32, 0.3):
        m.box('iron', (0.1, 0.1, 0.26), (x, 0.95, 0.02), bevel=0.01, tint=(1.1, 1.05, 1))
        for z in (-0.06, 0.06):
            m.box('iron', (0.13, 0.12, 0.035), (x, 1.03, 0.03 + z), bevel=0.008, tint=(1.3, 1.25, 1.2))
        m.cyl('steel', (x, 0.95, 0.15), (x, 0.95, 0.3), 0.014, n=8, tint=(1.5, 1.5, 1.4))
        m.cyl('steel', (x - 0.09, 0.95, 0.29), (x + 0.09, 0.95, 0.29), 0.008, n=6, tint=(1.5, 1.5, 1.4))
    # An arm with a needle that writes, driven by the thing at the end.
    m.lathe('steel', [(0.1, 0), (0.1, 0.03), (0.035, 0.05), (0.03, 0.5), (0.05, 0.52), (0.05, 0.56), (0, 0.57)], 14, at=(-0.72, 0.9, -0.12), tint=BRASS)
    m.tube('steel', [(-0.72, 1.43, -0.12), (-0.4, 1.47, -0.08), (-0.1, 1.4, 0.0)], 0.018, 8, BRASS, soft=1)
    m.tube('steel', [(-0.1, 1.4, 0.0), (0.0, 1.32, 0.02), (0.0, 1.16, 0.03)], 0.012, 8, BRASS, soft=1)
    m.cyl('steel', (0.0, 1.2, 0.03), (0.0, 1.1, 0.03), 0.014, 0.002, 8, tint=(1.8, 1.8, 1.7))
    for i, a in enumerate((0.05, 0.042, 0.036)):
        m.cyl('steel', (-0.06 + 0.055 * i, 1.33 - 0.02 * i, 0.07), (-0.06 + 0.055 * i, 1.33 - 0.02 * i, 0.078), a, n=14, tint=BRASS)
    m.box('panel', (0.42, 0.34, 0.4), (0.78, 1.07, -0.1), bevel=0.01, tint=(1.4, 1.2, 1.0))
    m.cyl('plain', (0.62, 1.32, -0.1), (0.94, 1.32, -0.1), 0.075, n=16, tint=(0.34, 0.26, 0.12))
    for x in np.linspace(0.64, 0.92, 12):
        m.box('steel', (0.005, 0.06, 0.005), (x, 1.41, -0.1), None, 0, BRASS)
    m.box('steel', (0.34, 0.02, 0.03), (0.78, 1.45, -0.1), bevel=0.004, tint=BRASS)
    m.tube('plain', [(0.6, 1.1, 0.05), (0.3, 1.2, -0.2), (-0.3, 1.5, -0.26), (-0.72, 1.46, -0.14)], 0.008, 5, (0.05, 0.04, 0.035), soft=2)
    m.lathe('steel', [(0.22, 0), (0.22, 0.04), (0.19, 0.045), (0.19, 0.0)], 22, at=(1.02, 1.0, 0.18), m=turn(('z', -90)), tint=(1.1, 0.9, 0.6))
    m.lathe('enamel', [(0.02, 0.16), (0.05, 0.14), (0.13, 0.02), (0.135, 0.0)], 16, at=(0.15, 1.62, 0.12), m=turn(('x', 18)), tint=(1.2, 1.3, 1.1))
    m.tube('iron', [(0.15, 1.78, 0.09), (0.15, 1.9, -0.1), (0.15, 1.5, -0.35)], 0.01, 6, soft=1)
    coin(m, 0.52, 1.06, 0.36, 0.3)
    m.box('linen', (0.5, 0.004, 0.3), (-0.5, 0.903, 0.12), turn(('y', 6)), 0, (0.4, 0.34, 0.26))
    return m


# --- the press hall ------------------------------------------------------------------------
def press():
    """It squeezed beet, for forty years."""
    m = Model()
    g = (0.9, 0.95, 0.88)
    m.box('concrete2', (3.0, 0.22, 2.2), (0, 0.11, 0), bevel=0.02)
    m.box('enamel', (2.0, 0.34, 1.5), (-0.35, 0.39, 0), bevel=0.03, tint=g)
    m.box('enamel', (2.0, 0.42, 1.5), (-0.35, 3.1, 0), bevel=0.05, tint=g)
    m.box('enamel', (1.5, 0.12, 1.1), (-0.35, 3.36, 0), bevel=0.03, tint=g)
    for x in (-1.2, 0.5):
        for z in (-0.6, 0.6):
            m.cyl('steel', (x, 0.5, z), (x, 2.95, z), 0.085, n=14, tint=(1.25, 1.2, 1.1))
            m.lathe('iron', [(0.13, 0), (0.13, 0.1), (0.09, 0.13), (0.09, 0.16), (0, 0.17)], 6, at=(x, 3.31, z), tint=(1.2, 1.15, 1.1))
            m.cyl('iron', (x, 0.55, z), (x, 0.66, z), 0.12, n=6, tint=(1.2, 1.15, 1.1))
    # Cloth and pulp, plate on plate, and what ran out of it.
    y = 0.6
    r = R('press')
    for i in range(9):
        h = 0.085 + 0.02 * r.random()
        m.box('timber', (1.46, 0.03, 1.02), (-0.35 + r.uniform(-0.02, 0.02), y + 0.015, r.uniform(-0.02, 0.02)), turn(('y', r.uniform(-1.5, 1.5))), 0.004, (0.7, 0.6, 0.5), grain=0)
        m.box('linen', (1.36, h, 0.94), (-0.35 + r.uniform(-0.03, 0.03), y + 0.03 + h / 2, r.uniform(-0.03, 0.03)), turn(('y', r.uniform(-2, 2))), 0.03, (0.36, 0.3, 0.22))
        y += 0.03 + h
    m.box('iron', (1.6, 0.16, 1.16), (-0.35, y + 0.09, 0), bevel=0.02, tint=(1.1, 1.05, 1))
    m.cyl('steel', (-0.35, y + 0.17, 0), (-0.35, 2.95, 0), 0.2, n=20, tint=(1.35, 1.3, 1.2))
    m.lathe('enamel', [(0.3, 0), (0.3, 0.2), (0.26, 0.24)], 20, at=(-0.35, 2.68, 0), tint=g)
    # The wheel at the side, and the belt that no longer reaches the shaft.
    c = np.array([1.12, 1.7, 0.0])
    ring = lambda a, b: [(a, -0.09), (b, -0.09), (b, 0.09), (a, 0.09), (a, -0.09)]
    m.lathe('iron', ring(0.86, 0.96), 34, at=c, m=turn(('z', 90)), tint=(1.05, 1.0, 0.95))
    for k in range(6):
        a = math.radians(60 * k + 12)
        m.box('iron', (0.05, 0.84, 0.09), c + [0, math.cos(a) * 0.45, math.sin(a) * 0.45], turn(('x', math.degrees(a))), 0.012, (1.05, 1.0, 0.95))
    m.cyl('iron', c - [0.5, 0, 0], c + [0.2, 0, 0], 0.07, n=14, tint=(1.3, 1.2, 1.1))
    m.lathe('iron', [(0.16, -0.12), (0.16, 0.12), (0, 0.13)], 14, at=c, m=turn(('z', 90)), tint=(1.2, 1.1, 1))
    for z in (-0.28, 0.28):
        m.box('enamel', (0.16, 1.72, 0.1), (0.78, 1.0, z), turn(('x', -math.copysign(9, z))), 0.02, g)
    m.cyl('enamel', (0.72, 1.7, 0), (0.86, 1.7, 0), 0.17, n=16, tint=g)
    m.box('leather', (0.13, 2.3, 0.012), c + [0, 0.7, 0.97], turn(('x', -7)), 0.002, (0.8, 0.7, 0.6))
    m.tube('leather', [c + [0, 0.98, 0.05], c + [0, 0.9, 0.42], c + [0, 0.62, 0.78], c + [0, 0.1, 0.99]], 0.02, 4, (0.8, 0.7, 0.6), soft=1)
    # The gutter for the juice.
    m.box('steel', (1.9, 0.05, 0.16), (-0.35, 0.52, 0.82), turn(('z', 1.5)), 0.012, (1.1, 1.0, 0.8))
    m.lathe('steel', [(0.03, 0.05), (0.05, 0.0), (0.05, -0.02)], 12, at=(-1.3, 0.5, 0.82), tint=BRASS)
    for x, y in ((0.02, 2.3), (0.2, 2.3)):
        m.lathe('steel', [(0.075, 0), (0.075, 0.03), (0.065, 0.034)], 16, at=(x - 0.6, y + 0.66, 0.76), m=X90, tint=BRASS)
        m.lathe('plain', [(0, 0.032), (0.064, 0.032)], 16, at=(x - 0.6, y + 0.66, 0.76), m=X90, tint=(0.7, 0.64, 0.5))
    write(m, 'FIVES 1878', 0.17, (-0.35, 3.12, 0.756), tint=(0.42, 0.44, 0.4))
    return m


def pillar():
    """Cast iron, up to the roof."""
    m = Model()
    t = (0.92, 0.96, 0.92)
    m.box('concrete2', (0.42, 0.16, 0.42), (0, 0.08, 0), bevel=0.015)
    m.lathe('enamel', [(0.17, 0.16), (0.17, 0.24), (0.13, 0.3), (0.115, 0.4), (0.105, 3.4), (0.125, 3.44), (0.125, 3.52), (0.1, 3.56), (0.092, 5.85), (0.11, 5.95), (0.17, 6.07), (0.2, 6.13), (0.2, 6.2)], 14, tint=t)
    m.box('enamel', (0.46, 0.05, 0.46), (0, 6.225, 0), bevel=0.01, tint=t)
    for a in range(4):
        w = turn(('y', 90 * a))
        m.box('iron', (0.42, 0.035, 0.04), np.array([0.3, 5.97, 0]) @ w.T, w @ turn(('z', 38)), 0.005, (1, 0.95, 0.9))
    return m


def belt():
    """What brought the beet up. Slats on two chains."""
    m = Model()
    for z in (-0.4, 0.4):
        m.box('iron', (4.6, 0.16, 0.05), (0, 0.82, z), bevel=0.008, tint=(1.05, 1, 0.95))
        for x in (-1.9, -0.6, 0.7, 2.0):
            m.box('iron', (0.06, 0.78, 0.05), (x, 0.39, z), bevel=0.006, tint=(1.05, 1, 0.95))
    r = R('belt')
    for i in range(29):
        x = -2.16 + i * 0.154
        if r.random() < 0.12:
            continue
        m.box('timber', (0.125, 0.022, 0.74), (x, 0.9 + r.uniform(-0.004, 0.004), 0), turn(('y', r.normal(0, 1.5))), 0.003, (0.7, 0.62, 0.52), grain=2)
    for x in (-2.2, 2.2):
        m.cyl('iron', (x, 0.84, -0.36), (x, 0.84, 0.36), 0.08, n=12, tint=(1.2, 1.1, 1))
    for k in range(22):
        s = r.uniform(0.045, 0.085)
        beet(m, (r.uniform(-1.9, 1.9), 0.92 + s * 0.6, r.uniform(-0.28, 0.28)), s, r)
    m.box('iron', (0.5, 0.36, 0.26), (1.7, 0.4, -0.12), bevel=0.02)
    return m


def beet(m, at, s, r):
    """Old, soft, and grey."""
    k = r.uniform(0.25, 0.6)
    m.lathe('earth', [(0, -1.5 * s), (0.25 * s, -0.95 * s), (0.75 * s, -0.3 * s), (s, 0.15 * s), (0.72 * s, 0.6 * s), (0.2 * s, 0.75 * s), (0, 0.76 * s)], 7, at=at, m=turn(('x', r.uniform(50, 130)), ('y', r.uniform(0, 360))), tint=(0.8 * k + 0.5, 0.66 * k + 0.42, 0.55 * k + 0.38))


def cart():
    """A tip cart, half full."""
    m = Model()
    t = (1.0, 0.95, 0.9)
    ring = lambda w, l, y, z=0: [(-w, y, -l + z), (w, y, -l + z), (w, y, l + z), (-w, y, l + z)]
    m.loft('iron', [ring(0.24, 0.42, 0.42), ring(0.46, 0.72, 0.74), ring(0.5, 0.78, 1.12)], t)
    m.loft('iron', [ring(0.485, 0.765, 1.12), ring(0.445, 0.705, 0.75), ring(0.23, 0.4, 0.44)], (0.5, 0.47, 0.44), flip=True)
    for x in (-0.5, 0.5):
        m.cyl('iron', (x, 1.12, -0.8), (x, 1.12, 0.8), 0.016, n=6, tint=t)
        m.box('iron', (0.06, 0.09, 1.5), (x * 0.56, 0.33, 0), bevel=0.008, tint=t)
    for z in (-0.79, 0.79):
        m.cyl('iron', (-0.5, 1.12, z), (0.5, 1.12, z), 0.016, n=6, tint=t)
    for z in (-0.46, 0.46):
        m.cyl('iron', (-0.4, 0.19, z), (0.4, 0.19, z), 0.028, n=8, tint=t)
        for x in (-0.36, 0.36):
            m.lathe('iron', [(0.05, -0.05), (0.19, -0.04), (0.215, -0.04), (0.215, -0.025), (0.19, -0.02), (0.19, 0.035), (0.05, 0.04)], 16, at=(x, 0.2, z), m=turn(('z', -90 if x > 0 else 90)), tint=(1.2, 1.1, 1.05))
    r = R('cart')
    n = 12
    v = []
    for j in range(n + 1):
        for i in range(n + 1):
            a, b = i / n * 2 - 1, j / n * 2 - 1
            v.append((a * 0.46, 0.78 + 0.2 * (1 - max(abs(a), abs(b)) ** 2) + 0.06 * noise.noise(Vector((a * 3, b * 3, 2))), b * 0.72))
    m.mesh('earth', v, [(j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1) for j in range(n) for i in range(n)], tint=(0.7, 0.6, 0.5))
    for _ in range(26):
        s = r.uniform(0.05, 0.09)
        beet(m, (r.uniform(-0.33, 0.33), 1.0 + r.uniform(-0.05, 0.06), r.uniform(-0.55, 0.55)), s, r)
    return m


def sack(m, at, yaw, r, l=0.78, w=0.5, h=0.25, tint=(0.62, 0.55, 0.42)):
    """Full, and it has been lying there for a while."""
    n, k = 14, 11
    v, f = [], []
    s = r.uniform(0, 50)
    for j in range(k + 1):
        t = j / k * 2 - 1
        body = max(0.03, (1 - abs(t) ** 6)) ** 0.5
        for i in range(n):
            a = 2 * math.pi * i / n
            c, q = math.cos(a), math.sin(a)
            e = (abs(c) ** 2.8 + abs(q) ** 2.8) ** (-1 / 2.8)
            y = q * e * h / 2 * body * (1 + 0.1 * noise.noise(Vector((t * 2, c * 2, s))))
            x = c * e * w / 2 * (0.86 + 0.14 * body) * (1 + 0.06 * noise.noise(Vector((t * 3, q * 2, s + 4))))
            v.append((x, y + h / 2, t * l / 2))
    f = [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(k) for i in range(n)]
    v = np.array(v)
    for j in (0, k):
        b = len(v)
        v = np.concatenate([v, v[j * n:(j + 1) * n].mean(0)[None]])
        f += [(j * n + i, b, j * n + (i + 1) % n) if j else (j * n + (i + 1) % n, b, j * n + i) for i in range(n)]
    m.mesh('linen', v, f, tint=np.array(tint) * r.uniform(0.75, 1.1), at=at, m=turn(('y', yaw)))


def sacks():
    m = Model()
    r = R('sacks')
    for x, z in ((-0.52, -0.26), (0.0, -0.27), (0.52, -0.25), (-0.5, 0.29), (0.02, 0.27), (0.54, 0.3)):
        sack(m, (x, 0, z), r.uniform(-7, 7), r, 0.56, 0.5, 0.27)
    for x, z in ((-0.3, -0.22), (0.24, -0.24), (-0.28, 0.24), (0.26, 0.22)):
        sack(m, (x, 0.24, z), 90 + r.uniform(-9, 9), r, 0.56, 0.48, 0.27)
    for x, z in ((-0.12, -0.12), (0.12, 0.2)):
        sack(m, (x, 0.48, z), r.uniform(-24, 24), r, 0.62, 0.48, 0.26)
    sack(m, (0.34, 0.7, -0.12), 64, r, 0.62, 0.46, 0.22)
    # One of them has burst: what was sugar once.
    m.lathe('plain', [(0.34, 0), (0.24, 0.025), (0.1, 0.05), (0, 0.055)], 12, at=(-0.5, 0, 0.48), tint=(0.6, 0.54, 0.42), squash=(1, 0.5))
    return m


def hook():
    """Chain and hook. Its top is the origin."""
    m = Model()
    m.box('iron', (0.3, 0.34, 0.2), (0, -0.3, 0), bevel=0.03, tint=(1.05, 0.95, 0.85))
    m.lathe('iron', [(0.16, -0.05), (0.16, 0.05), (0.13, 0.05), (0.13, -0.05), (0.16, -0.05)], 16, at=(0, -0.42, 0.0), m=turn(('z', 90)), tint=(1.2, 1.1, 1))
    m.cyl('iron', (0, 0, 0), (0, -0.16, 0), 0.03, n=8)
    n, y = 0, -0.5
    while y > -2.9:
        w = turn(('y', 90 * (n % 2) + 12))
        pts = np.array([(-0.022, 0.035, 0), (-0.022, -0.035, 0), (0, -0.055, 0), (0.022, -0.035, 0), (0.022, 0.035, 0), (0, 0.055, 0), (-0.022, 0.035, 0)])
        m.tube('iron', pts @ w.T + [0, y, 0], 0.008, 4, (1.1, 1.0, 0.9), caps=(False, False))
        y -= 0.085
        n += 1
    m.box('iron', (0.09, 0.14, 0.06), (0, -2.98, 0), bevel=0.012, tint=(1.2, 1.1, 1))
    m.tube('iron', [(0, -3.03, 0), (0, -3.14, 0), (0.07, -3.2, 0), (0.08, -3.3, 0), (0, -3.36, 0), (-0.075, -3.3, 0), (-0.07, -3.24, 0)], 0.021, 8, (1.2, 1.05, 0.95), soft=2)
    return m


# --- the boiling house ------------------------------------------------------------------------
def pan():
    """A vacuum pan: copper, riveted, as high as a house."""
    m = Model()
    for k in range(6):
        a = math.radians(60 * k + 30)
        x, z = math.cos(a) * 1.12, math.sin(a) * 1.12
        m.lathe('iron', [(0.13, 0), (0.13, 0.04), (0.06, 0.09), (0.055, 1.3), (0.1, 1.36)], 9, at=(x, 0, z), tint=IRON)
    m.lathe('steel', [(0.07, 0.62), (0.3, 0.8), (0.86, 1.12), (1.22, 1.42), (1.33, 1.62), (1.38, 1.8), (1.4, 1.98), (1.4, 2.12), (1.4, 2.26), (1.4, 2.5), (1.4, 2.76), (1.4, 2.9), (1.385, 3.04), (1.3, 3.36), (1.02, 3.78), (0.62, 4.04), (0.3, 4.14), (0.26, 4.4)], 30, tint=COPPER)
    for y, r in ((1.62, 1.33), (2.12, 1.4), (2.9, 1.4)):
        m.lathe('steel', [(r - 0.01, y - 0.05), (r + 0.035, y - 0.045), (r + 0.035, y + 0.045), (r - 0.01, y + 0.05)], 30, tint=(1.5, 0.9, 0.55))
        for k in range(30):
            a = 2 * math.pi * k / 30
            m.lathe('steel', [(0.02, 0), (0.014, 0.012), (0, 0.016)], 5, at=(math.cos(a) * (r + 0.034), y, math.sin(a) * (r + 0.034)), m=turn(('x', 90), ('y', 90 - math.degrees(a))), tint=(1.6, 1.0, 0.6))
    # Out of the top and away.
    m.tube('steel', [(0, 4.35, 0), (0, 4.9, 0), (0.0, 5.25, -0.05), (0.0, 5.4, -0.5), (0, 5.4, -1.44)], 0.24, 14, COPPER, soft=1)
    # The man hole, its eight bolts, and the glass one looked through.
    w = turn(('x', 90))
    m.lathe('steel', [(0.3, 0), (0.3, 0.05), (0.26, 0.06), (0.1, 0.09), (0, 0.095)], 20, at=(0, 2.5, 1.385), m=w, tint=BRASS)
    for k in range(8):
        a = math.radians(45 * k)
        m.lathe('iron', [(0.024, 0), (0.024, 0.03), (0, 0.034)], 6, at=(math.cos(a) * 0.255, 2.5 + math.sin(a) * 0.255, 1.44), m=w, tint=(1.3, 1.2, 1.1))
    m.lathe('glass', [(0.0, 0.03), (0.085, 0.03)], 14, at=(0.62, 2.55, 1.24), m=turn(('x', 90), ('y', 27)), tint=(0.03, 0.03, 0.025))
    m.lathe('steel', [(0.085, 0.03), (0.12, 0.035), (0.12, -0.02)], 14, at=(0.62, 2.55, 1.24), m=turn(('x', 90), ('y', 27)), tint=BRASS)
    for x in (-0.55, -0.8):
        a = math.degrees(math.atan2(x, 1.25))
        m.lathe('steel', [(0.1, 0), (0.1, 0.04), (0.085, 0.045)], 16, at=(x, 2.2, math.sqrt(1.42 ** 2 - x * x)), m=turn(('x', 90), ('y', a)), tint=BRASS)
        m.lathe('plain', [(0, 0.043), (0.084, 0.043)], 16, at=(x, 2.2, math.sqrt(1.42 ** 2 - x * x)), m=turn(('x', 90), ('y', a)), tint=(0.7, 0.64, 0.5))
    # The valve underneath. Something thick has run out of it and stopped.
    m.cyl('steel', (0, 0.68, 0), (0, 0.3, 0), 0.09, n=12, tint=BRASS)
    m.lathe('iron', [(0.17, -0.012), (0.17, 0.012), (0.15, 0.012), (0.15, -0.012), (0.17, -0.012)], 18, at=(0, 0.45, 0.42), m=w, tint=(1.3, 0.5, 0.4))
    m.cyl('iron', (0, 0.45, 0.08), (0, 0.45, 0.42), 0.014, n=6)
    for a in (0, 90):
        m.box('iron', (0.31, 0.02, 0.014), (0, 0.45, 0.42), turn(('z', a)), 0.003, (1.3, 0.5, 0.4))
    m.lathe('glass', [(0.62, 0), (0.55, 0.012), (0.2, 0.02), (0.06, 0.16), (0.045, 0.3)], 18, tint=(0.05, 0.026, 0.012))
    # A ladder up to the glass.
    for x in (0.9, 1.24):
        m.box('iron', (0.035, 3.2, 0.02), (x, 1.6, 1.24), turn(('x', -5)), 0.003, IRON)
    for y in np.arange(0.3, 3.1, 0.3):
        m.cyl('iron', (0.9, y, 1.24 + (1.6 - y) * 0.087), (1.24, y, 1.24 + (1.6 - y) * 0.087), 0.011, n=5, tint=IRON)
    return m


def pipes():
    """From pan to pan and on into the wall. In place between the two of them."""
    m = Model()
    m.tube('steel', [(-2.7, 5.4, -2.4), (-2.7, 5.4, -1.96), (-2.4, 5.4, -1.96), (2.4, 5.4, -0.86), (2.7, 5.4, -0.86)], 0.22, 12, COPPER, soft=1)
    m.tube('iron', [(-6.3, 4.6, -5.2), (6.3, 4.6, -5.2)], 0.1, 10, IRON)
    m.tube('iron', [(-6.3, 4.3, -5.25), (1.2, 4.3, -5.25), (1.35, 4.25, -5.2), (1.4, 3.5, -5.0)], 0.06, 8, (1.3, 1.1, 0.9), soft=1)
    for x in np.arange(-5.4, 6, 1.8):
        m.box('iron', (0.03, 0.6, 0.012), (x, 4.62, -5.4), bevel=0)
        m.cyl('iron', (x - 0.05, 4.6, -5.2), (x + 0.05, 4.6, -5.2), 0.135, n=10)
    return m


def filter_():
    """Tall iron cylinders, packed with burnt bone."""
    m = Model()
    m.lathe('concrete2', [(0.6, 0), (0.6, 0.12), (0, 0.12)], 16)
    m.lathe('iron', [(0.52, 0.12), (0.52, 0.2), (0.48, 0.24), (0.48, 0.24), (0.48, 2.6), (0.52, 2.62), (0.52, 2.7), (0.44, 2.86), (0.22, 2.98), (0.12, 3.0), (0.12, 3.35)], 20, tint=(0.95, 0.9, 0.86))
    for y in (0.9, 1.75):
        m.lathe('iron', [(0.475, y - 0.03), (0.505, y - 0.03), (0.505, y + 0.03), (0.475, y + 0.03)], 20, tint=(1.15, 1.05, 1))
    m.lathe('iron', [(0.19, 0), (0.19, 0.05), (0.15, 0.06), (0, 0.07)], 14, at=(0, 0.52, 0.46), m=X90, tint=(1.3, 1.2, 1.1))
    m.box('iron', (0.44, 0.05, 0.03), (0, 0.52, 0.54), turn(('z', 18)), 0.006, (1.3, 1.2, 1.1))
    m.lathe('steel', [(0.07, 0), (0.07, 0.03), (0.06, 0.034)], 14, at=(0.0, 2.2, 0.475), m=X90, tint=BRASS)
    m.lathe('plain', [(0, 0.032), (0.06, 0.032)], 14, at=(0.0, 2.2, 0.475), m=X90, tint=(0.7, 0.64, 0.5))
    m.tube('steel', [(0.4, 1.3, 0.3), (0.5, 1.3, 0.42), (0.5, 0.2, 0.44)], 0.028, 8, (1.3, 1.1, 0.8), soft=1)
    # Black grit round its foot.
    m.lathe('earth', [(0.6, 0), (0.56, 0.05), (0.3, 0.07)], 14, at=(0.05, 0.0, 0.1), tint=(0.1, 0.1, 0.11))
    return m


# --- the siding ---------------------------------------------------------------------------------
def wagon():
    """One goods wagon. The rest of the train is not here."""
    m = Model()
    w, l, y0, h = 2.56, 6.9, 1.16, 2.1
    t = (0.86, 0.62, 0.5)
    old = (0.5, 0.42, 0.36)
    for x in (-0.95, 0.95):
        m.box('iron', (0.09, 0.24, l), (x, y0 - 0.16, 0), bevel=0.01, tint=IRON)
    m.box('timber', (w, 0.06, l), (0, y0, 0), bevel=0.004, tint=(0.6, 0.52, 0.45), grain=2)
    gap = 0.82  # half of the doorway
    r = R('wagon')
    # Boards along the sides, inside and out. The door on +x stands open.
    for s in (-1, 1):
        for i in range(14):
            y = y0 + 0.1 + i * (h / 14)
            spans = [(-l / 2, l / 2)] if s < 0 else [(-l / 2, -gap), (gap, l / 2)]
            for a, b in spans:
                k = r.uniform(0.8, 1.12)
                m.box('timber', (0.03, h / 14 - 0.004, b - a), (s * (w / 2 - 0.015), y, (a + b) / 2), bevel=0.003, tint=np.array(t) * k, grain=2)
    for z, s in ((-l / 2, -1), (l / 2, 1)):
        for i in range(14):
            k = r.uniform(0.8, 1.12)
            m.box('timber', (w, h / 14 - 0.004, 0.03), (0, y0 + 0.1 + i * (h / 14), z - s * 0.015), bevel=0.003, tint=np.array(t) * k, grain=0)
    for z in (-l / 2 + 0.06, -2.2, -gap - 0.05, gap + 0.05, 2.2, l / 2 - 0.06):
        for s in (-1, 1):
            m.box('iron', (0.04, h + 0.1, 0.07), (s * (w / 2 + 0.02), y0 + h / 2, z), bevel=0.004, tint=IRON)
    for s in (-1, 1):
        m.box('iron', (0.05, 0.07, l), (s * (w / 2 + 0.02), y0 + h + 0.04, 0), bevel=0.004, tint=IRON)
    # The door has been pushed back along its rail.
    d = Model()
    for i in range(14):
        d.box('timber', (0.03, h / 14 - 0.004, gap * 2 - 0.02), (0, 0.1 + i * (h / 14), 0), bevel=0.003, tint=np.array(t) * r.uniform(0.8, 1.1), grain=2)
    for y in (0.3, 1.1, 1.9):
        d.box('iron', (0.015, 0.06, gap * 2), (0.022, y, 0), bevel=0.002, tint=IRON)
    m.take(d, (w / 2 + 0.06, y0, -gap * 2 + 0.12))
    m.box('iron', (0.03, 0.05, 4.4), (w / 2 + 0.07, y0 + h - 0.02, -0.9), bevel=0.004, tint=IRON)
    # The roof.
    a = np.linspace(-1, 1, 9)
    rings = [[(x * (w / 2 + 0.08), y0 + h + 0.06 + 0.24 * (1 - x * x) + k, z) for x in a] for z, k in ((-l / 2 - 0.1, 0), (l / 2 + 0.1, 0))]
    m.loft('steel', rings, (0.62, 0.6, 0.58), closed=False, thin=True)
    # Wheels, axles, springs and buffers.
    for z in (-2.1, 2.1):
        m.cyl('iron', (-1.0, 0.47, z), (1.0, 0.47, z), 0.07, n=10, tint=IRON)
        for x in (-0.74, 0.74):
            m.lathe('iron', [(0.09, -0.07), (0.09, -0.04), (0.38, -0.03), (0.42, -0.06), (0.47, -0.06), (0.47, 0.05), (0.505, 0.055), (0.505, 0.08), (0.42, 0.08), (0.38, 0.03), (0.09, 0.05), (0.09, 0.09)], 24, at=(x, 0.47, z), m=turn(('z', 90 if x > 0 else -90)), tint=(1.15, 1.08, 1.0))
        for x in (-0.98, 0.98):
            m.box('iron', (0.12, 0.2, 0.24), (x, 0.5, z), bevel=0.02, tint=IRON)
            for i in range(4):
                m.box('iron', (0.07, 0.016, 1.1 - i * 0.24), (x, 0.66 + 0.02 * i, z), bevel=0.002, tint=IRON)
    for z, s in ((-l / 2, -1), (l / 2, 1)):
        m.box('timber', (2.4, 0.28, 0.1), (0, y0 - 0.17, z + s * 0.02), bevel=0.01, tint=old, grain=0)
        for x in (-0.86, 0.86):
            m.cyl('iron', (x, y0 - 0.16, z), (x, y0 - 0.16, z + s * 0.26), 0.06, n=10, tint=IRON)
            m.cyl('iron', (x, y0 - 0.16, z + s * 0.26), (x, y0 - 0.16, z + s * 0.3), 0.17, n=16, tint=(1.2, 1.12, 1.05))
    # What is in it: straw, straps along the wall, and boots.
    v, n = [], 14
    for j in range(n + 1):
        for i in range(9):
            p, q = i / 8 * 2 - 1, j / n * 2 - 1
            v.append((p * 1.2, y0 + 0.04 + 0.05 * abs(noise.noise(Vector((p * 3, q * 7, 1)))), q * 3.3))
    m.mesh('linen', v, [(j * 9 + i, (j + 1) * 9 + i, (j + 1) * 9 + i + 1, j * 9 + i + 1) for j in range(n) for i in range(8)], tint=(0.5, 0.4, 0.22))
    for z in np.linspace(-1.1, 1.1, 7):
        m.tube('leather', [(-w / 2 + 0.05, y0 + 1.35, z - 0.1), (-w / 2 + 0.16, y0 + 1.1, z), (-w / 2 + 0.05, y0 + 1.35, z + 0.1)], 0.014, 5, (0.9, 0.8, 0.7), soft=1)
    for k in range(18):
        x, z = r.uniform(-0.7, 1.05), r.uniform(-0.75, 0.75)
        b = turn(('y', r.uniform(0, 360)))
        q = np.array([x, y0 + 0.07, z])
        tilt = turn(('x', r.choice([0, 0, 88])), ('y', r.uniform(0, 360)))
        m.box('leather', (0.085, 0.07, 0.25), q, tilt, 0.03, (0.5, 0.42, 0.36))
        m.box('leather', (0.085, 0.24, 0.1), q + np.array([0, 0.13, -0.07]) @ tilt.T, tilt, 0.03, (0.5, 0.42, 0.36))
    side = turn(('y', 90))
    write(m, '61', 0.5, (w / 2 + 0.012, y0 + 1.3, 1.5), side, (0.55, 0.52, 0.44))
    write(m, '40 - 8', 0.2, (w / 2 + 0.012, y0 + 0.75, 2.6), side, (0.5, 0.47, 0.4))
    write(m, 'НЕ ОТКРЫВАТЬ', 0.24, (-w / 2 - 0.012, y0 + 1.2, 0), turn(('y', -90)), (0.6, 0.56, 0.46))
    return m


def buffer():
    m = Model()
    t = (0.8, 0.7, 0.6)
    m.box('timber', (2.2, 0.34, 0.3), (0, 0.92, 0.1), bevel=0.015, tint=t, grain=0)
    for x in (-0.72, 0.72):
        m.box('timber', (0.26, 1.05, 0.26), (x, 0.52, -0.05), bevel=0.012, tint=t, grain=1)
        m.box('timber', (0.2, 1.1, 0.2), (x, 0.42, -0.28), turn(('x', 40)), 0.012, t, grain=1)
        m.cyl('iron', (x * 1.19, 0.92, 0.25), (x * 1.19, 0.92, 0.38), 0.16, n=14, tint=(1.1, 0.5, 0.4))
    m.box('iron', (2.24, 0.08, 0.02), (0, 0.92, 0.262), bevel=0.003)
    return m


def table():
    """Zinc on top, for packing sugar or for worse."""
    m = Model()
    m.box('timber', (1.84, 0.05, 0.72), (0, 0.72, 0), bevel=0.006, tint=WOOD, grain=0)
    m.box('steel', (1.9, 0.014, 0.76), (0, 0.752, 0), bevel=0.005, tint=(1.1, 1.12, 1.12))
    for s in (-1, 1):
        m.box('steel', (1.9, 0.05, 0.01), (0, 0.73, s * 0.376), bevel=0.003, tint=(1.0, 1.02, 1.02))
        m.box('timber', (1.66, 0.12, 0.03), (0, 0.635, s * 0.3), bevel=0.004, tint=(0.66, 0.57, 0.48), grain=0)
        for x in (-0.84, 0.84):
            m.box('timber', (0.08, 0.7, 0.08), (x, 0.35, s * 0.3), bevel=0.008, tint=WOOD, grain=1)
    for x in (-0.84, 0.84):
        m.box('timber', (0.05, 0.07, 0.56), (x, 0.18, 0), bevel=0.006, tint=(0.66, 0.57, 0.48), grain=2)
    m.box('timber', (1.66, 0.07, 0.05), (0, 0.18, 0), bevel=0.006, tint=(0.66, 0.57, 0.48), grain=0)
    return m


# --- packing, pay, kiln and char -------------------------------------------------------------------
def scale():
    m = Model()
    t = (0.95, 1.0, 0.94)
    m.box('enamel', (0.72, 0.1, 0.84), (0, 0.09, 0.1), bevel=0.012, tint=t)
    m.box('iron', (0.66, 0.02, 0.76), (0, 0.15, 0.1), bevel=0.004, tint=(1.3, 1.2, 1.1))
    m.box('enamel', (0.12, 1.1, 0.1), (0, 0.66, -0.42), bevel=0.015, tint=t)
    m.box('steel', (0.74, 0.04, 0.024), (0.06, 1.2, -0.38), turn(('z', 4)), 0.004, BRASS)
    m.box('steel', (0.05, 0.07, 0.05), (0.2, 1.21, -0.38), turn(('z', 4)), 0.006, (2.1, 1.7, 0.9))
    m.tube('iron', [(-0.3, 1.17, -0.38), (-0.3, 0.95, -0.38)], 0.006, 5)
    m.lathe('iron', [(0.07, 0), (0.07, 0.03), (0.055, 0.035), (0.055, 0.06), (0.02, 0.065), (0.01, 0.09)], 12, at=(-0.3, 0.86, -0.38), tint=(1.2, 1.1, 1))
    for x in (-0.3, 0.3):
        for z in (-0.2, 0.4):
            m.lathe('iron', [(0.045, -0.02), (0.045, 0.02), (0, 0.025)], 8, at=(x, 0.045, z), m=Z90)
    return m


def safe():
    m = Model()
    t = (0.55, 0.6, 0.58)
    m.box('enamel', (0.82, 1.32, 0.62), (0, 0.72, -0.02), bevel=0.025, tint=t)
    m.box('enamel', (0.68, 1.14, 0.05), (0, 0.73, 0.31), bevel=0.012, tint=(0.62, 0.68, 0.65))
    for y in (0.35, 1.1):
        m.cyl('steel', (-0.36, y - 0.09, 0.33), (-0.36, y + 0.09, 0.33), 0.022, n=8, tint=BRASS)
    m.lathe('steel', [(0.07, 0), (0.07, 0.02), (0.045, 0.03), (0.04, 0.06), (0, 0.065)], 18, at=(0.02, 0.86, 0.335), m=X90, tint=BRASS)
    m.lathe('steel', [(0.03, 0), (0.03, 0.04), (0, 0.045)], 10, at=(0.2, 0.7, 0.335), m=X90, tint=BRASS)
    m.box('steel', (0.2, 0.026, 0.02), (0.2, 0.7, 0.38), turn(('z', 35)), 0.006, BRASS)
    m.box('steel', (0.34, 0.12, 0.006), (0, 1.12, 0.338), bevel=0.003, tint=BRASS)
    for x in (-0.33, 0.33):
        for z in (-0.25, 0.2):
            m.lathe('iron', [(0.05, 0), (0.05, 0.05), (0.03, 0.07)], 8, at=(x, 0, z))
    # Somebody has tried a crowbar, and has given up.
    r = R('safe')
    for _ in range(9):
        m.box('steel', (r.uniform(0.04, 0.12), 0.004, 0.004), (0.33 + r.uniform(-0.02, 0.02), r.uniform(0.5, 1.0), 0.338), turn(('z', r.uniform(-40, 40))), 0, (2.0, 1.9, 1.8))
    return m


def counter():
    """Where they were paid, through bars."""
    m = Model()
    t = (0.85, 0.7, 0.56)
    m.box('panel', (3.1, 1.02, 0.5), (0, 0.51, 0), bevel=0.01, tint=(1.4, 1.25, 1.1))
    for x in np.linspace(-1.5, 1.5, 6):
        m.box('timber', (0.09, 1.02, 0.03), (x, 0.51, 0.26), bevel=0.006, tint=t, grain=1)
    m.box('timber', (3.2, 0.05, 0.7), (0, 1.05, 0), bevel=0.012, tint=t, grain=0)
    for x in (-1.56, -0.52, 0.52, 1.56):
        m.box('timber', (0.06, 0.9, 0.06), (x, 1.52, -0.05), bevel=0.008, tint=t, grain=1)
    m.box('timber', (3.2, 0.07, 0.09), (0, 1.98, -0.05), bevel=0.01, tint=t, grain=0)
    r = R('counter')
    for x in np.arange(-1.5, 1.52, 0.09):
        if min(abs(x - a) for a in (-1.56, -0.52, 0.52, 1.56)) < 0.05 or (abs(x - 0.02) < 0.24):
            continue
        b = 1.95 if r.random() > 0.06 else 1.6
        m.cyl('steel', (x, 1.1 if abs(x) > 0.5 else 1.32, -0.05), (x + (0.03 if b < 1.9 else 0), b, -0.05), 0.0065, n=5, tint=BRASS, caps=(False, False))
    m.box('steel', (3.1, 0.018, 0.018), (0, 1.32, -0.05), bevel=0.003, tint=BRASS)
    m.box('steel', (0.4, 0.012, 0.3), (0, 1.082, 0.05), bevel=0.004, tint=(1.5, 1.1, 0.55))
    # Small change, in neat piles. Nobody has touched it.
    for i in range(7):
        n = r.integers(3, 12)
        m.cyl('steel', (-1.3 + i * 0.09, 1.076, 0.16 + r.uniform(-0.02, 0.02)), (-1.3 + i * 0.09, 1.076 + n * 0.0026, 0.16), 0.0135, n=10, tint=(2.0, 1.5, 0.8))
    m.box('leather', (0.36, 0.05, 0.27), (1.02, 1.1, -0.18), turn(('y', 12)), 0.008, (1.0, 0.5, 0.4))
    return m


def kiln():
    """Lime was burnt in it. It is still warm. Its fire door is at the front."""
    m = Model()
    m.lathe('brick', [(1.6, 0), (1.6, 0.5), (1.5, 0.56), (1.46, 1.6), (1.36, 2.8), (1.18, 3.9), (0.98, 4.5), (0.98, 4.9)], 26, tint=(0.92, 0.86, 0.82))
    for y, r in ((0.75, 1.5), (1.75, 1.455), (2.75, 1.375), (3.75, 1.215)):
        m.lathe('iron', [(r, y - 0.05), (r + 0.03, y - 0.05), (r + 0.03, y + 0.05), (r - 0.01, y + 0.05)], 26, tint=IRON)
    # The mouth.
    m.box('brick', (1.15, 1.15, 0.5), (0, 0.72, 1.38), bevel=0.02, tint=(0.8, 0.72, 0.68))
    m.box('plain', (0.62, 0.56, 0.02), (0, 0.72, 1.632), bevel=0, tint=(0.3, 0.07, 0.01))
    m.box('iron', (0.8, 0.08, 0.06), (0, 1.04, 1.64), bevel=0.01, tint=IRON)
    m.box('iron', (0.8, 0.08, 0.12), (0, 0.4, 1.67), bevel=0.01, tint=IRON)
    for x in (-0.36, 0.36):
        m.box('iron', (0.08, 0.62, 0.06), (x, 0.72, 1.64), bevel=0.01, tint=IRON)
    for x in np.linspace(-0.24, 0.24, 6):
        m.cyl('iron', (x, 0.44, 1.65), (x, 1.02, 1.65), 0.012, n=6, tint=(0.8, 0.5, 0.4))
    # Its door hangs open.
    d = Model()
    d.box('iron', (0.7, 0.62, 0.04), (0.35, 0, 0), bevel=0.012, tint=(1.1, 1, 0.95))
    d.box('iron', (0.08, 0.05, 0.07), (0.6, 0, 0.04), bevel=0.01, tint=(1.3, 1.2, 1.1))
    m.take(d, (0.4, 0.72, 1.68), turn(('y', -112)))
    v = []
    for j in range(9):
        for i in range(9):
            p, q = i / 8 * 2 - 1, j / 8 * 2 - 1
            v.append((p * 0.7, max(0.002, 0.14 * (1 - p * p - q * q * 0.8) + 0.03 * noise.noise(Vector((p * 4, q * 4, 5)))), 1.95 + q * 0.34))
    m.mesh('plain', v, [(j * 9 + i, (j + 1) * 9 + i, (j + 1) * 9 + i + 1, j * 9 + i + 1) for j in range(8) for i in range(8)], tint=(0.34, 0.33, 0.31))
    return m


def lime():
    """A pit of slaked lime. Somebody did not get all the way in."""
    m = Model()
    for z, s in ((-0.66, 1), (0.66, 1)):
        m.box('brick', (2.4, 0.46, 0.12), (0, 0.23, z), bevel=0.012)
    for x in (-1.14, 1.14):
        m.box('brick', (0.12, 0.46, 1.24), (x, 0.23, 0), bevel=0.012)
    m.box('concrete2', (2.46, 0.05, 0.17), (0, 0.48, -0.66), bevel=0.01)
    m.box('concrete2', (2.46, 0.05, 0.17), (0, 0.48, 0.66), bevel=0.01)
    n, k = 20, 12
    v = []
    for j in range(k + 1):
        for i in range(n + 1):
            p, q = i / n * 2 - 1, j / k * 2 - 1
            y = 0.36 + 0.025 * noise.noise(Vector((p * 5, q * 4, 3)))
            # The shape of somebody on his back, under the crust.
            y += 0.09 * math.exp(-((p + 0.05) / 0.42) ** 2 - (q / 0.2) ** 2) + 0.07 * math.exp(-((p - 0.62) / 0.1) ** 2 - (q / 0.13) ** 2)
            v.append((p * 1.08, y, q * 0.6))
    m.mesh('plain', v, [(j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1) for j in range(k) for i in range(n)], tint=(0.64, 0.63, 0.58))
    m.tube('plain', [(-0.1, 0.36, 0.28), (-0.13, 0.56, 0.34), (-0.1, 0.78, 0.36)], 0.034, 8, (0.5, 0.48, 0.43), soft=1)
    for i, (a, l) in enumerate(((-26, 0.09), (-9, 0.11), (7, 0.1), (24, 0.08))):
        d = np.array([math.sin(math.radians(a)), math.cos(math.radians(a)), 0.25])
        p = np.array([-0.1 + 0.018 * (i - 1.5), 0.82, 0.37])
        m.tube('plain', [p, p + d * l * 0.6, p + d * l + [0, -0.01, 0.03]], 0.0095, 6, (0.5, 0.48, 0.43))
    m.lathe('plain', [(0, 0), (0.036, 0.02), (0.045, 0.06), (0.03, 0.09)], 8, at=(-0.1, 0.75, 0.365), tint=(0.5, 0.48, 0.43), squash=(1, 0.5))
    m.box('timber', (1.7, 0.04, 0.05), (0.3, 0.55, -0.3), turn(('z', 8), ('y', 14)), 0.008, WOOD, grain=0)
    return m


def bone(m, at, w, l, r, t):
    a, b = np.array([-l / 2, 0, 0]), np.array([l / 2, 0, 0])
    e = r.uniform(0.012, 0.02)
    p = np.array([a, a * 0.55, b * 0.55, b]) @ w.T + at
    m.loft('plain', [q + (np.outer(np.cos(k), w[:, 1]) + np.outer(np.sin(k), w[:, 2])) * s for q, s in zip(p, (e * 1.7, e, e, e * 1.8)) for k in (np.linspace(0, 2 * math.pi, 5, endpoint=False),)], t, caps=(True, True))


def bones():
    """They came by train, from everywhere, and were burnt for the filters."""
    m = Model()
    r = R('bones')
    n, k = 18, 14
    height = lambda p, q: 0.72 * max(0, 1 - p * p * 0.95 - q * q * 0.95) ** 0.8
    v = [(p * 1.3, height(p, q) * (1 + 0.2 * noise.noise(Vector((p * 3, q * 3, 7)))) - 0.02, q * 0.9) for q in np.linspace(-1, 1, k + 1) for p in np.linspace(-1, 1, n + 1)]
    m.mesh('earth', v, [(j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1) for j in range(k) for i in range(n)], tint=(0.55, 0.5, 0.42), uvk=1.5)
    for _ in range(120):
        a, d = r.uniform(0, 6.28), r.random() ** 0.6 * 0.96
        p, q = math.cos(a) * d, math.sin(a) * d
        k_ = r.uniform(0.65, 1.05)
        bone(m, np.array([p * 1.26, height(p, q) + r.uniform(0.0, 0.04), q * 0.88]), turn(('z', r.normal(0, 18)), ('y', r.uniform(0, 360))), r.uniform(0.16, 0.42), r, (0.6 * k_, 0.53 * k_, 0.38 * k_))
    # Ribs, a few, still in a row.
    for i in range(6):
        t = np.linspace(-0.2, 2.6, 7)
        c = np.array([0.2 + i * 0.075, 0.55 - 0.02 * i, 0.32])
        m.tube('plain', [c + [0.02 * math.sin(s), math.sin(s) * 0.17, math.cos(s) * 0.15] for s in t], 0.009, 5, (0.55, 0.48, 0.35))
    return m


# --- what they leave behind ------------------------------------------------------------------------
def drop_cartridges():
    m = Model()
    m.box('linen', (0.3, 0.17, 0.16), (0, 0.09, 0), bevel=0.03, tint=(0.62, 0.55, 0.36))
    m.box('linen', (0.31, 0.1, 0.17), (0, 0.14, 0.006), bevel=0.03, tint=(0.72, 0.63, 0.42))
    m.box('leather', (0.03, 0.12, 0.01), (0, 0.1, 0.092), bevel=0.003, tint=(1.4, 1.1, 0.9))
    m.tube('leather', [(-0.15, 0.14, 0), (-0.26, 0.05, 0.1), (-0.12, 0.012, 0.24), (0.14, 0.012, 0.22), (0.25, 0.04, 0.08), (0.15, 0.14, 0)], 0.011, 5, (1.2, 1, 0.8), soft=2)
    for i in range(6):
        x = -0.1 + i * 0.04
        m.cyl('steel', (x, 0.17, 0.03), (x + 0.004, 0.235, 0.035), 0.0068, n=7, tint=(2.2, 1.6, 0.8))
        m.cyl('steel', (x + 0.004, 0.235, 0.035), (x + 0.005, 0.262, 0.037), 0.0055, 0.001, 7, tint=(1.8, 1.7, 1.6))
    return m


def drop_pay():
    m = Model()
    m.lathe('linen', [(0.09, 0), (0.125, 0.03), (0.13, 0.08), (0.1, 0.14), (0.045, 0.18), (0.05, 0.2), (0.07, 0.23), (0.05, 0.225)], 14, tint=(0.95, 0.85, 0.6))
    m.lathe('leather', [(0.05, 0.175), (0.056, 0.182), (0.05, 0.19)], 12, tint=(1.4, 0.5, 0.4))
    r = R('coins')
    for _ in range(16):
        a, d = r.uniform(0, 6.28), r.uniform(0.13, 0.26)
        m.lathe('steel', [(0.0145, 0), (0.0145, 0.003), (0, 0.003)], 10, at=(math.cos(a) * d, 0.001, math.sin(a) * d), m=turn(('x', r.uniform(-12, 12))), tint=(2.2, 1.65, 0.85))
    return m


def drop_brandy():
    m = Model()
    m.lathe('glass', [(0.04, 0), (0.045, 0.01), (0.045, 0.16), (0.03, 0.2), (0.015, 0.225), (0.015, 0.28)], 14, tint=(0.4, 0.17, 0.03))
    m.cyl('plain', (0, 0.28, 0), (0, 0.3, 0), 0.013, n=8, tint=(0.4, 0.3, 0.18))
    m.box('linen', (0.065, 0.08, 0.003), (0, 0.09, 0.0455), bevel=0, tint=(1.4, 1.25, 0.85))
    m.lathe('steel', [(0.032, 0), (0.036, 0.05), (0.033, 0.05), (0.03, 0.004)], 12, at=(0.1, 0, 0.04), tint=(1.7, 1.65, 1.5))
    return m


def drop_kit():
    m = Model()
    m.box('enamel', (0.26, 0.1, 0.18), (0, 0.05, 0), bevel=0.012, tint=(1.5, 1.6, 1.5))
    m.box('enamel', (0.265, 0.02, 0.185), (0, 0.105, 0), bevel=0.008, tint=(1.6, 1.7, 1.6))
    m.box('steel', (0.04, 0.03, 0.01), (0, 0.09, 0.095), bevel=0.003, tint=BRASS)
    m.cyl('linen', (-0.06, 0.145, -0.02), (0.05, 0.145, 0.03), 0.032, n=12, tint=(1.5, 1.45, 1.3))
    m.cyl('plain', (0.075, 0.115, -0.05), (0.075, 0.18, -0.05), 0.016, n=8, tint=(0.05, 0.05, 0.05))
    return m


def runs(m, r, P):
    """Along walls and under roofs of the works."""
    rid, h, x0, x1, z0, z1 = r['id'], r['h'], r['x0'], r['x1'], r['z0'], r['z1']
    # A lamp that hangs low needs a flex, or an arm if there is only glass over it.
    for l in P['lamps']:
        if l['room'] == rid and h - l['y'] > 1.15:
            m.cyl('plain', (l['x'], l['y'] + 0.2, l['z']), (l['x'], h - 0.02, l['z']), 0.007, n=4, tint=(0.06, 0.05, 0.045), caps=(False, False))
    if rid == 'press':
        # The shaft that drove the presses, its wheels, and what is left of the belts.
        y, x = 4.75, 45.1
        for z in np.arange(z0 + 1.2, z1, 3.1):
            m.box('iron', (0.9, 0.08, 0.1), (x + 0.45, y - 0.16, z), bevel=0.01, tint=IRON)
            m.box('iron', (0.16, 0.24, 0.12), (x, y, z), bevel=0.03, tint=IRON)
        m.cyl('steel', (x, y, z0 + 0.2), (x, y, z1 - 0.2), 0.045, n=10, tint=(1.3, 1.2, 1.1))
        for z, a in ((-10.8, 0.42), (-5, 0.5), (-1.2, 0.3)):
            ring = [(a - 0.05, -0.09), (a, -0.09), (a, 0.09), (a - 0.05, 0.09), (a - 0.05, -0.09)]
            m.lathe('iron', ring, 22, at=(x, y, z), m=X90, tint=IRON)
            for k in range(3):
                m.box('iron', (a * 2 - 0.06, 0.05, 0.06), (x, y, z), turn(('z', 60 * k + 10)), 0.01, IRON)
        m.box('leather', (0.012, 2.6, 0.13), (x - 0.5, y - 1.3, -5), turn(('z', -4)), 0.002, (0.8, 0.7, 0.6))
        m.box('leather', (0.012, 1.7, 0.13), (x + 0.48, y - 0.85, -5), turn(('z', 3)), 0.002, (0.8, 0.7, 0.6))
        for z in (-11.7, 1.35):
            m.tube('iron', [(x0, 2.9, z), (x1, 2.9, z)], 0.07, 9, IRON)
            for x_ in np.arange(x0 + 1, x1, 2.4):
                m.box('iron', (0.04, 0.05, 0.3), (x_, 2.8, z + (-0.15 if z < 0 else 0.12)), bevel=0)
    if rid in ('pack', 'char', 'kiln'):
        for k, (z, y, a) in enumerate(((z1 - 0.18, 2.75, 0.05), (z1 - 0.2, 2.95, 0.03))):
            m.tube('iron', [(x0, y, z), (x1, y, z)], a, 8, (1.1, 1.0, 0.9))
        for x in np.arange(x0 + 0.9, x1, 2.2):
            m.box('iron', (0.04, 0.5, 0.012), (x, 2.85, z1 - 0.1), bevel=0)
    if rid == 'boil':
        # Down both walls, and a gutter along the floor that was never washed.
        for y, a, t in ((3.4, 0.09, IRON), (3.65, 0.05, COPPER), (3.8, 0.035, IRON)):
            m.tube('iron' if t is IRON else 'steel', [(x0, y, z0 + 0.22), (x1, y, z0 + 0.22)], a, 9, t)
        for x in np.arange(x0 + 0.8, x1, 2.0):
            m.box('iron', (0.05, 0.62, 0.02), (x, 3.62, z0 + 0.1), bevel=0)
            m.box('iron', (0.05, 0.03, 0.3), (x, 3.3, z0 + 0.15), bevel=0)
        for x in (48.3, 53.5):
            m.tube('steel', [(x, 3.4, z0 + 0.22), (x, 3.1, z0 + 0.3), (x, 1.2, z0 + 0.3), (x, 1.0, z0 + 0.5)], 0.03, 7, COPPER, soft=1)
            m.lathe('iron', [(0.09, -0.01), (0.09, 0.01), (0.075, 0.01), (0.075, -0.01), (0.09, -0.01)], 14, at=(x, 1.5, z0 + 0.38), m=X90, tint=(1.3, 0.5, 0.4))
    if rid == 'siding':
        # A chain hoist over the wagon and the signal that still says wait.
        m.box('iron', (0.2, 0.26, z1 - z0), (54.3, h - 0.95, (z0 + z1) / 2), bevel=0.02, tint=IRON)
        m.cyl('iron', (47, 0, 5.0), (47, 3.2, 5.0), 0.05, n=8, tint=IRON)
        m.box('steel', (0.62, 0.13, 0.02), (47.32, 3.05, 5.06), turn(('z', 0)), 0.004, (2.0, 0.42, 0.34))
        m.box('steel', (0.09, 0.13, 0.022), (47.48, 3.05, 5.062), None, 0.002, (1.9, 1.85, 1.7))
    if rid == 'lab':
        m.tube('steel', [(x0 + 0.1, 2.5, z0 + 0.3), (x1 - 0.1, 2.5, z0 + 0.3)], 0.02, 7, BRASS)


KINDS = {
    'slot': (slot, 'slot'), 'locker': (locker, 'locker'), 'hatch': (hatch, 'hatch'), 'phone': (phone, 'phone'), 'tuner': (tuner, 'tuner'),
    **{'tonic-' + k: ((lambda k=k: tonic(k)), 'tonic') for k in LIQUID},
    'press': (press, 'press'), 'pillar': (pillar, 'pillar'), 'belt': (belt, 'belt'), 'cart': (cart, 'cart'), 'sacks': (sacks, 'sacks'), 'hook': (hook, 'hook'), 'pan': (pan, 'pan'), 'pipes': (pipes, 'pipes'), 'filter': (filter_, 'filter'),
    'table': (table, 'table'), 'wagon': (wagon, 'wagon'), 'buffer': (buffer, 'buffer'), 'scale': (scale, 'scale'), 'safe': (safe, 'safe'), 'counter': (counter, 'counter'), 'kiln': (kiln, 'kiln'), 'lime': (lime, 'lime'), 'bones': (bones, 'bones'),
    # The view moves these.
    'hatchS': (hatch_shutter, None), 'hatchT': (hatch_tray, None), 'hatchN': (hatch_needle, None), 'hatchL': (hatch_lantern, None),
    'dropC': (drop_cartridges, None), 'dropP': (drop_pay, None), 'dropB': (drop_brandy, None), 'dropK': (drop_kit, None),
}
FLOORLESS = {'slot', 'phone', 'hook', 'pipes', 'hatchS', 'hatchT', 'hatchN', 'hatchL'}
