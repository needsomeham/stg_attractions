# Lucas & Desi explore St. George

A Christmas 2026 gift: a guide to twelve places around St. George, Utah, for Lucas (age 1) and his
parents. Every place has a page for the grown-ups (history, numbers, fees, parking, toddler tips)
and an illustrated picture book for Lucas, starring Desi the desert tortoise.

Live site: https://needsomeham.github.io/stg_attractions/

## How it's built
- `src/content/places/*.md`: one grown-up guide per place (YAML front matter + sections).
- `src/stories/*.json`: Lucas's picture books. Each page has its text, a cue for the parents and
  the illustration prompt (`DESI` stands in for her fixed character description).
- `src/order.json`: the order places appear in.
- `build.mjs`: a small dependency-light static site generator; `npm run build` writes `dist/`.
- `src/site.css`, `src/site.js`, `src/sw.js`: styles, the book viewer, passport stamps, Spot it!
  checklists and offline support.
- Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

## Preview locally
```
npm install
npm run dev        # http://localhost:4321/stg_attractions/
```

## Illustrations
Generated locally on an RTX 5080 with Qwen-Image through the LME Image Studio gateway.
```
python tools/gen_art.py <slug> [cover p1 ...] [--count 2]   # candidates -> art/raw/<slug>/ (not committed)
# edit art/picks.json to choose a candidate, then:
python tools/publish_art.py <slug>                         # -> public/img/<slug>/*.webp
```

What makes a good book page (learned the hard way):
- Every book needs a tiny plot: something to find, fix or reach, a refrain that repeats, and a happy ending.
- Prompts start with the action and the camera angle, and `DESI` comes last. With Desi first, every page gets the same pose.
- Look at every picture beside its words. Check counts, stray people or lettering, and that nothing shown contradicts the cue.
- Two pictures were finished by hand after generation: the dinosaur footprints (`dinosaur-discovery-site` p1) and the
  five towers (`kolob-canyons` p5). Regenerating those pages loses that work.

## Adding a place
1. Write `src/content/places/<slug>.md` in the same format as the others.
2. Write `src/stories/<slug>.json`, generate and publish its art.
3. Add the slug to `src/order.json`, then build.
