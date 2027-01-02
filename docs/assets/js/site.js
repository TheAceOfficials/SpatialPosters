// SpatialPosters docs — nav behaviour only. No parallax, no scroll-jacking.
(function () {
  var nav = document.getElementById('site-nav');
  var toggle = document.getElementById('nav-toggle');
  var links = document.getElementById('nav-links');
  if (!nav) return;

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      nav.classList.toggle('scrolled', window.scrollY > 24);
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    links.addEventListener('click', function (event) {
      if (event.target.closest('a')) {
        links.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open menu');
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && links.classList.contains('open')) {
        links.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });
  }
})();

// Search command palette — static index, no backend.
(function () {
  var overlay = document.getElementById('search-overlay');
  var openBtn = document.getElementById('search-open');
  var input = document.getElementById('search-input');
  var list = document.getElementById('search-results');
  if (!overlay || !input || !list) return;

  var index = null, loading = null, results = [], active = 0, lastFocus = null;

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadIndex() {
    if (index) return Promise.resolve(index);
    if (!loading) {
      loading = fetch(overlay.getAttribute('data-index-url'))
        .then(function (r) { return r.json(); })
        .then(function (data) { index = data; return data; })
        .catch(function () { index = []; return index; });
    }
    return loading;
  }
  function score(entry, terms) {
    var title = entry.title.toLowerCase(), desc = (entry.desc || '').toLowerCase(),
        text = (entry.text || '').toLowerCase(), group = (entry.group || '').toLowerCase(), s = 0;
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      if (title.indexOf(t) === 0) s += 60;
      else if (title.indexOf(t) > -1) s += 40;
      else if (group.indexOf(t) > -1) s += 15;
      else if (desc.indexOf(t) > -1) s += 12;
      else if (text.indexOf(t) > -1) s += 4;
      else return -1;
    }
    return s;
  }
  function render() {
    if (!results.length) {
      list.innerHTML = '<li class="search-empty">No matches. Try “install”, “badge” or “NoxMedia”.</li>';
      return;
    }
    list.innerHTML = results.map(function (r, i) {
      return '<li><button type="button" class="search-result' + (i === active ? ' active' : '') +
        '" data-url="' + esc(r.url) + '" role="option" aria-selected="' + (i === active) + '">' +
        '<span class="search-result-main"><span class="search-result-title">' + esc(r.title) + '</span>' +
        (r.desc ? '<span class="search-result-desc">' + esc(r.desc) + '</span>' : '') + '</span>' +
        '<span class="search-result-group">' + esc(r.group || 'Guide') + '</span></button></li>';
    }).join('');
  }
  function run() {
    var q = input.value.trim().toLowerCase();
    if (!index) { results = []; render(); return; }
    if (!q) {
      results = index.filter(function (e) { return e.group !== 'FAQ'; }).slice(0, 8);
    } else {
      var terms = q.split(/\s+/);
      results = index.map(function (e) { return { e: e, s: score(e, terms) }; })
        .filter(function (x) { return x.s >= 0; })
        .sort(function (a, b) { return b.s - a.s; })
        .slice(0, 8).map(function (x) { return x.e; });
    }
    active = 0; render();
  }
  function open() {
    lastFocus = document.activeElement;
    overlay.hidden = false;
    document.body.classList.add('search-open');
    input.value = '';
    loadIndex().then(run);
    run();
    input.focus();
  }
  function close() {
    overlay.hidden = true;
    document.body.classList.remove('search-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function go(i) { if (results[i]) window.location.href = results[i].url; }

  if (openBtn) openBtn.addEventListener('click', open);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  list.addEventListener('click', function (e) {
    var btn = e.target.closest('.search-result');
    if (btn) window.location.href = btn.getAttribute('data-url');
  });
  input.addEventListener('input', run);
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (overlay.hidden) open(); else close();
      return;
    }
    if (overlay.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(active); }
  });
})();
