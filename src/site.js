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
  let stamps = load(KEY);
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
  $('#backup-copy')?.addEventListener('click', e => { navigator.clipboard?.writeText($('#backup-code').value); text(e.target, 'Copied!'); });
  $('#restore-btn')?.addEventListener('click', e => {
    try {
      const got = JSON.parse(decodeURIComponent(escape(atob($('#restore-code').value.trim()))));
      stamps = { ...stamps, ...got }; save(KEY, stamps); refresh(); text(e.target, 'Loaded!');
    } catch { text(e.target, "That code didn't work"); }
  });

  // ----- spot-it checklists -----
  const spots = load(SPOT);
  $$('.spot input').forEach(i => {
    i.checked = !!spots[i.id];
    i.addEventListener('change', () => { spots[i.id] = i.checked; save(SPOT, spots); });
  });

  // ----- book -----
  const book = $('.book');
  if (book) {
    const pages = $$('.bpage', book);
    let i = 0;
    const show = n => {
      i = Math.max(0, Math.min(pages.length - 1, n));
      pages.forEach((p, k) => { p.hidden = k !== i; });
      text($('.book-count'), i === 0 ? 'Tap to start' : `${i} / ${pages.length - 1}`);
      const nx = pages[i + 1]?.querySelector('img'); if (nx) nx.loading = 'eager';
      history.replaceState(null, '', i ? `#${i}` : location.pathname);
    };
    $('#turn-next').addEventListener('click', () => show(i + 1));
    $('#turn-prev').addEventListener('click', () => show(i - 1));
    addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]')) return;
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
    full.addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
    show(parseInt(location.hash.slice(1)) || 0);
    addEventListener('hashchange', () => show(parseInt(location.hash.slice(1)) || 0));
    // warm the cache so the book works with no signal at the trailhead
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(() => pages.forEach(p => { const im = p.querySelector('img'); if (im) fetch(im.src).catch(() => {}); }));
  }

  refresh();
  if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
}
