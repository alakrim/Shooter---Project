"""Pack both armies for the game: python export.py <work> <out dir>

soldier<n>.bin: [u32 header length][JSON header][vertex and index blocks].
24 bytes a vertex: i16 xyz + u16 part, i8 normal, u16 uv, u8 bones, u8 weights.
Game space: Y up, facing -Z, +X is the soldier's right.
"""
import sys, os, json, pickle, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy, human, kit
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFilter

work, out = sys.argv[1], sys.argv[2]
# A stocky 1.70 m infantryman under heavy cloth: broad for his height, so he
# holds his ground on a small screen.
SCALE = np.array([1.11, 1.11, 0.955])
os.makedirs(out, exist_ok=True)


def game(p):
    p = np.asarray(p, float) * SCALE
    return np.stack([-p[..., 0], p[..., 2], p[..., 1]], -1)


def islands(p):
    """Label each triangle with the patch of the atlas it was unwrapped into."""
    corner, uv = p['corner'].reshape(-1, 3), np.round(p['uv'].reshape(-1, 3, 2) * 4096).astype(int)
    root = list(range(len(corner)))

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i

    edges = {}
    for f, (c, u) in enumerate(zip(corner, uv)):
        for a, b in ((0, 1), (1, 2), (2, 0)):
            k = tuple(sorted([(c[a], *u[a]), (c[b], *u[b])]))
            if k in edges:
                root[find(f)] = find(edges[k])
            else:
                edges[k] = f
    return np.array([find(i) for i in range(len(corner))])


def flood(image, empty):
    """Fill texels no bake ray reached from the nearest cloth beside them."""
    image, empty = image.astype(np.float32), empty.copy()
    for _ in range(48):
        total, count = np.zeros_like(image), np.zeros(empty.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            near = ~np.roll(empty, (dy, dx), (0, 1))
            total += np.roll(image, (dy, dx), (0, 1)) * near[..., None]
            count += near
        fill = empty & (count > 0)
        image[fill] = total[fill] / count[fill][:, None]
        empty &= ~fill
    image[empty] = image[~empty].mean(0)
    return image


def patch(p, size):
    """Texels that belong to one part, with a little bleed."""
    im = Image.new('L', (size, size))
    draw = ImageDraw.Draw(im)
    for t in p['uv'].reshape(-1, 3, 2):
        draw.polygon([(u * size, (1 - v) * size) for u, v in t], fill=255, outline=255)
    return np.asarray(im.filter(ImageFilter.MaxFilter(5))) > 0


def relax(p, joints):
    """Spread the pull of the arm across the cloth under it.

    Weights come from the nearest skin, which flips from ribs to arm within
    one vertex at the armpit. Even them out along the weave."""
    v, w = p['v'], p['w'] / p['w'].sum(1, keepdims=True)
    corner = p['corner'].reshape(-1, 3)
    # Weld by position first: seams split vertices that move together.
    _, first, weld = np.unique(np.round(v, 4), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    n = len(first)
    near = np.zeros((n, n), bool)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        near[weld[corner[:, a]], weld[corner[:, b]]] = near[weld[corner[:, b]], weld[corner[:, a]]] = True
    count = np.maximum(near.sum(1, keepdims=True), 1)
    q, at = w[first], v[first]
    zone = np.zeros(n)
    for side in 'LR':
        pit = np.array(joints['arm' + side]) - [0, 0, 0.12]
        zone = np.maximum(zone, np.clip((0.24 - np.linalg.norm(at - pit, axis=1)) / 0.07, 0, 1))
    for _ in range(14):
        q += (near @ q / count - q) * (0.7 * zone)[:, None]
    return q[weld]


def reduce(p, tris):
    corner = p['corner'].reshape(-1, 3)
    if tris >= len(corner):
        n = kit.normals(p['v'], [tuple(t) for t in corner])
        c = p['corner']
        return p['v'][c], n[c], p['uv'], p['w'][c]
    ob = kit.make(p['name'], p['v'], corner)
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = tris / len(corner)
    d.use_collapse_triangulate = True
    v, f = kit.data(ob)
    bpy.data.objects.remove(ob)
    f = np.array([t for t in f if len(t) == 3])
    vn = kit.normals(v, [tuple(t) for t in f])
    # Collapsing an edge drags coordinates across the seams of the atlas.
    # Fetch them again: each triangle stays inside one patch.
    label = islands(p)
    src, uv = p['v'], p['uv'].reshape(-1, 3, 2)
    whole = BVHTree.FromPolygons([tuple(q) for q in src], [tuple(t) for t in corner])
    patch = {}
    out = np.zeros((len(f), 3, 2))
    for i, t in enumerate(f):
        m = v[t].mean(0)
        votes = [label[whole.find_nearest(Vector(q))[2]] for q in (m, *(v[t] * 0.4 + m * 0.6))]
        k = max(set(votes), key=votes.count)
        if k not in patch:
            faces = np.nonzero(label == k)[0]
            patch[k] = (faces, BVHTree.FromPolygons([tuple(q) for q in src], [tuple(corner[g]) for g in faces]))
        faces, tree = patch[k]
        for c in range(3):
            at, _, g, _ = tree.find_nearest(Vector(v[t[c]]))
            g = faces[g]
            a, b, e = src[corner[g]]
            q = np.array(at)
            m2 = np.array([[(b - a) @ (b - a), (b - a) @ (e - a)], [(b - a) @ (e - a), (e - a) @ (e - a)]])
            try:
                r = np.linalg.solve(m2, [(q - a) @ (b - a), (q - a) @ (e - a)])
            except np.linalg.LinAlgError:
                r = np.array([0.3, 0.3])
            out[i, c] = uv[g][0] * (1 - r.sum()) + uv[g][1] * r[0] + uv[g][2] * r[1]
    near = np.array([np.argmin(((src - q) ** 2).sum(1)) for q in v])
    return v[f].reshape(-1, 3), vn[f].reshape(-1, 3), out.reshape(-1, 2), p['w'][near][f.ravel()]


for side in (0, 1):
    src = pickle.load(open(f'{work}/side{side}-low.pkl', 'rb'))
    kit.clear()
    header = dict(bones=[b[0] for b in human.BONES], parents=[None if b[1] is None else human.INDEX[b[1]] for b in human.BONES], joints={k: [round(float(c), 4) for c in game(j)] for k, j in src['joints'].items()}, lods=[])
    blocks, offset = [], 0
    # What lies outermost is drawn first, so the cloth under it is never shaded.
    outer = ['pack', 'roll', 'mess', 'spade', 'haversack', 'helmet', 'cap', 'mask', 'canister', 'pouches', 'collar', 'scarf', 'coat', 'cuffs']
    src['parts'].sort(key=lambda p: outer.index(p['name']) if p['name'] in outer else len(outer) + (p['name'] == 'trousers'))
    for p in src['parts']:
        if p['name'] == 'trousers' and side == 0:
            # Slimmer where the greatcoat hides them, or a raised knee cuts
            # through the cloth. Full again at the knee, where they show.
            for s in 'LR':
                hip, knee = np.array(src['joints']['thigh' + s]), np.array(src['joints']['calf' + s])
                m = (p['v'][:, 0] > 0) == (hip[0] > 0)
                t = np.clip((hip[2] - p['v'][m, 2]) / (hip[2] - knee[2]), 0, 1)
                axis = hip + (knee - hip) * t[:, None]
                k = 1 - 0.24 * np.clip((0.62 - t) / 0.3, 0, 1)
                p['v'][m, :2] = axis[:, :2] + (p['v'][m, :2] - axis[:, :2]) * k[:, None]
        if p['name'] in ('coat', 'yoke', 'epaulettes', 'flaps'):
            p['w'] = relax(p, src['joints'])
    for lod in range(3):
        rows, indices = [], []
        base = 0
        for p in src['parts']:
            full = len(p['corner']) // 3
            tris = [full, max(full * 0.30, p['far'] * 1.6) if p['far'] else full * 0.22, p['far']][lod]
            if lod == 1 and not p['far'] and p['name'] in ('eyes', 'liner', 'buttons', 'chinstrap', 'buckle', 'epaulettes', 'buckles', 'flaps', 'bands'):
                tris = 0
            if tris < 8:
                continue
            v, n, uv, w = reduce(p, int(tris))
            v, n = game(v), np.stack([-n[:, 0], n[:, 2], n[:, 1]] , -1) / [SCALE[0], SCALE[2], SCALE[1]]
            top = np.argsort(-w, 1)[:, :4]
            tw = np.take_along_axis(w, top, 1)
            tw = tw / tw.sum(1, keepdims=True)
            q = np.round(tw * 255).astype(int)
            q[:, 0] += 255 - q.sum(1)
            row = np.zeros(len(v), dtype=[('p', '<i2', 3), ('part', '<u2'), ('n', 'i1', 4), ('uv', '<u2', 2), ('b', 'u1', 4), ('w', 'u1', 4)])
            row['p'] = np.round(np.clip(v / 2, -1, 1) * 32767)
            row['part'] = p['flag']
            row['n'][:, :3] = np.round(n / np.linalg.norm(n, axis=1, keepdims=True) * 127)
            row['uv'] = np.round(np.clip(uv * [1, -1] + [0, 1], 0, 1) * 65535)
            row['b'], row['w'] = top, q
            uniq, inv = np.unique(row, return_inverse=True)
            tri = inv.reshape(-1, 3)
            tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
            rows.append(uniq)
            indices.append(tri + base)
            base += len(uniq)
        vb, ib = np.concatenate(rows).tobytes(), np.concatenate(indices).astype('<u2').tobytes()
        assert base < 65536
        ib += b'\0' * (-len(ib) % 4)
        header['lods'].append(dict(vertices=base, indices=sum(i.size for i in indices), at=offset, index=offset + len(vb)))
        blocks += [vb, ib]
        offset += len(vb) + len(ib)
        print(side, 'lod', lod, 'verts', base, 'tris', sum(len(i) for i in indices))
    h = json.dumps(header, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    open(f'{out}/soldier{side}.bin', 'wb').write(struct.pack('<I', len(h)) + h + b''.join(blocks))

    c = np.asarray(Image.open(f'{work}/side{side}-colour.png').convert('RGB'))
    nr = np.asarray(Image.open(f'{work}/side{side}-normal.png').convert('RGB'))
    empty = (c.max(-1) < 3) | (nr[..., 2] < 3)
    c = flood(c, empty) / 255
    # Webbing lies so close to the cloth that the bake finds no light there.
    # Bring it back to worn leather, and dull the new metal of the goggles.
    for p in src['parts']:
        if p['name'] == 'cap':
            c[patch(p, len(c))] *= 0.5 if side == 0 else 0.8
        want = {'yoke': 0.21, 'ties': 0.21, 'bands': 0.19, 'chinstrap': 0.19, 'belt': 0.23, 'rims': 0.34}.get(p['name'], 0.18 if p['name'].startswith('sling') else None)
        if want:
            m = patch(p, len(c))
            now = np.percentile(c[m] @ [0.3, 0.55, 0.15], 70)
            c[m] *= want / max(now, 0.01) if p['name'] == 'rims' else 1
            if p['name'] != 'rims':
                lum = (c[m] @ [0.3, 0.55, 0.15])[:, None]
                lit = want * (0.62 + 0.38 * np.clip(lum / max(now, 0.01), 0, 1.5))
                c[m] = lit * np.array([1.32, 0.9, 0.62]) * 1.02
        # Shoulder tabs are cut from the coat's own cloth.
        if p['name'] in ('epaulettes', 'flaps'):
            coat = next(q for q in src['parts'] if q['name'] == 'coat')
            m, dye = patch(p, len(c)), np.median(c[patch(coat, len(c))], axis=0)
            lum = (c[m] @ [0.3, 0.55, 0.15])[:, None]
            c[m] = dye * (0.72 + 0.4 * np.clip(lum / max(np.percentile(lum, 80), 0.01), 0, 1))
    # Months outdoors: pull the dye toward grey and lay a thin film of chalk.
    grey = c @ [0.3, 0.55, 0.15]
    blue = np.clip((c[..., 2] - c[..., 0]) * 4, 0, 1)[..., None] if side == 0 else np.clip((c[..., 1] - c[..., 0]) * 8, 0, 1)[..., None]
    k = blue * (0.12 if side == 0 else 0.2)
    c = c * (1 - k) + (grey[..., None] * ([1.0, 1.0, 0.99] if side == 0 else [1.02, 1.0, 0.93])) * k
    Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{out}/soldier{side}.webp', quality=90, method=6)
    # Colour carries the detail; relief is soft and can live at half the size.
    nr = Image.fromarray(np.round(flood(nr, empty)).astype(np.uint8))
    nr.resize((1024, 1024), Image.BOX).save(f'{out}/soldier{side}-normal.webp', quality=86, method=6)
