"""From sculpted parts to a thin mesh with one picture: shared by dead.py and hands.py.

A part is a dict: name, m (Mesh), p (Paint), tris, density, keep (vertex weight
that slows the thinning down), group (what throws shade on it), by (other groups
that do), ao (how far shade reaches). `finish` fills in v, f, uv, n, eye.
"""
import pickle, time
from flesh import *

T0 = time.time()
tup = lambda f: [tuple(q) if q[2] != q[3] else tuple(q[:3]) for q in f]


def surface(p, name):
    """The part with what was painted on it, to look at or to bake from."""
    m = p['m']
    ob = kit.make(name, m.v, tup(m.f))
    paint = p['p']
    for n, a in (('col', np.concatenate([np.clip(paint.c, 0, 1), np.ones((len(m.v), 1))], 1)), ('mat', np.stack([np.clip(paint.r, 0.03, 1), paint.a, np.zeros(len(m.v)), np.ones(len(m.v))], 1))):
        ob.data.color_attributes.new(n, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', a.ravel())
    return ob


def preview(parts, shots, path, light=62, size=(480, 640)):
    """shots: (eye, at, lens, energy). Pictures <path>-<n>.png."""
    for p in parts:
        ob = surface(p, p['name'])
        mt = bpy.data.materials.new(p['name'])
        mt.use_nodes = True
        N, L = mt.node_tree.nodes, mt.node_tree.links
        bs = N['Principled BSDF']
        a, c = N.new('ShaderNodeVertexColor'), N.new('ShaderNodeVertexColor')
        a.layer_name, c.layer_name = 'col', 'mat'
        s = N.new('ShaderNodeSeparateColor')
        L.new(c.outputs['Color'], s.inputs[0])
        L.new(a.outputs['Color'], bs.inputs['Base Color'])
        L.new(s.outputs[0], bs.inputs['Roughness'])
        L.new(s.outputs[1], bs.inputs['Alpha'])
        ob.data.materials.append(mt)
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.012
    l = bpy.data.lights.new('s', 'SPOT')
    l.spot_size, l.shadow_soft_size = 1.4, 0.03
    for n, (eye_, at, lens, energy) in enumerate(shots):
        o = bpy.data.objects.new('s', l)
        bpy.context.scene.collection.objects.link(o)
        o.location = (eye_[0] - 0.2, eye_[1], eye_[2] + 0.1)
        o.rotation_euler = (Vector(at) - o.location).to_track_quat('-Z', 'Y').to_euler()
        l.energy = energy
        kit.shot(f'{path}-{n}.png', eye_, at, lens, size, 8)
        bpy.data.objects.remove(o)


def edit(*ops):
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    for op, kw in ops:
        bpy.ops.uv.select_all(action='SELECT')
        op(**kw)
    bpy.ops.object.mode_set(mode='OBJECT')


def finish(parts, size, path, weigh=None, fine=None, cage=0.02, reach=0.05, margin=8, ao=0.16):
    """Thin out, unwrap, bake. `weigh(part, v, at)` may set more per vertex;
    `fine(part)` gives vertices that deserve more of the sheet."""
    lows = []
    for p in parts:
        m = p['m']
        if p.get('low'):
            # Built light from the start.
            p['v'], p['f'] = np.asarray(p['low'][0], float), np.asarray(p['low'][1])
            lows.append(kit.make(p['name'], p['v'], [tuple(q) for q in p['f']]))
            p['eye'] = np.zeros(len(p['v']))
            continue
        ob = kit.make('low-' + p['name'], m.v, tup(m.f))
        ob.modifiers.new('t', 'TRIANGULATE')
        count = sum(len(q) - 2 for q in tup(m.f))
        d = ob.modifiers.new('d', 'DECIMATE')
        d.ratio = min(1, p['tris'] / count)
        d.use_collapse_triangulate = True
        if p.get('keep') is not None:
            g = ob.vertex_groups.new(name='k')
            for w in range(11):
                some = np.nonzero(np.round(p['keep'] * 10) == w)[0]
                if len(some):
                    g.add([int(i) for i in some], w / 10, 'REPLACE')
            d.vertex_group, d.vertex_group_factor, d.invert_vertex_group = 'k', 3.0, True
        v, f = kit.data(ob)
        bpy.data.objects.remove(ob)
        f = [q for q in f if len(q) == 3]
        lows.append(kit.make(p['name'], v, f))
        near = tree_of(m.v)
        p['v'], p['f'] = v, np.array(f)
        at = [near.find(Vector(q))[1] for q in v]
        p['eye'] = m.a['eye'][at] if 'eye' in m.a else np.zeros(len(v))
        if weigh:
            weigh(p, v, at, near)
    print('thin', sum(len(p['f']) for p in parts), {p['name']: len(p['f']) for p in parts}, round(time.time() - T0, 1), flush=True)

    # --- unwrap
    for ob in bpy.data.objects:
        ob.select_set(False)
    for lo in lows:
        lo.data.uv_layers.new(name='uv')
        lo.select_set(True)
    bpy.context.view_layer.objects.active = lows[0]
    edit((bpy.ops.uv.smart_project, dict(angle_limit=1.2, island_margin=0.0, area_weight=0.4, scale_to_bounds=False)), (bpy.ops.uv.average_islands_scale, {}))
    for lo, p in zip(lows, parts):
        a = np.empty(len(lo.data.uv_layers[0].data) * 2)
        lo.data.uv_layers[0].data.foreach_get('uv', a)
        a = a.reshape(-1, 3, 2) * p['density']
        more = fine(p) if fine else None
        if more is not None:
            root = list(range(len(a)))

            def find(i):
                while root[i] != i:
                    root[i] = root[root[i]]
                    i = root[i]
                return i

            edges = {}
            for i, (c, u) in enumerate(zip(p['f'], np.round(a * 8192).astype(int))):
                for x, y in ((0, 1), (1, 2), (2, 0)):
                    k = tuple(sorted([(c[x], *u[x]), (c[y], *u[y])]))
                    if k in edges:
                        root[find(i)] = find(edges[k])
                    else:
                        edges[k] = i
            label = np.array([find(i) for i in range(len(a))])
            for q in np.unique(label):
                m_ = label == q
                a[m_] = a[m_] * (1 + 0.75 * more[p['f'][m_]].mean())
        lo.data.uv_layers[0].data.foreach_set('uv', a.ravel())
    edit((bpy.ops.uv.pack_islands, dict(margin=0.003, rotate=True)))
    print('unwrapped', round(time.time() - T0, 1), flush=True)

    # --- bake
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = False
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = ao
    target = bpy.data.materials.new('target')
    target.use_nodes = True
    slot = target.node_tree.nodes.new('ShaderNodeTexImage')
    target.node_tree.nodes.active = slot
    show = {}
    for n in ('col', 'mat'):
        mt = show[n] = bpy.data.materials.new(n)
        mt.use_nodes = True
        N, L = mt.node_tree.nodes, mt.node_tree.links
        e, a = N.new('ShaderNodeEmission'), N.new('ShaderNodeVertexColor')
        a.layer_name = n
        L.new(a.outputs['Color'], e.inputs['Color'])
        L.new(e.outputs[0], N['Material Output'].inputs['Surface'])
    highs = []
    for lo, p in zip(lows, parts):
        lo.data.materials.append(target)
        lo.hide_render = True
        hi = surface(p, 'high-' + p['name'])
        hi.data.materials.append(show['col'])
        highs.append(hi)

    def bake(what, samples, paint=None, **kw):
        img = bpy.data.images.new(what + str(paint), size, size, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        slot.image = img
        scene.cycles.samples = samples
        for i, (lo, hi, p) in enumerate(zip(lows, highs, parts)):
            for ob in bpy.data.objects:
                ob.select_set(False)
            for h, q in zip(highs, parts):
                h.hide_render = h is not hi and (what != 'AO' or q.get('group') not in (p.get('group'), *p.get('by', ())))
            if paint:
                hi.data.materials[0] = show[paint]
            world.light_settings.distance = p.get('ao', ao)
            lo.hide_render = False
            hi.select_set(True)
            lo.select_set(True)
            bpy.context.view_layer.objects.active = lo
            bpy.ops.object.bake(type=what, use_selected_to_active=True, cage_extrusion=p.get('cage', cage), max_ray_distance=reach, margin=margin, use_clear=i == 0, **kw)
            lo.hide_render = True
        a = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(a)
        print(what, paint, round(time.time() - T0, 1), flush=True)
        return a.reshape(size, size, 4)[::-1]

    from PIL import Image, ImageFilter
    normal = bake('NORMAL', 3, normal_space='TANGENT')
    colour = bake('EMIT', 3, 'col')
    mat = bake('EMIT', 3, 'mat')
    ao_ = bake('AO', 12)
    shade = np.asarray(Image.fromarray((np.clip(ao_[..., 0], 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)), np.float32)[..., None] / 255
    lin = np.clip(colour[..., :3], 0, 1) * (0.18 + 0.82 * shade ** 1.2)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-9) ** (1 / 2.4) - 0.055)
    empty = (mat[..., 3] < 0.5) | (mat[..., 0] < 0.01)
    bad = empty | (normal[..., :2].sum(-1) < 0.02)
    nr = np.concatenate([np.where(bad[..., None], 0.5, normal[..., :2]), np.where(empty, 0.8, mat[..., 0])[..., None]], -1)
    srgb[empty] = srgb[~empty].mean(0)
    alpha = np.where(empty, 1, mat[..., 1])
    u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(np.concatenate([u8(srgb), u8(alpha)[..., None]], -1)).save(f'{path}-colour.png')
    Image.fromarray(u8(nr)).save(f'{path}-normal.png')
    for lo, p in zip(lows, parts):
        uv = np.empty(len(lo.data.uv_layers[0].data) * 2)
        lo.data.uv_layers[0].data.foreach_get('uv', uv)
        p['uv'] = uv.reshape(-1, 3, 2)
        p['n'] = kit.normals(p['v'], [tuple(q) for q in p['f']])
    print('done', round(time.time() - T0, 1), flush=True)
