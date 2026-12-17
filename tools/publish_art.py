"""Turn the picked raw PNGs (art/picks.json) into web-sized WebP files in public/img/."""
import json, sys
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
picks = json.loads((ROOT / 'art/picks.json').read_text())
only = set(sys.argv[1:])
for slug, names in picks.items():
    if only and slug not in only: continue
    out = ROOT / 'public/img' / slug; out.mkdir(parents=True, exist_ok=True)
    for name, f in names.items():
        im = Image.open(ROOT / 'art/raw' / slug / f).convert('RGB')
        im.thumbnail((1400, 1400), Image.LANCZOS)
        im.save(out / f'{name}.webp', 'WEBP', quality=80, method=6)
    print(slug, len(names))
