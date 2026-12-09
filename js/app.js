(function () {
  const THEME_KEY = 'ai417_theme';
  const DONE_KEY = 'ai417_completed_items';
  const BOOKMARK_KEY = 'ai417_bookmarks_v1';
  const LAST_VIEWED_KEY = 'ai417_last_viewed_v1';
  const VIEW_MODE_KEY = 'ai417_view_mode';
  let currentCatalog = null;
  let activeFilter = document.body.dataset.defaultSection || 'all';
  let viewMode = localStorage.getItem(VIEW_MODE_KEY) || 'table';
  let searchQuery = '';
  let studyTimerInterval = null;

  function getPrefix() {
    return window.AI417Sync ? window.AI417Sync.getBasePrefix() : './';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.innerHTML = saved === 'dark' ? '☀️' : '🌙';
      btn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme') || 'dark';
        const next = cur === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem(THEME_KEY, next);
        btn.innerHTML = next === 'dark' ? '☀️' : '🌙';
      });
    }
  }

  function initMobileMenu() {
    const ham = document.getElementById('hamburger-btn');
    const menu = document.getElementById('mobile-menu');
    if (ham && menu) {
      ham.addEventListener('click', () => menu.classList.toggle('open'));
    }
  }

  function getDoneSet() {
    try {
      const raw = localStorage.getItem(DONE_KEY);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch (_) {
      return new Set();
    }
  }

  function getBookmarkSet() {
    try {
      const raw = localStorage.getItem(BOOKMARK_KEY);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch (_) {
      return new Set();
    }
  }

  function toggleBookmark(id) {
    const set = getBookmarkSet();
    if (set.has(id)) set.delete(id);
    else set.add(id);
    try {
      localStorage.setItem(BOOKMARK_KEY, JSON.stringify([...set]));
    } catch (_) {}
    if (currentCatalog) renderPortal(currentCatalog);
  }

  function renderResumeBanner() {
    const banner = document.getElementById('resume-banner');
    const titleEl = document.getElementById('resume-title');
    const linkEl = document.getElementById('resume-link');
    if (!banner || !titleEl || !linkEl) return;
    try {
      const raw = localStorage.getItem(LAST_VIEWED_KEY);
      if (!raw) return;
      const last = JSON.parse(raw);
      if (last && last.id && last.title) {
        banner.style.display = 'flex';
        titleEl.textContent = `${last.title}${last.chapter ? ' • ' + last.chapter : ''}`;
        linkEl.href = `${getPrefix()}viewer.html?id=${encodeURIComponent(last.id)}`;
      }
    } catch (_) {}
  }

  function toggleDone(id) {
    const set = getDoneSet();
    if (set.has(id)) set.delete(id);
    else set.add(id);
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify([...set]));
    } catch (_) {}
    if (currentCatalog) renderPortal(currentCatalog);
  }

  function resolveAssetUrl(file) {
    if (!file) return '';
    if (/^https?:\/\//i.test(file)) return file;
    return getPrefix() + file.replace(/^\.?\//, '');
  }

  function applySiteMeta(catalog) {
    const site = catalog.site || {};
    const annBar = document.getElementById('announcement-bar');
    const annText = document.getElementById('announcement-text');
    if (annBar && annText) {
      if (site.showAnnouncement && site.announcement) {
        annBar.style.display = 'flex';
        annText.textContent = site.announcement;
      } else {
        annBar.style.display = 'none';
      }
    }
    const badgeEl = document.getElementById('hero-badge');
    const titleEl = document.getElementById('hero-title');
    const subEl = document.getElementById('hero-subtitle');
    const footerEl = document.getElementById('footer-copy');
    if (badgeEl && site.badge) badgeEl.textContent = site.badge;
    if (titleEl && site.title && !document.body.dataset.defaultSection) titleEl.textContent = site.title;
    if (subEl && site.subtitle && !document.body.dataset.defaultSection) subEl.textContent = site.subtitle;
    if (footerEl && site.footerText) footerEl.textContent = site.footerText;
  }

  function renderStats(catalog) {
    const sections = (catalog.sections || []).filter((s) => s.visible !== false);
    let total = 0;
    let published = 0;
    let practiceCount = 0;
    sections.forEach((sec) => {
      const items = (sec.items || []).filter((it) => it.status !== 'hidden');
      total += items.length;
      published += items.filter((it) => it.status === 'published').length;
      if (sec.id === 'practice-sets') practiceCount = items.length;
    });
    const doneCount = getDoneSet().size;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setVal('stat-total', total);
    setVal('stat-published', published);
    setVal('stat-practice', practiceCount);
    setVal('stat-done', doneCount);

    const pct = published > 0 ? Math.min(100, Math.round((doneCount / published) * 100)) : 0;
    const fillEl = document.getElementById('progress-fill');
    const pctEl = document.getElementById('progress-pct-label');
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}% (${doneCount}/${published})`;
    renderResumeBanner();
  }

  function renderFilterPills(catalog) {
    const wrap = document.getElementById('filter-pills');
    if (!wrap) return;
    const sections = (catalog.sections || []).filter((s) => s.visible !== false);
    const pills = [
      `<button class="pill ${activeFilter === 'all' ? 'active' : ''}" data-filter="all">All</button>`,
      ...sections.map(
        (s) =>
          `<button class="pill ${activeFilter === s.id ? 'active' : ''}" data-filter="${escapeHtml(s.id)}">${escapeHtml(s.shortTitle || s.title)}</button>`
      )
    ];
    wrap.innerHTML = pills.join('');
    wrap.querySelectorAll('.pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.filter;
        renderPortal(currentCatalog);
      });
    });
  }

  function renderSections(catalog) {
    const root = document.getElementById('sections-root');
    if (!root) return;
    const doneSet = getDoneSet();
    const bookmarkSet = getBookmarkSet();
    const prefix = getPrefix();
    const q = searchQuery.trim().toLowerCase();
    const sections = (catalog.sections || []).filter((s) => {
      if (s.visible === false) return false;
      if (!q && activeFilter !== 'all' && activeFilter !== '__saved__' && s.id !== activeFilter) return false;
      return true;
    });

    let totalMatched = 0;
    const html = sections
      .map((sec) => {
        const items = (sec.items || []).filter((it) => {
          if (it.status === 'hidden') return false;
          if (activeFilter === '__saved__' && !bookmarkSet.has(it.id)) return false;
          if (!q) return true;
          const hay = `${sec.title} ${sec.shortTitle} ${it.title} ${it.chapter} ${it.description} ${it.file || ''}`.toLowerCase();
          return hay.includes(q);
        });
        if (items.length === 0) return '';
        totalMatched += items.length;

        let bodyContent = '';
        if (viewMode === 'table') {
          const rows = items
            .map((it) => {
              const isPub = it.status === 'published' && (it.file || it.customHtml || (it.subFiles && it.subFiles.length));
              const isSaved = bookmarkSet.has(it.id);
              const viewerUrl = `${prefix}viewer.html?id=${encodeURIComponent(it.id)}`;
              const dlUrl = it.file ? resolveAssetUrl(it.file) : '';
              const directOpenUrl = dlUrl || viewerUrl;
              const openNewTab = !!dlUrl;
              const linkHtml = isPub
                ? `<a href="${directOpenUrl}"${openNewTab ? ' target="_blank" rel="noopener"' : ''} class="index-file-link">${escapeHtml(it.title)} ↗</a>`
                : `<span style="color:var(--text-muted);font-size:0.86rem;">Coming Soon</span>`;
              return `
                <tr>
                  <td class="index-sno">#${escapeHtml(it.sno)}</td>
                  <td class="index-chapter">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      ${dlUrl ? '<span class="pdf-pill">PDF</span>' : ''}
                      <span>${escapeHtml(it.chapter || it.title)}</span>
                    </div>
                  </td>
                  <td>${linkHtml}</td>
                  <td>
                    <div class="index-actions">
                      ${isPub ? `<a href="${directOpenUrl}" target="_blank" rel="noopener" class="btn-primary btn-sm" title="Open PDF in New Tab">Open PDF ↗</a>` : ''}
                      ${dlUrl ? `<a href="${dlUrl}" download class="btn-secondary btn-sm" title="Download PDF">⬇</a>` : ''}
                      <button type="button" class="bookmark-btn ${isSaved ? 'saved' : ''}" data-bm="${escapeHtml(it.id)}" title="Bookmark">${isSaved ? '★' : '☆'}</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('');
          bodyContent = `
            <div class="index-table-wrap">
              <table class="index-table">
                <thead>
                  <tr>
                    <th>S.No.</th>
                    <th>Chapter / Topic</th>
                    <th>Link to Open File</th>
                    <th style="text-align:right;">Tools</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          `;
        } else {
          const cards = items
            .map((it) => {
              const isPub = it.status === 'published' && (it.file || it.customHtml || (it.subFiles && it.subFiles.length));
              const isDone = doneSet.has(it.id);
              const isSaved = bookmarkSet.has(it.id);
              const viewerUrl = `${prefix}viewer.html?id=${encodeURIComponent(it.id)}`;
              const dlUrl = it.file ? resolveAssetUrl(it.file) : '';
              const openInNewTab = !!dlUrl;
              const primaryHref = openInNewTab ? dlUrl : viewerUrl;
              const primaryAttrs = openInNewTab ? ' target="_blank" rel="noopener"' : '';
              return `
                <article class="resource-card">
                  <div>
                    <div class="resource-top">
                      <span class="sno-badge">#${escapeHtml(it.sno)} • ${escapeHtml(sec.shortTitle || sec.title)}</span>
                      <div style="display:flex;align-items:center;gap:6px;">
                        <button type="button" class="bookmark-btn ${isSaved ? 'saved' : ''}" data-bm="${escapeHtml(it.id)}" title="Bookmark">${isSaved ? '★' : '☆'}</button>
                        <span class="status-badge ${isPub ? 'status-published' : 'status-coming'}">
                          ${isPub ? 'Available' : 'Coming Soon'}
                        </span>
                      </div>
                    </div>
                    <div class="resource-chapter" style="margin-top:10px;">${escapeHtml(it.chapter || '')}</div>
                    <h3 class="resource-title">${escapeHtml(it.title)}</h3>
                    <p class="resource-desc">${escapeHtml(it.description || '')}</p>
                  </div>
                  <div class="resource-actions">
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <a href="${primaryHref}"${primaryAttrs} class="btn-primary btn-sm">${isPub ? 'Open Resource →' : 'View Details'}</a>
                      ${dlUrl ? `<a href="${dlUrl}" download class="btn-secondary btn-sm" title="Download">⬇ PDF</a>` : ''}
                    </div>
                    <button type="button" class="btn-secondary btn-sm done-toggle" data-id="${escapeHtml(it.id)}" title="Mark Completed">
                      ${isDone ? '✅ Done' : '○ Mark'}
                    </button>
                  </div>
                </article>
              `;
            })
            .join('');
          bodyContent = `<div class="items-grid">${cards}</div>`;
        }

        return `
          <section class="section-block" id="sec-${escapeHtml(sec.id)}">
            <div class="section-head">
              <div>
                <h2>${escapeHtml(sec.title)}</h2>
                <p>${escapeHtml(sec.description || '')}</p>
              </div>
              <span class="sno-badge">${items.length} items</span>
            </div>
            ${bodyContent}
          </section>
        `;
      })
      .join('');

    const metaEl = document.getElementById('search-results-meta');
    if (metaEl) {
      if (q) {
        metaEl.style.display = 'flex';
        metaEl.innerHTML = `<span>🔍 Found <strong>${totalMatched}</strong> matching resource${totalMatched === 1 ? '' : 's'} for "<em>${escapeHtml(searchQuery.trim())}</em>"</span><button type="button" id="meta-clear-search" class="btn-secondary btn-sm">Clear Search</button>`;
        document.getElementById('meta-clear-search')?.addEventListener('click', () => {
          const si = document.getElementById('search-input');
          if (si) si.value = '';
          searchQuery = '';
          document.getElementById('search-clear')?.classList.remove('visible');
          renderSections(currentCatalog);
        });
      } else {
        metaEl.style.display = 'none';
      }
    }

    root.innerHTML =
      html ||
      `<div class="section-block"><p style="margin:0;color:var(--text-secondary);">No matching PDFs or resources found for "${escapeHtml(searchQuery)}".</p></div>`;

    root.querySelectorAll('.done-toggle').forEach((btn) => {
      btn.addEventListener('click', () => toggleDone(btn.dataset.id));
    });
    root.querySelectorAll('[data-bm]').forEach((btn) => {
      btn.addEventListener('click', () => toggleBookmark(btn.dataset.bm));
    });
  }

  function renderViewer(catalog) {
    const mainEl = document.getElementById('viewer-main');
    const sideEl = document.getElementById('viewer-sidebar');
    if (!mainEl || !sideEl) return;

    const params = new URLSearchParams(window.location.search);
    const targetId = params.get('id');
    const allPairs = [];
    (catalog.sections || []).forEach((sec) => {
      if (sec.visible === false) return;
      (sec.items || []).forEach((it) => {
        if (it.status !== 'hidden') allPairs.push({ sec, it });
      });
    });

    if (allPairs.length === 0) {
      mainEl.innerHTML = '<p>No resources available.</p>';
      return;
    }

    let currentIndex = allPairs.findIndex((p) => p.it.id === targetId);
    if (currentIndex === -1) currentIndex = 0;
    const { sec, it } = allPairs[currentIndex];
    const prev = currentIndex > 0 ? allPairs[currentIndex - 1] : null;
    const next = currentIndex < allPairs.length - 1 ? allPairs[currentIndex + 1] : null;

    document.title = `${it.title} — AI (417) Official Portal`;
    try {
      localStorage.setItem(LAST_VIEWED_KEY, JSON.stringify({ id: it.id, title: it.title, chapter: it.chapter || '' }));
    } catch (_) {}

    const secItems = (sec.items || []).filter((x) => x.status !== 'hidden');
    sideEl.innerHTML = `
      <div style="font-size:0.78rem;font-weight:700;color:var(--accent-blue);margin-bottom:8px;">${escapeHtml(sec.title)}</div>
      ${secItems
        .map(
          (x) =>
            `<a class="sidebar-item ${x.id === it.id ? 'active' : ''}" href="viewer.html?id=${encodeURIComponent(x.id)}">#${escapeHtml(x.sno)} ${escapeHtml(x.title)}</a>`
        )
        .join('')}
      <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border-soft);">
        <a href="./" class="btn-secondary btn-sm" style="width:100%;">← All Sections</a>
      </div>
    `;

    const fileUrl = resolveAssetUrl(it.file);
    let bodyHtml = '';
    if (it.customHtml) {
      bodyHtml += `<div class="section-block" style="margin-bottom:18px;padding:18px;">${it.customHtml}</div>`;
    }
    if (Array.isArray(it.subFiles) && it.subFiles.length > 0) {
      bodyHtml += `
        <div class="items-grid" style="margin-top:14px;">
          ${it.subFiles
            .map(
              (sf, idx) => `
              <div class="resource-card">
                <div>
                  <span class="sno-badge">Template #${idx + 1}</span>
                  <h4 class="resource-title" style="margin-top:10px;">${escapeHtml(sf.title)}</h4>
                  <p class="resource-desc">Official Class X AI (417) DOCX Template hosted directly on ai417.webguruji.online.</p>
                </div>
                <div class="resource-actions">
                  <a href="${resolveAssetUrl(sf.file)}" download class="btn-primary btn-sm">⬇ Download DOCX</a>
                </div>
              </div>`
            )
            .join('')}
        </div>`;
    } else if (fileUrl) {
      const driveMatch = fileUrl.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
      const isExternalDrive = !!driveMatch;
      const nativeFrameUrl = isExternalDrive
        ? `https://drive.google.com/file/d/${driveMatch[1]}/preview`
        : fileUrl;

      bodyHtml += `
        <div class="pdf-toolbar">
          <div class="pdf-controls">
            <a href="${nativeFrameUrl}" target="_blank" rel="noopener" class="btn-primary btn-sm">Open Fullscreen</a>
            <a href="${fileUrl}" download class="btn-secondary btn-sm">⬇ Download PDF</a>
            <button type="button" onclick="window.print()" class="btn-secondary btn-sm">🖨 Print</button>
            <button type="button" id="pdf-zen-toggle" class="btn-secondary btn-sm">Zen Mode</button>
            <button type="button" id="pdf-comfort-toggle" class="btn-secondary btn-sm">Night Filter</button>
            <button type="button" id="pdf-mode-toggle" class="btn-secondary btn-sm">Native View</button>
          </div>
          <div class="pdf-controls" id="pdf-zoom-controls">
            <span class="timer-pill">⏱ <span id="study-timer-display">25:00</span>
              <button type="button" id="timer-start-btn" class="bookmark-btn" title="Start/Pause">▶</button>
              <button type="button" id="timer-2h-btn" class="bookmark-btn" title="2h Exam Preset">2h</button>
            </span>
            <input id="pdf-page-jump" type="number" min="1" placeholder="Pg" style="width:56px;padding:6px 8px;border-radius:9px;border:1px solid var(--border-soft);background:var(--bg-primary);color:var(--text-main);font-size:0.8rem;">
            <button type="button" id="pdf-zoom-out" class="btn-secondary btn-sm" title="Zoom Out">−</button>
            <span id="pdf-page-info" class="sno-badge">Loading PDF...</span>
            <button type="button" id="pdf-zoom-in" class="btn-secondary btn-sm" title="Zoom In">+</button>
          </div>
        </div>
        <div id="pdf-canvas-scroll" class="pdf-canvas-scroll">
          <div class="pdf-progress">Loading document preview...</div>
        </div>
        <iframe id="pdf-native-frame" class="pdf-frame" style="display:none;" src="about:blank" title="${escapeHtml(it.title)}"></iframe>
      `;
    } else if (!it.customHtml) {
      bodyHtml += `
        <div class="section-block" style="text-align:center;padding:40px 20px;">
          <h3>Coming Soon</h3>
          <p style="color:var(--text-secondary);">This chapter slot is coming soon. Please check back later.</p>
        </div>
      `;
    }

    mainEl.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:18px;">
        <div>
          <span class="sno-badge">${escapeHtml(sec.shortTitle || sec.title)} • ${escapeHtml(it.chapter || '')}</span>
          <h1 style="margin:10px 0 6px;font-size:1.55rem;">${escapeHtml(it.title)}</h1>
          <p style="margin:0;color:var(--text-secondary);">${escapeHtml(it.description || '')}</p>
        </div>
        <div style="display:flex;gap:8px;">
          ${prev ? `<a class="btn-secondary btn-sm" href="viewer.html?id=${encodeURIComponent(prev.it.id)}">← Prev</a>` : ''}
          ${next ? `<a class="btn-secondary btn-sm" href="viewer.html?id=${encodeURIComponent(next.it.id)}">Next →</a>` : ''}
        </div>
      </div>
      ${bodyHtml}
      <div class="section-block" style="margin-top:20px;padding:18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">
          <strong style="font-size:0.95rem;">📝 My Quick Study Notes (Saved on this device)</strong>
          <span id="scratchpad-status" style="font-size:0.78rem;color:var(--accent-green);"></span>
        </div>
        <textarea id="student-scratchpad" class="field-textarea" style="width:100%;min-height:90px;padding:12px;border-radius:12px;border:1px solid var(--border-soft);background:var(--bg-primary);color:var(--text-main);font-family:inherit;font-size:0.88rem;" placeholder="Write key formulas, doubts, or revision points for ${escapeHtml(it.title)}..."></textarea>
      </div>
    `;

    const padEl = document.getElementById('student-scratchpad');
    const padStatus = document.getElementById('scratchpad-status');
    if (padEl) {
      const padKey = `ai417_note_${it.id}`;
      try { padEl.value = localStorage.getItem(padKey) || ''; } catch (_) {}
      padEl.addEventListener('input', () => {
        try {
          localStorage.setItem(padKey, padEl.value);
          if (padStatus) padStatus.textContent = 'Saved ✓';
        } catch (_) {}
      });
    }

    if (fileUrl && !(Array.isArray(it.subFiles) && it.subFiles.length > 0)) {
      initLivePdfViewer(fileUrl, it.title);
    }
  }

  function initLivePdfViewer(fileUrl) {
    const scrollBox = document.getElementById('pdf-canvas-scroll');
    const nativeFrame = document.getElementById('pdf-native-frame');
    const modeBtn = document.getElementById('pdf-mode-toggle');
    const zoomControls = document.getElementById('pdf-zoom-controls');
    const pageInfo = document.getElementById('pdf-page-info');
    const zoomInBtn = document.getElementById('pdf-zoom-in');
    const zoomOutBtn = document.getElementById('pdf-zoom-out');
    if (!scrollBox || !nativeFrame) return;

    const driveMatch = fileUrl.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
    const fallbackSrc = driveMatch
      ? `https://drive.google.com/file/d/${driveMatch[1]}/preview`
      : /^https?:\/\//i.test(fileUrl) && !fileUrl.startsWith(window.location.origin)
        ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(fileUrl)}`
        : fileUrl;

    let usingNative = false;
    function showNativeFallback() {
      usingNative = true;
      scrollBox.style.display = 'none';
      if (zoomControls) zoomControls.style.display = 'none';
      nativeFrame.style.display = 'block';
      if (nativeFrame.src === 'about:blank' || !nativeFrame.src) {
        nativeFrame.src = fallbackSrc;
      }
      if (modeBtn) modeBtn.textContent = 'Switch to Canvas View';
    }

    function showCanvasMode() {
      usingNative = false;
      nativeFrame.style.display = 'none';
      scrollBox.style.display = 'flex';
      if (zoomControls) zoomControls.style.display = 'flex';
      if (modeBtn) modeBtn.textContent = 'Switch to Native View';
    }

    if (modeBtn) {
      modeBtn.addEventListener('click', () => {
        if (usingNative) showCanvasMode();
        else showNativeFallback();
      });
    }

    const zenBtn = document.getElementById('pdf-zen-toggle');
    const layoutEl = document.querySelector('.viewer-layout');
    if (zenBtn && layoutEl) {
      zenBtn.addEventListener('click', () => {
        const isZen = layoutEl.classList.toggle('zen-mode');
        zenBtn.textContent = isZen ? 'Exit Zen' : 'Zen Mode';
      });
    }

    const comfortBtn = document.getElementById('pdf-comfort-toggle');
    if (comfortBtn) {
      comfortBtn.addEventListener('click', () => {
        const on = scrollBox.classList.toggle('eye-comfort');
        comfortBtn.textContent = on ? 'Normal View' : 'Night Filter';
      });
    }

    const jumpInput = document.getElementById('pdf-page-jump');
    if (jumpInput) {
      jumpInput.addEventListener('change', () => {
        const pg = parseInt(jumpInput.value, 10);
        if (!pg || pg < 1) return;
        const wraps = scrollBox.querySelectorAll('.pdf-page-wrap');
        const target = wraps[pg - 1];
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    // Study / Exam Timer
    const timerDisplay = document.getElementById('study-timer-display');
    const timerStartBtn = document.getElementById('timer-start-btn');
    const timer2hBtn = document.getElementById('timer-2h-btn');
    if (timerDisplay && timerStartBtn) {
      let remainingSec = 25 * 60;
      let running = false;
      function drawTimer() {
        const hrs = Math.floor(remainingSec / 3600);
        const mins = Math.floor((remainingSec % 3600) / 60);
        const secs = remainingSec % 60;
        timerDisplay.textContent = hrs > 0
          ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
          : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      }
      timerStartBtn.addEventListener('click', () => {
        if (running) {
          running = false;
          clearInterval(studyTimerInterval);
          timerStartBtn.textContent = '▶';
        } else {
          running = true;
          timerStartBtn.textContent = '⏸';
          clearInterval(studyTimerInterval);
          studyTimerInterval = setInterval(() => {
            if (remainingSec > 0) {
              remainingSec--;
              drawTimer();
            } else {
              running = false;
              clearInterval(studyTimerInterval);
              timerStartBtn.textContent = '▶';
            }
          }, 1000);
        }
      });
      if (timer2hBtn) {
        timer2hBtn.addEventListener('click', () => {
          running = false;
          clearInterval(studyTimerInterval);
          timerStartBtn.textContent = '▶';
          remainingSec = remainingSec === 7200 ? 1500 : 7200;
          timer2hBtn.textContent = remainingSec === 7200 ? '25m' : '2h';
          drawTimer();
        });
      }
    }

    if (!window.pdfjsLib || driveMatch) {
      showNativeFallback();
      return;
    }

    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    let pdfDoc = null;
    let currentScale = window.innerWidth < 640 ? 1.0 : 1.25;
    let renderToken = 0;

    async function renderAllPages() {
      if (!pdfDoc) return;
      const token = ++renderToken;
      scrollBox.innerHTML = '';
      if (pageInfo) pageInfo.textContent = `${pdfDoc.numPages} Pages • ${Math.round(currentScale * 100)}%`;

      const containerWidth = Math.max(280, scrollBox.clientWidth - 36);
      for (let num = 1; num <= pdfDoc.numPages; num++) {
        if (token !== renderToken) return;
        const page = await pdfDoc.getPage(num);
        const baseVp = page.getViewport({ scale: 1 });
        const fitScale = (containerWidth / baseVp.width) * (currentScale / 1.25);
        const viewport = page.getViewport({ scale: Math.max(0.6, Math.min(2.6, fitScale)) });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const wrap = document.createElement('div');
        wrap.className = 'pdf-page-wrap';

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const badge = document.createElement('span');
        badge.className = 'pdf-page-num';
        badge.textContent = `${num} / ${pdfDoc.numPages}`;

        wrap.appendChild(canvas);
        wrap.appendChild(badge);
        scrollBox.appendChild(wrap);

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
    }

    if (zoomInBtn) {
      zoomInBtn.addEventListener('click', () => {
        currentScale = Math.min(2.4, +(currentScale + 0.2).toFixed(2));
        renderAllPages();
      });
    }
    if (zoomOutBtn) {
      zoomOutBtn.addEventListener('click', () => {
        currentScale = Math.max(0.6, +(currentScale - 0.2).toFixed(2));
        renderAllPages();
      });
    }

    const loadingTask = window.pdfjsLib.getDocument(fileUrl);
    loadingTask.onProgress = (p) => {
      if (p && p.total && pageInfo) {
        const pct = Math.min(100, Math.round((p.loaded / p.total) * 100));
        pageInfo.textContent = `Loading ${pct}%`;
      }
    };
    loadingTask.promise
      .then((doc) => {
        pdfDoc = doc;
        return renderAllPages();
      })
      .catch((err) => {
        console.warn('PDF.js fallback to native frame:', err);
        showNativeFallback();
      });
  }

  function renderPortal(catalog) {
    currentCatalog = catalog;
    applySiteMeta(catalog);

    const site = catalog.site || {};
    if (site.maintenanceMode === true) {
      const mainContainer = document.querySelector('main.container');
      if (mainContainer) {
        const prefix = getPrefix();
        mainContainer.innerHTML = `
          <div class="maintenance-card">
            <div class="hero-badge" style="margin-bottom:14px;">SCHEDULED MAINTENANCE</div>
            <h1 style="margin:0 0 12px;font-size:1.75rem;">Portal Under Maintenance</h1>
            <p style="margin:0 0 22px;color:var(--text-secondary);">${escapeHtml(site.maintenanceMessage || 'We are updating AI (417) resources. Please check back shortly.')}</p>
          </div>
        `;
      }
      return;
    }

    renderStats(catalog);
    renderFilterPills(catalog);
    renderSections(catalog);
    renderViewer(catalog);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    initMobileMenu();

    const tableBtn = document.getElementById('view-table-btn');
    const cardsBtn = document.getElementById('view-cards-btn');
    function syncViewButtons() {
      if (tableBtn) tableBtn.classList.toggle('active', viewMode === 'table');
      if (cardsBtn) cardsBtn.classList.toggle('active', viewMode === 'cards');
    }
    syncViewButtons();
    if (tableBtn) {
      tableBtn.addEventListener('click', () => {
        viewMode = 'table';
        try { localStorage.setItem(VIEW_MODE_KEY, viewMode); } catch (_) {}
        syncViewButtons();
        if (currentCatalog) renderSections(currentCatalog);
      });
    }
    if (cardsBtn) {
      cardsBtn.addEventListener('click', () => {
        viewMode = 'cards';
        try { localStorage.setItem(VIEW_MODE_KEY, viewMode); } catch (_) {}
        syncViewButtons();
        if (currentCatalog) renderSections(currentCatalog);
      });
    }

    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    const syncClearBtn = () => {
      if (searchClear) searchClear.classList.toggle('visible', !!(searchInput && searchInput.value.trim()));
    };
    if (searchClear && searchInput) {
      searchClear.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        syncClearBtn();
        searchInput.focus();
        if (currentCatalog) renderSections(currentCatalog);
      });
    }
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value || '';
        syncClearBtn();
        if (currentCatalog) renderSections(currentCatalog);
      });
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          searchInput.focus();
        } else if (e.key === 'Escape' && document.activeElement === searchInput) {
          searchInput.value = '';
          searchQuery = '';
          syncClearBtn();
          searchInput.blur();
          if (currentCatalog) renderSections(currentCatalog);
        }
      });
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register(getPrefix() + 'sw.js').catch(() => {});
    }

    if (window.AI417Sync) {
      const catalog = await window.AI417Sync.loadCatalog();
      renderPortal(catalog);
      window.AI417Sync.subscribeLiveUpdates((updated) => {
        renderPortal(updated);
      });
    }
  });
})();
