"""python preview.py <work> <side> <out prefix> [hidden flag bits, comma separated]"""
import sys, os, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, kit, materials
work, side, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
hide = set(map(int, sys.argv[4].split(','))) if len(sys.argv) > 4 else {8, 5, 9, 4, 6}
kit.clear()
kit.light_rig()
for p in pickle.load(open(f'{work}/soldier{side}.pkl', 'rb'))['parts']:
    if p['flag'] in hide:
        continue
    ob = kit.make(p['name'], p['v'], p['f'])
    ob.data.materials.append(materials.material(p['tint'] or p['mat'], side))
    materials.paint(ob, p, side)
kit.shot(out + '-front.png', (1.1, -3.3, 1.35), (0, 0, 0.9), 62, (560, 800), 24)
kit.shot(out + '-back.png', (-1.3, 3.2, 1.5), (0, 0, 0.9), 62, (560, 800), 24)
kit.shot(out + '-face.png', (0.42, -1.25, 1.62), (0, -0.02, 1.5), 75, (560, 800), 32)
