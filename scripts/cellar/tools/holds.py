"""python holds.py <arm.npz> <out.jpg> pose,pose: a row of four sides for every grip, with what it holds."""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from grips import *
from PIL import Image, ImageDraw

cache, out, names = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
kit.clear()
G = Grips(cache)
W = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
HOME = dict(bolt='berthier', shell='trenchgun', clip='berthier', drum='mp18', mag='chauchat', pan='lewis')
PUT = dict(shell=(0, 0.0125, -0.165), clip=(0, 0.118, -0.133))
sc = bpy.context.scene
got = {n: G.pose(n) for n in names}
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)


def paint(name, colour, rough, metal=0):
    k = bpy.data.materials.new(name)
    k.use_nodes = True
    b = k.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = (*colour, 1), rough, metal
    return k


skin, steel, wood = paint('skin', (0.46, 0.27, 0.19), 0.5), paint('steel', (0.05, 0.055, 0.06), 0.35, 0.4), paint('wood', (0.10, 0.045, 0.02), 0.45)
rows = []
for n, (m, ends, bones, R, at) in got.items():
    what = n.split('.')[1]
    gun = HOME.get(what, what)
    things = dict(frame=pistol.frame(0), stock=pistol.grip(0)) if gun == 'revolver' else longarms.rough(gun)
    if what in PUT:
        things = {what: things[what].moved(0, 0)}
        things[what].v = things[what].v + np.array(PUT[what])
    else:
        things = {k: v for k, v in things.items() if k not in PUT}
    obs = []
    for k, q in things.items():
        ob = kit.make(k, W(q.v), [tuple(a) if a[2] != a[3] else tuple(a[:3]) for a in q.f.tolist()])
        ob.data.materials.append(wood if k in ('stock', 'pump') else steel)
        obs.append(ob)
    ob = kit.make(n, W(m.v), [tuple(q) for q in m.f.tolist()])
    ob.data.materials.append(skin)
    rows.append((n, obs + [ob], Vector(W(np.asarray(at)[None])[0])))
for e, s, q in ((9, 0.4, (-0.8, 0.2, 0.7)), (4, 0.6, (0.7, -0.3, 0.5)), (3, 0.6, (0, 0.9, 0.4)), (2, 0.6, (0, 0, -0.8))):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy, l.size = e, s
    o = bpy.data.objects.new('l', l)
    o.location, o.rotation_euler = q, (Vector((0, 0.2, 0)) - Vector(q)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o)
wd = bpy.data.worlds.new('w')
sc.world, wd.use_nodes = wd, True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.30, 0.33, 0.32, 1)
sc.render.engine, sc.cycles.samples, sc.cycles.use_denoising, sc.view_settings.view_transform = 'CYCLES', 8, False, 'Standard'
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
cam.data.clip_start, cam.data.angle = 0.01, 0.62
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.resolution_x, sc.render.resolution_y = 460, 380
sheet = Image.new('RGB', (1840, 380 * len(rows)))
for j, (n, obs, c) in enumerate(rows):
    for _, others, _ in rows:
        for o in others:
            o.hide_render = o not in obs
    s = -1 if n.startswith('left') else 1
    # outer side, inner side, from above and behind (as the player), from below in front
    for i, d in enumerate(((s * 0.30, -0.10, 0.06), (-s * 0.27, -0.06, 0.12), (0.02, -0.20, 0.25), (s * 0.05, 0.20, -0.24))):
        cam.matrix_world = Matrix.LocRotScale(c + Vector(d), (-Vector(d)).to_track_quat('-Z', 'Y'), None)
        sc.render.filepath = f'{out}.{j}.{i}.png'
        bpy.ops.render.render(write_still=True)
        sheet.paste(Image.open(sc.render.filepath).convert('RGB'), (460 * i, 380 * j))
        os.remove(sc.render.filepath)
    ImageDraw.Draw(sheet).text((8, 380 * j + 6), n, fill='white')
sheet.save(out, quality=88)
print('looked')
