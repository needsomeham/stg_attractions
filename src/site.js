{
  const KEY = 'lucas-passport-v1';
  const SPOT = 'lucas-spot-v1';
  const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const places = window.PLACES || [];
  const base = window.BASE || '/';
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const nice = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); };
  const text = (el, s) => { el.textContent = s; return el; };

  // ----- stamps -----
  const slugs = new Set(places.map(p => p.slug));
  // keep only well-formed stamps for places that exist (guards against old or hand-edited data)
  const clean = obj => Object.fromEntries(Object.entries(obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {})
    .filter(([k, v]) => slugs.has(k) && v && typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date))
    .map(([k, v]) => [k, { date: v.date, note: typeof v.note === 'string' ? v.note.slice(0, 500) : '' }]));
  let stamps = clean(load(KEY));
  const refresh = () => {
    const n = Object.keys(stamps).length;
    $$('.map-pin').forEach(p => p.classList.toggle('on', !!stamps[p.dataset.slug]));
    const prog = $('.passport-progress');
    if (prog && n) { prog.hidden = false; text(prog, `Lucas has ${n} of ${places.length} stamps so far.`); }
    $$('.stamp-btn').forEach(b => {
      const s = stamps[b.closest('[data-slug]')?.dataset.slug];
      b.classList.toggle('done', !!s);
      if (s) text(b, `Stamped ${nice(s.date)}`);
    });
    renderPassport();
  };

  const dlg = $('#stamp-dialog');
  if (dlg) {
    const slug = $('[data-slug]').dataset.slug;
    $$('.stamp-btn').forEach(b => b.addEventListener('click', () => {
      const s = stamps[slug];
      $('#stamp-date').value = s?.date || today();
      $('#stamp-note').value = s?.note || '';
      dlg.returnValue = '';   // so Escape or Android Back cancels instead of re-saving
      dlg.showModal();
    }));
    dlg.addEventListener('close', () => {
      if (dlg.returnValue !== 'save') return;
      stamps[slug] = { date: $('#stamp-date').value || today(), note: $('#stamp-note').value.trim() };
      save(KEY, stamps);
      refresh();
    });
  }

  // ----- passport page -----
  function renderPassport() {
    const wrap = $('#stamps');
    if (!wrap) return;
    wrap.replaceChildren(...places.map(p => {
      const s = stamps[p.slug];
      const a = document.createElement('a');
      a.className = 'stamp' + (s ? ' on' : '');
      a.href = `${base}places/${p.slug}/`;
      const disc = document.createElement('span'); disc.className = 'disc';
      const im = document.createElement('img'); im.src = p.cover; im.alt = ''; im.loading = 'lazy';
      disc.append(im);
      a.append(disc, text(document.createElement('strong'), p.title));
      a.append(text(document.createElement('small'), s ? nice(s.date) : 'Not yet!'));
      if (s?.note) a.append(text(document.createElement('em'), `"${s.note}"`));
      return a;
    }));
    const n = Object.keys(stamps).length;
    text($('.passport-count'), n ? `${n} of ${places.length} stamps${n === places.length ? '. Every single one! Wow, Lucas!' : ''}` : 'No stamps yet. The first adventure is waiting!');
    const code = $('#backup-code');
    if (code) code.value = btoa(unescape(encodeURIComponent(JSON.stringify(stamps))));
  }
  $('#backup-copy')?.addEventListener('click', async e => {
    const box = $('#backup-code');
    try { await navigator.clipboard.writeText(box.value); text(e.target, 'Copied!'); }
    catch { box.focus(); box.select(); text(e.target, 'Selected. Copy it from the box.'); }
  });
  $('#restore-btn')?.addEventListener('click', e => {
    try {
      const got = JSON.parse(decodeURIComponent(escape(atob($('#restore-code').value.trim()))));
      const add = clean(got);
      if (!Object.keys(add).length) throw new Error('empty');
      stamps = { ...stamps, ...add }; save(KEY, stamps); refresh(); text(e.target, `Loaded ${Object.keys(add).length} stamps!`);
    } catch { text(e.target, "That code didn't work"); }
  });

  // ----- place page tabs -----
  const tabs = $$('.tabs [role=tab]');
  if (tabs.length) {
    const bar = $('.tabs'), top = $('.top');
    const setTop = () => bar.style.setProperty('--top-h', `${top.offsetHeight - 1}px`);
    setTop(); addEventListener('resize', setTop);
    const pick = (t, jump) => {
      const stuck = bar.getBoundingClientRect().top <= top.offsetHeight;
      tabs.forEach(x => {
        const on = x === t;
        x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1;
        document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
      });
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      // already reading further down? start the new tab from its top
      if (jump || stuck) scrollTo({ top: scrollY + panel.getBoundingClientRect().top - top.offsetHeight - bar.offsetHeight, behavior: 'instant' });
    };
    tabs.forEach((t, n) => {
      t.addEventListener('click', () => { pick(t); history.replaceState(null, '', `#${t.getAttribute('aria-controls')}`); });
      t.addEventListener('keydown', e => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (d) { const x = tabs[(n + d + tabs.length) % tabs.length]; x.focus(); x.click(); }
      });
    });
    const asked = tabs.find(t => `#${t.getAttribute('aria-controls')}` === location.hash);
    if (asked) pick(asked, true);
  }

  // ----- spot-it checklists -----
  const spots = load(SPOT);
  $$('.spot input').forEach(i => {
    i.checked = !!spots[i.id];
    i.addEventListener('change', () => { spots[i.id] = i.checked; save(SPOT, spots); });
  });
  $('#spot-reset')?.addEventListener('click', () => {
    $$('.spot input').forEach(i => { i.checked = false; delete spots[i.id]; });
    save(SPOT, spots);
  });

  // ----- places picker: a button lights up the stickers that match -----
  const chips = $$('.chip[data-pick]');
  if (chips.length) {
    const month = new Date().getMonth();
    const monthName = new Date().toLocaleDateString(undefined, { month: 'long' });
    const tiles = $$('.tile'), note = $('.pick-note');
    const good = t => JSON.parse(t.dataset.seasons).find(x => x.months.includes(month));
    tiles.forEach(t => { if (good(t)) t.dataset.is += ' now'; });
    const nowChip = chips.find(c => c.dataset.pick === 'now');
    text(nowChip, `Best in ${monthName}`);
    nowChip.hidden = !tiles.some(good);
    chips.forEach(c => c.addEventListener('click', () => {
      const on = c.getAttribute('aria-pressed') !== 'true', k = c.dataset.pick;
      chips.forEach(x => x.setAttribute('aria-pressed', String(on && x === c)));
      let n = 0;
      tiles.forEach(t => {
        const hit = on && t.dataset.is.split(' ').includes(k);
        t.classList.toggle('yes', hit); t.classList.toggle('no', on && !hit); n += hit;
      });
      const extra = { splash: 'Splash pads run in the warm months.', free: 'Free to visit. Rides and the museum cost a little.' }[k];
      text(note, on ? `${n} ${n === 1 ? 'place' : 'places'}. ${extra || ''}` : '');
    }));
  }

  // ----- offline: save book pictures straight into the cache (no service worker round trip needed) -----
  const MEDIA_CACHE = 'lucas-media';
  const saveAll = async urls => {
    const c = await caches.open(MEDIA_CACHE);
    let done = 0;
    for (const u of urls) {
      if (!(await c.match(u))) { const r = await fetch(u); if (!r.ok) throw new Error(u); await c.put(u, r); }
      done++; dispatchEvent(new CustomEvent('saved-one', { detail: { done, total: urls.length } }));
    }
  };
  const saveBox = $('#save-all');
  if (saveBox && 'caches' in window) {
    const btn = $('button', saveBox), msg = $('p', saveBox);
    fetch(`${base}offline.json`).then(r => r.json()).then(async ({ media, mb }) => {
      const c = await caches.open(MEDIA_CACHE);
      const have = (await Promise.all(media.map(u => c.match(u)))).filter(Boolean).length;
      saveBox.hidden = false;
      if (have === media.length) { text(msg, 'Every book is saved on this phone. They work with no signal.'); btn.hidden = true; return; }
      text(btn, `Save every book (${mb} MB)`);
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const on = e => text(btn, `Saving ${e.detail.done} of ${e.detail.total}...`);
        addEventListener('saved-one', on);
        try { await saveAll(media); text(msg, 'Done! Every book is saved on this phone.'); btn.hidden = true; }
        catch { text(btn, 'Try again (best on Wi-Fi)'); btn.disabled = false; }
        removeEventListener('saved-one', on);
      });
    }).catch(() => {});
  }

  // ----- book -----
  const book = $('.book');
  if (book) {
    const pages = $$('.bpage', book);
    const paper = $('.pages', book);
    const calm = matchMedia('(prefers-reduced-motion:reduce)');
    const TURN = 760;
    let i = -1, endTurn = null;
    // Turn a paper leaf over the binding. Forward swings it right to left; back is the same turn in reverse.
    // Returns a handle so a finger can hold the leaf part-way (see the drag code below).
    const turn = (from, to, held = false) => {
      endTurn?.();
      if (calm.matches || !paper.animate) return null;
      const fwd = to > from, early = pages[Math.min(from, to)], late = pages[Math.max(from, to)];
      const copy = (p, cls) => {
        const d = document.createElement('div'), c = p.cloneNode(true);
        c.hidden = false; c.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); c.querySelectorAll('img').forEach(m => { m.loading = 'eager'; });
        d.className = cls; d.append(c); return d;
      };
      const shade = () => { const s = document.createElement('div'); s.className = 'shade'; return s; };
      const stage = document.createElement('div'), leaf = document.createElement('div');
      stage.className = 'stage'; leaf.className = 'leaf'; stage.setAttribute('aria-hidden', 'true'); stage.inert = true;
      const under = copy(late, 'under'), front = copy(early, 'face front right'), back = copy(late, 'face back left');
      const s1 = shade(), s2 = shade(), s3 = shade();
      under.append(s1); front.append(s2); back.append(s3);
      leaf.append(front, back); stage.append(under, copy(early, 'still left'), leaf); paper.append(stage);
      const o = { duration: TURN, easing: held ? 'linear' : 'cubic-bezier(.4,.05,.3,1)', direction: fwd ? 'normal' : 'reverse', fill: 'both' };
      const run = leaf.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-90deg) skewY(-2deg)', offset: .5 }, { transform: 'rotateY(-180deg)' }], o);
      const all = [run,
        s1.animate([{ opacity: .55 }, { opacity: 0 }], o),
        s2.animate([{ opacity: 0 }, { opacity: .7, offset: .5 }, { opacity: .7 }], o),
        s3.animate([{ opacity: .7 }, { opacity: .7, offset: .5 }, { opacity: 0 }], o)];
      let timer;
      const finish = endTurn = () => { clearTimeout(timer); if (endTurn === finish) endTurn = null; stage.remove(); };
      run.onfinish = finish;
      const guard = () => { timer = setTimeout(finish, TURN + 240); };   // a hidden tab never finishes animations
      if (held) all.forEach(x => x.pause()); else guard();
      return {
        at: t => all.forEach(x => { x.currentTime = t * TURN; }),
        go: () => { all.forEach(x => { x.playbackRate = 1.4; x.play(); }); guard(); },
        back: () => { if (run.currentTime <= 0) return finish(); all.forEach(x => { x.playbackRate = -1.4; x.play(); }); guard(); },
      };
    };
    const show = (n, turned = false) => {
      const was = i;
      i = Math.max(0, Math.min(pages.length - 1, n));
      if (i === was) return;
      if (was >= 0 && !turned) turn(was, i);
      paper.style.setProperty('--read', (i / (pages.length - 1)).toFixed(3));
      pages.forEach((p, k) => { p.hidden = k !== i; });
      const words = $('.btext', pages[i]); if (words) words.scrollTop = 0;
      text($('.book-count'), i === 0 ? 'Tap to start' : `${i} / ${pages.length - 1}`);
      const nx = pages[i + 1]?.querySelector('img'); if (nx) nx.loading = 'eager';
      history.replaceState(null, '', i ? `#${i}` : location.pathname);
    };
    $('#turn-next').addEventListener('click', () => show(i + 1));
    $('#turn-prev').addEventListener('click', () => show(i - 1));
    // tapping the words turns the page too, except on buttons and the grown-ups' note
    $$('.btext', book).forEach(t => t.addEventListener('click', e => {
      if (e.target.closest('button,a,details') || String(getSelection())) return;
      show(i + (e.clientX < innerWidth * .38 && !matchMedia('(orientation:landscape)').matches ? -1 : 1));
    }));
    // open the grown-ups' note once and it stays open from page to page
    const notes = $$('.why', book);
    notes.forEach(d => $('summary', d).addEventListener('click', () => { const open = !d.open; notes.forEach(o => { if (o !== d) o.open = open; }); }));
    addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]')) return;
      if (e.target.closest?.('a,input,textarea,select')) return;
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button,summary')) return;   // let the focused button act once
      if (['ArrowRight', ' ', 'PageDown'].includes(e.key)) { e.preventDefault(); show(i + 1); }
      if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); show(i - 1); }
    });
    // Swipe or drag: the page follows the finger, then finishes the turn or falls back when let go.
    let drag = null, swallow = false;
    book.addEventListener('pointerdown', e => {
      swallow = false;
      if (!e.isPrimary || e.button || e.target.closest('a,summary,button:not(.turn)')) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, when: e.timeStamp, to: null, leaf: null };
    });
    book.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.to === null) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        const to = i + (dx < 0 ? 1 : -1);
        if (to < 0 || to >= pages.length) return;
        drag.to = to; drag.sign = dx < 0 ? -1 : 1; swallow = true;
        try { book.setPointerCapture(e.pointerId); } catch {}
        drag.leaf = turn(i, to, true);
      }
      drag.far = Math.max(0, dx * drag.sign);
      const c = Math.max(-1, 1 - 2 * drag.far / (paper.clientWidth * .85));   // keeps the paper's edge under the finger
      drag.leaf?.at(Math.min(.98, Math.acos(c) / Math.PI));
    });
    const drop = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { to, leaf, far, when } = drag; drag = null;
      setTimeout(() => { swallow = false; });   // the click after a swipe, if any, comes first
      if (to === null) return;
      const flick = far > 30 && far / Math.max(1, e.timeStamp - when) > .35;
      if (e.type === 'pointerup' && (flick || far > paper.clientWidth * .3)) { show(to, true); leaf?.go(); }
      else leaf?.back();
    };
    book.addEventListener('pointerup', drop);
    book.addEventListener('pointercancel', drop);
    book.addEventListener('click', e => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);   // a swipe is not also a tap
    book.addEventListener('dragstart', e => e.preventDefault());
    const full = $('#book-full');
    if (!document.fullscreenEnabled) full.hidden = true;
    full.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}));
    show(parseInt(location.hash.slice(1)) || 0);
    addEventListener('hashchange', () => show(parseInt(location.hash.slice(1)) || 0));
    // warm the cache so the book works with no signal at the trailhead
    if ('caches' in window) saveAll(pages.map(p => p.querySelector('img')?.src).filter(Boolean)).catch(() => {});
  }

  refresh();
  if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
}
