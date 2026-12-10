// AegisFox 2.1 UI layer.
// Real sites load inside a <webview>. Everything around it is the AegisFox UI,
// so the window always looks like the design (tabs, address bar, extensions).
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const elInternalPage = $('internal-page');
  const elUrlInput = $('url-input');
  const elSuggestions = $('url-suggestions');
  const elTabs = $('tabs-container');
  const elViewport = $('web-viewport');
  const elReaderView = $('reader-view');
  const elReaderArticle = $('reader-article-container');
  const elProgress = $('top-progress-bar');

  const FAV_KEY = 'aegisfox_favorites';
  const DEFAULT_FAVORITES = [
    { name: 'YouTube', url: 'https://www.youtube.com/' },
    { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page' },
    { name: 'GitHub', url: 'https://github.com/explore' },
    { name: 'Reddit', url: 'https://old.reddit.com/' },
    { name: 'Hacker News', url: 'https://news.ycombinator.com/' },
    { name: 'Proton', url: 'https://proton.me/' },
    { name: 'NPR News', url: 'https://text.npr.org/' },
  ];

  const state = {
    tabs: [],
    activeId: null,
    favorites: JSON.parse(localStorage.getItem(FAV_KEY) || 'null') || DEFAULT_FAVORITES,
    blockedTotal: 14,
    pageVisible: false,
  };
  let nextId = 1;
  const views = new Map(); // tabId -> webview element

  const esc = (s) =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const FAV_COLORS = ['#e8543f', '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];
  function letterBadge(host) {
    const clean = String(host || '?').replace(/^www\./, '');
    const letter = (clean[0] || '?').toUpperCase();
    let h = 0;
    for (let i = 0; i < clean.length; i++) h = (h * 31 + clean.charCodeAt(i)) % 997;
    const bg = FAV_COLORS[h % FAV_COLORS.length];
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="' +
      bg + '"/><text x="16" y="22" font-family="system-ui,sans-serif" font-size="17" font-weight="650" fill="#fff" text-anchor="middle">' +
      letter + '</text></svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  function faviconTag(url) {
    let host = '';
    try { host = new URL(url).hostname; } catch (_) {}
    return (
      '<img src="' + letterBadge(host) + '" data-fav="https://icons.duckduckgo.com/ip3/' + host + '.ico" alt="" ' +
      'onload="if(this.dataset.fav&&!this.dataset.sw){this.dataset.sw=1;this.src=this.dataset.fav;}" ' +
      'onerror="this.onerror=null;this.dataset.fav=null;" />'
    );
  }

  function isUrlLike(t) {
    const s = String(t || '').trim();
    if (!s) return false;
    if (/^[a-z]+:\/\//i.test(s)) return true;
    if (/^localhost(:\d+)?(\/|$)/i.test(s)) return true;
    return /^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(s);
  }
  function normalize(input) {
    const s = String(input || '').trim();
    if (!s) return null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
    if (/^(about|file):/i.test(s)) return s;
    if (/^localhost(:\d+)?(\/|$)/i.test(s)) return 'http://' + s;
    if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(s)) return 'https://' + s;
    return null; // treat as a search
  }

  // ---------------- progress bar ----------------
  let progTimer = null;
  function startProgress() {
    if (!elProgress) return;
    clearTimeout(progTimer);
    elProgress.classList.remove('hidden');
    elProgress.style.opacity = '1';
    elProgress.style.width = '35%';
    progTimer = setTimeout(() => { elProgress.style.width = '78%'; }, 90);
  }
  function finishProgress() {
    if (!elProgress) return;
    clearTimeout(progTimer);
    elProgress.style.width = '100%';
    setTimeout(() => {
      elProgress.style.opacity = '0';
      setTimeout(() => { elProgress.classList.add('hidden'); elProgress.style.width = '0%'; }, 180);
    }, 120);
  }

  // ---------------- webview management ----------------
  function activeWebview() {
    return views.get(state.activeId) || null;
  }

  function ensureWebview(tabId) {
    let wv = views.get(tabId);
    if (wv) return wv;
    wv = document.createElement('webview');
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('src', 'about:blank');
    wv.style.cssText = 'width:100%;height:100%;display:flex;';
    wv.dataset.tabId = String(tabId);

    wv.addEventListener('did-start-loading', () => { startProgress(); syncTabs(); });
    wv.addEventListener('did-stop-loading', () => { finishProgress(); syncTabs(); });
    wv.addEventListener('did-navigate', (e) => { onNav(tabId, e.url); });
    wv.addEventListener('did-navigate-in-page', (e) => { onNav(tabId, e.url); });
    wv.addEventListener('page-title-updated', (e) => {
      const t = state.tabs.find((x) => x.id === tabId);
      if (t) { t.title = e.title || t.title; syncTabs(); }
    });
    wv.addEventListener('did-fail-load', (e) => {
      if (e.errorCode === -3) return; // aborted, ignore
      showError(e.errorDescription || 'Could not load this page', e.validatedURL);
    });
    // target=_blank / window.open -> new AegisFox tab
    wv.addEventListener('new-window', (e) => { e.preventDefault(); openTab(e.url); });

    elViewport.appendChild(wv);
    views.set(tabId, wv);
    return wv;
  }

  function onNav(tabId, url) {
    if (!url || url === 'about:blank') return;
    const t = state.tabs.find((x) => x.id === tabId);
    if (t) t.url = url;
    if (tabId === state.activeId) {
      elUrlInput.value = url;
      showPage(true);
    }
    syncTabs();
  }

  function showPage(show) {
    state.pageVisible = !!show;
    elViewport.classList.toggle('hidden', !show);
    elInternalPage.classList.toggle('hidden', show);
    if (show) elReaderView.classList.add('hidden');
  }

  function showInternal() {
    showPage(false);
    elReaderView.classList.add('hidden');
  }

  // ---------------- tabs ----------------
  function syncTabs() {
    elTabs.innerHTML = '';
    for (const t of state.tabs) {
      const div = document.createElement('div');
      div.className = 'tab-item' + (t.id === state.activeId ? ' active' : '');
      const host = (() => { try { return new URL(t.url).hostname; } catch (_) { return t.url; } })();
      div.innerHTML =
        '<span class="tab-favicon">' + faviconTag(t.url) + '</span>' +
        '<span class="tab-title">' + esc(t.title || host || 'New Tab') + '</span>' +
        '<button class="tab-close-btn" data-close="' + t.id + '" title="Close Tab">✕</button>';
      div.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) return;
        activateTab(t.id);
      });
      div.querySelector('[data-close]').addEventListener('click', (e) => {
        e.stopPropagation();
        closeTab(t.id);
      });
      elTabs.appendChild(div);
    }
  }

  function openTab(url) {
    const id = nextId++;
    const tab = { id, url: url || 'about:blank', title: url && isUrlLike(url) ? url : 'New Tab' };
    state.tabs.push(tab);
    const wv = ensureWebview(id);
    activateTab(id);
    if (url && url !== 'about:blank') navigateTo(url);
    else renderHome();
    return id;
  }

  function activateTab(id) {
    const tab = state.tabs.find((x) => x.id === id);
    if (!tab) return;
    state.activeId = id;
    // hide every other view
    for (const [tid, wv] of views) wv.style.display = tid === id ? 'flex' : 'none';
    syncTabs();
    if (tab.url && tab.url !== 'about:blank') {
      elUrlInput.value = tab.url;
      showPage(true);
    } else {
      elUrlInput.value = '';
      renderHome();
    }
  }

  function closeTab(id) {
    const tab = state.tabs.find((x) => x.id === id);
    if (!tab) return;
    const wv = views.get(id);
    if (wv) { try { wv.remove(); } catch (_) {} views.delete(id); }
    state.tabs = state.tabs.filter((x) => x.id !== id);
    if (!state.tabs.length) { openTab(null); return; }
    if (state.activeId === id) activateTab(state.tabs[0].id);
    else syncTabs();
  }

  // ---------------- navigation ----------------
  function navigateTo(rawUrl) {
    const wv = activeWebview() || ensureWebview(state.activeId);
    if (!wv) return;
    const tab = state.tabs.find((x) => x.id === state.activeId);
    if (tab) tab.url = rawUrl;
    elUrlInput.value = rawUrl;
    showPage(true);
    startProgress();
    try { wv.loadURL(rawUrl); } catch (_) {
      try { wv.setAttribute('src', rawUrl); } catch (__) {}
    }
  }

  function go(raw) {
    const input = String(raw || '').trim();
    if (!input) return;
    hidePopovers();
    elSuggestions.classList.add('hidden');
    const asUrl = normalize(input);
    if (asUrl) { navigateTo(asUrl); return; }
    renderSerp(input);
  }

  // ---------------- home ----------------
  function renderHome() {
    showInternal();
    elUrlInput.value = '';
    const shortcuts = state.favorites.map((f, i) =>
      '<div class="shortcut-card" data-fav-idx="' + i + '" title="' + esc(f.url) + '">' +
      '<div class="shortcut-actions">' +
      '<button class="sc-mini-btn edit" data-edit-fav="' + i + '" title="Edit">✎</button>' +
      '<button class="sc-mini-btn" data-del-fav="' + i + '" title="Remove">✕</button></div>' +
      '<div class="shortcut-icon-box">' + faviconTag(f.url) + '</div>' +
      '<div class="shortcut-label">' + esc(f.name) + '</div></div>'
    ).join('') +
      '<div class="shortcut-card" id="btn-add-favorite" title="Pin a new favorite site">' +
      '<div class="shortcut-icon-box"><span class="shortcut-add-plus">＋</span></div>' +
      '<div class="shortcut-label">Add Site</div></div>';

    elInternalPage.innerHTML =
      '<div class="ntp-bg"><div class="ntp-container">' +
      '<div class="ntp-brand"><img src="' + letterBadge('aegisfox') + '" style="width:46px;height:46px;border-radius:13px" alt="">' +
      '<span style="font-size:30px;font-weight:700;color:#f2f3f7;margin-left:12px;">AegisFox</span></div>' +
      '<form class="ntp-search-bar" id="ntp-form"><input id="ntp-input" class="ntp-search-input" type="text" ' +
      'placeholder="Search the web or type a site address…" autocomplete="off" spellcheck="false">' +
      '<button type="submit" class="ntp-search-submit">Search</button></form>' +
      '<div class="ntp-shortcuts-title">FAVORITE SITES</div>' +
      '<div class="ntp-shortcuts-grid">' + shortcuts + '</div>' +
      '</div></div>';

    $('ntp-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('ntp-input').value.trim();
      if (v) go(v);
    });
    $('ntp-input').focus();

    elInternalPage.querySelectorAll('[data-fav-idx]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-edit-fav]')) return openShortcutModal(card.dataset.favIdx);
        if (e.target.closest('[data-del-fav]')) {
          state.favorites.splice(Number(card.dataset.delFav), 1);
          persistFavorites(); renderHome(); return;
        }
        const fav = state.favorites[Number(card.dataset.favIdx)];
        if (fav) { openTab(fav.url); }
      });
    });
    const add = $('btn-add-favorite');
    if (add) add.addEventListener('click', () => openShortcutModal(null));
  }

  const persistFavorites = () => localStorage.setItem(FAV_KEY, JSON.stringify(state.favorites));

  let editingIdx = null;
  function openShortcutModal(idx) {
    editingIdx = idx === null ? null : Number(idx);
    $('modal-shortcut-backdrop').classList.remove('hidden');
    $('shortcut-modal-title').textContent = editingIdx === null ? 'Add Favorite Site' : 'Edit Favorite Site';
    const f = editingIdx === null ? { name: '', url: '' } : state.favorites[editingIdx];
    $('shortcut-name-input').value = f.name || '';
    $('shortcut-url-input').value = f.url || '';
    $('shortcut-name-input').focus();
  }

  // ---------------- SERP ----------------
  function serpShell(query, body) {
    return (
      '<div class="gserp-page"><div class="gserp-topbar"><div class="gserp-search-row">' +
      '<span class="gserp-wordmark" id="serp-home-logo">AegisFox</span>' +
      '<form id="serp-inline-form" class="gserp-pill-form" autocomplete="off">' +
      '<input id="serp-inline-input" type="text" value="' + esc(query) + '">' +
      '<button type="submit" class="gserp-go-btn" title="Search">🔍</button></form></div>' +
      '<div class="gserp-tabs"><button class="gserp-tab active">All</button></div></div>' +
      body + '</div>'
    );
  }

  async function renderSerp(query) {
    showInternal();
    elUrlInput.value = query;
    elInternalPage.innerHTML = serpShell(query,
      '<div class="gserp-body"><div class="gserp-stream">' +
      Array.from({ length: 5 }, () =>
        '<div class="g-skel-row"><div class="g-skel-line w40"></div><div class="g-skel-line w85 big"></div>' +
        '<div class="g-skel-line w95"></div><div class="g-skel-line w70"></div></div>').join('') +
      '</div></div>');
    wireSerpForm();

    let data;
    try { data = await window.aegis.search(query, 'all'); }
    catch (e) {
      elInternalPage.innerHTML = serpShell(query, '<div class="gserp-body"><p>Search failed.</p></div>');
      return;
    }

    const rows = (data.results || []).map((r) =>
      '<div class="g-result">' +
      '<div class="g-cite-header"><div class="g-fav-circle">' + faviconTag(r.url) + '</div>' +
      '<div class="g-site-meta"><span class="g-site-name">' + esc(r.siteName) + '</span>' +
      '<span class="g-breadcrumb">' + esc(r.breadcrumb) + '</span></div></div>' +
      '<div><a class="g-title" data-nav="' + esc(r.url) + '">' + esc(r.title) + '</a></div>' +
      (r.snippet ? '<div class="g-snippet">' + esc(r.snippet) + '</div>' : '') +
      '</div>').join('') || '<div style="color:#9aa0a6">No results found.</div>';

    elInternalPage.innerHTML = serpShell(query,
      '<div class="gserp-body"><div class="gserp-stream">' + rows + '</div><div id="serp-kg-slot"></div></div>');
    wireSerpForm();
    const logo = $('serp-home-logo');
    if (logo) logo.onclick = renderHome;
    elInternalPage.querySelectorAll('[data-nav]').forEach((a) => {
      a.addEventListener('click', (e) => { e.preventDefault(); openTab(a.dataset.nav); });
    });

    window.aegis.kg(query).then((p) => {
      const kg = p && p.knowledgeGraph;
      const slot = $('serp-kg-slot');
      if (!kg || !slot) return;
      slot.innerHTML =
        '<aside class="g-kg-panel"><div class="g-kg-header">' +
        '<div class="g-kg-icon">' + faviconTag(kg.url) + '</div><div>' +
        '<div class="g-kg-title">' + esc(kg.title) + '</div>' +
        '<div class="g-kg-sub">' + esc(kg.subtitle) + '</div></div></div>' +
        (kg.thumbnail ? '<div class="g-kg-media single"><div class="g-kg-thumb-pane"><img src="' + esc(kg.thumbnail) + '" alt=""></div></div>' : '') +
        '<div class="g-kg-extract">' + esc(kg.extract) + '</div>' +
        '<div class="g-kg-source">Source: Wikipedia</div></aside>';
    }).catch(() => {});
  }

  function wireSerpForm() {
    const f = $('serp-inline-form');
    const i = $('serp-inline-input');
    if (f) f.addEventListener('submit', (e) => { e.preventDefault(); if (i.value.trim()) go(i.value); });
  }

  // ---------------- error ----------------
  function showError(message, url) {
    showInternal();
    elInternalPage.innerHTML =
      '<div class="gserp-page"><div class="gserp-body" style="padding-top:56px;text-align:center">' +
      '<div style="font-size:40px;margin-bottom:12px">⚠️</div>' +
      '<h2 style="color:#e8eaed;margin:0 0 8px;font-size:21px">This site could not be reached</h2>' +
      '<p style="color:#9aa0a6;max-width:520px;margin:0 auto 6px">' + esc(message) + '</p>' +
      '<p style="color:#6b7280;font-size:12px;word-break:break-all;margin-bottom:18px">' + esc(url || '') + '</p>' +
      '<button class="btn-ghost" id="err-retry">Try again</button></div></div>';
    const r = $('err-retry');
    if (r) r.onclick = () => { if (url) navigateTo(url); };
  }

  // ---------------- autocomplete ----------------
  let sugTimer = null, sugIdx = -1, sugItems = [];
  function attachSuggestions() {
    elUrlInput.addEventListener('input', () => {
      const q = elUrlInput.value.trim();
      clearTimeout(sugTimer);
      if (!q) { elSuggestions.classList.add('hidden'); return; }
      sugTimer = setTimeout(async () => {
        let remote = [];
        try { remote = await window.aegis.suggest(q); } catch (_) {}
        const local = state.favorites
          .filter((f) => f.url.toLowerCase().includes(q.toLowerCase()) || f.name.toLowerCase().includes(q.toLowerCase()))
          .map((f) => f.url);
        sugItems = [...new Set([...local, ...remote])].slice(0, 8);
        if (!sugItems.length) { elSuggestions.classList.add('hidden'); return; }
        elSuggestions.innerHTML = sugItems.map((s, i) =>
          '<div class="suggestion-row" data-sug="' + i + '">' +
          '<span class="suggest-icon">' + (isUrlLike(s) ? faviconTag(normalize(s) || s) : '🔍') + '</span>' +
          '<span class="suggest-text">' + esc(s) + '</span></div>').join('');
        elSuggestions.classList.remove('hidden');
        elSuggestions.querySelectorAll('[data-sug]').forEach((row) => {
          row.addEventListener('mousedown', (e) => { e.preventDefault(); pickSuggestion(Number(row.dataset.sug)); });
        });
      }, 120);
    });

    elUrlInput.addEventListener('keydown', (e) => {
      if (sugItems.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        sugIdx = e.key === 'ArrowDown' ? (sugIdx + 1) % sugItems.length : (sugIdx - 1 + sugItems.length) % sugItems.length;
        elSuggestions.querySelectorAll('.suggestion-row').forEach((r, i) => r.classList.toggle('active', i === sugIdx));
      } else if (e.key === 'Escape') elSuggestions.classList.add('hidden');
    });

    $('url-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (sugIdx >= 0 && sugItems[sugIdx]) pickSuggestion(sugIdx);
      else go(elUrlInput.value);
    });
  }

  function pickSuggestion(i) {
    const v = sugItems[i];
    sugIdx = -1;
    elUrlInput.value = v;
    elSuggestions.classList.add('hidden');
    go(v);
  }

  // ---------------- popovers ----------------
  const POPOVERS = ['popover-proton', 'popover-shields', 'popover-puzzle', 'popover-engines', 'popover-containers', 'popover-appmenu'];
  const hidePopovers = () => POPOVERS.forEach((id) => $(id) && $(id).classList.add('hidden'));
  function togglePopover(id) {
    const el = $(id);
    if (!el) return;
    const open = !el.classList.contains('hidden');
    hidePopovers();
    if (!open) el.classList.remove('hidden');
  }

  function wireChrome() {
    $('btn-new-tab').onclick = () => openTab(null);
    $('btn-home').onclick = () => { renderHome(); };
    $('btn-back').onclick = () => { const wv = activeWebview(); if (wv && wv.canGoBack && wv.canGoBack()) wv.goBack(); };
    $('btn-forward').onclick = () => { const wv = activeWebview(); if (wv && wv.canGoForward && wv.canGoForward()) wv.goForward(); };
    $('btn-reload').onclick = () => { const wv = activeWebview(); if (wv) wv.reload(); else renderHome(); };

    $('ext-btn-proton').onclick = () => togglePopover('popover-proton');
    $('ext-btn-shields').onclick = () => togglePopover('popover-shields');
    $('ext-btn-puzzle').onclick = () => togglePopover('popover-puzzle');
    $('btn-engine-picker').onclick = () => togglePopover('popover-engines');
    $('btn-container-menu').onclick = () => togglePopover('popover-containers');
    $('btn-app-menu').onclick = () => togglePopover('popover-appmenu');

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.ext-popover') && !e.target.closest('.ext-icon-btn') &&
          !e.target.closest('#btn-app-menu') && !e.target.closest('#btn-engine-picker') &&
          !e.target.closest('#btn-container-menu')) hidePopovers();
    });

    const nt = $('menu-new-tab'); if (nt) nt.onclick = () => { hidePopovers(); openTab(null); };
    const chk = $('menu-check-updates');
    if (chk) chk.onclick = () => { hidePopovers(); window.aegis.checkUpdates(); };
    const burn = $('menu-panic-burn');
    if (burn) burn.onclick = () => { hidePopovers(); localStorage.clear(); location.reload(); };

    $('btn-sidebar-toggle').onclick = () => $('left-sidebar').classList.toggle('collapsed');
    $('btn-scratchpad').onclick = () => $('notes-drawer').classList.toggle('hidden');
    if ($('btn-close-notes')) $('btn-close-notes').onclick = () => $('notes-drawer').classList.add('hidden');

    const scratch = $('scratchpad-area');
    if (scratch) {
      scratch.value = localStorage.getItem('aegisfox_notes') || '';
      scratch.addEventListener('input', () => localStorage.setItem('aegisfox_notes', scratch.value));
    }

    $('btn-shortcut-cancel').onclick = () => $('modal-shortcut-backdrop').classList.add('hidden');
    $('btn-shortcut-save').onclick = () => {
      const name = $('shortcut-name-input').value.trim();
      let url = $('shortcut-url-input').value.trim();
      if (!name || !url) return;
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
      if (editingIdx === null) state.favorites.push({ name, url });
      else state.favorites[editingIdx] = { name, url };
      persistFavorites();
      $('modal-shortcut-backdrop').classList.add('hidden');
      renderHome();
    };

    window.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); elUrlInput.focus(); elUrlInput.select(); }
      else if (mod && e.key.toLowerCase() === 't') { e.preventDefault(); openTab(null); }
      else if (mod && e.key.toLowerCase() === 'w') { e.preventDefault(); if (state.activeId) closeTab(state.activeId); }
      else if (mod && e.key.toLowerCase() === 'r') { e.preventDefault(); const wv = activeWebview(); if (wv) wv.reload(); }
    });
  }

  // ---------------- updates ----------------
  function updateCard(s) {
    let el = $('aegis-update-card');
    const mk = () => {
      el = document.createElement('div');
      el.id = 'aegis-update-card';
      el.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99999;max-width:380px;background:#1b1b27;' +
        'border:1px solid #3a3a52;border-radius:13px;padding:14px 16px;color:#e8eaed;font-size:13px;' +
        'line-height:1.55;box-shadow:0 16px 34px rgba(0,0,0,.55);font-family:system-ui,sans-serif;';
      document.body.appendChild(el);
    };
    if (!el) mk();
    const btn = (id, label, bg) =>
      '<button id="' + id + '" style="background:' + bg + ';border:0;color:#fff;border-radius:8px;' +
      'padding:7px 13px;font-weight:600;font-size:12.5px;cursor:pointer;margin-right:6px;">' + label + '</button>';

    if (s.status === 'available') {
      el.innerHTML = '<div style="font-weight:650;margin-bottom:6px">AegisFox ' + esc(s.version) + ' available</div>' +
        btn('u-dl', 'Download', '#8b5cf6') + btn('u-later', 'Later', '#2a2a3a');
      $('u-dl').onclick = () => window.aegis.downloadUpdate();
      $('u-later').onclick = () => el.remove();
    } else if (s.status === 'downloading') {
      el.innerHTML = '<div style="font-weight:650;margin-bottom:8px">Downloading… ' + s.percent + '%</div>' +
        '<div style="height:5px;background:#2a2a3a;border-radius:3px;overflow:hidden">' +
        '<div style="height:100%;width:' + s.percent + '%;background:#8b5cf6"></div></div>';
    } else if (s.status === 'ready') {
      el.innerHTML = '<div style="font-weight:650;margin-bottom:6px">Update ready</div>' +
        btn('u-go', 'Restart now', '#8b5cf6') + btn('u-l', 'On next launch', '#2a2a3a');
      $('u-go').onclick = () => window.aegis.installUpdate();
      $('u-l').onclick = () => el.remove();
    } else if (s.status === 'current') {
      el.innerHTML = '<div>You are on the latest version.</div>';
      setTimeout(() => el.remove(), 3000);
    } else if (s.status === 'error') {
      el.innerHTML = '<div style="font-weight:600">Update check failed</div>' +
        '<div style="color:#a9b0bd;font-size:12px">' + esc(s.error || '') + '</div>';
      setTimeout(() => el.remove(), 7000);
    } else {
      if (el) el.remove();
    }
  }

  // ---------------- boot ----------------
  function boot() {
    wireChrome();
    attachSuggestions();
    if (window.aegis.onUpdateState) window.aegis.onUpdateState(updateCard);
    openTab('https://www.youtube.com/');
    window.aegis.info().then((i) => {
      const l = $('menu-ver-label');
      if (l) l.textContent = 'v' + i.version;
    }).catch(() => {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
