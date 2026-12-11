// DPC Hub · js/showcase.js · v1.6 · 11/12/26 · Home section tabs (Home | Inspection evidence) kept after each redraw
// v1.5 · 07/12/26 · Heads report flags Heads to check
// v1.4 · 07/12/26 · Area Action Plans by Head: Heads who have completed a plan, and the areas their plans cover, each opening a report
// v1.3 · 30/11/26 · Resources created counts the same list as its report (logged resources plus DPC-created Library entries); the report filters by Library category and by where a resource went; scPeriod('week')
// v1.2 · 30/11/26 · every number opens a report of what is behind it (training, coaching, learning walks, resources with why and where they went, areas reached); confidence bars open the people behind them; chain of change redrawn as a flow; learner digital skills explained and clickable
// v1.1 · 30/11/26 · chain of change: your own context line on each link and evidence behind every figure; confidence chart aligned, with the same-people comparison; every framework cell opens its records; a count of focus lines to review
// v1.0 · 30/11/26 · new home page
// Home has two views of the same data:
//   Showcase  what has changed and the evidence behind it, for ND, the
//             VP Quality and QSR panels. Looks back over a period.
//   My work   the working view: the old home page (Jobs Board, deadlines,
//             Needs your attention, meetings). Looks ahead.
//
// Every figure is computed from logged records at render time; nothing is
// typed in except the "What has changed" lines, which Graeme writes or
// approves on each focus. Colleagues appear by initials only (as stored);
// no learner data is read. "My work by framework" counts only Graeme's own
// logged activity, so it can go to college-wide intelligence as is.

const SC_VIEW_KEY = 'dpc-home-view-v1';
let _scPeriod = 'term';   // term | last | year
let _scEditLines = false;

function _scEsc(s) { return s == null ? '' : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function _scFmt(n) { return n == null ? '–' : (Math.round(n * 10) / 10).toFixed(1); }
function _scDate(iso) { try { return new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return iso || ''; } }
function _scView() { try { return localStorage.getItem(SC_VIEW_KEY) || 'showcase'; } catch (e) { return 'showcase'; } }
function _scSetView(v) { try { localStorage.setItem(SC_VIEW_KEY, v); } catch (e) { /* private browsing */ } }

// ── Periods ───────────────────────────────────────────────────
// Terms: Autumn 1 Sep to 31 Dec, Spring 1 Jan to 31 Mar, Summer 1 Apr to
// 31 Aug. Year: 1 Sep to 31 Aug.
function _scTermOf(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1;
  if (m >= 9) return { name: 'Autumn term ' + y, from: y + '-09-01', to: y + '-12-31' };
  if (m <= 3) return { name: 'Spring term ' + y, from: y + '-01-01', to: y + '-03-31' };
  return { name: 'Summer term ' + y, from: y + '-04-01', to: y + '-08-31' };
}
function scPeriod(kind, today) {
  const t = today ? new Date(today + 'T12:00:00') : new Date();
  if (kind === 'week') {
    const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    const pm = new Date(mon); pm.setDate(mon.getDate() - 7); const ps = new Date(pm); ps.setDate(pm.getDate() + 6);
    return { name: 'This week', from: iso(mon), to: iso(sun), prev: { name: 'Last week', from: iso(pm), to: iso(ps) } };
  }
  const cur = _scTermOf(t);
  if (kind === 'year') {
    const y = (t.getMonth() + 1) >= 9 ? t.getFullYear() : t.getFullYear() - 1;
    return { name: y + '/' + String(y + 1).slice(2) + ' academic year', from: y + '-09-01', to: (y + 1) + '-08-31',
      prev: { name: (y - 1) + '/' + String(y).slice(2), from: (y - 1) + '-09-01', to: y + '-08-31' } };
  }
  const before = d => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - 1); return _scTermOf(x); };
  const last = before(cur.from);
  if (kind === 'last') return { ...last, prev: before(last.from) };
  return { ...cur, prev: last };
}
const _scIn = (d, p) => !!d && String(d).slice(0, 10) >= p.from && String(d).slice(0, 10) <= p.to;

// Graeme's own context lines (chain of change, confidence). Kept in the
// Current Focus data file, which saves the whole object to OneDrive.
function _scStore() {
  const cf = window.DPC_DATA.currentFocus || (window.DPC_DATA.currentFocus = { focuses: [] });
  if (!cf.showcase) cf.showcase = { context: {} };
  if (!cf.showcase.context) cf.showcase.context = {};
  return cf.showcase;
}
function _scSaveStore() {
  try { if (typeof _dirty !== 'undefined') _dirty.add('data-current-focus.json'); if (typeof _writeLocalSnapshot === 'function') _writeLocalSnapshot(); } catch (e) { /* saved on next cycle */ }
}
let _scEditingCtx = null;

// Focuses whose Showcase line needs a look: none yet, or evidence linked
// since it was approved.
function scLinesToReview() {
  return _scFocuses().filter(f => {
    if (!f.showcaseLine || !f.showcaseLine.text) return true;
    const since = String(f.showcaseLine.approvedAt || '').slice(0, 10);
    const linked = typeof getLinkedActivities === 'function' ? getLinkedActivities(ACTIVITY_LINK_TYPES.FOCUS, f.focusId) : [];
    return linked.some(a => String(a.createdAt || a.date || '').slice(0, 10) > since);
  });
}

// ── Evidence dialog ───────────────────────────────────────────
// Every figure that can be opened lists the records behind it, with how
// the figure was worked out.
let _scDlgReturn = null;
function _scOpenEvidence(title, how, rows, opts) {
  opts = opts || {};
  _scDlgReturn = document.activeElement;
  let host = document.getElementById('sc-dialog');
  if (!host) { host = document.createElement('div'); host.id = 'sc-dialog'; document.body.appendChild(host); }
  host.innerHTML = `<div style="position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:700;display:flex;align-items:flex-start;justify-content:center;padding:24px;overflow-y:auto;" data-sc-close="bg">
    <div role="dialog" aria-modal="true" aria-labelledby="sc-dlg-h" tabindex="-1" id="sc-dlg" style="background:var(--color-white);border-radius:12px;max-width:900px;width:100%;padding:24px;box-sizing:border-box;margin:auto;">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">
        <h2 id="sc-dlg-h" style="margin:0;font-size:var(--text-xl);color:var(--color-navy);">${_scEsc(title)}</h2>
        <button type="button" data-sc-close="x" aria-label="Close" style="background:none;border:0;font-size:26px;min-width:44px;min-height:44px;cursor:pointer;color:var(--color-slate);">×</button>
      </div>
      ${opts.lead ? `<p style="margin:8px 0 0;font-size:var(--text-base);color:var(--color-navy);">${opts.lead}</p>` : ''}
      <p style="margin:8px 0 16px;font-size:var(--text-sm);color:var(--color-slate);"><strong>How this is worked out:</strong> ${how}</p>
      ${(opts.actions || []).length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">${opts.actions.map((a, i) => `<button type="button" class="btn btn--ghost btn--sm" data-sc-act="${i}">${_scEsc(a.label)}</button>`).join('')}</div>` : ''}
      ${(opts.filters || []).length && rows.length ? `<div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px;">${opts.filters.map((f, i) => {
          const vals = [...new Set(rows.flatMap(r => String(r[f] || '').split(';').map(x => x.trim()).filter(Boolean)))].sort();
          return `<div><label for="sc-flt-${i}" style="display:block;font-size:13px;font-weight:700;color:var(--color-navy);">${_scEsc(f)}</label>
            <select id="sc-flt-${i}" class="form-select sc-flt" data-col="${_scEsc(f)}" style="min-height:44px;width:auto;"><option value="">All</option>${vals.map(v => `<option>${_scEsc(v)}</option>`).join('')}</select></div>`; }).join('')}
          <p id="sc-flt-count" role="status" aria-live="polite" style="margin:0 0 10px;font-size:var(--text-sm);color:var(--color-slate);">Showing ${rows.length} of ${rows.length}</p></div>` : ''}
      ${rows.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <thead><tr>${Object.keys(rows[0]).map(h => `<th scope="col" style="text-align:left;padding:6px 8px;border-bottom:2px solid var(--color-border);color:var(--color-slate);">${_scEsc(h)}</th>`).join('')}</tr></thead>
        <tbody id="sc-dlg-body">${rows.map((r, i) => `<tr data-row="${i}">${Object.values(r).map(v => `<td style="padding:6px 8px;border-bottom:1px solid var(--color-border);vertical-align:top;">${_scEsc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : '<p style="font-size:var(--text-sm);">No records.</p>'}
    </div></div>`;
  const close = () => { host.innerHTML = ''; document.removeEventListener('keydown', esc, true); if (_scDlgReturn && _scDlgReturn.focus) _scDlgReturn.focus(); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  document.addEventListener('keydown', esc, true);
  host.querySelectorAll('[data-sc-close]').forEach(el => el.addEventListener('click', e => { if (el.dataset.scClose === 'x' || e.target === el) close(); }));
  host.querySelectorAll('.sc-flt').forEach(sel => sel.addEventListener('change', () => {
    const want = [...host.querySelectorAll('.sc-flt')].map(x => ({ col: x.dataset.col, v: x.value })).filter(x => x.v);
    let shown = 0;
    host.querySelectorAll('#sc-dlg-body tr').forEach(tr => {
      const r = rows[+tr.dataset.row];
      const ok = want.every(w => String(r[w.col] || '').split(';').map(x => x.trim()).includes(w.v));
      tr.hidden = !ok; if (ok) shown++;
    });
    const c = host.querySelector('#sc-flt-count'); if (c) c.textContent = `Showing ${shown} of ${rows.length}`;
  }));
  host.querySelectorAll('[data-sc-act]').forEach(b => b.addEventListener('click', () => { const a = opts.actions[+b.dataset.scAct]; host.innerHTML = ''; document.removeEventListener('keydown', esc, true); a.run(); }));
  document.getElementById('sc-dlg').focus();
}
function _scActRow(a, extra) {
  return Object.assign({ Date: _scDate(a.date), Area: a.areaCode || 'Cross-college',
    Instrument: typeof activityTypeLabel === 'function' ? activityTypeLabel(a.activityType) : (a.activityType || ''),
    Summary: String(a.summary || '').slice(0, 220) }, extra || {});
}

// ── Data ─────────────────────────────────────────────────────
function _scActs() { return typeof getAllActivities === 'function' ? getAllActivities() : []; }
function _scAreas() { return ((window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || []).filter(a => !a.archived); }
function _scFocuses() { return ((window.DPC_DATA.currentFocus && window.DPC_DATA.currentFocus.focuses) || []).filter(f => (f.status || 'active') === 'active'); }

// Every training session in a period: CPD Delivered entries and logged
// cpd-delivered or Teach Meet activity (from Quick Capture or notes).
function scTraining(per) {
  const acts = _scActs().filter(a => _scIn(a.date, per) && ['cpd-delivered', 'teach-meet'].includes(a.activityType))
    .map(a => ({ kind: 'activity', id: a.activityId, date: a.date, title: String(a.summary || '').split(':')[0].slice(0, 120), area: a.areaCode || 'Cross-college',
      attendees: a.attendees != null && a.attendees !== '' ? Number(a.attendees) : null, why: String(a.summary || '').split(':').slice(1).join(':').trim(), rec: a }));
  const del = (((window.DPC_DATA.cpd || {}).deliveredCPD) || []).filter(d => _scIn(d.date, per))
    .map(d => ({ kind: 'delivered', id: d.id, date: d.date, title: d.title || '', area: d.areaCode || 'Cross-college',
      attendees: d.attendees != null && d.attendees !== '' ? Number(d.attendees) : null, why: d.notes || '', rec: d }));
  return acts.concat(del).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// Every resource created in a period: logged as resource-created (Quick
// Capture, notes, inbox) plus DPC-created Library entries added in the
// period that are not already the same item. The Home figure and its
// report both use this, so they always agree.
function scResources(per) {
  const lib = ((window.DPC_DATA.resourceLibrary && window.DPC_DATA.resourceLibrary.entries) || []);
  const shares = ((window.DPC_DATA.resourceLibrary && window.DPC_DATA.resourceLibrary.shares) || []);
  const rows = _scActs().filter(a => _scIn(a.date, per) && a.activityType === 'resource-created').map(a => {
    const sp = _scSplit(a.summary), url = a.resourceUrl || ((a.links || []).find(l => l && l.type === 'resource') || {}).url || '';
    const entry = lib.find(e => (url && e.url === url) || (e.title && sp.title && e.title.toLowerCase() === sp.title.toLowerCase()));
    return { date: a.date, title: sp.title, why: sp.rest, where: _scWhere(url || (entry && entry.url), entry ? shares.filter(s => s.resourceId === entry.resourceId) : []),
      category: entry && (entry.tags || []).length ? entry.tags.join('; ') : 'Not in the Library', focus: _scFocusTitles(a) };
  });
  lib.filter(e => e.type === 'dpc-created' && _scIn(e.createdAt, per) && !rows.some(r => r.title.toLowerCase() === String(e.title || '').toLowerCase()))
    .forEach(e => rows.push({ date: String(e.createdAt).slice(0, 10), title: e.title || '', why: e.description || '', where: _scWhere(e.url, shares.filter(s => s.resourceId === e.resourceId)),
      category: (e.tags || []).length ? e.tags.join('; ') : 'No category', focus: '' }));
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function scNumbers(p) {
  const count = per => {
    const acts = _scActs().filter(a => _scIn(a.date, per));
    const of = (...types) => acts.filter(a => types.includes(a.activityType));
    const tr = scTraining(per);
    return {
      trained: tr.reduce((s, x) => s + (x.attendees || 0), 0),
      sessions: tr.length,
      noCount: tr.filter(x => x.attendees == null).length,
      coaching: of('coaching', 'devobs').length,
      walks: of('learning-walk').length,
      resources: scResources(per).length,
      areas: new Set(acts.map(a => a.areaCode).filter(Boolean)).size,
      acts,
    };
  };
  return { now: count(p), prev: p.prev ? count(p.prev) : null };
}

function _scConfidence() {
  if (typeof _daiStore !== 'function' || typeof daiScore !== 'function') return null;
  let d = null;
  try { d = typeof _daiCompute === 'function' ? _daiCompute() : null; } catch (e) { d = null; }
  const regs = (_daiStore().responses || []).filter(r => r.source === 'registration');
  const avgOf = list => { const v = list.map(r => daiScore(r.overallRaw)).filter(x => x != null); return { avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, n: v.length }; };
  return {
    before: avgOf(regs.filter(r => r.session !== 'catch-up')),
    after: { avg: d ? d.after : null, n: d ? d.all.filter(p => p.after != null).length : 0 },
    catchup: avgOf(regs.filter(r => r.session === 'catch-up')),
    same: d && d.both && d.both.length ? { n: d.both.length, before: d.both.reduce((s, p) => s + p.before, 0) / d.both.length, after: d.both.reduce((s, p) => s + p.after, 0) / d.both.length } : null,
    areas: d ? d.areas : [],
  };
}

// Ranked list of areas needing support, each with its reasons. Uses only
// area-level signals: RAG accessibility score, DA&I confidence after the
// day, open immediate loops, and how long since any logged contact.
function scAreasToWorkWith(conf, today) {
  const now = today ? new Date(today + 'T12:00:00') : new Date();
  const afis = ((window.DPC_DATA.afi && window.DPC_DATA.afi.afis) || []).filter(a => (typeof isOpenLoop === 'function' ? isOpenLoop(a) : a.status !== 'closed') && (typeof isGapAFI !== 'function' || isGapAFI(a)));
  const confBy = new Map(((conf && conf.areas) || []).map(a => [a.code, a]));
  const lastContact = {};
  _scActs().forEach(a => { if (a.areaCode && a.date && (!lastContact[a.areaCode] || a.date > lastContact[a.areaCode])) lastContact[a.areaCode] = a.date; });
  const rows = _scAreas().map(area => {
    const reasons = []; let score = 0;
    const acc = area.ragDimensions && area.ragDimensions.accessibilityInclusion && area.ragDimensions.accessibilityInclusion.score;
    if (acc && acc <= 2) { score += 3 - acc + 1; reasons.push(`Accessibility and inclusion ${acc} of 5`); }
    const c = confBy.get(area.areaCode);
    if (c && c.after != null && c.after < 3) { score += 2; reasons.push(`DA&I confidence ${_scFmt(c.after)} of 5 after the day`); }
    const imm = afis.filter(a => a.areaCode === area.areaCode && a.severity === 'Areas for Immediate Improvement').length;
    if (imm) { score += imm; reasons.push(`${imm} open loop${imm === 1 ? '' : 's'} for immediate improvement`); }
    const last = lastContact[area.areaCode];
    const weeks = last ? Math.floor((now - new Date(last + 'T12:00:00')) / (7 * 864e5)) : null;
    if (weeks == null) { score += 1; reasons.push('No logged contact yet'); }
    else if (weeks >= 5) { score += 1; reasons.push(`No logged contact for ${weeks} weeks`); }
    return { area, score, reasons, acc };
  });
  const need = rows.filter(r => r.score >= 2).sort((a, b) => b.score - a.score || a.area.areaCode.localeCompare(b.area.areaCode));
  const strength = rows.filter(r => r.acc >= 4).sort((a, b) => b.acc - a.acc)[0] || null;
  return { need, strength };
}

// Graeme's own logged activity by framework tag (saved tags, else rules).
function scFrameworkGrid(acts) {
  const rows = ['inclusion', 'ctt', 'leadership', 'achievement', 'participation', 'skills', 'safeguarding'];
  const cols = ['assess', 'plan', 'do', 'review'];
  const codesOf = acts.map(a => ({ a, codes: typeof ftCodesFor === 'function' ? ftCodesFor(a, []) : [] }));
  const grid = rows.map(r => ({
    id: r, label: FT_FRAMEWORKS.ofsted.tags[r].label,
    total: codesOf.filter(x => x.codes.includes('ofsted:' + r)).length,
    cells: cols.map(c => codesOf.filter(x => x.codes.includes('ofsted:' + r) && x.codes.includes('eie:' + c)).length),
  }));
  const pyramid = ['foundations', 'inclusion', 'innovation'].map(t => ({ label: FT_FRAMEWORKS.pyramid.tags[t].label, n: codesOf.filter(x => x.codes.includes('pyramid:' + t)).length }));
  return { grid, cols, pyramid, codesOf };
}

// ── Page ─────────────────────────────────────────────────────
function initShowcase() {
  if (_scView() === 'mywork') { _scRenderMyWork(); return; }
  _scRender();
}

function _scToggleHTML(view) {
  return `<div role="group" aria-label="Home view" style="display:inline-flex;background:var(--color-light);border:1px solid var(--color-border);border-radius:10px;padding:4px;gap:4px;">
    <button type="button" class="btn btn--sm sc-view" data-view="showcase" aria-pressed="${view === 'showcase'}" style="${view === 'showcase' ? 'background:var(--color-navy);color:var(--color-white);' : 'background:transparent;color:var(--color-navy);'}border:0;min-height:40px;">Showcase</button>
    <button type="button" class="btn btn--sm sc-view" data-view="mywork" aria-pressed="${view === 'mywork'}" style="${view === 'mywork' ? 'background:var(--color-navy);color:var(--color-white);' : 'background:transparent;color:var(--color-navy);'}border:0;min-height:40px;">My work</button>
  </div>`;
}
function _scWireToggle(root) {
  root.querySelectorAll('.sc-view').forEach(b => b.addEventListener('click', () => {
    _scSetView(b.dataset.view);
    if (b.dataset.view === 'mywork') _scRenderMyWork(); else _scRender();
    const t = document.querySelector(`.sc-view[data-view="${b.dataset.view}"]`); if (t) t.focus();
  }));
}

function _scRenderMyWork() {
  if (typeof initHomepage === 'function') initHomepage();
  const main = document.getElementById('main-content');
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:var(--space-lg);';
  const toReview = scLinesToReview().length;
  bar.innerHTML = `<h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin:0;">My work</h1>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">${toReview ? `<button type="button" id="sc-mw-review" class="btn btn--sm" style="background:var(--color-amber-lt);color:#7A4B00;border:1px solid var(--color-amber);min-height:40px;">${toReview} Showcase line${toReview === 1 ? '' : 's'} to review</button>` : ''}${_scToggleHTML('mywork')}</div>`;
  const banner = document.getElementById('banner-container');
  if (banner && banner.parentNode === main) banner.after(bar); else main.prepend(bar);
  _scWireToggle(bar);
  bar.querySelector('#sc-mw-review')?.addEventListener('click', () => { _scSetView('showcase'); _scEditLines = true; _scRender(); document.getElementById('sc-edit-lines')?.focus(); });
  _scKeepTabs();
}

const _scCard = 'background:var(--color-white);border:1px solid var(--color-border);border-radius:12px;padding:20px;box-sizing:border-box;min-width:0;';
const _scH2 = 'margin:0 0 4px;font-size:var(--text-xl);font-weight:var(--font-bold);color:var(--color-navy);';
const _scSub = 'margin:0 0 16px;font-size:var(--text-sm);color:var(--color-slate);';
function _scChip(t) { return `<span style="display:inline-block;font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:var(--color-teal-lt);color:#0F5F58;border:1px solid var(--color-teal);margin:2px 4px 2px 0;">${_scEsc(t)}</span>`; }
function _scChange(now, prev) {
  if (prev == null) return '';
  if (now === prev) return `<span style="color:var(--color-slate);">Same as ${'last period'}</span>`;
  const up = now > prev;
  return `<span style="color:${up ? 'var(--color-green)' : 'var(--color-amber)'};">${up ? 'Up' : 'Down'} ${Math.abs(now - prev)} on last period</span>`;
}

function _scRender() {
  const main = document.getElementById('main-content');
  const p = scPeriod(_scPeriod);
  const nums = scNumbers(p);
  const conf = _scConfidence();
  const work = scAreasToWorkWith(conf);
  const fw = typeof FT_FRAMEWORKS !== 'undefined' ? scFrameworkGrid(nums.now.acts) : null;
  const focuses = _scFocuses().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const areaTotal = _scAreas().length;
  let plans = null;
  try { plans = typeof daiPlanHeadStats === 'function' && typeof _daiStore === 'function' ? daiPlanHeadStats() : null; } catch (e) { plans = null; }
  if (plans && !plans.headsTotal) plans = null;

  // Chain of change
  const lwNow = nums.now.acts.filter(a => a.activityType === 'learning-walk');
  const lwAccess = lwNow.filter(a => (a.lraThemeIds || []).concat(a.hyperThemes || []).some(t => ['AT', 'ARD', 'LED', 'AR'].includes(t))).length;
  const accScores = _scAreas().map(a => a.ragDimensions && a.ragDimensions.accessibilityInclusion && a.ragDimensions.accessibilityInclusion.score).filter(Boolean);
  const accAvg = accScores.length ? accScores.reduce((s, x) => s + x, 0) / accScores.length : null;

  const lines = focuses.filter(f => f.showcaseLine && f.showcaseLine.text);
  const toReview = scLinesToReview();
  const reviewIds = new Set(toReview.map(f => f.focusId));
  const stat = (n, label, sub, report) => `<button type="button" class="sc-report" data-report="${report}" style="${_scCard}text-align:left;cursor:pointer;font:inherit;" aria-label="${_scEsc(label)}: open the report">
      <span style="display:block;font-size:34px;font-weight:700;color:var(--color-navy);line-height:1.1;">${n}</span>
      <span style="display:block;font-size:var(--text-sm);font-weight:700;color:var(--color-slate);margin-top:2px;">${_scEsc(label)}</span>
      <span style="display:block;font-size:13px;margin-top:4px;">${sub}</span></button>`;
  const ctx = _scStore().context;
  const ctxBlock = (id, label) => {
    const c = ctx[id];
    if (_scEditingCtx === id) return `<div style="margin-top:8px;"><label for="sc-ctx-${id}" style="display:block;font-size:13px;font-weight:700;color:var(--color-navy);">What this shows (${_scEsc(label)})</label>
      <textarea id="sc-ctx-${id}" class="form-textarea" rows="3" style="width:100%;font-size:var(--text-sm);">${_scEsc(c ? c.text : '')}</textarea>
      <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap;"><button type="button" class="btn btn--primary btn--sm sc-ctx-save" data-ctx="${id}">Save</button><button type="button" class="btn btn--ghost btn--sm sc-ctx-cancel">Cancel</button></div></div>`;
    return `${c && c.text ? `<p style="margin:8px 0 0;font-size:var(--text-sm);color:var(--color-navy);background:var(--color-white);border-radius:6px;padding:8px;">${_scEsc(c.text)}<br><span style="font-size:12px;color:var(--color-slate);">Your context, ${_scEsc(c.period || '')}</span></p>` : ''}
      <button type="button" class="btn btn--ghost btn--sm sc-ctx-edit" data-ctx="${id}" style="margin-top:6px;min-height:36px;">${c && c.text ? 'Edit context' : 'Add context'}<span class="sr-only"> for ${_scEsc(label)}</span></button>`;
  };
  const linkBtn = 'background:none;border:0;padding:0 2px;min-height:44px;font:inherit;font-size:var(--text-sm);font-weight:700;color:#0F5F58;text-decoration:underline;text-underline-offset:3px;cursor:pointer;';
  const link = (n, ok, title, body, tag, id, evidence, metric) => `<li class="sc-chain__step" style="border-radius:12px;padding:16px;background:${ok ? 'var(--color-white)' : 'var(--color-amber-lt)'};border:1px solid ${ok ? 'var(--color-border)' : 'var(--color-amber)'};border-top:6px solid ${ok ? 'var(--color-teal)' : 'var(--color-amber)'};display:flex;flex-direction:column;">
      <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.04em;color:${ok ? '#0F5F58' : '#92400E'};">STEP ${n}: ${_scEsc(tag)}</p>
      <p style="margin:8px 0 0;font-size:30px;line-height:1.1;font-weight:700;color:${ok ? 'var(--color-navy)' : '#92400E'};">${metric || (ok ? '' : 'Gap')}</p>
      <p style="margin:6px 0 0;font-size:var(--text-base);font-weight:700;color:var(--color-navy);">${_scEsc(title)}</p>
      <p style="margin:4px 0 0;font-size:var(--text-sm);color:var(--color-slate);flex:1;">${body}</p>
      ${ctx[id] && ctx[id].text && _scEditingCtx !== id ? `<p style="margin:10px 0 0;font-size:var(--text-sm);font-style:italic;color:var(--color-navy);border-left:3px solid var(--color-teal);padding-left:8px;">${_scEsc(ctx[id].text)}</p>` : ''}
      ${_scEditingCtx === id ? ctxBlock(id, title) : `<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;border-top:1px solid var(--color-border);">
        ${evidence ? `<button type="button" class="sc-ev" data-ev="${id}" style="${linkBtn}">Evidence<span class="sr-only"> for ${_scEsc(title)}</span></button>` : ''}
        <button type="button" class="sc-ctx-edit" data-ctx="${id}" style="${linkBtn}">${ctx[id] && ctx[id].text ? 'Edit context' : 'Add context'}<span class="sr-only"> for ${_scEsc(title)}</span></button></div>`}
    </li>`;

  const focusCard = f => {
    const ms = f.milestones || [];
    const done = ms.filter(m => m.state === 'complete').length;
    const pct = ms.length ? Math.round(done / ms.length * 100) : 0;
    const linked = typeof getLinkedActivities === 'function' ? getLinkedActivities(ACTIVITY_LINK_TYPES.FOCUS, f.focusId).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))) : [];
    const next = ms.filter(m => m.state !== 'complete' && m.state !== 'dropped').sort((a, b) => String(a.dueDate || '9').localeCompare(String(b.dueDate || '9')))[0];
    return `<article style="${_scCard}">
      <h3 style="margin:0;font-size:var(--text-lg);color:var(--color-navy);"><button type="button" class="sc-focus" data-focus="${_scEsc(f.focusId)}" style="all:unset;cursor:pointer;text-decoration:underline;text-underline-offset:3px;">${_scEsc(f.title)}</button></h3>
      ${f.what ? `<p style="margin:6px 0;font-size:var(--text-sm);">${_scEsc(String(f.what).split(/(?<=\.)\s/)[0])}</p>` : ''}
      <div role="progressbar" aria-label="Milestones complete" aria-valuemin="0" aria-valuemax="${ms.length}" aria-valuenow="${done}" style="height:10px;background:var(--color-border);border-radius:6px;"><div style="width:${pct}%;height:10px;background:var(--color-teal);border-radius:6px;"></div></div>
      <p style="margin:6px 0 10px;font-size:13px;">${ms.length ? `${done} of ${ms.length} milestones complete` : 'No milestones set'}, ${linked.length} linked record${linked.length === 1 ? '' : 's'}</p>
      ${linked[0] ? `<p style="margin:0 0 6px;font-size:var(--text-sm);"><strong>Latest:</strong> ${_scEsc(String(linked[0].summary || '').split(':')[0].slice(0, 110))}, ${_scEsc(_scDate(linked[0].date))}</p>` : ''}
      ${next ? `<p style="margin:0 0 10px;font-size:var(--text-sm);"><strong>Next:</strong> ${_scEsc(next.title)}${next.dueDate ? ', by ' + _scEsc(_scDate(next.dueDate)) : ''}</p>` : ''}
      ${(f.frameworkTags || []).map(c => _scChip(typeof ftLabel === 'function' ? ftLabel(c).replace(/^[^:]+: /, '') : c)).join('')}
    </article>`;
  };

  // Bars on a fixed 0 to 5 scale; values above, labels in their own row
  // below, so a long label never lifts a bar.
  const chart = pts => {
    const H = 180;
    return `<div role="group" aria-label="Confidence chart. Select a bar for the people behind it.">
      <div style="display:flex;gap:8px;">
        <div aria-hidden="true" style="display:flex;flex-direction:column;justify-content:space-between;height:${H + 22}px;box-sizing:border-box;font-size:12px;color:var(--color-slate);text-align:right;padding-top:22px;">${[5, 4, 3, 2, 1, 0].map(t => `<span style="line-height:0;">${t}</span>`).join('')}</div>
        <div style="flex:1;">
          <div style="display:flex;gap:14px;align-items:flex-end;height:${H + 22}px;border-bottom:2px solid var(--color-slate);background:repeating-linear-gradient(to top, transparent 0, transparent ${H / 5 - 1}px, var(--color-border) ${H / 5 - 1}px, var(--color-border) ${H / 5}px);">
            ${pts.map(x => `<button type="button" ${x.key && !x.pending ? `class="sc-bar" data-bar="${x.key}"` : 'disabled'} aria-label="${_scEsc(x.label)}: ${x.pending ? 'awaiting the form' : x.v != null ? _scFmt(x.v) + ' of 5 from ' + x.n + ' people. Open the people' : 'no data'}" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0;background:none;border:0;padding:0;font:inherit;cursor:${x.key && !x.pending ? 'pointer' : 'default'};">
              <span style="font-size:var(--text-sm);font-weight:700;color:var(--color-navy);margin-bottom:4px;">${x.pending ? 'Due' : x.v != null ? _scFmt(x.v) : 'None'}</span>
              <span style="display:block;width:100%;height:${x.pending ? H : Math.max(Math.round((x.v || 0) / 5 * H), 2)}px;${x.pending ? 'border:2px dashed var(--color-teal);box-sizing:border-box;' : x.muted ? 'background:var(--color-muted);' : 'background:var(--color-teal);'}border-radius:6px 6px 0 0;"></span></button>`).join('')}
          </div>
          <div style="display:flex;gap:14px;margin-top:6px;">${pts.map(x => `<span style="flex:1;font-size:12px;text-align:center;color:var(--color-slate);min-width:0;">${_scEsc(x.label)}${x.n ? `<br>${x.n} ${x.n === 1 ? 'person' : 'people'}` : ''}</span>`).join('')}</div>
        </div>
      </div></div>`;
  };

  const cs = _scFocuses().find(f => /case stud/i.test(f.title || ''));
  const csLinked = cs && typeof getLinkedActivities === 'function' ? getLinkedActivities(ACTIVITY_LINK_TYPES.FOCUS, cs.focusId) : [];
  const dsScored = _scAreas().filter(a => a.ragDimensions && a.ragDimensions.digitalSkillsAssessment && a.ragDimensions.digitalSkillsAssessment.score).length;
  const dsMapped = _scAreas().filter(a => (a.industrySkills || []).some(s => s.selected)).length;

  const cellBg = (n, max) => !n ? 'background:var(--color-light);border:1px dashed var(--color-amber);color:#92400E;' :
    (n / max > 0.6 ? 'background:var(--color-teal);color:var(--color-white);' : n / max > 0.25 ? 'background:#99D5CC;color:#0B3B36;' : 'background:#CCEAE5;color:#0B3B36;');
  const maxCell = fw ? Math.max(1, ...fw.grid.flatMap(r => r.cells)) : 1;

  main.innerHTML = `
    <div id="banner-container" aria-live="polite"></div>
    <div style="display:flex;flex-direction:column;gap:24px;max-width:1280px;">
    <header style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;background:var(--color-navy);color:var(--color-nav-text);border-radius:12px;padding:16px 20px;">
      <div><p style="margin:0;font-size:13px;color:#CBD5E1;">Digital Pedagogy Coach, Quality Team</p>
        <h1 style="margin:2px 0 0;font-size:28px;color:var(--color-white);">Showcase: ${_scEsc(p.name)}</h1>
        <p style="margin:2px 0 0;font-size:13px;color:#CBD5E1;">${_scEsc(_scDate(p.from))} to ${_scEsc(_scDate(p.to))}</p></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
        <div style="background:var(--color-white);border-radius:12px;">${_scToggleHTML('showcase')}</div>
        <label for="sc-period" style="font-size:var(--text-sm);color:var(--color-white);">Period</label>
        <select id="sc-period" class="form-select" style="min-height:44px;width:auto;">
          <option value="term"${_scPeriod === 'term' ? ' selected' : ''}>This term</option>
          <option value="last"${_scPeriod === 'last' ? ' selected' : ''}>Last term</option>
          <option value="year"${_scPeriod === 'year' ? ' selected' : ''}>This year</option>
        </select>
        <button type="button" id="sc-pack" class="btn btn--primary" style="min-height:44px;">Download impact pack</button>
      </div>
    </header>

    <section aria-labelledby="sc-hl" style="${_scCard}">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;">
        <div><h2 id="sc-hl" style="${_scH2}">What has changed</h2>
        <p style="${_scSub}">Areas, staff and managers now do X, and as a result Y. One line per focus, shown once you approve it.</p></div>
        <button type="button" id="sc-edit-lines" class="btn btn--sm" aria-expanded="${_scEditLines}" style="${toReview.length && !_scEditLines ? 'background:var(--color-amber-lt);color:#7A4B00;border:1px solid var(--color-amber);' : ''}min-height:44px;">${_scEditLines ? 'Done' : toReview.length ? `Write or approve lines: ${toReview.length} to review` : 'Write or approve lines'}</button>
      </div>
      ${_scEditLines ? `<div style="display:flex;flex-direction:column;gap:12px;">${focuses.map(f => `
        <div><label for="sc-line-${_scEsc(f.focusId)}" style="display:block;font-weight:700;color:var(--color-navy);font-size:var(--text-sm);">${_scEsc(f.title)}${reviewIds.has(f.focusId) ? ` <span style="font-weight:700;font-size:12px;background:var(--color-amber-lt);color:#7A4B00;border:1px solid var(--color-amber);border-radius:999px;padding:1px 8px;">${f.showcaseLine ? 'New evidence since you approved this' : 'No line yet'}</span>` : ''}</label>
        <textarea id="sc-line-${_scEsc(f.focusId)}" class="form-textarea" rows="2" style="width:100%;">${_scEsc((f.showcaseLine && f.showcaseLine.text) || String(f.impact || '').split(/(?<=\.)\s/)[0] || '')}</textarea>
        <div style="display:flex;gap:8px;margin-top:4px;"><button type="button" class="btn btn--primary btn--sm sc-line-save" data-focus="${_scEsc(f.focusId)}">Approve line</button>
        ${f.showcaseLine ? `<button type="button" class="btn btn--ghost btn--sm sc-line-clear" data-focus="${_scEsc(f.focusId)}">Remove from Showcase</button>` : ''}</div></div>`).join('') || '<p>No active focuses.</p>'}</div>`
      : lines.length ? `<ul style="margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;">${lines.map(f => `
        <li style="background:var(--color-light);border:1px solid var(--color-border);border-radius:10px;padding:14px;font-size:var(--text-base);line-height:1.5;">${_scEsc(f.showcaseLine.text)}<br><span style="font-size:13px;color:var(--color-slate);">${_scEsc(f.title)}</span> ${(f.frameworkTags || []).slice(0, 2).map(c => _scChip(ftLabel(c).replace(/^[^:]+: /, ''))).join('')}</li>`).join('')}</ul>`
      : '<p style="font-size:var(--text-sm);">No lines approved yet. Use "Write or approve lines" to add one for each focus.</p>'}
    </section>

    <section aria-labelledby="sc-nums">
      <h2 id="sc-nums" style="${_scH2}">${_scEsc(p.name)} in numbers</h2>
      <p style="${_scSub}">From logged activity. Change is against ${_scEsc(p.prev ? p.prev.name : 'the period before')}. Select a figure for the report behind it.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">
        ${stat(nums.now.trained, 'People trained', `${nums.now.sessions} session${nums.now.sessions === 1 ? '' : 's'}${nums.now.noCount ? `, <span style="color:#92400E;font-weight:700;">${nums.now.noCount} without a number</span>` : ''}. ${_scChange(nums.now.trained, nums.prev && nums.prev.trained)}`, 'training')}
        ${stat(nums.now.coaching, 'Coaching conversations', _scChange(nums.now.coaching, nums.prev && nums.prev.coaching), 'coaching')}
        ${stat(nums.now.walks, 'Learning walks', _scChange(nums.now.walks, nums.prev && nums.prev.walks), 'walks')}
        ${stat(nums.now.resources, 'Resources created', _scChange(nums.now.resources, nums.prev && nums.prev.resources), 'resources')}
        ${stat(`${nums.now.areas}<span style="font-size:18px;color:var(--color-slate);"> of ${areaTotal}</span>`, 'Areas reached', _scChange(nums.now.areas, nums.prev && nums.prev.areas), 'areasreached')}
      </div>
    </section>
    ${plans ? `<section aria-labelledby="sc-plans">
      <h2 id="sc-plans" style="${_scH2}">DA&amp;I Area Action Plans</h2>
      <p style="${_scSub}">A plan completed by a Head, or by anyone on their behalf, counts for every area they lead. Select a figure for the report behind it.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
        ${stat(`${plans.headsDone}<span style="font-size:18px;color:var(--color-slate);"> of ${plans.headsTotal}</span>`, 'Heads who have completed a plan', `${plans.headsTotal - plans.headsDone} still to complete.`, 'planheads')}
        ${stat(`${plans.codesDone}<span style="font-size:18px;color:var(--color-slate);"> of ${plans.codesTotal}</span>`, 'Areas covered by a plan', `Through their Head's plan. ${plans.codesTotal - plans.codesDone} not covered yet.`, 'planareas')}
      </div>
    </section>` : ''}

    <section aria-labelledby="sc-chain" style="${_scCard}">
      <h2 id="sc-chain" style="${_scH2}">The chain of change</h2>
      <p style="${_scSub}">From training to learner outcomes, left to right. A step with no data yet shows as a gap, with the ask that closes it. Add your own context to say what a figure means.</p>
      <ol class="sc-chain" style="margin:0;padding:0;list-style:none;">
        ${link(1, nums.now.trained > 0 || !!(conf && conf.before.avg != null), 'people trained', conf && conf.before.avg != null ? `Confidence ${_scFmt(conf.before.avg)} before the day${conf.after.avg != null ? `, ${_scFmt(conf.after.avg)} after` : ''}, out of 5.` : 'Confidence not imported yet.', 'REACH', 'reach', true, String(nums.now.trained))}
        ${link(2, lwNow.length > 0, 'learning walks saw accessible practice or tools', lwNow.length ? `Out of ${lwNow.length} learning walk${lwNow.length === 1 ? '' : 's'} this period.` : 'No learning walks logged this period.', 'PRACTICE', 'practice', lwNow.length > 0, lwNow.length ? `${lwAccess}<span style="font-size:18px;color:var(--color-slate);"> of ${lwNow.length}</span>` : '0')}
        ${link(3, accAvg != null, 'accessible resources rating', accAvg != null ? `Average of the ${accScores.length} area${accScores.length === 1 ? '' : 's'} scored on the RAG Matrix "Accessibility &amp; Inclusion" dimension.` : 'No areas scored yet.', 'RESOURCES', 'resources', accAvg != null, accAvg != null ? `${_scFmt(accAvg)}<span style="font-size:18px;color:var(--color-slate);"> of 5</span>` : '')}
        ${link(4, false, 'Learners using tools on their own', 'Ask: the SEND team records assistive technology on learner profiles.', 'LEARNERS', 'learners', false)}
        ${link(5, false, 'Attendance and achievement', 'Baseline: 2025/26 Equity in Education figures. Ask: an assistive technology flag from MIS.', 'OUTCOMES', 'outcomes', false)}
      </ol>
    </section>

    <section aria-labelledby="sc-foc">
      <h2 id="sc-foc" style="${_scH2}">Focus work</h2>
      <p style="${_scSub}">Your caseload. Select a title to open the focus.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;">${focuses.map(focusCard).join('') || '<p>No active focuses.</p>'}</div>
    </section>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:12px;align-items:start;">
      <section aria-labelledby="sc-conf" style="${_scCard}">
        <h2 id="sc-conf" style="${_scH2}">DA&amp;I confidence</h2>
        <p style="${_scSub}">Average self-rated confidence out of 5. Each point is a different group of people; the catch-up is the people who missed the day. Select a bar to see who.</p>
        ${conf ? chart([{ key: 'before', label: 'Before the day', v: conf.before.avg, n: conf.before.n }, { key: 'after', label: "After the day (How's it going)", v: conf.after.avg, n: conf.after.n },
            { key: 'catchup', label: 'Catch-up', v: conf.catchup.avg, n: conf.catchup.n, muted: true }, { label: 'End of Term 2', pending: true }])
          + (conf.same && conf.same.n ? `<p style="margin:12px 0 0;font-size:var(--text-sm);"><strong>Same people, before and after:</strong> ${conf.same.n} people, ${_scFmt(conf.same.before)} to ${_scFmt(conf.same.after)}.</p>` : '')
          + ctxBlock('confidence', 'DA&I confidence') : '<p>No DA&amp;I data imported yet.</p>'}
      </section>
      <section aria-labelledby="sc-who" style="${_scCard}">
        <h2 id="sc-who" style="${_scH2}">Areas to work with</h2>
        <p style="${_scSub}">Ranked by need, each with the reason. Shows that support goes where it is needed.</p>
        <ol style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;">
          ${work.need.slice(0, 6).map(r => `<li style="display:flex;gap:12px;align-items:flex-start;border:1px solid var(--color-border);border-radius:10px;padding:12px;">
            <button type="button" class="sc-area" data-area="${_scEsc(r.area.areaCode)}" style="font:inherit;font-size:13px;font-weight:700;background:var(--color-navy);color:var(--color-white);border:0;border-radius:999px;padding:4px 12px;min-height:32px;cursor:pointer;" aria-label="Open area ${_scEsc(r.area.areaCode)}">${_scEsc(r.area.areaCode)}</button>
            <span style="font-size:var(--text-sm);">${r.reasons.map(_scEsc).join('; ')}</span></li>`).join('') || '<li style="font-size:var(--text-sm);">No area stands out on the current data.</li>'}
          ${work.strength ? `<li style="display:flex;gap:12px;align-items:flex-start;border:1px solid var(--color-teal);border-radius:10px;padding:12px;background:var(--color-teal-lt);">
            <button type="button" class="sc-area" data-area="${_scEsc(work.strength.area.areaCode)}" style="font:inherit;font-size:13px;font-weight:700;background:var(--color-white);color:#0F5F58;border:1px solid var(--color-teal);border-radius:999px;padding:4px 12px;min-height:32px;cursor:pointer;" aria-label="Open area ${_scEsc(work.strength.area.areaCode)}">${_scEsc(work.strength.area.areaCode)}</button>
            <span style="font-size:var(--text-sm);">Strength to share: accessibility and inclusion ${work.strength.acc} of 5</span></li>` : ''}
        </ol>
      </section>
    </div>

    ${fw ? `<section aria-labelledby="sc-fw" style="${_scCard}">
      <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-start;">
        <div><h2 id="sc-fw" style="${_scH2}">My work by framework</h2>
        <p style="${_scSub}">Only your logged activity this period (${nums.now.acts.length} record${nums.now.acts.length === 1 ? '' : 's'}), by Ofsted evaluation area and Equity in Education step. Select any number to see its records. Gaps show where your work has not reached yet.</p></div>
        <button type="button" id="sc-fw-dl" class="btn btn--ghost btn--sm" style="min-height:44px;">Download for college intel</button>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;min-width:640px;border-collapse:separate;border-spacing:4px;font-size:var(--text-sm);">
        <caption class="sr-only">Your records by Ofsted evaluation area and Equity in Education step</caption>
        <thead><tr><th scope="col" style="text-align:left;color:var(--color-slate);">Ofsted area</th>${fw.cols.map(c => `<th scope="col" style="color:var(--color-slate);">${_scEsc(FT_FRAMEWORKS.eie.tags[c].label)}</th>`).join('')}<th scope="col" style="color:var(--color-slate);">All</th></tr></thead>
        <tbody>${fw.grid.map(r => `<tr><th scope="row" style="text-align:left;color:var(--color-navy);">${_scEsc(r.label)}</th>${r.cells.map((n, ci) => `<td style="padding:0;"><button type="button" class="sc-cell" data-row="${r.id}" data-col="${fw.cols[ci]}" style="${cellBg(n, maxCell)}width:100%;min-height:44px;text-align:center;border-radius:6px;font:inherit;font-weight:700;cursor:pointer;${n ? 'border:0;' : ''}" aria-label="${_scEsc(r.label)}, ${_scEsc(FT_FRAMEWORKS.eie.tags[fw.cols[ci]].label)}: ${n ? n + ' records. Open them' : 'no records yet'}">${n || 'Gap'}</button></td>`).join('')}<td style="padding:0;"><button type="button" class="sc-cell" data-row="${r.id}" data-col="" style="width:100%;min-height:44px;background:none;border:0;font:inherit;font-weight:700;color:var(--color-navy);cursor:pointer;text-decoration:underline;" aria-label="${_scEsc(r.label)}, all: ${r.total} records. Open them">${r.total}</button></td></tr>`).join('')}</tbody>
      </table></div>
      <p style="margin:10px 0 0;font-size:var(--text-sm);">Digital Learning Pyramid: ${fw.pyramid.map(x => `${_scEsc(x.label)} ${x.n}`).join(', ')} records.</p>
    </section>` : ''}

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:12px;align-items:start;">
      <section aria-labelledby="sc-ds" style="${_scCard}">
        <h2 id="sc-ds" style="${_scH2}">Learner digital skills</h2>
        <p style="${_scSub}">Is each area measuring how its learners' digital skills grow? Ofsted's Achievement area expects learners to develop the digital skills they need to study, and the college says its curriculum seeks improvement in English, maths and digital skills. The college holds no learner baseline yet.</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <button type="button" class="sc-report" data-report="dsscored" style="${_scCard}text-align:left;cursor:pointer;font:inherit;padding:14px;"><span style="display:block;font-size:32px;font-weight:700;color:var(--color-navy);">${dsScored}<span style="font-size:16px;color:var(--color-slate);"> of ${areaTotal}</span></span><span style="font-size:var(--text-sm);">areas rated on the RAG "Digital Skills Assessment" dimension</span></button>
          <button type="button" class="sc-report" data-report="dsmapped" style="${_scCard}text-align:left;cursor:pointer;font:inherit;padding:14px;"><span style="display:block;font-size:32px;font-weight:700;color:var(--color-navy);">${dsMapped}<span style="font-size:16px;color:var(--color-slate);"> of ${areaTotal}</span></span><span style="font-size:var(--text-sm);">areas with their industry digital skills mapped</span></button>
        </div>
        ${(() => { const ds = _scFocuses().find(f => /digital skills/i.test(f.title || '')); return ds ? `<button type="button" class="btn btn--ghost btn--sm sc-focus" data-focus="${_scEsc(ds.focusId)}" style="margin-top:12px;">Open the Learner Digital Skills focus</button>` : ''; })()}
      </section>
      <section aria-labelledby="sc-cs" style="${_scCard}">
        <h2 id="sc-cs" style="${_scH2}">Case studies</h2>
        <p style="${_scSub}">Short learner and staff journeys, initials only, permission recorded.</p>
        ${cs ? `<p style="margin:0 0 8px;font-size:var(--text-sm);">${(cs.milestones || []).filter(m => m.state === 'complete').length} of ${(cs.milestones || []).length} milestones complete, ${csLinked.length} linked record${csLinked.length === 1 ? '' : 's'}.</p>
          <ul style="margin:0;padding-left:20px;font-size:var(--text-sm);">${csLinked.slice(0, 4).map(a => `<li>${_scEsc(String(a.summary || '').split(':')[0].slice(0, 120))}</li>`).join('') || '<li>None written yet. The template is in the assistive technology report.</li>'}</ul>
          <button type="button" class="btn btn--ghost btn--sm sc-focus" data-focus="${_scEsc(cs.focusId)}" style="margin-top:10px;">Open Case Studies</button>`
          : '<p style="font-size:var(--text-sm);">No Case Studies focus yet. Save the From Claude note that creates it.</p>'}
      </section>
    </div>

    <p style="font-size:13px;color:var(--color-slate);margin:0 0 16px;">Every figure comes from logged DPC Hub records. Colleagues by initials only; no learner data. Framework tags: Ofsted further education and skills toolkit (September 2026), Equity in Education, Digital Learning Pyramid.</p>
    </div>`;

  _scWireToggle(main);
  document.getElementById('sc-period').addEventListener('change', e => { _scPeriod = e.target.value; _scRender(); document.getElementById('sc-period').focus(); });
  document.getElementById('sc-edit-lines').addEventListener('click', () => { _scEditLines = !_scEditLines; _scRender(); document.getElementById('sc-edit-lines').focus(); });
  main.querySelectorAll('.sc-line-save').forEach(b => b.addEventListener('click', () => {
    const f = _scFocuses().find(x => x.focusId === b.dataset.focus); if (!f) return;
    const text = (document.getElementById('sc-line-' + f.focusId).value || '').trim();
    f.showcaseLine = text ? { text, approvedAt: typeof nowISO === 'function' ? nowISO() : new Date().toISOString() } : null;
    if (typeof saveCurrentFocus === 'function') saveCurrentFocus(f);
    if (typeof UI !== 'undefined' && UI.showToast) UI.showToast('success', text ? 'Line approved for the Showcase.' : 'Line removed.');
  }));
  main.querySelectorAll('.sc-line-clear').forEach(b => b.addEventListener('click', () => {
    const f = _scFocuses().find(x => x.focusId === b.dataset.focus); if (!f) return;
    f.showcaseLine = null; if (typeof saveCurrentFocus === 'function') saveCurrentFocus(f); _scRender();
  }));
  main.querySelectorAll('.sc-report').forEach(b => b.addEventListener('click', () => _scReport(b.dataset.report, p, nums)));
  main.querySelectorAll('.sc-bar').forEach(b => b.addEventListener('click', () => _scConfidencePeople(b.dataset.bar)));
  main.querySelectorAll('.sc-focus').forEach(b => b.addEventListener('click', () => { navigateTo('currentfocus'); if (typeof _openCFDetail === 'function') _openCFDetail(b.dataset.focus); }));
  main.querySelectorAll('.sc-area').forEach(b => b.addEventListener('click', () => { if (typeof openAreaProfile === 'function') openAreaProfile(b.dataset.area); else navigateTo('areas'); }));
  main.querySelectorAll('.sc-ctx-edit').forEach(b => b.addEventListener('click', () => { _scEditingCtx = b.dataset.ctx; _scRender(); document.getElementById('sc-ctx-' + b.dataset.ctx)?.focus(); }));
  main.querySelectorAll('.sc-ctx-cancel').forEach(b => b.addEventListener('click', () => { const id = _scEditingCtx; _scEditingCtx = null; _scRender(); main.querySelector(`.sc-ctx-edit[data-ctx="${id}"]`)?.focus(); }));
  main.querySelectorAll('.sc-ctx-save').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.ctx, text = (document.getElementById('sc-ctx-' + id).value || '').trim();
    const st = _scStore();
    if (text) st.context[id] = { text, period: p.name, savedAt: typeof nowISO === 'function' ? nowISO() : new Date().toISOString() }; else delete st.context[id];
    _scSaveStore(); _scEditingCtx = null; _scRender();
    main.querySelector(`.sc-ctx-edit[data-ctx="${id}"]`)?.focus();
    if (typeof UI !== 'undefined' && UI.showToast) UI.showToast('success', text ? 'Context saved.' : 'Context removed.');
  }));
  main.querySelectorAll('.sc-ev').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.ev;
    if (id === 'reach') {
      const tr = nums.now.acts.filter(a => ['cpd-delivered', 'teach-meet'].includes(a.activityType));
      _scOpenEvidence('Training this period', 'Training sessions and Teach Meets logged this period, adding up the number attending each. Confidence comes from the DA&amp;I registration (before the day) and "How\'s it going" (after) forms imported on DA&amp;I progress.', tr.map(a => _scActRow(a, { Attended: a.attendees != null ? String(a.attendees) : 'Not recorded' })));
    } else if (id === 'practice') {
      _scOpenEvidence('Learning walks this period', 'Every learning walk logged this period. A walk counts as "seen" when its LRA themes include Assistive Technology, Accessible Resources, Accessible Resources (Digital) or Learning Environment (Digital nav).',
        lwNow.map(a => { const th = (a.lraThemeIds || []).concat(a.hyperThemes || []); const hit = th.filter(t => ['AT', 'ARD', 'LED', 'AR'].includes(t)); return _scActRow(a, { Seen: hit.length ? 'Yes: ' + hit.join(', ') : 'No', Themes: th.join(', ') }); }));
    } else if (id === 'resources') {
      _scOpenEvidence('Accessibility & Inclusion rating by area', 'Each area\'s current score on the RAG Matrix dimension "Accessibility &amp; Inclusion" (1 to 5), set on the area\'s RAG tab from health checks, learning walks and other evidence. The figure is the average across the areas that have a score.',
        _scAreas().filter(a => a.ragDimensions && a.ragDimensions.accessibilityInclusion && a.ragDimensions.accessibilityInclusion.score)
          .sort((a, b) => a.ragDimensions.accessibilityInclusion.score - b.ragDimensions.accessibilityInclusion.score)
          .map(a => ({ Area: a.areaCode, Name: a.areaName || '', Score: String(a.ragDimensions.accessibilityInclusion.score) + ' of 5', Rationale: String(a.ragDimensions.accessibilityInclusion.rationale || '').slice(0, 200) })));
    }
  }));
  main.querySelectorAll('.sc-cell').forEach(b => b.addEventListener('click', () => {
    const row = b.dataset.row, col = b.dataset.col;
    const recs = fw.codesOf.filter(x => x.codes.includes('ofsted:' + row) && (!col || x.codes.includes('eie:' + col)));
    const name = FT_FRAMEWORKS.ofsted.tags[row].label + (col ? ', ' + FT_FRAMEWORKS.eie.tags[col].label : '');
    _scOpenEvidence(name + ': your records', 'Your activity logged this period that carries ' + (col ? 'both tags' : 'this tag') + '. Saved tags come from Quick Capture or notes; older records are tagged by the Hub\'s rules from their summary, type and learning walk themes.',
      recs.map(x => _scActRow(x.a, { Tags: x.codes.map(c => ftLabel(c)).join('; '), Source: (x.a.frameworkTags && x.a.frameworkTags.length) ? 'Saved' : 'Hub rules' })));
  }));
  document.getElementById('sc-pack').addEventListener('click', () => _scDownloadPack(p, nums, conf, work, fw, focuses, lines));
  document.getElementById('sc-fw-dl')?.addEventListener('click', () => _scDownloadFramework(p, fw));
  _scKeepTabs();
}
function _scKeepTabs() {
  if (typeof _renderSectionTabs === 'function' && typeof _currentModule !== 'undefined' && _currentModule === 'home') _renderSectionTabs('home');
}

// ── Downloads ────────────────────────────────────────────────
function _scDownloadFramework(p, fw) {
  if (typeof buildXlsx !== 'function') return;
  const grid = [['Ofsted area'].concat(fw.cols.map(c => FT_FRAMEWORKS.eie.tags[c].label), ['All'])]
    .concat(fw.grid.map(r => [r.label].concat(r.cells, [r.total])));
  grid.push([]); fw.pyramid.forEach(x => grid.push(['Digital Learning Pyramid: ' + x.label, x.n]));
  const recs = [['Date', 'Area', 'Instrument', 'Framework tags', 'Tag source']].concat(fw.codesOf.map(x => [
    x.a.date || '', x.a.areaCode || 'Cross-college', typeof activityTypeLabel === 'function' ? activityTypeLabel(x.a.activityType) : x.a.activityType,
    x.codes.map(c => ftLabel(c)).join('; '), (x.a.frameworkTags && x.a.frameworkTags.length) ? 'Saved' : 'Hub rules']));
  const about = [['DPC work by framework'], ['Period', `${p.name} (${p.from} to ${p.to})`], ['Scope', 'Activity logged by the Digital Pedagogy Coach only. No names or learner data.'],
    ['Frameworks', 'Ofsted further education and skills toolkit (September 2026); Equity in Education; Digital Learning Pyramid']];
  downloadBytes(buildXlsx([{ name: 'By framework', rows: grid }, { name: 'Records', rows: recs }, { name: 'About', rows: about }]),
    safeFilename('DPC work by framework ' + p.name, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

function _scDownloadPack(p, nums, conf, work, fw, focuses, lines) {
  if (typeof buildDocx !== 'function') return;
  const b = [];
  b.push({ type: 'heading', level: 2, text: 'What has changed' });
  if (lines.length) b.push({ type: 'bullets', items: lines.map(f => f.showcaseLine.text + ' (' + f.title + ')') });
  else b.push({ type: 'para', text: 'No lines approved yet.' });
  b.push({ type: 'heading', level: 2, text: p.name + ' in numbers' });
  b.push({ type: 'table', caption: 'Activity this period', head: ['Measure', 'This period', p.prev ? p.prev.name : 'Previous'], rows: [
    ['People trained', String(nums.now.trained), nums.prev ? String(nums.prev.trained) : ''],
    ['Training sessions', String(nums.now.sessions), nums.prev ? String(nums.prev.sessions) : ''],
    ['Coaching conversations', String(nums.now.coaching), nums.prev ? String(nums.prev.coaching) : ''],
    ['Learning walks', String(nums.now.walks), nums.prev ? String(nums.prev.walks) : ''],
    ['Resources created', String(nums.now.resources), nums.prev ? String(nums.prev.resources) : ''],
    ['Areas reached', String(nums.now.areas), nums.prev ? String(nums.prev.areas) : '']] });
  const ctx = _scStore().context;
  const ctxRows = [['Reach', ctx.reach], ['Practice', ctx.practice], ['Resources', ctx.resources], ['Learners', ctx.learners], ['Outcomes', ctx.outcomes], ['DA&I confidence', ctx.confidence]].filter(x => x[1] && x[1].text);
  if (ctxRows.length) {
    b.push({ type: 'heading', level: 2, text: 'What the figures show' });
    b.push({ type: 'bullets', items: ctxRows.map(x => x[0] + ': ' + x[1].text) });
  }
  b.push({ type: 'heading', level: 2, text: 'Focus work' });
  b.push({ type: 'table', caption: 'Focuses', head: ['Focus', 'Milestones complete', 'Linked records'], rows: focuses.map(f => [f.title,
    `${(f.milestones || []).filter(m => m.state === 'complete').length} of ${(f.milestones || []).length}`,
    String(typeof getLinkedActivities === 'function' ? getLinkedActivities(ACTIVITY_LINK_TYPES.FOCUS, f.focusId).length : 0)]) });
  if (conf) {
    b.push({ type: 'heading', level: 2, text: 'DA&I confidence' });
    b.push({ type: 'table', caption: 'Average confidence out of 5', head: ['Point', 'Average', 'People'], rows: [
      ['Before the day', _scFmt(conf.before.avg), String(conf.before.n)], ["After the day (How's it going)", _scFmt(conf.after.avg), String(conf.after.n)],
      ['Catch-up (people who missed the day)', _scFmt(conf.catchup.avg), String(conf.catchup.n)], ['End of Term 2', 'Awaiting the form', '']] });
  }
  b.push({ type: 'heading', level: 2, text: 'Areas to work with' });
  b.push({ type: 'bullets', items: work.need.slice(0, 6).map(r => r.area.areaCode + ': ' + r.reasons.join('; ')).concat(work.strength ? ['Strength to share: ' + work.strength.area.areaCode + ', accessibility and inclusion ' + work.strength.acc + ' of 5'] : []) });
  if (fw) {
    b.push({ type: 'heading', level: 2, text: 'My work by framework' });
    b.push({ type: 'table', caption: 'Records by Ofsted area and Equity in Education step', head: ['Ofsted area'].concat(fw.cols.map(c => FT_FRAMEWORKS.eie.tags[c].label), ['All']),
      rows: fw.grid.map(r => [r.label].concat(r.cells.map(String), [String(r.total)])) });
  }
  const doc = buildDocx({ title: 'DPC impact pack: ' + p.name,
    subtitle: `Digital Pedagogy Coach, Quality Team. ${_scDate(p.from)} to ${_scDate(p.to)}. Produced ${_scDate(new Date().toISOString())}. Source: DPC Hub, ${nums.now.acts.length} logged records.`, blocks: b });
  downloadBytes(doc, safeFilename('DPC impact pack ' + p.name, 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

// ── Reports behind each figure (v1.2) ─────────────────────────
function _scInitials(name) { return String(name || '').trim().split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join('') || 'Unknown'; }
function _scFocusTitles(a) {
  const ids = (a.links || []).filter(l => l && l.type === 'focus').map(l => l.id).concat(a.linkedFocusId ? [a.linkedFocusId] : []);
  const all = (window.DPC_DATA.currentFocus && window.DPC_DATA.currentFocus.focuses) || [];
  return [...new Set(ids)].map(id => (all.find(f => f.focusId === id) || {}).title).filter(Boolean).join('; ');
}
function _scSplit(summary) {
  const s = String(summary || ''), i = s.indexOf(':');
  return i > 0 && i < 140 ? { title: s.slice(0, i).trim(), rest: s.slice(i + 1).trim() } : { title: s.slice(0, 120), rest: '' };
}
// Where a resource went, from its link and the library's share log.
function _scWhere(url, shares) {
  const out = [];
  const u = String(url || '');
  if (/sharepoint\.com/i.test(u)) out.push('SharePoint site');
  else if (/github\.io/i.test(u)) out.push('Public guide site');
  else if (/github\.com/i.test(u)) out.push('Working files (private)');
  else if (/teams\.microsoft|teams\.live/i.test(u)) out.push('Teams');
  else if (/copilot|microsoft\.com/i.test(u)) out.push('Microsoft 365');
  else if (u) out.push('Web link');
  (shares || []).forEach(sh => out.push(`Shared with ${(sh.staffIds || []).length} ${(sh.staffIds || []).length === 1 ? 'person' : 'people'}${sh.areaCode ? ' in ' + sh.areaCode : ''}`));
  return out.join('; ') || 'Not recorded';
}

function _scReport(kind, p, nums) {
  const acts = nums.now.acts;
  const period = `${p.name} (${_scDate(p.from)} to ${_scDate(p.to)})`;
  if (kind === 'training') {
    const tr = scTraining(p), missing = tr.filter(x => x.attendees == null).length;
    _scOpenEvidence('Training delivered: ' + p.name, 'Every CPD Delivered entry and every training session or Teach Meet logged through Quick Capture or notes in ' + period + ', adding up the people recorded at each. A session with no number counts as 0 until you add one on the CPD page.',
      tr.map(x => ({ Date: _scDate(x.date), Session: x.title, Area: x.area, 'People trained': x.attendees != null ? String(x.attendees) : 'Not recorded', 'Why and content': x.why.slice(0, 260), Focus: x.kind === 'activity' ? _scFocusTitles(x.rec) : '' })),
      { lead: `<strong>${nums.now.trained} people trained</strong> across ${tr.length} session${tr.length === 1 ? '' : 's'}.${missing ? ` <strong style="color:#92400E;">${missing} session${missing === 1 ? ' has' : 's have'} no number yet</strong>, so the true total is higher.` : ''}`,
        actions: [{ label: 'Open CPD delivered to add numbers or sessions', run: () => navigateTo('cpd') }] });
  } else if (kind === 'coaching') {
    const list = acts.filter(a => ['coaching', 'devobs'].includes(a.activityType)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const people = new Set(list.flatMap(a => a.personRefs || []));
    _scOpenEvidence('Coaching conversations: ' + p.name, 'Every activity logged as 1:1 coaching or instructional coaching in ' + period + ', from Quick Capture, meeting notes and the From Claude inbox. People are shown by initials, as recorded.',
      list.map(a => { const sp = _scSplit(a.summary); return { Date: _scDate(a.date), With: (a.personRefs || []).join(', ') || 'Not recorded', Area: a.areaCode || 'Cross-college', Headline: sp.title, 'What we discussed': sp.rest.slice(0, 260), Focus: _scFocusTitles(a) }; }),
      { lead: (() => { const ar = new Set(list.map(a => a.areaCode).filter(Boolean)).size; return `<strong>${list.length} coaching conversation${list.length === 1 ? '' : 's'}</strong>${people.size ? ` with ${people.size} ${people.size === 1 ? 'person' : 'people'} named` : ''}, across ${ar} area${ar === 1 ? '' : 's'}.`; })(),
        actions: [{ label: 'Open Meeting notes', run: () => navigateTo('meetingnotes') }] });
  } else if (kind === 'walks') {
    const list = acts.filter(a => a.activityType === 'learning-walk').sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const label = id => { try { return (LRA_THEME_INDEX[id] || {}).label || id; } catch (e) { return id; } };
    _scOpenEvidence('Learning walks: ' + p.name, 'Every learning walk logged in ' + period + ', with the LRA themes chosen on it.',
      list.map(a => { const sp = _scSplit(a.summary); return { Date: _scDate(a.date), Area: a.areaCode || '', Themes: (a.lraThemeIds || []).concat(a.hyperThemes || []).map(label).join(', '), Headline: sp.title, Notes: sp.rest.slice(0, 220) }; }),
      { lead: (() => { const ar = new Set(list.map(a => a.areaCode).filter(Boolean)).size; return `<strong>${list.length} learning walk${list.length === 1 ? '' : 's'}</strong> in ${ar} area${ar === 1 ? '' : 's'}.`; })(), actions: [{ label: 'Open Learning Walk', run: () => navigateTo('learningwalk') }] });
  } else if (kind === 'resources') {
    const all = scResources(p).map(r => ({ Date: _scDate(r.date), Resource: r.title, Category: r.category, 'Why it was made': String(r.why).slice(0, 260), 'Where it went': r.where, Focus: r.focus }));
    const sp = all.filter(r => /SharePoint/.test(r['Where it went'])).length;
    _scOpenEvidence('Resources created: ' + p.name, 'Every resource logged as created in ' + period + ', plus resources you added to the Resource Library as DPC-created in the same period (the same list as the figure on Home). Category is the Library category; "Why" is the note you logged with it; "Where it went" comes from its link and any shares recorded in the Library.',
      all, { filters: ['Category', 'Where it went'], lead: `<strong>${all.length} resource${all.length === 1 ? '' : 's'} created</strong>${sp ? `, ${sp} published on SharePoint` : ''}.`,
        actions: [{ label: 'Open the Resource Library for this term', run: () => { window._libPendingPeriod = _scPeriod; navigateTo('library'); } }] });
  } else if (kind === 'areasreached') {
    const by = {};
    acts.forEach(a => { if (!a.areaCode) return; const r = by[a.areaCode] = by[a.areaCode] || { n: 0, last: '', types: new Set() }; r.n++; if (a.date > r.last) r.last = a.date; r.types.add(typeof activityTypeLabel === 'function' ? activityTypeLabel(a.activityType) : a.activityType); });
    const rows = Object.keys(by).sort((a, b) => by[b].n - by[a].n).map(code => ({ Area: code, Name: (_scAreas().find(a => a.areaCode === code) || {}).areaName || '', Contacts: String(by[code].n), 'Last contact': _scDate(by[code].last), 'Kinds of work': [...by[code].types].join(', ') }));
    const missed = _scAreas().filter(a => !by[a.areaCode]).map(a => a.areaCode);
    _scOpenEvidence('Areas reached: ' + p.name, 'Areas with at least one logged activity in ' + period + '. Cross-college work without an area is not counted here.', rows,
      { lead: `<strong>${rows.length} of ${_scAreas().length} areas</strong> reached.${missed.length ? ` Not reached yet: ${_scEsc(missed.join(', '))}.` : ''}` });
  } else if (kind === 'planheads' || kind === 'planareas') {
    const st = typeof daiPlanHeadStats === 'function' ? daiPlanHeadStats() : null;
    if (!st) return;
    const ck = typeof daiPlanHeadChecks === 'function' ? daiPlanHeadChecks() : { clashes: [], twins: [] };
    const chk = ck.clashes.length + ck.twins.length;
    const by = pl => pl ? (typeof _dplInitials === 'function' ? _dplInitials(daiPlanCompletedBy(pl)) : '') || 'Not recorded' : '';
    const how = 'Heads come from the Heads list on the DA&I progress page (Area Action Plans tab), and for any area not on that list, from the area\'s Head of Area. A Head on the Heads list leads exactly the area and course codes listed for them. A plan completed by the Head, or by anyone on their behalf, counts for every area and course code they lead. People are shown by initials.';
    const open = [{ label: 'Open Area Action Plans', run: () => { try { _daiTab = 'plans'; } catch (e) { /* DA&I not loaded */ } navigateTo('dai'); } }];
    if (kind === 'planheads') {
      _scOpenEvidence('Heads who have completed an Area Action Plan', how,
        st.heads.map(h => ({ Head: h.initials, 'Areas and course codes': h.codes.join(', '), Areas: String(h.codes.length), 'Plan completed': h.done ? 'Yes' : 'No', 'Completed by': by(h.plans[0]), Date: h.plans[0] ? _scDate(h.plans[0].dateCompleted || h.plans[0].when) : '' })),
        { filters: ['Plan completed'], lead: `<strong>${st.headsDone} of ${st.headsTotal} Heads</strong> have completed a plan, covering ${st.codesDone} area${st.codesDone === 1 ? '' : 's'} and course codes.${chk ? ` <strong style="color:#92400E;">${chk} Head${chk === 1 ? '' : 's'} to check</strong> on the Area plans tab (a code on two Heads, or one person counted twice).` : ''}`, actions: open });
    } else {
      _scOpenEvidence('Areas covered by an Area Action Plan', how,
        st.codes.map(c => ({ Code: c.code, Area: c.name, Head: c.initials, Covered: c.done ? 'Yes' : 'No' })),
        { filters: ['Covered', 'Head'], lead: `<strong>${st.codesDone} of ${st.codesTotal} areas and course codes</strong> are covered by their Head's plan.`, actions: open });
    }
  } else if (kind === 'dsscored') {
    const rows = _scAreas().filter(a => a.ragDimensions && a.ragDimensions.digitalSkillsAssessment && a.ragDimensions.digitalSkillsAssessment.score)
      .map(a => ({ Area: a.areaCode, Name: a.areaName || '', Score: a.ragDimensions.digitalSkillsAssessment.score + ' of 5', Rationale: String(a.ragDimensions.digitalSkillsAssessment.rationale || '').slice(0, 220) }));
    _scOpenEvidence('Digital Skills Assessment ratings', 'The RAG Matrix dimension "Digital Skills Assessment and Tracking" rates how well an area assesses and tracks learners\' digital skills (Century completion, specialist skills mapped, progress monitored, learners able to see their level). 1 means nothing is in place; 5 means every learner has a baseline and progress is tracked.', rows,
      { lead: `<strong>${rows.length} of ${_scAreas().length} areas</strong> have a rating. The rest have not been rated yet.` });
  } else if (kind === 'dsmapped') {
    const rows = _scAreas().filter(a => (a.industrySkills || []).some(x => x.selected))
      .map(a => ({ Area: a.areaCode, Name: a.areaName || '', 'Skills mapped': (a.industrySkills || []).filter(x => x.selected).map(x => x.name).join(', ') }));
    _scOpenEvidence('Industry digital skills mapped', 'Areas that have chosen the industry-specific digital skills their learners need, on the area\'s Digital Skills tab (from the Digital Skills Framework).', rows,
      { lead: `<strong>${rows.length} of ${_scAreas().length} areas</strong> have mapped their industry digital skills.` });
  }
}

function _scConfidencePeople(key) {
  if (typeof _daiStore !== 'function') return;
  const staff = new Map(((window.DPC_DATA.staff && window.DPC_DATA.staff.staff) || []).map(x => [x.staffId, x]));
  const who = r => _scInitials(r.name || (staff.get(r.staffId) || {}).name);
  const latest = list => { const m = new Map(); list.forEach(r => { const k = r.staffId || r.email || r.key || r.formId; const c = m.get(k); if (!c || (r.when || '') > (c.when || '')) m.set(k, r); }); return [...m.values()]; };
  const regs = (_daiStore().responses || []).filter(r => r.source === 'registration');
  if (key === 'before' || key === 'catchup') {
    const list = latest(regs.filter(r => key === 'catchup' ? r.session === 'catch-up' : r.session !== 'catch-up')).filter(r => daiScore(r.overallRaw) != null)
      .sort((a, b) => daiScore(a.overallRaw) - daiScore(b.overallRaw));
    _scOpenEvidence(key === 'before' ? 'Confidence before the day' : 'Confidence at the catch-up', key === 'before'
      ? 'Each person\'s rating on the DA&amp;I Day registration form ("how confident are you"), on a 1 to 5 scale, imported on DA&amp;I progress. Their most recent response counts. Initials only.'
      : 'Each person\'s rating on the online catch-up check-in, for people who missed the 23 October day. Initials only.',
      list.map(r => ({ Person: who(r), Area: r.areaCode || r.areaRaw || '', Rating: daiScore(r.overallRaw) + ' of 5', Date: _scDate(r.when) })),
      { lead: `<strong>${list.length} ${list.length === 1 ? 'person' : 'people'}</strong>, lowest first.`, actions: [{ label: 'Open DA&I progress', run: () => navigateTo('dai') }] });
  } else if (key === 'after') {
    let d = null; try { d = _daiCompute(); } catch (e) { d = null; }
    const list = d ? d.all.filter(x => x.after != null).sort((a, b) => a.after - b.after) : [];
    _scOpenEvidence("Confidence after the day (How's it going)", 'Each person\'s average across the accessibility elements on the "How\'s it going" reflection form, 1 to 5. Where the same person also registered, their before rating is shown so you can see their own change. Initials only.',
      list.map(x => ({ Person: _scInitials(x.name), Area: x.areaCode || '', After: _scFmt(x.after) + ' of 5', Before: x.before != null ? x.before + ' of 5' : 'Not matched', Change: x.before != null ? (x.after - x.before > 0 ? '+' : '') + _scFmt(x.after - x.before) : '' })),
      { lead: `<strong>${list.length} ${list.length === 1 ? 'person' : 'people'}</strong>, lowest first.`, actions: [{ label: 'Open DA&I progress', run: () => navigateTo('dai') }] });
  }
}
