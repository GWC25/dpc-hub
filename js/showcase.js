// DPC Hub · js/showcase.js · v1.0 · 30/11/26 · new home page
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

// ── Data ─────────────────────────────────────────────────────
function _scActs() { return typeof getAllActivities === 'function' ? getAllActivities() : []; }
function _scAreas() { return ((window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || []).filter(a => !a.archived); }
function _scFocuses() { return ((window.DPC_DATA.currentFocus && window.DPC_DATA.currentFocus.focuses) || []).filter(f => (f.status || 'active') === 'active'); }

function scNumbers(p) {
  const count = per => {
    const acts = _scActs().filter(a => _scIn(a.date, per));
    const of = (...types) => acts.filter(a => types.includes(a.activityType));
    return {
      trained: of('cpd-delivered', 'teach-meet').reduce((s, a) => s + (Number(a.attendees) || 0), 0),
      sessions: of('cpd-delivered', 'teach-meet').length,
      coaching: of('coaching', 'devobs').length,
      walks: of('learning-walk').length,
      resources: of('resource-created').length,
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
  bar.innerHTML = `<h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin:0;">My work</h1>${_scToggleHTML('mywork')}`;
  const banner = document.getElementById('banner-container');
  if (banner && banner.parentNode === main) banner.after(bar); else main.prepend(bar);
  _scWireToggle(bar);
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

  // Chain of change
  const lwNow = nums.now.acts.filter(a => a.activityType === 'learning-walk');
  const lwAccess = lwNow.filter(a => (a.lraThemeIds || []).concat(a.hyperThemes || []).some(t => ['AT', 'ARD', 'LED', 'AR'].includes(t))).length;
  const accScores = _scAreas().map(a => a.ragDimensions && a.ragDimensions.accessibilityInclusion && a.ragDimensions.accessibilityInclusion.score).filter(Boolean);
  const accAvg = accScores.length ? accScores.reduce((s, x) => s + x, 0) / accScores.length : null;

  const lines = focuses.filter(f => f.showcaseLine && f.showcaseLine.text);
  const stat = (n, label, sub, module) => `<button type="button" class="sc-go" data-go="${module}" style="${_scCard}text-align:left;cursor:pointer;font:inherit;">
      <span style="display:block;font-size:34px;font-weight:700;color:var(--color-navy);line-height:1.1;">${n}</span>
      <span style="display:block;font-size:var(--text-sm);font-weight:700;color:var(--color-slate);margin-top:2px;">${_scEsc(label)}</span>
      <span style="display:block;font-size:13px;margin-top:4px;">${sub}</span></button>`;
  const link = (n, ok, title, body, tag) => `<li style="border:2px ${ok ? 'solid var(--color-teal)' : 'dashed var(--color-amber)'};border-radius:10px;padding:14px;background:${ok ? 'var(--color-teal-lt)' : 'var(--color-amber-lt)'};">
      <p style="margin:0;font-size:12px;font-weight:700;color:${ok ? '#0F5F58' : '#92400E'};">${n}. ${_scEsc(tag)}</p>
      <p style="margin:6px 0 0;font-size:var(--text-base);font-weight:700;color:var(--color-navy);">${_scEsc(title)}</p>
      <p style="margin:6px 0 0;font-size:var(--text-sm);color:var(--color-slate);">${body}</p></li>`;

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

  const bar = (label, v, n, pending) => {
    const h = v != null ? Math.round(v / 5 * 160) : 0;
    return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;">
      <span style="font-size:var(--text-sm);font-weight:700;color:var(--color-navy);">${pending ? 'Due' : v != null ? _scFmt(v) : 'None'}</span>
      <div style="width:100%;height:${pending ? 160 : Math.max(h, 2)}px;${pending ? 'border:2px dashed var(--color-teal);box-sizing:border-box;background:var(--color-white);' : 'background:var(--color-teal);'}border-radius:6px 6px 0 0;"></div>
      <span style="font-size:12px;text-align:center;color:var(--color-slate);">${_scEsc(label)}${n ? `<br>${n} ${n === 1 ? 'person' : 'people'}` : ''}</span></div>`;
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
        <button type="button" id="sc-edit-lines" class="btn btn--ghost btn--sm" aria-expanded="${_scEditLines}">${_scEditLines ? 'Done' : 'Write or approve lines'}</button>
      </div>
      ${_scEditLines ? `<div style="display:flex;flex-direction:column;gap:12px;">${focuses.map(f => `
        <div><label for="sc-line-${_scEsc(f.focusId)}" style="display:block;font-weight:700;color:var(--color-navy);font-size:var(--text-sm);">${_scEsc(f.title)}</label>
        <textarea id="sc-line-${_scEsc(f.focusId)}" class="form-textarea" rows="2" style="width:100%;">${_scEsc((f.showcaseLine && f.showcaseLine.text) || String(f.impact || '').split(/(?<=\.)\s/)[0] || '')}</textarea>
        <div style="display:flex;gap:8px;margin-top:4px;"><button type="button" class="btn btn--primary btn--sm sc-line-save" data-focus="${_scEsc(f.focusId)}">Approve line</button>
        ${f.showcaseLine ? `<button type="button" class="btn btn--ghost btn--sm sc-line-clear" data-focus="${_scEsc(f.focusId)}">Remove from Showcase</button>` : ''}</div></div>`).join('') || '<p>No active focuses.</p>'}</div>`
      : lines.length ? `<ul style="margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;">${lines.map(f => `
        <li style="background:var(--color-light);border:1px solid var(--color-border);border-radius:10px;padding:14px;font-size:var(--text-base);line-height:1.5;">${_scEsc(f.showcaseLine.text)}<br><span style="font-size:13px;color:var(--color-slate);">${_scEsc(f.title)}</span> ${(f.frameworkTags || []).slice(0, 2).map(c => _scChip(ftLabel(c).replace(/^[^:]+: /, ''))).join('')}</li>`).join('')}</ul>`
      : '<p style="font-size:var(--text-sm);">No lines approved yet. Use "Write or approve lines" to add one for each focus.</p>'}
    </section>

    <section aria-labelledby="sc-nums">
      <h2 id="sc-nums" style="${_scH2}">${_scEsc(p.name)} in numbers</h2>
      <p style="${_scSub}">From logged activity. Change is against ${_scEsc(p.prev ? p.prev.name : 'the period before')}. Select a figure to open where it comes from.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">
        ${stat(nums.now.trained, 'People trained', `${nums.now.sessions} session${nums.now.sessions === 1 ? '' : 's'}. ${_scChange(nums.now.trained, nums.prev && nums.prev.trained)}`, 'cpd')}
        ${stat(nums.now.coaching, 'Coaching conversations', _scChange(nums.now.coaching, nums.prev && nums.prev.coaching), 'devobs')}
        ${stat(nums.now.walks, 'Learning walks', _scChange(nums.now.walks, nums.prev && nums.prev.walks), 'learningwalk')}
        ${stat(nums.now.resources, 'Resources created', _scChange(nums.now.resources, nums.prev && nums.prev.resources), 'library')}
        ${stat(`${nums.now.areas}<span style="font-size:18px;color:var(--color-slate);"> of ${areaTotal}</span>`, 'Areas reached', _scChange(nums.now.areas, nums.prev && nums.prev.areas), 'areas')}
      </div>
    </section>

    <section aria-labelledby="sc-chain" style="${_scCard}">
      <h2 id="sc-chain" style="${_scH2}">The chain of change</h2>
      <p style="${_scSub}">From training to learner outcomes. A link with no data yet shows as a gap, with the ask that closes it.</p>
      <ol style="margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
        ${link(1, !!(conf && conf.before.avg != null), 'Staff confident with the tools', conf && conf.before.avg != null ? `DA&amp;I confidence ${_scFmt(conf.before.avg)} before the day${conf.after.avg != null ? `, ${_scFmt(conf.after.avg)} after` : ''}, out of 5` : 'No confidence data imported yet', 'REACH')}
        ${link(2, lwNow.length > 0, 'Tools and accessible practice seen', lwNow.length ? `Seen on ${lwAccess} of ${lwNow.length} learning walk${lwNow.length === 1 ? '' : 's'} this period` : 'No learning walks logged this period', 'PRACTICE')}
        ${link(3, accAvg != null, 'Materials the tools can read', accAvg != null ? `Accessibility and inclusion ${_scFmt(accAvg)} of 5, average of ${accScores.length} area${accScores.length === 1 ? '' : 's'}` : 'No areas scored yet', 'RESOURCES')}
        ${link(4, false, 'Learners using tools on their own', 'Ask: the SEND team records assistive technology on learner profiles', 'LEARNERS: GAP')}
        ${link(5, false, 'Attendance and achievement', 'Baseline: 2025/26 Equity in Education figures. Ask: an assistive technology flag from MIS', 'OUTCOMES: GAP')}
      </ol>
    </section>

    <section aria-labelledby="sc-foc">
      <h2 id="sc-foc" style="${_scH2}">Focus work</h2>
      <p style="${_scSub}">Your caseload. Select a title to open the focus.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;">${focuses.map(focusCard).join('') || '<p>No active focuses.</p>'}</div>
    </section>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:12px;">
      <section aria-labelledby="sc-conf" style="${_scCard}">
        <h2 id="sc-conf" style="${_scH2}">DA&amp;I confidence</h2>
        <p style="${_scSub}">Average confidence out of 5 at each point. The catch-up is the people who missed the day, so it is a different group.</p>
        ${conf ? `<div role="img" aria-label="Average confidence: before the day ${_scFmt(conf.before.avg)}, after the day ${_scFmt(conf.after.avg)}, catch-up ${_scFmt(conf.catchup.avg)}, end of Term 2 awaiting the form." style="display:flex;align-items:flex-end;gap:16px;border-bottom:2px solid var(--color-muted);padding:0 4px;min-height:230px;">
          ${bar('Before the day', conf.before.avg, conf.before.n)}${bar("After the day (How's it going)", conf.after.avg, conf.after.n)}${bar('Catch-up', conf.catchup.avg, conf.catchup.n)}${bar('End of Term 2', null, 0, true)}
        </div>` : '<p>No DA&amp;I data imported yet.</p>'}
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
        <p style="${_scSub}">Only your logged activity this period (${nums.now.acts.length} record${nums.now.acts.length === 1 ? '' : 's'}), by Ofsted evaluation area and Equity in Education step. Gaps show where your work has not reached yet.</p></div>
        <button type="button" id="sc-fw-dl" class="btn btn--ghost btn--sm" style="min-height:44px;">Download for college intel</button>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;min-width:640px;border-collapse:separate;border-spacing:4px;font-size:var(--text-sm);">
        <caption class="sr-only">Your records by Ofsted evaluation area and Equity in Education step</caption>
        <thead><tr><th scope="col" style="text-align:left;color:var(--color-slate);">Ofsted area</th>${fw.cols.map(c => `<th scope="col" style="color:var(--color-slate);">${_scEsc(FT_FRAMEWORKS.eie.tags[c].label)}</th>`).join('')}<th scope="col" style="color:var(--color-slate);">All</th></tr></thead>
        <tbody>${fw.grid.map(r => `<tr><th scope="row" style="text-align:left;color:var(--color-navy);">${_scEsc(r.label)}</th>${r.cells.map(n => `<td style="${cellBg(n, maxCell)}text-align:center;padding:10px;border-radius:6px;font-weight:700;">${n || 'Gap'}</td>`).join('')}<td style="text-align:center;font-weight:700;color:var(--color-navy);">${r.total}</td></tr>`).join('')}</tbody>
      </table></div>
      <p style="margin:10px 0 0;font-size:var(--text-sm);">Digital Learning Pyramid: ${fw.pyramid.map(x => `${_scEsc(x.label)} ${x.n}`).join(', ')} records.</p>
    </section>` : ''}

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:12px;">
      <section aria-labelledby="sc-ds" style="${_scCard}">
        <h2 id="sc-ds" style="${_scH2}">Learner digital skills</h2>
        <p style="${_scSub}">Ofsted's Achievement area expects learners to develop the digital skills they need to study the curriculum.</p>
        <p style="margin:0;font-size:40px;font-weight:700;color:var(--color-navy);">${dsScored}<span style="font-size:20px;color:var(--color-slate);"> of ${areaTotal} areas</span></p>
        <p style="margin:4px 0 10px;font-size:var(--text-sm);">with a Digital Skills Assessment score. ${dsMapped} with specialist skills mapped.</p>
        <p style="margin:0;font-size:var(--text-sm);">No learner baseline is held yet. That gap is the case for the Learner Digital Skills focus.</p>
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
  main.querySelectorAll('.sc-go').forEach(b => b.addEventListener('click', () => navigateTo(b.dataset.go)));
  main.querySelectorAll('.sc-focus').forEach(b => b.addEventListener('click', () => { navigateTo('currentfocus'); if (typeof _openCFDetail === 'function') _openCFDetail(b.dataset.focus); }));
  main.querySelectorAll('.sc-area').forEach(b => b.addEventListener('click', () => { if (typeof openAreaProfile === 'function') openAreaProfile(b.dataset.area); else navigateTo('areas'); }));
  document.getElementById('sc-pack').addEventListener('click', () => _scDownloadPack(p, nums, conf, work, fw, focuses, lines));
  document.getElementById('sc-fw-dl')?.addEventListener('click', () => _scDownloadFramework(p, fw));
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
