// DPC Hub · js/dai-plans.js · v1.7 · 15/12/26 · Impact and follow-up fields on the area tab; Share all plans panel (all-Heads Word report and copy for Claude) on the Area plans tab, both from dai-plans-export.js
// v1.6 · 07/12/26 · a code on two Heads counts once (Head with most codes wins); checks for codes on two Heads and for one person counted as two Heads, on the plans tab, the Heads list and the Home report
// v1.5 · 07/12/26 · one Head map for every count and view; a plan counts for the Head of every area it names; area codes written on a plan beat the import match (EEY300 was matched to HBH); joint Heads (A / B) recognised; check table of how each plan was counted
// v1.4 · 07/12/26 · Heads register (heads of faculty covering several areas or course codes such as CON600); plans grouped by Head; each plan shows who completed it and the Head responsible, both editable, flagged when not the Head
// v1.3 · 02/12/26 · a plan naming several areas shows on each of them; overview grouped by Head of Area, counting plans, Heads of Area and areas separately; unmatched plans listed
// v1.2 · 01/12/26 · plans approved from Claude notes (## Plan: blocks) save here too; shows what the team told us and named priorities
// v1.1 · 09/11/26 · evidence on actions, milestones and the plan (dai-evidence.js); evidence count in the overview
// v1.0 · 09/11/26 · Area Action Plans from the Heads of Area Forms export: import, area tab, college overview, status tracking
//
// The Area Action Plan form is completed by each Head of Area. It is
// imported with the DA&I exports ("Check the Data folder" on the DA&I
// progress page) and stored in data-dai.json:
//   plans:      every submission, newest kept alongside earlier versions
//   planStatus: Graeme's tracking, keyed "AREA|action:<id>" or "AREA|m<n>",
//               so a resubmitted plan keeps the status already recorded
//
// Public: daiPlanParse(head, rows, fileName), daiPlanKey(p), daiPlanLatest(areaCode),
//         daiPlanRenderAreaTab(panel, areaCode), daiPlansOverviewHTML(),
//         daiPlansWire(root), DAI_PLAN_ACTIONS

const DAI_PLAN_ACTIONS = Object.freeze([
  { id: 'checker',   label: 'Accessibility Checker', prefix: 'accessibility checker' },
  { id: 'immersive', label: 'Immersive Reader',      prefix: 'immersive reader' },
  { id: 'p1',        label: 'Priority 1',            prefix: 'priority 1' },
  { id: 'p2',        label: 'Priority 2',            prefix: 'priority 2' },
]);
const DAI_ACTION_STATUS = Object.freeze(['Not started', 'In progress', 'Done']);
const DAI_MILESTONE_STATUS = Object.freeze(['Not due yet', 'On track', 'At risk', 'Met', 'Missed']);

function _dplStore() {
  const d = _daiStore();
  if (!d.plans) d.plans = [];
  if (!d.planStatus) d.planStatus = {};
  if (!Array.isArray(d.heads)) d.heads = [];
  if (!d.planWho) d.planWho = {};
  return d;
}

// ── Heads register (December 2026) ────────────────────────────
// Heads of faculty ("Super-Heads") can lead several areas, and a Head can
// lead part of an area by course code (LM: EMV200 and CON600, while CON
// and CON100 sit with another Head). Stored in data-dai.json:
//   heads:   [{ name, covers: ['CON', 'BUI', 'CON600'] }]
//   planWho: { <plan id>: { completedBy, head } }  Graeme's corrections
// A course code (letters then numbers) beats a whole area code.
function daiHeads() { return _dplStore().heads; }
function _dplCovers(h) { return (h.covers || []).map(c => String(c).trim().toUpperCase()).filter(Boolean); }
// A code listed for more than one Head belongs to the Head who leads the
// most codes (a head of faculty over a single-area Head); a tie goes to
// the Head added last. daiPlanHeadChecks() reports every such clash.
function _dplOwners() {
  const owner = new Map(), all = new Map();
  daiHeads().forEach((h, i) => {
    const n = String(h.name || '').trim();
    if (!n) return;
    const cs = _dplCovers(h);
    cs.forEach(c => {
      if (!all.has(c)) all.set(c, []);
      all.get(c).push(n);
      const cur = owner.get(c);
      if (!cur || cs.length >= cur.size) owner.set(c, { h, name: n, size: cs.length, i });
    });
  });
  return { owner, all };
}
function daiHeadForCode(code) {
  const c = String(code || '').trim().toUpperCase();
  const o = c ? _dplOwners().owner.get(c) : null;
  return o ? o.h : null;
}
// One map, code -> Head, used by every count and view so they agree.
// Register codes first (exact lists); then each remaining area's Head of
// Area, unless that person is on the register (their list is exact).
function _dplCodeHeadMap() {
  const m = new Map();
  const reg = daiHeads().map(h => String(h.name || '').trim()).filter(Boolean);
  _dplOwners().owner.forEach((o, c) => m.set(c, o.name));
  _daiAreaList().forEach(a => {
    if (m.has(a.areaCode)) return;
    const n = String(a.hoaName || '').trim();
    if (!n || reg.some(r => _daiNameKey(r) === _daiNameKey(n))) return;
    m.set(a.areaCode, n);
  });
  return m;
}
function daiHeadNameForArea(areaCode) { return _dplCodeHeadMap().get(areaCode) || ''; }
const _dplCourseCodes = raw => [...new Set((String(raw == null ? '' : raw).match(/\b[A-Za-z]{2,4}\d{2,4}\b/g) || []).map(t => t.toUpperCase()))];
function _dplId(p) { return p.importId || p.key || daiPlanKey(p); }
function _dplWho(p) { return _dplStore().planWho[_dplId(p)] || {}; }
function daiPlanCompletedBy(p) { return _dplWho(p).completedBy || p.name || p.hoaInitials || ''; }
// Every Head a plan counts for. A course code on the register (CON600)
// goes to its Head and stands in for its area; every other area the plan
// names goes to that area's Head. Graeme's own choice replaces all this.
function daiPlanHeadNames(p) {
  const w = _dplWho(p);
  if (w.head) return [w.head];
  const map = _dplCodeHeadMap(), out = [], handled = new Set();
  _dplCourseCodes(p.areaRaw).forEach(t => { const h = daiHeadForCode(t); if (h && String(h.name || '').trim()) { out.push(String(h.name).trim()); handled.add(t.replace(/\d+$/, '')); } });
  daiPlanAreas(p).forEach(c => { if (!handled.has(c) && map.get(c)) out.push(map.get(c)); });
  return [...new Set(out)];
}
// { name, names, how }: how is 'set' (Graeme chose), 'course' (a course
// code on the plan), 'area' (Head of the area) or '' (no Head known).
function daiPlanHead(p) {
  const names = daiPlanHeadNames(p);
  const how = _dplWho(p).head ? 'set' : !names.length ? '' : _dplCourseCodes(p.areaRaw).some(t => daiHeadForCode(t)) ? 'course' : 'area';
  return { name: names.join(' and '), names, how };
}
function _dplInitials(v) {
  const s = String(v || '').trim();
  if (/^[A-Z]{1,4}$/.test(s)) return s;
  if (/^[A-Z]{1,4}(\s*[\/&+,]\s*[A-Z]{1,4})+$/.test(s)) return s.replace(/\s+/g, '');
  return s.split(/[\s.-]+/).filter(Boolean).map(w => w === '/' || w === '&' ? w : w[0].toUpperCase()).join('');
}
// A joint Head ("Jenna Ratcliffe / Rachael Moger", "JC/EN", "A and B")
// is each of its people.
const _dplPeople = v => String(v || '').split(/\s*(?:\/|&|\+|,|;|\band\b)\s*/i).map(x => x.trim()).filter(Boolean);
function _dplOnePerson(a, b) {
  if (_daiNameKey(a) && _daiNameKey(a) === _daiNameKey(b)) return true;
  const x = _dplInitials(a), y = _dplInitials(b);
  return x.length >= 2 && x === y;
}
function _dplSamePerson(a, b) {
  if (!a || !b) return false;
  if (_daiNameKey(a) === _daiNameKey(b)) return true;
  return _dplPeople(a).some(x => _dplPeople(b).some(y => _dplOnePerson(x, y)));
}
// 'head' (a Head it counts for completed it), 'other' or 'unknown'.
function daiPlanWhoState(p) {
  const by = daiPlanCompletedBy(p), names = daiPlanHead(p).names;
  if (!by || !names.length) return 'unknown';
  return names.some(n => _dplSamePerson(by, n)) ? 'head' : 'other';
}
function _dplSetWho(id, patch) {
  const w = _dplStore().planWho;
  const next = { ...(w[id] || {}), ...patch };
  Object.keys(next).forEach(k => { if (!next[k]) delete next[k]; });
  if (Object.keys(next).length) w[id] = { ...next, updated: nowISO() }; else delete w[id];
  if (typeof saveDAIData === 'function') saveDAIData();
}
// ── Plans counted by Head (December 2026) ─────────────────────
// A plan completed by anyone under a Head counts for every area and
// course code that Head leads, and a plan naming several areas counts for
// each of their Heads. Heads and their codes come from _dplCodeHeadMap,
// the same map the Area plans tab groups by.
// Returns { heads: [{ name, initials, codes, done, plans }], headsTotal,
//   headsDone, codesTotal, codesDone, codes: [{ code, name, head, done }],
//   unheaded: plans that count for no Head }
function daiPlanHeadStats() {
  const heads = new Map();
  const unit = n => {
    const k = _daiNameKey(n) || n;
    if (!heads.has(k)) heads.set(k, { name: n, initials: _dplInitials(n), codes: [], done: false, plans: [] });
    return heads.get(k);
  };
  daiHeads().forEach(h => { if (String(h.name || '').trim()) unit(String(h.name).trim()); });
  _dplCodeHeadMap().forEach((n, c) => { const h = unit(n); if (!h.codes.includes(c)) h.codes.push(c); });
  const list = [...heads.values()];
  // Exact name first, then the same person (initials, joint Heads).
  const find = n => list.find(h => (_daiNameKey(h.name) || h.name) === (_daiNameKey(n) || n)) || list.find(h => _dplSamePerson(h.name, n)) || null;
  const unheaded = [];
  _dplStore().plans.forEach(p => {
    const hit = daiPlanHeadNames(p).map(find).filter(Boolean);
    if (!hit.length) { unheaded.push(p); return; }
    hit.forEach(h => { h.done = true; if (!h.plans.includes(p)) h.plans.push(p); });
  });
  list.forEach(h => { h.codes.sort(); h.plans.sort((a, b) => String(b.dateCompleted || b.when || '').localeCompare(String(a.dateCompleted || a.when || ''))); });
  list.sort((a, b) => (b.done - a.done) || a.name.localeCompare(b.name));
  const names = new Map(_daiAreaList().map(a => [a.areaCode, a.areaName]));
  const codes = [];
  list.forEach(h => h.codes.forEach(c => codes.push({ code: c, name: names.get(c) || names.get(c.replace(/\d+$/, '')) || '', head: h.name, initials: h.initials, done: h.done })));
  codes.sort((a, b) => a.code.localeCompare(b.code));
  const counted = list.filter(h => h.codes.length || h.done);
  return { heads: counted, headsTotal: counted.length, headsDone: counted.filter(h => h.done).length,
    codes, codesTotal: codes.length, codesDone: codes.filter(c => c.done).length, unheaded };
}
// The Head whose plan covers an area that has no plan of its own.
function daiPlanCoveringHead(areaCode) {
  return daiPlanHeadStats().heads.find(h => h.done && h.codes.includes(areaCode)) || null;
}

// Things that make the Head counts wrong, for Graeme to put right:
//   clashes: a code listed for more than one Head (and who it counts for)
//   twins:   two Heads who look like the same person (same name, same
//            initials, or one of the people in a joint Head), so one
//            person is counted as two Heads
function daiPlanHeadChecks() {
  const { owner, all } = _dplOwners();
  const clashes = [...all.entries()].filter(([, ns]) => new Set(ns.map(n => _daiNameKey(n) || n)).size > 1)
    .map(([code, ns]) => ({ code, heads: [...new Set(ns)], countedFor: owner.get(code).name }));
  const hs = daiPlanHeadStats().heads, twins = [];
  for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
    const a = hs[i], b = hs[j];
    const sameInit = a.initials && a.initials === b.initials;
    if (sameInit || _dplSamePerson(a.name, b.name)) twins.push({ a, b, why: sameInit ? 'same initials' : 'share a person' });
  }
  return { clashes, twins };
}

// Heads from each area's Head of Area field, as a starting register.
function _dplHeadsFromAreas() {
  const m = new Map();
  _daiAreaList().forEach(a => {
    const n = String(a.hoaName || '').trim();
    if (!n) return;
    const k = _daiNameKey(n);
    if (!m.has(k)) m.set(k, { name: n, covers: [] });
    m.get(k).covers.push(a.areaCode);
  });
  return [...m.values()].sort((x, y) => x.name.localeCompare(y.name));
}

// ── Parse ─────────────────────────────────────────────────────
function daiPlanParse(head, rows, fileName) {
  const c = _daiCols(head);
  const idC = c.eq('id'), doneC = c.eq('completion time', 'start time'), emailC = c.eq('email'), nameC = c.eq('name');
  const col = p => c.starts(p);
  const cols = {
    area: col('curriculum area and code'), hoa: col('head of area initials'), dl: col('digital lead initials'),
    dated: col('date completed'), position: col('health check position'), well: col('what we already do well'),
    gaps: col('our biggest gaps'), next: col('which are you taking next'),
    fixed: col('resources your team has fixed'), blockers: col('what is stopping you'),
    support: col('what support would help'), qip: col('has the plan been added to your qip'),
  };
  const part = (prefix, what) => c.starts(`${prefix}: ${what}`);
  return rows.filter(r => _daiCell(r, idC) != null && _daiCell(r, idC) !== '').map(r => {
    const t = i => _daiText(_daiCell(r, i));
    const fixedLines = t(cols.fixed).split('\n').map(x => x.trim()).filter(Boolean).map(line => {
      const bits = line.split(/\s*[,;]\s*|\s+[–-]\s+/);
      return bits.length >= 3 ? { initials: bits[0], resource: bits[1], fix: bits.slice(2).join(', '), line } : { initials: '', resource: '', fix: '', line };
    });
    const dateC = _daiCell(r, cols.dated);
    return {
      source: 'plan', fileName,
      formId: String(_daiCell(r, idC)),
      when: _daiWhen(_daiCell(r, doneC)),
      email: t(emailC).toLowerCase(), name: t(nameC),
      areaRaw: t(cols.area),
      hoaInitials: t(cols.hoa), dlInitials: t(cols.dl),
      dateCompleted: _daiWhen(dateC) ? _daiWhen(dateC).slice(0, 10) : t(cols.dated),
      position: t(cols.position), strengths: t(cols.well), gaps: t(cols.gaps), takingNext: t(cols.next),
      actions: DAI_PLAN_ACTIONS.map(a => ({ id: a.id, where: t(part(a.prefix, 'where we are now')), what: t(part(a.prefix, 'what we will do')), how: t(part(a.prefix, 'how we will know')) })),
      milestones: [1, 2, 3].map(n => {
        const raw = _daiCell(r, part(`milestone ${n}`, 'date'));
        const iso = _daiWhen(raw);
        return { n, date: iso ? iso.slice(0, 10) : '', dateText: iso ? '' : _daiText(raw), willBeTrue: t(part(`milestone ${n}`, 'what will be true')), evidence: t(part(`milestone ${n}`, 'the evidence')) };
      }),
      fixed: fixedLines,
      blockers: t(cols.blockers), support: t(cols.support), qip: t(cols.qip),
    };
  });
}
function daiPlanKey(p) { return ['plan', p.formId, p.email, p.when || ''].join('|'); }

// Called from _daiApply with the plans Graeme approved.
function daiPlanSave(fresh) {
  const store = _dplStore();
  fresh.forEach(p => store.plans.push({ ...p, areaCode: _daiResolveArea(p.areaRaw), importedAt: nowISO() }));
  return fresh.length;
}

// Every area a plan covers. December 2026: the area codes written in the
// "Curriculum area and code" answer win (EEY300 is EEY), so a plan matched
// to the wrong area on import still lands on the areas it names. The area
// it was matched to on import is used only when the answer names none.
function daiPlanAreas(p) {
  if (Array.isArray(p.areaCodes) && p.areaCodes.length) return p.areaCodes;
  const named = typeof daiAreaCodesIn === 'function' ? daiAreaCodesIn(p.areaRaw) : [];
  if (named.length) return named;
  return p.areaCode ? [p.areaCode] : [];
}
function _dplForArea(areaCode) {
  return _dplStore().plans.filter(p => daiPlanAreas(p).includes(areaCode)).sort((a, b) => (b.when || '').localeCompare(a.when || ''));
}
// December 2026: a plan approved from Claude notes (notes-import.js
// "## Plan:" block). Same import replaces its earlier copy; planStatus
// is keyed by area, so progress already recorded is kept.
function daiPlanFindImport(importId) { return _dplStore().plans.find(p => p.importId === importId) || null; }
function daiPlanSaveImport(plan) {
  const store = _dplStore();
  const i = store.plans.findIndex(p => p.importId === plan.importId);
  const rec = { ...plan, importedAt: i >= 0 ? (store.plans[i].importedAt || nowISO()) : nowISO() };
  rec.key = daiPlanKey(rec);
  if (i >= 0) store.plans[i] = rec; else store.plans.push(rec);
  if (typeof saveDAIData === 'function') saveDAIData();
  return rec;
}
function daiPlanRemoveImport(importId) {
  const store = _dplStore();
  const i = store.plans.findIndex(p => p.importId === importId);
  if (i >= 0) { store.plans.splice(i, 1); if (typeof saveDAIData === 'function') saveDAIData(); }
}
function daiPlanLatest(areaCode) { return _dplForArea(areaCode)[0] || null; }

// ── Status ────────────────────────────────────────────────────
function _dplStatus(areaCode, key) { return _dplStore().planStatus[`${areaCode}|${key}`] || {}; }
function _dplSetStatus(areaCode, key, patch) {
  const st = _dplStore().planStatus;
  const k = `${areaCode}|${key}`;
  st[k] = { ...(st[k] || {}), ...patch, updated: nowISO() };
  if (typeof saveDAIData === 'function') saveDAIData();
}
function _dplMilestoneState(areaCode, m) {
  const s = _dplStatus(areaCode, 'm' + m.n).status;
  if (s) return s;
  return m.date && m.date < todayISO() ? 'Past date, not recorded' : 'Not due yet';
}
function _dplDaysTo(iso) {
  if (!iso) return null;
  return Math.round((new Date(iso + 'T12:00:00') - new Date(todayISO() + 'T12:00:00')) / 864e5);
}

// ── Area tab ──────────────────────────────────────────────────
const _dplH = (lvl, t, id) => `<h${lvl}${id ? ` id="${id}"` : ''} style="font-size:var(--text-${lvl === 3 ? 'lg' : 'base'});font-weight:var(--font-bold);color:var(--color-navy);margin:var(--space-lg) 0 var(--space-xs);">${t}</h${lvl}>`;
const _dplText = (t, empty) => t ? `<p style="font-size:var(--text-sm);white-space:pre-line;max-width:80ch;">${_daiEsc(t)}</p>` : `<p style="font-size:var(--text-sm);color:var(--color-muted);">${empty || 'Not answered.'}</p>`;
function _dplSelect(id, label, options, value, data) {
  return `<label class="sr-only" for="${id}">${_daiEsc(label)}</label><select id="${id}" class="form-select" ${data} style="min-height:36px;font-size:var(--text-sm);max-width:200px;">
    ${options.map(o => `<option value="${_daiEsc(o)}"${o === value ? ' selected' : ''}>${_daiEsc(o)}</option>`).join('')}</select>`;
}

function daiPlanRenderAreaTab(panel, areaCode) {
  const versions = _dplForArea(areaCode);
  const p = versions[0];
  const areaName = _daiAreaName(areaCode);
  if (!p) {
    const cover = daiPlanCoveringHead(areaCode);
    const covered = cover ? `<p style="font-size:var(--text-sm);max-width:70ch;padding:var(--space-sm) var(--space-md);border:1px solid var(--color-teal);border-radius:var(--radius-md);margin-bottom:var(--space-sm);"><strong>Covered by ${_daiEsc(cover.name)}'s plan.</strong> ${_daiEsc(cover.name)} leads ${_daiEsc(cover.codes.join(', '))}, so their plan counts for this area. ${cover.plans[0] ? `It was completed by ${_daiEsc(daiPlanCompletedBy(cover.plans[0]) || 'someone not recorded')}${cover.plans[0].dateCompleted ? ` on ${_daiFmtDate(cover.plans[0].dateCompleted)}` : ''}${daiPlanAreas(cover.plans[0])[0] ? ` and sits on <button type="button" data-dpl-open="${_daiEsc(daiPlanAreas(cover.plans[0])[0])}" style="background:none;border:none;padding:0;color:var(--color-teal);text-decoration:underline;cursor:pointer;font:inherit;min-height:24px;">${_daiEsc(daiPlanAreas(cover.plans[0])[0])}</button>` : ''}.` : ''}</p>` : '';
    panel.innerHTML = `${_dplH(3, 'DA&amp;I Area Action Plan')}${covered}<p style="font-size:var(--text-sm);color:var(--color-muted);max-width:70ch;">No Area Action Plan imported for ${_daiEsc(areaName)} yet. When the Head of Area submits the form, save the export into the Data folder and use "Check the Data folder" on the DA&amp;I progress page. You can still record evidence for the area below.</p>${_dplConfidence(areaCode)}${typeof daiEvidenceSection === 'function' ? daiEvidenceSection(areaCode, null) : ''}<p id="dpl-status-msg" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-teal);min-height:1.5em;margin-top:var(--space-md);"></p>`;
    if (typeof daiEvidenceWire === 'function') daiEvidenceWire(panel, areaCode, null, () => daiPlanRenderAreaTab(panel, areaCode));
    return;
  }
  const meta = [
    p.dateCompleted ? `Completed ${_daiFmtDate(p.dateCompleted) || _daiEsc(p.dateCompleted)}` : (p.when ? `Submitted ${_daiFmtDate(p.when)}` : ''),
    p.dlInitials ? `Digital Lead ${_daiEsc(p.dlInitials)}` : '',
  ].filter(Boolean).join(' · ');

  const actRows = DAI_PLAN_ACTIONS.map(a => {
    const x = p.actions.find(y => y.id === a.id) || {};
    if (!x.where && !x.what && !x.how && !x.name) return '';
    const st = _dplStatus(areaCode, 'action:' + a.id);
    return `<tr>${_daiTd(`<strong>${_daiEsc(a.label)}</strong>${x.name ? `<br>${_daiEsc(x.name)}` : ''}`)}${_daiTd(_daiEsc(x.where), 'white-space:pre-line;')}${_daiTd(_daiEsc(x.what), 'white-space:pre-line;')}${_daiTd(_daiEsc(x.how), 'white-space:pre-line;')}
      ${_daiTd(_dplSelect(`dpl-a-${a.id}`, `${a.label} progress`, DAI_ACTION_STATUS, st.status || 'Not started', `data-dpl-status="action:${a.id}" data-dpl-area="${_daiEsc(areaCode)}"`))}
      ${_daiTd(typeof daiEvidenceCell === 'function' ? daiEvidenceCell(areaCode, 'action:' + a.id, a.label) : '')}</tr>`;
  }).filter(Boolean);

  const msRows = p.milestones.filter(m => m.date || m.dateText || m.willBeTrue).map(m => {
    const st = _dplStatus(areaCode, 'm' + m.n);
    const days = _dplDaysTo(m.date);
    const when = m.date ? `${_daiFmtDate(m.date)}${days != null ? `<br><span style="color:var(--color-muted);">${days < 0 ? `${-days} days ago` : days === 0 ? 'today' : `in ${days} days`}</span>` : ''}` : _daiEsc(m.dateText || 'No date');
    return `<tr>${_daiTd(`<strong>${m.n}</strong>`)}${_daiTd(when)}${_daiTd(_daiEsc(m.willBeTrue), 'white-space:pre-line;')}${_daiTd(_daiEsc(m.evidence), 'white-space:pre-line;')}
      ${_daiTd(`${_dplSelect(`dpl-m-${m.n}`, `Milestone ${m.n} status`, DAI_MILESTONE_STATUS, st.status || 'Not due yet', `data-dpl-status="m${m.n}" data-dpl-area="${_daiEsc(areaCode)}"`)}
        <label class="sr-only" for="dpl-mn-${m.n}">Milestone ${m.n} note</label><input id="dpl-mn-${m.n}" type="text" class="form-input" placeholder="Note" value="${_daiEsc(st.note || '')}" data-dpl-note="m${m.n}" data-dpl-area="${_daiEsc(areaCode)}" style="margin-top:4px;min-height:36px;font-size:var(--text-sm);max-width:200px;">`)}
      ${_daiTd(typeof daiEvidenceCell === 'function' ? daiEvidenceCell(areaCode, 'm' + m.n, `milestone ${m.n}`) : '')}</tr>`;
  });

  const fixed = p.fixed.length ? `<ul style="margin:0 0 0 var(--space-lg);font-size:var(--text-sm);">${p.fixed.map(f => `<li>${f.resource ? `<strong>${_daiEsc(f.resource)}</strong>${f.initials ? ` (${_daiEsc(f.initials)})` : ''}: ${_daiEsc(f.fix)}` : _daiEsc(f.line)}</li>`).join('')}</ul>` : _dplText('', 'None listed yet.');

  panel.innerHTML = `
    ${_dplH(3, 'DA&amp;I Area Action Plan')}
    <p style="font-size:var(--text-sm);color:var(--color-slate);">${meta}</p>
    <div style="margin-top:var(--space-xs);font-size:var(--text-sm);">${_dplWhoCell(p, 'a0', 'dpl-head-names-a')}</div>${_dplHeadDatalist('dpl-head-names-a')}
    ${p.position ? `<p style="font-size:var(--text-sm);margin-top:var(--space-xs);"><strong>Health check position:</strong> ${_daiEsc(p.position)}</p>` : ''}
    <p style="font-size:var(--text-sm);margin-top:var(--space-xs);"><strong>Added to the QIP and shared with TLAM and staff:</strong> ${_daiEsc(p.qip || 'Not answered')}</p>
    ${_dplConfidence(areaCode)}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:var(--space-lg);">
      <div>${_dplH(4, 'What we already do well')}${_dplText(p.strengths)}</div>
      <div>${_dplH(4, 'Our biggest gaps')}${_dplText(p.gaps)}</div>
    </div>
    ${p.teamSaid ? `${_dplH(4, 'What the team told us')}${_dplText(p.teamSaid)}` : ''}
    ${_dplH(4, 'Actions')}
    ${p.takingNext ? `<p style="font-size:var(--text-sm);margin-bottom:var(--space-sm);"><strong>Taking next:</strong> ${_daiEsc(p.takingNext)}</p>` : ''}
    ${actRows.length ? _daiTable(`${areaName} action plan`, ['Focus', 'Where we are now', 'What we will do', 'How we will know', 'Progress', 'Evidence'], actRows, 1040) : _dplText('', 'No actions completed on the form.')}
    ${_dplH(4, 'Milestones')}
    ${msRows.length ? _daiTable(`${areaName} milestones`, ['', 'Date', 'What will be true', 'The evidence (HoA)', 'Status', 'Your evidence'], msRows, 1000) : _dplText('', 'No milestones set.')}
    ${_dplH(4, `Resources the team has fixed (${p.fixed.length})`)}${fixed}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:var(--space-lg);">
      <div>${_dplH(4, 'What is stopping us, and who could unblock it')}${_dplText(p.blockers)}</div>
      <div>${_dplH(4, 'Support that would help')}${_dplText(p.support)}</div>
    </div>
    ${typeof daiPlanImpactSectionHTML === 'function' ? daiPlanImpactSectionHTML(areaCode, p) : ''}
    ${typeof daiEvidenceSection === 'function' ? daiEvidenceSection(areaCode, p) : ''}
    <p id="dpl-status-msg" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-teal);min-height:1.5em;margin-top:var(--space-md);"></p>
    ${versions.length > 1 ? `<details style="margin-top:var(--space-md);"><summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--font-bold);color:var(--color-navy);min-height:24px;">Earlier versions (${versions.length - 1})</summary>
      <ul style="margin:var(--space-xs) 0 0 var(--space-lg);font-size:var(--text-sm);">${versions.slice(1).map(v => `<li>${_daiFmtDate(v.when) || 'Undated'}${v.hoaInitials ? `, ${_daiEsc(v.hoaInitials)}` : ''}: taking next ${_daiEsc(v.takingNext || 'not given')}, ${v.fixed.length} resources fixed</li>`).join('')}</ul></details>` : ''}`;
  daiPlansWire(panel, () => daiPlanRenderAreaTab(panel, areaCode));
  if (typeof daiEvidenceWire === 'function') daiEvidenceWire(panel, areaCode, p, () => daiPlanRenderAreaTab(panel, areaCode));
}

// Who completed a plan and the Head responsible, with an edit form.
// idx makes the field ids unique on the page.
function _dplWhoCell(p, idx, listId) {
  const by = daiPlanCompletedBy(p), head = daiPlanHead(p), state = daiPlanWhoState(p);
  const w = _dplWho(p);
  const how = { set: 'set by you', course: 'from the course code', area: 'Head of the area' }[head.how] || '';
  const flag = state === 'other'
    ? ` <strong style="color:var(--color-red);">Not the Head</strong>`
    : state === 'head' ? ` <span style="color:var(--color-teal);">(the Head)</span>` : '';
  const id = _daiEsc(_dplId(p));
  return `<span>Completed by <strong>${_daiEsc(by || 'not known')}</strong>${flag}</span><br>
    <span>Head responsible <strong>${_daiEsc(head.name || 'not set')}</strong>${how ? ` <span style="color:var(--color-muted);">(${how})</span>` : ''}</span>
    <details style="margin-top:4px;"><summary id="dpl-ws-${idx}" style="cursor:pointer;color:var(--color-teal);text-decoration:underline;min-height:24px;">Edit<span class="sr-only"> who completed this plan and the Head responsible</span></summary>
      <div style="display:grid;gap:4px;margin-top:4px;max-width:240px;">
        <label for="dpl-wc-${idx}" style="font-size:var(--text-xs);">Completed by</label>
        <input id="dpl-wc-${idx}" type="text" class="form-input" value="${_daiEsc(w.completedBy || '')}" placeholder="${_daiEsc(p.name || p.hoaInitials || '')}" data-dpl-who-c="${id}" autocomplete="off" style="min-height:36px;font-size:var(--text-sm);">
        <label for="dpl-wh-${idx}" style="font-size:var(--text-xs);">Head responsible</label>
        <input id="dpl-wh-${idx}" type="text" class="form-input" list="${listId || 'dpl-head-names'}" value="${_daiEsc(w.head || '')}" placeholder="${_daiEsc(head.how === 'set' ? '' : head.name)}" data-dpl-who-h="${id}" autocomplete="off" style="min-height:36px;font-size:var(--text-sm);">
        <button type="button" class="btn btn--secondary" data-dpl-who-save="${id}" data-dpl-who-idx="${idx}" style="min-height:36px;justify-self:start;">Save</button>
        <span style="font-size:var(--text-xs);color:var(--color-muted);">Leave a box empty to use the plan or the Heads list.</span>
      </div></details>`;
}
function _dplHeadDatalist(listId) {
  const names = [...new Set(daiHeads().map(h => String(h.name || '').trim()).concat(_daiAreaList().map(a => String(a.hoaName || '').trim())).filter(Boolean))].sort();
  return `<datalist id="${listId || 'dpl-head-names'}">${names.map(n => `<option value="${_daiEsc(n)}"></option>`).join('')}</datalist>`;
}

// Staff confidence for the area, so the plan sits next to the people evidence.
function _dplConfidence(areaCode) {
  if (!_daiStore().responses.length) return '';
  const a = _daiCompute().areas.find(x => x.code === areaCode);
  if (!a) return `<p style="font-size:var(--text-sm);color:var(--color-muted);margin-top:var(--space-sm);">No DA&amp;I responses from this area yet.</p>`;
  return `<div style="border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-md);margin-top:var(--space-md);background:var(--color-light);font-size:var(--text-sm);">
    <strong>Staff confidence in this area:</strong> ${a.registered} registered, ${a.reflections} "How's it going" returns. Before ${_daiFmt(a.before)} of 5, after ${_daiFmt(a.after)} of 5.${a.weakest ? ` Weakest element: <strong>${_daiEsc(a.weakest)}</strong>.` : ''}
  </div>`;
}

let _dplFocusNext = null; // id to focus after a save re-renders the page
function daiPlansWire(root, rerender) {
  const redo = msg => {
    if (typeof rerender === 'function') rerender();
    const m = root.querySelector('#dpl-status-msg, #dpl-ov-msg');
    if (m) m.textContent = msg;
    if (_dplFocusNext) { document.getElementById(_dplFocusNext)?.focus(); _dplFocusNext = null; }
  };
  root.querySelectorAll('[data-dpl-who-save]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.dplWhoSave;
    const box = b.parentElement;
    const c = box.querySelector('[data-dpl-who-c]'), h = box.querySelector('[data-dpl-who-h]');
    _dplSetWho(id, { completedBy: (c?.value || '').trim(), head: (h?.value || '').trim() });
    _dplFocusNext = 'dpl-ws-' + b.dataset.dplWhoIdx;
    redo('Who completed the plan and the Head responsible saved.');
  }));
  const hz = root.querySelector('#dpl-heads');
  if (hz) {
    const read = () => [...hz.querySelectorAll('[data-dpl-head-row]')].map(r => ({
      name: r.querySelector('[data-dpl-head-name]').value.trim(),
      covers: r.querySelector('[data-dpl-head-covers]').value.split(/[\s,;/]+/).map(x => x.trim().toUpperCase()).filter(Boolean),
    }));
    const save = (list, msg, focusId, blank) => {
      _dplBlankRow = !!blank;
      const d = _dplStore();
      d.heads = list.filter(x => x.name || x.covers.length).map(x => ({ name: x.name, covers: [...new Set(x.covers)] }));
      if (typeof saveDAIData === 'function') saveDAIData();
      _dplOpenHeads = true;
      _dplFocusNext = focusId;
      redo(msg);
    };
    hz.querySelector('[data-dpl-heads-add]')?.addEventListener('click', () => {
      const kept = read().filter(x => x.name || x.covers.length);
      save(kept, 'Row added. Type the Head and their codes, then save.', `dpl-hn-${kept.length}`, true);
    });
    hz.querySelector('[data-dpl-heads-save]')?.addEventListener('click', () => save(read(), 'Heads saved. Plans are now grouped by these Heads.', 'dpl-heads-sum'));
    hz.querySelector('[data-dpl-heads-seed]')?.addEventListener('click', () => save(_dplHeadsFromAreas(), 'Heads filled in from each area\'s Head of Area. Edit them, then save.', 'dpl-hn-0'));
    hz.querySelectorAll('[data-dpl-head-del]').forEach(b => b.addEventListener('click', () => {
      const i = +b.dataset.dplHeadDel;
      save(read().filter((_, j) => j !== i), 'Head removed.', 'dpl-heads-sum');
    }));
  }
  root.querySelectorAll('[data-dpl-status]').forEach(sel => sel.addEventListener('change', () => {
    _dplSetStatus(sel.dataset.dplArea, sel.dataset.dplStatus, { status: sel.value });
    const msg = document.getElementById('dpl-status-msg'); if (msg) msg.textContent = 'Progress saved.';
  }));
  root.querySelectorAll('[data-dpl-note]').forEach(inp => inp.addEventListener('change', () => {
    _dplSetStatus(inp.dataset.dplArea, inp.dataset.dplNote, { note: inp.value.trim() });
    const msg = document.getElementById('dpl-status-msg'); if (msg) msg.textContent = 'Note saved.';
  }));
  root.querySelectorAll('[data-dpl-imp]').forEach(inp => inp.addEventListener('change', () => {
    if (typeof daiPlanSetImpact !== 'function') return;
    daiPlanSetImpact(inp.dataset.dplArea, inp.dataset.dplImp, inp.dataset.dplImpField, inp.value);
    const msg = document.getElementById('dpl-status-msg'); if (msg) msg.textContent = 'Impact field saved.';
  }));
  if (typeof daiPlansExportWire === 'function') daiPlansExportWire(root);
}

// ── College overview (DA&I progress tab) ─────────────────────
let _dplOpenHeads = false; // keep the Heads editor open after a save
let _dplBlankRow = false;  // show one empty row for a new Head

function _dplChecksHTML() {
  const { clashes, twins } = daiPlanHeadChecks();
  if (!clashes.length && !twins.length) return '';
  const ini = n => _daiEsc(_dplInitials(n) || n);
  return `<section aria-labelledby="dpl-chk-h" style="border:2px solid var(--color-amber);border-radius:var(--radius-md);padding:var(--space-md);margin:var(--space-md) 0;background:var(--color-amber-lt);">
    <h3 id="dpl-chk-h" style="font-size:var(--text-lg);font-weight:var(--font-bold);color:#7A4B00;margin:0 0 var(--space-xs);">Check these Heads (${clashes.length + twins.length})</h3>
    <p style="font-size:var(--text-sm);max-width:75ch;margin:0 0 var(--space-xs);">These change the Head counts. Fix them in "Heads and what they lead" below.</p>
    <ul style="margin:0 0 0 var(--space-lg);font-size:var(--text-sm);">
      ${clashes.map(c => `<li><strong>${_daiEsc(c.code)}</strong> is listed for ${c.heads.map(ini).join(' and ')}. It counts once, for <strong>${ini(c.countedFor)}</strong> (the Head who leads the most codes). Remove it from the other row.</li>`).join('')}
      ${twins.map(t => `<li><strong>${ini(t.a.name)}</strong> (${_daiEsc(t.a.codes.join(', ') || 'no codes')}) and <strong>${ini(t.b.name)}</strong> (${_daiEsc(t.b.codes.join(', ') || 'no codes')}) ${t.why === 'same initials' ? 'have the same initials' : 'share a person'}, so they count as two Heads. If they are one Head, put all their codes on one row in the Heads list.</li>`).join('')}
    </ul></section>`;
}
function _dplHeadsEditorHTML() {
  const heads = daiHeads();
  const rows = heads.concat(_dplBlankRow || !heads.length ? [{ name: '', covers: [] }] : []);
  const live = new Set(_daiAreaList().map(a => a.areaCode));
  const odd = c => !live.has(c) && !(/\d/.test(c) && live.has(c.replace(/\d+$/, '')));
  const own = _dplOwners().owner;
  const tr = rows.map((h, i) => {
    const unknown = _dplCovers(h).filter(odd);
    const lost = _dplCovers(h).filter(c => { const o = own.get(c); return o && (_daiNameKey(o.name) || o.name) !== (_daiNameKey(h.name) || h.name); });
    return `<tr data-dpl-head-row>
      ${_daiTd(`<label class="sr-only" for="dpl-hn-${i}">Head ${i + 1} name or initials</label><input id="dpl-hn-${i}" type="text" class="form-input" value="${_daiEsc(h.name || '')}" data-dpl-head-name autocomplete="off" style="min-height:36px;font-size:var(--text-sm);max-width:200px;">`)}
      ${_daiTd(`<label class="sr-only" for="dpl-hc-${i}">Head ${i + 1} area and course codes</label><input id="dpl-hc-${i}" type="text" class="form-input" value="${_daiEsc(_dplCovers(h).join(', '))}" data-dpl-head-covers autocomplete="off" aria-describedby="dpl-heads-help" style="min-height:36px;font-size:var(--text-sm);min-width:260px;">${unknown.length ? `<br><span style="font-size:var(--text-xs);color:var(--color-red);">Not an area in the Hub: ${unknown.map(_daiEsc).join(', ')}</span>` : ''}${lost.length ? `<br><span style="font-size:var(--text-xs);color:var(--color-red);">Also on another Head's row, counted there: ${lost.map(c => `${_daiEsc(c)} (${_daiEsc(_dplInitials(own.get(c).name))})`).join(', ')}</span>` : ''}`)}
      ${_daiTd(h.name || _dplCovers(h).length ? `<button type="button" class="btn btn--secondary" data-dpl-head-del="${i}" style="min-height:36px;">Remove<span class="sr-only"> ${_daiEsc(h.name || 'this Head')}</span></button>` : '')}
    </tr>`;
  });
  return `<details id="dpl-heads"${_dplOpenHeads ? ' open' : ''} style="border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-sm) var(--space-md);margin:var(--space-lg) 0;">
    <summary id="dpl-heads-sum" style="cursor:pointer;font-weight:var(--font-bold);color:var(--color-navy);min-height:24px;">Heads and what they lead (${heads.length})</summary>
    <p id="dpl-heads-help" style="font-size:var(--text-sm);max-width:75ch;margin:var(--space-sm) 0;">One row per Head, including heads of faculty who lead several teams. List area codes (CON, BUI) or course codes (CON600) separated by commas. A course code wins over its area, so a Head with CON600 takes plans that name CON600 while CON stays with its own Head. Areas not listed here use the Head of Area on the area.</p>
    ${_daiTable('Heads and the areas or course codes they lead', ['Head', 'Area and course codes', ''], tr, 640)}
    <div style="display:flex;flex-wrap:wrap;gap:var(--space-sm);margin-top:var(--space-sm);">
      <button type="button" class="btn btn--primary" data-dpl-heads-save style="min-height:44px;">Save Heads</button>
      <button type="button" class="btn btn--secondary" data-dpl-heads-add style="min-height:44px;">Add a Head</button>
      ${heads.length ? '' : `<button type="button" class="btn btn--secondary" data-dpl-heads-seed style="min-height:44px;">Start from each area's Head of Area</button>`}
    </div>
  </details>`;
}

function daiPlansOverviewHTML() {
  const areas = _daiAreaList().slice().sort((a, b) => a.areaName.localeCompare(b.areaName));
  const rows = areas.map(a => ({ a, p: daiPlanLatest(a.areaCode) }));
  const got = rows.filter(x => x.p);
  const allPlans = _dplStore().plans;
  const live = new Set(areas.map(a => a.areaCode));
  const unmatched = allPlans.filter(p => !daiPlanAreas(p).some(c => live.has(c)));
  // Distinct plans that are the latest for at least one area.
  const latestPlans = [...new Set(got.map(x => x.p))];

  // Groups come from daiPlanHeadStats, the same count as Home, so the
  // table, the headline figures and the Home report always agree.
  const hs = daiPlanHeadStats();
  const latestSet = new Set(latestPlans);
  const byCode = new Map(areas.map(a => [a.areaCode, a]));
  const list = hs.heads.map(h => ({
    hoa: h.name, done: h.done,
    areas: h.codes.filter(c => byCode.has(c)).map(c => byCode.get(c)),
    parts: h.codes.filter(c => !byCode.has(c)),
    plans: h.plans.filter(p => latestSet.has(p)).length ? h.plans.filter(p => latestSet.has(p)) : h.plans.slice(0, 1),
  }));
  const counted = new Set(hs.codes.map(c => c.code));
  const loose = { hoa: '', done: false, areas: areas.filter(a => !counted.has(a.areaCode)).sort((x, y) => x.areaCode.localeCompare(y.areaCode)), parts: [], plans: hs.unheaded.filter(p => latestSet.has(p)) };
  if (loose.areas.length || loose.plans.length) list.push(loose);
  const notHead = latestPlans.filter(p => daiPlanWhoState(p) === 'other');
  const noHead = latestPlans.filter(p => !daiPlanHead(p).names.length);

  const qipYes = latestPlans.filter(p => /^\s*yes/i.test(p.qip || '')).length;
  const fixedTotal = latestPlans.reduce((n, p) => n + p.fixed.length, 0);
  const upcoming = [], concerns = [];
  got.forEach(({ a, p }) => p.milestones.forEach(m => {
    const state = _dplMilestoneState(a.areaCode, m);
    const days = _dplDaysTo(m.date);
    if (days != null && days >= 0 && days <= 14 && state !== 'Met') upcoming.push({ a, m, days });
    if (state === 'At risk' || state === 'Missed' || state === 'Past date, not recorded') concerns.push({ a, m, state });
  }));
  const extra = allPlans.length - latestPlans.length - unmatched.length;

  const kpis = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--space-md);margin-bottom:var(--space-xl);">
    ${_daiKPI(allPlans.length, 'Plans in the Hub', `${extra > 0 ? `${extra} earlier or duplicate version${extra === 1 ? '' : 's'}` : 'Every plan is the latest for its areas'}${unmatched.length ? `; ${unmatched.length} not matched to an area` : ''}`)}
    ${_daiKPI(`${hs.headsDone} of ${hs.headsTotal}`, 'Heads who have completed a plan', daiHeads().length ? 'Heads from the list below, then Heads of Area' : 'From the Head of Area on each area')}
    ${_daiKPI(`${hs.codesDone} of ${hs.codesTotal}`, 'Areas covered by their Head\'s plan', 'A Head\'s plan counts for every area and course code they lead')}
    ${_daiKPI(notHead.length, 'Completed by someone other than the Head', noHead.length ? `${noHead.length} with no Head set` : 'Edit any plan to correct it')}
    ${_daiKPI(qipYes, 'In the QIP and shared', 'Answered yes on the form')}
    ${_daiKPI(fixedTotal, 'Resources fixed', 'Listed by teams on their plans')}
    ${_daiKPI(concerns.length, 'Milestones needing attention', `At risk, missed, or past date with no status; ${upcoming.length} due in 14 days`)}
  </div>`;

  const codeBtn = (a, has) => `<button type="button" data-dpl-open="${_daiEsc(a.areaCode)}" aria-label="${_daiEsc(a.areaCode)} ${_daiEsc(a.areaName)}, ${has ? 'plan in' : 'no plan yet'}" style="background:none;border:none;padding:0;color:var(--color-teal);text-decoration:underline;cursor:pointer;font:inherit;min-height:24px;text-align:left;"><strong>${_daiEsc(a.areaCode)}</strong></button>${has ? '' : ' <span style="color:var(--color-red);">(no plan)</span>'}`;
  const areaBtn = (a) => `<button type="button" data-dpl-open="${_daiEsc(a.areaCode)}" style="background:none;border:none;padding:0;color:var(--color-teal);text-decoration:underline;cursor:pointer;font:inherit;min-height:24px;text-align:left;"><strong>${_daiEsc(a.areaCode)}</strong> ${_daiEsc(a.areaName)}</button>`;
  const next = p => {
    const m = p.milestones.filter(x => x.date && _dplDaysTo(x.date) >= 0).sort((x, y) => x.date.localeCompare(y.date))[0];
    if (m) return `${_daiFmtDate(m.date)}: ${_daiEsc(m.willBeTrue).slice(0, 80)}`;
    const t = p.milestones.find(x => x.dateText && x.willBeTrue);
    return t ? `${_daiEsc(t.dateText)}: ${_daiEsc(t.willBeTrue).slice(0, 80)}` : '–';
  };
  const evCount = code => typeof daiEvidenceFor === 'function' ? daiEvidenceFor(code).length : 0;
  let idx = 0;
  const whoIdx = new Map();
  const whoCell = p => { if (!whoIdx.has(p)) whoIdx.set(p, 'o' + (idx++)); return _dplWhoCell(p, whoIdx.get(p)); };
  const tRows = list.map(g => {
    const plans = g.plans;
    const codes = g.areas.map(a => codeBtn(a, g.done || !!daiPlanLatest(a.areaCode))).concat(g.parts.map(c => `<strong>${_daiEsc(c)}</strong>${g.done ? '' : ' <span style="color:var(--color-red);">(no plan)</span>'}`)).join(', ') || '<span style="color:var(--color-muted);">Set by you on a plan</span>';
    const who = `<strong>${_daiEsc(g.hoa || 'No Head set')}</strong>`;
    const ev = g.areas.reduce((n, a) => n + evCount(a.areaCode), 0);
    if (!plans.length) return `<tr>${_daiTd(who)}${_daiTd(codes)}${_daiTd('<strong>Not submitted</strong>')}${_daiTd('')}${_daiTd('')}${_daiTd('')}${_daiTd('')}${_daiTd(ev || '')}${_daiTd('')}${_daiTd('')}</tr>`;
    const col = f => plans.map(f).join('<hr style="border:none;border-top:1px dashed var(--color-border);margin:4px 0;">');
    return `<tr>${_daiTd(who)}${_daiTd(codes)}${_daiTd(col(p => `${_daiFmtDate(p.dateCompleted) || _daiFmtDate(p.when)}<br><span style="color:var(--color-muted);">${_daiEsc(p.areaRaw || '')}</span>`))}${_daiTd(col(whoCell), 'min-width:22ch;')}${_daiTd(col(p => _daiEsc(p.takingNext || '–')))}${_daiTd(col(next))}${_daiTd(col(p => p.fixed.length))}${_daiTd(ev)}${_daiTd(col(p => _daiEsc(p.qip || '–')))}${_daiTd(col(p => _daiEsc(p.support || '–')), 'max-width:28ch;')}</tr>`;
  });

  const bullet = (title, items, fmt) => items.length ? `${_dplH(3, title)}<ul style="margin:0 0 0 var(--space-lg);font-size:var(--text-sm);">${items.map(fmt).join('')}</ul>` : '';
  const planAreas = p => daiPlanAreas(p).filter(c => live.has(c)).map(c => areaBtn(areas.find(a => a.areaCode === c))).join(', ') || _daiEsc(p.areaRaw || 'No area');
  return kpis
    + (typeof daiPlansExportPanelHTML === 'function' ? daiPlansExportPanelHTML() : '')
    + _dplHeadDatalist()
    + `<p id="dpl-ov-msg" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-teal);min-height:1.5em;"></p>`
    + _dplChecksHTML()
    + _dplHeadsEditorHTML()
    + (unmatched.length ? `${_dplH(3, 'Plans not matched to an area')}<p style="font-size:var(--text-sm);max-width:70ch;">The area answer on these plans names no area code the Hub has. Add the area, or check its code, then use "Check the Data folder" again.</p><ul style="margin:0 0 0 var(--space-lg);font-size:var(--text-sm);">${unmatched.map(p => `<li>"${_daiEsc(p.areaRaw || 'No area given')}", ${_daiEsc(daiPlanCompletedBy(p))} ${_daiFmtDate(p.dateCompleted) || _daiFmtDate(p.when)}</li>`).join('')}</ul>` : '')
    + bullet('Completed by someone other than the Head', notHead, p => `<li>${planAreas(p)}: completed by <strong>${_daiEsc(daiPlanCompletedBy(p))}</strong>, Head responsible <strong>${_daiEsc(daiPlanHead(p).name)}</strong>. Edit it in the table below if this is wrong.</li>`)
    + (() => { const counted = new Set(hs.codes.map(c => c.code)); const left = areas.filter(a => !counted.has(a.areaCode)); return left.length ? `${_dplH(3, 'Areas not counted under any Head')}<p style="font-size:var(--text-sm);max-width:75ch;">These areas are left out of the Head counts: they have no Head of Area, or their Head of Area is on the Heads list without this code. Add the code to the right Head, or give the area a Head of Area.</p><p style="font-size:var(--text-sm);">${left.map(areaBtn).join(', ')}</p>` : ''; })()
    + (() => {
      const rowsA = latestPlans.slice().sort((x, y) => String(x.areaRaw || '').localeCompare(String(y.areaRaw || ''))).map(p => {
        const h = daiPlanHead(p), st = daiPlanWhoState(p);
        const moved = p.areaCode && !daiPlanAreas(p).includes(p.areaCode);
        return `<tr>${_daiTd(`${_daiEsc(p.areaRaw || 'No area given')}<br><span style="color:var(--color-muted);">${_daiFmtDate(p.dateCompleted) || _daiFmtDate(p.when) || 'Undated'}</span>`)}${_daiTd(_daiEsc(daiPlanAreas(p).join(', ') || 'None') + (moved ? `<br><span style="font-size:var(--text-xs);">Was matched to ${_daiEsc(p.areaCode)} on import; the codes written on the plan are used instead.</span>` : ''))}${_daiTd(h.names.length ? h.names.map(n => `<strong>${_daiEsc(n)}</strong>`).join('<br>') + (h.how === 'set' ? '<br><span style="color:var(--color-muted);">set by you</span>' : '') : '<strong style="color:var(--color-red);">No Head</strong>')}${_daiTd(_daiEsc(daiPlanCompletedBy(p) || 'Not recorded'))}${_daiTd(st === 'head' ? 'Yes' : st === 'other' ? '<strong style="color:var(--color-red);">No</strong>' : 'Not known')}</tr>`;
      });
      return rowsA.length ? `<details style="margin:var(--space-lg) 0;"><summary style="cursor:pointer;font-weight:var(--font-bold);color:var(--color-navy);min-height:24px;">Check how each plan was counted (${rowsA.length})</summary>
        <p style="font-size:var(--text-sm);max-width:75ch;margin:var(--space-sm) 0;">Each plan counts for the Head of every area or course code it names. A course code on the Heads list (CON600) goes to its Head instead of its area. If a row is wrong, change the Heads list or use Edit on the plan in the table below.</p>
        ${_daiTable('How each Area Action Plan was counted', ['Plan (area as written)', 'Areas it names', 'Counts for Head', 'Completed by', 'By a Head it counts for'], rowsA, 900)}</details>` : '';
    })()
    + bullet('Plans with no Head set', noHead, p => `<li>${planAreas(p)}: completed by ${_daiEsc(daiPlanCompletedBy(p) || 'not known')}. Add the Head to the Heads list, or edit the plan below.</li>`)
    + bullet('Milestones needing attention', concerns, x => `<li>${areaBtn(x.a)}: milestone ${x.m.n}${x.m.date ? ` (${_daiFmtDate(x.m.date)})` : ''}, <strong>${_daiEsc(x.state)}</strong>. ${_daiEsc(x.m.willBeTrue)}</li>`)
    + bullet('Milestones in the next 14 days', upcoming.sort((x, y) => x.days - y.days), x => `<li>${areaBtn(x.a)}: milestone ${x.m.n}, ${_daiFmtDate(x.m.date)}. ${_daiEsc(x.m.willBeTrue)}</li>`)
    + _dplH(3, 'By Head')
    + `<p style="font-size:var(--text-sm);color:var(--color-muted);max-width:70ch;margin-bottom:var(--space-sm);">Each plan sits under its Head responsible. Select an area code to open its plan, or Edit to change who completed it and which Head it belongs to.</p>`
    + _daiTable('Area Action Plans by Head', ['Head', 'Areas and course codes', 'Submitted (area as written)', 'Completed by and Head responsible', 'Taking next', 'Next milestone', 'Resources fixed', 'Your evidence', 'QIP and shared', 'Support asked for'], tRows, 1360);
}
