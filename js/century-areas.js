/* ================================================================
   century-areas.js · DPC Hub · v2.0 · 17/12/26 · reads all three files in the Monthly Report folder and joins them on WS number; College, Areas and Learners views; five Essential Digital Skills topics, average levels and a focus for the college and each Area; filterable learner list
   v1.0 · 17/12/26 · Digital IA by Area, In scope tick boxes

   Home > Century by area.

   Files (OneDrive: Data\century Data\Monthly Report, newest of each,
   recognised by their columns, not their names)
     1. Century individual learners ("Copy of Century Digital Skills
        Data for Individual Learners"): UPN, Overall level, Attempt
        number, Needs focus, and a Level for each of the five topics.
     2. Power BI by Area ("College Century Data by Whole College and
        Area's"): WS Code, Faculty, Section, Main Programme, Digital Done.
        This file sets who is expected to do the Digital IA.
     3. Whole college Student Data: WS Number, course, EHCP, High Needs,
        age band. Only those columns are read.

   Joining: UPN = WS number. When Century has no UPN (learners who
   signed in with a personal email), a WS number in the email is used,
   then first name and last name when only one learner has that name.

   What is kept
     Saved (data-inspection.json, OneDrive only): Area and college
     totals, the In scope choices and one set of totals per month.
     Learner names and details are held in this browser tab only and
     are never saved. Only the Learners view shows names.
   ================================================================ */

const CA_DIR = ['century Data', 'Monthly Report'];
const CA_TOPICS = ['Being Safe and Responsible Online', 'Communicating', 'Creating and Editing', 'Transacting', 'Using Devices and Handling Information'];
const CA_TOPIC_TIP = {
  'Being Safe and Responsible Online': 'Build passwords, two-step sign in, spotting scams and a professional online footprint into vocational tasks, for example checking a supplier email before acting on it.',
  'Communicating': 'Have learners use Teams and email as they would at work: posting to a channel, replying with the right tone, sharing a file rather than an attachment, working on one shared document.',
  'Creating and Editing': 'Set vocational products made from a template (a quote, a poster, a care plan, a menu), then have learners edit for a named audience and check their own work.',
  'Transacting': 'Use real-world forms in the vocational setting: ordering materials, booking an appointment, applying for a placement, paying or checking a receipt online.',
  'Using Devices and Handling Information': 'Ask learners to find, judge and save information for a task: searching well, checking a source, naming and filing work in OneDrive so they can find it again.',
};
const CA_RUSHED = 3;
const CA_LEFT_OPEN = 120;
const CA_SUBS = ['Lower', 'Middle', 'Higher'];
const CA_BASES = ['E1', 'E2', 'E3', 'L1', 'L2'];

let _ca = { tab: 'college', area: null, sort: 'done', data: null, filters: { area: '', prog: '', status: '', weak: '', q: '', needs: '' }, open: null, limit: 100 };

function caStore() {
  const s = inspStore();
  if (!s.centuryAreas) s.centuryAreas = { scope: {}, history: [] };
  if (!s.centuryAreas.scope) s.centuryAreas.scope = {};
  if (!s.centuryAreas.history) s.centuryAreas.history = [];
  return s.centuryAreas;
}
function caInScope(code) { return caStore().scope[code] !== false; }

// ── Levels ───────────────────────────────────────────────────────
// Score: E1 Lower 0 … L2 Higher 14. "Below E3" (Power BI) counts as E2 Higher.
function caLevelScore(raw) {
  const t = String(raw == null ? '' : raw).trim();
  if (!t || t === '∅') return null;
  if (/^</.test(t) || /below/i.test(t)) return 5;
  const m = /^(E|L)\s*(\d)\s*[-–:]?\s*(lower|middle|mid|higher|high)?/i.exec(t);
  if (!m) return null;
  const base = (m[1].toUpperCase() === 'E' ? -1 : 2) + Number(m[2]);
  if (base < 0 || base > 4) return null;
  const s = (m[3] || 'middle').toLowerCase();
  return base * 3 + (s.startsWith('l') ? 0 : s.startsWith('m') ? 1 : 2);
}
function caLevelLabel(score) {
  if (score == null) return '';
  const r = Math.max(0, Math.min(14, Math.round(score)));
  return `${CA_BASES[Math.floor(r / 3)]} ${CA_SUBS[r % 3]}`;
}
const CA_L1 = 9; // L1 Lower and above

// ── Reading workbooks ────────────────────────────────────────────
const _caS = v => (v == null ? '' : String(v).trim());
function _caFind(h, ...names) { for (const n of names) { const i = h.findIndex(x => x.toLowerCase() === n.toLowerCase()); if (i >= 0) return i; } return -1; }
function _caDate(d) {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  if (typeof d === 'number' && typeof XLSX !== 'undefined') { const o = XLSX.SSF.parse_date_code(d); return o ? `${o.y}-${String(o.m).padStart(2, '0')}-${String(o.d).padStart(2, '0')}` : ''; }
  const t = _caS(d), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t.slice(0, 10);
}
const _caWs = v => { const t = _caS(v).replace(/\.0$/, ''); return /^\d{4,}$/.test(t) ? t : ''; };
const _caYes = v => /^(y|yes|true|1)$/i.test(_caS(v));
const _caNameKey = (f, l) => `${_caS(f)} ${_caS(l)}`.toLowerCase().replace(/\s+/g, ' ').trim();

// Which of the three files a sheet is, from its columns.
function caKindOf(rows) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const h = (rows[i] || []).map(_caS);
    if (h.includes('WS Code') && h.includes('Digital Done')) return { kind: 'area', hi: i };
    if (h.includes('WS Number') && h.includes('MainFacultyCode')) return { kind: 'student', hi: i };
    if (h.some(x => /^upn$/i.test(x)) && h.some(x => /^overall level$/i.test(x))) return { kind: 'century', hi: i };
  }
  return null;
}

function caParseArea(rows, hi) {
  const h = rows[hi].map(_caS), c = k => _caFind(h, k);
  const ix = { fac: c('Faculty'), sec: c('Section'), prog: c('Main Programme'), ws: c('WS Code'), subj: c('Century IA Subject'), lvl: c('Century IA Suggested Level'),
    sub: c('Century IA Sub-level'), mins: c('Century IA Duration in Minutes'), dig: c('Digital Done'), date: c('Century IA Closed Date'), fn: c('Forename'), sn: c('Surname') };
  const by = new Map(); let latest = '';
  for (const r of rows.slice(hi + 1)) {
    const ws = _caWs((r || [])[ix.ws]); if (!ws) continue; // skips the filter note at the bottom
    let L = by.get(ws);
    if (!L) by.set(ws, L = { ws, area: _caS(r[ix.fac]).toUpperCase(), section: _caS(r[ix.sec]), programme: _caS(r[ix.prog]), first: _caS(r[ix.fn]), last: _caS(r[ix.sn]), done: false, piLevel: null, piMins: null });
    if (_caYes(r[ix.dig])) L.done = true;
    if (/digital/i.test(_caS(r[ix.subj]))) {
      L.piLevel = caLevelScore(`${_caS(r[ix.lvl])} ${_caS(r[ix.sub])}`);
      const m = Number(r[ix.mins]); if (_caS(r[ix.mins]) !== '' && isFinite(m)) L.piMins = m;
      const d = _caDate(r[ix.date]); if (d > latest) latest = d;
    }
  }
  return { learners: by, latest };
}

function caParseStudent(rows, hi) {
  const h = rows[hi].map(_caS), c = k => _caFind(h, k);
  const ix = { ws: c('WS Number'), fac: c('MainFacultyCode'), sec: c('MainSectionCode'), code: c('MainCourseCode'), course: c('MainCourseName'), fn: c('Forename'), sn: c('Surname'),
    age: c('AgeBand'), ehcp: c('EHCP'), hn: c('HighNeeds') };
  const by = new Map();
  for (const r of rows.slice(hi + 1)) {
    const ws = _caWs((r || [])[ix.ws]); if (!ws || by.has(ws)) continue;
    by.set(ws, { area: _caS(r[ix.fac]).toUpperCase(), section: _caS(r[ix.sec]), courseCode: _caS(r[ix.code]), course: _caS(r[ix.course]), first: _caS(r[ix.fn]), last: _caS(r[ix.sn]),
      age: _caS(r[ix.age]), ehcp: _caYes(r[ix.ehcp]), highNeeds: _caYes(r[ix.hn]) });
  }
  return by;
}

// Century individual: topic names sit on the row above "Level".
function caParseCentury(rows, hi) {
  const h = rows[hi].map(_caS), top = hi > 0 ? (rows[hi - 1] || []).map(_caS) : [];
  const c = (...k) => _caFind(h, ...k);
  const ix = { fn: c('First name', 'Forename'), sn: c('Last name', 'Surname'), upn: c('UPN'), email: c('User Email', 'Email'), att: c('Attempt number'),
    overall: c('Overall level'), well: c('Answered well'), focus: c('Needs focus'), mins: c('Duration in Minutes'), date: c('Assessment date') };
  const topicCol = {};
  h.forEach((x, j) => {
    const name = /^level$/i.test(x) ? top[j] : x;
    const t = CA_TOPICS.find(n => n.toLowerCase() === _caS(name).toLowerCase());
    if (t && topicCol[t] == null) topicCol[t] = j;
  });
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r || !r.some(v => _caS(v))) continue;
    const overall = caLevelScore(r[ix.overall]);
    const first = _caS(r[ix.fn]), last = _caS(r[ix.sn]);
    if (overall == null && !first && !last) continue;
    let ws = _caWs(r[ix.upn]);
    if (!ws) { const m = /(\d{5,})/.exec(_caS(r[ix.email]).split('@')[0]); if (m) ws = m[1]; }
    const topics = {};
    for (const [t, j] of Object.entries(topicCol)) topics[t] = caLevelScore(r[j]);
    const mins = Number(r[ix.mins]);
    out.push({ ws, nameKey: _caNameKey(first, last), first, last, attempt: Number(r[ix.att]) || 1, date: _caDate(r[ix.date]), overall, topics,
      well: _caS(r[ix.well]), focus: _caS(r[ix.focus]), mins: _caS(r[ix.mins]) !== '' && isFinite(mins) ? mins : null });
  }
  return { attempts: out, topicsFound: Object.keys(topicCol) };
}

// Join the three files into one learner list (this tab only).
function caJoin(area, student, century) {
  const learners = new Map(area.learners);
  if (student) for (const [ws, s] of student) {
    const L = learners.get(ws); if (!L) continue;
    L.first = L.first || s.first; L.last = L.last || s.last;
    Object.assign(L, { course: s.course, courseCode: s.courseCode, age: s.age, ehcp: s.ehcp, highNeeds: s.highNeeds });
  }
  // Names for learners Century could not give a WS number for (unique names only).
  const names = new Map();
  for (const L of learners.values()) { const k = _caNameKey(L.first, L.last); if (!k) continue; names.set(k, names.has(k) ? null : L.ws); }
  const stats = { attempts: 0, byUpn: 0, byName: 0, unmatched: 0, notInScope: 0 };
  if (century) for (const a of century.attempts) {
    stats.attempts++;
    let ws = a.ws && learners.has(a.ws) ? a.ws : '';
    if (ws) stats.byUpn++;
    else if (a.nameKey && names.get(a.nameKey)) { ws = names.get(a.nameKey); stats.byName++; }
    if (!ws) { if (a.ws) stats.notInScope++; else stats.unmatched++; continue; }
    const L = learners.get(ws);
    (L.attempts || (L.attempts = [])).push(a);
  }
  for (const L of learners.values()) {
    L.name = [L.first, L.last].filter(Boolean).join(' ');
    const at = (L.attempts || []).sort((x, y) => x.attempt - y.attempt || x.date.localeCompare(y.date));
    L.firstAtt = at[0] || null; L.latestAtt = at[at.length - 1] || null;
    if (L.latestAtt) L.done = true;
    L.level = L.latestAtt && L.latestAtt.overall != null ? L.latestAtt.overall : L.piLevel;
    L.topics = L.latestAtt ? L.latestAtt.topics : {};
    L.mins = L.latestAtt && L.latestAtt.mins != null ? L.latestAtt.mins : L.piMins;
    const ts = CA_TOPICS.filter(t => L.topics[t] != null);
    L.weakest = ts.length ? ts.reduce((a, b) => (L.topics[b] < L.topics[a] ? b : a)) : '';
    L.change = at.length > 1 && L.firstAtt.overall != null && L.latestAtt.overall != null ? L.latestAtt.overall - L.firstAtt.overall : null;
  }
  return { learners: [...learners.values()], stats };
}

// ── Figures for any group of learners ────────────────────────────
function _caMedian(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; }
function _caAvg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }
function caMetrics(list) {
  const done = list.filter(L => L.done), lv = done.map(L => L.level).filter(v => v != null);
  const dist = {}; lv.forEach(v => { const k = caLevelLabel(v); dist[k] = (dist[k] || 0) + 1; });
  const topics = {};
  for (const t of CA_TOPICS) {
    const v = done.map(L => L.topics && L.topics[t]).filter(x => x != null);
    const d = {}; v.forEach(x => { const k = caLevelLabel(x); d[k] = (d[k] || 0) + 1; });
    topics[t] = { n: v.length, avg: _caAvg(v), atL1: v.filter(x => x >= CA_L1).length, dist: d };
  }
  const withT = CA_TOPICS.filter(t => topics[t].n);
  const focus = withT.length ? withT.reduce((a, b) => (topics[b].avg < topics[a].avg || (topics[b].avg === topics[a].avg && topics[b].atL1 / topics[b].n < topics[a].atL1 / topics[a].n) ? b : a)) : '';
  const mins = done.map(L => L.mins).filter(m => m != null);
  const moved = done.filter(L => L.change != null);
  return { n: list.length, done: done.length, notDone: list.length - done.length, withLevel: lv.length, avg: _caAvg(lv), atL1: lv.filter(v => v >= CA_L1).length, dist, topics, focus,
    rushed: mins.filter(m => m < CA_RUSHED).length, medMins: _caMedian(mins.filter(m => m >= CA_RUSHED && m <= CA_LEFT_OPEN)),
    retook: moved.length, up: moved.filter(L => L.change > 0).length, down: moved.filter(L => L.change < 0).length };
}
const _caPc = (n, d) => (d ? Math.round(100 * n / d) : 0);

function caInScopeLearners() { return ((_ca.data && _ca.data.learners) || []).filter(L => caInScope(L.area)); }

// Totals saved to OneDrive: no names or WS numbers.
function _caSaveTotals(d) {
  const s = caStore(), by = {};
  for (const L of d.learners) (by[L.area] || (by[L.area] = [])).push(L);
  const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
  const pack = m => ({ learners: m.n, done: m.done, atL1: m.atL1, withLevel: m.withLevel, avg: r1(m.avg), focus: m.focus,
    topics: Object.fromEntries(CA_TOPICS.map(t => [t, { n: m.topics[t].n, atL1: m.topics[t].atL1, avg: r1(m.topics[t].avg) }])) });
  s.areas = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, pack(caMetrics(v))]));
  const month = (d.latest || _iToday()).slice(0, 7);
  Object.assign(s, { fileNames: d.fileNames, importedAt: _iToday(), latest: d.latest, month, stats: d.stats, version: 2 });
  delete s.fileName;
  s.history = s.history.filter(h => h.month !== month).concat([{ month, areas: Object.fromEntries(Object.entries(s.areas).map(([k, a]) => [k, { learners: a.learners, done: a.done, atL1: a.atL1, avg: a.avg }])) }]).sort((a, b) => a.month.localeCompare(b.month));
  _inspMarkDirty();
}
function _caPrev(code) {
  const s = caStore(), h = s.history.filter(x => x.month < (s.month || ''));
  return h.length ? (h[h.length - 1].areas[code] || null) : null;
}

async function _caRows(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  return wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }));
}

// Sort the files into the three kinds (newest of each wins).
async function caReadFiles(files) {
  const got = {};
  for (const f of [...files].sort((a, b) => b.lastModified - a.lastModified)) {
    let sheets; try { sheets = await _caRows(f); } catch (e) { continue; }
    for (const rows of sheets) { const k = caKindOf(rows); if (k && !got[k.kind]) got[k.kind] = { rows, hi: k.hi, name: f.name }; }
  }
  if (!got.area) throw new Error('the Power BI file "College Century Data by Whole College and Area\'s" was not found (it has WS Code, Faculty and Digital Done columns)');
  const area = caParseArea(got.area.rows, got.area.hi);
  const student = got.student ? caParseStudent(got.student.rows, got.student.hi) : null;
  const century = got.century ? caParseCentury(got.century.rows, got.century.hi) : null;
  const j = caJoin(area, student, century);
  return Object.assign(j, { latest: area.latest, topicsFound: century ? century.topicsFound : [],
    fileNames: { area: got.area.name, student: got.student ? got.student.name : '', century: got.century ? got.century.name : '' } });
}

async function caFromFolder() {
  if (typeof hasFolderAccess !== 'function' || !hasFolderAccess()) throw new Error('the OneDrive folder is not connected. Reconnect it in Settings, or choose the files by hand');
  let dir = _folderHandle;
  for (const step of CA_DIR) {
    try { dir = await dir.getDirectoryHandle(step); }
    catch (e) { throw new Error(`there is no "${CA_DIR.join('\\')}" folder inside the connected Data folder`); }
  }
  const files = [];
  for await (const e of dir.values()) if (e.kind === 'file' && /\.(xlsx|xls|csv)$/i.test(e.name) && !/^~\$/.test(e.name)) files.push(await e.getFile());
  return caReadFiles(files);
}

// ── Page ─────────────────────────────────────────────────────────
const _caSt = {
  card: 'background:var(--color-white);border:1px solid var(--color-border);border-radius:12px;padding:20px;box-sizing:border-box;margin-bottom:16px;',
  h2: 'margin:0 0 6px;font-size:var(--text-xl);font-weight:var(--font-bold);color:var(--color-navy);',
  h3: 'margin:16px 0 6px;font-size:var(--text-lg);font-weight:var(--font-bold);color:var(--color-navy);',
  sub: 'margin:0 0 12px;font-size:var(--text-sm);color:var(--color-slate);max-width:85ch;',
  th: 'text-align:left;padding:8px;border-bottom:2px solid var(--color-border);color:var(--color-navy);vertical-align:bottom;',
  td: 'padding:8px;border-bottom:1px solid var(--color-border);color:var(--color-slate);vertical-align:top;',
};
const _caFmt = v => Number(v || 0).toLocaleString('en-GB');

function initCenturyAreas() {
  const host = document.createElement('div');
  host.id = 'ca-root';
  document.getElementById('main-content').appendChild(host);
  _caRender();
  if (!_ca.data && typeof hasFolderAccess === 'function' && hasFolderAccess()) _caLoad(caFromFolder, true);
}

async function _caLoad(fn, quiet) {
  _caSay('Reading the Century files…');
  try {
    const d = await fn();
    _ca.data = d; _caSaveTotals(d); _caRender('ca-head-h');
    const s = d.stats;
    _caSay(`Read ${_caFmt(d.learners.length)} learners.${d.fileNames.century ? ` Century topic results: ${_caFmt(s.byUpn)} matched by UPN or email, ${_caFmt(s.byName)} by name, ${_caFmt(s.unmatched)} could not be matched, ${_caFmt(s.notInScope)} not in the Power BI file.` : ' The Century individual learners file was not found, so there are no topic results.'}${d.fileNames.student ? '' : ' Whole college Student Data was not found.'} Names are kept in this tab only.`);
  } catch (e) { _caSay((quiet ? 'Press "Read the Monthly Report folder" to load learner detail. ' : 'Could not read the files: ') + e.message + '.'); }
}

function _caSay(t) { const m = document.getElementById('ca-msg'); if (m) m.textContent = t; }

function _caRender(focusId) {
  const host = document.getElementById('ca-root'); if (!host) return;
  const { sub } = _caSt, esc = _iEsc, d = _ca.data, s = caStore();
  const fn = d ? d.fileNames : (s.fileNames || null);
  const tabBtn = (k, l) => `<button type="button" class="btn btn--sm ${_ca.tab === k ? 'btn--primary' : 'btn--ghost'}" data-ca-tab="${k}" aria-pressed="${_ca.tab === k}">${l}</button>`;
  const head = `<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-bottom:12px;">
    <div><h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin:0 0 6px;">Century: Digital Skills IA</h1>
    <p style="${sub}margin-bottom:0;">${fn ? `Power BI: ${esc(fn.area)}. Century: ${esc(fn.century || 'not found')}. Student Data: ${esc(fn.student || 'not found')}.` : 'Reads the three files in Data\\century Data\\Monthly Report.'}${(d || s).latest ? ` Results to ${esc(_iDate((d || s).latest))}.` : ''}</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn btn--primary btn--sm" id="ca-folder">Read the Monthly Report folder</button>
      <button type="button" class="btn btn--secondary btn--sm" id="ca-pick">Choose the files</button>
      <input type="file" id="ca-file" accept=".xlsx,.xls,.csv" multiple hidden>
    </div></div>
    <p id="ca-msg" role="status" aria-live="polite" style="${sub}font-weight:700;min-height:1.2em;"></p>
    <div role="group" aria-label="View" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">${tabBtn('college', 'College')}${tabBtn('areas', 'Areas')}${tabBtn('learners', 'Learners')}</div>`;
  let body;
  if (!d) body = `<section style="${_caSt.card}"><h2 style="${_caSt.h2}">No learner data loaded</h2><p style="${sub}">Press "Read the Monthly Report folder". Learner details are not saved, so the files are read again in each session.</p></section>`;
  else body = _ca.tab === 'areas' ? _caAreasView() : _ca.tab === 'learners' ? _caLearnersView() : _caCollegeView();
  host.innerHTML = head + body;
  _caWire(host);
  if (focusId) document.getElementById(focusId)?.focus();
}

// Summary block used by College and by one Area.
function _caSummary(m, idp, scopeNote) {
  const { card, h2, sub, th, td } = _caSt, esc = _iEsc;
  const tile = (big, label, note) => `<div style="flex:1 1 170px;${card}margin:0;"><p style="margin:0;font-size:30px;font-weight:700;color:var(--color-navy);">${big}</p><p style="margin:4px 0 0;font-weight:700;color:var(--color-navy);">${label}</p>${note ? `<p style="margin:4px 0 0;font-size:var(--text-sm);color:var(--color-slate);">${note}</p>` : ''}</div>`;
  const ft = m.focus ? m.topics[m.focus] : null;
  const bar = (p, l1) => `<div aria-hidden="true" style="height:14px;border-radius:4px;background:${l1 ? 'var(--color-teal)' : 'var(--color-amber)'};width:${Math.max(p, 0.5).toFixed(1)}%;"></div>`;
  const dist = Object.keys(m.dist).sort((a, b) => caLevelScore(a) - caLevelScore(b));
  return `
    <section aria-labelledby="${idp}-h" style="margin-bottom:16px;">
      <h2 id="${idp}-h" style="${h2}" tabindex="-1">${idp === 'ca-head' ? 'College' : 'Summary'}</h2>
      ${scopeNote ? `<p style="${sub}">${scopeNote}</p>` : ''}
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        ${tile(_caPc(m.done, m.n) + '%', 'completed the Digital IA', `${_caFmt(m.done)} of ${_caFmt(m.n)} learners. ${_caFmt(m.notDone)} still to complete it`)}
        ${tile(m.avg == null ? 'None' : esc(caLevelLabel(m.avg)), 'average level', m.withLevel ? `Across ${_caFmt(m.withLevel)} learners with a level` : '')}
        ${tile(_caPc(m.atL1, m.withLevel) + '%', 'at Level 1 or above', `${_caFmt(m.atL1)} of ${_caFmt(m.withLevel)}`)}
        ${tile(m.retook ? `${_caFmt(m.up)} of ${_caFmt(m.retook)}` : 'None yet', 'moved up a level on a retake', m.retook ? `${_caFmt(m.down)} moved down` : 'Shows once learners take it again')}
      </div>
    </section>
    ${m.focus ? `<section style="${card}border-left:6px solid var(--color-amber);" aria-labelledby="${idp}-f-h">
      <h2 id="${idp}-f-h" style="${h2}">Focus: ${esc(m.focus)}</h2>
      <p style="${sub}">The lowest of the five topics: average ${esc(caLevelLabel(ft.avg))}, with ${_caPc(ft.atL1, ft.n)}% at Level 1 or above (${_caFmt(ft.atL1)} of ${_caFmt(ft.n)}).</p>
      <p style="${sub}margin-bottom:0;"><strong>How to build it into the curriculum:</strong> ${esc(CA_TOPIC_TIP[m.focus])}</p>
    </section>` : `<section style="${card}"><h2 style="${h2}">Focus</h2><p style="${sub}">No topic results yet: the Century individual learners file is needed.</p></section>`}
    <section style="${card}" aria-labelledby="${idp}-t-h">
      <h2 id="${idp}-t-h" style="${h2}">The five topics</h2>
      <p style="${sub}">Latest attempt for each learner. Lowest first.</p>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Levels by topic</caption>
        <thead><tr><th scope="col" style="${th}">Topic</th><th scope="col" style="${th}">Learners</th><th scope="col" style="${th}">Average level</th><th scope="col" style="${th}">At Level 1 or above</th><th scope="col" style="${th}width:22%;">At Level 1 or above as a bar</th><th scope="col" style="${th}">Spread by level</th></tr></thead>
        <tbody>${CA_TOPICS.slice().sort((a, b) => (m.topics[a].avg ?? 99) - (m.topics[b].avg ?? 99)).map(t => { const x = m.topics[t], p = _caPc(x.atL1, x.n);
          return `<tr><th scope="row" style="${td}text-align:left;">${esc(t)}${t === m.focus ? ' <strong>(focus)</strong>' : ''}</th><td style="${td}">${_caFmt(x.n)}</td><td style="${td}">${x.avg == null ? 'None' : esc(caLevelLabel(x.avg))}</td>
            <td style="${td}">${p}%</td><td style="${td}">${bar(p, true)}</td><td style="${td}">${_caBands(x.dist, x.n) || 'None'}</td></tr>`; }).join('')}</tbody>
      </table></div>
    </section>
    <section style="${card}" aria-labelledby="${idp}-l-h">
      <h2 id="${idp}-l-h" style="${h2}">Overall levels</h2>
      ${dist.length ? `<div style="overflow-x:auto;"><table style="width:100%;max-width:760px;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Learners by overall level</caption>
        <thead><tr><th scope="col" style="${th}">Level</th><th scope="col" style="${th}">Learners</th><th scope="col" style="${th}">Share</th><th scope="col" style="${th}width:40%;">Share as a bar</th></tr></thead>
        <tbody>${dist.map(k => { const p = 100 * m.dist[k] / m.withLevel; return `<tr><th scope="row" style="${td}text-align:left;">${esc(k)}</th><td style="${td}">${_caFmt(m.dist[k])}</td><td style="${td}">${Math.round(p)}%</td><td style="${td}">${bar(p, caLevelScore(k) >= CA_L1)}</td></tr>`; }).join('')}</tbody>
      </table></div><p style="${sub}margin-top:8px;">Bars: amber for Entry level, teal for Level 1 and above. Typical time on the assessment: ${m.medMins == null ? 'not known' : Math.round(m.medMins) + ' minutes'}. ${_caFmt(m.rushed)} finished in under ${CA_RUSHED} minutes, so their level may be too low.</p>` : `<p style="${sub}">No levels yet.</p>`}
    </section>`;
}

// "E2 4%, E3 46%, L1 40%, L2 10%" from a sub-level count.
function _caBands(dist, n) {
  const b = {};
  for (const [k, v] of Object.entries(dist)) { const base = k.split(' ')[0]; b[base] = (b[base] || 0) + v; }
  return CA_BASES.filter(x => b[x]).map(x => `${x} ${_caPc(b[x], n)}%`).join(', ');
}

function _caCollegeView() {
  const all = _ca.data.learners, inS = caInScopeLearners();
  const outAreas = [...new Set(all.filter(L => !caInScope(L.area)).map(L => L.area))];
  const note = outAreas.length ? `For the Areas in scope. <strong>Out of scope: ${_iEsc(outAreas.sort().join(', '))}</strong> (${_caFmt(all.length - inS.length)} learners). Change this on the Areas view.` : 'Every Area is in scope. Change this on the Areas view.';
  return _caSummary(caMetrics(inS), 'ca-head', note);
}

function _caAreasView() {
  const { card, h2, sub, th, td } = _caSt, esc = _iEsc;
  const by = {}; for (const L of _ca.data.learners) (by[L.area] || (by[L.area] = [])).push(L);
  const rows = Object.entries(by).map(([code, list]) => { const m = caMetrics(list), prev = _caPrev(code);
    return { code, m, in: caInScope(code), name: _caAreaName(code), pDone: _caPc(m.done, m.n), change: prev ? _caPc(m.done, m.n) - _caPc(prev.done, prev.learners) : null }; });
  const S = { done: (a, b) => a.pDone - b.pDone, avg: (a, b) => (a.m.avg ?? -1) - (b.m.avg ?? -1), size: (a, b) => b.m.n - a.m.n, code: (a, b) => a.code.localeCompare(b.code) };
  rows.sort((a, b) => (a.in === b.in ? S[_ca.sort](a, b) : a.in ? -1 : 1));
  const hasPrev = rows.some(r => r.change != null);
  const sb = (k, l) => `<button type="button" class="btn btn--sm ${_ca.sort === k ? 'btn--primary' : 'btn--ghost'}" data-ca-sort="${k}" aria-pressed="${_ca.sort === k}">${l}</button>`;
  const anyOut = rows.some(r => !r.in);
  const detail = _ca.area && by[_ca.area] ? `<section style="${card}border:2px solid var(--color-navy);" aria-labelledby="ca-ad-h">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;">
        <h2 id="ca-ad-h" style="${h2}" tabindex="-1">${esc(_ca.area)}${_caAreaName(_ca.area) ? ': ' + esc(_caAreaName(_ca.area)) : ''}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn btn--secondary btn--sm" data-ca-learners="${esc(_ca.area)}">See these learners</button><button type="button" class="btn btn--ghost btn--sm" id="ca-ad-close">Close this Area</button></div>
      </div>
      ${caInScope(_ca.area) ? '' : `<p style="${sub}"><strong>This Area is out of scope</strong>, so it is not in the college figures.</p>`}
      ${_caSummary(caMetrics(by[_ca.area]), 'ca-ad')}
      ${_caProgTable(by[_ca.area])}
    </section>` : '';
  return detail + `<section style="${card}" aria-labelledby="ca-tbl-h">
      <h2 id="ca-tbl-h" style="${h2}" tabindex="-1">Areas</h2>
      <p style="${sub}">Untick <strong>In scope</strong> to leave an Area out of the college figures; tick it again to bring it back. Press an Area code to see its topics, focus and programmes.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <span id="ca-sort-l" style="font-size:var(--text-sm);font-weight:700;color:var(--color-navy);">Order by:</span>
        <div role="group" aria-labelledby="ca-sort-l" style="display:flex;gap:8px;flex-wrap:wrap;">${sb('done', 'Lowest completion first')}${sb('avg', 'Lowest average level first')}${sb('size', 'Most learners first')}${sb('code', 'Area code')}</div>
        ${anyOut ? '<button type="button" class="btn btn--secondary btn--sm" id="ca-all-in">Put every Area back in scope</button>' : ''}
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Digital Skills IA by Area. Each row has an In scope tick box.</caption>
        <thead><tr><th scope="col" style="${th}">In scope</th><th scope="col" style="${th}">Area</th><th scope="col" style="${th}">Learners</th><th scope="col" style="${th}">Completed</th>
          <th scope="col" style="${th}">Still to complete</th><th scope="col" style="${th}">Average level</th><th scope="col" style="${th}">At Level 1 or above</th><th scope="col" style="${th}">Focus topic</th>${hasPrev ? `<th scope="col" style="${th}">Completion change since last month</th>` : ''}</tr></thead>
        <tbody>${rows.map(r => { const off = !r.in, c = td + (off ? 'background:var(--color-light);' : ''), m = r.m;
          return `<tr>
            <td style="${c}"><input type="checkbox" id="ca-in-${esc(r.code)}" data-ca-scope="${esc(r.code)}" ${r.in ? 'checked' : ''} style="width:22px;height:22px;cursor:pointer;"><label for="ca-in-${esc(r.code)}" class="sr-only">${esc(r.code)} in scope</label></td>
            <th scope="row" style="${c}text-align:left;"><button type="button" class="btn btn--ghost btn--sm" data-ca-area="${esc(r.code)}" aria-label="Open ${esc(r.code)}${r.name ? ', ' + esc(r.name) : ''}">${esc(r.code)}</button>${r.name ? `<br><span style="font-weight:400;">${esc(r.name)}</span>` : ''}${off ? '<br><span style="font-size:var(--text-xs);font-weight:700;">Out of scope</span>' : ''}</th>
            <td style="${c}">${_caFmt(m.n)}</td><td style="${c}"><strong>${r.pDone}%</strong> (${_caFmt(m.done)})</td><td style="${c}">${_caFmt(m.notDone)}</td>
            <td style="${c}">${m.avg == null ? 'None' : esc(caLevelLabel(m.avg))}</td><td style="${c}">${m.withLevel ? `${_caPc(m.atL1, m.withLevel)}%` : 'None'}</td>
            <td style="${c}">${m.focus ? esc(m.focus) : 'None yet'}</td>
            ${hasPrev ? `<td style="${c}">${r.change == null ? 'New this month' : r.change === 0 ? 'No change' : `${r.change > 0 ? 'Up' : 'Down'} ${Math.abs(r.change)} points`}</td>` : ''}</tr>`; }).join('')}</tbody>
      </table></div>
    </section>`;
}

function _caProgTable(list) {
  const { h3, sub, th, td } = _caSt, esc = _iEsc, by = {};
  for (const L of list) (by[L.programme || 'No programme'] || (by[L.programme || 'No programme'] = [])).push(L);
  const rows = Object.entries(by).map(([p, l]) => ({ p, m: caMetrics(l), course: (l.find(x => x.course) || {}).course || '' })).sort((a, b) => _caPc(a.m.done, a.m.n) - _caPc(b.m.done, b.m.n));
  return `<h3 style="${h3}">Programmes</h3><p style="${sub}">Lowest completion first.</p>
    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
    <caption class="sr-only">Programmes in this Area</caption>
    <thead><tr><th scope="col" style="${th}">Programme</th><th scope="col" style="${th}">Learners</th><th scope="col" style="${th}">Completed</th><th scope="col" style="${th}">Still to complete</th><th scope="col" style="${th}">Average level</th><th scope="col" style="${th}">Focus topic</th></tr></thead>
    <tbody>${rows.map(r => `<tr><th scope="row" style="${td}text-align:left;">${esc(r.p)}${r.course ? `<br><span style="font-weight:400;">${esc(r.course)}</span>` : ''}</th><td style="${td}">${_caFmt(r.m.n)}</td><td style="${td}">${_caPc(r.m.done, r.m.n)}%</td><td style="${td}">${_caFmt(r.m.notDone)}</td><td style="${td}">${r.m.avg == null ? 'None' : esc(caLevelLabel(r.m.avg))}</td><td style="${td}">${esc(r.m.focus || 'None yet')}</td></tr>`).join('')}</tbody>
    </table></div>`;
}

function caFilterLearners(list, f) {
  const q = (f.q || '').toLowerCase().trim();
  return list.filter(L => (!f.area || L.area === f.area) && (!f.prog || L.programme === f.prog)
    && (!f.status || (f.status === 'done' ? L.done : f.status === 'not' ? !L.done : f.status === 'below' ? L.level != null && L.level < CA_L1 : f.status === 'rushed' ? L.mins != null && L.mins < CA_RUSHED : true))
    && (!f.weak || L.weakest === f.weak)
    && (!f.needs || (f.needs === 'ehcp' ? L.ehcp : f.needs === 'hn' ? L.highNeeds : L.ehcp || L.highNeeds))
    && (!q || L.name.toLowerCase().includes(q) || L.ws.includes(q)));
}

const CA_SHORT = { 'Being Safe and Responsible Online': 'Safe', 'Communicating': 'Comm.', 'Creating and Editing': 'Create', 'Transacting': 'Transact', 'Using Devices and Handling Information': 'Devices' };

function _caLearnersView() {
  const { card, h2, sub, th, td } = _caSt, esc = _iEsc, f = _ca.filters, all = _ca.data.learners;
  const areas = [...new Set(all.map(L => L.area))].sort();
  const progs = [...new Set(all.filter(L => !f.area || L.area === f.area).map(L => L.programme).filter(Boolean))].sort();
  const list = caFilterLearners(all, f).sort((a, b) => (a.done - b.done) || (a.level ?? -1) - (b.level ?? -1) || a.name.localeCompare(b.name));
  const sel = (id, label, key, opts) => `<div class="form-group" style="margin:0;"><label class="form-label" for="${id}">${label}</label><select id="${id}" class="form-input" data-ca-f="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${f[key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  const shown = list.slice(0, _ca.limit);
  const open = _ca.open && all.find(L => L.ws === _ca.open);
  return `${open ? _caLearnerCard(open) : ''}<section style="${card}" aria-labelledby="ca-lr-h">
    <h2 id="ca-lr-h" style="${h2}" tabindex="-1">Learners</h2>
    <p style="${sub}"><strong>This view shows names.</strong> Learner details are held in this browser tab only and are not saved. Not yet completed come first, then lowest level.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:12px;">
      <div class="form-group" style="margin:0;"><label class="form-label" for="ca-f-q">Name or WS number</label><input id="ca-f-q" class="form-input" type="search" data-ca-f="q" value="${esc(f.q)}" autocomplete="off"></div>
      ${sel('ca-f-area', 'Area', 'area', [['', 'All Areas']].concat(areas.map(a => [a, a + (_caAreaName(a) ? ', ' + _caAreaName(a) : '')])))}
      ${sel('ca-f-prog', 'Programme', 'prog', [['', 'All programmes']].concat(progs.map(p => [p, p])))}
      ${sel('ca-f-status', 'Show', 'status', [['', 'Everyone'], ['not', 'Not completed'], ['done', 'Completed'], ['below', 'Below Level 1'], ['rushed', `Under ${CA_RUSHED} minutes`]])}
      ${sel('ca-f-weak', 'Weakest topic', 'weak', [['', 'Any topic']].concat(CA_TOPICS.map(t => [t, t])))}
      ${sel('ca-f-needs', 'Support needs', 'needs', [['', 'Everyone'], ['any', 'EHCP or High Needs'], ['ehcp', 'EHCP'], ['hn', 'High Needs']])}
    </div>
    <p style="${sub}"><span role="status" aria-live="polite"><strong>${_caFmt(list.length)} learner${list.length === 1 ? '' : 's'}</strong> match.${list.length > shown.length ? ` Showing the first ${_caFmt(shown.length)}.` : ''}</span> <button type="button" class="btn btn--ghost btn--sm" id="ca-f-clear">Clear filters</button></p>
    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
      <caption class="sr-only">Learners. Topic columns: Safe is Being Safe and Responsible Online, Comm. is Communicating, Create is Creating and Editing, Transact is Transacting, Devices is Using Devices and Handling Information.</caption>
      <thead><tr><th scope="col" style="${th}">Learner</th><th scope="col" style="${th}">Area and programme</th><th scope="col" style="${th}">Completed</th><th scope="col" style="${th}">Overall</th>
        ${CA_TOPICS.map(t => `<th scope="col" style="${th}"><abbr title="${esc(t)}" style="text-decoration:none;">${CA_SHORT[t]}</abbr></th>`).join('')}<th scope="col" style="${th}">Weakest topic</th><th scope="col" style="${th}">Minutes</th></tr></thead>
      <tbody>${shown.map(L => `<tr>
        <th scope="row" style="${td}text-align:left;"><button type="button" class="btn btn--ghost btn--sm" data-ca-open="${esc(L.ws)}">${esc(L.name || 'No name')}</button><br><span style="font-weight:400;">${esc(L.ws)}${L.ehcp ? ', EHCP' : ''}${L.highNeeds ? ', High Needs' : ''}</span></th>
        <td style="${td}">${esc(L.area)}<br>${esc(L.programme)}</td><td style="${td}">${L.done ? 'Yes' : '<strong>Not yet</strong>'}</td><td style="${td}">${esc(caLevelLabel(L.level)) || 'None'}</td>
        ${CA_TOPICS.map(t => `<td style="${td}">${esc(caLevelLabel(L.topics[t])) || 'None'}</td>`).join('')}
        <td style="${td}">${esc(L.weakest || 'None')}</td><td style="${td}">${L.mins == null ? 'None' : Math.round(L.mins)}${L.mins != null && L.mins < CA_RUSHED ? ' (rushed)' : ''}</td></tr>`).join('')}</tbody>
    </table></div>
    ${list.length > shown.length ? `<button type="button" class="btn btn--secondary btn--sm" id="ca-more" style="margin-top:12px;">Show ${_caFmt(Math.min(100, list.length - shown.length))} more</button>` : ''}
  </section>`;
}

function _caLearnerCard(L) {
  const { card, h2, h3, sub, th, td } = _caSt, esc = _iEsc, a = L.latestAtt, f = L.firstAtt;
  const both = a && f && a !== f;
  return `<section style="${card}border:2px solid var(--color-navy);" aria-labelledby="ca-lc-h">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;"><h2 id="ca-lc-h" style="${h2}" tabindex="-1">${esc(L.name || 'No name')} (${esc(L.ws)})</h2><button type="button" class="btn btn--ghost btn--sm" id="ca-lc-close">Close</button></div>
    <p style="${sub}">${esc(L.area)}${_caAreaName(L.area) ? ', ' + esc(_caAreaName(L.area)) : ''}. ${esc(L.programme)}${L.course ? ', ' + esc(L.course) : ''}.${L.age ? ' Age band ' + esc(L.age) + '.' : ''}${L.ehcp ? ' <strong>EHCP.</strong>' : ''}${L.highNeeds ? ' <strong>High Needs.</strong>' : ''}</p>
    ${!L.done ? `<p style="${sub}"><strong>Has not completed the Digital IA yet.</strong></p>` : `
    <p style="${sub}">Overall level <strong>${esc(caLevelLabel(L.level)) || 'not given'}</strong>${L.attempts ? `, ${L.attempts.length} attempt${L.attempts.length === 1 ? '' : 's'}` : ''}${L.change != null ? `, ${L.change > 0 ? 'up' : L.change < 0 ? 'down' : 'no change'} since the first attempt` : ''}.${L.mins != null ? ` Latest attempt took ${Math.round(L.mins)} minutes${L.mins < CA_RUSHED ? ', which is rushed, so the level may be too low' : ''}.` : ''}</p>
    ${a ? `<div style="overflow-x:auto;"><table style="width:100%;max-width:760px;border-collapse:collapse;font-size:var(--text-sm);">
      <caption class="sr-only">Topic levels for this learner</caption>
      <thead><tr><th scope="col" style="${th}">Topic</th>${both ? `<th scope="col" style="${th}">First attempt</th>` : ''}<th scope="col" style="${th}">Latest attempt</th></tr></thead>
      <tbody>${CA_TOPICS.map(t => `<tr><th scope="row" style="${td}text-align:left;">${esc(t)}${t === L.weakest ? ' <strong>(weakest)</strong>' : ''}</th>${both ? `<td style="${td}">${esc(caLevelLabel(f.topics[t])) || 'None'}</td>` : ''}<td style="${td}">${esc(caLevelLabel(a.topics[t])) || 'None'}</td></tr>`).join('')}</tbody>
    </table></div>
    ${a.well ? `<h3 style="${h3}">Answered well</h3><p style="${sub}">${esc(a.well)}</p>` : ''}
    ${a.focus ? `<h3 style="${h3}">Needs focus</h3><p style="${sub}">${esc(a.focus)}</p>` : ''}
    ${L.weakest ? `<h3 style="${h3}">Next step</h3><p style="${sub}">${esc(CA_TOPIC_TIP[L.weakest])}</p>` : ''}` : `<p style="${sub}">No topic results: this learner was not found in the Century individual learners file.</p>`}`}
  </section>`;
}

function _caAreaName(code) {
  const list = (window.DPC_DATA && window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || [];
  const a = list.find(x => String(x.areaCode || x.code || '').toUpperCase() === code);
  return a ? (a.areaName || a.name || '') : '';
}

function _caWire(host) {
  host.querySelectorAll('[data-ca-tab]').forEach(b => b.addEventListener('click', () => { _ca.tab = b.dataset.caTab; _caRender(); host.querySelector(`[data-ca-tab="${_ca.tab}"]`)?.focus(); }));
  host.querySelectorAll('[data-ca-scope]').forEach(cb => cb.addEventListener('change', () => {
    const code = cb.dataset.caScope, before = caMetrics(caInScopeLearners());
    if (cb.checked) delete caStore().scope[code]; else caStore().scope[code] = false;
    _inspMarkDirty();
    const after = caMetrics(caInScopeLearners());
    _caRender(`ca-in-${code}`);
    _caSay(`${code} is now ${cb.checked ? 'in' : 'out of'} scope. College completion ${_caPc(before.done, before.n)}% to ${_caPc(after.done, after.n)}%, ${_caFmt(after.n)} learners in scope.`);
  }));
  host.querySelector('#ca-all-in')?.addEventListener('click', () => { caStore().scope = {}; _inspMarkDirty(); _caRender('ca-tbl-h'); _caSay('Every Area is back in scope.'); });
  host.querySelectorAll('[data-ca-sort]').forEach(b => b.addEventListener('click', () => { _ca.sort = b.dataset.caSort; _caRender(); host.querySelector(`[data-ca-sort="${_ca.sort}"]`)?.focus(); }));
  host.querySelectorAll('[data-ca-area]').forEach(b => b.addEventListener('click', () => { _ca.area = b.dataset.caArea; _caRender('ca-ad-h'); }));
  host.querySelector('#ca-ad-close')?.addEventListener('click', () => { const a = _ca.area; _ca.area = null; _caRender(); host.querySelector(`[data-ca-area="${a}"]`)?.focus(); });
  host.querySelectorAll('[data-ca-learners]').forEach(b => b.addEventListener('click', () => { Object.assign(_ca.filters, { area: b.dataset.caLearners, prog: '' }); _ca.tab = 'learners'; _ca.limit = 100; _caRender('ca-lr-h'); }));
  host.querySelectorAll('[data-ca-f]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    const k = el.dataset.caF; _ca.filters[k] = el.value; if (k === 'area') _ca.filters.prog = ''; _ca.limit = 100;
    const pos = el.tagName === 'INPUT' ? el.selectionStart : null; _caRender(el.id);
    const n = document.getElementById(el.id); if (n && pos != null && n.setSelectionRange) n.setSelectionRange(pos, pos);
  }));
  host.querySelector('#ca-f-clear')?.addEventListener('click', () => { _ca.filters = { area: '', prog: '', status: '', weak: '', q: '', needs: '' }; _caRender('ca-f-q'); });
  host.querySelector('#ca-more')?.addEventListener('click', () => { _ca.limit += 100; _caRender('ca-lr-h'); });
  host.querySelectorAll('[data-ca-open]').forEach(b => b.addEventListener('click', () => { _ca.open = b.dataset.caOpen; _caRender('ca-lc-h'); }));
  host.querySelector('#ca-lc-close')?.addEventListener('click', () => { const w = _ca.open; _ca.open = null; _caRender(); host.querySelector(`[data-ca-open="${w}"]`)?.focus(); });
  host.querySelector('#ca-folder')?.addEventListener('click', () => _caLoad(caFromFolder));
  const f = host.querySelector('#ca-file');
  host.querySelector('#ca-pick')?.addEventListener('click', () => f.click());
  f?.addEventListener('change', async () => { const files = [...(f.files || [])]; f.value = ''; if (files.length) await _caLoad(() => caReadFiles(files)); });
}

// For the Digital Lead report: this tab only.
function caLearnersFor(code) { return ((_ca.data && _ca.data.learners) || []).filter(L => L.area === code); }

if (typeof module !== 'undefined' && module.exports) module.exports = { caLevelScore, caLevelLabel, caKindOf, caParseArea, caParseStudent, caParseCentury, caJoin, caMetrics, caFilterLearners, caStore, caInScope, initCenturyAreas };
