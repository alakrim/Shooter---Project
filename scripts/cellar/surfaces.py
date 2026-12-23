"""Surfaces of the cellar: python surfaces.py <poly haven dir> <out dir>

Two pictures each. `<name>.webp` is the colour with its crevices darkened,
`<name>-n.jpg` holds the normal in red and green and the roughness in blue.
Every texture is CC0 from polyhaven.com.
"""
import json, os, sys
import numpy as np
from PIL import Image

# name: (set, width in metres, pixels, tint, roughness factor and offset)
SURF = {
    'tiles': ('floor_tiles_06', 3.0, 1024, (0.92, 0.94, 0.92), (1.0, 0.0)),
    'boards': ('old_wood_floor', 3.0, 1024, (1.0, 0.96, 0.9), (0.95, 0.0)),
    'square': ('square_tiles_03', 2.0, 512, (0.95, 0.98, 1.0), (0.9, 0.0)),
    'flags': ('worn_tile_floor', 2.0, 512, (1.0, 0.98, 0.94), (1.0, 0.0)),
    'concrete': ('damaged_concrete_floor', 4.5, 1024, (1.1, 1.08, 1.04), (1.0, 0.0)),
    'plaster': ('damaged_plaster', 1.85, 1024, (0.9, 0.9, 0.86), (1.0, 0.0)),
    'blue': ('blue_plaster_weathered', 2.0, 1024, (0.72, 0.82, 0.74), (0.86, 0.0)),
    'paper': ('decrepit_wallpaper', 2.5, 512, (0.95, 0.92, 0.8), (1.0, 0.0)),
    'panel': ('dark_paneled_wood', 1.4, 512, (1.5, 1.35, 1.2), (1.0, 0.0)),
    'timber': ('old_planks_02', 2.0, 512, (0.8, 0.76, 0.7), (1.0, 0.0)),
    'glaze': ('long_white_tiles', 1.27, 1024, (0.86, 0.9, 0.84), (1.0, 0.0)),
    'white': ('whitewashed_brick', 2.0, 1024, (0.92, 0.92, 0.88), (1.0, 0.0)),
    'brick': ('red_brick_plaster_patch_02', 1.5, 1024, (0.82, 0.76, 0.74), (1.0, 0.0)),
    'concrete2': ('concrete_wall_003', 3.0, 512, (0.72, 0.72, 0.68), (1.0, 0.0)),
    'paint': ('wood_peeling_paint_weathered', 0.762, 512, (0.95, 1.02, 0.96), (1.0, 0.0)),
    'iron': ('rusty_metal_04', 2.0, 512, (0.75, 0.75, 0.75), (1.0, 0.0)),
    'steel': ('metal_plate_02', 2.0, 512, (1.1, 1.08, 1.02), (0.9, 0.0)),
    'enamel': ('green_metal_rust', 1.0, 512, (0.9, 0.95, 0.9), (1.0, 0.0)),
    'earth': ('excavated_soil_wall', 2.0, 512, (0.7, 0.66, 0.6), (1.0, 0.0)),
    'linen': ('rough_linen', 0.54, 512, (1.0, 1.0, 1.0), (1.0, 0.0)),
    # Chalk has no colour of its own; only the shape of these is used.
    'chalk': ('quarry_wall', 2.3, 1024, (1.0, 0.95, 0.86), (0.3, 0.68)),
    'chalk2': ('quarry_wall_02', 2.6, 1024, (0.96, 0.92, 0.82), (0.3, 0.66)),
    'trodden': ('stadium_limestone_gravel_floor', 2.4, 1024, (0.9, 0.84, 0.72), (0.7, 0.2)),
    'leather': ('brown_leather', 0.4, 256, (0.8, 0.76, 0.72), (1.0, 0.0)),
}
# Two names for one set of pictures.
ALIAS = {'stone': 'concrete2', 'panelrail': 'timber'}


def convert(src, out):
    os.makedirs(out, exist_ok=True)
    info = {}
    for name, (pack, size, px, tint, rough) in SURF.items():
        d = f'{src}/{pack}/'
        col = np.asarray(Image.open(d + 'diff.jpg').convert('RGB').resize((px, px), Image.LANCZOS), np.float32) / 255
        nor = np.asarray(Image.open(d + 'nor.jpg').convert('RGB').resize((px, px), Image.LANCZOS), np.float32) / 255
        arm = np.asarray(Image.open(d + 'arm.jpg').convert('RGB').resize((px, px), Image.LANCZOS), np.float32) / 255
        lin = col ** 2.2
        if name == 'linen':
            # Any dye out of it: a hospital sheet.
            g = lin @ [0.3, 0.5, 0.2]
            lin = np.repeat((g / g.mean())[..., None], 3, 2) * [0.5, 0.48, 0.42]
        if name.startswith('chalk') or name == 'trodden':
            g = lin @ [0.3, 0.5, 0.2]
            # What is broad in it is damp and smoke, what is fine is tool marks.
            broad = np.asarray(Image.fromarray(g.astype(np.float32)).resize((24, 24), Image.BOX).resize((px, px), Image.BICUBIC), np.float32)
            lin = np.repeat((np.clip(g / np.maximum(broad, 1e-3), 0.3, 1.9) ** 0.55 * (0.72 + 0.28 * np.clip(broad / broad.mean(), 0.5, 1.6)))[..., None], 3, 2) * {'chalk': 0.47, 'chalk2': 0.4, 'trodden': 0.27}[name]
        if name == 'paint':
            # Less of the orange underneath, more of the grey-green on top.
            g = lin @ [0.3, 0.5, 0.2]
            lin = (lin * 0.35 + g[..., None] * 0.65) * 1.5 + 0.018
        lin = lin * np.array(tint) * (0.35 + 0.65 * arm[..., :1])
        col = np.clip(lin, 0, 1) ** (1 / 2.2)
        Image.fromarray((col * 255 + 0.5).astype(np.uint8)).save(f'{out}/{name}.webp', quality=82, method=6)
        r = np.clip(arm[..., 1] * rough[0] + rough[1], 0.04, 1)
        Image.fromarray((np.stack([nor[..., 0], nor[..., 1], r], -1) * 255 + 0.5).astype(np.uint8)).save(f'{out}/{name}-n.jpg', quality=86, subsampling=0)
        info[name] = dict(size=size, albedo=[round(float(x), 3) for x in lin.reshape(-1, 3).mean(0)], rough=round(float(r.mean()), 2))
    for a, b in ALIAS.items():
        info[a] = dict(info[b], use=b)
    json.dump(info, open(out + '/surfaces.json', 'w'))
    return info


if __name__ == '__main__':
    i = convert(sys.argv[1], sys.argv[2])
    for k, v in i.items():
        print(k, v)
    print(sum(os.path.getsize(f'{sys.argv[2]}/{f}') for f in os.listdir(sys.argv[2])) // 1024, 'KB')
