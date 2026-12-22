"""Low-poly mesh, UV atlas and baked textures for one side.

    python bake.py <work> <side> [size]

Writes <work>/side<n>.npz (geometry) and colour/normal images. Normal map:
RG = tangent-space XY, B = roughness. Colour carries baked occlusion.
"""
import sys, os, pickle, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy, kit, materials, human
from mathutils import Vector
from mathutils.kdtree import KDTree

work, side = sys.argv[1], int(sys.argv[2])
size = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
pkl = pickle.load(open(f'{work}/soldier{side}.pkl', 'rb'))
parts = pkl['parts']
t0 = time.time()
kit.clear()
scene = bpy.context.scene
highs, lows = [], []


def decimate(p, tris):
    ob = kit.make('low-' + p['name'], p['v'], p['f'])
    m = ob.modifiers.new('t', 'TRIANGULATE')
    count = sum(len(f) - 2 for f in p['f'])
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = min(1, tris / count)
    d.use_collapse_triangulate = True
    v, f = kit.data(ob)
    bpy.data.objects.remove(ob)
    return v, f


def carry(p, v):
    """Skin weights from the dense surface, four strongest bones each."""
    t = KDTree(len(p['v']))
    for i, q in enumerate(p['v']):
        t.insert(Vector(q), i)
    t.balance()
    w = np.zeros((len(v), len(human.BONES)))
    for i, q in enumerate(v):
        for co, j, d in t.find_n(Vector(q), 5):
            w[i] += p['w'][j] / (d + 0.002)
    return w


for p in parts:
    v, f = decimate(p, p['tris'])
    lo = kit.make(p['name'], v, f)
    lows.append(lo)
    p['low'] = (v, f, carry(p, v))
    hi = kit.make('high-' + p['name'], p['v'], p['f'])
    hi.data.materials.append(materials.material(p['tint'] or p['mat'], side))
    materials.paint(hi, p, side)
    highs.append(hi)
print('decimated', sum(len(p['low'][1]) for p in parts), round(time.time() - t0, 1), flush=True)

# One atlas for the whole man. Faces and hands get more texels.
for ob in bpy.data.objects:
    ob.select_set(False)
for ob, p in zip(lows, parts):
    ob.data.uv_layers.new(name='uv')
    ob.select_set(True)
bpy.context.view_layer.objects.active = lows[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0, area_weight=0.3, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')
for ob, p in zip(lows, parts):
    uv = ob.data.uv_layers[0].data
    a = np.empty(len(uv) * 2)
    uv.foreach_get('uv', a)
    a = a.reshape(-1, 2) * p['density']
    uv.foreach_set('uv', a.ravel())
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(margin=0.0025, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')
print('packed', round(time.time() - t0, 1), flush=True)

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.use_denoising = False
w = bpy.data.worlds.new('w')
scene.world = w
target = bpy.data.materials.new('target')
target.use_nodes = True
slot = target.node_tree.nodes.new('ShaderNodeTexImage')
target.node_tree.nodes.active = slot
for lo in lows:
    lo.data.materials.append(target)
    lo.hide_render = True


FLAT = [p['name'] for p in parts if p['name'].startswith('sling') or p['name'] in ('yoke', 'ties', 'chinstrap', 'belt', 'buckle', 'liner', 'eyes', 'buttons', 'epaulettes', 'moustache', 'bands', 'buckles')]
print('parts', [(p['name'], p['tris']) for p in parts], 'flat', FLAT)


def bake(kind, samples, colour=True, **kw):
    img = bpy.data.images.new(kind, size, size, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    slot.image = img
    scene.cycles.samples = samples
    first = True
    for lo, hi, p in zip(lows, highs, parts):
        for ob in bpy.data.objects:
            ob.select_set(False)
        # Props that can be taken off must not leave their shadow on the coat.
        if kind == 'AO':
            for h, q in zip(highs, parts):
                h.hide_render = not (h is hi or q['flag'] in (0, p['flag'], 7) or (p['flag'] and q['flag'] == 0)) or (q['flag'] == 7 and p['flag'] == 8)
        else:
            for h in highs:
                h.hide_render = h is not hi
        lo.hide_render = False
        hi.select_set(True)
        lo.select_set(True)
        bpy.context.view_layer.objects.active = lo
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.014, max_ray_distance=0.045, margin=max(6, size // 170), use_clear=first, **kw)
        lo.hide_render = True
        first = False
        if kind in ('NORMAL', 'ROUGHNESS') and p['name'] in FLAT:
            # Ribbons are thinner than a texel: their edges only add sparkle.
            b = np.empty(size * size * 4, np.float32)
            img.pixels.foreach_get(b)
            b = b.reshape(-1, 4)
            if kind == 'NORMAL':
                b[:] = keep
            else:
                fresh = np.any(b != keep, axis=1)
                b[fresh, :3] = 0.86
                keep = b.copy()
            img.pixels.foreach_set(b.ravel())
        elif kind in ('NORMAL', 'ROUGHNESS'):
            keep = np.empty(size * size * 4, np.float32)
            img.pixels.foreach_get(keep)
            keep = keep.reshape(-1, 4)
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    print(kind, round(time.time() - t0, 1), flush=True)
    return a.reshape(size, size, 4)[::-1]


normal = bake('NORMAL', 4, normal_space='TANGENT')
rough = bake('ROUGHNESS', 2)
albedo = bake('DIFFUSE', 4, pass_filter={'COLOR'})
ao = bake('AO', 16)
from PIL import Image, ImageFilter

shade = np.clip(ao[..., :1], 0, 1)
shade = np.asarray(Image.fromarray((shade[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), np.float32)[..., None] / 255
lin = np.clip(albedo[..., :3], 0, 1) * (0.12 + 0.88 * shade ** 1.3)
rgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{work}/side{side}-colour.png')
empty = normal[..., 3:] < 0.5
nr = np.concatenate([np.where(empty | (normal[..., :1] + normal[..., 1:2] < 0.02), 0.5, normal[..., :2]), rough[..., :1]], -1)
Image.fromarray((np.clip(nr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{work}/side{side}-normal.png')

out = dict(joints=pkl['joints'], parts=[])
for lo, p in zip(lows, parts):
    v, f, w = p['low']
    uv = np.empty(len(lo.data.uv_layers[0].data) * 2)
    lo.data.uv_layers[0].data.foreach_get('uv', uv)
    loops = np.empty(len(lo.data.loops), int)
    lo.data.loops.foreach_get('vertex_index', loops)
    out['parts'].append(dict(name=p['name'], v=v, corner=loops, uv=uv.reshape(-1, 2), w=w, n=kit.normals(v, f), flag=p['flag'], far=p['far'], tris=p['tris']))
pickle.dump(out, open(f'{work}/side{side}-low.pkl', 'wb'))
print('done', round(time.time() - t0, 1), flush=True)
