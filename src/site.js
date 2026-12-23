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
    $$('.card[data-slug]').forEach(c => { const b = $('.stamp-badge', c); if (b) b.hidden = !stamps[c.dataset.slug]; });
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

  // ----- "great right now" badges (from each place's best months) -----
  const month = new Date().getMonth();
  const monthName = new Date().toLocaleDateString(undefined, { month: 'long' });
  $$('.card[data-seasons]').forEach(c => {
    let list = []; try { list = JSON.parse(c.dataset.seasons); } catch {}
    const hit = list.find(s => s.months.includes(month));
    const b = $('.season-badge', c);
    if (hit && b) { b.hidden = false; text(b, hit.why ? `Great in ${monthName}: ${hit.why}` : `Great in ${monthName}`); }
  });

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
    let i = 0;
    const show = n => {
      i = Math.max(0, Math.min(pages.length - 1, n));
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
    let x0 = null;
    book.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    book.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) { e.preventDefault(); show(i + (dx < 0 ? 1 : -1)); }
    });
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
