// DPC Hub · js/dai-plans-export.js · v1.2 · 15/12/26 · two Heads still sharing initials after the first-name letter (DaB) get their first area code added (DaB-HAC, DaB-PSF)
// v1.1 · 15/12/26 · a Head with plans for different areas keeps each one (otherPlans), with its own progress and loops; baseline only when an earlier plan names the same area
// v1.0 · 15/12/26 · Area Action Plans for Claude and for sharing: impact and follow-up fields, one cleaned copy covering every Head (Claude/plans-for-claude.json, refreshed after each save, or downloaded), and an all-Heads Word report
//
// Why: Claude helps plan follow-ups after DA&I and Inclusive practice
// training, close loops and capture impact. Claude is not a college data
// processor, so it only sees a cleaned, area-level copy. The Hub stays
// the master; Claude sends changes back through the From Claude inbox.
// Brief: GWC25/Files 08-platforms/dpc-hub/planning/action-plans/ACTION_PLANS_BRIEF.md
//
// The copy holds, per Head (initials): the areas they lead, the newest
// plan (position, strengths, gaps, actions, milestones, status, notes,
// impact fields, evidence type/date/title), the earliest plan as the
// baseline, and area confidence where 5 or more people answered.
// It never holds full names, emails, who fixed each resource, evidence
// notes or links, staff linked to evidence, or any person-level score.
// Every text field goes through _dpeClean (staff names to initials, then
// the notes import's full-name and email check).
//
// Impact fields live with each action's or milestone's progress in
// data-dai.json planStatus["AREA|action:<id>" | "AREA|m<n>"].impact:
//   { baseline, success, followUp (YYYY-MM-DD), evidence, effect }
//
// Public: DAI_IMPACT_FIELDS, daiPlanImpact(areaCode, key), daiPlanSetImpact(areaCode, key, field, value),
//         daiPlanImpactSectionHTML(areaCode, plan), daiPlansPack(), daiPlansQueueSync(delay),
//         daiPlansExportPanelHTML(), daiPlansExportWire(root)

const DAI_IMPACT_FIELDS = Object.freeze([
  { id: 'baseline', label: 'Baseline', hint: 'Where the area is now, and where that comes from (Health Check, audit, plan).' },
  { id: 'success',  label: 'Success looks like', hint: 'Something you could see or count, not "staff more confident".' },
  { id: 'followUp', label: 'Follow-up date', hint: 'When you next check in. Left empty, the copy for Claude suggests 21 days after the latest training for the area.', type: 'date' },
  { id: 'evidence', label: 'Evidence planned', hint: 'What would show it happened: a learning walk, a resource, learner voice.' },
  { id: 'effect',   label: 'Effect on learners', hint: 'Write this when the loop closes.' },
]);
const DPE_FILE = 'plans-for-claude.json';
const DPE_DIR = 'Claude';
const DPE_FOLLOW_DAYS = 21;
const DPE_MIN_GROUP = 5; // area confidence only where at least this many answered

// ── Impact fields ─────────────────────────────────────────────
function daiPlanImpact(areaCode, key) { return (_dplStatus(areaCode, key).impact) || {}; }
function daiPlanSetImpact(areaCode, key, field, value) {
  const cur = { ...daiPlanImpact(areaCode, key) };
  const v = String(value == null ? '' : value).trim();
  if (v) cur[field] = v; else delete cur[field];
  _dplSetStatus(areaCode, key, { impact: cur });
}

function daiPlanImpactSectionHTML(areaCode, p) {
  const items = [];
  DAI_PLAN_ACTIONS.forEach(a => {
    const x = p.actions.find(y => y.id === a.id) || {};
    if (x.where || x.what || x.how || x.name) items.push({ key: 'action:' + a.id, label: a.label + (x.name ? `: ${x.name}` : ''), status: _dplStatus(areaCode, 'action:' + a.id).status || 'Not started' });
  });
  p.milestones.filter(m => m.date || m.dateText || m.willBeTrue).forEach(m => items.push({ key: 'm' + m.n, label: `Milestone ${m.n}${m.willBeTrue ? `: ${String(m.willBeTrue).slice(0, 80)}` : ''}`, status: _dplMilestoneState(areaCode, m) }));
  if (!items.length) return '';
  const blocks = items.map((it, i) => {
    const imp = daiPlanImpact(areaCode, it.key);
    const filled = DAI_IMPACT_FIELDS.filter(f => imp[f.id]).length;
    const fields = DAI_IMPACT_FIELDS.map(f => {
      const id = `dpl-imp-${i}-${f.id}`, hid = `${id}-h`;
      const ctl = f.type === 'date'
        ? `<input id="${id}" type="date" class="form-input" value="${_daiEsc(imp[f.id] || '')}" aria-describedby="${hid}" data-dpl-imp="${_daiEsc(it.key)}" data-dpl-imp-field="${f.id}" data-dpl-area="${_daiEsc(areaCode)}" style="min-height:44px;max-width:220px;">`
        : `<textarea id="${id}" class="form-textarea" rows="2" aria-describedby="${hid}" data-dpl-imp="${_daiEsc(it.key)}" data-dpl-imp-field="${f.id}" data-dpl-area="${_daiEsc(areaCode)}" style="font-size:var(--text-sm);">${_daiEsc(imp[f.id] || '')}</textarea>`;
      return `<div class="form-group" style="margin-bottom:var(--space-sm);"><label class="form-label form-label--optional" for="${id}">${f.label}</label>
        <p id="${hid}" style="font-size:var(--text-xs);color:var(--color-muted);margin:0 0 4px;">${f.hint}</p>${ctl}</div>`;
    }).join('');
    return `<details style="border:1px solid var(--color-border);border-radius:var(--radius-sm);padding:var(--space-sm) var(--space-md);margin-bottom:var(--space-sm);">
      <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--font-bold);color:var(--color-navy);min-height:24px;">${_daiEsc(it.label)} <span style="font-weight:normal;color:var(--color-slate);">(${_daiEsc(it.status)}; ${filled} of ${DAI_IMPACT_FIELDS.length} impact fields)</span></summary>
      <div style="margin-top:var(--space-sm);max-width:70ch;">${fields}</div></details>`;
  }).join('');
  return `${_dplH(4, 'Impact and follow-up')}
    <p style="font-size:var(--text-sm);color:var(--color-muted);max-width:75ch;margin-bottom:var(--space-sm);">Fill these in as you go, so each loop closes with its evidence and its effect on learners. They save as you leave each box, and travel with the plan in the copy for Claude and the all-Heads report.</p>
    ${blocks}`;
}

// ── Name check ────────────────────────────────────────────────
// Words that are also people's names but usually mean something else.
const DPE_NOT_NAMES = new Set(('will may mark grace hope joy faith rose june bill pat sue dawn summer amber ruby frank sky lee page hall wood king green brown white black young long rich north west south east bell hill ward reading head lead art music read write open clinic clinics team staff area areas plan plans digital learner learners college term week monday tuesday wednesday thursday friday april august january february march october november december september immersive reader accessibility checker teams forms word excel powerpoint onedrive sharepoint copilot canvas century moodle class level').split(' '));

function _dpeNameIndex() {
  const D = window.DPC_DATA || {};
  const names = new Set();
  const add = n => { const s = String(n || '').trim(); if (s && /\s/.test(s)) names.add(s.replace(/\s+/g, ' ')); };
  ((D.staff && D.staff.staff) || []).forEach(s => add(s.name));
  _daiAreaList().forEach(a => { _dplPeople(a.hoaName).forEach(add); _dplPeople(a.dlName).forEach(add); });
  daiHeads().forEach(h => _dplPeople(h.name).forEach(add));
  (_daiStore().expected || []).forEach(e => add(e.name));
  add('Graeme Wright');
  const areaWords = new Set();
  _daiAreaList().forEach(a => String(a.areaName || '').toLowerCase().split(/[^a-z]+/).forEach(w => w && areaWords.add(w)));
  const full = [], single = new Set();
  names.forEach(n => {
    const words = n.split(' ').filter(w => /^[A-Za-z'’-]+$/.test(w));
    if (words.length < 2) return;
    const esc = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    full.push({ re: new RegExp(`\\b${esc}\\b`, 'gi'), ini: words.map(w => w[0].toUpperCase()).join(''), len: n.length });
    words.forEach(w => { const k = w.toLowerCase(); if (k.length >= 3 && !DPE_NOT_NAMES.has(k) && !areaWords.has(k)) single.add(k); });
  });
  full.sort((a, b) => b.len - a.len);
  return { full, single, areaNames: _daiAreaList().map(a => a.areaName || '') };
}

function _dpeClean(text, idx, tally) {
  let s = String(text == null ? '' : text).trim();
  if (!s) return '';
  idx.full.forEach(f => { s = s.replace(f.re, () => { tally.names++; return f.ini; }); });
  s = s.replace(/\b[A-Z][a-z'’-]{2,}\b/g, w => {
    if (!idx.single.has(w.toLowerCase().replace(/['’-]s$/, ''))) return w;
    tally.names++; return '[name]';
  });
  const before = s;
  if (typeof niInitialiseNames === 'function') s = niInitialiseNames(s, idx.areaNames);
  s = s.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email removed]');
  s = s.replace(/https?:\/\/\S+/g, '[link removed]');
  if (s !== before) tally.other++;
  return s;
}

// Head initials; two Heads with the same initials get the next letter of
// the first name (NiD), as in the Files repository's convention.
function _dpeHeadIds(heads) {
  const base = heads.map(h => _dplInitials(h.name) || '?');
  const count = new Map();
  base.forEach(b => count.set(b, (count.get(b) || 0) + 1));
  const first = heads.map((h, i) => {
    if (count.get(base[i]) < 2) return base[i];
    const w = String(h.name || '').trim().split(/\s+/);
    return w.length >= 2 && w[0].length >= 2 ? w[0][0].toUpperCase() + w[0][1].toLowerCase() + w.slice(1).map(x => x[0].toUpperCase()).join('') : base[i];
  });
  // Still the same (DaB and DaB): add the Head's first area code.
  const again = new Map();
  first.forEach(b => again.set(b, (again.get(b) || 0) + 1));
  return heads.map((h, i) => again.get(first[i]) < 2 ? first[i] : `${first[i]}-${(h.codes || [])[0] || i + 1}`);
}

// ── The pack ──────────────────────────────────────────────────
function _dpeAddDays(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }

// A plan can name several areas; progress is recorded per area tab. Use
// the newest status, and the newest value of each impact field.
function _dpeStatus(p, key) {
  const recs = daiPlanAreas(p).map(c => _dplStatus(c, key)).filter(r => r && r.updated).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  const out = { status: '', note: '', impact: {} };
  recs.forEach(r => {
    if (!out.status && r.status) out.status = r.status;
    if (!out.note && r.note) out.note = r.note;
    Object.keys(r.impact || {}).forEach(k => { if (!out.impact[k] && r.impact[k]) out.impact[k] = r.impact[k]; });
  });
  return out;
}
function _dpeEvidence(p, key) {
  if (typeof daiEvidenceFor !== 'function') return [];
  const seen = new Set(), out = [];
  daiPlanAreas(p).forEach(c => daiEvidenceFor(c, key).forEach(e => { if (!seen.has(e.id)) { seen.add(e.id); out.push(e); } }));
  return out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
function _dpeLatestTraining(p) {
  const ev = _dpeEvidence(p, null).filter(e => e.type === 'training' && e.date);
  return ev.length ? ev[0].date : '';
}

function daiPlansPack() {
  const idx = _dpeNameIndex();
  const tally = { names: 0, other: 0 };
  const C = t => _dpeClean(t, idx, tally);
  const today = todayISO(), soon = _dpeAddDays(today, 14);
  const hs = daiPlanHeadStats();
  const ids = _dpeHeadIds(hs.heads);
  const areaName = new Map(_daiAreaList().map(a => [a.areaCode, a.areaName]));
  let conf = new Map();
  try { if (_daiStore().responses.length) conf = new Map(_daiCompute().areas.map(a => [a.code, a])); } catch (e) { /* no responses */ }
  const confFor = code => {
    const a = conf.get(code);
    if (!a) return null;
    const n = Math.max(a.registered || 0, a.reflections || 0);
    if (n < DPE_MIN_GROUP) return { note: `Fewer than ${DPE_MIN_GROUP} responses, not shown` };
    return { registered: a.registered, reflections: a.reflections, before: a.before == null ? null : Math.round(a.before * 10) / 10, after: a.after == null ? null : Math.round(a.after * 10) / 10, weakest: a.weakest || '' };
  };
  const loops = [], due = [];
  const evOut = list => list.map(e => ({ type: e.type, date: e.date || '', title: C(e.title) }));

  const planOut = (p, headId, withProgress) => {
    const lastTraining = _dpeLatestTraining(p);
    const actions = DAI_PLAN_ACTIONS.map(a => {
      const x = p.actions.find(y => y.id === a.id) || {};
      if (!x.where && !x.what && !x.how && !x.name) return null;
      const out = { id: a.id, focus: a.label, name: C(x.name), now: C(x.where), do: C(x.what), know: C(x.how) };
      if (!withProgress) return out;
      const st = _dpeStatus(p, 'action:' + a.id);
      out.status = st.status || 'Not started';
      out.note = C(st.note);
      out.impact = Object.fromEntries(DAI_IMPACT_FIELDS.map(f => [f.id, f.id === 'followUp' ? (st.impact.followUp || '') : C(st.impact[f.id])]));
      if (!out.impact.followUp && out.status !== 'Done' && lastTraining) { out.impact.followUp = _dpeAddDays(lastTraining, DPE_FOLLOW_DAYS); out.followUpSuggested = true; }
      out.evidence = evOut(_dpeEvidence(p, 'action:' + a.id));
      if (out.status !== 'Done') {
        loops.push({ head: headId, areas: daiPlanAreas(p), item: a.label });
        if (out.impact.followUp && out.impact.followUp <= soon) due.push({ head: headId, areas: daiPlanAreas(p), item: a.label, date: out.impact.followUp, suggested: !!out.followUpSuggested });
      }
      return out;
    }).filter(Boolean);
    const milestones = p.milestones.filter(m => m.date || m.dateText || m.willBeTrue).map(m => {
      const out = { n: m.n, date: m.date || '', when: m.date ? '' : (m.dateText || ''), willBeTrue: C(m.willBeTrue), evidenceNamed: C(m.evidence) };
      if (!withProgress) return out;
      const st = _dpeStatus(p, 'm' + m.n);
      out.status = st.status || (m.date && m.date < today ? 'Past date, not recorded' : 'Not due yet');
      out.note = C(st.note);
      out.impact = Object.fromEntries(DAI_IMPACT_FIELDS.map(f => [f.id, f.id === 'followUp' ? (st.impact.followUp || '') : C(st.impact[f.id])]));
      out.evidence = evOut(_dpeEvidence(p, 'm' + m.n));
      if (!['Met', 'Missed'].includes(out.status)) {
        loops.push({ head: headId, areas: daiPlanAreas(p), item: `Milestone ${m.n}` });
        const d = out.impact.followUp || m.date;
        if (d && d <= soon) due.push({ head: headId, areas: daiPlanAreas(p), item: `Milestone ${m.n}`, date: d, suggested: false });
      }
      return out;
    });
    const base = {
      dateCompleted: p.dateCompleted || String(p.when || '').slice(0, 10),
      areasNamed: daiPlanAreas(p),
      completedBy: _dplInitials(daiPlanCompletedBy(p)) || '',
      completedByTheHead: daiPlanWhoState(p),
      source: p.importId ? 'Claude notes (Word plan)' : 'Forms',
      position: C(p.position), strengths: C(p.strengths), gaps: C(p.gaps), teamSaid: C(p.teamSaid), takingNext: C(p.takingNext),
      actions, milestones,
    };
    if (!withProgress) return base;
    return { ...base,
      fixed: (p.fixed || []).map(f => f.resource ? { resource: C(f.resource), fix: C(f.fix) } : { resource: '', fix: C(f.line) }),
      blockers: C(p.blockers), support: C(p.support), qip: C(p.qip),
      planEvidence: evOut(_dpeEvidence(p, 'plan')),
      lastTraining: lastTraining || '' };
  };

  const heads = hs.heads.map((h, i) => {
    const plans = h.plans.slice().sort((a, b) => String(b.dateCompleted || b.when || '').localeCompare(String(a.dateCompleted || a.when || '')));
    // Newest plan for each set of areas is current; an older plan naming
    // an area already covered is an earlier version (the baseline).
    const current = [], seen = new Set();
    plans.forEach(p => { const a = daiPlanAreas(p); if (!a.length ? !current.length : a.some(c => !seen.has(c))) { current.push(p); a.forEach(c => seen.add(c)); } });
    const lead = current[0];
    const earlier = lead ? plans.filter(p => !current.includes(p) && daiPlanAreas(p).some(c => daiPlanAreas(lead).includes(c))) : [];
    return {
      head: ids[i],
      codes: h.codes.slice(),
      areas: h.codes.map(c => ({ code: c, name: areaName.get(c) || areaName.get(c.replace(/\d+$/, '')) || '', confidence: confFor(c) || confFor(c.replace(/\d+$/, '')) })),
      hasPlan: h.done,
      versions: lead ? 1 + earlier.length : 0,
      plan: lead ? planOut(lead, ids[i], true) : null,
      otherPlans: current.slice(1).map(p => planOut(p, ids[i], true)),
      baseline: earlier.length ? planOut(earlier[earlier.length - 1], ids[i], false) : null,
    };
  });
  const counted = new Set(hs.codes.map(c => c.code));
  due.sort((a, b) => a.date.localeCompare(b.date));
  return {
    format: 'dpc-hub-plans v1',
    createdAt: today,
    about: 'Area Action Plans by Head. Initials only, area level only. The DPC Hub is the master copy; send changes back through the From Claude inbox.',
    summary: {
      headsTotal: hs.headsTotal, headsDone: hs.headsDone, areasTotal: hs.codesTotal, areasCovered: hs.codesDone,
      openLoops: loops.length, followUpsDue: due,
      headsWithoutPlan: heads.filter(h => !h.hasPlan).map(h => ({ head: h.head, codes: h.codes })),
      areasWithoutHead: _daiAreaList().filter(a => !counted.has(a.areaCode)).map(a => a.areaCode),
      plansWithNoHead: hs.unheaded.length,
    },
    heads,
    check: { namesReplaced: tally.names, otherChanges: tally.other, minGroup: DPE_MIN_GROUP },
  };
}

// ── Copy in OneDrive for Claude ───────────────────────────────
let _dpeTimer = null, _dpeSig = null, _dpeLast = null;
function daiPlansQueueSync(delay) {
  clearTimeout(_dpeTimer);
  _dpeTimer = setTimeout(_dpeSync, delay == null ? 9000 : delay);
}
async function _dpeSync() {
  if (typeof hasFolderAccess !== 'function' || !hasFolderAccess() || typeof saveBytesToFolder !== 'function') return;
  if (!(_daiStore().plans || []).length) return;
  try {
    const pack = daiPlansPack();
    const body = JSON.stringify(pack, null, 1);
    const sig = body.replace(/"createdAt": "[^"]*",?/, '');
    if (sig === _dpeSig) return;
    await saveBytesToFolder(DPE_FILE, new TextEncoder().encode(body + '\n'), DPE_DIR);
    _dpeSig = sig;
    _dpeLast = { at: new Date().toISOString(), heads: pack.summary.headsDone, names: pack.check.namesReplaced };
  } catch (e) { _dpeLast = { error: true, at: new Date().toISOString() }; }
}

// ── Panel on the Area plans tab ───────────────────────────────
function daiPlansExportPanelHTML() {
  const last = _dpeLast && !_dpeLast.error
    ? `Last copy saved to your OneDrive folder at ${new Date(_dpeLast.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`
    : _dpeLast && _dpeLast.error ? 'The last copy could not be saved to the folder. It will try again after the next save.'
    : 'A copy is saved to your OneDrive folder (Claude/plans-for-claude.json) after each save while the folder is connected.';
  return `<details style="border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-md);margin-bottom:var(--space-lg);background:var(--color-white);">
    <summary style="cursor:pointer;font-size:var(--text-base);font-weight:var(--font-bold);color:var(--color-navy);min-height:24px;">Share all plans: Word report and copy for Claude</summary>
    <p style="font-size:var(--text-sm);max-width:75ch;margin:var(--space-sm) 0;">One run covers every Head. Both use initials only and area-level detail: names are swapped for initials, emails and links are removed, and area confidence is shown only where ${DPE_MIN_GROUP} or more people answered.</p>
    <p style="font-size:var(--text-sm);color:var(--color-slate);max-width:75ch;">${last}</p>
    <div style="display:flex;flex-wrap:wrap;gap:var(--space-sm);margin-top:var(--space-sm);">
      <button type="button" class="btn btn--primary" data-dpe-word style="min-height:44px;">Download all-Heads report (Word)</button>
      <button type="button" class="btn btn--secondary" data-dpe-json style="min-height:44px;">Download copy for Claude</button>
      <button type="button" class="btn btn--secondary" data-dpe-save style="min-height:44px;">Save copy to the folder now</button>
    </div>
    <p id="dpe-msg" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-teal);min-height:1.5em;margin-top:var(--space-sm);"></p>
  </details>`;
}
function daiPlansExportWire(root) {
  const msg = t => { const m = root.querySelector('#dpe-msg'); if (m) m.textContent = t; };
  const checkLine = pk => `${pk.check.namesReplaced} name${pk.check.namesReplaced === 1 ? '' : 's'} swapped for initials or [name]; ${pk.check.otherChanges} other field${pk.check.otherChanges === 1 ? '' : 's'} tidied by the full-name and email check.`;
  root.querySelector('[data-dpe-json]')?.addEventListener('click', () => {
    try {
      const pk = daiPlansPack();
      const blob = new Blob([JSON.stringify(pk, null, 1) + '\n'], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = DPE_FILE; a.click(); URL.revokeObjectURL(a.href);
      msg(`Copy downloaded: ${pk.summary.headsDone} of ${pk.summary.headsTotal} Heads with a plan. ${checkLine(pk)}`);
    } catch (e) { msg('The copy could not be built: ' + (e.message || e)); }
  });
  root.querySelector('[data-dpe-save]')?.addEventListener('click', async () => {
    if (typeof hasFolderAccess !== 'function' || !hasFolderAccess()) { msg('The OneDrive folder is not connected. Connect it, or use Download copy for Claude.'); return; }
    _dpeSig = null;
    await _dpeSync();
    msg(_dpeLast && !_dpeLast.error ? `Saved to Claude/${DPE_FILE} in your OneDrive folder.` : 'The copy could not be saved to the folder.');
  });
  root.querySelector('[data-dpe-word]')?.addEventListener('click', () => {
    if (typeof window.docx === 'undefined') { msg('The Word library did not load. Refresh the Hub and try again.'); return; }
    try { const pk = daiPlansPack(); _dpeWord(window.docx, pk); msg(`Report downloaded: ${pk.heads.length} Heads. ${checkLine(pk)}`); }
    catch (e) { msg('The report could not be built: ' + (e.message || e)); }
  });
}

// ── Word: all Heads in one document ───────────────────────────
function _dpeWord(docx, pk) {
  const { Document } = docx;
  const H = t => _repDocSectionHeading(docx, t);
  const H2 = t => { const { Paragraph, TextRun, HeadingLevel } = docx; return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, children: [new TextRun(t)] }); };
  const P = (t, o) => _repDocPara(docx, t, o);
  const B = items => _repDocBullets(docx, items);
  const T = (h, r, w) => _repDocTable(docx, h, r, w);
  const fd = iso => iso ? (_daiFmtDate(iso) || iso) : '';
  const s = pk.summary, out = [];
  out.push(_repDocTitle(docx, 'Area Action Plans: all Heads'));
  out.push(P(`Prepared ${fd(pk.createdAt)} from the DPC Hub. Initials only, area-level detail only.`, { italics: true, spacing: { after: 200 } }));

  out.push(H('Summary'));
  out.push(...B([
    `Heads who have completed a plan: ${s.headsDone} of ${s.headsTotal}.`,
    `Areas covered by their Head's plan: ${s.areasCovered} of ${s.areasTotal}.`,
    `Open loops (actions not done, milestones not met or missed): ${s.openLoops}.`,
    `Follow-ups due in the next 14 days or overdue: ${s.followUpsDue.length}.`,
    s.headsWithoutPlan.length ? `Heads without a plan: ${s.headsWithoutPlan.map(h => `${h.head} (${h.codes.join(', ')})`).join('; ')}.` : 'Every Head has a plan.',
    s.areasWithoutHead.length ? `Areas not under any Head: ${s.areasWithoutHead.join(', ')}.` : 'Every area sits under a Head.',
  ]));
  if (s.followUpsDue.length) {
    out.push(H('Follow-ups due'));
    out.push(T(['Date', 'Head', 'Areas', 'Item'], s.followUpsDue.map(d => [fd(d.date) + (d.suggested ? ' (suggested)' : ''), d.head, d.areas.join(', '), d.item]), [2200, 1200, 2400, 3200]));
  }

  pk.heads.forEach(h => {
    out.push(H(`${h.head}: ${h.codes.join(', ') || 'no codes'}`));
    const confLines = h.areas.filter(a => a.confidence).map(a => a.confidence.note ? `${a.code}: ${a.confidence.note}.` : `${a.code}: confidence ${a.confidence.before ?? 'n/a'} at registration, ${a.confidence.after ?? 'n/a'} across elements (of 5); weakest element ${a.confidence.weakest || 'not known'}.`);
    if (!h.plan) { out.push(P('No Area Action Plan yet.')); if (confLines.length) out.push(...B(confLines)); return; }
    if (confLines.length) out.push(...B(confLines));
    [h.plan].concat(h.otherPlans || []).forEach((p, k) => _dpeWordPlan(docx, out, p, k === 0 ? h.versions : 1, (h.otherPlans || []).length ? `Plan for ${p.areasNamed.join(', ') || 'no area'}` : ''));
  });
  _dpeWordEnd(docx, out, pk);
}
function _dpeWordPlan(docx, out, p, versions, title) {
  const H2 = t => { const { Paragraph, TextRun, HeadingLevel } = docx; return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, children: [new TextRun(t)] }); };
  const P = (t, o) => _repDocPara(docx, t, o);
  const B = items => _repDocBullets(docx, items);
  const T = (h, r, w) => _repDocTable(docx, h, r, w);
  const fd = iso => iso ? (_daiFmtDate(iso) || iso) : '';
  {
    if (title) out.push(H2(title));
    out.push(P(`Plan completed ${fd(p.dateCompleted) || 'undated'}${p.completedBy ? ` by ${p.completedBy}` : ''}${p.completedByTheHead === 'other' ? ' (not the Head)' : ''}. ${versions > 1 ? 'An earlier version is kept as the baseline.' : ''}`));
    if (p.position) out.push(P(`Health Check position: ${p.position}`));
    if (p.takingNext) out.push(P(`Taking next: ${p.takingNext}`));
    if (p.actions.length) {
      out.push(H2('Actions'));
      out.push(T(['Focus', 'What we will do', 'Status', 'Follow-up', 'Success looks like', 'Evidence'],
        p.actions.map(a => [a.focus + (a.name ? `: ${a.name}` : ''), a.do || '', a.status, a.impact.followUp ? fd(a.impact.followUp) + (a.followUpSuggested ? ' (suggested)' : '') : '', a.impact.success || a.know || '', String(a.evidence.length)]),
        [1500, 2400, 1100, 1300, 2000, 700]));
    }
    if (p.milestones.length) {
      out.push(H2('Milestones'));
      out.push(T(['', 'When', 'What will be true', 'Status', 'Evidence'],
        p.milestones.map(m => [String(m.n), m.date ? fd(m.date) : m.when, m.willBeTrue, m.status, String(m.evidence.length)]), [500, 1500, 4300, 1700, 1000]));
    }
    const impact = p.actions.map(a => ({ l: a.focus, i: a.impact })).concat(p.milestones.map(m => ({ l: `Milestone ${m.n}`, i: m.impact })))
      .filter(x => x.i.baseline || x.i.effect || x.i.evidence);
    if (impact.length) {
      out.push(H2('Impact captured'));
      impact.forEach(x => out.push(...B([`${x.l}. ${[x.i.baseline && `Baseline: ${x.i.baseline}`, x.i.evidence && `Evidence planned: ${x.i.evidence}`, x.i.effect && `Effect on learners: ${x.i.effect}`].filter(Boolean).join(' ')}`])));
    }
    const notes = [p.blockers && `What is stopping us: ${p.blockers}`, p.support && `Support asked for: ${p.support}`, p.fixed.length && `Resources the team has fixed: ${p.fixed.length}`].filter(Boolean);
    if (notes.length) out.push(...B(notes.map(String)));
  }
}
function _dpeWordEnd(docx, out, pk) {
  const { Document } = docx;
  const H = t => _repDocSectionHeading(docx, t);
  const B = items => _repDocBullets(docx, items);
  out.push(H('About this report'));
  out.push(...B([
    'Plans are grouped by the Head responsible. A plan counts for every area and course code its Head leads.',
    'Statuses, notes and impact fields are recorded by the Digital Pedagogy Coach. A suggested follow-up is 21 days after the latest training recorded for the area.',
    `Names are replaced with initials, emails and links are removed, and area confidence is shown only where ${DPE_MIN_GROUP} or more people answered. Full records are held in the DPC Hub.`,
  ]));
  const doc = new Document({
    title: 'Area Action Plans: all Heads', creator: 'DPC Hub',
    styles: { default: { document: { run: { font: 'Arial', size: 24 }, paragraph: { spacing: { line: 360 } } } } },
    sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children: out }],
    numbering: _repDocNumberingConfig(docx),
  });
  _repDownloadDoc(docx, doc, `area-action-plans-all-heads-${pk.createdAt}.docx`);
}
