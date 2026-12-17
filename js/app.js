// DPC Hub · js/app.js · v1.7 · 17/12/26 · Home section adds Century by area (Digital IA by Area, with In scope tick boxes)
// v1.6 · 11/12/26 · Home section adds Century (learner digital skills)
// v1.5 · 11/12/26 · Home becomes a section: Home | Inspection evidence
// v1.4 · 23/11/26 · warning banners stay on screen when changing page
// v1.3 · 19/11/26 · folder modal relabel, return to Settings after reconnect
// v1.2 · 09/11/26 · every page and opened record starts at the top
// v1.1 · 09/11/26 · DA&I progress module
// v1.0 · July 2026
// Application controller. Tab routing. Module initialisation.
// UI helper functions passed to data.js as the `ui` object.
// Imports from all module files. This is the only file that does.

// ── DOM references ────────────────────────────────────────────
const DOM = {
  loadingOverlay:   () => document.getElementById('loading-overlay'),
  loadingMessage:   () => document.getElementById('loading-message'),
  mainContent:      () => document.getElementById('main-content'),
  navLinks:         () => document.querySelectorAll('.hub-sidebar__link'),
  saveIndicator:    () => document.getElementById('save-indicator'),
  notificationBadge:() => document.getElementById('notification-badge'),
  toastContainer:   () => document.getElementById('toast-container'),
  folderModal:      () => document.getElementById('folder-modal'),
  folderModalTitle: () => document.getElementById('folder-modal-title'),
  folderModalMsg:   () => document.getElementById('folder-modal-message'),
  folderModalSummary:()=> document.getElementById('folder-modal-summary'),
  folderModalBtn:   () => document.getElementById('folder-modal-btn'),
  folderModalErr:   () => document.getElementById('folder-modal-error'),
  folderModalOffline:()=> document.getElementById('folder-modal-offline'),
  restoreBanner:    () => document.getElementById('restore-banner'),
  restoreTime:      () => document.getElementById('restore-time'),
  restoreBtn:       () => document.getElementById('restore-btn'),
  bannerContainer:  () => document.getElementById('banner-container'),
};

// ── UI object passed to data.js ───────────────────────────────
const _stickyBanners = [];
const UI = {
  showFolderModal({ title, message, btnLabel, summary='', allowOffline=false, onConfirm, onOffline }) {
    // Delegates to window.DPC_FOLDER_MODAL which is set up in hub.html
    // with direct synchronous click handlers — required for showDirectoryPicker()
    if (window.DPC_FOLDER_MODAL) {
      window.DPC_FOLDER_MODAL.show({ message, btnLabel, summary, allowOffline, onConfirm, onOffline });
    }
  },

  hideFolderModal() {
    if (window.DPC_FOLDER_MODAL) window.DPC_FOLDER_MODAL.hide();
  },

  showFolderModalError(msg) {
    if (window.DPC_FOLDER_MODAL) window.DPC_FOLDER_MODAL.showError(msg);
  },

  setFolderModalButton(label) {
    if (window.DPC_FOLDER_MODAL && window.DPC_FOLDER_MODAL.setButtonLabel) window.DPC_FOLDER_MODAL.setButtonLabel(label);
  },

  showFatalError(msg, retryFn) {
    document.body.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;
                  background:#1D3557;padding:24px;">
        <div style="background:#fff;border-radius:12px;padding:40px;max-width:500px;text-align:center;">
          <h1 style="font:bold 22px Arial,sans-serif;color:#DC2626;margin-bottom:16px;">Unable to load Hub</h1>
          <p style="font:16px Arial,sans-serif;color:#334155;margin-bottom:24px;">${msg}</p>
          <button onclick="location.reload()"
            style="background:#0F766E;color:#fff;border:none;padding:12px 24px;
                   border-radius:4px;font:bold 16px Arial,sans-serif;cursor:pointer;">
            Try again
          </button>
        </div>
      </div>`;
  },

  showSaveIndicator(state) {
    const el = DOM.saveIndicator();
    if (!el) return;
    if (state === 'saving') {
      el.textContent = 'Saving…';
      el.classList.add('hub-nav__save-indicator--visible');
    } else if (state === 'saved') {
      el.textContent = 'Saved ✓';
      el.classList.add('hub-nav__save-indicator--visible');
      setTimeout(() => el.classList.remove('hub-nav__save-indicator--visible'), 3000);
    }
  },

  showToast(type, message, persistent=false) {
    const container = DOM.toastContainer();
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = `<span class="toast__message">${message}</span>`;
    if (!persistent) {
      const close = document.createElement('button');
      close.className = 'banner__close';
      close.setAttribute('aria-label', 'Dismiss notification');
      close.textContent = '×';
      close.onclick = () => toast.remove();
      toast.appendChild(close);
    }
    container.appendChild(toast);
    if (!persistent) setTimeout(() => toast.remove(), 6000);
  },

  showBanner({ type, message, dismissible=false, persistent=false }) {
    const container = DOM.bannerContainer();
    if (!container) return;
    const banner = document.createElement('div');
    banner.className = `banner banner--${type}`;
    banner.setAttribute('role', 'status');
    banner.innerHTML = `<span>${message}</span>`;
    if (dismissible) {
      const close = document.createElement('button');
      close.className = 'banner__close';
      close.setAttribute('aria-label', 'Dismiss');
      close.textContent = '×';
      close.onclick = () => banner.remove();
      banner.appendChild(close);
    }
    container.appendChild(banner);
    // v1.4 (23/11/26): warnings that cannot be dismissed (e.g. "Not
    // connected to OneDrive") are kept and put back on every page, since
    // opening a page clears the main panel and used to wipe them unseen.
    if (!dismissible || persistent) _stickyBanners.push(banner);
  },

  restoreStickyBanners() {
    if (!_stickyBanners.length) return;
    const main = DOM.mainContent();
    if (!main) return;
    let container = DOM.bannerContainer();
    if (!container) {
      container = document.createElement('div');
      container.id = 'banner-container';
      container.setAttribute('aria-live', 'polite');
      main.prepend(container);
    }
    _stickyBanners.forEach(b => { if (!container.contains(b)) container.appendChild(b); });
  },

  showRestoreBanner(time, onRestore) {
    const banner = DOM.restoreBanner();
    if (!banner) return;
    const timeEl = DOM.restoreTime();
    if (timeEl) timeEl.textContent = time || 'earlier';
    const restoreBtn = DOM.restoreBtn();
    if (restoreBtn) restoreBtn.onclick = onRestore;
    banner.style.display = 'flex';
  },

  hideRestoreBanner() {
    const banner = DOM.restoreBanner();
    if (banner) banner.style.display = 'none';
  },

  showMondayBanner(summary) {
    this.showBanner({
      type: 'teal',
      message: `Good morning — new week. ${summary}`,
      dismissible: true,
    });
  },

  setLoadingMessage(msg) {
    const el = DOM.loadingMessage();
    if (el) el.textContent = msg;
  },

  hideLoading() {
    // Loading overlay is removed from the flow entirely after hub loads
    // The hub shell is always visible behind any modals
    const el = DOM.loadingOverlay();
    if (el) el.style.display = 'none';
  },

  updateNotificationBadge(count) {
    const badge = DOM.notificationBadge();
    if (!badge) return;
    if (count > 0) {
      badge.textContent = count;
      badge.classList.remove('hub-nav__badge--hidden');
    } else {
      badge.classList.add('hub-nav__badge--hidden');
    }
  },
};

// ── Tab routing ───────────────────────────────────────────────
const MODULES = {
  home:           { label: 'Home',           icon: '⌂',  init: () => (typeof initShowcase === 'function' ? initShowcase() : initHomepage()) },
  calendar:       { label: 'Calendar',       icon: '📅', init: () => initCalendar() },
  areas:          { label: 'Areas',          icon: '🗂',  init: () => initAreas() },
  tasks:          { label: 'Tasks',          icon: '✓',  init: () => initTasks() },
  meetings:       { label: 'Meetings',       icon: '💬', init: () => initMeetings() },
  notes:          { label: 'Notes',          icon: '✏',  init: () => initNotes() },
  meetingnotes:   { label: 'Meeting notes',  icon: '📝', init: () => initMeetingNotes() },
  staff:          { label: 'Staff',          icon: '👤', init: () => initStaff() },
  afis:           { label: 'Loops',          icon: '🔁', init: () => initAFIs() },
  inclusion:      { label: 'Accessibility & Inclusion', icon: '♿', init: () => initInclusion() },
  dai:            { label: 'DA&I progress',  icon: '📈', init: () => initDAI() },
  devobs:         { label: 'Instructional Coaching', icon: '🔍', init: () => initDevObs() },
  learningwalk:   { label: 'Learning Walk',  icon: '🚶', init: () => initLearningWalk() },
  reflections:    { label: 'Reflections',    icon: '💭', init: () => initReflections() },
  templates:      { label: 'Templates',      icon: '📋', init: () => initTemplates() },
  healthchecks:   { label: 'Health Checks',  icon: '📊', init: () => initHealthChecks() },
  dashboards:     { label: 'College view',   icon: '📈', init: () => initDashboards() },
  digitalleads:   { label: 'Digital Leads',  icon: '⭐', init: () => initDigitalLeads() },
  currentfocus:   { label: 'Current Focus',  icon: '🎯', init: () => initCurrentFocus() },
  cpd:            { label: 'CPD',            icon: '📚', init: () => initCPD() },
  reports:        { label: 'Reports',        icon: '📄', init: () => initReports() },
  library:        { label: 'Resource Library', icon: '📖', init: () => initLibrary() },
  settings:       { label: 'Settings',        icon: '⚙',  init: () => initSettings() },
  aisupport:      { label: 'AI Support',     icon: '🤖', init: () => initAISupport() },
  inspection:     { label: 'Inspection evidence', icon: '📑', init: () => initInspection() },
  century:        { label: 'Century', icon: '📊', init: () => initCentury() },
  centuryareas:   { label: 'Century by area', icon: '📊', init: () => initCenturyAreas() },
};

let _currentModule = null;

// ── Sections (30/11/26) ───────────────────────────────────────
// Pages that live inside another page get a row of section tabs at the
// top, and the sidebar highlights the section. Each page still opens on
// its own, so deep links (openStaffProfile, openAreaProfile) keep working.
const SECTIONS = {
  home:         { label: 'Home', pages: [['home', 'Home'], ['inspection', 'Inspection evidence'], ['century', 'Century'], ['centuryareas', 'Century by area']] },
  areas:        { label: 'Areas', pages: [['areas', 'Areas'], ['dashboards', 'College view'], ['staff', 'Find staff'], ['afis', 'Loops'], ['reflections', 'Reflections']] },
  dai:          { label: 'DA&I progress', pages: [['dai', 'Confidence and progress'], ['inclusion', () => (typeof inclSourceLabel === 'function' ? inclSourceLabel() : 'Accessibility findings')]] },
  meetingnotes: { label: 'Meeting notes', pages: [['meetingnotes', 'Write and import'], ['notes', 'Saved notes']] },
};
function sectionOf(moduleKey) {
  return Object.keys(SECTIONS).find(k => SECTIONS[k].pages.some(p => p[0] === moduleKey)) || null;
}
function _renderSectionTabs(moduleKey) {
  const sec = sectionOf(moduleKey);
  if (!sec) return;
  const main = DOM.mainContent();
  if (!main) return;
  // v1.5: pages that redraw themselves (Home's Showcase and My work)
  // call this again, so never leave two rows of tabs.
  main.querySelectorAll(':scope > .hub-section-tabs').forEach(n => n.remove());
  const nav = document.createElement('nav');
  nav.className = 'hub-section-tabs';
  nav.setAttribute('aria-label', SECTIONS[sec].label + ' pages');
  nav.innerHTML = `<ul role="list">${SECTIONS[sec].pages.map(([key, label]) => {
    const text = typeof label === 'function' ? label() : label;
    const cur = key === moduleKey;
    return `<li><a href="#" class="hub-section-tabs__link${cur ? ' hub-section-tabs__link--current' : ''}" data-section-go="${key}"${cur ? ' aria-current="page"' : ''}>${String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a></li>`;
  }).join('')}</ul>`;
  main.prepend(nav);
  nav.addEventListener('click', e => {
    const a = e.target.closest('[data-section-go]');
    if (!a) return;
    e.preventDefault();
    navigateTo(a.dataset.sectionGo);
    document.querySelector(`.hub-section-tabs [data-section-go="${a.dataset.sectionGo}"]`)?.focus();
  });
}

function navigateTo(moduleKey) {
  if (!(moduleKey in MODULES)) {
    console.warn(`DPC Hub: unknown module "${moduleKey}"`);
    return;
  }

  // Update sidebar active state
  const _sec = sectionOf(moduleKey) || moduleKey;
  DOM.navLinks().forEach(link => {
    const on = link.dataset.module === _sec;
    link.classList.toggle('hub-sidebar__link--active', on);
    if (on) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });

  // Update main content
  const main = DOM.mainContent();
  main.innerHTML = '';

  _currentModule = moduleKey;
  MODULES[moduleKey].init();
  _renderSectionTabs(moduleKey);
  UI.restoreStickyBanners();
  scrollHubToTop();
}

// Opening a page, or a record within a page (a staff profile, an area),
// starts at the top. The main panel scrolls, not the window, so both are
// reset; once more on the next frame for pages that finish rendering late.
function scrollHubToTop() {
  const reset = () => {
    const main = document.getElementById('main-content');
    if (main) main.scrollTop = 0;
    document.querySelectorAll('.hub-layout, .hub-body').forEach(el => { el.scrollTop = 0; });
    window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
  };
  reset();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(reset);
}

// ── Module stubs (Phases 2-7 fill these in) ───────────────────
// Phase 1 provides empty placeholder screens for all modules.
// Each placeholder shows the module name and a "coming in next phase" note.
// The pattern is identical — future phases replace these with real implementations.
//
// initReports() and initAISupport() are NOT stubbed here — they're defined
// for real in js/reports.js and js/ai-support.js respectively. Do not add
// them back here: this file loads last, so a stub here would silently
// override the real implementation with no error at all.

function renderPlaceholder(label, icon) {
  const main = DOM.mainContent();
  main.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__icon" aria-hidden="true">${icon}</div>
      <h1 class="empty-state__title">${label}</h1>
      <p class="empty-state__body">This module will be available shortly.</p>
    </div>`;
}

// Session 48: initTasks moved to js/tasks.js — real module now, no longer a placeholder.
// Session 60 (11/08/26): initMeetings moved to js/meetings.js — real
// module now, built from the existing VIEW 6 spec, no longer a
// placeholder. Same pattern as Tasks (Session 48).
// Session 60 (11/08/26): initNotes moved to js/notes.js — real module
// now, built from the existing VIEW 18 spec. Data layer (saveNote,
// data-notes.json) already existed; only the UI was a placeholder.

// ── Quick Capture button ──────────────────────────────────────


// ── Notification badge update ─────────────────────────────────
function updateBadgeCount() {
  // Unorganised notes
  const unorgNotes = 0;
  UI.updateNotificationBadge(unorgNotes);
}

// ── Boot sequence ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Wire sidebar navigation
  document.addEventListener('click', (e) => {
    const link = e.target.closest('.hub-sidebar__link');
    if (link && link.dataset.module) {
      e.preventDefault();
      navigateTo(link.dataset.module);
    }
  });

  UI.setLoadingMessage('Loading your data…');

  const loaded = await loadHub(UI);

  UI.hideLoading();
  updateBadgeCount();
  // Quality Calendar 26/27. Reference data shipped with the app, not user
  // data, so it is fetched rather than loaded from the OneDrive folder.
  // Not awaited: nothing blocks on it, and callers fall back to no window.
  if (typeof loadQualityCalendar === 'function') loadQualityCalendar();

  // Quick capture is initialised by quickcapture.js — called via initQuickCapture()
  if (typeof initQuickCapture === 'function') initQuickCapture();

  if (loaded) {
    navigateTo('home');
    // Back to Meeting notes after a one-click reconnect from that page.
    if (typeof mnResumeAfterReconnect === 'function') mnResumeAfterReconnect();
    // Back to Settings after reconnecting or choosing a folder there.
    if (typeof settingsResumeAfterReconnect === 'function') settingsResumeAfterReconnect();
    // Send Claude a fresh task list at the start of each session.
    if (typeof ciQueueTaskSync === 'function') ciQueueTaskSync(2000);
  }
});
