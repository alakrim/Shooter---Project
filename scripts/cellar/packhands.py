"""python packhands.py <work> <out> [hands|guns]: what you hold in front of you, for the game.

<name>.bin: [u32 header length][JSON header][blocks], <name>.webp, <name>-n.jpg.
The long guns are a file of their own, so nobody waits for a gun they never find.
"""
import json, os, pickle, struct, sys
import numpy as np
from PIL import Image


class Blocks:
    def __init__(self):
        self.all, self.at = [], 0

    def add(self, a):
        b = np.ascontiguousarray(a).tobytes()
        b += b'\0' * (-len(b) % 4)
        self.all.append(b)
        self.at += len(b)
        return [self.at - len(b), int(a.size)]

    def write(self, path, head):
        j = json.dumps(head, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        open(path, 'wb').write(struct.pack('<I', len(j)) + j + b''.join(self.all))


def corners(f, uv):
    """One vertex for every pair of point and place in the picture."""
    c = np.concatenate([f.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 65535)], 1).astype(np.int64)
    u, back = np.unique(c, axis=0, return_inverse=True)
    return u[:, 0], np.stack([u[:, 1], 65535 - u[:, 2]], 1).astype(np.uint16), back.ravel()


def small(v, n, unit):
    q = np.round(v / unit)
    assert np.abs(q).max() < 32768
    return np.concatenate([q, np.zeros((len(q), 1))], 1).astype(np.int16), np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype(np.int8)


def rigid(parts, blocks):
    unit = max(np.abs(p['v']).max() for p in parts) * 1.001 / 32767
    groups, pos, nrm, uvs, index, nv, nf = {}, [], [], [], [], 0, 0
    for p in parts:
        of, uv, back = corners(p['f'], p['uv'])
        a, b = small(p['v'][of], p['n'][of], unit)
        pos.append(a), nrm.append(b), uvs.append(uv), index.append((back + nv).astype(np.uint16))
        groups[p['name']] = [nf, len(back)]
        nv, nf = nv + len(of), nf + len(back)
    assert nv < 65536
    return dict(vertices=nv, unit=float(unit), parts=groups, position=blocks.add(np.concatenate(pos)), normal=blocks.add(np.concatenate(nrm)), uv=blocks.add(np.concatenate(uvs)), index=blocks.add(np.concatenate(index)))


def quaternion(R):
    """x y z w of a turn."""
    w = np.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    x, y, z = (np.sqrt(max(0, 1 + 2 * R[k, k] - np.trace(R))) / 2 for k in range(3))
    q = np.array([np.copysign(x, R[2, 1] - R[1, 2]), np.copysign(y, R[0, 2] - R[2, 0]), np.copysign(z, R[1, 0] - R[0, 1]), w])
    return [round(float(a), 5) for a in q / np.linalg.norm(q)]


def posed(side, blocks):
    """One skin, many grips: points, normals and the shade on each."""
    of, uv, back = corners(side['f'], side['uv'])
    unit = max(np.abs(p['v']).max() for p in side['poses'].values()) * 1.001 / 32767
    poses = {}
    for k, p in side['poses'].items():
        a, b = small(p['v'][of], p['n'][of], unit)
        b[:, 3] = np.round(p['shade'][of] * 127)
        poses[k] = dict(at=[round(float(q), 5) for q in p['at']], turn=quaternion(p['R']), position=blocks.add(a), normal=blocks.add(b))
    return dict(vertices=len(of), unit=float(unit), index=blocks.add(back.astype(np.uint16)), uv=blocks.add(uv), poses=poses)


if __name__ == '__main__':
    work, out, name = sys.argv[1], sys.argv[2], (sys.argv[3:] or ['hands'])[0]
    got, blocks = pickle.load(open(f'{work}/{name}.pkl', 'rb')), Blocks()
    if name == 'hands':
        head = dict(things=rigid(got['things'], blocks), sides={k: posed(q, blocks) for k, q in got['sides'].items()})
        told = {k: (q['vertices'], q['index'][1] // 3, list(q['poses'])) for k, q in head['sides'].items()}
    else:
        head = dict(things=rigid(got, blocks))
        told = ''
    blocks.write(f'{out}/{name}.bin', head)
    Image.open(f'{work}/{name}-colour.png').convert('RGB').save(f'{out}/{name}.webp', quality=86, method=6)
    Image.open(f'{work}/{name}-normal.png').convert('RGB').save(f'{out}/{name}-n.jpg', quality=88, subsampling=0, optimize=True)
    print(name, head['things']['vertices'], 'vertices', head['things']['index'][1] // 3, 'triangles', told, [os.path.getsize(f'{out}/{k}') // 1024 for k in (name + '.bin', name + '.webp', name + '-n.jpg')], 'KB')
