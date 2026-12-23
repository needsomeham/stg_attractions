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

### Read-together books
The book should teach Lucas about the place, not just show it. Sand Hollow is the model. Each page in the JSON has:
- `text`: the story, read aloud. Something true about the place happens in the plot (why wet sand sticks, where the lake came from).
- `do`: "Try it", one thing to touch, find, count or copy right there. Keep it safe and possible with a one-year-old.
- `why`: a short note for grown-ups. Place facts come from the already-checked guide for that place.

The story's `backdrop` replaces the word `BACKDROP` in its prompts. Always use it: a plain "lake" or "river" comes back
with forest behind it, and this is red rock country. Say "golden" sand when it falls or melts; red sand looks like blood.

`LIZARD` in a prompt is Desi's friend. Books end with a drawing in Desi's little drawing book: Desi draws treasures and never
takes rocks, sand or feathers home. Older books with only `text` and `cue` still work.

## Adding a place
1. Write `src/content/places/<slug>.md` in the same format as the others.
2. Write `src/stories/<slug>.json`, generate and publish its art.
3. Add the slug to `src/order.json`, `PICK`, `QUICK`, `STICKERS` and `CLOTH` in `build.mjs`, then build.

## The places page

`/places/` shows every place as a sticker, sized so all twelve fit on one phone screen. The few-word description and the
filter tags for each place live in `PICK` in `build.mjs` (stroller comes from `stroller: "yes"`, "Best in <month>" from
`bestSeasons`). Keep descriptions under about 17 letters so they stay on one line. The home page shows the same stickers.

## Book pictures: things the image model can't draw

- Three-toed dinosaur tracks always come out as paw prints. Ask for bare, empty rock and draw the tracks on afterwards.
- "Holding" a crayon or a foot brings in a human hand. Say "Crayons lie in the grass" or "one front leg raised".

## A place's page

Phone first: a quick-look strip (drive, stay, cost, stroller, shade, bathrooms), then three tabs. `#lucas` and `#story` in
the address open that tab.
- Every bullet under "Plan your visit" and "With Lucas" must start with a bold lead (`- **Parking:** ...`). The lead becomes
  a row that opens on tap. The build stops if one is missing.
- Leads about safety or closures (see `WATCH` in `build.mjs`) stay open in the yellow box, so name them plainly.
- The short cost and bathroom answers in the strip are in `QUICK` in `build.mjs`. Update them when the details change.

## The map page

Both maps are real geography painted in the book style. `python tools/make_map.py` draws them from OpenStreetMap
(roads, rivers, lakes, parks) and real elevation, and lays Desi's footprints along the actual drive from downtown to
each place, using the `lat`/`lng` in each place's front matter. Add `--fetch` to download fresh map data (needed on a
new computer; the downloads live in the uncommitted `art/raw/map`).

- Moved or added a place? Fix its `lat`/`lng`, rerun `make_map.py`, and set where its sticker sits in `STICKERS` in `build.mjs`.
- The stickers come from `tools/gen_stickers.py` (GPU), then `tools/gen_stickers.py --cut` makes the die-cut outline.
- The OpenStreetMap credit under the maps is required by its licence. Keep it.
