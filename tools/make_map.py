"""Paint the two storybook maps from real geography -> public/img/map/{region,town}.webp

  python tools/make_map.py [region|town] [--fetch]

Roads, rivers, lakes and park edges are OpenStreetMap (ODbL, credited on the page). Mountains are
real elevation (AWS Terrain Tiles). Both downloads are cached in art/raw/map; --fetch refreshes them.
Desi's trail follows the real roads from downtown to each place. The boxes below must match
MAPS in build.mjs, which puts the stickers on top.
"""
import heapq, io, json, math, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT, DATA = ROOT / 'art/raw/map', ROOT / 'public/img/map', ROOT / 'tools/map-data'
W = 2800                      # painted at this width, then shrunk to SAVE
SAVE = 1800
MAPS = {
    'region': dict(n=37.515, s=36.985, w=-113.79, e=-112.87, z=11),
    'town': dict(n=37.131, s=37.063, w=-113.632, e=-113.518, z=14),
}
DOWNTOWN = (37.1077, -113.5842)
SPEED = dict(motorway=110, trunk=90, primary=75, secondary=60, tertiary=50, unclassified=35, residential=25)

# ---------- data ----------
def overpass(q):
    req = urllib.request.Request('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': f'[out:json][timeout:110];({q});out geom;'}).encode(), {'User-Agent': 'map-build/1.0'})
    return urllib.request.urlopen(req, timeout=150).read()

def tile(lat, lng, z):
    n = 2 ** z
    return (lng + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n

def fetch(name):
    RAW.mkdir(parents=True, exist_ok=True)
    b = MAPS[name]; bb = f"({b['s'] - .005},{b['w'] - .01},{b['n'] + .005},{b['e'] + .01})"
    if name == 'region':
        (RAW / 'region.json').write_bytes(overpass(f'way[highway~"^(motorway|trunk|primary|secondary)$"]{bb};way[waterway=river]{bb};wr[natural=water][name]{bb};relation[boundary=protected_area][name~"Zion National Park|Snow Canyon"]{bb};'))
        (RAW / 'region_roads.json').write_bytes(overpass(f'way[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^unclassified$"]{bb};'))
    else:
        (RAW / 'town.json').write_bytes(overpass(f'way[highway~"^(motorway|trunk|primary|secondary|tertiary|residential)$"]{bb};way[waterway~"river|stream"]{bb};wr[natural=water]{bb};wr[leisure=park]{bb};'))
    z = b['z']; x0, y0 = (int(v) for v in tile(b['n'] + .02, b['w'] - .02, z)); x1, y1 = (int(v) for v in tile(b['s'] - .02, b['e'] + .02, z))
    m = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), 'f4')
    def one(xy):
        x, y = xy
        im = Image.open(io.BytesIO(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=30).read())).convert('RGB')
        a = np.asarray(im).astype('f4'); m[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    with ThreadPoolExecutor(12) as ex: list(ex.map(one, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]))
    np.savez_compressed(RAW / name, m=m, x0=x0, y0=y0, z=z)

def places():
    out = {}
    for f in (ROOT / 'src/content/places').glob('*.md'):
        t = f.read_text(encoding='utf8'); g = lambda k: float(re.search(rf'^{k}: *(\S+)', t, re.M)[1])
        out[f.stem] = (g('lat'), g('lng'), g('driveMinutes'))
    return out

# ---------- helpers ----------
def hexc(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], 'f4')
def noise(shape, scale, seed):
    r = np.random.default_rng(seed); g = r.random((int(shape[0] / scale) + 4, int(shape[1] / scale) + 4))
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]] / scale
    return nd.map_coordinates(g, [yy + 1, xx + 1], order=3).astype('f4') - .5
def ramp(v, stops):
    xs = [s[0] for s in stops]; cs = np.array([hexc(s[1]) for s in stops])
    return np.stack([np.interp(v, xs, cs[:, k]) for k in range(3)], -1).astype('f4')
def rings(e):
    if e['type'] == 'way': return [[(p['lat'], p['lon']) for p in e['geometry']]]
    segs = [[(p['lat'], p['lon']) for p in m['geometry']] for m in e['members'] if m.get('geometry') and m['role'] in ('outer', '')]
    out = []
    while segs:
        cur = segs.pop(0); grew = True
        while cur[0] != cur[-1] and grew:
            grew = False
            for k, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[-1]: cur += s[::-1][1:]
                else: continue
                segs.pop(k); grew = True; break
        out.append(cur)
    return out

def routes(ways, ends):
    """Shortest drives from downtown over the real road network, as lists of (lat, lng)."""
    G = {}
    for e in ways:
        kind = e['tags']['highway'].replace('_link', ''); pts = [(round(p['lat'], 6), round(p['lon'], 6)) for p in e['geometry']]
        for a, b in zip(pts, pts[1:]):
            d = math.hypot(a[0] - b[0], (a[1] - b[1]) * .797) / SPEED[kind]
            G.setdefault(a, []).append((b, d)); G.setdefault(b, []).append((a, d))
    near = lambda q: min(G, key=lambda a: math.hypot(a[0] - q[0], (a[1] - q[1]) * .797))
    start = near(DOWNTOWN); dist, prev, heap = {start: 0}, {}, [(0, start)]
    while heap:
        d, a = heapq.heappop(heap)
        if d > dist[a]: continue
        for b, w in G[a]:
            if d + w < dist.get(b, 9e9): dist[b] = d + w; prev[b] = a; heapq.heappush(heap, (d + w, b))
    out = {}
    for slug, q in ends.items():
        cand = sorted((a for a in G if a in dist), key=lambda a: math.hypot(a[0] - q[0], (a[1] - q[1]) * .797))[0]
        path = [cand]
        while path[-1] in prev: path.append(prev[path[-1]])
        gap = math.hypot(cand[0] - q[0], (cand[1] - q[1]) * .797) * 111
        print(f'  {slug}: {len(path)} points, road ends {gap:.2f} km from the spot'); out[slug] = path[::-1] + [q[:2]]
    return out

# ---------- paint ----------
def paint(name):
    b = MAPS[name]; region = name == 'region'
    kx = math.cos(math.radians((b['n'] + b['s']) / 2)); H = round(W * (b['n'] - b['s']) / ((b['e'] - b['w']) * kx))
    xy = lambda p: ((p[1] - b['w']) / (b['e'] - b['w']) * W, (b['n'] - p[0]) / (b['n'] - b['s']) * H)
    d = np.load(RAW / f'{name}.npz')
    tx, ty = tile(np.linspace(b['n'], b['s'], H)[:, None], np.linspace(b['w'], b['e'], W)[None], int(d['z']))
    tx, ty = np.broadcast_arrays((tx - d['x0']) * 256, (ty - d['y0']) * 256)
    el = nd.map_coordinates(d['m'], [ty, tx], order=1).astype('f4')
    el = nd.gaussian_filter(el, 5 if region else 9)                         # simplify the terrain like a brush would
    wob = noise((H, W), 90, 1) + .6 * noise((H, W), 34, 2)
    if region:
        v = el + wob * 170
        col = ramp(v, [(600, '#fbe3c4'), (950, '#f8d0a6'), (1250, '#f2b489'), (1550, '#eba77c'), (1800, '#dcc593'), (2050, '#b5cf98'), (2400, '#8fbf8c'), (2800, '#7fb092'), (3100, '#dfeae3')])
    else:
        v = el + wob * 26
        col = ramp(v, [(760, '#f3e6c0'), (800, '#f8e2c0'), (850, '#f7d2ab'), (900, '#f1b48a'), (960, '#e99a70'), (1050, '#e08a62')])
    gy, gx = np.gradient(el); k = 1.0 if region else 2.2
    slope = np.hypot(gx, gy) * k
    cliff = np.clip((slope - 2.2) / 5, 0, 1) * (np.clip((2150 - el) / 300, 0, 1) if region else 1)
    col += (hexc('#dc7148') - col) * (cliff * .75)[..., None]               # steep red rock
    shade = np.clip((-gx - gy) * k * .085, -1, 1)                            # light from the upper left
    dark, lite = np.clip(-shade, 0, 1)[..., None], np.clip(shade, 0, 1)[..., None]
    col = col * (1 - dark * (1 - hexc('#a58fb4') / 255) * .85); col += (hexc('#fff6e2') - col) * lite * .5
    step = 260 if region else 34                                             # pigment pooling at the edge of each wash
    ph = np.abs(((v / step) % 1) - .5); col *= (1 - .07 * np.clip((ph - .44) / .06, 0, 1))[..., None]
    col *= (1 + .05 * noise((H, W), 150, 3) + .035 * noise((H, W), 7, 4))[..., None]
    im = Image.fromarray(np.clip(col, 0, 255).astype('uint8'))

    els = json.loads((RAW / f'{name}.json').read_text(encoding='utf8'))['elements']
    roads_src = json.loads((RAW / 'region_roads.json').read_text(encoding='utf8'))['elements'] if region else [e for e in els if e['tags'].get('highway') in SPEED]
    P = places()

    def wash(mask, fill, edge, a=.95, rim=5):
        nonlocal im
        ma = np.asarray(mask).astype('f4') / 255; inner = nd.gaussian_filter(ma, rim)
        base = np.asarray(im).astype('f4'); f = hexc(fill) + (hexc(edge) - hexc(fill)) * np.clip((1 - inner) * 1.7, 0, 1)[..., None]
        f *= (1 + .10 * noise((H, W), 40, 6))[..., None]
        im = Image.fromarray(np.clip(base + (f - base) * (ma * a)[..., None], 0, 255).astype('uint8'))
    def layer(): L = Image.new('L', (W, H)); return L, ImageDraw.Draw(L)
    def line(dr, pts, w, fill=255):
        pts = [xy(p) for p in pts]; dr.line(pts, fill=fill, width=w, joint='curve'); r = w / 2 - .5
        for x, y in (pts[0], pts[-1]): dr.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    # green parks
    L, dr = layer()
    if not region:
        for e in els:
            if e['tags'].get('leisure') == 'park':
                for r in rings(e):
                    if len(r) > 2: dr.polygon([xy(p) for p in r], fill=255)
        wash(L, '#b9d69a', '#86b377', .85)
    else:                                                                    # park borders: a soft green pencil line
        for e in els:
            if e['type'] == 'relation' and re.match('Zion National|Snow Canyon', e['tags'].get('name', '')):
                for r in rings(e):
                    q = [xy(p) for p in r]; acc = 0
                    for (x0, y0), (x1, y1) in zip(q, q[1:]):
                        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / 3))
                        for t in range(n):
                            acc += math.hypot(x1 - x0, y1 - y0) / n
                            if acc % 26 < 15: x, y = x0 + (x1 - x0) * t / n, y0 + (y1 - y0) * t / n; dr.ellipse([x - 3, y - 3, x + 3, y + 3], fill=255)
        wash(L, '#5f8f5f', '#5f8f5f', .7)
    # water
    L, dr = layer()
    for e in els:
        t = e['tags']
        if 'waterway' in t:
            big = 'Virgin River' in t.get('name', '') and not re.search('North|East', t['name'])
            if t['waterway'] == 'river' or t.get('name') == 'Santa Clara River': line(dr, rings(e)[0], (13 if big else 7) if region else (26 if big else 14))
            elif not region and t.get('name'): line(dr, rings(e)[0], 5)
        elif t.get('natural') == 'water' and t.get('water') not in ('river', 'wastewater'):
            for r in rings(e):
                if len(r) > 2: dr.polygon([xy(p) for p in r], fill=255)
    L = L.filter(ImageFilter.GaussianBlur(1.5)); wash(L, '#9fdcf0', '#4fa9cf', .97, 4)
    water = np.asarray(L) > 40
    # roads, small to large
    order = ['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway']
    wid = dict(residential=0, tertiary=0, secondary=8, primary=12, trunk=13, motorway=19) if region else dict(residential=6, tertiary=12, secondary=19, primary=22, trunk=24, motorway=32)
    drawn, dd = layer()
    for kind in order:
        if not wid[kind]: continue
        ws = [e for e in roads_src if e['tags']['highway'] == kind]
        case, c = layer(); fill, f = layer()
        for e in ws:
            g = rings(e)[0]; line(c, g, wid[kind] + (6 if region else 7)); line(f, g, wid[kind]); line(dd, g, wid[kind] + 14)
        if kind != 'residential': wash(case.filter(ImageFilter.GaussianBlur(1)), '#a9795a', '#a9795a', .75)
        wash(fill.filter(ImageFilter.GaussianBlur(1)), '#ffd873' if kind == 'motorway' else '#fffaf0', '#f4b942' if kind == 'motorway' else '#fff3df', .97 if kind != 'residential' else .6)
    # Desi's trail: little paired footprints along the real drive
    ends = {s: p for s, p in P.items() if (p[2] >= 15) == region and s != 'town-square'}
    trail = Image.new('RGBA', (W, H)); td = ImageDraw.Draw(trail); gap = 27 if region else 34; seen = np.zeros((H // 12 + 2, W // 12 + 2), bool)
    for path in routes(roads_src, ends).values():
        q = np.array([xy(p) for p in path]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        keep = np.r_[True, np.diff(s) > 0]; q, s = q[keep], s[keep]; at = np.arange(0, s[-1], gap)
        X, Y = np.interp(at, s, q[:, 0]), np.interp(at, s, q[:, 1]); X, Y = nd.gaussian_filter1d(X, 1.2), nd.gaussian_filter1d(Y, 1.2)
        for i in range(1, len(at) - 1):
            cx, cy = int(X[i] // 12), int(Y[i] // 12)
            if not (0 <= cx < W // 12 and 0 <= cy < H // 12) or seen[max(0, cy - 1):cy + 2, max(0, cx - 1):cx + 2].any(): continue
            seen[cy, cx] = True
            a = math.atan2(Y[i + 1] - Y[i - 1], X[i + 1] - X[i - 1]); side = 1 if i % 2 else -1
            x, y = X[i] - math.sin(a) * side * (6 if region else 7), Y[i] + math.cos(a) * side * (6 if region else 7)
            rx, ry = (9.5, 6.5) if region else (11, 7.5)
            for grow, c in ((3, '#fff8ec'), (0, '#c8431c')):
                td.polygon([(x + math.cos(a) * math.cos(t) * (rx + grow) - math.sin(a) * math.sin(t) * (ry + grow), y + math.sin(a) * math.cos(t) * (rx + grow) + math.cos(a) * math.sin(t) * (ry + grow)) for t in np.linspace(0, 2 * math.pi, 18)], fill=c)
            dd.ellipse([x - 22, y - 22, x + 22, y + 22], fill=255)
    # little pines on the high ground, desert bushes on the low
    keepout = nd.binary_dilation(water, iterations=8) | (np.asarray(drawn) > 0)
    rng = np.random.default_rng(12); spots = []
    pine = Image.open(DATA / 'pine.webp').convert('RGBA')
    pa = pine.getchannel('A'); pine = Image.blend(pine.filter(ImageFilter.GaussianBlur(1.5)), Image.new('RGBA', pine.size, '#79ad7c'), .5); pine.putalpha(pa)   # soften to a wash
    def scatter(ok, tries, sep, kind, lo, hi):
        for _ in range(tries):
            x, y = int(rng.integers(30, W - 30)), int(rng.integers(70, H - 30)); s = int(rng.integers(lo, hi))
            if not ok[y, x] or keepout[max(0, y - s):y + 4, max(0, x - s // 2):x + s // 2].any(): continue
            if any(abs(x - a) < sep and abs(y - c) < sep * .7 for a, c, *_ in spots): continue
            spots.append((x, y, s, kind))
    if region:
        flat = nd.gaussian_filter(slope, 12)
        scatter(el > 2050, 9000, 52, 'pine', 62, 92)
        scatter((el < 1500) & (flat < 3), 1500, 80, 'bush', 13, 20)
    else:
        scatter(slope > 1.2, 2500, 105, 'bush', 20, 32)
    canvas = im.convert('RGBA'); canvas.alpha_composite(trail); bd = ImageDraw.Draw(canvas)
    for x, y, s, kind in sorted(spots, key=lambda q: q[1]):
        if kind == 'bush':
            for ox, oy, r, c in ((-.5, 0, .7, '#8fae78'), (.5, 0, .65, '#7c9f6c'), (0, -.45, .8, '#a3bf88')):
                bd.ellipse([x + ox * s - r * s, y + oy * s - r * s, x + ox * s + r * s, y + oy * s + r * s * .8], fill=c)
            continue
        t = pine.resize((round(s * pine.width / pine.height), s), Image.LANCZOS)
        if rng.random() < .5: t = t.transpose(Image.FLIP_LEFT_RIGHT)
        canvas.alpha_composite(t, (max(0, x - t.width // 2), max(0, y - t.height)))
    # paper grain, and a hand-painted edge that fades into the paper
    a = np.asarray(canvas.convert('RGB')).astype('f4'); a *= (1 + .045 * np.random.default_rng(5).normal(size=(H, W, 1)).clip(-2, 2) * .6)
    yy, xx = np.mgrid[0:H, 0:W]; edge = np.minimum.reduce([xx, yy, W - 1 - xx, H - 1 - yy]) + noise((H, W), 60, 8) * 70 + noise((H, W), 18, 9) * 22
    t = np.clip((edge - 26) / 9, 0, 1)[..., None]; rim = np.clip(1 - np.abs(edge - 42) / 16, 0, 1)[..., None]
    a = a * (1 - rim * .12); a = hexc('#fffaf0') * (1 - t) + a * t
    out = Image.fromarray(np.clip(a, 0, 255).astype('uint8')).resize((SAVE, round(SAVE * H / W)), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True); f = OUT / f'{name}.webp'; out.save(f, 'WEBP', quality=74, method=6)
    print(name, out.size, f.stat().st_size // 1024, 'KB')

if __name__ == '__main__':
    args = sys.argv[1:]; get = '--fetch' in args
    for n in [a for a in args if a in MAPS] or MAPS:
        if get: fetch(n)
        paint(n)
