// Static site builder for Lucas's St. George guide.
// node build.mjs  ->  dist/
// Content: src/content/places/*.md (grown-up guides) + src/stories/*.json (Lucas's books)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import YAML from 'yaml';
import crypto from 'node:crypto';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE ?? '/stg_attractions/';
const OUT = path.join(ROOT, 'dist');
const SITE = 'Lucas & Desi Explore St. George';
const ORIGIN = process.env.ORIGIN ?? 'https://needsomeham.github.io';
const md5 = b => crypto.createHash('md5').update(b).digest('hex').slice(0, 8);

const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const url = p => BASE + p.replace(/^\//, '');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const write = (p, s) => { if (p.endsWith('index.html')) pageUrls.add(url(p.replace(/index\.html$/, ''))); const f = path.join(OUT, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const exists = p => fs.existsSync(path.join(ROOT, p));
// Asset URLs carry a content hash, so the offline cache can keep images across deploys
// and only refetch the ones that actually changed.
const hashes = {};
const asset = p => {
  if (!(p in hashes)) { const f = path.join(ROOT, 'public', p); hashes[p] = fs.existsSync(f) ? md5(fs.readFileSync(f)) : '0'; }
  return `${url(p)}?h=${hashes[p]}`;
};
const CSS = `${url('site.css')}?h=${md5(read('src/site.css'))}`;
const JS = `${url('site.js')}?h=${md5(read('src/site.js'))}`;
const pageUrls = new Set();   // every HTML page: precached for offline
const media = new Set();   // book pictures: saved when a book is opened, or all at once

// ---------- load content ----------
function parsePlace(file) {
  const raw = read(`src/content/places/${file}`).replace(/\r\n/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`No front matter in ${file}`);
  const data = YAML.parse(m[1]);
  const sections = {};
  for (const part of m[2].split(/^## /m).slice(1)) {
    const nl = part.indexOf('\n');
    sections[part.slice(0, nl).trim().toLowerCase()] = part.slice(nl + 1).trim();
  }
  return { ...data, sections };
}
const sec = (p, name) => p.sections[name] ?? '';
const bullets = md => md.split('\n').filter(l => /^\s*[-*] /.test(l)).map(l => l.replace(/^\s*[-*] /, '').trim());

const places = fs.readdirSync(path.join(ROOT, 'src/content/places')).filter(f => f.endsWith('.md')).map(parsePlace);
const stories = {};
for (const p of places) {
  const f = `src/stories/${p.slug}.json`;
  if (exists(f)) stories[p.slug] = JSON.parse(read(f));
}
const order = JSON.parse(read('src/order.json'));
places.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));

const img = (slug, name) => asset(`img/${slug}/${name}.webp`);
const coverOf = p => (stories[p.slug] && exists(`public/img/${p.slug}/cover.webp`)) ? img(p.slug, 'cover') : asset('img/site/desi.webp');

// ---------- layout ----------
const nav = active => `
<header class="top">
  <a class="brand" href="${url('')}"><img src="${asset('img/site/desi-head.webp')}" alt="" width="40" height="40"><span>Lucas &amp; Desi</span></a>
  <nav>
    <a href="${url('places/')}"${active === 'places' ? ' aria-current="page"' : ''}>Places</a>
    <a href="${url('map/')}"${active === 'map' ? ' aria-current="page"' : ''}>Map</a>
    <a href="${url('passport/')}"${active === 'passport' ? ' aria-current="page"' : ''}>Passport</a>
  </nav>
</header>`;

const footer = () => `
<footer class="foot band">
  <img src="${asset('img/site/desi.webp')}" alt="" width="96" height="96">
  <p>Made with love for Lucas, Christmas 2026.<br>Facts last checked December 2026. Fees, hours and road conditions change, so check the official links before a big trip.</p>
</footer>`;

const page = ({ title, desc = '', body, active = '', bodyClass = '', head = '', theme = '<meta name="theme-color" content="#7cc3e8">' }) => `<!doctype html>
<html lang="en">
<head>
<noscript><style>.panel[hidden]{display:grid!important}.tabs{display:none!important}</style></noscript>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="noindex">
${theme}
<link rel="manifest" href="${url('manifest.webmanifest')}">
<link rel="icon" href="${url('img/site/icon-192.png')}">
<link rel="apple-touch-icon" href="${url('img/site/icon-192.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;700;800&family=Nunito:ital,wght@0,400;0,600;0,800;1,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${CSS}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${ORIGIN}${url('img/site/og.jpg')}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${head}
</head>
<body class="${bodyClass}">
${body}
<script>window.BASE=${JSON.stringify(BASE)};window.PLACES=${JSON.stringify(places.map(p => ({ slug: p.slug, title: p.title, cover: coverOf(p) })))};</script>
<script src="${JS}" defer></script>
</body>
</html>`;

// ---------- home ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Mar-May (spring blooms)" -> { months: [2,3,4], why: 'spring blooms' }. Year-round entries are skipped:
// the badge should mean "this is a particularly good month", not "always fine".
function seasons(p) {
  const list = Array.isArray(p.bestSeasons) ? p.bestSeasons : [p.bestSeasons].filter(Boolean);
  return list.flatMap(str => {
    if (/year-round/i.test(str)) return [];
    const m = str.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*(?:\s*-\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?/);
    if (!m) return [];
    const a = MONTHS.indexOf(m[1]), b = m[2] ? MONTHS.indexOf(m[2]) : a;
    const months = []; for (let k = a; ; k = (k + 1) % 12) { months.push(k); if (k === b) break; }
    return [{ months, why: (str.match(/\(([^)]+)\)/) || [])[1] || '' }];
  });
}
const mapArt = name => asset(`img/map/${name}.webp`);
const STICKERS = {
  'snow-canyon': { name: 'Snow Canyon', at: [13, 45] },
  'pine-valley': { name: 'Pine Valley', at: [41, 15] },
  'red-reef-trail': { name: 'Red Reef', at: [32, 54] },
  'sand-hollow': { name: 'Sand Hollow', at: [55, 84] },
  'kolob-canyons': { name: 'Kolob Canyons', at: [72, 18] },
  zion: { name: 'Zion', at: [88, 42] },
  'town-square': { name: 'Town Square', at: [29, 42] },
  'pioneer-park': { name: 'Pioneer Park', at: [32, 13] },
  'red-hills-desert-garden': { name: 'Desert Garden', at: [64, 14] },
  'dinosaur-discovery-site': { name: 'Dinosaurs', at: [86, 64] },
  tonaquint: { name: 'Tonaquint', at: [13, 66] },
  'thunder-junction': { name: 'Thunder Junction', at: [41, 84] },
};

// The picker: every place as a sticker, all on one phone screen. "what" is the few-word answer to "what's there?".
// Buttons light up the matching stickers and leave the rest in place, so nothing jumps around.
const PICK = {
  'town-square': { what: 'Carousel, museum', is: ['free', 'splash', 'indoors'] },
  'pioneer-park': { what: 'Rocks to climb', is: ['free'] },
  'red-hills-desert-garden': { what: 'Cactus and fish', is: ['free', 'animals', 'dinos'] },
  'thunder-junction': { what: 'Train and slides', is: ['free', 'splash', 'dinos'] },
  tonaquint: { what: 'Ducks and turtles', is: ['free', 'animals'] },
  'dinosaur-discovery-site': { what: 'Real footprints', is: ['indoors', 'dinos'] },
  'snow-canyon': { what: 'Lava and red sand', is: [] },
  'red-reef-trail': { what: 'Creek, waterfall', is: ['splash'] },
  'sand-hollow': { what: 'Beach and castles', is: ['splash'] },
  'kolob-canyons': { what: 'Red rock fingers', is: [] },
  'pine-valley': { what: 'Pines and snow', is: ['free'] },
  zion: { what: 'Walls and a river', is: ['animals'] },
};
const FILTERS = [['now', 'Good right now'], ['free', 'Free'], ['stroller', 'Stroller'], ['splash', 'Splashing'], ['animals', 'Animals'], ['dinos', 'Dinosaurs'], ['indoors', 'Indoors']];
const byDrive = [...places].sort((a, z) => a.driveMinutes - z.driveMinutes);
const inTown = byDrive.filter(p => p.driveMinutes < 15);
const outTown = byDrive.filter(p => p.driveMinutes >= 15);
const tile = p => {
  const is = [...PICK[p.slug].is, ...(p.stroller === 'yes' ? ['stroller'] : [])];
  return `
      <a class="tile map-pin" href="${url(`places/${p.slug}/`)}" data-slug="${p.slug}" data-is="${is.join(' ')}" data-seasons="${esc(JSON.stringify(seasons(p)))}">
        <img src="${mapArt(p.slug)}" alt="" width="360" height="360"><b>${esc(STICKERS[p.slug].name)}</b><span>${PICK[p.slug].what}</span><small>${p.driveMinutes ? `${p.driveMinutes} min` : '0 min'}</small></a>`;
};
const picker = ({ filters = false, level = 'h2' } = {}) => `<div class="picker">
    ${filters ? `<div class="chips" role="group" aria-label="Show places that are">${FILTERS.map(([k, t]) => `<button class="chip" type="button" data-pick="${k}" aria-pressed="false">${t}</button>`).join('')}</div>
    <p class="pick-note" role="status"></p>` : ''}
    <div class="tile-groups">
    <section><${level}>Right in town</${level}><div class="tiles">${inTown.map(tile).join('')}</div></section>
    <section><${level}>A drive away</${level}><div class="tiles">${outTown.map(tile).join('')}</div></section>
    </div>
  </div>`;

const home = page({
  title: SITE,
  desc: 'A guide to St. George, Utah for Lucas and his grown-ups, with picture books for every stop.',
  active: 'home',
  bodyClass: 'home',
  body: `${nav('home')}
<main>
<section class="hero">
  <img class="hero-art" src="${asset('img/site/hero.webp')}" alt="Desi the desert tortoise looking out over the red cliffs of St. George" width="1600" height="900">
  <div class="hero-text">
    <h1>Lucas &amp; Desi explore St.&nbsp;George</h1>
    <p>Twelve adventures around St. George, each with a guide for the grown-ups and a picture book for Lucas.</p>
    <a class="btn" href="${url('places/')}">Pick an adventure</a>
  </div>
</section>

<section class="band hello textured">
  <img src="${asset('img/site/desi-wave.webp')}" alt="Desi waving hello" width="320" height="320">
  <div>
    <h2>Hi Lucas! I'm Desi.</h2>
    <p>I'm a desert tortoise, and the red hills around your house are my home too. Desert tortoises have lived here for a very, very long time, longer than the roads and the houses and even the pioneers. I know all the best places: where the ducks swim, where the dinosaurs walked, and where the sand is soft and red.</p>
    <p>Grab your grown-ups. Let's go see!</p>
  </div>
</section>

<section class="band how">
  <h2>How this guide works</h2>
  <ol class="steps">
    <li><span class="art"><img src="${asset('img/site/step-read.webp')}" alt="" loading="lazy" width="600" height="400"></span><strong>Grown-ups read up</strong><span>Each place has the story behind it, the numbers worth knowing, and the practical stuff: fees, parking, shade, bathrooms, and toddler-sized trails.</span></li>
    <li><span class="art"><img src="${asset('img/site/step-book.webp')}" alt="" loading="lazy" width="600" height="400"></span><strong>Read Lucas's book</strong><span>A short picture book for every place. Read it at home before you go, then open it on your phone at the spot and find things together.</span></li>
    <li><span class="art"><img src="${asset('img/site/step-stamp.webp')}" alt="" loading="lazy" width="600" height="400"></span><strong>Collect a stamp</strong><span>Tap "We went here!" to stamp Lucas's passport with the date and a little memory of the day.</span></li>
  </ol>
  <div class="save-all" id="save-all" hidden>
    <div><strong>Heading somewhere with no signal?</strong><p>Save every book on this phone so they open anywhere. Adding the site to the home screen keeps them saved longest.</p></div>
    <button class="btn ghost" type="button" id="save-all-btn">Save every book</button>
  </div>
</section>

<section class="band places textured" id="places">
  <h2>Pick an adventure</h2>
  <p class="passport-progress" hidden></p>
  ${picker({ level: 'h3' })}
</section>

<section class="band note textured" id="note">
  <div class="letter">
    <h2>A note for Lucas</h2>
    <p>Merry Christmas, little buddy. You live in one of the most beautiful corners of the whole world: red rocks, black lava, white cliffs, and a sky that goes on forever. I made you this guide so you and your mom and dad can go find it all, one adventure at a time.</p>
    <p>Some day you'll be too big for picture books. I hope you never get too big for adventures.</p>
    <p class="sign">Love,<br>Uncle Jacob</p>
  </div>
</section>
</main>
${footer()}`,
});
write('index.html', home);

// ---------- places ----------
write('places/index.html', page({
  title: `Places · ${SITE}`,
  desc: 'All twelve adventures around St. George at a glance.',
  active: 'places',
  body: `${nav('places')}
<main class="band places-page">
  <h1>Where to today?</h1>
  ${picker({ filters: true })}
</main>
${footer()}`,
}));

// ---------- place pages ----------
// Cloth colour of each book's cover board.
const CLOTH = {
  'town-square': '#8c3b4a', 'pioneer-park': '#b4512d', tonaquint: '#2f7a78', 'red-hills-desert-garden': '#34406e',
  'thunder-junction': '#b23a2e', 'dinosaur-discovery-site': '#4f7a4a', 'snow-canyon': '#a2492a', 'red-reef-trail': '#2f7f94',
  'sand-hollow': '#27699a', zion: '#96402b', 'kolob-canyons': '#a83c2c', 'pine-valley': '#2f5f4c',
};
// The quick-look strip: the few words a parent needs before anything else. Drive, time, stroller and shade come from the
// front matter; cost and bathrooms are shortened by hand here (the full details are one tap away in the Plan tab).
const QUICK = {
  'town-square': ['Free park', 'Yes'], 'pioneer-park': ['Free', 'Yes'], tonaquint: ['Free', 'Not always'],
  'red-hills-desert-garden': ['Free', 'Check first'], 'thunder-junction': ['Free, train $2', 'Yes'],
  'dinosaur-discovery-site': ['$10, Lucas free', 'Yes'], 'snow-canyon': ['$15 a car', 'Yes'], 'red-reef-trail': ['$5 a car', 'Pit toilets'],
  'sand-hollow': ['$25 a car', 'Yes'], zion: ['$35 a car', 'Yes'], 'kolob-canyons': ['$35 a car', 'Yes'], 'pine-valley': ['Free', 'Plan ahead'],
};
const strollerLabel = { yes: 'Yes', partly: 'In parts', no: 'Use a carrier' };
const shadeLabel = { little: 'A little', some: 'Some', lots: 'Lots' };
const ICON = Object.fromEntries(Object.entries({
  drive: '<path d="M3 16v-4l2.2-5A2 2 0 0 1 7 6h10a2 2 0 0 1 1.8 1L21 12v4M3 12h18M3 16h18v2.5h-3V16M3 16v2.5h3V16"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  cost: '<path d="M3 8a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a2 2 0 0 0 0 4v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a2 2 0 0 0 0-4zM14 7v2.500M14 11v2M14 15v2"/>',
  stroller: '<path d="M4 11a8 8 0 0 1 8-7v7zM4 11h14l2.500-5H22M18 11c0 4-3 6-7 6s-7-2-7-6"/><circle cx="7.500" cy="20" r="1.500"/><circle cx="15" cy="20" r="1.500"/>',
  shade: '<path d="M12 21V11M12 15l3-2.500M12 3a5.500 5.500 0 0 0-5.300 4A4.200 4.200 0 0 0 7.500 15h9a4.200 4.200 0 0 0 .8-8A5.500 5.500 0 0 0 12 3z"/>',
  bath: '<path d="M7 11V4.500h9V11M5 11h14a7 7 0 0 1-5 6.700V21H9v-3.500A7 7 0 0 1 5 11z"/>',
}).map(([k, d]) => [k, `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`]));

// Every bullet in "Plan your visit" and "With Lucas" starts with a bold lead ("**Parking:** ..."). The lead becomes the
// row's title; anything about safety stays open as a note instead of hiding in a row.
const rowsOf = md => bullets(md).map(l => {
  const m = l.match(/^\*\*(.+?)\*\*\s*(.*)$/);
  if (!m) throw new Error(`Bullet needs a bold lead: ${l.slice(0, 60)}`);
  const colon = /[:.]$/.test(m[1]);
  // "**Cell service** is unreliable" reads as one sentence, so keep the lead in the text
  return { lead: m[1].replace(/[:.]$/, ''), text: colon || /^\(/.test(m[2]) ? m[2] : `${m[1]} ${m[2]}` };
});
const WATCH = /safety|edges|caution|hot sand|altitude|closed|closures to know|before you swim|flash flood/i;
const plain = md => marked.parseInline(md).replace(/<[^>]+>/g, '');
const rowHtml = ({ lead, text, open }) => {
  const parts = [].concat(text).filter(Boolean);
  return `<details class="row"${open ? ' open' : ''}><summary><b>${esc(lead)}</b><span>${plain(parts[0])}</span></summary>${parts.map(t => `<p>${marked.parseInline(t)}</p>`).join('')}</details>`;
};
const watchHtml = rows => rows.length ? `<div class="watch"><h3>Good to know first</h3>${rows.map(r => `<p><b>${esc(r.lead)}.</b> ${marked.parseInline(r.text)}</p>`).join('')}</div>` : '';
// Pull out the rows that answer the same question as a front-matter fact, so each question has one row.
const merge = (rows, re, lead, ...facts) => {
  const same = rows.filter(r => re.test(r.lead));
  same.forEach(r => rows.splice(rows.indexOf(r), 1));
  const text = [...facts, ...same.map(r => r.text)].filter(Boolean);
  return text.length ? [{ lead, text }] : [];
};

function numbers(md) {
  return bullets(md).map(b => {
    const m = b.match(/^\*\*(.+?)\*\*\s*[-–—:]?\s*(.*)$/);
    return m ? `<li><b>${marked.parseInline(m[1])}</b><span>${marked.parseInline(m[2])}</span></li>` : `<li><span>${marked.parseInline(b)}</span></li>`;
  }).join('');
}

places.forEach((p, i) => {
  const story = stories[p.slug];
  const prev = places[(i - 1 + places.length) % places.length];
  const next = places[(i + 1) % places.length];
  const spot = bullets(sec(p, 'things lucas can spot'));
  const [cost, baths] = QUICK[p.slug];
  const quick = [
    ['drive', 'Drive', p.driveMinutes ? `${p.driveMinutes} min` : 'Downtown'],
    ['time', 'Stay', p.timeNeeded.replace(/\s*\(.*\)/, '').replace(/ minutes/, ' min').replace(/(\d) hours?$/, '$1 hr').replace(/(\d)-(\d)/g, '$1–$2').replace(/min-/, 'min–')],
    ['cost', 'Cost', cost],
    ['stroller', 'Stroller', strollerLabel[p.stroller]],
    ['shade', 'Shade', shadeLabel[p.shade]],
    ['bath', 'Bathrooms', baths],
  ];
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(p.mapsQuery || `${p.title}, ${p.town}, Utah`)}`;
  const seasonsText = Array.isArray(p.bestSeasons) ? p.bestSeasons.join(', ') : p.bestSeasons;

  const plan = rowsOf(sec(p, 'plan your visit')), kid = rowsOf(sec(p, 'with lucas'));
  const take = (rows, re) => { const hit = rows.filter(r => re.test(r.lead)); hit.forEach(r => rows.splice(rows.indexOf(r), 1)); return hit; };
  const planWatch = take(plan, WATCH), kidWatch = take(kid, WATCH);
  const planRows = [
    { lead: 'When to go', text: [`**${seasonsText}.** ${p.bestTime}`], open: true },
    ...merge(plan, /^getting there$/i, 'Getting there'),
    ...merge(plan, /^(cost|fees?|tickets)$/i, 'Cost', p.cost, p.reservations && `**Reservations:** ${p.reservations}`),
    ...merge(plan, /^hours$/i, 'Hours', p.hours),
    ...merge(plan, /^parking$/i, 'Parking', p.parking),
    ...plan,
    { lead: 'Water and dogs', text: [`**Water:** ${p.water}`, `**Dogs:** ${p.dogs}`] },
  ];
  const kidRows = [
    ...merge(kid, /^(stroller|carrier vs stroller|carrier, not stroller|stroller or carrier)$/i, 'Stroller or carrier', p.strollerNote),
    ...merge(kid, /^bathrooms$/i, 'Bathrooms', p.restrooms, p.changingTable && `**Changing table:** ${p.changingTable}`),
  ];
  kidRows.unshift(...kid);
  const story1 = marked.lexer(sec(p, 'the story')).filter(t => t.type !== 'space');
  const paras = story1.map(t => marked.parser([t]));

  const body = `${nav('places')}
<main class="place" data-slug="${p.slug}">
<section class="place-hero">
  <span class="art"><img src="${coverOf(p)}" alt="" width="1600" height="1000"></span>
  <div class="place-hero-text">
    <p class="crumb"><a href="${url('places/')}">All places</a> · ${esc(p.town)}</p>
    <h1>${esc(p.title)}</h1>
    <p class="tagline">${esc(p.tagline)}</p>
    <div class="actions">
      ${story ? `<a class="btn" href="${url(`places/${p.slug}/book/`)}">Read Lucas's book</a>` : ''}
      <a class="btn ghost" href="${directions}" rel="noopener" target="_blank">Directions</a>
    </div>
  </div>
</section>

<section class="band quick">
  <dl>${quick.map(([k, t, v]) => `<div>${ICON[k]}<dt>${t}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
</section>

<div class="tabs" role="tablist" aria-label="${esc(p.title)}">
  ${[['plan', 'Plan'], ['lucas', 'With Lucas'], ['story', 'The story']].map(([k, t], n) => `<button type="button" role="tab" id="tab-${k}" aria-controls="${k}" aria-selected="${n === 0}"${n ? ' tabindex="-1"' : ''}>${t}</button>`).join('')}
</div>

<section class="band panel" role="tabpanel" id="plan" aria-labelledby="tab-plan">
  <div>
    ${watchHtml(planWatch)}
    <div class="rows">${planRows.map(rowHtml).join('')}</div>
  </div>
  <aside>
    <h2>Don't miss</h2>
    <ul class="ticks">${bullets(sec(p, "don't miss")).map(x => `<li>${marked.parseInline(x)}</li>`).join('')}</ul>
    <details class="row"><summary><b>Links</b><span>Official site and more</span></summary>
    <ul class="links">
      <li><a href="${esc(p.officialUrl)}" rel="noopener" target="_blank">Official website</a></li>
      ${(p.links || []).map(l => `<li><a href="${esc(l.url)}" rel="noopener" target="_blank">${esc(l.label)}</a></li>`).join('')}
    </ul></details>
    <p class="checked">Last checked ${esc(p.lastChecked)}.</p>
  </aside>
</section>

<section class="band panel" role="tabpanel" id="lucas" aria-labelledby="tab-lucas" hidden>
  <div>
    ${watchHtml(kidWatch)}
    <div class="rows">${kidRows.map(rowHtml).join('')}</div>
  </div>
  ${spot.length ? `<div class="spot">
    <h2>Spot it!</h2>
    <p>Tap each one when Lucas sees it.</p>
    <ul>${spot.map((s, k) => `<li><label><input type="checkbox" id="spot-${p.slug}-${k}"> <span>${marked.parseInline(s)}</span></label></li>`).join('')}</ul>
    <button class="link-btn" type="button" id="spot-reset">Start over for next visit</button>
  </div>` : ''}
</section>

<section class="band panel" role="tabpanel" id="story" aria-labelledby="tab-story" hidden>
  <aside class="numbers">
    <h2>By the numbers</h2>
    <ul>${numbers(sec(p, 'by the numbers'))}</ul>
  </aside>
  <article class="prose">
    <h2>The story</h2>
    ${paras.slice(0, 2).join('')}
    ${paras.length > 2 ? `<details class="more"><summary>Keep reading</summary>${paras.slice(2).join('')}</details>` : ''}
  </article>
</section>

<section class="band went">
  <p>Been here?</p>
  <button class="btn stamp-btn" type="button" id="stamp-${p.slug}">We went here!</button>
</section>

<nav class="band pager">
  <a href="${url(`places/${prev.slug}/`)}"><small>Previous</small>${esc(prev.title)}</a>
  <a href="${url(`places/${next.slug}/`)}"><small>Next</small>${esc(next.title)}</a>
</nav>
</main>
<dialog id="stamp-dialog">
  <form method="dialog">
    <h2>Stamp the passport</h2>
    <label for="stamp-date">When did you go?</label>
    <input type="date" id="stamp-date" required>
    <label for="stamp-note">A little memory (optional)</label>
    <textarea id="stamp-note" rows="3" placeholder="Lucas laughed at the ducks..."></textarea>
    <div class="actions"><button class="btn" value="save" id="stamp-save">Stamp it</button><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div>
  </form>
</dialog>
${footer()}`;
  write(`places/${p.slug}/index.html`, page({ title: `${p.title} · ${SITE}`, desc: p.tagline, body, active: 'places' }));

  // ---------- book ----------
  if (story) {
    const pages = [
      { cover: true, img: img(p.slug, 'cover'), text: story.title },
      ...story.pages.map((pg, k) => ({ img: img(p.slug, `p${k + 1}`), text: pg.text, cue: pg.cue, do: pg.do, why: pg.why })),
      { end: true, img: asset('img/site/desi-wave.webp'), text: story.end || 'The end. Bye-bye! See you next time, Lucas!' },
    ];
    pages.forEach(pg => media.add(pg.img));
    const bookBody = `
<main class="book${story.pages.some(pg => pg.do) ? ' long' : ''}" data-slug="${p.slug}" style="--cloth:${CLOTH[p.slug] ?? '#b4512d'}">
  <div class="book-bar">
    <a class="book-x" href="${url(`places/${p.slug}/`)}" aria-label="Back to ${esc(p.title)}">&larr;</a>
    <span class="book-count" aria-live="polite"></span>
    <button class="book-full" type="button" id="book-full" aria-label="Full screen">⤢</button>
  </div>
  <div class="board"><div class="pages">
  ${pages.map((pg, k) => `
    <section class="bpage${pg.cover ? ' cover' : ''}${pg.end ? ' end' : ''}" data-i="${k}"${k ? ' hidden' : ''}>
      <div class="bimg"><img src="${pg.img}" alt="" ${k > 1 ? 'loading="lazy"' : ''} width="1200" height="800"></div>
      <div class="btext">
        ${pg.cover ? `<small>A book for Lucas</small><h1>${esc(pg.text)}</h1>` : `<p>${esc(pg.text)}</p>`}
        ${pg.cue ? `<p class="cue">${esc(pg.cue)}</p>` : ''}
        ${pg.do ? `<div class="try"><b>Try it</b><span>${esc(pg.do)}</span></div>` : ''}
        ${pg.why ? `<details class="why"><summary>More for grown-ups</summary><p>${esc(pg.why)}</p></details>` : ''}
        ${pg.end ? `<button class="btn stamp-btn" type="button" id="stamp-end-${p.slug}">We went here! Stamp it</button>` : ''}
      </div>
    </section>`).join('')}
  </div></div>
  <button class="turn prev" type="button" id="turn-prev" aria-label="Previous page"></button>
  <button class="turn next" type="button" id="turn-next" aria-label="Next page"></button>
</main>
<dialog id="stamp-dialog">
  <form method="dialog">
    <h2>Stamp the passport</h2>
    <label for="stamp-date">When did you go?</label>
    <input type="date" id="stamp-date" required>
    <label for="stamp-note">A little memory (optional)</label>
    <textarea id="stamp-note" rows="3"></textarea>
    <div class="actions"><button class="btn" value="save" id="stamp-save">Stamp it</button><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div>
  </form>
</dialog>`;
    write(`places/${p.slug}/book/index.html`, page({ title: `${story.title} · Lucas's book`, desc: `A picture book for Lucas about ${p.title}.`, body: bookBody, bodyClass: 'book-body',
      theme: '<meta name="theme-color" content="#ead9c3" media="(prefers-color-scheme:light)">\n<meta name="theme-color" content="#3a2a22" media="(prefers-color-scheme:dark)">' }));
  }
});

// ---------- passport ----------
write('passport/index.html', page({
  title: `Lucas's passport · ${SITE}`,
  active: 'passport',
  body: `${nav('passport')}
<main class="band passport">
  <h1>Lucas's adventure passport</h1>
  <p class="lede">Every place you visit gets a stamp. Stamps are saved on this phone or computer.</p>
  <p class="passport-count"></p>
  <div class="stamps" id="stamps"></div>
  <div class="save-all" id="save-all" hidden>
    <div><strong>Heading somewhere with no signal?</strong><p>Save every book on this phone so they open anywhere. Adding the site to the home screen keeps them saved longest.</p></div>
    <button class="btn ghost" type="button" id="save-all-btn">Save every book</button>
  </div>
  <details class="backup">
    <summary>Move stamps to another phone</summary>
    <p>Copy this code on the old phone, then paste it on the new one.</p>
    <textarea id="backup-code" rows="3" readonly></textarea>
    <div class="actions"><button class="btn ghost" type="button" id="backup-copy">Copy code</button></div>
    <label for="restore-code">Paste a code here</label>
    <textarea id="restore-code" rows="3"></textarea>
    <div class="actions"><button class="btn ghost" type="button" id="restore-btn">Load stamps</button></div>
  </details>
</main>
${footer()}`,
}));

// ---------- map ----------
// Two storybook maps painted from real geography by tools/make_map.py (boxes must match MAPS there).
// Each red pin is the place's true spot; "at" is where its sticker sits, in % of the map, tied to the pin by a string.
const DOWNTOWN = { lat: 37.1077, lng: -113.5842 };
const MAPS = {
  region: { n: 37.515, s: 36.985, w: -113.79, e: -112.87, h: 1302, label: 'Illustrated map of the drives around St. George' },
  town: { n: 37.131, s: 37.063, w: -113.632, e: -113.518, h: 1346, label: 'Illustrated map of St. George' },
};
function storyMap(id, list, { words = '', extra = '', extraPins = [] }) {
  const m = MAPS[id];
  const pct = (lat, lng) => [(lng - m.w) / (m.e - m.w) * 100, (m.n - lat) / (m.n - m.s) * 100];
  const stops = [...list.map(p => ({ ...STICKERS[p.slug], xy: pct(p.lat, p.lng), p })), ...extraPins.map(e => ({ ...e, xy: pct(e.lat, e.lng) }))];
  const X = v => (v * 18).toFixed(1), Y = v => (v * m.h / 100).toFixed(1);
  const strings = stops.map(({ xy: [x, y], at: [a, b] }) => `<path class="string" d="M${X(x)},${Y(y)} Q${X((x + a) / 2 + (b - y) * .12)},${Y((y + b) / 2 - (a - x) * .12)} ${X(a)},${Y(b)}"/>`).join('');
  const pins = stops.map(({ xy: [x, y] }) => `<circle class="spot-pin" cx="${X(x)}" cy="${Y(y)}" r="15"/>`).join('');
  const links = stops.map(({ p, name, at, href, img: src, note, round }) => `
    <a class="sticker map-pin${round ? ' round' : ''}" style="left:${at[0]}%;top:${at[1]}%" href="${href ?? url(`places/${p.slug}/`)}"${p ? ` data-slug="${p.slug}"` : ''}>
      <img src="${src ?? mapArt(p.slug)}" alt="" width="360" height="360"><b>${esc(name)}</b><small>${note ?? (p.driveMinutes ? `${p.driveMinutes} min` : 'Downtown')}</small></a>`).join('');
  return `<div class="storymap" id="map-${id}">
    <img class="storymap-art" src="${mapArt(id)}" alt="${esc(m.label)}" width="1800" height="${m.h}">
    <svg class="storymap-ink" viewBox="0 0 1800 ${m.h}" aria-hidden="true">${words}${strings}${pins}</svg>
    ${extra}${links}
  </div>`;
}
const shield = (x, y, t) => `<g class="shield"><rect x="${x - 38}" y="${y - 25}" width="76" height="50" rx="16"/><text x="${x}" y="${y + 12}">${t}</text></g>`;
const compass = (x, y) => `<g class="compass" transform="translate(${x} ${y})"><circle r="58"/><path class="n" d="M0-50 15 0H-15Z"/><path class="s" d="M0 50 15 0H-15Z"/><text y="-70">N</text></g>`;
const scale = (x, y, w, t) => `<g class="scale"><path d="M${x} ${y - 12}v24M${x} ${y}h${w}M${x + w} ${y - 12}v24"/><text x="${x + w / 2}" y="${y - 24}">${t}</text></g>`;
write('map/index.html', page({
  title: `Map · ${SITE}`,
  desc: 'Desi\'s storybook map of St. George, Utah, drawn from the real roads, rivers and mountains.',
  active: 'map',
  body: `${nav('map')}
<main class="band map-page">
  <h1>Desi's adventure map</h1>
  <p class="lede">These are the real roads, rivers and mountains around home. Follow Desi's little red footprints from downtown, then tap a sticker to open that place. Places you've visited get a golden star.</p>
  <h2>Big adventures</h2>
  ${storyMap('region', outTown, {
    words: `<path id="pvm" d="M650 650Q850 560 990 330" fill="none"/><text class="land minor"><textPath href="#pvm" startOffset="50%">Pine Valley Mountains</textPath></text>
      <text class="water minor" x="640" y="1048">Virgin River</text><text class="town-name minor" x="1085" y="850">Hurricane</text><text class="town-name minor" x="150" y="395">Veyo</text>
      ${shield(915, 610, '15')}${shield(1265, 790, '9')}${shield(312, 112, '18')}${compass(130, 170)}${scale(1330, 1190, 356, '10 miles')}`,
    extra: `<img class="balloon" src="${mapArt('balloon')}" alt="" width="360" height="360">`,
    extraPins: [{ name: 'In town', note: 'Six more places', lat: DOWNTOWN.lat, lng: DOWNTOWN.lng, at: [15, 86], round: true, href: '#in-town', img: asset('img/site/desi-head.webp') }],
  })}
  <h2 id="in-town">Right in town</h2>
  <p class="lede">All six are within about ten minutes of downtown, close enough to do two in one morning. Tonaquint and Thunder Junction are practically next door to each other.</p>
  ${storyMap('town', inTown, {
    words: `<text class="water" x="1210" y="960">Virgin River</text><text class="street minor" x="940" y="396">St. George Blvd</text><text class="street minor" transform="translate(700 600) rotate(72)">Bluff Street</text>
      <text class="land minor" x="895" y="120">Red Hills</text>${shield(950, 780, '15')}${compass(1660, 1180)}${scale(1180, 1255, 286, '1 mile')}`,
  })}
  <p class="map-credit">Map drawn from <a href="https://www.openstreetmap.org/copyright" rel="noopener" target="_blank">© OpenStreetMap contributors</a> data and real elevation from <a href="https://registry.opendata.aws/terrain-tiles/" rel="noopener" target="_blank">AWS Terrain Tiles</a>. It's for dreaming and pointing; use the Directions link on each place to drive there.</p>
  <h2>Drive times</h2>
  <ul class="drives">
    ${[...places].sort((a, b) => a.driveMinutes - b.driveMinutes).map(p => `<li><a href="${url(`places/${p.slug}/`)}">${esc(p.title)}</a><span class="bar"><span style="width:${Math.max(2, Math.min(100, p.driveMinutes / 0.65))}%"></span></span><b>${p.driveMinutes ? `${p.driveMinutes} min` : 'Downtown'}</b></li>`).join('')}
  </ul>
</main>
${footer()}`,
}));

// ---------- static assets ----------
function copyDir(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
}
copyDir(path.join(ROOT, 'public'), OUT);
write('site.css', read('src/site.css'));
write('site.js', read('src/site.js'));
write('manifest.webmanifest', JSON.stringify({
  name: SITE, short_name: 'Lucas & Desi', start_url: BASE, scope: BASE, display: 'standalone',
  background_color: '#fffdf8', theme_color: '#7cc3e8',
  icons: [{ src: url('img/site/icon-192.png'), sizes: '192x192', type: 'image/png' }, { src: url('img/site/icon-512.png'), sizes: '512x512', type: 'image/png' }],
}, null, 2));
// ---------- 404 ----------
fs.writeFileSync(path.join(OUT, '404.html'), page({
  title: `Lost in the desert · ${SITE}`,
  body: `${nav('')}
<main class="band lost">
  <img src="${asset('img/site/desi-wave.webp')}" alt="Desi waving" width="320" height="320">
  <h1>Oops! Desi took a wrong turn.</h1>
  <p class="lede">That page isn't here. Let's head back to the adventures.</p>
  <div class="actions"><a class="btn" href="${url('')}">Back to the start</a><a class="btn ghost" href="${url('passport/')}">Lucas's passport</a></div>
</main>
${footer()}`,
}));

// ---------- offline ----------
// shell: every page, styles, script, site art, maps and covers, cached when the site is first opened (about 3 MB).
// media: book pictures, cached when a book is opened or with "Save every book" (about 9 MB).
const siteArt = fs.readdirSync(path.join(ROOT, 'public/img/site')).filter(f => f.endsWith('.webp')).map(f => asset(`img/site/${f}`));
const mapFiles = fs.readdirSync(path.join(ROOT, 'public/img/map')).filter(f => f.endsWith('.webp')).map(f => asset(`img/map/${f}`));
const shell = [...new Set([...pageUrls, CSS, JS, ...siteArt, ...mapFiles, ...places.map(coverOf), url('img/site/icon-192.png')])];
const mediaList = [...media].filter(u => !shell.includes(u));
const mediaBytes = mediaList.reduce((n, u) => n + fs.statSync(path.join(ROOT, 'public', u.slice(BASE.length).split('?')[0])).size, 0);
write('offline.json', JSON.stringify({ media: mediaList, mb: Math.round(mediaBytes / 1e6) }));
const swVersion = md5(JSON.stringify(shell) + read('src/sw.js'));
write('sw.js', read('src/sw.js').replace('__VERSION__', swVersion).replace('__SHELL__', JSON.stringify(shell)).replace('__MEDIA__', JSON.stringify(mediaList)).replace(/__BASE__/g, BASE));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`Built ${places.length} places, ${Object.keys(stories).length} books -> dist/ (base ${BASE}); offline shell ${shell.length} files, ${mediaList.length} book pictures (${Math.round(mediaBytes / 1e6)} MB)`);
