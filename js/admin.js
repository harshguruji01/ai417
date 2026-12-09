(function () {
  const SALT = 'ai417-webguruji-salt-2026:';
  const EXPECTED_USER = 'csdubey';
  const EXPECTED_HASH = 'd23494f36760a136ca424e9db76ea94c5eb5492ca23d185a1fab99abc2fd9de9';
  const SESSION_KEY = 'ai417_admin_session_v1';
  const THEME_KEY = 'ai417_theme';

  let catalog = null;
  let activeMode = 'all'; // 'all' | 'site' | 'section' | 'item'
  let activeSectionId = null;
  let activeItemId = null;
  let adminSearchQuery = '';
  let adminStatusFilter = 'all';
  let isDirty = false;

  function setDirty(dirty) {
    isDirty = !!dirty;
    const badge = document.getElementById('admin-sync-badge');
    if (!badge) return;
    if (isDirty) {
      badge.className = 'sync-badge dirty';
      badge.textContent = '● Unsaved Changes';
    } else {
      badge.className = 'sync-badge clean';
      badge.textContent = '● Live Synced';
    }
  }

  async function uploadPdfToSupabase(file, statusEl) {
    const sb = window.AI417Sync.getSupabase();
    if (!sb) {
      if (statusEl) statusEl.textContent = 'Supabase client unavailable.';
      return null;
    }
    if (statusEl) statusEl.textContent = `Uploading ${file.name}...`;
    try {
      const cleanName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]+/g, '-')}`;
      const { error } = await sb.storage.from('ai417-docs').upload(cleanName, file, { upsert: true });
      if (error) throw error;
      const { data } = sb.storage.from('ai417-docs').getPublicUrl(cleanName);
      if (data && data.publicUrl) {
        if (statusEl) statusEl.textContent = `Uploaded ✓ ${file.name}`;
        return data.publicUrl;
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = 'Upload failed: ' + err.message;
    }
    return null;
  }

  function resolveAdminAssetUrl(file) {
    if (!file) return '';
    if (/^https?:\/\//i.test(file)) return file;
    return '../' + file.replace(/^\.?\//, '');
  }

  function statusBadgeHtml(status) {
    if (status === 'published') return '<span class="status-badge status-published">Published</span>';
    if (status === 'hidden') return '<span class="status-badge" style="background:rgba(239,68,68,0.14);color:#FCA5A5;">Hidden</span>';
    return '<span class="status-badge status-coming">Coming Soon</span>';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function sha256Hex(input) {
    const enc = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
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

  function showBanner(id, type, text) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = `toast-banner ${type}`;
    el.textContent = text;
  }

  function getAuthSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.username === EXPECTED_USER && parsed.hash === EXPECTED_HASH) {
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  async function unlockDashboard() {
    document.getElementById('admin-login-view').style.display = 'none';
    document.getElementById('admin-dashboard-view').style.display = 'block';
    document.getElementById('admin-logout-btn').style.display = 'inline-flex';
    catalog = await window.AI417Sync.loadCatalog();
    renderTree();
    renderEditor();
  }

  function renderAdminStats() {
    if (!catalog) return;
    const secs = catalog.sections || [];
    let pub = 0, soon = 0, hid = 0;
    secs.forEach((s) => {
      (s.items || []).forEach((it) => {
        if (it.status === 'published') pub++;
        else if (it.status === 'hidden') hid++;
        else soon++;
      });
    });
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('adm-stat-sections', secs.length);
    set('adm-stat-pub', pub);
    set('adm-stat-soon', soon);
    set('adm-stat-hidden', hid);
  }

  function renderTree() {
    renderAdminStats();
    const tabsEl = document.getElementById('admin-tabs');
    if (!tabsEl || !catalog) return;

    const tabs = [
      `<button type="button" class="admin-nav-btn ${activeMode === 'all' ? 'active' : ''}" data-tab-all="1"><span>📚 All PDFs</span><span class="admin-count-pill">${(catalog.sections || []).reduce((acc, s) => acc + (s.items || []).length, 0)}</span></button>`,
      `<button type="button" class="admin-nav-btn ${activeMode === 'site' ? 'active' : ''}" data-tab-site="1"><span>⚙️ Site &amp; Hero</span></button>`,
      ...(catalog.sections || []).map((sec) => {
        const isAct = (activeMode === 'section' || activeMode === 'item') && activeSectionId === sec.id;
        return `<button type="button" class="admin-nav-btn ${isAct ? 'active' : ''}" data-tab-sec="${escapeHtml(sec.id)}"><span>${escapeHtml(sec.shortTitle || sec.title)}</span><span class="admin-count-pill">${(sec.items || []).length}</span></button>`;
      })
    ];
    tabsEl.innerHTML = tabs.join('');

    tabsEl.querySelector('[data-tab-all]')?.addEventListener('click', () => {
      activeMode = 'all';
      activeSectionId = null;
      activeItemId = null;
      renderTree();
      renderEditor();
    });

    tabsEl.querySelector('[data-tab-site]')?.addEventListener('click', () => {
      activeMode = 'site';
      activeSectionId = null;
      activeItemId = null;
      renderTree();
      renderEditor();
    });

    tabsEl.querySelectorAll('[data-tab-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMode = 'section';
        activeSectionId = btn.dataset.tabSec;
        activeItemId = null;
        renderTree();
        renderEditor();
      });
    });
  }

  function renderEditor() {
    const pane = document.getElementById('admin-editor-pane');
    if (!pane || !catalog) return;

    if (activeMode === 'all') {
      const q = adminSearchQuery.trim().toLowerCase();
      const rows = [];
      (catalog.sections || []).forEach((sec) => {
        (sec.items || []).forEach((it, idx) => {
          if (adminStatusFilter !== 'all' && it.status !== adminStatusFilter) return;
          if (q) {
            const hay = `${sec.title} ${sec.shortTitle} ${it.title} ${it.chapter} ${it.description} ${it.file || ''}`.toLowerCase();
            if (!hay.includes(q)) return;
          }
          const pdfHref = resolveAdminAssetUrl(it.file);
          rows.push(`
            <tr>
              <td class="index-sno">#${escapeHtml(it.sno)}</td>
              <td class="index-chapter">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="sno-badge" style="font-size:0.7rem;">${escapeHtml(sec.shortTitle || sec.title)}</span>
                  ${it.file ? '<span class="pdf-pill">PDF</span>' : ''}
                </div>
                <div style="margin-top:4px;">${escapeHtml(it.title || it.chapter || '')}</div>
                <div style="font-size:0.78rem;color:var(--text-secondary);font-weight:400;">${escapeHtml(it.chapter || '')}</div>
              </td>
              <td>${statusBadgeHtml(it.status)}</td>
              <td>
                <div class="index-actions">
                  ${pdfHref ? `<a href="${pdfHref}" target="_blank" rel="noopener" class="btn-secondary btn-sm" title="Open PDF">Open ↗</a>` : ''}
                  <button type="button" class="btn-secondary btn-sm" data-all-toggle="${escapeHtml(sec.id)}:${idx}">${it.status === 'published' ? 'Hide' : 'Publish'}</button>
                  <button type="button" class="btn-primary btn-sm" data-all-edit="${escapeHtml(sec.id)}:${escapeHtml(it.id)}">Edit →</button>
                </div>
              </td>
            </tr>
          `);
        });
      });

      pane.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0;">All Portal Resources (${rows.length})</h2>
            <p style="margin:2px 0 0;color:var(--text-secondary);font-size:0.84rem;">Search any PDF, toggle live status, or click Quick Publish PDF above.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;flex:1 1 320px;justify-content:flex-end;">
            <input id="admin-global-search" class="field-input" style="max-width:260px;padding:9px 12px;" type="search" placeholder="Search PDFs or chapters..." value="${escapeHtml(adminSearchQuery)}">
            <select id="admin-status-filter" class="field-select" style="width:auto;padding:9px 12px;">
              <option value="all" ${adminStatusFilter === 'all' ? 'selected' : ''}>All Status</option>
              <option value="published" ${adminStatusFilter === 'published' ? 'selected' : ''}>Published</option>
              <option value="coming_soon" ${adminStatusFilter === 'coming_soon' ? 'selected' : ''}>Coming Soon</option>
              <option value="hidden" ${adminStatusFilter === 'hidden' ? 'selected' : ''}>Hidden</option>
            </select>
          </div>
        </div>
        <div class="index-table-wrap">
          <table class="index-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Section &amp; Resource</th>
                <th>Status</th>
                <th style="text-align:right;">Quick Actions</th>
              </tr>
            </thead>
            <tbody>${rows.join('') || '<tr><td colspan="4" style="text-align:center;color:var(--text-secondary);padding:24px;">No matching resources found.</td></tr>'}</tbody>
          </table>
        </div>
      `;

      const searchEl = document.getElementById('admin-global-search');
      if (searchEl) {
        searchEl.addEventListener('input', (e) => {
          adminSearchQuery = e.target.value || '';
          renderEditor();
          const nextSearch = document.getElementById('admin-global-search');
          if (nextSearch) {
            nextSearch.focus();
            nextSearch.setSelectionRange(nextSearch.value.length, nextSearch.value.length);
          }
        });
      }
      document.getElementById('admin-status-filter')?.addEventListener('change', (e) => {
        adminStatusFilter = e.target.value;
        renderEditor();
      });
      pane.querySelectorAll('[data-all-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const [sId, iId] = b.dataset.allEdit.split(':');
          activeMode = 'item';
          activeSectionId = sId;
          activeItemId = iId;
          renderTree();
          renderEditor();
        });
      });
      pane.querySelectorAll('[data-all-toggle]').forEach((b) => {
        b.addEventListener('click', () => {
          const [sId, idxStr] = b.dataset.allToggle.split(':');
          const secObj = (catalog.sections || []).find((x) => x.id === sId);
          const item = secObj && secObj.items && secObj.items[parseInt(idxStr, 10)];
          if (item) {
            item.status = item.status === 'published' ? 'hidden' : 'published';
            setDirty(true);
            renderTree();
            renderEditor();
            publishCatalog();
          }
        });
      });
      return;
    }

    if (activeMode === 'site') {
      const s = catalog.site || {};
      pane.innerHTML = `
        <h2 style="margin:0 0 16px;">Site & Hero Configuration</h2>
        <div class="two-col">
          <div class="field-group">
            <label class="field-label">Brand Name</label>
            <input id="ed-brand" class="field-input" value="${escapeHtml(s.brand || '')}">
          </div>
          <div class="field-group">
            <label class="field-label">Hero Badge</label>
            <input id="ed-badge" class="field-input" value="${escapeHtml(s.badge || '')}">
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Main Hero Title</label>
          <input id="ed-title" class="field-input" value="${escapeHtml(s.title || '')}">
        </div>
        <div class="field-group">
          <label class="field-label">Hero Subtitle</label>
          <textarea id="ed-subtitle" class="field-textarea">${escapeHtml(s.subtitle || '')}</textarea>
        </div>
        <div class="two-col">
          <div class="field-group">
            <label class="field-label">Academic Session</label>
            <input id="ed-session" class="field-input" value="${escapeHtml(s.session || '')}">
          </div>
          <div class="field-group">
            <label class="field-label">Show Top Announcement Bar</label>
            <select id="ed-show-ann" class="field-select">
              <option value="true" ${s.showAnnouncement !== false ? 'selected' : ''}>Visible</option>
              <option value="false" ${s.showAnnouncement === false ? 'selected' : ''}>Hidden</option>
            </select>
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Announcement Banner Text</label>
          <input id="ed-ann" class="field-input" value="${escapeHtml(s.announcement || '')}">
        </div>
        <div class="field-group">
          <label class="field-label">Footer Text</label>
          <input id="ed-footer" class="field-input" value="${escapeHtml(s.footerText || '')}">
        </div>
        <div class="two-col">
          <div class="field-group">
            <label class="field-label">Portal Mode (Live / Maintenance)</label>
            <select id="ed-maint-mode" class="field-select">
              <option value="false" ${s.maintenanceMode !== true ? 'selected' : ''}>Live (Publicly Accessible)</option>
              <option value="true" ${s.maintenanceMode === true ? 'selected' : ''}>Maintenance Mode</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Maintenance Message</label>
            <input id="ed-maint-msg" class="field-input" value="${escapeHtml(s.maintenanceMessage || '')}">
          </div>
        </div>
        <button id="btn-apply-site" type="button" class="btn-primary">Apply Site Changes & Publish Live</button>
      `;

      document.getElementById('btn-apply-site').addEventListener('click', () => {
        catalog.site.brand = document.getElementById('ed-brand').value.trim();
        catalog.site.badge = document.getElementById('ed-badge').value.trim();
        catalog.site.title = document.getElementById('ed-title').value.trim();
        catalog.site.subtitle = document.getElementById('ed-subtitle').value.trim();
        catalog.site.session = document.getElementById('ed-session').value.trim();
        catalog.site.showAnnouncement = document.getElementById('ed-show-ann').value === 'true';
        catalog.site.announcement = document.getElementById('ed-ann').value.trim();
        catalog.site.footerText = document.getElementById('ed-footer').value.trim();
        catalog.site.maintenanceMode = document.getElementById('ed-maint-mode').value === 'true';
        catalog.site.maintenanceMessage = document.getElementById('ed-maint-msg').value.trim();
        publishCatalog();
      });
      return;
    }

    const sec = (catalog.sections || []).find((x) => x.id === activeSectionId);
    if (!sec) return;

    if (activeMode === 'section') {
      const rowsHtml = (sec.items || [])
        .map((it, idx) => {
          const stBadge =
            it.status === 'published'
              ? '<span class="status-badge status-published">Published</span>'
              : it.status === 'hidden'
                ? '<span class="status-badge" style="background:rgba(239,68,68,0.14);color:#FCA5A5;">Hidden</span>'
                : '<span class="status-badge status-coming">Coming Soon</span>';
          return `
            <tr>
              <td class="index-sno">#${escapeHtml(it.sno)}</td>
              <td class="index-chapter">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  ${it.file ? '<span class="pdf-pill">PDF</span>' : ''}
                  <span>${escapeHtml(it.chapter || '')}</span>
                </div>
                <div style="font-size:0.8rem;color:var(--text-secondary);font-weight:400;">${escapeHtml(it.title || '')}</div>
              </td>
              <td>${stBadge}</td>
              <td>
                <div class="index-actions">
                  ${it.file ? `<a href="${resolveAdminAssetUrl(it.file)}" target="_blank" rel="noopener" class="btn-secondary btn-sm" title="Open PDF">Open ↗</a>` : ''}
                  <button type="button" class="btn-secondary btn-sm" data-row-toggle="${idx}">${it.status === 'published' ? 'Hide' : 'Publish'}</button>
                  <button type="button" class="btn-secondary btn-sm" data-row-up="${idx}" title="Move Up">↑</button>
                  <button type="button" class="btn-secondary btn-sm" data-row-down="${idx}" title="Move Down">↓</button>
                  <button type="button" class="btn-primary btn-sm" data-row-edit="${escapeHtml(it.id)}">Edit →</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');

      pane.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
          <h2 style="margin:0;">${escapeHtml(sec.title)}</h2>
          <button id="btn-add-item" type="button" class="btn-primary btn-sm">+ Add Chapter / Item</button>
        </div>

        <div class="index-table-wrap" style="margin-bottom:22px;">
          <table class="index-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Chapter &amp; Resource</th>
                <th>Status</th>
                <th style="text-align:right;">Manage</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="4" style="text-align:center;color:var(--text-secondary);">No items yet. Click + Add Chapter / Item.</td></tr>'}</tbody>
          </table>
        </div>

        <details style="border:1px solid var(--border-soft);border-radius:14px;padding:14px 16px;background:var(--bg-glass);">
          <summary style="cursor:pointer;font-weight:700;color:var(--accent-blue);">Section Settings (Title, Description &amp; Visibility)</summary>
          <div class="two-col" style="margin-top:14px;">
            <div class="field-group">
              <label class="field-label">Section Title</label>
              <input id="ed-sec-title" class="field-input" value="${escapeHtml(sec.title || '')}">
            </div>
            <div class="field-group">
              <label class="field-label">Short Nav/Pill Label</label>
              <input id="ed-sec-short" class="field-input" value="${escapeHtml(sec.shortTitle || '')}">
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">Section Description</label>
            <textarea id="ed-sec-desc" class="field-textarea" style="min-height:70px;">${escapeHtml(sec.description || '')}</textarea>
          </div>
          <div class="field-group">
            <label class="field-label">Section Visibility</label>
            <select id="ed-sec-vis" class="field-select">
              <option value="true" ${sec.visible !== false ? 'selected' : ''}>Visible on User Portal</option>
              <option value="false" ${sec.visible === false ? 'selected' : ''}>Hidden</option>
            </select>
          </div>
          <button id="btn-apply-sec" type="button" class="btn-primary btn-sm">Apply Section Settings &amp; Publish Live</button>
        </details>
      `;

      pane.querySelectorAll('[data-row-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          activeMode = 'item';
          activeItemId = b.dataset.rowEdit;
          renderTree();
          renderEditor();
        });
      });

      pane.querySelectorAll('[data-row-toggle]').forEach((b) => {
        b.addEventListener('click', () => {
          const i = parseInt(b.dataset.rowToggle, 10);
          const item = sec.items[i];
          if (item) {
            item.status = item.status === 'published' ? 'hidden' : 'published';
            renderTree();
            renderEditor();
            publishCatalog();
          }
        });
      });

      pane.querySelectorAll('[data-row-up]').forEach((b) => {
        b.addEventListener('click', () => {
          const i = parseInt(b.dataset.rowUp, 10);
          if (i > 0) {
            [sec.items[i - 1], sec.items[i]] = [sec.items[i], sec.items[i - 1]];
            renderTree();
            renderEditor();
            publishCatalog();
          }
        });
      });

      pane.querySelectorAll('[data-row-down]').forEach((b) => {
        b.addEventListener('click', () => {
          const i = parseInt(b.dataset.rowDown, 10);
          if (i < sec.items.length - 1) {
            [sec.items[i + 1], sec.items[i]] = [sec.items[i], sec.items[i + 1]];
            renderTree();
            renderEditor();
            publishCatalog();
          }
        });
      });

      pane.querySelectorAll('[data-row-del]').forEach((b) => {
        b.addEventListener('click', () => {
          const i = parseInt(b.dataset.rowDel, 10);
          sec.items.splice(i, 1);
          renderTree();
          renderEditor();
          publishCatalog();
        });
      });

      document.getElementById('btn-apply-sec').addEventListener('click', () => {
        sec.title = document.getElementById('ed-sec-title').value.trim();
        sec.shortTitle = document.getElementById('ed-sec-short').value.trim();
        sec.description = document.getElementById('ed-sec-desc').value.trim();
        sec.visible = document.getElementById('ed-sec-vis').value === 'true';
        renderTree();
        publishCatalog();
      });

      document.getElementById('btn-add-item').addEventListener('click', () => {
        const nextSno = (sec.items || []).length + 1;
        const newId = `${sec.id}-${Date.now().toString(36)}`;
        sec.items = sec.items || [];
        sec.items.push({
          id: newId,
          sno: nextSno,
          chapter: `New Chapter ${nextSno}`,
          title: `New Resource ${nextSno}`,
          description: 'Created from Admin Portal.',
          file: '',
          fileType: 'page',
          status: 'published',
          customHtml: '<h3>New Resource Content</h3><p>Edit this HTML content anytime in Admin.</p>'
        });
        activeMode = 'item';
        activeItemId = newId;
        renderTree();
        renderEditor();
      });
      return;
    }

    const itIdx = (sec.items || []).findIndex((x) => x.id === activeItemId);
    const it = itIdx >= 0 ? sec.items[itIdx] : null;
    if (!it) return;

    pane.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <button id="btn-back-to-sec" type="button" class="btn-secondary btn-sm">← Back to ${escapeHtml(sec.shortTitle || sec.title)}</button>
          <h2 style="margin:0;">Edit Resource: #${escapeHtml(it.sno)}</h2>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button id="btn-move-up" type="button" class="btn-secondary btn-sm" title="Move Up">↑</button>
          <button id="btn-move-down" type="button" class="btn-secondary btn-sm" title="Move Down">↓</button>
          <button id="btn-dup-item" type="button" class="btn-secondary btn-sm" title="Duplicate">⧉ Duplicate</button>
          <button id="btn-delete-item" type="button" class="btn-secondary btn-sm" style="color:#FCA5A5;">🗑 Delete</button>
        </div>
      </div>
      <div class="two-col">
        <div class="field-group">
          <label class="field-label">Serial No. (S.No.)</label>
          <input id="ed-it-sno" type="number" class="field-input" value="${escapeHtml(it.sno)}">
        </div>
        <div class="field-group">
          <label class="field-label">Status</label>
          <select id="ed-it-status" class="field-select">
            <option value="published" ${it.status === 'published' ? 'selected' : ''}>Published (Visible & Openable)</option>
            <option value="coming_soon" ${it.status === 'coming_soon' ? 'selected' : ''}>Coming Soon</option>
            <option value="hidden" ${it.status === 'hidden' ? 'selected' : ''}>Hidden</option>
          </select>
        </div>
      </div>
      <div class="two-col">
        <div class="field-group">
          <label class="field-label">Chapter / Unit Name</label>
          <input id="ed-it-chapter" class="field-input" value="${escapeHtml(it.chapter || '')}">
        </div>
        <div class="field-group">
          <label class="field-label">Resource Title</label>
          <input id="ed-it-title" class="field-input" value="${escapeHtml(it.title || '')}">
        </div>
      </div>
      <div class="field-group">
        <label class="field-label">Description</label>
        <input id="ed-it-desc" class="field-input" value="${escapeHtml(it.description || '')}">
      </div>
      <div class="two-col">
        <div class="field-group">
          <label class="field-label">PDF / Document Path or URL</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <input id="ed-it-file" class="field-input" placeholder="docs/example.pdf or https://..." value="${escapeHtml(it.file || '')}">
            <label class="btn-secondary btn-sm" style="cursor:pointer;white-space:nowrap;" title="Upload PDF to Cloud">
              📤 Upload PDF
              <input id="ed-pdf-upload" type="file" accept=".pdf,application/pdf,.docx" style="display:none;">
            </label>
          </div>
          <div id="ed-upload-status" style="font-size:0.78rem;color:var(--accent-blue);margin-top:4px;"></div>
        </div>
        <div class="field-group">
          <label class="field-label">Resource Type</label>
          <select id="ed-it-type" class="field-select">
            <option value="pdf" ${it.fileType === 'pdf' ? 'selected' : ''}>PDF Document</option>
            <option value="page" ${it.fileType === 'page' ? 'selected' : ''}>Custom Page / Notes HTML</option>
            <option value="project-pack" ${it.fileType === 'project-pack' ? 'selected' : ''}>Project DOCX Pack</option>
            <option value="empty" ${it.fileType === 'empty' ? 'selected' : ''}>Placeholder</option>
          </select>
        </div>
      </div>
      <div class="field-group">
        <label class="field-label">Custom Page / Study Notes HTML (Optional — shown inside Viewer)</label>
        <textarea id="ed-it-html" class="field-textarea" placeholder="<p>Add notes, questions, or updates here...</p>">${escapeHtml(it.customHtml || '')}</textarea>
      </div>
      <div class="field-group">
        <label class="field-label">Live Rich-HTML Preview</label>
        <div id="ed-html-preview" style="padding:14px;border-radius:12px;border:1px dashed var(--border-soft);background:var(--bg-glass);min-height:48px;">${it.customHtml || '<span style="color:var(--text-muted);font-size:0.84rem;">No custom HTML content yet.</span>'}</div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button id="btn-apply-item" type="button" class="btn-primary">💾 Save Page & Publish Live</button>
        <a href="../viewer.html?id=${encodeURIComponent(it.id)}" target="_blank" class="btn-secondary">Preview in Viewer ↗</a>
      </div>
    `;

    document.getElementById('btn-back-to-sec').addEventListener('click', () => {
      activeMode = 'section';
      activeItemId = null;
      renderTree();
      renderEditor();
    });

    document.getElementById('ed-pdf-upload').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const statusEl = document.getElementById('ed-upload-status');
      const publicUrl = await uploadPdfToSupabase(file, statusEl);
      if (publicUrl) {
        document.getElementById('ed-it-file').value = publicUrl;
        document.getElementById('ed-it-status').value = 'published';
        document.getElementById('ed-it-type').value = 'pdf';
        setDirty(true);
        if (statusEl) statusEl.textContent = 'Uploaded ✓ Click Save Page & Publish Live.';
      }
      e.target.value = '';
    });

    document.getElementById('ed-it-html').addEventListener('input', (e) => {
      const prevEl = document.getElementById('ed-html-preview');
      if (prevEl) {
        prevEl.innerHTML = e.target.value || '<span style="color:var(--text-muted);font-size:0.84rem;">No custom HTML content yet.</span>';
      }
    });

    document.getElementById('btn-move-up').addEventListener('click', () => {
      if (itIdx > 0) {
        const tmp = sec.items[itIdx - 1];
        sec.items[itIdx - 1] = sec.items[itIdx];
        sec.items[itIdx] = tmp;
        renderTree();
        renderEditor();
      }
    });

    document.getElementById('btn-move-down').addEventListener('click', () => {
      if (itIdx < sec.items.length - 1) {
        const tmp = sec.items[itIdx + 1];
        sec.items[itIdx + 1] = sec.items[itIdx];
        sec.items[itIdx] = tmp;
        renderTree();
        renderEditor();
      }
    });

    document.getElementById('btn-dup-item').addEventListener('click', () => {
      const clone = JSON.parse(JSON.stringify(it));
      clone.id = `${sec.id}-${Date.now().toString(36)}`;
      clone.sno = sec.items.length + 1;
      clone.title = `${it.title} (Copy)`;
      sec.items.push(clone);
      activeItemId = clone.id;
      renderTree();
      renderEditor();
    });

    document.getElementById('btn-apply-item').addEventListener('click', () => {
      it.sno = parseInt(document.getElementById('ed-it-sno').value, 10) || it.sno;
      it.status = document.getElementById('ed-it-status').value;
      it.chapter = document.getElementById('ed-it-chapter').value.trim();
      it.title = document.getElementById('ed-it-title').value.trim();
      it.description = document.getElementById('ed-it-desc').value.trim();
      it.file = document.getElementById('ed-it-file').value.trim();
      it.fileType = document.getElementById('ed-it-type').value;
      it.customHtml = document.getElementById('ed-it-html').value;
      renderTree();
      publishCatalog();
    });

    document.getElementById('btn-delete-item').addEventListener('click', () => {
      sec.items.splice(itIdx, 1);
      activeMode = 'section';
      activeItemId = null;
      renderTree();
      renderEditor();
      publishCatalog();
    });
  }

  async function publishCatalog() {
    if (!catalog) return;
    window.AI417Sync.broadcastLocalUpdate(catalog);

    const auth = getAuthSession();
    const sb = window.AI417Sync.getSupabase();
    if (sb && auth) {
      try {
        const { error } = await sb.rpc('save_ai417_portal_state', {
          p_username: auth.username,
          p_password_hash: auth.hash,
          p_payload: catalog
        });
        if (error) throw error;
        setDirty(false);
        showBanner('admin-status-banner', 'ok', 'Published live to Supabase + all connected user pages!');
        return;
      } catch (err) {
        console.warn('Supabase RPC notice:', err);
        setDirty(false);
        showBanner('admin-status-banner', 'ok', 'Saved locally & synced to open tabs (Supabase RPC fallback).');
        return;
      }
    }
    setDirty(false);
    showBanner('admin-status-banner', 'ok', 'Saved & synced to user pages!');
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();

    const pwInput = document.getElementById('admin-password');
    const pwToggle = document.getElementById('toggle-pw-btn');
    if (pwInput && pwToggle) {
      pwToggle.addEventListener('click', () => {
        const isPw = pwInput.type === 'password';
        pwInput.type = isPw ? 'text' : 'password';
        pwToggle.textContent = isPw ? 'Hide' : 'Show';
      });
    }

    const loginForm = document.getElementById('admin-login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const user = (document.getElementById('admin-username').value || '').trim().toLowerCase();
        const pass = document.getElementById('admin-password').value || '';
        const hash = await sha256Hex(SALT + pass);

        if (user === EXPECTED_USER && hash === EXPECTED_HASH) {
          sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username: user, hash }));
          await unlockDashboard();
        } else {
          showBanner('login-alert', 'err', 'Invalid username or password. Please try again.');
        }
      });
    }

    document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
      sessionStorage.removeItem(SESSION_KEY);
      window.location.reload();
    });

    document.getElementById('btn-open-site-settings')?.addEventListener('click', () => {
      activeMode = 'site';
      activeSectionId = null;
      activeItemId = null;
      renderTree();
      renderEditor();
    });

    document.getElementById('btn-save-publish')?.addEventListener('click', publishCatalog);

    // Quick Publish Modal Wiring
    const qpModal = document.getElementById('quick-publish-modal');
    const qpDropzone = document.getElementById('qp-dropzone');
    const qpFileInput = document.getElementById('qp-file-input');
    const qpStatusEl = document.getElementById('qp-upload-status');

    function openQuickPublishModal() {
      if (!catalog || !qpModal) return;
      const secSel = document.getElementById('qp-section');
      if (secSel) {
        secSel.innerHTML = (catalog.sections || [])
          .map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === activeSectionId ? 'selected' : ''}>${escapeHtml(s.title)}</option>`)
          .join('');
      }
      if (qpStatusEl) qpStatusEl.textContent = '';
      ['qp-chapter', 'qp-title', 'qp-file-url', 'qp-desc'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      qpModal.classList.add('open');
    }

    function closeQuickPublishModal() {
      qpModal?.classList.remove('open');
    }

    async function handleQuickPdfFile(file) {
      if (!file) return;
      const baseTitle = file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim();
      const titleInput = document.getElementById('qp-title');
      const chapterInput = document.getElementById('qp-chapter');
      if (titleInput && !titleInput.value.trim()) titleInput.value = baseTitle;
      if (chapterInput && !chapterInput.value.trim()) chapterInput.value = baseTitle;
      const url = await uploadPdfToSupabase(file, qpStatusEl);
      if (url) {
        const urlInput = document.getElementById('qp-file-url');
        if (urlInput) urlInput.value = url;
      }
    }

    document.getElementById('btn-quick-publish')?.addEventListener('click', openQuickPublishModal);
    document.getElementById('qp-close-btn')?.addEventListener('click', closeQuickPublishModal);
    document.getElementById('qp-cancel-btn')?.addEventListener('click', closeQuickPublishModal);
    qpModal?.addEventListener('click', (e) => {
      if (e.target === qpModal) closeQuickPublishModal();
    });

    if (qpDropzone && qpFileInput) {
      qpDropzone.addEventListener('click', () => qpFileInput.click());
      qpDropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        qpDropzone.classList.add('dragover');
      });
      qpDropzone.addEventListener('dragleave', () => qpDropzone.classList.remove('dragover'));
      qpDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        qpDropzone.classList.remove('dragover');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleQuickPdfFile(file);
      });
      qpFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) handleQuickPdfFile(file);
        e.target.value = '';
      });
    }

    document.getElementById('qp-submit-btn')?.addEventListener('click', async () => {
      if (!catalog) return;
      const secId = document.getElementById('qp-section')?.value;
      const secObj = (catalog.sections || []).find((s) => s.id === secId) || catalog.sections[0];
      if (!secObj) return;
      const title = (document.getElementById('qp-title')?.value || '').trim();
      const chapter = (document.getElementById('qp-chapter')?.value || '').trim() || title;
      const fileUrl = (document.getElementById('qp-file-url')?.value || '').trim();
      const desc = (document.getElementById('qp-desc')?.value || '').trim() || 'Published via AI 417 Publish Studio.';
      const status = document.getElementById('qp-status')?.value || 'published';
      if (!title || !fileUrl) {
        if (qpStatusEl) qpStatusEl.textContent = 'Please provide a PDF file/URL and Title.';
        return;
      }
      secObj.items = secObj.items || [];
      const nextSno = secObj.items.length + 1;
      secObj.items.push({
        id: `${secObj.id}-${Date.now().toString(36)}`,
        sno: nextSno,
        chapter,
        title,
        description: desc,
        file: fileUrl,
        fileType: 'pdf',
        status,
        customHtml: ''
      });
      closeQuickPublishModal();
      activeMode = 'section';
      activeSectionId = secObj.id;
      activeItemId = null;
      renderTree();
      renderEditor();
      await publishCatalog();
    });

    document.getElementById('btn-add-section')?.addEventListener('click', () => {
      if (!catalog) return;
      const num = (catalog.sections || []).length + 1;
      const newSec = {
        id: `section-${Date.now().toString(36)}`,
        title: `New Section ${num}`,
        shortTitle: `Section ${num}`,
        description: 'Custom section added from Admin Portal.',
        icon: 'layers',
        visible: true,
        items: []
      };
      catalog.sections.push(newSec);
      activeMode = 'section';
      activeSectionId = newSec.id;
      activeItemId = null;
      renderTree();
      renderEditor();
    });

    document.getElementById('input-import-json')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || !Array.isArray(parsed.sections)) throw new Error('Invalid catalog.json');
        catalog = parsed;
        renderTree();
        renderEditor();
        await publishCatalog();
      } catch (err) {
        showBanner('admin-status-banner', 'err', 'Import failed: ' + err.message);
      }
      e.target.value = '';
    });

    document.getElementById('btn-export-json')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(catalog, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'catalog.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('btn-reset-default')?.addEventListener('click', async () => {
      localStorage.removeItem(window.AI417Sync.OVERRIDE_KEY);
      catalog = await window.AI417Sync.fetchBaseCatalog();
      renderTree();
      renderEditor();
      await publishCatalog();
    });

    if (getAuthSession()) {
      unlockDashboard();
    }
  });
})();
