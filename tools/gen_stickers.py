"""Generate the die-cut "Desi was here" stickers for the map page.

  python tools/gen_stickers.py [names...]     draw on the RTX 5080 -> art/raw/stickers/<name>_<seed>.png
  python tools/gen_stickers.py --cut [names]  cut the newest drawing of each out -> public/img/map/<name>.webp
"""
import sys, urllib.request, urllib.parse
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent))
from gen_art import generate, GW, DESI, ROOT

STYLE = ("Children's sticker, one small compact group centered on a plain pure white background, wide empty white margin all around, "
         "soft watercolor with pencil outlines, simple rounded shapes, cheerful clear colors, no ground, no scenery behind. ")
S = {
 'town-square': 'Side view of a cream carousel horse on a golden striped pole, a single small rider hugging the pole, the rider is DESI',
 'pioneer-park': 'One character only, sitting on top of one big round red sandstone boulder and cheering with both arms up, DESI',
 'tonaquint': 'A fluffy yellow duckling standing beside a clump of cattails, touching noses with DESI',
 'red-hills-desert-garden': 'A round green prickly pear cactus with pink flowers and a tall agave, and a safe step away waving DESI',
 'thunder-junction': 'A tiny red and blue toy steam train engine puffing a white cloud, and driving it from the cab DESI',
 'dinosaur-discovery-site': 'A friendly smiling chubby green long-necked baby dinosaur, and riding on its back DESI',
 'snow-canyon': 'A huge orange sandstone rock shaped like a sleeping tortoise with swirly stripes, and hugging it DESI',
 'red-reef-trail': 'A little waterfall pouring between two red rocks into a small blue pool, and splashing in the pool DESI',
 'sand-hollow': 'A big red-orange sandcastle with a flag and a blue bucket, and digging with a small shovel DESI',
 'zion': 'A towering canyon cliff, red at the bottom and creamy white at the top with green trees at its foot, and in front looking up wearing a little backpack DESI',
 'kolob-canyons': 'Five tall narrow red rock towers standing side by side like fingers, and in front pointing up at them DESI',
 'pine-valley': 'A tall green pine tree dusted with snow, and beside it catching snowflakes wearing a red knitted hat DESI',
 'balloon': 'A hot air balloon with red, yellow and sky blue stripes, and peeking over the edge of the wicker basket DESI',
 'pine': 'Simple watercolor painting of one single tall pine tree, alone, centered on a plain pure white background, nothing else, soft green, thin pencil outline',
}
RAW, OUT = ROOT / 'art/raw/stickers', ROOT / 'public/img/map'

def draw(name):
    prompt = ('' if name == 'pine' else STYLE) + S[name].replace('DESI', DESI)
    if len(prompt) > 600: raise SystemExit(f'{name}: prompt too long ({len(prompt)})')
    seed, files = generate(prompt, 1, 'square')
    f = files[0]
    q = urllib.parse.urlencode({'f': f['filename'], 'sf': f.get('subfolder', '')}) if isinstance(f, dict) else f.split('?', 1)[1]
    RAW.mkdir(parents=True, exist_ok=True)
    (RAW / f'{name}_{seed}.png').write_bytes(urllib.request.urlopen(GW + '/api/image?' + q, timeout=60).read())
    print(name, seed, flush=True)

def cut(name, size=360, border=.022):
    src = max(RAW.glob(f'{name}_*.png'), key=lambda f: f.stat().st_mtime)
    im = Image.open(src).convert('RGB')
    a = np.asarray(im).astype(int)
    paper = np.median(np.concatenate([a[:12].reshape(-1, 3), a[-12:].reshape(-1, 3)]), axis=0)
    blank = np.abs(a - paper).max(axis=2) < 16
    lab, _ = nd.label(blank)                                    # only blank paper that touches the edge is background
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    solid = nd.binary_opening(~np.isin(lab, edge[edge > 0]), iterations=2)
    lab, n = nd.label(nd.binary_dilation(solid, iterations=8))  # drop stray specks
    if n > 1:
        sizes = nd.sum(solid, lab, range(1, n + 1)); solid &= np.isin(lab, 1 + np.flatnonzero(sizes > sizes.max() * .02))
    plain = name == 'pine'                            # scenery: no white sticker edge
    r = 0 if plain else round(border * im.width)
    dist = nd.distance_transform_edt(~solid)
    shape = nd.binary_fill_holes(dist <= r) if r else nd.binary_erosion(solid, iterations=1)
    alpha = Image.fromarray((shape * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(2 if r else 1))
    rgb = np.where(solid[..., None], a, 255).astype('uint8') if r else a.astype('uint8')
    out = Image.fromarray(rgb).convert('RGBA'); out.putalpha(alpha)
    out = out.crop(alpha.getbbox()); out.thumbnail((size, size), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    dst = (ROOT / 'tools/map-data' if plain else OUT) / f'{name}.webp'; dst.parent.mkdir(exist_ok=True)
    out.save(dst, 'WEBP', quality=84, method=6); print(name, out.size, dst.stat().st_size // 1024, 'KB')

if __name__ == '__main__':
    args = sys.argv[1:]; job = draw
    if '--cut' in args: args.remove('--cut'); job = cut
    for n in args or S: job(n)
