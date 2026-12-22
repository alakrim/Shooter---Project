"""Pack both armies for the game: python export.py <work> <out dir>

soldier<n>.bin: [u32 header length][JSON header][vertex and index blocks].
24 bytes a vertex: i16 xyz + u16 part, i8 normal, u16 uv, u8 bones, u8 weights.
Game space: Y up, facing -Z, +X is the soldier's right.
"""
import sys, os, json, pickle, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy, human, kit
from PIL import Image

work, out = sys.argv[1], sys.argv[2]
SCALE = 0.97  # A 1.70 m infantryman, the average height of the 1917 class.
os.makedirs(out, exist_ok=True)


def game(p):
    p = np.asarray(p, float) * SCALE
    return np.stack([-p[..., 0], p[..., 2], p[..., 1]], -1)


def reduce(p, tris):
    nf = len(p['corner']) // 3
    ob = kit.make(p['name'], p['v'], p['corner'].reshape(-1, 3))
    ob.data.uv_layers.new(name='uv')
    ob.data.uv_layers[0].data.foreach_set('uv', p['uv'].ravel())
    if tris < nf:
        d = ob.modifiers.new('d', 'DECIMATE')
        d.ratio = tris / nf
        d.use_collapse_triangulate = True
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    me.calc_loop_triangles()
    n = len(me.vertices)
    v, vn = np.empty(n * 3), np.empty(n * 3)
    me.vertices.foreach_get('co', v)
    me.vertex_normals.foreach_get('vector', vn)
    tri = np.empty(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get('loops', tri)
    idx = np.empty(len(me.loops), int)
    me.loops.foreach_get('vertex_index', idx)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    v, vn, uv = v.reshape(-1, 3), vn.reshape(-1, 3), uv.reshape(-1, 2)
    # Nearest low vertex carries the weights through the reduction.
    near = np.array([np.argmin(((p['v'] - q) ** 2).sum(1)) for q in v])
    return v[idx[tri]], vn[idx[tri]], uv[tri], p['w'][near][idx[tri]]


for side in (0, 1):
    src = pickle.load(open(f'{work}/side{side}-low.pkl', 'rb'))
    kit.clear()
    header = dict(bones=[b[0] for b in human.BONES], parents=[None if b[1] is None else human.INDEX[b[1]] for b in human.BONES], joints={k: [round(float(c), 4) for c in game(j)] for k, j in src['joints'].items()}, lods=[])
    blocks, offset = [], 0
    for lod in range(3):
        rows, indices = [], []
        base = 0
        for p in src['parts']:
            full = len(p['corner']) // 3
            tris = [full * 0.8 if full > 300 else full, max(full * 0.30, p['far'] * 1.6) if p['far'] else full * 0.22, p['far']][lod]
            if lod == 1 and not p['far'] and p['name'] in ('eyes', 'liner', 'buttons', 'chinstrap', 'buckle', 'epaulettes'):
                tris = 0
            if tris < 8:
                continue
            v, n, uv, w = reduce(p, int(tris))
            v, n = game(v), np.stack([-n[:, 0], n[:, 2], n[:, 1]], -1)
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
            tri = inv.reshape(-1, 3)[:, ::-1]  # Mirrored axes flip the winding.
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

    c = np.asarray(Image.open(f'{work}/side{side}-colour.png').convert('RGB'), float) / 255
    # Months outdoors: pull the dye toward grey and lay a thin film of chalk.
    grey = c @ [0.3, 0.55, 0.15]
    blue = np.clip((c[..., 2] - c[..., 0]) * 4, 0, 1)[..., None] if side == 0 else np.clip((c[..., 1] - c[..., 0]) * 8, 0, 1)[..., None]
    k = blue * (0.34 if side == 0 else 0.42)
    c = c * (1 - k) + (grey[..., None] * ([1.0, 1.0, 0.99] if side == 0 else [1.02, 1.0, 0.93])) * k
    Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{out}/soldier{side}.webp', quality=84, method=6)
    Image.open(f'{work}/side{side}-normal.png').save(f'{out}/soldier{side}-normal.webp', quality=86, method=6)
