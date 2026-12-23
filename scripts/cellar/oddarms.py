"""What only the hatch sends up. Same rules as longarms.py, which paints and
packs them together with the rest: the palm of the right hand at the origin,
muzzle to -Z. The pistol fits the grip of the revolver; the other two have the
wrist and the forend of the trench gun and carry their load where the drum of
the machine pistol is, so the hands that exist already hold them.
"""
from forge import *
from longarms import TAU, ball, guard, holes, notch, piece, pin, trigger

BRASS = 0x8a6a30


def brass(m, seed, rough=0.33):
    return steel(m, BRASS, seed, worn=0.35, rust=0.22, rough=rough)


# --- Mauser, construction 96 ------------------------------------------------------------
def mauser(out):
    B = 0.0850
    blue = 0x1b1f25

    def frame(fine):
        return glue([
            # The box of the lock, the magazine in front of the trigger, the bridge.
            slab([(-0.1010, 0.0560, 1), (-0.1010, 0.0745), (-0.0940, 0.0775), (0.0080, 0.0775), (0.0150, 0.0720), (0.0170, 0.0600), (0.0120, 0.0440), (0.0040, 0.0330), (-0.0080, 0.0290), (-0.0200, 0.0330), (-0.0560, 0.0330, 1), (-0.0580, 0.0000), (-0.0610, -0.0030), (-0.0970, 0.0010), (-0.1000, 0.0040), (-0.1010, 0.0300, 1)], 0.0225, 0.0016, fine, steps=(2, 5)),
            slab([(-0.1290, 0.0760, 1), (-0.1290, 0.0900), (-0.1250, 0.0945), (-0.0840, 0.0955), (0.0020, 0.0955), (0.0070, 0.0920), (0.0070, 0.0760, 1)], 0.0205, 0.0022, fine, steps=(2, 5)),
            guard([(-0.0585, 0.0170), (-0.0560, 0.0060), (-0.0450, 0.0010), (-0.0300, 0.0020), (-0.0190, 0.0090), (-0.0130, 0.0220), (-0.0120, 0.0330)], 0.0028, 0.0085, fine),
            trigger(-0.0330, 0.0330, fine),
            # The spine of the handle.
            slab([(-0.0080, 0.0400, 1), (0.0120, 0.0400), (0.0225, 0.0115), (0.0315, -0.0110), (0.0390, -0.0340), (0.0410, -0.0470), (0.0365, -0.0540), (0.0225, -0.0530), (0.0150, -0.0480), (0.0095, -0.0340), (0.0035, -0.0140), (-0.0030, 0.0100)], 0.0090, 0.0012, fine, steps=(2, 6)),
            # Sights, and the rib they stand on.
            slab([(-0.0980, 0.0940, 1), (-0.0980, 0.0985), (-0.0700, 0.1000), (-0.0660, 0.0990), (-0.0640, 0.0940, 1)], 0.0110, 0.0010, fine),
            notch(0.0960, 0.1035, 0.0060, 0.0014, 0.0022, -0.0680, 0.0030, fine),
            pin(-0.0500, 0.0440, 0.0030, 0.0118, fine),
        ])

    def fframe(m):
        p = m.v
        side = np.abs(p[:, 0]) > 0.0100
        # The milled panels it is known for.
        def panel(z0, z1, y0, y1):
            return side * step(z0, z0 + 0.0008, p[:, 2]) * step(z1, z1 - 0.0008, p[:, 2]) * step(y0, y0 + 0.0008, p[:, 1]) * step(y1, y1 - 0.0008, p[:, 1])
        cut = np.maximum.reduce([panel(-0.0930, -0.0660, 0.0060, 0.0270), panel(-0.0930, -0.0660, 0.0320, 0.0520), panel(-0.0400, -0.0040, 0.0480, 0.0690), panel(-0.0580, -0.0440, 0.0480, 0.0690)])
        seam = bell(p[:, 1], 0.0768, 0.0005)
        rail = side * step(-0.0040, -0.0030, p[:, 2]) * (p[:, 1] > 0.0780) * (np.sin(p[:, 2] * TAU / 0.0022) > 0)
        m.push(-0.0012 * cut - 0.0005 * seam - 0.0005 * rail)
        paint = steel(m, blue, 201, worn=0.95, rust=0.35)
        return paint.lay(0.45 * cut, 0x0b0c0e, 0.5).lay(0.7 * seam, 0x050505, 0.8)

    piece(out, 'mauser.frame', frame, 0.00045, fframe, 1.9)

    def barrel(fine):
        return glue([
            turned([(-0.2480, 0.0001), (-0.2480, 0.0040), (-0.2485, 0.0062), (-0.2470, 0.0070), (-0.1900, 0.0073), (-0.1500, 0.0082), (-0.1360, 0.0100), (-0.1290, 0.0104), (-0.1200, 0.0104), (-0.1200, 0.0001)], (0, B, 0), fine, (20, 72)),
            slab([(-0.2440, 0.0900, 1), (-0.2430, 0.0960), (-0.2400, 0.1000), (-0.2370, 0.0990), (-0.2330, 0.0900, 1)], 0.0032, 0.0005, fine),
        ])

    def fbarrel(m):
        p = m.v
        paint = steel(m, blue, 203, worn=0.8, rust=0.35)
        return paint.lay(step(0.0042, 0.0036, np.hypot(p[:, 0], p[:, 1] - B)) * (p[:, 2] < -0.2465), 0x040404, 0.9).lay(0.6 * step(-0.232, -0.249, p[:, 2]), 0x0a0909, 0.7)

    piece(out, 'mauser.barrel', barrel, 0.00045, fbarrel, 1.3)

    def stock(fine):
        fat = lambda z, y: 0.0232 - 0.0030 * step(-0.030, 0.020, y) + 0.0016 * step(-0.040, -0.054, y)
        return slab([(-0.0040, 0.0290), (0.0115, 0.0285), (0.0205, 0.0110), (0.0295, -0.0110), (0.0370, -0.0340), (0.0390, -0.0460), (0.0345, -0.0520), (0.0235, -0.0510), (0.0165, -0.0460), (0.0115, -0.0340), (0.0055, -0.0140), (-0.0005, 0.0090)], fat, 0.0075, fine, deep=0.0080, steps=(3, 8), segs=(4, 9))

    def fstock(m):
        p = m.v
        # Grooves run across the handle.
        along = p[:, 1] * 0.95 - p[:, 2] * 0.32
        g = 0.5 + 0.5 * np.cos(along * TAU / 0.0036)
        on = (np.abs(p[:, 0]) > 0.0055) * step(-0.0460, -0.0430, along) * step(0.0235, 0.0205, along)
        m.push(-0.0009 * g ** 2 * on)
        up = np.ones(len(p), bool)
        return wood(m, 205, 0x46291a, worn=0.4, up=up).lay(0.7 * g ** 3 * on, 0x0e0805, 0.8)

    piece(out, 'mauser.stock', stock, 0.00042, fstock, 1.4)

    def bolt(fine):
        return glue([
            slab([(0.0050, 0.0800, 1), (0.0050, 0.0920), (0.0190, 0.0920), (0.0215, 0.0900), (0.0215, 0.0820), (0.0190, 0.0800)], 0.0130, 0.0014, fine),
            slab([(0.0130, 0.0800), (0.0130, 0.0920), (0.0205, 0.0920), (0.0205, 0.0800)], 0.0215, 0.0014, fine),
        ])

    def fbolt(m):
        p = m.v
        k = (np.abs(p[:, 0]) > 0.0070) * (np.sin(p[:, 1] * TAU / 0.0020) > 0)
        m.push(-0.0004 * k)
        return steel(m, 0x33373b, 207, worn=0.9, rust=0.2)

    piece(out, 'mauser.bolt', bolt, 0.0004, fbolt, 1.5)

    def hammer(fine):
        return glue([slab([(0.0080, 0.0600), (0.0100, 0.0760), (0.0150, 0.0900), (0.0230, 0.0985), (0.0300, 0.0960), (0.0290, 0.0840), (0.0230, 0.0700), (0.0160, 0.0580)], 0.0068, 0.0010, fine, steps=(2, 6)), turned([(-0.0052, 0.0030), (-0.0052, 0.0066), (-0.0042, 0.0074), (0.0042, 0.0074), (0.0052, 0.0066), (0.0052, 0.0030)], (0, 0.0935, 0.0245), fine, (14, 44), 'x')])

    piece(out, 'mauser.hammer', hammer, 0.00038, lambda m: steel(m, 0x2a2e33, 209, worn=0.95, rust=0.2), 1.4)

    def clip(fine):
        ms = [turned([(-0.0310, 0.0001), (-0.0300, 0.0010), (-0.0240, 0.0033), (-0.0190, 0.0039), (-0.0185, 0.0046), (-0.0170, 0.0049), (0.0020, 0.0050), (0.0040, 0.0050), (0.0042, 0.0001)], (0.0012 * (-1) ** k, 0.0480 - k * 0.0105, 0), fine, (12, 36)) for k in range(10)]
        ms.append(slab([(0.0030, 0.0560), (0.0062, 0.0560), (0.0062, -0.0540), (0.0030, -0.0540)], 0.0110, 0.0010, fine))
        return glue(ms)

    def fclip(m):
        p = m.v
        paint = Paint(len(p), 0x8f6b30, 0.34)
        paint.lay(0.6 * step(-0.1, 0.5, fbm(p, 90, 4, seed=211)), 0x4c3414, 0.5)
        return paint.lay(step(-0.0178, -0.0186, p[:, 2]), 0x8b8d8c, 0.3).lay((p[:, 2] > 0.0044) * 0.9, 0x2a2c2f, 0.4)

    piece(out, 'mauser.clip', clip, 0.00042, fclip, 0.85, group='mauser.clip')


# The wrist and the forend that hands know already.
WRIST = [(-0.0420, 0.0405, 0.0010, 0.0156, 3.4, 0.9), (-0.0220, 0.0285, -0.0110, 0.0160, 2.9, 0.9), (0.0000, 0.0195, -0.0200, 0.0166, 2.4, 0.95), (0.0250, 0.0125, -0.0290, 0.0171, 2.3, 0.95), (0.0500, 0.0085, -0.0400, 0.0176, 2.3, 0.95)]
FOREND = [(-0.4400, 0.0535, 0.0215, 0.0170, 2.4, 0.95), (-0.4360, 0.0545, 0.0190, 0.0195, 2.4, 0.95), (-0.4200, 0.0545, 0.0178, 0.0205, 2.4, 0.95), (-0.3360, 0.0545, 0.0178, 0.0205, 2.4, 0.95), (-0.3210, 0.0545, 0.0190, 0.0195, 2.4, 0.95), (-0.3170, 0.0535, 0.0215, 0.0170, 2.4, 0.95)]
# Where the drum hangs, and the thumb goes over it.
C = (-0.1130, 0.0235)


# --- the lance of the small flame thrower ---------------------------------------------------
def flame(out):
    B = 0.0480
    pins = [(-0.0600, 0.0380, 0.0034, 0.4), (-0.1700, 0.0300, 0.0034, 1.2)]

    def frame(fine):
        return glue([
            loft([(-0.2300, 0.0680, 0.0230, 0.0190, 4.0, 0.9), (-0.2200, 0.0700, 0.0200, 0.0205, 4.0, 0.9), (-0.1000, 0.0700, 0.0180, 0.0205, 4.0, 0.9), (-0.0600, 0.0600, 0.0100, 0.0186, 3.8, 0.9), (-0.0330, 0.0440, 0.0010, 0.0166, 3.6, 0.9)], fine, (20, 88), (2, 12)),
            guard([(-0.1035, 0.0230), (-0.1065, 0.0100), (-0.1005, -0.0045), (-0.0850, -0.0112), (-0.0660, -0.0112), (-0.0490, -0.0060), (-0.0380, 0.0050)], 0.0027, 0.0115, fine),
            trigger(-0.0670, 0.0190, fine),
            # Where the bottle screws in: a pipe to the left, and its nut.
            turned([(-0.1040, 0.0001), (-0.1040, 0.0170), (-0.0880, 0.0170), (-0.0870, 0.0140), (-0.0100, 0.0140), (-0.0100, 0.0001)], (0, 0.0440, -0.2050), fine, (16, 56), 'x'),
            # The valve on top, with a wheel, and the pipe to the gauge.
            turned([(0.0600, 0.0001), (0.0600, 0.0100), (0.0720, 0.0100), (0.0740, 0.0070), (0.0880, 0.0060), (0.0880, 0.0001)], (0, 0, -0.1950), fine, (14, 44), 'y'),
            *[pin(z, y, r, 0.0212, fine) for z, y, r, _ in pins],
        ])

    def fframe(m):
        p = m.v
        cut = screws(p, pins, 0.0200)
        nut = (p[:, 0] < -0.0860) * (np.cos(6 * np.arctan2(p[:, 1] - 0.0440, p[:, 2] + 0.2050)) < -0.4)
        m.push(-cut - 0.0010 * nut)
        return steel(m, 0x2a2d2b, 221, worn=0.8, rust=0.8, rough=0.42)

    piece(out, 'flame.frame', frame, 0.0006, fframe, 1.7)

    def barrel(fine):
        r = [
            turned([(-0.7600, 0.0001), (-0.7600, 0.0110), (-0.2200, 0.0120), (-0.2200, 0.0001)], (0, B, 0), fine, (20, 64)),
            # The burner: a cage round the mouth, so it burns in the wind.
            turned([(-0.8600, 0.0195), (-0.8600, 0.0225), (-0.7750, 0.0205), (-0.7600, 0.0160), (-0.7450, 0.0125), (-0.7450, 0.0100), (-0.7600, 0.0135), (-0.7750, 0.0180)], (0, B, 0), fine, (24, 80)),
            # The lighter on top of it, and the wire that sets it off.
            turned([(-0.8450, 0.0001), (-0.8450, 0.0080), (-0.8420, 0.0088), (-0.7700, 0.0088), (-0.7660, 0.0078), (-0.7660, 0.0001)], (0, B + 0.0290, 0), fine, (16, 48)),
            hose([(0.0000, B + 0.0290, -0.7660), (0.0040, B + 0.0250, -0.7300), (0.0080, B + 0.0130, -0.6800), (0.0080, B + 0.0130, -0.4600), (0.0080, B + 0.0150, -0.2150)], 0.0026, fine),
        ]
        for z in (-0.6600, -0.5200):
            r.append(turned([(z - 0.0070, 0.0100), (z - 0.0070, 0.0142), (z + 0.0070, 0.0142), (z + 0.0070, 0.0100)], (0, B, 0), fine, (20, 64)))
        return glue(r)

    def fbarrel(m):
        p = m.v
        h = holes(p, B, 0.0212, -0.8500, 0.0150, 5, 8, 0.0042) * (p[:, 2] < -0.780)
        m.push(-0.0030 * h)
        paint = steel(m, 0x2c2e2c, 223, worn=0.6, rust=0.8, rough=0.45)
        burnt = step(-0.700, -0.800, p[:, 2])
        return paint.lay(0.75 * burnt, 0x12100f, 0.85).lay(0.35 * burnt * step(0.0, 0.4, fbm(p, 60, 4, seed=225)), 0x5b4a3c, 0.7).lay(0.9 * h, 0x030303, 0.9)

    piece(out, 'flame.barrel', barrel, 0.0006, fbarrel, 0.9, buried=0.0016, cage=0.0024)

    def stock(fine):
        return glue([loft(FOREND, fine, (20, 80), (1, 8)), loft([*WRIST, (0.0700, 0.0070, -0.0470, 0.0178, 2.3, 0.95), (0.0820, 0.0040, -0.0500, 0.0165, 2.3, 0.95), (0.0860, -0.0060, -0.0410, 0.0110, 2.3, 0.95)], fine)])

    piece(out, 'flame.stock', stock, 0.0006, lambda m: wood(m, 227, 0x3a2618, worn=0.45), 1.1)

    def fittings(fine):
        # Brass: the wheel of the valve and the case of the gauge, tilted to the eye.
        wheel = turned([(0.0830, 0.0150), (0.0830, 0.0190), (0.0850, 0.0205), (0.0880, 0.0205), (0.0900, 0.0190), (0.0900, 0.0150)], (0, 0, -0.1950), fine, (18, 64), 'y')
        spokes = [slab([(-0.1950 - 0.0165, -0.0022, 1), (-0.1950 + 0.0165, -0.0022, 1), (-0.1950 + 0.0165, 0.0022, 1), (-0.1950 - 0.0165, 0.0022, 1)], 0.0034, 0.0006, fine, off=0.0866, way='y'), slab([(-0.1950 - 0.0022, -0.0165, 1), (-0.1950 + 0.0022, -0.0165, 1), (-0.1950 + 0.0022, 0.0165, 1), (-0.1950 - 0.0022, 0.0165, 1)], 0.0034, 0.0006, fine, off=0.0866, way='y')]
        case = turned([(-0.0090, 0.0001), (-0.0090, 0.0150), (-0.0060, 0.0172), (0.0040, 0.0176), (0.0062, 0.0176), (0.0070, 0.0168), (0.0070, 0.0152), (0.0044, 0.0148), (0.0040, 0.0001)], (0, 0, 0), fine, (24, 88))
        a = np.radians(-28)
        q = case.v.copy()
        case.v = np.stack([q[:, 0], q[:, 1] * np.cos(a) - q[:, 2] * np.sin(a) + 0.0900, q[:, 1] * np.sin(a) + q[:, 2] * np.cos(a) - 0.1200], 1)
        neck = turned([(0.0600, 0.0001), (0.0600, 0.0050), (0.0780, 0.0050), (0.0780, 0.0001)], (0, 0, -0.1230), fine, (12, 36), 'y')
        return glue([wheel, *spokes, case, neck])

    def ffittings(m):
        p = m.v
        paint = brass(m, 229)
        a = np.radians(28)
        y, z = p[:, 1] - 0.0900, p[:, 2] + 0.1200
        u, w = y * np.cos(a) - z * np.sin(a), y * np.sin(a) + z * np.cos(a)
        r, t = np.hypot(p[:, 0], u), np.arctan2(u, p[:, 0])
        face = step(0.0150, 0.0146, r) * step(0.0020, 0.0030, w) * step(0.0060, 0.0050, w)
        paint.lay(face, 0xb9ae90, 0.45)
        tick = (r > 0.0108) * (r < 0.0138) * (np.abs(np.sin(t * 6)) < 0.10 + 0 * r) * (p[:, 1] - 0.09 > -0.006)
        return paint.lay(0.85 * face * tick, 0x14100c, 0.5).lay(0.8 * face * (r > 0.0108) * (r < 0.0128) * (p[:, 0] < -0.004) * (u < 0.003) * (u > -0.007), 0x7e1a10, 0.5)

    piece(out, 'flame.brass', fittings, 0.0004, ffittings, 1.5)

    def needle(fine):
        return slab([(-0.0011, -0.0040), (0.0011, -0.0040), (0.0009, 0.0000), (0.0003, 0.0118), (-0.0003, 0.0118), (-0.0009, 0.0000)], 0.0008, 0.0002, fine, off=0.0, way='z', steps=(1, 3), segs=(1, 2))

    piece(out, 'flame.needle', needle, 0.00018, lambda m: Paint(len(m.v), 0x0c0a09, 0.4), 1.0, smooth=0, buried=0, cage=0.0008)

    def flask(fine):
        return glue([
            turned([(-0.3750, 0.0001), (-0.3750, 0.0300), (-0.3700, 0.0400), (-0.3580, 0.0475), (-0.3400, 0.0488), (-0.2500, 0.0488), (-0.2320, 0.0475), (-0.2210, 0.0400), (-0.2160, 0.0300), (-0.2150, 0.0180), (-0.2060, 0.0170), (-0.1980, 0.0170), (-0.1970, 0.0001)], (*C, 0), fine, (40, 128)),
            *[turned([(z - 0.0030, 0.0470), (z - 0.0030, 0.0500), (z + 0.0030, 0.0500), (z + 0.0030, 0.0470)], (*C, 0), fine, (40, 128)) for z in (-0.3350, -0.2550)],
        ])

    def fflask(m):
        p = m.v
        paint = steel(m, 0x39402f, 231, worn=0.75, rust=0.9, rough=0.5, wide=14)
        # Oil runs down from the neck.
        run = step(0.15, 0.5, fbm(p * [1, 0.2, 1], 70, 3, seed=233)) * step(-0.29, -0.20, p[:, 2])
        return paint.lay(0.7 * run, 0x0d0b08, 0.2)

    piece(out, 'flame.flask', flask, 0.0009, fflask, 0.8, group='flame.flask', cage=0.004)


# --- the horn -------------------------------------------------------------------------------
def horn(out):
    B = 0.0430

    def frame(fine):
        return glue([
            # A box of walnut with a clockwork in it, and brass over the corners.
            slab([(-0.2700, 0.0130, 1), (-0.2700, 0.0720), (-0.2660, 0.0760), (-0.0900, 0.0760), (-0.0700, 0.0640), (-0.0330, 0.0440, 1), (-0.0330, 0.0020, 1), (-0.0700, 0.0100), (-0.1000, 0.0130)], 0.0500, 0.0030, fine, steps=(2, 6)),
        ])

    piece(out, 'horn.frame', frame, 0.0006, lambda m: wood(m, 241, 0x3b2114, worn=0.5, rough=0.36), 1.2)

    def fittings(fine):
        r = [
            guard([(-0.1035, 0.0160), (-0.1065, 0.0060), (-0.1005, -0.0045), (-0.0850, -0.0112), (-0.0660, -0.0112), (-0.0490, -0.0060), (-0.0380, 0.0050)], 0.0027, 0.0115, fine),
            trigger(-0.0670, 0.0140, fine),
            # The plate the wax turns against, and the arm that listens to it.
            turned([(-0.1180, 0.0001), (-0.1180, 0.0080), (-0.0240, 0.0080), (-0.0240, 0.0001)], (0, C[1], -0.2550), fine, (14, 44), 'x'),
            turned([(-0.2620, 0.0001), (-0.2620, 0.0300), (-0.2570, 0.0330), (-0.2520, 0.0300), (-0.2480, 0.0110), (-0.2400, 0.0001)], (*C, 0), fine, (28, 96)),
            hose([(-0.0100, 0.0760, -0.2100), (-0.0200, 0.0900, -0.2200), (-0.0500, 0.0960, -0.2600), (-0.0900, 0.0900, -0.2950), (-0.1080, 0.0800, -0.3050)], 0.0052, fine),
            turned([(0.0700, 0.0001), (0.0700, 0.0130), (0.0720, 0.0150), (0.0860, 0.0150), (0.0880, 0.0130), (0.0880, 0.0001)], (C[0], 0, -0.3080), fine, (20, 72), 'y'),
            # Its winder, on the right.
            turned([(0.0240, 0.0001), (0.0240, 0.0110), (0.0300, 0.0110), (0.0310, 0.0060), (0.0420, 0.0060), (0.0430, 0.0001)], (0, 0.0420, -0.1700), fine, (14, 48), 'x'),
        ]
        for z in (-0.2600, -0.1050):
            r.append(slab([(z - 0.0090, 0.0118, 1), (z - 0.0090, 0.0772, 1), (z + 0.0090, 0.0772, 1), (z + 0.0090, 0.0118, 1)], 0.0522, 0.0022, fine))
        return glue(r)

    def ffittings(m):
        p = m.v
        band_ = (np.abs(p[:, 0]) < 0.027) * (p[:, 1] > 0.008) * (p[:, 1] < 0.079)
        nails = np.zeros(len(p))
        for z in (-0.2600, -0.1050):
            for y in (0.0200, 0.0440, 0.0680):
                nails = np.maximum(nails, bell(np.hypot(p[:, 2] - z, p[:, 1] - y), 0, 0.0016))
        m.push(0.0006 * nails * band_)
        return brass(m, 243)

    piece(out, 'horn.brass', fittings, 0.00055, ffittings, 1.3)

    def bell_(fine):
        z = np.linspace(-0.2650, -0.7900, 26)
        t = (z - z[0]) / (z[-1] - z[0])
        r = 0.0115 + 0.0075 * t + 0.102 * np.maximum(0, (t - 0.28) / 0.72) ** 2.6
        out_ = [(a, b) for a, b in zip(z, r)]
        in_ = [(a, b - 0.0022) for a, b in zip(z, r)][::-1]
        rim = [(-0.7930, r[-1] + 0.0010), (-0.7950, r[-1] - 0.0005), (-0.7930, r[-1] - 0.0026)]
        return turned(out_ + rim + in_, (0, B, 0), fine, (36, 144))

    def fbell(m):
        p = m.v
        a = np.arctan2(p[:, 1] - B, p[:, 0])
        r = np.hypot(p[:, 0], p[:, 1] - B)
        flare = step(-0.42, -0.70, p[:, 2])
        # Eleven leaves of tin, soldered along the seams.
        seam = bell(np.abs(((a / TAU * 11) % 1) - 0.5) * r * TAU / 11, 0, 0.0011) * flare
        m.push(0.0009 * seam)
        paint = steel(m, 0x15161a, 245, worn=0.8, rust=0.55, rough=0.32, wide=18)
        inside = np.einsum('ij,ij->i', m.normals()[:, :2], np.stack([p[:, 0], p[:, 1] - B], 1)) < 0
        return paint.lay(0.92 * inside, 0x6d5426, 0.4).lay(0.95 * step(-0.7895, -0.7920, p[:, 2]), 0x9a7734, 0.3).lay(0.5 * seam, 0x5d5748, 0.4)

    piece(out, 'horn.barrel', bell_, 0.0010, fbell, 0.9, buried=0, cage=0.004)

    def stock(fine):
        return glue([loft(FOREND, fine, (20, 80), (1, 8)), loft([*WRIST, (0.0680, 0.0085, -0.0455, 0.0180, 2.3, 0.9), (0.0900, 0.0130, -0.0450, 0.0185, 2.4, 0.8), (0.1200, 0.0255, -0.0500, 0.0190, 2.5, 0.72), (0.1500, 0.0320, -0.0600, 0.0195, 2.6, 0.72), (0.2900, 0.0160, -0.1080, 0.0205, 3.0, 0.85)], fine)])

    piece(out, 'horn.stock', stock, 0.0007, lambda m: wood(m, 247, 0x3b2114, worn=0.5, rough=0.36), 1.0)

    # The note, on wax. It is good for one time.
    def wax(fine):
        return turned([(-0.3500, 0.0340), (-0.3500, 0.0470), (-0.3485, 0.0484), (-0.2660, 0.0484), (-0.2640, 0.0470), (-0.2640, 0.0340)], (*C, 0), fine, (44, 144))

    def fwax(m):
        p = m.v
        r = np.hypot(p[:, 0] - C[0], p[:, 1] - C[1])
        on = (r > 0.0470) * step(-0.3470, -0.3450, p[:, 2]) * step(-0.2670, -0.2690, p[:, 2])
        g = 0.5 + 0.5 * np.cos(p[:, 2] * TAU / 0.0016)
        m.push(-0.0002 * g * on)
        paint = Paint(len(p), 0x2a160c, 0.34)
        paint.lay(0.5 * step(-0.2, 0.5, fbm(p, 40, 4, seed=249)), 0x4a2a16, 0.4).lay(0.5 * on * g ** 2, 0x120804, 0.3)
        return paint.lay(0.6 * step(0.3, 0.55, fbm(p, 120, 3, seed=251)), 0x6b5a48, 0.7)

    piece(out, 'horn.wax', wax, 0.0008, fwax, 0.8, group='horn.wax', cage=0.003)
