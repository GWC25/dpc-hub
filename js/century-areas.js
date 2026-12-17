/* ================================================================
   century-areas.js · DPC Hub · v1.0 · 17/12/26
   Home > Century by area: the Digital Skills initial assessment (IA)
   from "College Century Data by Whole College and Area's", by Area.

   Where the file comes from
     OneDrive: Data\century Data\Monthly Report (the newest .xlsx with
     "WS Code" and "Century IA Subject" columns), or chosen by hand.

   What is kept
     Saved (data-inspection.json, OneDrive only): totals per Area,
     which Areas are in scope, and one set of totals per month so
     progress can be shown. No names, WS numbers or dates of birth.
     Names, if the file has them, stay in this browser tab only and are
     never shown on this page (it is safe to share on screen).

   In scope
     Each Area has an "In scope" tick box. Untick it and every college
     figure on the page drops that Area straight away; tick it again to
     bring it back. The choice is saved.
   ================================================================ */

const CA_DIR = ['century Data', 'Monthly Report'];
const CA_SUB_ORDER = { lower: 0, middle: 1, high: 2, higher: 2 };
const CA_RUSHED = 3;      // minutes: under this, the result may be too low
const CA_LEFT_OPEN = 120; // minutes: over this, the assessment was left open

let _caLearners = null;   // this tab only: [{ ws, area, section, programme, name, done, level, sub, mins }]
let _caSort = 'done';

function caStore() {
  const s = inspStore();
  if (!s.centuryAreas) s.centuryAreas = { scope: {}, history: [] };
  if (!s.centuryAreas.scope) s.centuryAreas.scope = {};
  if (!s.centuryAreas.history) s.centuryAreas.history = [];
  return s.centuryAreas;
}
function caInScope(code) { return caStore().scope[code] !== false; }

// ── Reading the file ─────────────────────────────────────────────
function _caCell(r, i) { return i < 0 ? '' : (r[i] == null ? '' : String(r[i]).trim()); }

function caParseRows(rows) {
  const hi = rows.findIndex(r => (r || []).some(v => String(v).trim() === 'WS Code'));
  if (hi < 0) throw new Error('no "WS Code" column: this is not the Century by area export');
  const h = rows[hi].map(v => String(v == null ? '' : v).trim());
  const col = n => h.indexOf(n);
  const c = { fac: col('Faculty'), sec: col('Section'), prog: col('Main Programme'), ws: col('WS Code'), subj: col('Century IA Subject'),
    date: col('Century IA Closed Date'), lvl: col('Century IA Suggested Level'), sub: col('Century IA Sub-level'),
    mins: col('Century IA Duration in Minutes'), dig: col('Digital Done'), fn: col('Forename'), sn: col('Surname') };
  if (c.fac < 0 || c.dig < 0) throw new Error('the Faculty or Digital Done column is missing');
  const by = new Map();
  let latest = '';
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const ws = _caCell(r, c.ws).replace(/\.0$/, '');
    if (!/^\d+$/.test(ws)) continue; // skips the filter note at the bottom of the export
    let L = by.get(ws);
    if (!L) {
      L = { ws, area: _caCell(r, c.fac).toUpperCase(), section: _caCell(r, c.sec), programme: _caCell(r, c.prog),
        name: [_caCell(r, c.fn), _caCell(r, c.sn)].filter(Boolean).join(' '), done: false, level: '', sub: '', mins: null };
      by.set(ws, L);
    }
    if (_caCell(r, c.dig).toUpperCase() === 'Y') L.done = true;
    if (/digital/i.test(_caCell(r, c.subj))) {
      L.level = _caCell(r, c.lvl).toUpperCase(); L.sub = _caCell(r, c.sub);
      const m = Number(_caCell(r, c.mins)); L.mins = isFinite(m) && _caCell(r, c.mins) !== '' ? m : null;
      const d = r[c.date];
      const iso = d instanceof Date ? d.toISOString().slice(0, 10) : (typeof d === 'number' && typeof XLSX !== 'undefined' ? (o => o ? `${o.y}-${String(o.m).padStart(2, '0')}-${String(o.d).padStart(2, '0')}` : '')(XLSX.SSF.parse_date_code(d)) : String(d || '').slice(0, 10));
      if (iso > latest) latest = iso;
    }
  }
  if (!by.size) throw new Error('no learners with a WS Code were found');
  return { learners: [...by.values()], latest };
}

function _caLevelKey(L) {
  if (!L.level) return 'No level given';
  if (/^</.test(L.level)) return 'Below E3';
  return `${L.level} ${L.sub || ''}`.trim();
}
function _caLevelRank(k) {
  if (k === 'Below E3') return -1;
  const m = /^(E|L)(\d)\s*(\w*)/i.exec(k); if (!m) return 99;
  return (m[1].toUpperCase() === 'E' ? 0 : 10) + Number(m[2]) * 3 + (CA_SUB_ORDER[(m[3] || '').toLowerCase()] ?? 1);
}
function _caMedian(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; }

// Totals per Area: the only learner data that is saved.
function caTotals(learners) {
  const areas = {};
  for (const L of learners) {
    const a = areas[L.area] || (areas[L.area] = { learners: 0, done: 0, levels: {}, atL1: 0, rushed: 0, leftOpen: 0, _m: [] });
    a.learners++;
    if (!L.done) continue;
    a.done++;
    const k = _caLevelKey(L); a.levels[k] = (a.levels[k] || 0) + 1;
    if (/^L/.test(L.level)) a.atL1++;
    if (L.mins != null) { if (L.mins < CA_RUSHED) a.rushed++; else if (L.mins > CA_LEFT_OPEN) a.leftOpen++; else a._m.push(L.mins); }
  }
  for (const a of Object.values(areas)) { a.medMins = _caMedian(a._m); delete a._m; }
  return areas;
}

function caApplyImport(parsed, fileName) {
  _caLearners = parsed.learners;
  const s = caStore();
  const areas = caTotals(parsed.learners);
  const month = (parsed.latest || _iToday()).slice(0, 7);
  s.areas = areas; s.fileName = fileName; s.importedAt = _iToday(); s.latest = parsed.latest; s.month = month;
  const snap = { month, areas: Object.fromEntries(Object.entries(areas).map(([k, a]) => [k, { learners: a.learners, done: a.done, atL1: a.atL1 }])) };
  s.history = s.history.filter(h => h.month !== month).concat([snap]).sort((a, b) => a.month.localeCompare(b.month));
  _inspMarkDirty();
  return s;
}

async function _caReadBook(bytes) {
  const wb = XLSX.read(bytes, { type: 'array', cellDates: true });
  for (const n of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
    try { return caParseRows(rows); } catch (e) { /* try the next sheet */ }
  }
  throw new Error('no sheet in this workbook has the Century by area columns (WS Code, Faculty, Digital Done)');
}

// Newest matching workbook in Data\century Data\Monthly Report.
async function caFromFolder() {
  if (typeof hasFolderAccess !== 'function' || !hasFolderAccess()) throw new Error('the OneDrive folder is not connected. Reconnect it in Settings, or choose the file by hand');
  let dir = _folderHandle;
  for (const step of CA_DIR) {
    try { dir = await dir.getDirectoryHandle(step); }
    catch (e) { throw new Error(`there is no "${CA_DIR.join('\\')}" folder inside the connected Data folder`); }
  }
  const files = [];
  for await (const e of dir.values()) {
    if (e.kind === 'file' && /\.xlsx$/i.test(e.name) && !/^~\$/.test(e.name)) { const f = await e.getFile(); files.push(f); }
  }
  files.sort((a, b) => b.lastModified - a.lastModified);
  for (const f of files) {
    try { const p = await _caReadBook(await f.arrayBuffer()); return { parsed: p, name: f.name }; } catch (e) { /* not the area export */ }
  }
  throw new Error(`no workbook in "${CA_DIR.join('\\')}" has the Century by area columns`);
}

// ── Figures for the Areas in scope ───────────────────────────────
function caCollege() {
  const s = caStore(), A = s.areas || {};
  const t = { learners: 0, done: 0, atL1: 0, rushed: 0, leftOpen: 0, areasIn: 0, areasOut: 0, learnersOut: 0 };
  for (const [k, a] of Object.entries(A)) {
    if (!caInScope(k)) { t.areasOut++; t.learnersOut += a.learners; continue; }
    t.areasIn++; t.learners += a.learners; t.done += a.done; t.atL1 += a.atL1; t.rushed += a.rushed; t.leftOpen += a.leftOpen;
  }
  return t;
}
function _caPrev(code) {
  const s = caStore(), h = s.history.filter(x => x.month < (s.month || ''));
  return h.length ? (h[h.length - 1].areas[code] || null) : null;
}
const _caPc = (n, d) => d ? Math.round(100 * n / d) : null;

// ── Page ─────────────────────────────────────────────────────────
function initCenturyAreas() {
  const host = document.createElement('div');
  host.id = 'ca-root';
  document.getElementById('main-content').appendChild(host);
  _caRender();
}

function _caRender(focusId) {
  const host = document.getElementById('ca-root');
  if (!host) return;
  const s = caStore(), A = s.areas || null;
  const esc = _iEsc, fmt = v => Number(v || 0).toLocaleString('en-GB');
  const card = 'background:var(--color-white);border:1px solid var(--color-border);border-radius:12px;padding:20px;box-sizing:border-box;margin-bottom:16px;';
  const h2 = 'margin:0 0 6px;font-size:var(--text-xl);font-weight:var(--font-bold);color:var(--color-navy);';
  const sub = 'margin:0 0 12px;font-size:var(--text-sm);color:var(--color-slate);max-width:85ch;';
  const th = 'text-align:left;padding:8px;border-bottom:2px solid var(--color-border);color:var(--color-navy);vertical-align:bottom;';
  const td = 'padding:8px;border-bottom:1px solid var(--color-border);color:var(--color-slate);vertical-align:middle;';

  const head = `<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-bottom:16px;">
    <div><h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin:0 0 6px;">Century by area: Digital Skills IA</h1>
    <p style="${sub}margin-bottom:0;">Who has completed the Digital Skills initial assessment, and at what level, for each Area. No learner names are shown on this page.${A ? ` From ${esc(s.fileName)}, results to ${esc(_iDate(s.latest))}, read ${esc(_iDate(s.importedAt))}.` : ''}</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn btn--primary btn--sm" id="ca-folder">Read the Monthly Report folder</button>
      <button type="button" class="btn btn--secondary btn--sm" id="ca-pick">Choose the file</button>
      <input type="file" id="ca-file" accept=".xlsx" hidden>
    </div></div>
    <p id="ca-msg" role="status" aria-live="polite" style="${sub}font-weight:700;min-height:1.2em;"></p>`;

  if (!A) {
    host.innerHTML = head + `<section style="${card}"><h2 style="${h2}">No data yet</h2><p style="${sub}">Save "College Century Data by Whole College and Area's" into <strong>Data\\century Data\\Monthly Report</strong> in OneDrive, then press "Read the Monthly Report folder".</p></section>`;
    _caWire(host); return;
  }

  const t = caCollege();
  const tile = (big, label, note) => `<div style="flex:1 1 170px;${card}margin:0;"><p style="margin:0;font-size:32px;font-weight:700;color:var(--color-navy);">${big}</p><p style="margin:4px 0 0;font-weight:700;color:var(--color-navy);">${label}</p>${note ? `<p style="margin:4px 0 0;font-size:var(--text-sm);color:var(--color-slate);">${note}</p>` : ''}</div>`;
  const p = (n, d) => (_caPc(n, d) ?? 0) + '%';

  const rows = Object.entries(A).map(([code, a]) => {
    const prev = _caPrev(code);
    return { code, a, in: caInScope(code), pDone: _caPc(a.done, a.learners) ?? 0, pL1: a.done ? _caPc(a.atL1, a.done) : null,
      change: prev ? (_caPc(a.done, a.learners) ?? 0) - (_caPc(prev.done, prev.learners) ?? 0) : null,
      name: _caAreaName(code) };
  });
  const sorters = { done: (x, y) => x.pDone - y.pDone, l1: (x, y) => (x.pL1 ?? -1) - (y.pL1 ?? -1), code: (x, y) => x.code.localeCompare(y.code), size: (x, y) => y.a.learners - x.a.learners };
  rows.sort((x, y) => (x.in === y.in ? sorters[_caSort](x, y) : x.in ? -1 : 1));
  const hasPrev = rows.some(r => r.change != null);

  const sortBtn = (k, l) => `<button type="button" class="btn btn--sm ${_caSort === k ? 'btn--primary' : 'btn--ghost'}" data-ca-sort="${k}" aria-pressed="${_caSort === k}">${l}</button>`;

  host.innerHTML = head + `
    <section aria-labelledby="ca-head-h" style="margin-bottom:16px;">
      <h2 id="ca-head-h" style="${h2}" tabindex="-1">College figures for the Areas in scope</h2>
      <p style="${sub}">${t.areasIn} Areas in scope.${t.areasOut ? ` <strong>${t.areasOut} Area${t.areasOut === 1 ? ' is' : 's are'} out of scope</strong>, leaving out ${fmt(t.learnersOut)} learners.` : ' Every Area is in scope.'}</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        ${tile(p(t.done, t.learners), 'completed the Digital IA', `${fmt(t.done)} of ${fmt(t.learners)} learners`)}
        ${tile(fmt(t.learners - t.done), 'still to complete it', 'Names go in each Area\'s Digital Lead report')}
        ${tile(p(t.atL1, t.done), 'placed at Level 1', `${fmt(t.atL1)} of the ${fmt(t.done)} who completed it. The rest are at Entry level`)}
        ${tile(fmt(t.rushed), 'rushed attempts', `Under ${CA_RUSHED} minutes, so the level may be too low`)}
      </div>
    </section>

    <section style="${card}" aria-labelledby="ca-tbl-h">
      <h2 id="ca-tbl-h" style="${h2}">Areas</h2>
      <p style="${sub}">Untick <strong>In scope</strong> to leave an Area out of every figure on this page. Tick it again to bring it back. Out of scope Areas move to the bottom of the table.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <span style="font-size:var(--text-sm);font-weight:700;color:var(--color-navy);" id="ca-sort-l">Order by:</span>
        <div role="group" aria-labelledby="ca-sort-l" style="display:flex;gap:8px;flex-wrap:wrap;">
          ${sortBtn('done', 'Lowest completion first')}${sortBtn('l1', 'Lowest at Level 1 first')}${sortBtn('size', 'Most learners first')}${sortBtn('code', 'Area code')}
        </div>
        ${t.areasOut ? '<button type="button" class="btn btn--secondary btn--sm" id="ca-all-in">Put every Area back in scope</button>' : ''}
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Digital Skills initial assessment by Area. Each row has an In scope tick box.</caption>
        <thead><tr>
          <th scope="col" style="${th}">In scope</th><th scope="col" style="${th}">Area</th><th scope="col" style="${th}">Learners</th>
          <th scope="col" style="${th}">Completed</th><th scope="col" style="${th}width:16%;">Completed as a bar</th><th scope="col" style="${th}">Still to complete</th>
          <th scope="col" style="${th}">At Level 1</th>${hasPrev ? `<th scope="col" style="${th}">Completion change since last month</th>` : ''}
          <th scope="col" style="${th}">Rushed</th><th scope="col" style="${th}">Typical minutes</th>
        </tr></thead>
        <tbody>${rows.map(r => {
          const a = r.a, off = !r.in;
          const bg = off ? 'background:var(--color-light);' : '';
          const cell = td + bg;
          return `<tr>
            <td style="${cell}"><input type="checkbox" id="ca-in-${esc(r.code)}" data-ca-scope="${esc(r.code)}" ${r.in ? 'checked' : ''} style="width:22px;height:22px;cursor:pointer;" aria-describedby="ca-st-${esc(r.code)}"><label for="ca-in-${esc(r.code)}" class="sr-only">${esc(r.code)} in scope</label></td>
            <th scope="row" style="${cell}text-align:left;"><span style="color:var(--color-navy);font-weight:700;">${esc(r.code)}</span>${r.name ? `<br><span style="font-weight:400;">${esc(r.name)}</span>` : ''}<br><span id="ca-st-${esc(r.code)}" class="${off ? '' : 'sr-only'}" style="font-weight:700;font-size:var(--text-xs);">${off ? 'Out of scope' : 'In scope'}</span></th>
            <td style="${cell}">${fmt(a.learners)}</td>
            <td style="${cell}"><strong>${r.pDone}%</strong> (${fmt(a.done)})</td>
            <td style="${cell}"><div aria-hidden="true" style="height:14px;border-radius:4px;border:1px solid var(--color-border);"><div style="height:100%;border-radius:3px;background:${off ? 'var(--color-muted)' : 'var(--color-teal)'};width:${Math.max(r.pDone, 0.5)}%;"></div></div></td>
            <td style="${cell}">${fmt(a.learners - a.done)}</td>
            <td style="${cell}">${r.pL1 == null ? 'None completed' : `${r.pL1}% (${fmt(a.atL1)})`}</td>
            ${hasPrev ? `<td style="${cell}">${r.change == null ? 'New this month' : r.change === 0 ? 'No change' : `${r.change > 0 ? 'Up' : 'Down'} ${Math.abs(r.change)} points`}</td>` : ''}
            <td style="${cell}">${fmt(a.rushed)}</td>
            <td style="${cell}">${a.medMins == null ? 'None' : Math.round(a.medMins)}</td>
          </tr>`; }).join('')}</tbody>
      </table></div>
      <p style="${sub}margin-top:8px;">Bars show the share completed; every value is also in the table. "Typical minutes" is the middle value, leaving out attempts under ${CA_RUSHED} minutes and over ${CA_LEFT_OPEN} minutes: Century keeps the clock running when an assessment is left open, so long times are not time spent working.</p>
    </section>

    <section style="${card}" aria-labelledby="ca-lv-h">
      <h2 id="ca-lv-h" style="${h2}">Levels for the Areas in scope</h2>
      ${_caLevelsTable(A, { th, td, esc, fmt, sub })}
    </section>`;
  _caWire(host);
  if (focusId) document.getElementById(focusId)?.focus();
}

function _caAreaName(code) {
  const list = (window.DPC_DATA && window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || [];
  const a = list.find(x => String(x.areaCode || x.code || '').toUpperCase() === code);
  return a ? (a.areaName || a.name || '') : '';
}

function _caLevelsTable(A, u) {
  const { th, td, esc, fmt, sub } = u;
  const tot = {}; let done = 0;
  for (const [k, a] of Object.entries(A)) {
    if (!caInScope(k)) continue;
    done += a.done;
    for (const [l, v] of Object.entries(a.levels)) tot[l] = (tot[l] || 0) + v;
  }
  const keys = Object.keys(tot).sort((x, y) => _caLevelRank(x) - _caLevelRank(y));
  if (!done) return `<p style="${sub}">No learners in the Areas in scope have completed it yet.</p>`;
  return `<p style="${sub}">Learners who completed the Digital IA, by suggested level and sub-level.</p>
    <div style="overflow-x:auto;"><table style="width:100%;max-width:760px;border-collapse:collapse;font-size:var(--text-sm);">
    <caption class="sr-only">Learners by level, Areas in scope only</caption>
    <thead><tr><th scope="col" style="${th}">Level</th><th scope="col" style="${th}">Learners</th><th scope="col" style="${th}">Share</th><th scope="col" style="${th}width:40%;">Share as a bar</th></tr></thead>
    <tbody>${keys.map(k => { const v = tot[k], p = 100 * v / done; return `<tr><th scope="row" style="${td}text-align:left;">${esc(k)}</th><td style="${td}">${fmt(v)}</td><td style="${td}">${Math.round(p)}%</td>
      <td style="${td}"><div aria-hidden="true" style="height:14px;border-radius:4px;background:${/^L/.test(k) ? 'var(--color-teal)' : 'var(--color-amber)'};width:${Math.max(p, 0.5).toFixed(1)}%;"></div></td></tr>`; }).join('')}</tbody>
    </table></div><p style="${sub}margin-top:8px;">Bars: amber for Entry level, teal for Level 1.</p>`;
}

function _caSay(text) { const m = document.getElementById('ca-msg'); if (m) m.textContent = text; }

function _caWire(host) {
  host.querySelectorAll('[data-ca-scope]').forEach(cb => cb.addEventListener('change', () => {
    const code = cb.dataset.caScope, before = caCollege();
    if (cb.checked) delete caStore().scope[code]; else caStore().scope[code] = false;
    _inspMarkDirty();
    const after = caCollege();
    _caRender(`ca-in-${code}`);
    _caSay(`${code} is now ${cb.checked ? 'in' : 'out of'} scope. College completion ${_caPc(before.done, before.learners) ?? 0}% to ${_caPc(after.done, after.learners) ?? 0}%, ${after.learners.toLocaleString('en-GB')} learners in scope.`);
  }));
  host.querySelector('#ca-all-in')?.addEventListener('click', () => {
    caStore().scope = {}; _inspMarkDirty(); _caRender('ca-head-h'); _caSay('Every Area is back in scope.');
  });
  host.querySelectorAll('[data-ca-sort]').forEach(b => b.addEventListener('click', () => { _caSort = b.dataset.caSort; _caRender(); host.querySelector(`[data-ca-sort="${_caSort}"]`)?.focus(); }));
  const done = (res, name) => {
    const s = caApplyImport(res, name);
    _caRender('ca-head-h');
    const n = Object.keys(s.areas).length;
    _caSay(`Read ${name}: ${res.learners.length.toLocaleString('en-GB')} learners in ${n} Areas. Totals saved; names kept in this tab only.`);
  };
  host.querySelector('#ca-folder')?.addEventListener('click', async () => {
    _caSay('Reading the Monthly Report folder…');
    try { const r = await caFromFolder(); done(r.parsed, r.name); }
    catch (e) { _caSay('Could not read the folder: ' + e.message + '.'); }
  });
  const f = host.querySelector('#ca-file');
  host.querySelector('#ca-pick')?.addEventListener('click', () => f.click());
  f?.addEventListener('change', async () => {
    const file = f.files && f.files[0]; if (!file) return;
    try { done(await _caReadBook(await file.arrayBuffer()), file.name); }
    catch (e) { _caSay('Could not read that file: ' + e.message + '.'); }
    f.value = '';
  });
}

// Names for an Area (this tab only), for the Digital Lead report.
function caLearnersFor(code) { return (_caLearners || []).filter(L => L.area === code); }

if (typeof module !== 'undefined' && module.exports) module.exports = { caParseRows, caTotals, caApplyImport, caCollege, caStore, caInScope, initCenturyAreas };
