"""Light map and light probes of the cellar.

python light.py <plan.json> <surfaces.json> <work> [samples] [pixels]

Reads <work>/shell.pkl and, if it is there, <work>/things.pkl (furniture that
casts its shade on floor and wall). Writes <work>/light.pkl:
  uv      light map coordinates of every chart
  map     (h, w, 4) open sky, steady lamps, flames, failing lamps; 0..1
  probes  the same four on a grid through the air, and where the light of the
          lamps and of the flames comes from
"""
import json, math, os, pickle, sys, time
import bpy
import numpy as np

plan, surfaces, work = sys.argv[1:4]
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 32
SIZE = int(sys.argv[5]) if len(sys.argv) > 5 else 4096  # across; half of it down
DOWN = SIZE // 2
P = json.load(open(plan))
SURF = json.load(open(surfaces))
SURF['pane'] = dict(albedo=[0.04, 0.04, 0.04])
shell = pickle.load(open(work + '/shell.pkl', 'rb'))
start = time.time()
say = lambda *a: print(f'{time.time() - start:6.1f}', *a, flush=True)
PAD = 2
DARK = 0.034


# --- pack the charts ------------------------------------------------------------
def pack(density):
    boxes = []
    for i, c in enumerate(shell):
        w, h = (max(1, int(math.ceil(x * density * c['res']))) + 1 for x in c['size'])
        turn = h > w
        boxes.append((i, *((h, w) if turn else (w, h)), turn))
    boxes.sort(key=lambda b: (-b[2], -b[1]))
    # Skyline: the lowest place that is wide enough.
    line = [(0, 0, SIZE)]  # x, y, width
    spot = {}
    for i, w, h, turn in boxes:
        w, h = w + 2 * PAD, h + 2 * PAD
        best = None
        for k in range(len(line)):
            x, y, left = line[k][0], 0, w
            if x + w > SIZE:
                break
            j = k
            while left > 0:
                y = max(y, line[j][1])
                left -= line[j][2]
                j += 1
            if y + h <= DOWN and (best is None or y + h < best[0]):
                best = (y + h, x, y, k)
        if best is None:
            return None
        top, x, y, k = best
        new = [(x, top, w)]
        rest = []
        for a, b, c in line:
            if a + c <= x or a >= x + w:
                rest.append((a, b, c))
            else:
                if a < x:
                    rest.append((a, b, x - a))
                if a + c > x + w:
                    rest.append((x + w, b, a + c - x - w))
        line = sorted(rest + new)
        merged = [line[0]]
        for a, b, c in line[1:]:
            if merged[-1][1] == b:
                merged[-1] = (merged[-1][0], b, merged[-1][2] + c)
            else:
                merged.append((a, b, c))
        line = merged
        spot[i] = (x + PAD, y + PAD, turn)
    return spot


lo, hi = 4.0, 60.0
for _ in range(9):
    mid = (lo + hi) / 2
    q = pack(mid)
    if q:
        lo, best = mid, q
    else:
        hi = mid
density = lo
say('texels a metre', round(density, 1))
uvs = []
for i, c in enumerate(shell):
    x, y, turn = best[i]
    q = c['lm'] * density * c['res']
    q = q[:, ::-1] if turn else q
    uvs.append((q + [x + 0.5, y + 0.5]) / [SIZE, DOWN])
if '--pack' in sys.argv:
    pickle.dump(dict(uv=uvs, density=density, map=None, probes=None), open(work + '/light.pkl', 'wb'))
    sys.exit()

# --- the scene -------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'CPU'
cy.use_adaptive_sampling = False
cy.max_bounces = 5
cy.diffuse_bounces = 5
cy.sample_clamp_indirect = 4
scene.render.threads_mode = 'AUTO'
scene.world = bpy.data.worlds.new('w')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0
blend = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def material(name, albedo):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    o = t.nodes.new('ShaderNodeOutputMaterial')
    d = t.nodes.new('ShaderNodeBsdfDiffuse')
    g = float(np.dot(albedo, [0.35, 0.5, 0.15]))
    d.inputs[0].default_value = (g, g, g, 1)
    t.links.new(d.outputs[0], o.inputs[0])
    e = t.nodes.new('ShaderNodeEmission')
    a = t.nodes.new('ShaderNodeAmbientOcclusion')
    a.samples = 4
    a.inputs['Distance'].default_value = 2.4
    t.links.new(a.outputs['AO'], e.inputs['Strength'])
    i = t.nodes.new('ShaderNodeTexImage')
    i.name = 'target'
    return m


def mesh(name, v, f, mats, slot, uv=None):
    me = bpy.data.meshes.new(name)
    v = blend(np.asarray(v, float))
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.ravel())
    f = np.asarray(f, int)
    me.loops.add(f.size)
    me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(len(f)) * 3)
    me.polygons.foreach_set('loop_total', np.full(len(f), 3))
    if uv is not None:
        layer = me.uv_layers.new(name='lm')
        layer.data.foreach_set('uv', uv[f.ravel()].ravel())
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', slot)
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


names = sorted({c['surf'] for c in shell})
mats = [material(n, SURF[n]['albedo']) for n in names]
base = np.cumsum([0] + [len(c['v']) for c in shell])
house = mesh('house', np.concatenate([c['v'] for c in shell]), np.concatenate([c['f'] + b for c, b in zip(shell, base)]), mats, np.concatenate([np.full(len(c['f']), names.index(c['surf'])) for c in shell]), np.concatenate(uvs))
if os.path.exists(work + '/things.pkl'):
    things = pickle.load(open(work + '/things.pkl', 'rb'))
    grey = material('things', (0.12, 0.1, 0.08))
    for kind, spots in P['place'].items():
        # A room without a single pipe.
        if kind not in things['mesh']:
            assert kind.startswith('runs-'), kind
            continue
        parts = [q for q in things['mesh'][kind] if not q.get('thin')]
        if not parts:
            continue
        b = np.cumsum([0] + [len(q['v']) for q in parts])
        first = mesh('t-' + kind, np.concatenate([q['v'] for q in parts]), np.concatenate([q['f'] + k for q, k in zip(parts, b)]), [grey], np.zeros(sum(len(q['f']) for q in parts), int))
        me = first.data
        bpy.data.objects.remove(first)
        from mathutils import Matrix
        for s in spots:
            o = bpy.data.objects.new(kind, me)
            o.matrix_world = Matrix.Translation((s['x'], -s['z'], s.get('y', 0))) @ Matrix.Rotation(math.radians(s['turn']), 4, 'Z') @ Matrix.Scale(s.get('scale', 1), 4)
            scene.collection.objects.link(o)
    say('furniture', len(P['place']))

# --- probes: a very small octahedron at every point of a grid. What each of its
# faces catches says how much light there is and where it comes from.  ---------------
STEP, LEVEL = 0.5, 0.62
B = P['bounds']
gx = np.arange(B['x0'] + 0.1, B['x1'] + 0.05, STEP)
gz = np.arange(B['z0'] + 0.3, B['z1'] + 0.05, STEP)
gy = 0.35 + LEVEL * np.arange(8)
grid = np.stack(np.meshgrid(gy, gz, gx, indexing='ij'), -1).reshape(-1, 3)[:, [2, 0, 1]]
ok = np.zeros(len(grid), bool)
for r in P['rooms'] + [P['shaft']]:
    ok |= (grid[:, 0] > r['x0'] + 0.04) & (grid[:, 0] < r['x1'] - 0.04) & (grid[:, 2] > r['z0'] + 0.04) & (grid[:, 2] < r['z1'] - 0.04) & (grid[:, 1] < r['h'] - 0.1)
for d in P['ways']:
    ok |= (grid[:, 0] > d['x0'] - 0.01) & (grid[:, 0] < d['x1'] + 0.01) & (grid[:, 2] > d['z0'] - 0.01) & (grid[:, 2] < d['z1'] + 0.01) & (grid[:, 1] < d['h'] - 0.05)
for _, x0, x1, z0, z1 in P['pillars']:
    ok &= ~((grid[:, 0] > x0) & (grid[:, 0] < x1) & (grid[:, 2] > z0) & (grid[:, 2] < z1))
for b in P['props']:
    if b.get('w'):
        ok &= ~((abs(grid[:, 0] - b['x']) < b['w'] / 2) & (abs(grid[:, 2] - b['z']) < b['d'] / 2) & (grid[:, 1] < b['h'] * 0.8))
at = grid[ok]
tet = np.array([(1, 0, 0), (0, 1, 0), (0, 0, 1), (-1, 0, 0), (0, -1, 0), (0, 0, -1)]) * 0.006
facing = np.array([(x, y, z) for x in (1, -1) for y in (1, -1) for z in (1, -1)]) / 3 ** 0.5
faces = []
for n in facing:
    a, b, c = (0 if n[0] > 0 else 3), (1 if n[1] > 0 else 4), (2 if n[2] > 0 else 5)
    faces.append((a, b, c) if np.cross(tet[b] - tet[a], tet[c] - tet[a]) @ n > 0 else (a, c, b))
tv = (at[:, None] + tet[None]).reshape(-1, 3)
tf = (np.arange(len(at))[:, None, None] * 6 + np.array(faces)[None]).reshape(-1, 3)
# Black would give nothing back, whatever falls on it.
grey2 = material('probe', (0.8, 0.8, 0.8))
probe = mesh('probe', tv, tf, [grey2], np.zeros(len(tf), int))
probe.data.color_attributes.new('c', 'FLOAT_COLOR', 'CORNER')
probe.visible_shadow = probe.visible_diffuse = probe.visible_glossy = False
say('probes', len(at), 'of', len(grid))


# --- lamps ---------------------------------------------------------------------------
def lamp(x, y, z, power, kind='POINT', radius=0.05, cone=None):
    d = bpy.data.lights.new('l', kind)
    d.energy = power
    d.shadow_soft_size = radius
    if cone:
        d.spot_size, d.spot_blend = cone
    o = bpy.data.objects.new('l', d)
    o.location = (x, -z, y)
    scene.collection.objects.link(o)
    return o


def wipe():
    for o in list(scene.objects):
        if o.type == 'LIGHT':
            bpy.data.objects.remove(o)


image = bpy.data.images.new('bake', SIZE, DOWN, float_buffer=True, alpha=False)
image.colorspace_settings.name = 'Non-Color'
for m in bpy.data.materials:
    n = m.node_tree.nodes.get('target')
    if n:
        n.image = image
        m.node_tree.nodes.active = n


def bake(kind, n, ob):
    cy.samples = n
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    args = dict(type=kind, use_clear=True, margin=3)
    if kind == 'DIFFUSE':
        args['pass_filter'] = {'DIRECT', 'INDIRECT'}
    if ob is probe:
        args['target'] = 'VERTEX_COLORS'
        probe.data.color_attributes.active_color = probe.data.color_attributes['c']
    bpy.ops.object.bake(**args)
    if ob is probe:
        c = np.empty(len(tf) * 3 * 4, np.float32)
        probe.data.color_attributes['c'].data.foreach_get('color', c)
        return c.reshape(len(at), 8, 3, 4)[..., :3].mean((2, 3))
    a = np.empty(SIZE * DOWN * 4, np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(DOWN, SIZE, 4)[..., :3].copy()


def use(emission):
    for m in bpy.data.materials:
        t = m.node_tree
        o = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
        s = next(n for n in t.nodes if n.type == ('EMISSION' if emission else 'BSDF_DIFFUSE'))
        t.links.new(s.outputs[0], o.inputs[0])


position = bake('POSITION', 1, house)
normal = bake('NORMAL', 1, house) * 2 - 1
say('positions')
use(True)
layers, probes = [], []
layers.append(bake('EMIT', max(16, samples), house).mean(-1))
say('open sky')
probes.append(bake('EMIT', max(16, samples), probe))
use(False)
# The moon and what the sky gives, through the glass of the roofs.
moon = P.get('moon')
if moon:
    from mathutils import Vector
    strong = moon[3] if len(moon) > 3 else 1
    lamp(0, 30, 0, math.pi * strong, 'SUN', 0.05)
    s = scene.objects[-1]
    s.data.angle = math.radians(0.6)
    d = Vector((moon[0], -moon[2], moon[1]))
    s.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    for r in P['rooms']:
        for x0, x1, z0, z1, *top in (r.get('sky') or []) + ([r['open']] if r.get('open') else []):
            a = lamp((x0 + x1) / 2, top[0] - 0.2 if top else r['h'] + 1.6, (z0 + z1) / 2, 0.45 * strong * math.pi * (x1 - x0) * (z1 - z0) * (2 if top else 1), 'AREA')
            a.data.shape, a.data.size, a.data.size_y = 'RECTANGLE', x1 - x0, z1 - z0
    # Nothing falls down the shaft.
    q = P['shaft']
    lid = None if P.get('fall') else mesh('lid', [(q['x0'] - 1, 9.02, q['z0'] - 0.5), (q['x1'] + 1, 9.02, q['z0'] - 0.5), (q['x1'] + 1, 9.02, q['z1'] + 1), (q['x0'] - 1, 9.02, q['z1'] + 1)], [(0, 1, 2), (0, 2, 3)], [material('lid', (0.1, 0.1, 0.1))], [0, 0])
    moonlit = [bake('DIFFUSE', samples, house).mean(-1), bake('DIFFUSE', samples, probe)]
    say('moon')
LAMPS = P['lamps']
flames = [(b['x'], (b.get('y') or 0) + (0.2 if b['kind'] == 'lantern' else 0.62), b['z'], 1.0 if b['kind'] == 'lantern' else 2.0) for b in P['props'] if b.get('lit')]
# The fire in the mouth of the kiln.
flames += [(b['x'] + 1.95 * math.sin(math.radians(b['turn'])), 0.75, b['z'] + 1.95 * math.cos(math.radians(b['turn'])), 4.0) for b in P['props'] if b['kind'] == 'kiln']
for what in ('steady', 'flames', 'failing'):
    wipe()
    if what == 'flames':
        for x, y, z, p in flames:
            lamp(x, y, z, 7 * p, radius=0.03)
    else:
        for l in LAMPS:
            if l['state'] == (1 if what == 'steady' else 2):
                # A tin shade: most of it goes down.
                lamp(l['x'], l['y'] - 0.04, l['z'], 240 if l.get('kind') == 'operating' else 95 if l['y'] < 3.3 else 170, 'SPOT', 0.05, (2.75, 0.5))
                lamp(l['x'], l['y'] - 0.02, l['z'], 3.5, radius=0.04)
        if what == 'failing' and P.get('fall'):
            # No lamp fails in the quarry. The place of that light is taken by the
            # morning that comes in once the road is open.
            q = P['shaft']
            a = lamp((q['x0'] + q['x1']) / 2, 3.9, q['z0'] + 9.7, 420, 'AREA')
            a.data.shape, a.data.size, a.data.size_y = 'RECTANGLE', 2.6, 2.4
            a.rotation_euler = (math.radians(76), 0, 0)
            # The sun stands just over the edge of the hill and looks straight down the road.
            from mathutils import Vector
            lamp(0, 30, 0, math.pi * 1.3, 'SUN', 0.05)
            s = scene.objects[-1]
            s.data.angle = math.radians(1.4)
            s.rotation_euler = Vector((0.07, -1, 0.27)).to_track_quat('Z', 'Y').to_euler()
    layers.append(bake('DIFFUSE', samples, house).mean(-1))
    say(what)
    probes.append(bake('DIFFUSE', samples, probe))

# --- clean the grain out of it, never across an edge --------------------------------
cover = np.abs(normal).sum(-1) > 0.5
cover &= np.linalg.norm(normal, axis=-1) < 1.2


def smooth(img, rounds=3, sigma=0.35):
    a = np.log1p(np.maximum(img, 0) * 40).astype(np.float32)
    k1 = np.array([1, 4, 6, 4, 1], np.float32) / 16
    for r in range(rounds):
        s = 2 ** r
        acc = np.zeros_like(a)
        w = np.zeros_like(a)
        reach = 0.09 * s * 1.6
        for i in range(-2, 3):
            for j in range(-2, 3):
                q = np.roll(a, (i * s, j * s), (0, 1))
                d = np.roll(position, (i * s, j * s), (0, 1)) - position
                n = (np.roll(normal, (i * s, j * s), (0, 1)) * normal).sum(-1)
                g = k1[i + 2] * k1[j + 2] * np.exp(-(d * d).sum(-1) / (2 * reach * reach)) * np.clip(n, 0, 1) ** 8 * np.exp(-((q - a) ** 2) / (2 * (sigma / (1 + r * 0.7)) ** 2)) * np.roll(cover, (i * s, j * s), (0, 1))
                acc += q * g
                w += g
        a = np.where(w > 1e-5, acc / np.maximum(w, 1e-6), a)
    return np.expm1(a) / 40


out = []
for i, l in enumerate(layers):
    out.append(smooth(l, 3, 0.22 if i == 0 else 0.4))
say('smoothed')
light = np.stack(out, -1)
raw = np.stack([p.mean(1) for p in probes], -1)
# One scale for wall and air, bright spots roll off.
scale = [1.0] + [float(np.percentile(light[..., i][cover], 99.2)) for i in (1, 2, 3)]
print('scales', scale)


def tone(v, sky):
    v = np.stack([v[..., i] / scale[i] for i in range(4)], -1)
    v[..., 1:] = np.sqrt(np.clip(v[..., 1:], 0, 1.6) / 1.6)
    # The dark of a closed room is hardly anything beside the moon, so the
    # first layer is kept as a fourth root. DARK is also in look.js.
    v[..., 0] = (DARK * np.clip(v[..., 0], 0, 1) ** 2 + np.maximum(sky, 0)) ** 0.25
    return np.clip(v, 0, 1)


def whence(*which):
    """Where the light at each point comes from. Length 1: all of it from one side."""
    e = sum(probes[i] / scale[i] for i in which)
    b = 3 / 8 * e @ facing
    b /= 2 * np.maximum(e.mean(1), 1e-6)[:, None]
    return b / np.maximum(1, np.linalg.norm(b, axis=1))[:, None]


light = tone(light, smooth(moonlit[0], 3, 0.4) if moon else 0)
raw = np.concatenate([tone(raw, moonlit[1].mean(1) if moon else 0), whence(1, 3), whence(2)], 1)
# Points inside things take the light of their neighbours.
full = np.zeros((len(gy), len(gz), len(gx), 10), np.float32)
have = np.zeros(full.shape[:3], bool)
full.reshape(-1, 10)[ok] = raw
have.reshape(-1)[ok] = True
for _ in range(6):
    acc, n = np.zeros_like(full), np.zeros(have.shape, np.float32)
    for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)):
        q = np.roll(have, d, ax)
        acc += np.roll(full, d, ax) * q[..., None]
        n += q
    new = ~have & (n > 0)
    full[new] = acc[new] / n[new][:, None]
    have |= new
pickle.dump(dict(uv=uvs, density=density, map=light.astype(np.float32), cover=cover, position=position, probes=full, origin=(float(gx[0]), float(gy[0]), float(gz[0])), step=(STEP, LEVEL, STEP), scale=scale), open(work + '/light.pkl', 'wb'))
say('done')
