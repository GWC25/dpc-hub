/* ================================================================
   inspection.js · DPC Hub · v1.6 · 15/12/26 · Century: official college completion figure (QSR) used for the headline; optional scope list (student numbers, held in memory only) so levels are counted for the official cohort
   v1.1 · 11/12/26 · Hub evidence found, tagged and linked to each question; evidence pack for Claude
   v1.5 · 14/12/26 · health check total gives records, staff, areas and rounds separately
   v1.4 · 11/12/26 · drafts arrive through the encrypted Claude inbox (inbox/inspection/, same passphrase as From Claude); evidence pack kept up to date in OneDrive Claude/ for the desktop app
   v1.3.1 · 11/12/26 · clearer empty state with its own import button
   v1.3 · 11/12/26 · how it works strip; drafts picked up from the OneDrive "Inspection evidence" folder; Century digital skills baseline (totals only); fuller Word report
   v1.2 · 11/12/26 · evidence pack swaps known staff names for initials and reports how many
   v1.0.1 · 11/12/26 · field hint reworded (data check)
   Inspection evidence: answers to the Vice Principal's Digital Toolkit
   Evidence document (CTT, L&G, Inclusion, Achievement, P&D and the
   eight pieces of Specific Evidence). Due 13 January 2027.

   Sits under Home as a section page (Home | Inspection evidence).

   What is stored where
     - The questions: data/inspection-toolkit.json in this repository.
       It holds the VP's question wording only, no answers, no names.
     - The answers: data-inspection.json in the OneDrive folder, never
       in this repository. { answers: { "<questionId>": { status,
       answer, strengths[], weaknesses[], actions[], evidence[{ id,
       title, where, activityId? }], updatedAt } }, importedAt }
     - A first draft written with Claude arrives as a JSON file
       ("dpc-inspection-draft v1") that Graeme imports here. Import never
       overwrites an answer he has already edited; it only fills blanks
       and adds evidence lines that are not there yet.

   Hub records
     Each section (except Specific Evidence) lists the logged
     activities tagged with its Ofsted evaluation area (framework-tags.js,
     saved tags or Hub rules). Any record can be added to a question as
     an evidence line, so the answer points at something real.

   Linking Hub evidence (v1.1)
     Every record the Hub holds that could back an answer (activities,
     CPD delivered, Current Focus work, DPC-made Library resources, Head
     of Area action plans, and two totals: health checks and DA&I
     confidence) is scored against each question's rules in
     data/inspection-toolkit.json (activity types, words, record kinds,
     plus the Ofsted area tag). Plain rules, no AI, all in the browser.
     "Find and link Hub evidence" links every record scoring 3 or more
     (2 where a question has no word rules, such as staff numbers);
     the rest show as suggestions to link or mark not relevant. Stored
     as answers' sibling: links { "<questionId>": { linked: { "<key>":
     { why, score, at } }, dismissed: [key] } }. Records are looked up
     live by key, so a linked record always shows its current wording.

   Evidence pack for Claude
     A JSON download of each question's answer and its linked records
     (area codes, dates, record type, title and summary as logged, which
     the Hub keeps to initials). No emails, no staff list, no learner
     data. Graeme decides whether to attach it in a Claude chat.

   Century digital skills baseline (v1.3)
     The Digital Learning Team's Century "Digital Skills Smart Initial
     Assessment" markbook (.xlsx) is read in the browser and only totals
     are kept: learners set the assessment, completed, in progress, not
     started, suggested level and sub-level, and level by age band. No
     learner ID, student number or date of birth is stored. Saved as
     inspection.century and offered as Hub evidence.

   Drafts from the folder (v1.3)
     Claude's draft files can be saved into the OneDrive folder's
     "Inspection evidence" subfolder; the page offers any it has not
     imported yet, so there is no file picker to find.

   Two way, no downloads (v1.4)
     Claude to Hub: Claude keeps the plain draft in the private Files
     repository and publishes an encrypted copy to inbox/inspection/ in
     this repository (tools/publish-inspection.py in Files). This page
     unlocks it with the From Claude passphrase already saved in this
     browser and offers it to import. Nothing changes until Graeme
     presses Import.
     Hub to Claude: after every change the Hub writes the evidence pack
     to the OneDrive folder at Claude/inspection-evidence-pack.json,
     beside tasks-for-claude.json. Claude reads it when Graeme chats
     from the Claude desktop app with the folder linked.

   Reports
     Word: the whole document, one area, or the gap list. Downloaded, or
     saved to the OneDrive folder under "Inspection evidence".
   ================================================================ */

const INSP_FILE = 'data-inspection.json';
const INSP_STATUS = Object.freeze({
  strong:  { label: 'Strong',      bg: 'var(--color-green-lt)', bd: 'var(--color-green)', order: 3 },
  partial: { label: 'Partial',     bg: 'var(--color-amber-lt)', bd: 'var(--color-amber)', order: 2 },
  gap:     { label: 'Gap',         bg: 'var(--color-red-lt)',   bd: 'var(--color-red)',   order: 1 },
  '':      { label: 'Not started', bg: 'var(--color-light)',    bd: 'var(--color-border)', order: 0 },
});

let _insp = { toolkit: null, tab: null, editing: null, error: null };
const _inspTabKey = 'dpc-insp-tab-v1';

function _iEsc(s) { return s == null ? '' : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function _iId() { return 'ev' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function _iLines(s) { return String(s || '').split('\n').map(x => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean); }
function _iToday() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function _iDate(iso) { try { return new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return iso || ''; } }

// ── Store ─────────────────────────────────────────────────────
function inspStore() {
  if (!window.DPC_DATA.inspection) window.DPC_DATA.inspection = { answers: {} };
  if (!window.DPC_DATA.inspection.answers) window.DPC_DATA.inspection.answers = {};
  return window.DPC_DATA.inspection;
}
function inspAnswer(qid) {
  const a = inspStore().answers[qid] || {};
  return { status: a.status || '', answer: a.answer || '', strengths: a.strengths || [], weaknesses: a.weaknesses || [],
    actions: a.actions || [], evidence: a.evidence || [], updatedAt: a.updatedAt || null };
}
function _inspSave(qid, rec) {
  inspStore().answers[qid] = Object.assign({}, rec, { updatedAt: new Date().toISOString() });
  _inspMarkDirty();
}
function _inspMarkDirty() {
  try { if (typeof _dirty !== 'undefined') _dirty.add(INSP_FILE); if (typeof _writeLocalSnapshot === 'function') _writeLocalSnapshot(); } catch (e) { /* saved next cycle */ }
  _inspQueuePack();
}

// ── Toolkit (questions) ───────────────────────────────────────
async function _inspLoadToolkit() {
  if (_insp.toolkit) return _insp.toolkit;
  const resp = await fetch('./data/inspection-toolkit.json', { cache: 'no-cache' });
  if (!resp.ok) throw new Error('The question list (data/inspection-toolkit.json) could not be loaded.');
  _insp.toolkit = await resp.json();
  return _insp.toolkit;
}
function _inspAllQs() {
  const out = [];
  (_insp.toolkit.sections || []).forEach(s => s.questions.forEach((q, i) => out.push({ sec: s, q, ref: s.num + '.' + (i + 1) })));
  return out;
}
function _inspQTitle(x) { return x.q.label ? x.q.label + ': ' + x.q.text : x.q.text; }

// Counts by status for a list of question ids.
function inspCounts(qs) {
  const c = { strong: 0, partial: 0, gap: 0, '': 0 };
  qs.forEach(x => { c[inspAnswer(x.q.id).status || '']++; });
  return c;
}

// ── Hub records for an Ofsted area ────────────────────────────
function _inspRecords(tag) {
  if (!tag || typeof getAllActivities !== 'function') return [];
  return getAllActivities().filter(a => {
    const codes = typeof ftCodesFor === 'function' ? ftCodesFor(a, []) : [];
    return codes.includes('ofsted:' + tag);
  }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
function _inspRecTitle(a) {
  const type = typeof activityTypeLabel === 'function' ? activityTypeLabel(a.activityType) : (a.activityType || 'Record');
  return `${type}, ${a.areaCode || 'cross-college'}, ${_iDate(a.date)}: ${String(a.summary || '').slice(0, 140)}`;
}

// ── Evidence pool and linking (v1.1) ──────────────────────────
const INSP_KIND_LABEL = { activity: 'Logged activity', cpd: 'CPD delivered', focus: 'Current Focus', resource: 'Resource made', plan: 'Head of Area action plan', 'agg-hc': 'Health check totals', 'agg-dai': 'DA&I confidence totals', 'agg-century': 'Century digital skills baseline' };
function _iCut(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function inspPool() {
  if (_insp.pool) return _insp.pool;
  const out = [], D = window.DPC_DATA || {};
  const j = (...a) => a.filter(Boolean).join(' ');
  (typeof getAllActivities === 'function' ? getAllActivities() : []).forEach(a => {
    if (!a.activityId) return;
    out.push({ key: 'act:' + a.activityId, kind: 'activity', type: a.activityType || '', date: a.date || '', area: a.areaCode || '',
      title: _inspRecTitle(a), text: j(a.summary, a.notes, a.outcome), rec: a });
  });
  (((D.cpd || {}).deliveredCPD) || []).forEach(d => out.push({ key: 'cpd:' + d.id, kind: 'cpd', type: 'cpd-delivered', date: d.date || '', area: d.areaCode || '',
    title: `CPD delivered, ${d.areaCode || 'cross-college'}, ${_iDate(d.date)}: ${d.title || ''}${d.attendees ? ` (${d.attendees} attended)` : ''}`, text: j(d.title, d.notes) }));
  (((D.currentFocus || {}).focuses) || []).forEach(f => out.push({ key: 'focus:' + f.focusId, kind: 'focus', type: '', date: f.startDate || '', area: (f.linkedAreaCodes || []).join(', '),
    title: `Current Focus: ${f.title || ''}${(f.milestones || []).length ? ` (${(f.milestones || []).filter(m => m.state === 'complete').length} of ${(f.milestones || []).length} milestones complete)` : ''}`,
    text: j(f.title, f.what, f.why, f.how, f.impact, (f.milestones || []).map(m => m.title).join(' ')) }));
  (((D.resourceLibrary || {}).entries) || []).filter(e => e.type === 'dpc-created').forEach(e => out.push({ key: 'res:' + e.resourceId, kind: 'resource', type: 'resource-created',
    date: String(e.createdAt || '').slice(0, 10), area: '', title: `Resource made: ${e.title || ''}`, text: j(e.title, e.description, (e.tags || []).join(' ')) }));
  (((D.dai || {}).plans) || []).forEach((pl, i) => out.push({ key: 'plan:' + (pl.formId || '') + '|' + (pl.when || i), kind: 'plan', type: '', date: String(pl.when || pl.importedAt || '').slice(0, 10),
    area: pl.areaCode || '', title: `Head of Area action plan, ${pl.areaCode || 'area not matched'}`, text: j(pl.strengths, pl.gaps, pl.takingNext, pl.qip, pl.support) }));
  const hc = ((D.healthChecks || {}).reviews) || [];
  if (hc.length) {
    // v1.5: records, people, areas and rounds are different numbers. One
    // person reviewed in two rounds, or across several areas they lead,
    // gives several records, so say all four.
    const areas = new Set(hc.map(r => r.areaCode).filter(Boolean));
    const people = new Set(hc.map(r => r.staffId).filter(Boolean));
    const rounds = new Set(hc.map(r => r.cycleId).filter(Boolean));
    out.push({ key: 'agg:hc', kind: 'agg-hc', type: '', date: '', area: '',
      title: `Digital health checks: ${hc.length} records${people.size ? `, ${people.size} staff` : ''}, ${areas.size} areas${rounds.size ? `, ${rounds.size} round${rounds.size === 1 ? '' : 's'}` : ''}`,
      text: 'health check baseline rounds rag accessibility' });
  }
  const dr = ((D.dai || {}).responses) || [];
  if (dr.length) {
    const reg = dr.filter(r => r.source === 'registration').length, ref = dr.filter(r => r.source === 'reflection').length;
    out.push({ key: 'agg:dai', kind: 'agg-dai', type: '', date: '', area: '', title: `DA&I confidence: ${reg} registrations (before) and ${ref} How's it going reflections (after)`, text: 'confidence before after reflection training accessibility inclusion da&i' });
  }
  const ce = inspStore().century;
  if (ce && ce.completed) {
    out.push({ key: 'agg:century', kind: 'agg-century', type: '', date: ce.importedAt || '', area: 'Cross-college',
      title: (h => `Century digital skills initial assessment: ${h.completed} of ${h.total} learners completed (${h.pct}${h.official ? ', official figure' : ''}); ${_iPct(ce.belowL1, ce.completed)} of those with a result below Level 1`)(inspCenturyHeadline(ce)),
      text: 'learner digital skills baseline initial assessment starting points century essential digital skills' });
  }
  _insp.pool = out;
  return out;
}
function _iPct(n, d) { return d ? Math.round(100 * n / d) + '%' : '0%'; }

// ── Century digital skills baseline (v1.3) ─────────────────────
// Reads the markbook in the browser and keeps totals only.
function inspCenturyFromRows(rows, scope) {
  const head = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
  const col = name => head.indexOf(name);
  const cProg = col('progress'), cLvl = col('suggested level'), cSub = col('sub-level'), cDob = col('date of birth'), cDate = col('completion date'), cName = col('assessment name'), cSn = head.findIndex(h => /student number|upn|learner ref/.test(h));
  if (cProg < 0 || cLvl < 0) throw new Error('this does not look like a Century assessment markbook (no Progress or Suggested Level column)');
  const toDate = v => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5));
    const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
  };
  const band = d => {
    if (!d) return 'Age not known';
    const ref = new Date(new Date().getMonth() >= 8 ? new Date().getFullYear() : new Date().getFullYear() - 1, 7, 31);
    let a = ref.getFullYear() - d.getFullYear(); if (ref < new Date(ref.getFullYear(), d.getMonth(), d.getDate())) a--;
    return a <= 18 ? '16 to 18' : a <= 23 ? '19 to 23' : '24 and over';
  };
  const c = { total: 0, completed: 0, inProgress: 0, notStarted: 0, levels: {}, sub: {}, byAge: {}, byMonth: {}, assessment: '', noNumber: 0 };
  const useScope = scope && scope.size && cSn >= 0;
  if (useScope) c.scope = { listed: scope.size, outside: 0 };
  const seen = new Set();
  rows.slice(1).forEach(r => {
    if (!r || r.every(v => v == null || v === '')) return;
    const sn = cSn >= 0 ? _iSn(r[cSn]) : '';
    if (!sn) c.noNumber++;
    if (useScope && !scope.has(sn)) { c.scope.outside++; return; }
    if (useScope) seen.add(sn);
    c.total++;
    if (!c.assessment && cName >= 0) c.assessment = String(r[cName] || '');
    const prog = String(r[cProg] || '').trim();
    if (prog === 'Completed') {
      c.completed++;
      const lv = String(r[cLvl] || 'Not given'), sb = cSub >= 0 ? String(r[cSub] || '') : '';
      c.levels[lv] = (c.levels[lv] || 0) + 1;
      if (sb) c.sub[lv + ' ' + sb] = (c.sub[lv + ' ' + sb] || 0) + 1;
      const b = band(cDob >= 0 ? toDate(r[cDob]) : null);
      c.byAge[b] = c.byAge[b] || {}; c.byAge[b][lv] = (c.byAge[b][lv] || 0) + 1;
      const cd = cDate >= 0 ? toDate(r[cDate]) : null;
      if (cd) { const k = cd.getFullYear() + '-' + String(cd.getMonth() + 1).padStart(2, '0'); c.byMonth[k] = (c.byMonth[k] || 0) + 1; }
    } else if (prog) c.inProgress++; else c.notStarted++;
  });
  c.belowL1 = Object.entries(c.levels).filter(([k]) => !/^L[1-9]/i.test(k)).reduce((n, [, v]) => n + v, 0);
  if (useScope) c.scope.matched = seen.size;
  return c;
}
// Student numbers compared as digits only, so 4212345678 and "4212345678 " match.
function _iSn(v) { return v == null ? '' : String(v).replace(/\.0+$/, '').replace(/\D/g, ''); }

// Scope list: student numbers in the official IA scope (for example from the QSR
// workbook or EBS). Held in memory for this session only, never saved.
let _inspCenScope = null;
async function inspLoadCenturyScope(file) {
  if (typeof XLSX === 'undefined') throw new Error('the spreadsheet reader has not loaded');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
  const head = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
  let ci = head.findIndex(h => /student number|student no|upn|learner ref|student id/.test(h));
  let start = 1;
  if (ci < 0) { ci = 0; start = _iSn(rows[0] && rows[0][0]).length >= 6 ? 0 : 1; }
  const set = new Set();
  rows.slice(start).forEach(r => { const sn = _iSn(r && r[ci]); if (sn.length >= 6) set.add(sn); });
  if (!set.size) throw new Error('no student numbers found. Put them in a column headed "Student number"');
  _inspCenScope = { set, fileName: file.name };
  return set.size;
}
function inspCenturyScopeSize() { return _inspCenScope ? _inspCenScope.set.size : 0; }

// Headline completion: the official college figure when one has been entered,
// otherwise the Century markbook's own count.
function inspCenturyHeadline(c) {
  c = c || inspStore().century;
  if (!c) return null;
  const o = c.official;
  if (o && o.inScope) return { completed: o.completed, total: o.inScope, pct: (100 * o.completed / o.inScope).toFixed(1) + '%', official: true,
    note: `official college figure${o.source ? ', ' + o.source : ''}${o.asOf ? ', ' + _iDate(o.asOf) : ''}`,
    published: o.published != null && Math.abs(o.published - 100 * o.completed / o.inScope) >= 0.1 ? o.published : null };
  return { completed: c.completed, total: c.total, pct: _iPct(c.completed, c.total), official: false, note: 'Century markbook count' };
}
function inspSetCenturyOfficial(inScope, completed, asOf, source, published) {
  const c = inspStore().century;
  if (!c) throw new Error('import the Century markbook first');
  if (!inScope) { delete c.official; _inspMarkDirty(); return; }
  if (!(completed >= 0) || completed > inScope) throw new Error('completed must be between 0 and the number in scope');
  c.official = { inScope: Math.round(inScope), completed: Math.round(completed), asOf: asOf || _iToday(), source: source || 'QSR' };
  if (published > 0) c.official.published = Number(published);
  _inspMarkDirty();
}
async function inspImportCentury(file) {
  if (typeof XLSX === 'undefined') throw new Error('the spreadsheet reader has not loaded');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
  const c = inspCenturyFromRows(rows, _inspCenScope && _inspCenScope.set);
  if (c.scope) c.scope.fileName = _inspCenScope.fileName;
  const prev = inspStore().century;
  inspStore().century = Object.assign(c, { importedAt: _iToday(), fileName: file.name, source: 'Digital Learning Team, Century' }, prev && prev.official ? { official: prev.official } : {});
  _inspMarkDirty();
  return c;
}
function _inspCenturyHTML() {
  const c = inspStore().century;
  if (!c) return `<section style="${_iCard}" aria-labelledby="insp-cen-h"><h2 id="insp-cen-h" style="${_iH2}">Learner digital skills baseline (Century)</h2>
    <p style="${_iSub}">Import the Digital Learning Team's Century "Digital Skills Smart Initial Assessment" markbook. Only totals are kept: no learner IDs, student numbers or dates of birth are saved.</p>
    <button type="button" class="btn btn--secondary btn--sm insp-cen-btn">Import Century markbook</button></section>`;
  const lv = Object.entries(c.levels).sort((a, b) => b[1] - a[1]);
  const ages = Object.keys(c.byAge).sort();
  const lvKeys = lv.map(x => x[0]);
  return `<section style="${_iCard}" aria-labelledby="insp-cen-h"><h2 id="insp-cen-h" style="${_iH2}">Learner digital skills baseline (Century)</h2>
    <p style="${_iSub}">${_iEsc(c.assessment || 'Digital skills initial assessment')}, from the ${_iEsc(c.source)}. Imported ${_iEsc(_iDate(c.importedAt))}. Totals only.</p>
    ${(h => `<p style="font-size:var(--text-base);color:var(--color-slate);margin:0 0 12px;"><strong>${h.completed.toLocaleString('en-GB')}</strong> of ${h.total.toLocaleString('en-GB')} learners completed (${h.pct}, ${_iEsc(h.note)}). <strong>${_iPct(c.belowL1, c.completed)}</strong> of the ${c.completed.toLocaleString('en-GB')} learners with a Century result were placed below Level 1${c.scope ? ' (official scope only)' : ''}.</p>`)(inspCenturyHeadline(c))}
    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
      <caption style="text-align:left;font-weight:700;color:var(--color-navy);padding-bottom:6px;">Suggested level by age band (learners who completed)</caption>
      <thead><tr><th scope="col" style="${_iTh}">Age band</th>${lvKeys.map(k => `<th scope="col" style="${_iTh}">${_iEsc(k)}</th>`).join('')}<th scope="col" style="${_iTh}">Below Level 1</th></tr></thead>
      <tbody>${ages.map(a => { const r = c.byAge[a], tot = Object.values(r).reduce((x, y) => x + y, 0), bl = Object.entries(r).filter(([k]) => !/^L[1-9]/i.test(k)).reduce((n, [, v]) => n + v, 0);
        return `<tr><th scope="row" style="${_iTd}text-align:left;">${_iEsc(a)}</th>${lvKeys.map(k => `<td style="${_iTd}">${r[k] || 0}</td>`).join('')}<td style="${_iTd}">${_iPct(bl, tot)}</td></tr>`; }).join('')}
      <tr><th scope="row" style="${_iTd}text-align:left;">All</th>${lv.map(x => `<td style="${_iTd}"><strong>${x[1]}</strong></td>`).join('')}<td style="${_iTd}"><strong>${_iPct(c.belowL1, c.completed)}</strong></td></tr></tbody></table></div>
    <p style="${_iSub}margin-top:10px;">Not available in this export: curriculum area, and a second assessment to show progress. Ask the Digital Learning Team for both.</p>
    <button type="button" class="btn btn--ghost btn--sm insp-cen-btn">Import a newer markbook</button></section>`;
}

// ── Drafts in the encrypted Claude inbox (v1.4) ────────────────
const INSP_INBOX = 'inbox/inspection/';
async function _inspInboxDrafts() {
  if (typeof _ciGet !== 'function' || typeof _ciKey !== 'function') return { list: [] };
  const pass = _ciGet(CI_PASS_KEY);
  try {
    const res = await fetch(INSP_INBOX + 'index.json', { cache: 'no-store' });
    if (!res.ok) return { list: [] };
    const idx = await res.json();
    if (!idx.files || !idx.files.length) return { list: [] };
    if (!pass) return { list: [], needPass: idx.files.length };
    const key = await _ciKey(pass, idx.salt, idx.iter);
    const done = new Set(inspStore().importedFiles || []);
    const out = [];
    for (const f of idx.files) {
      try {
        const r = await fetch(INSP_INBOX + f, { cache: 'no-store' });
        const item = await _ciDecrypt(key, await r.json());
        if (item && item.json && item.json.format === 'dpc-inspection-draft v1' && !done.has(item.name)) out.push({ name: item.name, json: item.json, via: 'Claude inbox' });
      } catch (e) { /* skip a file that will not unlock */ }
    }
    return { list: out };
  } catch (e) { return { list: [] }; }
}

// ── Evidence pack kept in OneDrive for Claude (v1.4) ───────────
let _inspPackTimer = null, _inspPackSig = null;
function _inspQueuePack() {
  clearTimeout(_inspPackTimer);
  _inspPackTimer = setTimeout(async () => {
    if (typeof hasFolderAccess !== 'function' || !hasFolderAccess() || !_insp.toolkit) return;
    try {
      const body = JSON.stringify(inspEvidencePack(), null, 1);
      if (body === _inspPackSig) return;
      await saveBytesToFolder('inspection-evidence-pack.json', new TextEncoder().encode(body + '\n'), 'Claude');
      _inspPackSig = body;
    } catch (e) { /* tried again after the next change */ }
  }, 4000);
}

// ── Drafts waiting in the OneDrive folder (v1.3) ───────────────
const INSP_DRAFT_DIR = 'Inspection evidence';
async function _inspFolderDrafts() {
  if (typeof listFilesInSubfolder !== 'function' || typeof hasFolderAccess !== 'function' || !hasFolderAccess()) return [];
  try {
    const done = new Set(inspStore().importedFiles || []);
    const files = (await listFilesInSubfolder(INSP_DRAFT_DIR)).filter(f => /\.json$/i.test(f.name) && !done.has(f.name));
    const out = [];
    for (const f of files) {
      try { const j = JSON.parse(await f.file.text()); if (j && j.format === 'dpc-inspection-draft v1') out.push({ name: f.name, json: j }); } catch (e) { /* not a draft */ }
    }
    return out;
  } catch (e) { return []; }
}
const _iWordRx = {};
function _iHas(text, w) {
  if (w.length > 4) return text.includes(w);
  const rx = _iWordRx[w] || (_iWordRx[w] = new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&') + '([^a-z]|$)'));
  return rx.test(text);
}
function inspScore(item, q, sec) {
  const m = q.match || {}; let score = 0; const why = [];
  if ((m.kinds || []).includes(item.kind)) { score += 2; why.push(INSP_KIND_LABEL[item.kind]); }
  if (item.type && (m.types || []).includes(item.type)) { score += 2; why.push(typeof activityTypeLabel === 'function' ? activityTypeLabel(item.type) : item.type); }
  const t = (item.title + ' ' + item.text).toLowerCase();
  const hits = (m.words || []).filter(w => _iHas(t, w));
  score += Math.min(hits.length, 3);
  if (hits.length) why.push('mentions ' + hits.slice(0, 3).map(w => '"' + w + '"').join(', '));
  if (score && sec.ofstedTag && item.kind === 'activity' && typeof ftCodesFor === 'function' && ftCodesFor(item.rec, []).includes('ofsted:' + sec.ofstedTag)) {
    score += 1; why.push('tagged ' + (typeof FT_FRAMEWORKS !== 'undefined' ? FT_FRAMEWORKS.ofsted.tags[sec.ofstedTag].label : sec.ofstedTag));
  }
  return { score, why: why.join('; ') };
}
function _inspLinkStore(qid) {
  const st = inspStore();
  if (!st.links) st.links = {};
  if (!st.links[qid]) st.links[qid] = { linked: {}, dismissed: [] };
  return st.links[qid];
}
function inspLinked(qid) {
  const L = (inspStore().links || {})[qid];
  if (!L) return [];
  const byKey = new Map(inspPool().map(i => [i.key, i]));
  return Object.entries(L.linked).map(([k, v]) => ({ item: byKey.get(k), ...v, key: k })).filter(x => x.item)
    .sort((a, b) => String(b.item.date).localeCompare(String(a.item.date)));
}
function inspSuggestions(qid) {
  const x = _inspAllQs().find(y => y.q.id === qid);
  if (!x) return [];
  const L = (inspStore().links || {})[qid] || { linked: {}, dismissed: [] };
  const skip = new Set(Object.keys(L.linked).concat(L.dismissed));
  return inspPool().filter(i => !skip.has(i.key)).map(i => ({ item: i, ...inspScore(i, x.q, x.sec) })).filter(s => s.score >= 2)
    .sort((a, b) => b.score - a.score || String(b.item.date).localeCompare(String(a.item.date)));
}
function inspLink(qid, key, why, score) { _inspLinkStore(qid).linked[key] = { why: why || 'Linked by hand', score: score || null, at: _iToday() }; _inspMarkDirty(); }
function inspUnlink(qid, key) { const L = _inspLinkStore(qid); delete L.linked[key]; if (!L.dismissed.includes(key)) L.dismissed.push(key); _inspMarkDirty(); }
function inspDismiss(qid, key) { const L = _inspLinkStore(qid); if (!L.dismissed.includes(key)) L.dismissed.push(key); _inspMarkDirty(); }
function inspLinkAll() {
  _insp.pool = null;
  let n = 0, qs = 0;
  _inspAllQs().forEach(x => {
    // Questions with no word rules (counts of coaching or training) link on the record type alone.
    const min = ((x.q.match || {}).words || []).length ? 3 : 2;
    const add = inspSuggestions(x.q.id).filter(s => s.score >= min);
    add.forEach(s => inspLink(x.q.id, s.item.key, s.why, s.score));
    if (add.length) qs++;
    n += add.length;
  });
  return { n, qs, pool: inspPool().length };
}

// ── Evidence pack for Claude ──────────────────────────────────
// v1.2: older records were logged with first names. Before anything goes
// in the pack, every name the Hub knows (staff profiles and Digital
// Leads, full name and first name) is swapped for initials. Names the
// Hub has never seen cannot be caught, so the pack says how many swaps
// it made and asks for a read-through.
function _inspNameSwaps() {
  const D = window.DPC_DATA || {};
  const people = (((D.staff || {}).staff) || []).concat(((D.digitalLeads || {}).digitalLeads) || []);
  const map = new Map();
  people.forEach(pp => {
    const full = String(pp.name || '').trim();
    if (!full || full.length < 3 || !/\s/.test(full)) return;
    const ini = full.split(/\s+/).map(w => w[0].toUpperCase()).join('');
    map.set(full, ini);
    const first = full.split(/\s+/)[0];
    if (first.length >= 3 && !map.has(first)) map.set(first, ini);
  });
  return [...map.entries()].sort((a, b) => b[0].length - a[0].length)
    .map(([n, ini]) => ({ rx: new RegExp('(^|[^A-Za-z])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z])', 'g'), ini }));
}
function inspScrub(text, swaps, tally) {
  let t = String(text || '');
  swaps.forEach(sw => { t = t.replace(sw.rx, (m, pre) => { tally.n++; return pre + sw.ini; }); });
  return t;
}
function inspEvidencePack() {
  const swaps = _inspNameSwaps(), tally = { n: 0 };
  const sc = t => inspScrub(t, swaps, tally);
  const pack = { format: 'dpc-inspection-evidence-pack v1', createdAt: _iToday(),
    note: 'From the DPC Hub. Area codes, dates and record summaries as logged (initials only). No emails, staff list or learner data.',
    poolSize: inspPool().length, questions: {} };
  _inspAllQs().forEach(x => {
    const a = inspAnswer(x.q.id);
    pack.questions[x.q.id] = { ref: x.ref, area: x.sec.title, question: _inspQTitle(x), status: a.status, answer: a.answer,
      strengths: a.strengths, weaknesses: a.weaknesses, actions: a.actions, evidence: a.evidence.map(e => ({ title: e.title, where: e.where })),
      hubRecords: inspLinked(x.q.id).map(l => ({ kind: INSP_KIND_LABEL[l.item.kind], type: l.item.type, date: l.item.date, area: l.item.area,
        title: sc(_iCut(l.item.title, 200)), summary: sc(_iCut(l.item.text, 600)), whyLinked: l.why })) };
  });
  pack.namesSwapped = tally.n;
  pack.namesChecked = swaps.length;
  return pack;
}

// ── Page ─────────────────────────────────────────────────────
async function initInspection() {
  const main = document.getElementById('main-content');
  const host = document.createElement('div');
  host.id = 'insp-root';
  main.appendChild(host);
  host.innerHTML = '<p role="status">Loading the question list…</p>';
  try { await _inspLoadToolkit(); } catch (e) {
    host.innerHTML = `<div class="banner banner--red" role="alert">${_iEsc(e.message)} Check your connection and reload.</div>`;
    return;
  }
  if (!_insp.tab) { try { _insp.tab = localStorage.getItem(_inspTabKey) || 'ctt'; } catch (e) { _insp.tab = 'ctt'; } }
  _inspRender();
}

const _iCard = 'background:var(--color-white);border:1px solid var(--color-border);border-radius:12px;padding:20px;box-sizing:border-box;margin-bottom:16px;';
const _iH2 = 'margin:0 0 6px;font-size:var(--text-xl);font-weight:var(--font-bold);color:var(--color-navy);';
const _iSub = 'margin:0 0 14px;font-size:var(--text-sm);color:var(--color-slate);max-width:80ch;';
const _iTh = 'text-align:left;padding:8px;border-bottom:2px solid var(--color-border);color:var(--color-navy);vertical-align:bottom;';
const _iTd = 'padding:8px;border-bottom:1px solid var(--color-border);vertical-align:top;color:var(--color-slate);';

function _iBadge(status) {
  const s = INSP_STATUS[status || ''];
  return `<span style="display:inline-block;padding:2px 10px;border-radius:999px;background:${s.bg};border:2px solid ${s.bd};color:var(--color-navy);font-size:13px;font-weight:700;white-space:nowrap;">${s.label}</span>`;
}
function _iList(items, empty) {
  if (!items || !items.length) return `<p style="margin:0;font-size:var(--text-sm);color:var(--color-muted);">${empty}</p>`;
  return `<ul style="margin:0;padding-left:20px;font-size:var(--text-sm);color:var(--color-slate);">${items.map(i => `<li style="margin-bottom:4px;">${_iEsc(i)}</li>`).join('')}</ul>`;
}

function _inspRender() {
  const host = document.getElementById('insp-root');
  if (!host) return;
  _insp.pool = null;
  const tk = _insp.toolkit;
  const all = _inspAllQs();
  const total = inspCounts(all);
  const daysLeft = Math.ceil((new Date(tk.due + 'T17:00:00') - new Date()) / 864e5);
  const tabs = tk.sections.map(s => ({ id: s.id, label: s.num + '. ' + s.short })).concat([{ id: 'gaps', label: 'Gaps and actions' }]);
  if (!tabs.some(t => t.id === _insp.tab)) _insp.tab = 'ctt';
  const imported = inspStore().importedAt;

  host.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:16px;">
      <div>
        <h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin:0 0 6px;">Inspection evidence</h1>
        <p style="${_iSub}margin-bottom:0;">Digital evidence for the Vice Principal's Digital Toolkit Evidence document. Due ${_iEsc(_iDate(tk.due))}${daysLeft >= 0 ? ` (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)` : ' (past the due date)'}. Answers save to your OneDrive folder, not to the website.${imported ? ` Draft imported ${_iEsc(_iDate(imported))}.` : ''}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn--primary btn--sm" id="insp-word-all">Word report: everything</button>
        <button type="button" class="btn btn--secondary btn--sm" id="insp-word-gaps">Word report: gaps only</button>
        <button type="button" class="btn btn--primary btn--sm" id="insp-linkall">Find and link Hub evidence</button>
        <button type="button" class="btn btn--ghost btn--sm" id="insp-import-btn">Import draft</button>
        <button type="button" class="btn btn--ghost btn--sm" id="insp-pack">Evidence pack for Claude</button>
        <input type="file" id="insp-import" accept=".json,application/json" hidden>
      </div>
    </div>

    <section style="${_iCard}background:var(--color-light);" aria-labelledby="insp-how-h">
      <h2 id="insp-how-h" style="${_iH2}font-size:var(--text-lg);">How this works</h2>
      <ol style="list-style:decimal;margin:0;padding-left:22px;font-size:var(--text-sm);color:var(--color-slate);line-height:1.6;max-width:95ch;">
        <li><strong>Link your evidence.</strong> "Find and link Hub evidence" matches your logged records to each question, here in your browser.</li>
        <li><strong>Claude reads your evidence.</strong> After every change the Hub keeps the evidence pack (names swapped for initials) in your OneDrive folder, in Claude. Chat from the Claude desktop app with the folder linked and Claude reads it. No desktop app? "Evidence pack for Claude" downloads it to attach instead.</li>
        <li><strong>Claude's answers arrive here.</strong> Claude sends drafts through your encrypted From Claude inbox. They appear below with an Import button. Nothing changes until you press it.</li>
        <li><strong>Edit and report.</strong> Every answer is editable here. "Word report: everything" builds the document for the VP from what is on this page.</li>
      </ol>
    </section>
    <div id="insp-drafts" aria-live="polite"></div>
    ${!all.some(x => inspAnswer(x.q.id).answer) ? `<section style="${_iCard}border:3px solid var(--color-amber);background:var(--color-amber-lt);" aria-labelledby="insp-empty-h">
      <h2 id="insp-empty-h" style="${_iH2}">No answers in the Hub yet</h2>
      <p style="margin:0 0 12px;font-size:var(--text-base);color:var(--color-navy);max-width:80ch;">The answers, statuses and evidence come from Claude's draft file (for example inspection-draft-3.json). Until it is imported every question shows "Not started". Linking Hub records does not fill the answers.</p>
      <button type="button" class="btn btn--primary" id="insp-empty-import">Import Claude's draft file</button>
    </section>` : ''}

    <section style="${_iCard}" aria-labelledby="insp-prog-h">
      <h2 id="insp-prog-h" style="${_iH2}">Progress</h2>
      <p style="${_iSub}">${all.length} questions: ${total.strong} strong, ${total.partial} partial, ${total.gap} gaps, ${total['']} not started. Hub records linked: ${all.reduce((n, x) => n + inspLinked(x.q.id).length, 0)} links from ${inspPool().length} records the Hub holds.</p>
      <p id="insp-link-msg" role="status" aria-live="polite" style="${_iSub}font-weight:700;"></p>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Questions by status for each area</caption>
        <thead><tr><th scope="col" style="${_iTh}">Area</th>${['strong', 'partial', 'gap', ''].map(k => `<th scope="col" style="${_iTh}">${INSP_STATUS[k].label}</th>`).join('')}<th scope="col" style="${_iTh}">Questions</th><th scope="col" style="${_iTh}">Hub records linked</th></tr></thead>
        <tbody>${tk.sections.map(s => { const c = inspCounts(all.filter(x => x.sec.id === s.id)); return `<tr>
          <th scope="row" style="${_iTd}text-align:left;"><button type="button" class="insp-go" data-tab="${s.id}" style="background:none;border:0;padding:0;color:var(--color-teal);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;min-height:24px;">${_iEsc(s.num + '. ' + s.title)}</button></th>
          ${['strong', 'partial', 'gap', ''].map(k => `<td style="${_iTd}">${c[k]}</td>`).join('')}<td style="${_iTd}">${s.questions.length}</td><td style="${_iTd}">${all.filter(x => x.sec.id === s.id).reduce((n, x) => n + inspLinked(x.q.id).length, 0)}</td></tr>`; }).join('')}</tbody>
      </table></div>
    </section>

    <div role="tablist" aria-label="Toolkit areas" id="insp-tabs" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px;border-bottom:2px solid var(--color-border);padding-bottom:8px;">
      ${tabs.map(t => { const on = t.id === _insp.tab; return `<button type="button" role="tab" id="insp-tab-${t.id}" aria-controls="insp-panel" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-tab="${t.id}"
        style="min-height:44px;padding:6px 14px;border-radius:8px;border:2px solid ${on ? 'var(--color-navy)' : 'var(--color-border)'};background:${on ? 'var(--color-navy)' : 'var(--color-white)'};color:${on ? 'var(--color-white)' : 'var(--color-navy)'};font:bold var(--text-sm) Arial,sans-serif;cursor:pointer;">${_iEsc(t.label)}</button>`; }).join('')}
    </div>
    <div id="insp-panel" role="tabpanel" aria-labelledby="insp-tab-${_insp.tab}" tabindex="0">
      ${_insp.tab === 'pd' || _insp.tab === 'ach' ? _inspCenturyHTML() : ''}
      ${_insp.tab === 'gaps' ? _inspGapsHTML(all) : _inspSectionHTML(tk.sections.find(s => s.id === _insp.tab))}
    </div>
    <input type="file" id="insp-cen-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>`;
  _inspWire(host);
  Promise.all([_inspInboxDrafts(), _inspFolderDrafts()]).then(([inb, fold]) => {
    const slot = document.getElementById('insp-drafts');
    if (!slot) return;
    const seen = new Set(), list = [];
    inb.list.concat(fold).forEach(d => { if (!seen.has(d.name)) { seen.add(d.name); list.push(d); } });
    if (!list.length) {
      if (inb.needPass) slot.innerHTML = `<div class="banner banner--amber" role="status" style="margin-bottom:16px;">Claude has sent ${inb.needPass} draft${inb.needPass === 1 ? '' : 's'}, locked. Add your passphrase once in Meeting notes &gt; From Claude, then come back here.</div>`;
      return;
    }
    slot.innerHTML = `<section style="${_iCard}border:2px solid var(--color-teal);" aria-labelledby="insp-dr-h"><h2 id="insp-dr-h" style="${_iH2}font-size:var(--text-lg);">Draft${list.length === 1 ? '' : 's'} from Claude ready to import</h2>
      <ul style="list-style:none;margin:0;padding:0;">${list.map((d, i) => `<li style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--color-border);font-size:var(--text-sm);color:var(--color-slate);">
        <span>${_iEsc(d.name)}${d.via ? `, from the ${_iEsc(d.via)}` : ', from your OneDrive folder'}${d.json.basedOn ? ` (${_iEsc(d.json.basedOn)})` : ''}: ${Object.keys(d.json.answers || {}).length} answers</span>
        <button type="button" class="btn btn--primary btn--sm" data-dr="${i}">Import this draft</button></li>`).join('')}</ul></section>`;
    slot.querySelectorAll('[data-dr]').forEach(b => b.addEventListener('click', () => {
      const d = list[+b.dataset.dr];
      try { inspImportDraft(d.json, d.name); } catch (err) { UI.showToast('error', 'That draft could not be imported: ' + _iEsc(err.message)); }
    }));
  });
}

function _inspSWTable(sec) {
  const rows = sec.questions.map((q, i) => ({ q, ref: sec.num + '.' + (i + 1), a: inspAnswer(q.id) }));
  return `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
    <caption style="text-align:left;font-weight:700;color:var(--color-navy);padding-bottom:6px;">Strengths and weaknesses: ${_iEsc(sec.title)}</caption>
    <thead><tr><th scope="col" style="${_iTh}width:5%;">Ref</th><th scope="col" style="${_iTh}width:25%;">Question</th><th scope="col" style="${_iTh}width:10%;">Status</th><th scope="col" style="${_iTh}">Strengths</th><th scope="col" style="${_iTh}">Weaknesses and gaps</th></tr></thead>
    <tbody>${rows.map(r => `<tr>
      <th scope="row" style="${_iTd}text-align:left;"><a href="#insp-q-${r.q.id}" style="color:var(--color-teal);font-weight:700;">${r.ref}</a></th>
      <td style="${_iTd}">${_iEsc(r.q.label || r.q.text)}</td>
      <td style="${_iTd}">${_iBadge(r.a.status)}</td>
      <td style="${_iTd}">${_iList(r.a.strengths, 'None recorded')}</td>
      <td style="${_iTd}">${_iList(r.a.weaknesses, 'None recorded')}</td></tr>`).join('')}</tbody></table></div>`;
}

function _inspSectionHTML(sec) {
  const recs = _inspRecords(sec.ofstedTag);
  const tagLabel = sec.ofstedTag && typeof FT_FRAMEWORKS !== 'undefined' && FT_FRAMEWORKS.ofsted.tags[sec.ofstedTag] ? FT_FRAMEWORKS.ofsted.tags[sec.ofstedTag].label : null;
  return `
    <section style="${_iCard}" aria-labelledby="insp-sec-h">
      <h2 id="insp-sec-h" style="${_iH2}">${_iEsc(sec.num + '. ' + sec.title)}</h2>
      <p style="${_iSub}"><strong>Focus:</strong> ${_iEsc(sec.focus)}${tagLabel ? ` Hub records tagged "${_iEsc(tagLabel)}": <strong>${recs.length}</strong>. Use "Add Hub records" on a question to point at them.` : ''}</p>
      ${_inspSWTable(sec)}
    </section>
    ${sec.questions.map((q, i) => _inspQuestionHTML(sec, q, sec.num + '.' + (i + 1))).join('')}`;
}

function _inspQuestionHTML(sec, q, ref) {
  const a = inspAnswer(q.id);
  if (_insp.editing === q.id) return _inspEditHTML(sec, q, ref, a);
  return `<section id="insp-q-${q.id}" style="${_iCard}border-left:6px solid ${INSP_STATUS[a.status || ''].bd};" aria-labelledby="insp-qh-${q.id}">
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;">
      <h3 id="insp-qh-${q.id}" style="margin:0;font-size:var(--text-lg);color:var(--color-navy);max-width:80ch;">${ref} ${_iEsc(_inspQTitle({ q }))}</h3>
      <div style="display:flex;gap:8px;align-items:center;">${_iBadge(a.status)}
        <button type="button" class="btn btn--secondary btn--sm insp-edit" data-q="${q.id}" aria-label="Edit answer ${ref}">Edit</button></div>
    </div>
    <div style="margin-top:12px;font-size:var(--text-base);color:var(--color-slate);max-width:85ch;line-height:1.5;">${a.answer ? _iEsc(a.answer).replace(/\n/g, '<br>') : '<span style="color:var(--color-muted);">No answer yet.</span>'}</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin-top:14px;">
      <div><h4 style="margin:0 0 6px;font-size:var(--text-sm);color:var(--color-navy);">Evidence (${a.evidence.length})</h4>
        ${a.evidence.length ? `<ul style="margin:0;padding-left:20px;font-size:var(--text-sm);color:var(--color-slate);">${a.evidence.map(e => `<li style="margin-bottom:4px;">${_iEsc(e.title)}${e.where ? ` <span style="color:var(--color-muted);">(${_iEsc(e.where)})</span>` : ''}</li>`).join('')}</ul>` : '<p style="margin:0;font-size:var(--text-sm);color:var(--color-muted);">None yet</p>'}</div>
      <div><h4 style="margin:0 0 6px;font-size:var(--text-sm);color:var(--color-navy);">Next steps</h4>${_iList(a.actions, 'None recorded')}</div>
    </div>
    ${_inspHubBlockHTML(q.id, ref)}
  </section>`;
}

function _inspHubBlockHTML(qid, ref) {
  const linked = inspLinked(qid), sugg = inspSuggestions(qid);
  const row = (i, extra, btns) => `<li style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--color-border);font-size:var(--text-sm);color:var(--color-slate);">
      <span>${_iEsc(_iCut(i.title, 220))}${extra ? `<br><span style="color:var(--color-muted);">${_iEsc(extra)}</span>` : ''}</span><span style="display:flex;gap:6px;flex-shrink:0;">${btns}</span></li>`;
  const sum = 'font-weight:700;color:var(--color-navy);cursor:pointer;min-height:32px;padding:4px 0;';
  return `<div style="margin-top:14px;border-top:1px solid var(--color-border);padding-top:10px;">
    <details><summary style="${sum}">Hub evidence linked (${linked.length})</summary>
      ${linked.length ? `<ul style="list-style:none;margin:6px 0 0;padding:0;">${linked.map(l => row(l.item, 'Why: ' + l.why,
        `<button type="button" class="btn btn--ghost btn--sm insp-unlink" data-q="${qid}" data-key="${_iEsc(l.key)}" aria-label="Unlink from ${ref}: ${_iEsc(_iCut(l.item.title, 60))}">Unlink</button>`)).join('')}</ul>`
        : '<p style="font-size:var(--text-sm);color:var(--color-muted);margin:6px 0;">Nothing linked yet. Use "Find and link Hub evidence" at the top, or link a suggestion.</p>'}
    </details>
    <details><summary style="${sum}">Suggested, not yet linked (${sugg.length})</summary>
      ${sugg.length ? `<ul style="list-style:none;margin:6px 0 0;padding:0;">${sugg.slice(0, 40).map(s2 => row(s2.item, `Score ${s2.score}. Why: ${s2.why}`,
        `<button type="button" class="btn btn--secondary btn--sm insp-link" data-q="${qid}" data-key="${_iEsc(s2.item.key)}" data-why="${_iEsc(s2.why)}" data-score="${s2.score}" aria-label="Link to ${ref}: ${_iEsc(_iCut(s2.item.title, 60))}">Link</button>
         <button type="button" class="btn btn--ghost btn--sm insp-dismiss" data-q="${qid}" data-key="${_iEsc(s2.item.key)}" aria-label="Not relevant to ${ref}: ${_iEsc(_iCut(s2.item.title, 60))}">Not relevant</button>`)).join('')}</ul>${sugg.length > 40 ? `<p style="font-size:var(--text-sm);color:var(--color-muted);">Showing the best 40 of ${sugg.length}.</p>` : ''}`
        : '<p style="font-size:var(--text-sm);color:var(--color-muted);margin:6px 0;">No more suggestions.</p>'}
    </details>
  </div>`;
}

function _inspEditHTML(sec, q, ref, a) {
  const id = q.id;
  return `<section id="insp-q-${id}" style="${_iCard}border:2px solid var(--color-teal);" aria-labelledby="insp-qh-${id}">
    <h3 id="insp-qh-${id}" style="margin:0 0 12px;font-size:var(--text-lg);color:var(--color-navy);">Editing ${ref} ${_iEsc(_inspQTitle({ q }))}</h3>
    <div class="form-group"><label class="form-label" for="insp-st-${id}">Status</label>
      <select id="insp-st-${id}" class="form-select" style="max-width:240px;min-height:44px;">${['', 'strong', 'partial', 'gap'].map(k => `<option value="${k}"${a.status === k ? ' selected' : ''}>${INSP_STATUS[k].label}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label" for="insp-ans-${id}">Answer</label>
      <p class="form-hint" id="insp-ans-hint-${id}">Plain language, initials only for colleagues, no learner names.</p>
      <textarea id="insp-ans-${id}" class="form-textarea" rows="7" aria-describedby="insp-ans-hint-${id}">${_iEsc(a.answer)}</textarea></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">
      ${[['str', 'Strengths', a.strengths], ['wk', 'Weaknesses and gaps', a.weaknesses], ['act', 'Next steps', a.actions]].map(([k, l, v]) => `
      <div class="form-group"><label class="form-label" for="insp-${k}-${id}">${l}</label>
        <p class="form-hint" id="insp-${k}-hint-${id}">Put each one on its own line.</p>
        <textarea id="insp-${k}-${id}" class="form-textarea" rows="5" aria-describedby="insp-${k}-hint-${id}">${_iEsc(v.join('\n'))}</textarea></div>`).join('')}
    </div>
    <fieldset style="border:1px solid var(--color-border);border-radius:8px;padding:12px;margin:0 0 12px;">
      <legend style="font-weight:700;color:var(--color-navy);padding:0 6px;">Evidence</legend>
      <ul id="insp-ev-list-${id}" style="list-style:none;margin:0 0 10px;padding:0;">${a.evidence.map(e => _inspEvRowHTML(id, e)).join('') || '<li style="font-size:var(--text-sm);color:var(--color-muted);">None yet</li>'}</ul>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;align-items:end;">
        <div><label class="form-label" for="insp-evt-${id}">What it is</label><input id="insp-evt-${id}" class="form-input" type="text" style="min-height:44px;width:100%;box-sizing:border-box;"></div>
        <div><label class="form-label" for="insp-evw-${id}">Where to find it</label><input id="insp-evw-${id}" class="form-input" type="text" placeholder="Hub page, SharePoint link or file" style="min-height:44px;width:100%;box-sizing:border-box;"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn--secondary btn--sm insp-ev-add" data-q="${id}">Add evidence</button>
          ${sec.ofstedTag ? `<button type="button" class="btn btn--ghost btn--sm insp-ev-hub" data-q="${id}" data-tag="${sec.ofstedTag}">Add Hub records</button>` : `<button type="button" class="btn btn--ghost btn--sm insp-ev-hub" data-q="${id}" data-tag="">Add Hub records</button>`}
        </div>
      </div>
      <p role="status" aria-live="polite" id="insp-ev-msg-${id}" style="margin:6px 0 0;font-size:var(--text-sm);color:var(--color-slate);"></p>
    </fieldset>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn btn--primary insp-save" data-q="${id}">Save</button>
      <button type="button" class="btn btn--secondary insp-cancel" data-q="${id}">Cancel</button>
    </div>
  </section>`;
}
function _inspEvRowHTML(qid, e) {
  return `<li data-ev="${_iEsc(e.id)}" style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--color-border);font-size:var(--text-sm);color:var(--color-slate);">
    <span>${_iEsc(e.title)}${e.where ? ` <span style="color:var(--color-muted);">(${_iEsc(e.where)})</span>` : ''}</span>
    <button type="button" class="btn btn--ghost btn--sm insp-ev-del" data-q="${qid}" data-ev="${_iEsc(e.id)}" aria-label="Remove evidence: ${_iEsc(e.title)}">Remove</button></li>`;
}

// Evidence being edited lives here until Save, so Cancel throws it away.
let _inspDraftEv = null;

function _inspGapsHTML(all) {
  const rows = all.map(x => ({ ...x, a: inspAnswer(x.q.id) })).filter(x => x.a.status !== 'strong')
    .sort((p, q) => INSP_STATUS[p.a.status || ''].order - INSP_STATUS[q.a.status || ''].order || p.ref.localeCompare(q.ref, undefined, { numeric: true }));
  return `<section style="${_iCard}" aria-labelledby="insp-gaps-h">
    <h2 id="insp-gaps-h" style="${_iH2}">Gaps and actions</h2>
    <p style="${_iSub}">Every question not yet strong, weakest first: ${rows.length} of ${all.length}. Select a reference to open it.</p>
    ${rows.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
      <caption class="sr-only">Questions not yet strong, with what is missing and the next steps</caption>
      <thead><tr><th scope="col" style="${_iTh}">Ref</th><th scope="col" style="${_iTh}">Question</th><th scope="col" style="${_iTh}">Status</th><th scope="col" style="${_iTh}">What is missing</th><th scope="col" style="${_iTh}">Next steps</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <th scope="row" style="${_iTd}text-align:left;"><button type="button" class="insp-open" data-tab="${r.sec.id}" data-q="${r.q.id}" style="background:none;border:0;padding:0;color:var(--color-teal);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;min-height:24px;">${r.ref}</button></th>
        <td style="${_iTd}">${_iEsc(r.sec.short)}: ${_iEsc(r.q.label || r.q.text)}</td>
        <td style="${_iTd}">${_iBadge(r.a.status)}</td>
        <td style="${_iTd}">${_iList(r.a.weaknesses, 'Not recorded')}</td>
        <td style="${_iTd}">${_iList(r.a.actions, 'Not recorded')}</td></tr>`).join('')}</tbody></table></div>` : '<p>Every question is marked strong.</p>'}
  </section>`;
}

// ── Wiring ────────────────────────────────────────────────────
function _inspGoTab(tab, focusQ) {
  _insp.tab = tab; _insp.editing = null;
  try { localStorage.setItem(_inspTabKey, tab); } catch (e) { /* private browsing */ }
  _inspRender();
  if (focusQ) { const el = document.getElementById('insp-qh-' + focusQ); if (el) { el.setAttribute('tabindex', '-1'); el.focus(); el.scrollIntoView({ block: 'start' }); } }
  else document.getElementById('insp-tab-' + tab)?.focus();
}

function _inspWire(host) {
  host.querySelectorAll('[role="tab"]').forEach(t => {
    t.addEventListener('click', () => _inspGoTab(t.dataset.tab));
    t.addEventListener('keydown', e => {
      const list = [...host.querySelectorAll('[role="tab"]')];
      const i = list.indexOf(t);
      let n = null;
      if (e.key === 'ArrowRight') n = list[(i + 1) % list.length];
      else if (e.key === 'ArrowLeft') n = list[(i - 1 + list.length) % list.length];
      else if (e.key === 'Home') n = list[0];
      else if (e.key === 'End') n = list[list.length - 1];
      if (n) { e.preventDefault(); _inspGoTab(n.dataset.tab); }
    });
  });
  host.querySelectorAll('.insp-go').forEach(b => b.addEventListener('click', () => _inspGoTab(b.dataset.tab)));
  host.querySelectorAll('.insp-open').forEach(b => b.addEventListener('click', () => _inspGoTab(b.dataset.tab, b.dataset.q)));
  host.querySelectorAll('.insp-edit').forEach(b => b.addEventListener('click', () => {
    _insp.editing = b.dataset.q;
    _inspDraftEv = inspAnswer(b.dataset.q).evidence.map(e => Object.assign({}, e));
    _inspRender();
    document.getElementById('insp-st-' + b.dataset.q)?.focus();
  }));
  host.querySelectorAll('.insp-cancel').forEach(b => b.addEventListener('click', () => { const q = b.dataset.q; _insp.editing = null; _inspDraftEv = null; _inspRender(); document.querySelector(`.insp-edit[data-q="${q}"]`)?.focus(); }));
  host.querySelectorAll('.insp-save').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.q;
    _inspSave(id, {
      status: document.getElementById('insp-st-' + id).value,
      answer: document.getElementById('insp-ans-' + id).value.trim(),
      strengths: _iLines(document.getElementById('insp-str-' + id).value),
      weaknesses: _iLines(document.getElementById('insp-wk-' + id).value),
      actions: _iLines(document.getElementById('insp-act-' + id).value),
      evidence: _inspDraftEv || [],
    });
    _insp.editing = null; _inspDraftEv = null;
    _inspRender();
    if (typeof UI !== 'undefined') UI.showToast('success', 'Answer saved.');
    document.querySelector(`.insp-edit[data-q="${id}"]`)?.focus();
  }));
  host.querySelectorAll('.insp-ev-add').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.q;
    const t = document.getElementById('insp-evt-' + id), w = document.getElementById('insp-evw-' + id);
    const msg = document.getElementById('insp-ev-msg-' + id);
    if (!t.value.trim()) { msg.textContent = 'Type what the evidence is first.'; t.focus(); return; }
    _inspDraftEv.push({ id: _iId(), title: t.value.trim(), where: w.value.trim() });
    t.value = ''; w.value = '';
    _inspRefreshEvList(id);
    msg.textContent = 'Evidence added. Save to keep it.';
    t.focus();
  }));
  host.querySelectorAll('.insp-ev-hub').forEach(b => b.addEventListener('click', () => _inspHubDialog(b.dataset.q, b.dataset.tag, b)));
  host.addEventListener('click', e => {
    const d = e.target.closest('.insp-ev-del');
    if (!d || !_inspDraftEv) return;
    _inspDraftEv = _inspDraftEv.filter(x => x.id !== d.dataset.ev);
    _inspRefreshEvList(d.dataset.q);
    document.getElementById('insp-ev-msg-' + d.dataset.q).textContent = 'Evidence removed. Save to keep the change.';
    document.getElementById('insp-evt-' + d.dataset.q)?.focus();
  });

  host.querySelector('#insp-linkall')?.addEventListener('click', () => {
    const r = inspLinkAll();
    _inspRender();
    const msg = `Linked ${r.n} Hub record${r.n === 1 ? '' : 's'} across ${r.qs} questions, from ${r.pool} records. Weaker matches are listed as suggestions on each question.`;
    const m = document.getElementById('insp-link-msg'); if (m) m.textContent = msg;
    document.getElementById('insp-linkall')?.focus();
  });
  host.querySelector('#insp-pack')?.addEventListener('click', () => {
    const pack = inspEvidencePack();
    const bytes = new TextEncoder().encode(JSON.stringify(pack, null, 1));
    downloadBytes(bytes, safeFilename('Inspection evidence pack ' + _iToday(), 'json'), 'application/json');
    UI.showToast('success', `Evidence pack downloaded: ${pack.namesSwapped} name${pack.namesSwapped === 1 ? '' : 's'} swapped for initials, using the ${pack.namesChecked} names the Hub knows. Read it through for any others before you share it.`);
  });
  const relink = (b, fn, msg) => b.addEventListener('click', () => {
    const q = b.dataset.q; fn(); _inspRender();
    const sec = document.getElementById('insp-q-' + q);
    if (sec) { sec.querySelectorAll('details').forEach(d => { d.open = true; }); const s = sec.querySelector('summary'); if (s) s.focus(); }
    UI.showToast('success', msg);
  });
  host.querySelectorAll('.insp-link').forEach(b => relink(b, () => inspLink(b.dataset.q, b.dataset.key, b.dataset.why, +b.dataset.score), 'Linked.'));
  host.querySelectorAll('.insp-unlink').forEach(b => relink(b, () => inspUnlink(b.dataset.q, b.dataset.key), 'Unlinked. It will not be suggested again for this question.'));
  host.querySelectorAll('.insp-dismiss').forEach(b => relink(b, () => inspDismiss(b.dataset.q, b.dataset.key), 'Marked not relevant.'));
  const cenFile = host.querySelector('#insp-cen-file');
  host.querySelectorAll('.insp-cen-btn').forEach(b => b.addEventListener('click', () => cenFile.click()));
  cenFile?.addEventListener('change', async () => {
    const f = cenFile.files && cenFile.files[0]; if (!f) return;
    try { const c = await inspImportCentury(f); _inspRender(); UI.showToast('success', `Century baseline imported: ${c.completed} of ${c.total} learners completed. Totals only were kept.`); document.getElementById('insp-cen-h')?.focus(); }
    catch (err) { UI.showToast('error', 'Could not read that markbook: ' + _iEsc(err.message)); }
    cenFile.value = '';
  });
  host.querySelector('#insp-word-all')?.addEventListener('click', () => inspWordReport('all'));
  host.querySelector('#insp-word-gaps')?.addEventListener('click', () => inspWordReport('gaps'));
  const file = host.querySelector('#insp-import');
  host.querySelector('#insp-import-btn')?.addEventListener('click', () => file.click());
  host.querySelector('#insp-empty-import')?.addEventListener('click', () => file.click());
  file?.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    try { inspImportDraft(JSON.parse(await f.text()), f.name); }
    catch (err) { UI.showToast('error', 'That file could not be read as a draft: ' + _iEsc(err.message)); }
    file.value = '';
  });
}

function _inspRefreshEvList(id) {
  const ul = document.getElementById('insp-ev-list-' + id);
  if (ul) ul.innerHTML = _inspDraftEv.map(e => _inspEvRowHTML(id, e)).join('') || '<li style="font-size:var(--text-sm);color:var(--color-muted);">None yet</li>';
}

// Dialog: logged Hub records for the area, each with an Add button.
function _inspHubDialog(qid, tag, trigger) {
  const recs = tag ? _inspRecords(tag) : (typeof getAllActivities === 'function' ? getAllActivities().slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))) : []);
  let host = document.getElementById('insp-dialog');
  if (!host) { host = document.createElement('div'); host.id = 'insp-dialog'; document.body.appendChild(host); }
  const have = new Set((_inspDraftEv || []).map(e => e.activityId).filter(Boolean));
  host.innerHTML = `<div style="position:fixed;inset:0;background:var(--color-overlay);z-index:700;display:flex;align-items:flex-start;justify-content:center;padding:24px;overflow-y:auto;" data-close="bg">
    <div role="dialog" aria-modal="true" aria-labelledby="insp-dlg-h" tabindex="-1" id="insp-dlg" style="background:var(--color-white);border-radius:12px;max-width:900px;width:100%;padding:24px;box-sizing:border-box;margin:auto;">
      <div style="display:flex;justify-content:space-between;gap:12px;">
        <h2 id="insp-dlg-h" style="margin:0;font-size:var(--text-xl);color:var(--color-navy);">Add Hub records as evidence</h2>
        <button type="button" data-close="x" aria-label="Close" style="background:none;border:0;font-size:26px;min-width:44px;min-height:44px;cursor:pointer;color:var(--color-slate);">×</button>
      </div>
      <p style="font-size:var(--text-sm);color:var(--color-slate);">${tag ? 'Records tagged with this Ofsted area (saved tags, or the Hub rules where none are saved).' : 'All logged records, newest first.'} ${recs.length} found. Added records still need Save on the question.</p>
      <label class="form-label" for="insp-dlg-filter">Filter by words or area code</label>
      <input id="insp-dlg-filter" class="form-input" type="search" style="min-height:44px;width:100%;box-sizing:border-box;margin-bottom:8px;">
      <p id="insp-dlg-count" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-slate);margin:0 0 8px;">Showing ${recs.length}</p>
      <ul id="insp-dlg-list" style="list-style:none;margin:0;padding:0;">${recs.map((r, i) => `<li data-i="${i}" style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--color-border);font-size:var(--text-sm);color:var(--color-slate);">
        <span>${_iEsc(_inspRecTitle(r))}</span>
        <button type="button" class="btn btn--secondary btn--sm" data-add="${i}"${have.has(r.activityId) ? ' disabled aria-disabled="true"' : ''}>${have.has(r.activityId) ? 'Added' : 'Add'}</button></li>`).join('') || '<li>No records found.</li>'}</ul>
    </div></div>`;
  const close = () => { host.innerHTML = ''; document.removeEventListener('keydown', esc, true); trigger?.focus(); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  document.addEventListener('keydown', esc, true);
  host.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', e => { if (el.dataset.close === 'x' || e.target === el) close(); }));
  host.querySelector('#insp-dlg-filter').addEventListener('input', e => {
    const w = e.target.value.toLowerCase().trim(); let n = 0;
    host.querySelectorAll('#insp-dlg-list li[data-i]').forEach(li => { const ok = !w || _inspRecTitle(recs[+li.dataset.i]).toLowerCase().includes(w); li.hidden = !ok; if (ok) n++; });
    host.querySelector('#insp-dlg-count').textContent = 'Showing ' + n;
  });
  host.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    const r = recs[+b.dataset.add];
    _inspDraftEv.push({ id: _iId(), title: _inspRecTitle(r), where: 'DPC Hub record', activityId: r.activityId || null });
    _inspRefreshEvList(qid);
    b.textContent = 'Added'; b.disabled = true; b.setAttribute('aria-disabled', 'true');
    host.querySelector('#insp-dlg-count').textContent = 'Added. Save the question to keep it.';
  }));
  document.getElementById('insp-dlg').focus();
}

// ── Import a draft ────────────────────────────────────────────
// Fills empty answers and adds evidence lines not already there. Never
// overwrites an answer that has been edited in the Hub.
function inspImportDraft(json, fileName) {
  if (!json || json.format !== 'dpc-inspection-draft v1' || !json.answers) throw new Error('not a DPC inspection draft file');
  const valid = new Set(_inspAllQs().map(x => x.q.id));
  let filled = 0, merged = 0, skipped = 0;
  // A redraft from Claude (built from the evidence pack) is marked
  // replace: true. Ask once before writing over answers already there.
  let replace = false;
  if (json.replace) {
    const edited = Object.keys(json.answers).filter(q => valid.has(q) && inspAnswer(q).answer).length;
    replace = !edited || window.confirm(`This redraft replaces ${edited} existing answer${edited === 1 ? '' : 's'}. Your evidence lines and Hub links are kept. Replace them?`);
  }
  Object.entries(json.answers).forEach(([qid, d]) => {
    if (!valid.has(qid)) { skipped++; return; }
    const cur = inspAnswer(qid);
    const fresh = replace || (!cur.answer && !cur.status && !cur.strengths.length && !cur.weaknesses.length);
    if (fresh) {
      inspStore().answers[qid] = { status: d.status || '', answer: d.answer || '', strengths: d.strengths || [], weaknesses: d.weaknesses || [],
        actions: d.actions || [], evidence: replace && cur.evidence.length ? cur.evidence.concat((d.evidence || []).filter(e => !cur.evidence.some(c => c.title.toLowerCase() === String(e.title).toLowerCase())).map(e => ({ id: _iId(), title: e.title, where: e.where || '' })))
          : (d.evidence || []).map(e => ({ id: _iId(), title: e.title, where: e.where || '' })), updatedAt: new Date().toISOString(), source: replace ? 'redraft' : 'draft' };
      filled++;
    } else {
      const titles = new Set(cur.evidence.map(e => e.title.toLowerCase()));
      const add = (d.evidence || []).filter(e => !titles.has(String(e.title).toLowerCase())).map(e => ({ id: _iId(), title: e.title, where: e.where || '' }));
      if (add.length) { inspStore().answers[qid] = Object.assign({}, cur, { evidence: cur.evidence.concat(add) }); merged++; }
    }
  });
  inspStore().importedAt = _iToday();
  if (fileName) { const st = inspStore(); st.importedFiles = (st.importedFiles || []).concat([fileName]); }
  _inspMarkDirty();
  _inspRender();
  UI.showToast('success', `Draft imported: ${filled} answers filled, ${merged} edited answers kept with new evidence added${skipped ? `, ${skipped} not matched` : ''}.`);
}

// ── Word report ───────────────────────────────────────────────
function inspReportDoc(kind) {
  const tk = _insp.toolkit;
  const all = _inspAllQs();
  const b = [];
  const st = s => INSP_STATUS[s || ''].label;
  if (kind === 'gaps') {
    const rows = all.map(x => ({ ...x, a: inspAnswer(x.q.id) })).filter(x => x.a.status !== 'strong')
      .sort((p, q) => INSP_STATUS[p.a.status || ''].order - INSP_STATUS[q.a.status || ''].order || p.ref.localeCompare(q.ref, undefined, { numeric: true }));
    b.push({ type: 'para', text: `${rows.length} of ${all.length} questions are not yet strong. Weakest first.` });
    b.push({ type: 'table', caption: 'Gaps and actions', head: ['Ref', 'Question', 'Status', 'What is missing', 'Next steps'],
      rows: rows.map(r => [r.ref, r.sec.short + ': ' + (r.q.label || r.q.text), st(r.a.status), r.a.weaknesses.join('\n') || 'Not recorded', r.a.actions.join('\n') || 'Not recorded']) });
    return { title: 'Digital toolkit evidence: gaps and actions', blocks: b };
  }
  const c = inspCounts(all);
  // v1.3: same layout as the document Claude drafted, so the Hub's report
  // is the document: how to read it, summary, then each area with its
  // strengths and weaknesses table, the answers, and the gap list.
  b.push({ type: 'para', text: "Response to the Vice Principal's request for digital evidence against the inspection toolkit areas: Curriculum, Teaching and Training; Leadership and Governance; Inclusion; Achievement; Participation and Development; and the eight pieces of Specific Evidence." });
  b.push({ type: 'heading', level: 2, text: 'How to read this document' });
  b.push({ type: 'para', text: 'Each section follows the order of the toolkit document. For every question there is an answer, a status, the evidence and where to find it, and the next steps. Each section opens with a strengths and weaknesses table.' });
  b.push({ type: 'bullets', items: ['Strong: clear evidence is in place and can be shown on request.',
    'Partial: evidence exists but is incomplete, or shows staff practice without learner impact yet.',
    'Gap: evidence has not yet been collected. The next steps say how it will be.'] });
  b.push({ type: 'para', text: 'Colleagues are named by initials only. No learner is named. The evidence is held in the DPC Hub, where this document is kept and updated.' });
  b.push({ type: 'heading', level: 2, text: 'Summary' });
  b.push({ type: 'para', text: `There are ${all.length} questions. ${c.strong} are strong, ${c.partial} are partial and ${c.gap} are gaps${c[''] ? `, with ${c['']} not started` : ''}.` });
  b.push({ type: 'table', caption: 'Status by area', head: ['Area', 'Strong', 'Partial', 'Gap', 'Questions'],
    rows: tk.sections.map(s => { const k = inspCounts(all.filter(x => x.sec.id === s.id)); return [s.num + '. ' + s.title, String(k.strong), String(k.partial), String(k.gap), String(s.questions.length)]; }) });
  const ce = inspStore().century;
  if (ce && ce.completed) {
    b.push({ type: 'heading', level: 2, text: 'Learner digital skills baseline' });
    const ch = inspCenturyHeadline(ce);
    b.push({ type: 'para', text: `${ce.assessment || 'Digital skills initial assessment'} (${ce.source}). ${ch.completed.toLocaleString('en-GB')} of ${ch.total.toLocaleString('en-GB')} learners completed it (${ch.pct}, ${ch.note}). ${_iPct(ce.belowL1, ce.completed)} of the ${ce.completed.toLocaleString('en-GB')} learners with a Century result were placed below Level 1${ce.scope ? ', counting only learners in the official scope' : ''}.` });
    const lvKeys = Object.keys(ce.levels);
    b.push({ type: 'table', caption: 'Suggested level by age band (learners who completed)', head: ['Age band'].concat(lvKeys, ['Below Level 1']),
      rows: Object.keys(ce.byAge).sort().map(a => { const r = ce.byAge[a], tot = Object.values(r).reduce((x, y) => x + y, 0), bl = Object.entries(r).filter(([k]) => !/^L[1-9]/i.test(k)).reduce((n, [, v]) => n + v, 0);
        return [a].concat(lvKeys.map(k => String(r[k] || 0)), [_iPct(bl, tot)]); }) });
  }
  tk.sections.forEach(s => {
    b.push({ type: 'heading', level: 2, text: s.num + '. ' + s.title });
    b.push({ type: 'para', text: 'Focus: ' + s.focus });
    const qs = all.filter(x => x.sec.id === s.id);
    b.push({ type: 'table', caption: 'Strengths and weaknesses', head: ['Ref', 'Question', 'Status', 'Strengths', 'Weaknesses and gaps'],
      rows: qs.map(x => { const a = inspAnswer(x.q.id); return [x.ref, x.q.label || x.q.text, st(a.status), a.strengths.join('\n') || 'None recorded', a.weaknesses.join('\n') || 'None recorded']; }) });
    qs.forEach(x => {
      const a = inspAnswer(x.q.id);
      b.push({ type: 'heading', level: 3, text: x.ref + ' ' + _inspQTitle(x) });
      b.push({ type: 'para', text: 'Status: ' + st(a.status) });
      b.push({ type: 'para', text: a.answer || 'No answer yet.' });
      if (a.evidence.length) { b.push({ type: 'para', text: 'Evidence and where to find it' }); b.push({ type: 'bullets', items: a.evidence.map(e => e.title + (e.where ? ' (' + e.where + ')' : '')) }); }
      const hub = inspLinked(x.q.id);
      if (hub.length) {
        b.push({ type: 'para', text: `Hub records linked (${hub.length})` });
        b.push({ type: 'bullets', items: hub.slice(0, 8).map(l => _iCut(l.item.title, 160)).concat(hub.length > 8 ? [`and ${hub.length - 8} more in the DPC Hub`] : []) });
      }
      if (a.actions.length) { b.push({ type: 'para', text: 'Next steps' }); b.push({ type: 'bullets', items: a.actions }); }
    });
  });
  const gaps = all.map(x => ({ ...x, a: inspAnswer(x.q.id) })).filter(x => x.a.status !== 'strong')
    .sort((p, q) => INSP_STATUS[p.a.status || ''].order - INSP_STATUS[q.a.status || ''].order || p.ref.localeCompare(q.ref, undefined, { numeric: true }));
  b.push({ type: 'heading', level: 2, text: 'Gaps and actions' });
  b.push({ type: 'para', text: `${gaps.length} questions are not yet strong. Gaps are listed first, then partial answers.` });
  b.push({ type: 'table', caption: 'Gaps and actions', head: ['Ref', 'Question', 'Status', 'What is missing', 'Next steps'],
    rows: gaps.map(r => [r.ref, r.sec.short + ': ' + (r.q.label || r.q.text), st(r.a.status), r.a.weaknesses.join('\n') || 'Not recorded', r.a.actions.join('\n') || 'Not recorded']) });
  return { title: 'Digital Toolkit Evidence', blocks: b };
}

async function inspWordReport(kind) {
  if (typeof buildDocx !== 'function') return;
  const d = inspReportDoc(kind);
  const bytes = buildDocx({ title: d.title, subtitle: `Weston College. Prepared by the Digital Pedagogy Coach, Quality Team. Produced ${_iDate(_iToday())} from the DPC Hub. Due ${_iDate(_insp.toolkit.due)}.`, blocks: d.blocks });
  const name = safeFilename(`${d.title} ${_iToday()}`, 'docx');
  if (typeof hasFolderAccess === 'function' && hasFolderAccess()) {
    try { const where = await saveBytesToFolder(name, bytes, 'Inspection evidence'); UI.showToast('success', `Saved to your OneDrive folder: ${_iEsc(where)}. A copy is downloading too.`); }
    catch (e) { UI.showToast('warning', 'Could not save to the OneDrive folder, so it is downloading instead.'); }
  }
  downloadBytes(bytes, name, MIME_DOCX);
}

if (typeof module !== 'undefined' && module.exports) module.exports = { inspCenturyFromRows, inspCenturyHeadline, inspSetCenturyOfficial, _iSn, inspImportDraft, inspReportDoc, inspCounts, inspAnswer, inspPool, inspScore, inspLinkAll, inspEvidencePack, _insp };
