"""Procedural surfaces for baking: weathered wool, leather, steel, skin."""
import bpy
import numpy as np


def srgb(h):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)) + (1.0,)


MUD, DRY = 0x3c2f23, 0x5d4c39
# (colour, darker variation, roughness, weave scale, weave depth, mud)
PALETTE = [
    dict(  # Horizon blue, faded by a winter outdoors.
        cloth=(0x73828f, 0x434f5c, 0.93, 900, 0.10, 1.0), patch=(0x39465e, 0x2c374c, 0.93, 900, 0.1, 0.2), edge=(0x6f7f8d, 0x4a5764, 0.93, 900, 0.1, 0.2), cap=(0x7189a6, 0x566b86, 0.9, 900, 0.1, 0.1),
        trousers=(0x6b7883, 0x46515c, 0.93, 900, 0.10, 1.25), puttee=(0x62696c, 0x3f474d, 0.95, 700, 0.12, 1.3), leather=(0x5d3d26, 0x38241a, 0.52, 60, 0.03, 0.8),
        helmet=(0x55646f, 0x333e46, 0.42, 30, 0.01, 0.7), canvas=(0x8a7a55, 0x574c34, 0.92, 420, 0.2, 0.9), blanket=(0x5c5f54, 0x3a3d37, 0.96, 500, 0.24, 0.5),
        rubber=(0x857750, 0x54492f, 0.62, 260, 0.12, 0.35), canister=(0x3f4b45, 0x272e2b, 0.42, 40, 0.01, 0.35),
        canteen=(0x64788f, 0x4a5b6e, 0.88, 500, 0.14, 0.6), wool=(0x54606c, 0x3b4550, 0.97, 260, 0.3, 0.2)),
    dict(  # Field grey, greener and darker, with stone trousers.
        cloth=(0x5f6450, 0x3a3e31, 0.93, 900, 0.10, 1.0), patch=(0x39453a, 0x2a332b, 0.93, 900, 0.1, 0.2), edge=(0x5b604c, 0x444838, 0.93, 900, 0.1, 0.2), cap=(0x666a57, 0x4b4f40, 0.9, 900, 0.1, 0.1),
        trousers=(0x6b6a60, 0x4a4943, 0.93, 900, 0.10, 1.25), puttee=(0x3b332a, 0x28221c, 0.5, 60, 0.03, 1.4), leather=(0x3b2c20, 0x231a14, 0.48, 60, 0.03, 0.8),
        helmet=(0x4c5344, 0x2e332a, 0.5, 30, 0.01, 0.8), canvas=(0x6f6448, 0x483f2d, 0.92, 420, 0.2, 0.9), blanket=(0x575a50, 0x383a34, 0.96, 500, 0.24, 0.5),
        hide=(0x5b4230, 0x2f2119, 0.9, 240, 0.4, 0.6), rubber=(0x54483a, 0x2e271f, 0.5, 120, 0.06, 0.3), canister=(0x4a5145, 0x2b2f29, 0.4, 40, 0.01, 0.35),
        canteen=(0x5b5c4b, 0x3d3f33, 0.6, 200, 0.05, 0.6), wool=(0x6d6857, 0x4e4a3e, 0.97, 260, 0.3, 0.2)),
]
SHARED = dict(
    glove=(0x5a4030, 0x33231a, 0.6, 200, 0.08, 0.7), boot=(0x3d2c20, 0x1f1611, 0.5, 60, 0.03, 1.15), glass=(0x10181a, 0x0a0f10, 0.07, 60, 0.0, 0.0), ash=(0x8a6b47, 0x5b4329, 0.7, 60, 0.05, 0.5),
    black=(0x1c1a19, 0x100f0f, 0.35, 60, 0.01, 0.25), steel=(0x6f7274, 0x4c4f50, 0.38, 40, 0.01, 0.3), brass=(0x9b8450, 0x64532f, 0.36, 60, 0.0, 0.25),
    hair=(0x3a281b, 0x1f150f, 0.8, 700, 0.5, 0.0), brassard=(0xd8d2c2, 0xa9a08c, 0.92, 900, 0.1, 0.25), redcross=(0xcfc6b0, 0x9d937c, 0.92, 420, 0.16, 0.55),
    skin=(0xc39a80, 0x96705b, 0.62, 300, 0.04, 0.35), face=(0xd3a88c, 0xa97b64, 0.55, 300, 0.03, 0.18), eye=(0xffffff, 0xffffff, 0.12, 60, 0, 0))


def material(kind, side):
    name = f'{kind}-{side}'
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    spec = PALETTE[side].get(kind) or SHARED[kind]
    a, b, rough, weave, depth, mud = spec
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    N, L = t.nodes, t.links
    out = N['Principled BSDF']

    def node(kind_, **kw):
        q = N.new(kind_)
        for k, v in kw.items():
            if k in q.inputs:
                q.inputs[k].default_value = v
            else:
                setattr(q, k, v)
        return q

    pos = node('ShaderNodeNewGeometry')
    big = node('ShaderNodeTexNoise', Scale=9.0, Detail=5.0, Roughness=0.62)
    small = node('ShaderNodeTexNoise', Scale=70.0, Detail=4.0, Roughness=0.7)
    L.new(pos.outputs['Position'], big.inputs['Vector'])
    L.new(pos.outputs['Position'], small.inputs['Vector'])

    def ramp(src, lo, hi):
        r = node('ShaderNodeMapRange')
        r.inputs['From Min'].default_value = lo
        r.inputs['From Max'].default_value = hi
        r.clamp = True
        L.new(src, r.inputs['Value'])
        return r.outputs['Result']

    def mix(fac, x, y):
        q = node('ShaderNodeMix', data_type='RGBA')
        if isinstance(fac, float):
            q.inputs[0].default_value = fac
        else:
            L.new(fac, q.inputs[0])
        for sock, val in ((q.inputs[6], x), (q.inputs[7], y)):
            if isinstance(val, tuple):
                sock.default_value = val
            else:
                L.new(val, sock)
        return q.outputs[2]

    def math(op, x, y=0.0):
        q = node('ShaderNodeMath', operation=op)
        for sock, val in ((q.inputs[0], x), (q.inputs[1], y)):
            if isinstance(val, (int, float)):
                sock.default_value = val
            else:
                L.new(val, sock)
        return q.outputs[0]

    base = mix(ramp(big.outputs['Fac'], 0.32, 0.68), srgb(b), srgb(a))
    # Worn, sun-bleached ridges and grease in the hollows.
    edge = ramp(pos.outputs['Pointiness'], 0.47, 0.56)
    base = mix(math('MULTIPLY', math('SUBTRACT', 1.0, edge), 0.7), base, srgb(b))
    if kind in ('leather', 'canvas', 'helmet', 'black', 'steel', 'glove', 'boot', 'canister', 'hide', 'rubber'):
        light = tuple(min(1, c * 1.9 + 0.02) for c in srgb(a)[:3]) + (1.0,)
        base = mix(math('MULTIPLY', ramp(pos.outputs['Pointiness'], 0.54, 0.64), 0.55), base, light)
    if kind in ('face', 'eye', 'brassard', 'redcross'):
        c = node('ShaderNodeVertexColor', layer_name='paint')
        base = mix(c.outputs['Alpha'], base, c.outputs['Color'])
    # Mud climbs from the boots; splashes thin out above the knee.
    z = node('ShaderNodeSeparateXYZ')
    L.new(pos.outputs['Position'], z.inputs[0])
    low = ramp(z.outputs['Z'], 1.15, 0.02)
    level = math('MULTIPLY', math('POWER', low, 2.6), 0.95 * mud)
    level = math('ADD', level, math('MULTIPLY', math('SUBTRACT', big.outputs['Fac'], 0.5), 0.85))
    level = math('ADD', level, math('MULTIPLY', math('SUBTRACT', small.outputs['Fac'], 0.5), 0.55))
    # Grease and trench dirt settle where the cloth folds in on itself.
    hollow = math('SUBTRACT', 1.0, ramp(pos.outputs['Pointiness'], 0.40, 0.53))
    level = math('ADD', level, math('MULTIPLY', hollow, 0.34))
    # Broad smears from lying against a wet parapet.
    smear = node('ShaderNodeTexNoise', Scale=3.4, Detail=6.0, Roughness=0.68)
    L.new(pos.outputs['Position'], smear.inputs['Vector'])
    level = math('ADD', level, math('MULTIPLY', ramp(smear.outputs['Fac'], 0.52, 0.72), 0.42))
    dirt = ramp(level, 0.22, 0.72)
    dirt = math('MULTIPLY', dirt, min(0.94, 0.45 + 0.4 * mud)) if mud else 0.0
    if mud:
        soil = mix(ramp(small.outputs['Fac'], 0.42, 0.6), srgb(MUD), srgb(DRY))
        base = mix(dirt, base, soil)
    L.new(base, out.inputs['Base Color'])
    r = math('ADD', rough - 0.08, math('MULTIPLY', small.outputs['Fac'], 0.16))
    if mud:
        q = node('ShaderNodeMix')
        L.new(dirt, q.inputs[0])
        L.new(r, q.inputs[2])
        q.inputs[3].default_value = 0.86
        r = q.outputs[0]
    L.new(r, out.inputs['Roughness'])
    out.inputs['Metallic'].default_value = 0.0
    bump = node('ShaderNodeBump', Strength=0.55, Distance=0.004)
    crumple = node('ShaderNodeTexNoise', Scale=38.0 if weave > 200 else 24.0, Detail=5.0, Roughness=0.62)
    L.new(pos.outputs['Position'], crumple.inputs['Vector'])
    amount = 1.0 if weave > 200 else 0.42
    if kind in ('face', 'skin', 'eye'):
        amount = 0.12
    if kind in ('helmet', 'steel', 'black', 'brass', 'canister', 'glass'):
        amount = 0.10
    h = math('MULTIPLY', crumple.outputs['Fac'], amount)
    if depth:
        tex = node('ShaderNodeTexVoronoi', Scale=float(weave) * 0.33)
        L.new(pos.outputs['Position'], tex.inputs['Vector'])
        h = math('ADD', h, math('MULTIPLY', tex.outputs['Distance'], depth * 1.6))
    if mud:
        h = math('ADD', h, math('MULTIPLY', dirt, 0.18))
    L.new(h, bump.inputs['Height'])
    L.new(bump.outputs['Normal'], out.inputs['Normal'])
    return m


def paint(ob, part, side):
    """Per-vertex detail that depends on anatomy: lips, brows, stubble, iris."""
    kind = part['mat']
    if kind not in ('face', 'eye', 'brassard', 'redcross'):
        return
    v, k = part['v'], part.get('marks', {})
    c = np.zeros((len(v), 4))

    def lay(mask, colour):
        mask = np.clip(mask, 0, 1)
        col = np.array(srgb(colour)[:3])
        a = c[:, 3]
        na = mask + a * (1 - mask)
        c[:, :3] = np.where(na[:, None] > 0, (col * mask[:, None] + c[:, :3] * (a * (1 - mask))[:, None]) / np.maximum(na, 1e-6)[:, None], 0)
        c[:, 3] = na

    if kind == 'face':
        x, y, z = v.T
        m, el, er = k['mouth'], k['eye_l'], k['eye_r']
        front = np.clip((k['face'] + 0.075 - y) / 0.03, 0, 1)
        blob = lambda px, pz, sx, sz: np.exp(-(((x - px) / sx) ** 2 + ((z - pz) / sz) ** 2)) * front
        n = np.sin(x * 900) * np.sin(z * 870) * 0.5 + 0.5
        lay((blob(0.036, m[2] + 0.042, 0.02, 0.018) + blob(-0.036, m[2] + 0.042, 0.02, 0.018) + blob(0, m[2] + 0.036, 0.012, 0.016)) * 0.55, 0xb06650)
        jaw = np.clip((m[2] + 0.024 - z) / 0.02, 0, 1) * np.clip((z - m[2] + 0.085) / 0.02, 0, 1) * np.clip((0.02 - y) / 0.05, 0, 1)
        lay(jaw * (0.42 + 0.16 * n), 0x65503f)
        for e in (el, er):
            lay(blob(e[0], e[2] - 0.004, 0.021, 0.012) * 0.55, 0x7a4b3c)
            s = np.sign(e[0])
            bx = (x - e[0]) * s
            line = e[2] + 0.0205 + 0.004 * np.cos(bx * 55) - np.clip(bx, 0, 1) * 0.18
            lay(np.exp(-(((z - line) / 0.0042) ** 2)) * (np.abs(bx - 0.002) < 0.026) * front * 0.92, 0x2e2018)
            lid = np.exp(-(((z - e[2] - 0.0048) / 0.0016) ** 2)) * (np.abs(bx) < 0.016) * front
            lay(lid * 0.75, 0x2a1a14)
        lay(np.exp(-(((x) / 0.021) ** 2 + ((z - m[2]) / 0.0062) ** 2) ** 2) * front * 0.75, 0x9a5348)
        lay(np.exp(-(((x) / 0.023) ** 2 + ((z - m[2] - 0.0004) / 0.0012) ** 2) ** 2) * front * 0.9, 0x3a1b16)
        # Cropped hair at the nape and temples.
        hair = np.clip((y - (k['face'] + 0.108)) / 0.012, 0, 1) * np.clip((z - (el[2] - 0.045 - np.clip(y - 0.02, 0, 1) * 0.35)) / 0.018, 0, 1)
        hair = np.maximum(hair, np.clip((z - el[2] - 0.062) / 0.012, 0, 1))
        ear = np.abs(x) > 0.082
        lay(hair * ~ear * 0.94, 0x33241a)
    elif kind == 'eye':
        for e in (k['eye_l'], k['eye_r']):
            near = np.sign(v[:, 0]) == np.sign(e[0])
            ctr = v[near].mean(0)
            d = v - ctr
            r = np.linalg.norm(d, axis=1)
            a = np.arccos(np.clip(-d[:, 1] / np.maximum(r, 1e-6), -1, 1))
            lay(near * 1.0, 0xb9aa9b)
            lay(near * (a < 0.62), 0x4d5b60)
            lay(near * (a < 0.62) * (a > 0.5), 0x20282b)
            lay(near * (a < 0.27), 0x070606)
    elif kind == 'brassard':
        o, axis, out = k['origin'], k['axis'], k['out'] / np.linalg.norm(k['out'])
        d = v - o
        up = d @ axis
        out = out - axis * (out @ axis)
        out /= np.linalg.norm(out)
        across = d @ np.cross(axis, out)
        facing = (d @ out) > 0.02
        cross = ((np.abs(up) < 0.0105) & (np.abs(across) < 0.031)) | ((np.abs(across) < 0.0105) & (np.abs(up) < 0.031))
        lay((cross & facing) * 0.95, 0x9c2620)
    elif kind == 'redcross':
        d = v - k['origin']
        # The satchel sits turned about 80 degrees, so its face looks along +x.
        cross = ((np.abs(d[:, 1]) < 0.0165) & (np.abs(d[:, 2] - 0.03) < 0.05)) | ((np.abs(d[:, 2] - 0.03) < 0.0165) & (np.abs(d[:, 1]) < 0.05))
        lay((cross & (d[:, 0] > 0.045)) * 0.92, 0x9c2620)
    layer = ob.data.color_attributes.new('paint', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', c.ravel())
