// DPC Hub · js/data.js · v2.4 · 11/12/26 · inspection evidence store (data-inspection.json)
// v2.3 · 24/11/26 · reconnect opens the chooser straight away; a file Edge cannot read is never overwritten
// v2.2 · 23/11/26 · remembered folder checked before use; load errors no longer leave a blank Hub
// v2.1 · 19/11/26 · OneDrive reconnect: second click opens the chooser, gone folders forgotten, Settings reload
// v2.0 · 09/11/26 · DA&I store (data-dai.json), bulk staff save
// v1.9 · 09/11/26 · Hub Lite archived: Supabase capture check removed
// v1.8 · 02/10/26 · Session RAG-3 — re-scores Health Checks with the Copilot support priority method on load
// v1.7 · 02/10/26 · Session RAG-2 — list/read any file in the connected folder (Excel imports), Health Check area-code memory, milestone and confidence stores, CPD save fix, action plan shared-with-DL date
// v1.6 · 09/09/26 · Job A5 — AFI source stamping, gap/strength separation, one-time backfill
// Data layer. All read/write operations to OneDrive JSON files.
// File System Access API logic. Manifest loading. Auto-save scheduler.
// Session snapshot to localStorage. No UI logic in this file.
// Imports from: js/schema.js and js/config.js only.

// ── Module state ─────────────────────────────────────────────
let _folderHandle   = null;   // FileSystemDirectoryHandle
let _autoSaveTimer  = null;   // setInterval reference
let _lastSavedSnap  = null;   // JSON string of last saved state (for dirty-check)
let _pendingBanners = [];     // Banners to show after load (collected during loading)
let _fileMeta       = {};     // filename -> ISO string of the file's lastModified (Job A1)

// ── IndexedDB handle persistence (Session 34) ───────────────────
// A FileSystemDirectoryHandle cannot be stored in localStorage — it's a
// live browser object, not a string. The pre-Session-34 code only ever
// stored a boolean flag + a date there, and never actually restored
// _folderHandle from anything on page load. Result: within the "still
// valid" window, the Hub silently ran in offline/default mode on every
// fresh load, with no error and no warning — explains the recurring
// "0 areas, 0 staff" loads. IndexedDB can store structured/cloneable
// objects, including this kind of handle, which is the correct mechanism
// per the File System Access API spec. queryPermission() (as opposed to
// requestPermission()) does not require a user gesture, so this silent
// check is legitimate to run on every page load.
const _IDB_NAME    = 'dpc-hub-handles';
const _IDB_STORE    = 'handles';
const _IDB_KEY      = 'folderHandle';

function _idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(_IDB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(_IDB_STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

async function _idbStoreHandle(handle) {
  try {
    const db = await _idbOpen();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(_IDB_STORE, 'readwrite');
      tx.objectStore(_IDB_STORE).put(handle, _IDB_KEY);
      tx.oncomplete = resolve;
      tx.onerror    = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable (e.g. private browsing) — silent reconnect
    // just won't work next time; the existing weekly-picker flow still
    // does, so this is a soft failure, not a broken app.
  }
}

async function _idbGetHandle() {
  try {
    const db = await _idbOpen();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(_IDB_STORE, 'readonly');
      const req = tx.objectStore(_IDB_STORE).get(_IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror   = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function _idbClearHandle() {
  try {
    const db = await _idbOpen();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(_IDB_STORE, 'readwrite');
      tx.objectStore(_IDB_STORE).delete(_IDB_KEY);
      tx.oncomplete = resolve;
      tx.onerror    = () => reject(tx.error);
    });
  } catch { /* no-op */ }
}

// Tries to silently restore a real, still-valid connection from a
// previously stored handle. Returns true only if _folderHandle is now
// genuinely usable — never shows any UI, never requires a click.
//
// Session (11/08/26): queryPermission() can benignly return 'prompt'
// instead of 'granted' on the very first check of a session even when
// permission genuinely was granted previously — a known Chromium timing
// quirk, worse on managed-browser setups. One retry after a short delay
// resolves this in the common case without ever bothering the user.
async function tryReconnectSilently() {
  const handle = await _idbGetHandle();
  if (!handle) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        // v2.2 (23/11/26): Edge can still grant a folder that OneDrive has
        // since moved or re-synced. Trusting it made the first file read
        // throw, which stopped the load before the reconnect box or the
        // offline banner appeared (blank Hub). Read one entry to prove the
        // folder is still there; if not, forget it so the reconnect box
        // goes straight to the folder chooser.
        try {
          for await (const _name of handle.keys()) break;
        } catch (err) {
          console.warn('DPC Hub: the remembered folder no longer exists, so it has been forgotten:', err);
          _forgetStoredHandle();
          return false;
        }
        _folderHandle = handle;
        return true;
      }
    } catch {
      // Handle reference is stale (e.g. file moved/deleted) — no point
      // retrying, fall through to the normal picker flow below.
      return false;
    }
    if (attempt === 0) await new Promise(r => setTimeout(r, 300));
  }
  return false;
}

// Asks the browser to grant access again to the folder already stored in
// IndexedDB. Must run from a click. Returns true when _folderHandle is now
// usable. Does not load data: if the Hub started offline, reload the page
// afterwards so OneDrive data loads before anything is saved over it.
//
// v2.1 (19/11/26): requestPermission() uses up the click, so a picker
// opened straight after a refusal is blocked by the browser and the
// button seemed to do nothing. Callers now ask for a second click before
// opening the picker. A remembered folder that no longer exists (OneDrive
// moved or re-synced) is forgotten here so it is not retried.
let _storedHandlePromise = null;
function _storedHandle() {
  if (!_storedHandlePromise) _storedHandlePromise = _idbGetHandle();
  return _storedHandlePromise;
}
function _forgetStoredHandle() {
  _storedHandlePromise = Promise.resolve(null);
  _idbClearHandle();
}
async function requestStoredFolderPermission() {
  const handle = await _storedHandle();
  if (!handle || typeof handle.requestPermission !== 'function') return false;
  try {
    const state = await handle.requestPermission({ mode: 'readwrite' });
    if (state !== 'granted') {
      console.warn('DPC Hub: browser did not allow the remembered folder (' + state + ').');
      return false;
    }
    // Permission can be granted for a folder that has since gone. Reading
    // one entry proves it is still there.
    for await (const _name of handle.keys()) break;
    _folderHandle = handle;
    return true;
  } catch (err) {
    console.warn('DPC Hub: the remembered folder could not be reopened, so it has been forgotten:', err);
    _forgetStoredHandle();
    return false;
  }
}
async function hasStoredFolder() { return !!(await _storedHandle()); }

// Plain-English message for a failed folder chooser.
function _folderPickerErrorMessage(err) {
  console.warn('DPC Hub: folder chooser failed:', err);
  const name = err && err.name;
  if (name === 'AbortError') return 'No folder was chosen. Click the button to try again.';
  if (name === 'SecurityError') return 'Edge needs a fresh click to open the folder chooser. Click the button again.';
  if (name === 'NotAllowedError') return 'Edge did not allow the Hub to edit that folder. Click the padlock to the left of the web address, set File editing to Allow, then click the button again.';
  return 'Could not open the folder: ' + ((err && err.message) || 'unknown error') + '. Click the button to try again.';
}

// Opens the folder chooser and makes the chosen folder the Hub's folder.
// Must be the first thing a click handler does (nothing awaited before
// it). Unsaved changes go to the old folder before the switch. Returns
// true on success; throws the chooser's error otherwise.
async function _pickAndStoreFolder(ui) {
  const handle = await window.showDirectoryPicker({ id: 'dpc-hub-data', mode: 'readwrite' });
  if (_folderHandle && _dirty.size && ui) await _saveAllDirty(ui);
  _folderHandle = handle;
  localStorage.setItem(DPC_CONFIG.LS_KEYS.FOLDER_HANDLE_STORED, 'true');
  localStorage.setItem(DPC_CONFIG.LS_KEYS.PERMISSION_DATE, new Date().toISOString());
  _storedHandlePromise = Promise.resolve(handle);
  await _idbStoreHandle(handle);
  return true;
}

// Settings "Choose a different folder": goes straight to the chooser.
// Returns true when a folder was chosen, or the error message.
async function chooseFolderFromClick(ui) {
  try { return await _pickAndStoreFolder(ui); }
  catch (err) { return _folderPickerErrorMessage(err); }
}

// Stops auto-save before a reload, so data loaded while offline is never
// written over the real OneDrive files.
function pauseAutoSave() {
  if (_autoSaveTimer) clearInterval(_autoSaveTimer);
  _autoSaveTimer = null;
}

// For the Settings tab connection-status display.
function getConnectionStatus() {
  return _folderHandle ? 'connected' : 'offline';
}

// Session 70 (11/08/26): real gap — Settings could say "Connected"
// but never *which* folder, which is exactly what made an earlier
// mixed-browser OneDrive confusion this session hard to diagnose
// (was it connected to the right folder, a different one, or not at
// all?). FileSystemDirectoryHandle exposes its own folder name
// directly — no reason this wasn't already surfaced.
function getConnectedFolderName() {
  return _folderHandle ? _folderHandle.name : null;
}

// ── Public data store ─────────────────────────────────────────
// All modules read from and write to window.DPC_DATA.
// Never access OneDrive files directly from module files — always go through data.js.
window.DPC_DATA = {
  manifest:      null,
  areas:         { areas: [] },
  calendar:      { entries: [] },
  staff:         { staff: [] },
  afi:           { afis: [] },
  reflections:   { reflections: [] },
  templates:     { templates: [] },
  cpd:           { entries: [], plannedTraining: [], deliveredCPD: [] },
  digitalLeads:  { digitalLeads: [] },
  currentFocus:  { focuses: [] },
  notes:         { notes: [] },
  healthChecks:  { reviews: [] },
  actionPlans:   { plans: [] },
  departments:   { departments: [
    // Seeded defaults (Session 61, 11/08/26) — non-curriculum groups
    // Notes can link to, distinct from Areas. Growable: saveNoteDepartment()
    // adds a new one permanently the first time someone uses "Other".
    { id: 'executive', name: 'Executive' },
    { id: 'exams', name: 'Exams' },
    { id: 'it', name: 'IT' },
    { id: 'marketing', name: 'Marketing' },
    { id: 'hr', name: 'HR' },
    { id: 'finance', name: 'Finance' },
    { id: 'estates', name: 'Estates' },
    { id: 'mis', name: 'MIS' },
    { id: 'student-services', name: 'Student Services' },
  ] },
  aiRuns:        { runs: [] },
  // Named, dated groups of areas and staff the DPC is actively working
  // with (Session 68). Scoping the board and the report to a caseload is
  // what makes a count defensible; the dated history of who was in it is
  // itself evidence.
  caseloads:     { caseloads: [] },
  // Frozen milestone figures for the Milestone Impact Report (Session RAG-2).
  milestones:    { snapshots: [] },
  // Imported staff confidence responses (WCAG 2.2 AA / Accessibility Checker form).
  confidence:    { responses: [] },
  // Digital Accessibility and Inclusion: Registration (before the day) and
  // "How's it going" (after) responses, matched to staff profiles (dai.js).
  dai:           { responses: [], areaMap: {}, scaleMap: {} },
  // Answers to the VP's Digital Toolkit Evidence questions (inspection.js).
  inspection:    { answers: {} },
  // Cross-college activities (Session 66): Quick Capture entries that
  // belong to a focus, a Digital Lead or a Health Check review rather
  // than to one curriculum area. Area-bound activities stay in
  // area.activityLog[] exactly as before.
  activities:    { activities: [] },
};

// Dirty tracking: which files have unsaved changes
const _dirty = new Set();

// ── Step 1: Check File System Access API support ──────────────
function checkAPISupport() {
  if (typeof window.showDirectoryPicker !== 'function') {
    document.body.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;
                  background:#1D3557;padding:24px;">
        <div style="background:#fff;border-radius:12px;padding:40px;max-width:440px;text-align:center;">
          <h1 style="font:bold 24px Arial,sans-serif;color:#1D3557;margin-bottom:16px;">Browser not supported</h1>
          <p style="font:16px Arial,sans-serif;color:#334155;margin-bottom:24px;">
            DPC Hub requires Microsoft Edge or Google Chrome on a desktop device.
            Please open this page in Edge.
          </p>
        </div>
      </div>`;
    return false;
  }
  return true;
}

// ── Step 2: Check stored permission state ─────────────────────
function getPermissionState() {
  const stored      = localStorage.getItem(DPC_CONFIG.LS_KEYS.FOLDER_HANDLE_STORED);
  const permDateStr = localStorage.getItem(DPC_CONFIG.LS_KEYS.PERMISSION_DATE);
  if (!stored || stored !== 'true') return 'first-time';
  if (!permDateStr) return 'first-time';
  const permDate  = new Date(permDateStr);
  const daysSince = (Date.now() - permDate.getTime()) / (1000 * 60 * 60 * 24);
  if (daysSince >= DPC_CONFIG.PERMISSION_VALID_DAYS) return 'expired';
  return 'valid';
}

// ── Step 3a: First-time folder selection ──────────────────────
async function selectFolderFirstTime(ui) {
  return new Promise((resolve) => {
    ui.showFolderModal({
      title:   'Welcome to DPC Hub',
      message: 'Please select your OneDrive data folder to get started. This is a one-time setup — you\'ll reconnect once a week.',
      btnLabel:'Select OneDrive folder',
      onConfirm: async () => {
        try {
          await _pickAndStoreFolder(null);
          ui.hideFolderModal();
          resolve(true);
        } catch (err) {
          ui.showFolderModalError(_folderPickerErrorMessage(err));
        }
      }
    });
  });
}

// ── Step 3b: Weekly reconnect ─────────────────────────────────
// v2.3 (24/11/26): the button now opens the folder chooser straight away.
// Asking Edge to re-allow the remembered folder (requestPermission) was
// unreliable: Edge often shows that request only as a small icon in the
// address bar, so the click seemed to do nothing and the Hub waited for
// ever. The chooser is a full window and always appears. It reopens in
// the folder used last time (id 'dpc-hub-data'), so it is one more click.
async function reconnectFolder(ui) {
  const lastWeekSummary = buildLastWeekSummary();
  return new Promise((resolve) => {
    let busy = false;
    ui.showFolderModal({
      title:   'Good morning — weekly reconnect needed',
      message: 'Click the button, then choose your DPC-Hub > Data folder in OneDrive and click "Select folder". If Edge asks, choose "Edit files".',
      summary: lastWeekSummary,
      btnLabel:'Choose your OneDrive folder',
      allowOffline: true,
      onConfirm: async () => {
        if (busy) return;
        busy = true;
        // If nothing has come back after 10 seconds, say what to look for.
        const watchdog = setTimeout(() => {
          ui.showFolderModalError('No folder window yet? Look for a small folder or lock icon at the right-hand end of the address bar, click it and choose Allow. Then click the button again.');
        }, 10000);
        try {
          await _pickAndStoreFolder(ui);
          localStorage.setItem(DPC_CONFIG.LS_KEYS.FOLDER_HANDLE_STORED, 'true');
          localStorage.setItem(DPC_CONFIG.LS_KEYS.PERMISSION_DATE, new Date().toISOString());
          ui.hideFolderModal();
          resolve(true);
        } catch (err) {
          ui.showFolderModalError(_folderPickerErrorMessage(err) + ' (' + ((err && err.name) || 'Error') + ')');
        } finally {
          clearTimeout(watchdog);
          busy = false;
        }
      },
      onOffline: () => {
        ui.hideFolderModal();
        _pendingBanners.push({
          type: 'amber',
          message: 'Offline mode — changes will not be saved to OneDrive until you reconnect.',
          persistent: true,
        });
        resolve(false);
      }
    });
  });
}

function buildLastWeekSummary() {
  // Pull basic counts from current DPC_DATA for the weekly summary panel
  try {
    const afiCount  = getOpenGapAFIs().length;   // Job A5: gaps only — strengths are not loops
    const actCount  = (window.DPC_DATA.areas.areas || []).reduce((n, a) => n + (a.activityLog || []).length, 0);
    const refCount  = (window.DPC_DATA.reflections.reflections || []).length;
    return `Open loops: ${afiCount} · Activities logged: ${actCount} · Reflections received: ${refCount}`;
  } catch { return ''; }
}

// ── Read a JSON file from the connected OneDrive folder ───────
// Used for data that must never sit in the public repository: the
// health check baseline, the HoA tracker and Digital Lead imports.
// Returns { ok, data }. ok is false when no folder is connected or the
// file is missing, and data is the fallback.
async function readOneDriveJSON(filename, fallback) {
  if (!_folderHandle) return { ok: false, data: fallback };
  try {
    const fileHandle = await _folderHandle.getFileHandle(filename, { create: false });
    const file       = await fileHandle.getFile();
    return { ok: true, data: JSON.parse(await file.text()) };
  } catch (err) {
    if (!err || err.name !== 'NotFoundError') {
      console.warn('DPC Hub: could not read ' + filename + ' from OneDrive:', err);
    }
    return { ok: false, data: fallback };
  }
}

// ── Step 4: Load manifest ─────────────────────────────────────
async function loadManifest(ui) {
  if (!_folderHandle) {
    // Offline mode — no folder. Return null.
    return null;
  }
  try {
    const fileHandle = await _folderHandle.getFileHandle(DPC_CONFIG.MANIFEST_FILENAME, { create: false });
    const file       = await fileHandle.getFile();
    const text       = await file.text();
    const manifest   = JSON.parse(text);
    // Validate required fields
    if (!manifest.version || !manifest.files) {
      throw new Error('Manifest is missing required fields (version, files).');
    }
    window.DPC_DATA.manifest = manifest;
    return manifest;
  } catch (err) {
    if (err.name === 'NotFoundError') {
      // First time — create a blank manifest
      const blank = _buildBlankManifest();
      await _writeFile(DPC_CONFIG.MANIFEST_FILENAME, blank);
      window.DPC_DATA.manifest = blank;
      return blank;
    }
    if (err instanceof SyntaxError) {
      ui.showFatalError('dpc-manifest.json is corrupted and cannot be read. Please restore from a backup or select your folder again.', () => selectFolderFirstTime(ui));
      return null;
    }
    // Validation error
    ui.showFatalError(`Manifest error: ${err.message}`, () => selectFolderFirstTime(ui));
    return null;
  }
}

function _buildBlankManifest() {
  return {
    version:    DPC_CONFIG.HUB_VERSION,
    createdAt:  nowISO(),
    lastSync:   nowISO(),
    files: {
      areas:         'data-areas.json',
      calendar:      'data-calendar.json',
      staff:         'data-staff.json',
      afi:           'data-afi.json',
      reflections:   'data-reflections.json',
      templates:     'data-templates.json',
      cpd:           'data-cpd.json',
      digitalLeads:  'data-digital-leads.json',
      currentFocus:  'data-current-focus.json',
      notes:         'data-notes.json',
    }
  };
}

// ── Step 5: Load required files ───────────────────────────────
async function loadRequiredFiles(ui) {
  if (!_folderHandle) {
    // Job A1: offline is not a quiet state. Previously the Hub proceeded
    // with empty defaults and every module rendered zeros with nothing on
    // screen to say why. Record it and raise a blocking-tone banner.
    if (window.DPCProvenance) window.DPCProvenance.fillGaps();
    _pendingBanners.push({
      type:        'red',
      message:     'Not connected to OneDrive. The Hub is showing empty defaults — nothing on screen is your data. Reconnect the folder in Settings before reading any figure or generating a report.',
      dismissible: false,
    });
    return true;
  }

  const results = await Promise.allSettled(
    DPC_CONFIG.REQUIRED_FILES.map(filename => _readFile(filename))
  );

  for (let i = 0; i < results.length; i++) {
    const filename = DPC_CONFIG.REQUIRED_FILES[i];
    const result   = results[i];
    if (result.status === 'rejected') {
      // v2.3: the file is there but Edge could not read it. Do not write
      // over it; say which file and why, so it can be fixed in OneDrive.
      _pendingBanners.push({
        type:        'red',
        message:     `${filename} is in your OneDrive folder but could not be read (${_unreadable.get(filename) || 'read error'}). It has not been changed. In File Explorer, right-click the DPC-Hub Data folder, choose "Always keep on this device", wait for the green ticks, then reload the Hub.`,
        dismissible: false,
      });
      continue;
    }
    if (result.value === null) {
      // Try to create the file with defaults
      if (filename === 'data-areas.json') {
        const seedData = await _buildDefaultAreas();
        await _writeFile(filename, seedData);
        window.DPC_DATA.areas = seedData;
        if (window.DPCProvenance) {
          window.DPCProvenance.record(filename, window.DPCProvenance.SOURCE.SEED, seedData, null);
        }
        _pendingBanners.push({
          type:        'red',
          message:     'Curriculum areas were built from the repository seed file, not your OneDrive records. Health Check, AFI and activity counts will read low. Do not report from this state.',
          dismissible: false,
        });
      } else if (filename === 'data-calendar.json') {
        const def = { entries: [] };
        await _writeFile(filename, def);
        window.DPC_DATA.calendar = def;
        if (window.DPCProvenance) {
          window.DPCProvenance.record(filename, window.DPCProvenance.SOURCE.EMPTY, def, null);
        }
      }
    } else {
      _assignToStore(filename, result.value);
      if (window.DPCProvenance) {
        window.DPCProvenance.record(
          filename, window.DPCProvenance.SOURCE.ONEDRIVE, result.value, _fileMeta[filename]
        );
      }
    }
  }
  return true;
}

// ── Step 6: Load optional files ───────────────────────────────
async function loadOptionalFiles() {
  if (!_folderHandle) return; // Offline — defaults already set

  const results = await Promise.allSettled(
    DPC_CONFIG.OPTIONAL_FILES.map(filename => _readFile(filename))
  );

  for (let i = 0; i < results.length; i++) {
    const filename = DPC_CONFIG.OPTIONAL_FILES[i];
    const result   = results[i];
    if (result.status === 'rejected') {
      // v2.3: present but unreadable. Use the empty default on screen but
      // never save it over the real file (_writeFile refuses).
      const defaultVal = DEFAULT_DATA[filename];
      if (defaultVal) _assignToStore(filename, defaultVal);
      _pendingBanners.push({
        type:        'red',
        message:     `${filename} could not be read (${_unreadable.get(filename) || 'read error'}), so that part of the Hub is showing empty. The file has not been changed. Set the DPC-Hub Data folder to "Always keep on this device" in File Explorer, then reload.`,
        dismissible: false,
      });
      continue;
    }
    if (result.value === null) {
      // File missing — use default, queue a non-blocking banner
      const defaultVal = DEFAULT_DATA[filename];
      if (defaultVal) _assignToStore(filename, defaultVal);
      if (window.DPCProvenance) {
        window.DPCProvenance.record(filename, window.DPCProvenance.SOURCE.EMPTY, defaultVal, null);
      }
      // data-activities.json is created by the first cross-college Quick
      // Capture, so "missing" is the normal starting state rather than a
      // data-integrity problem. Mark it dirty so the next auto-save
      // writes it, and do not raise a banner for it.
      if (filename === 'data-activities.json' || filename === 'data-caseloads.json' || filename === 'data-milestones.json' || filename === 'data-confidence.json' || filename === 'data-dai.json' || filename === 'data-inspection.json') { _dirty.add(filename); continue; }
      _pendingBanners.push({
        type:      'amber',
        message:   `${filename} not found — this module will start empty. Any figure drawn from it will read zero.`,
        dismissible: true,
      });
    } else {
      _assignToStore(filename, result.value);
      if (window.DPCProvenance) {
        window.DPCProvenance.record(
          filename, window.DPCProvenance.SOURCE.ONEDRIVE, result.value, _fileMeta[filename]
        );
      }
    }
  }
}

// ── Step 9: Initialise auto-save ──────────────────────────────
function initAutoSave(ui) {
  _lastSavedSnap = _snapshotData();
  _autoSaveTimer = setInterval(async () => {
    const current = _snapshotData();
    if (current === _lastSavedSnap) return; // Nothing changed
    await _saveAllDirty(ui);
  }, DPC_CONFIG.AUTOSAVE_INTERVAL_MS);
}

async function _saveAllDirty(ui) {
  if (!_folderHandle) {
    // Offline — write to localStorage only
    _writeLocalSnapshot();
    return;
  }
  ui.showSaveIndicator('saving');
  const errors = [];
  const promises = [..._dirty].filter(f => !_unreadable.has(f)).map(async (filename) => {
    try {
      const data = _getDataForFile(filename);
      await _writeFile(filename, data);
      _dirty.delete(filename);
    } catch (err) {
      errors.push(filename);
      console.error(`DPC Hub: failed to save ${filename}:`, err);
    }
  });
  await Promise.allSettled(promises);
  _lastSavedSnap = _snapshotData();
  _writeLocalSnapshot();
  if (errors.length > 0) {
    ui.showToast('warning', `Auto-save failed for: ${errors.join(', ')}. Check OneDrive connection.`, true);
  } else {
    ui.showSaveIndicator('saved');
  }
  // October 2026: after a save to the folder, refresh the task list copy
  // Claude reads (claude-inbox.js). Debounced there; does nothing if the
  // tasks have not changed or no key is set.
  if (typeof ciQueueTaskSync === 'function') ciQueueTaskSync();
}

// ── Step 10: Session snapshot check ──────────────────────────
async function checkSessionSnapshot(ui) {
  const snapshot  = localStorage.getItem(DPC_CONFIG.LS_KEYS.SESSION_SNAPSHOT);
  const snapAt    = localStorage.getItem(DPC_CONFIG.LS_KEYS.SNAPSHOT_AT);
  if (!snapshot || !snapAt) return;
  const age = (Date.now() - new Date(snapAt).getTime()) / (1000 * 60 * 60);
  if (age > 24) return; // Snapshot too old
  // Show restore banner
  let snapTime = '';
  try { snapTime = new Date(snapAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); } catch { snapTime = 'earlier'; }
  ui.showRestoreBanner(snapTime, async () => {
    try {
      const parsed = JSON.parse(snapshot);
      Object.assign(window.DPC_DATA, parsed);
      markAllDirty();
      // Job A1 (fixed 09/09/26): a restored snapshot is unsaved local work
      // layered on top of what already loaded — not a replacement source.
      // v1.0 recorded it as a source, which overwrote the real OneDrive
      // provenance and file timestamps for every domain and pushed a
      // perfectly healthy session to "Partial data". Mark it as an overlay
      // and refresh the counts instead.
      if (window.DPCProvenance) {
        for (const meta of Object.values(window.DPCProvenance.DOMAINS)) {
          if (Object.prototype.hasOwnProperty.call(parsed, meta.key)) {
            window.DPCProvenance.markRestored(meta.key, snapAt);
            window.DPCProvenance.recount(meta.key, parsed[meta.key]);
          }
        }
        window.DPCProvenance.renderBadge();
      }
      ui.showToast('success', 'Session restored successfully.');
      ui.hideRestoreBanner();
    } catch {
      ui.showToast('error', 'Could not restore session — snapshot may be corrupted.');
    }
  });
}

// ── Public: full load sequence ────────────────────────────────
async function loadHub(ui) {
  if (!checkAPISupport()) return false;

  // Session 34: try a real, silent reconnect first — this is the fix for
  // the connection-persistence bug. Only fall back to the old
  // localStorage-flag-based modal flow if silent reconnect genuinely fails
  // (first ever visit, permission actually revoked, or IndexedDB
  // unavailable). Preserves all existing modal/offline behaviour as the
  // fallback path — nothing already working is being removed.
  const reconnected = await tryReconnectSilently();

  if (!reconnected) {
    const permState = getPermissionState();

    if (permState === 'first-time') {
      localStorage.removeItem(DPC_CONFIG.LS_KEYS.FOLDER_HANDLE_STORED);
      localStorage.removeItem(DPC_CONFIG.LS_KEYS.PERMISSION_DATE);
      await selectFolderFirstTime(ui);
    } else {
      // Session (11/08/26): 'expired' AND 'valid' both land here now.
      // Previously only 'expired' triggered the reconnect modal — if
      // localStorage said the permission was still 'valid' but the live
      // browser check (tryReconnectSilently) failed anyway, the Hub used
      // to silently continue in a fully empty offline state with no
      // indication anything was wrong. That silent-blank state is the
      // bug being fixed here: any time we believe we should be connected
      // but genuinely aren't, the user gets the same one-click reconnect
      // modal already used for the weekly-expiry case, instead of an
      // unexplained empty Hub that only a manual hard refresh happened
      // to fix.
      await reconnectFolder(ui);
    }
    // If still no folder after this (user chose offline mode) — continue
    // with defaults, same as before.
  }

  // v2.2 (23/11/26): a folder that fails part-way through loading no
  // longer leaves a blank Hub. Drop the folder, carry on with empty
  // defaults under the red "Not connected" banner, and say what happened.
  try {
    await loadManifest(ui);
    await loadRequiredFiles(ui);
    await loadOptionalFiles();
  } catch (err) {
    console.error('DPC Hub: could not read the OneDrive folder:', err);
    _folderHandle = null;
    _forgetStoredHandle();
    _pendingBanners.push({
      type:        'red',
      message:     'The Hub could not read your OneDrive folder (it may have been moved or re-synced). Go to Settings and click "Choose a different folder", then pick your DPC-Hub &gt; Data folder.',
      dismissible: false,
    });
    await loadRequiredFiles(ui);
  }
  await checkSessionSnapshot(ui);
  initAutoSave(ui);

  // Job A5: stamp a source onto any record that predates the field.
  try { migrateAFISource(); } catch (e) { console.warn('DPC Hub: AFI source backfill skipped:', e); }
  // Session RAG-3: re-score every Health Check with the Copilot support
  // priority method (support-priority.js). Writes only if a score changes.
  try { if (typeof hcRefreshPriorityScores === 'function') hcRefreshPriorityScores(); } catch (e) { console.warn('DPC Hub: support priority refresh skipped:', e); }

  // Job A1: settle the provenance record and paint the header badge before
  // any module renders a figure.
  if (window.DPCProvenance) {
    window.DPCProvenance.init(getConnectionStatus() === 'connected', getConnectedFolderName());
  }

  // Show any queued banners
  for (const banner of _pendingBanners) {
    ui.showBanner(banner);
  }
  _pendingBanners = [];

  // Monday morning orientation
  if (new Date().getDay() === 1) {
    ui.showMondayBanner(buildLastWeekSummary());
  }

  console.log(`DPC Hub loaded — ${nowISO()} — ${(window.DPC_DATA.areas.areas || []).length} areas, ${(window.DPC_DATA.staff.staff || []).length} staff, ${getOpenGapAFIs().length} open AFIs (${getStrengthAFIs().length} strengths held separately).`);
  return true;
}

// ── Public: save a specific area record ──────────────────────
function saveArea(areaData) {
  const areas = window.DPC_DATA.areas.areas;
  const idx = areas.findIndex(a => a.areaCode === areaData.areaCode);
  if (idx >= 0) {
    areas[idx] = { ...areaData, lastUpdated: nowISO() };
  } else {
    areas.push({ ...areaData, lastUpdated: nowISO() });
  }
  _dirty.add('data-areas.json');
  _writeLocalSnapshot();
}

// ── Industry-Specific Digital Skills (Session 60, 11/08/26) ────────
// Design: INDUSTRY_SKILLS_DEFAULTS (schema.js) is a default MENU per
// area, seeded from the researched baselining framework. Each area's
// actual agreed set lives on area.industrySkills[] — seeded once,
// then select/deselect/reword/add per area from there. Editing the
// defaults later never retroactively changes an area already seeded —
// that's deliberate, matching how a HoA's agreed list is meant to be a
// point-in-time agreement, not silently redrawn under them.
//
// Deselecting greys a skill out — it stays in the list, visible, one
// click to restore. It is never deleted. Only genuinely custom skills
// (isCustom: true) can be deleted outright, since they were never part
// of the research-anchored default and have no agreement history yet.
function initIndustrySkillsForArea(areaCode) {
  const area = window.DPC_DATA.areas.areas.find(a => a.areaCode === areaCode);
  if (!area) return null;
  if (!area.industrySkills) {
    const defaults = (typeof INDUSTRY_SKILLS_DEFAULTS !== 'undefined' && INDUSTRY_SKILLS_DEFAULTS[areaCode]) || [];
    area.industrySkills = defaults.map(d => ({
      skillId: generateId(),
      name: d.name,
      stage1: d.stage1,
      stage2: d.stage2,
      stage3: d.stage3,
      selected: true,
      isCustom: false,
      source: d.source || 'Research-derived default — no citation recorded',
    }));
    saveArea(area);
  }
  return area;
}

function toggleIndustrySkillSelected(areaCode, skillId, selected) {
  const area = window.DPC_DATA.areas.areas.find(a => a.areaCode === areaCode);
  if (!area || !area.industrySkills) return;
  const skill = area.industrySkills.find(s => s.skillId === skillId);
  if (!skill) return;
  skill.selected = selected;
  saveArea(area);
}

function updateIndustrySkillField(areaCode, skillId, field, value) {
  const area = window.DPC_DATA.areas.areas.find(a => a.areaCode === areaCode);
  if (!area || !area.industrySkills) return;
  const skill = area.industrySkills.find(s => s.skillId === skillId);
  if (!skill || !['name','stage1','stage2','stage3'].includes(field)) return;
  skill[field] = value;
  saveArea(area);
}

function addCustomIndustrySkill(areaCode, { name, stage1, stage2, stage3 }) {
  const area = window.DPC_DATA.areas.areas.find(a => a.areaCode === areaCode);
  if (!area) return;
  area.industrySkills = area.industrySkills || [];
  area.industrySkills.push({
    skillId: generateId(),
    name: name || 'Untitled skill',
    stage1: stage1 || '', stage2: stage2 || '', stage3: stage3 || '',
    selected: true,
    isCustom: true,
    source: 'custom',
  });
  saveArea(area);
}

function deleteCustomIndustrySkill(areaCode, skillId) {
  const area = window.DPC_DATA.areas.areas.find(a => a.areaCode === areaCode);
  if (!area || !area.industrySkills) return;
  const skill = area.industrySkills.find(s => s.skillId === skillId);
  if (!skill || !skill.isCustom) return; // research-sourced skills are never deletable, only greyed
  area.industrySkills = area.industrySkills.filter(s => s.skillId !== skillId);
  saveArea(area);
}

// ── Area rename / archive (Session 38) ──────────────────────────
// Built because the real area structure turned out to be genuinely
// unsettled — two source documents partially disagreed, several codes
// are still undecided, and Cass' own doc flags multiple possible future
// mergers (EFE/EHE, FIP -> four SEND programmes). areaCode is used as a
// foreign key across staff, AFIs, Health Checks, Resource Library shares,
// CPD entries and calendar entries — every one of those needs updating
// together, or a rename silently orphans real people's records.
//
// renameAreaCode always cascades through every one of those stores. It
// does NOT touch data-resource-tag-map.json (Learning Studio matching —
// not area-specific) or Supabase sync captures (Phase 7, parked, out of
// scope). If a new record type gains its own areaCode field later,
// extend the sweep list here — this is the one place it should live.
function renameAreaCode(oldCode, newCode) {
  if (!oldCode || !newCode || oldCode === newCode) return { changed: 0 };
  let changed = 0;

  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === oldCode);
  if (area) { area.areaCode = newCode; area.lastUpdated = nowISO(); changed++; }
  _dirty.add('data-areas.json');

  const sweep = [
    { store: () => (window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || [], file: 'data-staff.json' },
    { store: () => (window.DPC_DATA.afi && window.DPC_DATA.afi.afis) || [], file: 'data-afi.json' },
    { store: () => (window.DPC_DATA.resourceLibrary && window.DPC_DATA.resourceLibrary.shares) || [], file: 'data-resource-library.json' },
    { store: () => (window.DPC_DATA.healthChecks && window.DPC_DATA.healthChecks.reviews) || [], file: 'data-health-checks.json' },
    { store: () => (window.DPC_DATA.cpd && window.DPC_DATA.cpd.deliveredCPD) || [], file: 'data-cpd.json' },
    { store: () => (window.DPC_DATA.calendar && window.DPC_DATA.calendar.entries) || [], file: 'data-calendar.json' },
  ];

  sweep.forEach(({ store, file }) => {
    const records = store();
    let touchedThisStore = false;
    records.forEach(r => {
      if (r.areaCode === oldCode) { r.areaCode = newCode; changed++; touchedThisStore = true; }
    });
    if (touchedThisStore) _dirty.add(file);
  });

  _writeLocalSnapshot();
  return { changed };
}

// Soft-hide rather than delete — an area with real linked history (staff,
// AFIs, Health Checks) should never be silently removed. Archived areas
// drop out of _getAreas() by default (see areas.js) but every record
// still pointing at that areaCode stays fully intact and queryable.
function archiveArea(areaCode, archived = true) {
  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (!area) return false;
  area.archived = archived;
  area.lastUpdated = nowISO();
  _dirty.add('data-areas.json');
  _writeLocalSnapshot();
  return true;
}

// ── Area merge (Session 46) ──────────────────────────────────────
// Different from renameAreaCode: that function changes ONE area's own
// code and sweeps every linked record to match. This one is for when the
// target area already exists and the source should be absorbed into it —
// e.g. consolidating FAU/FCO/FEH/FPL back into SEL. Every linked record
// (staff, AFIs, Health Checks, resource shares, CPD, calendar) moves from
// sourceCode to targetCode, then the source area is archived, not
// deleted — its history stays intact and auditable, it just stops
// appearing as an active area.
function mergeAreaInto(sourceCode, targetCode) {
  if (!sourceCode || !targetCode || sourceCode === targetCode) return { changed: 0 };
  const target = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === targetCode);
  if (!target) return { changed: 0, error: 'Target area does not exist' };

  let changed = 0;
  const sweep = [
    { store: () => (window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || [], file: 'data-staff.json' },
    { store: () => (window.DPC_DATA.afi && window.DPC_DATA.afi.afis) || [], file: 'data-afi.json' },
    { store: () => (window.DPC_DATA.resourceLibrary && window.DPC_DATA.resourceLibrary.shares) || [], file: 'data-resource-library.json' },
    { store: () => (window.DPC_DATA.healthChecks && window.DPC_DATA.healthChecks.reviews) || [], file: 'data-health-checks.json' },
    { store: () => (window.DPC_DATA.cpd && window.DPC_DATA.cpd.deliveredCPD) || [], file: 'data-cpd.json' },
    { store: () => (window.DPC_DATA.calendar && window.DPC_DATA.calendar.entries) || [], file: 'data-calendar.json' },
    { store: () => (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || [], file: 'data-action-plans.json' },
    { store: () => (window.DPC_DATA.digitalLeads && window.DPC_DATA.digitalLeads.digitalLeads) || [], file: 'data-digital-leads.json' },
  ];

  sweep.forEach(({ store, file }) => {
    const records = store();
    let touched = false;
    records.forEach(r => {
      if (r.areaCode === sourceCode) { r.areaCode = targetCode; changed++; touched = true; }
    });
    if (touched) _dirty.add(file);
  });

  archiveArea(sourceCode, true);
  target.lastUpdated = nowISO();
  _dirty.add('data-areas.json');
  _writeLocalSnapshot();
  return { changed };
}

// ── Departments (Session 39) ─────────────────────────────────────
// Several areas turned out to be genuinely multi-department in real
// practice — PAP (Performing Arts / Music), DCI (several digital
// departments), SEL (distinct SEND programmes), SMS (individual A-Level
// subjects). Rather than duplicating a department field onto every
// record type (AFIs, Health Checks, resource shares...), departments are
// stored ONE level: nested inside the area (area.departments[]) as the
// catalog, and staff.departmentCode as the single, optional pointer.
// Every other record type is already tied to a staffId (Health Checks,
// AFIs) or a set of staffIds (Resource Library shares) — department for
// those is derived by looking up that staff member's departmentCode when
// needed, not stored redundantly. This is the same reasoning as areaCode
// living on staff and being the join key everywhere else, one level down.
//
// An area with no departments defined behaves exactly as before —
// departmentCode stays null/optional, nothing forces its use.

function saveDepartment(areaCode, dept) {
  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (!area) return null;
  if (!area.departments) area.departments = [];
  const idx = area.departments.findIndex(d => d.departmentCode === dept.departmentCode);
  if (idx >= 0) {
    area.departments[idx] = { ...area.departments[idx], ...dept };
  } else {
    area.departments.push({ archived: false, ...dept });
  }
  area.lastUpdated = nowISO();
  _dirty.add('data-areas.json');
  _writeLocalSnapshot();
  return area.departments;
}

// Cascades through staff.departmentCode for every staff member in this
// area currently assigned to the old department code — same rename-safety
// principle as renameAreaCode, one level down.
function renameDepartmentCode(areaCode, oldCode, newCode) {
  if (!oldCode || !newCode || oldCode === newCode) return { changed: 0 };
  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (!area || !area.departments) return { changed: 0 };

  const dept = area.departments.find(d => d.departmentCode === oldCode);
  if (dept) dept.departmentCode = newCode;
  area.lastUpdated = nowISO();
  _dirty.add('data-areas.json');

  let changed = dept ? 1 : 0;
  const staff = (window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || [];
  staff.forEach(s => {
    if (s.areaCode === areaCode && s.departmentCode === oldCode) { s.departmentCode = newCode; changed++; }
  });
  if (changed > (dept ? 1 : 0)) _dirty.add('data-staff.json');

  _writeLocalSnapshot();
  return { changed };
}

function archiveDepartment(areaCode, deptCode, archived = true) {
  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (!area || !area.departments) return false;
  const dept = area.departments.find(d => d.departmentCode === deptCode);
  if (!dept) return false;
  dept.archived = archived;
  area.lastUpdated = nowISO();
  _dirty.add('data-areas.json');
  _writeLocalSnapshot();
  return true;
}

// ── RAG suggestions (Session 41) ─────────────────────────────────
// Discovered before building this: area.ragDimensions already carries
// real, human-entered scores WITH rationale text and a full snapshot
// history (js/rag.js) — 8 dimensions (staffCapability, hoaLeadership,
// infrastructure, digitalSkillsAssessment, curriculumIntegration,
// learnerReadiness, accessibilityInclusion, digitalLeadEngagement), not
// the 5 Health Check focus areas. An earlier draft of this function
// auto-computed and overwrote area.ragDimensions directly — that would
// have silently destroyed real rationale someone had written. Rebuilt as
// advisory only: never writes anything, just returns a suggestion for
// rag.js's existing "Update RAG scores" modal to show and pre-fill,
// which the human still has to actively confirm and save.
//
// Honest scope, not all 8 dimensions equally: only 'accessibilityInclusion'
// has a real, direct Hub data source (Health Check indicator scores are
// specifically about accessible/inclusive digital practice). The other 7
// genuinely aren't measured by anything in the Hub yet — staffCapability,
// hoaLeadership and digitalLeadEngagement in particular would need
// different data (general digital confidence, leadership judgement,
// Digital Lead activity tracking) that doesn't exist as structured data
// here. For those, the only honest fallback is area.historicalRAG — one
// overall figure from the pre-Hub tracker, explicitly labelled as a
// coarse, non-dimension-specific, lower-confidence guide per Graeme's
// own framing ("historical is less solid ground, it can guide").
// ── Health Check basis for RAG (Session 64) ──────────────────────
// The Accessibility & Inclusion RAG dimension is derived from Health
// Check data: latest review per staff member in the area, averaged
// across their scored focus areas. That average is a continuous number,
// but the stored RAG score is an integer 1-5, so rounding it on the way
// out used to destroy the only figure precise enough to detect drift.
//
// This returns the UNROUNDED basis plus the per-staff contributions it
// was built from, so two things become possible: a real 0.25/0.5
// threshold, and an explanation of *why* it moved — because who is in
// the set changed, or because the same people scored differently. Those
// are very different findings and must not be reported as one number.
function getHCBasisForArea(areaCode) {
  const reviews = typeof _hcGetReviewsForArea === 'function' ? _hcGetReviewsForArea(areaCode) : [];
  const byStaff = {};
  reviews.forEach(r => {
    if (!byStaff[r.staffId] || (r.date || '') > (byStaff[r.staffId].date || '')) byStaff[r.staffId] = r;
  });

  const staffAvgs = {}, reviewIds = {};
  Object.entries(byStaff).forEach(([staffId, r]) => {
    const vals = Object.values(r.domains || {}).map(d => d.avgScore).filter(v => v != null);
    if (!vals.length) return;
    staffAvgs[staffId] = vals.reduce((a, b) => a + b, 0) / vals.length;
    reviewIds[staffId] = r.reviewId;
  });

  const contributions = Object.values(staffAvgs);
  if (!contributions.length) return null;

  return {
    raw: contributions.reduce((a, b) => a + b, 0) / contributions.length,
    staffAvgs, reviewIds,
    staffCount: contributions.length,
    computedAt: nowISO(),
  };
}

function getSuggestedRAGScore(areaCode, dimensionId) {
  if (dimensionId === 'accessibilityInclusion') {
    const basis = getHCBasisForArea(areaCode);
    if (basis) {
      return {
        value: Math.round(basis.raw),
        raw: basis.raw,
        source: 'health-check',
        confidence: 'high',
        staffCount: basis.staffCount,
      };
    }
  }

  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (area && area.historicalRAG && area.historicalRAG.overall != null) {
    return { value: area.historicalRAG.overall, source: 'historical', confidence: 'low', staffCount: 0 };
  }

  return null;
}

// Stamps the basis onto the area at the moment a RAG snapshot is saved,
// so the next drift check has something honest to measure against.
// Called from rag.js on save.
function recordRAGBasis(area) {
  if (!area) return null;
  const basis = getHCBasisForArea(area.areaCode);
  if (!basis) return null;
  if (!area.ragBasis) area.ragBasis = {};
  area.ragBasis.accessibilityInclusion = basis;
  return basis;
}

// Drift between the basis captured at the last RAG save and the basis
// as it stands now. Returns null when there is nothing meaningful to
// compare — no Health Check data, or no basis captured yet (which is
// the case for every area until the next time its RAG is saved; that is
// deliberate, a fabricated baseline would produce fictional drift).
//
// Tiers: under 0.25 is noise on a 1-5 scale and stays silent; 0.25 to
// 0.5 is worth knowing; 0.5 and over is worth acting on.
function getRAGDrift(areaCode) {
  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (!area) return null;
  const prev = area.ragBasis && area.ragBasis.accessibilityInclusion;
  const now  = getHCBasisForArea(areaCode);
  if (!now) return null;
  if (!prev) return { areaCode, state: 'no-baseline', currentRaw: now.raw, staffCount: now.staffCount };

  const delta = now.raw - prev.raw;
  const abs = Math.abs(delta);
  const tier = abs >= 0.5 ? 'act' : abs >= 0.25 ? 'watch' : 'quiet';

  // Decompose the movement. Staff present in both sets tell you whether
  // practice changed; staff entering or leaving tell you the basis
  // changed underneath you. Reporting only the headline number would
  // let "I happened to review four confident people" read as improvement.
  const prevIds = Object.keys(prev.staffAvgs || {});
  const nowIds  = Object.keys(now.staffAvgs || {});
  const shared  = nowIds.filter(id => prevIds.includes(id));
  const added   = nowIds.filter(id => !prevIds.includes(id));
  const removed = prevIds.filter(id => !nowIds.includes(id));

  let practiceDelta = 0;
  const moved = [];
  if (shared.length) {
    const then = shared.reduce((s, id) => s + prev.staffAvgs[id], 0) / shared.length;
    const nowS = shared.reduce((s, id) => s + now.staffAvgs[id], 0) / shared.length;
    practiceDelta = nowS - then;
    shared.forEach(id => {
      const d = now.staffAvgs[id] - prev.staffAvgs[id];
      if (Math.abs(d) >= 0.25) moved.push({ staffId: id, delta: d });
    });
  }
  const compositionDelta = delta - practiceDelta;

  return {
    areaCode, state: 'ok',
    previousRaw: prev.raw, currentRaw: now.raw, delta, tier,
    storedScore: (area.ragDimensions && area.ragDimensions.accessibilityInclusion && area.ragDimensions.accessibilityInclusion.score) || null,
    suggestedScore: Math.round(now.raw),
    staffCount: now.staffCount,
    practiceDelta, compositionDelta,
    added, removed, moved,
    since: prev.computedAt,
  };
}

// One-line plain-English cause, dominant factor first.
function describeRAGDrift(drift) {
  if (!drift || drift.state !== 'ok') return '';
  const nm = (id) => {
    const s = (window.DPC_DATA.staff && window.DPC_DATA.staff.staff || []).find(x => x.staffId === id);
    return s ? s.name : 'a staff member';
  };
  const dir = drift.delta > 0 ? 'up' : 'down';
  const parts = [];

  if (Math.abs(drift.compositionDelta) >= Math.abs(drift.practiceDelta)) {
    if (drift.added.length) parts.push(`${drift.added.length} newly reviewed staff entered the average (${drift.added.slice(0, 3).map(nm).join(', ')}${drift.added.length > 3 ? ', …' : ''})`);
    if (drift.removed.length) parts.push(`${drift.removed.length} no longer counted`);
    if (parts.length) parts.push('so who is in the set changed, not necessarily practice');
  } else {
    const up = drift.moved.filter(m => m.delta > 0).length;
    const dn = drift.moved.filter(m => m.delta < 0).length;
    if (up || dn) parts.push(`re-reviewed staff moved: ${up} up, ${dn} down`);
    parts.push('same people, different scores');
  }
  if (!parts.length) parts.push('small shifts across the set, no single cause');
  return `${dir} ${Math.abs(drift.delta).toFixed(2)} across ${drift.staffCount} staff — ${parts.join('; ')}.`;
}

// Everything the homepage prompt needs, in one pass.
function getAttentionItems() {
  const reviews = (window.DPC_DATA.healthChecks && window.DPC_DATA.healthChecks.reviews) || [];
  const plans   = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || [];
  const planned = new Set(plans.map(p => p.sourceHealthCheckReviewId).filter(Boolean));

  const unplanned = reviews.filter(r =>
    !planned.has(r.reviewId) &&
    Object.values(r.domains || {}).some(d => d.actionIdentified && d.actionDescription)
  );

  const drifts = [];
  (window.DPC_DATA.areas && window.DPC_DATA.areas.areas || []).forEach(a => {
    const d = getRAGDrift(a.areaCode);
    if (d && d.state === 'ok' && d.tier !== 'quiet') drifts.push(d);
  });
  drifts.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));

  return { unplanned, unplannedCount: unplanned.length, drifts };
}

function saveHistoricalRAG(areaCode, overallValue) {
  const area = (window.DPC_DATA.areas.areas || []).find(a => a.areaCode === areaCode);
  if (!area) return false;
  if (!area.historicalRAG) area.historicalRAG = {};
  area.historicalRAG.overall = overallValue;
  saveArea(area);
  return true;
}

// ── Action Plans (Session 41) ─────────────────────────────────────
function saveActionPlan(plan) {
  if (!window.DPC_DATA.actionPlans) window.DPC_DATA.actionPlans = { plans: [] };
  const plans = window.DPC_DATA.actionPlans.plans;
  const idx = plans.findIndex(p => p.planId === plan.planId);
  if (idx >= 0) {
    plans[idx] = { ...plan, lastUpdated: nowISO() };
  } else {
    plans.push({ ...plan, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-action-plans.json');
  _writeLocalSnapshot();
}

// ── Action Plan refinement (Session 47) ──────────────────────────
// "Refined detail by role (me, them, HoA, staff), accountability,
// timeframes, success criteria" — one plan now holds multiple
// actionItems, each independently assigned and trackable, rather than
// the plan-level aim/successCriteria being the only detail available.
const ACTION_ITEM_ROLE = Object.freeze({
  DPC: 'dpc', DIGITAL_LEAD: 'digital-lead', HOA: 'hoa', STAFF: 'staff',
});

function addActionItem(planId, item) {
  const plan = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans || []).find(p => p.planId === planId);
  if (!plan) return null;
  if (!plan.actionItems) plan.actionItems = [];
  const newItem = { itemId: generateId(), done: false, ...item };
  plan.actionItems.push(newItem);
  saveActionPlan(plan);
  return newItem;
}

function toggleActionItemDone(planId, itemId, done) {
  const plan = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans || []).find(p => p.planId === planId);
  if (!plan || !plan.actionItems) return false;
  const item = plan.actionItems.find(i => i.itemId === itemId);
  if (!item) return false;
  item.done = done;
  saveActionPlan(plan);
  return true;
}

// Closing a plan requires a report — written now, or a placeholder that
// can be filled in / a fileRef attached later. Never silently closes
// without SOME record of what happened, since that's the whole point of
// tracking impact.
function closeActionPlan(planId, reportText, fileRef = null) {
  const plan = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans || []).find(p => p.planId === planId);
  if (!plan) return false;
  plan.status = 'complete';
  plan.closureReport = { text: reportText || '', fileRef, closedAt: nowISO() };
  saveActionPlan(plan);
  return true;
}

function reopenActionPlan(planId) {
  const plan = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans || []).find(p => p.planId === planId);
  if (!plan) return false;
  plan.status = 'active';
  saveActionPlan(plan);
  return true;
}

// ── Auto-generated individual Action Plans (Session 50) ───────────
// One Health Check review with any actionIdentified domain becomes a
// real, individual Action Plan for that person — one action item per
// flagged domain, using the assessor's own actionDescription as the
// item text, defaulting to Staff as the responsible role since the
// action was identified as theirs to work on. Nothing invented: if a
// domain has no actionDescription text, it's skipped rather than
// creating an empty item.
// ── Shared Action Plan card rendering (Session 51) ────────────────
// Built because the same real bug existed in three separate places at
// once: Staff, Areas, and Digital Leads each had their own copy of
// "show a plan," and only the Digital Leads version actually showed the
// real action items — the other two only showed the generic templated
// aim/successCriteria text, never the specific gaps a Health Check
// actually flagged. One function now, used everywhere a plan is listed,
// so this can't quietly drift apart again.
const ACTION_ITEM_ROLE_LABELS = Object.freeze({
  dpc: 'Me (DPC)', 'digital-lead': 'Digital Lead', hoa: 'Head of Area', staff: 'Staff',
});

// Session (10/08/26): added the `editable` option and the matching
// wireActionPlanCard() below. Before this, only the Digital Leads
// drill-down could add items / tick items done / close a plan — Staff
// and Areas could only view. That's exactly the drift this shared
// renderer was built to prevent (see Session 51 comment history),
// just recurring in a different shape: display had stayed shared,
// but editing had quietly grown its own private copy in Digital Leads.
// Both now go through this one function.
function renderActionPlanCard(plan, opts = {}) {
  const esc = opts.esc || ((s) => s == null ? '' : String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'));
  const fmtDate = opts.fmtDate || ((iso) => { if (!iso) return ''; try { return new Date(iso.split('T')[0]+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}); } catch { return iso; } });
  const allStaff = (window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || [];
  const staffNames = (plan.staffIds || []).map(id => { const s = allStaff.find(x => x.staffId === id); return s ? s.name : id; }).join(', ') || 'Whole team';
  const items = plan.actionItems || [];
  const openCount = items.filter(i => !i.done).length;
  const editable = !!opts.editable;
  const isComplete = plan.status === 'complete';
  // Extension points — callers pass extra HTML in rather than the shared
  // template being spliced into afterwards, which is fragile and breaks
  // silently the moment this template's structure changes.
  const extraBadgeHtml = opts.extraBadgeHtml || '';
  const footerHtml = opts.footerHtml ? opts.footerHtml(plan) : '';

  return `
    <div class="ap-shared-card" data-plan-id="${plan.planId}" style="border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-md);margin-bottom:var(--space-md);">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;">
        <div>
          <p style="font-size:var(--text-xs);font-weight:bold;background:var(--color-light);color:var(--color-muted);padding:1px 8px;border-radius:999px;display:inline-block;margin-bottom:4px;">${esc(plan.type||'General')}</p>
          <p style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);">${esc(plan.focus||plan.aim||'Untitled plan')}</p>
          <p style="font-size:var(--text-xs);color:var(--color-muted);">For: ${esc(staffNames)} · Target: ${plan.targetDate?fmtDate(plan.targetDate):'No date set'}</p>
        </div>
        <div style="text-align:right;">
          ${items.length > 0 ? `<span style="font-size:var(--text-xs);font-weight:bold;color:${openCount>0?'var(--color-amber)':'var(--color-green)'};white-space:nowrap;">${openCount>0?`${openCount} open item${openCount!==1?'s':''}`:'All items complete'}</span>` : ''}
          ${extraBadgeHtml}
        </div>
      </div>

      ${items.length > 0 ? `
        <table style="width:100%;border-collapse:collapse;font-size:var(--text-xs);margin-top:var(--space-sm);">
          <thead><tr style="border-bottom:1px solid var(--color-border);">
            <th style="text-align:left;padding:4px;color:var(--color-muted);">What's actually needed</th>
            <th style="text-align:left;padding:4px;color:var(--color-muted);">Role</th>
            <th style="text-align:left;padding:4px;color:var(--color-muted);">Accountable</th>
            <th style="text-align:left;padding:4px;color:var(--color-muted);">By</th>
            ${editable ? '<th style="padding:4px;"></th>' : ''}
          </tr></thead>
          <tbody>
            ${items.map(item => `
              <tr style="border-bottom:1px solid var(--color-border);${item.done?'opacity:0.5;':''}">
                <td style="padding:4px;">${esc(item.description)}${item.sourceDomain ? `<br><span style="font-size:10px;color:var(--color-muted);">from ${esc(item.sourceDomain)}</span>` : ''}</td>
                <td style="padding:4px;">${esc(ACTION_ITEM_ROLE_LABELS[item.role]||item.role||'—')}</td>
                <td style="padding:4px;">${esc(item.accountableName||'—')}</td>
                <td style="padding:4px;">${item.timeframe?fmtDate(item.timeframe):'—'}</td>
                ${editable ? `<td style="padding:4px;">
                  ${!isComplete ? `
                    <input type="checkbox" class="ap-item-done" data-plan-id="${plan.planId}" data-item-id="${item.itemId}" ${item.done?'checked':''} aria-label="Mark done">
                    ${_renderTaskLinkForItem(plan.planId, item.itemId)}
                  ` : (item.done ? '✓' : '')}
                </td>` : ''}
              </tr>`).join('')}
          </tbody>
        </table>
      ` : `<p style="font-size:var(--text-xs);color:var(--color-muted);margin-top:var(--space-sm);">No specific action items yet — general aim: ${esc(plan.aim||'not set')}</p>`}

      ${editable && !isComplete ? `
        <div class="ap-add-item-form" style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr auto;gap:4px;margin-top:var(--space-sm);">
          <input type="text" class="form-input ap-item-desc" placeholder="Action description" style="min-height:32px;font-size:10px;">
          <select class="form-select ap-item-role" style="min-height:32px;font-size:10px;">
            <option value="dpc">Me (DPC)</option>
            <option value="digital-lead">Digital Lead</option>
            <option value="hoa">Head of Area</option>
            <option value="staff">Staff</option>
          </select>
          <input type="text" class="form-input ap-item-accountable" placeholder="Accountable" style="min-height:32px;font-size:10px;">
          <input type="date" class="form-input ap-item-timeframe" style="min-height:32px;font-size:10px;">
          <button type="button" class="btn btn--ghost btn--sm ap-add-item-btn" data-plan-id="${plan.planId}">+ Add</button>
        </div>
      ` : ''}

      ${plan.successCriteria ? `<p style="font-size:var(--text-xs);color:var(--color-slate);margin-top:var(--space-sm);"><strong>Success criteria:</strong> ${esc(plan.successCriteria)}</p>` : ''}
      <p style="font-size:var(--text-xs);color:var(--color-slate);margin-top:var(--space-sm);">
        <strong>Shared with Digital Lead:</strong> ${plan.sharedWithDLAt ? esc(fmtDate(plan.sharedWithDLAt)) : 'Not yet'}
        ${editable ? (plan.sharedWithDLAt
          ? ` <button type="button" class="btn btn--ghost btn--sm ap-shared-clear" data-plan-id="${plan.planId}">Undo</button>`
          : ` <button type="button" class="btn btn--ghost btn--sm ap-shared-btn" data-plan-id="${plan.planId}">Mark shared today</button>`) : ''}
      </p>
      ${_renderLinkedLoopsPreview(plan, esc, fmtDate)}

      ${editable ? (!isComplete ? `
        <button type="button" class="btn btn--secondary btn--sm ap-close-btn" data-plan-id="${plan.planId}" style="margin-top:var(--space-sm);">Close plan</button>
        <div class="ap-close-form" data-plan-id="${plan.planId}" style="display:none;margin-top:var(--space-sm);">
          <textarea class="form-textarea ap-close-report" rows="2" placeholder="What happened? What was the impact?"></textarea>
          <button type="button" class="btn btn--primary btn--sm ap-close-confirm" data-plan-id="${plan.planId}" style="margin-top:4px;">Confirm close</button>
        </div>
      ` : `
        <div style="background:var(--color-light);border-radius:var(--radius-sm);padding:var(--space-sm);margin-top:var(--space-sm);">
          <p style="font-size:10px;color:var(--color-muted);text-transform:uppercase;">Closure report — ${plan.closureReport?fmtDate(plan.closureReport.closedAt):''}</p>
          <p style="font-size:var(--text-xs);color:var(--color-slate);">${esc(plan.closureReport?.text || 'No report recorded.')}</p>
          <button type="button" class="btn btn--ghost btn--sm ap-reopen-btn" data-plan-id="${plan.planId}" style="margin-top:var(--space-sm);">Reopen plan</button>
        </div>
      `) : ''}
      ${footerHtml}
    </div>`;
}

// Session (11/08/26): "N session(s) already assigned" used to be static
// text with no way to reach what it referred to — exactly the gap Graeme
// flagged ("linked work should be accessible from multiple spaces, not
// just referenced"). Now shows each linked Loop with a short inline
// preview (status + description) and a real link via openLoop(), which
// navigates to Loops and opens that record's detail panel directly.
function _renderLinkedLoopsPreview(plan, esc, fmtDate) {
  const afiIds = plan.linkedAFIIds || [];
  if (afiIds.length === 0) return '';
  const allAfis = (window.DPC_DATA.afi && window.DPC_DATA.afi.afis) || [];
  const loops = afiIds.map(id => allAfis.find(a => a.afiId === id)).filter(Boolean);
  if (loops.length === 0) return '';

  const statusColour = { open: 'var(--color-amber)', actioned: 'var(--color-teal)', 'impact-checked': 'var(--color-green)', closed: 'var(--color-muted)', 're-opened': 'var(--color-red)' };

  return `
    <div style="margin-top:var(--space-sm);">
      <p style="font-size:10px;color:var(--color-muted);text-transform:uppercase;margin-bottom:4px;">${loops.length} linked loop${loops.length!==1?'s':''}</p>
      ${loops.map(afi => `
        <button type="button" class="ap-loop-link" data-afi-id="${afi.afiId}" style="
          display:block;width:100%;text-align:left;background:var(--color-light);border:none;border-left:3px solid ${statusColour[afi.status]||'var(--color-muted)'};
          border-radius:0 var(--radius-sm) var(--radius-sm) 0;padding:4px 8px;margin-bottom:4px;cursor:pointer;font:inherit;">
          <span style="font-size:10px;font-weight:bold;color:${statusColour[afi.status]||'var(--color-muted)'};text-transform:capitalize;">${esc(afi.status)}</span>
          <span style="font-size:var(--text-xs);color:var(--color-slate);"> — ${esc((afi.description||'').slice(0,80))}${(afi.description||'').length>80?'…':''}</span>
        </button>`).join('')}
    </div>`;
}
// Session (11/08/26): the "task" link used to always mean "create a new
// one", even if you'd already clicked it before — clicking twice made two
// tasks pointing at the same item. Now checks for an existing linked task
// first and shows a real "open task" link to it instead of "task" again.
function _renderTaskLinkForItem(planId, itemId) {
  const existing = ((window.DPC_DATA.calendar && window.DPC_DATA.calendar.entries) || [])
    .find(t => t.source === 'action-plan' && t.sourceRef && t.sourceRef.planId === planId && t.sourceRef.itemId === itemId);
  if (existing) {
    return `<button type="button" class="ap-item-open-task" data-task-id="${existing.entryId}" style="font-size:10px;background:none;border:none;color:var(--color-navy);cursor:pointer;text-decoration:underline;margin-left:4px;">open task</button>`;
  }
  if (typeof createTaskFromSource === 'function') {
    return `<button type="button" class="ap-item-create-task" data-plan-id="${planId}" data-item-id="${itemId}" style="font-size:10px;background:none;border:none;color:var(--color-teal);cursor:pointer;text-decoration:underline;margin-left:4px;">task</button>`;
  }
  return '';
}

// Delegated event wiring for one or more renderActionPlanCard(..., {editable:true})
// cards inside `container`. One listener per event type on the container
// itself (not per-button), so it keeps working across re-renders without
// re-querying every element by hand — the exact bug class that made three
// separate copies of this logic drift apart before.
// `opts.refresh()` is called after every mutation so the caller re-renders
// its own tab/list however it normally does; this function never assumes
// how the caller's surrounding UI is structured.
// ── Area overview: gather + render (Session 61) ──────────────────
// Shared by areas.js (Area's Action Plan tab) and digitalleads.js
// (Digital Leads drill-down) — same button, same underlying data and
// rendering, in both places, rather than two copies that could drift.
function _gatherAreaActionItems(areaCode) {
  const plans = ((window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || [])
    .filter(p => p.areaCode === areaCode && p.status !== 'complete');
  const allStaff = (window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || [];

  const items = [];
  plans.forEach(plan => {
    const staffNames = (plan.staffIds || []).map(id => allStaff.find(s => s.staffId === id)?.name).filter(Boolean);
    const attribution = staffNames.length > 0 ? staffNames.join(', ') : 'Whole team';
    (plan.actionItems || []).filter(i => !i.done).forEach(item => {
      items.push({ description: item.description, staffName: attribution, sourceDomain: item.sourceDomain || null, planFocus: plan.focus || plan.aim || '' });
    });
  });
  return items;
}

function renderAreaOverviewPanel(result) {
  if (!result.ok) {
    return `<p style="font-size:var(--text-sm);color:var(--color-red);">Analysis failed: ${result.error}</p>`;
  }
  if (result.themes.length === 0) {
    return `<p style="font-size:var(--text-sm);color:var(--color-muted);">No open action items to analyse for this area.</p>`;
  }
  return result.themes.map(t => `
    <div style="border-left:3px solid ${t.classification==='whole-team'?'var(--color-teal)':'var(--color-amber)'};background:var(--color-light);border-radius:0 var(--radius-sm) var(--radius-sm) 0;padding:8px 12px;margin-bottom:8px;">
      <p style="font-size:10px;font-weight:bold;text-transform:uppercase;color:${t.classification==='whole-team'?'var(--color-teal)':'var(--color-amber)'};">${t.classification === 'whole-team' ? 'Whole team — common thread' : 'Individual support'}</p>
      <p style="font-size:var(--text-sm);color:var(--color-navy);font-weight:bold;">${(t.description||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</p>
      <p style="font-size:var(--text-xs);color:var(--color-muted);">Applies to: ${(t.staffInvolved||[]).join(', ') || '—'}</p>
      <p style="font-size:var(--text-xs);color:var(--color-slate);margin-top:4px;"><strong>Suggested:</strong> ${(t.recommendation||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</p>
    </div>`).join('');
}

// Session 65 (11/08/26): removed the live Claude API call entirely,
// same as the Industry Skills amendment analysis and the performance
// review narrative — "we don't have any AI API call paths at all."
// btnId/resultsId/textareaId are passed in since Areas and Digital
// Leads use different ids for their surrounding layout, but both
// call the exact same function, so there's still only one place this
// logic lives, not two that could drift.
// ── "What did you actually paste?" (Session 65) ──────────────────
// The Action Plan tab now has two paste boxes that take different JSON
// shapes, and a raw parser error ("Unexpected token '/'") tells you
// nothing about which mistake you made. This looks at what was actually
// pasted and names it, so the fix is obvious without reading the spec.
function describePastedContent(raw, expecting) {
  const t = String(raw || '').trim();
  if (!t) return 'Paste the JSON first.';
  if (/^(\/\/|\/\*|<!--|<script|<\?)/.test(t) || /^(function|const|let|var|import|export)\s/.test(t)) {
    return 'That looks like a code or text file rather than JSON. If it came from a chat as a downloadable file, it belongs in the repo, not in this box.';
  }
  if (/^</.test(t)) return 'That looks like HTML or XML, not JSON.';
  let parsed;
  try { parsed = JSON.parse(t); }
  catch (e) { return `Not valid JSON: ${e.message}`; }
  if (expecting === 'plan' && parsed && Array.isArray(parsed.themes)) {
    return 'That is the themes JSON for the "Area overview" box above, not an action plan.';
  }
  if (expecting === 'themes' && parsed && parsed.focus && !parsed.themes) {
    return 'That is an action plan — use the "Import a plan from JSON" box below.';
  }
  return null; // nothing wrong
}

function wireAreaOverviewButton(btnId, resultsId, textareaId, areaCode) {
  const btn = document.getElementById(btnId);
  const results = document.getElementById(resultsId);
  const textarea = document.getElementById(textareaId);
  if (!btn || !results || !textarea || btn._wired) return;
  btn._wired = true;
  btn.addEventListener('click', () => {
    const raw = textarea.value.trim();
    const problem = describePastedContent(raw, 'themes');
    if (problem) { results.innerHTML = `<p style="color:var(--color-red);font-size:var(--text-sm);">${problem}</p>`; return; }
    const parsed = JSON.parse(raw);
    const result = { ok: true, themes: Array.isArray(parsed.themes) ? parsed.themes : [] };
    results.innerHTML = renderAreaOverviewPanel(result);
  });
}

function wireActionPlanCard(container, opts = {}) {
  if (!container || container._apWired) return; // avoid double-binding on re-use
  container._apWired = true;
  const refresh = typeof opts.refresh === 'function' ? opts.refresh : () => {};
  const toast = (type, msg) => { if (typeof UI !== 'undefined') UI.showToast(type, msg); };

  container.addEventListener('change', (e) => {
    if (e.target.matches('.ap-item-done')) {
      const planId = e.target.dataset.planId, itemId = e.target.dataset.itemId, done = e.target.checked;
      toggleActionItemDone(planId, itemId, done);
      // Session (11/08/26): keep any task created from this item (via the
      // "task" link) in sync — see the matching fix in tasks.js for the
      // reverse direction. Same underlying bug, same fix, both directions.
      const linkedTask = ((window.DPC_DATA.calendar && window.DPC_DATA.calendar.entries) || [])
        .find(t => t.source === 'action-plan' && t.sourceRef && t.sourceRef.planId === planId && t.sourceRef.itemId === itemId);
      if (linkedTask && typeof TASK_STATUS !== 'undefined') {
        linkedTask.status = done ? TASK_STATUS.COMPLETE : TASK_STATUS.UPCOMING;
        saveCalendarEntry(linkedTask);
      }
      refresh();
    }
  });

  container.addEventListener('click', (e) => {
    // Shared with the Digital Lead (Session RAG-2): feeds the Milestone
    // Impact Report's "action plans shared with the Digital Lead" count.
    const sharedBtn = e.target.closest('.ap-shared-btn, .ap-shared-clear');
    if (sharedBtn) {
      const plan = ((window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || []).find(p => p.planId === sharedBtn.dataset.planId);
      if (plan) {
        if (sharedBtn.classList.contains('ap-shared-btn')) plan.sharedWithDLAt = nowISO(); else delete plan.sharedWithDLAt;
        saveActionPlan(plan);
        toast('success', plan.sharedWithDLAt ? 'Marked as shared with the Digital Lead.' : 'Shared date removed.');
        refresh();
      }
      return;
    }
    const loopLink = e.target.closest('.ap-loop-link');
    if (loopLink && typeof openLoop === 'function') {
      openLoop(loopLink.dataset.afiId);
      return;
    }

    const openTaskBtn = e.target.closest('.ap-item-open-task');
    if (openTaskBtn && typeof openTask === 'function') {
      openTask(openTaskBtn.dataset.taskId);
      return;
    }

    const createTaskBtn = e.target.closest('.ap-item-create-task');
    if (createTaskBtn) {
      const plan = ((window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || []).find(p => p.planId === createTaskBtn.dataset.planId);
      const item = plan && (plan.actionItems || []).find(i => i.itemId === createTaskBtn.dataset.itemId);
      if (!item) return;
      const task = createTaskFromSource(
        { title: item.description, date: item.timeframe || todayISO(), areaCode: plan.areaCode, personRefs: item.accountableName ? [item.accountableName] : [], notes: `From Action Plan: ${plan.focus || plan.aim || ''}` },
        'action-plan', { planId: plan.planId, itemId: item.itemId }
      );
      toast('success', `Task created: ${task.title}`);
      refresh();
      return;
    }

    const addBtn = e.target.closest('.ap-add-item-btn');
    if (addBtn) {
      const card = addBtn.closest('.ap-shared-card');
      const desc = card.querySelector('.ap-item-desc').value.trim();
      if (!desc) { toast('error', 'Please describe the action.'); return; }
      addActionItem(addBtn.dataset.planId, {
        description: desc,
        role: card.querySelector('.ap-item-role').value,
        accountableName: card.querySelector('.ap-item-accountable').value.trim(),
        timeframe: card.querySelector('.ap-item-timeframe').value || null,
      });
      refresh();
      return;
    }

    const closeBtn = e.target.closest('.ap-close-btn');
    if (closeBtn) {
      const form = container.querySelector(`.ap-close-form[data-plan-id="${closeBtn.dataset.planId}"]`);
      if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
      return;
    }

    const closeConfirmBtn = e.target.closest('.ap-close-confirm');
    if (closeConfirmBtn) {
      const card = closeConfirmBtn.closest('.ap-shared-card');
      const report = card.querySelector('.ap-close-report').value.trim();
      closeActionPlan(closeConfirmBtn.dataset.planId, report);
      toast('success', 'Plan closed.');
      refresh();
      return;
    }

    const reopenBtn = e.target.closest('.ap-reopen-btn');
    if (reopenBtn) {
      reopenActionPlan(reopenBtn.dataset.planId);
      toast('success', 'Plan reopened.');
      refresh();
      return;
    }
  });
}

// Session 61 (11/08/26): the per-review generateActionPlanFromHealthCheck()
// already existed, wired to a click-once-per-page-session button on each
// Staff profile — real gap at scale: "potentially 600 staff to go through
// and tick Generate Action Plan." This scans every review with flagged
// domains in one pass. Real dedup by sourceHealthCheckReviewId, not just
// the button-disables-itself trick the single version relied on, which
// only protected against clicking twice in the same page load, not
// against running it again after a reload or from here after using the
// individual button.
function bulkGenerateActionPlansFromHealthChecks() {
  const reviews = (window.DPC_DATA.healthChecks && window.DPC_DATA.healthChecks.reviews) || [];
  const existingPlans = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || [];
  const alreadyPlanned = new Set(existingPlans.map(p => p.sourceHealthCheckReviewId).filter(Boolean));

  let created = 0, skippedExisting = 0, skippedNoActions = 0;

  reviews.forEach(review => {
    const hasActions = Object.values(review.domains || {}).some(d => d.actionIdentified && d.actionDescription);
    if (!hasActions) { skippedNoActions++; return; }
    if (alreadyPlanned.has(review.reviewId)) { skippedExisting++; return; }
    generateActionPlanFromHealthCheck(review, review.staffId);
    created++;
  });

  return { created, skippedExisting, skippedNoActions, totalReviews: reviews.length };
}

function generateActionPlanFromHealthCheck(review, staffId) {
  const staff = (window.DPC_DATA.staff && window.DPC_DATA.staff.staff || []).find(s => s.staffId === staffId);
  const plan = {
    planId: generateId(),
    areaCode: review.areaCode,
    type: 'Health Check follow-up',
    focus: staff ? `${staff.name} — Health Check actions (${review.date})` : `Health Check actions (${review.date})`,
    staffIds: [staffId],
    aim: 'Address the specific practice gaps identified during this Health Check.',
    successCriteria: 'Each flagged area scores 4+ (On Track / Confident) at the next Health Check.',
    targetDate: null,
    status: 'active',
    actionItems: [],
    linkedInstances: [],
    linkedAFIIds: [],
    sourceHealthCheckReviewId: review.reviewId,
  };

  Object.entries(review.domains || {}).forEach(([domainId, d]) => {
    if (!d.actionIdentified || !d.actionDescription) return;
    const focusArea = (typeof HC_FOCUS_AREAS !== 'undefined' ? HC_FOCUS_AREAS : []).find(fa => fa.id === domainId);
    plan.actionItems.push({
      itemId: generateId(),
      description: d.actionDescription,
      role: 'staff',
      accountableName: staff ? staff.name : '',
      timeframe: null,
      done: false,
      sourceDomain: focusArea ? focusArea.label : domainId,
    });
  });

  saveActionPlan(plan);
  return plan;
}

// Assigns a Teach Meet (or any template) to an Action Plan. Creates a
// real Template instance — same shape templates.js already uses, so it
// shows up in Templates exactly like one created from there — and a Loop
// (AFI) that stays open until the plan's work is actually done. Both get
// linked back onto the plan. Nothing here duplicates existing mechanisms;
// it wires them together.
function assignTemplateToActionPlan(planId, templateId, date) {
  const plan = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans || []).find(p => p.planId === planId);
  const tmpl = (window.DPC_DATA.templates && window.DPC_DATA.templates.templates || []).find(t => t.templateId === templateId);
  if (!plan || !tmpl) return null;

  const instanceId = generateId();
  const instance = {
    instanceId,
    templateVersion: tmpl.version || 1,
    date,
    areaCode: plan.areaCode,
    attendeeIds: [], // filled in later via attendance, per Graeme's own note
    contextNotes: `Assigned from Action Plan: ${plan.focus || plan.type}`,
    linkedAFIIds: [],
    reflectionRefs: [],
  };

  const afi = {
    afiId: generateId(),
    areaCode: plan.areaCode,
    staffId: plan.staffIds && plan.staffIds.length === 1 ? plan.staffIds[0] : null,
    lraCategoryId: null,
    lraThemeId: null,
    lraThemeLabel: null,
    description: `${tmpl.title || tmpl.templateType}: ${plan.focus || plan.aim || 'Action plan session'}`,
    digitalOpportunity: null,
    digitalApplicable: null,
    rationaleTest: null,
    status: AFI_STATUS.OPEN,
    severity: null,
    closeWindow: plan.targetDate || null,
    linkedActions: [],
    evidenceChain: [{ type: 'action-plan', planId: plan.planId, instanceId }],
    parentObservationId: null,
    hyperThemeMatch: null,
    qipRef: null,
    createdAt: nowISO(),
    closedAt: null,
    lastUpdated: nowISO(),
  };

  instance.linkedAFIIds.push(afi.afiId);
  if (!tmpl.instances) tmpl.instances = [];
  tmpl.instances.push(instance);
  saveTemplate(tmpl);
  saveAFI(afi);

  if (!plan.linkedInstances) plan.linkedInstances = [];
  if (!plan.linkedAFIIds) plan.linkedAFIIds = [];
  plan.linkedInstances.push({ templateId, instanceId, templateType: tmpl.templateType });
  plan.linkedAFIIds.push(afi.afiId);
  saveActionPlan(plan);

  return { instance, afi };
}

// ── Public: save a staff profile ─────────────────────────────
// Session 61 (11/08/26): real gap found — a Digital Lead or HoA only
// ever got a Staff profile as a side-effect of a Health Check,
// Instructional Coaching session, or Learning Walk being logged
// against them. Anyone in either role who hadn't had one of those
// yet simply didn't exist in the Staff section at all — not
// findable, no Action Plans reachable, nothing. Feedback: "I think
// they need one, even if it is blank." This creates a minimal blank
// profile for anyone missing one, never overwrites an existing
// match, and links back (dl.staffId) so the connection is real going
// forward, not just a one-off name match.
function syncDLsAndHoAsToStaff() {
  const allStaff = window.DPC_DATA.staff.staff;
  let created = 0, alreadyLinked = 0;

  const findExisting = (name, areaCode) => allStaff.find(s =>
    s.name.toLowerCase() === (name||'').toLowerCase() && s.areaCode === areaCode);

  const blankProfile = (name, areaCode, role) => ({
    staffId: generateId(), name, areaCode, departmentCode: null,
    additionalAreas: [], role, entryPathway: '', entryDate: todayISO(),
    etfStage: null, developmentPriorities: ['','',''], confidenceRating: null,
    touchHistory: [], reflectionRefs: [], afiRefs: [],
    isAnonymousAtAreaLevel: true, notes: 'Created automatically — no Health Check, Coaching session, or Learning Walk logged yet.',
  });

  (window.DPC_DATA.digitalLeads.digitalLeads || []).forEach(dl => {
    if (dl.staffId && allStaff.some(s => s.staffId === dl.staffId)) { alreadyLinked++; return; }
    if (!dl.name) return;
    const existing = findExisting(dl.name, dl.areaCode);
    if (existing) {
      dl.staffId = existing.staffId;
      saveDigitalLead(dl);
      alreadyLinked++;
      return;
    }
    const profile = blankProfile(dl.name, dl.areaCode, 'Digital Lead');
    saveStaff(profile);
    dl.staffId = profile.staffId;
    saveDigitalLead(dl);
    created++;
  });

  (window.DPC_DATA.areas.areas || []).forEach(area => {
    if (!area.hoaName || !area.hoaName.trim()) return;
    const existing = findExisting(area.hoaName, area.areaCode);
    if (existing) { alreadyLinked++; return; }
    const profile = blankProfile(area.hoaName.trim(), area.areaCode, 'Head of Area');
    saveStaff(profile);
    created++;
  });

  return { created, alreadyLinked };
}

function saveStaff(staffData) {
  const staff = window.DPC_DATA.staff.staff;
  const idx = staff.findIndex(s => s.staffId === staffData.staffId);
  if (idx >= 0) {
    staff[idx] = { ...staffData, lastUpdated: nowISO() };
  } else {
    staff.push({ ...staffData, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-staff.json');
  _writeLocalSnapshot();
}

// Many staff records changed by one import (dai.js). The caller has
// already changed the records in window.DPC_DATA.staff.staff, so this
// writes the snapshot once instead of once per person.
function saveStaffBulk() {
  _dirty.add('data-staff.json');
  _writeLocalSnapshot();
}

// ── Public: save a Digital Lead profile (Session 43) ─────────────
// This function did not exist before. js/digitalleads.js's own _saveDL()
// only ever mutated window.DPC_DATA in memory and set an unused flag
// (window._dlDirty, read by nothing) — it never called _dirty.add() or
// _writeLocalSnapshot(). Every Digital Lead profile, every 1:1 meeting
// logged, was being silently lost on refresh. Real fix, not a patch: a
// proper save function matching every other one in this file, with
// digitalleads.js updated to actually call it.
function saveDigitalLead(dlData) {
  if (!window.DPC_DATA.digitalLeads) window.DPC_DATA.digitalLeads = { digitalLeads: [] };
  const dls = window.DPC_DATA.digitalLeads.digitalLeads;
  const idx = dls.findIndex(d => d.dlId === dlData.dlId);
  if (idx >= 0) {
    dls[idx] = { ...dlData, lastUpdated: nowISO() };
  } else {
    dls.push({ ...dlData, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-digital-leads.json');
  _writeLocalSnapshot();
}

// ── Training history (Session 47) ────────────────────────────────
// Was a single free-text field (trainingSession). Now a real array, so
// there's genuinely something to show a history of, not just one line.
// The old field isn't deleted or force-migrated — a DL profile with just
// trainingSession set (from the earlier import) still displays that
// correctly; addTrainingEvent starts building the real array alongside
// it going forward.
function addTrainingEvent(dlId, event) {
  const dl = (window.DPC_DATA.digitalLeads && window.DPC_DATA.digitalLeads.digitalLeads || []).find(d => d.dlId === dlId);
  if (!dl) return null;
  if (!dl.trainingHistory) dl.trainingHistory = [];
  const newEvent = { eventId: generateId(), createdAt: nowISO(), ...event };
  dl.trainingHistory.push(newEvent);
  saveDigitalLead(dl);
  return newEvent;
}

// ── Public: save an AFI record ────────────────────────────────
function saveAFI(afiData) {
  const afis = window.DPC_DATA.afi.afis;
  const idx = afis.findIndex(a => a.afiId === afiData.afiId);
  // Job A5: never let a record enter the store without a source. Callers
  // that know their instrument set it explicitly; anything else lands as
  // 'manual' rather than silently unattributable.
  const stamped = { ...afiData, source: afiData.source || AFI_SOURCE.MANUAL };
  if (idx >= 0) {
    afis[idx] = { ...stamped, lastUpdated: nowISO() };
  } else {
    afis.push({ ...stamped, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-afi.json');
  _writeLocalSnapshot();
}

// ── Job A5: canonical AFI accessors ───────────────────────────
// Strengths and gaps live in the same array, separated only by severity.
// Read through these rather than touching window.DPC_DATA.afi.afis, so a
// positive finding can never be counted as a training need again.
function getAllAFIRecords() { return (window.DPC_DATA.afi && window.DPC_DATA.afi.afis) || []; }
function getGapAFIs()       { return getAllAFIRecords().filter(isGapAFI); }
function getStrengthAFIs()  { return getAllAFIRecords().filter(isStrengthAFI); }
function getOpenGapAFIs()   { return getGapAFIs().filter(a => a.status !== AFI_STATUS.CLOSED); }

// ── Job A5: one-time source backfill ──────────────────────────
// Existing records predate the source field. Infer it from the parent
// activity where one is linked, otherwise mark it unknown. Inferred values
// carry sourceInferred:true so a backfilled guess is never mistaken for
// something captured at the time.
function migrateAFISource() {
  const afis = getAllAFIRecords();
  if (!afis.length) return 0;

  // activityId → activity type, across every area's log
  const actType = {};
  for (const area of (window.DPC_DATA.areas.areas || [])) {
    for (const act of (area.activityLog || [])) {
      if (act.activityId) actType[act.activityId] = act.type;
      else if (act.id)    actType[act.id]         = act.type;
    }
  }
  const TYPE_TO_SOURCE = {
    'learning-walk':          AFI_SOURCE.LEARNING_WALK,
    'devobs':                 AFI_SOURCE.DEVOBS,
    'instructional-coaching': AFI_SOURCE.INSTRUCTIONAL,
    'health-check-visit':     AFI_SOURCE.HEALTH_CHECK,
    'meeting':                AFI_SOURCE.MEETING,
    'hoa-meeting':            AFI_SOURCE.MEETING,
    'quick-capture':          AFI_SOURCE.QUICK_CAPTURE,
  };

  let changed = 0;
  for (const afi of afis) {
    if (afi.source) continue;
    const t = afi.parentObservationId ? actType[afi.parentObservationId] : null;
    afi.source         = (t && TYPE_TO_SOURCE[t]) || AFI_SOURCE.UNKNOWN;
    afi.sourceInferred = true;
    changed++;
  }
  if (changed > 0) {
    _dirty.add('data-afi.json');
    console.log(`DPC Hub: Job A5 backfilled source on ${changed} AFI record(s).`);
  }
  return changed;
}

// ── Public: save a calendar entry ─────────────────────────────
function saveCalendarEntry(entry) {
  const entries = window.DPC_DATA.calendar.entries;
  const idx = entries.findIndex(e => e.entryId === entry.entryId);
  if (idx >= 0) {
    entries[idx] = entry;
  } else {
    entries.push(entry);
  }
  _dirty.add('data-calendar.json');
  _writeLocalSnapshot();
}

// ── Public: delete a calendar entry ──────────────────────────
function deleteCalendarEntry(entryId) {
  window.DPC_DATA.calendar.entries = window.DPC_DATA.calendar.entries.filter(e => e.entryId !== entryId);
  _dirty.add('data-calendar.json');
  _writeLocalSnapshot();
}

// Session (11/08/26): deleteAFI() didn't exist at all — Loops could be
// created (including automatically, via "Assign Teach Meet" on an Action
// Plan) but never removed. Also cleans up the plan.linkedAFIIds
// back-reference so a deleted Loop doesn't leave a dangling "N open
// loops" count on the Action Plan that created it.
function deleteAFI(afiId) {
  window.DPC_DATA.afi.afis = (window.DPC_DATA.afi.afis || []).filter(a => a.afiId !== afiId);
  _dirty.add('data-afi.json');

  const plans = (window.DPC_DATA.actionPlans && window.DPC_DATA.actionPlans.plans) || [];
  plans.forEach(p => {
    if (p.linkedAFIIds && p.linkedAFIIds.includes(afiId)) {
      p.linkedAFIIds = p.linkedAFIIds.filter(id => id !== afiId);
      _dirty.add('data-action-plans.json');
    }
  });

  _writeLocalSnapshot();
}

// ── Public: save a reflection ─────────────────────────────────
function saveReflection(reflection) {
  const reflections = window.DPC_DATA.reflections.reflections;
  const idx = reflections.findIndex(r => r.reflectionId === reflection.reflectionId);
  if (idx >= 0) {
    reflections[idx] = reflection;
  } else {
    reflections.push(reflection);
  }
  _dirty.add('data-reflections.json');
  _writeLocalSnapshot();
}

// ── Public: save a template ───────────────────────────────────
function saveTemplate(template) {
  const templates = window.DPC_DATA.templates.templates;
  const idx = templates.findIndex(t => t.templateId === template.templateId);
  if (idx >= 0) {
    templates[idx] = { ...template, lastUpdated: nowISO() };
  } else {
    templates.push({ ...template, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-templates.json');
  _writeLocalSnapshot();
}

// Session 63 (11/08/26): real gap found — a workbench run genuinely
// costs money the moment it's clicked, and before this there was no
// record of it beyond a thin status line that's easy to miss and
// disappears on the next page load. "I spent 4p from my budget, but
// nothing is in my Tasks, and AI Support doesn't tell me if it was
// successful or not, or any recent activities." Every run now logs
// here regardless of outcome — success with a real count, zero
// results, or a failure with the actual error — so "nothing happened"
// is never ambiguous again. Capped at 50 so this can't grow
// unbounded; oldest entries drop off first.
function logAIRun(entry) {
  const runs = window.DPC_DATA.aiRuns.runs;
  runs.unshift({ runId: generateId(), timestamp: nowISO(), ...entry });
  if (runs.length > 50) runs.length = 50;
  _dirty.add('data-ai-runs.json');
  _writeLocalSnapshot();
}

// ── Resource Library (Session 32) ───────────────────────────────
// saveLibraryEntry: manual entries only (LinkedIn Pathway / DPC-created).
// Learning Studio entries are never saved here — see LIBRARY_TYPE in schema.js.
function saveLibraryEntry(entry) {
  if (!window.DPC_DATA.resourceLibrary) window.DPC_DATA.resourceLibrary = { entries: [], shares: [] };
  const entries = window.DPC_DATA.resourceLibrary.entries;
  const idx = entries.findIndex(e => e.resourceId === entry.resourceId);
  if (idx >= 0) {
    entries[idx] = { ...entry, lastUpdated: nowISO() };
  } else {
    entries.push({ ...entry, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-resource-library.json');
  _writeLocalSnapshot();
}

// saveLibraryShare: records that a resource (of any LIBRARY_TYPE, including
// an auto-derived Learning Studio one) was shared with one or more staff in
// an area, on a date, with optional context. Writes to two places, same
// denormalised-for-different-queries pattern already used elsewhere in this
// app (e.g. activityLog on the area + afiRefs on the area both point at the
// same AFI):
//   1. A central record in data-resource-library.json — for area-level and
//      resource-level queries ("who has this been shared with").
//   2. staff.touchHistory[] on every staff member shared with — for
//      staff-level queries. The History tab already renders touchHistory
//      generically, so this needs no new staff-side UI at all.
function saveLibraryShare(share) {
  if (!window.DPC_DATA.resourceLibrary) window.DPC_DATA.resourceLibrary = { entries: [], shares: [] };
  const shareRecord = {
    shareId:       share.shareId || generateId(),
    resourceId:    share.resourceId,
    resourceType:  share.resourceType,
    resourceTitle: share.resourceTitle,
    resourceUrl:   share.resourceUrl,
    date:          share.date,
    areaCode:      share.areaCode,
    staffIds:      share.staffIds || [],
    contextNotes:  share.contextNotes || '',
    createdAt:     nowISO(),
  };
  window.DPC_DATA.resourceLibrary.shares.push(shareRecord);
  _dirty.add('data-resource-library.json');

  // Mirror into each shared staff member's touchHistory
  const staffList = (window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || [];
  const touchType = share.resourceType === LIBRARY_TYPE.LINKEDIN_PATHWAY
    ? TOUCH_TYPE.LINKEDIN_PATHWAY
    : TOUCH_TYPE.RESOURCE_ASSIGNED;

  shareRecord.staffIds.forEach(staffId => {
    const staff = staffList.find(s => s.staffId === staffId);
    if (!staff) return;
    if (!staff.touchHistory) staff.touchHistory = [];
    staff.touchHistory.push({
      touchId:      generateId(),
      touchType,
      date:         shareRecord.date,
      areaCode:     shareRecord.areaCode,
      resourceId:   shareRecord.resourceId,
      resourceUrl:  shareRecord.resourceUrl,
      summary:      `Shared: ${shareRecord.resourceTitle}`,
      contextNotes: shareRecord.contextNotes,
      createdAt:    nowISO(),
    });
    staff.lastUpdated = nowISO();
  });
  if (shareRecord.staffIds.length > 0) _dirty.add('data-staff.json');

  _writeLocalSnapshot();
  return shareRecord;
}

// ── Digital Health Check (Session 36 rebuild) ───────────────────
function saveHealthCheckReview(review) {
  if (!window.DPC_DATA.healthChecks) window.DPC_DATA.healthChecks = { reviews: [] };
  const reviews = window.DPC_DATA.healthChecks.reviews;
  const idx = reviews.findIndex(r => r.reviewId === review.reviewId);
  if (idx >= 0) {
    reviews[idx] = { ...review, lastUpdated: nowISO() };
  } else {
    reviews.push({ ...review, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-health-checks.json');
  _writeLocalSnapshot();
}

// ── Activity links (Session 66) ─────────────────────────────────
// Quick Capture writes links onto the activity only. The reverse view —
// "which activities relate to this focus / Digital Lead / health check" —
// is derived on read, so there is one source of truth and no orphan refs
// when an activity is edited or an area is archived.
const ACTIVITY_LINK_TYPES = Object.freeze({
  FOCUS:        'focus',
  DIGITAL_LEAD: 'digital-lead',
  HEALTH_CHECK: 'healthcheck',
  RESOURCE:     'resource',
  MILESTONE:    'milestone',
});

const ACTIVITY_TYPE_LABELS = Object.freeze({
  'learning-walk':        'Learning Walk',
  'devobs':               'Instructional Coaching',
  'work-review':          'Work Review',
  'coaching':             '1:1 Coaching Session',
  'teach-meet':           'Teach Meet',
  'cpd-delivered':        'CPD Delivered',
  'hoa-meeting':          'HoA Meeting',
  'digital-lead-meeting': 'Digital Lead Meeting',
  'tlam-meeting':         'TLAM Meeting',
  'meeting':              'Other Meeting',
  'health-check-visit':   'Health Check Visit',
  // Quality Assurance & Improvement Manual 26/27 instruments. Labels use
  // the Manual's own wording so a report reads as Quality colleagues
  // expect rather than in Hub vocabulary.
  'ppr':                  'Programme Performance Review',
  'cqrp':                 'Curriculum Quality Review Panel',
  'qra':                  'Quality Review Activity',
  'peer-review':          'Peer Review',
  'self-review':          'Self-Review',
  'qip-review':           'Quality Improvement Plan Review',
  'sar-contribution':     'Self-Assessment Report Contribution',
  'securing-improvement': 'Securing Improvement',
  'referral':             'Referral',
  'resource-created':     'Resource Created',
  'communication':        'Communication',
});

function activityTypeLabel(type) {
  return ACTIVITY_TYPE_LABELS[type] || type || 'Activity';
}

// Written out rather than derived: a naive plural rule produces
// "CPD Delivereds", and this text goes into documents other people read.
const ACTIVITY_TYPE_LABELS_PLURAL = Object.freeze({
  'learning-walk':        'Learning Walks',
  'devobs':               'Instructional Coaching sessions',
  'work-review':          'Work Reviews',
  'coaching':             '1:1 Coaching sessions',
  'teach-meet':           'Teach Meets',
  'cpd-delivered':        'CPD sessions delivered',
  'hoa-meeting':          'HoA meetings',
  'digital-lead-meeting': 'Digital Lead meetings',
  'tlam-meeting':         'TLAM meetings',
  'meeting':              'other meetings',
  'health-check-visit':   'Health Check visits',
  'referral':             'referrals',
  'resource-created':     'resources created',
  'communication':        'communications',
  'ppr':                  'Programme Performance Reviews',
  'cqrp':                 'Curriculum Quality Review Panels',
  'qra':                  'Quality Review Activities',
  'peer-review':          'Peer Reviews',
  'self-review':          'Self-Reviews',
  'qip-review':           'Quality Improvement Plan Reviews',
  'sar-contribution':     'Self-Assessment Report contributions',
  'securing-improvement': 'Securing Improvement activities',
});

function activityTypeLabelPlural(type, n) {
  if (n === 1) return activityTypeLabel(type);
  return ACTIVITY_TYPE_LABELS_PLURAL[type] || activityTypeLabel(type);
}

// Every activity the Hub holds, from both stores, each a shallow copy
// with areaName attached so callers can render without a second lookup.
// Cross-college entries carry areaCode '' and areaName 'Cross-college'.
function getAllActivities() {
  const out = [];
  const areas = (window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || [];
  areas.forEach(area => {
    (area.activityLog || []).forEach(a => {
      out.push({ ...a, areaCode: a.areaCode || area.areaCode, areaName: area.areaName || '' });
    });
  });
  const cross = (window.DPC_DATA.activities && window.DPC_DATA.activities.activities) || [];
  cross.forEach(a => {
    out.push({ ...a, areaCode: a.areaCode || '', areaName: 'Cross-college' });
  });
  return out;
}

// Every logged activity carrying a link of this type and id, newest
// first. Scans area logs and the cross-college store, so an activity
// logged with no area still surfaces on whatever it was linked to.
function getLinkedActivities(type, id) {
  if (!type || !id) return [];
  return getAllActivities()
    .filter(a => Array.isArray(a.links) && a.links.some(l => l && l.type === type && l.id === id))
    .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
}

// Single write path for a Quick Capture entry. An activity with an area
// goes into that area's log as before; one without goes to the
// cross-college store. Returns the store it was written to.
function saveActivity(activity) {
  if (activity.areaCode) {
    const areas = (window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || [];
    const area  = areas.find(a => a.areaCode === activity.areaCode);
    if (area) {
      if (!area.activityLog) area.activityLog = [];
      area.activityLog.push(activity);
      area.lastUpdated = nowISO();
      _dirty.add('data-areas.json');
      _writeLocalSnapshot();
      return 'area';
    }
    // Area code with no matching area record: fall through rather than
    // drop the entry on the floor.
  }
  if (!window.DPC_DATA.activities) window.DPC_DATA.activities = { activities: [] };
  window.DPC_DATA.activities.activities.push(activity);
  _dirty.add('data-activities.json');
  _writeLocalSnapshot();
  return 'cross-college';
}

// Shared renderer so Current Focus, Digital Leads and Health Checks all
// present linked activity identically. Returns an HTML string.
function renderLinkedActivityList(activities, opts = {}) {
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmt = (iso) => {
    if (!iso) return '';
    try {
      return new Date(String(iso).split('T')[0] + 'T12:00:00')
        .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch { return iso; }
  };

  const headingId = opts.headingId || 'linked-activity-heading';
  const heading   = opts.heading   || 'Linked activity';
  const emptyMsg  = opts.emptyMsg  ||
    'Nothing linked yet. Use the "Link to" panel in Quick Capture when logging an activity.';
  const showArea  = opts.showArea !== false;
  const list      = activities || [];

  const body = list.length === 0
    ? `<p style="font-size:var(--text-sm);color:var(--color-muted);">${esc(emptyMsg)}</p>`
    : `<ul style="list-style:none;margin:0;padding:0;">
        ${list.map(a => `
          <li style="padding:var(--space-sm) 0;border-bottom:1px solid var(--color-border);">
            <p style="font-size:var(--text-xs);color:var(--color-muted);margin-bottom:2px;">
              ${esc(fmt(a.date))}${showArea && a.areaCode ? ' \u00b7 ' + esc(a.areaCode) : ''}
            </p>
            <p style="font-size:var(--text-sm);font-weight:bold;color:var(--color-navy);margin-bottom:2px;">
              ${esc(activityTypeLabel(a.activityType))}
            </p>
            ${a.summary ? `<p style="font-size:var(--text-sm);color:var(--color-slate);">${esc(a.summary)}</p>` : ''}
          </li>`).join('')}
      </ul>`;

  return `
    <section style="margin-top:var(--space-lg);" aria-labelledby="${esc(headingId)}">
      <h3 id="${esc(headingId)}" style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);margin-bottom:var(--space-sm);">
        ${esc(heading)}${list.length ? ` <span style="font-size:var(--text-xs);font-weight:normal;color:var(--color-muted);">(${list.length})</span>` : ''}
      </h3>
      ${body}
    </section>`;
}

// ── Action plans and milestones (Session 68) ────────────────────
// Everything here is optional. A focus needs no action plan; an action
// plan needs no success criteria, tasks or resources. What is not
// optional is the id: a milestone gets one the moment it exists, so
// anything can link to it later without a retrofit.
function makeMilestone(opts = {}) {
  return {
    milestoneId:     opts.milestoneId || (typeof generateId === 'function' ? generateId() : String(Date.now())),
    title:           (opts.title || '').trim(),
    dueDate:         opts.dueDate || null,
    completedDate:   opts.completedDate || null,
    state:           opts.state || MILESTONE_STATE.NOT_STARTED,
    successCriteria: Array.isArray(opts.successCriteria) ? opts.successCriteria : [],
    tasks:           Array.isArray(opts.tasks) ? opts.tasks : [],
    resources:       Array.isArray(opts.resources) ? opts.resources : [],
    notes:           opts.notes || '',
    createdAt:       nowISO(),
    lastUpdated:     nowISO(),
  };
}

// A criterion or task is { id, text, done }. Same shape for both so one
// renderer and one toggle handler cover them.
function makeCheckItem(text) {
  return {
    id:   typeof generateId === 'function' ? generateId() : String(Date.now()),
    text: (text || '').trim(),
    done: false,
  };
}

function getMilestones(focus) {
  return ((focus && focus.milestones) || []).slice()
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
}

function getMilestone(focus, milestoneId) {
  return ((focus && focus.milestones) || []).find(m => m.milestoneId === milestoneId) || null;
}

function saveMilestone(focus, milestone) {
  if (!focus) return null;
  if (!focus.milestones) focus.milestones = [];
  const idx = focus.milestones.findIndex(m => m.milestoneId === milestone.milestoneId);
  const rec = { ...milestone, lastUpdated: nowISO() };
  if (idx >= 0) focus.milestones[idx] = rec; else focus.milestones.push(rec);
  saveCurrentFocus(focus);
  return rec;
}

// Removes the milestone. Activities linked to it keep their focus link
// and lose only the milestone link, so evidence is never orphaned by
// tidying up a plan.
function deleteMilestone(focus, milestoneId) {
  if (!focus || !milestoneId) return;
  focus.milestones = (focus.milestones || []).filter(m => m.milestoneId !== milestoneId);
  getAllActivities().forEach(a => {
    if (!Array.isArray(a.links)) return;
    if (!a.links.some(l => l && l.type === ACTIVITY_LINK_TYPES.MILESTONE && l.id === milestoneId)) return;
    const real = _findActivityRecord(a.activityId);
    if (real) real.links = real.links.filter(l => !(l.type === ACTIVITY_LINK_TYPES.MILESTONE && l.id === milestoneId));
  });
  _dirty.add('data-areas.json');
  _dirty.add('data-activities.json');
  saveCurrentFocus(focus);
}

// getAllActivities() returns copies, so anything that mutates an activity
// needs the record itself.
function _findActivityRecord(activityId) {
  if (!activityId) return null;
  const areas = (window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || [];
  for (const area of areas) {
    const hit = (area.activityLog || []).find(a => a.activityId === activityId);
    if (hit) return hit;
  }
  return ((window.DPC_DATA.activities && window.DPC_DATA.activities.activities) || [])
    .find(a => a.activityId === activityId) || null;
}

// Adds or removes links on an activity that has already been logged.
// This is what makes retrospective linking possible: without it, only
// work logged after the board shipped could ever appear on a focus.
function setActivityLinks(activityId, links) {
  const rec = _findActivityRecord(activityId);
  if (!rec) return false;
  rec.links = Array.isArray(links) ? links : [];
  rec.lastUpdated = nowISO();
  _dirty.add('data-areas.json');
  _dirty.add('data-activities.json');
  _writeLocalSnapshot();
  return true;
}

// November 2026: corrections from a report (My week). Edits the record
// itself, so every page and report that reads it shows the change.
// changes: any of date, areaCode ('' = cross-college), activityType,
// summary, attendees (null = not recorded). Moves the record if the
// area changes, and keeps loop evidence copies (sourceId) in step.
// Returns the updated record, or null if it was not found.
function updateActivity(activityId, changes) {
  const rec = _findActivityRecord(activityId);
  if (!rec || !changes) return null;
  const areas = (window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || [];
  const cross = (window.DPC_DATA.activities && window.DPC_DATA.activities.activities) || [];
  const home = areas.find(a => (a.activityLog || []).indexOf(rec) >= 0);
  const oldCode = home ? home.areaCode : '';
  if (changes.areaCode && changes.areaCode !== (rec.areaCode || oldCode) && !areas.some(a => a.areaCode === changes.areaCode)) return null;
  if (changes.areaCode && changes.areaCode === rec.areaCode && !home) delete changes.areaCode;

  if (changes.date) rec.date = changes.date;
  if (changes.activityType) rec.activityType = changes.activityType;
  if (changes.summary != null) rec.summary = String(changes.summary);
  if ('attendees' in changes) {
    if (changes.attendees == null || changes.attendees === '') delete rec.attendees;
    else rec.attendees = Number(changes.attendees);
  }
  rec.lastUpdated = nowISO();
  rec.editedInReport = nowISO();

  if ('areaCode' in changes) {
    const newCode = changes.areaCode || '';
    if (newCode !== oldCode) {
      if (home) { home.activityLog.splice(home.activityLog.indexOf(rec), 1); home.lastUpdated = nowISO(); }
      else { const j = cross.indexOf(rec); if (j >= 0) cross.splice(j, 1); }
      if (newCode) rec.areaCode = newCode; else delete rec.areaCode;
      saveActivity(rec);
    }
  }

  // Loop evidence copies carry their own date and summary.
  const afis = (window.DPC_DATA.afi && window.DPC_DATA.afi.afis) || [];
  afis.forEach(loop => {
    let touched = false;
    (loop.evidenceChain || []).forEach(ev => {
      if (ev.sourceId !== activityId) return;
      ev.date = rec.date; ev.summary = rec.summary; touched = true;
    });
    if (touched) _dirty.add('data-afi.json');
  });

  _dirty.add('data-areas.json');
  _dirty.add('data-activities.json');
  _writeLocalSnapshot();
  return rec;
}

function getFocusProgress(focus) {
  const ms = getMilestones(focus);
  const count = (st) => ms.filter(m => m.state === st).length;
  return {
    total:      ms.length,
    complete:   count(MILESTONE_STATE.COMPLETE),
    inProgress: count(MILESTONE_STATE.IN_PROGRESS),
    atRisk:     count(MILESTONE_STATE.AT_RISK),
    notStarted: count(MILESTONE_STATE.NOT_STARTED),
    dropped:    count(MILESTONE_STATE.DROPPED),
  };
}

// ── Caseloads (Session 68) ──────────────────────────────────────
// A caseload is a named, dated set of areas and staff. Dated, because
// the caseload changes across the year by risk and need, and the record
// of what it held in Term 1 is evidence in its own right.
function makeCaseload(opts = {}) {
  return {
    caseloadId: opts.caseloadId || (typeof generateId === 'function' ? generateId() : String(Date.now())),
    name:       (opts.name || '').trim(),
    areaCodes:  Array.isArray(opts.areaCodes) ? opts.areaCodes.slice() : [],
    staffIds:   Array.isArray(opts.staffIds) ? opts.staffIds.slice() : [],
    from:       opts.from || todayISO(),
    to:         opts.to || null,
    rationale:  opts.rationale || '',
    createdAt:  nowISO(),
    lastUpdated: nowISO(),
  };
}

function getCaseloads() {
  return ((window.DPC_DATA.caseloads && window.DPC_DATA.caseloads.caseloads) || []).slice()
    .sort((a, b) => String(b.from || '').localeCompare(String(a.from || '')));
}

function getCaseload(caseloadId) {
  return getCaseloads().find(c => c.caseloadId === caseloadId) || null;
}

// Open-ended caseloads (no 'to') stay current indefinitely.
function getCurrentCaseloads(onDate) {
  const d = onDate || todayISO();
  return getCaseloads().filter(c => (!c.from || c.from <= d) && (!c.to || c.to >= d));
}

function saveCaseload(caseload) {
  if (!window.DPC_DATA.caseloads) window.DPC_DATA.caseloads = { caseloads: [] };
  const list = window.DPC_DATA.caseloads.caseloads;
  const idx = list.findIndex(c => c.caseloadId === caseload.caseloadId);
  const rec = { ...caseload, lastUpdated: nowISO() };
  if (idx >= 0) list[idx] = rec; else list.push(rec);
  _dirty.add('data-caseloads.json');
  _writeLocalSnapshot();
  return rec;
}

// Scope is { areaCodes } or null for everything. Returned alongside the
// filtered list so a caller can state the denominator, without which a
// scoped count reads as cherry-picking.
function applyScope(activities, scope) {
  const codes = scope && Array.isArray(scope.areaCodes) ? scope.areaCodes : null;
  const total = (activities || []).length;
  if (!codes || codes.length === 0) {
    return { items: activities || [], total, scoped: total, scopeLabel: 'all areas', areaCount: null };
  }
  const items = (activities || []).filter(a => codes.includes(a.areaCode));
  return {
    items, total, scoped: items.length,
    scopeLabel: scope.name || `${codes.length} areas`,
    areaCount: codes.length,
  };
}

// ── Quality Calendar 26/27 (Session 68) ─────────────────────────
// Parsed from the college workbook by tools/parse-quality-calendar.py.
// Cell text is verbatim; anything that looks like a slip carries a
// sourceNote rather than being corrected, so the Hub never quietly
// rewrites someone else's document.
let _qcalCache = null;

async function loadQualityCalendar() {
  if (_qcalCache) return _qcalCache;
  try {
    const res = await fetch('./data/quality-calendar-2627.json');
    _qcalCache = res.ok ? await res.json() : { weeks: [], streams: [], windows: [], entries: [] };
  } catch {
    _qcalCache = { weeks: [], streams: [], windows: [], entries: [] };
  }
  return _qcalCache;
}

function getQualityCalendar() {
  return _qcalCache || { weeks: [], streams: [], windows: [], entries: [] };
}

// Which calendar stream an activity type belongs to. Types with no
// calendared window are absent on purpose.
const ACTIVITY_TYPE_CALENDAR_STREAM = Object.freeze({
  'learning-walk':    'learning-walks-and-instructional-coaching',
  'devobs':           'learning-walks-and-instructional-coaching',
  'peer-review':      'peer-self-reviews',
  'self-review':      'peer-self-reviews',
  'ppr':              'programme-performance-reviews',
  'cqrp':             'curriculum-quality-review-panels',
  'work-review':      'work-review-panels',
  'qip-review':       'quality-improvement-plans',
  'sar-contribution': 'self-assessment-reports',
  'cpd-delivered':    'cpd-dates',
  'qra':              'curriculum-quality-review-panels',
});

function daysBetween(fromISO, toISO) {
  if (!fromISO || !toISO) return null;
  const a = new Date(fromISO + 'T12:00:00'), b = new Date(toISO + 'T12:00:00');
  if (isNaN(a) || isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

// The window currently open for this stream, or the next one due.
function getCalendarWindow(streamKey, onDate) {
  const d = onDate || todayISO();
  const wins = (getQualityCalendar().windows || [])
    .filter(w => w.streamKey === streamKey)
    .sort((a, b) => String(a.from).localeCompare(String(b.from)));
  const open = wins.find(w => w.from <= d && w.to >= d);
  if (open) return { ...open, status: 'open', daysLeft: daysBetween(d, open.to) };
  const next = wins.find(w => w.from > d);
  if (next) return { ...next, status: 'upcoming', daysUntil: daysBetween(d, next.from) };
  const last = wins[wins.length - 1];
  return last ? { ...last, status: 'closed' } : null;
}

// Calendar entries for a stream, optionally only those still ahead.
function getCalendarEntries(streamKey, opts = {}) {
  const d = opts.from || todayISO();
  return (getQualityCalendar().entries || [])
    .filter(e => e.streamKey === streamKey)
    .filter(e => !opts.upcomingOnly || e.weekCommencing >= d)
    .sort((a, b) => a.weekCommencing.localeCompare(b.weekCommencing));
}

function formatUKDate(iso) {
  if (!iso) return '';
  try {
    return new Date(String(iso).split('T')[0] + 'T12:00:00')
      .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch { return iso; }
}

// One plain sentence a panel or a report can print as-is.
function describeCalendarWindow(win) {
  if (!win) return '';
  const name = win.number ? `Window ${win.number}` : 'Window';
  if (win.status === 'open') {
    return `${name}, closes ${formatUKDate(win.to)}. ${win.daysLeft} day${win.daysLeft === 1 ? '' : 's'} left.`;
  }
  if (win.status === 'upcoming') {
    return `${name} opens ${formatUKDate(win.from)}. ${win.daysUntil} day${win.daysUntil === 1 ? '' : 's'} away.`;
  }
  return `${name} closed ${formatUKDate(win.to)}.`;
}

// Every sourceNote in the calendar, for a settings or provenance view.
function getCalendarSourceNotes() {
  const cal = getQualityCalendar();
  const out = [];
  (cal.streams || []).forEach(s => {
    if (s.sourceNote) out.push({ scope: 'stream', name: s.name, note: s.sourceNote });
  });
  (cal.entries || []).forEach(e => {
    if (e.sourceNote) out.push({ scope: 'entry', name: e.text, weekCommencing: e.weekCommencing, note: e.sourceNote });
  });
  return out;
}

// ── Resource references (Session 67) ────────────────────────────
// A resource is always a link, never an upload: the Hub has no file
// store, so a "document" is a OneDrive or SharePoint URL.
//
// Every reference carries a title and url snapshot alongside the id.
// That matters because the Learning Studio entries in the Resource
// Library are rebuilt from data/resource-tag-map.json on load and only
// exist once library.js has fetched it — a reference that depended on
// that cache would render blank anywhere the Library had not been
// opened. The snapshot means a reference always renders; the live
// lookup is only used to show whether it is still in the Library.
function makeResourceRef(opts = {}) {
  return {
    resourceId:  opts.resourceId || (typeof generateId === 'function' ? generateId() : String(Date.now())),
    title:       (opts.title || '').trim(),
    url:         (opts.url || '').trim(),
    fromLibrary: !!opts.fromLibrary,
    addedAt:     nowISO(),
  };
}

// Manual entries always; auto Learning Studio entries only once
// library.js has populated its cache.
function getLibraryEntries() {
  if (typeof _libGetAllEntries === 'function') {
    try { return _libGetAllEntries(); } catch { /* fall through */ }
  }
  return (window.DPC_DATA.resourceLibrary && window.DPC_DATA.resourceLibrary.entries) || [];
}

function getLibraryEntryById(resourceId) {
  if (!resourceId) return null;
  return getLibraryEntries().find(e => e.resourceId === resourceId) || null;
}

// Returns the reference with the best title and url available, plus
// inLibrary so callers can mark a reference whose Library entry has gone.
function resolveResourceRef(ref) {
  if (!ref) return null;
  const live = ref.fromLibrary ? getLibraryEntryById(ref.resourceId) : null;
  return {
    resourceId:  ref.resourceId,
    title:       (live && live.title) || ref.title || ref.url || 'Untitled resource',
    url:         (live && live.url)   || ref.url   || '',
    fromLibrary: !!ref.fromLibrary,
    inLibrary:   !!live,
    addedAt:     ref.addedAt || null,
  };
}

// Resources pinned to a focus — the things it is built on.
function getFocusResources(focus) {
  return ((focus && focus.resources) || []).map(resolveResourceRef).filter(Boolean);
}

// Resources that arrived through activity linked to this focus / Digital
// Lead / Health Check review — the things that came out of the work.
// Deduped by url so the same deck attached twice shows once.
function getLinkedActivityResources(type, id) {
  const seen = new Set();
  const out  = [];
  getLinkedActivities(type, id).forEach(a => {
    (a.links || []).forEach(l => {
      if (!l || l.type !== ACTIVITY_LINK_TYPES.RESOURCE) return;
      const resolved = resolveResourceRef({
        resourceId: l.id, title: l.title, url: l.url, fromLibrary: l.fromLibrary,
      });
      const key = resolved.url || resolved.resourceId;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ ...resolved, activityDate: a.date, activityType: a.activityType, areaCode: a.areaCode });
    });
  });
  return out;
}

// Where a Library entry is being used, for the Library detail view.
function getResourceUsage(resourceId) {
  if (!resourceId) return { focuses: [], activityCount: 0 };
  const focuses = ((window.DPC_DATA.currentFocus && window.DPC_DATA.currentFocus.focuses) || [])
    .filter(f => (f.resources || []).some(r => r.resourceId === resourceId));
  const activityCount = getAllActivities().filter(a =>
    (a.links || []).some(l => l && l.type === ACTIVITY_LINK_TYPES.RESOURCE && l.id === resourceId)
  ).length;
  return { focuses, activityCount };
}

// Option markup for a "choose a resource" select, shared by the Current
// Focus and Quick Capture pickers. Learning Studio entries are grouped
// separately because they are read-only and synced, not yours.
function renderLibraryOptionsHtml() {
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const entries = getLibraryEntries();
  const auto   = entries.filter(e => e.source === 'auto')
                        .sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  const manual = entries.filter(e => e.source !== 'auto')
                        .sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  const opt = (e) => `<option value="${esc(e.resourceId)}">${esc(e.title || e.url)}</option>`;
  let html = '';
  if (manual.length) html += `<optgroup label="Your Resource Library">${manual.map(opt).join('')}</optgroup>`;
  if (auto.length)   html += `<optgroup label="Learning Studio">${auto.map(opt).join('')}</optgroup>`;
  return html;
}

// Shared renderer, so resources look the same on a focus, a Digital Lead
// and a Health Check review. Returns an HTML string.
function renderResourceList(resources, opts = {}) {
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const list       = resources || [];
  const removeAttr = opts.removeAction || '';

  if (list.length === 0) {
    return `<p style="font-size:var(--text-sm);color:var(--color-muted);">${esc(opts.emptyMsg || 'No resources yet.')}</p>`;
  }

  return `<ul style="list-style:none;margin:0;padding:0;">
    ${list.map(r => `
      <li style="display:flex;gap:var(--space-md);align-items:flex-start;padding:var(--space-sm) 0;border-bottom:1px solid var(--color-border);">
        <div style="flex:1;min-width:0;">
          <p style="font-size:var(--text-sm);font-weight:bold;color:var(--color-navy);">
            ${r.url
              ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--color-teal);">${esc(r.title)}<span class="sr-only"> (opens in a new tab)</span></a>`
              : esc(r.title)}
          </p>
          <p style="font-size:var(--text-xs);color:var(--color-muted);word-break:break-all;">
            ${esc(r.url)}
            ${r.fromLibrary && !r.inLibrary ? ' \u00b7 no longer in the Resource Library' : ''}
            ${r.fromLibrary && r.inLibrary ? ' \u00b7 Resource Library' : ''}
          </p>
        </div>
        ${removeAttr
          ? `<button type="button" class="btn btn--ghost btn--sm ${esc(removeAttr)}" data-resource-id="${esc(r.resourceId)}" style="flex-shrink:0;font-size:10px;min-height:32px;">Remove<span class="sr-only"> ${esc(r.title)}</span></button>`
          : ''}
      </li>`).join('')}
  </ul>`;
}

// ── Public: save a Current Focus record (Session 66) ─────────────
// currentfocus.js previously set a window flag that nothing read, so
// focus edits only reached disk on a full markAllDirty. This marks the
// right file, so edits now persist on the normal auto-save cycle.
function saveCurrentFocus(focus) {
  if (!window.DPC_DATA.currentFocus) window.DPC_DATA.currentFocus = { focuses: [] };
  const focuses = window.DPC_DATA.currentFocus.focuses;
  const idx = focuses.findIndex(f => f.focusId === focus.focusId);
  if (idx >= 0) {
    focuses[idx] = { ...focus, lastUpdated: nowISO() };
  } else {
    focuses.push({ ...focus, createdAt: nowISO(), lastUpdated: nowISO() });
  }
  _dirty.add('data-current-focus.json');
  _writeLocalSnapshot();
}

// ── Public: save a note (meeting shell / quick note) ──────────
function saveNote(note) {
  const notes = window.DPC_DATA.notes.notes;
  const idx = notes.findIndex(n => n.noteId === note.noteId);
  if (idx >= 0) {
    notes[idx] = { ...note, lastUpdated: nowISO() };
  } else {
    notes.push({ ...note, lastUpdated: nowISO() });
  }
  _dirty.add('data-notes.json');
  _writeLocalSnapshot();
}

function deleteNote(noteId) {
  window.DPC_DATA.notes.notes = window.DPC_DATA.notes.notes.filter(n => n.noteId !== noteId);
  _dirty.add('data-notes.json');
  _writeLocalSnapshot();
}

// Session 61 (11/08/26): departments are a distinct, broader concept
// from Areas — non-curriculum groups (Executive, Exams, IT, Marketing,
// etc.) that Notes and other records can link to. Growable: the first
// time someone types a genuinely new one via "Other", it's saved here
// permanently so it shows up as a real option next time, not re-typed
// from scratch every time.
// Session 68 (11/08/26) rename: this used to be named saveDepartment(),
// silently colliding with the pre-existing saveDepartment(areaCode,
// dept) above (Area sub-departments — a completely different concept).
// Both are plain `function` declarations in the same global scope, so
// this one (loaded later, being lower in the same file) was silently
// overwriting the older one everywhere — breaking all six of Settings'
// real department-management call sites without any error, exactly
// the same silent-collision bug class as _openEntryModal. Renamed to
// make the distinction unmistakable in the name itself, not just in a
// comment someone has to already know to read.
function saveNoteDepartment(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) return null;
  const depts = window.DPC_DATA.departments.departments;
  const existing = depts.find(d => d.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing;
  const dept = { id: generateId(), name: trimmed };
  depts.push(dept);
  _dirty.add('data-departments.json');
  _writeLocalSnapshot();
  return dept;
}

// ── Public: mark all files dirty (used after restore) ────────
function markAllDirty() {
  _dirty.add('data-areas.json');
  _dirty.add('data-calendar.json');
  _dirty.add('data-staff.json');
  _dirty.add('data-afi.json');
  _dirty.add('data-reflections.json');
  _dirty.add('data-templates.json');
  _dirty.add('data-cpd.json');
  _dirty.add('data-digital-leads.json');
  _dirty.add('data-current-focus.json');
  _dirty.add('data-notes.json');
  _dirty.add('data-activities.json');
  _dirty.add('data-caseloads.json');
}

// ── Public: force save now (called on user action) ────────────
async function forceSaveNow(ui) {
  await _saveAllDirty(ui);
}

// ── Internal: file read ───────────────────────────────────────
// v2.3 (24/11/26): files that exist but could not be read (OneDrive not
// finished downloading, locked, part-synced). Before this, a failed read
// was treated as "missing" and seed or empty data was written over the
// real file. Nothing is ever written to a file in this set.
const _unreadable = new Map(); // filename -> error name
async function _readFile(filename) {
  if (!_folderHandle) return null;
  try {
    const fileHandle = await _folderHandle.getFileHandle(filename, { create: false });
    const file       = await fileHandle.getFile();
    const text       = await file.text();
    // Job A1: remember when the file itself was last written, so the Hub
    // can show how old the data on screen actually is.
    _fileMeta[filename] = file.lastModified ? new Date(file.lastModified).toISOString() : null;
    return JSON.parse(text);
  } catch (err) {
    if (err.name === 'NotFoundError') return null;
    _unreadable.set(filename, err.name || 'Error');
    console.error('DPC Hub: ' + filename + ' exists but could not be read, so it will not be saved over:', err);
    throw err;
  }
}

// ── Internal: file write ──────────────────────────────────────
async function _writeFile(filename, data) {
  if (!_folderHandle) return;
  if (_unreadable.has(filename)) throw new Error(filename + ' could not be read when the Hub loaded, so it is protected from being saved over.');
  const fileHandle   = await _folderHandle.getFileHandle(filename, { create: true });
  const writable     = await fileHandle.createWritable();
  await writable.write(JSON.stringify(data, null, 2));
  await writable.close();
}

// ── Public: write a produced file into the Hub folder ────────
// The Hub already holds a directory handle for the OneDrive folder, so a
// report can be filed next to the data it came from rather than landing
// in Downloads and being moved by hand. Reports go in a subfolder so
// they never sit among the data files the loader reads.
function hasFolderAccess() { return !!_folderHandle; }

function folderDisplayName() { return _folderHandle ? _folderHandle.name : null; }

// ── Any file in the connected folder (Session RAG-2) ──────────
// Lets modules read source files that sit beside the data-*.json files,
// such as a Microsoft Forms Excel export, without a conversion step.
// Read-only: nothing here writes or deletes.
// Health Check records changed in bulk (support priority re-score).
function markHealthChecksDirty() {
  _dirty.add('data-health-checks.json');
  _writeLocalSnapshot();
}

// Staff confidence responses imported from the Forms export
// (confidence-import.js). Already-deduplicated by the caller.
function saveConfidenceResponses(list) {
  if (!window.DPC_DATA.confidence) window.DPC_DATA.confidence = { responses: [] };
  window.DPC_DATA.confidence.responses.push(...list);
  _dirty.add('data-confidence.json');
  _writeLocalSnapshot();
}

// Digital Accessibility and Inclusion store (dai.js). The caller has
// already removed responses that are stored; this marks the file to save.
function saveDAIData() {
  if (!window.DPC_DATA.dai) window.DPC_DATA.dai = { responses: [], areaMap: {}, scaleMap: {} };
  _dirty.add('data-dai.json');
  _writeLocalSnapshot();
}

// CPD (Session RAG-2): cpd.js changed window.DPC_DATA.cpd in memory but
// never marked data-cpd.json dirty, so logged CPD only ever reached the
// browser's local snapshot, never OneDrive. Called after every CPD save.
function saveCPDData() {
  _dirty.add('data-cpd.json');
  _writeLocalSnapshot();
}

// Milestone Impact Report: one frozen set of figures per column. Saving
// the same column again replaces it (the report asks first).
function saveMilestoneSnapshot(snap) {
  if (!window.DPC_DATA.milestones) window.DPC_DATA.milestones = { snapshots: [] };
  const list = window.DPC_DATA.milestones.snapshots;
  const idx = list.findIndex(s => s.columnId === snap.columnId);
  if (idx >= 0) list[idx] = snap; else list.push(snap);
  _dirty.add('data-milestones.json');
  _writeLocalSnapshot();
}

async function listFolderFiles(predicate) {
  if (!_folderHandle) return [];
  const out = [];
  try {
    for await (const [name, handle] of _folderHandle.entries()) {
      if (handle.kind !== 'file') continue;
      if (predicate && !predicate(name)) continue;
      try {
        const f = await handle.getFile();
        out.push({ name, lastModified: f.lastModified, size: f.size });
      } catch { out.push({ name, lastModified: 0, size: 0 }); }
    }
  } catch (err) {
    console.warn('DPC Hub: could not list the connected folder:', err);
  }
  return out.sort((a, b) => b.lastModified - a.lastModified);
}

async function readFolderFileBytes(filename) {
  if (!_folderHandle) throw new Error('No folder is connected. Reconnect the folder in Settings.');
  const fileHandle = await _folderHandle.getFileHandle(filename, { create: false });
  const file = await fileHandle.getFile();
  return { bytes: await file.arrayBuffer(), lastModified: file.lastModified, name: file.name };
}

// Remembered Health Check area-code matches: raw Forms code (or name)
// to Hub areaCode, so a messy code like EMP200 is confirmed once, not
// every import. Stored inside data-health-checks.json.
function saveHCAreaCodeMapEntry(key, areaCode) {
  if (!key || !areaCode) return;
  if (!window.DPC_DATA.healthChecks) window.DPC_DATA.healthChecks = { reviews: [] };
  const hc = window.DPC_DATA.healthChecks;
  if (!hc.areaCodeMap) hc.areaCodeMap = {};
  if (hc.areaCodeMap[key] === areaCode) return;
  hc.areaCodeMap[key] = areaCode;
  _dirty.add('data-health-checks.json');
  _writeLocalSnapshot();
}

async function saveBytesToFolder(filename, bytes, subfolder) {
  if (!_folderHandle) throw new Error('No folder is connected. Use Download instead, or reconnect the folder in Settings.');
  let dir = _folderHandle;
  if (subfolder) dir = await _folderHandle.getDirectoryHandle(subfolder, { create: true });
  const fileHandle = await dir.getFileHandle(filename, { create: true });
  const writable   = await fileHandle.createWritable();
  await writable.write(bytes);
  await writable.close();
  return (subfolder ? subfolder + '/' : '') + filename;
}

// November 2026: read-only listing of one subfolder of the connected
// OneDrive folder (used by the meeting summaries tab). Creates the
// subfolder if it is missing, so it is there to save into. Returns
// [{ name, lastModified, file }] for files only, newest first.
async function listFilesInSubfolder(subfolder) {
  if (!_folderHandle) throw new Error('No folder is connected.');
  const dir = await _folderHandle.getDirectoryHandle(subfolder, { create: true });
  const out = [];
  for await (const entry of dir.values()) {
    if (entry.kind !== 'file' || /^~\$|^\./.test(entry.name)) continue; // skip Word lock files
    const file = await entry.getFile();
    out.push({ name: entry.name, lastModified: file.lastModified, file });
  }
  return out.sort((a, b) => b.lastModified - a.lastModified);
}

// ── Internal: assign file data to store ──────────────────────
function _assignToStore(filename, data) {
  const keyMap = {
    'data-areas.json':         'areas',
    'data-calendar.json':      'calendar',
    'data-staff.json':         'staff',
    'data-afi.json':           'afi',
    'data-reflections.json':   'reflections',
    'data-templates.json':     'templates',
    'data-cpd.json':           'cpd',
    'data-digital-leads.json': 'digitalLeads',
    'data-current-focus.json': 'currentFocus',
    'data-notes.json':         'notes',
    'data-resource-library.json': 'resourceLibrary',
    'data-health-checks.json': 'healthChecks',
    'data-action-plans.json': 'actionPlans',
    'data-departments.json':  'departments',
    'data-ai-runs.json':      'aiRuns',
    'data-activities.json':   'activities',
    'data-caseloads.json':    'caseloads',
    'data-milestones.json':   'milestones',
    'data-confidence.json':   'confidence',
    'data-dai.json':          'dai',
    'data-inspection.json':   'inspection',
  };
  const key = keyMap[filename];
  if (key && data) window.DPC_DATA[key] = data;
}

// ── Internal: get data object for a filename ──────────────────
function _getDataForFile(filename) {
  const keyMap = {
    'data-areas.json':         window.DPC_DATA.areas,
    'data-calendar.json':      window.DPC_DATA.calendar,
    'data-staff.json':         window.DPC_DATA.staff,
    'data-afi.json':           window.DPC_DATA.afi,
    'data-reflections.json':   window.DPC_DATA.reflections,
    'data-templates.json':     window.DPC_DATA.templates,
    'data-cpd.json':           window.DPC_DATA.cpd,
    'data-digital-leads.json': window.DPC_DATA.digitalLeads,
    'data-current-focus.json': window.DPC_DATA.currentFocus,
    'data-notes.json':         window.DPC_DATA.notes,
    'data-resource-library.json': window.DPC_DATA.resourceLibrary,
    'data-health-checks.json': window.DPC_DATA.healthChecks,
    'data-action-plans.json': window.DPC_DATA.actionPlans,
    'data-departments.json':  window.DPC_DATA.departments,
    'data-ai-runs.json':      window.DPC_DATA.aiRuns,
    'data-activities.json':   window.DPC_DATA.activities,
    'data-caseloads.json':    window.DPC_DATA.caseloads,
    'data-milestones.json':   window.DPC_DATA.milestones,
    'data-confidence.json':   window.DPC_DATA.confidence,
    'data-dai.json':          window.DPC_DATA.dai,
    'data-inspection.json':   window.DPC_DATA.inspection,
    [DPC_CONFIG.MANIFEST_FILENAME]: window.DPC_DATA.manifest,
  };
  return keyMap[filename] || null;
}

// ── Internal: snapshot current data for dirty-check ──────────
function _snapshotData() {
  return JSON.stringify(window.DPC_DATA);
}

// ── Internal: write localStorage snapshot (session protection) ─
function _writeLocalSnapshot() {
  try {
    localStorage.setItem(DPC_CONFIG.LS_KEYS.SESSION_SNAPSHOT, _snapshotData());
    localStorage.setItem(DPC_CONFIG.LS_KEYS.SNAPSHOT_AT, nowISO());
  } catch (e) {
    // localStorage full — not critical
    console.warn('DPC Hub: could not write session snapshot to localStorage:', e);
  }
}

// ── Internal: build default areas from seed ───────────────────
async function _buildDefaultAreas() {
  // Try to fetch the seed file from the GitHub Pages deployment
  try {
    const resp = await fetch('./data/areas-seed.json');
    if (resp.ok) {
      const seed = await resp.json();
      return seed;
    }
  } catch (e) {
    console.warn('DPC Hub: could not load areas-seed.json:', e);
  }
  return { areas: [] };
}

// ── Password authentication ───────────────────────────────────
async function hashPassword(password) {
  const msgBuffer  = new TextEncoder().encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray  = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPassword(inputPassword) {
  const hash = await hashPassword(inputPassword);
  return hash === DPC_CONFIG.DPC_PASSWORD_HASH;
}

function setAuthSession() {
  const expiry = new Date(Date.now() + DPC_CONFIG.AUTH_SESSION_HOURS * 60 * 60 * 1000).toISOString();
  localStorage.setItem(DPC_CONFIG.LS_KEYS.AUTH_TOKEN, 'authenticated');
  localStorage.setItem(DPC_CONFIG.LS_KEYS.AUTH_EXPIRY, expiry);
}

function isAuthenticated() {
  const token  = localStorage.getItem(DPC_CONFIG.LS_KEYS.AUTH_TOKEN);
  const expiry = localStorage.getItem(DPC_CONFIG.LS_KEYS.AUTH_EXPIRY);
  if (!token || !expiry) return false;
  return new Date(expiry) > new Date();
}

function clearAuth() {
  localStorage.removeItem(DPC_CONFIG.LS_KEYS.AUTH_TOKEN);
  localStorage.removeItem(DPC_CONFIG.LS_KEYS.AUTH_EXPIRY);
}
