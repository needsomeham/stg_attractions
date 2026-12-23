"""Generate Lucas's picture-book art on the local RTX 5080 (LME Image Studio gateway).

  python tools/gen_art.py <slug> [names...] [--count N]

Reads src/stories/<slug>.json. Each page has a "prompt" describing the scene; the word DESI
is replaced with Desi's fixed character description so she looks the same everywhere.
Saves every candidate to art/raw/<slug>/<name>_<seed>.png and picks the first into
art/picks.json (change the pick by hand, then run tools/publish_art.py).
"""
import base64, json, os, sys, time, urllib.request, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GW = os.environ.get('LME_STUDIO', 'http://127.0.0.1:8189')
STYLE = ("Board book illustration in soft loose watercolor, thin pencil outlines, pale airy pastel washes, "
         "LIGHT, white paper showing through, simple rounded shapes. ")
# Never put the name "Desi" in the prompt: the model letters it onto the picture.
DESI = ("a baby tortoise with a honey-tan domed shell, olive-green skin, big shiny dark eyes, rosy cheeks "
        "and a teal bandana around the neck")

SLEEPING = ("a sleeping baby tortoise with a honey-tan domed shell, olive-green skin, tightly closed eyes, rosy cheeks "
            "and a teal bandana around the neck")

# Desi's friend in the longer "Story time" books.
LIZARD = "a tiny golden-tan lizard with big friendly eyes and a bright blue throat"

def call(path, body=None):
    req = urllib.request.Request(GW + path, data=json.dumps(body).encode() if body else None,
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())

def generate(prompt, count, size='landscape', seed=None):
    body = {'prompt': prompt, 'model': 'qwen', 'style': 'none', 'size': size, 'count': count}
    if seed is not None: body['seed'] = seed
    while True:
        try:
            job = call('/api/generate', body); break
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(5); continue
            raise RuntimeError(e.read().decode())
    while True:
        time.sleep(2)
        st = call('/api/job?id=' + job['id'])
        if st['state'] == 'done': return job['seed'], st['raw'] or st['images']
        if st['state'] == 'error': raise RuntimeError(f'job failed: {st}')

def full_prompt(p, light='bright daylight', backdrop=''):
    # Lead with the action and the camera angle; if Desi comes first the model always draws the same pose.
    # BACKDROP (story-level) keeps the scenery southern Utah: a bare "lake" or "beach" comes back ringed with forest.
    text = STYLE.replace('LIGHT', light) + p.replace('BACKDROP', backdrop).replace('SLEEPING', SLEEPING).replace('DESI', DESI).replace('LIZARD', LIZARD)
    if len(text) > 600: raise SystemExit(f'prompt too long ({len(text)}): {p[:60]}...')
    return text

def main():
    args = sys.argv[1:]
    count = 1
    if '--count' in args:
        k = args.index('--count'); count = int(args[k + 1]); del args[k:k + 2]
    slug, names = args[0], set(args[1:])
    story = json.loads((ROOT / f'src/stories/{slug}.json').read_text(encoding='utf8'))
    jobs = [('cover', story['cover'])] + [(f'p{i+1}', pg['prompt']) for i, pg in enumerate(story['pages'])]
    picks_f = ROOT / 'art/picks.json'
    picks = json.loads(picks_f.read_text()) if picks_f.exists() else {}
    out = ROOT / 'art/raw' / slug; out.mkdir(parents=True, exist_ok=True)
    for name, prompt in jobs:
        if names and name not in names: continue
        seed, files = generate(full_prompt(prompt, story.get('light', 'bright daylight'), story.get('backdrop', '')), count)
        saved = []
        for k, f in enumerate(files):
            q = urllib.parse.urlencode({'f': f['filename'], 'sf': f.get('subfolder', '')}) if isinstance(f, dict) else f.split('?', 1)[1]
            data = urllib.request.urlopen(GW + '/api/image?' + q, timeout=60).read()
            dst = out / f'{name}_{seed}_{k}.png'; dst.write_bytes(data); saved.append(dst.name)
        picks = json.loads(picks_f.read_text()) if picks_f.exists() else {}   # re-read: picks may be edited mid-run
        picks.setdefault(slug, {})[name] = saved[0]
        print(name, *saved, flush=True)
        picks_f.write_text(json.dumps(picks, indent=1))

if __name__ == '__main__':
    main()
